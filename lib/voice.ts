import { type DB, Failure, seal, tenantId, transaction, unseal } from './db'
import { languages, type Language } from './copy'

// Only the trusted polling path can select a telephone destination. A public
// browser request, evaluation key or customer message can never supply one.
export function phoneConfig(awb: string, phone?: string, synthetic = false) {
  const env = process.env
  const to = env.VOICE_CONSENTED_TO || ''
  const from = env.TWILIO_FROM || ''
  const sid = env.TWILIO_ACCOUNT_SID || ''
  const token = env.TWILIO_AUTH_TOKEN
  const origin = env.VOICE_PUBLIC_ORIGIN || ''
  const number = /^\+[1-9]\d{7,14}$/
  if (
    env.ENABLE_PHONE_CALLS !== 'true' ||
    !awb ||
    env.VOICE_CONSENTED_AWB !== awb ||
    !number.test(to) ||
    !number.test(from) ||
    from === to ||
    (synthetic
      ? env.VOICE_SANDBOX_TEST !== 'true' || (phone ?? '').replace(/\D/g, '') === to.slice(1)
      : phone !== undefined && phone !== to) ||
    !/^AC[0-9a-f]{32}$/i.test(sid) ||
    !token ||
    !/^https:\/\/[a-z0-9.-]+$/i.test(origin)
  )
    return
  return {
    ref: tenantId('voice:' + awb + ':' + to + ':' + (env.VOICE_SANDBOX_TEST === 'true')),
    to,
    from,
    origin,
    api: 'https://api.twilio.com/2010-04-01/Accounts/' + sid + '/Calls',
    authorization: 'Basic ' + Buffer.from(sid + ':' + token).toString('base64'),
  }
}

export async function scheduleCall(db: DB, id: string, consent?: string) {
  const channel = consent ? 'phone' : 'browser'
  await db.query('INSERT INTO ndr.voice_calls(conversation,channel,consent_ref) VALUES($1,$2,$3)', [
    id,
    channel,
    consent ?? null,
  ])
  await record(db, id, 'scheduled', channel)
}
async function record(db: DB, id: string, state: string, channel: string) {
  await db.query('INSERT INTO ndr.timeline(conversation,event,metadata) VALUES($1,$2,$3)', [
    id,
    'voice_' + state,
    { kind: channel },
  ])
}

type Call = {
  channel: 'browser' | 'phone'
  state: string
  consent_ref: string
  provider_cipher: string
}
export async function callFor(db: DB, id: string) {
  const { rows } = await db.query<Call>(
    'SELECT * FROM ndr.voice_calls WHERE conversation=$1 FOR UPDATE',
    [id],
  )
  return rows[0] as Call | undefined
}
export async function changeCall(
  db: DB,
  id: string,
  call: Call,
  state: string,
  now = new Date(),
  ttl?: number,
  sid?: string,
) {
  const until = ttl !== undefined ? new Date(+now + ttl * 1000) : null
  await db.query(
    `UPDATE ndr.voice_calls SET state=$2,changed_at=$3,expires_at=$4,
       provider_cipher=coalesce($5,provider_cipher) WHERE conversation=$1`,
    [id, state, now, until, sid ? seal(sid) : null],
  )
  if (call.state !== state) await record(db, id, state, call.channel)
}

export async function cancelCall(db: DB, id: string) {
  const call = await callFor(db, id)
  if (!call || !['scheduled', 'dispatching', 'queued', 'ringing', 'answered'].includes(call.state))
    return
  const remote = call.channel === 'phone' && call.state !== 'scheduled'
  await changeCall(db, id, call, remote ? 'ending' : 'canceled', new Date(), remote ? 0 : undefined)
  return remote
}

export async function browserAction(db: DB, id: string, action: string, now: Date) {
  const call = await callFor(db, id)
  if (call?.channel !== 'browser') throw new Failure(404, 'call_unavailable')
  if (action === 'cancel' && call.state === 'scheduled') return cancelCall(db, id)
  if (action === 'end' && call.state === 'answered') return changeCall(db, id, call, 'completed')
  if (action === 'error' && call.state === 'answered') return changeCall(db, id, call, 'failed')
  if (call.state !== 'ringing' || !['answer', 'decline'].includes(action))
    throw new Failure(409, 'call_unavailable')
  const valid = await db.query(
    'SELECT 1 FROM ndr.voice_calls WHERE conversation=$1 AND expires_at>$2',
    [id, now],
  )
  if (!valid.rowCount) throw new Failure(409, 'call_expired')
  if (action === 'answer') await changeCall(db, id, call, 'answered', now, 45)
  else await changeCall(db, id, call, 'declined', now)
}

type Config = NonNullable<ReturnType<typeof phoneConfig>>
async function twilio(config: Config, sid?: string, body?: Record<string, string>) {
  if (sid && !/^CA[0-9a-f]{32}$/i.test(sid)) throw Error('invalid_call')
  const url = config.api + (sid ? '/' + sid : '') + '.json'
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    cache: 'no-store',
    headers: { Authorization: config.authorization },
    body: body ? new URLSearchParams(body) : undefined,
    signal: AbortSignal.timeout(6000),
  })
  if (!res.ok) throw Error('provider_unavailable')
  const data = await res.json()
  if (!/^CA[0-9a-f]{32}$/i.test(data.sid) || (sid && data.sid !== sid)) throw Error('invalid_call')
  return data as { sid: string; status: string }
}

// Called once under the customer lock AFTER committing the reminder claim.
// A lost POST response stays uncertain. Never repeat a potentially billable call.
export async function dial(db: DB, id: string, awb: string, lang: Language) {
  const call = await callFor(db, id)
  if (call?.channel !== 'phone' || call.state !== 'dispatching') return
  const config = phoneConfig(awb)
  if (!config || config.ref !== call.consent_ref || !languages.includes(lang))
    return transaction(db, () => changeCall(db, id, call, 'canceled'))
  let result
  try {
    result = await twilio(config, undefined, {
      To: config.to,
      From: config.from,
      Timeout: '25',
      TimeLimit: '45',
      Twiml: '<Response><Play>' + config.origin + '/voice/' + lang + '.mp3</Play></Response>',
    })
  } catch {
    return transaction(db, () => changeCall(db, id, call, 'unknown'))
  }
  await transaction(db, async () => {
    const latest = await callFor(db, id)
    if (!latest) return
    await changeCall(
      db,
      id,
      latest,
      latest.state === 'ending' ? 'ending' : 'queued',
      new Date(),
      1,
      result.sid,
    )
  })
}

const statuses: Record<string, string> = {
  queued: 'queued',
  ringing: 'ringing',
  'in-progress': 'answered',
  completed: 'completed',
  canceled: 'canceled',
  'no-answer': 'missed',
  busy: 'missed',
  failed: 'failed',
}
export async function refreshCall(db: DB, id: string, awb: string, now: Date) {
  const {
    rows: [call],
  } = await db.query(
    `SELECT *,changed_at<$2::timestamptz-interval '3 minutes' AS stale FROM ndr.voice_calls WHERE conversation=$1 AND expires_at<=$2`,
    [id, now],
  )
  if (!call) return
  if (call.channel === 'browser')
    return transaction(db, async () => {
      const latest = await callFor(db, id)
      if (latest && latest.state === call.state)
        await changeCall(db, id, latest, call.state === 'ringing' ? 'missed' : 'completed', now)
    })
  const config = phoneConfig(awb)
  let next = 'unknown'
  if (config && config.ref === call.consent_ref && call.provider_cipher) {
    try {
      const sid = unseal(call.provider_cipher)
      const remote = await twilio(config, sid)
      next = Object.hasOwn(statuses, remote.status) ? statuses[remote.status] : 'unknown'
      if (
        (call.state === 'ending' || call.stale) &&
        ['queued', 'ringing', 'answered'].includes(next)
      ) {
        const stopped = await twilio(config, sid, {
          Status: next === 'answered' ? 'completed' : 'canceled',
        })
        next = ['completed', 'canceled'].includes(stopped.status) ? 'canceled' : 'unknown'
      }
    } catch {
      if (!call.stale) return // Retry a read or cancellation only, never a dial.
      next = 'unknown'
    }
  }
  await transaction(db, async () => {
    const latest = await callFor(db, id)
    if (!latest || latest.state !== call.state) return
    if (next === call.state)
      await db.query(
        "UPDATE ndr.voice_calls SET expires_at=$2::timestamptz+interval '10 seconds' WHERE conversation=$1",
        [id, now],
      )
    else
      await changeCall(
        db,
        id,
        call,
        next,
        now,
        ['queued', 'ringing', 'answered'].includes(next) ? 10 : undefined,
      )
  })
}
