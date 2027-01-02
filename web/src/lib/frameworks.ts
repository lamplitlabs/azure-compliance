import type {
  CloudToggle,
  ComplianceFilter,
  FrameworkKey,
  ReportFilter,
  ServiceEntry,
} from "@/types/compliance";
import {
  AZURE_AUDITED_FRAMEWORKS,
  FRAMEWORK_FULL_NAMES,
  FRAMEWORK_KEYS,
  FRAMEWORK_LABELS,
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
  k8s: "Kubernetes",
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
  "sql db": "SQL Database",
  // Resource-type names from the Azure portal and ARM: what a person sees on
  // the resource they deploy (or on their bill), mapped to the published name.
  "function app": "Functions",
  "functions app": "Functions",
  "storage account": "Storage",
  "log analytics": "Monitor",
  "log analytics workspace": "Monitor",
  "application insights": "Monitor",
  "app insights": "Monitor",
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
  // The same without "for" or the "azure database" in front, as people type it.
  "postgresql flexible server": "Database for PostgreSQL",
  "mysql flexible server": "Database for MySQL",
  "azure database postgresql flexible server": "Database for PostgreSQL",
  "azure database mysql flexible server": "Database for MySQL",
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
 * account" does. The "is" of a question is left out too, so "is azure storage
 * hipaa compliant" finds what "azure storage" does.
 */
export function matchesSearch(serviceName: string, search: string): boolean {
  return matchesText(serviceName, searchedService(search).service);
}

/** matchesSearch for a text whose framework and cloud words are already out. */
function matchesText(serviceName: string, search: string): boolean {
  // Blanks alone (a stray paste, a double tap) ask for nothing.
  if (!search.trim()) return true;
  const needle = search.toLowerCase();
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
  if (namesAlias(words, nameWords)) return true;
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
 * Whether the words of a search, brand words aside, are one alias of a name,
 * typed as listed or with its last word plural: "azure function app" and
 * "storage accounts" read as "function app" and "storage account" do. The
 * alias is matched exactly, so a singular of three letters is enough ("acrs").
 */
function namesAlias(words: string[], nameWords: string): boolean {
  const own = words.filter((word) => !BRAND_WORDS.has(word));
  // Both ways: "azure security center" is listed with its brand.
  return [words, own].some((typed) => {
    const last = typed[typed.length - 1];
    if (last === undefined) return false;
    return [last, singularStem(last, 3) ?? last].some((end) => {
      const target = FOLDED_ALIASES.get([...typed.slice(0, -1), end].join(""));
      return target !== undefined && nameWords.includes(target);
    });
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
  // The same names typed without a space.
  "iso27001", "iso27017", "iso27018", "iso27701", "iso9001", "iso22301",
  "iso20000", "pcidss",
  // Frameworks people check Azure against that the source has no column for.
  "fedramp", "dod", "il2", "il4", "il5", "il6", "cjis", "itar", "nist",
  "cmmc", "gdpr",
]);

/** Search words that name the Azure Government cloud (see searchedCloud). */
const GOV_WORDS: ReadonlySet<string> = new Set([
  "gov", "government", "govcloud", "usgov",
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
  ...GOV_WORDS,
  "commercial", "compliance", "compliant", "certification", "certifications",
  "certified", "attestation", "audit",
]);

/**
 * A search without the "is" of a question ("is azure storage hipaa
 * compliant"). No published service name holds "is" as a word, so in a search
 * of several words it could only match inside one ("D-is-covery", "D-is-ks")
 * and hide the rows the person asks about. A search of "is" alone, or without
 * the word, comes back as typed.
 */
function withoutQuestionWord(search: string): string {
  const words = searchWords(search).trim().split(" ");
  const kept = words.filter((word) => word !== "is");
  return kept.length === 0 || kept.length === words.length
    ? search
    : kept.join(" ");
}

/**
 * The service a search names once its frameworks and clouds are left out.
 * `service` is the text to match: the search without its SCOPE_WORDS and
 * without the numbers and "type" that follow a framework word ("key vault soc
 * 2 type 2", "key vault pci dss 4.0" and "key vault nist 800-53" all read "key
 * vault", while "data lake gen 2 hipaa" keeps its "gen 2"). `named` leaves out
 * the frameworks only, so "azure attestation soc 2" still names Azure
 * Attestation. When "attestation" is typed with only brands and other
 * SCOPE_WORDS, it is the service ("azure attestation", "azure attestation gov"
 * and "is azure attestation compliant" are not every "azure" row), unless "csa"
 * or "star" makes it the framework's ("azure csa star attestation").
 * When nothing but scope words is typed, `service` is `named`, or
 * the search itself when that is empty too. A search without a scope word
 * comes back as typed. The "is" of a question goes first (see
 * withoutQuestionWord).
 */
function searchedService(question: string): { service: string; named: string } {
  const search = withoutQuestionWord(question);
  const typed = searchWords(search).trim();
  if (!typed.split(" ").some((word) => SCOPE_WORDS.has(word))) {
    const text = withoutLeadingFor(search);
    return { service: text, named: text };
  }
  const kept = wordsBesideFrameworks(search);
  const named = kept.join(" ");
  if (asksForAttestation(search)) return { service: "attestation", named };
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
          (GOV_WORDS.has(kept[i + 1]) || kept[i + 1] === "commercial")
        )
    )
    .join(" ");
  return {
    service: withoutLeadingFor(service || named || search),
    named: withoutLeadingFor(named || search),
  };
}

/**
 * A search without the "for" it starts with once frameworks are left out:
 * "certifications for azure sql" asks about "azure sql", not only about the
 * names holding "for" ("Azure Database for MySQL"). "for" alone, or with only
 * a brand word, comes back as typed.
 */
function withoutLeadingFor(search: string): string {
  const [first, ...rest] = searchWords(search).trim().split(" ");
  return first === "for" && rest.some((word) => !BRAND_WORDS.has(word))
    ? rest.join(" ")
    : search;
}

/**
 * Whether "attestation" in a search is the service Microsoft Azure Attestation:
 * it is typed with only brands and other SCOPE_WORDS, and without the "csa" or
 * "star" that makes it the framework's (see searchedService). A "service" right
 * after it is part of how people name it ("is attestation service hipaa
 * compliant"); anywhere else it is any service ("which service meets soc 2
 * attestation").
 */
function asksForAttestation(search: string): boolean {
  const words = wordsBesideFrameworks(search).filter(
    (word, i, all) =>
      !BRAND_WORDS.has(word) &&
      !(word === "service" && all[i - 1] === "attestation")
  );
  return (
    words.includes("attestation") &&
    words.every((word) => SCOPE_WORDS.has(word)) &&
    !/ (?:csa|star) /.test(searchWords(search))
  );
}

/** Words of a question about a service (see withoutQuestionWords). */
const QUESTION_WORDS: ReadonlySet<string> = new Set([
  "is", "do", "does", "can", "which", "what", "are", "compliant", "certified",
  "support", "supports", "have", "meet", "meets", "comply", "with", "for",
  "authorized", "eligible",
  // "... and does it have soc 2": "it" points back at the service, and is no
  // part of D-it-al Twins or Mon-it-or.
  "it",
  // "is acr soc 2 compliant or not": "not" is no part of Notification Hubs.
  "not",
]);

/** The question words a "the" may follow (see withoutQuestionWords). */
const WORDS_BEFORE_THE: ReadonlySet<string> = new Set([
  "is", "does", "do", "are", "can",
]);

/**
 * A question read as the service it asks about: the search without its
 * QUESTION_WORDS ("is key vault hipaa compliant" reads "key vault hipaa") and
 * without a "the" right after one of WORDS_BEFORE_THE ("is the bot service hipaa
 * compliant" reads "bot service hipaa"). Any other "the" stays: "which of the
 * services" names no service.
 * Undefined when it holds none of them, or when what is left names no service:
 * nothing, or only frameworks, clouds, brand words and the word "service"
 * ("which services are hipaa compliant" asks about every row, not about the
 * rows with "Service" in their name). "attestation" names a service when it is
 * Microsoft Azure Attestation ("does azure attestation have soc 2", see
 * asksForAttestation).
 */
function withoutQuestionWords(search: string): string | undefined {
  const words = searchWords(search).trim().split(" ");
  const left = words.filter(
    (word, i) =>
      !QUESTION_WORDS.has(word) &&
      !(word === "the" && WORDS_BEFORE_THE.has(words[i - 1]))
  );
  if (left.length === words.length) return undefined;
  const text = left.join(" ");
  if (asksForAttestation(text)) return text;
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
const LIST_SEPARATOR = /[,;&+/]|\b(?:and|or|vs|versus)\b/i;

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
 * Whether the "attestation" of a list part belongs to the framework typed
 * before it ("soc 2 attestation") rather than naming the service ("attestation
 * soc 2", "hipaa azure attestation").
 */
function isFrameworksAttestation(part: string): boolean {
  const words = searchWords(part).trim().split(" ");
  const before = words.slice(0, words.indexOf("attestation"));
  return (
    before.some((word) => FRAMEWORK_WORDS.has(word)) &&
    !BRAND_WORDS.has(before[before.length - 1])
  );
}

/**
 * Whether a list part asks for Microsoft Azure Attestation once the question's
 * own words are out ("attestation have soc 2", "is attestation compliant"; see
 * asksForAttestation). Right after a word like "have" or "with" it is what the
 * service before it should hold, not a service ("key vault, with attestation").
 *
 * A part that goes on with a verb and a framework is judged by the words before
 * that verb, "both" aside, so "attestation both have a soc 2 report" asks for
 * it too. Not when the verb leads to anything else ("attestation support cosmos
 * db" keeps its Cosmos DB), nor when the text after the part would list every
 * service of a framework ("and an iso 27001 certificate").
 */
function asksAboutAttestation(part: string, after: string): boolean {
  const asks = (text: string) =>
    !/ (?:have|supports?|meets?|with|for) attestation /.test(text) &&
    asksForAttestation(
      text
        .trim()
        .split(" ")
        .filter((word) => !QUESTION_WORDS.has(word))
        .join(" ")
    );
  const typed = searchWords(part);
  if (asks(typed)) return true;
  const plain = typed.replace(/ both(?= )/g, "");
  const [, subject, asked] =
    /^(.* attestation .*?)\b(?:have|supports?|meets?|comply)\b(.*)$/.exec(plain) ??
    [plain, plain];
  return (
    asks(subject) &&
    (asked === undefined || frameworkRequest(asked) !== undefined) &&
    !(
      frameworkRequest(after) !== undefined &&
      after.split(LIST_SEPARATOR).some(namesAService)
    )
  );
}

/**
 * The text before and after a part of a list that asks for Microsoft Azure
 * Attestation, when another part names a service: the word "attestation" with
 * nothing but brand, framework, cloud, compliance and question words ("key
 * vault, attestation", "key vault, azure attestation gov", "do key vault and
 * attestation have soc 2"; see asksAboutAttestation), though a search of
 * several words leaves "attestation" out as a compliance word (see
 * SCOPE_WORDS). Undefined when there is no such part, or when the word is a
 * framework's ("key vault, csa star attestation", "key vault, soc 2
 * attestation") or goes on with the compliance words before it ("key vault csa
 * star certification and attestation").
 */
function besideAttestation(
  search: string
): { before: string; after: string } | undefined {
  // The parts at even places, the separators between them at odd ones.
  const pieces = search.split(new RegExp(`(${LIST_SEPARATOR.source})`, "i"));
  const at = pieces.findIndex(
    (piece, i) =>
      i % 2 === 0 &&
      asksAboutAttestation(piece, pieces.slice(i + 2).join("")) &&
      !isFrameworksAttestation(piece) &&
      !/\b(?:csa|star|cert|certification|compliance|audit)$/.test(
        searchWords(pieces[i - 2] ?? "").trim()
      )
  );
  if (at < 0) return undefined;
  // "azure attestation, attestation" names no other service.
  const others = pieces.filter((_, i) => i % 2 === 0 && i !== at);
  if (!others.some((part) => namesAService(part.replace(/attestation/gi, "")))) {
    return undefined;
  }
  return {
    before: pieces.slice(0, Math.max(at - 1, 0)).join(""),
    after: pieces.slice(at + 2).join(""),
  };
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
 * Words that mean an Azure product on their own though they are only a part of
 * its published name, or a one-word name no sentence uses for anything else
 * (see servicesNamedIn). Folded, singular.
 */
const PRODUCT_WORDS: ReadonlySet<string> = new Set([
  "bastion", "blob", "cosmos", "databrick", "databricks", "datalake",
  "defender", "entra", "expressroute", "hdinsight", "mariadb", "mysql",
  "openshift", "postgres", "postgresql", "purview", "redis", "sentinel",
  "signalr", "sqlserver", "synapse",
]);

/** Words that make a service another vendor's ("google cloud functions"). */
const OTHER_VENDOR_WORDS: ReadonlySet<string> = new Set([
  "aws", "amazon", "google", "gcp", "alibaba", "ibm", "cloudflare", "akamai",
  "digitalocean", "ec2", "s3", "rds", "eks", "gke", "lambda",
]);

/** The folded names a sentence may call the published services by. */
interface PublishedNames {
  /** Names of two or more words, and acronyms: "keyvault", "aks". */
  clear: ReadonlySet<string>;
  /** One-word names, most of them ordinary words: "backup", "policy". */
  plain: ReadonlySet<string>;
}

/**
 * The own name of each service (see ownNameKey), its name with the leading
 * group, the group alone ("App Service") and an acronym in parentheses
 * ("(AKS)"), each also with its plural words read as singular.
 */
function publishedNames(services: ServiceEntry[]): PublishedNames {
  const clear = new Set<string>();
  const plain = new Set<string>();
  for (const { serviceName } of services) {
    const bare = serviceName.replace(/\s*\(.*$/, "");
    for (const text of [
      bare,
      bare.replace(/^[^:]*:/, ""),
      bare.includes(":") ? bare.replace(/:.*$/, "") : "",
    ]) {
      const words = searchWords(text)
        .trim()
        .split(" ")
        .filter((word) => word && !BRAND_WORDS.has(word));
      const names = words.length > 1 ? clear : plain;
      for (const key of namedKeys(words.join(" "))) names.add(key);
    }
    for (const [, acronym] of serviceName.matchAll(/\(([A-Z]{3,})\)/g)) {
      clear.add(acronym.toLowerCase());
    }
  }
  return { clear, plain };
}

/**
 * The services a sentence names, as the texts to search for, in the order
 * typed: the longest runs of its words that are a published name, whatever the
 * words around them ("could i run hipaa workloads on aks" -> "aks"). So no
 * list of the words people ask with has to be complete. A run counts when it
 * is a name of several words, an alias, an acronym or one of PRODUCT_WORDS. A
 * one-word name is mostly an ordinary word, so it counts only with its brand:
 * "does azure backup fall under hipaa" names Azure Backup, "what is your backup
 * policy" names nothing. Part of a longer name does not count either
 * ("kubernetes"), and beside another vendor's name every run needs its brand
 * ("is google cloud functions compliant" names nothing). A number after a name
 * makes it another product, as in the other readings ("key vault 2").
 */
function servicesNamedIn(search: string, names: PublishedNames): string[] {
  const words = wordsBesideFrameworks(search);
  const otherVendor = words.some((word) => OTHER_VENDOR_WORDS.has(word));
  const isName = (run: string[]) => {
    if (BRAND_WORDS.has(run[run.length - 1])) return false;
    const text = run.join(" ");
    const hasBrand = run.some((word) => BRAND_WORDS.has(word));
    if (otherVendor && !hasBrand) return false;
    const singular = run.map((word) => singularStem(word, 3) ?? word);
    return (
      FOLDED_ALIASES.has(foldSearchText(text)) ||
      [...namedKeys(text), withoutBrandWords(singular.join(" "))].some(
        (key) =>
          names.clear.has(key) ||
          FOLDED_ALIASES.has(key) ||
          PRODUCT_WORDS.has(key) ||
          (hasBrand && names.plain.has(key))
      )
    );
  };
  const found: string[] = [];
  let start = 0;
  while (start < words.length) {
    let end = words.length;
    while (end > start && !isName(words.slice(start, end))) end--;
    const next = words
      .slice(end)
      .find((word) => word !== "type" && !SCOPE_WORDS.has(word));
    const isNumbered = next !== undefined && /^[0-9]+$/.test(next);
    if (end > start && !isNumbered) found.push(words.slice(start, end).join(" "));
    start = Math.max(end, start + 1);
  }
  return found;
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
 * what "key vault hipaa" does. When that finds nothing either, it lists the
 * services whose published names stand in the sentence (see servicesNamedIn),
 * so "who audits key vault" lists what "key vault" does.
 * No search keeps data order.
 *
 * A search that finds no service at all, whatever the compliance filter, is
 * read as a list of services: it is split at , ; & + / and at the words "and",
 * "or", "vs" and "versus", and lists the rows of each part in the order typed,
 * each row once ("key vault, cosmos db", "aks and acr", "aks vs. acr"). Each
 * part is a search of its own, so aliases, plurals, framework words and
 * question words work inside it ("is key vault, cosmos db compliant" lists
 * both); a part that names no service
 * (see namesAService) adds nothing. A name that holds a separator
 * ("quota+ usage") is found whole and never split, and a service that only the
 * compliance filter hides stays hidden. The word "attestation" between
 * separators, alone or with only brand, framework, cloud, compliance and
 * question words ("azure attestation", "attestation have soc 2"), lists
 * Microsoft Azure Attestation beside what the rest of the search lists, even
 * when the whole search finds a row (see besideAttestation).
 *
 * A search that names a framework and no service ("hipaa", "which services are
 * hipaa compliant") is read before all of this: it lists the services ticked
 * for that framework in this cloud, in data order (see frameworkRequest). With
 * a compliance filter other than "all", that filter chooses from every service
 * instead, so "hipaa" with "none" lists those without it. A search for the
 * services without a framework keeps its own rows under every filter.
 *
 * A search that names only the Government cloud ("azure government") lists
 * what an empty search lists (see namesOnlyGovernment).
 */
export function filterServices(
  services: ServiceEntry[],
  typed: string,
  cloud: CloudToggle,
  compliance: ComplianceFilter,
  frameworks: FrameworkKey[]
): ServiceEntry[] {
  const search = withShortCloudName(typed, services);
  if (namesOnlyGovernment(search)) {
    return services.filter((svc) =>
      passesFilter(svc, cloud, compliance, frameworks)
    );
  }
  const request = frameworkRequest(search);
  if (request !== undefined) {
    const isFiltered = ["compliant", "partial", "none"].includes(compliance);
    const isNegated = request.noneOf.length > 0 || request.anyOf.length === 0;
    return services.filter(
      (svc) =>
        passesFilter(svc, cloud, compliance, frameworks) &&
        ((isFiltered && !isNegated) || answersRequest(svc, request, cloud))
    );
  }
  const finds = (text: string) => {
    const { service } = searchedService(text);
    return services.some((svc) => matchesText(svc.serviceName, service));
  };
  const rowsOf = (text: string) =>
    filterByOneSearch(services, text, cloud, compliance, frameworks);
  const beside = besideAttestation(search);
  if (beside !== undefined) {
    const rowsBeside = (text: string) =>
      text.split(LIST_SEPARATOR).some(namesAService)
        ? filterServices(services, text, cloud, compliance, frameworks)
        : [];
    const { before, after } = beside;
    return [
      ...new Set([
        ...rowsBeside(before),
        ...rowsOf("attestation"),
        ...rowsBeside(after),
      ]),
    ];
  }
  const whole = answeredReading(search, finds);
  if (whole !== undefined) return rowsOf(whole);
  const names = publishedNames(services);
  const rows = search
    .split(LIST_SEPARATOR)
    .filter(namesAService)
    .flatMap((part) => {
      const reading = answeredReading(part, finds);
      return reading === undefined
        ? servicesNamedIn(part, names).flatMap(rowsOf)
        : rowsOf(reading);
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

/** Whether the compliance filter keeps a service (see filterServices). */
function passesFilter(
  svc: ServiceEntry,
  cloud: CloudToggle,
  compliance: ComplianceFilter,
  frameworks: FrameworkKey[]
): boolean {
  const flags = cloud === "azure" ? svc.azure : svc.azureGovernment;
  const count = frameworks.filter((k) => flags[k]).length;
  const max = frameworks.length;
  if (compliance === "compliant") return count >= max;
  if (compliance === "partial") return count > 0 && count < max;
  if (compliance === "none") return count === 0;
  // "all", or an unknown filter from a hand-edited link, filters nothing.
  return true;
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
  const kept = services.filter(
    (svc) =>
      matchesText(svc.serviceName, service) &&
      passesFilter(svc, cloud, compliance, frameworks)
  );
  const keys = [...namedKeys(service), ...namedKeys(named)];
  if (keys.length === 0) return kept;
  return kept
    .map((svc, index) => ({ svc, index, rank: namedRank(svc.serviceName, keys) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ svc }) => svc);
}

/** The ISO numbers of the matrix, each with the column that holds it. */
const ISO_COLUMNS: Readonly<Record<string, FrameworkKey>> = {
  "27001": "iso27001_27018",
  "27018": "iso27001_27018",
  "27017": "iso27017",
  "27701": "iso27701",
  "9001": "iso9001_22301_20000",
  "22301": "iso9001_22301_20000",
  "20000": "iso9001_22301_20000",
};

/**
 * Search words that name a matrix column on their own. The names that need
 * the word after them (ISO, PCI, CSA STAR) are read in searchedFrameworks.
 * "high", "level", "attestation" and the country names are not here: alone
 * they name no framework ("high performance", "azure attestation").
 */
const COLUMN_WORDS: ReadonlyMap<string, FrameworkKey> = new Map([
  ...Object.entries(ISO_COLUMNS),
  ["soc", "soc1_2_3"],
  ["soc1", "soc1_2_3"],
  ["soc2", "soc1_2_3"],
  ["soc3", "soc1_2_3"],
  ["gsma", "gsmaSasSm"],
  ["hipaa", "hipaaBaa"],
  ["baa", "hipaaBaa"],
  ["hitrust", "hitrust"],
  ["kisms", "kIsms"],
  ["3ds", "pci3ds"],
  ["dss", "pciDss"],
  ["irap", "australiaIrap"],
  ["c5", "germanyC5"],
  ["mtcs", "singaporeMtcsLevel3"],
  ["ens", "spainEnsHigh"],
] as [string, FrameworkKey][]);

/** The FRAMEWORK_WORDS the matrix has no column for, as they are written. */
const NO_COLUMN_WORDS: ReadonlyMap<string, string> = new Map([
  ["fedramp", "FedRAMP"],
  ["dod", "DoD"],
  ["il2", "DoD IL2"],
  ["il4", "DoD IL4"],
  ["il5", "DoD IL5"],
  ["il6", "DoD IL6"],
  ["cjis", "CJIS"],
  ["itar", "ITAR"],
  ["nist", "NIST"],
  ["cmmc", "CMMC"],
  ["gdpr", "GDPR"],
  ["ospar", "OSPAR"],
]);

/**
 * Whether a number after "iso" is a standard the matrix has no column for
 * ("iso 42001"), rather than a year ("iso 27001:2022"), a part ("20000-1") or
 * a listed number still being typed ("iso 2700").
 */
function isOtherIsoNumber(word: string): boolean {
  return (
    /^[0-9]{4,}$/.test(word) &&
    !/^(19|20)[0-9]{2}$/.test(word) &&
    !Object.keys(ISO_COLUMNS).some((number) => number.startsWith(word))
  );
}

/** A framework a search names (see frameworksNamedIn). */
interface NamedFramework {
  /** The place of its word among the search's words. */
  at: number;
  /** Its columns: several for a family name ("pci"), none for "fedramp". */
  columns: FrameworkKey[];
  /** How a framework without a column is written ("FedRAMP"). */
  noColumn?: string;
}

/**
 * The words of a search and the frameworks they name, one entry for each name
 * (see searchedFrameworks).
 */
function frameworksNamedIn(search: string): {
  words: string[];
  named: NamedFramework[];
} {
  const words = searchWords(search)
    .replace(/\b(?:k|korea) isms\b/g, "kisms")
    .replace(/\biso iec\b/g, "iso")
    .replace(/\biso(?=[0-9])/g, "iso ")
    .replace(/\bpci(?=dss\b|3ds\b)/g, "pci ")
    .trim()
    .split(" ");
  const named: NamedFramework[] = [];
  const starColumn = (word: string | undefined): FrameworkKey | undefined =>
    /^cert(ification)?$/.test(word ?? "")
      ? "csaStarCertification"
      : /^attest(ation)?$/.test(word ?? "")
        ? "csaStarAttestation"
        : undefined;

  words.forEach((word, i) => {
    const next = words[i + 1];
    const column = COLUMN_WORDS.get(word);
    if (column) named.push({ at: i, columns: [column] });
    const other = NO_COLUMN_WORDS.get(word);
    // "dod il5" is one name.
    if (other && !(word === "dod" && /^il[2456]$/.test(next ?? ""))) {
      named.push({ at: i, columns: [], noColumn: other });
    }
    if (word === "pci" && next !== "dss" && next !== "3ds") {
      named.push({ at: i, columns: ["pci3ds", "pciDss"] });
    }
    if (word === "iso") {
      let hasNumber = false;
      for (let j = i + 1; /^[0-9]+$/.test(words[j] ?? ""); j++) {
        if (isOtherIsoNumber(words[j])) {
          named.push({ at: j, columns: [], noColumn: `ISO ${words[j]}` });
        } else if (!(words[j] in ISO_COLUMNS)) continue;
        hasNumber = true;
      }
      if (!hasNumber) named.push({ at: i, columns: Object.values(ISO_COLUMNS) });
    }
    if (word === "csa" || (word === "star" && words[i - 1] !== "csa")) {
      let j = word === "csa" && next === "star" ? i + 2 : i + 1;
      let key = starColumn(words[j]);
      if (!key && word === "csa") {
        named.push({
          at: i,
          columns: ["csaStarCertification", "csaStarAttestation"],
        });
      }
      // "csa star certification and attestation" names both.
      while (key) {
        named.push({ at: j, columns: [key] });
        j += /^(and|or)$/.test(words[j + 1] ?? "") ? 2 : 1;
        key = starColumn(words[j]);
      }
    }
  });
  return { words, named };
}

/**
 * The frameworks a search names: the matrix columns, in FRAMEWORK_KEYS order,
 * and the names of those the matrix has no column for. A name is read as
 * people type it ("hipaa", "pci dss", "iso27001", "SOC 2 Type II", "k-isms");
 * a family word alone gives its columns ("iso", "pci", "csa star").
 */
export function searchedFrameworks(search: string): {
  columns: FrameworkKey[];
  noColumn: string[];
} {
  const { named } = frameworksNamedIn(search);
  const columns = new Set(named.flatMap((name) => name.columns));
  return {
    columns: FRAMEWORK_KEYS.filter((key) => columns.has(key)),
    noColumn: [...new Set(named.flatMap((name) => name.noColumn ?? []))],
  };
}

/**
 * Words of a request for services that name none of them, beside
 * QUESTION_WORDS, BRAND_WORDS and SCOPE_WORDS (see frameworkRequest). A word
 * that is not listed may be a service or another vendor's, so a search holding
 * one never lists every covered service ("aws hipaa").
 */
const REQUEST_WORDS: ReadonlySet<string> = new Set([
  "service", "services", "product", "products", "offering", "offerings",
  "all", "any", "anything", "each", "every", "everything", "both", "either",
  "only", "just", "list", "show", "give", "find", "get", "see", "display",
  "tell", "view", "count", "number", "total", "many", "much", "how", "who",
  "whose", "where", "when", "whats", "whos", "that", "thats", "these", "those",
  "there", "the", "a", "an", "me", "us", "i", "we", "you", "it", "they", "my",
  "our", "your", "of", "in", "to", "by", "under", "from", "against", "as",
  "and", "or", "vs", "versus", "be", "been", "has", "having", "hold", "holds",
  "could", "should", "would", "will", "may", "must", "want", "need", "know",
  "use", "used", "using", "pass", "passes", "passed", "satisfy", "satisfies",
  "cover", "covers", "covered", "covering", "coverage", "include", "includes",
  "included", "supported", "supporting", "offer", "offers", "approved",
  "allowed", "available", "audited", "attested", "attestations", "ready",
  "compatible", "scope", "cert", "certs", "certificate", "certificates",
  "attest", "report", "reports", "standard", "standards", "framework",
  "frameworks", "iec", "currently", "already", "now", "today", "please",
]);

/** Words that turn a request for a framework into one for services without it. */
const NEGATION_WORDS: ReadonlySet<string> = new Set([
  "not", "no", "non", "none", "never", "without", "neither", "nor", "cannot",
  "lack", "lacks", "lacking", "miss", "misses", "missing", "except",
  "excluding", "exclude", "excludes", "excluded", "outside", "out", "fail", "fails",
  "failing", "failed", "noncompliant", "uncovered", "unsupported",
  "uncertified", "dont", "doesnt", "arent", "isnt", "havent", "hasnt", "cant",
  "wont",
]);

/**
 * Words that may stand between a negation and the cloud it leaves out ("not
 * available in the azure government cloud"). Any other word takes the negation
 * for itself: "without hipaa in government" and "not compliant in government"
 * still ask about Azure Government.
 */
const CLOUD_LINK_WORDS: ReadonlySet<string> = new Set([
  ...BRAND_WORDS, ...GOV_WORDS, "commercial", "cloud", "us", "the", "a", "any",
  "in", "on", "for", "to", "of", "from", "by", "with", "at", "under", "inside",
  "within", "part", "and", "or", "only", "just", "yet", "service", "services",
  "available", "offered", "supported", "show", "list", "include", "including",
  "want", "need", "use",
]);

/** Whether a search names a cloud by one of its words without leaving it out. */
function namesCloud(search: string, cloudWords: ReadonlySet<string>): boolean {
  const clauses = search
    .toLowerCase()
    .replace(/\b[a-z]+n['’]t\b/g, "not")
    // "is key vault hipaa compliant or not in government" leaves nothing out.
    .replace(/\bor not\b/g, " ")
    .replace(/\b(?:(?:other|rather) than|instead of|(?:apart|aside) from)\b/g, "not")
    .replace(/\b(?:all|anything|everything) but\b/g, "not")
    .split(/[,;:.!?()]/);
  return clauses.some((clause) => {
    const words = searchWords(clause).trim().split(" ");
    return words.some((word, i) => {
      if (!cloudWords.has(word)) return false;
      const before = words
        .slice(0, i)
        .reverse()
        .find((other) => !CLOUD_LINK_WORDS.has(other));
      const after = words.slice(i + 1).join(" ");
      return (
        !NEGATION_WORDS.has(before ?? "") &&
        !/^(?:cloud )?(?:is |are )?(?:excluded|not included)\b/.test(after)
      );
    });
  });
}

const COMMERCIAL_WORDS: ReadonlySet<string> = new Set(["commercial"]);

/**
 * The cloud a search names: "gov" for one that holds a word of GOV_WORDS
 * ("hipaa azure government"), else null. Only whole words count, so
 * "governance" names no cloud. Neither does a search that leaves the cloud out
 * ("not in government"), nor one that names both ("commercial vs government"),
 * since the matrix shows one cloud at a time.
 */
export function searchedCloud(search: string): CloudToggle | null {
  return namesCloud(search, GOV_WORDS) && !namesCloud(search, COMMERCIAL_WORDS)
    ? "gov"
    : null;
}

/**
 * The cloud the matrix shows: the one picked with the toggle or set by the
 * link, else the one the search names, else Azure.
 */
export function shownCloud(
  picked: CloudToggle | null,
  search: string
): CloudToggle {
  return picked ?? searchedCloud(search) ?? "azure";
}

/**
 * The line that says which cloud is shown when the search names one, or null
 * when it names none or the picked cloud is the named one. `switchTo` names
 * the searched cloud a picked one hides, for the button that shows it.
 */
export function cloudNote(
  picked: CloudToggle | null,
  search: string
): { text: string; switchTo: string | null } | null {
  const searched = searchedCloud(search);
  if (searched === null || searched === picked) return null;
  const { name } = cloudSource(searched);
  if (picked === null) {
    return {
      text: `Showing ${name} because your search names it.`,
      switchTo: null,
    };
  }
  return {
    text: `The cloud shown is ${cloudSource(picked).name}, picked with the toggle or set by the link. Your search names ${name}.`,
    switchTo: name,
  };
}

/**
 * A search with "us government" and "government cloud" read as "government", so
 * "us" and "cloud" do not look for services. "cloud" stays when it starts a
 * service's name ("gov cloud shell"), except "gov cloud services", which asks
 * for the services of that cloud.
 */
function withShortCloudName(search: string, services: ServiceEntry[]): string {
  return search
    .replace(/\bus[\s-]+(?=gov(?:ernment)?\b)/gi, "")
    .replace(
      /\b((?:us)?gov(?:ernment)?)[\s-]+cloud\b(?=\s*([a-z0-9]*))/gi,
      (phrase: string, gov: string, next: string) => {
        const name = ` cloud ${next.toLowerCase()} `;
        const isName =
          next !== "" &&
          !/^services?$/i.test(next) &&
          services.some((svc) => searchWords(svc.serviceName).includes(name));
        return isName ? phrase : gov;
      }
    );
}

/**
 * Whether a search names the Government cloud and nothing to look for in it:
 * no service and no framework ("gov", "services in azure government").
 */
function namesOnlyGovernment(search: string): boolean {
  return (
    searchedCloud(search) === "gov" &&
    searchWords(search)
      .trim()
      .split(" ")
      .every(
        (word) =>
          BRAND_WORDS.has(word) ||
          REQUEST_WORDS.has(word) ||
          QUESTION_WORDS.has(word) ||
          (SCOPE_WORDS.has(word) &&
            !FRAMEWORK_WORDS.has(word) &&
            word !== "attestation")
      )
  );
}

/** The services a search asks for by framework alone (see frameworkRequest). */
interface FrameworkRequest {
  /**
   * The ways to answer it, each a list of frameworks a service needs all of. A
   * framework is the columns it may be ticked in.
   */
  anyOf: FrameworkKey[][][];
  /** The frameworks a service must not be ticked for. */
  noneOf: FrameworkKey[][];
}

/**
 * What a search asks for when it names a framework of the matrix and no
 * service ("hipaa", "which services are hipaa compliant", "hipaa and pci dss"):
 * every other word is a brand, cloud, compliance, question or request word.
 * Undefined for any other search. "attestation" is such a word only right after
 * a framework, and the search "soc 2 attestation" alone keeps meaning Microsoft
 * Azure Attestation.
 *
 * Several frameworks are all needed, unless "or" or "vs" stands between them.
 * After a negation ("without hipaa", "pci dss but not hipaa") a service must
 * have none of them. A negation whose frameworks are not clear ("hipaa is
 * missing and pci dss is covered") asks for nothing, so it never lists a
 * service as the opposite of what it is.
 */
function frameworkRequest(search: string): FrameworkRequest | undefined {
  const text = search
    .toLowerCase()
    .replace(/\b[a-z]+n['’]t\b/g, "not")
    .replace(/['’](?:s|re|ve|ll|d|m)\b/g, "")
    // "not yet" is a plain negation; "yet to get hipaa" is one too, left unread.
    .replace(/\bnot yet\b/g, "not")
    .replace(/&/g, " and ")
    .replace(/\bnot (?:only|just)\b/g, " ")
    .replace(/\bbut (?:also\b|(?=not\b|no\b|non\b|without\b))/g, " ")
    // "which services are hipaa compliant or not" asks for the covered ones.
    .replace(/\bor not\W*$/, "")
    // One column: "soc 1 and 2", "soc 1, 2 or 3".
    .replace(/\bsoc ?[123](?:(?:\W|and|or)+[123]\b)+/g, "soc")
    // The column headings: "DE C5", "SG MTCS L3".
    .replace(/\b(?:au (?=irap\b)|de (?=c5\b)|sg (?=mtcs\b)|es (?=ens\b))/g, "")
    .replace(/\bmtcs l3\b/g, "mtcs");
  const { words, named } = frameworksNamedIn(text);
  if (!named.some(({ columns }) => columns.length > 0)) return undefined;

  const beside = wordsBesideFrameworks(words.join(" "));
  const isRequest = (word: string) =>
    REQUEST_WORDS.has(word) ||
    QUESTION_WORDS.has(word) ||
    NEGATION_WORDS.has(word);
  if (
    !beside.every(
      (word) => isRequest(word) || SCOPE_WORDS.has(word) || BRAND_WORDS.has(word)
    )
  ) {
    return undefined;
  }
  const hasStar = words.includes("csa") || words.includes("star");
  const isFrameworks = (i: number) =>
    FRAMEWORK_WORDS.has(words[i - 1]) ||
    /^(?:[0-9]+|i{1,3}|type)$/.test(words[i - 1] ?? "") ||
    (hasStar && /^(?:and|or|cert|certification)$/.test(words[i - 1] ?? ""));
  if (words.some((word, i) => word === "attestation" && !isFrameworks(i))) {
    return undefined;
  }
  if (words.includes("attestation") && !hasStar && !beside.some(isRequest)) {
    return undefined;
  }

  const columnsOf = (names: NamedFramework[]) =>
    names.map(({ columns }) => columns);
  const isOr = (word: string) => /^(?:or|vs|versus)$/.test(word);
  const firstNegation = words.findIndex((word) => NEGATION_WORDS.has(word));
  if (firstNegation < 0) {
    if (!words.some(isOr)) return { anyOf: [columnsOf(named)], noneOf: [] };
    // "hipaa, hitrust or pci dss" is any of the three; beside an "and", which
    // binds closer, each "or" starts another way to answer.
    if (!words.includes("and")) {
      return { anyOf: columnsOf(named).map((columns) => [columns]), noneOf: [] };
    }
    const ways = new Map<number, NamedFramework[]>();
    for (const name of named) {
      const way = words.slice(0, name.at).filter(isOr).length;
      ways.set(way, [...(ways.get(way) ?? []), name]);
    }
    return { anyOf: [...ways.values()].map(columnsOf), noneOf: [] };
  }

  const unclear: FrameworkRequest = { anyOf: [], noneOf: [] };
  const wanted = named.filter(({ at }) => at < firstNegation);
  const unwanted = named.filter(({ at }) => at > firstNegation);
  // The words from a place up to the next framework named after it.
  const upToNext = (from: number): string[] | undefined => {
    const next = Math.min(
      ...named.filter(({ at }) => at > from).map(({ at }) => at)
    );
    return next === Infinity ? undefined : words.slice(from + 1, next);
  };
  const isJoin = (word: string) => word === "and" || isOr(word);
  if (unwanted.length === 0) {
    // "hipaa not covered": only clear about a single framework.
    const isSingle = new Set(wanted.map(({ columns }) => columns.join())).size === 1;
    const negations = words.filter((word) => NEGATION_WORDS.has(word)).length;
    return isSingle && negations === 1
      ? { anyOf: [[]], noneOf: columnsOf(wanted) }
      : unclear;
  }
  for (let i = firstNegation; i < words.length; i++) {
    const between = upToNext(i);
    const isNegation = NEGATION_WORDS.has(words[i]);
    // "not without hipaa", and a negation that follows its framework.
    if (
      isNegation &&
      (between === undefined || between.some((word) => NEGATION_WORDS.has(word)))
    ) {
      return unclear;
    }
    // "without hipaa and with pci dss" turns back to what is wanted.
    if (
      isJoin(words[i]) &&
      between !== undefined &&
      !between.some((word) => NEGATION_WORDS.has(word)) &&
      !between.every((word) => FRAMEWORK_WORDS.has(word))
    ) {
      return unclear;
    }
  }
  if (
    wanted.length > 0 &&
    (/[,;]/.test(text) ||
      words.some(isOr) ||
      upToNext(firstNegation)?.some(isJoin))
  ) {
    return unclear;
  }
  return { anyOf: [columnsOf(wanted)], noneOf: columnsOf(unwanted) };
}

/** Whether a service answers a request for frameworks in a cloud. */
function answersRequest(
  svc: ServiceEntry,
  request: FrameworkRequest,
  cloud: CloudToggle
): boolean {
  const flags = cloud === "azure" ? svc.azure : svc.azureGovernment;
  const audited = cloudFrameworks(cloud);
  const isTicked = (columns: FrameworkKey[]) => columns.some((k) => flags[k]);
  return (
    request.anyOf.some((way) => way.every(isTicked)) &&
    // A framework the source does not audit says nothing about who lacks it.
    request.noneOf.every(
      (columns) => columns.some((k) => audited.includes(k)) && !isTicked(columns)
    )
  );
}

/** The framework columns in effect, and why (see shownColumns). */
export interface ShownColumns {
  /** The columns the matrix shows, counts, filters by and exports. */
  frameworks: FrameworkKey[];
  /**
   * What the framework menu shows: "searched" when the search names several
   * frameworks, which no single menu entry stands for.
   */
  menu: ReportFilter | "searched";
  /**
   * Where the columns come from: the menu or a link ("picked"), the search
   * ("search"), the audited columns in place of a searched framework this
   * cloud does not audit ("fallback"), or neither ("default": Germany C5, or
   * all audited columns when the search asks for certifications).
   */
  from: "picked" | "search" | "fallback" | "default";
  /** The audited columns the search names, shown or not. */
  searched: FrameworkKey[];
  /** The frameworks the search names that this cloud does not audit. */
  searchedUnaudited: FrameworkKey[];
  /** The frameworks the search names that the matrix has no column for. */
  searchedNoColumn: string[];
}

/**
 * Chooses the framework columns: those of the framework picked in the menu or
 * set by a link (`picked`), else those the search names, else Germany C5. A
 * framework the cloud does not audit never becomes an all-dash column: it
 * falls back to all audited ones (see effectiveReport), unless the search
 * names another that is audited. A search that says "certification",
 * "certified", "framework" or "standard" (or a plural) and names no framework
 * ("what is key vault certified for") asks about every framework, so it shows
 * all audited columns too.
 */
export function shownColumns(
  cloud: CloudToggle,
  picked: ReportFilter | null,
  search: string
): ShownColumns {
  const { columns, noColumn } = searchedFrameworks(search);
  const audited = cloudFrameworks(cloud);
  const searched = columns.filter((key) => audited.includes(key));
  const rest = {
    searched,
    searchedUnaudited: columns.filter((key) => !audited.includes(key)),
    searchedNoColumn: noColumn,
  };
  const single = (report: ReportFilter, from: ShownColumns["from"]) => ({
    frameworks: visibleFrameworks(cloud, report),
    menu: effectiveReport(cloud, report),
    from,
    ...rest,
  });
  if (picked !== null) return single(picked, "picked");
  if (searched.length === 1) return single(searched[0], "search");
  if (searched.length > 1) {
    const menu = searched.length === audited.length ? "all" : "searched";
    return { frameworks: searched, menu, from: "search", ...rest };
  }
  if (columns.length > 0) return single(columns[0], "fallback");
  const asksForCertifications =
    noColumn.length === 0 &&
    / (certifications?|certified|frameworks?|standards?) /.test(
      searchWords(search)
    );
  return single(asksForCertifications ? "all" : "germanyC5", "default");
}

/**
 * The columns' part of an export's file name: the menu's value, or each
 * searched column when no single menu entry stands for them.
 */
export function columnsFileKey(shown: ShownColumns): string {
  return shown.menu === "searched" ? shown.frameworks.join("-") : shown.menu;
}

/** "A", "A and B", "A, B and C". */
function listNames(names: string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Framework columns by their headings: "CSA STAR Cert and CSA STAR Attest". */
export function columnNames(frameworks: FrameworkKey[]): string {
  return listNames(frameworks.map((key) => FRAMEWORK_LABELS[key]));
}

/**
 * The line that says which columns are shown when the search names a
 * framework, or null when it names none or "all" already answers it.
 * `switchTo` names the searched columns a picked framework hides, for the
 * button that shows them.
 */
export function columnsNote(
  cloud: CloudToggle,
  shown: ShownColumns
): { text: string; switchTo: string | null } | null {
  const { frameworks, menu, from, searched } = shown;
  const text: string[] = [];
  const hidden = searched.filter((key) => !frameworks.includes(key));
  if (from === "search") {
    const them = frameworks.length > 1 ? "them" : "it";
    text.push(
      `Showing ${columnNames(frameworks)} because your search names ${them}.`
    );
  }
  if (hidden.length > 0) {
    const also = hidden.length < searched.length ? "also " : "";
    text.push(
      `The column shown is ${columnNames(frameworks)}, the framework picked in the menu or set by the link. Your search ${also}names ${columnNames(hidden)}.`
    );
  }
  if (shown.searchedUnaudited.length > 0) {
    const names = shown.searchedUnaudited.map((key) => FRAMEWORK_FULL_NAMES[key]);
    text.push(
      `${listNames(names)} ${names.length > 1 ? "are" : "is"} not audited for ${cloudSource(cloud).name}${
        from === "fallback" ? ", so all audited frameworks are shown" : ""
      }.`
    );
  }
  if (shown.searchedNoColumn.length > 0) {
    text.push(
      `The matrix has no column for ${listNames(shown.searchedNoColumn)}.`
    );
  }
  if (text.length === 0) return null;
  // A tick must not read as the answer for a framework that is not shown.
  if (menu !== "all" && from !== "search" && hidden.length === 0) {
    text.push(`The column shown is ${columnNames(frameworks)}.`);
  }
  return {
    text: text.join(" "),
    switchTo: hidden.length > 0 ? columnNames(searched) : null,
  };
}
