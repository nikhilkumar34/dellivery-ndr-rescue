// Run without credentials. All writes use newly provisioned synthetic sandbox tenants.
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { day, allowed } from '../lib/schedule.ts'
import { dateText, say } from '../lib/copy.ts'

const live = 'https://dellivery-ndr-rescue-e06q.onrender.com'
const sandbox = 'https://d2fx6o52qv8n2b.cloudfront.net/v1'
const today = day()
const sunday = new Date(today).getUTCDay() === 0
const args = process.argv.slice(2)
if (args.length && (args.length !== 1 || args[0] !== '--sunday' || today !== '2026-12-27')) {
  console.error('Run without arguments for a rehearsal. --sunday requires 27 December 2026 IST.')
  process.exit(2)
}

let stage = 'health'
async function request(url, body, key) {
  // Only retry reads. Ambiguous setup writes must never be repeated automatically.
  for (let retry = 0; ; retry++) {
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: 'Bearer ' + key } : {}),
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(120000),
    })
    if (res.ok) return res.json()
    if (body || res.status < 500 || retry >= 3) throw Error('HTTP ' + res.status)
    await pause(500 * 2 ** retry)
  }
}
async function hook(path, input) {
  const data = await request(live + '/api/eval/conversations' + path, input)
  assert.deepEqual(Object.keys(data).sort(), path ? ['messages'] : ['conversation_id', 'messages'])
  assert.equal(data.messages.length, 1)
  assert.deepEqual(Object.keys(data.messages[0]), ['text'])
  assert.ok(data.messages[0].text.trim())
  return data
}
async function open() {
  const { api_key } = await request(sandbox + '/sandbox/tenants', { name: 'release-check' })
  assert.ok(typeof api_key === 'string' && api_key)
  const { awb } = await request(
    sandbox + '/sandbox/ndr',
    {
      customer_name: 'Demo Customer',
      reason_code: 'CUSTOMER_NOT_REACHABLE',
      language: 'en',
    },
    api_key,
  )
  assert.ok(typeof awb === 'string' && awb)
  const { conversation_id: id } = await hook('', { awb, tms_api_key: api_key })
  assert.ok(typeof id === 'string' && id)
  const read = async () => {
    const state = await request(sandbox + '/shipments/' + encodeURIComponent(awb), undefined, api_key)
    assert.equal(state.awb, awb)
    assert.ok(Array.isArray(state.timeline))
    return state
  }
  const send = async (text) =>
    (await hook('/' + encodeURIComponent(id) + '/messages', { text })).messages[0].text
  return { api_key, id, read, send }
}

try {
  assert.equal((await request(live + '/api/health')).ok, true)
  stage = 'create control'
  const control = await open()
  const before = await control.read()
  assert.ok(!before.next_attempt)
  stage = 'create second tenant'
  const second = await open()
  assert.notEqual(control.api_key, second.api_key)
  assert.notEqual(control.id, second.id)
  stage = 'reject Sunday'
  assert.equal(await second.send(sunday ? 'today' : 'Sunday morning'), say('en', 'invalidDate'))
  stage = 'read back proposal'
  const date = [1, 2, 3].map((i) => day(i)).find((d) => allowed(d))
  if (args.length) assert.equal(date, '2026-12-28')
  const slot = [dateText(date, 'en'), say('en', 'evening')]
  const proposed = await second.send(sunday ? 'tomorrow evening' : date + ' evening')
  assert.equal(proposed, say('en', 'slot', ...slot))
  const bookings = (s) => s.timeline.filter((e) => e.event === 'REATTEMPT_SCHEDULED')
  const pending = await second.read()
  assert.ok(!pending.next_attempt)
  assert.equal(bookings(pending).length, 0)
  stage = 'confirm and replay confirmation'
  for (const text of ['yes', 'yes']) {
    assert.equal(await second.send(text), say('en', 'booked', ...slot))
  }
  stage = 'check independent sandbox receipts'
  const result = await second.read()
  assert.equal(result.status, 'REATTEMPT_SCHEDULED')
  assert.equal(result.next_attempt.date, date)
  assert.equal(result.next_attempt.slot, 'evening')
  assert.equal(bookings(result).length, 1)
  assert.deepEqual(await control.read(), before)
  assert.equal(day(), today)
  console.log(
    new Date().toISOString(),
    'PASS',
    today,
    'IST',
    sunday ? 'today rejected' : 'Sunday rejected',
    '• no early write •',
    date,
    'evening • one booking after two confirmations • control unchanged',
  )
} catch (e) {
  // Assertion diffs, URLs, IDs, shipment data and upstream responses are private.
  const reason = /^HTTP \d{3}$/.test(e.message) ? e.message : 'request or assertion failed'
  console.error('FAIL', stage, reason)
  process.exitCode = 1
}
