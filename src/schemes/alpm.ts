// Arch Linux (alpm/pacman) version comparison, as in univers (from repology's arch.py):
// [epoch:]version[-release], compared by runs of digits, letters and other characters.
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'

const DIGIT = 0
const ALPHA = 1
const OTHER = 2

function kind (c: string): number {
  if (c >= '0' && c <= '9') return DIGIT
  if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) return ALPHA
  return OTHER
}

function runs (text: string): string[] {
  // Slices instead of string concatenation, which made long runs quadratic.
  const parts: string[] = []
  let start = 0
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || kind(text[i] as string) !== kind(text[start] as string)) {
      parts.push(text.slice(start, i))
      start = i
    }
  }
  return parts
}

function rpmvercmp (a: string, b: string): number {
  const x = runs(a)
  const y = runs(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p1 = x[i]
    const p2 = y[i]
    if (p1 === undefined) return kind((p2 as string)[0] as string) === ALPHA ? 1 : -1
    if (p2 === undefined) return kind(p1[0] as string) === ALPHA ? -1 : 1
    const t1 = kind(p1[0] as string)
    const t2 = kind(p2[0] as string)
    if (t1 !== t2) {
      if (t1 === DIGIT) return 1
      if (t2 === DIGIT) return -1
      return t1 === OTHER ? 1 : -1
    }
    const result = t1 === OTHER ? cmp(p1.length, p2.length) : t1 === DIGIT ? cmp(BigInt(p1), BigInt(p2)) : cmp(p1, p2)
    if (result) return result
  }
  return 0
}

function split (version: string): [string, string, string | null] {
  const colon = version.indexOf(':')
  const epoch = colon === -1 ? '0' : version.slice(0, colon)
  let rest = colon === -1 ? version : version.slice(colon + 1)
  let release: string | null = null
  const dash = rest.lastIndexOf('-')
  if (dash !== -1) {
    release = rest.slice(dash + 1)
    rest = rest.slice(0, dash)
  }
  return [epoch, rest, release]
}

export const alpm: VersionScheme = {
  name: 'alpm',
  validate (version) {
    if (version === '') throw new VersError('an empty alpm version')
  },
  compare (a, b) {
    const [e1, v1, r1] = split(a)
    const [e2, v2, r2] = split(b)
    return rpmvercmp(e1, e2) || rpmvercmp(v1, v2) || (r1 !== null && r2 !== null ? rpmvercmp(r1, r2) : 0)
  }
}
