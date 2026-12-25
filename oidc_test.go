package main

import (
	"crypto/rand"
	"crypto/rsa"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-jose/go-jose/v4"
	"golang.org/x/oauth2"
)

// A local provider exercises real discovery, code exchange, PKCE, JWKS and
// signature verification without credentials or network dependencies.
func testIssuer(t *testing.T) string {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: key}, nil)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	mux.HandleFunc("GET /.well-known/openid-configuration", func(w http.ResponseWriter, r *http.Request) {
		respond(w, 200, map[string]any{
			"issuer": srv.URL, "authorization_endpoint": srv.URL + "/authorize",
			"token_endpoint": srv.URL + "/token", "jwks_uri": srv.URL + "/keys",
			"id_token_signing_alg_values_supported": []string{"RS256"},
		})
	})
	mux.HandleFunc("GET /keys", func(w http.ResponseWriter, r *http.Request) {
		respond(w, 200, jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &key.PublicKey, Use: "sig", Algorithm: "RS256"}}})
	})
	mux.HandleFunc("GET /authorize", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if q.Get("client_id") != "planner" || q.Get("response_type") != "code" || q.Get("code_challenge_method") != "S256" || q.Get("nonce") == "" || q.Get("state") == "" || !strings.Contains(q.Get("scope"), "openid") {
			t.Error("missing authorization parameters")
			w.WriteHeader(400)
			return
		}
		sub := q.Get("test_subject")
		if sub == "" {
			sub = "ana"
		}
		code := strings.Join([]string{sub, q.Get("nonce"), q.Get("code_challenge")}, ".")
		params := url.Values{"code": {code}, "state": {q.Get("state")}}
		http.Redirect(w, r, q.Get("redirect_uri")+"?"+params.Encode(), 302)
	})
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		client, secret, _ := r.BasicAuth()
		parts := strings.Split(r.FormValue("code"), ".")
		if client != "planner" || secret != "test-secret" || len(parts) != 3 || parts[2] != oauth2.S256ChallengeFromVerifier(r.FormValue("code_verifier")) || r.FormValue("grant_type") != "authorization_code" {
			fail(w, 400, "invalid_grant")
			return
		}
		now := time.Now()
		claims := map[string]any{"iss": srv.URL, "aud": "planner", "sub": parts[0], "name": "Alex Kim", "nonce": parts[1],
			"iat": now.Unix(), "exp": now.Add(time.Hour).Unix(), "groups": []string{"staff", "engineering"}}
		switch parts[0] {
		case "nonce":
			claims["nonce"] = "unrelated"
		case "audience":
			claims["aud"] = "another-client"
		case "issuer":
			claims["iss"] = "https://example.invalid"
		case "expired":
			claims["exp"] = now.Add(-time.Hour).Unix()
		case "denied":
			delete(claims, "groups")
		case "renamed":
			claims["sub"] = "ana"
			claims["name"] = "Alex Smith"
		case "restricted":
			claims["groups"] = []string{"staff"}
		}
		raw, _ := json.Marshal(claims)
		obj, err := signer.Sign(raw)
		if err != nil {
			t.Error(err)
			return
		}
		signed, err := obj.CompactSerialize()
		if err != nil {
			t.Error(err)
			return
		}
		if parts[0] == "unsigned" {
			signed = "not-an-id-token"
		}
		respond(w, 200, map[string]any{"access_token": "test-access", "token_type": "Bearer", "id_token": signed})
	})
	return srv.URL
}

func testOIDC(t *testing.T, db *sql.DB, issuer, base string) *oidcIdentity {
	t.Helper()
	a, err := newOIDC(db, oidcConfig{Issuer: issuer, ClientID: "planner", Secret: "test-secret", RedirectURL: base + callbackPath,
		RequiredGroup: "staff", TeamGroups: map[string]string{"platform": "engineering"}})
	if err != nil {
		t.Fatal(err)
	}
	return a
}

func beginSSO(t *testing.T, h http.Handler, subject string) (*http.Cookie, string) {
	t.Helper()
	login := call(t, h, nil, "GET", "/api/auth/login", nil, 303).Result()
	flow := login.Cookies()[0]
	if !flow.HttpOnly || !flow.Secure || flow.SameSite != http.SameSiteLaxMode || flow.MaxAge > 600 || flow.Name != "__Host-"+flowCookie {
		t.Fatal("unsafe login cookie")
	}
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Get(login.Header.Get("Location") + "&test_subject=" + subject)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	target, err := res.Location()
	if err != nil || target.Path != callbackPath {
		t.Fatal("invalid provider redirect", err)
	}
	return flow, target.RequestURI()
}

func finishSSO(t *testing.T, h http.Handler, flow *http.Cookie, path, want string) *http.Cookie {
	t.Helper()
	res := call(t, h, flow, "GET", path, nil, 303).Result()
	if got := res.Header.Get("Location"); got != want {
		t.Fatalf("redirect %s, expected %s", got, want)
	}
	for _, c := range res.Cookies() {
		if c.Name == "__Host-"+sessionCookie {
			if want != "/" || !c.Secure || !c.HttpOnly || c.SameSite != http.SameSiteLaxMode || c.MaxAge <= 0 || c.MaxAge > 3600 || strings.Contains(c.Value, "test-access") {
				t.Fatal("unsafe session cookie")
			}
			return c
		}
	}
	if want == "/" {
		t.Fatal("missing session cookie")
	}
	return nil
}

func TestOIDC(t *testing.T) {
	issuer := testIssuer(t)
	for _, driver := range []string{"sqlite", "postgres"} {
		t.Run(driver, func(t *testing.T) {
			dsn := ":memory:"
			if driver == "postgres" {
				dsn = os.Getenv("TEST_POSTGRES_URL")
				if dsn == "" {
					t.Skip("Set TEST_POSTGRES_URL for the OIDC PostgreSQL test")
				}
			}
			db, err := openStore(dsn, false)
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			team, err := createTeam(t.Context(), db, "OIDC test", "demo")
			if err != nil {
				t.Fatal(err)
			}
			team.Plans = sampleTeam(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)).Plans
			if err = saveTeam(t.Context(), db, &team); err != nil {
				t.Fatal(err)
			}
			auth := testOIDC(t, db, issuer, "https://planner.example")
			auth.cfg.TeamGroups[team.ID] = "engineering"
			h := server(db, auth)
			path := "/api/teams/" + team.ID
			demo := &http.Cookie{Name: cookieName, Value: "QW5h"}
			call(t, h, nil, "GET", "/api/teams", nil, 401)
			call(t, h, demo, "GET", path, nil, 401)
			call(t, h, demo, "POST", "/api/teams", nil, 401)
			call(t, h, nil, "PATCH", path, nil, 401)
			call(t, h, nil, "POST", "/api/session", map[string]string{"username": "Ana"}, 404)

			flow, cb := beginSSO(t, h, "ana")
			finishSSO(t, h, nil, cb, "/?signin=expired")
			finishSSO(t, h, flow, strings.Replace(cb, "state=", "state=wrong", 1), "/?signin=expired")
			session := finishSSO(t, h, flow, cb, "/")
			finishSSO(t, h, flow, cb, "/?signin=expired")
			for _, bad := range []string{"nonce", "audience", "issuer", "expired", "unsigned", "denied"} {
				f, c := beginSSO(t, h, bad)
				target := "/?signin=failed"
				if bad == "denied" {
					target = "/?signin=denied"
				}
				finishSSO(t, h, f, c, target)
			}

			signIn := func(sub string) *http.Cookie {
				f, c := beginSSO(t, h, sub)
				return finishSSO(t, h, f, c, "/")
			}
			restricted := signIn("restricted")
			if strings.Contains(call(t, h, restricted, "GET", "/api/teams", nil, 200).Body.String(), team.ID) {
				t.Fatal("restricted team listed")
			}
			call(t, h, restricted, "GET", path, nil, 404)
			call(t, h, restricted, "PATCH", path, nil, 404)
			actual := call(t, h, session, "GET", "/api/teams", nil, 200)
			if !strings.Contains(actual.Body.String(), team.ID) || !strings.Contains(actual.Body.String(), accountID(issuer, "ana")) {
				t.Fatal("missing account or team")
			}

			// Same display name, different accounts. Renaming one cannot create a third vote.
			estimate := func(cookie *http.Cookie, n int) Team {
				return decodeTeam(t, call(t, h, cookie, "PATCH", path, map[string]any{"quarter": "2026-Q1", "sizing": map[string]any{"id": "o1", "estimate": n}}, 200))
			}
			estimate(session, 2)
			estimate(signIn("bob"), 4)
			renamed := signIn("renamed")
			changed := estimate(renamed, 3)
			p := changed.Plans["2026-Q1"]
			if len(p.Objectives[0].Estimates) != 2 || p.Objectives[0].Size == nil || *p.Objectives[0].Size != 3.5 || p.Names[accountID(issuer, "ana")] != "Alex Smith" {
				t.Fatal(p)
			}
			call(t, h, renamed, "PATCH", path, map[string]any{"quarter": "2026-Q1", "ranking": []string{"o2"}}, 200)
			saved := decodeTeam(t, call(t, h, session, "GET", path, nil, 200))
			if len(saved.Plans["2026-Q1"].Rankings[accountID(issuer, "ana")]) != 1 {
				t.Fatal("unstable ranking owner")
			}
			req := httptest.NewRequest("POST", "http://localhost/api/auth/logout", strings.NewReader("{}"))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Origin", "https://unrelated.example")
			req.AddCookie(session)
			resp := httptest.NewRecorder()
			h.ServeHTTP(resp, req)
			if resp.Code != 403 {
				t.Fatal("cross-origin sign out", resp.Code)
			}
			call(t, h, session, "GET", path, nil, 200)
			call(t, h, session, "POST", "/api/auth/logout", struct{}{}, 200)
			call(t, h, session, "GET", path, nil, 401)
			call(t, h, renamed, "GET", path, nil, 200)
			_, err = db.Exec("UPDATE oidc_sessions SET expires=0 WHERE id=$1", auth.sessionKey(sessionCookie, renamed.Value))
			if err != nil {
				t.Fatal(err)
			}
			call(t, h, renamed, "GET", path, nil, 401)
		})
	}
}

func TestOIDCConfiguration(t *testing.T) {
	db, err := openStore(":memory:", false)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	t.Setenv("OIDC_CLIENT_ID", "planner")
	t.Setenv("OIDC_CLIENT_SECRET", "test-secret")
	t.Setenv("OIDC_ISSUER_URL", testIssuer(t))
	t.Setenv("OIDC_REDIRECT_URL", "https://planner.example"+callbackPath)
	t.Setenv("OIDC_TEAM_GROUPS", `{"platform":"engineering"}`)
	t.Setenv("AUTH_MODE", "")
	if _, err := configuredIdentity(db); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct{ key, val string }{
		{"AUTH_MODE", "odic"}, {"OIDC_CLIENT_SECRET", ""}, {"OIDC_ISSUER_URL", "http://insecure.example"},
		{"OIDC_REDIRECT_URL", "http://insecure.example" + callbackPath}, {"OIDC_REDIRECT_URL", "https://planner.example/bad"},
		{"OIDC_TEAM_GROUPS", "null"}, {"OIDC_TEAM_GROUPS", `{"platform":""}`},
	} {
		t.Run(tc.key, func(t *testing.T) {
			t.Setenv(tc.key, tc.val)
			if _, err := configuredIdentity(db); err == nil {
				t.Fatal("configuration must fail closed")
			}
		})
	}
	t.Setenv("AUTH_MODE", "demo")
	identity, err := configuredIdentity(db)
	if _, ok := identity.(CookieIdentity); !ok || err != nil {
		t.Fatal("explicit demo mode", err)
	}
}
