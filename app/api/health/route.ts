import { withClient } from '../../../lib/db'
import { respond } from '../../../lib/http'
export async function GET() {
  try {
    await withClient((db) => db.query('SELECT 1 FROM ndr.actions LIMIT 0'))
    if ((process.env.APP_SECRET?.length ?? 0) < 32) throw Error()
    return respond({ ok: true })
  } catch {
    return respond({ ok: false }, 503)
  }
}
