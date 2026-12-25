package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"time"

	_ "github.com/lib/pq"
	_ "github.com/mattn/go-sqlite3"
)

var errConflict = errors.New("This team changed in another session. The latest plan has been loaded. Please try your change again.")

// Both drivers accept numbered parameters, ON CONFLICT and RETURNING.
// Revision is checked in the write itself, even with multiple server instances.
func openStore(dsn string, seed bool) (*sql.DB, error) {
	driver := "sqlite3"
	if strings.HasPrefix(dsn, "postgres://") || strings.HasPrefix(dsn, "postgresql://") {
		driver = "postgres"
	} else if dsn == "" {
		if err := os.MkdirAll("data", 0700); err != nil {
			return nil, err
		}
		dsn = "file:data/planner.db?_busy_timeout=5000&_journal_mode=WAL"
	}
	db, err := sql.Open(driver, dsn)
	if err != nil {
		return nil, err
	}
	if driver == "sqlite3" {
		db.SetMaxOpenConns(1)
	}
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS teams (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, revision BIGINT NOT NULL,
        updated_by TEXT NOT NULL, plans TEXT NOT NULL)`)
	// Upgrade existing team rows in place. Keep ideas and plans under the
	// same revision so a promotion is committed in one database update.
	if err == nil && driver == "postgres" {
		_, err = db.Exec(`ALTER TABLE teams ADD COLUMN IF NOT EXISTS ideas TEXT NOT NULL DEFAULT '[]'`)
	} else if err == nil {
		var exists bool
		err = db.QueryRow(`SELECT EXISTS(SELECT 1 FROM pragma_table_info('teams') WHERE name='ideas')`).Scan(&exists)
		if err == nil && !exists {
			_, err = db.Exec(`ALTER TABLE teams ADD COLUMN ideas TEXT NOT NULL DEFAULT '[]'`)
		}
	}
	if err == nil && seed {
		sample := sampleTeam(time.Now().UTC())
		data, _ := json.Marshal(sample.Plans)
		_, err = db.Exec(`INSERT INTO teams (id,name,revision,updated_by,plans)
            SELECT $1,$2,1,$3,$4 WHERE NOT EXISTS (SELECT 1 FROM teams)
            ON CONFLICT (id) DO NOTHING`, sample.ID, sample.Name, sample.UpdatedBy, string(data))
	}
	if err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

type TeamRef struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Revision int64  `json:"revision"`
}

func listTeams(ctx context.Context, db *sql.DB) ([]TeamRef, error) {
	rows, err := db.QueryContext(ctx, "SELECT id,name,revision FROM teams ORDER BY name,id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	refs := []TeamRef{}
	for rows.Next() {
		var t TeamRef
		if err := rows.Scan(&t.ID, &t.Name, &t.Revision); err != nil {
			return nil, err
		}
		refs = append(refs, t)
	}
	return refs, rows.Err()
}

// Shared by normal requests and the transactional account migration.
type teamStore interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func loadTeam(ctx context.Context, db teamStore, id string) (Team, error) {
	t := Team{ID: id}
	var plans, ideas string
	err := db.QueryRowContext(ctx, `SELECT name,revision,updated_by,plans,ideas FROM teams WHERE id=$1`, id).Scan(&t.Name, &t.Revision, &t.UpdatedBy, &plans, &ideas)
	if err != nil {
		return t, err
	}
	if err := json.Unmarshal([]byte(plans), &t.Plans); err != nil {
		return t, err
	}
	if err := json.Unmarshal([]byte(ideas), &t.Ideas); err != nil {
		return t, err
	}
	// Older automatic plans stored exact days / 14. Dates remain authoritative.
	for quarter, plan := range t.Plans {
		if plan.Period != nil && !plan.Period.Manual {
			days, err := plan.Period.days()
			if err != nil {
				return t, err
			}
			plan.Sprints = automaticSprints(days)
			t.Plans[quarter] = plan
		}
	}
	return t, nil
}

func createTeam(ctx context.Context, db *sql.DB, name, user string) (Team, error) {
	var id [16]byte
	if _, err := rand.Read(id[:]); err != nil {
		return Team{}, err
	}
	t := Team{ID: hex.EncodeToString(id[:]), Name: name, Revision: 1, UpdatedBy: user, Plans: map[string]Plan{}}
	_, err := db.ExecContext(ctx, `INSERT INTO teams (id,name,revision,updated_by,plans) VALUES ($1,$2,1,$3,'{}')`, t.ID, name, user)
	return t, err
}

func saveTeam(ctx context.Context, db teamStore, t *Team) error {
	plans, err := json.Marshal(t.Plans)
	if err != nil {
		return err
	}
	ideas, err := json.Marshal(t.Ideas)
	if err != nil {
		return err
	}
	err = db.QueryRowContext(ctx, `UPDATE teams SET name=$1,plans=$2,updated_by=$3,ideas=$4,revision=revision+1
        WHERE id=$5 AND revision=$6 RETURNING revision`, t.Name, string(plans), t.UpdatedBy, string(ideas), t.ID, t.Revision).Scan(&t.Revision)
	if errors.Is(err, sql.ErrNoRows) {
		return errConflict
	}
	return err
}
