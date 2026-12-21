// Conan 2 version ordering, as in univers (from Conan's model/version.py): a version is
// "main[-pre][+build]", where pre and build are versions themselves; main items compare as
// integers when both are integers and as strings otherwise; trailing zero items do not count.
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'

type Value = bigint | string

interface ConanVersion {
  items: Value[]
  pre: ConanVersion | null
  build: ConanVersion | null
}

// Python's int() also accepts a sign, surrounding whitespace and digit-group underscores.
const INTEGER = /^\s*[+-]?[0-9]+(?:_[0-9]+)*\s*$/

function item (text: string): Value {
  return INTEGER.test(text) ? BigInt(text.trim().replaceAll('_', '')) : text
}

function parseConan (text: string): ConanVersion {
  let value = text
  let build: ConanVersion | null = null
  let pre: ConanVersion | null = null
  const plus = value.lastIndexOf('+')
  if (plus !== -1) {
    build = parseConan(value.slice(plus + 1))
    value = value.slice(0, plus)
  }
  const dash = value.lastIndexOf('-')
  if (dash !== -1) {
    pre = parseConan(value.slice(dash + 1))
    value = value.slice(0, dash)
  }
  const items = value.split('.').map(item)
  while (items.length > 0 && items[items.length - 1] === 0n) items.pop()
  return { items, pre, build }
}

function compareValue (a: Value, b: Value): number {
  if (typeof a === typeof b) return cmp(a as never, b as never)
  return cmp(String(a), String(b))
}

function compareItems (a: Value[], b: Value[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const result = compareValue(a[i] as Value, b[i] as Value)
    if (result) return result
  }
  return cmp(a.length, b.length)
}

/** Compares optional nested versions; an absent one sorts first. */
function compareOptional (a: ConanVersion | null, b: ConanVersion | null): number {
  if (a === null || b === null) return cmp(a === null ? 0 : 1, b === null ? 0 : 1)
  return compareConan(a, b)
}

function compareConan (x: ConanVersion, y: ConanVersion): number {
  const main = compareItems(x.items, y.items)
  if (x.pre !== null && y.pre !== null) return main || compareConan(x.pre, y.pre) || compareOptional(x.build, y.build)
  if (x.pre !== null || y.pre !== null) {
    // A pre-release sorts before the release with the same main items.
    return main || (x.pre !== null ? -1 : 1)
  }
  return main || compareOptional(x.build, y.build)
}

const cache = new Map<string, ConanVersion>()

function parsed (version: string): ConanVersion {
  let result = cache.get(version)
  if (result === undefined) {
    result = parseConan(version)
    if (cache.size > 10000) cache.clear()
    cache.set(version, result)
  }
  return result
}

export const conan: VersionScheme = {
  name: 'conan',
  validate (version) {
    if (version === '') throw new VersError('an empty Conan version')
  },
  compare: (a, b) => compareConan(parsed(a), parsed(b))
}
