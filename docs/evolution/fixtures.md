# Evolution fixtures

The self-improvement loop scores every experiment against fixtures kept in the
Hive store (`hive evolve fixture list --project azure-compliance`). This page
records the behaviour fixtures an RSI sitting added, what they measure and the
baseline they were added at, so a reviewer can re-run them by hand.

## behaviour-sync-tested-statements

Added in RSI sitting 1 (2026-12-06) at 33e02ab.

- Measures: how much of the sync pipeline that builds
  `data/azure-compliance.json` the project's own Go tests run. It runs
  `go test -count=1 -coverpkg=./internal/...,./cmd/... ./internal/... ./cmd/...`
  with go@1.24.1 and prints the number of covered statements, or 0 when any
  test fails.
- Direction: higher is better, scale 356 (twice the baseline).
- Baseline: 0.5000, raw 178 of 297 statements. `cmd/sync`, `internal/stp`
  and `internal/gist` have no tests yet.
- Why: the four cycles before it (B-002 to B-005) all tied, because the other
  fixtures only count test names and TODO markers. This one moves when a
  change tests more of what users read in the matrix, and drops to 0 when a
  change breaks a test.
- Re-run by hand from the tree root:

  ```sh
  d=$(mktemp -d)
  mise exec go@1.24.1 -- go test -count=1 -coverpkg=./internal/...,./cmd/... \
    -coverprofile="$d/c.out" ./internal/... ./cmd/...
  awk 'NR>1 { if (!($1 in c) && $3 > 0) { c[$1] = 1; v += $2 } } END { print v + 0 }' "$d/c.out"
  rm -rf "$d"
  ```

An earlier registration, `behaviour-sync-covered-statements`, scored 0 in the
isolated measure clone because it used the default Go build cache. It is
disabled. The fixture above gives Go a cache of its own in a temporary folder.
