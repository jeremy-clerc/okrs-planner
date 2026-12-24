# Both targets start with a clean, locked frontend install.
.PHONY: build web test

build: web
	CGO_ENABLED=1 go build -trimpath -tags embedui .

web:
	npm ci --prefix web --no-audit --no-fund
	npm run build --prefix web

test: web
	npm test --prefix web
	go mod verify
	go vet -tags embedui ./...
	CGO_ENABLED=1 go test -tags embedui ./...
