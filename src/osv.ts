// OSV "affected" entries (https://ossf.github.io/osv-schema/) as version intervals.
import { VersError } from './errors.js'
import { ALL, type Compare, type Interval, intersect, union } from './intervals.js'

/** OSV ecosystem names (before any ':' suffix) and the VERS type of their versions. */
export const OSV_ECOSYSTEMS: Readonly<Record<string, string>> = Object.freeze({
  npm: 'npm',
  'crates.io': 'cargo',
  Go: 'golang',
  RubyGems: 'gem',
  Hex: 'hex',
  Packagist: 'composer',
  PyPI: 'pypi',
  Maven: 'maven',
  NuGet: 'nuget',
  ConanCenter: 'conan',
  Alpine: 'apk',
  // Distributions whose versions osv.dev orders like Alpine's (its APK ecosystem).
  Wolfi: 'apk',
  Chainguard: 'apk',
  MinimOS: 'apk',
  Alpaquita: 'apk',
  'BellSoft Hardened Containers': 'apk',
  CleanStart: 'apk',
  Debian: 'deb',
  Ubuntu: 'deb',
  'Red Hat': 'rpm',
  'Rocky Linux': 'rpm',
  AlmaLinux: 'rpm',
  SUSE: 'rpm',
  openSUSE: 'rpm',
  Mageia: 'rpm',
  'Azure Linux': 'rpm',
  openEuler: 'rpm'
})

/** The parts of an OSV `affected` entry that are used. */
export interface OsvAffected {
  package?: { ecosystem?: string }
  ranges?: ReadonlyArray<{ type: string, events: ReadonlyArray<Record<string, string>> }>
  versions?: readonly string[]
}

const EVENTS = ['introduced', 'fixed', 'last_affected', 'limit'] as const

/** The VERS type for an OSV ecosystem such as "PyPI" or "Alpine:v3.20", or undefined. */
export function osvType (ecosystem: string): string | undefined {
  const name = ecosystem.split(':')[0] as string
  return Object.hasOwn(OSV_ECOSYSTEMS, name) ? OSV_ECOSYSTEMS[name] : undefined
}

/**
 * The versions an OSV entry marks as affected, following the evaluation algorithm of the OSV schema:
 * per range, events sorted by version; "introduced" opens an interval ("0": from the lowest version),
 * "fixed" closes it before the version, "last_affected" after it; "limit" events bound the range
 * from above (the highest limit counts, "*" is none). Ranges and the versions list are joined.
 * GIT ranges are skipped if the entry lists versions (or ignoreGit is set), and throw otherwise.
 */
export interface OsvContext {
  compare: Compare
  /** Throws VersError for a version that is not valid for the type. */
  validate: (version: string) => void
  /** Throws VersError if the versions cannot be ordered consistently (orderings that are not transitive). */
  checkOrder?: (versions: string[]) => void
  ignoreGit?: boolean
}

export function osvIntervals (affected: OsvAffected, context: OsvContext): Interval[] {
  const { compare, validate, ignoreGit = false } = context
  if (affected === null || typeof affected !== 'object') throw new TypeError('expected an OSV affected object')
  if (affected.ranges != null && !Array.isArray(affected.ranges)) throw new VersError('OSV ranges is a list')
  if (affected.versions != null && !Array.isArray(affected.versions)) throw new VersError('OSV versions is a list')
  const intervals: Interval[] = []
  const all: string[] = []
  const checked = (version: unknown, what: string): string => {
    if (typeof version !== 'string' || version === '') throw new VersError(`invalid OSV ${what} ${JSON.stringify(version)}`)
    try {
      validate(version)
    } catch (error) {
      if (error instanceof VersError) throw new VersError(`invalid OSV ${what} ${JSON.stringify(version)}: ${error.message}`)
      throw error
    }
    all.push(version)
    return version
  }
  const parsed: Array<{ events: Array<{ kind: typeof EVENTS[number], version: string, lowest: boolean }>, limit?: string }> = []
  for (const range of affected.ranges ?? []) {
    if (range === null || typeof range !== 'object' || !Array.isArray(range.events)) throw new VersError('an OSV range has events')
    if (range.type === 'GIT') {
      // Commit ranges need the repository's history. OSV databases list the versions they cover in
      // `versions`, which then stands in for them.
      if (ignoreGit || (Array.isArray(affected.versions) && affected.versions.length > 0)) continue
      throw new VersError('a GIT range (commit hashes) cannot be expressed as VERS and the entry lists no versions; pass ignoreGit to skip it')
    }
    if (range.type !== 'SEMVER' && range.type !== 'ECOSYSTEM') throw new VersError(`unknown OSV range type ${JSON.stringify(range.type)}`)
    const events: Array<{ kind: typeof EVENTS[number], version: string, lowest: boolean }> = []
    let limit: string | undefined
    let unlimited = false
    let introduced = false
    for (const event of range.events) {
      const keys = event === null || typeof event !== 'object' ? [] : Object.keys(event)
      const kind = EVENTS.find((k) => k === keys[0])
      if (keys.length !== 1 || kind === undefined) throw new VersError(`an OSV event has exactly one of ${EVENTS.join(', ')}: ${JSON.stringify(event)}`)
      const value = event[kind]
      if (kind === 'limit') {
        if (value === '*') {
          unlimited = true
        } else {
          const v = checked(value, 'limit')
          if (limit === undefined || compare(v, limit) > 0) limit = v
        }
        continue
      }
      if (kind === 'introduced') introduced = true
      // Only an introduced "0" means "from the lowest version"; elsewhere "0" is a version.
      if (kind === 'introduced' && value === '0') events.push({ kind, version: value, lowest: true })
      else events.push({ kind, version: checked(value, kind), lowest: false })
    }
    if (!introduced) throw new VersError('an OSV range has at least one "introduced" event')
    if (events.some((e) => e.kind === 'fixed') && events.some((e) => e.kind === 'last_affected')) {
      throw new VersError('an OSV range has "fixed" or "last_affected" events, not both')
    }
    parsed.push({ events, limit: unlimited ? undefined : limit })
  }
  for (const version of affected.versions ?? []) checked(version, 'version')
  // Under an ordering that is not transitive, sorting, merging and "the highest limit" are not well defined.
  context.checkOrder?.(all)
  for (const { events, limit } of parsed) {
    // An introduced "0" sorts first; the sort is stable, so events at equal versions keep their order.
    events.sort((a, b) => a.lowest || b.lowest ? (a.lowest ? 0 : 1) - (b.lowest ? 0 : 1) : compare(a.version, b.version))
    let open: Interval | null = null
    const found: Interval[] = []
    for (const e of events) {
      if (e.kind === 'introduced') {
        if (open === null) open = e.lowest ? { ...ALL } : { lo: e.version, loInclusive: true, hiInclusive: false }
      } else if (open !== null) {
        found.push({ ...open, hi: e.version, hiInclusive: e.kind === 'last_affected' })
        open = null
      }
    }
    if (open !== null) found.push(open)
    const bound: Interval = limit === undefined ? ALL : { loInclusive: false, hi: limit, hiInclusive: false }
    for (const i of found) intervals.push(intersect(compare, i, bound))
  }
  for (const v of affected.versions ?? []) intervals.push({ lo: v, loInclusive: true, hi: v, hiInclusive: true })
  const result = union(compare, intervals)
  if (result.length === 0) throw new VersError('the OSV entry marks no version as affected')
  return result
}
