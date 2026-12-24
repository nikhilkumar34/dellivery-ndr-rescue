import { Failure, withClient, type DB } from './db'
import { history } from './chat'

export type Filters = Partial<
  Record<
    | 'search'
    | 'brand'
    | 'reason'
    | 'language'
    | 'status'
    | 'owner'
    | 'cohort'
    | 'from'
    | 'to'
    | 'overdue'
    | 'page',
    string
  >
>
type Item = {
  id: string | null
  awb: string
  brand: string
  reason: string
  language: string
  owner: string | null
  status: string
  attempted: Date
  contacted: Date | null
  resolved: Date | null
  outcome: string | null
  replied: boolean
  handoff: boolean
  overdue: boolean
  uncertain: boolean
  pending: boolean
  cohort: string
}
export function metrics(rows: Item[], now = Date.now()) {
  const count = (fn: (r: Item) => boolean) => rows.filter(fn).length
  const contacted = count((r) => !!r.contacted)
  const durations = rows
    .filter((r) => r.resolved)
    .map((r) => Math.max(0, +r.resolved! - +r.attempted))
    .sort((a, b) => a - b)
  const mid = Math.floor(durations.length / 2)
  const rescued = count(
    (r) =>
      !!r.contacted && !!r.outcome && ['reattempt', 'payment-mode', 'address'].includes(r.outcome),
  )
  const open = rows.filter((r) => !r.resolved && !['done', 'abuse', 'stopped'].includes(r.status))
  return {
    total: rows.length,
    contacted,
    responded: count((r) => r.replied),
    resolved: durations.length,
    rescued,
    onTime: count((r) => !!r.contacted && +r.contacted - +r.attempted <= 1800000),
    median: durations.length
      ? (durations[mid] + durations[Math.floor((durations.length - 1) / 2)]) / 2
      : null,
    oldest: open.length ? Math.max(0, ...open.map((r) => now - +r.attempted)) : null,
    open: open.length,
    stopped: count((r) => r.status === 'stopped'),
    abuse: count((r) => r.status === 'abuse'),
    handoffs: count((r) => r.handoff),
    uncertain: count((r) => r.uncertain),
    overdue: count((r) => r.overdue),
  }
}

export async function board(filters: Filters) {
  return withClient(async (db) => {
    const {
      rows: [monitor],
    } = await db.query(`SELECT p.succeeded_at,p.started_at,p.failed_at,p.pages,
     min(r.attempted_at) FILTER(WHERE c.id IS NULL AND r.attempted_at>=p.since) AS oldest,
     count(*) FILTER(WHERE c.id IS NULL AND r.attempted_at<p.since)::int AS backlog
     FROM ndr.tenants t LEFT JOIN ndr.polls p ON p.tenant=t.id
     LEFT JOIN ndr.reports r ON r.tenant=t.id LEFT JOIN ndr.conversations c ON c.tenant=t.id AND c.ndr_id=r.ndr_id
     WHERE t.demo GROUP BY p.tenant`)
    const { rows } = await db.query<Item>(
      `SELECT c.id,r.awb,coalesce(c.brand_policy->>'brand',s.brand) AS brand,r.reason,coalesce(c.locale,r.language,'en') AS language,c.owner,
     r.attempted_at AS attempted,c.contacted_at AS contacted,a.resolved,a.outcome,
     coalesce(a.pending,false) AS pending, coalesce(a.uncertain,false) AS uncertain,
     CASE WHEN c.id IS NULL AND r.attempted_at < coalesce(p.since,now()-interval '30 minutes') THEN 'backlog' ELSE 'live' END AS cohort,
     coalesce(c.contacted_at,now()) > r.attempted_at+interval '30 minutes' AS overdue,
     EXISTS(SELECT FROM ndr.messages WHERE conversation=c.id AND actor='customer') AS replied,
     EXISTS(SELECT FROM ndr.timeline WHERE conversation=c.id AND event IN ('handoff','support','claimed')) AS handoff,
     CASE WHEN c.id IS NULL THEN 'queued' WHEN c.owner IS NOT NULL THEN 'claimed'
       WHEN c.state='done' AND EXISTS(SELECT FROM ndr.timeline WHERE conversation=c.id AND event='abuse') THEN 'abuse'
       ELSE c.state END AS status
     FROM ndr.reports r JOIN ndr.shipments s USING(tenant,awb)
     JOIN ndr.tenants t ON t.id=r.tenant AND t.demo
     LEFT JOIN ndr.polls p ON p.tenant=t.id
     LEFT JOIN ndr.conversations c ON c.tenant=t.id AND c.ndr_id=r.ndr_id
     LEFT JOIN LATERAL (
       SELECT min(updated_at) FILTER(WHERE state='verified' AND kind<>'opt-out') AS resolved,
       max(kind) FILTER(WHERE state='verified' AND kind<>'opt-out') AS outcome,
       bool_or(state='pending') AS pending,bool_or(state='review') AS uncertain
       FROM ndr.actions WHERE conversation=c.id
     ) a ON true
     WHERE ($1::date IS NULL OR r.attempted_at>=($1::date::timestamp AT TIME ZONE 'Asia/Kolkata'))
       AND ($2::date IS NULL OR r.attempted_at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
     ORDER BY r.attempted_at DESC,r.ndr_id`,
      [filters.from || null, filters.to || null],
    )
    const cohort = rows.filter(
      (r) => filters.cohort === 'all' || r.cohort === (filters.cohort || 'live'),
    )
    const matches = cohort.filter(
      (r) =>
        (!filters.search ||
          r.awb.toLowerCase().includes(filters.search.trim().toLowerCase()) ||
          r.id?.slice(-6) === filters.search.trim().toLowerCase()) &&
        (!filters.overdue || r.overdue) &&
        (!filters.owner || filters.owner === (r.owner || 'unassigned')) &&
        (['brand', 'reason', 'language', 'status'] as const).every(
          (k) => !filters[k] || filters[k] === r[k],
        ),
    )
    const page = Math.max(0, Math.floor(Number(filters.page) || 0))
    return {
      monitor: monitor ?? null,
      metrics: metrics(matches),
      brands: [...new Set(rows.map((r) => r.brand))].sort(),
      items: matches
        .slice(page * 40, page * 40 + 40)
        .map((r) => ({ ...r, awb: '••••' + r.awb.slice(-4) })),
    }
  })
}
export async function detail(db: DB, id: string) {
  const {
    rows: [c],
  } = await db.query(
    `SELECT c.id,r.awb,coalesce(c.brand_policy->>'brand',s.brand) AS brand,s.brand AS source_brand,
    c.brand_policy AS policy,r.reason,c.locale,c.state,c.version,c.owner,c.customer_confirmed,
   r.attempted_at,r.attempt_no FROM ndr.conversations c JOIN ndr.tenants t ON t.id=c.tenant AND t.demo
   JOIN ndr.reports r ON r.tenant=c.tenant AND r.ndr_id=c.ndr_id
   JOIN ndr.shipments s ON s.tenant=r.tenant AND s.awb=r.awb WHERE c.id=$1`,
    [id],
  )
  if (!c) throw new Failure(404, 'conversation_not_found')
  const { rows: events } = await db.query(
    `SELECT e.event,e.created_at AS at,e.metadata->>'actor' AS actor,
     e.metadata->>'kind' AS kind, e.metadata->>'status' AS status, r.attempt_no,
     e.conversation, left(e.metadata->>'action',8) AS receipt
     FROM ndr.conversations selected
     JOIN ndr.reports origin USING(tenant,ndr_id)
     JOIN ndr.reports r ON r.tenant=origin.tenant AND r.awb=origin.awb
     JOIN ndr.conversations sibling ON sibling.tenant=r.tenant AND sibling.ndr_id=r.ndr_id
     JOIN ndr.timeline e ON e.conversation=sibling.id
     WHERE selected.id=$1 ORDER BY e.id DESC`,
    [id],
  )
  const { rows: actions } = await db.query(
    'SELECT kind,state,updated_at AS at FROM ndr.actions WHERE conversation=$1 ORDER BY created_at DESC',
    [id],
  )
  const { rows: jobs } = await db.query(
    'SELECT kind,due_at AS at FROM ndr.jobs WHERE conversation=$1 ORDER BY due_at',
    [id],
  )
  return { ...c, events, actions, jobs, messages: await history(db, id) }
}
