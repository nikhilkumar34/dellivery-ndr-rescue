import { handle } from '../../lib/http.ts'
import { processDue, history } from '../../lib/chat.ts'
import { pool, withClient } from '../../lib/db.ts'

export async function post(input, id) {
  const response = await handle(
    new Request(
      'https://replay.invalid/api/eval/conversations' + (id ? '/' + id + '/messages' : ''),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    ),
    'eval',
    id,
  )
  if (!response.ok) throw Error('hook_' + response.status)
  const body = await response.json()
  if (
    !Array.isArray(body.messages) ||
    body.messages.some(
      (m) => typeof m.text !== 'string' || !m.text.trim() || Object.keys(m).length !== 1,
    ) ||
    Object.keys(body).length !== (id ? 1 : 2)
  )
    throw Error('contract')
  return body
}

export async function replay(fake, { customer_turns, reason_code, language, brand, city }) {
  const c = fake.create({ reason_code, language, brand, city })
  const { conversation_id: id, messages } = await post({ awb: c.report.awb, tms_api_key: c.key })
  if (!id) throw Error('contract')
  const replies = []
  for (const text of customer_turns) {
    c.turn++
    replies.push((await post({ text }, id)).messages.map((m) => m.text))
  }
  // PostgreSQL stores microseconds. Round UP to the first representable JS
  // millisecond, otherwise a check at minute 30 can be just before it is due.
  const dbCase = async () =>
    (
      await pool.query(
        'SELECT state,locale,ceil(extract(epoch from contacted_at)*1000)::bigint as contacted_at FROM ndr.conversations WHERE id=$1',
        [id],
      )
    ).rows[0]
  const { contacted_at } = await dbCase()
  const ticks = []
  // The production DB supplies first contact. Use explicit offsets from it for
  // worker time so wall-clock latency never changes a test's reminder deadline.
  for (const minutes of customer_turns.length ? [90] : [29, 30, 31, 59, 60, 90]) {
    await processDue(new Date(+contacted_at + minutes * 60000), id)
    if (!customer_turns.length) {
      const n = (
        await pool.query("SELECT id FROM ndr.messages WHERE conversation=$1 AND actor='agent'", [
          id,
        ])
      ).rowCount
      ticks.push({ n, state: (await dbCase()).state })
    }
  }
  const { rows: events } = await pool.query(
    "SELECT event,metadata->>'kind' as kind FROM ndr.timeline WHERE conversation=$1 ORDER BY id",
    [id],
  )
  const { rows: actions } = await pool.query(
    'SELECT kind,state FROM ndr.actions WHERE conversation=$1',
    [id],
  )
  const { rows: jobs } = await pool.query('SELECT kind FROM ndr.jobs WHERE conversation=$1', [id])
  const log = await withClient((db) => history(db, id))
  return {
    events,
    actions,
    jobs,
    ticks,
    opening: messages.map((m) => m.text),
    replies,
    outbound: log.filter((m) => m.actor === 'agent').map((m) => m.text),
    remote: c,
    local: await dbCase(),
  }
}
