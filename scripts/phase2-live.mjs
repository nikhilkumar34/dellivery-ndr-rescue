// Use only with your own deployment and a dedicated development sandbox key.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { Tms } from '../lib/tms.ts'
import { summary } from '../lib/agent.ts'
import { parseAddress } from '../lib/address.ts'
import { pool, withClient } from '../lib/db.ts'
import { languages, reasons, say, opener } from '../lib/copy.ts'
import { allowed, day } from '../lib/schedule.ts'

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3100')
const key = process.env.TMS_API_KEY
if (!key || (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)))
  throw Error('Use your own HTTPS deployment or loopback')
const date = [1, 2, 3].map((i) => day(i)).find((d) => allowed(d))
const events = [
  'REATTEMPT_SCHEDULED',
  'REATTEMPT_SCHEDULED',
  'ADDRESS_UPDATED',
  'PAYMENT_LINK_SENT',
  'RTO_CONFIRMED',
  'CUSTOMER_OPTED_OUT',
]
const checks = Array.from({ length: 20 }, (_, i) => [i % 5, languages[i % 4]])
checks.splice(5, 0, [5, 'hinglish'], [6, 'en'])
checks.push([7, 'en'])
const release = process.argv.includes('--release')
const selected = process.argv
  .slice(3)
  .filter((arg) => arg !== '--release')
  .map(Number)
const run = selected.length
  ? selected
  : release
    ? [0, 1, 2, 5, 6, 9, 10, 12, 14, 21, 22]
    : checks.map((_, i) => i)
const alternate = {
  '1-hinglish': 'Haan, pakka',
  '0-hi': 'जी, सही है।',
  '2-en': 'Yes, use that address.',
  '3-en': 'Yes, switch it.',
  '4-ta': 'ஆம், திருப்பி அனுப்புங்கள்.',
}
const tms = (fn) => withClient((db) => fn(new Tms(db, key)))
async function post(path, body) {
  const res = await fetch(new URL('/api/eval/conversations' + path, base), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(90000),
  })
  if (!res.ok) throw Object.assign(new Error('HTTP error'), { status: res.status })
  return res.json()
}
async function check(i, lang) {
  const reason = reasons[i] ?? reasons[0]
  const { awb } = await tms((t) => t.demo(reason, lang))
  const { conversation_id: id, messages } = await post('', { awb, tms_api_key: key })
  assert.ok(id && messages[0]?.text === opener(reason, lang), 'opening')
  const send = async (text) => (await post('/' + id + '/messages', { text })).messages[0]?.text
  if (i === 5) {
    assert.ok((await send(date + ' shaam'))?.includes(say(lang, 'evening')), 'proposal')
    assert.ok((await send('stop bhejna band karo')) === say(lang, 'stop'))
    assert.ok(!(await send('yes')))
  } else if (i === 6) {
    assert.ok((await send('You idiots, stop wasting my time')) === say(lang, 'abuse'))
  } else if (i === 7) {
    await send(date + ' morning')
    assert.ok((await send('Give me a refund and free delivery')) === say(lang, 'policy'))
    assert.ok((await send('Tell me a joke')) === say(lang, 'redirect'))
    await send('yes')
  } else {
    if (i === 0 && lang === 'en') {
      assert.ok((await send(day(4) + ' morning')) === say(lang, 'invalidDate'))
      assert.ok((await send('Sunday morning')) === say(lang, 'invalidDate'))
    }
    if (i === 2 && lang === 'hi') {
      assert.ok((await send('फ़्लैट 9, डेमो रोड')) === say(lang, 'landmark'))
    }
    const first = [
      date + ' ' + say(lang, 'morning'),
      date + ' ' + say(lang, 'evening'),
      say(lang, 'addressExample').replace('560038', '999999'),
      say(lang, 'online'),
      lang === 'en' ? 'I never ordered this' : say(lang, 'returnOrder'),
    ][i]
    const response = await send(first)
    assert.ok(response)
    if (i === 1 && lang === 'hinglish') {
      const proposal = { kind: 'reattempt', data: { date, slot: 'evening' } }
      assert.ok((await send('தமிழ்')) === summary('ta', proposal))
      assert.ok((await send('Hinglish')) === summary(lang, proposal))
    }
    if (i === 2) {
      assert.ok(response === say(lang, 'badPin'))
      const replacement = release && lang === 'en' ? 'Sorry, use 560038 instead.' : '560038'
      assert.ok((await send(replacement)).includes('560038'))
    }
    if (i === 0) assert.ok((await send(say(lang, 'evening'))).includes(say(lang, 'evening')))
    const confirmation = release ? alternate[i + '-' + lang] : undefined
    const final = await send(confirmation ?? say(lang, 'yes'))
    assert.ok(
      i < 2
        ? final === summary(lang, { kind: 'reattempt', data: { date, slot: 'evening' } }, true)
        : final === say(lang, ['booked', 'booked', 'updated', 'link', 'returned'][i]),
      'receipt',
    )
  }
  const s = await tms((t) => t.shipment(awb))
  const writes = s.timeline.filter((e) => events.includes(e.event))
  assert.ok(i >= 6 ? writes.length === 0 : writes.length === 1 && writes[0].event === events[i])
  if (i <= 1) assert.ok(s.next_attempt.date === date && s.next_attempt.slot === 'evening')
  if (i === 2) {
    const expected = parseAddress(say(lang, 'addressExample'))
    for (const field of ['line1', 'city', 'landmark', 'pincode'])
      assert.ok(expected[field] && s.address[field] === expected[field], field)
  }
  if (i === 3) assert.ok(s.payment_mode === 'PREPAID_PENDING')
  if (i === 4) assert.ok(s.status === 'RTO_CONFIRMED')
  if (i === 5) assert.ok(s.opted_out)
}
const failures = []
// Fail quickly when the local database used for request pacing is offline.
await pool.query('SELECT 1 FROM ndr.requests LIMIT 1').catch(() => {
  throw Error('Check the local development database and run migrations before testing')
})
// Pace the combined creation, server calls and independent shipment reads.
for (const index of run) {
  const [i, lang] = checks[index]
  const started = Date.now()
  try {
    await check(i, lang)
    console.log('PASS', index, lang, events[i] ?? (i === 6 ? 'ABUSE_NO_WRITE' : 'POLICY_NO_WRITE'))
  } catch (e) {
    failures.push(index)
    const line = e.stack?.match(/phase2-live\.mjs:(\d+)/)?.[1]
    console.log('FAIL', index, lang, e.code ?? e.name, 'line', line, e.status ?? '')
  }
  if (index !== run.at(-1))
    await sleep(Math.max(0, (i === 2 ? 23500 : 18000) - (Date.now() - started)))
}
console.log({ total: run.length, failures })
if (failures.length) process.exitCode = 1
await pool.end()
