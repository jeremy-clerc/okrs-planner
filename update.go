package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
)

type teamUpdate struct {
	Idea         *IdeaEdit   `json:"idea"`
	PromoteIdeas []string    `json:"promoteIdeas"`
	Ranking      []string    `json:"ranking"`
	Revision     int64       `json:"revision"`
	Name         *string     `json:"name"`
	Quarter      string      `json:"quarter"`
	Plan         *Plan       `json:"plan"`
	Sizing       *SizingEdit `json:"sizing"`
}

// Individual preferences and estimates can merge into the latest snapshot.
// Applying an order to the shared plan requires the exact revision reviewed.
func (u teamUpdate) personalOnly() bool {
	if u.Plan != nil || u.Name != nil || len(u.PromoteIdeas) > 0 {
		return false
	}
	if u.Idea != nil {
		return u.Idea.Action == "prefer" || u.Idea.Action == "unprefer"
	}
	if u.Ranking != nil {
		return u.Sizing == nil
	}
	return u.Sizing != nil && u.Sizing.Estimate != nil && u.Sizing.Override == nil && !u.Sizing.ClearOverride
}

func (u teamUpdate) apply(t *Team, user User) error {
	if u.Idea != nil {
		if u.Plan != nil || u.Sizing != nil || u.Ranking != nil || u.Name != nil || u.Quarter != "" || len(u.PromoteIdeas) > 0 {
			return errors.New("Save idea changes separately from the plan.")
		}
		t.UpdatedBy = user.Name
		return t.editIdea(*u.Idea, user.ID)
	}
	if len(u.PromoteIdeas) > 0 && (u.Plan == nil || u.Name != nil) {
		return errors.New("Choose a quarterly plan for this idea.")
	}
	// Treat labels as server-owned metadata, just like individual votes.
	if u.Plan != nil {
		u.Plan.Names = t.Plans[u.Quarter].Names
	}
	if u.Ranking != nil {
		if !u.personalOnly() {
			return errors.New("Save a personal ranking separately from plan changes.")
		}
		plan, ok := t.Plans[u.Quarter]
		if !ok {
			return errors.New("Select a saved quarter to rank objectives.")
		}
		if err := plan.saveRanking(user.ID, u.Ranking); err != nil {
			return err
		}
		t.Plans[u.Quarter] = plan
		t.UpdatedBy = user.Name
		return nil
	}
	if u.Name != nil {
		if !validText(*u.Name, 60) {
			return errors.New("Enter a team name of up to 60 characters.")
		}
		t.Name = *u.Name
	}
	t.UpdatedBy = user.Name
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
		return item.apply(*u.Sizing, user.ID)
	}
	if err := u.Plan.reconcileSizes(previous, u.Sizing, user.ID); err != nil {
		return err
	}
	if err := u.Plan.validate(); err != nil {
		return err
	}
	if len(u.PromoteIdeas) > 0 {
		before, after := previous.objectiveIDs(), u.Plan.objectiveIDs()
		moving := make(map[string]bool, len(u.PromoteIdeas))
		for _, id := range u.PromoteIdeas {
			if moving[id] || before[id] || !after[id] {
				return errors.New("Add each selected idea to the objective pool once.")
			}
			moving[id] = true
		}
		remaining := make([]Idea, 0, len(t.Ideas))
		for _, idea := range t.Ideas {
			if !moving[idea.ID] {
				remaining = append(remaining, idea)
			}
		}
		if len(remaining)+len(moving) != len(t.Ideas) {
			return errConflict
		}
		t.Ideas = remaining
	}
	u.Plan.keepRankings(previous.Rankings)
	t.Plans[u.Quarter] = *u.Plan
	return nil
}

func updateTeam(ctx context.Context, db *sql.DB, w http.ResponseWriter, id string, user User, update teamUpdate) {
	for attempt := 0; attempt < 5; attempt++ {
		team, err := loadTeam(ctx, db, id)
		if dbError(w, err) {
			return
		}
		if team.Revision != update.Revision && !update.personalOnly() {
			dbError(w, errConflict)
			return
		}
		if err := update.apply(&team, user); err != nil {
			if errors.Is(err, errConflict) {
				dbError(w, err)
			} else {
				fail(w, 400, err.Error())
			}
			return
		}
		if plan, ok := team.Plans[update.Quarter]; ok && user.OIDC {
			if plan.Names == nil {
				plan.Names = make(map[string]string)
			}
			plan.Names[user.ID] = user.Name
			team.Plans[update.Quarter] = plan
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
