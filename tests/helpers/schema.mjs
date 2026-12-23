import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { pool } from '../../lib/db.ts'

// Only for a dedicated test process, before any clients have connected.
// Rewrite the literal schema identifier in SQL, never bound data.
export async function isolatedSchema() {
  const name = 'test_' + randomUUID().replaceAll('-', '')
  pool.on('connect', (client) => {
    const query = client.query.bind(client)
    client.query = (sql, ...args) =>
      query(typeof sql === 'string' ? sql.replace(/\bndr(?=\.|;)/g, name) : sql, ...args)
  })
  const finish = async () => {
    // This identifier is generated above, never taken from user input.
    await pool.query('DROP SCHEMA IF EXISTS ' + name + ' CASCADE')
    await pool.end()
  }
  try {
    for (const f of readdirSync('migrations')
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      await pool.query(readFileSync('migrations/' + f, 'utf8').split('-- Down Migration')[0])
    }
    return finish
  } catch (e) {
    await finish()
    throw e
  }
}
