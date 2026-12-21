// Generates random Go module versions and golang.org/x/mod/semver results for scripts/differential-golang/compare.mjs.
// Usage (after npm run build): (cd scripts/differential-golang && go run . > /tmp/go.json) && node scripts/differential-golang/compare.mjs /tmp/go.json

package main

import (
	"encoding/json"
	"math/rand"
	"os"
	"strings"

	"golang.org/x/mod/semver"
)

func main() {
	r := rand.New(rand.NewSource(7))
	tok := []string{"0", "1", "2", "10", "01", ".", "-", "+", "a", "b", "A", "rc", "pre", "0.", "20210101000000", "-abcdef123456", "incompatible", "x-y", "999999999999999999999"}
	set := map[string]bool{}
	for len(set) < 6000 {
		core := []string{"0", "1", "2", "10", "01", "18446744073709551616"}
		v := "v" + core[r.Intn(len(core))] + "." + core[r.Intn(len(core))] + "." + core[r.Intn(len(core))]
		if r.Intn(4) == 0 {
			v = "v" + core[r.Intn(len(core))] + "." + core[r.Intn(len(core))]
		}
		if r.Intn(10) == 0 {
			v = "v" + core[r.Intn(len(core))]
		}
		n := r.Intn(5)
		var b strings.Builder
		for i := 0; i < n; i++ {
			b.WriteString(tok[r.Intn(len(tok))])
		}
		set[v+b.String()] = true
	}
	var vs []string
	valid := map[string]bool{}
	canon := map[string]string{}
	for v := range set {
		vs = append(vs, v)
		valid[v] = semver.IsValid(v)
		canon[v] = semver.Canonical(v)
	}
	var good []string
	for _, v := range vs {
		if valid[v] {
			good = append(good, v)
		}
	}
	type P struct {
		A, B string
		C    int
	}
	var ps []P
	for i := 0; i < 40000; i++ {
		a, b := good[r.Intn(len(good))], good[r.Intn(len(good))]
		ps = append(ps, P{a, b, semver.Compare(a, b)})
	}
	json.NewEncoder(os.Stdout).Encode(map[string]any{"valid": valid, "canon": canon, "pairs": ps})
}
