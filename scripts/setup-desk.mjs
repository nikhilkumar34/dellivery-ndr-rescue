import { randomBytes, createHash } from 'node:crypto'
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const path = 'pilot-private/ops-access.txt'
execFileSync('git', ['check-ignore', '-q', path])
execFileSync('git', ['check-ignore', '-q', '.env'])
if (!existsSync(path)) {
  mkdirSync('pilot-private', { recursive: true })
  const lines = [1, 2].map((i) => 'Desk ' + i + '  ' + randomBytes(24).toString('base64url'))
  writeFileSync(path, lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 })
}
const keys = readFileSync(path, 'utf8')
  .trim()
  .split(/\r?\n/)
  .map((line) => line.split(/\s+/).at(-1))
if (keys.length !== 2 || keys.some((key) => !/^[\w-]{32}$/.test(key)))
  throw Error('Invalid local desk credential file')
const hashes = keys.map((k) => createHash('sha256').update(k).digest('hex')).join(',')
const env = readFileSync('.env', 'utf8')
const existing = env.match(/^OPS_KEY_HASHES=(.*)$/m)
if (existing?.[1] && existing[1] !== hashes)
  throw Error('Already configured with different operator keys')
if (!existing?.[1]) {
  const line = 'OPS_KEY_HASHES=' + hashes
  writeFileSync(
    '.env',
    existing ? env.replace(/^OPS_KEY_HASHES=.*$/m, line) : env + '\n' + line + '\n',
  )
}
console.log('Credentials saved in ' + path + '. Use one code per operator.')
