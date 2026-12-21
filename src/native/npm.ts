// Conversion of npm (node-semver) ranges to VERS intervals.
//
// Follows the range grammar and desugaring of node-semver (https://github.com/npm/node-semver#ranges),
// which the VERS npm type definition references. npm's rule that a pre-release version only satisfies a
// comparator set if some comparator has a pre-release on the same [major, minor, patch] has no VERS
// equivalent and is not represented; the result describes the versions in SemVer precedence order.
import { VersError } from '../errors.js'
import { ALL, type Interval, intersect as intersectWith, isEmpty as isEmptyInterval, union } from '../intervals.js'
import { compareSemver } from '../schemes/semver.js'

export type { Interval }

const NUM = '0|[1-9][0-9]*'
const XR = `${NUM}|[xX*]`
const IDENT = '(?:0|[1-9][0-9]*|[0-9]*[a-zA-Z-][0-9a-zA-Z-]*)'
const PRE = `(?:-(${IDENT}(?:\\.${IDENT})*))`
const BUILD = '(?:\\+[0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*)'
// A partial version: 1, 1.2, 1.2.3, 1.x, 1.2.*, with an optional pre-release and build on full versions,
// and an optional leading 'v' (node-semver accepts it; its documented grammar does not have it).
const PARTIAL = `v?(${XR})(?:\\.(${XR})(?:\\.(${XR})${PRE}?${BUILD}?)?)?`
const COMPARATOR_RE = new RegExp(`^(~>?|\\^|<=|>=|<|>|=)?${PARTIAL}$`)
const HYPHEN_RE = new RegExp(`^${PARTIAL}\\s+-\\s+${PARTIAL}$`)

interface Partial {
  major?: string
  minor?: string
  patch?: string
  pre?: string
}

const isX = (part: string | undefined): boolean => part === undefined || part === 'x' || part === 'X' || part === '*'
const inc = (n: string): string => (BigInt(n) + 1n).toString()

function partial (m: RegExpExecArray, offset: number, strictWildcards = false): Partial {
  const [major, minor, patch, pre] = [m[offset], m[offset + 1], m[offset + 2], m[offset + 3]]
  // As in node-semver: everything after a wildcard counts as a wildcard (a pre-release after one is ignored),
  // but in a primitive or bare version (not after ~ or ^, nor in a hyphen range) a number cannot follow one.
  const parts = [major, minor, patch].filter((part) => part !== undefined)
  const firstX = parts.findIndex((part) => isX(part))
  if (strictWildcards && firstX !== -1 && parts.slice(firstX).some((part) => !isX(part))) {
    throw new VersError(`a number follows a wildcard in ${JSON.stringify(m[0])}`)
  }
  if (isX(major)) return {}
  if (isX(minor)) return { major }
  if (isX(patch)) return { major, minor }
  return { major, minor, patch, pre }
}

const version = (p: Partial): string =>
  `${p.major ?? '0'}.${p.minor ?? '0'}.${p.patch ?? '0'}${p.pre === undefined ? '' : `-${p.pre}`}`

const from = (lo: string, hi?: string): Interval => ({ lo, loInclusive: true, hi, hiInclusive: false })

// The interval one comparator stands for. node-semver writes exclusive upper bounds as `<X.Y.Z-0`
// to keep pre-releases of X.Y.Z out; here they are `<X.Y.Z` (see README).
function comparatorInterval (op: string, p: Partial): Interval | null {
  if (p.major === undefined) return op === '<' || op === '>' ? null : ALL
  const { major, minor } = p
  if (op === '' || op === '=') {
    if (minor === undefined) return from(`${major}.0.0`, `${inc(major)}.0.0`)
    if (p.patch === undefined) return from(`${major}.${minor}.0`, `${major}.${inc(minor)}.0`)
    const v = version(p)
    return { lo: v, loInclusive: true, hi: v, hiInclusive: true }
  }
  if (op === '~' || op === '~>') {
    if (minor === undefined) return from(version(p), `${inc(major)}.0.0`)
    return from(version(p), `${major}.${inc(minor)}.0`)
  }
  if (op === '^') {
    if (major !== '0' || minor === undefined) return from(version(p), `${inc(major)}.0.0`)
    if (minor !== '0' || p.patch === undefined) return from(version(p), `0.${inc(minor)}.0`)
    return from(version(p), `0.0.${inc(p.patch)}`)
  }
  // A primitive comparator with a partial version.
  const full = p.patch !== undefined
  // The first version above the partial version: 1.2 -> 1.3.0, 1 -> 2.0.0.
  const next = (): string => (minor === undefined ? `${inc(major)}.0.0` : `${major}.${inc(minor)}.0`)
  switch (op) {
    case '>':
      return full ? { lo: version(p), loInclusive: false, hiInclusive: false } : { lo: next(), loInclusive: true, hiInclusive: false }
    case '>=':
      return { lo: version(p), loInclusive: true, hiInclusive: false }
    case '<':
      return { hi: version(p), loInclusive: false, hiInclusive: false }
    default: // '<='
      return full ? { hi: version(p), loInclusive: false, hiInclusive: true } : { hi: next(), loInclusive: false, hiInclusive: false }
  }
}

function hyphenInterval (a: Partial, b: Partial): Interval {
  const lo = a.major === undefined ? undefined : version(a)
  let hi: string | undefined
  let hiInclusive = false
  if (b.major === undefined) hi = undefined
  else if (b.minor === undefined) hi = `${inc(b.major)}.0.0`
  else if (b.patch === undefined) hi = `${b.major}.${inc(b.minor)}.0`
  else { hi = version(b); hiInclusive = true }
  return { lo, loInclusive: lo !== undefined, hi, hiInclusive }
}

// The lowest SemVer version; node-semver writes "matches nothing" as <0.0.0-0.
const MIN = '0.0.0-0'

function isEmpty (i: Interval): boolean {
  if (i.lo === undefined) return i.hi !== undefined && !i.hiInclusive && compareSemver(i.hi, MIN) === 0
  return isEmptyInterval(compareSemver, i)
}

/** Converts an npm range such as `^1.2.3 || >=2.0.0 <2.1.0` to the intervals it stands for. */
export function npmRangeIntervals (range: string): Interval[] {
  if (typeof range !== 'string') throw new TypeError('the range is a string')
  if (range.length > 4096) throw new VersError('the npm range is longer than 4096 characters')
  const sets: Interval[] = []
  for (const raw of range.split('||')) {
    // node-semver ignores build metadata anywhere in a range (1.2+build is 1.2).
    const set = raw.replace(/\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*/g, '').trim()
    let interval: Interval | null = ALL
    const hyphen = HYPHEN_RE.exec(set)
    if (hyphen !== null) {
      interval = hyphenInterval(partial(hyphen, 1), partial(hyphen, 5))
    } else if (set !== '') {
      // node-semver allows whitespace between an operator and its version: `>= 1.2.3`.
      // Only when a version follows: '> = 1.2.3' is not '>=1.2.3' (node-semver rejects it too).
      for (const token of set.replace(/(~>?|\^|<=|>=|<|>|=)\s+(?=v?[0-9xX*])/g, '$1').split(/\s+/)) {
        const m = COMPARATOR_RE.exec(token)
        if (m === null) throw new VersError(`invalid npm range comparator ${JSON.stringify(token)} in ${JSON.stringify(range)}`)
        const op = m[1] ?? ''
        const c = comparatorInterval(op, partial(m, 2, !op.startsWith('~') && op !== '^'))
        interval = c === null || interval === null ? null : intersectWith(compareSemver, interval, c)
      }
    }
    if (interval !== null && interval.lo !== undefined && interval.loInclusive && compareSemver(interval.lo, MIN) === 0) {
      interval = { ...interval, lo: undefined, loInclusive: false } // >=0.0.0-0 has no lower bound
    }
    if (interval !== null && !isEmpty(interval)) sets.push(interval)
  }
  const result = union(compareSemver, sets)
  if (result.length === 0) throw new VersError(`the npm range ${JSON.stringify(range)} matches no version`)
  return result
}
