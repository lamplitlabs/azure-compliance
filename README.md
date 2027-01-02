<p align="center">
  <a href="https://github.com/lamplitlabs/azure-compliance">
    <img src="https://github.com/lamplitlabs/azure-compliance/raw/main/.github/images/logo.svg" width="256px" />
  </a>
</p>
<h1 align="center">Azure Compliance | Lamplit Labs</h1>

Auto-synced compliance coverage matrix for Azure services, sourced from Microsoft's [Service Trust Portal](https://servicetrust.microsoft.com). Search, filter, and explore compliance certifications across 17 frameworks for Azure and Azure Government.

**Live site:** [azure-compliance.lamplitlabs.com](https://azure-compliance.lamplitlabs.com)

## How it works

1. A Go CLI (`cmd/sync`) downloads the compliance PDF from the Service Trust Portal
2. Text is extracted locally using a PDF parser
3. Azure OpenAI parses the compliance matrix into structured JSON
4. The JSON is committed to `data/azure-compliance.json` and the GitHub Gist is updated for backward compatibility
5. GitHub Pages serves an interactive, searchable compliance table from `web/`

Data is checked **every Monday at 00:00 UTC** via GitHub Actions. If the source document has changed, the data is re-synced. You can also [trigger a manual sync](#run-the-sync-by-hand).

## Run the sync by hand

Maintainers can start the **Sync Compliance Data** workflow from the repository's Actions tab. To run it locally, use Go 1.24.1 or later from the repository root:

```bash
export GIT_PERSONAL_TOKEN="<token>"
export AZURE_OPENAI_ENDPOINT="https://<resource>.openai.azure.com"
export AZURE_OPENAI_API_KEY="<key>"
export AZURE_OPENAI_DEPLOYMENT="<deployment>"
go run ./cmd/sync
```

| Variable | Required | Value |
|---|---|---|
| `GIT_PERSONAL_TOKEN` | Yes | GitHub token that can edit the project's Gist |
| `AZURE_OPENAI_ENDPOINT` | Yes | Base URL of the Azure OpenAI resource |
| `AZURE_OPENAI_API_KEY` | Yes | API key of that resource |
| `AZURE_OPENAI_DEPLOYMENT` | Yes | Name of the model deployment that parses the PDF |
| `OUTPUT_DIR` | No | Directory for `azure-compliance.json` (default: `data`) |
| `SYNC_ALLOW_MASS_CLEAR` | No | `1` publishes a result the safety check refuses |

A sync checks every reply from the model. If a service, a cloud or a framework is missing, or a service has no framework in either cloud, it asks again, up to three replies for each batch of services. If the last reply is still incomplete, the sync stops, names the service and writes nothing; `SYNC_ALLOW_MASS_CLEAR` does not override this.

Before writing anything, a sync compares its result with the published JSON. It stops if more than 10% of either cloud's checkmarks were cleared, or if the number of services fell by more than 10%, because that usually means the document was read wrongly. Set `SYNC_ALLOW_MASS_CLEAR=1` only after checking the change against the Service Trust Portal document.

**A successful sync also updates the public Gist**, even when `OUTPUT_DIR` points elsewhere. If the token cannot edit the Gist, the sync logs a warning and still writes the JSON file.

The run records its state in `config.json`. When the source document has not changed since the last sync, it only refreshes the last-check date and leaves the compliance data and the Gist alone. A local run commits nothing.

## Frameworks

The compliance data covers **17 frameworks** across **2 clouds** (Azure, Azure Government):

| Framework | Key |
|---|---|
| CSA STAR Certification | `csaStarCertification` |
| CSA STAR Attestation | `csaStarAttestation` |
| ISO 27001, 27018 | `iso27001_27018` |
| ISO 27017 | `iso27017` |
| ISO 27701 | `iso27701` |
| ISO 9001, 22301, 20000-1 | `iso9001_22301_20000` |
| SOC 1, 2, 3 | `soc1_2_3` |
| GSMA SAS-SM | `gsmaSasSm` |
| HIPAA BAA | `hipaaBaa` |
| HITRUST | `hitrust` |
| K-ISMS | `kIsms` |
| PCI 3DS | `pci3ds` |
| PCI DSS | `pciDss` |
| Australia IRAP | `australiaIrap` |
| Germany C5 | `germanyC5` |
| Singapore MTCS Level 3 | `singaporeMtcsLevel3` |
| Spain ENS High | `spainEnsHigh` |

Every service in `data/azure-compliance.json` has all 17 keys for both clouds, but Microsoft's source tables do not have a column for every framework. The keys below are always `false`. Read that as "not audited in this source", not as "not covered" or non-compliant:

- **Azure** (`azure`): `australiaIrap`. The source table covers the other 16.
- **Azure Government** (`azureGovernment`): `gsmaSasSm`, `kIsms`, `pci3ds`, `australiaIrap`, `singaporeMtcsLevel3` and `spainEnsHigh`. The source table covers the other 11.

A search that names a framework ("key vault hipaa") shows that framework's column until one is picked in the framework menu. A search that names only a framework ("hipaa", "which services are hipaa compliant") also lists the services ticked for it in the chosen cloud, and "services without hipaa" lists those without the tick. A picked framework is kept in the link (`?report=hipaaBaa`).

A search that names Azure Government ("hipaa azure government", "key vault gov") shows that cloud until one is picked with the cloud toggle. "not in government" does not switch. A picked cloud is kept in the link (`?cloud=azure`).

## Filter, share and export

The compliance filter judges each service by the columns on screen: **Fully Compliant** means all of them are checked, **Partially Compliant** some but not all, and **No Compliance** none. With one framework column shown, that is simply covered or not.

**Share** copies a link that reopens the current view. **Export CSV** downloads the services and framework columns on screen, for the selected cloud, with `Yes` or `No` in each framework cell.

| Link parameter | Value |
|---|---|
| `q` | Search text |
| `cloud` | `azure` or `gov` (default: Azure Government if the search names it, else Azure) |
| `report` | A framework key from the table above, or `all` |
| `compliance` | `compliant`, `partial` or `none` |

## Disclaimer

This data reflects Microsoft's platform-level compliance attestation scope as published in the official audit reports obtained from the Service Trust Portal. It does **not** constitute a compliance certification for any customer workload. Customers must independently assess their own control implementations. Always refer to the [Microsoft Service Trust Portal](https://servicetrust.microsoft.com) for the most current and authoritative compliance information.

## Need Help?

If you need any help or if you find any issue, please raise it [here](https://github.com/lamplitlabs/azure-compliance/issues).

## License

Licensed under the [MIT license](https://github.com/lamplitlabs/azure-compliance/blob/main/LICENSE).
