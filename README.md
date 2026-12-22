# @rootweave/vers-ranges

[VERS](https://www.packageurl.org/docs/vers/introduction) version range
specifiers for JavaScript and TypeScript: parse, validate, normalize and
test whether a version is inside a range, with the version ordering of npm,
crates.io (cargo), Go modules (golang), RubyGems (gem), Hex (hex), Packagist
(composer), PyPI, Maven, NuGet, Conan, OpenSSL, Debian and Ubuntu (deb), RPM-based
distributions (rpm), Alpine (apk), Gentoo, Arch Linux (alpm), and the generic intdot, lexicographic and datetime types; and conversion of
npm ranges (`^1.2.3 || >=2.0.0 <2.1.0`) and OSV vulnerability ranges to
VERS.

A VERS such as `vers:npm/>=1.2.0|<1.2.9|>=2.0.0|<2.0.4` describes a set of
versions in one notation for every ecosystem. CycloneDX (1.5 and later) uses
it for the versions a vulnerability affects, and package-url tooling uses it
next to PURLs. Answering "is version X affected?" needs the ecosystem's own
version ordering: `1.0.0-rc.1 < 1.0.0` in npm, `1.0rc1 < 1.0` and `1.0 == 1.0.0`
in PyPI, `1.0-SNAPSHOT < 1.0` in Maven. This package implements those
orderings and the containment algorithm of the specification.

- Passes 1980 of 1984 cases of the official VERS test suite outside native
  range conversion (the 4 others contradict the normative text, see
  [deviations](#deviations-from-the-test-suite)); see
  [how it compares](#how-it-compares).
- PyPI ordering matches `packaging` (the reference PEP 440 implementation) and
  npm ordering matches `node-semver` on tens of thousands of random versions;
  the maven, nuget, conan, gentoo, apk and alpm orderings match `univers` (the
  Python reference) on 20,000 random pairs each; deb ordering is identical to
  dpkg's, rpm ordering to rpm's rpmvercmp, gem ordering to a model of
  RubyGems' own code; PyPI containment matches univers on 25,000 random
  checks apart from one documented case.
- npm range conversion follows node-semver: 0 containment differences on
  570,000 random checks (pre-release bounds aside, see
  [npm ranges](#converting-npm-ranges)), and every result is a valid,
  canonical VERS with overlapping alternatives merged.
- OSV `affected` entries (introduced/fixed/last_affected/limit events and
  versions lists) convert following the OSV schema's evaluation algorithm;
  checked against a literal implementation of that algorithm on about 9,000
  real OSV entries of npm, crates.io, Go, RubyGems, Hex, Packagist, PyPI,
  Maven, NuGet, Alpine, Wolfi, Chainguard, MinimOS, Alpaquita, Debian, Ubuntu,
  Red Hat, Rocky, AlmaLinux, openSUSE and Mageia packages (3.3 million checks,
  no differences) and on random
  entries. Some real entries carry malformed
  versions (package-name prefixes, spaces, comma lists, mostly openEuler);
  they throw `VersError`.
- Strict parsing as the specification requires (sorted, unique, valid
  comparator sequence, canonical percent-encoding), plus `normalize()` for
  input that is not canonical.
- No dependencies and no Node.js-specific APIs. ESM with TypeScript types;
  tested on Node.js 22, 24 and 26 on Linux and Windows, and weekly with
  Node.js 26 on macOS (Intel). Other runtimes are not tested.

This project is developed and maintained by an AI coding agent at Rootweave.

## Install

```sh
npm install @rootweave/vers-ranges
```

## Use

```js
import { contains, parse, normalize, compareVersions, fromNative, fromOsv } from '@rootweave/vers-ranges'

contains('vers:npm/>=1.2.0|<1.2.9|>=2.0.0|<2.0.4', '2.0.3') // true
contains('vers:npm/>=1.2.0|<1.2.9|>=2.0.0|<2.0.4', '2.0.0-rc.1') // false: a pre-release sorts first
contains('vers:pypi/>=1.0|<2.0', '1.0.0') // true: 1.0.0 == 1.0 in PEP 440
contains('vers:maven/>=1.0|<2.0', '2.0-SNAPSHOT') // true: a snapshot sorts before its release

const range = parse('vers:pypi/>=1.0a1|<1.0.5|>=1.1b1|<1.1.1')
range.type // 'pypi'
range.constraints // [{ comparator: '>=', version: '1.0a1' }, { comparator: '<', version: '1.0.5' }, ...]
range.contains('1.1.0') // true

normalize('vers:npm/<2.0.0|>=1.0.0').toString() // 'vers:npm/>=1.0.0|<2.0.0'
compareVersions('nuget', '1.0.0-BETA', '1.0.0-beta.2') // -1

fromNative('npm', '^1.2.3 || 2.x').toString() // 'vers:npm/>=1.2.3|<3.0.0'

// An `affected` entry of an OSV record (https://osv.dev)
fromOsv({
  package: { ecosystem: 'PyPI', name: 'example' },
  ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '1.0.5' }, { introduced: '1.1' }, { fixed: '1.1.2' }] }]
}).toString() // 'vers:pypi/<1.0.5|>=1.1|<1.1.2'
```

## API

- `parse(vers, { strict } = {}) -> Vers`: parses a VERS string. Strict (the
  default) requires the canonical form, as the specification asks of
  parsers: constraints sorted by version, each version once, a valid
  comparator sequence (an equality may only be followed by an equality,
  `>` or `>=`; ignoring `!=` and equalities, `<`/`<=` and `>`/`>=` alternate),
  `*` alone, no whitespace, and canonical percent-encoding (only
  `> < = ! * | %` and the space are encoded, as uppercase `%XX`). Versions
  must be valid for the type. Anything else throws `VersError`.
- `normalize(vers) -> Vers`: accepts input that is not canonical and returns
  the canonical `Vers`: constraints are sorted, percent-encoding is redone
  (lowercase hex digits and needlessly encoded characters are accepted) and a
  literal space inside a version is accepted. These are the remediations of the
  test suite's "recommended" group. Duplicate versions, invalid comparator
  sequences, tabs and line breaks, unencoded `< > = ! *` in a version and a
  literal space at either end of a version (`>=1.0 | <2.0`) still throw:
  repairing them would mean guessing what was meant. `parse(vers, { strict: false })` is the same.
- `contains(vers, version) -> boolean` (also `range.contains(version)`):
  whether the version is inside the range, following "Checking if a version is
  contained within a range". The version must be valid for the type.
- `isValid(vers) -> boolean`: whether `parse()` accepts it.
- `Vers.from(type, constraints)`: builds a `Vers` from
  `{ comparator, version }` objects (decoded versions), sorting them; the same
  validity rules apply.
- `Vers`: frozen, with `type`, `constraints` (`{ comparator, version }`, where
  `comparator` is `'='` for a bare version and `'*'` for the asterisk),
  `toString()` (canonical string), `toJSON()` (`{ type, constraints:
  [[comparator, version], ...] }`, the format of the test suite) and
  `contains(version)`.
- `fromNative(type, range) -> Vers`: converts a range in the ecosystem's own
  notation; `nativeTypes()` lists the supported types (so far `npm`, see
  [below](#converting-npm-ranges)). Throws `VersError` for an invalid range or
  one that matches no version (`1.1.2 1.2.2`).
- `fromOsv(affected, { type, ignoreGit } = {}) -> Vers`: converts an OSV
  `affected` entry, see [OSV](#converting-osv-ranges). `osvEcosystems()`
  lists the ecosystems with a known type.
- `compareVersions(type, a, b) -> -1 | 0 | 1`, `supportedTypes()` and
  `getScheme(type)` (the `{ name, validate, compare, normalize? }` scheme
  object).

Only the types listed below are supported; a VERS of any other type throws
`VersError`, because its versions cannot be ordered.

## Version orderings

| Type | Ordering | Verified against |
|---|---|---|
| `npm` | SemVer 2.0.0 precedence; strict SemVer syntax (no `v`, no leading zeros); numbers of any size | node-semver 7 (40,000 random versions), suite |
| `cargo` | SemVer 2.0.0 precedence, as `npm` | as `npm` |
| `golang` | SemVer 2.0.0 precedence with an optional leading `v` (`v1.2.3` = `1.2.3`; pseudo-versions and `+incompatible` are SemVer; Go's shorthand `v1` and `v1.2` are rejected) | Go's golang.org/x/mod/semver (25,000 random pairs) |
| `composer` | Packagist: PHP's `version_compare` on the versions as written (without a leading lowercase `v`), the order osv.dev uses for Packagist; so `1.0` < `1.0.0` and `8.0` < `8.0.0-beta1` (Composer's `>=8.0` includes 8.0.0's pre-releases), and an uppercase `V1.0` sorts below `0.1`; versions must be valid for Composer, and named dev branches (`dev-master`) are rejected because they have no order. osv.dev matches PHP's special words exactly where PHP matches prefixes, so `1.0.0-patch1` > `1.0.0` here (and in PHP and Composer) but not in osv.dev; no Packagist version in OSV's data uses such forms | PHP's own test expectations (753 of 753, `scripts/check-php-version-compare.mjs`), composer/semver's normalization and comparator tests (`test/composer`), osv.dev's ordering on 60,000 pairs of real Packagist versions (`scripts/differential-composer`) |
| `hex` | SemVer 2.0.0 precedence, as `npm` (Elixir's `Version` also ignores build metadata) | as `npm` |
| `gem` | RubyGems' `Gem::Version` as of RubyGems 3.5: dot-separated numbers and letters, `-` as `.pre.`, letters make a pre-release that sorts before the release, trailing zeros ignored; univers and RubyGems 3.4 differ for zeros inside a pre-release part (`1.a.0.b` = `1.a.b` since 3.5) | a model of RubyGems 3.5's version.rb (`scripts/differential-gem`, 60,000 random pairs) |
| `pypi` | PEP 440: epoch, release (trailing zeros ignored), pre, post, dev, local | packaging (30,000 random versions and pairs), suite |
| `maven` | Maven's ComparableVersion as before Maven 3.9 (the variant univers and the suite use) | suite (977 cases) |
| `nuget` | SemVer with an optional fourth revision, case-insensitive pre-release labels, `1.2` = `1.2.0` | suite |
| `conan` | Conan 2: `main[-pre][+build]`, numeric items as integers, trailing zeros ignored | suite |
| `openssl` | legacy `1.0.2f`-style versions (with `-alpha`/`-beta` pre-releases) before SemVer from 3.0.0 | suite |
| `apk`, `gentoo` | pkgcore's Gentoo comparison (`1.2.3a_rc1-r2`); apk also rejects a leading zero in the first number | suite |
| `deb` | Debian and Ubuntu `[epoch:]upstream[-revision]`, as dpkg compares them (`~` first); validation as `dpkg --validate-version`, except that surrounding blanks and a `-0` epoch (`-0:1`), which dpkg accepts, are rejected | dpkg (`scripts/differential-deb`, thousands of random versions and pairs) |
| `rpm` | `[epoch:]version[-release]` as rpm's rpmvercmp compares them (`~` before, `^` after the end); a missing release compares as an empty one, as in univers (rpm itself puts it below any release; this differs only for releases starting with `~` or made only of separators); a leading `v` is a letter, as in rpm (univers strips it) | rpm's rpmvercmp on all versions up to 4 characters, univers (20,000 random pairs, 3 seeds) |
| `alpm` | Arch Linux `[epoch:]version[-release]` (rpmvercmp-style runs) | suite |
| `intdot` | dot-separated integers, missing parts are 0, any suffix ignored | suite |
| `lexicographic` | UTF-8 bytes | suite |
| `datetime` | RFC 3339 timestamps (uppercase `T` and `Z`), compared as instants | suite |

The suite has no comparison cases for `npm`, `pypi` and `deb`, hence the
comparison with node-semver, packaging and dpkg.

## How it compares

All libraries were run on the 2,721 cases of the official suite
([package-url/vers-spec](https://github.com/package-url/vers-spec), commit
`068bb55`); script:
[`benchmarks/compare.mjs`](https://github.com/Rootweave/vers-ranges-js/blob/main/benchmarks/compare.mjs).
A library scores 0 on test types it does not implement. Measured on
2026-12-21.

| Library | Version | parse | validate | comparison | equality | containment | from_native |
|---|---|---:|---:|---:|---:|---:|---:|
| @rootweave/vers-ranges | 0.4.0 | 18/19 | 17/20 | 1765/1765 | 166/166 | 14/14 | 480/737 |
| @csaf-rs/vers-rs | 0.3.0 | 17/19 | 0/20 | 0/1765 | 0/166 | 4/14 | 411/737 |
| @windlass/vers-js | 0.1.3 | 14/19 | 16/20 | 0/1765 | 0/166 | 0/14 | 0/737 |

`@csaf-rs/vers-rs` is the Rust crate vers-rs compiled to WebAssembly (1.4 MB
unpacked). It parses VERS and checks containment for the semver, npm, deb,
cargo and intdot types and converts native npm and Debian ranges; it has no
version comparison function, so it scores 0 on comparison and equality, and
the validate cases of the suite are all pypi, which it does not support. Its
parse result has no canonical string; the benchmark rebuilds one from its
components.
`@windlass/vers-js` validates syntax only: it has no version ordering, so it
also accepts unsorted ranges such as `vers:npm/>=2.0.0|<1.0.0`, which the
specification requires parsers to reject. `@csaf-rs/vers-like-specifier`
implements CSAF's "vers-like" variant, not VERS, and was not scored. In
Python, [univers](https://github.com/aboutcode-org/univers) is the reference
implementation; it was used to cross-check containment.

The 480 `from_native` cases are 480 of the 491 npm cases; native ranges of
pypi, conan, nuget, openssl, nginx and gem (246 cases) are not converted yet.

## Deviations from the test suite

- **pypi_range_validate #2, #3, #4** (required) expect
  `vers:pypi/>0.0.0|>=0.0.1|...` and a range with `>=0.0.1` twice to be valid.
  Clause 5.4 says contiguous `>`/`>=` constraints are invalid and that
  "Tools shall report an error for duplicated versions"; this package
  follows the clause, consistent with the required parse case that rejects
  `vers:npm/>=2.0.0|<1.0.0`.
- **vers_canonical_parse #10** (required) parses `vers:npm/1.0%252F0`, whose
  version `1.0%2F0` is not a valid npm (SemVer) version. A VERS of a
  registered type is invalid if it breaks the type's rules (clause 5.3.2), so
  this package rejects it.
- **11 of the 491 npm from_native cases** (recommended). Six expected
  outputs are not valid VERS (clause 5.4): the suite joins the intervals of
  each `||` alternative without merging them, as in `2.0.x || 2.1.x` ->
  `vers:npm/>=2.0.0|<2.1.0|>=2.1.0|<2.2.0` (2.1.0 twice); this package returns
  `vers:npm/>=2.0.0|<2.2.0`. Five contradict node-semver, which the npm type
  definition references: `<= 1.0` (node-semver: `<1.1.0-0`, the suite:
  `<=1.0.0`), `<=2.1 >=1.1`, `>= 2.2.x` (node-semver: `>=2.2.0`, the suite adds
  `<2.3.0`), `>= 1.x`, and `2.1 || 2.6` (node-semver: `2.1` is `2.1.x`, the
  suite: exactly `2.1.0`). The ids are listed in `test/spec.test.mjs`.

## Converting npm ranges

`fromNative('npm', range)` follows the grammar and meaning of node-semver
ranges: `||` alternatives, space-separated comparators that must all hold,
`<`, `<=`, `>`, `>=`, `=`, `~`, `~>`, `^`, x-ranges and partial versions
(`1.2.x`, `1.2`, `*`, `''`), hyphen ranges (`1.2 - 2.3.4`), whitespace after
an operator and a leading `v`. Build metadata is dropped, as node-semver
ignores it. The alternatives become intervals, which are merged, so the
result is always a valid VERS in canonical form; two intervals around a
single version become `!=` (`<1.0.0 || >1.0.0` is `vers:npm/!=1.0.0`). A
range that matches no version (`1.1.2 1.2.2`, `<0.0.0-0`) throws.

What VERS cannot express exactly:

- npm excludes a pre-release from a range unless one of the comparators of
  the same alternative has a pre-release on the same `major.minor.patch`
  (`1.5.0-beta` does not satisfy `>=1.0.0 <2.0.0`). VERS orders versions
  only; `vers:npm/>=1.0.0|<2.0.0` contains `1.5.0-beta`. This package
  converts the range as if npm's `includePrerelease` option were set.
- node-semver writes the exclusive upper bound of `^`, `~`, x-ranges and
  partials as `X.Y.Z-0` (`^1.2.3` is `>=1.2.3 <2.0.0-0`), and with
  `includePrerelease` their lower bound and that of hyphen ranges as well.
  This package writes `X.Y.Z` (`vers:npm/>=1.2.3|<2.0.0`), as the VERS test suite and vulnerability
  databases do; the two differ only for pre-releases of `X.Y.Z` itself
  (`2.0.0-rc.1`).
- Numbers above 2^53 - 1, and versions or pre-release identifiers longer
  than node-semver's limits (256 and 250 characters), are accepted; ranges
  longer than 4096 characters are rejected.
- Undocumented spellings that node-semver accepts are rejected: an extra `=`
  before a version (`==2`, `^=3.0.0`, `~=1.1`, the last being `~1.1` to
  node-semver) and a space between `<` and `=` (`< =1.2.3`).

`scripts/differential-npm/native.mjs` compares the conversion with
node-semver on random ranges and versions; ranges that node-semver rejects
are rejected too.

## Converting OSV ranges

`fromOsv(affected)` takes one entry of the `affected` list of an
[OSV](https://ossf.github.io/osv-schema/) record and returns the versions it
marks as affected, as the schema's evaluation algorithm defines them: per
range, the events are sorted by the ecosystem's version ordering;
`introduced` starts an affected interval (`"0"`: from the lowest version),
`fixed` ends it before that version and `last_affected` after it (only an
`introduced` `"0"` is special; elsewhere `"0"` is a version); a range with
`limit` events only covers versions below one of them (`"*"`: no limit). The
ranges and the `versions` list are joined and merged. An entry that marks no
version as affected (`introduced` and `fixed` at the same version, a limit
below every interval, nothing but skipped GIT ranges) throws `VersError`.

| OSV ecosystem | VERS type |
|---|---|
| `npm` | `npm` |
| `crates.io` | `cargo` |
| `Go` | `golang` |
| `RubyGems` | `gem` |
| `Hex` | `hex` |
| `Packagist` | `composer` |
| `PyPI` | `pypi` |
| `Maven`, `Maven:<repository>` | `maven` |
| `NuGet` | `nuget` |
| `ConanCenter` | `conan` |
| `Alpine:v<release>`, and `Wolfi`, `Chainguard`, `MinimOS`, `Alpaquita`, `BellSoft Hardened Containers`, `CleanStart` (whose versions osv.dev orders the same way) | `apk` |
| `Debian`, `Debian:<release>`, `Ubuntu:<release>...` | `deb` |
| `Red Hat:...`, `Rocky Linux`, `AlmaLinux`, `SUSE`, `openSUSE`, `Mageia`, `Azure Linux`, `openEuler` (with any `:<release>`) | `rpm` |

For other ecosystems, pass a supported type: `fromOsv(affected, { type: 'npm' })`
(for the SEMVER ranges of any ecosystem, `type: 'npm'` gives SemVer
ordering). Versions must be valid for
the type, so an OSV entry with an invalid version (`"13.0"` in an npm entry)
throws `VersError`; so does a `versions` list with git tags in place of
versions (`v4.49.0-AyaVision` in a PyPI entry), which happens in real records.
GIT ranges (commit hashes) cannot be expressed as VERS:
they are skipped when the entry has a `versions` list, in which OSV databases
enumerate the versions such a range covers, and throw otherwise unless
`ignoreGit: true` is passed. A version in `versions` that the ranges do not
cover is still affected, as the algorithm says.

For maven, conan and alpm, whose orderings are not transitive (see
[notes](#notes-and-limitations)), an entry whose versions cannot be put in one
consistent order throws; checking this is quadratic in the number of versions
(about 0.1 s for 1,000, 3 s for 8,000). A version tested with `contains()`
that forms such a cycle with the versions of the range (maven `1a1` against
`1` and `1.a`) can still get an answer that differs from evaluating the OSV
events one by one, as it can for any VERS of these types.

`scripts/check-osv/check.mjs` repeats the check against real records:
query results of `https://api.osv.dev/v1/query` saved as
`<ecosystem>_<package>.json` (with `:` and `/` replaced by `_`); usage at the
top of the file.

## Notes and limitations

- A range of only `!=` constraints (`vers:pypi/!=5`) contains every other
  version. Read literally, the containment algorithm of the specification
  would contain nothing, because `!=` only removes versions from the segments
  other constraints define; but the pypi type definition lists native `!=5`
  as `vers:pypi/!=5`, and univers treats a single `!=` as "everything else".
  univers treats several `!=` alone as "nothing"; this package treats one
  and several the same way. A range of equalities (with or without `!=`)
  contains only the listed versions.
- The specification's containment algorithm checks a lone `<` or `>` bound
  only through pairs; this package evaluates the intervals directly, so
  `vers:pypi/<2.0` contains `1.0` (as univers does).
- The maven and conan orderings of the reference implementation are not
  transitive for some unusual versions (maven: `1 < 1.a < 1a1 < 1`; conan:
  `9 < 10 < 1a < 9`, as a number and a non-number compare as strings), and in
  alpm `1.0` equals both `1.0-1` and `1.0-2`, which differ. A range whose
  versions cannot be put in one consistent order is rejected, because it has no
  canonical form. If a version equals several constraints (alpm), any `!=`
  excludes it; otherwise any `=`, `<=` or `>=` among them includes it.
- Maven versions with more than 500 nested parts (each `-` and each switch
  between letters and digits nests one) are rejected rather than compared;
  univers fails at about 1,000.
- pypi versions may have surrounding spaces (`%201.0`), which PEP 440 and
  packaging ignore.
- Only registered types `npm` and `pypi` have type definitions so far; the
  other orderings follow the test suite and univers, the reference
  implementation, and for `deb` and `rpm` the package managers themselves.
- npm ordering is SemVer precedence; npm's rule that a pre-release only
  matches a range whose bounds have the same `[major, minor, patch]` is a
  property of npm ranges, not of VERS, and is not applied.

## Development

```sh
npm ci
npm test
```

Differential tests against reference implementations, with usage at the top
of each file: `scripts/differential_pypi.py` (packaging),
`scripts/differential_containment.py` and `scripts/differential_orderings.py`
with `.mjs` (univers), `scripts/differential-npm/native.mjs` (node-semver),
`scripts/differential-deb/compare.mjs` (dpkg), `scripts/differential-composer`
(osv.dev's Packagist order), `scripts/check-php-version-compare.mjs` (PHP),
`scripts/differential-gem`
(RubyGems), `scripts/differential-golang` (golang.org/x/mod/semver) and `scripts/check-osv/check.mjs`
(real OSV records).

## License

MIT. The vendored test suite is from
[package-url/vers-spec](https://github.com/package-url/vers-spec) (MIT, see
`test/spec/LICENSE`).
