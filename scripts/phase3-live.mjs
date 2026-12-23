// Use a trusted deployment only. Creates and updates synthetic pilot shipments.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { day, allowed } from '../lib/schedule.ts'
import { say } from '../lib/copy.ts'
import { setTimeout as sleep } from 'node:timers/promises'
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3100')
if (base.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(base.hostname))
  throw Error('Use HTTPS or loopback')
const keys = readFileSync('pilot-private/ops-access.txt', 'utf8')
  .trim()
  .split(/\r?\n/)
  .map((line) => line.split(/\s+/).at(-1))
const cookies = []
async function call(path, body, index = 0, status = 200) {
  const res = await fetch(new URL('/api/' + path, base), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: cookies[index] || '' },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(100000),
  })
  const data = await res.json()
  assert.equal(res.status, status, body.action + ' failed: ' + (data.error || res.status))
  if (res.headers.has('set-cookie')) cookies[index] = res.headers.get('set-cookie').split(';')[0]
  return data
}
const ops = (action, body = {}, i, status) => call('ops', { action, ...body }, i, status)
const chat = (id, text) => call('chat/' + id, { text })
await ops('board', {}, 0, 401)
for (const [i, key] of keys.entries()) await ops('login', { key }, i)
try {
  const { monitor, metrics } = await ops('board')
  console.log(
    'Authenticated. Reports',
    metrics.total,
    'poll pages',
    monitor?.pages,
    'backlog',
    monitor?.backlog,
  )
  if (process.argv.includes('--monitor')) {
    console.log({
      lastSuccess: monitor?.succeeded_at,
      started: monitor?.started_at,
      failed: monitor?.failed_at,
      unprocessed: monitor?.oldest,
      metrics,
    })
  } else {
    const { conversation_id: id } = await call('chat', {
      reason: 'CUSTOMER_NOT_REACHABLE',
      language: 'en',
    })
    const read = () => ops('detail', { id })
    const act = async (action, text) => ops(action, { id, version: (await read()).version, text })
    const claimed = await act('claim')
    assert.ok(!claimed.jobs.length)
    await ops('claim', { id }, 1, 409)
    const filtered = await ops('board', {
      filters: { search: claimed.awb, status: 'claimed', owner: claimed.owner },
    })
    assert.equal(filtered.metrics.total, 1)
    assert.ok(!JSON.stringify(filtered).includes(claimed.awb))
    const reply = 'I can help you select another delivery slot.'
    await act('send', reply)
    assert.ok((await call('chat/history', { id })).messages.at(-1).text === reply)
    assert.equal((await chat(id, 'Another day please')).messages.length, 0)
    await act('release')
    const date = [1, 2, 3].map((i) => day(i)).find((d) => allowed(d))
    assert.ok((await chat(id, date + ' morning')).messages[0]?.text.includes('morning'))
    await act('claim')
    await act('propose', date + ' evening')
    assert.equal((await chat(id, 'yes')).messages.length, 0)
    const done = await act('complete')
    assert.equal(done.state, 'done')
    assert.equal(done.actions.length, 1)
    assert.equal(done.actions[0].state, 'verified')
    assert.ok(done.messages.at(-1).text.includes('evening'))
    console.log(
      'PASS takeover, operator isolation, human reply, release and confirmed evening booking',
    )
    await sleep(38500)
    const { conversation_id: address } = await call('chat', {
      reason: 'ADDRESS_ISSUE',
      language: 'en',
    })
    await chat(address, say('en', 'addressExample').replace('560038', '999999'))
    await chat(address, '560038')
    await chat(address, 'yes')
    const updated = await ops('detail', { id: address })
    for (const event of ['pin_rejected', 'pin_accepted', 'confirmed', 'verified'])
      assert.ok(
        updated.events.some((e) => e.event === event),
        event,
      )
    assert.equal(updated.actions[0].kind, 'address')
    const slice = await ops('board', { filters: { search: updated.awb } })
    assert.equal(slice.metrics.rescued, 1)
    console.log('PASS PIN correction, verified timeline and rescue metric')
    await sleep(36000)
    const { conversation_id: stopped } = await call('chat', {
      reason: 'COD_NOT_READY',
      language: 'ta',
    })
    await ops('claim', { id: stopped })
    await chat(stopped, 'STOP')
    await ops('send', { id: stopped, text: 'Checking' }, 0, 409)
    assert.equal((await ops('detail', { id: stopped })).state, 'stopped')
    console.log('PASS STOP suppresses operator sends')
  }
} finally {
  for (const i of keys.keys()) await ops('logout', {}, i)
}
await ops('board', {}, 0, 401)
