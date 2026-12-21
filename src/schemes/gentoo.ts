// Gentoo ebuild version comparison (the pkgcore algorithm, as used by univers), and the
// Alpine apk type, which univers compares with the same algorithm.
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'

const VERSION = /^[0-9]+(?:\.[0-9]+)*[a-zA-Z]?(?:_(?:pre|p|beta|alpha|rc)[0-9]*)*$/
const SUFFIX = /^(alpha|beta|rc|pre|p)([0-9]*)$/
const SUFFIX_VALUE: Record<string, number> = { pre: -2, p: 1, alpha: -4, beta: -3, rc: -1 }

/** Splits off the revision: the last "-r" followed by digits (as pkgcore's ".*(-r\d+)" finds it). */
function splitRevision (text: string): [string, bigint] {
  for (let i = text.length - 2; i >= 0; i--) {
    if (text[i] === '-' && text[i + 1] === 'r' && i + 2 < text.length && /[0-9]/.test(text[i + 2] as string)) {
      let end = i + 2
      while (end < text.length && /[0-9]/.test(text[end] as string)) end++
      return [text.slice(0, i), BigInt(text.slice(i + 2, end))]
    }
  }
  return [text, 0n]
}

const removeSpaces = (text: string): string => text.split(/\s/).join('')

function validateGentoo (version: string): void {
  const [base] = splitRevision(removeSpaces(version))
  if (!VERSION.test(base)) throw new VersError(`invalid Gentoo version ${JSON.stringify(version)}`)
}

const isAlpha = (c: string): boolean => /^[a-zA-Z]$/.test(c)

/** Trailing zeros removed, by a loop (no regex backtracking). */
function stripTrailingZeros (text: string): string {
  let end = text.length
  while (end > 0 && text[end - 1] === '0') end--
  return text.slice(0, end)
}

export function compareGentoo (a: string, b: string): number {
  if (!a || !b) return cmp(a ? 1 : 0, b ? 1 : 0)
  const [ver1, rev1] = splitRevision(a)
  const [ver2, rev2] = splitRevision(b)
  if (ver1 === ver2) return cmp(rev1, rev2)
  const parts1 = ver1.split('_')
  const parts2 = ver2.split('_')
  if (parts1[0] !== parts2[0]) {
    const dotted1 = (parts1[0] as string).split('.')
    const dotted2 = (parts2[0] as string).split('.')
    const letters: number[] = []
    for (const dotted of [dotted1, dotted2]) {
      const last = dotted[dotted.length - 1] as string
      if (last !== '' && isAlpha(last[last.length - 1] as string)) {
        letters.push(last.charCodeAt(last.length - 1))
        dotted[dotted.length - 1] = last.slice(0, -1)
      } else {
        letters.push(-1)
      }
    }
    for (let i = 0; i < Math.min(dotted1.length, dotted2.length); i++) {
      const v1 = dotted1[i] as string
      const v2 = dotted2[i] as string
      if (v1 === v2) continue
      // Components starting with "0" compare as strings without trailing zeros (1.1 > 1.02).
      const result = v1[0] !== '0' && v2[0] !== '0'
        ? cmp(BigInt(v1), BigInt(v2))
        : cmp(stripTrailingZeros(v1), stripTrailingZeros(v2))
      if (result) return result
    }
    if (dotted1.length !== dotted2.length) return cmp(dotted1.length, dotted2.length)
    if (letters[0] !== letters[1]) return cmp(letters[0] as number, letters[1] as number)
  }
  const suffixes1 = parts1.slice(1)
  const suffixes2 = parts2.slice(1)
  const suffix = (text: string): [number, bigint] => {
    const m = SUFFIX.exec(text) as RegExpExecArray
    return [SUFFIX_VALUE[m[1] as string] as number, BigInt('0' + (m[2] as string))]
  }
  for (let i = 0; i < Math.max(suffixes1.length, suffixes2.length); i++) {
    if (i === suffixes1.length || i === suffixes2.length) {
      const [value, n] = suffix((i === suffixes1.length ? suffixes2[i] : suffixes1[i]) as string)
      const sign = i === suffixes1.length ? -1 : 1
      return sign * (value ? cmp(value, 0) : cmp(n, 0n))
    }
    if (suffixes1[i] === suffixes2[i]) continue
    const [value1, n1] = suffix(suffixes1[i] as string)
    const [value2, n2] = suffix(suffixes2[i] as string)
    const result = cmp(value1, value2) || cmp(n1, n2)
    if (result) return result
  }
  return cmp(rev1, rev2)
}

export const gentoo: VersionScheme = {
  name: 'gentoo',
  validate: validateGentoo,
  compare: (a, b) => compareGentoo(removeSpaces(a), removeSpaces(b))
}

/** apk: Gentoo comparison, and no insignificant leading zero in the first component. */
export const apk: VersionScheme = {
  name: 'apk',
  validate (version) {
    validateGentoo(version)
    const first = (removeSpaces(version).split('.')[0] as string).split('-')[0] as string
    if (/^[0-9]+$/.test(first) && String(BigInt(first)) !== first) {
      throw new VersError(`invalid apk version ${JSON.stringify(version)} (leading zero)`)
    }
  },
  compare: gentoo.compare
}
