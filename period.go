package main

import (
	"errors"
	"math"
	"time"
)

// A nil period denotes a saved plan from before date-based scheduling. Its
// existing sprint count remains authoritative until the team edits the dates.
type Period struct {
	Start  string `json:"start"`
	End    string `json:"end"`
	Manual bool   `json:"manual"`
}

func calendarPeriod(now time.Time) *Period {
	month := 1 + 3*((now.Month()-1)/3)
	start := time.Date(now.Year(), month, 1, 0, 0, 0, 0, time.UTC)
	return &Period{Start: start.Format(time.DateOnly), End: start.AddDate(0, 3, -1).Format(time.DateOnly)}
}

func (period *Period) duration() (float64, error) {
	start, e1 := time.Parse(time.DateOnly, period.Start)
	end, e2 := time.Parse(time.DateOnly, period.End)
	if e1 != nil || e2 != nil || end.Before(start) {
		return 0, errors.New("Enter valid dates with the end on or after the start.")
	}
	days := int(end.Sub(start)/(24*time.Hour)) + 1
	if days > 52*14 {
		return 0, errors.New("Choose a planning period of up to 52 sprints.")
	}
	return float64(days) / 14, nil
}

func (p Plan) validateLength() error {
	if p.Period != nil {
		derived, err := p.Period.duration()
		if err != nil {
			return err
		}
		if !p.Period.Manual {
			if math.Abs(p.Sprints-derived) > 1e-9 {
				return errors.New("The sprint count must match the selected dates.")
			}
			return nil
		}
	}
	if !validNumber(p.Sprints, 0.01, 52) {
		return errors.New("Enter a positive sprint count up to 52 with at most two decimal places.")
	}
	return nil
}
