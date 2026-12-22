// Checks the PHP version_compare port (composer scheme) against php-src's own test expectations:
// ext/standard/tests/versioning/version_compare.phpt (downloaded; PHP License, not vendored).
// Usage (after npm run build): node scripts/check-php-version-compare.mjs [path-to-phpt]
import { readFileSync } from 'node:fs'
import { phpVersionCompare } from '../dist/schemes/composer.js'

const URL = 'https://raw.githubusercontent.com/php/php-src/master/ext/standard/tests/versioning/version_compare.phpt'
const text = process.argv[2] ? readFileSync(process.argv[2], 'utf8') : await (await fetch(URL)).text()
const expected = text.split('--EXPECT--')[1].trim().split('\n')
const OPS = { lt: (c) => c < 0, '<': (c) => c < 0, le: (c) => c <= 0, '<=': (c) => c <= 0, gt: (c) => c > 0, '>': (c) => c > 0, ge: (c) => c >= 0, '>=': (c) => c >= 0, eq: (c) => c === 0, '=': (c) => c === 0, '==': (c) => c === 0, ne: (c) => c !== 0, '<>': (c) => c !== 0, '!=': (c) => c !== 0 }
let ok = 0
const failures = []
for (const line of expected) {
  let m = /^(\S*) ([<>=]) (\S*)$/.exec(line)
  if (m) {
    const want = { '<': -1, '=': 0, '>': 1 }[m[2]]
    const got = phpVersionCompare(m[1], m[3])
    if (got === want) ok++; else failures.push(`${line} -> ${got}`)
    continue
  }
  m = /^\s*(\S+)\s+(\S+)\s+(\S+)\s+: (true|false)$/.exec(line)
  if (m) {
    const got = OPS[m[2]](phpVersionCompare(m[1], m[3]))
    if (got === (m[4] === 'true')) ok++; else failures.push(`${line} -> ${got}`)
  }
}
console.log(`${ok}/${ok + failures.length} php-src expectations`)
for (const f of failures.slice(0, 20)) console.log('  ', f)
if (failures.length) process.exitCode = 1
