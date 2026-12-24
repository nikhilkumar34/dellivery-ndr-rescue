// Development process only. Inject failures into the local client, never a hosted route.
// Each run uses a temporary schema and a fresh synthetic TMS sandbox tenant.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { isolatedSchema } from '../tests/helpers/schema.mjs'
import { start, turn, processDue, operate, demoKey } from '../lib/chat.ts'
import { detail } from '../lib/board.ts'
import { withClient } from '../lib/db.ts'
import { Tms } from '../lib/tms.ts'
import { allowed, day } from '../lib/schedule.ts'

delete process.env.TMS_API_KEY
delete process.env.TMS_BASE_URL
Object.assign(process.env, {
  APP_SECRET: randomUUID(),
  REMINDER_AFTER_MINUTES: '30',
  HANDOFF_AFTER_MINUTES: '60',
})
const finish = await isolatedSchema()
let stage = 'open synthetic shipment'
try {
  const { conversation_id: id } = await start()
  const read = () => withClient((db) => detail(db, id))
  const { awb } = await read()
  const shipment = () =>
    withClient(async (db) => new Tms(db, await demoKey(db)).shipment(awb))
  const act = async (action) => operate(id, 'Desk 1', action, '', (await read()).version)
  const tick = (minutes) => processDue(new Date(Date.now() + minutes * 60000), id)
  stage = 'delayed reminder'
  await tick(70)
  await tick(71)
  const late = await read()
  assert.equal(late.messages.length, 2)
  assert.equal(late.events.filter((e) => e.event === 'reminder').length, 1)
  await tick(101)
  assert.equal((await read()).state, 'review')
  await act('claim')
  await act('release')
  console.log('PASS one delayed reminder and one handoff for an open sandbox shipment')
  stage = 'local write outage'
  const date = [1, 2, 3].map((i) => day(i)).find((d) => allowed(d))
  await turn(id, date + ' morning')
  const keys = []
  await turn(id, 'yes', async (url, options) => {
    if (options.method === 'GET') return fetch(url, options)
    keys.push(options.headers['Idempotency-Key'])
    return new Response(null, { status: 503 })
  })
  assert.equal(keys.length, 3)
  assert.equal(new Set(keys).size, 1)
  assert.equal((await read()).actions[0].state, 'review')
  stage = 'receipt lookup'
  await act('claim')
  await act('recheck')
  assert.ok(!(await shipment()).next_attempt)
  stage = 'operator retry'
  await act('retry')
  const result = await read()
  const remote = await shipment()
  assert.equal(remote.next_attempt?.date, date)
  assert.equal(remote.next_attempt?.slot, 'morning')
  const bookings = remote.timeline.filter((e) => e.event === 'REATTEMPT_SCHEDULED')
  assert.equal(bookings.length, 1)
  assert.ok(keys[0] && bookings[0].detail.includes(keys[0]))
  assert.equal(result.state, 'done')
  assert.equal(result.jobs.length, 0)
  assert.deepEqual(result.actions.map((a) => a.state), ['verified'])
  console.log('PASS simulated 503s, desk claim, read-only check, original key and one real sandbox booking')
} catch (e) {
  console.error('FAIL', stage, e.code ?? e.name)
  process.exitCode = 1
} finally {
  await finish()
}
