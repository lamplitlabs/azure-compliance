import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  cloudFrameworks,
  cloudNote,
  cloudSource,
  columnsFileKey,
  columnsNote,
  effectiveReport,
  filterServices,
  foldSearchText,
  matchesSearch,
  SEARCH_ALIASES,
  searchedCloud,
  searchedFrameworks,
  shownCloud,
  shownColumns,
  unauditedFrameworks,
  visibleFrameworks,
} from "./frameworks";
import {
  FRAMEWORK_FULL_NAMES,
  FRAMEWORK_KEYS,
  FRAMEWORK_LABELS,
} from "@/lib/constants";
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

function publishedNames(): string[] {
  const report = JSON.parse(
    readFileSync(new URL("../../../data/azure-compliance.json", import.meta.url), "utf8")
  ) as { services: ServiceEntry[] };
  return report.services.map((s) => s.serviceName);
}

test("every search alias finds the published service it means", () => {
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
    acr: "Azure Container Registry",
    apim: "Azure API Management",
    aca: "Azure Container Apps",
    afd: "Azure Front Door",
    cdn: "Azure Content Delivery Network",
    waf: "Azure Web Application Firewall",
    mfa: "Azure Multi-Factor Authentication",
    adf: "Azure Data Factory",
    adx: "Azure Data Explorer",
    kusto: "Azure Data Explorer",
    asr: "Azure Site Recovery",
    avd: "Azure Virtual Desktop",
    wvd: "Azure Virtual Desktop",
    "windows virtual desktop": "Azure Virtual Desktop",
    aro: "Azure Red Hat OpenShift",
    avs: "Azure VMWare Solution",
    arm: "Azure Resource Manager",
    vmss: "Azure Virtual Machine Scale Sets",
    "blob storage": "Azure Storage: Blobs (incl. Azure Data Lake Storage Gen 2)",
    adls: "Azure Storage: Blobs (incl. Azure Data Lake Storage Gen 2)",
    "form recognizer": "Microsoft Foundry: Azure Document Intelligence",
    "azure security center": "Microsoft Defender for Cloud",
    "security center": "Microsoft Defender for Cloud",
    "computer vision": "Microsoft Foundry: Azure Vision",
    "text analytics": "Microsoft Foundry: Azure Language",
    luis: "Microsoft Foundry: Azure AI Language Understanding",
    "azure ad b2c": "Azure Active Directory B2C",
    "aad b2c": "Azure Active Directory B2C",
    "azure ad domain services": "Microsoft Entra Domain Services",
    aadds: "Microsoft Entra Domain Services",
    "azure bot service": "Azure AI Bot Service",
    "azure video indexer": "Azure AI Foundry: Video Indexer",
    "azure purview": "Microsoft Purview (Governance)",
    "azure cost management": "Microsoft Cost Management",
    "azure spring cloud": "Azure Spring Apps",
    "azure stack hci": "Azure Local",
    "trusted signing": "Azure Artifact Signing",
    "microsoft sentinel": "Azure Sentinel",
    "sql mi": "Azure SQL Managed Instance",
    "sql db": "Azure SQL Database",
    "function app": "Azure Functions",
    "functions app": "Azure Functions",
    "storage account": "Azure Storage: Blobs (incl. Azure Data Lake Storage Gen 2)",
    "log analytics": "Azure Monitor",
    "log analytics workspace": "Azure Monitor",
    "application insights": "Azure Monitor",
    "app insights": "Azure Monitor",
    "private endpoint": "Azure Private Link",
    "dns zone": "Azure DNS",
    "automation account": "Azure Automation",
    "public ip address": "Azure Public IP",
    "network security group": "Azure Virtual Network",
    "route table": "Azure Virtual Network",
    "event hubs namespace": "Azure Event Hubs",
    "service bus namespace": "Azure Service Bus",
    "notification hub namespace": "Azure Notification Hubs",
    "azure cosmos db account": "Azure Cosmos DB",
    "virtual network gateway": "Azure VPN Gateway",
    "managed identity": "Microsoft Entra ID (Free and Premium P1 + P2)",
    "azure database for postgresql flexible server": "Azure Database for PostgreSQL",
    "azure database for mysql flexible server": "Azure Database for MySQL",
    "postgresql flexible server": "Azure Database for PostgreSQL",
    "mysql flexible server": "Azure Database for MySQL",
    "azure database postgresql flexible server": "Azure Database for PostgreSQL",
    "azure database mysql flexible server": "Azure Database for MySQL",
    "container apps environment": "Azure Container Apps",
    "api management service": "Azure API Management",
    "traffic manager profile": "Azure Traffic Manager",
    "search service": "Azure AI Search",
    "synapse workspace": "Azure Synapse Analytics",
    "azure databricks service": "Azure Databricks",
    "batch account": "Azure Batch",
    "event grid topic": "Azure Event Grid",
    "backup vault": "Azure Backup",
    "data explorer cluster": "Azure Data Explorer",
    "machine learning workspace": "Microsoft Foundry: Azure Machine Learning",
    "purview account": "Microsoft Purview (Governance)",
    k8s: "Azure Kubernetes Service (AKS)",
  };
  assert.deepEqual(Object.keys(SEARCH_ALIASES).sort(), Object.keys(expected).sort());
  const names = publishedNames();
  for (const [alias, name] of Object.entries(expected)) {
    assert.ok(names.includes(name), `${name} is not a published row`);
    for (const typed of [alias, alias.toUpperCase(), alias.replace(/ /g, "")]) {
      const got = searchNamesFor(typed, names);
      assert.ok(got.includes(name), `${JSON.stringify(typed)} lists ${got.join(", ")}`);
    }
  }
});

test("an abbreviation or former name lists the service it means", () => {
  const names = publishedNames();
  assert.deepEqual(searchNamesFor("acr", names), ["Azure Container Registry"]);
  assert.deepEqual(searchNamesFor("AVD", names), ["Azure Virtual Desktop"]);
  assert.deepEqual(searchNamesFor("form recognizer", names), [
    "Microsoft Foundry: Azure Document Intelligence",
  ]);
  const hci = searchNamesFor("azure stack hci", names);
  assert.ok(hci.includes("Azure Local"), `azure stack hci lists ${hci.join(", ")}`);
  const aca = searchNamesFor("aca", names);
  assert.ok(aca.includes("Azure Container Apps"), `aca lists ${aca.join(", ")}`);
  // The new aliases leave "vm" alone: its plain matches plus Virtual
  // Machines, never the scale sets (compared as sets: the service the alias
  // names is listed first).
  const vm = searchNamesFor("vm", names);
  const plainVm = names.filter((n) => n.toLowerCase().includes("vm"));
  assert.deepEqual(
    vm.filter((n) => !plainVm.includes(n)).sort(),
    names.filter((n) => /\bVirtual Machines\b/.test(n) && !plainVm.includes(n)).sort()
  );
  assert.ok(vm.includes("Azure Virtual Machines (incl. Reserved Instances)"));
  assert.ok(!vm.includes("Azure Virtual Machine Scale Sets"), `vm lists ${vm.join(", ")}`);
});

test("an alias adds its target to the plain matches and nothing else", () => {
  assert.deepEqual(searchNamesFor("aad"), [
    "Microsoft Entra ID (Free and Premium P1 + P2)",
  ]);
  // The service an alias names comes first, the plain matches after it.
  assert.deepEqual(searchNamesFor("azure ad"), [
    "Microsoft Entra ID (Free and Premium P1 + P2)",
    "Azure Advisor",
  ]);
  // Then the names that start with the search, then the rest.
  assert.deepEqual(searchNamesFor("vm"), [
    "Azure Virtual Machines (incl. Reserved Instances)",
    "Azure VM Image Builder",
    "Azure VMWare Solution",
    "Azure Arc-enabled VMWare vSphere",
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
    // The same rows; the order may put the service the search names first.
    assert.deepEqual(
      [...searchNamesFor(search)].sort(),
      [...plain].sort(),
      JSON.stringify(search)
    );
  }
});

test("a search lists the service it names first", () => {
  const names = publishedNames();
  const first: Record<string, string> = {
    "virtual network": "Azure Virtual Network",
    "sql database": "Azure SQL Database",
    fabric: "Microsoft Fabric",
    "azure ad": "Microsoft Entra ID (Free and Premium P1 + P2)",
    "virtual machines": "Azure Virtual Machines (incl. Reserved Instances)",
    vnets: "Azure Virtual Network",
    "microsoft key vault": "Azure Key Vault",
    files: "Azure Files",
  };
  for (const [search, name] of Object.entries(first)) {
    const got = searchNamesFor(search, names);
    assert.equal(got[0], name, `${JSON.stringify(search)} lists ${got.join(", ")}`);
  }
  // Rows of the same rank keep data order: Azure Files ahead of Azure
  // Storage: Files, both named "Files", and the rows that only mention the
  // search after them in the order the data lists them.
  const files = searchNamesFor("files", names);
  assert.ok(
    files.indexOf("Azure Files") < files.indexOf("Azure Storage: Files"),
    files.join(", ")
  );
  const vnet = searchNamesFor("virtual network", names);
  const rest = vnet.slice(2);
  assert.deepEqual(rest, names.filter((n) => rest.includes(n)));
  assert.equal(vnet[1], "Azure Virtual Network Manager", vnet.join(", "));
});

test("no search keeps the data order", () => {
  assert.deepEqual(searchNamesFor(""), searchNames);
  assert.deepEqual(searchNamesFor("azure"), searchNames.filter((n) => /azure/i.test(n)));
});

test("matchesSearch keeps a plain case-insensitive substring match", () => {
  assert.equal(matchesSearch("Azure Monitor", "MONITOR"), true);
  assert.equal(matchesSearch("Azure Monitor", ""), true);
  assert.equal(matchesSearch("Azure Monitor", "monitorz"), false);
  assert.equal(matchesSearch("Azure Advisor", "aad"), false);
});

test("a one-word plural search finds the service by its singular", () => {
  assert.equal(matchesSearch("Azure Monitor", "monitors"), true);
  assert.equal(matchesSearch("Azure Monitor", "Monitors"), true);
  assert.equal(matchesSearch("Azure Firewall", "firewalls"), true);
  assert.equal(matchesSearch("Azure Key Vault", "keyvaults"), true);
  assert.equal(matchesSearch("Azure Virtual Network", "vnets"), true);
  // Short stems and words ending in "ss" are not cut.
  assert.equal(matchesSearch("Azure Data Lake Storage", "aks"), false);
  assert.equal(matchesSearch("Azure Monitor", "monitorss"), false);
  // A plural in "ies" stands for its singular in "y", alone or among others.
  assert.equal(matchesSearch("Container Registry", "registries"), true);
  assert.equal(matchesSearch("Azure Policy", "policies"), true);
  assert.equal(matchesSearch("Azure Container Registry", "container registries"), true);
  assert.equal(matchesSearch("Azure Policy", "azure policies"), true);
  assert.equal(matchesSearch("Azure Policy", "polices"), false);
  // A plural in "es" after ch, sh, x or z stands for the word without "es".
  assert.equal(matchesSearch("Azure Batch", "batches"), true);
  assert.equal(matchesSearch("Azure Batch", "azure batches"), true);
  assert.equal(matchesSearch("Azure AI Search", "ai searches"), true);
  assert.equal(matchesSearch("Azure Cache for Redis", "redis caches"), true);
  assert.equal(matchesSearch("Azure Batch", "batchs"), true);
  assert.equal(matchesSearch("Azure Batch", "batcheses"), false);
  const names = publishedNames();
  for (const search of ["monitors", "firewalls", "gateways", "databases"]) {
    const stem = search.slice(0, -1);
    assert.deepEqual(
      searchNamesFor(search, names),
      names.filter((n) => foldSearchText(n).includes(stem)),
      search
    );
  }
});

test("a search of several words finds the name with them in any order", () => {
  const names = publishedNames();
  const expected: Record<string, string> = {
    "redis cache": "Azure Cache for Redis",
    "postgresql database": "Azure Database for PostgreSQL",
    "defender cloud": "Microsoft Defender for Cloud",
    "sql server virtual machines": "Azure SQL Server on Azure Virtual Machines",
  };
  for (const [search, name] of Object.entries(expected)) {
    const got = searchNamesFor(search, names);
    assert.ok(
      got.some((n) => n === name || n.startsWith(`${name} (`)),
      `${JSON.stringify(search)} lists ${got.join(", ")}`
    );
    const words = search.split(" ").map(foldSearchText);
    for (const n of got) {
      assert.ok(
        words.every((w) => foldSearchText(n).includes(w)),
        `${JSON.stringify(search)} lists ${n}, which lacks a word of it`
      );
    }
  }
  // Word order and left-out words only widen a search of two or more words.
  assert.equal(matchesSearch("Azure Cache for Redis", "Redis, Cache"), true);
  assert.equal(matchesSearch("Azure Cache for Redis", "redis caches"), true);
  assert.equal(matchesSearch("Azure Cache for Redis", "redis"), true);
  assert.equal(matchesSearch("Azure Cache for Redis", "cacheredis"), false);
});

test("a plural word in a search of several words finds its singular service", () => {
  const names = publishedNames();
  const expected: Record<string, string> = {
    "key vaults": "Azure Key Vault",
    "virtual networks": "Azure Virtual Network",
    "azure monitors": "Azure Monitor",
    "load balancers": "Azure Load Balancer",
  };
  for (const [search, name] of Object.entries(expected)) {
    const got = searchNamesFor(search, names);
    assert.ok(got.includes(name), `${JSON.stringify(search)} lists ${got.join(", ")}`);
    assert.ok(got.length <= 5, `${JSON.stringify(search)} lists ${got.length} rows`);
  }
  // Among other words a three-letter stem counts ("iot hubs"), a word ending
  // in "ss" keeps it, and a short word keeps its "s" ("aks" never turns into
  // "ak"). One-word plurals are covered by the test above.
  assert.equal(matchesSearch("Azure IoT Hub", "iot hubs"), true);
  assert.equal(matchesSearch("Azure Key Vault", "key vaultss"), false);
  assert.equal(matchesSearch("Azure Kubernetes Service", "azure aks"), false);
});

test("an alias word in a search of several words finds the service it means", () => {
  const names = publishedNames();
  const expected: Record<string, string> = {
    "azure acr": "Azure Container Registry",
    "azure vnets": "Azure Virtual Network",
    "azure vnet": "Azure Virtual Network",
    "aad premium": "Microsoft Entra ID",
    "azure vm": "Azure Virtual Machines",
  };
  for (const [search, name] of Object.entries(expected)) {
    const got = searchNamesFor(search, names);
    assert.ok(
      got.some((n) => n === name || n.startsWith(`${name} (`)),
      `${JSON.stringify(search)} lists ${got.join(", ")}`
    );
  }
  // The alias target is matched as whole words of the name, as alone.
  assert.ok(
    !searchNamesFor("azure vm", names).includes("Azure Virtual Machine Scale Sets"),
    "azure vm lists Azure Virtual Machine Scale Sets"
  );
  assert.equal(matchesSearch("Azure Advisor", "azure aad"), false);
  assert.equal(matchesSearch("Azure Kubernetes Service", "azure aks"), false);
});

test("a search with the other brand word finds the service", () => {
  const names = publishedNames();
  const expected: Record<string, string> = {
    "microsoft key vault": "Azure Key Vault",
    "azure entra id": "Microsoft Entra ID",
    "microsoft azure bastion": "Azure Bastion",
    "azure defender for cloud": "Microsoft Defender for Cloud",
    "microsoft cosmos db": "Azure Cosmos DB",
    "azure microsoft fabric": "Microsoft Fabric",
  };
  for (const [search, name] of Object.entries(expected)) {
    const got = searchNamesFor(search, names);
    assert.ok(
      got.some((n) => n === name || n.startsWith(`${name} (`)),
      `${JSON.stringify(search)} lists ${got.join(", ")}`
    );
    assert.ok(got.length <= 5, `${JSON.stringify(search)} lists ${got.length} rows`);
    // Every listed row holds each word of the search but a left-out brand word.
    const words = search
      .split(" ")
      .map(foldSearchText)
      .filter((w) => w !== "azure" && w !== "microsoft");
    for (const n of got) {
      assert.ok(
        words.every((w) => foldSearchText(n).includes(w)),
        `${JSON.stringify(search)} lists ${n}, which lacks a word of it`
      );
    }
  }
  // A left-out brand word never widens the rest beyond the starts of words:
  // "azure ad" keeps leaving out Microsoft Entra Domain Services ("entrADomain").
  assert.equal(matchesSearch("Microsoft Entra Domain Services", "azure ad"), false);
  assert.equal(matchesSearch("Microsoft Entra ID", "azure entra"), true);
  assert.equal(matchesSearch("Azure Key Vault", "microsoft keyvault"), true);
  assert.equal(matchesSearch("Azure Monitor", "microsoft monitors"), true);
  assert.equal(matchesSearch("Azure Key Vault", "microsoft vault key"), true);
  // A brand word the name holds counts as a remaining word ("microsoft azure"
  // lists the Azure rows), and a one-word brand search stays a substring match.
  assert.equal(matchesSearch("Azure Key Vault", "microsoft azure"), true);
  assert.equal(matchesSearch("Azure Key Vault", "microsoft"), false);
  assert.equal(matchesSearch("Microsoft Fabric", "azure"), false);
  assert.equal(matchesSearch("Microsoft Fabric", "azure microsoft"), true);
  assert.equal(matchesSearch("Azure Key Vault", "microsoft key vaultz"), false);
});

test("a search by a portal resource type name finds the service", () => {
  // People check coverage with the name the Azure portal, ARM or their bill
  // shows for the resource they deploy, not the published service name.
  const names = publishedNames();
  const expected: Record<string, string> = {
    "function app": "Azure Functions",
    "storage account": "Azure Storage: Blobs (incl. Azure Data Lake Storage Gen 2)",
    "log analytics workspace": "Azure Monitor",
    "Function App": "Azure Functions",
    "Storage account": "Azure Storage: Files",
    "Log Analytics workspace": "Azure Monitor",
  };
  for (const [search, name] of Object.entries(expected)) {
    const got = searchNamesFor(search, names);
    assert.ok(got.includes(name), `${JSON.stringify(search)} lists ${got.join(", ")}`);
  }
  // "virtual network gateway" lists the VPN Gateway row, not only NAT Gateway.
  assert.ok(searchNamesFor("virtual network gateway", names).includes("Azure VPN Gateway"));
});

test("a flexible server search lists only its database service", () => {
  const names = publishedNames();
  const services: Record<string, string> = {
    mysql: "Azure Database for MySQL",
    postgresql: "Azure Database for PostgreSQL",
  };
  for (const [engine, name] of Object.entries(services)) {
    for (const search of [
      `${engine} flexible server`,
      `azure database ${engine} flexible server`,
      `azure database for ${engine} flexible server`,
      `does azure database for ${engine} flexible server support hipaa`,
    ]) {
      assert.deepEqual(searchNamesFor(search, names), [name], search);
    }
  }
});

test("every search alias also lists its rows typed plural or with a brand word", () => {
  const names = publishedNames();
  for (const alias of Object.keys(SEARCH_ALIASES)) {
    const target = ` ${SEARCH_ALIASES[alias].toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
    const wanted = names.filter((name) =>
      ` ${name.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `.includes(target)
    );
    const branded = /^(azure|microsoft) /.test(alias);
    const typed = branded ? [] : [`azure ${alias}`, `microsoft ${alias}`];
    // A last word of two letters ("azure ad", "sql mi") has no plural to type.
    if (!alias.endsWith("s") && !/ [a-z]{2}$/.test(alias)) {
      const plural = /[^aeiou]y$/.test(alias)
        ? `${alias.slice(0, -1)}ies`
        : /(ch|sh|x)$/.test(alias)
          ? `${alias}es`
          : `${alias}s`;
      typed.push(plural);
      if (!branded) typed.push(`azure ${plural}`);
    }
    for (const search of typed) {
      const got = searchNamesFor(search, names);
      for (const name of wanted) {
        assert.ok(got.includes(name), `${JSON.stringify(search)} misses ${name}`);
      }
    }
  }
});

test("no alias lists more than 25 published rows", () => {
  const names = publishedNames();
  for (const alias of Object.keys(SEARCH_ALIASES)) {
    const got = searchNamesFor(alias, names);
    assert.ok(got.length > 0, `${alias} lists no published row`);
    assert.ok(got.length <= 25, `${alias} lists ${got.length} rows`);
  }
});

test("framework and cloud words are left out of a several-word search", () => {
  const names = publishedNames();
  const expected: Record<string, string> = {
    "key vault hipaa": "Azure Key Vault",
    "cosmos db gov": "Azure Cosmos DB",
    "key vault fedramp high": "Azure Key Vault",
    "Key Vault ISO 27001": "Azure Key Vault",
  };
  for (const [search, name] of Object.entries(expected)) {
    const got = searchNamesFor(search, names);
    assert.ok(got.includes(name), `${JSON.stringify(search)} lists ${got.join(", ")}`);
  }
  // A scope word alone is not dropped to an empty (match-all) search.
  assert.ok(searchNamesFor("hipaa key vault", names).length < names.length);
});

test("a framework or cloud beside a service lists what the service alone lists", () => {
  const names = publishedNames();
  const serviceAlone: Record<string, string> = {
    "storage account fedramp": "storage account",
    "storage account hipaa": "storage account",
    "function app hipaa": "function app",
    "sql database soc 2": "sql database",
    "key vault soc 2 type 2": "key vault",
    "key vault pci dss 4.0": "key vault",
    "cosmos db nist 800-53": "cosmos db",
    // The same in other spellings, positions and clouds.
    "SOC 2 Type II storage account": "storage account",
    "key vault PCI DSS v4.0.1": "key vault",
    "storage account azure government": "storage account",
    "virtual network gov": "virtual network",
    "openshift ens high": "openshift",
  };
  for (const [search, service] of Object.entries(serviceAlone)) {
    const alone = searchNamesFor(service, names);
    assert.ok(alone.length > 0, `${service} lists no published row`);
    assert.deepEqual(searchNamesFor(search, names), alone, search);
  }
  // A brand and a cloud with no service lists what the brand alone lists.
  assert.deepEqual(
    searchNamesFor("microsoft azure government", names),
    searchNamesFor("microsoft azure", names)
  );
  // Every framework of the matrix, typed by its full name.
  const alone = searchNamesFor("storage account", names);
  for (const label of Object.values(FRAMEWORK_FULL_NAMES)) {
    assert.deepEqual(searchNamesFor(`storage account ${label}`, names), alone, label);
  }
});

test("digits that belong to a name stay part of the search", () => {
  const names = publishedNames();
  const gen2 = "Azure Storage: Blobs (incl. Azure Data Lake Storage Gen 2)";
  for (const search of ["storage gen 2", "storage gen 2 hipaa", "soc 2 storage gen 2"]) {
    assert.deepEqual(searchNamesFor(search, names), [gen2], search);
  }
  // Another number after "gen", or one that follows no framework word, is not
  // left out, with or without a framework or cloud beside it.
  for (const search of [
    "storage gen 3",
    "storage gen 3 hipaa",
    "key vault 2",
    "key vault type 2",
    "key vault gov 2",
  ]) {
    assert.deepEqual(searchNamesFor(search, names), [], search);
  }
});

test("a service whose name holds a scope word is still found and listed first", () => {
  const names = publishedNames();
  const attestation = "Microsoft Azure Attestation";
  assert.deepEqual(searchNamesFor("attestation soc 2", names), [attestation]);
  assert.equal(searchNamesFor("azure attestation", names)[0], attestation);
  assert.equal(searchNamesFor("azure attestation soc 2", names)[0], attestation);
});

test("a short search stays inside the words of a name", () => {
  const names = publishedNames();
  const leftOut: Record<string, string[]> = {
    red: ["Azure DNS", "Azure DevOps", "Azure Digital Twins", "Azure Data Box"],
    redis: ["Azure Digital Twins"],
    db: [
      "Azure Load Balancer",
      "Azure SQL Server enabled by Azure Arc",
      "Azure SQL Managed Instance enabled by Azure Arc",
    ],
    ai: ["Microsoft Entra ID (Free and Premium P1 + P2)"],
    ip: ["Microsoft Foundry: Azure AI Personalizer"],
    dr: ["Azure Fluid Relay", "Azure Managed Redis"],
    "sql db": [
      "Azure SQL Server enabled by Azure Arc",
      "Azure SQL Managed Instance enabled by Azure Arc",
    ],
  };
  for (const [search, wrong] of Object.entries(leftOut)) {
    const got = searchNamesFor(search, names);
    for (const name of wrong) {
      assert.ok(names.includes(name), `${name} is not a published row`);
      assert.ok(!got.includes(name), `${JSON.stringify(search)} lists ${name}`);
    }
  }
  // A word inside one name word, and the name's words joined from the start
  // of one of them, still match.
  const kept: Record<string, string> = {
    red: "Azure Red Hat OpenShift",
    redis: "Azure Cache for Redis",
    db: "Azure Cosmos DB",
    ai: "Azure AI Search",
    ip: "Azure Public IP",
    keyvault: "Azure Key Vault",
    cosmosdb: "Azure Cosmos DB",
    loadbalancer: "Azure Load Balancer",
    appservice: "Azure App Service: Web Apps",
    devops: "Azure DevOps",
    redhat: "Azure Red Hat OpenShift",
    azurekeyvault: "Azure Key Vault",
  };
  for (const [search, name] of Object.entries(kept)) {
    assert.ok(names.includes(name), `${name} is not a published row`);
    const got = searchNamesFor(search, names);
    assert.ok(got.includes(name), `${JSON.stringify(search)} lists ${got.join(", ")}`);
  }
});

const keyVault = "Azure Key Vault";
const cosmosDb = "Azure Cosmos DB";

test("a search naming several services lists each of them in the order typed", () => {
  const names = publishedNames();
  for (const search of [
    "key vault, cosmos db",
    "key vault,cosmos db",
    "key vault; cosmos db",
    "key vault & cosmos db",
    "key vault + cosmos db",
    "key vault / cosmos db",
    "key vault and cosmos db",
    "Key Vault AND Cosmos DB",
    "key vault or cosmos db",
    "key vault, and cosmos db,",
  ]) {
    assert.deepEqual(searchNamesFor(search, names), [keyVault, cosmosDb], search);
  }
  assert.deepEqual(searchNamesFor("cosmos db, key vault", names), [cosmosDb, keyVault]);
});

test("aliases, plurals and framework words work inside each part of a list", () => {
  const names = publishedNames();
  // Each part lists what it lists alone, one after the other.
  const lists: Record<string, string[]> = {
    "aks and acr": ["aks", "acr"],
    "vm, vnet, load balancer": ["vm", "vnet", "load balancer"],
    "key vaults, event hubs": ["key vaults", "event hubs"],
    "cosmos db and sql database hipaa": ["cosmos db", "sql database"],
    "key vault soc 2, cosmos db": ["key vault", "cosmos db"],
  };
  for (const [search, parts] of Object.entries(lists)) {
    const alone = parts.map((part) => searchNamesFor(part, names));
    for (const rows of alone) assert.ok(rows.length > 0, search);
    assert.deepEqual(searchNamesFor(search, names), [...new Set(alone.flat())], search);
  }
  const three = searchNamesFor("vm, vnet, load balancer", names);
  for (const name of [
    "Azure Virtual Machines (incl. Reserved Instances)",
    "Azure Virtual Network",
    "Azure Load Balancer",
  ]) {
    assert.ok(three.includes(name), `lists ${three.join(", ")}`);
  }
});

test("a name that holds its own separator is found whole, not split", () => {
  const names = publishedNames();
  assert.deepEqual(searchNamesFor("quota+ usage", names), ["Azure Quota+ Usage Blade"]);
  assert.deepEqual(searchNamesFor("free and premium p1 + p2", names), [
    "Microsoft Entra ID (Free and Premium P1 + P2)",
  ]);
});

test("a part that names no service adds nothing to a list", () => {
  const names = publishedNames();
  for (const search of [
    "key vault, no such service, cosmos db",
    // Only a framework, a cloud, a brand or a number.
    "key vault, cosmos db, hipaa",
    "key vault, cosmos db, azure government",
    "key vault, cosmos db, gov",
    "key vault, cosmos db, K-ISMS",
    "key vault, cosmos db, CSA STAR Attestation",
    "key vault, cosmos db SOC 1/2/3",
    "key vault, cosmos db ISO 9001, 22301, 20000-1",
  ]) {
    assert.deepEqual(searchNamesFor(search, names), [keyVault, cosmosDb], search);
  }
  // Azure Attestation is a service: its part of a list keeps its row.
  assert.deepEqual(searchNamesFor("key vault, cosmos db, attestation", names), [
    keyVault,
    cosmosDb,
    "Microsoft Azure Attestation",
  ]);
  for (const search of ["no such service", "nothing here, nor there", "hipaa, fedramp"]) {
    assert.deepEqual(searchNamesFor(search, names), [], search);
  }
});

test("a question about a service lists what the service alone does", () => {
  const names = publishedNames();
  const questions: Record<string, string> = {
    "is key vault hipaa compliant": "key vault",
    "Is Key Vault HIPAA compliant?": "key vault",
    "does cosmos db support fedramp": "cosmos db",
    "which storage account is iso 27001 certified": "storage account",
    "is aks soc 2 type 2 compliant": "aks",
    "are event hubs compliant": "event hubs",
    // The question is read whole before it is split as a list.
    "is key vault soc 1/2/3 compliant": "key vault",
  };
  for (const [question, service] of Object.entries(questions)) {
    const alone = searchNamesFor(service, names);
    assert.ok(alone.length > 0, service);
    assert.deepEqual(searchNamesFor(question, names), alone, question);
  }
});

test("a question naming several services lists each of them", () => {
  const names = publishedNames();
  for (const search of [
    "is key vault, cosmos db compliant",
    "are key vault and cosmos db hipaa compliant?",
    "does key vault support hipaa, and cosmos db",
    "is key vault or cosmos db fedramp certified",
  ]) {
    assert.deepEqual(searchNamesFor(search, names), [keyVault, cosmosDb], search);
  }
});

test("question words that belong to a name, or name no service, are not left out", () => {
  const names = publishedNames();
  assert.deepEqual(searchNamesFor("extended support", names), [
    "Azure Cloud Services (Extended Support)",
  ]);
  for (const search of [
    "which services are hipaa compliant",
    "which services support hipaa and fedramp",
    "is no such service compliant",
  ]) {
    assert.deepEqual(searchNamesFor(search, names), [], search);
  }
  // A part of a list that holds only question words adds nothing, though
  // "are" is in the name of the VMWare rows.
  assert.deepEqual(searchNamesFor("key vault, cosmos db, are compliant", names), [
    keyVault,
    cosmosDb,
  ]);
});

test("an everyday question lists the service it names, whatever words are around it", () => {
  const names = publishedNames();
  const aks = "Azure Kubernetes Service (AKS)";
  const questions: Record<string, string[]> = {
    "would key vault satisfy hipaa": [keyVault],
    "key vault hipaa please": [keyVault],
    "does our cosmos db setup comply with hipaa": [cosmosDb],
    "who audits key vault": [keyVault],
    "is key vault still hipaa compliant": [keyVault],
    "are key vault and cosmos db both hipaa compliant": [keyVault, cosmosDb],
    "key vault compliance documentation": [keyVault],
    "is key vault certified against iso 27001": [keyVault],
    "could i run hipaa workloads on aks": [aks],
    // What "azure functions" alone lists.
    "does azure functions fall under hipaa": [
      "Azure Functions",
      "Azure Network Function Manager",
    ],
    "check key vault": [keyVault],
    "key vault compliance details": [keyVault],
    "is the key vault hipaa compliant": [keyVault],
    "compare key vault and cosmos db": [keyVault, cosmosDb],
    "is acr soc 2 compliant or not": ["Azure Container Registry"],
    "what does hipaa say about azure backup": ["Azure Backup"],
    "is it safe to keep health data in databricks": ["Azure Databricks"],
  };
  for (const [question, expected] of Object.entries(questions)) {
    assert.deepEqual(searchNamesFor(question, names), expected, question);
  }
});

test("a question about something the matrix does not publish lists nothing", () => {
  const names = publishedNames();
  for (const search of [
    "no such service",
    "is the aws lambda hipaa compliant",
    "google kubernetes engine hipaa",
    "is google cloud functions soc 2 certified",
    "which services are hipaa compliant",
    // One-word names that are ordinary words count only beside "azure".
    "what is your backup policy",
  ]) {
    assert.deepEqual(searchNamesFor(search, names), [], search);
  }
  // Beside another vendor, the service typed with its brand still counts.
  assert.deepEqual(searchNamesFor("moving from aws to azure key vault", names), [keyVault]);
});

test("a leading \"for\" does not narrow Azure SQL to the databases named \"for\"", () => {
  const names = publishedNames();
  const sql = searchNamesFor("azure sql", names);
  assert.ok(sql.includes("Azure SQL Database"));
  for (const search of [
    "for azure sql",
    "certifications for azure sql",
    "compliance for azure sql",
    "hipaa for azure sql",
    "soc 2 for azure sql",
  ]) {
    assert.deepEqual(searchNamesFor(search, names), sql, search);
  }
  // "for" inside a published name still counts.
  assert.deepEqual(searchNamesFor("database for mysql", names), [
    "Azure Database for MySQL",
  ]);
  assert.deepEqual(searchNamesFor("azure for education", names), [
    "Azure for Education",
  ]);
  assert.deepEqual(searchNamesFor("for education", names), ["Azure for Education"]);
});

test("a question keeps a service the compliance filter hides hidden", () => {
  const services: ServiceEntry[] = ["Azure Key Vault", "Azure Cosmos DB"].map(
    (serviceName, i) => ({
      serviceName,
      azure: Object.fromEntries(
        FRAMEWORK_KEYS.map((k) => [k, i === 0])
      ) as unknown as ComplianceFrameworks,
      azureGovernment: Object.fromEntries(
        FRAMEWORK_KEYS.map((k) => [k, false])
      ) as unknown as ComplianceFrameworks,
    })
  );
  const ask = (search: string, filter: "compliant" | "none") =>
    filterServices(services, search, "azure", filter, visibleFrameworks("azure", "all")).map(
      (s) => s.serviceName
    );
  assert.deepEqual(ask("is key vault hipaa compliant", "none"), []);
  assert.deepEqual(ask("is key vault hipaa compliant", "compliant"), [keyVault]);
  assert.deepEqual(ask("is key vault, cosmos db compliant", "none"), [cosmosDb]);
});

test("a list of services never repeats a row", () => {
  const names = publishedNames();
  assert.deepEqual(searchNamesFor("key vault, keyvault and cosmos db", names), [
    keyVault,
    cosmosDb,
  ]);
  // "storage" also lists the Files row that "azure storage: files" names.
  const got = searchNamesFor("azure storage: files, storage", names);
  assert.equal(got[0], "Azure Storage: Files");
  assert.equal(new Set(got).size, got.length);
});

test("the compliance filter hides rows of a list and never causes a split", () => {
  const flags = (on: boolean) =>
    Object.fromEntries(FRAMEWORK_KEYS.map((k) => [k, on])) as unknown as ComplianceFrameworks;
  const row = (serviceName: string, on: boolean): ServiceEntry => ({
    serviceName,
    azure: flags(on),
    azureGovernment: flags(on),
  });
  const services = [
    row("Azure Quota+ Usage Blade", false),
    row("Azure Quota Reports", true),
    row(keyVault, true),
    row(cosmosDb, false),
  ];
  const list = (search: string, compliance: "all" | "compliant" | "none") =>
    filterServices(services, search, "azure", compliance, ["hipaaBaa"]).map(
      (s) => s.serviceName
    );
  // Found whole but hidden by the filter: empty, not the "quota" part's rows.
  assert.deepEqual(list("quota+ usage", "all"), ["Azure Quota+ Usage Blade"]);
  assert.deepEqual(list("quota+ usage", "compliant"), []);
  // The filter still applies to each part of a list.
  assert.deepEqual(list("key vault, cosmos db", "compliant"), [keyVault]);
  assert.deepEqual(list("key vault, cosmos db", "none"), [cosmosDb]);
});

const isoColumns = ["iso27001_27018", "iso27017", "iso27701", "iso9001_22301_20000"];

test("a search names the matrix frameworks typed in it", () => {
  const expected: Record<string, string[]> = {
    "key vault hipaa": ["hipaaBaa"],
    "is key vault hipaa compliant": ["hipaaBaa"],
    "hipaa baa": ["hipaaBaa"],
    hitrust: ["hitrust"],
    "PCI DSS v4.0": ["pciDss"],
    "pci 3ds": ["pci3ds"],
    pci: ["pci3ds", "pciDss"],
    "key vault iso 27001": ["iso27001_27018"],
    "ISO/IEC 27001:2022": ["iso27001_27018"],
    iso27001: ["iso27001_27018"],
    "iso 27017": ["iso27017"],
    "iso 20000-1": ["iso9001_22301_20000"],
    iso: isoColumns,
    "iso 2700": isoColumns,
    "SOC 2 Type II storage account": ["soc1_2_3"],
    soc2: ["soc1_2_3"],
    "csa star": ["csaStarCertification", "csaStarAttestation"],
    "csa star attestation": ["csaStarAttestation"],
    c5: ["germanyC5"],
    irap: ["australiaIrap"],
    mtcs: ["singaporeMtcsLevel3"],
    "openshift ens high": ["spainEnsHigh"],
    "k-isms": ["kIsms"],
    "gsma sas-sm": ["gsmaSasSm"],
    "hipaa and hitrust": ["hipaaBaa", "hitrust"],
  };
  for (const [search, columns] of Object.entries(expected)) {
    assert.deepEqual(searchedFrameworks(search), { columns, noColumn: [] }, search);
  }
  // Every framework by its full name.
  for (const key of FRAMEWORK_KEYS) {
    const search = `key vault ${FRAMEWORK_FULL_NAMES[key]}`;
    assert.deepEqual(searchedFrameworks(search).columns, [key], search);
  }
});

test("a search without a framework names none", () => {
  for (const search of [
    "",
    "key vault",
    "azure attestation",
    "data lake gen 2",
    "high performance",
    ...publishedNames(),
  ]) {
    assert.deepEqual(searchedFrameworks(search), { columns: [], noColumn: [] }, search);
  }
});

test("a search names the frameworks the matrix has no column for", () => {
  const expected: Record<string, string[]> = {
    "key vault fedramp high": ["FedRAMP"],
    "gdpr sql database": ["GDPR"],
    "dod il5": ["DoD IL5"],
    "iso 42001": ["ISO 42001"],
  };
  for (const [search, noColumn] of Object.entries(expected)) {
    assert.deepEqual(searchedFrameworks(search), { columns: [], noColumn }, search);
  }
});

test("an untouched menu follows the framework the search names", () => {
  const hipaa = shownColumns("azure", null, "key vault hipaa");
  assert.deepEqual(hipaa.frameworks, ["hipaaBaa"]);
  assert.equal(hipaa.menu, "hipaaBaa");
  assert.equal(columnsFileKey(hipaa), "hipaaBaa");
  assert.deepEqual(columnsNote("azure", hipaa), {
    text: "Showing HIPAA BAA because your search names it.",
    switchTo: null,
  });

  const pci = shownColumns("azure", null, "key vault pci");
  assert.deepEqual(pci.frameworks, ["pci3ds", "pciDss"]);
  assert.equal(pci.menu, "searched");
  assert.equal(columnsFileKey(pci), "pci3ds-pciDss");
  assert.equal(
    columnsNote("azure", pci)?.text,
    "Showing PCI 3DS and PCI DSS because your search names them."
  );
});

test("a search without a framework keeps Germany C5 and shows no note", () => {
  for (const search of ["", "key vault", "azure attestation"]) {
    const shown = shownColumns("azure", null, search);
    assert.deepEqual(shown.frameworks, ["germanyC5"], search);
    assert.equal(shown.menu, "germanyC5");
    assert.equal(columnsNote("azure", shown), null);
  }
});

test("a picked or linked framework is kept, and the note offers the searched one", () => {
  const c5 = shownColumns("azure", "germanyC5", "key vault hipaa");
  assert.deepEqual(c5.frameworks, ["germanyC5"]);
  assert.equal(c5.menu, "germanyC5");
  const note = columnsNote("azure", c5);
  assert.match(note?.text ?? "", /^The column shown is DE C5, .* names HIPAA BAA\.$/);
  assert.equal(note?.switchTo, "HIPAA BAA");

  // One of two searched frameworks picked: the button shows both.
  const one = shownColumns("azure", "hipaaBaa", "hipaa hitrust");
  assert.deepEqual(one.frameworks, ["hipaaBaa"]);
  assert.equal(columnsNote("azure", one)?.switchTo, "HIPAA BAA and HITRUST");

  // The picked one is the searched one, or "all" already shows it.
  for (const picked of ["hipaaBaa", "all"] as const) {
    const shown = shownColumns("azure", picked, "key vault hipaa");
    assert.deepEqual(shown.frameworks, visibleFrameworks("azure", picked));
    assert.equal(columnsNote("azure", shown), null, picked);
  }
});

test("a searched framework the cloud does not audit is never an all-dash column", () => {
  const irap = shownColumns("gov", null, "key vault irap");
  assert.deepEqual(irap.frameworks, appendixB);
  assert.equal(irap.menu, "all");
  assert.match(
    columnsNote("gov", irap)?.text ?? "",
    /IRAP is not audited for Azure Government, so all audited frameworks are shown\.$/
  );

  // Another searched framework that is audited is shown alone.
  const both = shownColumns("gov", null, "irap c5");
  assert.deepEqual(both.frameworks, ["germanyC5"]);
  assert.match(columnsNote("gov", both)?.text ?? "", /IRAP is not audited/);

  // A picked column stays, and the note says which one it is.
  const picked = shownColumns("gov", "iso27017", "irap");
  assert.deepEqual(picked.frameworks, ["iso27017"]);
  assert.match(columnsNote("gov", picked)?.text ?? "", /The column shown is ISO 27017\.$/);
});

test("a searched framework without a column says so and names the column shown", () => {
  const fedramp = shownColumns("azure", null, "key vault fedramp");
  assert.deepEqual(fedramp.frameworks, ["germanyC5"]);
  assert.deepEqual(columnsNote("azure", fedramp), {
    text: "The matrix has no column for FedRAMP. The column shown is DE C5.",
    switchTo: null,
  });
  const both = shownColumns("azure", null, "gdpr hipaa");
  assert.equal(
    columnsNote("azure", both)?.text,
    "Showing HIPAA BAA because your search names it. The matrix has no column for GDPR."
  );
});

const publishedServices = (
  JSON.parse(
    readFileSync(new URL("../../../data/azure-compliance.json", import.meta.url), "utf8")
  ) as { services: ServiceEntry[] }
).services;

/** The rows the page shows for a search, with the columns it chooses. */
function rowsFor(
  search: string,
  cloud: "azure" | "gov" = "azure",
  filter: "all" | "compliant" | "partial" | "none" = "all"
): string[] {
  const { frameworks } = shownColumns(cloud, null, search);
  return filterServices(publishedServices, search, cloud, filter, frameworks).map(
    (s) => s.serviceName
  );
}

/** The published services whose flags in a cloud pass a test, in data order. */
function servicesWhere(
  passes: (flags: ComplianceFrameworks) => boolean,
  cloud: "azure" | "gov" = "azure"
): string[] {
  const names = publishedServices
    .filter((s) => passes(cloud === "azure" ? s.azure : s.azureGovernment))
    .map((s) => s.serviceName);
  assert.ok(names.length > 0);
  return names;
}

test("a search that names only a framework lists exactly the services ticked for it", () => {
  const searches: Record<string, FrameworkKey> = {
    hipaa: "hipaaBaa",
    "pci dss": "pciDss",
    "soc 2": "soc1_2_3",
    "soc 1, 2 and 3": "soc1_2_3",
    "which services are hipaa compliant": "hipaaBaa",
    "hipaa compliant services": "hipaaBaa",
    "everything with iso 27701": "iso27701",
    "who has iso 9001": "iso9001_22301_20000",
    "which services can i use for hipaa": "hipaaBaa",
    "how many services are hipaa compliant": "hipaaBaa",
    "what's hipaa compliant": "hipaaBaa",
    "what\u2019s hipaa compliant": "hipaaBaa",
    "which services are hipaa compliant or not": "hipaaBaa",
    "which services have soc 2 attestation": "soc1_2_3",
  };
  for (const [search, key] of Object.entries(searches)) {
    assert.deepEqual(rowsFor(search), servicesWhere((f) => f[key]), search);
  }
});

test("every framework's label and full name list its services", () => {
  for (const key of cloudFrameworks("azure")) {
    for (const name of [FRAMEWORK_LABELS[key], FRAMEWORK_FULL_NAMES[key]]) {
      assert.deepEqual(rowsFor(name), servicesWhere((f) => f[key]), name);
    }
  }
});

test("a framework search lists the services of the chosen cloud", () => {
  for (const search of ["hipaa", "which azure government services are hipaa compliant"]) {
    assert.deepEqual(
      rowsFor(search, "gov"),
      servicesWhere((f) => f.hipaaBaa, "gov"),
      search
    );
  }
  assert.deepEqual(
    rowsFor("services without hipaa", "gov"),
    servicesWhere((f) => !f.hipaaBaa, "gov")
  );
  // Not audited there, which is not the same as not covered.
  assert.deepEqual(rowsFor("k-isms", "gov"), []);
  assert.deepEqual(rowsFor("services without k-isms", "gov"), []);
});

test("the compliance filter chooses from every service in a framework search", () => {
  assert.deepEqual(rowsFor("hipaa", "azure", "none"), servicesWhere((f) => !f.hipaaBaa));
  assert.deepEqual(rowsFor("hipaa", "azure", "compliant"), servicesWhere((f) => f.hipaaBaa));
  assert.deepEqual(
    rowsFor("hipaa and pci dss", "azure", "partial"),
    servicesWhere((f) => f.hipaaBaa !== f.pciDss)
  );
});

test("several frameworks are all needed, unless 'or' stands between them", () => {
  const both = servicesWhere((f) => f.hipaaBaa && f.pciDss);
  assert.deepEqual(rowsFor("hipaa and pci dss"), both);
  assert.deepEqual(rowsFor("hipaa & pci dss"), both);
  // A family name is met by any of its columns.
  assert.deepEqual(rowsFor("pci"), servicesWhere((f) => f.pci3ds || f.pciDss));
  assert.deepEqual(
    rowsFor("k-isms and pci"),
    servicesWhere((f) => f.kIsms && (f.pci3ds || f.pciDss))
  );
  assert.deepEqual(rowsFor("k-isms or pci dss"), servicesWhere((f) => f.kIsms || f.pciDss));
  // No column can show a service has FedRAMP too.
  assert.deepEqual(rowsFor("hipaa and fedramp"), []);
});

test("a negated framework search never lists the covered services", () => {
  const without = servicesWhere((f) => !f.hipaaBaa);
  for (const search of [
    "which services are not hipaa compliant",
    "services without hipaa",
    "not hipaa compliant",
    "which services aren't hipaa compliant",
    "what can\u2019t i use for hipaa",
    "services hipaa does not cover",
    "services not yet hipaa compliant",
    "non-hipaa services",
  ]) {
    assert.deepEqual(rowsFor(search), without, search);
    // The filter cannot turn the question around.
    assert.deepEqual(rowsFor(search, "azure", "compliant"), [], search);
  }
  assert.deepEqual(rowsFor("k-isms but not pci 3ds"), servicesWhere((f) => f.kIsms && !f.pci3ds));
  assert.deepEqual(
    rowsFor("neither hipaa nor pci dss"),
    servicesWhere((f) => !f.hipaaBaa && !f.pciDss)
  );
  // Unclear or unknown wordings list nothing rather than the opposite.
  for (const search of [
    "services yet to get hipaa",
    "not without hipaa",
    "without hipaa and with pci dss",
    "hipaa is not covered and pci dss is covered",
  ]) {
    assert.deepEqual(rowsFor(search), [], search);
  }
});

test("a service, another vendor or a framework without a column is no framework request", () => {
  const searches: Record<string, string[]> = {
    "key vault hipaa": ["Azure Key Vault"],
    "azure attestation hipaa": ["Microsoft Azure Attestation"],
    "soc 2 attestation": ["Microsoft Azure Attestation"],
    "soc 2 storage gen 2": ["Azure Storage: Blobs (incl. Azure Data Lake Storage Gen 2)"],
    "which aws services are hipaa compliant": [],
    "google cloud hipaa": [],
    fedramp: [],
    "which services are fedramp compliant": [],
  };
  for (const [search, rows] of Object.entries(searches)) {
    assert.deepEqual(rowsFor(search), rows, search);
  }
  assert.equal(rowsFor("service bus hipaa")[0], "Azure Service Bus");
});

test("a follow-up question about 'it' adds no services of its own", () => {
  for (const search of [
    "is key vault hipaa compliant and does it have soc 2",
    "key vault hipaa and is it fedramp authorized",
    "does key vault have hipaa and does it have iso 27001",
  ]) {
    assert.deepEqual(rowsFor(search), ["Azure Key Vault"], search);
  }
});

test("a search of only blanks lists every service", () => {
  const services = (
    JSON.parse(
      readFileSync(
        new URL("../../../data/azure-compliance.json", import.meta.url),
        "utf8"
      )
    ) as { services: ServiceEntry[] }
  ).services;
  for (const blank of [" ", "  ", "\t", "\u00a0", " \n "]) {
    assert.equal(
      filterServices(services, blank, "azure", "all", ["germanyC5"]).length,
      services.length,
      JSON.stringify(blank)
    );
    assert.equal(matchesSearch("Azure Key Vault", blank), true);
  }
});

test("hipaa azure government shows the gov cloud and its HIPAA services", () => {
  // No fixed count: the weekly sync changes how many services are ticked.
  const covered = servicesWhere((f) => f.hipaaBaa, "gov");
  assert.notDeepEqual(covered, servicesWhere((f) => f.hipaaBaa, "azure"));
  for (const search of [
    "hipaa azure government",
    "hipaa services in azure government",
    "HIPAA Gov",
    "hipaa govcloud",
    "hipaa usgov",
    "hipaa us government",
    "hipaa government cloud",
    "which government cloud services are hipaa compliant",
  ]) {
    const cloud = shownCloud(null, search);
    assert.equal(cloud, "gov", search);
    assert.deepEqual(rowsFor(search, cloud), covered, search);
  }
});

test("a search that names only the Government cloud lists its whole view", () => {
  const all = publishedServices.map((s) => s.serviceName);
  for (const search of [
    "azure government", "government", "gov", "govcloud", "usgov", "us gov",
    "azure government cloud", "gov cloud services",
    "which services are in azure government",
  ]) {
    assert.equal(shownCloud(null, search), "gov", search);
    assert.deepEqual(rowsFor(search, "gov"), all, search);
  }
  // A service beside the cloud is still looked for.
  const services: Record<string, string> = {
    "key vault us gov": "Azure Key Vault",
    "government cloud key vault": "Azure Key Vault",
    "gov cloud shell": "Azure Cloud Shell",
    "azure government attestation": "Microsoft Azure Attestation",
  };
  for (const [search, service] of Object.entries(services)) {
    assert.equal(shownCloud(null, search), "gov", search);
    assert.deepEqual(rowsFor(search, "gov"), [service], search);
  }
});

test("a search without a cloud word, or with one inside a word, keeps the chosen cloud", () => {
  for (const search of [
    "", "hipaa", "key vault", "azure", "governance", "purview governance",
    "Microsoft Purview (Governance)", "nongovernmental", "azure commercial",
  ]) {
    assert.equal(searchedCloud(search), null, search);
    assert.equal(shownCloud(null, search), "azure", search);
    assert.equal(shownCloud("gov", search), "gov", search);
  }
});

test("a search that leaves the Government cloud out keeps the chosen cloud", () => {
  for (const search of [
    "not in government",
    "hipaa not in government",
    "hipaa but not in the azure government cloud",
    "services that aren't in azure government",
    "key vault not available in gov",
    "non-government hipaa",
    "hipaa without azure government",
    "hipaa except us gov",
    "hipaa outside of government",
    "hipaa other than government",
    "everything but government",
    "don't show government",
    "hipaa, government excluded",
    "not in commercial or government",
    // Both clouds: the matrix shows one at a time.
    "hipaa commercial vs government",
  ]) {
    assert.equal(searchedCloud(search), null, search);
    assert.equal(shownCloud(null, search), "azure", search);
    assert.equal(shownCloud("gov", search), "gov", search);
  }
});

test("a negation about something else still names the Government cloud", () => {
  for (const search of [
    "services without hipaa in azure government",
    "azure government services not hipaa compliant",
    "hipaa not covered in azure government",
  ]) {
    assert.equal(searchedCloud(search), "gov", search);
    assert.deepEqual(
      rowsFor(search, "gov"),
      servicesWhere((f) => !f.hipaaBaa, "gov"),
      search
    );
  }
  for (const search of [
    "is key vault hipaa compliant or not in government",
    "government not commercial",
    "not in azure, in government",
    "not commercial but government",
  ]) {
    assert.equal(searchedCloud(search), "gov", search);
  }
});

test("a picked cloud wins over the searched one, and the note offers the other", () => {
  const search = "hipaa azure government";
  assert.equal(shownCloud("azure", search), "azure");
  assert.deepEqual(cloudNote("azure", search), {
    text: "The cloud shown is Azure, picked with the toggle or set by the link. Your search names Azure Government.",
    switchTo: "Azure Government",
  });
  assert.deepEqual(cloudNote(null, search), {
    text: "Showing Azure Government because your search names it.",
    switchTo: null,
  });
  assert.equal(cloudNote("gov", search), null);
  // Clearing the cloud's words goes back to the cloud shown before them.
  assert.equal(shownCloud(null, "hipaa"), "azure");
  assert.equal(cloudNote(null, "hipaa"), null);
  assert.equal(cloudNote("azure", "hipaa not in government"), null);
});
