package main

import (
	"database/sql"
	"net/http"
	"path/filepath"
	"testing"
)

func testIdeas(t *testing.T, h http.Handler, alice, bob *http.Cookie) {
	t.Helper()
	team := decodeTeam(t, call(t, h, alice, "POST", "/api/teams", map[string]string{"name": "Ideation"}, 201))
	path := "/api/teams/" + team.ID
	read := func() Team { return decodeTeam(t, call(t, h, alice, "GET", path, nil, 200)) }
	change := func(who *http.Cookie, rev int64, edit any, status int) Team {
		t.Helper()
		response := call(t, h, who, "PATCH", path, map[string]any{"revision": rev, "idea": edit}, status)
		if status != 200 {
			return Team{}
		}
		return decodeTeam(t, response)
	}
	create := IdeaEdit{Action: "create", Title: "Reduce onboarding time", Description: "Line one\nLine two", Jira: "https://example.org/TEAM-1"}
	change(nil, team.Revision, create, 401)
	change(alice, team.Revision, IdeaEdit{Action: "create", Title: " "}, 400)
	change(alice, team.Revision, IdeaEdit{Action: "create", Title: "Test", Jira: "file:///etc"}, 400)
	added := change(alice, team.Revision, create, 200)
	id := added.Ideas[0].ID
	prefer := IdeaEdit{Action: "prefer", ID: id}
	change(alice, added.Revision, prefer, 200)
	change(bob, added.Revision, prefer, 200)
	both := change(bob, added.Revision, prefer, 200)
	if len(both.Ideas[0].Preferences) != 2 || len(both.Plans) != 0 {
		t.Fatal("duplicate or lost votes, or an unexpected plan", both)
	}
	change(alice, both.Revision, map[string]any{"action": "edit", "id": id, "preferences": map[string]bool{"Mallory": true}}, 400)
	changed := change(bob, added.Revision, IdeaEdit{Action: "unprefer", ID: id}, 200)
	create.Action = "edit"
	create.ID = id
	create.Title = "Simplify setup"
	updated := change(bob, changed.Revision, create, 200)
	if prefs := updated.Ideas[0].Preferences; len(prefs) != 1 || !prefs["Alice"] {
		t.Fatal("preference ownership", prefs)
	}
	quarter := "2027-Q1"
	p := Plan{Sprints: 6, Members: []Member{}, Dependencies: []Dependency{}, Objectives: []Objective{}}
	promote := map[string]any{"quarter": quarter, "plan": p, "revision": updated.Revision, "promoteIdeas": []string{id}}
	call(t, h, bob, "PATCH", path, promote, 400)
	if len(read().Ideas) != 1 {
		t.Fatal("lost idea on invalid promotion")
	}
	p.Objectives = []Objective{{ID: id, Title: create.Title, Description: create.Description, Jira: create.Jira, Icon: "target", Sizing: sized(2.5)}}
	promote["plan"] = p
	more := change(bob, updated.Revision, IdeaEdit{Action: "create", Title: "Another idea"}, 200)
	call(t, h, alice, "PATCH", path, promote, 409)
	promote["revision"] = more.Revision
	promote["promoteIdeas"] = []string{id, more.Ideas[1].ID}
	call(t, h, alice, "PATCH", path, promote, 400)
	if len(read().Ideas) != 2 {
		t.Fatal("partially moved a batch")
	}
	promote["promoteIdeas"] = []string{id}
	call(t, h, alice, "PATCH", path, promote, 200)
	saved := read()
	if len(saved.Ideas) != 1 || saved.Ideas[0].Title != "Another idea" || len(saved.Plans) != 1 || len(saved.Plans[quarter].Objectives) != 1 {
		t.Fatal("promotion", saved)
	}
	o := saved.Plans[quarter].Objectives[0]
	if o.ID != id || o.Description != create.Description || o.Jira != create.Jira || o.Estimates["Alice"] != 2.5 || len(saved.Plans[quarter].Rankings) != 0 {
		t.Fatal("unexpected objective", o)
	}
	change(bob, more.Revision, prefer, 409)
	call(t, h, alice, "PATCH", path, promote, 409)
	end := change(alice, saved.Revision, IdeaEdit{Action: "remove", ID: saved.Ideas[0].ID}, 200)
	if len(end.Ideas) != 0 || len(end.Plans[quarter].Objectives) != 1 {
		t.Fatal("removal changed the plan", end)
	}

	// Mixed batches must not manufacture a zero vote for the person moving an idea.
	first := change(alice, end.Revision, IdeaEdit{Action: "create", Title: "Decide later"}, 200)
	batch := change(alice, first.Revision, IdeaEdit{Action: "create", Title: "Scoped work"}, 200)
	pending, scoped := batch.Ideas[0], batch.Ideas[1]
	plan := batch.Plans[quarter]
	plan.Objectives = append(plan.Objectives,
		Objective{ID: pending.ID, Title: pending.Title, Icon: "target"},
		Objective{ID: scoped.ID, Title: scoped.Title, Icon: "target", Sizing: sized(3.2)})
	move := map[string]any{"quarter": quarter, "plan": plan, "revision": batch.Revision, "promoteIdeas": []string{pending.ID, scoped.ID}}
	call(t, h, alice, "PATCH", path, move, 200)
	after := read()
	items := after.Plans[quarter].Objectives
	if len(after.Ideas) != 0 || len(items) != 3 || items[1].Size != nil || len(items[1].Estimates) != 0 || items[1].Override != nil ||
		items[2].Size == nil || *items[2].Size != 3 || items[2].Estimates["Alice"] != 3.2 {
		t.Fatal("mixed batch", after)
	}
	// A normal whole-plan edit keeps the objective unsized until someone votes.
	items[1].Title = "Ready to estimate"
	edit := map[string]any{"quarter": quarter, "plan": after.Plans[quarter], "revision": after.Revision}
	call(t, h, alice, "PATCH", path, edit, 200)
	if read().Plans[quarter].Objectives[1].Size != nil {
		t.Fatal("edit assigned a size")
	}
	vote := map[string]any{"quarter": quarter, "sizing": map[string]any{"id": pending.ID, "estimate": 0}}
	call(t, h, bob, "PATCH", path, vote, 400)
	vote["sizing"] = map[string]any{"id": pending.ID, "estimate": 2.25}
	call(t, h, bob, "PATCH", path, vote, 200)
	later := read().Plans[quarter].Objectives[1]
	if later.Size == nil || *later.Size != 2.5 || len(later.Estimates) != 1 || later.Estimates["Böb"] != 2.25 {
		t.Fatal("first estimate after promotion", later)
	}

}

func TestIdeasUpgradeSQLite(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.db")
	old, err := sql.Open("sqlite3", path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = old.Exec(`CREATE TABLE teams (id TEXT PRIMARY KEY, name TEXT NOT NULL, revision BIGINT NOT NULL, updated_by TEXT NOT NULL, plans TEXT NOT NULL);
    INSERT INTO teams VALUES ('old','Team',4,'Ana','{"2026-Q1":{"sprints":6,"members":[],"objectives":[],"dependencies":[]}}')`)
	old.Close()
	if err != nil {
		t.Fatal(err)
	}
	db, err := openStore(path, false)
	if err != nil {
		t.Fatal(err)
	}
	team, err := loadTeam(t.Context(), db, "old")
	if err != nil || team.Revision != 4 || len(team.Ideas) > 0 || team.Plans["2026-Q1"].Sprints != 6 {
		t.Fatal(team, err)
	}
	team.Ideas = []Idea{{ID: "test", Title: "Test", Preferences: map[string]bool{"Ana": true}}}
	if err := saveTeam(t.Context(), db, &team); err != nil {
		t.Fatal(err)
	}
	db.Close()
	db, err = openStore(path, false)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	team, err = loadTeam(t.Context(), db, "old")
	if err != nil || len(team.Ideas) != 1 || !team.Ideas[0].Preferences["Ana"] || team.Plans["2026-Q1"].Sprints != 6 {
		t.Fatal(team, err)
	}
}
