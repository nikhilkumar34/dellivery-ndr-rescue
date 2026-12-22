// Only supply the URL of your own deployment. The start hook needs a sandbox key.
import assert from 'node:assert/strict'
import { pool, withClient } from '../lib/db.ts'
import { Tms } from '../lib/tms.ts'
import { allowed, day } from '../lib/schedule.ts'

const key = process.env.TMS_API_KEY
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3100')
if (!key || (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)))
  throw Error('Use a development tenant and a trusted HTTPS or loopback URL')

async function post(path, data) {
  const res = await fetch(new URL('/api/eval/conversations' + path, base), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    redirect: 'error',
    signal: AbortSignal.timeout(90000),
  })
  if (!res.ok) throw Error('Hook returned HTTP ' + res.status)
  const body = await res.json()
  assert.ok(Array.isArray(body.messages) && body.messages.length === 1)
  assert.deepEqual(Object.keys(body.messages[0]), ['text'])
  return body
}
async function check() {
  const { awb } = await withClient((db) => new Tms(db, key).demo())
  const { conversation_id: id } = await post('', { awb, tms_api_key: key })
  assert.ok(id)
  const send = (text) => post('/' + id + '/messages', { text })
  const date = [1, 2, 3].map((i) => day(i)).find((d) => allowed(d))
  const proposal = await send(date + ' morning')
  assert.match(proposal.messages[0].text, /Please confirm/)
  const updated = await send('Evening instead')
  assert.match(updated.messages[0].text, /evening/)
  const replies = await Promise.all([send('yes'), send('yes')])
  for (const r of replies) assert.match(r.messages[0].text, /^Confirmed.*evening/)
  const shipment = await withClient((db) => new Tms(db, key).shipment(awb))
  assert.equal(shipment.next_attempt.date, date)
  assert.equal(shipment.next_attempt.slot, 'evening')
  const writes = shipment.timeline.filter((t) => t.event === 'REATTEMPT_SCHEDULED').length
  assert.equal(writes, 1)
  console.log({ host: base.hostname, confirmed: true, revisedSlot: 'evening', writes })
}
check()
  .catch((e) => {
    console.error(e.name === 'AssertionError' ? 'Response mismatch' : e.message)
    process.exitCode = 1
  })
  .finally(() => pool.end())
