package main

import (
	"net/http"
	"slices"
	"testing"
)

func testRankings(t *testing.T, h http.Handler, path string, alice, bob *http.Cookie) {
	t.Helper()
	original := decodeTeam(t, call(t, h, nil, "GET", path, nil, 200))
	vote := func(cookie *http.Cookie, ids []string, status int) Team {
		t.Helper()
		w := call(t, h, cookie, "PATCH", path, map[string]any{"revision": original.Revision, "quarter": "2026-Q1", "ranking": ids}, status)
		if status == 200 {
			return decodeTeam(t, w)
		}
		return Team{}
	}
	vote(nil, []string{"o1"}, 401)
	vote(alice, []string{"o1", "o1"}, 400)
	vote(alice, []string{"d1"}, 400)
	vote(alice, []string{"nonexistent"}, 400)
	vote(alice, []string{"o3", "o2", "o1"}, 200)
	team := vote(bob, []string{"o2", "o1"}, 200)
	p := team.Plans["2026-Q1"]
	if len(p.Rankings) != 2 || len(team.Plans["2026-Q2"].Rankings) != 0 || p.Objectives[0].ID != "o1" {
		t.Fatal("ballots must merge without changing priority or other quarters")
	}
	// A proposed order based on a stale team revision cannot be applied.
	patch := map[string]any{"revision": original.Revision, "quarter": "2026-Q1", "plan": p}
	call(t, h, bob, "PATCH", path, patch, 409)
	// Reorder manually, remove o2 and attempt to replace other voters' choices.
	p.Objectives[0], p.Objectives[2] = p.Objectives[2], p.Objectives[0]
	p.Objectives = slices.Delete(p.Objectives, 1, 2)
	p.Rankings = Rankings{"Mallory": {"o3"}}
	p.Blocks = []TimeBlock{{"Operations", "people", .75}, {"Research", "percent", 5.5}, {"Training", "sprints", 2}}
	patch["revision"] = team.Revision
	patch["plan"] = p
	team = decodeTeam(t, call(t, h, bob, "PATCH", path, patch, 200))
	p = team.Plans["2026-Q1"]
	if len(p.Rankings) != 2 || !slices.Equal(p.Rankings["Alice"], []string{"o3", "o1"}) || !slices.Equal(p.Rankings["Böb"], []string{"o1"}) {
		t.Fatal(p.Rankings)
	}
	vote(alice, []string{"o1"}, 200)
	updated := vote(bob, []string{}, 200).Plans["2026-Q1"]
	if updated.Objectives[0].ID != "o3" || len(updated.Rankings) != 1 || !slices.Equal(updated.Rankings["Alice"], []string{"o1"}) || !slices.Equal(updated.Blocks, p.Blocks) {
		t.Fatal(updated)
	}
}
