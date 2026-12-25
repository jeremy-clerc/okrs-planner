package main

import (
	"net/http"
	"testing"
)

func TestSizingRounding(t *testing.T) {
	for _, tc := range []struct{ a, b, want float64 }{
		{2, 2.49, 2}, {2, 2.5, 2.5}, {3, 4.5, 4}, {1.15, 1.35, 1.5},
		{0.01, 0.12, 0.5}, {3.51, 3.8, 3.5},
	} {
		var s Sizing
		if err := s.apply(SizingEdit{Estimate: &tc.a}, "A"); err != nil {
			t.Fatal(err)
		}
		if err := s.apply(SizingEdit{Estimate: &tc.b}, "B"); err != nil {
			t.Fatal(err)
		}
		if s.Size == nil || *s.Size != tc.want {
			t.Errorf("%v and %v gave %v, want %v", tc.a, tc.b, s, tc.want)
		}
	}
}

func testEstimates(t *testing.T, h http.Handler, path string, team Team, alice, bob *http.Cookie) {
	t.Helper()
	change := func(cookie *http.Cookie, revision int64, edit map[string]any, status int) Team {
		t.Helper()
		w := call(t, h, cookie, "PATCH", path, map[string]any{"revision": revision, "quarter": "2026-Q1", "sizing": edit}, status)
		if status != 200 {
			return Team{}
		}
		return decodeTeam(t, w)
	}
	objective := func(team Team) Sizing { return team.Plans["2026-Q1"].Objectives[0].Sizing }
	revision := team.Revision
	change(nil, revision, map[string]any{"id": "o1", "estimate": 3}, 401)
	change(alice, revision, map[string]any{"id": "o1", "estimate": -1}, 400)
	change(bob, revision, map[string]any{"id": "o1", "override": 0}, 400)
	change(alice, revision, map[string]any{"id": "o1", "estimate": 3}, 200)
	// A second estimator can submit from the same revision.
	team = change(bob, revision, map[string]any{"id": "o1", "estimate": 4.5}, 200)
	s := objective(team)
	if s.Size == nil || *s.Size != 4 || len(s.Estimates) != 2 || s.Estimates["Alice"] != 3 || s.Estimates["Böb"] != 4.5 {
		t.Fatal(s)
	}
	change(alice, revision, map[string]any{"id": "o1", "override": 10}, 409)
	team = change(alice, team.Revision, map[string]any{"id": "o1", "override": 2.75}, 200)
	team = change(bob, revision, map[string]any{"id": "o1", "estimate": 7}, 200)
	if s = objective(team); s.Size == nil || *s.Size != 2.75 || len(s.Estimates) != 2 || s.Estimates["Böb"] != 7 {
		t.Fatal(s)
	}
	// A full plan edit must not tamper with estimates or the effective size.
	p := team.Plans["2026-Q1"]
	p.Objectives[0].Sizing = sized(100)
	p.Objectives[0].Estimates = map[string]float64{"Other": 200}
	team = decodeTeam(t, call(t, h, alice, "PATCH", path, map[string]any{"revision": team.Revision, "quarter": "2026-Q1", "plan": p}, 200))
	if s = objective(team); s.Size == nil || *s.Size != 2.75 || s.Estimates["Böb"] != 7 || len(s.Estimates) != 2 {
		t.Fatal(s)
	}
	team = change(bob, team.Revision, map[string]any{"id": "o1", "clearOverride": true}, 200)
	if s = objective(team); s.Size == nil || *s.Size != 5 || s.Override != nil {
		t.Fatal(s)
	}
	if size := team.Plans["2026-Q2"].Objectives[0].Size; size == nil || *size != 6 {
		t.Fatal("unrelated quarter changed")
	}
	team = change(alice, team.Revision, map[string]any{"id": "d1", "estimate": 4.5}, 200)
	if size := team.Plans["2026-Q1"].Dependencies[0].Size; size == nil || *size != 4 {
		t.Fatal("expected dependency average to round up")
	}
}
