import { type CloudToggle, type FrameworkKey, type ServiceEntry } from "@/types/compliance";
import { FRAMEWORK_FULL_NAMES } from "@/lib/constants";

/**
 * Quote one CSV field (RFC 4180): wrap in double quotes when it holds a
 * comma, quote, CR or LF, doubling inner quotes. A field that a spreadsheet
 * would read as a formula (=, +, -, @, tab, CR) gets a leading apostrophe.
 */
export function csvField(value: string): string {
  let v = value;
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  if (/[",\r\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

/**
 * Turn the matrix as filtered on screen into CSV text: one header row
 * (Service, Cloud, then one column per visible framework) and one row per
 * service, with "Yes" or "No" per framework. Lines end in CRLF.
 */
export function toCsv(
  services: ServiceEntry[],
  frameworks: FrameworkKey[],
  cloud: CloudToggle
): string {
  const cloudName = cloud === "azure" ? "Azure" : "Azure Government";
  const header = ["Service", "Cloud", ...frameworks.map((k) => FRAMEWORK_FULL_NAMES[k])];
  const rows = services.map((svc) => {
    const flags = cloud === "azure" ? svc.azure : svc.azureGovernment;
    return [
      svc.serviceName,
      cloudName,
      ...frameworks.map((k) => (flags[k] ? "Yes" : "No")),
    ];
  });
  return [header, ...rows].map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}

/** File name for an export, e.g. azure-compliance-gov-germanyC5.csv. */
export function csvFileName(cloud: CloudToggle, report: string): string {
  return `azure-compliance-${cloud}-${report}.csv`;
}

/** Start a browser download of CSV text (UTF-8 with BOM so Excel reads it right). */
export function downloadCsv(csv: string, fileName: string): void {
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
