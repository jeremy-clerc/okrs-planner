//go:build embedui

package main

import (
	"embed"
	"io/fs"
	"net/http"
)

//go:embed web/dist
var assets embed.FS

func frontend() http.Handler {
	root, err := fs.Sub(assets, "web/dist")
	if err != nil {
		panic(err)
	}
	return http.FileServerFS(root)
}
