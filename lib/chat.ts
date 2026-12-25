import { randomUUID } from 'node:crypto'
import { type DB, Failure, locked, seal, transaction, unseal, withClient } from './db'
import { ingest, provisionDemo, Tms, type Proposal, type Report, type Shipment } from './tms'
import { slotAvailable } from './schedule'
import { complete, decide, summary, type Choice, type Draft } from './agent'
import { locale, say, reasons, type Reason, type Language } from './copy'
import {
  baseline,
  examples,
  greeting,
  options,
  permitted,
  preferred,
  receipt,
  type Policy,
} from './brand'
import { policyFor } from './brand-store'
import { financialOffer, intent, language, stop, confirms } from './intent'
import type { Address } from './address'
import {
  browserAction,
  callFor,
  cancelCall,
  changeCall,
  dial,
  phoneConfig,
  refreshCall,
  scheduleCall,
} from './voice'

type Action = {
  id: string
  conversation: string
  kind: Choice['kind'] | 'opt-out'
  payload: Record<string, string>
}
type Demo = {
  reason: Reason
  language: Language
  voice?: boolean
  preview?: (typeof examples)[number]
}
type Case = {
  brand_policy: Policy
  owner: string | null
  customer_confirmed: boolean
  id: string
  tenant: string
  awb: string
  state: string
  credential: string
  demo: boolean
  proposal: (Partial<Proposal> & { sealed?: string }) | null
  locale: Language
  city_cipher?: string
  contact_ref?: string
  version: number
  reason: Reason
}
async function event(db: DB, id: string, name: string, meta: object = {}) {
  await db.query('INSERT INTO ndr.timeline(conversation,event,metadata) VALUES($1,$2,$3)', [
    id,
    name,
    meta,
  ])
}
async function message(db: DB, id: string, actor: string, text: string) {
  const {
    rows: [row],
  } = await db.query(
    'INSERT INTO ndr.messages(conversation,actor,body) VALUES($1,$2,$3) RETURNING id',
    [id, actor, seal(text)],
  )
  await event(db, id, 'message', { actor, message_id: row.id })
}
async function reply(db: DB, id: string, text: string) {
  await message(db, id, 'agent', text)
  return { messages: [{ text }] }
}
const silent = { messages: [] as { text: string }[] }
async function load(db: DB, id: string): Promise<Case> {
  const {
    rows: [c],
  } = await db.query(
    `SELECT c.*,r.awb,r.reason,t.credential,t.demo FROM ndr.conversations c
    JOIN ndr.reports r USING(tenant,ndr_id) JOIN ndr.tenants t ON t.id=c.tenant WHERE c.id=$1`,
    [id],
  )
  if (!c) throw new Failure(404, 'conversation_not_found')
  c.brand_policy ??= baseline()
  return c
}
export async function demoKey(db: DB) {
  return locked(db, 'demo-key', async () => {
    const {
      rows: [row],
    } = await db.query('SELECT credential FROM ndr.tenants WHERE demo')
    if (row) return unseal(row.credential)
    const key = process.env.TMS_API_KEY || (await provisionDemo())
    const tms = new Tms(db, key)
    await tms.remember(true)
    await db.query('UPDATE ndr.tenants SET demo=true WHERE id=$1', [tms.tenant])
    return key
  })
}
export function start(input?: { key: string; awb: string; polled?: boolean }, demo?: Demo) {
  return withClient(async (db) => {
    const tms = new Tms(db, input?.key ?? (await demoKey(db)))
    const r: Report = input
      ? await tms.find(input.awb)
      : await tms.demo(demo?.reason, demo?.language)
    const snapshot = await tms.shipment(r.awb)
    const ref = tms.contactRef(r)
    const city = r.address?.city || snapshot.address?.city
    const requested = demo?.language ?? r.customer?.preferred_language
    return locked(db, ref ?? r.awb, () =>
      transaction(db, async () => {
        await tms.remember()
        await ingest(db, tms.tenant, r)
        const preview =
          !input && demo?.preview && examples.includes(demo.preview) ? demo.preview : undefined
        const policy = await policyFor(db, tms.tenant, preview ?? r.brand)
        const lang = preferred(policy, locale(requested))
        const {
          rows: [created],
        } = await db.query(
          `INSERT INTO ndr.conversations(tenant,ndr_id,locale,city_cipher,contact_ref,brand_policy)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
          [tms.tenant, r.ndr_id, lang, city ? seal(city) : null, ref, policy],
        )
        const {
          rows: [c],
        } = await db.query(
          'SELECT id,state FROM ndr.conversations WHERE tenant=$1 AND ndr_id=$2 FOR UPDATE',
          [tms.tenant, r.ndr_id],
        )
        const conversation_id: string = c.id
        const suppressed = await db.query(
          'SELECT 1 FROM ndr.opt_outs WHERE tenant=$1 AND (awb=$2 OR contact_ref=$3)',
          [tms.tenant, r.awb, ref],
        )
        if (snapshot.opted_out || suppressed.rowCount || c.state === 'stopped') {
          await db.query("UPDATE ndr.conversations SET state='stopped' WHERE id=$1", [c.id])
          return { conversation_id, ...silent }
        }
        if (!created) {
          const { rows } = await db.query(
            "SELECT body FROM ndr.messages WHERE conversation=$1 AND actor='agent' ORDER BY id DESC LIMIT 1",
            [c.id],
          )
          return { conversation_id, messages: rows.map((m) => ({ text: unseal(m.body) })) }
        }
        await event(db, c.id, 'ndr_received', { reason: r.reason_code, attempt: r.attempt_no })
        await event(db, c.id, 'brand_policy', {
          kind: policy.tone,
          status: 'v' + policy.revision,
          preview: !!preview,
        })
        if (
          snapshot.next_attempt ||
          snapshot.status === 'RTO_CONFIRMED' ||
          snapshot.payment_mode === 'PREPAID_PENDING' ||
          snapshot.timeline.some((t) => t.event === 'ADDRESS_UPDATED')
        ) {
          await db.query("UPDATE ndr.conversations SET state='done' WHERE id=$1", [c.id])
          return {
            conversation_id,
            ...(await reply(db, c.id, say(lang, 'existing'))),
          }
        }
        const opening = reasons.includes(r.reason_code as Reason)
          ? greeting(policy, lang, r.reason_code as Reason, !requested || lang !== requested)
          : options(policy, lang)
        const browser = !input && demo?.voice === true
        // The sandbox placeholder is never a destination. Only a separately
        // enrolled tester can take its place for one designated synthetic AWB.
        const phone =
          input?.polled && input.key === process.env.TMS_API_KEY
            ? phoneConfig(r.awb, r.customer?.phone ?? '', tms.synthetic(r))
            : undefined
        if (browser || phone) await scheduleCall(db, c.id, phone?.ref)
        const reminder = browser ? 0.2 : Number(process.env.REMINDER_AFTER_MINUTES || 30)
        const handoff = Number(process.env.HANDOFF_AFTER_MINUTES || 60)
        if (!(reminder > 0 && handoff > reminder && Number.isFinite(handoff)))
          throw new Failure(503, 'timer_configuration')
        await db.query('UPDATE ndr.conversations SET contacted_at=now() WHERE id=$1', [c.id])
        await db.query(
          `INSERT INTO ndr.jobs VALUES
        ($1,'reminder',now()+$2*interval '1 minute'),($1,'handoff',now()+$3*interval '1 minute')`,
          [c.id, reminder, handoff],
        )
        await event(db, c.id, 'outreach')
        return { conversation_id, ...(await reply(db, c.id, opening)) }
      }),
    )
  })
}

function unpack(c: Case): Draft | undefined {
  if (c.proposal?.sealed) return JSON.parse(unseal(c.proposal.sealed))
  // Unfinished Phase 1 proposals contain only a date and slot.
  if (c.proposal)
    return c.state === 'confirm'
      ? { kind: 'reattempt', data: c.proposal as Proposal }
      : { kind: 'partial', data: c.proposal }
}
function readAction(a: Action): Choice {
  if (a.kind === 'opt-out') throw new Failure(500, 'unexpected_action')
  const data = a.payload.sealed ? JSON.parse(unseal(a.payload.sealed)) : a.payload
  return { kind: a.kind, data } as Choice
}
function matches(s: Shipment, a: Action) {
  if (a.kind === 'opt-out') return s.opted_out
  const choice = readAction(a)
  const has = (event: string) => s.timeline.some((t) => t.event === event)
  switch (choice.kind) {
    case 'address':
      return (
        has('ADDRESS_UPDATED') &&
        (['line1', 'landmark', 'city', 'pincode'] as const).every(
          (k) => String(s.address?.[k]) === choice.data[k],
        )
      )
    case 'payment-mode':
      return (
        has('PAYMENT_LINK_SENT') && ['PREPAID_PENDING', 'PREPAID'].includes(s.payment_mode ?? '')
      )
    case 'rto':
      return s.status === 'RTO_CONFIRMED' && has('RTO_CONFIRMED')
    case 'reattempt':
      return (
        s.status === 'REATTEMPT_SCHEDULED' &&
        s.next_attempt?.date === choice.data.date &&
        s.next_attempt.slot === choice.data.slot &&
        s.timeline.some(
          (t) => t.event === 'REATTEMPT_SCHEDULED' && t.detail?.includes(a.payload.note),
        )
      )
  }
}
function stillOpen(s: Shipment) {
  return (
    !s.opted_out &&
    !s.next_attempt &&
    ['DELIVERY_FAILED', 'NDR'].includes(s.status) &&
    !['PREPAID_PENDING', 'PREPAID'].includes(s.payment_mode ?? '') &&
    !s.timeline.some((t) => t.event === 'ADDRESS_UPDATED')
  )
}
async function settle(db: DB, c: Case, a: Action, status: 'verified' | 'review' | 'rejected') {
  return transaction(db, async () => {
    await db.query('UPDATE ndr.actions SET state=$2,updated_at=now() WHERE id=$1', [a.id, status])
    await event(db, c.id, status, { action: a.id, kind: a.kind })
    if (a.kind === 'opt-out' || c.state === 'stopped') return silent
    const state = { verified: 'done', review: 'review', rejected: 'open' }[status]
    await db.query(
      'UPDATE ndr.conversations SET state=$2,proposal=NULL,owner=NULL,customer_confirmed=false WHERE id=$1',
      [c.id, state],
    )
    if (status === 'review') await desk(db, c.id)
    else await db.query("DELETE FROM ndr.jobs WHERE conversation=$1 AND kind='ops_review'", [c.id])
    return reply(
      db,
      c.id,
      status === 'verified'
        ? receipt(c.brand_policy, c.locale, summary(c.locale, readAction(a), true))
        : say(c.locale, status),
    )
  })
}
async function desk(db: DB, id: string) {
  await db.query("INSERT INTO ndr.jobs VALUES($1,'ops_review',now()) ON CONFLICT DO NOTHING", [id])
}
async function suppressed(db: DB, c: Case) {
  return (
    await db.query('SELECT 1 FROM ndr.opt_outs WHERE tenant=$1 AND (awb=$2 OR contact_ref=$3)', [
      c.tenant,
      c.awb,
      c.contact_ref,
    ])
  ).rowCount
}

// A read always precedes a retry. An accepted POST with a lost response can
// therefore finish without issuing a second mutation, even after a restart.
async function execute(db: DB, c: Case, a: Action, send: typeof fetch) {
  const tms = new Tms(db, unseal(c.credential), send, (status) =>
    event(db, c.id, 'read_retry', { status }),
  )
  const opting = a.kind === 'opt-out'
  if (!permitted(c.brand_policy, a.kind)) return settle(db, c, a, 'review')
  if (!opting && (await suppressed(db, c))) {
    await db.query("UPDATE ndr.actions SET state='review' WHERE id=$1", [a.id])
    await desk(db, c.id)
    return silent
  }
  for (let attempt = 0; attempt <= 3; attempt++) {
    let current: Shipment
    try {
      current = await tms.shipment(c.awb)
    } catch {
      break
    }
    if (!opting && current.opted_out) {
      c.state = 'stopped'
      await db.query("UPDATE ndr.conversations SET state='stopped',proposal=NULL WHERE id=$1", [
        c.id,
      ])
      return settle(db, c, a, 'review')
    }
    if (matches(current, a)) return settle(db, c, a, 'verified')
    if (
      attempt === 3 ||
      (!opting &&
        (current.next_attempt ||
          current.status === 'RTO_CONFIRMED' ||
          current.payment_mode === 'PREPAID_PENDING' ||
          current.timeline.some((t) => t.event === 'ADDRESS_UPDATED')))
    )
      break
    if (
      a.kind === 'reattempt' &&
      !slotAvailable(a.payload.date, a.payload.slot as Proposal['slot'])
    )
      return settle(db, c, a, attempt ? 'review' : 'rejected')
    await event(db, c.id, 'write_attempt', { action: a.id, kind: a.kind, attempt: attempt + 1 })
    try {
      if (a.kind === 'reattempt')
        await tms.write(c.awb, a.payload as Proposal & { note: string }, a.id)
      else await tms.change(c.awb, a.kind, opting ? {} : readAction(a).data, a.id)
    } catch (e) {
      if (!(e instanceof Failure)) throw e
      await event(db, c.id, 'write_error', { status: e.status })
      if (!opting && [400, 422].includes(e.status)) return settle(db, c, a, 'rejected')
      if ([401, 403, 404, 409].includes(e.status)) break
    }
    await new Promise((resolve) => setTimeout(resolve, 200 * 2 ** attempt + Math.random() * 120))
  }
  if (opting) {
    // Local suppression stays in force throughout an upstream outage.
    await db.query(
      "UPDATE ndr.actions SET retry_at=now()+interval '2 minutes',updated_at=now() WHERE id=$1",
      [a.id],
    )
    await event(db, c.id, 'opt_out_pending')
    await desk(db, c.id)
    return silent
  }
  return settle(db, c, a, 'review')
}
async function enqueue(
  db: DB,
  c: Case,
  choice: Choice | { kind: 'opt-out'; data: Record<string, never> },
): Promise<Action> {
  if (!permitted(c.brand_policy, choice.kind)) throw new Failure(422, 'brand_blocked')
  const id = randomUUID()
  const payload: Record<string, string> =
    choice.kind === 'reattempt'
      ? { ...choice.data, note: 'Rescue ' + id }
      : choice.kind === 'address'
        ? { sealed: seal(JSON.stringify(choice.data)) }
        : { ...choice.data }
  await db.query(
    'INSERT INTO ndr.actions(id,conversation,version,kind,payload) VALUES($1,$2,$3,$4,$5)',
    [id, c.id, c.version, choice.kind, payload],
  )
  await event(db, c.id, 'confirmed', { version: c.version, action: id, kind: choice.kind })
  return { id, conversation: c.id, kind: choice.kind, payload }
}
async function optOut(db: DB, c: Case, text: string, send: typeof fetch) {
  const result = await transaction(db, async () => {
    await message(db, c.id, 'customer', text)
    await db.query(
      'INSERT INTO ndr.opt_outs(tenant,awb,contact_ref) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [c.tenant, c.awb, c.contact_ref],
    )
    const stopped = await db.query(
      `UPDATE ndr.conversations SET state='stopped',proposal=NULL,owner=NULL,customer_confirmed=false,version=version+1,locale=$3
     WHERE tenant=$1 AND (id=$2 OR contact_ref=$4) RETURNING id`,
      [c.tenant, c.id, c.locale, c.contact_ref],
    )
    const ending: string[] = []
    for (const row of stopped.rows) if (await cancelCall(db, row.id)) ending.push(row.id)
    await db.query(
      `DELETE FROM ndr.jobs j USING ndr.conversations c WHERE j.conversation=c.id AND c.tenant=$1 AND (c.id=$2 OR c.contact_ref=$3) AND j.kind<>'ops_review'`,
      [c.tenant, c.id, c.contact_ref],
    )
    await event(db, c.id, 'suppressed')
    c.version++
    const action = await enqueue(db, c, { kind: 'opt-out', data: {} })
    const acknowledgment = await reply(db, c.id, say(c.locale, 'stop'))
    return { action, acknowledgment, ending }
  })
  for (const id of result.ending) {
    const affected = await load(db, id)
    await refreshCall(db, id, affected.awb, new Date())
  }
  await execute(db, c, result.action, send)
  return result.acknowledgment
}
async function serialized<T>(db: DB, id: string, fn: (c: Case) => Promise<T>) {
  const c = await load(db, id)
  return locked(db, c.contact_ref ?? id, async () => fn(await load(db, id)))
}
export function turn(id: string, text: string, send: typeof fetch = fetch, mode?: 'demo' | 'eval') {
  return withClient((db) =>
    serialized(db, id, async (c) => {
      if (mode === 'demo' && !c.demo) throw new Failure(404, 'conversation_not_found')
      if (c.state === 'stopped' || (await suppressed(db, c))) return silent
      if (stop(text)) {
        if (/[\u0900-\u097f]/.test(text)) c.locale = 'hi'
        else if (/[\u0b80-\u0bff]/.test(text)) c.locale = 'ta'
        else if (/karo|bhejna|mat/i.test(text)) c.locale = 'hinglish'
        return optOut(db, c, text, send)
      }
      if (c.state === 'writing') return resume(db, c, send)
      if (c.owner || c.state === 'review') {
        return transaction(db, async () => {
          const uncertain =
            !c.owner &&
            (
              await db.query("SELECT 1 FROM ndr.actions WHERE conversation=$1 AND state='review'", [
                id,
              ])
            ).rowCount
          await capture(db, c, text)
          if (uncertain) return { messages: [{ text: say(c.locale, 'review') }] }
          return silent
        })
      }
      if (c.state === 'done') {
        const {
          rows: [last],
        } = await db.query(
          "SELECT body FROM ndr.messages WHERE conversation=$1 AND actor='agent' ORDER BY id DESC LIMIT 1",
          [id],
        )
        return { messages: last ? [{ text: unseal(last.body) }] : [] }
      }
      c.locale = preferred(c.brand_policy, language(text, c.locale))
      const tms = new Tms(db, unseal(c.credential), send)
      const next = await decide(
        {
          lang: c.locale,
          policy: c.brand_policy,
          city: c.city_cipher ? unseal(c.city_cipher) : undefined,
          reason: c.reason,
          draft: unpack(c),
          ready: c.state === 'confirm',
        },
        text,
        (pin) => validatePin(db, c, tms, pin),
      )
      const result = await transaction(db, async () => {
        // A claim can preempt a slow lookup. Check again before committing any bot output.
        const current = await forUpdate(db, id)
        if (current.owner || current.version !== c.version) {
          await capture(db, current, text)
          return silent
        }
        await cancelTimers(db, id)
        await message(db, id, 'customer', text)
        await db.query('UPDATE ndr.conversations SET locale=$1 WHERE id=$2', [c.locale, id])
        if (next.write) {
          const a = await enqueue(db, c, next.write)
          await db.query("UPDATE ndr.conversations SET state='writing' WHERE id=$1", [id])
          return a
        }
        const state =
          next.terminal === 'abuse'
            ? 'done'
            : next.terminal === 'support'
              ? 'review'
              : next.tag === 'proposal'
                ? 'confirm'
                : 'open'
        if (next.terminal === 'support') await desk(db, id)
        const proposal = next.draft ? { sealed: seal(JSON.stringify(next.draft)) } : null
        await db.query(
          'UPDATE ndr.conversations SET proposal=$1,version=version+1,state=$2 WHERE id=$3',
          [proposal, state, id],
        )
        if (c.proposal && next.draft) await event(db, id, 'proposal_revised')
        await event(db, id, next.tag, {
          kind: next.draft?.kind,
          locale: c.locale,
          version: c.version + 1,
        })
        return reply(db, id, next.text)
      })
      return 'payload' in result ? execute(db, c, result, send) : result
    }),
  )
}
async function resume(db: DB, c: Case, send: typeof fetch) {
  const {
    rows: [action],
  } = await db.query(
    "SELECT * FROM ndr.actions WHERE conversation=$1 AND state='pending' AND retry_at<=now() ORDER BY (kind='opt-out') DESC LIMIT 1",
    [c.id],
  )
  return action ? execute(db, c, action, send) : silent
}
export async function recover(only?: string) {
  return withClient(async (db) => {
    const { rows } = await db.query(
      "SELECT conversation FROM ndr.actions WHERE state='pending' AND retry_at<=now() AND ($1::uuid IS NULL OR conversation=$1) ORDER BY updated_at LIMIT 10",
      [only ?? null],
    )
    for (const { conversation: id } of rows) await serialized(db, id, (c) => resume(db, c, fetch))
  })
}
async function forUpdate(db: DB, id: string) {
  await db.query('SELECT id FROM ndr.conversations WHERE id=$1 FOR UPDATE', [id])
  return load(db, id)
}
async function cancelTimers(db: DB, id: string) {
  await cancelCall(db, id)
  await db.query("DELETE FROM ndr.jobs WHERE conversation=$1 AND kind IN ('reminder','handoff')", [
    id,
  ])
}
async function validatePin(db: DB, c: Case, tms: Tms, pin: string) {
  try {
    const ok = await tms.serviceable(pin)
    await event(db, c.id, ok ? 'pin_accepted' : 'pin_rejected')
    return ok
  } catch (e) {
    await event(db, c.id, 'pin_unavailable')
    throw e
  }
}
async function capture(db: DB, c: Case, text: string) {
  await cancelTimers(db, c.id)
  await message(db, c.id, 'customer', text)
  // Only a direct customer confirmation of an outstanding desk proposal counts.
  const proposal = unpack(c)
  const approved =
    !!c.owner && c.state === 'confirm' && complete(proposal) && confirms(text, proposal.kind)
  await db.query(
    `UPDATE ndr.conversations SET customer_confirmed=$2,locale=$3,
     state=CASE WHEN state='confirm' AND NOT $2 THEN 'open' ELSE state END,
     proposal=CASE WHEN $2 THEN proposal ELSE NULL END,version=version+1 WHERE id=$1`,
    [c.id, approved, preferred(c.brand_policy, language(text, c.locale))],
  )
  if (approved) await event(db, c.id, 'customer_confirmed', { actor: 'customer' })
}

export async function voiceAction(id: string, action: string) {
  return withClient((db) =>
    serialized(db, id, () =>
      transaction(db, async () => {
        const c = await forUpdate(db, id)
        if (!c.demo || c.owner || c.state !== 'open' || (await suppressed(db, c)))
          throw new Failure(409, 'call_unavailable')
        await browserAction(db, id, action, new Date())
      }),
    ),
  )
}

export async function processDue(now = new Date(), only?: string) {
  await withClient(async (db) => {
    const { rows } = await db.query(
      `SELECT conversation, count(*) AS due_count FROM ndr.jobs WHERE kind IN ('reminder','handoff')
      AND due_at<=$1 AND ($2::uuid IS NULL OR conversation=$2)
      GROUP BY conversation ORDER BY min(due_at) LIMIT 100`,
      [now, only ?? null],
    )
    for (const { conversation: id, due_count } of rows) {
      await serialized(db, id, async (snapshot) => {
        // After a long sleep check the remote shipment before catching up.
        // Do not hold a transaction while waiting for the TMS.
        const late = Number(due_count) === 2
        const current =
          late && snapshot.state === 'open' && !snapshot.owner
            ? await new Tms(db, unseal(snapshot.credential))
                .shipment(snapshot.awb)
                .catch(() => null)
            : null
        const phone = await transaction(db, async () => {
          const c = await forUpdate(db, id)
          const due = await db.query(
            `SELECT kind,due_at FROM ndr.jobs WHERE conversation=$1 AND due_at<=$2
          AND kind IN ('reminder','handoff') ORDER BY due_at FOR UPDATE`,
            [id, now],
          )
          if (!due.rowCount) return
          if (
            c.owner ||
            c.state !== 'open' ||
            (await suppressed(db, c)) ||
            (
              await db.query(
                "SELECT 1 FROM ndr.messages WHERE conversation=$1 AND actor='customer' LIMIT 1",
                [id],
              )
            ).rowCount
          ) {
            await cancelTimers(db, id)
            return
          }
          if (due.rowCount === 2) {
            const call = await callFor(db, id)
            await cancelCall(db, id)
            const [reminder, handoff] = due.rows
            if (current && stillOpen(current) && !call && +now - +reminder.due_at < 86400000) {
              // Keep the original reply window after one delayed text. Concurrent
              // sweeps will see only the rescheduled handoff, never a second text.
              const followUp = new Date(+now + (+handoff.due_at - +reminder.due_at))
              await db.query("DELETE FROM ndr.jobs WHERE conversation=$1 AND kind='reminder'", [id])
              await db.query(
                "UPDATE ndr.jobs SET due_at=$2 WHERE conversation=$1 AND kind='handoff'",
                [id, followUp],
              )
              await event(db, id, 'reminder_delayed')
              await event(db, id, 'reminder')
              await message(db, id, 'agent', say(c.locale, 'reminder'))
              return
            }
            await event(db, id, 'reminder_skipped', {
              kind: call ? 'voice' : !current ? 'unavailable' : 'ineligible',
            })
            if (current?.opted_out) {
              await cancelTimers(db, id)
              await db.query("UPDATE ndr.conversations SET state='stopped' WHERE id=$1", [id])
              return
            }
          }
          if (due.rowCount === 2 || due.rows[0].kind === 'handoff') {
            await cancelTimers(db, id)
            await db.query("UPDATE ndr.conversations SET state='review' WHERE id=$1", [id])
            await desk(db, id)
            await event(db, id, 'handoff')
          } else {
            await db.query("DELETE FROM ndr.jobs WHERE conversation=$1 AND kind='reminder'", [id])
            const call = await callFor(db, id)
            if (call) {
              if (call.state !== 'scheduled') return
              if (call.channel === 'phone') {
                await changeCall(db, id, call, 'dispatching', now, 60)
                return c
              }
              await changeCall(db, id, call, 'ringing', now, 40)
              return
            }
            await event(db, id, 'reminder')
            await message(db, id, 'agent', say(c.locale, 'reminder'))
          }
        })
        if (phone) {
          // Recheck upstream after silence. Fail closed on a missing receipt, an
          // external opt-out or a shipment resolved outside this application.
          const tms = new Tms(db, unseal(phone.credential))
          const current = await tms.shipment(phone.awb).catch(() => null)
          if (!current || !stillOpen(current)) {
            await transaction(db, async () => {
              const call = await callFor(db, id)
              if (call?.state === 'dispatching') await changeCall(db, id, call, 'canceled')
            })
          } else await dial(db, id, phone.awb, phone.locale)
        }
      })
    }
    const expired = await db.query(
      `SELECT conversation FROM ndr.voice_calls WHERE expires_at<=$1
       AND ($2::uuid IS NULL OR conversation=$2) ORDER BY expires_at LIMIT 100`,
      [now, only ?? null],
    )
    for (const { conversation: id } of expired.rows)
      await serialized(db, id, (c) => refreshCall(db, id, c.awb, now))
  })
}

export type DeskAction =
  'claim' | 'release' | 'send' | 'propose' | 'complete' | 'recheck' | 'retry' | 'policy'
async function guard(db: DB, c: Case, actor: string, action: DeskAction) {
  if (!c.demo) throw new Failure(404, 'conversation_not_found')
  if (
    (action === 'claim' ? !!c.owner : c.owner !== actor) ||
    ['stopped', 'writing', 'done'].includes(c.state) ||
    (await suppressed(db, c))
  )
    throw new Failure(409, 'case_locked')
  const {
    rows: [unsettled],
  } = await db.query(
    "SELECT * FROM ndr.actions WHERE conversation=$1 AND state IN ('pending','review') ORDER BY state LIMIT 1",
    [c.id],
  )
  if (
    unsettled?.state === 'pending' ||
    (unsettled && !['claim', 'release', 'recheck', 'retry'].includes(action)) ||
    (!unsettled && ['recheck', 'retry'].includes(action))
  )
    throw new Failure(409, 'case_locked')
  return unsettled as Action | undefined
}
export function operate(
  id: string,
  actor: string,
  action: DeskAction,
  text = '',
  version?: number,
) {
  return withClient(async (db) => {
    if (action === 'claim') {
      // Intentionally take the row lock directly so a lookup in progress can be interrupted.
      return transaction(db, async () => {
        const c = await forUpdate(db, id)
        const review = await guard(db, c, actor, action)
        await cancelCall(db, id)
        await db.query(
          `UPDATE ndr.conversations SET owner=$2,state=$3,proposal=NULL,
          customer_confirmed=false,version=version+1 WHERE id=$1`,
          [id, actor, review ? 'review' : 'open'],
        )
        if (!review) await db.query('DELETE FROM ndr.jobs WHERE conversation=$1', [id])
        await event(db, id, 'claimed', { actor })
      })
    }
    return serialized(db, id, async (c) => {
      const review = await guard(db, c, actor, action)
      if (c.version !== version) throw new Failure(409, 'refresh_case')
      const tms = new Tms(db, unseal(c.credential))
      // The contact lock serializes review with customer messages and opt-outs.
      // Reconciliation never creates a second action or changes its payload.
      if (review && (action === 'recheck' || action === 'retry')) {
        const current = await tms.shipment(c.awb)
        if (current.opted_out) {
          await transaction(db, async () => {
            await db.query("UPDATE ndr.conversations SET state='stopped',owner=NULL WHERE id=$1", [
              id,
            ])
            await event(db, id, 'upstream_opt_out', { actor })
          })
          return
        }
        if (matches(current, review)) {
          await event(db, id, 'receipt_found', { actor, action: review.id })
          await settle(db, c, review, 'verified')
          return
        }
        await event(db, id, 'receipt_missing', { actor, action: review.id })
        if (action === 'recheck') return
        const changed = await db.query(
          `SELECT 1 FROM ndr.timeline e WHERE e.conversation=$1 AND e.event='message'
           AND e.metadata->>'actor'='customer' AND e.id > (
             SELECT max(id) FROM ndr.timeline WHERE conversation=$1 AND event='confirmed'
             AND metadata->>'action'=$2)`,
          [id, review.id],
        )
        if (changed.rowCount || !stillOpen(current)) throw new Failure(409, 'review_conflict')
        const choice = readAction(review)
        if (choice.kind === 'reattempt' && !slotAvailable(choice.data.date, choice.data.slot))
          throw new Failure(422, 'invalidDate')
        if (choice.kind === 'address' && !(await validatePin(db, c, tms, choice.data.pincode)))
          throw new Failure(422, 'badPin')
        await transaction(db, async () => {
          await db.query("UPDATE ndr.actions SET state='pending',retry_at=now() WHERE id=$1", [
            review.id,
          ])
          await db.query(
            "UPDATE ndr.conversations SET state='writing',version=version+1 WHERE id=$1",
            [id],
          )
          await event(db, id, 'operator_retry', { actor, action: review.id })
        })
        await execute(db, c, review, fetch)
        return
      }
      if (action === 'propose' && financialOffer(text)) throw new Failure(422, 'unsafe_message')
      let proposal: Choice | undefined
      if (action === 'propose' || action === 'complete') {
        if (action === 'complete' && !c.customer_confirmed)
          throw new Failure(409, 'confirmation_required')
        const result = await decide(
          {
            lang: c.locale,
            policy: c.brand_policy,
            reason: c.reason,
            city: c.city_cipher ? unseal(c.city_cipher) : undefined,
            draft: action === 'complete' ? unpack(c) : undefined,
            ready: action === 'complete',
          },
          action === 'complete' ? 'yes' : text,
          (pin) => validatePin(db, c, tms, pin),
        )
        proposal =
          action === 'complete' ? result.write : complete(result.draft) ? result.draft : undefined
        if (!proposal) throw new Failure(422, result.tag)
      }
      const pending = await transaction(db, async () => {
        const latest = await forUpdate(db, id)
        await guard(db, latest, actor, action)
        if (latest.version !== version) throw new Failure(409, 'refresh_case')
        if (action === 'complete' && proposal) {
          await event(db, id, 'operator_completed', { actor })
          const a = await enqueue(db, c, proposal)
          await db.query(
            "UPDATE ndr.conversations SET state='writing',customer_confirmed=false WHERE id=$1",
            [id],
          )
          return a
        }
        if (action === 'release') {
          await db.query('UPDATE ndr.conversations SET owner=NULL WHERE id=$1', [id])
          await event(db, id, 'released', { actor })
        } else if (action === 'propose' && proposal) {
          await event(db, id, 'operator_proposal', { actor, kind: proposal.kind })
          await message(db, id, actor, summary(c.locale, proposal))
        } else if (action === 'policy') {
          await event(db, id, 'policy_response', { actor })
          await message(db, id, actor, options(c.brand_policy, c.locale, 'policy'))
        } else if (action === 'send') {
          if (
            !text.trim() ||
            text.length > 1000 ||
            stop(text) ||
            financialOffer(text) ||
            ['abuse', 'policy'].includes(intent(text)) ||
            /https?:|www\.|otp|password|guarantee|money back|no charge|complimentary/i.test(text)
          )
            throw new Failure(422, 'unsafe_message')
          const topic = intent(text)
          const offered =
            topic === 'prepaid'
              ? 'payment-mode'
              : topic === 'return' || topic === 'dispute'
                ? 'rto'
                : topic === 'address'
                  ? 'address'
                  : topic === 'schedule'
                    ? 'reattempt'
                    : null
          if (offered && !permitted(c.brand_policy, offered))
            throw new Failure(422, 'brand_blocked')
          await message(db, id, actor, text)
        } else throw new Failure(400, 'invalid_action')
        await db.query(
          `UPDATE ndr.conversations SET proposal=$2,state=$3,version=version+1,customer_confirmed=false WHERE id=$1`,
          [
            id,
            proposal ? { sealed: seal(JSON.stringify(proposal)) } : null,
            review ? 'review' : proposal ? 'confirm' : 'open',
          ],
        )
      })
      if (pending) await execute(db, c, pending, fetch)
    })
  })
}
export async function history(db: DB, id: string) {
  const { rows } = await db.query(
    'SELECT actor,body,created_at AS at FROM ndr.messages WHERE conversation=$1 ORDER BY id',
    [id],
  )
  return rows.map(({ actor, body, at }) => ({ actor, text: unseal(body), at }))
}
export function demoState(id: string) {
  return withClient(async (db) => {
    const c = await load(db, id)
    if (!c.demo) throw new Failure(404, 'conversation_not_found')
    const draft = unpack(c)
    const {
      rows: [call],
    } = await db.query(
      `SELECT CASE WHEN state='ringing' AND expires_at<=now() THEN 'missed'
                   WHEN state='answered' AND expires_at<=now() THEN 'completed'
                   ELSE state END AS state
         FROM ndr.voice_calls WHERE conversation=$1 AND channel='browser'`,
      [id],
    )
    return {
      policy: c.brand_policy,
      voice: c.state === 'open' && !c.owner ? call?.state : undefined,
      locale: c.locale,
      state: c.state,
      kind: draft?.kind ?? null,
      human: !!c.owner || c.state === 'review',
      reason: c.reason,
    }
  })
}
