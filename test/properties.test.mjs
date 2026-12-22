// Property-based tests: ordering laws per scheme, parse/toString round trips, containment consistency.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as fc from 'fast-check'

import { Vers, VersError, compareVersions, contains, fromNative, fromOsv, normalize, parse, supportedTypes } from '../dist/index.js'

const versionsFor = {
  npm: fc.tuple(fc.nat(5), fc.nat(5), fc.nat(5), fc.option(fc.constantFrom('alpha', 'beta.1', 'rc.2', '1', 'x-y'))).map(([a, b, c, p]) => `${a}.${b}.${c}${p ? '-' + p : ''}`),
  pypi: fc.tuple(fc.nat(3), fc.nat(5), fc.constantFrom('', 'a1', 'b2', 'rc1', '.post1', '.dev0', '+local')).map(([a, b, s]) => `${a}.${b}${s}`),
  maven: fc.tuple(fc.nat(3), fc.nat(5), fc.constantFrom('', '-SNAPSHOT', '-alpha1', '.Final', '-rc', '-sp1', 'b2')).map(([a, b, s]) => `${a}.${b}${s}`),
  nuget: fc.tuple(fc.nat(3), fc.nat(5), fc.option(fc.nat(3)), fc.constantFrom('', '-beta', '-RC.1')).map(([a, b, r, s]) => `${a}.${b}.0${r === null ? '' : '.' + r}${s}`),
  conan: fc.tuple(fc.nat(3), fc.nat(5), fc.constantFrom('', '-pre', '+b1', '-rc.1', '.x')).map(([a, b, s]) => `${a}.${b}${s}`),
  gentoo: fc.tuple(fc.nat(3), fc.nat(5), fc.constantFrom('', 'a', '_alpha1', '_p2', '-r1', '_rc')).map(([a, b, s]) => `${a}.${b}${s}`),
  apk: fc.tuple(fc.nat(3), fc.nat(5), fc.constantFrom('', 'b', '_beta', '_pre1', '-r3')).map(([a, b, s]) => `${a + 1}.${b}${s}`),
  alpm: fc.tuple(fc.nat(3), fc.nat(5), fc.constantFrom('', '-1', '-2', 'a', '+x', '1:')).map(([a, b, s]) => s === '1:' ? `1:${a}.${b}` : `${a}.${b}${s}`),
  composer: fc.tuple(fc.constantFrom('', 'v'), fc.nat(3), fc.nat(3), fc.constantFrom('', '.0', '.1'), fc.constantFrom('', '-dev', '-alpha1', '-beta2', '-RC1', '-p1', 'pl1')).map(([v, a, b, c, s]) => `${v}${a}.${b}${c}${s}`),
  cargo: fc.tuple(fc.nat(3), fc.nat(3), fc.nat(3), fc.constantFrom('', '-alpha.1', '-rc.1', '+build.5')).map(([a, b, c, s]) => `${a}.${b}.${c}${s}`),
  hex: fc.tuple(fc.nat(3), fc.nat(3), fc.nat(3), fc.constantFrom('', '-rc.0', '-dev', '+build')).map(([a, b, c, s]) => `${a}.${b}.${c}${s}`),
  golang: fc.tuple(fc.constantFrom('', 'v'), fc.nat(3), fc.nat(3), fc.constantFrom('', '-0.20210101000000-abcdef123456', '+incompatible', '-rc.1')).map(([v, a, b, s]) => `${v}${a}.${b}.0${s}`),
  gem: fc.tuple(fc.nat(3), fc.nat(3), fc.constantFrom('', '.0', '.a', '.pre.1', '-rc.1', '.beta2', '.1')).map(([a, b, s]) => `${a}.${b}${s}`),
  deb: fc.tuple(fc.constantFrom('', '1:', '2:'), fc.nat(3), fc.nat(12), fc.constantFrom('', '~rc1', '~~', '+dfsg', 'a', '.0'), fc.constantFrom('', '-1', '-2ubuntu0.1', '-1~bpo1', '-0')).map(([e, a, b, s, r]) => `${e}${a}.${b}${s}${r}`),
  rpm: fc.tuple(fc.constantFrom('', '1:'), fc.nat(3), fc.nat(12), fc.constantFrom('', '~rc1', '^git1', '_1', 'a', '.0'), fc.constantFrom('', '-1', '-1.el9', '-0.1~beta')).map(([e, a, b, s, r]) => `${e}${a}.${b}${s}${r}`),
  openssl: fc.constantFrom('0.9.8', '0.9.8a', '1.0.1f', '1.0.2-beta1', '1.0.2', '1.1.1w', '3.0.0', '3.0.1', '3.1.0-alpha1'),
  intdot: fc.tuple(fc.nat(3), fc.nat(12)).map(([a, b]) => `${a}.${b}`),
  lexicographic: fc.string({ unit: fc.constantFrom('a', 'b', 'Z', '0', '.', '-'), minLength: 1, maxLength: 6 }),
  datetime: fc.tuple(fc.integer({ min: 2000, max: 2030 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 0, max: 23 }), fc.constantFrom('Z', '+02:00', '-05:30')).map(([y, m, h, z]) => `${y}-${String(m).padStart(2, '0')}-15T${String(h).padStart(2, '0')}:00:00${z}`)
}

test('every supported type has a generator here', () => {
  assert.deepEqual(Object.keys(versionsFor).sort(), supportedTypes())
})

for (const [type, versions] of Object.entries(versionsFor)) {
  test(`${type}: compare is a total preorder`, () => {
    fc.assert(fc.property(versions, versions, versions, (a, b, c) => {
      const ab = compareVersions(type, a, b)
      assert.equal(compareVersions(type, a, a), 0)
      assert.ok(compareVersions(type, b, a) === -ab || (ab === 0 && compareVersions(type, b, a) === 0), `${a} vs ${b}`)
      if (ab <= 0 && compareVersions(type, b, c) <= 0) assert.ok(compareVersions(type, a, c) <= 0, `${a} <= ${b} <= ${c}`)
    }), { numRuns: 500 })
  })

  test(`${type}: built ranges round-trip and agree with brute-force containment`, () => {
    fc.assert(fc.property(fc.uniqueArray(versions, { maxLength: 6 }), versions, fc.boolean(), (list, probe, lowerFirst) => {
      // Deduplicate by scheme equality, sort, then assign an alternating, valid sequence of comparators.
      const sorted = [...list].sort((a, b) => compareVersions(type, a, b)).filter((v, i, all) => i === 0 || compareVersions(type, all[i - 1], v) !== 0)
      if (sorted.length === 0) return
      let lower = lowerFirst
      const constraints = sorted.map((version) => {
        const comparator = lower ? '<=' : '>='
        lower = !lower
        return { comparator, version }
      })
      let vers
      try {
        vers = Vers.from(type, constraints)
      } catch (error) {
        // maven, conan and alpm orderings are not transitive (alpm: 0.3 = 0.3-1 and 0.3 = 0.3-2, but
        // 0.3-1 < 0.3-2), so de-duplicating neighbours above can leave versions Vers.from rejects.
        if (error instanceof VersError && ['maven', 'conan', 'alpm'].includes(type)) return
        throw error
      }
      assert.equal(String(parse(String(vers))), String(vers))
      assert.equal(String(normalize(String(vers))), String(vers))
      // Brute force: the version is in when the interval it falls into is open on the right side.
      const c = constraints
      let expected = false
      for (let i = 0; i <= c.length; i++) {
        const below = i === 0 ? null : c[i - 1]
        const above = i === c.length ? null : c[i]
        const afterBelow = below === null || compareVersions(type, probe, below.version) > 0
        const beforeAbove = above === null || compareVersions(type, probe, above.version) < 0
        if (afterBelow && beforeAbove) expected = (below !== null && below.comparator === '>=') || (above !== null && above.comparator === '<=')
      }
      if (c.some((x) => compareVersions(type, probe, x.version) === 0)) expected = true
      assert.equal(contains(vers, probe), expected, `${vers} ${probe}`)
    }), { numRuns: 300 })
  })
}

test('parse only throws VersError or TypeError', () => {
  const chars = fc.constantFrom(...'vers:npm/pypi|<>=!*%20aZ.-_ \t'.split(''), '1.0.0', '2.0', '%3C')
  fc.assert(fc.property(fc.oneof(fc.string(), fc.array(chars, { maxLength: 15 }).map((a) => 'vers:' + a.join(''))), fc.boolean(), (text, strict) => {
    try {
      const v = parse(text, { strict })
      assert.equal(String(parse(String(v))), String(v))
    } catch (error) {
      if (!(error instanceof VersError)) throw error
    }
  }), { numRuns: 3000 })
})

test('fromNative(npm) gives a valid canonical VERS or throws VersError', () => {
  const num = fc.constantFrom('0', '1', '2', '10')
  const xr = fc.oneof(num, fc.constantFrom('x', 'X', '*'))
  const partial = fc.oneof(
    xr,
    fc.tuple(xr, xr).map(([a, b]) => `${a}.${b}`),
    fc.tuple(fc.constantFrom('', 'v'), num, num, num, fc.constantFrom('', '-0', '-beta.1', '+b')).map(([v, a, b, c, p]) => `${v}${a}.${b}.${c}${p}`)
  )
  const comparator = fc.tuple(fc.constantFrom('', '=', '<', '<=', '>', '>=', '~', '~>', '^'), fc.constantFrom('', ' '), partial).map((parts) => parts.join(''))
  const set = fc.oneof(
    fc.array(comparator, { minLength: 1, maxLength: 3 }).map((list) => list.join(' ')),
    fc.tuple(partial, partial).map(([a, b]) => `${a} - ${b}`)
  )
  const range = fc.array(set, { minLength: 1, maxLength: 4 }).map((sets) => sets.join(' || '))
  fc.assert(fc.property(range, (r) => {
    let vers
    try {
      vers = fromNative('npm', r)
    } catch (error) {
      if (error instanceof VersError) return
      throw error
    }
    assert.equal(parse(vers.toString()).toString(), vers.toString())
  }), { numRuns: 3000 })
})

// The evaluation pseudo-code of the OSV schema (IsVulnerable), literally, for one affected entry.
function osvReference (type, affected, v) {
  if ((affected.versions ?? []).some((x) => compareVersions(type, x, v) === 0)) return true
  for (const range of affected.ranges ?? []) {
    const limits = range.events.filter((e) => 'limit' in e)
    if (limits.length > 0 && !limits.some((e) => e.limit === '*' || compareVersions(type, v, e.limit) < 0)) continue
    const key = (e) => Object.values(e)[0]
    const low = (e) => e.introduced === '0' // only an introduced "0" is the lowest version
    const events = range.events.filter((e) => !('limit' in e)).sort((a, b) =>
      low(a) || low(b) ? (low(a) ? 0 : 1) - (low(b) ? 0 : 1) : compareVersions(type, key(a), key(b)))
    let vulnerable = false
    for (const e of events) {
      if ('introduced' in e && (e.introduced === '0' || compareVersions(type, v, e.introduced) >= 0)) vulnerable = true
      else if ('fixed' in e && compareVersions(type, v, e.fixed) >= 0) vulnerable = false
      else if ('last_affected' in e && compareVersions(type, v, e.last_affected) > 0) vulnerable = false
    }
    if (vulnerable) return true
  }
  return false
}

test('fromOsv agrees with the OSV evaluation algorithm', () => {
  const pools = {
    npm: ['0.9.0', '1.0.0-rc.1', '1.0.0', '1.0.1', '1.2.0', '1.5.0', '2.0.0-beta', '2.0.0', '2.1.3', '3.0.0'],
    pypi: ['0', '0.9', '1.0rc1', '1.0', '1.0.0', '1.0.post1', '1.1.dev0', '1.1', '1.5', '2.0', '2!0.1']
  }
  for (const [type, pool] of Object.entries(pools)) {
    const version = fc.constantFrom(...pool)
    const event = fc.oneof(
      version.map((v) => ({ introduced: v })), fc.constant({ introduced: '0' }), fc.constant({ fixed: '0' }),
      version.map((v) => ({ fixed: v })), version.map((v) => ({ last_affected: v })),
      version.map((v) => ({ limit: v })), fc.constant({ limit: '*' })
    )
    const range = fc.array(event, { minLength: 1, maxLength: 6 }).map((events) => ({ type: 'ECOSYSTEM', events }))
    const entry = fc.record({ ranges: fc.array(range, { maxLength: 3 }), versions: fc.array(version, { maxLength: 2 }) })
    fc.assert(fc.property(entry, (affected) => {
      let vers
      try {
        vers = fromOsv(affected, { type })
      } catch (error) {
        if (!(error instanceof VersError)) throw error
        // Malformed entries (no introduced, fixed with last_affected) or nothing affected.
        if (/no version/.test(error.message)) for (const v of pool) assert.equal(osvReference(type, affected, v), false)
        return
      }
      assert.equal(parse(vers.toString()).toString(), vers.toString())
      for (const v of pool) assert.equal(contains(vers, v), osvReference(type, affected, v), `${JSON.stringify(affected)} ${v} ${vers}`)
    }), { numRuns: 3000 })
  }
})
