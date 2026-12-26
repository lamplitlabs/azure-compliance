import type {
  CloudToggle,
  ComplianceFilter,
  FrameworkKey,
  ReportFilter,
} from "@/types/compliance";
import { FRAMEWORK_KEYS } from "@/lib/constants";

/** The filters a shared link carries in its query. */
export interface UrlFilters {
  search: string;
  cloud: CloudToggle;
  /** The framework picked or linked; null when the columns follow the search. */
  report: ReportFilter | null;
  compliance: ComplianceFilter;
}

/** The filters of a page opened without a query, as the static export renders it. */
export const DEFAULT_FILTERS: UrlFilters = {
  search: "",
  cloud: "azure",
  report: null,
  compliance: "all",
};

const COMPLIANCE_FILTERS: ComplianceFilter[] = [
  "all",
  "compliant",
  "partial",
  "none",
];

/** Read the filters from a query string; a value the page has no control for is ignored. */
export function parseFilters(query: string): UrlFilters {
  const params = new URLSearchParams(query);
  const report = params.get("report") || params.get("framework");
  const compliance = params.get("compliance") as ComplianceFilter;
  return {
    search: params.get("q") || params.get("search") || "",
    cloud: params.get("cloud") === "gov" ? "gov" : "azure",
    report:
      report === "all" || FRAMEWORK_KEYS.includes(report as FrameworkKey)
        ? (report as ReportFilter)
        : null,
    compliance: COMPLIANCE_FILTERS.includes(compliance) ? compliance : "all",
  };
}

/** The query string, without "?", that reopens these filters. */
export function filtersToQuery(filters: UrlFilters): string {
  const params = new URLSearchParams();
  if (filters.search) params.set("q", filters.search);
  if (filters.cloud !== "azure") params.set("cloud", filters.cloud);
  // A picked Germany C5 is written too, so a reload or a shared link keeps it
  // when the search names another framework.
  if (filters.report !== null) params.set("report", filters.report);
  if (filters.compliance !== "all")
    params.set("compliance", filters.compliance);
  return params.toString();
}
