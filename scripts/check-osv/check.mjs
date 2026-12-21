// Compares fromOsv() with a literal implementation of the OSV evaluation algorithm on real OSV records.
// Usage (after npm run build):
//   mkdir /tmp/osv && cd /tmp/osv
//   curl -s -X POST https://api.osv.dev/v1/query -d '{"package":{"name":"django","ecosystem":"PyPI"}}' -o PyPI_django.json
//   (one file per package: <ecosystem>_<name>.json, ':' and '/' replaced by '_')
//   node /path/to/vers-ranges-js/scripts/check-osv/check.mjs /tmp/osv
// Exits non-zero on a difference. "listedNotInRanges" counts versions of the versions list outside the
// SEMVER/ECOSYSTEM ranges (usually covered by GIT ranges); they are affected either way.
import { readFileSync, readdirSync } from 'node:fs'
import { fromOsv, compareVersions, VersError, contains } from '../../dist/index.js'
const dir = process.argv[2]
const types = { npm: 'npm', PyPI: 'pypi', Maven: 'maven', NuGet: 'nuget', Alpine: 'apk', ConanCenter: 'conan' }
// The OSV schema's pseudo-code, literally.
function reference (affected, type, v) {
  if ((affected.versions ?? []).some((x) => { try { return compareVersions(type, x, v) === 0 } catch { return false } })) return true
  for (const range of (affected.ranges ?? []).filter((r) => r.type !== 'GIT')) {
    const limits = range.events.filter((e) => 'limit' in e)
    if (limits.length && !limits.some((e) => e.limit === '*' || compareVersions(type, v, e.limit) < 0)) continue
    const evs = range.events.filter((e) => !('limit' in e))
    const key = (e) => Object.values(e)[0]
    const low = (e) => e.introduced === '0' // only an introduced "0" is the lowest version
    evs.sort((a, b) => low(a) || low(b) ? (low(a) ? 0 : 1) - (low(b) ? 0 : 1) : compareVersions(type, key(a), key(b)))
    let vulnerable = false
    for (const e of evs) {
      if ('introduced' in e && (e.introduced === '0' || compareVersions(type, v, e.introduced) >= 0)) vulnerable = true
      else if ('fixed' in e && compareVersions(type, v, e.fixed) >= 0) vulnerable = false
      else if ('last_affected' in e && compareVersions(type, v, e.last_affected) > 0) vulnerable = false
    }
    if (vulnerable) return true
  }
  return false
}
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const vulns = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')).vulns ?? []
  const entries = []
  for (const vuln of vulns) for (const a of vuln.affected ?? []) {
    const eco = a.package?.ecosystem ?? ''
    if (!file.startsWith(eco.replace(/[:/]/g, '_') + '_')) continue
    if (!file.endsWith('_' + a.package.name.replace(/[:/]/g, '_') + '.json')) continue
    entries.push({ id: vuln.id, a, type: types[eco.split(':')[0]] })
  }
  const probes = new Set()
  for (const { a, type } of entries) {
    for (const v of a.versions ?? []) probes.add(v)
    for (const r of a.ranges ?? []) for (const e of r.events) { const v = Object.values(e)[0]; if (v !== '0' && v !== '*') probes.add(v) }
  }
  const stats = { entries: entries.length, converted: 0, errors: {}, mismatches: 0, listedNotInRanges: 0, checks: 0 }
  const examples = []
  for (const { id, a, type } of entries) {
    let vers, ranged
    try {
      vers = fromOsv(a)
      ranged = (a.ranges ?? []).some((r) => r.type !== 'GIT') ? fromOsv({ package: a.package, ranges: a.ranges.filter((r) => r.type !== 'GIT') }) : null
    } catch (e) {
      if (!(e instanceof VersError)) throw e
      const k = e.message.replace(/".*$/, '').slice(0, 60)
      stats.errors[k] = (stats.errors[k] ?? 0) + 1
      if (examples.length < 3) examples.push([id, e.message.slice(0, 150)])
      continue
    }
    stats.converted++
    for (const v of probes) {
      let ok = true
      try { compareVersions(type, v, v) } catch { ok = false }
      if (!ok) continue
      stats.checks++
      if (contains(vers, v) !== reference(a, type, v)) { stats.mismatches++; process.exitCode = 1; if (examples.length < 6) examples.push([id, v, vers.toString().slice(0, 200)]) }
    }
    if (ranged) for (const v of a.versions ?? []) {
      try { if (!contains(ranged, v)) { stats.listedNotInRanges++; if (examples.length < 8) examples.push(['listed-not-in-ranges', id, v, ranged.toString().slice(0, 160)]) } } catch {}
    }
  }
  console.log(file, JSON.stringify(stats))
  for (const e of examples) console.log('   ', JSON.stringify(e))
}
