package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
)

type teamUpdate struct {
	Revision int64       `json:"revision"`
	Name     *string     `json:"name"`
	Quarter  string      `json:"quarter"`
	Plan     *Plan       `json:"plan"`
	Sizing   *SizingEdit `json:"sizing"`
}

// Only an individual estimate can be applied to a newer plan. A roster,
// rank or shared override change needs the revision the editor saw.
func (u teamUpdate) estimateOnly() bool {
	return u.Plan == nil && u.Name == nil && u.Sizing != nil &&
		u.Sizing.Estimate != nil && u.Sizing.Override == nil && !u.Sizing.ClearOverride
}

func (u teamUpdate) apply(t *Team, username string) error {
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
	t.Plans[u.Quarter] = *u.Plan
	return nil
}

func updateTeam(ctx context.Context, db *sql.DB, w http.ResponseWriter, id, username string, update teamUpdate) {
	for attempt := 0; attempt < 5; attempt++ {
		team, err := loadTeam(ctx, db, id)
		if dbError(w, err) {
			return
		}
		if team.Revision != update.Revision && !update.estimateOnly() {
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
		if errors.Is(err, errConflict) && update.estimateOnly() {
			continue
		}
		if !dbError(w, err) {
			respond(w, 200, team)
		}
		return
	}
	dbError(w, errConflict)
}
