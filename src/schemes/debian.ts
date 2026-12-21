// Debian package versions (Debian Policy 5.6.12, dpkg's verrevcmp): [epoch:]upstream[-revision].
// Validation follows `dpkg --validate-version`, which also rejects what dpkg only warns about.
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'

interface Parsed {
  epoch: number
  upstream: string
  revision: string
}

const EPOCH_MAX = 2147483647

function parseDebian (version: string): Parsed {
  if (typeof version !== 'string') throw new TypeError('a version is a string')
  const fail = (why: string): never => { throw new VersError(`invalid Debian version ${JSON.stringify(version)}: ${why}`) }
  if (version === '') fail('empty')
  if (/\s/.test(version)) fail('whitespace')
  let epoch = 0
  let rest = version
  const colon = version.indexOf(':')
  if (colon !== -1) {
    const text = version.slice(0, colon)
    // dpkg reads the epoch with strtol, which accepts a leading '+'.
    if (!/^[+]?[0-9]+$/.test(text)) fail('the epoch is not a number')
    if (Number(text) > EPOCH_MAX) fail('the epoch is too big')
    epoch = Number(text)
    rest = version.slice(colon + 1)
    if (rest === '') fail('nothing after the epoch')
  }
  const hyphen = rest.lastIndexOf('-')
  const upstream = hyphen === -1 ? rest : rest.slice(0, hyphen)
  const revision = hyphen === -1 ? '' : rest.slice(hyphen + 1)
  if (upstream === '') fail('the upstream version is empty')
  if (hyphen !== -1 && revision === '') fail('the revision is empty')
  if (!/^[0-9]/.test(upstream)) fail('the upstream version does not start with a digit')
  if (!/^[A-Za-z0-9.+~:-]*$/.test(upstream)) fail('invalid character in the upstream version')
  if (!/^[A-Za-z0-9.+~]*$/.test(revision)) fail('invalid character in the revision')
  return { epoch, upstream, revision }
}

const isDigit = (c: number): boolean => c >= 48 && c <= 57
const isAlpha = (c: number): boolean => (c >= 65 && c <= 90) || (c >= 97 && c <= 122)

// dpkg's order(): '~' sorts before everything, even the end of the part; then letters; then other characters.
function order (c: number): number {
  if (Number.isNaN(c) || isDigit(c)) return 0
  if (isAlpha(c)) return c
  if (c === 126) return -1 // '~'
  return c + 256
}

/** dpkg's verrevcmp, on ASCII strings. */
function verrevcmp (a: string, b: string): number {
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    let firstDiff = 0
    while ((i < a.length && !isDigit(a.charCodeAt(i))) || (j < b.length && !isDigit(b.charCodeAt(j)))) {
      const ac = order(a.charCodeAt(i))
      const bc = order(b.charCodeAt(j))
      if (ac !== bc) return cmp(ac, bc)
      i++
      j++
    }
    while (a.charCodeAt(i) === 48) i++
    while (b.charCodeAt(j) === 48) j++
    while (isDigit(a.charCodeAt(i)) && isDigit(b.charCodeAt(j))) {
      if (firstDiff === 0) firstDiff = cmp(a.charCodeAt(i), b.charCodeAt(j))
      i++
      j++
    }
    if (isDigit(a.charCodeAt(i))) return 1
    if (isDigit(b.charCodeAt(j))) return -1
    if (firstDiff !== 0) return firstDiff
  }
  return 0
}

const cache = new Map<string, Parsed>()

function parsed (version: string): Parsed {
  let result = cache.get(version)
  if (result === undefined) {
    result = parseDebian(version)
    if (cache.size > 10000) cache.clear()
    cache.set(version, result)
  }
  return result
}

/** deb: Debian and Ubuntu package versions, ordered as dpkg orders them. */
export const deb: VersionScheme = {
  name: 'deb',
  validate (version) {
    parsed(version)
  },
  compare (a, b) {
    const x = parsed(a)
    const y = parsed(b)
    return cmp(x.epoch, y.epoch) || verrevcmp(x.upstream, y.upstream) || verrevcmp(x.revision, y.revision)
  }
}
