import { test } from "node:test";
import assert from "node:assert/strict";

import {
  cloudFrameworks,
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

test("azure cloud yields all 17 frameworks", () => {
  assert.equal(FRAMEWORK_KEYS.length, 17);
  assert.deepEqual(cloudFrameworks("azure"), FRAMEWORK_KEYS);
  assert.deepEqual(visibleFrameworks("azure", "all"), FRAMEWORK_KEYS);
  assert.deepEqual(unauditedFrameworks("azure"), []);
});

test("gov unaudited frameworks match report.go's govUnauditedFrameworks", () => {
  assert.deepEqual([...unauditedFrameworks("gov")].sort(), [...govUnaudited].sort());
});

test("a single framework is kept when the cloud audits it", () => {
  assert.deepEqual(visibleFrameworks("gov", "germanyC5"), ["germanyC5"]);
  assert.deepEqual(visibleFrameworks("azure", "australiaIrap"), ["australiaIrap"]);
  assert.equal(effectiveReport("azure", "spainEnsHigh"), "spainEnsHigh");
});

test("a framework gov does not audit falls back to all audited ones", () => {
  for (const key of govUnaudited) {
    assert.equal(effectiveReport("gov", key as FrameworkKey), "all");
  }
  assert.deepEqual(visibleFrameworks("gov", "australiaIrap"), appendixB);
});
