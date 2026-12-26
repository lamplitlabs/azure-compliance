import { test } from "node:test";
import assert from "node:assert/strict";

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
