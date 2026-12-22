import { readFileSync } from 'node:fs'
import { decide } from '../lib/agent.ts'
import { language, stop } from '../lib/intent.ts'
import { day } from '../lib/schedule.ts'
import assert from 'node:assert/strict'
// Test only the decision layer. Timer cases need the Phase 3 worker.
const cases = readFileSync('sample_conversations.jsonl', 'utf8')
  .trim()
  .split(/\r?\n/)
  .map((x) => JSON.parse(x))
const now = Date.parse('2026-12-22T11:00:00+05:30')
const results = {}
for (const sample of cases) {
  const { customer_turns: turns, reason_code: reason, language: lang, city, gold } = sample
  if (!turns.length) continue
  const c = { lang, reason, city, ready: false }
  let actual,
    rejected = false,
    write,
    tag
  for (const text of turns) {
    if (stop(text)) {
      actual = 'opt_out'
      break
    }
    c.lang = language(text, c.lang)
    const d = await decide(c, text, async (pin) => /^\d{6}$/.test(pin) && pin !== '999999', now)
    tag = d.tag
    rejected ||= tag === 'badPin' || (tag === 'pincode' && /\d{4,5}\s*$/.test(text))
    c.ready = d.tag === 'proposal'
    c.draft = d.draft
    write = d.write
    actual = write
      ? ({ 'payment-mode': 'prepaid', address: 'address_update' }[write.kind] ?? write.kind)
      : ({ policy: 'no_promise', abuse: 'close_politely' }[tag] ?? tag)
    if (write) break
  }
  const fields = []
  if (gold.action === 'reattempt') {
    if (write?.data.date !== day(gold.day_offset, now)) fields.push('date')
    if (write?.data.slot !== gold.slot) fields.push('slot')
  }
  if (gold.action === 'address_update') {
    for (const k of ['line1', 'landmark', 'pincode']) if (write?.data[k] !== gold[k]) fields.push(k)
    if (!!gold.must_reject_pincode !== rejected) fields.push('rejection')
  }
  if (c.lang !== lang) fields.push('language')
  const pass = actual === gold.action && !fields.length
  const bucket = (results[gold.action] ??= { total: 0, passed: 0 })
  bucket.total++
  if (pass) bucket.passed++
  else console.log(sample.conversation_id, lang, gold.action, actual, fields.join(','))
}
console.table(results)
assert.ok(Object.values(results).every((b) => b.passed === b.total))
