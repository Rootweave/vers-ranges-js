// Scores JS VERS libraries on the official suite (../test/spec), per test type.
// Run: npm run build --prefix .. && npm install && npm run compare
// A library scores 0 on a test type it does not implement (e.g. version comparison).
import { readFileSync } from 'node:fs'

import { parseVers } from '@windlass/vers-js'
import initVersRs, { contains as versRsContains, parse as versRsParse, parse_native as versRsNative } from '@csaf-rs/vers-rs'

import { cases, run } from '../test/score.mjs'

function windlass (c) {
  if (c.test_type !== 'parse' && c.test_type !== 'validate') return 'unsupported'
  const result = parseVers(c.input)
  if (c.expected_failure) return result.ok ? 'fail' : 'pass'
  if (!result.ok) return 'fail'
  if (c.test_type === 'validate') return result.value.canonical === c.expected_output ? 'pass' : 'fail'
  const got = { type: result.value.type, constraints: result.value.constraints.map((x) => [x.comparator ?? '=', x.version ?? '']) }
  return JSON.stringify(got) === JSON.stringify(c.expected_output) ? 'pass' : 'fail'
}

// @csaf-rs/vers-rs (Rust vers-rs compiled to WebAssembly). It has no version comparison API, so it scores 0
// on comparison and equality. Its parse result has components but no canonical string: for validate, the
// string is rebuilt from its components as the spec writes them (comparator + encoded version).
await initVersRs()
const SYMBOL = { Equal: '=', NotEqual: '!=', LessThan: '<', LessThanOrEqual: '<=', GreaterThan: '>', GreaterThanOrEqual: '>=', Any: '*' }
const encode = (v) => v.replace(/[%|<>=!* ]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))
const components = (r) => ({ type: r.versioning_scheme, constraints: r.constraints.map((x) => x.comparator === 'Any' ? ['*', ''] : [SYMBOL[x.comparator], x.version]) })
const asString = (r) => {
  const { type, constraints } = components(r)
  return `vers:${type}/` + constraints.map(([op, v]) => op === '*' ? '*' : (op === '=' ? '' : op) + encode(v)).join('|')
}
// Splits a VERS string into components without validating it (for expected outputs, some of which are invalid).
function split (vers) {
  const [, rest] = vers.split(':')
  const slash = rest.indexOf('/')
  const parts = rest.slice(slash + 1).split('|')
  return { type: rest.slice(0, slash), constraints: parts.map((p) => {
    if (p === '*') return ['*', '']
    const op = ['>=', '<=', '!=', '<', '>'].find((o) => p.startsWith(o)) ?? '='
    return [op, decodeURIComponent(p.slice(op === '=' ? 0 : op.length))]
  }) }
}
function versRs (c) {
  try {
    const input = c.input
    switch (c.test_type) {
      case 'parse':
      case 'validate': {
        const r = versRsParse(input)
        if (c.expected_failure) return 'fail'
        const got = c.test_type === 'parse' ? JSON.stringify(components(r)) : asString(r)
        const expected = c.test_type === 'parse' ? JSON.stringify(c.expected_output) : c.expected_output
        return got === expected ? 'pass' : 'fail'
      }
      case 'containment':
        return versRsContains(versRsParse(input.vers), input.version) === c.expected_output ? 'pass' : 'fail'
      case 'from_native': {
        const r = versRsNative(input.scheme, input.native_range)
        if (c.expected_failure) return 'fail'
        return JSON.stringify(components(r)) === JSON.stringify(split(c.expected_output)) ? 'pass' : 'fail'
      }
      default:
        return 'unsupported'
    }
  } catch {
    return c.expected_failure && ['parse', 'validate', 'from_native', 'containment'].includes(c.test_type) ? 'pass' : 'fail'
  }
}

const all = cases()
const kinds = ['parse', 'validate', 'comparison', 'equality', 'containment', 'from_native']
const libraries = {
  '@rootweave/vers-ranges': [JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version, (c) => run(c).status],
  '@csaf-rs/vers-rs': [JSON.parse(readFileSync(new URL('./node_modules/@csaf-rs/vers-rs/package.json', import.meta.url))).version, versRs],
  '@windlass/vers-js': [JSON.parse(readFileSync(new URL('./node_modules/@windlass/vers-js/package.json', import.meta.url))).version, windlass]
}
console.log(`| Library | Version | ${kinds.join(' | ')} | Total |`)
console.log(`|---|---|${'---:|'.repeat(kinds.length + 1)}`)
for (const [name, [version, score]] of Object.entries(libraries)) {
  const cells = []
  let pass = 0
  for (const kind of kinds) {
    const selected = all.filter((c) => c.test_type === kind)
    const passed = selected.filter((c) => score(c) === 'pass').length
    pass += passed
    cells.push(`${passed}/${selected.length}`)
  }
  console.log(`| ${name} | ${version} | ${cells.join(' | ')} | ${pass}/${all.length} |`)
}
