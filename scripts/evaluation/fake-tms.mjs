// This module has no access to the sample labels. Each case has an independent
// sandbox tenant, shipment, serviceability history and remote mutation ledger.
import { randomUUID } from 'node:crypto'

export function sandbox() {
  const tenants = new Map()
  function create({ reason_code, language, brand, city }) {
    const key = randomUUID(),
      awb = 'TEST-' + randomUUID()
    const report = {
      awb,
      ndr_id: randomUUID(),
      brand,
      reason_code,
      attempted_at: '2026-12-22T05:15:00Z',
      attempt_no: 1,
      address: { city },
      customer: { preferred_language: language },
    }
    const state = {
      awb,
      status: 'DELIVERY_FAILED',
      opted_out: false,
      payment_mode: 'COD',
      timeline: [],
    }
    const caseData = { key, report, state, turn: 0, posts: [], pins: [], reads: 0 }
    tenants.set(key, caseData)
    return caseData
  }
  const fetch = async (url, options) => {
    const { origin, pathname, searchParams } = new URL(url)
    const c = tenants.get(options.headers.Authorization?.replace(/^Bearer /, ''))
    if (origin !== 'https://replay.invalid' || !c) return new Response(null, { status: 403 })
    const { report, state } = c
    const base = '/v1/shipments/' + report.awb
    if (options.method === 'GET') {
      if (pathname === '/v1/ndr' && searchParams.get('awb') === report.awb)
        return Response.json({ data: [report], next_page: null })
      if (pathname === base) {
        c.reads++
        return Response.json(state)
      }
      if (pathname.startsWith('/v1/pincodes/')) {
        const pincode = pathname.split('/').at(-1)
        c.pins.push({ pincode, turn: c.turn })
        const valid = /^[0-9]{6}$/.test(pincode)
        return Response.json({ pincode, valid, serviceable: valid && pincode !== '999999' })
      }
    }
    if (options.method !== 'POST' || !pathname.startsWith(base + '/'))
      return new Response(null, { status: 404 })
    const path = pathname.slice(base.length + 1)
    const token = options.headers['Idempotency-Key']
    const payload = JSON.parse(options.body)
    const duplicate = token && c.posts.some((p) => p.token === token)
    c.posts.push({ path, payload, token, turn: c.turn, reads: c.reads })
    if (!token) return new Response(null, { status: 400 })
    if (duplicate) return Response.json(state)
    const event = {
      reattempt: 'REATTEMPT_SCHEDULED',
      address: 'ADDRESS_UPDATED',
      'payment-mode': 'PAYMENT_LINK_SENT',
      rto: 'RTO_CONFIRMED',
      'opt-out': 'CUSTOMER_OPTED_OUT',
    }[path]
    if (!event || state.opted_out) return new Response(null, { status: 409 })
    if (path === 'reattempt') {
      state.next_attempt = { date: payload.date, slot: payload.slot }
      state.status = event
    }
    if (path === 'address') state.address = payload
    if (path === 'payment-mode') state.payment_mode = 'PREPAID_PENDING'
    if (path === 'rto') state.status = event
    if (path === 'opt-out') state.opted_out = true
    state.timeline.push({ event, detail: payload.note ?? '' })
    return Response.json(state)
  }
  return { fetch, create }
}
