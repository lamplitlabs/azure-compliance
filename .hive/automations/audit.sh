#!/bin/sh
# Weekly dependency audit: exits non-zero while the web lockfile holds a high or
# critical advisory, or govulncheck (run when installed) finds a reachable one.
# It installs nothing and changes no file.
set -u
cd "$(dirname "$0")/../.." || exit 2
status=0
mise exec node@22.18.0 -- sh -c 'cd web && npm audit --audit-level=high' || status=1
if command -v govulncheck >/dev/null 2>&1; then
  mise exec go@1.24.1 -- govulncheck ./... || status=1
else
  echo "govulncheck is not installed: the Go modules were not audited."
fi
exit $status
