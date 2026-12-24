//go:build !embedui

package main

import "net/http"

// During development, pick up a new Vite build without restarting Go.
func frontend() http.Handler {
	return http.FileServer(http.Dir("web/dist"))
}
