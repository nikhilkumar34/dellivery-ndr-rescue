import { createCipheriv, createDecipheriv, createHmac, randomBytes, createHash } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'

const shared = globalThis as typeof globalThis & { ndrPool?: Pool }
export const pool = (shared.ndrPool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 12,
  connectionTimeoutMillis: 8000,
  idleTimeoutMillis: 10000,
  allowExitOnIdle: true,
}))
if (!pool.listenerCount('error'))
  pool.on('error', () => console.error('Database connection interrupted'))

export type DB = PoolClient
export class Failure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code)
  }
}
export async function withClient<T>(run: (db: DB) => Promise<T>) {
  if (!process.env.DATABASE_URL) throw new Failure(503, 'database_unavailable')
  const db = await pool.connect()
  try {
    return await run(db)
  } finally {
    db.release()
  }
}
export async function transaction<T>(db: DB, run: () => Promise<T>) {
  await db.query('BEGIN')
  try {
    const result = await run()
    await db.query('COMMIT')
    return result
  } catch (e) {
    await db.query('ROLLBACK')
    throw e
  }
}
// A session lock spans commits, so network calls never hold open a transaction.
export async function locked<T>(db: DB, name: string, run: () => Promise<T>) {
  await db.query('SELECT pg_advisory_lock(hashtextextended($1,0))', [name])
  try {
    return await run()
  } finally {
    await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [name])
  }
}
function secret() {
  const s = process.env.APP_SECRET
  if (!s || s.length < 32) throw new Failure(503, 'configuration_missing')
  return createHash('sha256').update(s).digest()
}
export function tenantId(key: string) {
  return createHmac('sha256', secret()).update(key).digest('hex')
}
export function seal(value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secret(), iv)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64')
}
export function unseal(value: string) {
  const bytes = Buffer.from(value, 'base64')
  const cipher = createDecipheriv('aes-256-gcm', secret(), bytes.subarray(0, 12))
  cipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8')
}
