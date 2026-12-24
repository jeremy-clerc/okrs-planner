package main

import (
	"testing"
	"time"
)

func TestCalendarPeriods(t *testing.T) {
	for _, tc := range []struct {
		now, start, end string
		days            int
	}{
		{"2026-03-31", "2026-01-01", "2026-03-31", 90},
		{"2028-02-29", "2028-01-01", "2028-03-31", 91},
		{"2026-04-01", "2026-04-01", "2026-06-30", 91},
		{"2026-08-21", "2026-07-01", "2026-09-30", 92},
		{"2026-12-31", "2026-10-01", "2026-12-31", 92},
	} {
		now, _ := time.Parse(time.DateOnly, tc.now)
		period := calendarPeriod(now)
		value, err := period.duration()
		if err != nil || period.Start != tc.start || period.End != tc.end || value != float64(tc.days)/14 {
			t.Fatal(tc, period, value, err)
		}
	}
}

func TestScheduleValidation(t *testing.T) {
	p := Plan{Sprints: 6.5}
	if err := p.validateLength(); err != nil {
		t.Fatal("legacy plan", err)
	}
	p.Period = &Period{Start: "2026-04-01", End: "2026-06-30"}
	if err := p.validateLength(); err != nil {
		t.Fatal(err)
	}
	p.Sprints = 6
	if p.validateLength() == nil {
		t.Fatal("stale automatic duration accepted")
	}
	p.Period.Manual = true
	if err := p.validateLength(); err != nil {
		t.Fatal(err)
	}
	for _, end := range []string{"2026-03-31", "2026-04-31", "2030-01-01", ""} {
		p.Period.End = end
		if p.validateLength() == nil {
			t.Fatal("invalid end", end)
		}
	}
}
