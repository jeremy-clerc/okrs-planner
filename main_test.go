package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func call(t *testing.T, h http.Handler, cookie *http.Cookie, method, path string, body any, want int) *httptest.ResponseRecorder {
	t.Helper()
	data, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest(method, "http://localhost"+path, bytes.NewReader(data))
	r.Header.Set("Content-Type", "application/json")
	if cookie != nil {
		r.AddCookie(cookie)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != want {
		t.Fatalf("%s %s got %d: %s, expected %d", method, path, w.Code, w.Body, want)
	}
	return w
}

func decodeTeam(t *testing.T, w *httptest.ResponseRecorder) Team {
	t.Helper()
	var team Team
	if err := json.Unmarshal(w.Body.Bytes(), &team); err != nil {
		t.Fatal(err)
	}
	return team
}

func testAPI(t *testing.T, dsn string) {
	t.Helper()
	db, err := openStore(dsn, false)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	h := server(db, CookieIdentity{})
	signIn := func(name string) *http.Cookie {
		w := call(t, h, nil, "POST", "/api/session", map[string]string{"username": name}, 200)
		c := w.Result().Cookies()[0]
		if !c.HttpOnly || c.SameSite != http.SameSiteLaxMode {
			t.Fatal("missing cookie protections")
		}
		return c
	}
	alice := signIn("Alice")
	bob := signIn("Böb")
	input := map[string]string{"name": "Payments"}
	call(t, h, nil, "POST", "/api/teams", input, 401)
	a := decodeTeam(t, call(t, h, alice, "POST", "/api/teams", input, 201))
	if a.UpdatedBy != "Alice" || len(a.Plans) != 0 {
		t.Fatal(a)
	}
	path := "/api/teams/" + a.ID
	sample := sampleTeam(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC))
	plan := sample.Plans["2026-Q1"]
	plan.Objectives[0].Description = "First quarter scope"
	plan.Objectives[1].Description = "Draft"
	change := map[string]any{"revision": a.Revision, "quarter": "2026-Q1", "plan": plan}
	call(t, h, nil, "PATCH", path, change, 401)
	b := decodeTeam(t, call(t, h, bob, "PATCH", path, change, 200))
	if b.UpdatedBy != "Böb" || b.Revision != a.Revision+1 {
		t.Fatal(b)
	}
	call(t, h, alice, "PATCH", path, change, 409)
	change["revision"] = b.Revision
	change["quarter"] = "2026-Q2"
	plan.Objectives = plan.Objectives[:2]
	const description = "Make setup easier.\n\nTrack the “first workspace” event.\n\tTarget 80%."
	plan.Objectives[0].Description = description
	plan.Objectives[0].Jira = ""
	plan.Objectives[1].Description = ""
	change["plan"] = plan
	call(t, h, alice, "PATCH", path, change, 200)
	saved := decodeTeam(t, call(t, h, nil, "GET", path, nil, 200))
	if len(saved.Plans["2026-Q1"].Objectives) != 8 || len(saved.Plans["2026-Q2"].Objectives) != 2 || saved.UpdatedBy != "Alice" {
		t.Fatal(saved)
	}
	q1, q2 := saved.Plans["2026-Q1"].Objectives, saved.Plans["2026-Q2"].Objectives
	if q2[0].Description != description || q2[1].Description != "" || q1[0].Description != "First quarter scope" || q1[1].Description != "Draft" {
		t.Fatal("objective descriptions should be independent across quarters", q1, q2)
	}
	testEstimates(t, h, path, saved, alice, bob)
	testRankings(t, h, path, alice, bob)
	testIdeas(t, h, alice, bob)
	signedOut := signIn("")
	if signedOut.MaxAge >= 0 {
		t.Fatal("cookie should expire")
	}
	call(t, h, signedOut, "PATCH", path, change, 401)
}

func TestSQLiteAPI(t *testing.T) { testAPI(t, ":memory:") }
func TestPostgresAPI(t *testing.T) {
	dsn := os.Getenv("TEST_POSTGRES_URL")
	if dsn == "" {
		t.Skip("Set TEST_POSTGRES_URL to a disposable database for this integration test")
	}
	testAPI(t, dsn)
}

func TestSQLiteRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "planner.db")
	db, err := openStore(path, true)
	if err != nil {
		t.Fatal(err)
	}
	team, err := loadTeam(t.Context(), db, "platform")
	if err != nil {
		t.Fatal(err)
	}
	team.Name = "My team"
	if err := saveTeam(t.Context(), db, &team); err != nil {
		t.Fatal(err)
	}
	db.Close()
	db, err = openStore(path, true)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	saved, err := loadTeam(t.Context(), db, "platform")
	if err != nil || saved.Name != "My team" || len(saved.Plans) != 1 {
		t.Fatal(err, saved)
	}
}

func TestValidatePlan(t *testing.T) {
	invalid := map[string]func(*Plan){
		"negative block":      func(p *Plan) { p.Blocks[0].Amount = -1 },
		"excess percent":      func(p *Plan) { p.Blocks[1].Amount = 101 },
		"unknown block unit":  func(p *Plan) { p.Blocks[0].Unit = "hours" },
		"missing block name":  func(p *Plan) { p.Blocks[0].Name = "" },
		"zero sprints":        func(p *Plan) { p.Sprints = 0 },
		"negative capacity":   func(p *Plan) { p.Members[0].Capacity = -0.1 },
		"excess capacity":     func(p *Plan) { p.Members[0].Capacity = 1.1 },
		"too much precision":  func(p *Plan) { p.Members[0].Capacity = 0.105 },
		"excess holidays":     func(p *Plan) { p.Members[0].Holidays = 13.15 },
		"zero size":           func(p *Plan) { p.Objectives[0].Sizing = sized(0) },
		"long description":    func(p *Plan) { p.Objectives[0].Description = strings.Repeat("a", 4001) },
		"control character":   func(p *Plan) { p.Objectives[0].Description = "before\x00after" },
		"non-web link":        func(p *Plan) { p.Objectives[0].Jira = "javascript:alert(1)" },
		"duplicate id":        func(p *Plan) { p.Objectives[1].ID = p.Objectives[0].ID },
		"unsized dependency":  func(p *Plan) { p.Dependencies[0].Size = nil },
		"negative dependency": func(p *Plan) { p.Dependencies[0].Sizing = sized(-1) },
		"unknown decision":    func(p *Plan) { p.Dependencies[0].Status = "other" },
	}
	for name, change := range invalid {
		t.Run(name, func(t *testing.T) {
			p := sampleTeam(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)).Plans["2026-Q1"]
			if err := p.validate(); err != nil {
				t.Fatal(err)
			}
			change(&p)
			if p.validate() == nil {
				t.Fatal("invalid plan accepted")
			}
		})
	}
}
