import type {
  CloudToggle,
  ComplianceFilter,
  FrameworkKey,
  ReportFilter,
  ServiceEntry,
} from "@/types/compliance";
import {
  AZURE_AUDITED_FRAMEWORKS,
  FRAMEWORK_KEYS,
  GOV_AUDITED_FRAMEWORKS,
} from "@/lib/constants";

/**
 * The frameworks the source audits in a cloud, in FRAMEWORK_KEYS order:
 * the 16 Appendix A columns for Azure, the 11 Appendix B columns for Azure
 * Government.
 */
export function cloudFrameworks(cloud: CloudToggle): FrameworkKey[] {
  const audited =
    cloud === "azure" ? AZURE_AUDITED_FRAMEWORKS : GOV_AUDITED_FRAMEWORKS;
  return FRAMEWORK_KEYS.filter((k) => audited.includes(k));
}

/** The cloud's name and the appendix of the source that audits it. */
export function cloudSource(cloud: CloudToggle): {
  name: string;
  appendix: string;
} {
  return cloud === "azure"
    ? { name: "Azure", appendix: "Appendix A" }
    : { name: "Azure Government", appendix: "Appendix B" };
}

/** The frameworks of FRAMEWORK_KEYS the source does not audit in a cloud. */
export function unauditedFrameworks(cloud: CloudToggle): FrameworkKey[] {
  const audited = cloudFrameworks(cloud);
  return FRAMEWORK_KEYS.filter((k) => !audited.includes(k));
}

/**
 * The framework filter the matrix applies in a cloud: the one asked for, or
 * "all" when the source does not audit that framework in this cloud (an
 * all-dash column would read as "covered nowhere", which the source does not say).
 */
export function effectiveReport(
  cloud: CloudToggle,
  report: ReportFilter
): ReportFilter {
  if (report === "all") return "all";
  return cloudFrameworks(cloud).includes(report) ? report : "all";
}

/**
 * The framework columns the matrix shows, counts and exports for a cloud and
 * framework filter.
 */
export function visibleFrameworks(
  cloud: CloudToggle,
  report: ReportFilter
): FrameworkKey[] {
  const effective = effectiveReport(cloud, report);
  return effective === "all" ? cloudFrameworks(cloud) : [effective];
}

/**
 * Folds a search text or a service name for matching: lower case, with
 * everything but letters and digits removed, so "Key Vault", "keyvault" and
 * "key-vault" all read "keyvault".
 */
export function foldSearchText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Common and former names people search by that are not part of the
 * published service name, each mapped to the part of the name it means.
 * A key is matched folded (see foldSearchText); its target is matched as
 * whole words of the name (case and punctuation aside), so "vm" finds
 * "Virtual Machines" but not "Virtual Machine Scale Sets". Its first part is
 * kept in step with the alias table of internal/normalizer/normalizer.go; the
 * rest holds the abbreviations Azure users type daily ("acr", "avd") and the
 * former product names ("form recognizer", "azure stack hci") that the sync
 * never sees, because Microsoft's report only prints the current name. Every
 * target must be whole words of a published name in data/azure-compliance.json.
 */
export const SEARCH_ALIASES: Readonly<Record<string, string>> = {
  "file storage": "Azure Files",
  vnet: "Virtual Network",
  vm: "Virtual Machines",
  vms: "Virtual Machines",
  aad: "Entra ID",
  "azure ad": "Entra ID",
  "azure active directory": "Entra ID",
  "cognitive search": "AI Search",
  "azure cognitive search": "AI Search",
  "azure search": "AI Search",
  aci: "Container Instances",
  // Abbreviations and former names the published report never prints.
  acr: "Container Registry",
  apim: "API Management",
  aca: "Container Apps",
  afd: "Front Door",
  cdn: "Content Delivery Network",
  waf: "Web Application Firewall",
  mfa: "Multi-Factor Authentication",
  adf: "Data Factory",
  adx: "Data Explorer",
  kusto: "Data Explorer",
  asr: "Site Recovery",
  avd: "Virtual Desktop",
  wvd: "Virtual Desktop",
  "windows virtual desktop": "Virtual Desktop",
  aro: "Red Hat OpenShift",
  avs: "VMWare Solution",
  arm: "Resource Manager",
  vmss: "Virtual Machine Scale Sets",
  "blob storage": "Blobs",
  adls: "Blobs",
  "form recognizer": "Document Intelligence",
  "azure security center": "Defender for Cloud",
  "security center": "Defender for Cloud",
  "computer vision": "Azure Vision",
  "text analytics": "Azure Language",
  luis: "Language Understanding",
  "azure ad b2c": "Active Directory B2C",
  "aad b2c": "Active Directory B2C",
  "azure ad domain services": "Entra Domain Services",
  aadds: "Entra Domain Services",
  "azure bot service": "AI Bot Service",
  "azure video indexer": "Video Indexer",
  "azure purview": "Microsoft Purview",
  "azure cost management": "Cost Management",
  "azure spring cloud": "Spring Apps",
  "azure stack hci": "Azure Local",
  "trusted signing": "Artifact Signing",
  "microsoft sentinel": "Sentinel",
  "sql mi": "SQL Managed Instance",
  // Resource-type names from the Azure portal and ARM: what a person sees on
  // the resource they deploy (or on their bill), mapped to the published name.
  "function app": "Functions",
  "storage account": "Storage",
  "log analytics workspace": "Monitor",
  "application insights": "Monitor",
  "private endpoint": "Private Link",
  "dns zone": "DNS",
  "automation account": "Automation",
  "public ip address": "Public IP",
  "network security group": "Virtual Network",
  "route table": "Virtual Network",
  "event hubs namespace": "Event Hubs",
  "service bus namespace": "Service Bus",
  "notification hub namespace": "Notification Hubs",
  "azure cosmos db account": "Cosmos DB",
  "virtual network gateway": "VPN Gateway",
  "managed identity": "Entra ID",
  "azure database for postgresql flexible server": "Database for PostgreSQL",
  "azure database for mysql flexible server": "Database for MySQL",
  "container apps environment": "Container Apps",
  "api management service": "API Management",
  "traffic manager profile": "Traffic Manager",
  "search service": "AI Search",
  "synapse workspace": "Synapse Analytics",
  "azure databricks service": "Databricks",
  "batch account": "Batch",
  "event grid topic": "Event Grid",
  "backup vault": "Backup",
  "data explorer cluster": "Data Explorer",
  "machine learning workspace": "Machine Learning",
  "purview account": "Microsoft Purview",
};

/** Lower case with every run of non-letters/digits as one space, padded. */
function searchWords(text: string): string {
  return ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
}

const FOLDED_ALIASES: ReadonlyMap<string, string> = new Map(
  Object.entries(SEARCH_ALIASES).map(([alias, target]) => [
    foldSearchText(alias),
    searchWords(target),
  ])
);

/**
 * The singular a search word may stand for: the word without its final "s"
 * when it ends in a single "s" and at least minStem letters and digits remain
 * ("monitors" -> "monitor"), or with its final "ies" read as "y" ("registries"
 * -> "registry", "policies" -> "policy"), or without its final "es" after ch, sh, x
 * or z ("batches" -> "batch", "boxes" -> "box"). Words ending in "ss"
 * ("access") keep their "s".
 * A word among others is narrowed by them, so it may leave three ("iot hubs"
 * finds "Azure IoT Hub"); a word alone needs four, so "logs" never widens to
 * every name holding "log" and "aks" never to every name holding "ak".
 */
function singularStem(word: string, minStem: number): string | undefined {
  if (!word.endsWith("s") || word.endsWith("ss")) return undefined;
  const stem = word.endsWith("ies")
    ? `${word.slice(0, -3)}y`
    : /(ch|sh|x|z)es$/.test(word)
      ? word.slice(0, -2)
      : word.slice(0, -1);
  return stem.length >= minStem ? stem : undefined;
}

/**
 * Whether a service name answers a search text: the text (any case) is part
 * of the name, or the folded text is in the name's words, or the folded
 * text is a known alias whose target words are in the name, or the text has
 * two or more words (lower case, letters and digits only) and each of them is
 * in the name's words, in any order and with other words left out
 * ("redis cache" finds "Azure Cache for Redis"). A folded text or word is in
 * the name's words when it is part of one word of the name ("vault", "aul"),
 * or when it starts the name's words joined from the start of one of them
 * ("keyvault", "cosmosdb", "redhat"); letters that straddle two words from
 * the middle of one do not count, so "red" leaves out "Azure DNS"
 * (azu-RE-Dns), "db" "Azure Load Balancer" (loa-D-Balancer) and "ai"
 * "Microsoft Entra ID" (entr-A-Id). A plural word also counts
 * as its singular (see singularStem): in a search of several words each such
 * word may match without its "s" ("key vaults" finds "Key Vault"), and a
 * one-word plural matches as its singular, alias included ("monitors" finds
 * "Azure Monitor", "vnets" the alias "vnet"); otherwise a one-word search
 * stays a plain substring match. In a search of several words a word (or its
 * singular) that is a known alias also counts when its target is whole words
 * of the name ("azure acr" finds "Azure Container Registry", "azure vnets"
 * "Azure Virtual Network", while "azure vm" leaves out the scale sets).
 * In a search of several words the brand words "azure" and "microsoft" that
 * the name lacks are left out as long as another word remains, since Microsoft
 * renamed services across the two ("microsoft key vault" finds "Azure Key
 * Vault", "azure entra id" "Microsoft Entra ID"); each remaining word must
 * then start a word of the name (or be its plural or an alias of whole words
 * of it), so "azure ad" does not widen to every name holding "ad"
 * ("Microsoft Entra Domain Services"). A one-word "azure" or "microsoft"
 * stays a plain substring match. Words naming a framework or a cloud
 * (SCOPE_WORDS: "hipaa", "iso 27001", "fedramp", "gov") are left out the same
 * way, since the matrix lists frameworks as columns and clouds as a toggle,
 * never in a service name: "key vault hipaa" finds "Azure Key Vault" instead
 * of nothing. A framework's version or type number goes with it, and what is
 * left is matched as if it had been typed alone, alias included (see
 * searchedService): "storage account soc 2 type 2" finds what "storage
 * account" does.
 */
export function matchesSearch(serviceName: string, search: string): boolean {
  return matchesText(serviceName, searchedService(search).service);
}

/** matchesSearch for a text whose framework and cloud words are already out. */
function matchesText(serviceName: string, search: string): boolean {
  const needle = search.toLowerCase();
  if (!needle) return true;
  const name = serviceName.toLowerCase();
  if (name.includes(needle)) return true;
  const folded = foldSearchText(search);
  if (!folded) return false;
  const nameWords = searchWords(serviceName);
  const nameList = nameWords.trim().split(" ");
  // The folded name from the start of each of its words ("azurekeyvault",
  // "keyvault", "vault"): a folded search word may run across words of the
  // name only from the start of one of them.
  const wordStarts = nameList.map((_, i) => nameList.slice(i).join(""));
  const inNameWords = (word: string) =>
    nameList.some((nameWord) => nameWord.includes(word)) ||
    wordStarts.some((start) => start.startsWith(word));
  if (inNameWords(folded)) return true;
  const target = FOLDED_ALIASES.get(folded);
  if (target !== undefined && searchWords(serviceName).includes(target)) {
    return true;
  }
  const words = searchWords(search).trim().split(" ");
  const foldedName = foldSearchText(serviceName);
  const isTypoOfNameWord = (word: string) =>
    nameList.some((nameWord) => isOneTypoFrom(word, nameWord));
  if (words.length < 2) {
    if (isTypoOfNameWord(words[0])) return true;
    const stem = singularStem(folded, 4);
    if (stem === undefined) return false;
    if (inNameWords(stem)) return true;
    const stemTarget = FOLDED_ALIASES.get(stem);
    return stemTarget !== undefined && nameWords.includes(stemTarget);
  }
  const isAliasOfName = (word: string | undefined) => {
    if (word === undefined) return false;
    const aliasTarget = FOLDED_ALIASES.get(word);
    return aliasTarget !== undefined && nameWords.includes(aliasTarget);
  };
  const leftOutBrand = (word: string) =>
    (BRAND_WORDS.has(word) || SCOPE_WORDS.has(word)) &&
    !foldedName.includes(word);
  const rest = words.filter((word) => !leftOutBrand(word));
  if (rest.length === words.length) {
    return words.every((word) => {
      if (inNameWords(word)) return true;
      const stem = singularStem(word, 3);
      if (stem !== undefined && inNameWords(stem)) return true;
      return (
        isAliasOfName(word) || isAliasOfName(stem) || isTypoOfNameWord(word)
      );
    });
  }
  if (rest.length === 0) return false;
  // A remaining word must begin one of the word starts ("devops",
  // "keyvault" and "key" all do).
  const startsAWord = (word: string | undefined) =>
    word !== undefined && wordStarts.some((start) => start.startsWith(word));
  return rest.every((word) => {
    const stem = singularStem(word, 3);
    return (
      startsAWord(word) ||
      startsAWord(stem) ||
      isAliasOfName(word) ||
      isAliasOfName(stem) ||
      isTypoOfNameWord(word)
    );
  });
}

/**
 * Whether a search word is one slip of the keyboard away from a word of a
 * service name: both are letters only, the search word has five or more,
 * and it differs from the name word by one wrong letter ("monitar"), one
 * missing letter ("kubernets"), one extra letter ("cosmoss") or two
 * neighbouring letters swapped ("key vualt", "fucntions"). The first letter
 * must be right ("vsphere" never finds Azure Sphere) and the last may not be
 * another letter ("managed" never finds a Manager row). An extra letter at
 * the very end must repeat the one before it, so "monitorz" or "vaultz" stay
 * a different word while a doubled key ("cosmoss") is forgiven. Shorter
 * words get no such slack: one letter off "aks" or "sql" is another service.
 */
function isOneTypoFrom(word: string, nameWord: string): boolean {
  if (word.length < 5 || word === nameWord) return false;
  if (!/^[a-z]+$/.test(word) || !/^[a-z]+$/.test(nameWord)) return false;
  const diff = word.length - nameWord.length;
  let i = 0;
  while (i < word.length && i < nameWord.length && word[i] === nameWord[i]) i++;
  if (i === 0) return false;
  if (diff === 0) {
    if (i < word.length - 1 && word.slice(i + 1) === nameWord.slice(i + 1)) {
      return true;
    }
    return (
      word[i] === nameWord[i + 1] &&
      word[i + 1] === nameWord[i] &&
      word.slice(i + 2) === nameWord.slice(i + 2)
    );
  }
  if (diff === 1) {
    if (i === nameWord.length) return word[i] === word[i - 1];
    return word.slice(i + 1) === nameWord.slice(i);
  }
  if (diff === -1) return word.slice(i) === nameWord.slice(i + 1);
  return false;
}

/** The two brand words service names start with (see matchesSearch). */
const BRAND_WORDS: ReadonlySet<string> = new Set(["azure", "microsoft"]);

/**
 * Search words that name a framework of the matrix, or one people check Azure
 * against, rather than a service (see SCOPE_WORDS). Bare digits ("soc 2") are
 * not listed, since "Gen 2" is part of a name: searchedService leaves a number
 * out only right after one of these words.
 */
const FRAMEWORK_WORDS: ReadonlySet<string> = new Set([
  // Frameworks of the matrix, as their labels split into words.
  "csa", "star", "iso", "27001", "27017", "27018", "27701", "9001", "22301",
  "20000", "soc", "soc1", "soc2", "soc3", "gsma", "hipaa", "baa", "hitrust",
  "kisms", "isms", "pci", "dss", "3ds", "irap", "c5", "mtcs", "ens", "ospar",
  "high", "level", "australia", "germany", "singapore", "spain", "korea",
  // Frameworks people check Azure against that the source has no column for.
  "fedramp", "dod", "il2", "il4", "il5", "il6", "cjis", "itar", "nist",
  "cmmc", "gdpr",
]);

/**
 * Search words that name a framework, a cloud, or compliance itself rather
 * than a service, so a search of several words leaves them out (see
 * searchedService). No published service name holds one as a word but
 * "Microsoft Azure Attestation", which a search holding "attestation" still
 * finds and lists first.
 */
const SCOPE_WORDS: ReadonlySet<string> = new Set([
  ...FRAMEWORK_WORDS,
  // Clouds, and words about compliance rather than a service.
  "gov", "government", "govcloud", "usgov", "commercial", "compliance",
  "compliant", "certification", "certified", "attestation", "audit",
]);

/**
 * The service a search names once its frameworks and clouds are left out.
 * `service` is the text to match: the search without its SCOPE_WORDS and
 * without the numbers and "type" that follow a framework word ("key vault soc
 * 2 type 2", "key vault pci dss 4.0" and "key vault nist 800-53" all read "key
 * vault", while "data lake gen 2 hipaa" keeps its "gen 2"). `named` leaves out
 * the frameworks only, so "azure attestation soc 2" still names Azure
 * Attestation. When nothing but scope words is typed, `service` is `named`, or
 * the search itself when that is empty too. A search without a scope word
 * comes back as typed.
 */
function searchedService(search: string): { service: string; named: string } {
  const typed = searchWords(search).trim();
  if (!typed.split(" ").some((word) => SCOPE_WORDS.has(word))) {
    return { service: search, named: search };
  }
  const kept = wordsBesideFrameworks(search);
  const named = kept.join(" ");
  // "azure" right before a cloud word is the cloud's ("storage account azure
  // government") as long as a word other than a brand still names a service.
  const isService = (word: string) =>
    !SCOPE_WORDS.has(word) && !BRAND_WORDS.has(word);
  const hasService = kept.some(isService);
  const service = kept
    .filter(
      (word, i) =>
        !SCOPE_WORDS.has(word) &&
        !(
          hasService &&
          i > 0 &&
          word === "azure" &&
          /^(gov|government|commercial)$/.test(kept[i + 1] ?? "")
        )
    )
    .join(" ");
  return { service: service || named || search, named: named || search };
}

/** Words of a question about a service (see withoutQuestionWords). */
const QUESTION_WORDS: ReadonlySet<string> = new Set([
  "is", "does", "which", "are", "compliant", "certified", "support",
]);

/**
 * A question read as the service it asks about: the search without its
 * QUESTION_WORDS ("is key vault hipaa compliant" reads "key vault hipaa").
 * Undefined when it holds none of them, or when what is left names no service:
 * nothing, or only frameworks, clouds, brand words and the word "service"
 * ("which services are hipaa compliant" asks about every row, not about the
 * rows with "Service" in their name).
 */
function withoutQuestionWords(search: string): string | undefined {
  const words = searchWords(search).trim().split(" ");
  const left = words.filter((word) => !QUESTION_WORDS.has(word));
  if (left.length === words.length) return undefined;
  const text = left.join(" ");
  const namesService = searchWords(searchedService(text).service)
    .trim()
    .split(" ")
    .some(
      (word) =>
        word &&
        !SCOPE_WORDS.has(word) &&
        !BRAND_WORDS.has(word) &&
        !/^services?$/.test(word)
    );
  return namesService ? text : undefined;
}

/**
 * The words of a search without its framework words and the numbers and
 * "type" that follow one (see searchedService).
 */
function wordsBesideFrameworks(search: string): string[] {
  const words = searchWords(search)
    .trim()
    // Names whose other words mean nothing on their own: K-ISMS, GSMA SAS-SM.
    .replace(/\bk isms\b/g, "isms")
    .replace(/\bgsma sas sm\b/g, "gsma")
    .split(" ");
  const kept: string[] = [];
  let inFramework = false;
  words.forEach((word, i) => {
    const isQualifier =
      /^v?[0-9]+$/.test(word) ||
      word === "type" ||
      (/^i{1,3}$/.test(word) && words[i - 1] === "type");
    inFramework = FRAMEWORK_WORDS.has(word) || (inFramework && isQualifier);
    if (!inFramework) kept.push(word);
  });
  return kept;
}

/** What people type between the services of a list (see filterServices). */
const LIST_SEPARATOR = /[,;&+/]|\b(?:and|or)\b/i;

/**
 * Whether a part of a list of services names a service, rather than only a
 * framework, a cloud, a brand, a question word or a number: "key vault, cosmos
 * db, azure government" asks for two services, not for every "azure" row, and
 * the "2" and "3" of "SOC 1/2/3" are no services. "attestation" counts as
 * Microsoft Azure Attestation unless a framework is named with it ("CSA STAR
 * Attestation").
 */
function namesAService(part: string): boolean {
  const words = wordsBesideFrameworks(part);
  const namesFramework = searchWords(part)
    .split(" ")
    .some((word) => FRAMEWORK_WORDS.has(word));
  return words.some(
    (word) =>
      (word === "attestation" && !namesFramework) ||
      !(
        SCOPE_WORDS.has(word) ||
        BRAND_WORDS.has(word) ||
        QUESTION_WORDS.has(word) ||
        /^[0-9]*$/.test(word)
      )
  );
}

/**
 * A service name's own words, folded: the name without its leading group
 * ("Azure Storage: Files" -> "Files"), without a trailing parenthetical
 * ("Azure Virtual Machines (incl. Reserved Instances)" -> "Azure Virtual
 * Machines") and without the brand words "azure" and "microsoft", so
 * "Microsoft Entra ID (Free and Premium P1 + P2)" reads "entraid".
 */
function ownNameKey(serviceName: string): string {
  let name = serviceName.replace(/^[^:]*:\s*/, "");
  // Drop one trailing parenthetical, nested ones inside it included.
  if (name.trimEnd().endsWith(")")) {
    let depth = 0;
    const end = name.trimEnd().length - 1;
    for (let i = end; i >= 0; i--) {
      if (name[i] === ")") depth++;
      else if (name[i] === "(") depth--;
      if (depth === 0) {
        name = name.slice(0, i);
        break;
      }
    }
  }
  return withoutBrandWords(name);
}

/** The folded words of a text with the brand words left out. */
function withoutBrandWords(text: string): string {
  return searchWords(text)
    .trim()
    .split(" ")
    .filter((word) => !BRAND_WORDS.has(word))
    .join("");
}

/**
 * The folded texts a search may name a service by: its words without the
 * brand words, the same with each plural word read as its singular (see
 * singularStem), and the own words of the alias target either of those or
 * the whole search resolves to ("azure ad" -> "entraid", "vnets" ->
 * "virtualnetwork").
 */
function namedKeys(search: string): string[] {
  const words = searchWords(search)
    .trim()
    .split(" ")
    .filter((word) => word && !BRAND_WORDS.has(word));
  if (words.length === 0) return [];
  const plain = words.join("");
  const singular = words
    .map((word) => singularStem(word, words.length > 1 ? 3 : 4) ?? word)
    .join("");
  const keys = new Set([plain, singular]);
  for (const text of [foldSearchText(search), plain, singular]) {
    const target = FOLDED_ALIASES.get(text);
    if (target !== undefined) keys.add(withoutBrandWords(target));
  }
  keys.delete("");
  return [...keys];
}

/**
 * How closely a service name is the service a search names: 0 when the
 * search folds to the name's own words (see ownNameKey and namedKeys) or to
 * its whole name, leading group included ("Azure App Service: Web Apps"
 * names Web Apps, not Static Web Apps listed before it), 1 when it starts
 * its own words, 2 otherwise.
 */
function namedRank(serviceName: string, keys: string[]): number {
  const own = ownNameKey(serviceName);
  if (keys.includes(own)) return 0;
  // The whole name with its group's colon read as a space, so ownNameKey
  // keeps the group's words and still drops the parenthetical and brands.
  if (keys.includes(ownNameKey(serviceName.replace(/:/g, " ")))) return 0;
  if (keys.some((key) => own.startsWith(key))) return 1;
  return 2;
}

/**
 * The services the matrix lists, counts and exports: those whose name answers
 * the search text (see matchesSearch), and, for a compliance filter other than "all",
 * whose count of covered frameworks among the visible ones in this cloud is
 * all of them ("compliant"), some but not all ("partial") or none ("none").
 * A search lists the service it names first: the rows whose own words are
 * the search (brand words, plurals and aliases aside), then the rows whose
 * own words start with it, then the rest, each group in data order, so
 * "virtual network" lists Azure Virtual Network ahead of Azure NAT Gateway
 * "(formerly Virtual Network Address Translation (NAT))" and "azure ad"
 * Microsoft Entra ID ahead of Azure Advisor. A framework or cloud named beside
 * the service changes neither the rows nor their order (see searchedService).
 * A search that is in no published name is read again without its question
 * words (see withoutQuestionWords), so "is key vault hipaa compliant" lists
 * what "key vault hipaa" does.
 * No search keeps data order.
 *
 * A search that finds no service at all, whatever the compliance filter, is
 * read as a list of services: it is split at , ; & + / and at the words "and"
 * and "or", and lists the rows of each part in the order typed, each row once
 * ("key vault, cosmos db", "aks and acr"). Each part is a search of its own,
 * so aliases, plurals, framework words and question words work inside it ("is
 * key vault, cosmos db compliant" lists both); a part that names no service
 * (see namesAService) adds nothing. A name that holds a separator
 * ("quota+ usage") is found whole and never split, and a service that only the
 * compliance filter hides stays hidden.
 */
export function filterServices(
  services: ServiceEntry[],
  search: string,
  cloud: CloudToggle,
  compliance: ComplianceFilter,
  frameworks: FrameworkKey[]
): ServiceEntry[] {
  const finds = (text: string) => {
    const { service } = searchedService(text);
    return services.some((svc) => matchesText(svc.serviceName, service));
  };
  const rowsOf = (text: string) =>
    filterByOneSearch(services, text, cloud, compliance, frameworks);
  const whole = answeredReading(search, finds);
  if (whole !== undefined) return rowsOf(whole);
  const parts = search.split(LIST_SEPARATOR).filter((part) => part.trim());
  if (parts.length < 2) return [];
  const rows = parts.filter(namesAService).flatMap((part) => {
    const reading = answeredReading(part, finds);
    return reading === undefined ? [] : rowsOf(reading);
  });
  return [...new Set(rows)];
}

/**
 * The reading of a search that finds a service: the search as typed, else the
 * search without its question words (see withoutQuestionWords), else undefined.
 */
function answeredReading(
  search: string,
  finds: (text: string) => boolean
): string | undefined {
  if (finds(search)) return search;
  const asked = withoutQuestionWords(search);
  return asked !== undefined && finds(asked) ? asked : undefined;
}

/** The rows of filterServices for a search read as one service's name. */
function filterByOneSearch(
  services: ServiceEntry[],
  search: string,
  cloud: CloudToggle,
  compliance: ComplianceFilter,
  frameworks: FrameworkKey[]
): ServiceEntry[] {
  const { service, named } = searchedService(search);
  const kept = services.filter((svc) => {
    if (!matchesText(svc.serviceName, service)) return false;
    if (compliance === "all") return true;
    const flags = cloud === "azure" ? svc.azure : svc.azureGovernment;
    const count = frameworks.filter((k) => flags[k]).length;
    const max = frameworks.length;
    if (compliance === "compliant") return count >= max;
    if (compliance === "partial") return count > 0 && count < max;
    if (compliance === "none") return count === 0;
    // An unknown filter from a hand-edited link filters nothing.
    return true;
  });
  const keys = [...namedKeys(service), ...namedKeys(named)];
  if (keys.length === 0) return kept;
  return kept
    .map((svc, index) => ({ svc, index, rank: namedRank(svc.serviceName, keys) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ svc }) => svc);
}
