"""Generates random versions and univers comparisons for the orderings univers implements faithfully.

Usage (after npm run build):
  uv run --no-project --with univers python -I scripts/differential_orderings.py SEED OUT.json maven nuget conan gentoo apk alpm
  node scripts/differential_orderings.mjs OUT.json
openssl, intdot and datetime differ from univers on purpose (see README) and are covered by the suite.
"""
import json, random, re, sys
from univers import versions as V
random.seed(int(sys.argv[1]))
CLS = {'maven': V.MavenVersion, 'nuget': V.NugetVersion, 'conan': V.ConanVersion, 'gentoo': V.GentooVersion,
       'apk': V.AlpineLinuxVersion, 'alpm': V.ArchLinuxVersion, 'openssl': V.OpensslVersion, 'intdot': V.IntdotVersion,
       'datetime': V.DatetimeVersion, 'lexicographic': V.LexicographicVersion, 'rpm': V.RpmVersion, 'gem': V.RubygemsVersion}
TOK = {
 'maven': ['1','2','0','10','.','-','a','b','m','alpha','beta','rc','cr','snapshot','sp','ga','final','x','foo','00','1.0','-1'],
 'nuget': ['1','0','2','10','01','.','-','+','beta','RC','alpha','a','B','x-y','.1','.0'],
 'conan': ['1','0','2','10','01','9','.','-','+','a','b','1a','pre','rc','x', '_1'],
 'gentoo': ['1','0','2','10','01','00','.','a','z','_alpha','_beta','_pre','_p','_rc','-r','-r1','1'],
 'apk': ['1','0','2','10','01','.','a','_alpha','_beta','_pre','_p','_rc','-r1','-r2'],
 'alpm': ['1','0','2','10','01','.','-','+','_','~',':','a','b','alpha','..','1:','2:'],
 'gem': ['1','0','2','10','01','00','.','-','a','b','Z','pre','rc','beta','x','.0','.a'],
 'rpm': ['1','0','2','10','01','00','.','_','+','~','^','-','a','b','Z','rc','git','el9','el8_9','1:','0:'],
 'openssl': ['0.9.8','1.0.1','1.0.2','1.1.1','1.0.10','3.0.0','3.1.0','3.0.10','a','b','z','zh','-beta1','-alpha2','-pre1','-rc.1','+b','.1','1','-'],
 'intdot': ['1','0','2','10','01','.','a','-','x'],
}
def gen(t):
    if t == 'datetime':
        y = random.choice(['2000','1999','0050','0001','9999','2020'])
        mo = random.choice(['01','02','12','13','00']); d = random.choice(['01','28','29','30','31'])
        h = random.choice(['00','23','24','12']); mi = random.choice(['00','59','60']); s = random.choice(['00','59','60'])
        f = random.choice(['','.5','.50','.0000001','.123456789'])
        z = random.choice(['Z','+00:00','-00:00','+01:00','-05:30','+23:59','+24:00','+99:99'])
        return f'{y}-{mo}-{d}T{h}:{mi}:{s}{f}{z}'
    n = random.randint(1, 6)
    return ''.join(random.choice(TOK[t]) for _ in range(n))
# univers accepts almost any RPM string; compare only strings of the RPM grammar this package accepts.
RPM_GRAMMAR = re.compile(r'^(?:[0-9]+:)?[A-Za-z0-9._+~^]+(?:-[A-Za-z0-9._+~^]+)?$')
def valid(t, s):
    if t == 'rpm' and not RPM_GRAMMAR.match(s):
        return False
    try:
        if not CLS[t].is_valid(s): return False
        CLS[t](s); return True
    except Exception: return False
def ucmp(t, a, b):
    A, B = CLS[t](a), CLS[t](b)
    try:
        if A == B: return 0
        return -1 if A < B else 1
    except Exception as e:
        return 'ERR:' + type(e).__name__
out = []
for t in sys.argv[3:]:
    vs = list({gen(t) for _ in range(3000)})
    vals = {v: valid(t, v) for v in vs}
    out.append({'type': t, 'valid': vals})
    good = [v for v in vs if vals[v]]
    pairs = []
    for _ in range(20000):
        if len(good) < 2: break
        a, b = random.choice(good), random.choice(good)
        pairs.append([a, b, ucmp(t, a, b)])
    out[-1]['pairs'] = pairs
with open(sys.argv[2], 'w') as f:
    json.dump(out, f)
