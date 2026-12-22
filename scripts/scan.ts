import { withClient, pool } from '../lib/db'
import { scan } from '../lib/tms'

const key = process.env.TMS_API_KEY
if (!key) throw Error('Set the development TMS_API_KEY first')
withClient((db) => scan(db, key))
  .then(console.log)
  .catch(() => {
    console.error('Scan interrupted. Run again to reconcile the inbox.')
    process.exitCode = 1
  })
  .finally(() => pool.end())
