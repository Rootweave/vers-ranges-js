// SemVer 2.0.0 precedence (https://semver.org/), used for the npm type.
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'

// The regular expression suggested by semver.org (numeric identifiers without leading zeros).
const PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/

interface Parsed {
  core: [bigint, bigint, bigint]
  pre: string[]
}

function parseSemver (version: string): Parsed {
  const m = PATTERN.exec(version)
  if (m === null) throw new VersError(`invalid SemVer version ${JSON.stringify(version)}`)
  return {
    core: [BigInt(m[1] as string), BigInt(m[2] as string), BigInt(m[3] as string)],
    pre: m[4] === undefined ? [] : m[4].split('.')
  }
}

const isNumeric = (identifier: string): boolean => /^[0-9]+$/.test(identifier)

export function compareSemver (a: string, b: string): number {
  const x = parseSemver(a)
  const y = parseSemver(b)
  for (let i = 0; i < 3; i++) {
    const result = cmp(x.core[i] as bigint, y.core[i] as bigint)
    if (result) return result
  }
  // A version without pre-release identifiers has higher precedence.
  if (x.pre.length === 0 && y.pre.length === 0) return 0
  if (x.pre.length === 0) return 1
  if (y.pre.length === 0) return -1
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const l = x.pre[i]
    const r = y.pre[i]
    if (l === undefined || r === undefined) return l === undefined ? -1 : 1
    const ln = isNumeric(l)
    const rn = isNumeric(r)
    // Numeric identifiers have lower precedence than alphanumeric ones.
    const result = ln && rn ? cmp(BigInt(l), BigInt(r)) : ln !== rn ? (ln ? -1 : 1) : cmp(l, r)
    if (result) return result
  }
  return 0
}

export const npm: VersionScheme = {
  name: 'npm',
  validate (version) {
    parseSemver(version)
  },
  compare: compareSemver
}

/** cargo: crates.io versions are SemVer 2.0.0; build metadata does not count, as in SemVer precedence. */
export const cargo: VersionScheme = {
  name: 'cargo',
  validate (version) {
    parseSemver(version)
  },
  compare: compareSemver
}

const stripV = (version: string): string => (version.startsWith('v') ? version.slice(1) : version)

/**
 * golang: Go module versions, SemVer 2.0.0 with a leading "v" (v1.2.3, v0.0.0-20210101000000-abcdef123456,
 * v2.0.0+incompatible); OSV writes them without the "v", so it is optional. v1.2.3 and 1.2.3 are equal.
 */
export const golang: VersionScheme = {
  name: 'golang',
  validate (version) {
    parseSemver(stripV(version))
  },
  compare: (a, b) => compareSemver(stripV(a), stripV(b))
}

/** hex: Hex (Elixir, Erlang) package versions are SemVer 2.0.0, compared as Elixir's Version does (build ignored). */
export const hex: VersionScheme = {
  name: 'hex',
  validate (version) {
    parseSemver(version)
  },
  compare: compareSemver
}
