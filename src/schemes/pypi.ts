// PEP 440 version ordering (https://packaging.python.org/en/latest/specifications/version-specifiers/).
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'

// The PEP 440 grammar, as in packaging.version (case-insensitive, an optional leading "v").
const PATTERN = new RegExp(
  '^v?' +
  '(?:(?<epoch>[0-9]+)!)?' +
  '(?<release>[0-9]+(?:\\.[0-9]+)*)' +
  '(?<pre>[-_.]?(?<pre_l>alpha|a|beta|b|preview|pre|c|rc)[-_.]?(?<pre_n>[0-9]+)?)?' +
  '(?<post>(?:-(?<post_n1>[0-9]+))|(?:[-_.]?(?<post_l>post|rev|r)[-_.]?(?<post_n2>[0-9]+)?))?' +
  '(?<dev>[-_.]?(?<dev_l>dev)[-_.]?(?<dev_n>[0-9]+)?)?' +
  '(?:\\+(?<local>[a-z0-9]+(?:[-_.][a-z0-9]+)*))?$',
  'i'
)

/** [kind, rank, number]: kind -1 and 1 are sentinels below and above any real value (kind 0). */
type Part = readonly [number, number, bigint]
const NEG: Part = [-1, 0, 0n]
const POS: Part = [1, 0, 0n]

interface Key {
  epoch: bigint
  release: bigint[]
  pre: Part
  post: Part
  dev: Part
  local: ReadonlyArray<readonly [number, bigint | string]> | null
}

/** Pre-release label ranks: a < b < rc. */
const PRE_RANKS: Record<string, number> = { alpha: 0, a: 0, beta: 1, b: 1, c: 2, pre: 2, preview: 2, rc: 2 }
const cache = new Map<string, Key>()

function key (version: string): Key {
  const cached = cache.get(version)
  if (cached) return cached
  // packaging ignores surrounding whitespace.
  const m = PATTERN.exec(version.trim())
  if (m === null || m.groups === undefined) throw new VersError(`invalid PyPI version ${JSON.stringify(version)}`)
  const g = m.groups
  const release = (g.release as string).split('.').map((n) => BigInt(n))
  // Trailing zeros of the release do not matter: 1.0 == 1.0.0.
  while (release.length > 1 && release[release.length - 1] === 0n) release.pop()
  const preRank = g.pre_l === undefined ? null : PRE_RANKS[g.pre_l.toLowerCase()] as number
  const hasPost = g.post !== undefined
  const hasDev = g.dev !== undefined
  // Order of pre-release labels: dev-only < a < b < rc < (no pre-release).
  let pre: Part
  if (preRank !== null) pre = [0, preRank, BigInt(g.pre_n ?? '0')]
  else if (!hasPost && hasDev) pre = NEG
  else pre = POS
  const post: Part = hasPost ? [0, 0, BigInt(g.post_n1 ?? g.post_n2 ?? '0')] : NEG
  const dev: Part = hasDev ? [0, 0, BigInt(g.dev_n ?? '0')] : POS
  const local = g.local === undefined
    ? null
    : g.local.toLowerCase().split(/[-_.]/).map((part): readonly [number, bigint | string] =>
      /^[0-9]+$/.test(part) ? [1, BigInt(part)] : [0, part])
  const result = { epoch: BigInt(g.epoch ?? '0'), release, pre, post, dev, local }
  if (cache.size > 10000) cache.clear()
  cache.set(version, result)
  return result
}

function comparePart (a: Part, b: Part): number {
  return cmp(a[0], b[0]) || cmp(a[1], b[1]) || cmp(a[2], b[2])
}

export const pypi: VersionScheme = {
  name: 'pypi',
  validate (version) {
    key(version)
  },
  compare (a, b) {
    const x = key(a)
    const y = key(b)
    let result = cmp(x.epoch, y.epoch)
    if (result) return result
    for (let i = 0; i < Math.max(x.release.length, y.release.length); i++) {
      result = cmp(x.release[i] ?? 0n, y.release[i] ?? 0n)
      if (result) return result
    }
    result = comparePart(x.pre, y.pre) || comparePart(x.post, y.post) || comparePart(x.dev, y.dev)
    if (result) return result
    // A version without a local label sorts before the same version with one.
    if (x.local === null || y.local === null) return cmp(x.local === null ? 0 : 1, y.local === null ? 0 : 1)
    for (let i = 0; i < Math.max(x.local.length, y.local.length); i++) {
      const l = x.local[i]
      const r = y.local[i]
      if (l === undefined || r === undefined) return l === undefined ? -1 : 1
      // Numeric segments sort after alphanumeric ones; same kinds compare by value.
      result = cmp(l[0], r[0]) || cmp(l[1] as never, r[1] as never)
      if (result) return result
    }
    return 0
  }
}
