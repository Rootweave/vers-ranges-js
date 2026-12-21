// Scores JS VERS libraries on the official suite (../test/spec), per test type.
// Run: npm run build --prefix .. && npm install && npm run compare
// A library scores 0 on a test type it does not implement (e.g. version comparison).
import { readFileSync } from 'node:fs'

import { parseVers } from '@windlass/vers-js'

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

const all = cases()
const kinds = ['parse', 'validate', 'comparison', 'equality', 'containment', 'from_native']
const libraries = {
  '@rootweave/vers-ranges': [JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version, (c) => run(c).status],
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
