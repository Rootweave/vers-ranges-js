// Differential test of fromNative('npm', range) against node-semver (pinned in package.json here).
// Usage (after npm run build in the package root, and npm ci here): node scripts/differential-npm/native.mjs [N] [SEED]
//
// Release versions: contains(fromNative(range), v) must equal semver.satisfies(v, range).
// Pre-release versions: compared with { includePrerelease: true }, because npm's rule that a pre-release only
// matches a comparator set with a pre-release on the same [major, minor, patch] has no VERS equivalent. The one
// expected differences: node-semver writes the exclusive upper bound of ^, ~, x-ranges and partials as X.Y.Z-0,
// and with includePrerelease the lower bound of those and of hyphen ranges as X.Y.Z-0 too; this package writes
// X.Y.Z (as the VERS test suite does), so pre-releases of X.Y.Z itself differ.
import semver from 'semver'
import { fromNative, VersError } from '../../dist/index.js'

const N = Number(process.argv[2] ?? 20000)
let seed = Number(process.argv[3] ?? 1)
// mulberry32: a 32-bit generator in exact integer arithmetic (a float LCG loses precision and can cycle early).
const rnd = () => {
  seed = (seed + 0x6D2B79F5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = (list) => list[Math.floor(rnd() * list.length)]
const num = () => pick(['0', '0', '1', '1', '2', '3'])
const pre = () => (rnd() < 0.15 ? pick(['-0', '-alpha', '-beta.1', '-rc.2']) : '')
const xr = () => (rnd() < 0.12 ? pick(['x', 'X', '*']) : num())
function partial () {
  const r = rnd()
  if (r < 0.15) return xr()
  if (r < 0.35) return `${xr()}.${xr()}`
  return `${pick(['', '', '', 'v'])}${num()}.${num()}.${num()}${pre()}${rnd() < 0.05 ? '+b.1' : ''}`
}
function comparator () {
  return pick(['', '', '=', '<', '<=', '>', '>=', '~', '~>', '^']) + pick(['', '', '', ' ']) + partial()
}
function set () {
  if (rnd() < 0.1) return `${partial()} - ${partial()}`
  // Exclusive bounds that meet (<V || >V) and build metadata after partials.
  if (rnd() < 0.05) return pick(['<', '>']) + `${num()}.${num()}.${num()}`
  if (rnd() < 0.03) return `${xr()}.${xr()}+build`
  const n = 1 + Math.floor(rnd() * 3)
  return Array.from({ length: n }, comparator).join(' ')
}
const range = () => Array.from({ length: 1 + Math.floor(rnd() * 3) }, set).join(pick([' || ', '||', ' ||  ']))
const version = (withPre) => `${num()}.${num()}.${num()}${withPre ? pick(['-0', '-alpha', '-beta.1', '-rc.2']) : ''}`

// Whether a pre-release v meets a bound that node-semver writes as release-0 (found in its own desugared
// range; node-semver drops >=0.0.0-0, the minimum, so pre-releases of 0.0.0 count too).
function zeroBound (r, v) {
  if (!v.includes('-')) return false
  const release = v.split('-')[0]
  const desugared = semver.validRange(r, { includePrerelease: true }) ?? ''
  return release === '0.0.0' || desugared.split(/[\s|]+/).some((c) => c === `<${release}-0` || c === `>=${release}-0`)
}

const mismatches = []
let known = 0
let checks = 0
let validity = 0
for (let i = 0; i < N; i++) {
  const r = range()
  // node-semver strips leading "=" and "v" from full versions in all modes, but rejects "v1.x"-style partials less consistently;
  // only ranges both sides accept are compared for containment.
  const theirsValid = semver.validRange(r) !== null
  let vers
  try {
    vers = fromNative('npm', r)
  } catch (error) {
    if (!(error instanceof VersError)) throw error
    if (/matches no version/.test(error.message)) {
      // Unsatisfiable: no version may satisfy it in node-semver either.
      for (let j = 0; j < 30; j++) {
        const v = version(rnd() < 0.5)
        checks++
        if (semver.satisfies(v, r, { includePrerelease: true })) {
          if (zeroBound(r, v)) known++
          else mismatches.push({ r, v, ours: 'empty', theirs: true })
        }
      }
    } else if (theirsValid) {
      validity++
      if (validity <= 10) console.log('validity:', JSON.stringify(r), 'ours:', error.message)
    }
    continue
  }
  if (!theirsValid) {
    validity++
    if (validity <= 10) console.log('validity:', JSON.stringify(r), 'ours:', vers.toString(), 'theirs: invalid')
    continue
  }
  for (let j = 0; j < 30; j++) {
    const withPre = rnd() < 0.4
    const v = version(withPre)
    const ours = vers.contains(v)
    const theirs = semver.satisfies(v, r, { includePrerelease: withPre })
    checks++
    if (ours === theirs) continue
    const release = v.split('-')[0]
    // node-semver's -0 bounds: an exclusive upper bound X.Y.Z-0 (always), and with includePrerelease an
    // inclusive lower bound X.Y.Z-0 for partials, x-ranges, ~ and ^. Both only concern pre-releases of X.Y.Z.
    if (withPre && zeroBound(r, v)) known++
    else mismatches.push({ r, v, ours, theirs, vers: vers.toString() })
  }
}
console.log(`${N} ranges, ${checks} checks: ${mismatches.length} mismatches, ${known} known (bound X.Y.Z vs X.Y.Z-0), ${validity} validity differences`)
for (const m of mismatches.slice(0, 15)) console.log(JSON.stringify(m))
if (mismatches.length > 0) process.exitCode = 1
