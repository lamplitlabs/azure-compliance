#!/bin/sh
# Watch: the live site's data must have been checked against the source within
# the last 9 days (the sync runs every Monday). Prints only when there is work.
set -eu
url=https://azure-compliance.lamplitlabs.com/data/azure-compliance.json
json=$(curl -fsSL --retry 3 --max-time 60 "$url")
printf '%s' "$json" | python3 -c '
import datetime, json, sys
last = json.load(sys.stdin)["lastCheck"]
age = datetime.datetime.now(datetime.timezone.utc) - datetime.datetime.fromisoformat(last.replace("Z", "+00:00"))
if age > datetime.timedelta(days=9):
    print(f"The live site last checked its source {age.days} days ago ({last}). The weekly Sync Compliance Data workflow or the Pages deploy is not reaching the site: see .github/workflows/sync.yml and deploy.yml.")
'
