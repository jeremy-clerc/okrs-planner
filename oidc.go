package main

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"
)

const callbackPath = "/api/auth/callback"

// Bound discovery and key requests even when the verifier refreshes keys
// in the background. Never forward a token exchange to a redirect target.
var providerClient = &http.Client{
	Timeout: 12 * time.Second,
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 5 || via[0].Method != http.MethodGet || req.URL.Scheme != "https" {
			return http.ErrUseLastResponse
		}
		return nil
	},
}

type oidcConfig struct {
	Issuer, ClientID, Secret, RedirectURL string
	Scopes                                []string
	RequiredGroup                         string
	TeamGroups                            map[string]string
}

func configuredIdentity(db *sql.DB) (Identity, error) {
	mode := os.Getenv("AUTH_MODE")
	if mode == "" {
		mode = "demo"
		for _, kv := range os.Environ() {
			if strings.HasPrefix(kv, "OIDC_") {
				mode = "oidc"
				break
			}
		}
	}
	switch mode {
	case "demo":
		log.Print("Demo mode: usernames are unverified and all teams are public.")
		return CookieIdentity{}, nil
	case "oidc":
	default:
		return nil, errors.New("AUTH_MODE must be demo or oidc")
	}
	cfg := oidcConfig{
		Issuer: os.Getenv("OIDC_ISSUER_URL"), ClientID: os.Getenv("OIDC_CLIENT_ID"),
		Secret: os.Getenv("OIDC_CLIENT_SECRET"), RedirectURL: os.Getenv("OIDC_REDIRECT_URL"),
		Scopes: strings.Fields(os.Getenv("OIDC_SCOPES")), RequiredGroup: os.Getenv("OIDC_REQUIRED_GROUP"),
	}
	if raw, ok := os.LookupEnv("OIDC_TEAM_GROUPS"); ok {
		if json.Unmarshal([]byte(raw), &cfg.TeamGroups) != nil || cfg.TeamGroups == nil {
			return nil, errors.New("OIDC_TEAM_GROUPS must be a JSON object mapping team IDs to group names")
		}
		for id, group := range cfg.TeamGroups {
			if !identifier.MatchString(id) || strings.TrimSpace(group) == "" {
				return nil, errors.New("invalid team ID or group in OIDC_TEAM_GROUPS")
			}
		}
	}
	auth, err := newOIDC(db, cfg)
	if err != nil {
		return nil, err
	}
	if raw, ok := os.LookupEnv("OIDC_LEGACY_USERS"); ok {
		if err := migrateUsers(db, cfg.Issuer, raw); err != nil {
			return nil, err
		}
	}
	log.Print("OIDC authentication enabled")
	return auth, nil
}

type oidcIdentity struct {
	db       *sql.DB
	cfg      oidcConfig
	oauth    oauth2.Config
	verifier *oidc.IDTokenVerifier
	secure   bool
}

// HTTP is allowed only on loopback for local development.
func validEndpoint(u *url.URL) bool {
	if u == nil || u.Hostname() == "" || u.User != nil || u.Fragment != "" {
		return false
	}
	return u.Scheme == "https" || (u.Scheme == "http" && (u.Hostname() == "localhost" || net.ParseIP(u.Hostname()).IsLoopback()))
}

func newOIDC(db *sql.DB, cfg oidcConfig) (*oidcIdentity, error) {
	issuer, _ := url.Parse(cfg.Issuer)
	redirect, _ := url.Parse(cfg.RedirectURL)
	if !validEndpoint(issuer) || issuer.RawQuery != "" || strings.TrimSpace(cfg.ClientID) == "" || strings.TrimSpace(cfg.Secret) == "" {
		return nil, errors.New("OIDC requires an HTTPS OIDC_ISSUER_URL, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET")
	}
	if !validEndpoint(redirect) || redirect.RawQuery != "" || redirect.EscapedPath() != callbackPath {
		return nil, errors.New("set OIDC_REDIRECT_URL to the public HTTPS address ending in " + callbackPath)
	}
	if len(cfg.Scopes) == 0 {
		cfg.Scopes = []string{"openid", "profile", "email"}
	}
	if !slices.Contains(cfg.Scopes, oidc.ScopeOpenID) {
		cfg.Scopes = append([]string{oidc.ScopeOpenID}, cfg.Scopes...)
	}

	ctx := oidc.ClientContext(context.Background(), providerClient)
	provider, err := oidc.NewProvider(ctx, cfg.Issuer)
	if err != nil {
		return nil, fmt.Errorf("OIDC discovery failed: %w", err)
	}
	var metadata struct {
		Keys string `json:"jwks_uri"`
	}
	if err = provider.Claims(&metadata); err != nil {
		return nil, err
	}
	endpoint := provider.Endpoint()
	for _, raw := range []string{endpoint.AuthURL, endpoint.TokenURL, metadata.Keys} {
		u, _ := url.Parse(raw)
		if !validEndpoint(u) || (issuer.Scheme == "https" && u.Scheme != "https") {
			return nil, errors.New("invalid or insecure endpoint in OIDC discovery")
		}
	}
	if err := initSessionStore(db); err != nil {
		return nil, err
	}
	return &oidcIdentity{
		db: db, cfg: cfg, secure: redirect.Scheme == "https",
		oauth:    oauth2.Config{ClientID: cfg.ClientID, ClientSecret: cfg.Secret, Endpoint: endpoint, RedirectURL: cfg.RedirectURL, Scopes: cfg.Scopes},
		verifier: provider.Verifier(&oidc.Config{ClientID: cfg.ClientID}),
	}, nil
}

func (a *oidcIdentity) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/auth/login", a.login)
	mux.HandleFunc("GET "+callbackPath, a.callback)
	mux.HandleFunc("POST /api/auth/logout", a.logout)
}

type loginAttempt struct{ Nonce, Verifier string }

func (a *oidcIdentity) login(w http.ResponseWriter, r *http.Request) {
	state := oauth2.GenerateVerifier()
	attempt := loginAttempt{Nonce: oauth2.GenerateVerifier(), Verifier: oauth2.GenerateVerifier()}
	if dbError(w, a.issue(w, r, flowCookie, state, attempt, time.Now().Add(10*time.Minute))) {
		return
	}
	target := a.oauth.AuthCodeURL(state, oidc.Nonce(attempt.Nonce), oauth2.S256ChallengeOption(attempt.Verifier))
	http.Redirect(w, r, target, http.StatusSeeOther)
}

// An issuer and subject pair uniquely identifies an account. A key longer
// than 50 characters cannot collide with any permitted demo username.
func accountID(issuer, subject string) string {
	return fmt.Sprintf("oidc:%x", sha256.Sum256([]byte(issuer+"\x00"+subject)))
}

type sessionUser struct {
	ID, Name string
	Groups   []string
}

func (a *oidcIdentity) exchange(ctx context.Context, code string, attempt loginAttempt) (sessionUser, time.Time, error) {
	var user sessionUser
	token, err := a.oauth.Exchange(oidc.ClientContext(ctx, providerClient), code, oauth2.VerifierOption(attempt.Verifier))
	if err != nil {
		return user, time.Time{}, errors.New("code exchange failed")
	}
	raw, _ := token.Extra("id_token").(string)
	id, err := a.verifier.Verify(ctx, raw)
	if err != nil || id.Nonce != attempt.Nonce || id.Subject == "" || id.IssuedAt.IsZero() || id.IssuedAt.After(time.Now().Add(time.Minute)) {
		return user, time.Time{}, errors.New("ID token verification failed")
	}
	var claims struct {
		Name      string          `json:"name"`
		Preferred string          `json:"preferred_username"`
		Email     string          `json:"email"`
		Party     string          `json:"azp"`
		Groups    json.RawMessage `json:"groups"`
	}
	if id.Claims(&claims) != nil || ((len(id.Audience) > 1 || claims.Party != "") && claims.Party != a.cfg.ClientID) {
		return user, time.Time{}, errors.New("invalid ID token claims")
	}
	user.ID = accountID(a.cfg.Issuer, id.Subject)
	for _, label := range []string{claims.Name, claims.Preferred, claims.Email, "Member " + user.ID[5:13]} {
		if validText(strings.TrimSpace(label), 120) {
			user.Name = strings.TrimSpace(label)
			break
		}
	}
	if (a.cfg.RequiredGroup != "" || len(a.cfg.TeamGroups) > 0) && len(claims.Groups) > 0 {
		if json.Unmarshal(claims.Groups, &user.Groups) != nil {
			return user, time.Time{}, errors.New("expected an array in the groups claim")
		}
	}
	return user, minTime(id.Expiry, time.Now().Add(8*time.Hour)), nil
}

func minTime(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}

func (a *oidcIdentity) callback(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Referrer-Policy", "no-referrer")
	failed := func(reason string) { http.Redirect(w, r, "/?signin="+reason, http.StatusSeeOther) }
	q := r.URL.Query()
	var attempt loginAttempt
	// The state and a separate HttpOnly browser cookie are both required.
	// Consume the attempt once, even when the provider declined the request.
	if len(q["state"]) != 1 || q.Get("state") == "" || a.read(r, flowCookie, q.Get("state"), &attempt) != nil {
		failed("expired")
		return
	}
	a.setCookie(w, flowCookie, "", -1)
	if q.Has("error") || len(q["code"]) != 1 || q.Get("code") == "" || (q.Has("iss") && q.Get("iss") != a.cfg.Issuer) {
		failed("failed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	user, expiry, err := a.exchange(ctx, q.Get("code"), attempt)
	if err != nil {
		log.Printf("OIDC: %v", err)
		failed("failed")
		return
	}
	if !a.allowed(user) {
		failed("denied")
		return
	}
	if dbError(w, a.issue(w, r, sessionCookie, "", user, expiry)) {
		return
	}
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

func (a *oidcIdentity) allowed(u sessionUser) bool {
	return a.cfg.RequiredGroup == "" || slices.Contains(u.Groups, a.cfg.RequiredGroup)
}

func (a *oidcIdentity) Current(r *http.Request) (User, error) {
	var stored sessionUser
	if err := a.read(r, sessionCookie, "", &stored); err != nil {
		return User{}, err
	}
	if !a.allowed(stored) {
		return User{}, errSignIn
	}
	user := User{ID: stored.ID, Name: stored.Name, OIDC: true, denied: make(map[string]bool)}
	for id, group := range a.cfg.TeamGroups {
		user.denied[id] = !slices.Contains(stored.Groups, group)
	}
	return user, nil
}

func (a *oidcIdentity) logout(w http.ResponseWriter, r *http.Request) {
	var body struct{}
	if !decode(w, r, &body) || dbError(w, a.revoke(r, flowCookie)) || dbError(w, a.revoke(r, sessionCookie)) {
		return
	}
	a.setCookie(w, sessionCookie, "", -1)
	a.setCookie(w, flowCookie, "", -1)
	respond(w, 200, struct{}{})
}
