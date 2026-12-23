import { demoState, history } from '../../../../lib/chat'
import { withClient } from '../../../../lib/db'
import { respond } from '../../../../lib/http'
export async function POST(req: Request) {
  try {
    const { id } = await req.json()
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw Error()
    const ui = await demoState(id)
    return respond({ ui, messages: await withClient((db) => history(db, id)) })
  } catch {
    return respond({ error: 'chat_unavailable' }, 404)
  }
}
