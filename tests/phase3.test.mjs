import test, { before, after } from 'node:test'
import { randomUUID, createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { pool, withClient, unseal } from '../lib/db.ts'
import { operate, start, turn, processDue } from '../lib/chat.ts'
import { metrics, board, detail } from '../lib/board.ts'
import { handleDesk } from '../lib/ops.ts'
import { outreach, poll } from '../lib/poll.ts'
import { allowed, day } from '../lib/schedule.ts'
import { say } from '../lib/copy.ts'

const dbTest = process.env.DATABASE_URL ? test : test.skip
const key = randomUUID()
process.env.APP_SECRET = randomUUID()
process.env.TMS_API_KEY = key
process.env.REMINDER_AFTER_MINUTES = '30'
process.env.HANDOFF_AFTER_MINUTES = '60'
const date = [1, 2, 3].map((i) => day(i)).find((d) => allowed(d))
const schema = 'desk_' + randomUUID().replaceAll('-', '')
// Give this test process a separate demo tenant without changing any development reports.
before(async () => {
  if (!process.env.DATABASE_URL) return
  pool.on('connect', (client) => {
    const query = client.query.bind(client)
    client.query = (sql, ...args) =>
      query(typeof sql === 'string' ? sql.replace(/\bndr\b/g, schema) : sql, ...args)
  })
  for (const f of readdirSync('migrations')
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    await pool.query(readFileSync('migrations/' + f, 'utf8').split('-- Down Migration')[0])
  }
})
after(async () => {
  if (process.env.DATABASE_URL) await pool.query('DROP SCHEMA ' + schema + ' CASCADE')
  await pool.end()
})
function mock(t) {
  const records = new Map()
  const writes = []
  const hooks = {}
  function create(reason = 'CUSTOMER_NOT_REACHABLE', lang = 'en', age = 0) {
    const awb = 'SYN-' + randomUUID()
    const report = {
      awb,
      ndr_id: randomUUID(),
      brand: 'Test Brand',
      reason_code: reason,
      customer: { preferred_language: lang },
      attempted_at: new Date(Date.now() - age * 60000).toISOString(),
      attempt_no: 1,
      address: { city: 'Bengaluru' },
    }
    const shipment = { awb, status: 'NDR', timeline: [], opted_out: false }
    records.set(awb, { report, shipment })
    return report
  }
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    const u = new URL(url)
    const path = u.pathname.split('/').at(-1)
    if (path === 'ndr') {
      if (o.method === 'POST') {
        const b = JSON.parse(o.body)
        return Response.json(create(b.reason_code, b.language))
      }
      const awb = u.searchParams.get('awb')
      const data = awb ? [records.get(awb).report] : [...records.values()].map((r) => r.report)
      return Response.json({ data, next_page: null })
    }
    if (url.includes('pincodes')) {
      await hooks.lookup?.()
      return Response.json({ pincode: path, valid: true, serviceable: true })
    }
    if (o.method === 'GET') return Response.json(records.get(path).shipment)
    const s = records.get(u.pathname.split('/').at(-2)).shipment
    writes.push(path)
    if (path === 'opt-out') s.opted_out = true
    if (path === 'reattempt') {
      s.next_attempt = JSON.parse(o.body)
      s.status = 'REATTEMPT_SCHEDULED'
      s.timeline.push({ event: s.status, detail: s.next_attempt.note })
    }
    return Response.json(s)
  })
  return { create, writes, hooks }
}
const get = (id) => withClient((db) => detail(db, id))
const act = async (id, action, text, actor = 'Desk 1') =>
  operate(id, actor, action, text, (await get(id)).version)
const fresh = async () => (await start()).conversation_id
const later = (m) => new Date(Date.now() + m * 60000)

if (process.env.REPLAY_SILENT === 'true') {
  dbTest('21 no-reply samples receive one localized reminder and a desk handoff', async (t) => {
    const cases = readFileSync('sample_conversations.jsonl', 'utf8')
      .trim()
      .split(/\r?\n/)
      .map((row) => JSON.parse(row))
      .filter((sample) => !sample.customer_turns.length)
    assert.equal(cases.length, 21)
    const { create, writes } = mock(t)
    for (const sample of cases) {
      const report = create(sample.reason_code, sample.language)
      const { conversation_id: id } = await start({ key: randomUUID(), awb: report.awb })
      const initial = await pool.query('SELECT contacted_at FROM ndr.conversations WHERE id=$1', [
        id,
      ])
      const time = (minutes) => new Date(+initial.rows[0].contacted_at + minutes * 60000)
      await processDue(time(29), id)
      assert.equal(
        (await pool.query('SELECT id FROM ndr.messages WHERE conversation=$1', [id])).rowCount,
        1,
      )
      for (const m of [30, 31, 59, 60, 90]) await processDue(time(m), id)
      const result = await pool.query(
        `SELECT c.state,m.body FROM ndr.messages m JOIN ndr.conversations c ON c.id=m.conversation WHERE conversation=$1 ORDER BY m.id`,
        [id],
      )
      assert.equal(result.rowCount, 2)
      assert.equal(unseal(result.rows[1].body), say(sample.language, 'reminder'))
      assert.equal(result.rows[1].state, 'review')
      const jobs = await pool.query('SELECT kind FROM ndr.jobs WHERE conversation=$1', [id])
      assert.deepEqual(jobs.rows, [{ kind: 'ops_review' }])
    }
    assert.equal(writes.length, 0)
  })
}

dbTest('poll separates historical seed and opens each new report once', async (t) => {
  const { create } = mock(t)
  create('ADDRESS_ISSUE', 'ta', 2400)
  const freshReport = create('COD_NOT_READY', 'hi', 10)
  await poll(0)
  await outreach()
  await outreach()
  const b = await board({ search: freshReport.awb })
  assert.equal(b.metrics.total, 1)
  assert.equal((await board({ search: b.items[0].id.slice(-6).toUpperCase() })).metrics.total, 1)
  assert.equal(b.metrics.contacted, 1)
  assert.equal(b.metrics.onTime, 1)
  assert.equal(b.monitor.backlog, 1)
  assert.ok(b.monitor.succeeded_at)
  assert.ok(!JSON.stringify(b).includes(freshReport.awb))
  assert.equal((await board({ cohort: 'backlog' })).metrics.contacted, 0)
  assert.equal((await get(b.items[0].id)).messages.length, 1)
})
dbTest(
  'one reminder through concurrent ticks, handoff at 60 minutes and no late message on wake',
  async (t) => {
    mock(t)
    const id = await fresh()
    await processDue(later(29), id)
    assert.equal((await get(id)).messages.length, 1)
    await Promise.all([processDue(later(31), id), processDue(later(31), id)])
    const c = await get(id)
    assert.equal(c.messages.length, 2)
    assert.equal(c.messages[1].text, say('en', 'reminder'))
    await processDue(later(61), id)
    assert.equal((await get(id)).state, 'review')
    const late = await fresh()
    await processDue(later(70), late)
    assert.equal((await get(late)).messages.length, 1)
    const replied = await fresh()
    await turn(replied, 'hello')
    await processDue(later(65), replied)
    assert.equal((await get(replied)).jobs.length, 0)
  },
)
dbTest(
  'claim interrupts a slow PIN lookup, retains customer turn, and release restores automation',
  async (t) => {
    const { hooks } = mock(t)
    const id = await fresh()
    const entered = Promise.withResolvers(),
      done = Promise.withResolvers()
    hooks.lookup = () => {
      entered.resolve()
      return done.promise
    }
    const inFlight = turn(id, say('en', 'addressExample'))
    await entered.promise
    await act(id, 'claim')
    done.resolve()
    assert.deepEqual((await inFlight).messages, [])
    assert.equal((await get(id)).messages.at(-1).actor, 'customer')
    await act(id, 'send', 'I can help with this order.')
    await assert.rejects(act(id, 'send', 'I can give you a discount'), { status: 422 })
    await assert.rejects(act(id, 'claim', undefined, 'Desk 2'), { status: 409 })
    await processDue(later(65), id)
    assert.equal((await get(id)).messages.length, 3)
    await act(id, 'release')
    assert.equal((await turn(id, date + ' evening')).messages.length, 1)
  },
)
dbTest('operator needs fresh customer consent and a single verified TMS action', async (t) => {
  const { writes } = mock(t)
  const id = await fresh()
  await act(id, 'claim')
  await assert.rejects(act(id, 'propose', day(4) + ' evening'), { status: 422 })
  await act(id, 'propose', date + ' morning')
  await assert.rejects(act(id, 'complete'), { status: 409 })
  await turn(id, 'no')
  await assert.rejects(act(id, 'complete'), { status: 409 })
  await act(id, 'propose', date + ' evening')
  await turn(id, 'yes')
  const v = (await get(id)).version
  await Promise.allSettled([
    operate(id, 'Desk 1', 'complete', '', v),
    operate(id, 'Desk 1', 'complete', '', v),
  ])
  const c = await get(id)
  assert.deepEqual(writes, ['reattempt'])
  assert.equal(c.actions[0].state, 'verified')
  assert.equal(c.state, 'done')
  assert.equal((await board({ search: c.awb, status: 'done' })).metrics.rescued, 1)
})
dbTest('STOP excludes reminders and operator sends under contention', async (t) => {
  mock(t)
  for (const claim of [false, true]) {
    const id = await fresh()
    if (claim) await act(id, 'claim')
    await Promise.allSettled([
      turn(id, 'STOP'),
      claim ? act(id, 'send', 'Checking now') : processDue(later(31), id),
    ])
    await processDue(later(65), id)
    await assert.rejects(act(id, 'send', 'Checking now'), { status: 409 })
    const c = await get(id)
    assert.equal(c.state, 'stopped')
    assert.equal(c.messages.at(-1).text, say('en', 'stop'))
    assert.equal(c.jobs.length, 0)
  }
})
dbTest('operator auth, logout and tenant isolation', async (t) => {
  const { create } = mock(t)
  const code = randomUUID()
  process.env.OPS_KEY_HASHES = createHash('sha256').update(code).digest('hex')
  let cookie = ''
  const post = (action, data = {}) =>
    handleDesk(
      new Request('https://app.example/api/ops', {
        method: 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...data }),
      }),
    )
  assert.equal((await post('board')).status, 401)
  assert.equal((await post('login', { key: 'bad' })).status, 401)
  const res = await post('login', { key: code })
  assert.match(res.headers.get('set-cookie'), /HttpOnly/)
  cookie = res.headers.get('set-cookie').split(';')[0]
  assert.equal((await post('board')).status, 200)
  const { conversation_id: id } = await start({ key: randomUUID(), awb: create().awb })
  assert.equal((await post('detail', { id })).status, 404)
  assert.equal((await post('claim', { id })).status, 404)
  await post('logout')
  assert.equal((await post('board')).status, 401)
})
test('four contacts, three verified, two rescued, 40 minute median', () => {
  const rows = ['reattempt', 'address', 'rto', null].map((outcome, i) => ({
    outcome,
    attempted: new Date(0),
    contacted: new Date(1000),
    status: outcome ? 'done' : 'open',
    resolved: outcome ? new Date([20, 40, 90][i] * 60000) : null,
  }))
  const m = metrics(rows)
  assert.deepEqual([m.contacted, m.resolved, m.rescued, m.median, m.open], [4, 3, 2, 2400000, 1])
})
