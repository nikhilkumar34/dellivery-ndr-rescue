import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { Failure, withClient } from './db'
import { respond } from './http'
import { operate } from './chat'
import { board, detail } from './board'
import { manageBrands } from './brand-store'

const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const cookie = 'ndr_desk'
export async function handleDesk(req: Request) {
  try {
    if (
      !req.headers.get('content-type')?.startsWith('application/json') ||
      req.headers.get('sec-fetch-site') === 'cross-site'
    )
      throw new Failure(403, 'forbidden')
    const raw = await req.text()
    if (raw.length > 4096) throw new Failure(413, 'too_large')
    const b = JSON.parse(raw)
    const hashes = (process.env.OPS_KEY_HASHES || '')
      .split(',')
      .filter((v) => /^[a-f0-9]{64}$/.test(v))
    const token = digest(
      req.headers.get('cookie')?.match(/(?:^|;\s*)ndr_desk=([A-Za-z0-9_-]+)/)?.[1] ?? '',
    )
    const session = (value: string, actor?: string) => {
      const response = respond({ actor })
      response.headers.set(
        'Set-Cookie',
        cookie +
          '=' +
          value +
          '; Path=/api/ops; HttpOnly; SameSite=Strict; Max-Age=' +
          (value ? 28800 : 0) +
          (new URL(req.url).protocol === 'https:' ||
          req.headers.get('x-forwarded-proto') === 'https'
            ? '; Secure'
            : ''),
      )
      return response
    }
    if (b?.action === 'login') {
      const key = digest(typeof b.key === 'string' ? b.key.trim() : '')
      const index = hashes.findIndex((h) => timingSafeEqual(Buffer.from(h), Buffer.from(key)))
      if (index < 0) throw new Failure(401, 'invalid_code')
      const actor = 'Desk ' + (index + 1)
      const secret = randomBytes(32).toString('base64url')
      await withClient(async (db) => {
        await db.query('DELETE FROM ndr.sessions WHERE expires<=now() OR token=$1', [token])
        await db.query("INSERT INTO ndr.sessions VALUES($1,$2,$3,now()+interval '8 hours')", [
          digest(secret),
          actor,
          key,
        ])
      })
      return session(secret, actor)
    }
    if (b?.action === 'logout') {
      await withClient((db) => db.query('DELETE FROM ndr.sessions WHERE token=$1', [token]))
      return session('')
    }
    const actor = await withClient(
      async (db) =>
        (
          await db.query(
            'SELECT operator FROM ndr.sessions WHERE token=$1 AND expires>now() AND key_hash=ANY($2::text[])',
            [token, hashes],
          )
        ).rows[0]?.operator,
    )
    if (!actor) throw new Failure(401, 'login_required')
    if (b?.action === 'brands' || b?.action === 'publishBrand')
      return respond(await manageBrands(actor, b))
    if (b?.action === 'board') return respond({ actor, ...(await board(b.filters ?? {})) })
    if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(b?.id))
      throw new Failure(400, 'invalid_case')
    if (b.action !== 'detail') {
      if (
        !['claim', 'release', 'send', 'propose', 'complete', 'recheck', 'retry', 'policy'].includes(
          b.action,
        ) ||
        typeof (b.text ?? '') !== 'string' ||
        b.text?.length > 1000
      )
        throw new Failure(400, 'invalid_action')
      await operate(b.id, actor, b.action, b.text?.trim(), b.version)
    }
    return respond(await withClient((db) => detail(db, b.id)))
  } catch (e) {
    if (e instanceof SyntaxError) return respond({ error: 'invalid_json' }, 400)
    if (e instanceof Failure) return respond({ error: e.code }, e.status)
    return respond({ error: 'temporarily_unavailable' }, 503)
  }
}
