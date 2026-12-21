// RPM package versions ([epoch:]version[-release]), compared as rpm's rpmvercmp does, including '~'
// (sorts before anything, even the end) and '^' (sorts after the end, before anything else); as in
// univers, a missing release compares as an empty one, so 1.0 < 1.0-1.
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'

interface Parsed {
  epoch: bigint
  version: string
  release: string
}

// Characters rpm permits in version and release fields (without the macro characters % { }).
const PART = /^[A-Za-z0-9._+~^]+$/

function parseRpm (text: string): Parsed {
  if (typeof text !== 'string') throw new TypeError('a version is a string')
  const fail = (why: string): never => { throw new VersError(`invalid RPM version ${JSON.stringify(text)}: ${why}`) }
  let rest = text
  let epoch = 0n
  const colon = text.indexOf(':')
  if (colon !== -1) {
    const e = text.slice(0, colon)
    if (!/^[0-9]+$/.test(e)) fail('the epoch is not a number')
    epoch = BigInt(e)
    rest = text.slice(colon + 1)
  }
  const parts = rest.split('-')
  if (parts.length > 2) fail("more than one '-' (version and release cannot contain one)")
  const [version, release] = parts as [string, string | undefined]
  if (!PART.test(version)) fail('the version is empty or has an invalid character')
  if (release !== undefined && !PART.test(release)) fail('the release is empty or has an invalid character')
  return { epoch, version, release: release ?? '' }
}

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9'
const isAlpha = (c: string | undefined): boolean => c !== undefined && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'))
const isSeparator = (c: string | undefined): boolean => c !== undefined && !isDigit(c) && !isAlpha(c) && c !== '~' && c !== '^'

/** rpm's rpmvercmp. */
export function rpmvercmp (a: string, b: string): number {
  if (a === b) return 0
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    while (isSeparator(a[i])) i++
    while (isSeparator(b[j])) j++
    if (a[i] === '~' || b[j] === '~') {
      if (a[i] !== '~') return 1
      if (b[j] !== '~') return -1
      i++
      j++
      continue
    }
    if (a[i] === '^' || b[j] === '^') {
      if (i >= a.length) return -1
      if (j >= b.length) return 1
      if (a[i] !== '^') return 1
      if (b[j] !== '^') return -1
      i++
      j++
      continue
    }
    if (i >= a.length || j >= b.length) break
    const numeric = isDigit(a[i])
    const test = numeric ? isDigit : isAlpha
    const si = i
    const sj = j
    while (test(a[i])) i++
    while (test(b[j])) j++
    // Segments of different kinds: a number is newer than letters.
    if (j === sj) return numeric ? 1 : -1
    let x = a.slice(si, i)
    let y = b.slice(sj, j)
    if (numeric) {
      x = x.replace(/^0+/, '')
      y = y.replace(/^0+/, '')
      if (x.length !== y.length) return cmp(x.length, y.length)
    }
    const result = cmp(x, y)
    if (result) return result
  }
  if (i >= a.length && j >= b.length) return 0
  return i >= a.length ? -1 : 1
}

const cache = new Map<string, Parsed>()

function parsed (version: string): Parsed {
  let result = cache.get(version)
  if (result === undefined) {
    result = parseRpm(version)
    if (cache.size > 10000) cache.clear()
    cache.set(version, result)
  }
  return result
}

/** rpm: Red Hat, Fedora, SUSE and other RPM-based distributions. */
export const rpm: VersionScheme = {
  name: 'rpm',
  validate (version) {
    parsed(version)
  },
  compare (a, b) {
    const x = parsed(a)
    const y = parsed(b)
    return cmp(x.epoch, y.epoch) || rpmvercmp(x.version, y.version) || rpmvercmp(x.release, y.release)
  }
}
