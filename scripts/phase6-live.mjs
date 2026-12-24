// Synthetic shipments only. No keys, cookies, customer data or server errors in output.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { allowed, day } from '../lib/schedule.ts'
import { say } from '../lib/copy.ts'

const base = 'https://dellivery-ndr-rescue-e06q.onrender.com'
const upstream = 'https://d2fx6o52qv8n2b.cloudfront.net/v1'
const date = [1, 2, 3].map((i) => day(i)).find((d) => allowed(d))
let stage = 'health'
let cookie = ''
async function request(url, body, headers = {}, status = 200) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, {
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...headers },
      redirect: 'error',
      signal: AbortSignal.timeout(100000),
    })
    if (status === 200 ? r.ok : r.status === status) {
      if (url === base + '/api/ops' && body.action === 'login')
        cookie = r.headers.get('set-cookie').split(';')[0]
      return r.json()
    }
    if (body || r.status < 500 || i >= 3) throw Error('HTTP ' + r.status)
    await wait(500 * 2 ** i)
  }
}
const desk = (action, params = {}, status) =>
  request(base + '/api/ops', { action, ...params }, { cookie }, status)
async function open(reason_code = 'CUSTOMER_NOT_REACHABLE') {
  const { api_key } = await request(upstream + '/sandbox/tenants', { name: 'regression' })
  const headers = { Authorization: 'Bearer ' + api_key }
  const { awb } = await request(
    upstream + '/sandbox/ndr',
    { reason_code, language: 'en', customer_name: 'Demo Customer' },
    headers,
  )
  const endpoint = base + '/api/eval/conversations'
  const { conversation_id: id } = await request(endpoint, { awb, tms_api_key: api_key })
  const read = () => request(upstream + '/shipments/' + encodeURIComponent(awb), undefined, headers)
  const send = async (text) =>
    (await request(endpoint + '/' + id + '/messages', { text })).messages[0]?.text
  return { read, send }
}
const count = (s, event) => s.timeline.filter((t) => t.event === event).length

async function evaluator() {
  stage = 'punctuated opt-out'
  const stop = await open()
  const original = await stop.read()
  assert.ok(['NDR', 'DELIVERY_FAILED'].includes(original.status))
  assert.equal(await stop.send('STOP, please'), say('en', 'stop'))
  assert.equal(await stop.send('tomorrow morning'), undefined)
  const stopped = await stop.read()
  assert.ok(stopped.opted_out)
  assert.equal(count(stopped, 'CUSTOMER_OPTED_OUT'), 1)
  console.log('PASS opt-out and suppression')

  stage = 'date correction'
  const slot = await open('COD_NOT_READY')
  await slot.send(date + ' morning')
  assert.equal(await slot.send('next week instead'), say('en', 'invalidDate'))
  await slot.send('yes')
  const state = await slot.read()
  assert.ok(!state.next_attempt)
  assert.equal(count(state, 'PAYMENT_LINK_SENT'), 0)
  await slot.send('pay online')
  await slot.send('yes')
  assert.equal(count(await slot.read(), 'PAYMENT_LINK_SENT'), 1)
  console.log('PASS old proposal cleared, only explicit prepaid request confirmed')

  stage = 'address revision'
  const addr = await open('ADDRESS_ISSUE')
  await addr.send('Flat 8, Test Road, near Test Park, city Bengaluru, PIN 560038')
  assert.match(await addr.send('Actually change the house number to 18'), /Flat 18, Test Road/)
  assert.equal(await addr.send('wrong PIN, 56003 instead'), say('en', 'pincode'))
  await addr.send('yes')
  assert.equal(count(await addr.read(), 'ADDRESS_UPDATED'), 0)
  assert.match(await addr.send('560038'), /Flat 18, Test Road/)
  await addr.send('yes')
  const result = await addr.read()
  assert.equal(count(result, 'ADDRESS_UPDATED'), 1)
  for (const [field, value] of Object.entries({
    line1: 'Flat 18, Test Road',
    city: 'Bengaluru',
    pincode: '560038',
    landmark: 'Test Park',
  }))
    assert.equal(result.address[field], value)
  console.log('PASS partial edit and malformed PIN, corrected remote address verified')
}

async function operator() {
  stage = 'desk login'
  const key = readFileSync('pilot-private/ops-access.txt', 'utf8')
    .split(/\r?\n/)[0]
    .trim()
    .split(/\s+/)
    .at(-1)
  await desk('login', { key })
  try {
    stage = 'desk and brand policies'
    const demo = async (preview, voice = false) =>
      request(base + '/api/chat', { reason: 'COD_NOT_READY', language: 'en', preview, voice })
    const { conversation_id: id } = await demo('Northstar Home')
    const send = (text) => request(base + '/api/chat/' + id, { text })
    assert.equal((await send('pay online')).ui.kind, null)
    let data = await desk('claim', { id })
    const act = async (action, text) => {
      data = await desk(action, { id, text, version: data.version })
    }
    assert.ok(
      data.owner &&
        data.events.length &&
        data.events.every((e) => e.conversation === id && e.attempt_no === data.attempt_no),
    )
    stage = 'financial restrictions'
    for (const text of [
      'You get 10% off on this order.',
      'We will waive delivery charges.',
      'We will reimburse the full amount.',
    ]) {
      const blocked = await desk('send', { id, version: data.version, text }, 422)
      assert.equal(blocked.error, 'unsafe_message')
    }
    await act('policy')
    assert.match(data.messages.at(-1).text, /discount/)
    await act('release')
    assert.ok(!data.owner)
    console.log(
      'PASS private desk, takeover, timeline, blocked financial offers and approved reply',
    )
    stage = 'post-completion STOP'
    await send(date + ' morning')
    assert.equal((await send('yes')).ui.state, 'done')
    assert.equal((await send('STOP')).ui.state, 'stopped')
    const final = await desk('detail', { id })
    assert.equal(final.actions.filter((a) => a.state === 'verified').length, 2)
    assert.ok(final.events.some((e) => e.event === 'verified' && e.receipt))
    console.log('PASS confirmed booking, receipt and opt-out after closure')
    stage = 'voice and brand settings'
    const { conversation_id: voice } = await demo('Mango Lane', true)
    for (let i = 0; i < 10; i++) {
      await wait(4500)
      const d = await desk('detail', { id: voice })
      if (d.events.some((e) => e.event === 'voice_ringing')) break
    }
    const change = (body) => request(base + '/api/chat/' + voice, body)
    assert.equal((await change({ voiceAction: 'answer' })).ui.voice, 'answered')
    await change({ voiceAction: 'end' })
    assert.equal((await change({ text: 'pay online' })).ui.kind, 'payment-mode')
    await change({ text: 'STOP' })
    const board = await desk('board', { filters: { search: voice.slice(-6) } })
    assert.ok(board.items.some((r) => r.id === voice))
    console.log('PASS brand restrictions, live browser reminder, answer, end and queue search')
  } finally {
    await desk('logout')
  }
}
try {
  assert.ok((await request(base + '/api/health')).ok)
  if (!process.argv.includes('--desk-only')) await evaluator()
  if (process.argv.includes('--desk') || process.argv.includes('--desk-only')) await operator()
} catch (e) {
  console.error(
    'FAIL',
    stage,
    /^HTTP \d{3}$/.test(e.message) ? e.message : (e.code ?? e.name),
    e.stack?.match(/phase6-live\.mjs:(\d+)/)?.[1],
  )
  process.exitCode = 1
}
