import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { pool, withClient } from '../lib/db.ts'
import { Tms } from '../lib/tms.ts'
import { day, allowed } from '../lib/schedule.ts'
import { recover, start, turn } from '../lib/chat.ts'

const key = process.env.TMS_API_KEY
if (!key) throw Error('Use a sandbox tenant')
async function run() {
  if (process.argv[2] === 'child') {
    await turn(process.argv[3], 'yes', async (url, options) => {
      const r = await fetch(url, options)
      if (options.method === 'POST' && r.ok) {
        await r.arrayBuffer()
        // Hard exit in this disposable subprocess before saving any local receipt.
        process.exit(72)
      }
      return r
    })
    throw Error('No successful sandbox write')
  }
  const { awb } = await withClient((db) => new Tms(db, key).demo())
  const { conversation_id: id } = await start({ key, awb })
  const date = [1, 2, 3].map((i) => day(i)).find((d) => allowed(d))
  await turn(id, date + ' morning')
  const child = spawnSync(process.execPath, ['--import', 'tsx', process.argv[1], 'child', id], {
    timeout: 90000,
  })
  assert.equal(child.status, 72)
  await recover(id)
  const receipt = await turn(id, 'yes')
  assert.match(receipt.messages[0].text, /^Confirmed/)
  const snapshot = await withClient((db) => new Tms(db, key).shipment(awb))
  const remote = snapshot.timeline.filter((t) => t.event === 'REATTEMPT_SCHEDULED').length
  const { rows } = await pool.query('SELECT state FROM ndr.actions WHERE conversation=$1', [id])
  assert.deepEqual(rows, [{ state: 'verified' }])
  assert.equal(remote, 1)
  console.log({ interruptedAfterWrite: true, verifiedAfterRestart: true, remoteBookings: remote })
}
run()
  .catch((e) => {
    console.error('Restart check failed', e.code ?? e.name)
    process.exitCode = 1
  })
  .finally(() => pool.end())
