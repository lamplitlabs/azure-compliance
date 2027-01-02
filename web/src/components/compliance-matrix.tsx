"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Search, Check, Minus, Share2, Download } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  type AzureComplianceReport,
  type ComplianceFilter,
  type FrameworkKey,
  type ReportFilter,
} from "@/types/compliance";
import {
  DATA_URL,
  FRAMEWORK_KEYS,
  FRAMEWORK_LABELS,
  FRAMEWORK_FULL_NAMES,
} from "@/lib/constants";
import {
  cloudFrameworks,
  cloudNote,
  cloudSource,
  columnNames,
  columnsFileKey,
  columnsNote,
  filterServices,
  shownCloud,
  shownColumns,
  unauditedFrameworks,
} from "@/lib/frameworks";
import { csvFileName, downloadCsv, toCsv } from "@/lib/csv";
import {
  DEFAULT_FILTERS,
  filtersToQuery,
  parseFilters,
  type UrlFilters,
} from "@/lib/url-filters";
import { copyText } from "@/lib/clipboard";

function formatDateTime(dateStr: string | undefined): string {
  if (!dateStr || dateStr === "N/A") return "N/A";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return (
      d.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      }) +
      " " +
      d.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      })
    );
  } catch {
    return dateStr;
  }
}

/** The value once it has held for delay ms, and a setter to apply one at once. */
function useDebounce<T>(value: T, delay: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return [debounced, setDebounced] as const;
}

/** Update URL query parameters without reloading the page. */
function updateQueryParams(filters: UrlFilters) {
  if (typeof window === "undefined") return;
  const qs = filtersToQuery(filters);
  const newUrl = qs
    ? `${window.location.pathname}?${qs}`
    : window.location.pathname;
  window.history.replaceState(null, "", newUrl);
}

const subscribeNothing = () => () => {};

/** False in the static export and while React hydrates it, true afterwards. */
function useHydrated() {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false
  );
}

export function ComplianceMatrix() {
  const [data, setData] = useState<AzureComplianceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // What the last press of Share did; null while the button shows "Share".
  const [copied, setCopied] = useState<boolean | null>(null);

  // The static export is built without a query, so the first render uses the
  // defaults and the link's filters are applied once the page has hydrated.
  const [search, setSearch] = useState(DEFAULT_FILTERS.search);
  // The cloud picked with the toggle or set by the link; null until then, when
  // the cloud follows the search.
  const [pickedCloud, setPickedCloud] = useState(DEFAULT_FILTERS.cloud);
  // The framework picked in the menu or set by the link; null until then, when
  // the columns follow the frameworks the search names.
  const [pickedReport, setPickedReport] = useState(DEFAULT_FILTERS.report);
  const [complianceFilter, setComplianceFilter] = useState(
    DEFAULT_FILTERS.compliance
  );
  const [debouncedSearch, setDebouncedSearch] = useDebounce(search, 200);
  const cloudToggle = shownCloud(pickedCloud, debouncedSearch);

  const hydrated = useHydrated();
  const [linked, setLinked] = useState<UrlFilters | null>(null);
  if (hydrated && linked === null) {
    const filters = parseFilters(window.location.search);
    setLinked(filters);
    setSearch(filters.search);
    setDebouncedSearch(filters.search);
    setPickedCloud(filters.cloud);
    setPickedReport(filters.report);
    setComplianceFilter(filters.compliance);
  }

  // Sync filters to URL query params, once the link's own have been read
  useEffect(() => {
    if (linked === null) return;
    updateQueryParams({
      search: debouncedSearch,
      cloud: pickedCloud,
      report: pickedReport,
      compliance: complianceFilter,
    });
  }, [linked, debouncedSearch, pickedCloud, pickedReport, complianceFilter]);

  // Auto-scroll to matrix section if query params are present
  useEffect(() => {
    if (linked !== null && filtersToQuery(linked) !== "") {
      setTimeout(() => {
        document
          .getElementById("compliance-matrix")
          ?.scrollIntoView({ behavior: "smooth" });
      }, 300);
    }
  }, [linked]);

  const copyShareLink = useCallback(() => {
    const url = window.location.href;
    copyText(url).then((ok) => {
      setCopied(ok);
      // A failure stays longer: it asks the reader to do something.
      setTimeout(() => setCopied(null), ok ? 2000 : 5000);
    });
  }, []);

  useEffect(() => {
    async function loadData() {
      try {
        const resp = await fetch(DATA_URL);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json: AzureComplianceReport = await resp.json();
        setData(json);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load data");
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  // Determine which framework columns to show: only the frameworks the source
  // audits in this cloud (Appendix A for Azure, Appendix B for Azure
  // Government), and a framework it does not audit falls back to all of those.
  const shown = useMemo(
    () => shownColumns(cloudToggle, pickedReport, debouncedSearch),
    [cloudToggle, pickedReport, debouncedSearch]
  );
  const visibleFrameworks = shown.frameworks;
  const notes = [
    {
      note: cloudNote(pickedCloud, debouncedSearch),
      followSearch: () => setPickedCloud(null),
    },
    {
      note: columnsNote(cloudToggle, shown),
      followSearch: () => setPickedReport(null),
    },
  ];
  const menuLabel = (value: string) =>
    value === "all"
      ? "All Frameworks"
      : value === "searched"
        ? `Searched: ${columnNames(visibleFrameworks)}`
        : FRAMEWORK_FULL_NAMES[value as FrameworkKey];
  const unaudited = unauditedFrameworks(cloudToggle);
  const source = cloudSource(cloudToggle);

  // The rows on screen are the rows Export CSV writes.
  const filteredServices = useMemo(() => {
    if (!data) return [];
    return filterServices(
      data.services,
      debouncedSearch,
      cloudToggle,
      complianceFilter,
      visibleFrameworks
    );
  }, [
    data,
    debouncedSearch,
    cloudToggle,
    complianceFilter,
    visibleFrameworks,
  ]);

  const exportCsv = useCallback(() => {
    downloadCsv(
      toCsv(filteredServices, visibleFrameworks, cloudToggle),
      csvFileName(cloudToggle, columnsFileKey(shown))
    );
  }, [filteredServices, visibleFrameworks, cloudToggle, shown]);

  const lastCheck = data?.lastCheck || data?.generatedAt || "N/A";
  const lastSync = data?.lastSync || data?.generatedAt || "N/A";
  const disclaimer =
    data?.disclaimer ||
    "This data reflects Microsoft's platform-level compliance attestation scope as published in the official audit reports obtained from the Service Trust Portal. It does NOT constitute a compliance certification for any customer workload. Customers must independently assess their own control implementations.";

  return (
    <div id="compliance-matrix" className="flex flex-1 flex-col scroll-mt-14">
      {/* Page Title */}
      <div className="mx-auto w-full max-w-7xl px-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">
              Compliance Matrix
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Interactive compliance coverage matrix for Azure services across{" "}
              {FRAMEWORK_KEYS.length} frameworks.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={exportCsv}
              disabled={!data || filteredServices.length === 0}
              title={`Download the ${filteredServices.length} services shown as CSV`}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={copyShareLink}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              <span aria-live="polite">
                {copied === null
                  ? "Share"
                  : copied
                    ? "Copied!"
                    : "Copy the address bar"}
              </span>
            </Button>
          </div>
        </div>
        {data && (
          <div className="mt-2 flex gap-4 text-xs text-muted-foreground">
            <span>Last check: {formatDateTime(lastCheck)}</span>
            <span>Last sync: {formatDateTime(lastSync)}</span>
          </div>
        )}
      </div>

      {/* Toolbar */}
      <div className="mx-auto mt-4 flex w-full max-w-7xl flex-wrap items-center gap-3 px-4">
        {/* Search */}
        <div className="relative min-w-[250px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search Azure services..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* Cloud Toggle */}
        <div className="inline-flex items-center rounded-lg border bg-muted p-0.5">
          <button
            onClick={() => setPickedCloud("azure")}
            aria-pressed={cloudToggle === "azure"}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-all ${
              cloudToggle === "azure"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span className="flex items-center gap-1.5">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  cloudToggle === "azure" ? "bg-blue-500" : "bg-blue-500/40"
                }`}
              />
              Azure
            </span>
          </button>
          <button
            onClick={() => setPickedCloud("gov")}
            aria-pressed={cloudToggle === "gov"}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-all ${
              cloudToggle === "gov"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span className="flex items-center gap-1.5">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  cloudToggle === "gov" ? "bg-purple-500" : "bg-purple-500/40"
                }`}
              />
              Azure Gov
            </span>
          </button>
        </div>

        {/* Compliance Report Selector: shows the framework in effect */}
        <Select
          value={shown.menu}
          onValueChange={(v) => {
            if (v !== null && v !== "searched") {
              setPickedReport(v as ReportFilter);
            }
          }}
        >
          <SelectTrigger className="w-[220px]">
            <SelectValue placeholder="Germany C5">{menuLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {shown.menu === "searched" && (
              <SelectItem value="searched">{menuLabel("searched")}</SelectItem>
            )}
            <SelectItem value="all">All Frameworks</SelectItem>
            {cloudFrameworks(cloudToggle).map((key) => (
              <SelectItem key={key} value={key}>
                {FRAMEWORK_FULL_NAMES[key]}
              </SelectItem>
            ))}
            {unaudited.length > 0 && (
              <SelectGroup>
                <SelectLabel>Not in the {source.name} source</SelectLabel>
                {unaudited.map((key) => (
                  <SelectItem key={key} value={key} disabled>
                    {FRAMEWORK_FULL_NAMES[key]}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>

        {/* Compliance Filter */}
        <Select
          value={complianceFilter}
          onValueChange={(v) => {
            if (v) setComplianceFilter(v as ComplianceFilter);
          }}
        >
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="All Services">
              {(value: ComplianceFilter) => COMPLIANCE_FILTER_LABELS[value]}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(COMPLIANCE_FILTER_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Which cloud and columns are shown, when the search names them */}
      {notes.some(({ note }) => note) && (
        <div
          role="status"
          className="mx-auto mt-3 flex w-full max-w-7xl flex-col gap-2 px-4 text-sm"
        >
          {notes.map(
            ({ note, followSearch }, i) =>
              note && (
                <div
                  key={i}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2"
                >
                  <p>{note.text}</p>
                  {note.switchTo && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-auto min-h-7 max-w-full whitespace-normal text-left"
                      onClick={followSearch}
                    >
                      Show {note.switchTo}
                    </Button>
                  )}
                </div>
              )
          )}
        </div>
      )}

      {/* Stats */}
      {data && (
        <div className="mx-auto mt-3 flex w-full max-w-7xl flex-wrap gap-4 px-4 text-sm text-muted-foreground sm:gap-6">
          <span>
            Showing{" "}
            <span className="font-semibold text-foreground">
              {filteredServices.length}
            </span>{" "}
            of{" "}
            <span className="font-semibold text-foreground">
              {data.services.length}
            </span>{" "}
            services
          </span>
          <span>
            Frameworks:{" "}
            <span className="font-semibold text-foreground">
              {visibleFrameworks.length}
            </span>
            {visibleFrameworks.length < FRAMEWORK_KEYS.length && (
              <span className="text-xs"> of {FRAMEWORK_KEYS.length}</span>
            )}
          </span>
          <span>
            Cloud:{" "}
            <span className="font-semibold text-foreground">
              {cloudToggle === "azure" ? "Azure" : "Azure Government"}
            </span>
          </span>
        </div>
      )}

      {/* Source note: the frameworks this cloud's appendix has no column for */}
      {data && unaudited.length > 0 && (
        <p className="mx-auto mt-2 w-full max-w-7xl px-4 text-xs text-muted-foreground">
          {pickedReport !== null && pickedReport !== shown.menu && (
            <>
              {FRAMEWORK_FULL_NAMES[pickedReport as FrameworkKey]} is not
              audited for {source.name}, so all audited frameworks are
              shown.{" "}
            </>
          )}
          Microsoft&apos;s {source.name} table ({source.appendix}) audits{" "}
          {FRAMEWORK_KEYS.length - unaudited.length} of the{" "}
          {FRAMEWORK_KEYS.length} frameworks; it has no column for{" "}
          {unaudited.map((k) => FRAMEWORK_FULL_NAMES[k]).join(", ")}.
        </p>
      )}

      {/* Table */}
      <div className="mx-auto mt-4 w-full max-w-7xl overflow-x-auto px-4 pb-6">
        {loading && (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            <div className="mr-3 h-5 w-5 animate-spin rounded-full border-2 border-border border-t-foreground" />
            Loading compliance data...
          </div>
        )}

        {error && (
          <div className="py-12 text-center text-muted-foreground">
            Failed to load data.
            <br />
            <small>{error}</small>
          </div>
        )}

        {!loading && !error && filteredServices.length === 0 && (
          <div className="py-12 text-center text-muted-foreground">
            No services match your filters.
          </div>
        )}

        {!loading && !error && filteredServices.length > 0 && (
          <div className="rounded-lg border shadow-sm">
            <Table>
              <TableHeader>
                {/* Cloud indicator row */}
                <TableRow>
                  <TableHead
                    rowSpan={2}
                    className="sticky left-0 z-20 min-w-[220px] border-b-2 bg-background max-sm:min-w-40"
                  >
                    Service
                  </TableHead>
                  <TableHead
                    colSpan={visibleFrameworks.length}
                    className="border-b text-center text-xs uppercase tracking-wider"
                  >
                    <Badge
                      variant="secondary"
                      className={
                        cloudToggle === "azure"
                          ? "bg-blue-500/15 text-blue-400 dark:text-blue-300"
                          : "bg-purple-500/15 text-purple-400 dark:text-purple-300"
                      }
                    >
                      {cloudToggle === "azure" ? "Azure" : "Azure Government"}
                    </Badge>
                  </TableHead>
                </TableRow>

                {/* Framework header row */}
                <TableRow>
                  {visibleFrameworks.map((key) => (
                    <TableHead
                      key={key}
                      className="whitespace-nowrap text-center text-[0.65rem] font-semibold text-muted-foreground"
                      title={FRAMEWORK_FULL_NAMES[key]}
                    >
                      {FRAMEWORK_LABELS[key]}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>

              <TableBody>
                {filteredServices.map((svc) => {
                  const cloudData =
                    cloudToggle === "azure"
                      ? svc.azure
                      : svc.azureGovernment;
                  return (
                    <TableRow
                      key={svc.serviceName}
                      className="hover:bg-muted/50"
                    >
                      <TableCell className="sticky left-0 z-10 border-r-2 bg-background font-medium max-sm:whitespace-normal">
                        {/* On a phone a one-line name makes this pinned
                            column wider than the screen and hides every tick. */}
                        <div className="max-sm:w-36">{svc.serviceName}</div>
                      </TableCell>
                      {visibleFrameworks.map((key) => (
                        <ComplianceCell key={key} value={cloudData[key]} />
                      ))}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* Disclaimer */}
      <div className="mx-auto w-full max-w-7xl px-4 pb-8">
        <div className="rounded-lg border bg-card p-4 text-sm leading-relaxed text-muted-foreground">
          <strong className="text-foreground">Disclaimer:</strong> {disclaimer}
        </div>
      </div>
    </div>
  );
}

const COMPLIANCE_FILTER_LABELS: Record<ComplianceFilter, string> = {
  all: "All Services",
  compliant: "Fully Compliant",
  partial: "Partially Compliant",
  none: "No Compliance",
};

function ComplianceCell({
  value,
  className,
}: {
  value: boolean;
  className?: string;
}) {
  return (
    <TableCell className={`text-center ${className || ""}`}>
      {/* The icons are hidden from screen readers, so the cell says it in
          words, as the CSV does. "relative" keeps that text inside the
          table's sideways scroll. */}
      <div className="relative">
        {value ? (
          <Check className="mx-auto h-4 w-4 text-green-500" />
        ) : (
          <Minus className="mx-auto h-3 w-3 text-muted-foreground/30" />
        )}
        <span className="sr-only">{value ? "Yes" : "No"}</span>
      </div>
    </TableCell>
  );
}
