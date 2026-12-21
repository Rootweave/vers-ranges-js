// Compares the gem scheme with the RubyGems >= 3.5 model (model.py); also counts differences from univers.
import { readFileSync } from 'node:fs'
import { VersError, getScheme } from '../../dist/index.js'

const gem = getScheme('gem')
const data = JSON.parse(readFileSync(process.argv[2], 'utf8'))
let validity = 0
let model = 0
let univers = 0
for (const [version, ok] of Object.entries(data.valid)) {
  let ours = true
  try { gem.validate(version) } catch (error) { if (!(error instanceof VersError)) throw error; ours = false }
  if (ours !== ok) { validity++; if (validity <= 10) console.log('validity', JSON.stringify(version), 'ours', ours) }
}
for (const [a, b, expected, fromUnivers] of data.pairs) {
  const ours = Math.sign(gem.compare(a, b))
  if (ours !== expected) { model++; if (model <= 10) console.log('compare', JSON.stringify([a, b]), 'ours', ours, 'model', expected) }
  if (ours !== fromUnivers) univers++
}
console.log(`${Object.keys(data.valid).length} versions: ${validity} validity differences; ${data.pairs.length} pairs: ${model} differences from the RubyGems 3.5 model (${univers} from univers, which follows RubyGems 3.4)`)
if (validity || model) process.exitCode = 1
