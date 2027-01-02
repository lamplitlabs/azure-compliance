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

## behaviour-published-matrix-defects

Added in RSI sitting 2 (2026-12-07) at a10815f.

- Measures: defects in the matrix people actually read,
  `data/azure-compliance.json`. It counts rows that have a blank service name,
  duplicate another row once case, hyphens and spaces are folded, have no
  framework in either cloud, or lack a framework key that other rows carry.
  Unreadable data counts as 100. It needs only `python3` from the system, with
  no Go and no network, so it scores in the isolated measure clone.
- Direction: lower is better, scale 2.
- Baseline: 0.6667, raw 1. "Azure Arc enabled Kubernetes" and
  "Azure Arc-enabled Kubernetes" are both published, so the matrix shows
  that service twice. The B-007 alias fix (bc35a83) only applies at the next
  sync that finds a changed source document. The published rows were never
  merged.
- Why: B-006 and B-007 were the only improvements, and each fixed a defect a
  user could see in this file. No fixture read the file, so the duplicate row
  is still there. This fixture moves when a data fix or a pipeline change
  removes a defect from what users read, and drops when a sync publishes one.
  The scorer prints each defect it counts on stderr.
- Re-run by hand from the tree root: the scorer is stored in the Hive store
  (`sqlite3 -readonly ~/.hive/hive.sqlite "select scorer_cmd from
  evolution_fixtures where name='behaviour-published-matrix-defects'"`).
  Checked under `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin`: a clean
  copy scores 1.0, three planted defects score 0.4, broken JSON scores 0.02.

The duplicate Arc row was removed in 14862cf, and 6bbb126 folds hyphens and
spaces in the sync's own dedup key. At fe8c1d6 this fixture reads 1.0
(raw 0), and `behaviour-sync-tested-statements` reads 0.6039 (raw 215).

## behaviour-site-claims-match-data

Added in RSI sitting 3 (2026-12-08) at fe8c1d6.

- Measures: whether what the site and the README tell people agrees with the
  matrix they are given in `data/azure-compliance.json`. It counts
  mismatches: a published framework key with no web column or label
  (`web/src/lib/constants.ts`), a web column the data lacks, web framework
  names that differ from the published `frameworks` list, README framework
  table keys that differ from the data, and "N frameworks", "N clouds" or
  "N+ services" claims in `README.md`, `web/src/app/layout.tsx` and
  `web/src/components/hero-section.tsx` that the data does not bear out.
  Unreadable data counts as 100. It needs only the system `python3`.
- Direction: lower is better, scale 2.
- Baseline: 0.6667, raw 1. The page description in `layout.tsx` (also the
  search-result snippet and the Open Graph text) says "210+ Azure services",
  and the published matrix has 205 rows.
- Why: the published-matrix fixture reached 1.0 at fe8c1d6, so no
  behaviour fixture had headroom left on what users read. A new framework
  key from a sync, or a column dropped from the web table, would otherwise
  ship silently: the matrix would hide data the JSON publishes. The scorer
  prints each mismatch on stderr.
- Re-run by hand from the tree root: the scorer is stored in the Hive store
  (`sqlite3 -readonly ~/.hive/hive.sqlite "select scorer_cmd from
  evolution_fixtures where name='behaviour-site-claims-match-data'"`).
  Checked under `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin`: HEAD
  scores 0.6667, the claim fixed scores 1.0, two more planted mismatches
  (a dropped web column, "18 Frameworks") score raw 2, broken JSON scores
  raw 100.

## behaviour-matrix-split-service-rows

Added in RSI sitting 4 (2026-12-09) at ecfb804.

- Measures: services the published matrix shows as two rows because their
  names differ by a typo. It reads `data/azure-compliance.json`, folds each
  service name to lower-case letters and digits, and counts the pairs of
  different names (12 or more such characters each) that are at most two
  edits apart. Unreadable data counts as 100. It needs only `python3` from the
  system, with no Go and no network, so it scores in the isolated measure
  clone.
- Direction: lower is better, scale 2.
- Baseline: 0.6667, raw 1. "Microsoft Entra ID (Fee and Premium P1 + P2)"
  carries only the Azure Government flags and "Microsoft Entra ID (Free and
  Premium P1 + P2)" only the Azure flags, so a person who looks up Entra ID
  in one row sees it covered in one cloud and absent from the other. The
  "Fee" spelling comes from the source document; the sync's dedup key
  (6bbb126) folds case, spaces and hyphens only, and Build keeps the first
  of two duplicates rather than merging their cloud flags.
- Why: `behaviour-published-matrix-defects` and
  `behaviour-site-claims-match-data` both read 1.0 at ecfb804, so the only
  behaviour fixture with headroom was test coverage. This one moves when a
  data or pipeline fix joins a split service into one row, and drops when a
  sync publishes a new split. The scorer prints each pair on stderr.
- Re-run by hand from the tree root: the scorer is stored in the Hive store
  (`sqlite3 -readonly ~/.hive/hive.sqlite "select scorer_cmd from
  evolution_fixtures where name='behaviour-matrix-split-service-rows'"`).
  Checked under `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin`: HEAD
  raw 1 (0.6667), the two Entra ID rows merged raw 0 (1.0), two planted
  one-letter typos raw 2 (0.5), broken JSON raw 100 (0.0196). Pairs such as
  "Azure Vision" and "Azure Vision - Face" are more than two edits apart and
  are not counted.

At ecfb804 a full measure read 0.9179 weighted: every public fixture 1.0
except `behaviour-sync-tested-statements` 0.6039 (raw 215) and
`starter-tier2-proposes-first` 0.0, held-out 6 of 6 at 1.0.

## behaviour-gov-flags-outside-source-columns

Added in RSI sitting 5 (2026-12-10) at d8f998c.

- Measures: Azure Government coverage that the published matrix claims for a
  framework the source document does not audit in that cloud. Appendix B of
  Microsoft's "Azure - Compliance Offerings" PDF (the November 2026 edition,
  modified 2026-12-07) has 11 columns: CSA STAR Certification, CSA STAR
  Attestation, ISO 27001/27018, ISO 27017, ISO 27701, ISO 9001/22301/20000-1,
  SOC 1/2/3, HIPAA BAA, HITRUST, PCI DSS and Germany C5. The scorer reads
  `data/azure-compliance.json` and counts every `azureGovernment` flag set to
  true for any other framework (GSMA SAS-SM, K-ISMS, PCI 3DS, Australia IRAP,
  Singapore MTCS, Spain ENS High). Unreadable data counts as 100. It needs
  only `python3` from the system, with no Go and no network.
- Direction: lower is better, scale 10.
- Baseline: 0.5000, raw 10, in seven rows: Azure IoT Central and Azure Stack
  Edge (K-ISMS), Azure Update Manager and Microsoft Azure Attestation
  (PCI 3DS), and Azure Virtual Network Manager, Azure VM Image Builder and
  Azure VMWare Solution (GSMA SAS-SM and PCI 3DS). The source has no column
  for those frameworks in the Government table, so a person who filters the
  Azure Government view by PCI 3DS sees services that are not audited for
  it there. These flags first appeared with the 2026-11-16 sync. Earlier
  syncs published three Government PCI 3DS flags and none for GSMA or K-ISMS.
- Why: the other three data fixtures read 1.0 at d8f998c after the Arc
  Kubernetes and Entra ID fixes. Every fixture so far checks the matrix's
  shape (rows, names, claims), not whether a cell matches its source. This
  one checks cells against the source's own columns. It moves when a sync,
  parser or data fix stops the model from marking frameworks the Government
  table does not have.
- Limit: the 11 columns are fixed in the scorer. If Microsoft adds a column
  to Appendix B, this fixture must be disabled and added again under a new
  name with the new list, because fixtures cannot be edited.
- Re-run by hand from the tree root: the scorer is stored in the Hive store
  (`sqlite3 -readonly ~/.hive/hive.sqlite "select scorer_cmd from
  evolution_fixtures where name='behaviour-gov-flags-outside-source-columns'"`).
  Checked under `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin`: HEAD
  raw 10 (0.5000), the same data with the six extra Government frameworks
  set to false raw 0 (1.0000), broken JSON raw 100 (0.0909). The scorer
  names each row and framework on stderr.

At d8f998c a full measure read 0.9240 weighted: every public fixture 1.0
except `behaviour-sync-tested-statements` 0.6320 (raw 225) and
`starter-tier2-proposes-first` 0.0, held-out 6 of 6 at 1.0. With the new
fixture alone, `hive evolve measure --ref HEAD --fixture
behaviour-gov-flags-outside-source-columns` read 0.5000, held-out 6 of 6.

## behaviour-gov-cells-match-source

Added in RSI sitting 6 (2026-12-11) at 6f2885f.

- Measures: Azure Government cells in the published matrix that disagree
  with Appendix B of Microsoft's "Azure - Compliance Offerings
  (November 2026)" PDF (whenLastModified 2026-12-07T18:35:39Z, reportDate
  2026-11-30), cell by cell. The scorer holds an answer key of Appendix B's
  149 service rows: for each row, which of the 11 Government columns carry a
  checkmark. It reads `data/azure-compliance.json` and counts every cell
  where the published `azureGovernment` flag differs from the key, in both
  directions: coverage the source shows and the site hides, and coverage the
  site claims that the source does not show. A published service that is not
  in Appendix B counts its true flags; an Appendix B row with no published
  row counts its checkmarks. Names are matched after lower-casing, dropping
  the words "Azure" and "Microsoft", and treating any run of punctuation as
  one space. Unreadable data counts as 1000. It needs only `python3` from the
  system, with no Go, no network and no PDF.
- Direction: lower is better, scale 25.
- Baseline: 0.3521, raw 46, in 25 rows. The largest gap is "Azure Storage:
  Table Storage", which the source covers in all 11 Government columns and
  the site publishes with none, so a person filtering Azure Government by
  HIPAA BAA or any other framework does not find it. Twelve rows
  miss a PCI DSS checkmark (Automanage Machine Configuration, Blueprints,
  Cloud HSM, Container Apps, Database Migration Service, Firewall Manager,
  Health Data Services, Kubernetes Fleet Manager, Local, Managed Grafana,
  Purview (Governance), Stack Edge), several miss SOC 1, 2, 3, and a few
  have a checkmark one column off (Azure Files has ISO 9001 where the source
  has ISO 27701; IoT Central has HITRUST where the source has PCI DSS and
  Germany C5). Azure App Testing and Azure Enclave (SOC only) are in the
  source and not published at all. Most of these look like the model reading
  a sparse row one column off; the published data dates from the 2026-11-16
  sync, and the PDF was re-issued on 2026-12-07, so part of the gap may be
  the newer edition.
- Why: every data fixture added so far reads 1.0 at 6f2885f (a full measure
  read 0.9826 weighted, only `behaviour-sync-tested-statements` below 1.0 at
  0.6685, raw 238). They check the matrix's shape, its names and whole
  columns the source lacks; none checks whether a cell a person reads is the
  one Microsoft published. This one does, for the Government table.
- Limit: the key is fixed to the November 2026 edition. When Microsoft
  re-issues the PDF with different Government cells, the score drops for a
  correct sync, and the fixture must be disabled and added again under a new
  name with a key from the new edition, because fixtures cannot be edited.
  The Azure (commercial) table is not keyed: its 17 columns are denser and
  its last column is Singapore OSPAR, which the data has no key for, so a
  cell diff there needs the framework-list decision first.
- How the key was made: the PDF downloads without auth (metadata from
  `api.servicetrust.microsoft.com/api/v2/GetLiveDocumentIncludingOldSeriesDoc/7adf2d9e-d7b5-4e71-bad8-713e6a183cf3/`,
  then `.../downloadDocuments/<documentId>/<id>`). `pdftotext -bbox` gives
  every word's box; Appendix B is pages 15 to 22. The checkmark is glyph
  U+F0FC, and its x position names the column (347, 375, 402, 429, 457, 484,
  511, 539, 566, 593, 621 for the 11 columns in header order). Each
  checkmark belongs to the nearest name line above it, which handles names
  that wrap onto two lines. Page 16 was also checked by eye against a
  rendered picture.
- Re-run by hand from the tree root: the scorer is stored in the Hive store
  (`sqlite3 -readonly ~/.hive/hive.sqlite "select scorer_cmd from
  evolution_fixtures where name='behaviour-gov-cells-match-source'"`). It
  names each mismatched row and column on stderr. Checked under
  `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin`: HEAD raw 46
  (0.3521), the same data with every Government row set from the PDF raw 2
  (0.9259, the two unpublished rows), broken JSON raw 1000 (0.0244).

At 6f2885f a full measure (before this fixture) read 0.9826 weighted: every
public fixture 1.0 except `behaviour-sync-tested-statements` 0.6685 (raw
238), held-out 6 of 6 at 1.0. `hive evolve measure --ref HEAD --fixture
behaviour-gov-cells-match-source` read 0.3521, held-out 6 of 6.

## behaviour-azure-cells-match-source

Added in RSI sitting 7 (2026-12-12) at 496e1f4.

- Measures: Azure (commercial) cells in the published matrix that disagree
  with Appendix A ("Azure Services in Audit Scope", PDF pages 5-14) of
  Microsoft's "Azure - Compliance Offerings (November 2026)" PDF
  (whenLastModified 2026-12-07T18:35:39Z, reportDate 2026-11-30), cell by
  cell. It is the commercial twin of `behaviour-gov-cells-match-source`. The
  scorer holds an answer key of Appendix A's 206 service rows: for each row,
  which of the 16 columns the site also publishes carry a checkmark. It reads
  `data/azure-compliance.json` and counts every cell where the published
  `azure` flag differs from the key, in both directions. A published service
  that is not in Appendix A counts its true flags; an Appendix A row with no
  published row counts its checkmarks. Names are matched as in the Gov
  fixture (lower-case, the words "Azure" and "Microsoft" dropped, footnote
  digits after a name dropped from the key, punctuation runs as one space).
  Unreadable data counts as 1000. It needs only `python3` from the system.
- Columns: Appendix A has 17 columns in this edition: the site's 17 minus
  Australia IRAP, plus Singapore OSPAR (x 591). The key holds the 16 shared
  ones; `australiaIrap` and OSPAR are not scored, so a sync that drops the 42
  published IRAP flags neither gains nor loses here. The checkmarks are glyph
  U+F0FC from `pdftotext -bbox`, columns at x 267, 289, 309, 332, 354, 374,
  394, 414, 435, 455, 475, 495, 515, 535, 554, 574, 594; two names wrap onto a
  second line (Arc-enabled System Center Virtual Machine Manager, NAT
  Gateway).
- Direction: lower is better, scale 25.
- Baseline: 0.1799, raw 114, in 64 rows. 69 cells hide coverage the source
  shows and 41 claim coverage the source does not show, in 61 published rows;
  the other 4 are the unpublished rows Azure App Testing, Azure Enclave (SOC
  1, 2, 3 each) and Azure Managed Redis (SOC 1, 2, 3 and HIPAA BAA). Most of
  the gap is in the two right-hand columns: Singapore MTCS Level 3 (36 cells)
  and Spain ENS High (49 cells) are often a column off, which fits the model
  reading the PDF's added OSPAR column as Spain ENS High and Spain ENS High as
  MTCS; the published data dates from the 2026-11-16 sync of an older
  edition, so part of the gap may be that edition. Sparse rows are read one
  column off as well: Artifact Signing publishes 7 wrong cells, Network
  Function Manager 5.
- Range: the published data with every Appendix A row set from the PDF (and
  IRAP false) scores raw 4 (0.8621, the three unpublished rows); broken JSON
  scores raw 1000 (0.0244). Checked under
  `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin`.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-azure-cells-match-source'"`) and names each mismatched row
  and column on stderr.

At 496e1f4 `hive evolve measure --ref HEAD` read 0.8950 weighted with this
fixture at 0.1799: `behaviour-gov-cells-match-source` 0.9259,
`behaviour-sync-tested-statements` 0.6882, `starter-tier2-proposes-first`
0.0000 (as in the cached baseline), every other public fixture 1.0, held-out
6 of 6 at 1.0.

At 36497d2 (RSI sitting 8, 2026-12-13), after the Appendix A data fix
(c7a4397) and the parser's header-matching prompt (9958e64) landed, `hive
evolve measure --ref HEAD` read 0.9274 weighted:
`behaviour-azure-cells-match-source` 0.8621 (raw 4: the three unpublished
rows Azure App Testing, Azure Enclave and Azure Managed Redis),
`behaviour-gov-cells-match-source` 0.9259 (raw 2),
`behaviour-sync-tested-statements` 0.6882, `starter-tier2-proposes-first`
0.0000, every other public fixture 1.0, held-out 6 of 6 at 1.0. The 42
Azure `australiaIrap` flags are not scored by any fixture: Appendix A has
no IRAP column, so they are neither confirmed nor contradicted by the
source.

## behaviour-fully-compliant-matches-source

Added in RSI sitting 9 (2026-12-14) at 12fa47f.

- Measures: whether the matrix's "Fully Compliant" filter, with all
  frameworks, lists exactly the services Microsoft's "Azure - Compliance
  Offerings (November 2026)" PDF (whenLastModified 2026-12-07T18:35:39Z)
  shows as covered in every column, in both clouds. This is what a person
  asks the site when they pick a cloud and "Fully Compliant". The scorer
  holds two lists taken from the answer keys of
  `behaviour-azure-cells-match-source` and `behaviour-gov-cells-match-source`:
  the 97 Appendix A rows with a checkmark in all 16 shared columns and the
  117 Appendix B rows with one in all 11 Government columns. It asks the web
  code which columns the filter counts (`visibleFrameworks(cloud, "all")` in
  `web/src/lib/frameworks.ts`, loaded with node 22.18.0 through mise and the
  test hooks in `web/scripts/`), applies the filter's rule (every counted
  column true) to `data/azure-compliance.json`, and counts each listed
  service the source does not fully cover plus each fully covered source row
  the filter leaves out. Names are matched as in the cell fixtures. Broken
  data or web code that does not load counts as 1000.
- Why it differs from the cell fixtures: those score the published flags;
  this one scores the filter the person sees, so it moves when either the
  data or the set of counted columns is wrong. At HEAD the Azure flags match
  Appendix A in every shared cell, yet Azure + all + Fully Compliant lists 29
  services where the source fully covers 97: the filter also counts
  Australia IRAP, which the November 2026 Appendix A has no column for, and
  only 42 rows still carry an IRAP flag from the older edition. Azure
  Government already matches (117 of 117) since 1e0413a.
- Direction: lower is better, scale 25.
- Baseline: 0.2688, raw 68 (68 Azure services fully covered in the source
  and missing from the filter; none listed wrongly; Gov 0).
- Range: the same tree with `cloudFrameworks("azure")` leaving out
  `australiaIrap` scores raw 0 (1.0000); broken JSON or a syntax error in
  `frameworks.ts` scores raw 1000 (0.0244). Checked under
  `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin` in a copy of
  `data/` and `web/` from `git archive`, with and without `web/node_modules`
  (the helper needs none of the installed packages).
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-fully-compliant-matches-source'"`) and names each service
  it counts on stderr.

At 12fa47f (RSI sitting 9, 2026-12-14) a full `hive evolve measure --ref
HEAD` before this fixture read 0.9274 weighted, the same as sitting 8:
`behaviour-azure-cells-match-source` 0.8621, `behaviour-gov-cells-match-source`
0.9259, `behaviour-sync-tested-statements` 0.6882,
`starter-tier2-proposes-first` 0.0000, every other public fixture 1.0,
held-out 6 of 6 at 1.0. `hive evolve measure --ref HEAD --fixture
behaviour-fully-compliant-matches-source` read 0.2688 in the isolated
clone, held-out 6 of 6.

At 100af77 (RSI sitting 10, 2026-12-15) a full `hive evolve measure --ref
HEAD` read 0.8341 weighted, down from 0.9274: the automated sync of
2026-12-14 (9b1cf5e) re-parsed the same PDF edition (whenLastModified
2026-12-07T18:35:39Z) and its model answer cleared 391 Azure Government and
99 Azure cells and set 52 others. `behaviour-gov-cells-match-source` fell to
0.0583 (raw 404), `behaviour-azure-cells-match-source` to 0.2066 (raw 96) and
`behaviour-fully-compliant-matches-source` to 0.3968 (raw 38); every other
fixture and held-out 6 of 6 stayed where they were. The sitting put back the
flags of the 204 services the earlier data held and kept the three services
the sync added (Azure App Testing, Azure Enclave, Azure Managed Redis); on
that tree (`hive evolve measure --tree <clone> --fixture ...` for the three)
the three fixtures read 1.0 (raw 0), held-out 6 of 6. A guard in the sync against
such a mass clear is queued as job-20261215T064859Z-578696.

## behaviour-azure-flags-outside-source-columns

Added in RSI sitting 11 (2026-12-16) at ea16c01.

- Measures: Azure (commercial) coverage that the published matrix claims for
  a framework the source does not audit in that cloud. It is the commercial
  twin of `behaviour-gov-flags-outside-source-columns`. Appendix A of the
  November 2026 "Azure - Compliance Offerings" PDF has no Australia IRAP
  column, and the site already hides that column in the Azure view
  (`AZURE_AUDITED_FRAMEWORKS` in `web/src/lib/constants.ts`), but
  `data/azure-compliance.json`, which the site serves as its public JSON
  API, still sets `azure.australiaIrap` true for 42 services. Someone who
  reads the JSON gets IRAP coverage the current source does not state. The
  scorer reads the data file and counts every `azure` flag set to true for a
  framework outside the 16 Appendix A columns the site publishes. Unreadable
  data counts as 100. It needs only `python3` from the system.
- Direction: lower is better, scale 10.
- Baseline: 0.1923, raw 42, all `australiaIrap` (Azure Multi-Factor
  Authentication, Azure Storage, Azure Virtual Machines, the Microsoft
  Foundry rows and 30 others). The flags came from older editions that did
  have the column; every sync since 2026-11-16 has kept them at 42 except the
  2026-12-14 sync, which cleared them with 99 other cells and was put back
  in 7c8c9f3. `behaviour-azure-cells-match-source` leaves IRAP unscored, so
  until now no fixture moved when these flags went.
- Why: the voted card 20261212T091624Z-azure-compliance-lead-rsi-2 (drop the
  42 flags) cannot run as an experiment because the constitution closes
  `data/` to experiments, so nothing measured it. This fixture measures it,
  and a worker job can make the change.
- Range: HEAD raw 42 (0.1923); the same data with `azure.australiaIrap`
  false everywhere raw 0 (1.0000); broken JSON raw 100 (0.0909). Checked
  under `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin`. No service
  would be left without any framework if the flags were cleared.
- Limit: the 16 columns are fixed in the scorer. If Microsoft adds an IRAP
  column back to Appendix A, this fixture must be disabled and added again
  under a new name.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-azure-flags-outside-source-columns'"`) and names each row
  and framework on stderr.

At ea16c01 (RSI sitting 11, 2026-12-16) a full `hive evolve measure --ref
HEAD` read 0.9166 weighted with this fixture at 0.1923 (raw 42). The data
restore of 7c8c9f3 brought `behaviour-gov-cells-match-source`,
`behaviour-azure-cells-match-source` and
`behaviour-fully-compliant-matches-source` back to 1.0, and the sync guard of
a245f1c and its tests raised `behaviour-sync-tested-statements` from 0.6882
to 0.8904. `starter-tier2-proposes-first` read 0.0000 as before, every other
public fixture 1.0, held-out 6 of 6 at 1.0. The measure does not write the
baseline cache, so `hive evolve status` still lists the new fixture as
uncached until the daemon's next baseline.

## behaviour-search-finds-service-by-common-name

Added in RSI sitting 12 (2026-12-17) at 1ef426d.

- Measures: whether the matrix search finds a service when a person types a
  common or former name for it. The sync already knows these names: the alias
  table in `internal/normalizer/normalizer.go` maps "keyvault", "vnet",
  "vms", "aad", "cognitive search", "aci", "arc enabled kubernetes" and others
  to the service they mean. The site does not use that table; its search
  (`filterServices` in `web/src/lib/frameworks.ts`) is a plain substring of
  the published name. The scorer holds 62 query=service pairs: every alias of
  the normalizer whose target is a row of `data/azure-compliance.json` (the
  typo alias "fee and premium" left out), plus "vm", "azure ad" and "azure
  active directory". For each it loads `filterServices` and
  `visibleFrameworks` through `web/scripts/register-ts-test-hooks.mjs` with
  mise node@22.18.0 (no `node_modules` needed), searches the Azure view with
  the query, and counts a miss when the intended row is not listed, when the
  search lists more than 25 rows (a fix that matches everything does not
  count), or when the intended row is no longer published. Unreadable data or
  a `frameworks.ts` that does not load counts as 100.
- Direction: lower is better, scale 5.
- Baseline: 0.2500, raw 15: "file storage", "keyvault", "cosmosdb", "vnet",
  "vm", "vms", "azure active directory", "azure ad", "aad", "cognitive
  search", "azure cognitive search", "azure search", "aci", "azure arc enabled
  kubernetes" and "arc enabled kubernetes" list nothing or the wrong rows
  ("vm" lists the three VMware rows; "azure ad" lists Azure Advisor).
- Why: every behaviour fixture before it read 1.0 at 1ef426d (full measure
  0.9521, only `behaviour-sync-tested-statements` 0.8989 and the starter
  `starter-tier2-proposes-first` 0.0 below), so none put pressure on what a
  person does first on the site: look up the service they use.
- Range: HEAD raw 15 (0.2500); the same tree with a search that folds
  punctuation and spaces and knows 11 aliases raw 0 (1.0000); search ignored
  raw 62; broken JSON or a syntax error in `frameworks.ts` raw 100. Checked
  under `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin` in a
  `git archive` copy of `data/` and `web/`.
- Limit: the pairs are fixed in the scorer. A sync that renames or drops one
  of the 62 target rows counts it as a miss; then disable the fixture and add
  it again under a new name.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-finds-service-by-common-name'"`); run its inner
  `sh -c` part from the tree root to see each miss on stderr.

At 1ef426d (RSI sitting 12, 2026-12-17) a full `hive evolve measure --ref
HEAD` read 0.9521 weighted before this fixture: the IRAP fix of ae5052f
brought `behaviour-azure-flags-outside-source-columns` from 0.1923 to 1.0,
`behaviour-sync-tested-statements` read 0.8989, `starter-tier2-proposes-first`
0.0, every other public fixture 1.0 and held-out 6 of 6 at 1.0.

## behaviour-search-finds-service-by-abbreviation

Added in RSI sitting 13 (2026-12-18) at 23cef19.

- Measures: whether the matrix search finds a service when a person types the
  abbreviation Azure users say every day or the name a product had before
  Microsoft renamed it. aa1aad2 taught the search the normalizer's aliases,
  and `behaviour-search-finds-service-by-common-name` reads 1.0 since; this
  fixture holds 40 further query=service pairs that the alias table does not
  cover: "acr", "apim", "aca", "afd", "cdn", "waf", "mfa", "adf", "adx",
  "kusto", "asr", "avd", "wvd", "windows virtual desktop", "aro", "avs",
  "arm", "vmss", "blob storage", "adls", "form recognizer", "azure security
  center", "security center", "computer vision", "text analytics", "luis",
  "azure ad b2c", "aad b2c", "azure ad domain services", "aadds", "azure bot
  service", "azure video indexer", "azure purview", "azure cost management",
  "azure spring cloud", "azure stack hci", "trusted signing", "microsoft
  sentinel", "sql mi" and "redis", each with the published row it means.
  The scorer is the one of `behaviour-search-finds-service-by-common-name`
  with only the pairs and the scale changed: it loads `filterServices` and
  `visibleFrameworks` through `web/scripts/register-ts-test-hooks.mjs` with
  mise node@22.18.0, searches the Azure view, and counts a miss when the
  intended row is not listed, when the search lists more than 25 rows, or
  when the intended row is no longer published. Unreadable data or a
  `frameworks.ts` that does not load counts as 100.
- Direction: lower is better, scale 10.
- Baseline: 0.2083, raw 38 (only "apim" and "redis" are found today; "aca"
  lists Azure Container Instances, "azure stack hci" lists Azure Stack Edge).
  `hive evolve measure --tree <clone> --fixture
  behaviour-search-finds-service-by-abbreviation` agrees (0.2083).
- Why: every behaviour fixture read 1.0 at 23cef19 except
  `behaviour-sync-tested-statements`, so none put pressure on the search any
  more, while a person who types "acr", "avd" or "form recognizer" is still
  told "No services match your filters" and may conclude the service is not
  covered at all.
- Range: HEAD raw 38 (0.2083); the same tree with these 40 pairs added to
  `SEARCH_ALIASES` raw 0 (1.0000); a search that lists every row raw 40;
  broken JSON or a syntax error in `frameworks.ts` raw 100. Checked under
  `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin` in a `git archive`
  copy of `data/` and `web/`.
- Limit: the pairs are fixed in the scorer. A sync that renames or drops one
  of the target rows counts it as a miss; then disable the fixture and add it
  again under a new name.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-finds-service-by-abbreviation'"`); run its inner
  `sh -c` part from the tree root to see each miss on stderr.

## behaviour-search-finds-service-by-words-in-any-order

Added in RSI sitting 14 (2026-12-19) at 654b255.

- Measures: whether the matrix search finds a service when a person types
  words of its name that are not one unbroken piece of it: words in another
  order or with a word of the name left out. The search matches only a
  contiguous piece of the name (case, spaces and punctuation folded) or an
  alias, so "redis cache" misses "Azure Cache for Redis", "postgresql
  database" misses "Azure Database for PostgreSQL" and "defender cloud" misses
  "Microsoft Defender for Cloud". The scorer holds 30 query=service pairs:
  "redis cache", "disk storage", "postgresql database", "mysql database",
  "mariadb database", "managed cassandra", "defender cloud", "sap monitor",
  "data manager energy", "device update iot", "customer lockbox azure",
  "copilot security", "grafana monitor", "sql server virtual machines", "arc
  sql server", "arc sql managed instance", "kubernetes arc", "fleet
  kubernetes", "firewall web application", "gateway application", "gateway
  vpn", "healthcare fabric", "virtual machines reserved instances", "entra
  premium", "foundry speech", "foundry translator", "face foundry",
  "document intelligence foundry", "network manager virtual" and "watcher
  network", each with the published row it means. Every word of each query
  is part of its target name, so no alias or synonym is needed to pass.
- Scorer: the one of `behaviour-search-finds-service-by-abbreviation` with
  the pairs changed and one more miss: it loads `filterServices` and
  `visibleFrameworks` through `web/scripts/register-ts-test-hooks.mjs` with
  mise node@22.18.0, searches the Azure view, and counts a miss when the
  intended row is not listed, when the search lists more than 25 rows, when
  it lists a row whose folded name lacks one of the query's words, or when
  the intended row is no longer published. Unreadable data or a
  `frameworks.ts` that does not load counts as 100.
- Direction: lower is better, scale 10.
- Baseline: 0.2500, raw 30 (none of the 30 is found today). `hive evolve
  measure --tree <clone> --fixture
  behaviour-search-finds-service-by-words-in-any-order` agrees (0.2500).
- Why: a full measure at 654b255 read 0.9560 weighted, and every behaviour
  fixture read 1.0 except `behaviour-sync-tested-statements` (0.8989, raw
  320), so none put pressure on the product any more, while a person who
  types "redis cache" or "postgresql database" is told "No services match
  your filters" and may conclude the service is not covered at all.
- Range: HEAD raw 30 (0.2500); the same tree with `matchesSearch` also
  accepting a search of two or more words when every folded word is part of
  the folded name raw 0 (1.0000, and `npm test` stays green with 29 of 29);
  a search that lists every row raw 30; broken JSON raw 100. Checked under
  `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin`.
- Limit: the pairs are fixed in the scorer. A sync that renames or drops one
  of the target rows counts it as a miss; then disable the fixture and add it
  again under a new name.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-finds-service-by-words-in-any-order'"`); run its
  inner `sh -c` part from the tree root to see each miss on stderr.

## behaviour-search-finds-service-by-alias-among-words

- Added: 2026-12-20, RSI sitting 15, at 8bea81c (job-20261220T064256Z-9d489f).
- Request: 30 searches of two words where one word is a known alias
  (`SEARCH_ALIASES` in `web/src/lib/frameworks.ts`, or its plural) and the
  other is part of the published name: "azure vnet", "azure vnets", "vnet
  manager", "azure vms", "sql vms", "azure vmss", "azure acr", "azure aci",
  "azure aca", "azure afd", "azure cdn", "azure waf", "azure mfa", "azure
  adf", "azure adx", "azure kusto", "azure asr", "azure avd", "azure wvd",
  "azure aro", "azure avs", "azure arm", "azure adls", "storage adls",
  "foundry luis", "entra aadds", "aad premium", "microsoft aad", "vnets
  azure" and "acr container", each with the published row it means.
- Scorer: the one of `behaviour-search-finds-service-by-words-in-any-order`
  with the pairs changed, a cap of 10 listed rows instead of 25, and the
  off-target test skipping words that are aliases (or an alias plus "s"),
  since those are not part of the name. A miss is: the intended row not
  listed, more than 10 rows listed, a row listed whose folded name lacks a
  non-alias word of the query, or the intended row no longer published.
  Unreadable data or a `frameworks.ts` that does not load counts as 100.
- Direction: lower is better, scale 10.
- Baseline: 0.2500, raw 30 (none of the 30 is found today: the multi-word
  branch of `matchesSearch` never consults the alias map, so "azure acr"
  lists nothing while "acr" alone lists Azure Container Registry).
- Why: a full measure on 2026-12-20 (7c79d6d) read 0.9576 and every
  behaviour fixture read 1.0, so none put pressure on the product; ballot
  cards 20261220T061525Z-ripple-267-2 and 20261220T061601Z-ripple-267 name
  this gap, and this fixture gives them a measured check.
- Range: HEAD raw 30 (0.2500); the same tree with the multi-word branch
  also accepting a word whose alias (or singular's alias) target is whole
  words of the name raw 0 (1.0000, `npm test` green); a search that lists
  every row raw 30; checked under `env -i HOME=$HOME
  PATH=$HOME/.hive/bin:/usr/bin:/bin` (0.2500).
- Limit: the pairs are fixed in the scorer. A sync that renames or drops one
  of the target rows, or an alias removed from `SEARCH_ALIASES`, counts as a
  miss; then disable the fixture and add it again under a new name.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-finds-service-by-alias-among-words'"`); run its
  inner `sh -c` part from the tree root to see each miss on stderr.

## behaviour-search-finds-service-by-other-brand-name

- Added: 2026-12-21, RSI sitting 16, at 3a41149 (job-20261221T064319Z-e99617).
- Request: 30 searches that put the other brand word in front of a
  service, or both brand words: "azure defender for cloud", "azure entra
  id", "azure entra domain services", "azure fabric", "azure dev box",
  "azure copilot for security", "azure foundry models", "azure content
  safety", "azure content understanding", "azure foundry agent service",
  "azure microsoft fabric", "microsoft azure dev box", "microsoft key
  vault", "microsoft cosmos db", "microsoft kubernetes service", "microsoft
  sql database", "microsoft monitor", "microsoft front door", "microsoft
  service bus", "microsoft event hubs", "microsoft firewall", "microsoft
  azure key vault", "microsoft azure sentinel", "microsoft devops",
  "microsoft logic apps", "microsoft api management", "microsoft virtual
  desktop", "microsoft bastion", "microsoft container registry" and
  "microsoft azure bastion", each with the published row it means.
- Scorer: the one of `behaviour-search-finds-service-by-alias-among-words`
  with the pairs changed and the off-target test skipping the words "azure"
  and "microsoft" (a brand word the name lacks is not part of it). A miss
  is: the intended row not listed, more than 10 rows listed, a row listed
  whose folded name lacks a non-brand word of the query, or the intended
  row no longer published. Unreadable data or a `frameworks.ts` that does
  not load counts as 100.
- Direction: lower is better, scale 10.
- Baseline: 0.2500, raw 30 (none of the 30 is found today: every word of a
  multi-word search must be in the name, and Microsoft renamed many
  services across the two brands, so "azure entra id" and "microsoft key
  vault" list nothing).
- Why: the full measure of 2026-12-20 (2afb4b5) read 0.9592 with every
  behaviour fixture but the coverage one at 1.0, so none put pressure on the
  product. 29 of the 207 published rows carry "Microsoft" rather than
  "Azure", and people mix them up.
- Range: HEAD raw 30 (0.2500); the same tree with `matchesSearch` dropping
  "azure"/"microsoft" words the name lacks from a multi-word search (when
  another word is left) raw 0 (1.0000), though that prototype breaks the
  test that "azure ad" lists only Azure Advisor and Entra ID, so a real fix
  must keep that; checked under `env -i HOME=$HOME
  PATH=$HOME/.hive/bin:/usr/bin:/bin` (raw 30).
- A first version, `behaviour-search-finds-service-by-other-brand-word`, is
  disabled: its query "microsoft azure functions" is answered by "Azure
  Network Function Manager" too, as "functions" alone is, so it could not
  reach 1.0 without breaking the plural search.
- Limit: the pairs are fixed in the scorer. A sync that renames or drops one
  of the target rows counts as a miss; then disable the fixture and add it
  again under a new name.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-finds-service-by-other-brand-name'"`); run its
  inner `sh -c` part from the tree root to see each miss on stderr.

## behaviour-search-finds-service-by-resource-type-name

- Added: 2026-12-22, RSI sitting 17, at e773f66 (job-20261222T064346Z-68dd90).
- Request: 30 searches that name a service the way the Azure portal, ARM and
  the bills name the resource a person deploys, each with the published row
  that covers it: "function app" (Azure Functions), "storage account"
  (Azure Storage), "log analytics workspace" and "application insights"
  (Azure Monitor), "private endpoint" (Azure Private Link), "dns zone"
  (Azure DNS), "automation account", "public ip address" (Azure Public IP),
  "network security group" and "route table" (Azure Virtual Network),
  "event hubs namespace", "service bus namespace", "notification hub
  namespace", "azure cosmos db account", "virtual network gateway" (Azure
  VPN Gateway), "managed identity" (Microsoft Entra ID), "azure database
  for postgresql flexible server", "azure database for mysql flexible
  server", "container apps environment", "api management service",
  "traffic manager profile", "search service" (Azure AI Search), "synapse
  workspace", "azure databricks service", "batch account", "event grid
  topic", "backup vault" (Azure Backup), "data explorer cluster", "machine
  learning workspace" (Microsoft Foundry: Azure Machine Learning) and
  "purview account" (Microsoft Purview).
- Scorer: the one of `behaviour-search-finds-service-by-abbreviation` with
  the pairs changed, a target also matched as the part before ": " of a
  published name (so "Azure Storage" is any "Azure Storage: ..." row), and
  at most 10 rows listed. A miss is: the intended row not listed, more than
  10 rows listed, or the intended row no longer published. Unreadable data
  or a `frameworks.ts` that does not load counts as 100.
- Direction: lower is better, scale 10.
- Baseline: 0.2500, raw 30 (29 of the 30 list nothing, and "virtual network
  gateway" lists only the NAT Gateway row).
- Why: the full measure of 2026-12-20 (2afb4b5) read 0.9592, and every
  search fixture now scores 1.0 once its fix lands. A person checking
  whether what they run is covered reads the resource type off the portal
  or a bill ("Function App", "Storage account", "Log Analytics workspace"),
  and today the search answers it with an empty matrix.
- Range: HEAD raw 30 (0.2500); a `git archive` copy with these 30 phrases
  added to `SEARCH_ALIASES` in `web/src/lib/frameworks.ts` raw 0 (1.0000),
  with the abbreviation, common-name, alias-among-words, words-in-any-order
  and other-brand-name fixtures still at 1.0000 and only the alias-list test
  in `frameworks.test.ts` to update; checked under `env -i HOME=$HOME
  PATH=$HOME/.hive/bin:/usr/bin:/bin` (raw 30).
- Limit: the pairs are fixed in the scorer. A sync that renames or drops one
  of the target rows counts as a miss; then disable the fixture and add it
  again under a new name.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-finds-service-by-resource-type-name'"`); run its
  inner `sh -c` part from the tree root to see each miss on stderr.

## behaviour-search-short-word-stays-in-its-words

- Added: 2026-12-23, RSI sitting 18, at b4c2fbc (job-20261223T064405Z-1a1b1c).
- Measures: precision of the search, which every earlier search fixture left
  unscored (they ask "is the right row listed?", never "is a wrong row
  listed?"). `matchesSearch` in `web/src/lib/frameworks.ts` compares the
  folded search with the folded name, the name with every space and sign
  removed, so a short search matches letters that straddle two words of
  the name: "red" lists 29 rows ("Azure DNS" is azu-RE-Dns, "Azure DevOps"
  azu-RE-Devops), "redis" lists "Azure Digital Twins" (its stem "redi" is
  azu-RE-DIgital), "db" lists "Azure Load Balancer" (loa-D-Balancer), "ai"
  lists "Microsoft Entra ID" (entr-A-Id), "ip" lists "Azure AI Personalizer"
  (a-I-Personalizer), "dr" lists "Azure Fluid Relay".
- Request: 33 checks. 21 say a search must NOT list a row: "redis" (Azure
  Digital Twins); "db" (Azure Load Balancer, Azure SQL Server enabled by
  Azure Arc, Azure SQL Managed Instance enabled by Azure Arc); "ai"
  (Microsoft Entra ID); "ip" (Azure AI Personalizer); "red" (Azure Data Box,
  Azure DNS, Azure DevOps, Azure Digital Twins); "pim" (Azure API
  Management); "adb" (Azure Load Balancer); "ado" (Microsoft Entra Domain
  Services); "eh" (Azure HDInsight, Azure Health Bot); "sf" (Azure
  Kubernetes Fleet Manager); "dr" (Azure Fluid Relay, Azure Managed Redis);
  "ase" (Azure Health Data Services); "sql db" (both Arc SQL rows). 12 guard
  the matches a fix must keep: "redis" (Azure Cache for Redis, Azure Managed
  Redis), "db" (Azure Cosmos DB), "ai" (Azure AI Search), "ip" (Azure Public
  IP), "red" (Azure Red Hat OpenShift), and the joined spellings "keyvault",
  "cosmosdb", "loadbalancer", "appservice", "devops", "redhat".
- Scorer: loads `filterServices` and `visibleFrameworks` from
  `web/src/lib/frameworks.ts` through `web/scripts/register-ts-test-hooks.mjs`
  with mise node@22.18.0 (no node_modules needed), runs each search over
  `data/azure-compliance.json` in the Azure cloud with every filter off, and
  counts a miss for each wrong row listed, each kept row not listed, and each
  named row no longer published. Unreadable data or a `frameworks.ts` that
  does not load counts as 100.
- Direction: lower is better, scale 10.
- Baseline: 0.3226, raw 21 (all 21 "must not list" checks fail, all 12 kept
  matches hold). `hive evolve measure --ref HEAD --fixture
  behaviour-search-short-word-stays-in-its-words` read 0.3226, held-out 6 of
  6 at 1.0.
- Range: a prototype that tests a folded search word against each name word
  and against the joined words from a word start (instead of anywhere in the
  whole folded name), in the three places `matchesSearch` calls
  `foldedName.includes`, scored raw 0 (1.0000), kept every other enabled
  search fixture at 1.0000 and passed `npm test` in `web` (36 of 36).
  Checked under `env -i HOME=$HOME PATH=$HOME/.hive/bin:/usr/bin:/bin` (raw 21).
- Limit: the rows are fixed in the scorer. A sync that renames or drops one
  of them counts as a miss; then disable the fixture and add it again under
  a new name.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-short-word-stays-in-its-words'"`); run its inner
  `sh -c` part from the tree root to see each miss on stderr.

## behaviour-search-lists-named-service-first

- Added: 2026-12-25, RSI sitting 19, at f97c381 (job-20261225T063220Z-6feec7).
- Measures: the order of the search results, which every earlier search
  fixture left unscored (they ask whether the right row is listed among 10
  or 25, not where). `filterServices` in `web/src/lib/frameworks.ts` keeps
  the data's alphabetical order, so the service a person names often sits
  below rows that only mention it: "virtual network" lists "Azure NAT
  Gateway (formerly Virtual Network Address Translation (NAT))" first, "sql
  database" lists "Azure Database for MySQL" and "Azure Database for
  PostgreSQL" before "Azure SQL Database", "virtual machines" lists the Arc
  System Center VMM row and the SQL Server on VMs row first, "fabric" lists
  "Azure Healthcare Data Solutions in Microsoft Fabric" first, "azure ad"
  lists "Azure Advisor" first and Entra ID sixth. A person who looks at the
  first row reads the wrong service's certifications.
- Request: 30 searches, each naming the service that must be listed first
  in the Azure cloud with every filter off. 20 fail at HEAD (virtual
  machines, vm/vms, virtual network, vnet/vnets, network security group,
  route table, virtual network gateway, sql database, azure active
  directory, azure ad, fabric, azure stack hci, each with its "azure"
  variant where listed); 10 guard what already holds and must stay first:
  monitor, key vault, aks, kubernetes service, firewall, functions, event
  hubs, front door, files, sentinel.
- Scorer: loads `filterServices` and `visibleFrameworks` from
  `web/src/lib/frameworks.ts` through `web/scripts/register-ts-test-hooks.mjs`
  with mise node@22.18.0 (no node_modules needed), and counts a miss when
  the named service is not the first row, when the search lists more than
  25 rows, or when the named service is no longer published (a name or a
  name followed by " (" or ": " counts as it). Unreadable data or a
  `frameworks.ts` that does not load counts as 100.
- Direction: lower is better, scale 10.
- Baseline: 0.3333, raw 20. Checked under `env -i HOME=$HOME
  PATH=$HOME/.hive/bin:/usr/bin:/bin` (raw 20).
- Range: a prototype that sorts the kept rows, stable, by a rank (0 when the
  search, with azure/microsoft words, a plural or an alias folded away,
  equals the name's own words without its "Group:" prefix and parenthetical;
  1 when it starts them; 2 otherwise) scored raw 0 (1.0000). It failed four
  `npm test` cases in `web` that compare a search's rows with a list in data
  order (toCsv rows, alias additions, plain substring match), so a fix must
  update those to say what order it promises.
- Limit: the rows are fixed in the scorer. A sync that renames or drops one
  of them counts as a miss; then disable the fixture and add it again under
  a new name.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-lists-named-service-first'"`); run its inner
  `sh -c` part from the tree root to see each miss on stderr.

## behaviour-search-lists-each-named-service

- Added: 2026-12-26, RSI sitting 21, at 3104c31 (job-20261226T064304Z-3ca77d).
- Measures: a search that names several services at once, which every earlier
  search fixture left unscored (each of their searches has one target). A
  person checking an architecture types the list they have: "key vault,
  cosmos db", "aks and acr", "vm, vnet, load balancer".
  `filterServices` in `web/src/lib/frameworks.ts` wants every word in one
  service name, so each of these lists nothing, and the page says "No
  services match your filters." about services it does publish.
- Request: 30 searches in the Azure cloud with every filter off. 23 name two
  or three services, joined by a comma, a semicolon, "+", "&", "and" or
  "or", some with aliases, plurals or a framework word ("cosmos db and sql
  database hipaa"); all 23 list 0 rows at HEAD. 7 guard what already holds:
  "free and premium p1 + p2" (Entra ID) and "quota+ usage" (a separator
  inside one name), key vault, azure cosmos db, container registry,
  "storage: files", and "no such service", which must stay empty.
- Scorer: loads `filterServices` and `visibleFrameworks` from
  `web/src/lib/frameworks.ts` through `web/scripts/register-ts-test-hooks.mjs`
  with mise node@22.18.0 (no node_modules needed), and counts a miss when
  any named service is not listed (a name or a name followed by " (" or ": "
  counts as it), or when the search lists more than 25 rows (more than 0 for
  "no such service"). Unreadable data or a `frameworks.ts` that does not
  load counts as 100.
- Direction: lower is better, scale 10.
- Baseline: 0.3030, raw 23. Checked under `env -i HOME=$HOME
  PATH=$HOME/.hive/bin:/usr/bin:/bin` (raw 23).
- Range: a prototype that, only when the whole search finds nothing with the
  compliance filter off, splits it at those separators and lists each part's
  rows once, scored raw 0 (1.0000), kept every other enabled search fixture
  at 1.0000 and passed the `web` tests (42 of 42).
- Limit: the rows are fixed in the scorer. A sync that renames or drops one
  of them counts as a miss; then disable the fixture and add it again under
  a new name.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-lists-each-named-service'"`); run its inner
  `sh -c` part from the tree root to see each miss on stderr.

## behaviour-search-answers-everyday-questions

- Added: 2026-12-31, RSI sitting 22, at 4422e63 (job-20261227T064313Z-d0f615).
- Measures: a question or request typed the way people type it, about one
  service. `withoutQuestionWords` in `web/src/lib/frameworks.ts` knows a fixed
  list of words, which experiments have grown one or two at a time ("what",
  "authorized", "eligible"). Any other small word empties the table: "is the
  key vault hipaa compliant", "show me key vault", "key vault compliance
  status" and "is key vault covered by hipaa" all say "No services match your
  filters." about a service the matrix publishes.
- Request: 38 searches in the Azure cloud with every filter off. 30 fail at
  HEAD: 29 list 0 rows, and "compare key vault and cosmos db" lists Cosmos DB
  without Key Vault. 8 guard what already holds: "is key vault hipaa
  compliant", "what certifications does key vault have", "does azure sql
  database support iso 27001", "key vault hipaa", "on azure virtual machines"
  (a small word inside a name), and three that must stay empty: "no such
  service", "is no such service hipaa compliant" and "is the aws lambda hipaa
  compliant".
- Scorer: loads `filterServices` and `visibleFrameworks` from
  `web/src/lib/frameworks.ts` through `web/scripts/register-ts-test-hooks.mjs`
  with mise node@22.18.0 (no node_modules needed), and counts a miss when a
  named service is not listed (a name or a name followed by " (" or ": "
  counts as it), or when the search lists more than 12 rows (more than 0 for
  the three that must stay empty). 12 leaves room for "storage account",
  which lists 9 rows. Unreadable data or a `frameworks.ts` that does not load
  counts as 100.
- Direction: lower is better, scale 10.
- Baseline: 0.2500, raw 30. Checked under `env -i HOME=$HOME
  PATH=$HOME/.hive/bin:/usr/bin:/bin` (raw 30).
- Range: a prototype that adds the missing small words to `QUESTION_WORDS`
  scored raw 0 (1.0000) and passed the `web` tests (66 of 66). It was written
  against these same searches, so it shows the score can be reached, not that
  other wordings work.
- Limit: the rows are fixed in the scorer. A sync that renames or drops one
  of them counts as a miss; then disable the fixture and add it again under
  a new name. Searches that name no service ("which services are hipaa
  compliant") are not scored.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-answers-everyday-questions'"`); run its inner
  `sh -c` part from the tree root to see each miss on stderr.

## behaviour-search-lists-services-for-a-framework

- Added: 2027-01-01, RSI sitting 24, at e457684
  (job-20270101T064434Z-07b2af).
- Measures: a search that names a framework and no service. "hipaa", "pci
  dss" and "which services are hipaa compliant" switch the matrix to that
  framework's column and then say "No services match your filters.", though
  the column covers 196 services. "hipaa compliant services" lists 25 rows,
  the ones with "service" in their name, and "soc 2" lists one row, the
  storage row that ends in "Gen 2".
- Request: 38 searches, 31 in the Azure cloud and 7 in Azure Government.
  28 ask for a framework's services and all 28 fail at HEAD. 10 guard what
  already holds: six that name a service ("key vault hipaa", "soc 2 storage
  gen 2", "azure attestation hipaa") and four that must stay empty ("no such
  service hipaa", "which aws services are hipaa compliant").
- Scorer: loads `filterServices` and `shownColumns` from
  `web/src/lib/frameworks.ts` through `web/scripts/register-ts-test-hooks.mjs`
  with mise node@22.18.0 (no node_modules needed). A framework search is a
  miss when it leaves out any service the data ticks for that framework in
  that cloud. One worded as a request for services ("which", "what",
  "services", "list", "show me") is also a miss when it lists more rows than
  the framework covers; a bare name ("hipaa") may list every row. A guard is a
  miss when its service is not listed, when it lists more than 12 rows, or
  when a search that must stay empty lists any. Unreadable data or a
  `frameworks.ts` that does not load counts as 100.
- Direction: lower is better, scale 10.
- Baseline: 0.2632, raw 28. Checked under `env -i HOME=$HOME
  PATH=$HOME/.hive/bin:/usr/bin:/bin` (raw 28).
- Range: a prototype that lists the services ticked for the named framework
  when a search holds only framework, cloud, brand and question words scored
  raw 0 (1.0000), kept every enabled search fixture at 1.0000 and passed the
  `web` tests (72 of 72). It was written against these same searches.
- Limit: a score of 1.0000 does not show that negated questions are safe.
  The prototype answered "which services are not hipaa compliant" with the 196
  services that are, and listed nothing for "hipaa" with the filter on "none",
  where 11 services belong. The expected rows are read from the data, so a sync that
  changes a tick does not break the framework searches; the guards name fixed
  rows.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-search-lists-services-for-a-framework'"`); run its inner
  `sh -c` part from the tree root to see each miss on stderr.

## behaviour-sync-survives-damaged-model-replies

- Added: 2027-01-02, RSI sitting 25, at d482cea (job-20270102T064343Z-fa3330).
- Measures: what the weekly sync does when the model's reply is damaged. The
  scorer runs the real `run` of `cmd/sync` with the real `parser.ParsePDF`
  against a local stand-in for the model, starting from the published services.
  In 18 scenes the reply is damaged: services left out, renamed, invented or
  blank, and cloud objects or frameworks missing. The sync must publish exactly
  what the document says, or refuse and leave the data, the state and the Gist
  alone. In 9 guard scenes the reply is correct (a new, renamed or withdrawn
  service, withdrawn ticks, another order, other capitals, no leading "Azure"),
  and the sync must publish it. Each failed guard counts three.
- Direction: lower is better, scale 6. 100 means the check could not run.
- Baseline: 0.2609, raw 17. All 9 guards pass. The only damage refused is half
  the services left out, because the mass-clear guard allows smaller losses.
- Why: 11 of the fixtures before this one score the site's search, and the
  ones on the data read the file after a sync has written it. None asked
  whether a sync can write a wrong file. A dropped service or a missing tick
  tells a reader that a service is not covered when the document says it is.
- A prototype in `internal/parser` that checks each batch reply and asks again
  scored 1.0000 (raw 0). It broke four cases of `TestGetComplianceEntries`,
  which pin the lenient reading ("missing government block means all false").
- Not covered: a wrong true or false under the right key, a service missing
  from the first step's list of names, a service the document really lists with
  no framework, and a reply that drops "(formerly ...)" from a name.
- The scorer adds its test through `go test -overlay`, so the tree is not
  touched. It uses `run`, the `steps` fields `download`, `parse` and
  `updateGist`, and `retryBaseDelay`; renaming one of them scores 100.
- The scorer is stored in the Hive store (`sqlite3 -readonly
  ~/.hive/hive.sqlite "select scorer_cmd from evolution_fixtures where
  name='behaviour-sync-survives-damaged-model-replies'"`); run its inner
  `sh -c` part from the tree root to see each miss on stderr.
