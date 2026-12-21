// The small general-purpose VERS types: intdot, lexicographic and datetime.
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'

const INTDOT = /^([0-9]+(?:\.[0-9]+)*)/

/** intdot: dot-separated integers, compared numerically (missing parts are 0); any suffix is ignored. */
export const intdot: VersionScheme = {
  name: 'intdot',
  validate (version) {
    if (!INTDOT.test(version)) throw new VersError(`invalid intdot version ${JSON.stringify(version)}`)
  },
  compare (a, b) {
    const x = (INTDOT.exec(a) as RegExpExecArray)[1]!.split('.').map(BigInt)
    const y = (INTDOT.exec(b) as RegExpExecArray)[1]!.split('.').map(BigInt)
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const result = cmp(x[i] ?? 0n, y[i] ?? 0n)
      if (result) return result
    }
    return 0
  }
}

const encoder = new TextEncoder()

/** lexicographic: versions compare as their UTF-8 bytes. */
export const lexicographic: VersionScheme = {
  name: 'lexicographic',
  validate (version) {
    if (version === '') throw new VersError('an empty lexicographic version')
  },
  compare (a, b) {
    const x = encoder.encode(a)
    const y = encoder.encode(b)
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      if (x[i] !== y[i]) return cmp(x[i] as number, y[i] as number)
    }
    return cmp(x.length, y.length)
  }
}

// RFC 3339 date-time: date AND time, uppercase "T" and "Z", optional fraction, offset or Z.
const DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:(Z)|([+-])(\d{2}):(\d{2}))$/

/** Milliseconds since the epoch as a bigint scaled to nanoseconds, plus the fraction beyond. */
function instant (version: string): [bigint, string] {
  const m = DATETIME.exec(version)
  if (m === null) throw new VersError(`invalid datetime version ${JSON.stringify(version)} (RFC 3339, uppercase T and Z)`)
  const [year, month, day, hour, minute, second] = [m[1], m[2], m[3], m[4], m[5], m[6]].map(Number) as number[]
  // setUTCFullYear, unlike Date.UTC, does not map years 0-99 to 1900-1999.
  const check = new Date(0)
  check.setUTCFullYear(year as number, (month as number) - 1, day as number)
  const days = check.getTime() / 86400000
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== (month as number) - 1 || check.getUTCDate() !== day ||
      (hour as number) > 23 || (minute as number) > 59 || (second as number) > 60) {
    throw new VersError(`invalid datetime version ${JSON.stringify(version)}`)
  }
  let offset = 0
  if (m[8] === undefined) {
    if (Number(m[10]) > 23 || Number(m[11]) > 59) throw new VersError(`invalid offset in datetime version ${JSON.stringify(version)}`)
    const sign = m[9] === '-' ? -1 : 1
    offset = sign * (Number(m[10]) * 3600 + Number(m[11]) * 60)
  }
  const seconds = BigInt(days) * 86400n + BigInt((hour as number) * 3600 + (minute as number) * 60 + (second as number) - offset)
  // The fraction without trailing zeros, so that .5 and .50 are equal.
  let fraction = m[7] ?? ''
  let end = fraction.length
  while (end > 0 && fraction[end - 1] === '0') end--
  fraction = fraction.slice(0, end)
  return [seconds, fraction]
}

/** datetime: RFC 3339 timestamps, compared as instants. */
export const datetime: VersionScheme = {
  name: 'datetime',
  validate (version) {
    instant(version)
  },
  compare (a, b) {
    const [x, xf] = instant(a)
    const [y, yf] = instant(b)
    const length = Math.max(xf.length, yf.length)
    return cmp(x, y) || cmp(xf.padEnd(length, '0'), yf.padEnd(length, '0'))
  }
}
