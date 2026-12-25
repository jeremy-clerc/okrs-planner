package main

import (
	"testing"
	"time"
)

func TestAccountMigration(t *testing.T) {
	db, err := openStore(":memory:", false)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := t.Context()
	const issuer = "https://login.example.org"
	const mapping = `{"Ana":"42"}`
	key := accountID(issuer, "42")
	if key == accountID("https://other.example.org", "42") {
		t.Fatal("issuer missing from account key")
	}
	create := func(name string) Team {
		team, err := createTeam(ctx, db, name, "Ana")
		if err != nil {
			t.Fatal(err)
		}
		team.Ideas = []Idea{{ID: "test", Title: "Test", Preferences: map[string]bool{"Ana": true}}}
		team.Plans = sampleTeam(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)).Plans
		p := team.Plans["2026-Q1"]
		p.Rankings = Rankings{"Ana": {"o1", "o2"}, "Bob": {"o2"}}
		p.Objectives[0].Estimates = map[string]float64{"Ana": 6}
		p.Dependencies[0].Estimates = map[string]float64{"Ana": 3}
		team.Plans["2026-Q1"] = p
		if err = saveTeam(ctx, db, &team); err != nil {
			t.Fatal(err)
		}
		return team
	}
	first, second := create("A"), create("B")
	second.Plans["2026-Q1"].Dependencies[0].Estimates[key] = 4
	if err = saveTeam(ctx, db, &second); err != nil {
		t.Fatal(err)
	}
	for _, raw := range []string{mapping, `{"Ana":"42","Bob":"42"}`, `{"Ana":""}`, `null`} {
		if migrateUsers(db, issuer, raw) == nil {
			t.Error("expected conflict or invalid mapping")
		}
	}
	check, err := loadTeam(ctx, db, first.ID)
	if err != nil || check.Revision != first.Revision {
		t.Fatal("failed migration not rolled back", err)
	}
	delete(second.Plans["2026-Q1"].Dependencies[0].Estimates, key)
	if err = saveTeam(ctx, db, &second); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err = migrateUsers(db, issuer, mapping); err != nil {
			t.Fatal(err)
		}
		changed, err := loadTeam(ctx, db, first.ID)
		if err != nil || changed.Revision != first.Revision+1 {
			t.Fatal("migration should only write once", err)
		}
		if !changed.Ideas[0].Preferences[key] || changed.Ideas[0].Preferences["Ana"] {
			t.Fatal("idea preference not migrated")
		}
		p := changed.Plans["2026-Q1"]
		if len(p.Rankings[key]) != 2 || len(p.Rankings["Bob"]) != 1 || p.Rankings["Ana"] != nil || p.Objectives[0].Estimates[key] != 6 || p.Dependencies[0].Estimates[key] != 3 || p.Names[key] != "Ana" {
			t.Fatal("wrong ownership after migration", p)
		}
	}
}
