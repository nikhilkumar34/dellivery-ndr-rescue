import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import scenarios from './fixtures/scenarios.json' with { type: 'json' };

test('raw pack, credentials, databases and traces stay out of the Git index', () => {
  const local = [
    'client_brief.md', 'kickoff_transcript.md', 'ndr_events.jsonl',
    'sample_conversations.jsonl', 'pilot-private/README.md', '.env',
    '.env.production.local', 'local.db', 'traces/raw.json', 'logs/request.log',
  ];
  const ignored = execFileSync('git', ['check-ignore', '--no-index', '--stdin'], {
    input: [...local, '.env.example', 'README.md'].join('\n') + '\n',
    encoding: 'utf8',
  });
  assert.deepEqual(ignored.trim().split(/\r?\n/), local);
  assert.equal(execFileSync('git', ['ls-files', '--cached', '--ignored', '--exclude-standard'],
    { encoding: 'utf8' }), '');
});

test('synthetic cases cover every opener, missing language and silent customers', () => {
  assert.deepEqual(new Set(scenarios.map(s => s.reason_code)), new Set([
    'CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'FUTURE_DELIVERY_REQUESTED',
    'CUSTOMER_REFUSED', 'COD_NOT_READY',
  ]));
  assert.ok(scenarios.some(s => s.preferred_language === null));
  assert.ok(scenarios.some(s => s.expected.action === 'opt_out'));
  assert.ok(scenarios.some(s => !s.customer_turns.length && s.expected.action === 'no_reply'));
});

test('synthetic dates and PIN corrections can be replayed without a live tenant', () => {
  // The reference day is a Tuesday in IST. Both PINs are fake serviceability fixtures.
  const day = new Date('2026-12-22T12:00:00+05:30');
  for (const { expected, customer_turns } of scenarios) {
    if (expected.action === 'reattempt') {
      assert.ok(Number.isInteger(expected.day_offset) && expected.day_offset >= 0 && expected.day_offset <= 3);
      assert.notEqual((day.getUTCDay() + expected.day_offset) % 7, 0);
      assert.ok(['morning', 'afternoon', 'evening'].includes(expected.slot));
    }
    if (expected.action === 'address_update') {
      assert.notEqual(expected.must_reject_pincode, expected.pincode);
      assert.ok(customer_turns[0].includes(expected.must_reject_pincode));
      assert.ok(customer_turns[1].includes(expected.pincode));
    }
  }
});
