import { test } from "node:test";
import assert from "node:assert/strict";

import {
  cloudFrameworks,
  cloudSource,
  effectiveReport,
  unauditedFrameworks,
  visibleFrameworks,
} from "./frameworks";
import { FRAMEWORK_KEYS } from "@/lib/constants";
import type { FrameworkKey } from "@/types/compliance";

// The 11 columns of Appendix B ("Azure Government Services in Audit Scope").
const appendixB = [
  "csaStarCertification",
  "csaStarAttestation",
  "iso27001_27018",
  "iso27017",
  "iso27701",
  "iso9001_22301_20000",
  "soc1_2_3",
  "hipaaBaa",
  "hitrust",
  "pciDss",
  "germanyC5",
];

// The 16 columns of Appendix A ("Azure Services in Audit Scope") of the
// November 2026 edition that the site publishes: every key but Australia IRAP,
// which that edition has no column for.
const appendixA = FRAMEWORK_KEYS.filter((k) => k !== "australiaIrap");

// govUnauditedFrameworks in internal/report/report.go.
const govUnaudited = [
  "gsmaSasSm",
  "kIsms",
  "pci3ds",
  "australiaIrap",
  "singaporeMtcsLevel3",
  "spainEnsHigh",
];

test("gov cloud yields exactly the 11 Appendix B frameworks", () => {
  assert.deepEqual(cloudFrameworks("gov"), appendixB);
  assert.deepEqual(visibleFrameworks("gov", "all"), appendixB);
});

test("azure cloud yields the 16 Appendix A frameworks", () => {
  assert.equal(FRAMEWORK_KEYS.length, 17);
  assert.equal(appendixA.length, 16);
  assert.deepEqual(cloudFrameworks("azure"), appendixA);
  assert.deepEqual(visibleFrameworks("azure", "all"), appendixA);
  assert.deepEqual(unauditedFrameworks("azure"), ["australiaIrap"]);
});

test("azure all-frameworks view leaves out the stale Australia IRAP column", () => {
  // Appendix A has no IRAP column, so the IRAP flags rows still carry come
  // from an older edition: Fully Compliant must not ask for them, or a sync
  // that clears them would leave no Azure service fully compliant.
  assert.ok(!visibleFrameworks("azure", "all").includes("australiaIrap"));
  assert.equal(effectiveReport("azure", "australiaIrap"), "all");
  assert.deepEqual(visibleFrameworks("azure", "australiaIrap"), appendixA);
});

test("each cloud names its own appendix for the source note", () => {
  assert.deepEqual(cloudSource("azure"), { name: "Azure", appendix: "Appendix A" });
  assert.deepEqual(cloudSource("gov"), {
    name: "Azure Government",
    appendix: "Appendix B",
  });
});

test("gov unaudited frameworks match report.go's govUnauditedFrameworks", () => {
  assert.deepEqual([...unauditedFrameworks("gov")].sort(), [...govUnaudited].sort());
});

test("a single framework is kept when the cloud audits it", () => {
  assert.deepEqual(visibleFrameworks("gov", "germanyC5"), ["germanyC5"]);
  assert.deepEqual(visibleFrameworks("azure", "germanyC5"), ["germanyC5"]);
  assert.equal(effectiveReport("azure", "spainEnsHigh"), "spainEnsHigh");
});

test("a framework gov does not audit falls back to all audited ones", () => {
  for (const key of govUnaudited) {
    assert.equal(effectiveReport("gov", key as FrameworkKey), "all");
  }
  assert.deepEqual(visibleFrameworks("gov", "australiaIrap"), appendixB);
});
