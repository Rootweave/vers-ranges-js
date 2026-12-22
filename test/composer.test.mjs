// composer (Packagist) versions against composer/semver's own test vectors (test/composer, MIT).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { VersError, compareVersions, contains, fromOsv, isValid } from '../dist/index.js'
import { normalizeComposer, phpVersionCompare } from '../dist/schemes/composer.js'

const vectors = JSON.parse(readFileSync(new URL('./composer/vectors.json', import.meta.url), 'utf8'))

test('VersionParser::normalize: successful cases', () => {
  for (const [input, expected] of vectors.normalize_ok) {
    if (/^dev-|^(master|trunk|default)$/i.test(expected)) {
      assert.throws(() => normalizeComposer(input), VersError, input) // named branches are not ordered
      continue
    }
    if (/ as |@/.test(input)) continue // aliases and stability flags are not versions
    assert.equal(normalizeComposer(input), expected, input)
  }
})

test('VersionParser::normalize: failing cases', () => {
  for (const input of vectors.normalize_fail) {
    assert.throws(() => normalizeComposer(input), VersError, input)
  }
})

test('Comparator', () => {
  const ops = {
    greaterThanProvider: (c) => c > 0,
    greaterThanOrEqualToProvider: (c) => c >= 0,
    lessThanProvider: (c) => c < 0,
    lessThanOrEqualToProvider: (c) => c <= 0,
    equalToProvider: (c) => c === 0,
    notEqualToProvider: (c) => c !== 0
  }
  const symbol = { '>': (c) => c > 0, '>=': (c) => c >= 0, '<': (c) => c < 0, '<=': (c) => c <= 0, '==': (c) => c === 0, '=': (c) => c === 0, '!=': (c) => c !== 0, '<>': (c) => c !== 0 }
  let checked = 0
  for (const [provider, cases] of Object.entries(vectors.comparator)) {
    for (const [a, opOrB, maybeB, result] of cases) {
      const [x, y, test] = provider === 'compareProvider' ? [a, maybeB, symbol[opOrB]] : [a, opOrB, ops[provider]]
      const expected = (provider === 'compareProvider' ? result : maybeB || result) === 'true'
      if (/^dev-/.test(x) || /^dev-/.test(y)) continue // named branches: not ordered here
      assert.equal(test(phpVersionCompare(x, y)), expected, `${provider} ${x} ${opOrB} ${maybeB}`)
      checked++
    }
  }
  assert.ok(checked > 40, `${checked}`)
})

test('composer type and OSV Packagist', () => {
  assert.equal(compareVersions('composer', '1.0.0', 'v1.0.0'), 0)
  assert.equal(compareVersions('composer', '1.0', '1.0.0'), -1) // as PHP's version_compare (and osv.dev)
  assert.equal(compareVersions('composer', '8.0.0-beta10', '8.0'), 1) // ">=8.0" includes the betas of 8.0.0
  assert.equal(compareVersions('composer', '1.0.0-beta2', '1.0.0-RC1'), -1)
  assert.equal(compareVersions('composer', '1.0.0-p1', '1.0.0'), 1)
  assert.equal(isValid('vers:composer/dev-master'), false)
  assert.equal(contains('vers:composer/>=5.4.0|<5.4.31', '5.4.30'), true)
  assert.equal(fromOsv({ package: { ecosystem: 'Packagist' }, ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '6.4.12' }] }] }).toString(), 'vers:composer/<6.4.12')
})

// Regressions from the 0.3.0 review.
test('no catastrophic backtracking or quadratic time', () => {
  const start = performance.now()
  assert.throws(() => normalizeComposer('1.0-beta' + '1'.repeat(40) + 'x'), VersError)
  assert.equal(isValid('vers:composer/1.0-beta' + '1'.repeat(5000) + 'x'), false)
  const long = '1.0+' + 'a1'.repeat(50000)
  assert.equal(compareVersions('composer', long, long), 0)
  assert.equal(phpVersionCompare('a1'.repeat(50000), 'a1'.repeat(50000)), 0)
  assert.equal(phpVersionCompare('#.'.repeat(50000), '1'), -1)
  assert.ok(performance.now() - start < 3000)
})

test('version_compare tail and # handling as in versioning.c', () => {
  assert.equal(phpVersionCompare('1.0+1#.a', '1.0+1'), -1)
  assert.equal(isValid('vers:composer/1.0+1#.a|1.0+1'), true)
  assert.equal(phpVersionCompare('.', 'x'), -1)
  assert.equal(phpVersionCompare('#1', '#a'), 0)
})

test('PHP trim, not Unicode trim', () => {
  assert.throws(() => normalizeComposer(' 1.0'), VersError)
  assert.throws(() => normalizeComposer('﻿2.0'), VersError)
  assert.equal(normalizeComposer(' 1.0\t'), '1.0.0.0')
})
