// Compares the deb ordering and validation with dpkg itself (Debian/Ubuntu only: needs /usr/bin/dpkg).
// Usage (after npm run build): node scripts/differential-deb/compare.mjs [PAIRS] [SEED]
import { execFileSync, spawnSync } from 'node:child_process'
import { VersError, getScheme } from '../../dist/index.js'

const N = Number(process.argv[2] ?? 3000)
let seed = Number(process.argv[3] ?? 1)
// mulberry32: a 32-bit generator in exact integer arithmetic (a float LCG loses precision and can cycle early).
const rnd = () => {
  seed = (seed + 0x6D2B79F5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = (list) => list[Math.floor(rnd() * list.length)]
const tokens = ['0', '1', '2', '10', '01', '00', '.', '~', '+', '-', ':', 'a', 'b', 'z', 'A', 'rc', 'dfsg', 'ubuntu', 'deb', '_', '1.0', '2:']
const gen = () => Array.from({ length: 1 + Math.floor(rnd() * 7) }, () => pick(tokens)).join('')
const scheme = getScheme('deb')
const ours = (v) => { try { scheme.validate(v); return true } catch (e) { if (e instanceof VersError) return false; throw e } }
const theirs = (v) => spawnSync('dpkg', ['--validate-version', '--', v], { stdio: 'ignore' }).status === 0
const dpkgCompare = (a, b) => {
  for (const [op, result] of [['lt', -1], ['eq', 0]]) {
    try { execFileSync('dpkg', ['--compare-versions', '--', a, op, b], { stdio: 'ignore' }); return result } catch {}
  }
  return 1
}
const versions = [...new Set(Array.from({ length: N }, gen))]
let validity = 0
const valid = []
for (const v of versions) {
  const o = ours(v)
  if (o !== theirs(v)) { validity++; if (validity <= 10) console.log('validity', JSON.stringify(v), 'ours', o) }
  if (o) valid.push(v)
}
let mismatches = 0
for (let k = 0; k < N && valid.length > 1; k++) {
  const a = pick(valid)
  const b = pick(valid)
  const o = Math.sign(scheme.compare(a, b))
  const t = dpkgCompare(a, b)
  if (o !== t) { mismatches++; if (mismatches <= 10) console.log('compare', JSON.stringify([a, b]), 'ours', o, 'dpkg', t) }
}
console.log(`${versions.length} versions (${valid.length} valid): ${validity} validity differences; ${N} pairs: ${mismatches} ordering differences`)
if (validity || mismatches) process.exitCode = 1
