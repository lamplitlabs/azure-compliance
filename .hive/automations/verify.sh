#!/bin/sh
# Daily check: Go vet and tests for azure-compliance, and the web site's tests
# (they need no web/node_modules).
set -e
mise exec go@1.24.1 -- sh -c 'go vet ./... && go test ./...'
mise exec node@22.18.0 -- sh -c 'cd web && npm test'
