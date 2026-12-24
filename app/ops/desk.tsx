'use client'
import { useEffect, useState, useRef } from 'react'
import {
  Package,
  LogOut,
  ExternalLink,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  LifeBuoy,
  Send,
  MessagesSquare,
  ArrowRight,
  ListFilter,
  UserRoundCheck,
  LockKeyhole,
} from 'lucide-react'
import type { Filters, board } from '../../lib/board'
import { names, languages, reasons } from '../../lib/copy'
import type { Policy } from '../../lib/brand'
import BrandSettings from './brand-settings'

type Board = Awaited<ReturnType<typeof board>> & { actor: string }
type Log = {
  attempt_no: number
  receipt?: string
  conversation: string
  at: string
  actor?: string
  event: string
  kind?: string
  status?: string
}
type Detail = {
  id: string
  awb: string
  brand: string
  policy: Policy | null
  source_brand: string
  reason: string
  locale: string
  state: string
  owner: string | null
  customer_confirmed: boolean
  version: number
  attempt_no: number
  attempted_at: string
  messages: { text: string; actor: string; at: string }[]
  events: Log[]
  actions: { state: string; kind: string; at: string }[]
  jobs: { kind: string; at: string }[]
}
const labels: Record<string, string> = {
  CUSTOMER_NOT_REACHABLE: 'Unreachable',
  FUTURE_DELIVERY_REQUESTED: 'Later delivery',
  ADDRESS_ISSUE: 'Address issue',
  COD_NOT_READY: 'Cash unavailable',
  CUSTOMER_REFUSED: 'Refused',
  open: 'Open',
  confirm: 'Confirming',
  writing: 'Writing',
  done: 'Closed',
  stopped: 'Opted out',
  review: 'Needs review',
  claimed: 'Claimed',
  queued: 'Queued',
  abuse: 'Abuse closed',
  'payment-mode': 'Prepaid link',
  reattempt: 'Reattempt',
  address: 'Address update',
  rto: 'Return',
  unassigned: 'Unassigned',
  ...Object.fromEntries(languages.map((k, i) => [k, names[i]])),
}
const label = (k: string) =>
  labels[k] ?? k.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())
const time = (d?: string | Date) =>
  d
    ? new Date(d).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Kolkata',
      })
    : '—'
const duration = (n: number | null) =>
  n === null
    ? '—'
    : n < 60000
      ? '<1 min'
      : n < 3600000
        ? Math.round(n / 60000) + ' min'
        : (n / 3600000).toFixed(1) + ' h'
const percent = (n: number, d: number) => (d ? +((n * 100) / d).toFixed(1) + '%' : '—')
const errors: Record<string, string> = {
  invalid_code: 'Check your desk access code.',
  review_conflict:
    'The shipment or customer request changed. Keep the write on hold and investigate with dispatch.',
  case_locked: 'Another operator owns this case or it is locked for verification.',
  refresh_case: 'The chat changed. Review the latest message before retrying.',
  unsafe_message: 'Remove financial offers, links or sensitive requests.',
  brand_blocked: 'This action is disabled for this brand. Check the allowed actions.',
  badPin: 'This PIN is not serviceable.',
  invalidDate: 'Choose today through day three, excluding Sundays.',
  pinDown: 'The PIN service is unavailable. Retry shortly.',
  confirmation_required: 'Wait for the customer to confirm.',
  temporarily_unavailable: 'Service unavailable. Retrying the connection.',
}
async function request(action: string, body: object = {}) {
  const res = await fetch('/api/ops', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...body }),
  })
  const result = await res.json()
  if (!res.ok) throw new Error(result.error)
  return result
}
function Logo() {
  return (
    <div className="brand">
      <Package strokeWidth={2.5} />
      dellivery<span>.</span>
    </div>
  )
}
export default function Desk() {
  const [data, setData] = useState<Board | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [selected, select] = useState('')
  const [filters, set] = useState<Filters>({})
  const [loading, busy] = useState(false)
  const [auth, setAuth] = useState<boolean | null>(null)
  const [error, fail] = useState('')
  const [offline, network] = useState(false)
  const [advanced, expand] = useState(false)
  const [refresh, reload] = useState(0)
  const [text, write] = useState('')
  const [proposal, propose] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  function clear() {
    setAuth(false)
    setData(null)
    setDetail(null)
    select('')
    write('')
    set({})
    fail('')
    network(false)
  }
  useEffect(() => {
    if (auth === false || loading) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    async function sync() {
      try {
        const [result, chat] = await Promise.all([
          request('board', { filters }),
          selected ? request('detail', { id: selected }) : null,
        ])
        if (!active) return
        setAuth(true)
        setData(result)
        network(false)
        if (!selected && result.items[0]?.id) select(result.items[0].id)
        else setDetail(chat)
      } catch (e) {
        if (!active) return
        if ((e as Error).message === 'login_required') {
          clear()
          return
        }
        network(true)
      }
      if (active) timer = setTimeout(sync, 4500)
    }
    const debounce = setTimeout(sync, filters.search ? 200 : 0)
    return () => {
      active = false
      clearTimeout(debounce)
      clearTimeout(timer)
    }
  }, [auth, selected, filters, loading, refresh])
  useEffect(() => {
    const box = scroll.current
    if (box) box.scrollTop = box.scrollHeight
  }, [detail?.messages.length, detail?.id])
  async function act(action: string, key?: string) {
    busy(true)
    fail('')
    try {
      if (action === 'login') {
        await request(action, { key })
        setAuth(true)
      } else if (action === 'logout') {
        await request(action)
        clear()
      } else {
        const updated = await request(action, { id: selected, text, version: detail?.version })
        setDetail(updated)
        write('')
        propose(false)
      }
    } catch (e) {
      const msg = (e as Error).message
      if (msg === 'login_required') clear()
      else
        fail(
          errors[msg] ??
            (action === 'propose'
              ? 'Provide a complete time, address, prepaid or return request.'
              : 'Could not complete this request. Try again.'),
        )
    } finally {
      busy(false)
    }
  }
  function choose(id: string) {
    setDetail(null)
    select(id)
    write('')
    propose(false)
    fail('')
  }
  function filter(k: keyof Filters, v: string) {
    set((prev) => ({ ...prev, page: '0', [k]: v }))
    choose('')
  }
  function dropdown(k: keyof Filters, title: string, values: readonly string[]) {
    return (
      <select
        aria-label={title}
        value={filters[k] || ''}
        onChange={(e) => filter(k, e.target.value)}
      >
        <option value="">{title}</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {label(v)}
          </option>
        ))}
      </select>
    )
  }
  if (!auth || !data)
    return (
      <div className="ops op-login">
        <div className="op-card">
          <Logo />
          <div className="op-art" />
          <div className="op-kicker">NDR RESCUE</div>
          <h1>Operations desk</h1>
          {auth === false ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void act('login', String(new FormData(e.currentTarget).get('key')))
              }}
            >
              <label>
                Operator access code
                <input
                  autoComplete="current-password"
                  name="key"
                  type="password"
                  required
                  placeholder="Enter your code"
                />
              </label>
              <button className="op-primary" disabled={loading}>
                <LockKeyhole size={16} />
                Sign in <ArrowRight size={16} />
              </button>
            </form>
          ) : (
            <div>{offline ? 'Connection unavailable. Retrying…' : 'Connecting to the desk…'}</div>
          )}
          {error && <div role="alert">{error}</div>}
          <a href="/">Back to customer chat</a>
        </div>
      </div>
    )
  const m = data.metrics,
    page = Number(filters.page || 0)
  const mine = detail?.owner === data.actor
  const reviewing = detail?.actions.some((a) => a.state === 'review')
  const locked =
    !!detail &&
    (['done', 'stopped', 'writing'].includes(detail.state) ||
      detail.actions.some((a) => a.state === 'pending'))
  const track = data.monitor
  const metrics = [
    [
      MessagesSquare,
      'Contacted',
      m.contacted,
      m.responded + ' replied · ' + m.onTime + '/' + m.total + ' on time',
    ],
    [CheckCircle2, 'Resolved', m.resolved, 'of ' + m.total + ' reports'],
    [
      LifeBuoy,
      'Rescued',
      percent(m.rescued, m.contacted),
      m.rescued + '/' + m.contacted + ' · provisional',
    ],
    [Clock, 'Median resolution', duration(m.median), 'From failed attempt'],
  ] as const
  return (
    <div className="ops">
      <div className="op-bar">
        <Logo />
        <div className="op-title">Operations desk</div>
        <span className={offline ? 'op-bad' : 'op-live'}>{offline ? 'Reconnecting' : 'Live'}</span>
        <a href="/" target="_blank" rel="noreferrer">
          Customer chat <ExternalLink size={14} />
        </a>
        <b>{data.actor}</b>
        <button
          title="Sign out"
          aria-label="Sign out"
          onClick={() => act('logout')}
          disabled={loading}
        >
          <LogOut size={17} />
        </button>
      </div>
      <div className="op-wrap">
        <div className="op-head">
          <div>
            <div className="op-kicker">NDR RESCUE / PILOT</div>
            <h1>Delivery recovery</h1>
          </div>
          <div className="op-right">
            <select
              aria-label="Cohort"
              value={filters.cohort || 'live'}
              onChange={(e) => filter('cohort', e.target.value)}
            >
              <option value="live">Live cases</option>
              <option value="backlog">Seed backlog</option>
              <option value="all">All reports</option>
            </select>
            <input
              type="date"
              aria-label="From date IST"
              value={filters.from || ''}
              onChange={(e) => filter('from', e.target.value)}
            />
            <span>–</span>
            <input
              type="date"
              aria-label="To date IST"
              value={filters.to || ''}
              onChange={(e) => filter('to', e.target.value)}
            />
            <button aria-label="Refresh" onClick={() => reload((n) => n + 1)}>
              <RefreshCw size={16} />
            </button>
          </div>
        </div>
        <div className="op-stats">
          {metrics.map(([Icon, name, val, sub]) => (
            <div key={name}>
              <Icon size={19} />
              <span>{name}</span>
              <strong>{val}</strong>
              <small>{sub}</small>
            </div>
          ))}
        </div>
        <div className="op-monitor">
          <BrandSettings request={request} label={label} active={detail?.brand} />
          <span>
            {m.open} unresolved · oldest {duration(m.oldest)}
          </span>
          <span>
            {m.handoffs} {m.handoffs === 1 ? 'handoff' : 'handoffs'}
          </span>
          <span>{m.stopped} opt-outs</span>
          <span>{m.abuse} abuse</span>
          <span>{m.uncertain} uncertain writes</span>
          <details>
            <summary>
              Poll{' '}
              {track?.failed_at && (!track.succeeded_at || track.failed_at > track.succeeded_at)
                ? 'delayed'
                : track?.started_at &&
                    (!track.succeeded_at || track.started_at > track.succeeded_at)
                  ? 'in progress'
                  : time(track?.succeeded_at)}{' '}
              · IST
            </summary>
            <div>
              Last success {time(track?.succeeded_at)} IST · {track?.pages ?? 0} pages
              <br />
              Oldest awaiting outreach {time(track?.oldest)}
              <br />
              Historical backlog {track?.backlog ?? 0}
            </div>
          </details>
        </div>
        <div className="op-grid">
          <div className="op-pane op-list">
            <div className="op-section">
              Queue <span>{m.total}</span>
              <button disabled={loading} onClick={() => expand(!advanced)}>
                <ListFilter size={16} />
                Filters
              </button>
            </div>
            <div className="op-controls">
              <label>
                <Search size={16} />
                <input
                  placeholder="Search by AWB or chat code"
                  aria-label="Search by AWB or chat code"
                  value={filters.search || ''}
                  onChange={(e) => filter('search', e.target.value)}
                />
              </label>
              {dropdown('status', 'All statuses', [
                'open',
                'confirm',
                'claimed',
                'review',
                'writing',
                'done',
                'stopped',
                'abuse',
                'queued',
              ])}
              {advanced && (
                <>
                  {dropdown('brand', 'All brands', data.brands)}
                  {dropdown('reason', 'All reasons', reasons)}
                  {dropdown('language', 'Languages', languages)}
                  {dropdown('owner', 'All owners', ['unassigned', 'Desk 1', 'Desk 2'])}
                  <label>
                    <input
                      type="checkbox"
                      checked={!!filters.overdue}
                      onChange={(e) => filter('overdue', e.target.checked ? 'true' : '')}
                    />
                    Overdue ({m.overdue})
                  </label>
                </>
              )}
              {Object.entries(filters).some(([k, v]) => k !== 'page' && v) && (
                <button
                  onClick={() => {
                    set({})
                    choose('')
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
            <div className="op-rows">
              {data.items.map((r, i) => (
                <button
                  key={r.id || i}
                  disabled={loading || !r.id}
                  className={r.id === selected ? 'selected' : ''}
                  onClick={() => choose(r.id!)}
                >
                  <div>
                    <b>{r.brand}</b> <span className={'op-tag ' + r.status}>{label(r.status)}</span>
                  </div>
                  <div>
                    {label(r.reason)} · {label(r.language)}
                    {r.owner ? ' · ' + r.owner : ''}
                  </div>
                  <div>
                    <small>
                      {r.awb}
                      {r.id && ' · ' + r.id.slice(-6).toUpperCase()}
                      {r.overdue ? ' · Late' : ''}
                    </small>
                    <small>{time(r.attempted)}</small>
                  </div>
                </button>
              ))}
              {!data.items.length && <div className="op-empty">No matching shipments</div>}
            </div>
            {m.total > 40 && (
              <div className="op-pages">
                <button disabled={!page} onClick={() => filter('page', String(page - 1))}>
                  <ChevronLeft size={16} />
                </button>{' '}
                Page {page + 1} of {Math.ceil(m.total / 40)}{' '}
                <button
                  disabled={(page + 1) * 40 >= m.total}
                  onClick={() => filter('page', String(page + 1))}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
          {detail ? (
            <>
              <div className="op-pane op-convo">
                <div className="op-section">
                  <div>
                    {detail.brand}
                    <small>
                      {detail.awb} · {label(detail.locale)}
                    </small>
                  </div>
                  <a
                    title="Open this demo as customer"
                    aria-label="Open this demo as customer"
                    href={'/#chat=' + detail.id}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={16} />
                  </a>
                  {!locked &&
                    (mine ? (
                      <button disabled={loading} onClick={() => act('release')}>
                        Release
                      </button>
                    ) : detail.owner ? (
                      <span>{detail.owner}</span>
                    ) : (
                      <button
                        className="op-primary"
                        disabled={loading || offline}
                        onClick={() => act('claim')}
                      >
                        <UserRoundCheck size={15} />
                        Take over
                      </button>
                    ))}
                </div>
                <div ref={scroll} className="op-chat">
                  {detail.messages.map((msg, i) => (
                    <div key={i} className={msg.actor === 'customer' ? 'customer' : ''}>
                      <small>
                        {label(msg.actor)} · {time(msg.at)}
                      </small>
                      <div>{msg.text}</div>
                    </div>
                  ))}
                </div>
                {error && <div role="alert">{error}</div>}
                {mine && !locked ? (
                  <div className="op-composer">
                    {reviewing ? (
                      <>
                        <small className="op-receipt" role="status">
                          {detail.events.find((e) => e.conversation === detail.id)?.event ===
                          'receipt_missing'
                            ? 'No matching receipt yet. Check for customer changes before retrying.'
                            : 'Write unverified. Check the shipment before retrying the original confirmed change.'}
                        </small>
                        <button
                          className="op-primary"
                          disabled={loading || offline}
                          onClick={() => act('recheck')}
                        >
                          Check TMS receipt
                        </button>
                        <button
                          disabled={loading || offline}
                          onClick={() => {
                            if (
                              window.confirm(
                                'Retry the original change with the same idempotency key?',
                              )
                            )
                              void act('retry')
                          }}
                        >
                          Retry original change
                        </button>
                      </>
                    ) : detail.customer_confirmed ? (
                      <button
                        className="op-primary"
                        disabled={loading || offline}
                        onClick={() => act('complete')}
                      >
                        Complete confirmed change
                      </button>
                    ) : (
                      <>
                        <div>
                          <button aria-pressed={!proposal} onClick={() => propose(false)}>
                            Reply
                          </button>
                          <button aria-pressed={proposal} onClick={() => propose(true)}>
                            Propose change
                          </button>
                        </div>
                        {proposal && (
                          <small>
                            Allowed changes include{' '}
                            {detail.policy?.actions.map(label).join(', ') ?? 'all standard actions'}
                            . The customer must confirm.
                          </small>
                        )}
                        {detail.state === 'confirm' && (
                          <small>
                            Waiting for confirmation. Another message cancels this proposal.
                          </small>
                        )}
                        <textarea
                          value={text}
                          maxLength={1000}
                          onChange={(e) => write(e.target.value)}
                          placeholder={proposal ? 'Tomorrow evening' : 'Write a reply…'}
                        />
                        {!proposal && !text.trim() && (
                          <button
                            disabled={loading || offline}
                            onClick={() => {
                              if (
                                window.confirm(
                                  'Send the approved reply declining refunds, discounts and free delivery?',
                                )
                              )
                                void act('policy')
                            }}
                          >
                            Send policy reply
                          </button>
                        )}
                        <button
                          className="op-primary"
                          disabled={loading || offline || !text.trim()}
                          onClick={() => act(proposal ? 'propose' : 'send')}
                        >
                          <Send size={15} />
                          {proposal ? 'Send for confirmation' : 'Send reply'}
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="op-foot">
                    {locked
                      ? 'Read only · ' + label(detail.state)
                      : detail.owner
                        ? 'Assigned to ' + detail.owner
                        : detail.state === 'review'
                          ? 'Waiting for an operator'
                          : 'Assistant active · Take over to reply'}
                  </div>
                )}
              </div>
              <div className="op-pane op-trail">
                <div className="op-section">Shipment timeline</div>
                <div className="op-summary">
                  {label(detail.reason)}
                  <small>
                    Attempt {detail.attempt_no ?? '—'} · {time(detail.attempted_at)} IST
                  </small>
                  {detail.policy && (
                    <>
                      <small>
                        {label(detail.policy.tone)} · v{detail.policy.revision} ·{' '}
                        {detail.policy.languages.map(label).join(' / ')}
                      </small>
                      <small>{detail.policy.actions.map(label).join(' · ')}</small>
                      {detail.source_brand !== detail.brand && (
                        <small>Demo preview · TMS brand {detail.source_brand}</small>
                      )}
                    </>
                  )}
                  {detail.actions.map((a, i) => (
                    <strong key={i}>
                      {label(a.kind)} · {label(a.state)}
                    </strong>
                  ))}
                  {detail.jobs.map((j) => (
                    <small key={j.kind}>
                      {label(j.kind)} · {time(j.at)}
                    </small>
                  ))}
                </div>
                <div className="op-events">
                  {detail.events.map((ev, i) => (
                    <div key={i}>
                      <b>
                        {label(ev.event)}
                        {ev.kind ? ' · ' + label(ev.kind) : ''} {ev.status}
                      </b>
                      <small>
                        Attempt {ev.attempt_no ?? '—'} · {ev.actor ? label(ev.actor) : 'System'} ·{' '}
                        {time(ev.at)}
                        {ev.receipt && ' · #' + ev.receipt}
                        {ev.conversation !== detail.id && (
                          <button onClick={() => choose(ev.conversation)}>Open chat</button>
                        )}
                      </small>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="op-empty op-pane">
              {selected ? 'Loading case…' : 'Select a conversation to review its history.'}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
