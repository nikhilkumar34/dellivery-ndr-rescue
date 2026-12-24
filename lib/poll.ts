import { demoKey, start } from './chat'
import { withClient, transaction, locked } from './db'
import { ingest, Tms } from './tms'

export async function poll(pageDelay = 3500) {
  return withClient(async (db) => {
    const key = await demoKey(db)
    const tms = new Tms(db, key)
    const tenant = tms.tenant
    return locked(db, 'poll:' + tenant, async () => {
      const claimed = await db.query(
        `INSERT INTO ndr.polls(tenant,started_at) VALUES($1,now())
        ON CONFLICT(tenant) DO UPDATE SET started_at=now(),pages=0
        WHERE ndr.polls.started_at < now()-interval '5 minutes'
          OR ndr.polls.failed_at>ndr.polls.started_at AND ndr.polls.failed_at<now()-interval '45 seconds'
        RETURNING since`,
        [tenant],
      )
      if (!claimed.rowCount) return
      try {
        let pages = 0
        for await (const batch of tms.pages()) {
          await transaction(db, async () => {
            for (const r of batch) await ingest(db, tenant, r)
            await db.query('UPDATE ndr.polls SET pages=$2 WHERE tenant=$1', [tenant, ++pages])
          })
          if (pageDelay) await new Promise((r) => setTimeout(r, pageDelay))
        }
        await db.query('UPDATE ndr.polls SET succeeded_at=now() WHERE tenant=$1', [tenant])
      } catch (e) {
        await db.query('UPDATE ndr.polls SET failed_at=now() WHERE tenant=$1', [tenant])
        throw e
      }
    })
  })
}
// Independent of the page scan, so partial scans and restarts can still open cases.
export async function outreach() {
  return withClient(async (db) => {
    const key = await demoKey(db)
    const tenant = new Tms(db, key).tenant
    const { rows } = await db.query(
      `SELECT r.awb FROM ndr.reports r JOIN ndr.polls p USING(tenant)
      LEFT JOIN ndr.conversations c USING(tenant,ndr_id)
      WHERE r.tenant=$1 AND c.id IS NULL AND r.attempted_at>=p.since AND r.attempted_at<=now()
      ORDER BY r.attempted_at LIMIT 5`,
      [tenant],
    )
    for (const { awb } of rows) {
      try {
        await start({ key, awb, polled: true })
      } catch {
        console.warn('Outreach delayed')
      }
    }
  })
}
