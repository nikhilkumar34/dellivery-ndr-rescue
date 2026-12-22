import { randomUUID } from 'node:crypto'
import { type DB, Failure, locked, seal, transaction, unseal, withClient } from './db'
import { ingest, provisionDemo, Tms, type Proposal, type Report, type Shipment } from './tms'
import { allowed, confirm, label, opening, propose } from './schedule'

type Action = { id: string; conversation: string; payload: Proposal & { note: string } }
type Case = {
  id: string
  tenant: string
  awb: string
  state: string
  credential: string
  demo: boolean
  proposal: Proposal | null
  version: number
  reason: string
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
  return c
}
async function demoKey(db: DB) {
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
export function start(input?: { key: string; awb: string }) {
  return withClient(async (db) => {
    const tms = new Tms(db, input?.key ?? (await demoKey(db)))
    const r: Report = input ? await tms.find(input.awb) : await tms.demo()
    const snapshot = await tms.shipment(r.awb)
    return transaction(db, async () => {
      await tms.remember()
      await ingest(db, tms.tenant, r)
      const {
        rows: [created],
      } = await db.query(
        `INSERT INTO ndr.conversations(tenant,ndr_id)
        VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id`,
        [tms.tenant, r.ndr_id],
      )
      const {
        rows: [c],
      } = await db.query(
        'SELECT id,state FROM ndr.conversations WHERE tenant=$1 AND ndr_id=$2 FOR UPDATE',
        [tms.tenant, r.ndr_id],
      )
      const conversation_id: string = c.id
      const suppressed = await db.query('SELECT 1 FROM ndr.opt_outs WHERE tenant=$1 AND awb=$2', [
        tms.tenant,
        r.awb,
      ])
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
      if (snapshot.next_attempt || snapshot.status === 'RTO_CONFIRMED') {
        await db.query("UPDATE ndr.conversations SET state='done' WHERE id=$1", [c.id])
        return {
          conversation_id,
          ...(await reply(
            db,
            c.id,
            'This shipment already has a delivery decision. No change was made.',
          )),
        }
      }
      const greeting =
        r.reason_code === 'CUSTOMER_NOT_REACHABLE'
          ? opening
          : r.reason_code === 'FUTURE_DELIVERY_REQUESTED'
            ? 'When would you like your parcel delivered?'
            : 'This delivery needs help from the operations desk. No changes have been made.'
      return { conversation_id, ...(await reply(db, c.id, greeting)) }
    })
  })
}

function matches(s: Shipment, a: Action) {
  const p = a.payload
  return (
    s.status === 'REATTEMPT_SCHEDULED' &&
    s.next_attempt?.date === p.date &&
    s.next_attempt.slot === p.slot &&
    s.timeline.some((t) => t.event === 'REATTEMPT_SCHEDULED' && t.detail?.includes(p.note))
  )
}

async function settle(db: DB, c: Case, a: Action, status: 'verified' | 'review' | 'rejected') {
  return transaction(db, async () => {
    await db.query('UPDATE ndr.actions SET state=$2,updated_at=now() WHERE id=$1', [a.id, status])
    const state = { verified: 'done', review: 'review', rejected: 'open' }[status]
    await db.query('UPDATE ndr.conversations SET state=$2,proposal=NULL WHERE id=$1', [c.id, state])
    await event(db, c.id, status, { action: a.id })
    if (status === 'review')
      await db.query(`INSERT INTO ndr.jobs VALUES($1,'ops_review',now()) ON CONFLICT DO NOTHING`, [
        c.id,
      ])
    const receipt =
      status === 'verified'
        ? `Confirmed! Your delivery is scheduled for ${label(a.payload.date)}, ${a.payload.slot} (IST).`
        : status === 'review'
          ? 'We’re checking the booking with the delivery team. Please don’t book again.'
          : 'That slot could not be booked. Please choose a new date and time.'
    return reply(db, c.id, receipt)
  })
}

// Always check for the durable reference first, including after a process restart.
async function execute(db: DB, c: Case, a: Action, send: typeof fetch) {
  const tms = new Tms(db, unseal(c.credential), send, (status) =>
    event(db, c.id, 'read_retry', { status }),
  )
  for (let attempt = 0; attempt <= 3; attempt++) {
    let current: Shipment
    try {
      current = await tms.shipment(c.awb)
    } catch {
      break
    }
    if (matches(current, a)) return settle(db, c, a, 'verified')
    if (
      current.opted_out ||
      current.next_attempt ||
      current.status === 'RTO_CONFIRMED' ||
      attempt === 3
    )
      break
    if (!allowed(a.payload.date)) return settle(db, c, a, attempt ? 'review' : 'rejected')
    await event(db, c.id, 'write_attempt', { action: a.id, attempt: attempt + 1 })
    try {
      await tms.write(c.awb, a.payload, a.id)
    } catch (e) {
      if (!(e instanceof Failure)) throw e
      await event(db, c.id, 'write_error', { status: e.status })
      if ([400, 422].includes(e.status)) return settle(db, c, a, 'rejected')
      if ([401, 403, 404, 409].includes(e.status)) break
    }
    await new Promise((resolve) => setTimeout(resolve, 200 * 2 ** attempt + Math.random() * 120))
  }
  return settle(db, c, a, 'review')
}

export function turn(id: string, text: string, send: typeof fetch = fetch, mode?: 'demo' | 'eval') {
  return withClient((db) =>
    locked(db, id, async () => {
      const c = await load(db, id)
      if (mode === 'demo' && !c.demo) throw new Failure(404, 'conversation_not_found')
      if (c.state === 'stopped') return silent
      if (c.state === 'writing') return resume(db, c, send)
      if ((c.state === 'done' || c.state === 'review') && !/^stop\b/i.test(text)) {
        const {
          rows: [last],
        } = await db.query(
          "SELECT body FROM ndr.messages WHERE conversation=$1 AND actor='agent' ORDER BY id DESC LIMIT 1",
          [id],
        )
        return { messages: last ? [{ text: unseal(last.body) }] : [] }
      }
      const result = await transaction(db, async () => {
        await message(db, id, 'customer', text)
        if (/^stop\b/i.test(text)) {
          await db.query(
            'INSERT INTO ndr.opt_outs(tenant,awb) VALUES($1,$2) ON CONFLICT DO NOTHING',
            [c.tenant, c.awb],
          )
          await db.query("UPDATE ndr.conversations SET state='stopped' WHERE id=$1", [id])
          await event(db, id, 'suppressed')
          return reply(db, id, 'You have opted out of delivery messages.')
        }
        if (!['CUSTOMER_NOT_REACHABLE', 'FUTURE_DELIVERY_REQUESTED'].includes(c.reason))
          return reply(db, id, 'Please contact the delivery desk for this issue.')
        if (c.state === 'confirm' && c.proposal && confirm(text)) {
          const action: Action = {
            id: randomUUID(),
            conversation: id,
            payload: { ...c.proposal, note: '' },
          }
          action.payload.note = 'Rescue ' + action.id
          await db.query(
            'INSERT INTO ndr.actions(id,conversation,version,payload) VALUES($1,$2,$3,$4)',
            [action.id, id, c.version, action.payload],
          )
          await db.query("UPDATE ndr.conversations SET state='writing' WHERE id=$1", [id])
          await event(db, id, 'confirmed', { version: c.version, action: action.id })
          return action
        }
        const next = propose(text, c.proposal ?? {})
        await db.query(
          'UPDATE ndr.conversations SET proposal=$1,version=version+1,state=$2 WHERE id=$3',
          [next.proposal, next.ready ? 'confirm' : 'open', id],
        )
        await event(db, id, next.ready ? 'proposed' : 'clarification', next.proposal)
        return reply(db, id, next.reply)
      })
      return 'payload' in result ? execute(db, c, result, send) : result
    }),
  )
}
async function resume(db: DB, c: Case, send: typeof fetch) {
  const {
    rows: [action],
  } = await db.query("SELECT * FROM ndr.actions WHERE conversation=$1 AND state='pending'", [c.id])
  return action ? execute(db, c, action, send) : silent
}
export async function recover(only?: string) {
  return withClient(async (db) => {
    const { rows } = await db.query(
      "SELECT conversation FROM ndr.actions WHERE state='pending' AND ($1::uuid IS NULL OR conversation=$1) ORDER BY updated_at LIMIT 10",
      [only ?? null],
    )
    for (const { conversation: id } of rows) {
      await locked(db, id, async () => {
        await resume(db, await load(db, id), fetch)
      })
    }
  })
}
