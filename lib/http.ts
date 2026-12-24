import { demoState, start, turn, voiceAction } from './chat'
import { locale, reasons } from './copy'
import { Failure } from './db'
import { examples } from './brand'

export const respond = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
export async function handle(req: Request, mode: 'eval' | 'demo', id?: string) {
  if (mode === 'eval' && process.env.ENABLE_EVAL !== 'true')
    return respond({ error: 'disabled' }, 404)
  try {
    if (!req.headers.get('content-type')?.startsWith('application/json'))
      throw new Failure(415, 'expected_json')
    const raw = await req.text()
    if (raw.length > 4096) throw new Failure(413, 'too_large')
    const data = JSON.parse(raw)
    if (id !== undefined) {
      if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id))
        throw new Failure(400, 'invalid_message')
      if (mode === 'demo' && typeof data?.voiceAction === 'string' && !('text' in data)) {
        await voiceAction(id, data.voiceAction)
        return respond({ messages: [], ui: await demoState(id) })
      }
      if (typeof data?.text !== 'string' || !data.text.trim() || data.text.length > 1000)
        throw new Failure(400, 'invalid_message')
      const result = await turn(id, data.text.trim(), fetch, mode)
      return respond(mode === 'demo' ? { ...result, ui: await demoState(id) } : result)
    }
    if (mode === 'demo') {
      if (data?.preview && !examples.includes(data.preview)) throw new Failure(400, 'invalid_brand')
      const reason = reasons.find((r) => r === data?.reason) ?? reasons[0]
      const result = await start(undefined, {
        reason,
        language: locale(data?.language),
        voice: data?.voice === true,
        preview: data?.preview || undefined,
      })
      return respond({ ...result, ui: await demoState(result.conversation_id) })
    }
    if (
      typeof data?.awb !== 'string' ||
      !/^[\w-]{1,100}$/.test(data.awb) ||
      typeof data.tms_api_key !== 'string' ||
      !/^[!-~]{1,512}$/.test(data.tms_api_key)
    )
      throw new Failure(400, 'invalid_shipment')
    return respond(await start({ key: data.tms_api_key, awb: data.awb }))
  } catch (e) {
    if (e instanceof SyntaxError) return respond({ error: 'invalid_json' }, 400)
    if (e instanceof Failure) return respond({ error: e.code }, e.status)
    return respond({ error: 'temporarily_unavailable' }, 503)
  }
}
