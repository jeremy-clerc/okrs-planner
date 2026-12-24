package main

import (
	"encoding/base64"
	"errors"
	"net/http"
)

var errSignIn = errors.New("Sign in to access the planner.")

// ID owns estimates and rankings. Name is a display label only.
type User struct {
	ID     string
	Name   string
	OIDC   bool
	denied map[string]bool
}

type Identity interface {
	Current(*http.Request) (User, error)
	Register(*http.ServeMux)
}

type CookieIdentity struct{}

const cookieName = "okr_username"

// An anonymous reader is permitted only in demo mode.
func (CookieIdentity) Current(r *http.Request) (User, error) {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return User{}, nil
	}
	decoded, err := base64.RawURLEncoding.DecodeString(c.Value)
	if err != nil || !validText(string(decoded), 50) {
		return User{}, nil
	}
	return User{ID: string(decoded), Name: string(decoded)}, nil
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
