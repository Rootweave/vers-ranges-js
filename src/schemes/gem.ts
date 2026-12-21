// RubyGems versions (Gem::Version, as univers ports it): numbers and letters separated by dots; '-'
// counts as ".pre."; a part with letters makes a pre-release, which sorts before the release.
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'

type Segment = bigint | string

const PATTERN = /^\s*([0-9]+(?:\.[0-9a-zA-Z]+)*(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)?\s*$/

function canonicalSegments (version: string): Segment[] {
  if (!PATTERN.test(version) || version.trim() === '') throw new VersError(`invalid RubyGems version ${JSON.stringify(version)}`)
  const text = version.trim().replaceAll('-', '.pre.')
  const segments: Segment[] = (text.match(/[0-9]+|[a-z]+/gi) ?? []).map((s) => (/^[0-9]/.test(s) ? BigInt(s) : s))
  // Numeric segments up to the first letters, then the rest; trailing zeros of each are dropped.
  const first = segments.findIndex((s) => typeof s === 'string')
  const parts = first === -1 ? [segments] : [segments.slice(0, first), segments.slice(first)]
  const out: Segment[] = []
  for (const part of parts) {
    let end = part.length
    while (end > 0 && part[end - 1] === 0n) end--
    out.push(...part.slice(0, end))
  }
  return out
}

const cache = new Map<string, Segment[]>()

function parsed (version: string): Segment[] {
  if (typeof version !== 'string') throw new TypeError('a version is a string')
  let result = cache.get(version)
  if (result === undefined) {
    result = canonicalSegments(version)
    if (cache.size > 10000) cache.clear()
    cache.set(version, result)
  }
  return result
}

/** gem: RubyGems versions. */
export const gem: VersionScheme = {
  name: 'gem',
  validate (version) {
    parsed(version)
  },
  compare (a, b) {
    const x = parsed(a)
    const y = parsed(b)
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const l = x[i] ?? 0n
      const r = y[i] ?? 0n
      if (l === r) continue
      // Letters (a pre-release) sort before numbers.
      if (typeof l === 'string' && typeof r === 'bigint') return -1
      if (typeof l === 'bigint' && typeof r === 'string') return 1
      return cmp(l as never, r as never)
    }
    return 0
  }
}
