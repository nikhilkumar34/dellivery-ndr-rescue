import { type DB, Failure, seal, tenantId, transaction } from './db'
import type { Address } from './address'
import type { Language, Reason } from './copy'

export type Report = {
  ndr_id: string
  awb: string
  reason_code: string
  attempt_no: number
  attempted_at: string
  brand: string
  customer?: { preferred_language?: string; phone?: string }
  address?: Partial<Address>
}
type Page = { data: Report[]; next_page: number | null }
export type Slot = 'morning' | 'afternoon' | 'evening'
export type Proposal = { date: string; slot: Slot }
export type Shipment = {
  awb: string
  status: string
  opted_out: boolean
  next_attempt?: Proposal
  address?: Partial<Address>
  payment_mode?: string
  timeline: { event: string; detail: string }[]
}
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const sandbox = 'https://d2fx6o52qv8n2b.cloudfront.net'
const root = () => process.env.TMS_BASE_URL || sandbox
export async function provisionDemo() {
  const r = await fetch(root() + '/v1/sandbox/tenants', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'ndr-chat-demo' }),
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  })
  if (!r.ok) throw new Failure(503, 'demo_unavailable')
  const { api_key } = await r.json()
  if (typeof api_key !== 'string' || !api_key) throw new Failure(503, 'demo_unavailable')
  return api_key as string
}

// Serialize only the reservation, never the HTTP request or a backoff delay.
export async function reserve(db: DB, tenant: string, polling: boolean) {
  return transaction(db, async () => {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [tenant])
    await db.query(
      "DELETE FROM ndr.requests WHERE tenant=$1 AND sent <= clock_timestamp()-interval '60 seconds'",
      [tenant],
    )
    const {
      rows: [stats],
    } = await db.query(
      `
      SELECT count(*)::int AS used,
        extract(epoch FROM min(sent)+interval '60 seconds'-clock_timestamp())*1000 AS wait,
        (SELECT extract(epoch FROM until_at-clock_timestamp())*1000 FROM ndr.cooldowns WHERE tenant=$1) AS retry
      FROM ndr.requests WHERE tenant=$1`,
      [tenant],
    )
    const ms = Math.max(
      Number(stats.retry) || 0,
      stats.used >= (polling ? 24 : 30) ? Number(stats.wait) : 0,
    )
    if (ms > 0) return Math.ceil(ms)
    await db.query('INSERT INTO ndr.requests(tenant) VALUES($1)', [tenant])
    return 0
  })
}

export class Tms {
  readonly tenant: string
  constructor(
    readonly db: DB,
    private key: string,
    private send = fetch,
    private onRetry?: (status: number) => Promise<void>,
  ) {
    this.tenant = tenantId(key)
  }
  synthetic(r: Report) {
    return (
      new URL(root()).origin === sandbox && r.awb.startsWith('DLVS') && r.ndr_id.startsWith('NDRS')
    )
  }
  contactRef(r: Report) {
    // The pilot generator assigns one shared placeholder phone to unrelated
    // synthetic customers. Its shipment ID identifies that simulated customer.
    if (this.synthetic(r)) return tenantId('sandbox-contact:' + this.tenant + ':' + r.awb)
    const phone = r.customer?.phone?.replace(/\D/g, '').slice(-10)
    return phone ? tenantId('contact:' + this.tenant + ':' + phone) : null
  }
  async remember(demo = false) {
    await this.db.query(
      'INSERT INTO ndr.tenants(id,credential,demo) VALUES ($1,$2,$3) ON CONFLICT(id) DO NOTHING',
      [this.tenant, seal(this.key), demo],
    )
  }
  private async request<T>(path: string, body?: object, id?: string, polling = false): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: 'Bearer ' + this.key,
      'Content-Type': 'application/json',
    }
    if (id) headers['Idempotency-Key'] = id
    const started = Date.now()
    for (let n = 0; n < 4; n++) {
      for (;;) {
        const wait = await reserve(this.db, this.tenant, polling)
        if (!wait) break
        if (!polling && Date.now() - started + wait > 12000) throw new Failure(429, 'rate_limited')
        await pause(wait + 10)
      }
      let response: Response | undefined
      try {
        response = await this.send(root() + '/v1' + path, {
          headers,
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(6500),
          method: body ? 'POST' : 'GET',
          body: body ? JSON.stringify(body) : undefined,
        })
        if (response.ok) return (await response.json()) as T
      } catch {
        response = undefined
      }
      const status = response?.status ?? 503
      if (status === 429) {
        const raw = response?.headers.get('retry-after') || '1'
        const seconds = Number.isFinite(Number(raw))
          ? Number(raw)
          : (Date.parse(raw) - Date.now()) / 1000
        await this.db.query(
          `INSERT INTO ndr.cooldowns(tenant,until_at)
          VALUES ($1,clock_timestamp()+$2*interval '1 second')
          ON CONFLICT(tenant) DO UPDATE SET until_at=greatest(ndr.cooldowns.until_at,excluded.until_at)`,
          [this.tenant, Math.max(0, Number.isFinite(seconds) ? seconds : 1)],
        )
      } else if (status < 500 && status !== 408) {
        throw new Failure(
          status,
          status === 401 || status === 403 ? 'invalid_credentials' : 'tms_rejected',
        )
      }
      // A mutation with a missing result must be reconciled by the caller first.
      if (body || n === 3) throw new Failure(status === 429 ? 429 : 503, 'tms_unavailable')
      await this.onRetry?.(status)
      await pause(180 * 2 ** n + Math.random() * 120)
    }
    throw new Failure(503, 'tms_unavailable')
  }
  async find(awb: string) {
    const result = await this.request<Page>('/ndr?awb=' + encodeURIComponent(awb))
    const found = result.data.find((row) => row.awb === awb)
    if (!found) throw new Failure(404, 'shipment_not_found')
    return found
  }
  async *pages() {
    let page: number | null = 1
    const visited = new Set<number>()
    while (page !== null) {
      if (!Number.isSafeInteger(page) || page < 1 || visited.has(page))
        throw new Failure(502, 'invalid_pagination')
      visited.add(page)
      const part: Page = await this.request<Page>(
        '/ndr?status=open&page=' + page + '&per_page=50',
        undefined,
        undefined,
        true,
      )
      yield part.data
      page = part.next_page
    }
  }
  async shipment(awb: string) {
    const v = await this.request<Shipment>('/shipments/' + encodeURIComponent(awb))
    if (v.awb !== awb || typeof v.status !== 'string' || !Array.isArray(v.timeline))
      throw new Failure(502, 'unexpected_shipment')
    return v
  }
  write(awb: string, payload: Proposal & { note: string }, id: string) {
    return this.request<Shipment>(
      '/shipments/' + encodeURIComponent(awb) + '/reattempt',
      payload,
      id,
    )
  }
  async serviceable(pin: string) {
    if (!/^\d{6}$/.test(pin)) return false
    const result = await this.request<{ serviceable: boolean; valid: boolean; pincode: string }>(
      '/pincodes/' + pin,
    )
    if (String(result.pincode) !== pin || typeof result.serviceable !== 'boolean')
      throw new Failure(502, 'pin_lookup_failed')
    return result.valid !== false && result.serviceable
  }
  change(
    awb: string,
    path: 'address' | 'payment-mode' | 'rto' | 'opt-out',
    payload: object,
    id: string,
  ) {
    return this.request<Shipment>('/shipments/' + encodeURIComponent(awb) + '/' + path, payload, id)
  }
  demo(reason: Reason = 'CUSTOMER_NOT_REACHABLE', language: Language = 'en') {
    return this.request<Report>('/sandbox/ndr', {
      reason_code: reason,
      language,
      customer_name: 'Demo Customer',
    })
  }
}

export async function ingest(db: DB, tenant: string, r: Report) {
  await db.query(
    'INSERT INTO ndr.shipments(tenant,awb,brand) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
    [tenant, r.awb, r.brand],
  )
  const result = await db.query(
    `INSERT INTO ndr.reports(tenant,ndr_id,awb,reason,language,attempt_no,attempted_at)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
    [
      tenant,
      r.ndr_id,
      r.awb,
      r.reason_code,
      r.customer?.preferred_language,
      r.attempt_no,
      r.attempted_at,
    ],
  )
  return result.rowCount ?? 0
}

export async function scan(db: DB, key: string) {
  const tms = new Tms(db, key)
  let pages = 0,
    received = 0,
    added = 0
  for await (const batch of tms.pages()) {
    await transaction(db, async () => {
      await tms.remember()
      for (const r of batch) added += await ingest(db, tms.tenant, r)
    })
    pages++
    received += batch.length
  }
  return { pages, received, added }
}
