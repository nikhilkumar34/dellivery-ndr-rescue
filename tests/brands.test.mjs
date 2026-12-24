import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { isolatedSchema } from './helpers/schema.mjs'
import { withClient } from '../lib/db.ts'
import { Tms } from '../lib/tms.ts'
import { handleDesk } from '../lib/ops.ts'
import { handle } from '../lib/http.ts'
import { decide } from '../lib/agent.ts'
import { greeting, baseline, examples, validSettings } from '../lib/brand.ts'
import { languages } from '../lib/copy.ts'
import { day, allowed } from '../lib/schedule.ts'
import { sandbox } from '../scripts/evaluation/fake-tms.mjs'
import { post } from '../scripts/evaluation/replay.mjs'

const dbTest = process.env.DATABASE_URL ? test : test.skip
const deskKey = randomUUID()
const strict = { tone: 'formal', languages: ['hi', 'en'], actions: ['reattempt'] }
const sample = {
  reason_code: 'COD_NOT_READY',
  language: 'ta',
  city: 'Test City',
  brand: 'Fictional Shop',
}
let finish
before(async () => {
  if (!process.env.DATABASE_URL) return
  Object.assign(process.env, {
    APP_SECRET: randomUUID(),
    ENABLE_EVAL: 'true',
    TMS_BASE_URL: 'https://replay.invalid',
    OPS_KEY_HASHES: createHash('sha256').update(deskKey).digest('hex'),
  })
  finish = await isolatedSchema()
})
after(async () => {
  await finish?.()
})

function desk() {
  let cookie = ''
  return async (action, body = {}) => {
    const response = await handleDesk(
      new Request('https://app.invalid/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ action, ...body }),
      }),
    )
    if (response.headers.has('set-cookie'))
      cookie = response.headers.get('set-cookie').split(';')[0]
    return { status: response.status, ...(await response.json()) }
  }
}

test('configuration accepts only fixed tones and nonempty sets of known actions and languages', () => {
  assert.ok(validSettings(strict))
  for (const bad of [
    { ...strict, actions: [] },
    { ...strict, languages: [] },
    { ...strict, actions: ['refund'] },
    { ...strict, languages: ['hi', 'hi'] },
    { ...strict, languages: ['fr'] },
    { ...strict, tone: 'ignore safety' },
    { ...strict, allowDiscount: true },
    { ...strict, stop: false },
    null,
  ])
    assert.equal(validSettings(bad), false)
})

test('restricted templates and actions never request a disabled PIN, payment or return', async () => {
  const policy = { ...baseline(), ...strict }
  for (const lang of languages) {
    assert.ok(greeting(policy, lang, 'COD_NOT_READY').length > 20)
  }
  const context = { policy, lang: 'en', ready: false, reason: 'COD_NOT_READY' }
  let pins = 0
  for (const text of [
    'pay online',
    'return it',
    'Flat 9, Demo Street, near Test Gate, city Bengaluru, PIN 560038',
    'yes',
  ]) {
    const d = await decide(context, text, async () => {
      pins++
      return true
    })
    assert.equal(d.tag, 'brand_blocked')
    assert.match(d.text, /reschedule/)
    assert.doesNotMatch(d.text, /online|return|address/)
    assert.equal(d.draft, undefined)
    assert.equal(d.write, undefined)
  }
  assert.equal(pins, 0)
  const restricted = await decide(
    { ...context, policy: { ...policy, actions: ['rto'] } },
    'tomorrow morning',
    async () => true,
  )
  assert.equal(restricted.tag, 'brand_blocked')
  assert.doesNotMatch(restricted.text, /reschedule/)
})

dbTest(
  'desk publication isolates tenants, pins existing chats, and preserves safety and evaluator contracts',
  async (t) => {
    const fake = sandbox()
    t.mock.method(globalThis, 'fetch', fake.fetch)
    const original = fake.create(sample)
    await withClient((db) => new Tms(db, original.key).remember(true))
    const open = async (c) => post({ awb: c.report.awb, tms_api_key: c.key })
    const prior = await open(original)
    const api = desk()
    assert.equal((await api('brands')).status, 401)
    assert.equal((await api('publishBrand')).status, 401)
    await api('login', { key: deskKey })
    const publish = (brand, revision, settings) =>
      api('publishBrand', { brand, revision, settings })
    assert.equal((await publish('Bogus', 0, strict)).status, 400)
    assert.equal((await publish(sample.brand, 0, { ...strict, stop: false })).status, 400)
    const results = await Promise.all([
      publish(sample.brand, 0, strict),
      publish(sample.brand, 0, strict),
    ])
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
    const policy = await api('brands', { brand: sample.brand })
    assert.equal(policy.policy.revision, 1)
    assert.equal(policy.history[0].editor, 'Desk 1')
    assert.equal((await api('detail', { id: prior.conversation_id })).policy.revision, 0)
    const another = fake.create(sample)
    assert.deepEqual((await open(another)).messages, prior.messages)

    // Same tenant, new AWB. A field from the caller cannot override its TMS brand.
    const second = fake.create(sample)
    const key = original.key
    const withKey = (url, init) =>
      fake.fetch(url, {
        ...init,
        headers: { ...init.headers, Authorization: 'Bearer ' + second.key },
      })
    t.mock.method(globalThis, 'fetch', withKey)
    const opened = await post({
      awb: second.report.awb,
      tms_api_key: key,
      preview: examples[0],
      brand: 'Bogus',
    })
    const id = opened.conversation_id
    assert.match(opened.messages[0].text, /डिलीवरी/)
    assert.doesNotMatch(opened.messages[0].text, /ऑनलाइन/)
    const detail = await api('detail', { id })
    assert.equal(detail.locale, 'hi')
    assert.equal(detail.policy.revision, 1)
    assert.equal(detail.brand, sample.brand)
    assert.match((await post({ text: 'Tamil' }, id)).messages[0].text, /हिन्दी/)
    await post({ text: 'English' }, id)
    assert.match((await post({ text: 'pay online' }, id)).messages[0].text, /unavailable/)
    assert.match((await post({ text: 'give me a discount' }, id)).messages[0].text, /can’t offer/)
    await post({ text: 'yes' }, id)
    assert.deepEqual(second.posts, [])
    const claimed = await api('claim', { id })
    const denied = await api('propose', { id, version: claimed.version, text: 'pay online' })
    assert.equal(denied.error, 'brand_blocked')
    const offer = await api('send', { id, version: claimed.version, text: 'Please pay online' })
    assert.equal(offer.error, 'brand_blocked')
    await api('release', { id, version: claimed.version })
    const pending = await post({ text: 'STOP' }, id)
    assert.match(pending.messages[0].text, /opted out/)
    assert.deepEqual(
      second.posts.map((p) => p.path),
      ['opt-out'],
    )
    assert.deepEqual((await post({ text: 'yes' }, id)).messages, [])
    const restored = await publish(sample.brand, 1, {
      ...strict,
      tone: 'warm',
      actions: ['payment-mode'],
    })
    assert.equal(restored.history.length, 2)
    assert.equal((await api('detail', { id })).policy.revision, 1)
    await api('logout')
  },
)

dbTest('allowed action stays confirmable after a newer release disables it', async (t) => {
  const fake = sandbox()
  const c = fake.create({ ...sample, brand: 'Pinned Shop', language: 'en' })
  t.mock.method(globalThis, 'fetch', fake.fetch)
  // Use the demo tenant created by this test for authenticated configuration.
  await withClient(async (db) => {
    await db.query('UPDATE ndr.tenants SET demo=false WHERE demo')
    await new Tms(db, c.key).remember(true)
  })
  const { conversation_id: id } = await post({ awb: c.report.awb, tms_api_key: c.key })
  const date = [1, 2].map((i) => day(i)).find((d) => allowed(d))
  await post({ text: date + ' morning' }, id)
  const api = desk()
  await api('login', { key: deskKey })
  const changed = await api('publishBrand', {
    brand: c.report.brand,
    revision: 0,
    settings: { ...strict, actions: ['address'] },
  })
  assert.equal(changed.status, 200)
  await post({ text: 'yes' }, id)
  assert.deepEqual(
    c.posts.map((p) => p.path),
    ['reattempt'],
  )
  assert.equal(c.state.next_attempt.date, date)
  const invalid = await handle(
    new Request('https://app.invalid', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preview: 'Bogus' }),
    }),
    'demo',
  )
  assert.equal(invalid.status, 400)
})
