package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"slices"
	"time"
)

func respond(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Print(err)
	}
}

func fail(w http.ResponseWriter, code int, message string) {
	respond(w, code, map[string]string{"error": message})
}

func decode(w http.ResponseWriter, r *http.Request, data any) bool {
	media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if media != "application/json" {
		fail(w, 415, "Expected a JSON request.")
		return false
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20))
	dec.DisallowUnknownFields()
	if dec.Decode(data) != nil || dec.Decode(new(any)) != io.EOF {
		fail(w, 400, "Invalid or oversized request.")
		return false
	}
	return true
}

func dbError(w http.ResponseWriter, err error) bool {
	switch {
	case err == nil:
		return false
	case errors.Is(err, sql.ErrNoRows):
		fail(w, 404, "Team not found.")
	case errors.Is(err, errConflict):
		fail(w, 409, errConflict.Error())
	default:
		log.Print(err)
		fail(w, 500, "Could not access the planner database.")
	}
	return true
}

func server(db *sql.DB, identity Identity) http.Handler {
	api := http.NewServeMux()
	identity.Register(api)
	// Every team route goes through the same authentication and access checks.
	teamRoute := func(pattern string, handle func(http.ResponseWriter, *http.Request, User)) {
		api.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
			user, err := identity.Current(r)
			if errors.Is(err, errSignIn) {
				fail(w, 401, errSignIn.Error())
				return
			}
			if dbError(w, err) {
				return
			}
			if user.denied[r.PathValue("id")] {
				fail(w, 404, "Team not found.")
				return
			}
			if user.ID == "" && r.Method != "GET" && r.Method != "HEAD" {
				fail(w, 401, "Choose a username to save changes.")
				return
			}
			handle(w, r, user)
		})
	}
	teamRoute("GET /api/teams", func(w http.ResponseWriter, r *http.Request, user User) {
		teams, err := listTeams(r.Context(), db)
		if !dbError(w, err) {
			teams = slices.DeleteFunc(teams, func(t TeamRef) bool { return user.denied[t.ID] })
			respond(w, 200, map[string]any{"teams": teams, "username": user.Name, "userId": user.ID, "oidc": user.OIDC})
		}
	})
	teamRoute("POST /api/teams", func(w http.ResponseWriter, r *http.Request, user User) {
		var input struct {
			Name string `json:"name"`
		}
		if !decode(w, r, &input) {
			return
		}
		if !validText(input.Name, 60) {
			fail(w, 400, "Enter a team name of up to 60 characters.")
			return
		}
		team, err := createTeam(r.Context(), db, input.Name, user.Name)
		if !dbError(w, err) {
			respond(w, 201, team)
		}
	})
	teamRoute("GET /api/teams/{id}", func(w http.ResponseWriter, r *http.Request, user User) {
		t, err := loadTeam(r.Context(), db, r.PathValue("id"))
		if !dbError(w, err) {
			respond(w, 200, t)
		}
	})
	teamRoute("PATCH /api/teams/{id}", func(w http.ResponseWriter, r *http.Request, user User) {
		var input teamUpdate
		if decode(w, r, &input) {
			updateTeam(r.Context(), db, w, r.PathValue("id"), user, input)
		}
	})
	mux := http.NewServeMux()
	crossOrigin := http.NewCrossOriginProtection()
	crossOrigin.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fail(w, http.StatusForbidden, "Cross-origin changes are not allowed.")
	}))
	protected := crossOrigin.Handler(api)
	mux.Handle("/api/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		protected.ServeHTTP(w, r)
	}))
	mux.Handle("/", http.FileServer(http.Dir("web/dist")))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'")
		mux.ServeHTTP(w, r)
	})
}

func main() {
	db, err := openStore(os.Getenv("DATABASE_URL"), os.Getenv("SEED_DEMO") != "false")
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	identity, err := configuredIdentity(db)
	if err != nil {
		log.Fatal(err)
	}
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = "0.0.0.0:3000"
	}
	svc := http.Server{Addr: addr, Handler: server(db, identity), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 60 * time.Second}
	log.Printf("OKR Planner listening on %s", addr)
	log.Fatal(svc.ListenAndServe())
}
