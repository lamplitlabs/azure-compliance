import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  cloudFrameworks,
  cloudSource,
  effectiveReport,
  filterServices,
  foldSearchText,
  matchesSearch,
  SEARCH_ALIASES,
  unauditedFrameworks,
  visibleFrameworks,
} from "./frameworks";
import { FRAMEWORK_KEYS } from "@/lib/constants";
import type {
  ComplianceFrameworks,
  FrameworkKey,
  ServiceEntry,
} from "@/types/compliance";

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

// Real published names, among them the near misses the aliases must not catch
// (Azure Advisor for "azure ad", the VMWare rows for "vm").
const searchNames = [
  "Azure Advisor",
  "Azure AI Search",
  "Azure Arc-enabled Kubernetes",
  "Azure Arc-enabled VMWare vSphere",
  "Azure Container Apps",
  "Azure Container Instances",
  "Azure Cosmos DB",
  "Azure Files",
  "Azure Key Vault",
  "Azure NetApp Files",
  "Azure Storage: Files",
  "Azure Virtual Machine Scale Sets",
  "Azure Virtual Machines (incl. Reserved Instances)",
  "Azure Virtual Network",
  "Azure Virtual Network Manager",
  "Azure VM Image Builder",
  "Azure VMWare Solution",
  "Microsoft Entra Domain Services",
  "Microsoft Entra ID (Free and Premium P1 + P2)",
];

function searchNamesFor(search: string, names = searchNames): string[] {
  const off = Object.fromEntries(
    FRAMEWORK_KEYS.map((k) => [k, false])
  ) as unknown as ComplianceFrameworks;
  const services: ServiceEntry[] = names.map((serviceName) => ({
    serviceName,
    azure: off,
    azureGovernment: off,
  }));
  return filterServices(services, search, "azure", "all", []).map(
    (s) => s.serviceName
  );
}

test("the search fold drops case, spaces and punctuation", () => {
  assert.equal(foldSearchText("Azure Arc-enabled Kubernetes"), "azurearcenabledkubernetes");
  assert.equal(foldSearchText("  Key   Vault "), "keyvault");
  assert.equal(foldSearchText("Azure Storage: Files"), "azurestoragefiles");
  assert.equal(foldSearchText("-- "), "");
});

test("a search matches the name with case, spaces and punctuation folded", () => {
  assert.deepEqual(searchNamesFor("keyvault"), ["Azure Key Vault"]);
  assert.deepEqual(searchNamesFor("cosmosdb"), ["Azure Cosmos DB"]);
  assert.deepEqual(searchNamesFor("KEY-VAULT"), ["Azure Key Vault"]);
  assert.deepEqual(searchNamesFor("arc enabled kubernetes"), [
    "Azure Arc-enabled Kubernetes",
  ]);
});

test("every search alias finds the service it means", () => {
  const expected: Record<string, string> = {
    "file storage": "Azure Files",
    vnet: "Azure Virtual Network",
    vm: "Azure Virtual Machines (incl. Reserved Instances)",
    vms: "Azure Virtual Machines (incl. Reserved Instances)",
    aad: "Microsoft Entra ID (Free and Premium P1 + P2)",
    "azure ad": "Microsoft Entra ID (Free and Premium P1 + P2)",
    "azure active directory": "Microsoft Entra ID (Free and Premium P1 + P2)",
    "cognitive search": "Azure AI Search",
    "azure cognitive search": "Azure AI Search",
    "azure search": "Azure AI Search",
    aci: "Azure Container Instances",
  };
  assert.deepEqual(Object.keys(SEARCH_ALIASES).sort(), Object.keys(expected).sort());
  for (const [alias, name] of Object.entries(expected)) {
    for (const typed of [alias, alias.toUpperCase(), alias.replace(/ /g, "")]) {
      const got = searchNamesFor(typed);
      assert.ok(got.includes(name), `${JSON.stringify(typed)} lists ${got.join(", ")}`);
    }
  }
});

test("an alias adds its target to the plain matches and nothing else", () => {
  assert.deepEqual(searchNamesFor("aad"), [
    "Microsoft Entra ID (Free and Premium P1 + P2)",
  ]);
  assert.deepEqual(searchNamesFor("azure ad"), [
    "Azure Advisor",
    "Microsoft Entra ID (Free and Premium P1 + P2)",
  ]);
  assert.deepEqual(searchNamesFor("vm"), [
    "Azure Arc-enabled VMWare vSphere",
    "Azure Virtual Machines (incl. Reserved Instances)",
    "Azure VM Image Builder",
    "Azure VMWare Solution",
  ]);
  assert.deepEqual(searchNamesFor("vnet"), [
    "Azure Virtual Network",
    "Azure Virtual Network Manager",
  ]);
});

test("an ordinary search lists the same rows as a plain substring match", () => {
  for (const search of ["files", "Container", "entra", "azure", "Storage:", "zzz", "", " "]) {
    const plain = searchNames.filter((n) =>
      n.toLowerCase().includes(search.toLowerCase())
    );
    assert.deepEqual(searchNamesFor(search), plain, JSON.stringify(search));
  }
});

test("matchesSearch keeps a plain case-insensitive substring match", () => {
  assert.equal(matchesSearch("Azure Monitor", "MONITOR"), true);
  assert.equal(matchesSearch("Azure Monitor", ""), true);
  assert.equal(matchesSearch("Azure Monitor", "monitors"), false);
  assert.equal(matchesSearch("Azure Advisor", "aad"), false);
});

test("no alias lists more than 25 published rows", () => {
  const report = JSON.parse(
    readFileSync(new URL("../../../data/azure-compliance.json", import.meta.url), "utf8")
  ) as { services: ServiceEntry[] };
  const names = report.services.map((s) => s.serviceName);
  for (const alias of Object.keys(SEARCH_ALIASES)) {
    const got = searchNamesFor(alias, names);
    assert.ok(got.length > 0, `${alias} lists no published row`);
    assert.ok(got.length <= 25, `${alias} lists ${got.length} rows`);
  }
});
