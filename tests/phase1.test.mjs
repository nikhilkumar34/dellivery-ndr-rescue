import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { allowed, day, propose } from '../lib/schedule.ts'
import { handle } from '../lib/http.ts'
import { pool, withClient, tenantId } from '../lib/db.ts'
import { reserve, scan, Tms } from '../lib/tms.ts'
import { recover, start, turn } from '../lib/chat.ts'

const dbTest = process.env.DATABASE_URL ? test : test.skip
process.env.APP_SECRET = randomUUID()
const base = 'https://mock.invalid'
const fakeReport = {
  awb: 'TEST1',
  ndr_id: 'R1',
  reason_code: 'CUSTOMER_NOT_REACHABLE',
  attempted_at: new Date().toISOString(),
  attempt_no: 1,
  brand: 'Demo',
}
const validDate = [1, 2, 3].map((i) => day(i)).find((d) => allowed(d))

test('India calendar includes +3, excludes Sundays and rechecks at midnight', () => {
  const sat = Date.parse('2026-12-26T18:29:59Z')
  assert.equal(day(0, sat), '2026-12-26')
  assert.equal(day(0, sat + 1000), '2026-12-27')
  assert.equal(allowed('2026-12-27', sat), false)
  assert.equal(allowed('2026-12-29', sat), true)
  assert.equal(allowed('2026-12-30', sat), false)
  assert.equal(propose('tomorrow morning', {}, sat).ready, undefined)
  assert.equal(propose('day after tomorrow evening', {}, sat).ready, true)
  assert.equal(propose('not tomorrow morning', {}, sat).ready, undefined)
  assert.equal(propose('Monday, 28 December morning', {}, sat).proposal.date, '2026-12-28')
  assert.equal(propose('Wednesday, 23 December morning', {}, sat).ready, undefined)
})
test('evaluation routes default to disabled, reject malformed input', async () => {
  process.env.ENABLE_EVAL = 'false'
  const req = () =>
    new Request(base, {
      method: 'POST',
      body: '{}',
      headers: { 'Content-Type': 'application/json' },
    })
  assert.equal((await handle(req(), 'eval')).status, 404)
  process.env.ENABLE_EVAL = 'true'
  assert.equal((await handle(req(), 'eval')).status, 400)
})

dbTest(
  'worker and web share 30 reservations with six reserved for interactive traffic',
  async () => {
    const key = randomUUID()
    await withClient(async (db) => {
      for (let i = 0; i < 24; i++) assert.equal(await reserve(db, key, true), 0)
      assert.ok((await reserve(db, key, true)) > 0)
    })
    const waits = await Promise.all(
      Array.from({ length: 10 }, () => withClient((db) => reserve(db, key, false))),
    )
    assert.equal(waits.filter((n) => n === 0).length, 6)
  },
)

dbTest('429 Retry-After, 500, invalid payload and isolation', async () => {
  const key = randomUUID()
  let n = 0
  const t = Date.now()
  await withClient(async (db) => {
    const tms = new Tms(db, key, async (url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer ' + key)
      n++
      if (n === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '1' } })
      if (n === 2) return new Response(null, { status: 500 })
      if (n === 3) return Response.json({ data: [fakeReport] })
      return new Response(null, { status: 422 })
    })
    assert.equal((await tms.find('TEST1')).awb, 'TEST1')
    assert.ok(Date.now() - t >= 980)
    await assert.rejects(tms.find('TEST1'), { status: 422 })
    assert.equal(n, 4)
    assert.notEqual(tenantId(key), tenantId(randomUUID()))
  })
})

dbTest('repeated pages and scans deduplicate within a tenant only', async (t) => {
  const key = randomUUID()
  t.mock.method(globalThis, 'fetch', async (url) =>
    Response.json({ data: [fakeReport], next_page: url.includes('page=1&') ? 2 : null }),
  )
  await withClient(async (db) => {
    assert.deepEqual(await scan(db, key), { pages: 2, received: 2, added: 1 })
    assert.equal((await scan(db, key)).added, 0)
    assert.equal((await scan(db, randomUUID())).added, 1)
  })
})

for (const failure of ['lost response', 'before commit', 'restart', 'uncertain']) {
  dbTest('one booking under concurrent confirmations and ' + failure, async (t) => {
    const key = randomUUID()
    let shipment = { awb: 'TEST1', timeline: [], status: 'DELIVERY_FAILED', opted_out: false }
    const attempts = []
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer ' + key)
      if (url.includes('/ndr?')) return Response.json({ data: [fakeReport] })
      if (options.method !== 'POST') {
        if (failure === 'uncertain' && attempts.length) return new Response(null, { status: 403 })
        return Response.json(shipment)
      }
      const id = options.headers['Idempotency-Key']
      attempts.push([id, options.body])
      if (failure === 'before commit' && attempts.length === 1)
        return new Response(null, { status: 500 })
      const p = JSON.parse(options.body)
      shipment = {
        ...shipment,
        status: 'REATTEMPT_SCHEDULED',
        next_attempt: p,
        timeline: [...shipment.timeline, { event: 'REATTEMPT_SCHEDULED', detail: p.note }],
      }
      if (failure === 'lost response') throw Error('simulated timeout')
      return Response.json(shipment)
    })
    const { conversation_id: id } = await start({ key, awb: 'TEST1' })
    await assert.rejects(turn(id, 'yes', fetch, 'demo'), { status: 404 })
    assert.equal((await start({ key, awb: 'TEST1' })).conversation_id, id)
    await turn(id, validDate + ' morning')
    await turn(id, 'evening')
    assert.equal(attempts.length, 0)
    if (failure === 'restart') {
      // Reproduce the durable state at a crash just after the remote commit.
      const action = randomUUID()
      const payload = { date: validDate, slot: 'evening', note: 'Rescue ' + action }
      await pool.query(
        'INSERT INTO ndr.actions(id,conversation,version,payload) VALUES($1,$2,2,$3)',
        [action, id, payload],
      )
      await pool.query("UPDATE ndr.conversations SET state='writing' WHERE id=$1", [id])
      await fetch(base, {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: { Authorization: 'Bearer ' + key, 'Idempotency-Key': action },
      })
      await recover(id)
      const {
        rows: [booking],
      } = await pool.query('SELECT state FROM ndr.actions WHERE id=$1', [action])
      assert.equal(booking.state, 'verified')
    }
    const results = await Promise.all([turn(id, 'Yes, correct'), turn(id, 'yes')])
    for (const result of results)
      assert.match(
        result.messages[0].text,
        failure === 'uncertain' ? /checking/ : /Confirmed.*evening/,
      )
    assert.equal(shipment.timeline.length, 1)
    assert.ok(attempts[0][0])
    assert.equal(attempts.length, failure === 'before commit' ? 2 : 1)
    assert.deepEqual(attempts.at(-1), attempts[0])
    const { rows } = await pool.query('SELECT state FROM ndr.actions WHERE conversation=$1', [id])
    assert.deepEqual(rows, [{ state: failure === 'uncertain' ? 'review' : 'verified' }])
  })
}
