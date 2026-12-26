// Maven version ordering, as in the ComparableVersion algorithm of Maven 3 before 3.9
// (the variant the VERS test suite follows, through univers' port of pymaven).
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'

type Item = bigint | string | Item[]

// Bounds recursion in compareItem(); univers (Python recursion limit) fails at about 1000.
const MAX_DEPTH = 500

const QUALIFIERS = ['alpha', 'beta', 'milestone', 'rc', 'snapshot', '', 'sp']
const ALIASES: Record<string, string> = { ga: '', final: '', release: '', cr: 'rc' }

function isFalsy (item: Item): boolean {
  return item === 0n || item === '' || (Array.isArray(item) && item.length === 0)
}

/**
 * Removes trailing "null" items (0, "" and empty lists). As in the reference
 * implementation, a null item found before a trailing sub-list removes the last
 * element of the list.
 */
function normalize (list: Item[]): Item[] {
  for (let i = list.length - 1; i >= 0; i--) {
    const item = list[i] as Item
    if (isFalsy(item)) list.pop()
    else if (!Array.isArray(item)) break
  }
  return list
}

function parseBuffer (buffer: string, followedByDigit = false): Item {
  if (/^[0-9]+$/.test(buffer)) return BigInt(buffer)
  let value = buffer
  if (followedByDigit && value.length === 1) {
    value = ({ a: 'alpha', b: 'beta', m: 'milestone' } as Record<string, string>)[value] ?? value
  }
  return Object.hasOwn(ALIASES, value) ? ALIASES[value] as string : value
}

const isDigit = (c: string): boolean => c >= '0' && c <= '9'

function parseMaven (version: string): Item[] {
  const buffer = version.trim().toLowerCase()
  const parsed: Item[] = []
  let current = parsed
  let start = 0
  let digit = false
  let depth = 0
  const newList = (): void => {
    // Each '-' and each switch between letters and digits nests a list; comparison recurses per level.
    if (++depth > MAX_DEPTH) throw new VersError(`a Maven version with more than ${MAX_DEPTH} nested parts`)
    normalize(current)
    const sub: Item[] = []
    current.push(sub)
    current = sub
  }
  for (let i = 0; i < buffer.length; i++) {
    const c = buffer[i] as string
    if (c === '.' || c === '-') {
      current.push(i === start ? 0n : parseBuffer(buffer.slice(start, i)))
      start = i + 1
      if (c === '-') newList()
    } else if (isDigit(c)) {
      if (!digit && i > start) {
        current.push(parseBuffer(buffer.slice(start, i), true))
        newList()
        start = i
      }
      digit = true
    } else {
      if (digit && i > start) {
        current.push(parseBuffer(buffer.slice(start, i)))
        newList()
        start = i
      }
      digit = false
    }
  }
  if (buffer.length > start) current.push(parseBuffer(buffer.slice(start)))
  normalize(current)
  return normalize(parsed)
}

function stringValue (s: string): string {
  const index = QUALIFIERS.indexOf(s)
  return index !== -1 ? String(index + 1) : `${QUALIFIERS.length}-${s}`
}

function compareItem (self: Item, other: Item | undefined): number {
  if (typeof self === 'bigint') {
    if (other === undefined) return cmp(self, 0n)
    return typeof other === 'bigint' ? cmp(self, other) : 1
  }
  if (typeof self === 'string') {
    if (other === undefined) return compareItem(self, '')
    if (typeof other !== 'string') return -1
    return cmp(stringValue(self), stringValue(other))
  }
  if (other === undefined) return self.length === 0 ? 0 : compareItem(self[0] as Item, undefined)
  if (typeof other === 'bigint') return -1
  if (typeof other === 'string') return 1
  for (let i = 0; i < Math.max(self.length, other.length); i++) {
    const left = self[i]
    const right = other[i]
    const result = left === undefined ? (right === undefined ? 0 : -compareItem(right, undefined)) : compareItem(left, right)
    if (result) return result
  }
  return 0
}

const cache = new Map<string, Item[]>()

function parsedMaven (version: string): Item[] {
  let parsed = cache.get(version)
  if (parsed === undefined) {
    parsed = parseMaven(version)
    if (cache.size > 10000) cache.clear()
    cache.set(version, parsed)
  }
  return parsed
}

export const maven: VersionScheme = {
  name: 'maven',
  validate (version) {
    if (version.trim() === '') throw new VersError('an empty Maven version')
    parsedMaven(version)
  },
  compare (a, b) {
    return compareItem(parsedMaven(a), parsedMaven(b))
  }
}
