import { type DB, Failure, withClient } from './db'
import { baseline, examples, validSettings, type Policy } from './brand'

export async function policyFor(db: DB, tenant: string, brand: string): Promise<Policy> {
  const {
    rows: [row],
  } = await db.query(
    `SELECT settings,revision FROM ndr.brand_policies
     WHERE tenant=$1 AND brand=$2 ORDER BY revision DESC LIMIT 1`,
    [tenant, brand],
  )
  if (!row) return baseline(brand)
  return { brand, revision: row.revision, ...row.settings }
}

export async function previews() {
  return withClient(async (db) => {
    const {
      rows: [tenant],
    } = await db.query('SELECT id FROM ndr.tenants WHERE demo')
    return Promise.all(
      examples.map((brand) => (tenant ? policyFor(db, tenant.id, brand) : baseline(brand))),
    )
  })
}

// Only the authenticated desk can edit its own tenant. Never accept a tenant from the client.
export async function manageBrands(
  actor: string,
  body: {
    action: string
    brand?: string
    revision?: number
    settings?: unknown
  },
) {
  return withClient(async (db) => {
    const {
      rows: [tenant],
    } = await db.query('SELECT id FROM ndr.tenants WHERE demo')
    if (!tenant) throw new Failure(409, 'brand_no_tenant')
    const { rows } = await db.query(
      'SELECT DISTINCT brand FROM ndr.shipments WHERE tenant=$1 ORDER BY brand',
      [tenant.id],
    )
    const brands = [...new Set<string>([...examples, ...rows.map((r) => r.brand)])]
    const brand = body.brand ?? examples[0]
    if (!brands.includes(brand)) throw new Failure(400, 'invalid_brand')
    if (body.action === 'publishBrand') {
      if (!body.brand || !Number.isSafeInteger(body.revision) || !validSettings(body.settings))
        throw new Failure(400, 'invalid_settings')
      // Concurrent saves of the same revision compete for the same primary key.
      const result = await db.query(
        `INSERT INTO ndr.brand_policies(tenant,brand,revision,settings,editor)
        SELECT $1,$2,$3::int+1,$4,$5 WHERE $3::int=(
          SELECT coalesce(max(revision),0) FROM ndr.brand_policies WHERE tenant=$1 AND brand=$2)
        ON CONFLICT DO NOTHING`,
        [tenant.id, brand, body.revision, body.settings, actor],
      )
      if (!result.rowCount) throw new Failure(409, 'brand_changed')
    }
    const { rows: history } = await db.query(
      `SELECT revision,settings,editor,published_at FROM ndr.brand_policies
       WHERE tenant=$1 AND brand=$2 ORDER BY revision DESC LIMIT 10`,
      [tenant.id, brand],
    )
    const latest = history[0]
    return {
      brands,
      history,
      policy: latest ? { brand, revision: latest.revision, ...latest.settings } : baseline(brand),
    }
  })
}
