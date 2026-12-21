/** How versions of one VERS type are validated and ordered. */
export interface VersionScheme {
  /** The VERS type name, such as "npm". */
  readonly name: string
  /** Throws VersError if `version` is not a valid version of this scheme. */
  validate: (version: string) => void
  /** Negative, zero or positive as `a` sorts before, equal to or after `b`. Both must be valid. */
  compare: (a: string, b: string) => number
  /** The normalized spelling of a valid version, if the scheme defines one (e.g. NuGet lowercases labels). */
  normalize?: (version: string) => string
}

/** Compares bigints or numbers, returning -1, 0 or 1. */
export function cmp<T extends bigint | number | string> (a: T, b: T): number {
  return a < b ? -1 : a > b ? 1 : 0
}
