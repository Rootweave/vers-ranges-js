// OSV "affected" entries (https://ossf.github.io/osv-schema/) as version intervals.
import { VersError } from './errors.js'
import { ALL, type Compare, type Interval, intersect, union } from './intervals.js'

/** OSV ecosystem names (before any ':' suffix) and the VERS type of their versions. */
export const OSV_ECOSYSTEMS: Readonly<Record<string, string>> = Object.freeze({
  npm: 'npm',
  PyPI: 'pypi',
  Maven: 'maven',
  NuGet: 'nuget',
  ConanCenter: 'conan',
  Alpine: 'apk'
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
export function osvIntervals (affected: OsvAffected, compare: Compare, validate: (version: string) => void, ignoreGit = false): Interval[] {
  if (affected === null || typeof affected !== 'object') throw new TypeError('expected an OSV affected object')
  const intervals: Interval[] = []
  const checked = (version: unknown, what: string): string => {
    if (typeof version !== 'string' || version === '') throw new VersError(`invalid OSV ${what} ${JSON.stringify(version)}`)
    try {
      validate(version)
    } catch (error) {
      if (error instanceof VersError) throw new VersError(`invalid OSV ${what} ${JSON.stringify(version)}: ${error.message}`)
      throw error
    }
    return version
  }
  for (const range of affected.ranges ?? []) {
    if (range === null || typeof range !== 'object' || !Array.isArray(range.events)) throw new VersError('an OSV range has events')
    if (range.type === 'GIT') {
      // Commit ranges need the repository's history. OSV databases list the versions they cover in
      // `versions`, which then stands in for them.
      if (ignoreGit || (Array.isArray(affected.versions) && affected.versions.length > 0)) continue
      throw new VersError('a GIT range (commit hashes) cannot be expressed as VERS and the entry lists no versions; pass ignoreGit to skip it')
    }
    if (range.type !== 'SEMVER' && range.type !== 'ECOSYSTEM') throw new VersError(`unknown OSV range type ${JSON.stringify(range.type)}`)
    const events: Array<{ kind: typeof EVENTS[number], version: string }> = []
    let limit: string | undefined
    let unlimited = false
    let introduced = false
    for (const event of range.events) {
      const keys = event === null || typeof event !== 'object' ? [] : Object.keys(event)
      const kind = EVENTS.find((k) => k === keys[0])
      if (keys.length !== 1 || kind === undefined) throw new VersError(`an OSV event has exactly one of ${EVENTS.join(', ')}: ${JSON.stringify(event)}`)
      const value = event[kind]
      if (kind === 'limit') {
        if (value === '*') unlimited = true
        else if (limit === undefined || compare(checked(value, 'limit'), limit) > 0) limit = value
        continue
      }
      if (kind === 'introduced') {
        introduced = true
        if (value === '0') {
          events.push({ kind, version: value })
          continue
        }
      }
      events.push({ kind, version: checked(value, kind) })
    }
    if (!introduced) throw new VersError('an OSV range has at least one "introduced" event')
    if (events.some((e) => e.kind === 'fixed') && events.some((e) => e.kind === 'last_affected')) {
      throw new VersError('an OSV range has "fixed" or "last_affected" events, not both')
    }
    // "0" sorts first; the sort is stable, so events at equal versions keep their order.
    events.sort((a, b) => a.version === '0' || b.version === '0'
      ? (a.version === '0' ? 0 : 1) - (b.version === '0' ? 0 : 1)
      : compare(a.version, b.version))
    let open: Interval | null = null
    const found: Interval[] = []
    for (const e of events) {
      if (e.kind === 'introduced') {
        if (open === null) open = e.version === '0' ? { ...ALL } : { lo: e.version, loInclusive: true, hiInclusive: false }
      } else if (open !== null) {
        found.push({ ...open, hi: e.version, hiInclusive: e.kind === 'last_affected' })
        open = null
      }
    }
    if (open !== null) found.push(open)
    const bound: Interval = limit === undefined || unlimited ? ALL : { loInclusive: false, hi: limit, hiInclusive: false }
    for (const i of found) intervals.push(intersect(compare, i, bound))
  }
  if (affected.versions !== undefined && !Array.isArray(affected.versions)) throw new VersError('OSV versions is a list')
  for (const version of affected.versions ?? []) {
    const v = checked(version, 'version')
    intervals.push({ lo: v, loInclusive: true, hi: v, hiInclusive: true })
  }
  const result = union(compare, intervals)
  if (result.length === 0) throw new VersError('the OSV entry marks no version as affected')
  return result
}
