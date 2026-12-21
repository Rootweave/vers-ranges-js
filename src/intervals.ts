// Version intervals under a version ordering: intersection and merged unions, used to build VERS
// from other range notations (npm ranges, OSV events).

/** An interval of versions; an undefined bound is unbounded. */
export interface Interval {
  lo?: string
  loInclusive: boolean
  hi?: string
  hiInclusive: boolean
}

export type Compare = (a: string, b: string) => number

export const ALL: Interval = Object.freeze({ loInclusive: false, hiInclusive: false })

// Compares lower bounds (undefined = -infinity); an exclusive bound is above an inclusive one at the same version.
function compareLo (compare: Compare, a: Interval, b: Interval): number {
  if (a.lo === undefined || b.lo === undefined) return a.lo === b.lo ? 0 : a.lo === undefined ? -1 : 1
  return compare(a.lo, b.lo) || (a.loInclusive === b.loInclusive ? 0 : a.loInclusive ? -1 : 1)
}

// Compares upper bounds (undefined = +infinity); an exclusive bound is below an inclusive one at the same version.
function compareHi (compare: Compare, a: Interval, b: Interval): number {
  if (a.hi === undefined || b.hi === undefined) return a.hi === b.hi ? 0 : a.hi === undefined ? 1 : -1
  return compare(a.hi, b.hi) || (a.hiInclusive === b.hiInclusive ? 0 : a.hiInclusive ? 1 : -1)
}

export function isEmpty (compare: Compare, i: Interval): boolean {
  if (i.lo === undefined || i.hi === undefined) return false
  const c = compare(i.lo, i.hi)
  return c > 0 || (c === 0 && !(i.loInclusive && i.hiInclusive))
}

export function intersect (compare: Compare, a: Interval, b: Interval): Interval {
  const lo = compareLo(compare, a, b) >= 0 ? a : b
  const hi = compareHi(compare, a, b) <= 0 ? a : b
  return { lo: lo.lo, loInclusive: lo.loInclusive, hi: hi.hi, hiInclusive: hi.hiInclusive }
}

// Whether b (not starting before a) starts inside a or right where a ends.
function touches (compare: Compare, a: Interval, b: Interval): boolean {
  if (a.hi === undefined || b.lo === undefined) return true
  const c = compare(a.hi, b.lo)
  return c > 0 || (c === 0 && (a.hiInclusive || b.loInclusive))
}

/** Sorts intervals and merges those that overlap or meet, dropping empty ones. */
export function union (compare: Compare, intervals: readonly Interval[]): Interval[] {
  const sorted = intervals.filter((i) => !isEmpty(compare, i)).sort((a, b) => compareLo(compare, a, b))
  const out: Interval[] = []
  for (const i of sorted) {
    const last = out[out.length - 1]
    if (last !== undefined && touches(compare, last, i)) {
      if (compareHi(compare, i, last) > 0) out[out.length - 1] = { ...last, hi: i.hi, hiInclusive: i.hiInclusive }
    } else {
      out.push({ ...i })
    }
  }
  return out
}
