# Changelog

## 0.4.1 - 2026-12-26

- Maven: the qualifier `release` is an alias of the release version, like
  `ga` and `final` (`5.2.0.RELEASE` equals `5.2.0`), as in Maven 3.9's
  ComparableVersion and osv-scanner.

## 0.4.0 - 2026-12-22

- `fromOsv`: the OSV ecosystems Wolfi, Chainguard, MinimOS, Alpaquita, BellSoft
  Hardened Containers and CleanStart map to `apk`, as osv.dev orders their
  versions like Alpine's (checked on 1,582 real OSV entries).

## 0.3.0 - 2026-12-22

- `composer` (Packagist) version ordering: PHP's `version_compare` as osv.dev
  applies it to Packagist versions; Composer's version syntax for validity.
  OSV `Packagist` entries map to it. Checked against PHP's own test
  expectations, composer/semver's tests and osv.dev's ordering; reviewed
  before release (linear-time parsing, `#` and tail handling as in PHP's C
  code, PHP's trim).

## 0.2.0 - 2026-12-21

- `gem` (RubyGems) version ordering as RubyGems 3.5 and later compare versions;
  OSV `RubyGems` entries map to it.
- `cargo`, `golang` and `hex` (SemVer) types; OSV `crates.io`, `Go` and `Hex`
  entries map to them.
- `rpm` version ordering (rpmvercmp with `~` and `^`), identical to univers on
  random versions; OSV entries of Red Hat, Rocky Linux, AlmaLinux, SUSE,
  openSUSE, Mageia, Azure Linux and openEuler map to it.
- `deb` version ordering (Debian, Ubuntu), identical to dpkg on random
  versions; OSV `Debian` and `Ubuntu` entries map to it.
- `fromOsv(affected)` converts an OSV `affected` entry (SEMVER and ECOSYSTEM
  ranges, `versions`) to VERS following the OSV evaluation algorithm;
  `osvEcosystems()`. Reviewed before release (`"0"` only special for
  `introduced`, limits validated, consistency check for maven/conan/alpm,
  cached conan parsing).
- `fromNative('npm', range)` converts npm (node-semver) ranges to VERS, with
  alternatives merged into canonical form; `nativeTypes()`. Passes 480 of the
  491 npm `from_native` cases of the suite; the 11 others are invalid VERS or
  contradict node-semver (see README). Compared with node-semver on 570,000
  random checks. Reviewed before release: ranges around one excluded version
  (`<1.0.0 || >1.0.0`) give `!=`, build metadata after partial versions is
  ignored, `<0.0.0-0` counts as matching nothing.

## 0.1.0 - 2026-12-21

First release.

- `parse()`, `normalize()`, `isValid()`, `contains()`, `Vers.from()`,
  `compareVersions()`, `supportedTypes()`, `getScheme()`.
- Version orderings for npm, pypi, maven, nuget, conan, openssl, apk, gentoo,
  alpm, intdot, lexicographic and datetime.
- Vendored VERS test suite (package-url/vers-spec `068bb55`): 1980 of the
  1984 cases outside native range conversion pass; 4 documented deviations.
- Reviewed before release: linear-time alpm comparison, bounded Maven nesting,
  rejection of ranges without a consistent order (maven, conan, alpm),
  stricter `normalize()`, and fixes to datetime, apk, nuget and pypi edge cases.
- Not yet implemented: converting native ranges to VERS (`from_native`).
