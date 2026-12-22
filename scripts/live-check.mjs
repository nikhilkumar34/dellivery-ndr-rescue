// Opt-in sandbox test. Never expose fault injection on a deployed endpoint.
import assert from 'node:assert/strict'
import { pool, withClient } from '../lib/db.ts'
import { Tms } from '../lib/tms.ts'
import { start, turn } from '../lib/chat.ts'
import { day, allowed } from '../lib/schedule.ts'

const key = process.env.TMS_API_KEY
if (!key) throw Error('Development sandbox key required')
const create = () => withClient((db) => new Tms(db, key).demo())
async function run() {
  const { awb } = await create()
  const { conversation_id: id } = await start({ key, awb })
  const date = [1, 2, 3].map((i) => day(i)).find((d) => allowed(d))
  await turn(id, date + ' afternoon')
  let lost = false
  async function loseResponse(url, options) {
    const res = await fetch(url, options)
    if (options.method === 'POST' && res.ok && !lost) {
      await res.arrayBuffer()
      lost = true
      throw Error('Simulated lost response')
    }
    return res
  }
  const replies = await Promise.all([turn(id, 'yes', loseResponse), turn(id, 'yes', loseResponse)])
  const shipment = await withClient((db) => new Tms(db, key).shipment(awb))
  const { rows } = await pool.query('SELECT state FROM ndr.actions WHERE conversation=$1', [id])
  const remote = shipment.timeline.filter((t) => t.event === 'REATTEMPT_SCHEDULED').length
  assert.ok(lost)
  assert.equal(remote, 1)
  assert.deepEqual(rows, [{ state: 'verified' }])
  for (const reply of replies) assert.match(reply.messages[0].text, /^Confirmed/)
  console.log({
    lost,
    confirmations: replies.length,
    localActions: rows.length,
    remoteBookings: remote,
    verified: true,
  })
}
run()
  .catch((e) => {
    console.error('Sandbox check failed', e.code ?? e.name)
    process.exitCode = 1
  })
  .finally(() => pool.end())
