// Compares the golang scheme with golang.org/x/mod/semver (results from main.go). Go's shorthand versions
// (v1, v1.2), which semver.IsValid accepts but which are not canonical, are rejected here by design.
import { readFileSync } from 'node:fs'
import { compareVersions, getScheme, VersError } from '../../dist/index.js'

const data = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const ok = (v) => { try { getScheme('golang').validate(v); return true } catch (e) { if (e instanceof VersError) return false; throw e } }
let validity = 0
for (const [v, goValid] of Object.entries(data.valid)) {
  const shorthand = goValid && data.canon[v] !== v.replace(/\+.*$/, '')
  if (ok(v) !== goValid && !(shorthand && !ok(v))) { validity++; if (validity <= 10) console.log('validity', v, 'ours', ok(v), 'go', goValid) }
}
let tested = 0
let mismatches = 0
for (const { A, B, C } of data.pairs) {
  if (!ok(A) || !ok(B)) continue
  tested++
  // Also without the leading v, as OSV writes Go versions.
  if (compareVersions('golang', A, B) !== C || compareVersions('golang', A.slice(1), B) !== C) {
    mismatches++
    if (mismatches <= 10) console.log('compare', A, B, 'go', C)
  }
}
console.log(`${Object.keys(data.valid).length} versions: ${validity} validity differences (shorthand aside); ${tested} pairs: ${mismatches} ordering differences`)
if (validity || mismatches) process.exitCode = 1
