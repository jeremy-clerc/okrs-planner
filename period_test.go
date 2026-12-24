package main

import (
	"testing"
	"time"
)

func TestCalendarPeriods(t *testing.T) {
	for _, tc := range []struct {
		now, start, end string
		sprints         float64
	}{
		{"2026-03-31", "2026-01-01", "2026-03-31", 6},
		{"2028-02-29", "2028-01-01", "2028-03-31", 6.5},
		{"2026-04-01", "2026-04-01", "2026-06-30", 6.5},
		{"2026-08-21", "2026-07-01", "2026-09-30", 6.5},
		{"2026-12-31", "2026-10-01", "2026-12-31", 6.5},
	} {
		now, _ := time.Parse(time.DateOnly, tc.now)
		period := calendarPeriod(now)
		days, err := period.days()
		if err != nil || period.Start != tc.start || period.End != tc.end || automaticSprints(days) != tc.sprints {
			t.Fatal(tc, period, days, err)
		}
	}
}

func TestScheduleValidation(t *testing.T) {
	p := Plan{Sprints: 6.57}
	if _, err := p.validatedWeeks(); err != nil {
		t.Fatal("legacy plan", err)
	}
	p.Period = &Period{Start: "2026-04-01", End: "2026-07-01"}
	if _, err := p.validatedWeeks(); err == nil {
		t.Fatal("stale automatic duration accepted")
	}
	p.Sprints = 6.5
	if _, err := p.validatedWeeks(); err != nil {
		t.Fatal(err)
	}
	p.Period.Manual = true
	p.Sprints = 6.57
	if weeks, err := p.validatedWeeks(); err != nil || weeks != 13.14 {
		t.Fatal(weeks, err)
	}
	for _, end := range []string{"2026-03-31", "2026-04-31", "2030-01-01", ""} {
		p.Period.End = end
		if _, err := p.validatedWeeks(); err == nil {
			t.Fatal("invalid end", end)
		}
	}
}

func TestLoadRecalculatesOnlyAutomaticPlans(t *testing.T) {
	db, err := openStore(":memory:", false)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	team, err := createTeam(t.Context(), db, "Platform", "Ana")
	if err != nil {
		t.Fatal(err)
	}
	p := sampleTeam(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)).Plans["2026-Q1"]
	p.Sprints = 90.0 / 14
	p.Members[0].Holidays = 12.5
	team.Plans["2026-Q1"] = p
	team.Plans["2026-Q2"] = Plan{Period: &Period{Start: "2026-04-01", End: "2026-06-30", Manual: true}, Sprints: 6.37}
	team.Plans["2026-Q3"] = Plan{Sprints: 6.25}
	if err := saveTeam(t.Context(), db, &team); err != nil {
		t.Fatal(err)
	}
	saved, err := loadTeam(t.Context(), db, team.ID)
	if err != nil {
		t.Fatal(err)
	}
	auto := saved.Plans["2026-Q1"]
	if auto.Sprints != 6 || auto.Members[0].Holidays != 12.5 || auto.validate() != nil {
		t.Fatal("automatic plan must remain editable", auto)
	}
	if saved.Plans["2026-Q2"].Sprints != 6.37 || saved.Plans["2026-Q3"].Sprints != 6.25 {
		t.Fatal("manual or undated plan changed")
	}
}
