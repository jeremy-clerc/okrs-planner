package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
)

type teamUpdate struct {
	Ranking  []string    `json:"ranking"`
	Revision int64       `json:"revision"`
	Name     *string     `json:"name"`
	Quarter  string      `json:"quarter"`
	Plan     *Plan       `json:"plan"`
	Sizing   *SizingEdit `json:"sizing"`
}

// Individual preferences and estimates can merge into the latest snapshot.
// Applying an order to the shared plan requires the exact revision reviewed.
func (u teamUpdate) personalOnly() bool {
	if u.Plan != nil || u.Name != nil {
		return false
	}
	if u.Ranking != nil {
		return u.Sizing == nil
	}
	return u.Sizing != nil && u.Sizing.Estimate != nil && u.Sizing.Override == nil && !u.Sizing.ClearOverride
}

func (u teamUpdate) apply(t *Team, username string) error {
	if u.Ranking != nil {
		if !u.personalOnly() {
			return errors.New("Save a personal ranking separately from plan changes.")
		}
		plan, ok := t.Plans[u.Quarter]
		if !ok {
			return errors.New("Select a saved quarter to rank objectives.")
		}
		if err := plan.saveRanking(username, u.Ranking); err != nil {
			return err
		}
		t.Plans[u.Quarter] = plan
		t.UpdatedBy = username
		return nil
	}
	if u.Name != nil {
		if !validText(*u.Name, 60) {
			return errors.New("Enter a team name of up to 60 characters.")
		}
		t.Name = *u.Name
	}
	t.UpdatedBy = username
	if u.Plan == nil && u.Sizing == nil {
		if u.Name == nil || u.Quarter != "" {
			return errors.New("Provide a team name, quarterly plan or estimate.")
		}
		return nil
	}
	if !quarterKey.MatchString(u.Quarter) {
		return errors.New("Invalid quarter.")
	}
	previous := t.Plans[u.Quarter]
	if u.Plan == nil {
		item := previous.sizes()[u.Sizing.ID]
		if item == nil {
			return errConflict
		}
		return item.apply(*u.Sizing, username)
	}
	if err := u.Plan.reconcileSizes(previous, u.Sizing, username); err != nil {
		return err
	}
	if err := u.Plan.validate(); err != nil {
		return err
	}
	u.Plan.keepRankings(previous.Rankings)
	t.Plans[u.Quarter] = *u.Plan
	return nil
}

func updateTeam(ctx context.Context, db *sql.DB, w http.ResponseWriter, id, username string, update teamUpdate) {
	for attempt := 0; attempt < 5; attempt++ {
		team, err := loadTeam(ctx, db, id)
		if dbError(w, err) {
			return
		}
		if team.Revision != update.Revision && !update.personalOnly() {
			dbError(w, errConflict)
			return
		}
		if err := update.apply(&team, username); err != nil {
			if errors.Is(err, errConflict) {
				dbError(w, err)
			} else {
				fail(w, 400, err.Error())
			}
			return
		}
		err = saveTeam(ctx, db, &team)
		if errors.Is(err, errConflict) && update.personalOnly() {
			continue
		}
		if !dbError(w, err) {
			respond(w, 200, team)
		}
		return
	}
	dbError(w, errConflict)
}
