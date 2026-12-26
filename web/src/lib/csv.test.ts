import { test } from "node:test";
import assert from "node:assert/strict";

import { csvField, csvFileName, toCsv } from "./csv";
import {
  columnsFileKey,
  filterServices,
  shownColumns,
  visibleFrameworks,
} from "./frameworks";
import type { ComplianceFrameworks, FrameworkKey, ServiceEntry } from "@/types/compliance";

const none: ComplianceFrameworks = {
  csaStarCertification: false,
  csaStarAttestation: false,
  iso27001_27018: false,
  iso27017: false,
  iso27701: false,
  iso9001_22301_20000: false,
  soc1_2_3: false,
  gsmaSasSm: false,
  hipaaBaa: false,
  hitrust: false,
  kIsms: false,
  pci3ds: false,
  pciDss: false,
  australiaIrap: false,
  germanyC5: false,
  singaporeMtcsLevel3: false,
  spainEnsHigh: false,
};

function service(
  serviceName: string,
  azure: Partial<ComplianceFrameworks>,
  azureGovernment: Partial<ComplianceFrameworks> = {}
): ServiceEntry {
  return {
    serviceName,
    azure: { ...none, ...azure },
    azureGovernment: { ...none, ...azureGovernment },
  };
}

test("csvField leaves plain text alone", () => {
  assert.equal(csvField("Azure Functions"), "Azure Functions");
  assert.equal(csvField(""), "");
});

test("csvField quotes a field holding a comma", () => {
  assert.equal(csvField("ISO 27001, 27018"), '"ISO 27001, 27018"');
});

test("csvField doubles inner quotes and wraps the field", () => {
  assert.equal(csvField('Say "hi"'), '"Say ""hi"""');
  assert.equal(csvField('"'), '""""');
});

test("csvField quotes line breaks", () => {
  assert.equal(csvField("line1\nline2"), '"line1\nline2"');
  assert.equal(csvField("a\r\nb"), '"a\r\nb"');
});

test("csvField defuses spreadsheet formulas with an apostrophe", () => {
  assert.equal(csvField("=1+1"), "'=1+1");
  assert.equal(csvField("+SUM(A1)"), "'+SUM(A1)");
  assert.equal(csvField("-2"), "'-2");
  assert.equal(csvField("@cmd"), "'@cmd");
  assert.equal(csvField("\tx"), "'\tx");
  // A formula that also needs quoting gets both.
  assert.equal(csvField('=HYPERLINK("a,b")'), `"'=HYPERLINK(""a,b"")"`);
  // A dash inside the text is no formula.
  assert.equal(csvField("Azure AD B2C - Preview"), "Azure AD B2C - Preview");
});

test("toCsv writes the header and one Yes/No row per service, CRLF-terminated", () => {
  const csv = toCsv(
    [service("API Management", { iso27017: true }), service("Bastion", { hitrust: true })],
    ["iso27017", "hitrust"],
    "azure"
  );
  assert.equal(
    csv,
    "Service,Cloud,ISO 27017,HITRUST\r\n" +
      "API Management,Azure,Yes,No\r\n" +
      "Bastion,Azure,No,Yes\r\n"
  );
});

test("toCsv quotes framework names and service names with commas or quotes", () => {
  const csv = toCsv(
    [service('Cognitive Services: "Speech", Vision', { iso27001_27018: true, soc1_2_3: true })],
    ["iso27001_27018", "soc1_2_3", "iso9001_22301_20000"],
    "azure"
  );
  const [header, row, end] = csv.split("\r\n");
  assert.equal(
    header,
    'Service,Cloud,"ISO 27001, 27018","SOC 1, 2, 3","ISO 9001, 22301, 20000-1"'
  );
  assert.equal(row, '"Cognitive Services: ""Speech"", Vision",Azure,Yes,Yes,No');
  assert.equal(end, "");
});

test("toCsv reads the Azure Government flags for the gov cloud", () => {
  const csv = toCsv(
    [service("Key Vault", { germanyC5: false }, { germanyC5: true })],
    ["germanyC5"],
    "gov"
  );
  assert.equal(csv, "Service,Cloud,Germany C5\r\nKey Vault,Azure Government,Yes\r\n");
});

test("toCsv with no rows or columns still writes the header", () => {
  assert.equal(toCsv([], [], "azure"), "Service,Cloud\r\n");
});

test("csvFileName names the cloud and the report", () => {
  assert.equal(csvFileName("gov", "germanyC5"), "azure-compliance-gov-germanyC5.csv");
  assert.equal(csvFileName("azure", "all"), "azure-compliance-azure-all.csv");
});

// The rows and columns the matrix shows are the ones Export CSV writes:
// filterServices picks the rows, visibleFrameworks the columns.
const matrix: ServiceEntry[] = [
  service("Azure Blob Storage", { germanyC5: true, iso27017: true, australiaIrap: true }),
  service("Azure Files Storage", {}),
  service("Key Vault", { germanyC5: true }, { germanyC5: true }),
  service("Storage, \"Archive\" tier", { germanyC5: true }),
];

test("toCsv of the Azure all-frameworks view writes the 16 Appendix A columns", () => {
  const frameworks = visibleFrameworks("azure", "all");
  assert.equal(frameworks.length, 16);
  const rows = filterServices(matrix, "", "azure", "all", frameworks);
  const [header, first] = toCsv(rows, frameworks, "azure").split("\r\n");
  const columns = header.match(/("[^"]*"|[^,]+)/g) ?? [];
  assert.equal(columns.length, 2 + 16);
  assert.ok(!header.includes("IRAP"), "the stale Australia IRAP column is not exported");
  assert.ok(header.endsWith("Germany C5,Singapore MTCS Level 3,Spain ENS High"));
  // Blob Storage's IRAP flag stays out; its two Appendix A flags are Yes.
  const cells = first.split(",");
  assert.equal(cells.length, 2 + 16);
  assert.equal(cells.filter((c) => c === "Yes").length, 2);
});

test("toCsv exports only the rows the search and compliance filters leave", () => {
  const frameworks = visibleFrameworks("azure", "germanyC5");
  assert.deepEqual(frameworks, ["germanyC5"]);
  const rows = filterServices(matrix, "STORAGE", "azure", "compliant", frameworks);
  // The export follows the on-screen order: the row whose name starts with
  // the search comes ahead of the one that only mentions it.
  assert.equal(
    toCsv(rows, frameworks, "azure"),
    "Service,Cloud,Germany C5\r\n" +
      '"Storage, ""Archive"" tier",Azure,Yes\r\n' +
      "Azure Blob Storage,Azure,Yes\r\n"
  );
  const none = filterServices(matrix, "storage", "azure", "none", frameworks);
  assert.equal(toCsv(none, frameworks, "azure"), "Service,Cloud,Germany C5\r\nAzure Files Storage,Azure,No\r\n");
});

test("filterServices partial keeps services with some but not all visible frameworks", () => {
  const frameworks: FrameworkKey[] = ["germanyC5", "iso27017"];
  const names = (c: "all" | "compliant" | "partial" | "none") =>
    filterServices(matrix, "", "azure", c, frameworks).map((s) => s.serviceName);
  assert.deepEqual(names("compliant"), ["Azure Blob Storage"]);
  assert.deepEqual(names("partial"), ["Key Vault", 'Storage, "Archive" tier']);
  assert.deepEqual(names("none"), ["Azure Files Storage"]);
  assert.equal(names("all").length, 4);
});

test("filterServices reads the Azure Government flags for the gov cloud", () => {
  const frameworks = visibleFrameworks("gov", "germanyC5");
  const rows = filterServices(matrix, "", "gov", "compliant", frameworks);
  assert.equal(
    toCsv(rows, frameworks, "gov"),
    "Service,Cloud,Germany C5\r\nKey Vault,Azure Government,Yes\r\n"
  );
});

test("an export has the columns a searched framework puts on screen", () => {
  const services = [service("Azure Key Vault", { hipaaBaa: true, pciDss: true })];
  const exported = (search: string) => {
    const shown = shownColumns("azure", null, search);
    return [
      csvFileName("azure", columnsFileKey(shown)),
      toCsv(services, shown.frameworks, "azure"),
    ];
  };
  assert.deepEqual(exported("key vault hipaa"), [
    "azure-compliance-azure-hipaaBaa.csv",
    "Service,Cloud,HIPAA BAA\r\nAzure Key Vault,Azure,Yes\r\n",
  ]);
  assert.deepEqual(exported("key vault pci"), [
    "azure-compliance-azure-pci3ds-pciDss.csv",
    "Service,Cloud,PCI 3DS,PCI DSS\r\nAzure Key Vault,Azure,No,Yes\r\n",
  ]);
});
