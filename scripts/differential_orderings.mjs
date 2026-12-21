// Compares compareVersions() and validation with the univers results of differential_orderings.py.
import fs from 'node:fs'
import { compareVersions, getScheme } from '../dist/index.js'
const data = JSON.parse(fs.readFileSync(process.argv[2]))
for (const { type, valid, pairs } of data) {
  const vmis = []
  for (const [v, ok] of Object.entries(valid)) {
    let js; try { getScheme(type).validate(v); js = true } catch (e) { js = e.name === 'VersError' ? false : 'CRASH ' + e.message }
    if (js !== ok) vmis.push([v, 'univers', ok, 'js', js])
  }
  const cmis = []
  for (const [a, b, u] of pairs) {
    let js; try { js = compareVersions(type, a, b) } catch (e) { js = 'THROW ' + e.message }
    if (js !== u) cmis.push([a, b, 'univers', u, 'js', js])
  }
  if (vmis.length || cmis.length) process.exitCode = 1
  console.log(`== ${type}: ${Object.keys(valid).length} versions, validity mismatches ${vmis.length}; ${pairs.length} pairs, compare mismatches ${cmis.length}`)
  vmis.sort((x, y) => x[0].length - y[0].length); cmis.sort((x, y) => (x[0].length + x[1].length) - (y[0].length + y[1].length))
  for (const m of vmis.slice(0, 8)) console.log('  V', JSON.stringify(m))
  for (const m of cmis.slice(0, 8)) console.log('  C', JSON.stringify(m))
}
