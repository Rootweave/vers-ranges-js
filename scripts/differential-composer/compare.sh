#!/bin/sh
# Compares the composer scheme with osv.dev's Packagist ordering (osv/ecosystems/packagist.py, Apache-2.0,
# downloaded here, not vendored) on the versions of OSV records saved by scripts/check-osv (Packagist_*.json).
# Usage (after npm run build): scripts/differential-composer/compare.sh OSV_RECORDS_DIR
set -eu
DIR=$1
WORK=$(mktemp -d)
curl -sfL -o "$WORK/packagist.py" https://raw.githubusercontent.com/google/osv.dev/master/osv/ecosystems/packagist.py
python3 -I - "$WORK" "$DIR" <<'PY'
import glob, json, random, sys
work, records = sys.argv[1], sys.argv[2]
src = open(f"{work}/packagist.py").read()
namespace = {}
exec("import re\nfrom typing import List\n" + src[src.index("class PackagistVersion"):src.index("class Packagist(")], namespace)
compare = namespace["PackagistVersion"].php_version_compare
versions = set()
for f in glob.glob(f"{records}/Packagist_*.json"):
    for v in json.load(open(f)).get("vulns", []):
        for a in v["affected"]:
            versions.update(a.get("versions", []))
versions = sorted(versions)
random.seed(1)
pairs = [(a, b, compare(a, b)) for a, b in ((random.choice(versions), random.choice(versions)) for _ in range(60000))]
json.dump({"versions": versions, "pairs": pairs}, open(f"{work}/pairs.json", "w"))
PY
node --input-type=module -e "
import { readFileSync } from 'node:fs'
import { compareVersions, getScheme } from '$(pwd)/dist/index.js'
const d = JSON.parse(readFileSync('$WORK/pairs.json', 'utf8'))
const invalid = d.versions.filter((v) => { try { getScheme('composer').validate(v); return false } catch { return true } })
const differ = d.pairs.filter(([a, b, c]) => { try { return compareVersions('composer', a, b) !== Math.sign(c) } catch { return false } })
console.log(d.versions.length + ' versions (' + invalid.length + ' invalid here), ' + d.pairs.length + ' pairs: ' + differ.length + ' differences')
for (const x of differ.slice(0, 10)) console.log('  ', JSON.stringify(x))
if (differ.length) process.exitCode = 1
"
