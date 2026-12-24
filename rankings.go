package main

import "errors"

// One ordered list of objective IDs per username. The priority used by the
// planner is still the order of Plan.Objectives, independent of these lists.
type Rankings map[string][]string

func (p Plan) objectiveIDs() map[string]bool {
	ids := make(map[string]bool, len(p.Objectives))
	for _, o := range p.Objectives {
		ids[o.ID] = true
	}
	return ids
}

func (p *Plan) saveRanking(username string, ids []string) error {
	available := p.objectiveIDs()
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		if !available[id] {
			return errors.New("Choose only objectives in this quarter. Reopen the planner if the pool has changed.")
		}
		if seen[id] {
			return errors.New("Rank each objective at most once.")
		}
		seen[id] = true
	}
	if len(ids) == 0 {
		delete(p.Rankings, username)
		return nil
	}
	if p.Rankings == nil {
		p.Rankings = make(Rankings)
	}
	p.Rankings[username] = ids
	return nil
}

// A full-plan save may reorder or delete objectives, but cannot submit votes
// on someone else's behalf. Removing an objective closes the gaps in each list.
func (p *Plan) keepRankings(previous Rankings) {
	ids := p.objectiveIDs()
	p.Rankings = make(Rankings)
	for user, choices := range previous {
		for _, id := range choices {
			if ids[id] {
				p.Rankings[user] = append(p.Rankings[user], id)
			}
		}
	}
}
