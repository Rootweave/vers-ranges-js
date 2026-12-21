"""Compare VERS containment of this package with univers on random valid PyPI ranges.

Usage (after npm run build): uv run --no-project --with univers python -I scripts/differential_containment.py 5000
"""

import json
import random
import subprocess
import sys

from univers.version_range import VersionRange
from univers.versions import PypiVersion

NODE = r"""
import { readFileSync } from 'node:fs'
import { contains, normalize, VersError } from './dist/index.js'
const cases = JSON.parse(readFileSync(0, 'utf8'))
process.stdout.write(JSON.stringify(cases.map(([vers, version]) => {
  try { return contains(normalize(vers), version) } catch (e) { if (!(e instanceof VersError)) throw e; return 'ERR' }
})))
"""


def random_range(rng):
    versions = sorted({f"{rng.randint(0, 5)}.{rng.randint(0, 5)}" for _ in range(rng.randint(1, 6))}, key=PypiVersion)
    # Build a valid sequence: alternate bounds, with equalities and exclusions sprinkled in.
    constraints, expect_lower = [], rng.random() < 0.5
    for v in versions:
        kind = rng.random()
        if kind < 0.2:
            constraints.append("!=" + v)
        elif kind < 0.35 and not expect_lower:
            constraints.append(v)
        else:
            constraints.append((rng.choice(["<", "<="]) if expect_lower else rng.choice([">", ">="])) + v)
            expect_lower = not expect_lower
    return "vers:pypi/" + "|".join(constraints)


def main():
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
    rng = random.Random(436)
    cases = []
    for _ in range(count):
        vers = random_range(rng)
        for _ in range(5):
            cases.append((vers, f"{rng.randint(0, 6)}.{rng.randint(0, 6)}"))
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", NODE], input=json.dumps(cases), capture_output=True, text=True, check=True).stdout)
    mismatches = errors = only_exclusions = 0
    for (vers, version), ours in zip(cases, out):
        if ours == "ERR":
            errors += 1
            continue
        try:
            theirs = PypiVersion(version) in VersionRange.from_string(vers)
        except Exception as exc:  # noqa: BLE001
            theirs = f"univers error {exc!r}"[:60]
        if ours != theirs:
            # univers treats a single '!=' as "everything else" but several '!=' alone as
            # "nothing" (its literal algorithm); this package treats both as "everything else".
            if all(c.startswith("!=") for c in vers.split("/", 1)[1].split("|")) and vers.count("!=") > 1:
                only_exclusions += 1
                continue
            mismatches += 1
            if mismatches <= 8:
                print(f"{vers} contains {version}: ours {ours}, univers {theirs}")
    print(f"{len(cases)} checks, {errors} invalid ranges (ours), {only_exclusions} known differences "
          f"(several '!=' only), {mismatches} other mismatches")
    sys.exit(1 if mismatches else 0)


main()
