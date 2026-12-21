# A model of Gem::Version in RubyGems >= 3.5 (lib/rubygems/version.rb: correct?, canonical_segments, <=>),
# written from the Ruby source, for comparison with the gem scheme without a Ruby installation.
# Usage (after npm run build):
#   uv run --no-project --with univers python -I scripts/differential-gem/model.py SEED OUT.json
#   node scripts/differential-gem/compare.mjs OUT.json
# The JSON also holds univers' result, which follows RubyGems <= 3.4 and differs for zeros inside a
# pre-release part (1.a.0.b = 1.a.b since RubyGems 3.5).
import re, json, random, sys
PAT = re.compile(r'\A[ \t\n\v\f\r]*([0-9]+(?:\.[0-9a-zA-Z]+)*(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?)?[ \t\n\v\f\r]*\Z')
def correct(v): return PAT.match(v) is not None
def canon(v):
    if re.fullmatch(r'[ \t\n\v\f\r]*', v): v = '0'
    v = v.strip(' \t\n\v\f\r\0').replace('-', '.pre.')
    c = re.sub(r'(?<=[a-zA-Z.])[.0]+\Z', '', v, count=1)
    if re.search(r'[a-zA-Z]', v):
        c = re.sub(r'(?:(?<=\.)|(?<![\s\S]))[0.]+(?=[a-zA-Z])', '', c, count=1)
    return [int(s) if s[0].isdigit() else s for s in re.findall(r'\d+|[a-z]+', c, re.I)]
def cmp(a, b):
    if a == b: return 0
    L, R = canon(a), canon(b)
    if L == R: return 0
    lim = min(len(L), len(R)); i = 0
    while i < lim:
        l, r = L[i], R[i]; i += 1
        if l == r: continue
        if isinstance(l, str) and isinstance(r, int): return -1
        if isinstance(l, int) and isinstance(r, str): return 1
        return -1 if l < r else 1
    if len(L) <= i:
        for r in R[i:]:
            if isinstance(r, str): return 1
            if r != 0: return -1
    else:
        for l in L[i:]:
            if isinstance(l, str): return -1
            if l != 0: return 1
    return 0
if __name__ == '__main__':
    from univers.gem import GemVersion as G
    random.seed(int(sys.argv[1]))
    TOK = ['1','0','2','10','01','00','.','-','a','b','Z','pre','rc','beta','x','.0','.a','0a','.0.']
    vs = list({''.join(random.choice(TOK) for _ in range(random.randint(1,7))) for _ in range(5000)})
    good = [v for v in vs if correct(v)]
    def ucmp(a,b):
        A,B=G(a),G(b)
        return 0 if A==B else (-1 if A<B else 1)
    pairs = []
    for _ in range(30000):
        a, b = random.choice(good), random.choice(good)
        pairs.append([a, b, cmp(a, b), ucmp(a,b)])
    json.dump({'valid': {v: correct(v) for v in vs}, 'pairs': pairs}, open(sys.argv[2], 'w'))
