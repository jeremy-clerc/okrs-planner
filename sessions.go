package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"golang.org/x/oauth2"
)

const (
	flowCookie    = "okr_login"
	sessionCookie = "okr_session"
)

// Only random handles reach the browser. The short-lived login entry holds
// PKCE and nonce data. A signed-in session holds no provider tokens.
func initSessionStore(db *sql.DB) error {
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS oidc_sessions (
    id TEXT PRIMARY KEY, state TEXT NOT NULL, payload TEXT NOT NULL, expires BIGINT NOT NULL)`)
	if err != nil {
		return err
	}
	_, err = db.Exec("CREATE INDEX IF NOT EXISTS oidc_sessions_expiry ON oidc_sessions (expires)")
	return err
}

func (a *oidcIdentity) cookieName(kind string) string {
	if a.secure {
		return "__Host-" + kind
	}
	return kind
}

func (a *oidcIdentity) setCookie(w http.ResponseWriter, kind, handle string, age int) {
	http.SetCookie(w, &http.Cookie{Name: a.cookieName(kind), Value: handle, Path: "/", HttpOnly: true,
		SameSite: http.SameSiteLaxMode, Secure: a.secure, MaxAge: age})
}

func (a *oidcIdentity) sessionKey(kind, handle string) string {
	// Bind handles to their purpose and the configured client, including
	// when several deployments share the same database.
	data := a.cfg.Issuer + "\x00" + a.cfg.ClientID + "\x00" + a.cfg.RedirectURL + "\x00" + kind + "\x00" + handle
	return fmt.Sprintf("%x", sha256.Sum256([]byte(data)))
}

func (a *oidcIdentity) revoke(r *http.Request, kind string) error {
	c, err := r.Cookie(a.cookieName(kind))
	if err != nil {
		return nil
	}
	_, err = a.db.ExecContext(r.Context(), "DELETE FROM oidc_sessions WHERE id=$1", a.sessionKey(kind, c.Value))
	return err
}

func (a *oidcIdentity) issue(w http.ResponseWriter, r *http.Request, kind, state string, payload any, expires time.Time) error {
	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	if err = a.revoke(r, kind); err != nil {
		return err
	}
	now := time.Now().Unix()
	if _, err = a.db.ExecContext(r.Context(), "DELETE FROM oidc_sessions WHERE expires<=$1", now); err != nil {
		return err
	}
	handle := oauth2.GenerateVerifier()
	_, err = a.db.ExecContext(r.Context(), `INSERT INTO oidc_sessions(id,state,payload,expires) VALUES($1,$2,$3,$4)`,
		a.sessionKey(kind, handle), state, string(raw), expires.Unix())
	if err == nil {
		a.setCookie(w, kind, handle, max(1, int(expires.Unix()-now)))
	}
	return err
}

func (a *oidcIdentity) read(r *http.Request, kind, state string, dest any) error {
	cookie, err := r.Cookie(a.cookieName(kind))
	if err != nil {
		return errSignIn
	}
	query := "SELECT payload FROM oidc_sessions WHERE id=$1 AND state=$2 AND expires>$3"
	if kind == flowCookie {
		query = "DELETE FROM oidc_sessions WHERE id=$1 AND state=$2 AND expires>$3 RETURNING payload"
	}
	var value string
	err = a.db.QueryRowContext(r.Context(), query, a.sessionKey(kind, cookie.Value), state, time.Now().Unix()).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return errSignIn
	}
	if err != nil {
		return err
	}
	return json.Unmarshal([]byte(value), dest)
}
