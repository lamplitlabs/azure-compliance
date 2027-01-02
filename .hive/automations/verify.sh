#!/bin/sh
# Daily check: Go vet and tests for azure-compliance, and the web site's tests
# (they need no web/node_modules). The web type check needs the installed
# packages, so it runs only when web/node_modules exists.
set -e
mise exec go@1.24.1 -- sh -c 'go vet ./... && go test ./...'
mise exec node@22.18.0 -- sh -c 'cd web && npm test'
if [ -d web/node_modules ]; then
  mise exec node@22.18.0 -- sh -c 'cd web && npx --no-install tsc --noEmit'
else
  echo "web type check skipped: web/node_modules is missing"
fi
