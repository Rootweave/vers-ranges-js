"""Compare PyPI (PEP 440) ordering and validity of this package with packaging.version.

Usage (after npm run build): uv run --no-project --with packaging python -I scripts/differential_pypi.py 20000
"""

import functools
import json
import random
import subprocess
import sys

from packaging.version import InvalidVersion, Version

NODE = r"""
import { readFileSync } from 'node:fs'
import { compareVersions, VersError } from './dist/index.js'
const { versions, pairs } = JSON.parse(readFileSync(0, 'utf8'))
const valid = versions.map((v) => { try { compareVersions('pypi', v, v); return true } catch (e) { if (!(e instanceof VersError)) throw e; return false } })
const order = pairs.map(([a, b]) => compareVersions('pypi', a, b))
process.stdout.write(JSON.stringify({ valid, order }))
"""


def random_version(rng):
    parts = []
    if rng.random() < 0.1:
        parts.append(f"{rng.randint(0, 3)}!")
    parts.append(".".join(str(rng.choice([0, 0, 1, 2, 10, 99999999999999999999])) for _ in range(rng.randint(1, 4))))
    if rng.random() < 0.4:
        parts.append(rng.choice(["a", "b", "rc", "alpha", "beta", "c", "pre", "preview", ".a", "-rc", "_b"]) + rng.choice(["", "0", "1", "12"]))
    if rng.random() < 0.3:
        parts.append(rng.choice([".post", "post", "-", "-r", ".rev", "_post"]) + rng.choice(["", "1", "3"]))
    if rng.random() < 0.3:
        parts.append(rng.choice([".dev", "dev", "-dev", "_dev"]) + rng.choice(["", "0", "5"]))
    if rng.random() < 0.2:
        parts.append("+" + rng.choice(["local", "1", "abc.5", "2.a", "ubuntu-1", "A.B"]))
    text = "".join(parts)
    if rng.random() < 0.1:
        text = "v" + text
    if rng.random() < 0.05:
        text = text.upper()
    if rng.random() < 0.05:
        text += rng.choice(["..", "+", "-", "x", "1..2"])
    return text


def main():
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 10000
    rng = random.Random(440)
    versions = [random_version(rng) for _ in range(count)]

    def is_valid(v):
        try:
            Version(v)
            return True
        except InvalidVersion:
            return False

    valid_versions = [v for v in versions if is_valid(v)]
    pairs = [(rng.choice(valid_versions), rng.choice(valid_versions)) for _ in range(count)]
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", NODE], input=json.dumps({"versions": versions, "pairs": pairs}), capture_output=True, text=True, check=True).stdout)
    bad_valid = [v for v, ok in zip(versions, out["valid"]) if ok != is_valid(v)]
    sign = lambda x: (x > 0) - (x < 0)
    bad_order = [(a, b, o) for (a, b), o in zip(pairs, out["order"]) if sign(o) != sign((Version(a) > Version(b)) - (Version(a) < Version(b)))]
    print(f"{len(versions)} versions ({len(valid_versions)} valid): {len(bad_valid)} validity mismatches {bad_valid[:5]}")
    print(f"{len(pairs)} pairs: {len(bad_order)} ordering mismatches {bad_order[:5]}")
    sys.exit(1 if bad_valid or bad_order else 0)


main()
