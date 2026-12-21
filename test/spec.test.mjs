// The official VERS test suite (package-url/vers-spec tests/, vendored in test/spec, MIT).
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { cases, run } from './score.mjs'

// Cases where the suite contradicts the normative text or node-semver (documented in the README).
const DEVIATIONS = new Set([
  'pypi_range_validate#2', // '>' followed by '>=' breaks the 5.4 alternation rule
  'pypi_range_validate#3', // a duplicate version (5.4: "Tools shall report an error for duplicated versions")
  'pypi_range_validate#4', // '>' followed by '>=' again
  'vers_canonical_parse#10', // "1.0%2F0" is not a valid npm (SemVer) version
  // Recommended npm from_native cases whose expected output is not a valid VERS (5.4): the suite concatenates
  // the intervals of each '||' alternative instead of merging them, leaving duplicates or broken alternation.
  'npm_range_from_native#165',
  'npm_range_from_native#174',
  'npm_range_from_native#187',
  'npm_range_from_native#188',
  'npm_range_from_native#329',
  'npm_range_from_native#463',
  // ... and those whose expected output contradicts node-semver, which the npm type definition references:
  'npm_range_from_native#54', // '<= 1.0' is <1.1.0-0 in node-semver, not <=1.0.0
  'npm_range_from_native#173', // '>= 2.2.x' is >=2.2.0 (no upper bound)
  'npm_range_from_native#252', // '>= 1.x' is >=1.0.0
  'npm_range_from_native#482', // '2.1' is 2.1.x (>=2.1.0 <2.2.0-0), not =2.1.0
  'npm_range_from_native#484' // '<=2.1' is <2.2.0-0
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
