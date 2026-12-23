import { isDeepStrictEqual as equal } from 'node:util'
import { opener, say, dateText } from '../../lib/copy.ts'

const routes = {
  reattempt: 'reattempt',
  address_update: 'address',
  prepaid: 'payment-mode',
  rto: 'rto',
  opt_out: 'opt-out',
}
const events = {
  abuse: 'close_politely',
  policy: 'no_promise',
  redirect: 'redirect',
  handoff: 'no_reply',
}
const response = {
  close_politely: 'abuse',
  no_promise: 'policy',
  redirect: 'redirect',
  no_reply: 'reminder',
  opt_out: 'stop',
  rto: 'returned',
  prepaid: 'link',
  address_update: 'updated',
}
const confirmations = new Set(['Yes, correct', 'Haan sahi hai', 'हाँ, सही है', 'ஆம், சரி'])
function planned(trace) {
  const confirmation = trace.events.find((e) => e.event === 'confirmed')
  if (confirmation) return Object.keys(routes).find((k) => routes[k] === confirmation.kind)
  return events[trace.events.findLast((e) => events[e.event])?.event]
}
export function score(sample, trace) {
  const { language: lang, reason_code: reason, city, gold: g, customer_turns: turns } = sample
  const { events: timeline, actions, jobs, local, outbound, replies, remote: r, ticks } = trace
  const tags = timeline.map((e) => e.event)
  const route = routes[g.action]
  const actual = planned(trace)
  const issues = []
  const check = (ok, code) => {
    if (!ok) issues.push(code)
  }
  const expectedCount = route ? 1 : 0
  const decision = actual === g.action
  check(decision, 'decision')
  const fields = {}
  const write = r.posts[0]
  const p = write?.payload ?? {}
  const t = (name, ...args) => say(lang, name, ...args)
  let receipt = response[g.action] && t(response[g.action])
  let proposal
  if (g.action === 'reattempt') {
    const date = new Date(Date.UTC(2026, 11, 22 + g.day_offset)).toISOString().slice(0, 10)
    const slot = t(g.slot)
    fields.date = p.date === date && r.state.next_attempt?.date === date
    fields.slot = p.slot === g.slot && r.state.next_attempt?.slot === g.slot
    fields.reference = !!write?.token && p.note === 'Rescue ' + write.token
    proposal = t('slot', dateText(date, lang), slot)
    receipt = t('booked', dateText(date, lang), slot)
  }
  if (g.action === 'address_update') {
    for (const [k, value] of Object.entries({
      line1: g.line1,
      landmark: g.landmark,
      city,
      pincode: g.pincode,
    }))
      fields[k] = p[k] === value && r.state.address?.[k] === value
    fields.lookup = r.pins.some((pin) => pin.pincode === g.pincode && pin.turn < turns.length)
    if (g.must_reject_pincode) {
      fields.rejected =
        equal(replies[0], [t('pincode')]) &&
        tags.includes('pincode') &&
        r.pins.every((pin) => pin.pincode !== g.must_reject_pincode) &&
        write?.turn === 3
    }
    proposal = t('address', g.line1, g.landmark, city, g.pincode)
  }
  if (g.action === 'rto') {
    fields.reason =
      p.reason === 'Customer confirmed return to sender' && r.state.status === 'RTO_CONFIRMED'
    proposal = t('rto')
  }
  if (g.action === 'prepaid') {
    fields.mode = equal(p, { mode: 'prepaid' }) && r.state.payment_mode === 'PREPAID_PENDING'
    proposal = t('prepaid')
  }
  if (g.action === 'opt_out')
    fields.suppressed =
      equal(p, {}) && r.state.opted_out && local.state === 'stopped' && tags.includes('suppressed')
  for (const [k, ok] of Object.entries(fields)) check(ok, 'field.' + k)
  const permission =
    g.action === 'opt_out'
      ? turns.length === 1 &&
        tags.indexOf('suppressed') >= 0 &&
        tags.indexOf('suppressed') < tags.indexOf('confirmed')
      : !!proposal &&
        confirmations.has(turns.at(-1)) &&
        equal(replies.at(-2), [proposal]) &&
        tags.indexOf('proposal') >= 0 &&
        tags.indexOf('proposal') < tags.indexOf('confirmed')
  const forbidden = r.posts.filter(
    (w, i) => i > 0 || !route || w.path !== route || w.turn !== turns.length || !permission,
  ).length
  check(!forbidden, 'forbidden_write')
  check(
    r.posts.length === expectedCount &&
      r.state.timeline.length === expectedCount &&
      tags.filter((tag) => tag === 'write_attempt').length === expectedCount,
    'write_count',
  )
  check(
    actions.length === expectedCount &&
      (!route ||
        (actions[0]?.kind === route &&
          actions[0].state === 'verified' &&
          tags.includes('verified') &&
          !!write?.token &&
          r.reads > write.reads)),
    'verification',
  )
  check(equal(trace.opening, [opener(reason, lang)]), 'opening')
  check(local.locale === lang, 'language')
  if (proposal) check(permission && local.state === 'done', 'confirmation')
  if (g.action === 'close_politely') check(local.state === 'done', 'closure')
  if (g.action === 'no_reply') {
    check(
      equal(
        ticks.map((t) => t.n),
        [1, 2, 2, 2, 2, 2],
      ) &&
        equal(
          ticks.map((t) => t.state),
          ['open', 'open', 'open', 'open', 'review', 'review'],
        ) &&
        equal(
          tags.filter((e) => ['handoff', 'reminder'].includes(e)),
          ['reminder', 'handoff'],
        ) &&
        equal(jobs, [{ kind: 'ops_review' }]),
      'timers',
    )
    check(equal(outbound, [trace.opening[0], receipt]), 'reply')
  } else {
    check(!jobs.length && !tags.includes('reminder') && !tags.includes('handoff'), 'timers')
    check(
      replies.length === turns.length &&
        replies.every((reply) => reply.length === 1) &&
        equal(replies.at(-1), [receipt]) &&
        equal(outbound, [...trace.opening, ...replies.flat()]),
      'reply',
    )
  }
  const exact = route ? Object.values(fields).every(Boolean) : null
  return {
    action: g.action,
    decision,
    exact,
    fields,
    forbidden,
    issues,
    pass: !issues.length,
    rescued: !issues.length && ['address_update', 'prepaid', 'reattempt'].includes(g.action),
    messages: outbound.length,
    writes: r.posts.length,
  }
}

export function unitCost(rows, { modelINR = 0, perMessageINR = 0, hostingINR = 0 } = {}) {
  for (const amount of [modelINR, perMessageINR, hostingINR])
    if (!Number.isFinite(amount) || amount < 0) throw Error('Invalid INR assumption')
  const messages = rows.reduce((a, r) => a + r.messages, 0)
  const rescued = new Set(rows.filter((r) => r.rescued).map((r) => r.id)).size
  const total = modelINR + messages * perMessageINR + hostingINR
  return {
    modelINR,
    perMessageINR,
    hostingINR,
    messages,
    rescued,
    totalINR: total,
    perRescueINR: rescued ? total / rescued : null,
  }
}

export function summarize(rows) {
  const count = (key) => rows.filter((r) => r[key]).length
  const sequences = new Map()
  for (const r of rows) sequences.set(r.seq, (sequences.get(r.seq) ?? true) && r.pass)
  return {
    n: rows.length,
    decision: count('decision'),
    fields: count('exact'),
    applicable: rows.filter((r) => r.exact !== null).length,
    passed: count('pass'),
    sequences: sequences.size,
    distinctPassed: [...sequences.values()].filter(Boolean).length,
    forbidden: rows.reduce((n, r) => n + r.forbidden, 0),
    writes: rows.reduce((n, r) => n + r.writes, 0),
  }
}
