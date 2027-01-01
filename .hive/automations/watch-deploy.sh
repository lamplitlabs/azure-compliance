#!/bin/sh
# Watch: the last finished "Deploy Website" run on main must not have failed,
# or the live site silently keeps serving an older build. Prints only when there
# is work.
set -eu
url='https://api.github.com/repos/lamplitlabs/azure-compliance/actions/workflows/deploy.yml/runs?branch=main&status=completed&per_page=10'
json=$(curl -fsSL --retry 3 --max-time 60 "$url")
printf '%s' "$json" | python3 -c '
import json, sys
# A cancelled run was replaced by a newer push, so it says nothing either way.
runs = [r for r in json.load(sys.stdin)["workflow_runs"] if r["conclusion"] != "cancelled"]
if runs and runs[0]["conclusion"] != "success":
    r = runs[0]
    sha, result, link = r["head_sha"][:7], r["conclusion"], r["html_url"]
    print(f"Deploy Website ended {result} for {sha} on main, so the live site still serves an older build: {link}. Read the failed step and its annotations. Fix a cause in web/ or data/ here. A GitHub Pages fault needs no code change: the next push to web/ or data/ deploys again, and agents may not rerun the run.")
'
