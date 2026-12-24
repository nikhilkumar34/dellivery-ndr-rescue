import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { languages } from '../lib/copy.ts'
import { phoneConfig } from '../lib/voice.ts'
import { randomUUID } from 'node:crypto'

test('all four languages have decodable-sized, local MP3 reminder files', () => {
  for (const lang of languages) {
    const bytes = readFileSync('public/voice/' + lang + '.mp3')
    assert.equal(bytes.subarray(0, 3).toString(), 'ID3')
    assert.ok(bytes.length > 20000 && bytes.length < 200000)
  }
})

test('phone calling fails closed on a missing switch, destination mismatch or insecure audio host', () => {
  Object.assign(process.env, {
    ENABLE_PHONE_CALLS: 'false',
    VOICE_CONSENTED_AWB: 'example',
    VOICE_CONSENTED_TO: '+12025550101',
    TWILIO_FROM: '+12025550102',
    TWILIO_ACCOUNT_SID: 'AC' + '1'.repeat(32),
    TWILIO_AUTH_TOKEN: 'synthetic',
    VOICE_PUBLIC_ORIGIN: 'https://example.invalid',
  })
  assert.equal(phoneConfig('example'), undefined)
  process.env.ENABLE_PHONE_CALLS = 'true'
  assert.equal(phoneConfig('another'), undefined)
  assert.equal(phoneConfig('example', '+12025550103'), undefined)
  process.env.APP_SECRET = randomUUID()
  process.env.VOICE_SANDBOX_TEST = 'false'
  assert.equal(phoneConfig('example', 'placeholder', true), undefined)
  process.env.VOICE_SANDBOX_TEST = 'true'
  assert.equal(phoneConfig('example', 'placeholder', true)?.to, '+12025550101')
  assert.equal(phoneConfig('example', '+12025550101', true), undefined)
  process.env.VOICE_PUBLIC_ORIGIN = 'http://example.invalid'
  assert.equal(phoneConfig('example'), undefined)
})
