import type { CloudToggle, FrameworkKey, ReportFilter } from "@/types/compliance";
import { FRAMEWORK_KEYS, GOV_AUDITED_FRAMEWORKS } from "@/lib/constants";

/**
 * The frameworks the source audits in a cloud, in FRAMEWORK_KEYS order:
 * all 17 for Azure, the 11 Appendix B columns for Azure Government.
 */
export function cloudFrameworks(cloud: CloudToggle): FrameworkKey[] {
  if (cloud === "azure") return FRAMEWORK_KEYS;
  return FRAMEWORK_KEYS.filter((k) => GOV_AUDITED_FRAMEWORKS.includes(k));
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
