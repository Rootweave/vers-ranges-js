// Composer (Packagist) versions, ordered as osv.dev orders Packagist versions (osv/ecosystems/packagist.py): PHP's
// version_compare() (php-src ext/standard/versioning.c) on the versions as written, without a leading "v". That is
// how OSV and GitHub advisories for Packagist are evaluated, and it agrees with Composer's constraints at range
// bounds (">=8.0" includes 8.0.0-beta1). Versions must be valid for Composer (composer/semver's
// VersionParser::normalize); named dev branches (dev-master) have no order and are rejected.
import { VersError } from '../errors.js'
import type { VersionScheme } from './scheme.js'

const MODIFIER = '[._-]?(?:(stable|beta|b|RC|alpha|a|patch|pl|p)((?:[.-]?\\d+)*)?)?([.-]?dev)?'
const CLASSICAL = new RegExp(`^v?(\\d{1,5})(\\.\\d+)?(\\.\\d+)?(\\.\\d+)?${MODIFIER}$`, 'i')
const DATE = new RegExp(`^v?(\\d{4}(?:[.:-]?\\d{2}){1,6}(?:[.:-]?\\d{1,3}){0,2})${MODIFIER}$`, 'i')
const BRANCH = /^v?(\d+)(\.(?:\d+|[xX*]))?(\.(?:\d+|[xX*]))?(\.(?:\d+|[xX*]))?$/i

function expandStability (stability: string): string {
  switch (stability.toLowerCase()) {
    case 'a': return 'alpha'
    case 'b': return 'beta'
    case 'p':
    case 'pl': return 'patch'
    case 'rc': return 'RC'
    default: return stability.toLowerCase()
  }
}

/** VersionParser::normalize, without aliases and stability flags (not versions); throws for dev branches. */
export function normalizeComposer (input: string): string {
  const fail = (why: string): never => { throw new VersError(`invalid Composer version ${JSON.stringify(input)}: ${why}`) }
  let version = input.trim()
  if (['master', 'trunk', 'default'].includes(version) || version.toLowerCase().startsWith('dev-')) {
    fail('a named dev branch has no version order')
  }
  // Build metadata.
  const plus = /^([^,\s+]+)\+\S+$/.exec(version)
  if (plus !== null) version = plus[1] as string
  let m = CLASSICAL.exec(version)
  let index = 5
  let normalized: string
  if (m !== null) {
    normalized = `${m[1]}${m[2] || '.0'}${m[3] || '.0'}${m[4] || '.0'}`
  } else {
    m = DATE.exec(version)
    if (m === null) {
      // Numeric dev branches: 1.x-dev, 2.1.*-dev.
      const dev = /^(.*?)[.-]?dev$/i.exec(version)
      const branch = dev === null ? null : BRANCH.exec((dev[1] as string).trim())
      if (branch === null) fail('not a version')
      let out = ''
      for (let i = 1; i < 5; i++) out += (branch as RegExpExecArray)[i]?.replace(/[*X]/g, 'x') ?? '.x'
      return out.replace(/x/g, '9999999') + '-dev'
    }
    normalized = (m[1] as string).replace(/\D/g, '.')
    index = 2
  }
  const stability = m[index]
  if (stability) {
    if (stability === 'stable') return normalized
    const number = m[index + 1]
    normalized += '-' + expandStability(stability) + (number ? number.replace(/^[.-]+/, '') : '')
  }
  if (m[index + 2]) normalized += '-dev'
  return normalized
}

// --- PHP's version_compare ---

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9'
const isAlnum = (c: string): boolean => /^[A-Za-z0-9]$/.test(c)

/** php_canonicalize_version: -, _, + become '.', and a '.' separates digits from other characters. */
function canonicalize (version: string): string {
  if (version === '') return ''
  let out = version[0] as string
  let previous = out
  for (let i = 1; i < version.length; i++) {
    const c = version[i] as string
    const last = out[out.length - 1]
    if (c === '-' || c === '_' || c === '+') {
      if (last !== '.') out += '.'
    } else if ((previous !== '.' && !isDigit(previous) && isDigit(c)) || (isDigit(previous) && c !== '.' && !isDigit(c))) {
      if (last !== '.') out += '.'
      out += c
    } else if (!isAlnum(c)) {
      if (last !== '.') out += '.'
    } else {
      out += c
    }
    previous = c
  }
  return out.endsWith('.') ? out.slice(0, -1) : out
}

const SPECIAL: Array<[string, number]> = [
  ['dev', 0], ['alpha', 1], ['a', 1], ['beta', 2], ['b', 2], ['RC', 3], ['rc', 3], ['#', 4], ['pl', 5], ['p', 5]
]

function specialOrder (form: string): number {
  for (const [name, order] of SPECIAL) if (form.startsWith(name)) return order
  return -1
}

const sign = (n: number): number => (n > 0 ? 1 : n < 0 ? -1 : 0)

function compareNumbers (a: string, b: string): number {
  const x = a.replace(/^0+/, '')
  const y = b.replace(/^0+/, '')
  if (x.length !== y.length) return sign(x.length - y.length)
  return x < y ? -1 : x > y ? 1 : 0
}

/** PHP's version_compare (php-src master): -1, 0 or 1. */
export function phpVersionCompare (a: string, b: string): number {
  if (a === '' || b === '') return sign(a.length - b.length)
  const x = canonicalize(a).split('.')
  const y = canonicalize(b).split('.')
  const n = Math.min(x.length, y.length)
  for (let i = 0; i < n; i++) {
    const p = x[i] as string
    const q = y[i] as string
    let result: number
    if (isDigit(p[0]) && isDigit(q[0])) result = compareNumbers(p, q)
    else if (!isDigit(p[0]) && !isDigit(q[0])) result = sign(specialOrder(p) - specialOrder(q))
    else if (isDigit(p[0])) result = sign(specialOrder('#N#') - specialOrder(q))
    else result = sign(specialOrder(p) - specialOrder('#N#'))
    if (result !== 0) return result
  }
  // One side has more parts: a number makes it greater; otherwise compare that part with a number.
  if (x.length > n) return isDigit((x[n] as string)[0]) ? 1 : sign(specialOrder(x[n] as string) - specialOrder('#N#'))
  if (y.length > n) return isDigit((y[n] as string)[0]) ? -1 : sign(specialOrder('#N#') - specialOrder(y[n] as string))
  return 0
}

const cache = new Map<string, string>()

function normalized (version: string): string {
  let result = cache.get(version)
  if (result === undefined) {
    result = normalizeComposer(version)
    if (cache.size > 10000) cache.clear()
    cache.set(version, result)
  }
  return result
}

const stripV = (version: string): string => (version.startsWith('v') ? version.slice(1) : version)

/** composer: Packagist versions. */
export const composer: VersionScheme = {
  name: 'composer',
  validate (version) {
    normalized(version)
  },
  compare: (a, b) => phpVersionCompare(stripV(a.trim()), stripV(b.trim()))
}
