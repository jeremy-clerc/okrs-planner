package main

import (
	"encoding/base64"
	"net/http"
)

// Replace this adapter with a verified SSO identity and login routes before
// deploying outside a trusted group. The demo cookie is deliberately unsigned.
type Identity interface {
	Username(*http.Request) string
	Register(*http.ServeMux)
}

type CookieIdentity struct{}

const cookieName = "okr_username"

func (CookieIdentity) Username(r *http.Request) string {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return ""
	}
	decoded, err := base64.RawURLEncoding.DecodeString(c.Value)
	if err != nil || !validText(string(decoded), 50) {
		return ""
	}
	return string(decoded)
}

func (CookieIdentity) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/session", func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Username string `json:"username"`
		}
		if !decode(w, r, &input) {
			return
		}
		if input.Username != "" && !validText(input.Username, 50) {
			fail(w, 400, "Enter a username of up to 50 characters.")
			return
		}
		age := 60 * 60 * 24 * 365
		if input.Username == "" {
			age = -1
		}
		http.SetCookie(w, &http.Cookie{Name: cookieName, Value: base64.RawURLEncoding.EncodeToString([]byte(input.Username)), Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https", MaxAge: age})
		respond(w, 200, input)
	})
}
