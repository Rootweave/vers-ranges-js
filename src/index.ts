/**
 * VERS version range specifiers (package-url/vers-spec): parse, validate,
 * normalize and test containment, with per-type version ordering.
 *
 * This project is developed and maintained by an AI coding agent at Rootweave.
 *
 * @packageDocumentation
 */

import { VersError } from './errors.js'
import { alpm } from './schemes/alpm.js'
import { composer } from './schemes/composer.js'
import { conan } from './schemes/conan.js'
import { deb } from './schemes/debian.js'
import { gem } from './schemes/gem.js'
import { apk, gentoo } from './schemes/gentoo.js'
import { maven } from './schemes/maven.js'
import type { Interval } from './intervals.js'
import { npmRangeIntervals } from './native/npm.js'
import { OSV_ECOSYSTEMS, type OsvAffected, osvIntervals, osvType } from './osv.js'
import { nuget } from './schemes/nuget.js'
import { openssl } from './schemes/openssl.js'
import { pypi } from './schemes/pypi.js'
import { rpm } from './schemes/rpm.js'
import type { VersionScheme } from './schemes/scheme.js'
import { cargo, golang, hex, npm } from './schemes/semver.js'
import { datetime, intdot, lexicographic } from './schemes/simple.js'

export { VersError }
export type { OsvAffected }
export type { VersionScheme }

/** A comparator; "=" is the implicit equality comparator (written as a bare version). */
export type Comparator = '=' | '!=' | '<' | '<=' | '>' | '>=' | '*'

/** One constraint: a comparator and a decoded version ("" for "*"). */
export interface Constraint {
  readonly comparator: Comparator
  readonly version: string
}

const SCHEMES = new Map<string, VersionScheme>()
for (const scheme of [npm, cargo, golang, hex, pypi, maven, nuget, openssl, conan, apk, gentoo, alpm, deb, rpm, gem, composer, intdot, lexicographic, datetime]) {
  SCHEMES.set(scheme.name, Object.freeze(scheme))
}

/** The VERS types this package can order versions for. */
export function supportedTypes (): string[] {
  return [...SCHEMES.keys()].sort()
}

/** The version scheme of a VERS type, or undefined if it is not supported. */
export function getScheme (type: string): VersionScheme | undefined {
  return SCHEMES.get(type)
}

function schemeFor (type: string): VersionScheme {
  const scheme = SCHEMES.get(type)
  if (scheme === undefined) {
    throw new VersError(`unsupported VERS type ${JSON.stringify(type)}; supported: ${supportedTypes().join(', ')}`)
  }
  return scheme
}

// Types whose reference ordering is not transitive (inherited from univers and the suite):
// maven and conan have cycles (maven 1 < 1.a < 1a1 < 1), alpm equality is not transitive
// (1.0 = 1.0-1 and 1.0 = 1.0-2, but 1.0-1 < 1.0-2).
const NOT_TRANSITIVE: ReadonlySet<string> = new Set(['maven', 'conan', 'alpm'])

const TYPE_RE = /^[a-z][a-z0-9.-]*$/
// ASCII whitespace (WHATWG definition): tab, line feed, form feed, carriage return, space.
const WHITESPACE_RE = /[\t\n\f\r ]/
// 5.3.3.2: characters that shall be percent-encoded in a version; a space is encoded as %20.
const MUST_ENCODE = new Set(['>', '<', '=', '!', '*', '|', '%', ' '])
const PERCENT_RE = /%(?![0-9A-F]{2})/

/** The canonical encoding of a decoded version. */
function encodeVersion (version: string): string {
  let out = ''
  for (const char of version) {
    out += MUST_ENCODE.has(char) ? '%' + char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0') : char
  }
  return out
}

// 5.3.3.2: printable ASCII; the space is the one exception (percent-encoded in the string).
function checkCharacters (version: string): void {
  if (!/^[\x20-\x7e]*$/.test(version)) throw new VersError(`a version is printable ASCII: ${JSON.stringify(version)}`)
}

function decodeVersion (raw: string, strict: boolean): string {
  if (strict ? PERCENT_RE.test(raw) : /%(?![0-9A-Fa-f]{2})/.test(raw)) {
    throw new VersError(`invalid percent-encoding in version ${JSON.stringify(raw)}`)
  }
  const version = raw.replace(/%([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
  checkCharacters(version)
  if (!strict) {
    // A raw '<', '>', '=', '!' or '*' inside a version, or a space at either end, almost certainly comes
    // from formatting such as 'vers:npm/>=1.0 | <2.0'; repairing it would mean guessing.
    if (/[<>=!*]/.test(raw)) throw new VersError(`unencoded '<', '>', '=', '!' or '*' in version ${JSON.stringify(raw)}`)
    if (raw.startsWith(' ') || raw.endsWith(' ')) throw new VersError(`a version starts or ends with a literal space: ${JSON.stringify(raw)}`)
  }
  if (strict && encodeVersion(version) !== raw) {
    throw new VersError(`non-canonical encoding of version ${JSON.stringify(raw)} (only > < = ! * | % and space are encoded, as %XX)`)
  }
  if (version === '') throw new VersError('a version is empty')
  return version
}

const COMPARATORS: ReadonlyArray<Exclude<Comparator, '=' | '*'>> = ['>=', '<=', '!=', '<', '>']

function splitConstraint (raw: string, strict: boolean): Constraint {
  if (raw.startsWith('=')) {
    throw new VersError(`a constraint does not start with '=' (equality is a bare version): ${JSON.stringify(raw)}`)
  }
  for (const comparator of COMPARATORS) {
    if (raw.startsWith(comparator)) return { comparator, version: decodeVersion(raw.slice(comparator.length), strict) }
  }
  return { comparator: '=', version: decodeVersion(raw, strict) }
}

const LOWER: ReadonlySet<Comparator> = new Set(['<', '<='])
const UPPER: ReadonlySet<Comparator> = new Set(['>', '>='])

/** Checks the 5.4 rules on a sorted, de-duplicated sequence of constraints. */
function checkSequence (constraints: readonly Constraint[]): void {
  const relevant = constraints.filter((c) => c.comparator !== '!=')
  for (let i = 0; i + 1 < relevant.length; i++) {
    const current = (relevant[i] as Constraint).comparator
    const next = (relevant[i + 1] as Constraint).comparator
    if (current === '=' && !(next === '=' || UPPER.has(next))) {
      throw new VersError(`an equality constraint can only be followed by an equality, '>' or '>=' constraint`)
    }
  }
  const bounds = relevant.filter((c) => c.comparator !== '=')
  for (let i = 0; i + 1 < bounds.length; i++) {
    const current = (bounds[i] as Constraint).comparator
    const next = (bounds[i + 1] as Constraint).comparator
    if (LOWER.has(current) === LOWER.has(next)) {
      throw new VersError(`'<'/'<=' and '>'/'>=' constraints must alternate (found ${current} followed by ${next})`)
    }
  }
}

/** Options for {@link parse}. */
export interface ParseOptions {
  /**
   * Strict (the default) rejects anything that is not canonical, as the spec
   * requires of parsers: unsorted constraints, non-canonical percent-encoding.
   * With `false`, see {@link normalize}.
   */
  strict?: boolean
}

const TOKEN = Symbol('Vers')

/** A parsed, valid VERS. `toString()` gives the canonical string. */
export class Vers {
  readonly type: string
  readonly constraints: readonly Constraint[]

  /** Use {@link parse}, {@link normalize} or {@link Vers.from}. */
  private constructor (token: symbol, type: string, constraints: readonly Constraint[]) {
    // TypeScript's `private` does not stop plain JavaScript; every Vers is built through Vers.from.
    if (token !== TOKEN) throw new TypeError('use parse(), normalize() or Vers.from() to create a Vers')
    this.type = type
    this.constraints = Object.freeze(constraints.map((c) => Object.freeze({ ...c })))
    Object.freeze(this)
  }

  /**
   * Builds a VERS from a type and constraints, which are sorted by version;
   * duplicate versions and invalid sequences throw.
   */
  static from (type: string, constraints: Iterable<Constraint>): Vers {
    if (typeof type !== 'string' || !TYPE_RE.test(type)) throw new VersError(`invalid VERS type ${JSON.stringify(type)}`)
    const scheme = schemeFor(type)
    const list = [...constraints].map((c) => {
      if (c === null || typeof c !== 'object' || typeof c.version !== 'string') throw new TypeError('a constraint is { comparator, version }')
      if (![...COMPARATORS, '=', '*'].includes(c.comparator)) throw new VersError(`invalid comparator ${JSON.stringify(c.comparator)}`)
      return { comparator: c.comparator, version: c.version }
    })
    if (list.length === 0) throw new VersError('a VERS has at least one constraint')
    if (list.some((c) => c.comparator === '*')) {
      if (list.length !== 1 || (list[0] as Constraint).version !== '') throw new VersError("'*' stands alone and has no version")
      return new Vers(TOKEN, type, list)
    }
    for (const c of list) {
      if (c.version === '') throw new VersError('a version is empty')
      checkCharacters(c.version)
      scheme.validate(c.version)
    }
    const sorted = [...list].sort((a, b) => scheme.compare(a.version, b.version))
    for (let i = 0; i + 1 < sorted.length; i++) {
      if (scheme.compare((sorted[i] as Constraint).version, (sorted[i + 1] as Constraint).version) === 0) {
        throw new VersError(`the version ${JSON.stringify((sorted[i + 1] as Constraint).version)} occurs more than once`)
      }
    }
    if (NOT_TRANSITIVE.has(type)) {
      // Without a transitive order, sorting can leave pairs out of order; then no canonical order exists.
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 2; j < sorted.length; j++) {
          if (scheme.compare((sorted[i] as Constraint).version, (sorted[j] as Constraint).version) >= 0) {
            throw new VersError(`the ${type} versions ${JSON.stringify((sorted[i] as Constraint).version)} and ${JSON.stringify((sorted[j] as Constraint).version)} cannot be ordered consistently with the others`)
          }
        }
      }
    }
    checkSequence(sorted)
    return new Vers(TOKEN, type, sorted)
  }

  /** True if `version` is in the range. Throws VersError for a version that is not valid for the type. */
  contains (version: string): boolean {
    return contains(this, version)
  }

  /** The canonical VERS string. */
  toString (): string {
    return `vers:${this.type}/` + this.constraints
      .map((c) => c.comparator === '*' ? '*' : (c.comparator === '=' ? '' : c.comparator) + encodeVersion(c.version))
      .join('|')
  }

  /** The parsed components, as in the VERS test suite: `{ type, constraints: [[comparator, version], ...] }`. */
  toJSON (): { type: string, constraints: Array<[Comparator, string]> } {
    return { type: this.type, constraints: this.constraints.map((c) => [c.comparator, c.version]) }
  }
}

function split (vers: string, strict: boolean): { type: string, constraints: Constraint[] } {
  if (typeof vers !== 'string') throw new TypeError(`expected a string, not ${typeof vers}`)
  // Lenient mode accepts a literal space (re-encoded as %20); other whitespace is never permitted.
  if (strict ? WHITESPACE_RE.test(vers) : /[\t\n\f\r]/.test(vers)) {
    throw new VersError('whitespace is not permitted in a VERS (encode a space in a version as %20)')
  }
  const colon = vers.indexOf(':')
  if (colon === -1 || vers.slice(0, colon) !== 'vers') throw new VersError(`a VERS starts with 'vers:': ${JSON.stringify(vers)}`)
  const specifier = vers.slice(colon + 1)
  const slash = specifier.indexOf('/')
  if (slash === -1) throw new VersError(`a VERS has a type and constraints: ${JSON.stringify(vers)}`)
  const type = specifier.slice(0, slash)
  if (!TYPE_RE.test(type)) throw new VersError(`invalid VERS type ${JSON.stringify(type)} (lowercase letters, digits, '.', '-')`)
  const raw = specifier.slice(slash + 1)
  if (raw === '') throw new VersError('the constraints are empty')
  if (raw === '*') return { type, constraints: [{ comparator: '*', version: '' }] }
  if (raw.startsWith('|') || raw.endsWith('|')) throw new VersError('the constraints start or end with a pipe')
  const parts = raw.split('|')
  if (parts.includes('')) throw new VersError('the constraints contain consecutive pipes')
  if (parts.includes('*')) throw new VersError("'*' stands alone")
  return { type, constraints: parts.map((part) => splitConstraint(part, strict)) }
}

/**
 * Parses a VERS string. Strict (the default): the string must be canonical
 * (sorted by version, no duplicate versions, valid comparator sequence,
 * canonical percent-encoding); anything else throws VersError, as the
 * specification requires. The type must be supported (see {@link supportedTypes}).
 */
export function parse (vers: string, options?: ParseOptions): Vers {
  if (options?.strict === false) return normalize(vers)
  const { type, constraints } = split(vers, true)
  const result = Vers.from(type, constraints)
  if (result.toString() !== vers) {
    throw new VersError(`the constraints are not sorted by version: ${JSON.stringify(vers)} (canonical: ${JSON.stringify(result.toString())})`)
  }
  return result
}

/**
 * Parses a VERS string that may not be canonical, applying the remediations of
 * the test suite's "recommended" group: constraints are sorted by version,
 * percent-encoding is redone canonically (lowercase hex digits and needlessly
 * encoded characters are accepted) and a literal space in a version is
 * accepted (it becomes %20). Tabs and line breaks, duplicate versions and
 * invalid comparator sequences still throw: they cannot be repaired without
 * guessing the meaning. `toString()` of the result is canonical.
 */
export function normalize (vers: string): Vers {
  const { type, constraints } = split(vers, false)
  return Vers.from(type, constraints)
}

/** True if `vers` is a valid, canonical VERS string of a supported type. */
export function isValid (vers: string): boolean {
  try {
    parse(vers)
    return true
  } catch (error) {
    if (error instanceof VersError) return false
    throw error
  }
}

/**
 * True if `version` is in the range given by `vers` (a string or a parsed
 * {@link Vers}). Implements "Checking if a version is contained within a range"
 * of the specification, as intervals between alternating bounds.
 */
export function contains (vers: string | Vers, version: string): boolean {
  const range = typeof vers === 'string' ? parse(vers) : vers
  if (typeof version !== 'string') throw new TypeError(`expected a string version, not ${typeof version}`)
  const scheme = schemeFor(range.type)
  scheme.validate(version)
  if (range.constraints.length === 1 && (range.constraints[0] as Constraint).comparator === '*') return true
  // Equal to a constraint's version: in for '=', '<=', '>='; out for '!=', '<', '>'. Where equality
  // is not transitive (alpm), a version can equal several constraints: any '!=' excludes it, otherwise
  // any including comparator includes it, independent of the order of the constraints.
  const equal = range.constraints.filter((c) => scheme.compare(version, c.version) === 0)
  if (equal.length > 0) {
    if (equal.some((c) => c.comparator === '!=')) return false
    return equal.some((c) => c.comparator === '=' || c.comparator === '<=' || c.comparator === '>=')
  }
  const bounds = range.constraints.filter((c) => c.comparator !== '=' && c.comparator !== '!=')
  if (bounds.length === 0) {
    // Only equalities and exclusions, and the version equals none of them. A range of
    // '!=' constraints alone contains every other version, as the pypi type definition's
    // example ("!=5" is "vers:pypi/!=5") and univers' handling of a single '!=' imply.
    // Any equality constraint makes the range a list of versions instead.
    return range.constraints.every((c) => c.comparator === '!=')
  }
  const first = bounds[0] as Constraint
  if (LOWER.has(first.comparator) && scheme.compare(version, first.version) < 0) return true
  const last = bounds[bounds.length - 1] as Constraint
  if (UPPER.has(last.comparator) && scheme.compare(version, last.version) > 0) return true
  for (let i = 0; i + 1 < bounds.length; i++) {
    const current = bounds[i] as Constraint
    const next = bounds[i + 1] as Constraint
    if (UPPER.has(current.comparator) && LOWER.has(next.comparator) &&
        scheme.compare(version, current.version) > 0 && scheme.compare(version, next.version) < 0) {
      return true
    }
  }
  return false
}

/** Compares two versions of a supported type: negative, zero or positive. */
export function compareVersions (type: string, a: string, b: string): number {
  if (typeof a !== 'string' || typeof b !== 'string') throw new TypeError('versions are strings')
  const scheme = schemeFor(type)
  scheme.validate(a)
  scheme.validate(b)
  return Math.sign(scheme.compare(a, b))
}

const NATIVE: Record<string, (range: string) => ReturnType<typeof npmRangeIntervals>> = { npm: npmRangeIntervals }

/** The types whose native range notation fromNative() converts. */
export function nativeTypes (): string[] {
  return Object.keys(NATIVE)
}

/**
 * Converts a range in an ecosystem's own notation to a VERS, for example the npm range
 * `^1.2.3 || >=2.0.0 <2.1.0` to `vers:npm/>=1.2.3|<2.1.0` (alternatives that overlap or meet are merged).
 * Throws VersError for an invalid range, one that matches no version, or a type not in {@link nativeTypes}.
 */
export function fromNative (type: string, range: string): Vers {
  const convert = Object.hasOwn(NATIVE, type) ? NATIVE[type] : undefined
  if (convert === undefined) throw new VersError(`converting native ${JSON.stringify(type)} ranges is not supported`)
  return fromIntervals(type, convert(range))
}

/** Options for {@link fromOsv}. */
export interface OsvOptions {
  /** The VERS type, instead of the one for `package.ecosystem` (see {@link osvEcosystems}). */
  type?: string
  /**
   * Skip GIT ranges even if the entry has no `versions` list. By default they are skipped only when
   * it has one (OSV databases list the versions a GIT range covers there) and throw otherwise.
   */
  ignoreGit?: boolean
}

/** The OSV ecosystems fromOsv() knows, with the VERS type of each: `{ PyPI: 'pypi', ... }`. */
export function osvEcosystems (): Record<string, string> {
  return { ...OSV_ECOSYSTEMS }
}

/**
 * Converts the ranges and versions of an OSV `affected` entry (https://ossf.github.io/osv-schema/)
 * to a VERS, following the schema's evaluation algorithm: a version is affected if a SEMVER or
 * ECOSYSTEM range or the `versions` list includes it. The type comes from `package.ecosystem`
 * ("PyPI", "Alpine:v3.20", ...) unless `options.type` is given. GIT ranges are skipped when the entry
 * has a `versions` list, which covers them, and throw VersError otherwise (see {@link OsvOptions}).
 */
export function fromOsv (affected: OsvAffected, options?: OsvOptions): Vers {
  if (affected === null || typeof affected !== 'object') throw new TypeError('expected an OSV affected object')
  let type = options?.type
  if (type === undefined) {
    const ecosystem = affected.package?.ecosystem
    if (typeof ecosystem !== 'string') throw new VersError('the OSV entry has no package.ecosystem; pass options.type')
    type = osvType(ecosystem)
    if (type === undefined) throw new VersError(`no VERS type for the OSV ecosystem ${JSON.stringify(ecosystem)}; pass options.type`)
  }
  const scheme = schemeFor(type)
  let intervals = osvIntervals(affected, {
    compare: scheme.compare,
    validate: (v) => {
      checkCharacters(v)
      scheme.validate(v)
    },
    checkOrder: NOT_TRANSITIVE.has(type)
      ? (versions) => {
          const sorted = [...versions].sort(scheme.compare)
          for (let i = 0; i < sorted.length; i++) {
            for (let j = i + 1; j < sorted.length; j++) {
              if (scheme.compare(sorted[i] as string, sorted[j] as string) > 0) {
                throw new VersError(`the ${type} versions ${JSON.stringify(sorted[i])} and ${JSON.stringify(sorted[j])} of the OSV entry cannot be ordered consistently with the others`)
              }
            }
          }
        }
      : undefined,
    ignoreGit: options?.ignoreGit === true
  })
  if (type === 'npm') {
    // <0.0.0-0 (fixed "0.0.0-0") contains no SemVer version.
    intervals = intervals.filter((i) => !(i.lo === undefined && i.hi !== undefined && !i.hiInclusive && scheme.compare(i.hi, '0.0.0-0') === 0))
    if (intervals.length === 0) throw new VersError('the OSV entry marks no version as affected')
  }
  return fromIntervals(type, intervals)
}

/** A VERS for merged, sorted, non-empty intervals. */
function fromIntervals (type: string, intervals: readonly Interval[]): Vers {
  const scheme = schemeFor(type)
  const first = intervals[0]
  if (intervals.length === 1 && first !== undefined && first.lo === undefined && first.hi === undefined) {
    return Vers.from(type, [{ comparator: '*', version: '' }])
  }
  const constraints: Constraint[] = []
  for (const i of intervals) {
    if (i.lo !== undefined && i.hi !== undefined && scheme.compare(i.lo, i.hi) === 0) {
      constraints.push({ comparator: '=', version: i.lo })
      continue
    }
    const last = constraints[constraints.length - 1]
    if (i.lo !== undefined && last !== undefined && last.comparator === '<' && !i.loInclusive && scheme.compare(last.version, i.lo) === 0) {
      // <V followed by >V: everything around one version, which VERS writes as !=V.
      constraints[constraints.length - 1] = { comparator: '!=', version: i.lo }
    } else if (i.lo !== undefined) {
      constraints.push({ comparator: i.loInclusive ? '>=' : '>', version: i.lo })
    }
    if (i.hi !== undefined) constraints.push({ comparator: i.hiInclusive ? '<=' : '<', version: i.hi })
  }
  return Vers.from(type, constraints)
}
