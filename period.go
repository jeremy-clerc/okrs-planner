package main

import (
	"errors"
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

func (period *Period) days() (int, error) {
	start, e1 := time.Parse(time.DateOnly, period.Start)
	end, e2 := time.Parse(time.DateOnly, period.End)
	if e1 != nil || e2 != nil || end.Before(start) {
		return 0, errors.New("Enter valid dates with the end on or after the start.")
	}
	days := int(end.Sub(start)/(24*time.Hour)) + 1
	if days > 52*14 {
		return 0, errors.New("Choose a planning period of up to 52 sprints.")
	}
	return days, nil
}

// Each complete week contributes half a sprint. Ignore any leftover days.
func automaticSprints(days int) float64 {
	return float64(days/7) / 2
}

// Holidays can cover the entire calendar range, including the last partial
// week. Preserve those entries even when the sprint count rounds down.
func (p Plan) validatedWeeks() (float64, error) {
	if p.Period != nil {
		days, err := p.Period.days()
		if err != nil {
			return 0, err
		}
		if !p.Period.Manual {
			if p.Sprints != automaticSprints(days) {
				return 0, errors.New("The sprint count must match the selected dates rounded down to a half sprint.")
			}
			return float64(days) / 7, nil
		}
	}
	if !validNumber(p.Sprints, 0.01, 52) {
		return 0, errors.New("Enter a positive sprint count up to 52 with at most two decimal places.")
	}
	return p.Sprints * 2, nil
}
