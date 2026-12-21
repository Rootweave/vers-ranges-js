// The official VERS test suite (package-url/vers-spec tests/, vendored in test/spec, MIT).
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { cases, run } from './score.mjs'

// Required cases where the suite contradicts the normative text (documented in the README).
const DEVIATIONS = new Set([
  'pypi_range_validate#2', // '>' followed by '>=' breaks the 5.4 alternation rule
  'pypi_range_validate#3', // a duplicate version (5.4: "Tools shall report an error for duplicated versions")
  'pypi_range_validate#4', // '>' followed by '>=' again
  'vers_canonical_parse#10' // "1.0%2F0" is not a valid npm (SemVer) version
])

const all = cases()

test('suite size', () => assert.ok(all.length >= 2721))

test('the documented deviations still fail', () => {
  for (const c of all.filter((c) => DEVIATIONS.has(c.id))) assert.equal(run(c).status, 'fail', c.id)
})

test('every supported case passes', () => {
  const failures = []
  for (const c of all) {
    if (DEVIATIONS.has(c.id)) continue
    const result = run(c)
    if (result.status === 'fail') failures.push(`${c.id}: ${JSON.stringify(c.input)} -> ${JSON.stringify(result.got)}`)
  }
  assert.deepEqual(failures, [])
})

test('only from_native cases are unsupported', () => {
  const unsupported = all.filter((c) => run(c).status === 'unsupported')
  assert.deepEqual([...new Set(unsupported.map((c) => c.test_type))], ['from_native'])
})
