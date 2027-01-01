import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { EXAMPLE_QUERIES, GOV_AUDITED_FRAMEWORKS } from "./constants";
import { filterServices, shownCloud, shownColumns } from "./frameworks";
import type { ServiceEntry } from "../types/compliance";
import {
  DEFAULT_FILTERS,
  filtersToQuery,
  parseFilters,
  type UrlFilters,
} from "./url-filters";

test("a shared link reopens the filters it was copied from", () => {
  const filters: UrlFilters = {
    search: "key vault, cosmos db & more",
    cloud: "gov",
    report: "germanyC5",
    compliance: "partial",
  };
  assert.deepEqual(parseFilters(`?${filtersToQuery(filters)}`), filters);
  assert.equal(filtersToQuery(DEFAULT_FILTERS), "");
  assert.deepEqual(parseFilters(""), DEFAULT_FILTERS);
});

test("a link keeps a picked Azure, and without a cloud follows its search", () => {
  const search = "hipaa azure government";
  const picked: UrlFilters = { ...DEFAULT_FILTERS, search, cloud: "azure" };
  const reopened = parseFilters(filtersToQuery(picked));
  assert.deepEqual(reopened, picked);
  assert.equal(shownCloud(reopened.cloud, search), "azure");

  const query = filtersToQuery({ ...DEFAULT_FILTERS, search });
  assert.equal(new URLSearchParams(query).has("cloud"), false);
  assert.equal(shownCloud(parseFilters(query).cloud, search), "gov");
});

test("search and framework are accepted as other names for q and report", () => {
  assert.deepEqual(parseFilters("?search=vm&framework=hipaaBaa"), {
    ...DEFAULT_FILTERS,
    search: "vm",
    report: "hipaaBaa",
  });
});

test("values the page has no control for are ignored", () => {
  assert.deepEqual(
    parseFilters("?cloud=GOV&report=toString&compliance=bogus"),
    DEFAULT_FILTERS
  );
});

test("the API Usage example links list what their labels promise", () => {
  const { services } = JSON.parse(
    readFileSync("../data/azure-compliance.json", "utf8")
  ) as { services: ServiceEntry[] };
  const rows = (query: string) => {
    const f = parseFilters(query);
    const cloud = shownCloud(f.cloud, f.search);
    const { frameworks } = shownColumns(cloud, f.report, f.search);
    return filterServices(services, f.search, cloud, f.compliance, frameworks);
  };

  // "HIPAA-compliant Azure services"
  assert.deepEqual(
    rows(EXAMPLE_QUERIES.hipaaAzure),
    services.filter((s) => s.azure.hipaaBaa)
  );
  // "Fully compliant Azure Government services"
  assert.deepEqual(
    rows(EXAMPLE_QUERIES.fullyCompliantGov),
    services.filter((s) =>
      GOV_AUDITED_FRAMEWORKS.every((k) => s.azureGovernment[k])
    )
  );
});
