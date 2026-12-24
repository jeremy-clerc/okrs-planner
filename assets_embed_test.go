//go:build embedui

package main

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
)

// A packaged build must work without the checkout or a web/dist directory.
func TestEmbeddedPlanner(t *testing.T) {
	t.Chdir(t.TempDir())
	db, err := openStore("", true)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	h := server(db, CookieIdentity{})
	get := func(path, mime string) string {
		t.Helper()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), mime) || w.Body.Len() == 0 {
			t.Fatalf("GET %s returned %d (%s)", path, w.Code, w.Header().Get("Content-Type"))
		}
		return w.Body.String()
	}
	page := get("/", "text/html")
	for _, ext := range []string{"js", "css"} {
		path := regexp.MustCompile(`/assets/[^"]+\.` + ext + `"`).FindString(page)
		if path == "" {
			t.Fatalf("missing %s reference", ext)
		}
		get(strings.TrimSuffix(path, `"`), map[string]string{"js": "javascript", "css": "text/css"}[ext])
	}
	get("/mark.svg", "image/svg+xml")
	if !strings.Contains(get("/api/teams", "application/json"), "Platform Team") {
		t.Fatal("missing sample team")
	}
}
