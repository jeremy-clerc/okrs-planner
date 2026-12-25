package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
)

// Migration is opt-in. A matching display name or email is never evidence
// that a verified account owns a demo user's votes.
func migrateUsers(db *sql.DB, issuer, raw string) error {
	var subjects map[string]string
	if json.Unmarshal([]byte(raw), &subjects) != nil || subjects == nil {
		return errors.New("OIDC_LEGACY_USERS must map old usernames to OIDC subjects")
	}
	keys := make(map[string]string)
	used := make(map[string]bool)
	for name, sub := range subjects {
		if !validText(name, 50) || !validText(sub, 255) || used[sub] {
			return errors.New("OIDC_LEGACY_USERS requires unique, nonempty subjects and valid demo usernames")
		}
		keys[name] = accountID(issuer, sub)
		used[sub] = true
	}
	ctx := context.Background()
	teams, err := listTeams(ctx, db)
	if err != nil {
		return err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, ref := range teams {
		team, err := loadTeam(ctx, tx, ref.ID)
		if err != nil {
			return err
		}
		changed := false
		for _, idea := range team.Ideas {
			for name, key := range keys {
				moved, err := moveVote(idea.Preferences, name, key)
				if err != nil {
					return fmt.Errorf("%s idea %s: %w", ref.ID, idea.ID, err)
				}
				changed = changed || moved
			}
		}
		for quarter, p := range team.Plans {
			items := p.sizes()
			for name, key := range keys {
				moved, err := moveVote(p.Rankings, name, key)
				if err != nil {
					return fmt.Errorf("%s %s: %w", ref.ID, quarter, err)
				}
				for _, item := range items {
					ok, err := moveVote(item.Estimates, name, key)
					if err != nil {
						return fmt.Errorf("%s %s: %w", ref.ID, quarter, err)
					}
					moved = moved || ok
				}
				if moved {
					if p.Names == nil {
						p.Names = make(map[string]string)
					}
					if p.Names[key] == "" {
						p.Names[key] = name
					}
					changed = true
				}
			}
			team.Plans[quarter] = p
		}
		if changed {
			if err := saveTeam(ctx, tx, &team); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}

func moveVote[V any](votes map[string]V, from, to string) (bool, error) {
	entry, ok := votes[from]
	if !ok {
		return false, nil
	}
	if _, exists := votes[to]; exists {
		return false, errors.New("OIDC migration stopped because both accounts already contributed to the same vote")
	}
	votes[to] = entry
	delete(votes, from)
	return true, nil
}
