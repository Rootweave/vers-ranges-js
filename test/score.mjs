// Runs the official VERS test suite (test/spec) and returns per-file results.
// Used by spec.test.mjs and printable with: node test/score.mjs
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { VersError, compareVersions, contains, fromNative, getScheme, nativeTypes, normalize, parse, supportedTypes } from '../dist/index.js'

const dir = fileURLToPath(new URL('./spec', import.meta.url))

export function cases () {
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().flatMap((file) =>
    JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')).tests.map((t, index) => ({ ...t, file, id: `${file.replace(/_test\.json$|-test\.json$/, '')}#${index}` })))
}

const supported = new Set(supportedTypes())
const native = new Set(nativeTypes())

/** 'pass' | 'fail' | 'unsupported', with the observed value. */
export function run (c) {
  const input = c.input
  const type = typeof input === 'string' ? input.split(':')[1]?.split('/')[0] : (input.input_scheme ?? input.input_type ?? input.scheme ?? input.vers?.split(':')[1]?.split('/')[0])
  if (c.test_type === 'from_native' ? !native.has(type) : !supported.has(type)) return { status: 'unsupported' }
  let got
  let failed = false
  try {
    switch (c.test_type) {
      case 'comparison':
        got = [...input.versions].sort((a, b) => compareVersions(type, a, b))
        break
      case 'equality':
        got = input.versions.every((v) => compareVersions(type, v, input.versions[0]) === 0)
        break
      case 'containment':
        got = contains(c.test_group === 'required' ? input.vers : normalize(input.vers), input.version)
        break
      case 'parse':
        got = c.test_group === 'required' ? parse(input).toJSON() : normalize(input).toJSON()
        break
      case 'from_native':
        got = fromNative(type, input.native_range).toString()
        break
      case 'validate':
        got = (c.test_group === 'required' ? parse(input) : normalize(input)).toString()
        break
      default:
        return { status: 'unsupported' }
    }
  } catch (error) {
    if (!(error instanceof VersError)) throw error
    failed = true
    got = String(error.message)
  }
  let expected = c.expected_output
  if (c.test_type === 'comparison' && !failed) {
    // The suite lists versions in the reference implementation's normalized spelling.
    const spell = getScheme(type)?.normalize ?? ((v) => v)
    got = got.map(spell)
    expected = expected.map(spell)
  }
  const ok = c.expected_failure ? failed : (!failed && JSON.stringify(got) === JSON.stringify(expected))
  return { status: ok ? 'pass' : 'fail', got }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const table = {}
  for (const c of cases()) {
    const key = `${c.file} ${c.test_group} ${c.test_type}`
    table[key] ??= { pass: 0, fail: 0, unsupported: 0 }
    const r = run(c)
    table[key][r.status]++
    if (r.status === 'fail' && process.argv.includes('-v')) console.log('FAIL', c.id, JSON.stringify(c.input).slice(0, 120), '=>', JSON.stringify(r.got).slice(0, 120), 'expected', JSON.stringify(c.expected_output ?? 'failure').slice(0, 120))
  }
  for (const [key, v] of Object.entries(table)) console.log(key.padEnd(70), v.pass, '/', v.pass + v.fail, v.unsupported ? `(${v.unsupported} unsupported)` : '')
}
