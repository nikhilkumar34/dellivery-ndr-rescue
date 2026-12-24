import { previews } from '../../../../lib/brand-store'
import { respond } from '../../../../lib/http'

export async function GET() {
  try {
    return respond(await previews())
  } catch {
    return respond({ error: 'brands_unavailable' }, 503)
  }
}
