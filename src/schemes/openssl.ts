// OpenSSL version ordering, as in univers: legacy versions before 3.0 (such as 1.0.2f, with
// letter patches and -alpha/-beta pre-releases) and SemVer from 3.0.0 on; legacy sorts first.
import { VersError } from '../errors.js'
import { cmp, type VersionScheme } from './scheme.js'
import { compareSemver } from './semver.js'

const LEGACY_BASES = ['0.9.1', '0.9.2', '0.9.3', '0.9.4', '0.9.5', '0.9.6', '0.9.7', '0.9.8', '1.0.0', '1.0.1', '1.0.2', '1.1.0', '1.1.1']

interface Legacy {
  legacy: true
  base: [bigint, bigint, bigint]
  patch: string
}

interface Modern {
  legacy: false
  version: string
}

function parseOpenssl (version: string): Legacy | Modern {
  if (LEGACY_BASES.some((base) => version.startsWith(base))) {
    const segments = version.split('.')
    if (segments.length === 3) {
      const build = segments[2] as string
      const digits = /^[0-9]+$/.test(build)
      const patch = digits ? '' : build.slice(1)
      if (digits || !/^[0-9]/.test(patch)) {
        return { legacy: true, base: [BigInt(segments[0] as string), BigInt(segments[1] as string), BigInt(digits ? build : build[0] as string)], patch }
      }
    }
  }
  try {
    compareSemver(version, version)
  } catch {
    throw new VersError(`invalid OpenSSL version ${JSON.stringify(version)}`)
  }
  if (BigInt(version.split('.')[0] as string) < 3n) throw new VersError(`invalid OpenSSL version ${JSON.stringify(version)}`)
  return { legacy: false, version }
}

const isPrerelease = (patch: string): boolean => patch.startsWith('-beta') || patch.startsWith('-alpha')

export const openssl: VersionScheme = {
  name: 'openssl',
  validate (version) {
    parseOpenssl(version)
  },
  compare (a, b) {
    const x = parseOpenssl(a)
    const y = parseOpenssl(b)
    if (!x.legacy || !y.legacy) {
      if (x.legacy !== y.legacy) return x.legacy ? -1 : 1
      return compareSemver((x as Modern).version, (y as Modern).version)
    }
    const sameBase = x.base.every((n, i) => n === y.base[i])
    // With the same base, a pre-release sorts before the release.
    if (sameBase && isPrerelease(x.patch) !== isPrerelease(y.patch)) return isPrerelease(x.patch) ? -1 : 1
    for (let i = 0; i < 3; i++) {
      const result = cmp(x.base[i] as bigint, y.base[i] as bigint)
      if (result) return result
    }
    return cmp(x.patch, y.patch)
  }
}
