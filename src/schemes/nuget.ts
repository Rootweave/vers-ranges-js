// NuGet version ordering (https://learn.microsoft.com/nuget/concepts/package-versioning), as in univers:
// SemVer 2.0 with an optional fourth "revision" component, case-insensitive pre-release labels,
// "1" and "1.2" padded to "1.0.0" and "1.2.0", leading zeros ignored.
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'
import { compareSemver } from './semver.js'

interface NugetVersion {
  semver: string
  core: [bigint, bigint, bigint]
  revision: bigint
}

const SHAPE = /^([0-9]+)(?:\.([0-9]+))?(?:\.([0-9]+))?(?:\.([0-9]+))?(.*)$/

function parseNuget (version: string): NugetVersion {
  let text = version.trim()
  if (text.startsWith('v')) text = text.slice(1)
  const m = SHAPE.exec(text)
  if (m === null) throw new VersError(`invalid NuGet version ${JSON.stringify(version)}`)
  const core: [bigint, bigint, bigint] = [BigInt(m[1] as string), BigInt(m[2] ?? '0'), BigInt(m[3] ?? '0')]
  const rest = m[5] as string
  // The pre-release label is case-insensitive; build metadata is kept but not compared.
  const plus = rest.indexOf('+')
  const pre = plus === -1 ? rest : rest.slice(0, plus)
  const semver = `${core[0]}.${core[1]}.${core[2]}${pre.toLowerCase()}${plus === -1 ? '' : rest.slice(plus)}`
  try {
    compareSemver(semver, semver)
  } catch {
    throw new VersError(`invalid NuGet version ${JSON.stringify(version)}`)
  }
  return { semver, core, revision: BigInt(m[4] ?? '0') }
}

export const nuget: VersionScheme = {
  name: 'nuget',
  validate (version) {
    parseNuget(version)
  },
  normalize (version) {
    // Only the pre-release label is case-insensitive; everything else keeps its spelling.
    const text = version.trim()
    const plus = text.indexOf('+')
    const main = plus === -1 ? text : text.slice(0, plus)
    const build = plus === -1 ? '' : text.slice(plus)
    const dash = main.indexOf('-')
    return dash === -1 ? text : main.slice(0, dash) + main.slice(dash).toLowerCase() + build
  },
  compare (a, b) {
    const x = parseNuget(a)
    const y = parseNuget(b)
    // With equal major.minor.patch, the revision decides before the pre-release label.
    if (x.core.every((n, i) => n === y.core[i]) && x.revision !== y.revision) return cmp(x.revision, y.revision)
    return compareSemver(x.semver, y.semver)
  }
}
