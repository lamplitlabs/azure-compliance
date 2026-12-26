#!/bin/sh
# The project's whole check: the Go sync tool and the web site's tests.
# Needs go, node 22 and web/node_modules (cd web && npm ci).
set -eu
cd "$(dirname "$0")/.."
go vet ./...
go test ./...
cd web
npm test
npx --no-install tsc --noEmit
