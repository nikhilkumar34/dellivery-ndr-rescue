import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { isolatedSchema } from '../tests/helpers/schema.mjs'
import { sandbox } from './evaluation/fake-tms.mjs'
import { replay } from './evaluation/replay.mjs'
import { score, summarize, unitCost } from './evaluation/score.mjs'
import { languages, reasons, say } from '../lib/copy.ts'

async function main() {
  if (
    !process.env.DATABASE_URL ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(process.env.DATABASE_URL).hostname)
  )
    throw Error('local_database')
  const samples = readFileSync('sample_conversations.jsonl', 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s))
  if (
    samples.length !== 300 ||
    new Set(samples.map((s) => s.conversation_id)).size !== 300 ||
    samples.some(
      (s) =>
        !languages.includes(s.language) ||
        !reasons.includes(s.reason_code) ||
        !Array.isArray(s.customer_turns),
    )
  )
    throw Error('dataset')
  const fake = sandbox()
  const rows = [],
    review = {}
  Object.assign(process.env, {
    ENABLE_EVAL: 'true',
    APP_SECRET: randomUUID(),
    TMS_BASE_URL: 'https://replay.invalid',
    TMS_API_KEY: '',
    REMINDER_AFTER_MINUTES: '30',
    HANDOFF_AFTER_MINUTES: '60',
  })
  const finish = await isolatedSchema()
  const wall = Date.now,
    network = globalThis.fetch
  Date.now = () => Date.parse('2026-12-22T11:00:00+05:30')
  globalThis.fetch = fake.fetch
  try {
    let next = 0
    async function worker() {
      while (next < samples.length) {
        const index = next++
        const sample = samples[index]
        const { customer_turns, reason_code, language, city, brand } = sample
        // Do not pass identifiers, answer keys, or the full sample to replay.
        const trace = await replay(fake, { customer_turns, reason_code, language, city, brand })
        const result = score(sample, trace)
        rows[index] = {
          ...result,
          id: sample.conversation_id,
          seq: JSON.stringify(customer_turns),
          reason: reason_code,
          language,
        }
        if (
          result.pass &&
          result.action === 'no_promise' &&
          trace.outbound.at(-1) === say(language, 'policy')
        )
          review[language] = trace.outbound.at(-1)
      }
    }
    const runs = await Promise.allSettled(Array.from({ length: 6 }, worker))
    const failure = runs.find((r) => r.status === 'rejected')
    if (failure) throw failure.reason
  } finally {
    Date.now = wall
    globalThis.fetch = network
    await finish()
  }
  const group = (key) =>
    Object.fromEntries(
      [...new Set(rows.map((r) => r[key]))]
        .sort()
        .map((k) => [k, summarize(rows.filter((r) => r[key] === k))]),
    )
  const fields = Object.fromEntries(
    [...new Set(rows.flatMap((r) => Object.keys(r.fields)))].map((k) => {
      const part = rows.filter((r) => k in r.fields)
      return [k, { correct: part.filter((r) => r.fields[k]).length, total: part.length }]
    }),
  )
  const cost = unitCost(rows, {
    modelINR: Number(process.env.EVAL_MODEL_INR ?? 0),
    perMessageINR: Number(process.env.EVAL_MESSAGE_INR ?? 0),
    hostingINR: Number(process.env.EVAL_HOSTING_INR ?? 0),
  })
  const failures = rows.flatMap((r, i) => (r.pass ? [] : [{ row: i + 1, issues: r.issues }]))
  const report = {
    overall: summarize(rows),
    language: group('language'),
    reason: group('reason'),
    action: group('action'),
    fields,
    cost,
    threshold:
      cost.perRescueINR === null
        ? 'N/A'
        : cost.perRescueINR > 10
          ? 'Above INR 10'
          : 'Within INR 10',
    failures,
  }
  if (process.argv.includes('--json')) console.log(JSON.stringify(report))
  else {
    for (const key of ['overall', 'language', 'reason', 'action', 'fields']) {
      console.log(key)
      console.table(report[key])
    }
    console.log(cost, report.threshold)
    if (failures.length) console.table(failures)
    if (process.argv.includes('--review')) console.log(review)
  }
  if (failures.length) process.exitCode = 1
}
main().catch((e) => {
  const reason = /^(hook_\d{3}|dataset|contract|local_database|Invalid INR assumption)$/.test(
    e.message,
  )
    ? e.message
    : 'check local database and sample file'
  console.error('Evaluation incomplete:', reason, e.code ?? e.name)
  process.exitCode = 1
})
