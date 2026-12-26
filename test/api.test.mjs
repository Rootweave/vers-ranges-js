import assert from 'node:assert/strict'
import { test } from 'node:test'

import { Vers, VersError, compareVersions, contains, fromNative, fromOsv, getScheme, isValid, nativeTypes, normalize, osvEcosystems, parse, supportedTypes } from '../dist/index.js'

test('supported types', () => {
  assert.deepEqual(supportedTypes(), ['alpm', 'apk', 'cargo', 'composer', 'conan', 'datetime', 'deb', 'gem', 'gentoo', 'golang', 'hex', 'intdot', 'lexicographic', 'maven', 'npm', 'nuget', 'openssl', 'pypi', 'rpm'])
  assert.equal(getScheme('nope'), undefined)
  assert.equal(getScheme('npm').name, 'npm')
})

test('parse and toString', () => {
  const v = parse('vers:npm/>=1.0.0|<2.0.0|!=2.5.0|>=3.0.0')
  assert.equal(v.type, 'npm')
  assert.deepEqual(v.toJSON(), { type: 'npm', constraints: [['>=', '1.0.0'], ['<', '2.0.0'], ['!=', '2.5.0'], ['>=', '3.0.0']] })
  assert.equal(String(v), 'vers:npm/>=1.0.0|<2.0.0|!=2.5.0|>=3.0.0')
  assert.equal(String(parse('vers:npm/*')), 'vers:npm/*')
  assert.deepEqual(parse('vers:npm/*').toJSON(), { type: 'npm', constraints: [['*', '']] })
  assert.ok(Object.isFrozen(v) && Object.isFrozen(v.constraints) && Object.isFrozen(v.constraints[0]))
})

test('strict parsing rejects', () => {
  const cases = [
    '', 'vers', 'vers:', 'vers:npm', 'vers:npm/', 'VERS:npm/1.0.0', 'pkg:npm/1.0.0', 'vers:NPM/1.0.0', 'vers:1npm/1.0.0',
    'vers:npm/|1.0.0', 'vers:npm/1.0.0|', 'vers:npm/1.0.0||2.0.0', 'vers:npm/=1.0.0', 'vers:npm/==1.0.0', 'vers:npm/>=',
    'vers:npm/*|1.0.0', 'vers:npm/1.0.0|*', 'vers:npm/2.0.0|1.0.0', 'vers:npm/1.0.0|1.0.0', 'vers:npm/>=1.0.0|>=2.0.0',
    'vers:npm/<1.0.0|<2.0.0', 'vers:npm/1.0.0|<2.0.0', 'vers:npm/1.0.0 ', 'vers:npm/1.0.0\t', 'vers:npm/1.0.0%2',
    'vers:npm/1.0.0%3a', 'vers:npm/1.0.0%41', 'vers:npm/not-semver', 'vers:unknown/1.0', 'vers:npm/1.0.0ä',
    'vers:pypi/1.0|1.0.0', 'vers:npm/1.0.0+a|1.0.0+b'
  ]
  for (const text of cases) {
    assert.throws(() => parse(text), VersError, text)
    assert.equal(isValid(text), false, text)
  }
  assert.throws(() => parse(null), TypeError)
})

test('normalize applies the recommended remediations', () => {
  assert.equal(String(normalize('vers:npm/>=3.0.0|<2.0.0|>=1.0.0')), 'vers:npm/>=1.0.0|<2.0.0|>=3.0.0')
  assert.equal(String(normalize('vers:lexicographic/a b')), 'vers:lexicographic/a%20b')
  assert.equal(String(normalize('vers:lexicographic/a%3ab')), 'vers:lexicographic/a:b')
  assert.equal(String(parse('vers:npm/2.0.0|1.0.0', { strict: false })), 'vers:npm/1.0.0|2.0.0')
  for (const text of ['vers:npm/1.0.0\t', 'vers:npm/1.0.0|1.0.0', 'vers:npm/>=1.0.0|>=2.0.0', 'vers:npm/1.0.0%2']) {
    assert.throws(() => normalize(text), VersError, text)
  }
})

test('percent-encoding', () => {
  const v = Vers.from('lexicographic', [{ comparator: '=', version: 'a<b>c=d!e*f|g%h i' }])
  assert.equal(String(v), 'vers:lexicographic/a%3Cb%3Ec%3Dd%21e%2Af%7Cg%25h%20i')
  assert.equal(parse(String(v)).constraints[0].version, 'a<b>c=d!e*f|g%h i')
})

test('Vers.from', () => {
  assert.equal(String(Vers.from('pypi', [{ comparator: '<', version: '2.0' }, { comparator: '>=', version: '1.0' }])), 'vers:pypi/>=1.0|<2.0')
  assert.throws(() => Vers.from('pypi', []), VersError)
  assert.throws(() => Vers.from('pypi', [{ comparator: '~', version: '1' }]), VersError)
  assert.throws(() => Vers.from('pypi', [{ comparator: '*', version: '1' }]), VersError)
  assert.throws(() => Vers.from('pypi', [{ comparator: '*', version: '' }, { comparator: '=', version: '1' }]), VersError)
  assert.throws(() => Vers.from('pypi', [{ comparator: '=', version: '' }]), VersError)
  assert.throws(() => Vers.from('pypi', [null]), TypeError)
  assert.throws(() => Vers.from('Pypi', [{ comparator: '=', version: '1' }]), VersError)
})

test('containment', () => {
  const cases = [
    ['vers:npm/*', '9.9.9', true],
    ['vers:pypi/<2.0', '1.0', true],
    ['vers:pypi/<2.0', '2.0', false],
    ['vers:pypi/<=2.0', '2.0', true],
    ['vers:pypi/>2.0', '2.0', false],
    ['vers:pypi/>2.0', '2.1', true],
    ['vers:pypi/>=1.0|<2.0', '1.5', true],
    ['vers:pypi/>=1.0|<2.0', '2.5', false],
    ['vers:pypi/<1.0|>=2.0', '1.5', false],
    ['vers:pypi/<1.0|>=2.0', '0.5', true],
    ['vers:pypi/<1.0|>=2.0', '2.5', true],
    ['vers:pypi/1.0|1.5', '1.5', true],
    ['vers:pypi/1.0|1.5', '1.2', false],
    ['vers:pypi/!=1.5', '1.5', false],
    ['vers:pypi/!=1.5', '1.2', true],
    ['vers:pypi/!=1.0|!=1.5', '1.2', true],
    ['vers:pypi/1.0|!=1.5', '1.2', false],
    ['vers:pypi/>=1.0|!=1.2|<2.0', '1.2', false],
    ['vers:pypi/>=1.0|!=1.2|<2.0', '1.3', true],
    ['vers:pypi/>=1.0|<2.0', '1.0.0', true]
  ]
  for (const [vers, version, expected] of cases) assert.equal(contains(vers, version), expected, `${vers} ${version}`)
  assert.equal(parse('vers:pypi/>=1.0').contains('1.1'), true)
  assert.throws(() => contains('vers:pypi/>=1.0', 'not a version'), VersError)
  assert.throws(() => contains('vers:pypi/>=1.0', 1), TypeError)
})

test('compareVersions', () => {
  assert.equal(compareVersions('pypi', '1.0', '1.0.0'), 0)
  assert.equal(compareVersions('pypi', '1.0a1', '1.0'), -1)
  assert.equal(compareVersions('npm', '1.0.0-rc.1', '1.0.0'), -1)
  assert.equal(compareVersions('maven', '1.0-SNAPSHOT', '1.0'), -1)
  // Maven 3.9 and osv-scalibr: "release" is an alias of the empty qualifier, like "ga" and "final".
  assert.equal(compareVersions('maven', '5.2.0.RELEASE', '5.2.0'), 0)
  assert.equal(compareVersions('maven', '4.2.11.RELEASE', '4.2.11.Final'), 0)
  assert.equal(compareVersions('maven', '3.1.5.RELEASE', '3.1.6'), -1)
  assert.throws(() => compareVersions('nope', '1', '2'), VersError)
  assert.throws(() => compareVersions('npm', '1.0', '1.0.0'), VersError)
})

test('invalid versions per type', () => {
  const cases = [
    ['nuget', 'x'], ['nuget', '1.0.0-'], ['openssl', '2.0.0'], ['openssl', '1.0.2a.1'], ['openssl', 'x'],
    ['datetime', '2024-02-30T00:00:00Z'], ['datetime', '2024-01-01T24:00:00Z'], ['datetime', '2024-01-01'],
    ['gentoo', '1.0-foo'], ['apk', '01.2'], ['pypi', '1.0.x'], ['npm', '01.0.0'], ['intdot', 'x1'],
    ['lexicographic', ''], ['maven', ' '], ['alpm', ''], ['conan', '']
  ]
  for (const [type, version] of cases) assert.throws(() => compareVersions(type, version, version), VersError, `${type} ${version}`)
  assert.throws(() => isValid(null), TypeError)
})

// Regressions from the pre-release review (2026-12-21).
test('long alpm versions compare in linear time', () => {
  const start = performance.now()
  assert.equal(contains('vers:alpm/>=1', '.'.repeat(200000)), false)
  assert.ok(performance.now() - start < 2000)
})

test('deeply nested Maven versions are rejected, not a stack overflow', () => {
  const v = 'a1'.repeat(4000)
  assert.equal(isValid(`vers:maven/${v}|${v}b`), false)
  assert.throws(() => compareVersions('maven', v, v + 'b'), VersError)
  assert.throws(() => compareVersions('maven', '1-'.repeat(12000), '1'), VersError)
  assert.equal(compareVersions('maven', 'a1'.repeat(200), 'a1'.repeat(200) + 'b'), -1)
})

test('constraints that cannot be ordered consistently are rejected', () => {
  // maven: 1 < 1.a < 1a1 < 1; conan: 9 < 10 < 1a < 9 (cycles of the reference orderings).
  for (const order of [['1', '1.a', '1a1'], ['1.a', '1a1', '1'], ['1a1', '1', '1.a']]) {
    assert.equal(isValid(`vers:maven/${order.join('|')}`), false)
    assert.throws(() => Vers.from('maven', order.map((version) => ({ comparator: '=', version }))), VersError)
  }
  for (const order of [['9', '10', '1a'], ['10', '1a', '9'], ['1a', '9', '10']]) {
    assert.equal(isValid(`vers:conan/${order.join('|')}`), false)
  }
})

test('a version equal to several constraints (alpm) does not depend on their order', () => {
  assert.equal(contains('vers:alpm/<1.0-1|>=1.0-2', '1.0'), true)
  assert.equal(contains('vers:alpm/<=1.0-1|>1.0-2', '1.0'), true)
  assert.equal(contains('vers:alpm/<1.0-1|>1.0-2', '1.0'), false)
  assert.equal(contains('vers:alpm/!=1.0-1|>=1.0-2', '1.0'), false)
})

test('normalize does not guess at unencoded comparator characters or padded versions', () => {
  assert.throws(() => normalize('vers:maven/>=1.0 | <2.0'), VersError)
  assert.throws(() => normalize('vers:maven/>=1.0|<2.0 '), VersError)
  assert.throws(() => normalize('vers:maven/>=1.0|<2=0'), VersError)
  assert.equal(normalize('vers:lexicographic/1 2').toString(), 'vers:lexicographic/1%202')
  assert.equal(normalize('vers:maven/%201.0').toString(), parse('vers:maven/%201.0').toString())
})

test('Vers.from applies the character rules of parse', () => {
  assert.throws(() => Vers.from('lexicographic', [{ comparator: '=', version: 'é' }]), VersError)
  assert.throws(() => Vers.from('maven', [{ comparator: '=', version: '1.0\t' }]), VersError)
  assert.equal(Vers.from('lexicographic', [{ comparator: '=', version: 'a b' }]).toString(), 'vers:lexicographic/a%20b')
})

test('datetime edge cases', () => {
  assert.equal(isValid('vers:datetime/0050-06-01T00:00:00Z'), true)
  assert.equal(compareVersions('datetime', '0050-06-01T00:00:00Z', '1950-06-01T00:00:00Z'), -1)
  assert.equal(isValid('vers:datetime/2020-01-01T00:00:00+99:99'), false)
  assert.equal(isValid('vers:datetime/2020-01-01T00:00:00+24:00'), false)
  assert.equal(isValid('vers:datetime/2020-01-01T00:00:00+23:59'), true)
})

test('apk leading zero cannot hide behind spaces', () => {
  for (const v of ['01.0', '%2001.0', '0%201.0']) assert.equal(isValid(`vers:apk/${v}`), false, v)
})

test('nuget normalize keeps the spelling of build metadata', () => {
  assert.equal(getScheme('nuget').normalize('1.0.0+Build-X'), '1.0.0+Build-X')
  assert.equal(getScheme('nuget').normalize('1.0.0-RC.1+Build-X'), '1.0.0-rc.1+Build-X')
})

test('contains validates the version for *', () => {
  assert.throws(() => contains('vers:npm/*', 'not a version'), VersError)
  assert.equal(contains('vers:npm/*', '1.0.0'), true)
})

test('Vers cannot be constructed or schemes changed from outside', () => {
  assert.throws(() => new Vers('npm', [{ comparator: '>=', version: 'garbage' }]), TypeError)
  assert.ok(Object.isFrozen(getScheme('npm')))
})

test('pypi ignores surrounding spaces like packaging', () => {
  assert.equal(contains('vers:pypi/%201.0', '1.0'), true)
  assert.equal(compareVersions('pypi', '1.0 ', '1.0'), 0)
})

test('fromNative: npm ranges', () => {
  assert.deepEqual(nativeTypes(), ['npm'])
  const table = {
    '^1.2.3': 'vers:npm/>=1.2.3|<2.0.0',
    '^0.2.3': 'vers:npm/>=0.2.3|<0.3.0',
    '^0.0.3': 'vers:npm/>=0.0.3|<0.0.4',
    '^1.2.x': 'vers:npm/>=1.2.0|<2.0.0',
    '^0.0.x': 'vers:npm/>=0.0.0|<0.1.0',
    '~1.2.3': 'vers:npm/>=1.2.3|<1.3.0',
    '~1': 'vers:npm/>=1.0.0|<2.0.0',
    '~>1.2': 'vers:npm/>=1.2.0|<1.3.0',
    '1.2.x': 'vers:npm/>=1.2.0|<1.3.0',
    '1.2': 'vers:npm/>=1.2.0|<1.3.0',
    '*': 'vers:npm/*',
    '': 'vers:npm/*',
    '1.2.3': 'vers:npm/1.2.3',
    'v1.2.3': 'vers:npm/1.2.3',
    '=1.2.3+build.5': 'vers:npm/1.2.3',
    '>1.2': 'vers:npm/>=1.3.0',
    '<=1.2': 'vers:npm/<1.3.0',
    '<1.2': 'vers:npm/<1.2.0',
    '>= 1.2.3 < 2': 'vers:npm/>=1.2.3|<2.0.0',
    '1.2.3 - 2.3.4': 'vers:npm/>=1.2.3|<=2.3.4',
    '1.2 - 2.3': 'vers:npm/>=1.2.0|<2.4.0',
    '* - 2': 'vers:npm/<3.0.0',
    '1.0.0 || 1.0.0 - 1.5.0 || >=1.4.0 <1.6.0': 'vers:npm/>=1.0.0|<1.6.0',
    '<1.0.0 || >=1.0.0': 'vers:npm/*',
    '2.0.x || 2.1.x': 'vers:npm/>=2.0.0|<2.2.0',
    '1.0.0 || >1.0.0 <2.0.0': 'vers:npm/>=1.0.0|<2.0.0',
    '1.0.0 || 3.0.0 || >=2.0.0 <2.5.0': 'vers:npm/1.0.0|>=2.0.0|<2.5.0|3.0.0',
    '>=1.0.0-beta.2 <1.0.0': 'vers:npm/>=1.0.0-beta.2|<1.0.0'
  }
  for (const [range, expected] of Object.entries(table)) {
    const vers = fromNative('npm', range)
    assert.equal(vers.toString(), expected, range)
    assert.equal(parse(expected).toString(), expected)
  }
})

test('fromNative: invalid and unsatisfiable npm ranges', () => {
  for (const range of ['01.2.3', '1.2.3.4', 'latest', 'V1.2.3', '=>1.2.3', '1.x.3', '1.2.3 -2.0.0', '1.2.3-01', 'x'.repeat(5000)]) {
    assert.throws(() => fromNative('npm', range), VersError, range)
  }
  assert.throws(() => fromNative('npm', '1.1.2 1.2.2'), /matches no version/)
  assert.throws(() => fromNative('npm', '>1.2.3 <1.2.3'), /matches no version/)
  assert.throws(() => fromNative('npm', '<*'), /matches no version/)
  assert.throws(() => fromNative('pypi', '>=1.0'), /not supported/)
  assert.throws(() => fromNative('npm', 5), TypeError)
})

test('fromNative: review findings (single excluded versions, build metadata, empty forms)', () => {
  const table = {
    '<1.0.0 || >1.0.0': 'vers:npm/!=1.0.0',
    '>1.0.0 <2.0.0 || >2.0.0 <3.0.0': 'vers:npm/>1.0.0|!=2.0.0|<3.0.0',
    '1 || >2.0.0': 'vers:npm/>=1.0.0|!=2.0.0',
    '<1 || >1 <2 || >2': 'vers:npm/<1.0.0|>=3.0.0',
    '1.2+build': 'vers:npm/>=1.2.0|<1.3.0',
    '*+b': 'vers:npm/*',
    '1.2.3+b - 2': 'vers:npm/>=1.2.3|<3.0.0',
    '<0.0.0-0 || 1.2.3': 'vers:npm/1.2.3',
    '>=0.0.0-0': 'vers:npm/*'
  }
  for (const [range, expected] of Object.entries(table)) {
    assert.equal(fromNative('npm', range).toString(), expected, range)
    assert.equal(parse(expected).toString(), expected)
  }
  assert.equal(contains(fromNative('npm', '<1.0.0 || >1.0.0'), '1.0.0'), false)
  assert.equal(contains(fromNative('npm', '<1.0.0 || >1.0.0'), '1.0.1'), true)
  assert.throws(() => fromNative('npm', '<0.0.0-0'), /matches no version/)
  assert.throws(() => fromNative('npm', '> = 1.2.3'), VersError)
})

test('fromOsv: events, versions, limits and ecosystems', () => {
  const affected = (ecosystem, ranges, versions) => ({ package: { ecosystem, name: 'x' }, ranges, versions })
  const eco = (...events) => ({ type: 'ECOSYSTEM', events })
  const table = [
    [affected('PyPI', [eco({ introduced: '0' }, { fixed: '1.2.3' })]), 'vers:pypi/<1.2.3'],
    [affected('PyPI', [eco({ introduced: '1.0' }, { fixed: '1.0.5' }, { introduced: '1.1' }, { fixed: '1.1.2' })]), 'vers:pypi/>=1.0|<1.0.5|>=1.1|<1.1.2'],
    // Unsorted events are sorted by the ecosystem's ordering.
    [affected('PyPI', [eco({ fixed: '1.1.2' }, { introduced: '1.1' }, { fixed: '1.0.5' }, { introduced: '1.0' })]), 'vers:pypi/>=1.0|<1.0.5|>=1.1|<1.1.2'],
    [affected('npm', [{ type: 'SEMVER', events: [{ introduced: '0' }, { last_affected: '4.17.20' }] }]), 'vers:npm/<=4.17.20'],
    [affected('npm', [{ type: 'SEMVER', events: [{ introduced: '2.0.0' }] }]), 'vers:npm/>=2.0.0'],
    [affected('npm', [{ type: 'SEMVER', events: [{ introduced: '0' }] }]), 'vers:npm/*'],
    // A second introduced inside an open interval, and a fixed outside one, change nothing.
    [affected('npm', [{ type: 'SEMVER', events: [{ introduced: '1.0.0' }, { introduced: '1.5.0' }, { fixed: '2.0.0' }, { fixed: '3.0.0' }] }]), 'vers:npm/>=1.0.0|<2.0.0'],
    // limit: below the highest limit only; '*' is no limit.
    [affected('npm', [{ type: 'SEMVER', events: [{ introduced: '1.0.0' }, { limit: '1.5.0' }, { limit: '1.2.0' }] }]), 'vers:npm/>=1.0.0|<1.5.0'],
    [affected('npm', [{ type: 'SEMVER', events: [{ introduced: '1.0.0' }, { limit: '1.5.0' }, { limit: '*' }] }]), 'vers:npm/>=1.0.0'],
    // versions are joined with the ranges and merged where they touch.
    [affected('npm', [{ type: 'SEMVER', events: [{ introduced: '1.0.0' }, { fixed: '1.2.0' }] }], ['1.2.0', '0.9.0']), 'vers:npm/0.9.0|>=1.0.0|<=1.2.0'],
    [affected('npm', undefined, ['1.0.0', '2.0.0']), 'vers:npm/1.0.0|2.0.0'],
    // GIT ranges are covered by the versions list.
    [affected('PyPI', [{ type: 'GIT', repo: 'https://example.com/x', events: [{ introduced: '0' }, { fixed: 'abc123' }] }], ['1.0', '1.1']), 'vers:pypi/1.0|1.1'],
    [affected('Maven:https://repo.example.com/', [eco({ introduced: '2.0-beta9' }, { fixed: '2.15.0' })]), 'vers:maven/>=2.0-beta9|<2.15.0'],
    [affected('Alpine:v3.20', [eco({ introduced: '0' }, { fixed: '3.1.4-r5' })]), 'vers:apk/<3.1.4-r5'],
    [affected('NuGet', [eco({ introduced: '0' }, { fixed: '13.0.1' })]), 'vers:nuget/<13.0.1'],
    // Two ranges whose bounds exclude one version.
    [affected('npm', [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '1.0.0' }] }, { type: 'SEMVER', events: [{ introduced: '1.0.1' }] }]), 'vers:npm/<1.0.0|>=1.0.1']
  ]
  for (const [entry, expected] of table) {
    assert.equal(fromOsv(entry).toString(), expected, JSON.stringify(entry))
  }
  assert.equal(fromOsv({ ranges: [eco({ introduced: '0' }, { fixed: '2.0.0' })] }, { type: 'npm' }).toString(), 'vers:npm/<2.0.0')
  assert.equal(osvEcosystems().PyPI, 'pypi')
})

test('fromOsv: invalid entries', () => {
  const bad = [
    [{ package: { ecosystem: 'Pub' }, versions: ['1.0.0'] }, /no VERS type/],
    [{ versions: ['1.0.0'] }, /no package.ecosystem/],
    [{ package: { ecosystem: 'npm' }, ranges: [{ type: 'GIT', events: [{ introduced: '0' }, { fixed: 'abc' }] }] }, /GIT range/],
    [{ package: { ecosystem: 'npm' }, ranges: [{ type: 'SEMVER', events: [{ fixed: '1.0.0' }] }] }, /introduced/],
    [{ package: { ecosystem: 'npm' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0', fixed: '1.0.0' }] }] }, /exactly one/],
    [{ package: { ecosystem: 'npm' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '1.0.0' }, { last_affected: '2.0.0' }] }] }, /not both/],
    [{ package: { ecosystem: 'npm' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '13.0' }] }] }, /invalid OSV introduced "13.0"/],
    [{ package: { ecosystem: 'npm' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '1.0.0' }, { fixed: '1.0.0' }] }] }, /no version/],
    [{ package: { ecosystem: 'npm' }, ranges: [{ type: 'OTHER', events: [] }] }, /unknown OSV range type/],
    [{ package: { ecosystem: 'npm' } }, /no version/]
  ]
  for (const [entry, error] of bad) assert.throws(() => fromOsv(entry), error, JSON.stringify(entry))
  assert.equal(fromOsv({ package: { ecosystem: 'npm' }, ranges: [{ type: 'GIT', events: [{ introduced: '0' }] }, { type: 'SEMVER', events: [{ introduced: '1.0.0' }] }] }, { ignoreGit: true }).toString(), 'vers:npm/>=1.0.0')
  assert.throws(() => fromOsv(null), TypeError)
})

test('fromOsv: review findings ("0" outside introduced, limits, malformed lists, consistency)', () => {
  const eco = (type, ...events) => fromOsv({ ranges: [{ type: 'ECOSYSTEM', events }] }, { type }).toString()
  assert.equal(eco('pypi', { introduced: '0a1' }, { fixed: '0' }), 'vers:pypi/>=0a1|<0')
  assert.equal(eco('pypi', { fixed: '0' }, { introduced: '0' }), 'vers:pypi/<0')
  assert.equal(eco('pypi', { last_affected: '0' }, { introduced: '0' }), 'vers:pypi/<=0')
  assert.equal(eco('maven', { introduced: '0-alpha' }, { fixed: '0' }), 'vers:maven/>=0-alpha|<0')
  assert.throws(() => eco('pypi', { introduced: '1.0' }, { fixed: '2.0' }, { limit: 42 }), /invalid OSV limit 42/)
  assert.throws(() => eco('pypi', { introduced: '1.0' }, { limit: null }), VersError)
  assert.throws(() => eco('npm', { introduced: '0' }, { fixed: '0.0.0-0' }), /no version/)
  assert.throws(() => fromOsv({ package: { ecosystem: 'npm' }, ranges: {} }), /ranges is a list/)
  assert.throws(() => fromOsv({ package: { ecosystem: 'npm' }, versions: '1.0.0' }), /versions is a list/)
  // maven: 1 < 1.a < 1a1 < 1 cannot be ordered.
  assert.throws(() => fromOsv({ ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '1' }, { fixed: '1a1' }] }], versions: ['1.a'] }, { type: 'maven' }), /ordered consistently/)
  const start = performance.now()
  fromOsv({ versions: Array.from({ length: 2000 }, (_, i) => `1.${i}`) }, { type: 'conan' })
  assert.ok(performance.now() - start < 3000)
})

test('deb: dpkg ordering and validation', () => {
  const ordered = ['1.0~~', '1.0~~a', '1.0~', '1.0', '1.0-0', '1.0a', '1.0+dfsg', '1.0.1', '1.1~rc1', '1.1', '1:0.1', '2:0~0']
  for (let i = 0; i + 1 < ordered.length; i++) {
    const expected = ordered[i] === '1.0' && ordered[i + 1] === '1.0-0' ? 0 : -1
    assert.equal(compareVersions('deb', ordered[i], ordered[i + 1]), expected, `${ordered[i]} ${ordered[i + 1]}`)
  }
  assert.equal(compareVersions('deb', '0:1.0', '1.0'), 0)
  assert.equal(compareVersions('deb', '1.01', '1.1'), 0)
  assert.equal(compareVersions('deb', '1.0-1ubuntu0.1', '1.0-1'), 1)
  assert.equal(compareVersions('deb', '1:2:3-4', '1:2:3-3'), 1)
  for (const v of ['', 'a1.0', '1.0-', '1:', ':1.0', '1.0_1', '1.0-1_2', '1.0-1:2', '2147483648:1', '1:-1']) {
    assert.equal(isValid(`vers:deb/${v}`), false, v)
  }
  assert.equal(contains('vers:deb/>=1.2.3-1|<1.2.3-4ubuntu0.2', '1.2.3-4ubuntu0.1'), true)
  assert.equal(fromOsv({ package: { ecosystem: 'Ubuntu:22.04:LTS' }, ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '7.81.0-1ubuntu1.15' }] }] }).toString(), 'vers:deb/<7.81.0-1ubuntu1.15')
  assert.equal(fromOsv({ package: { ecosystem: 'Debian:12' }, ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '1:2.39.2-1.1' }] }] }).toString(), 'vers:deb/<1:2.39.2-1.1')
})

test('rpm: rpmvercmp ordering and validation', () => {
  const ordered = ['1.0~rc1', '1.0', '1.0^git1', '1.0a', '1.0.1', '1.0.2', '1.1', '1:0.1']
  for (let i = 0; i + 1 < ordered.length; i++) assert.equal(compareVersions('rpm', ordered[i], ordered[i + 1]), -1, `${ordered[i]} ${ordered[i + 1]}`)
  assert.equal(compareVersions('rpm', '1.0', '1.0-1'), -1)
  assert.equal(compareVersions('rpm', '1.0_1', '1.0.1'), 0)
  assert.equal(compareVersions('rpm', '0:1.0-1.el9', '1.0-1.el9'), 0)
  assert.equal(compareVersions('rpm', '1.0-1.el9_2', '1.0-1.el9'), 1)
  for (const v of ['', '1.0-1-2', '1.0-', 'a:1.0', '1.0 1', '1.0%7B']) assert.equal(isValid(`vers:rpm/${v}`), false, v)
  assert.equal(fromOsv({ package: { ecosystem: 'Red Hat:enterprise_linux:9::appstream' }, ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '1:3.0.7-24.el9' }] }] }).toString(), 'vers:rpm/<1:3.0.7-24.el9')
})

test('rpm: leading zeros', () => assert.equal(compareVersions('rpm', '1.01.2', '1.1.2'), 0))

test('compareVersions and schemes reject non-string versions', () => {
  for (const type of ['deb', 'rpm', 'pypi', 'alpm']) {
    for (const bad of [1, null, undefined, {}, ['1']]) assert.throws(() => compareVersions(type, bad, '1'), TypeError, `${type} ${bad}`)
  }
  assert.throws(() => getScheme('deb').validate(['1']), TypeError)
  assert.throws(() => getScheme('rpm').validate(['1']), TypeError)
})

test('cargo and golang: SemVer orderings', () => {
  assert.equal(compareVersions('cargo', '1.0.0-alpha', '1.0.0'), -1)
  assert.equal(compareVersions('cargo', '1.0.0+b1', '1.0.0+b2'), 0)
  assert.equal(isValid('vers:cargo/v1.0.0'), false)
  assert.equal(compareVersions('golang', 'v1.2.3', '1.2.3'), 0)
  assert.equal(compareVersions('golang', 'v0.0.0-20210101000000-abcdef123456', 'v0.0.0'), -1)
  assert.equal(compareVersions('golang', 'v2.0.0+incompatible', 'v2.0.0'), 0)
  assert.equal(isValid('vers:golang/v1.2'), false)
  assert.throws(() => Vers.from('golang', [{ comparator: '=', version: 'v1.0.0' }, { comparator: '=', version: '1.0.0' }]), /more than once/)
  assert.equal(fromOsv({ package: { ecosystem: 'crates.io' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '1.18.4' }] }] }).toString(), 'vers:cargo/<1.18.4')
  assert.equal(fromOsv({ package: { ecosystem: 'Go' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '0.17.0' }] }] }).toString(), 'vers:golang/<0.17.0')
})

test('gem: RubyGems ordering', () => {
  const ordered = ['0.9', '1.0.a', '1.0.a.2', '1.0.b1', '1.0.pre', '1.0.rc1', '1.0', '1.0.1', '1.10']
  for (let i = 0; i + 1 < ordered.length; i++) assert.equal(compareVersions('gem', ordered[i], ordered[i + 1]), -1, `${ordered[i]} ${ordered[i + 1]}`)
  assert.equal(compareVersions('gem', '1.0', '1.0.0.0'), 0)
  assert.equal(compareVersions('gem', '1.0-rc1', '1.0.pre.rc1'), 0)
  assert.equal(compareVersions('gem', '1.0.a10', '1.0.a9'), 1)
  for (const v of ['', 'a1', '1..0', '1.0_1', 'v1.0']) assert.equal(isValid(`vers:gem/${v}`), false, v)
  assert.equal(fromOsv({ package: { ecosystem: 'RubyGems' }, ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '2.2.8.1' }] }] }).toString(), 'vers:gem/<2.2.8.1')
})

test('gem: RubyGems 3.5 canonical form, ASCII whitespace, linear time', () => {
  assert.equal(compareVersions('gem', '1.a.0.b', '1.a.b'), 0)
  assert.equal(compareVersions('gem', '1.2.3-0a', '1.2.3-a'), 0)
  assert.equal(compareVersions('gem', '1-b01Z00', '1-0a102'), 1)
  assert.equal(getScheme('gem').compare(' ', '0'), 0)
  for (const v of [' 1.0', '﻿1', '1　']) assert.throws(() => getScheme('gem').validate(v), VersError, JSON.stringify(v))
  const start = performance.now()
  assert.throws(() => getScheme('gem').validate(' '.repeat(100000) + 'x'), VersError)
  assert.equal(compareVersions('gem', '1' + '.0'.repeat(50000) + '.a', '1'), -1)
  assert.ok(performance.now() - start < 1000)
})

test('hex: SemVer ordering and OSV Hex', () => {
  assert.equal(compareVersions('hex', '1.7.0-rc.0', '1.7.0'), -1)
  assert.equal(compareVersions('hex', '1.7.0+build', '1.7.0'), 0)
  assert.equal(isValid('vers:hex/1.7'), false)
  assert.equal(fromOsv({ package: { ecosystem: 'Hex' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '1.0.0' }, { fixed: '3.0.4' }] }] }).toString(), 'vers:hex/>=1.0.0|<3.0.4')
})

test('fromOsv: APK-family ecosystems map to apk', () => {
  for (const ecosystem of ['Wolfi', 'Chainguard', 'MinimOS', 'Alpaquita', 'BellSoft Hardened Containers', 'CleanStart']) {
    const vers = fromOsv({ package: { ecosystem }, ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '8.11.1-r0' }] }] })
    assert.equal(vers.toString(), 'vers:apk/<8.11.1-r0', ecosystem)
  }
})
