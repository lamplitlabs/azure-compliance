package report

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"reflect"
	"sort"
	"strings"
	"unicode"
)

// ComplianceFrameworks holds the compliance status for all 17 frameworks.
type ComplianceFrameworks struct {
	CsaStarCertification bool `json:"csaStarCertification"`
	CsaStarAttestation   bool `json:"csaStarAttestation"`
	Iso27001_27018       bool `json:"iso27001_27018"`
	Iso27017             bool `json:"iso27017"`
	Iso27701             bool `json:"iso27701"`
	Iso9001_22301_20000  bool `json:"iso9001_22301_20000"`
	Soc1_2_3             bool `json:"soc1_2_3"`
	GsmaSasSm            bool `json:"gsmaSasSm"`
	HipaaBaa             bool `json:"hipaaBaa"`
	Hitrust              bool `json:"hitrust"`
	KIsms                bool `json:"kIsms"`
	Pci3ds               bool `json:"pci3ds"`
	PciDss               bool `json:"pciDss"`
	AustraliaIrap        bool `json:"australiaIrap"`
	GermanyC5            bool `json:"germanyC5"`
	SingaporeMtcsLevel3  bool `json:"singaporeMtcsLevel3"`
	SpainEnsHigh         bool `json:"spainEnsHigh"`
}

// ServiceEntry represents a single Azure service's compliance data.
type ServiceEntry struct {
	ServiceName     string               `json:"serviceName"`
	Azure           ComplianceFrameworks `json:"azure"`
	AzureGovernment ComplianceFrameworks `json:"azureGovernment"`
}

// ComplianceInput is the raw input from the AI parser.
type ComplianceInput struct {
	SourceDocument string         `json:"sourceDocument"`
	VerifiedDate   string         `json:"verifiedDate"`
	Entries        []ServiceEntry `json:"entries"`
}

// AzureComplianceReport is the final output format.
type AzureComplianceReport struct {
	SchemaVersion     string         `json:"schemaVersion"`
	GeneratedAt       string         `json:"generatedAt"`
	LastCheck         string         `json:"lastCheck"`
	LastSync          string         `json:"lastSync"`
	SourceDescription string         `json:"sourceDescription"`
	Frameworks        []string       `json:"frameworks"`
	Clouds            []string       `json:"clouds"`
	Disclaimer        string         `json:"disclaimer"`
	Services          []ServiceEntry `json:"services"`
}

// dedupKey folds a service name into the key Build deduplicates on: case is
// folded, and every run of spaces, hyphens and Unicode dashes counts as one
// separator, so "Azure Arc-enabled Kubernetes", "Azure Arc enabled
// Kubernetes" and "azure arc - enabled  kubernetes" are one service.
func dedupKey(name string) string {
	fields := strings.FieldsFunc(strings.ToLower(name), func(r rune) bool {
		return unicode.IsSpace(r) || r == '-' || unicode.Is(unicode.Pd, r)
	})
	return strings.Join(fields, " ")
}

// mergeFrameworks returns the union of two framework sets: a framework is
// covered when either set marks it covered.
func mergeFrameworks(a, b ComplianceFrameworks) ComplianceFrameworks {
	out := a
	ov := reflect.ValueOf(&out).Elem()
	bv := reflect.ValueOf(b)
	for i := 0; i < ov.NumField(); i++ {
		if bv.Field(i).Bool() {
			ov.Field(i).SetBool(true)
		}
	}
	return out
}

// govUnauditedFrameworks lists, by JSON key, the frameworks that Appendix B
// ("Azure Government Services in Audit Scope") of the Service Trust Portal
// compliance document has no column for. That table has 11 columns:
// csaStarCertification, csaStarAttestation, iso27001_27018, iso27017,
// iso27701, iso9001_22301_20000, soc1_2_3, hipaaBaa, hitrust, pciDss and
// germanyC5. A Government flag for any framework below cannot come from the
// source, so Build clears it.
var govUnauditedFrameworks = []string{
	"gsmaSasSm",
	"kIsms",
	"pci3ds",
	"australiaIrap",
	"singaporeMtcsLevel3",
	"spainEnsHigh",
}

// azureUnauditedFrameworks lists, by JSON key, the frameworks that Appendix A
// ("Azure Services in Audit Scope") of the Service Trust Portal compliance
// document has no column for. The November 2026 edition dropped the
// Australia IRAP column, so an Azure IRAP flag can only come from an older
// edition and Build clears it. The key stays in the schema.
var azureUnauditedFrameworks = []string{
	"australiaIrap",
}

// clearGovUnaudited sets every framework in govUnauditedFrameworks to false
// in svc's Azure Government flags, logging each flag it clears.
func clearGovUnaudited(svc *ServiceEntry) {
	clearUnaudited(svc.ServiceName, "Azure Government", "Government table", &svc.AzureGovernment, govUnauditedFrameworks)
}

// clearAzureUnaudited sets every framework in azureUnauditedFrameworks to
// false in svc's Azure flags, logging each flag it clears.
func clearAzureUnaudited(svc *ServiceEntry) {
	clearUnaudited(svc.ServiceName, "Azure", "Azure table", &svc.Azure, azureUnauditedFrameworks)
}

// clearUnaudited sets each framework named in keys to false in fw, logging
// every flag it clears under the given cloud and source table names.
func clearUnaudited(serviceName, cloud, table string, fw *ComplianceFrameworks, keys []string) {
	v := reflect.ValueOf(fw).Elem()
	t := v.Type()
	for _, key := range keys {
		for i := 0; i < t.NumField(); i++ {
			if t.Field(i).Tag.Get("json") != key {
				continue
			}
			if v.Field(i).Bool() {
				log.Printf("[COMPLIANCE WARNING] Service '%s' had %s '%s', which the source's %s has no column for. Cleared it.", serviceName, cloud, key, table)
				v.Field(i).SetBool(false)
			}
		}
	}
}

// Build creates the final compliance report from parsed input. Entries that
// share a dedupKey are merged into one service under the first entry's name,
// each framework flag in each cloud covered when either entry covers it, so a
// service the source lists once per cloud publishes as one row carrying both.
// Azure Government flags for frameworks the source's Government table has no
// column for (govUnauditedFrameworks) are cleared, and so are Azure flags for
// frameworks the source's Azure table has no column for
// (azureUnauditedFrameworks).
func Build(input *ComplianceInput, lastCheck, lastSync string) *AzureComplianceReport {
	serviceMap := make(map[string]ServiceEntry)
	orderMap := make(map[string]int)
	idx := 0

	for _, entry := range input.Entries {
		key := dedupKey(entry.ServiceName)
		if first, exists := serviceMap[key]; exists {
			log.Printf("[COMPLIANCE WARNING] Duplicate entry for '%s'. Merged its flags into '%s'.", entry.ServiceName, first.ServiceName)
			first.Azure = mergeFrameworks(first.Azure, entry.Azure)
			first.AzureGovernment = mergeFrameworks(first.AzureGovernment, entry.AzureGovernment)
			serviceMap[key] = first
			continue
		}
		serviceMap[key] = entry
		orderMap[key] = idx
		idx++
	}

	// Sort alphabetically
	services := make([]ServiceEntry, 0, len(serviceMap))
	for _, svc := range serviceMap {
		clearGovUnaudited(&svc)
		clearAzureUnaudited(&svc)
		services = append(services, svc)
	}
	sort.Slice(services, func(i, j int) bool {
		return strings.ToLower(services[i].ServiceName) < strings.ToLower(services[j].ServiceName)
	})

	// A service with no framework in either cloud is almost always a parse
	// miss (a row the parser read as empty), so say so in the sync log
	// instead of publishing it silently.
	noFramework := 0
	for _, svc := range services {
		if svc.Azure == (ComplianceFrameworks{}) && svc.AzureGovernment == (ComplianceFrameworks{}) {
			log.Printf("[COMPLIANCE WARNING] Service '%s' has no framework in either cloud (possible parse miss)", svc.ServiceName)
			noFramework++
		}
	}
	if noFramework > 0 {
		log.Printf("[COMPLIANCE WARNING] %d of %d services have no framework in either cloud", noFramework, len(services))
	}

	// A service with Azure coverage but no Azure Government flag at all is
	// either outside the Government audit scope or a whole Government row the
	// parser dropped (as once happened to Table Storage). Log each one, and a
	// count, so a dropped row shows in the sync log and can be checked against
	// Appendix B instead of publishing unseen.
	azureOnly := 0
	for _, svc := range services {
		if svc.Azure != (ComplianceFrameworks{}) && svc.AzureGovernment == (ComplianceFrameworks{}) {
			log.Printf("[COMPLIANCE WARNING] Service '%s' has Azure flags but no Azure Government flag (check Appendix B for a dropped row)", svc.ServiceName)
			azureOnly++
		}
	}
	if azureOnly > 0 {
		log.Printf("[COMPLIANCE WARNING] %d of %d services have Azure flags but no Azure Government flag", azureOnly, len(services))
	}

	return &AzureComplianceReport{
		SchemaVersion:     "2.0",
		GeneratedAt:       input.VerifiedDate,
		LastCheck:         lastCheck,
		LastSync:          lastSync,
		SourceDescription: input.SourceDocument,
		Frameworks: []string{
			"CSA STAR Certification",
			"CSA STAR Attestation",
			"ISO 27001, 27018",
			"ISO 27017",
			"ISO 27701",
			"ISO 9001, 22301, 20000-1",
			"SOC 1, 2, 3",
			"GSMA SAS-SM",
			"HIPAA BAA",
			"HITRUST",
			"K-ISMS",
			"PCI 3DS",
			"PCI DSS",
			"Australia IRAP",
			"Germany C5",
			"Singapore MTCS Level 3",
			"Spain ENS High",
		},
		Clouds:     []string{"Azure", "Azure Government"},
		Disclaimer: "This data reflects Microsoft's platform-level compliance attestation scope as published in the official audit reports obtained from the Service Trust Portal. It does NOT constitute a compliance certification for any customer workload. Customers must independently assess their own control implementations.",
		Services:   services,
	}
}

// RefreshLastCheck rewrites the lastCheck field of the published report at
// path, leaving every other field as it was. The sync job calls it when the
// source document is unchanged and the full rebuild is skipped, so the site
// still shows when the source was last checked.
func RefreshLastCheck(path, lastCheck string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("read %s: %w", path, err)
	}

	var published AzureComplianceReport
	if err := json.Unmarshal(data, &published); err != nil {
		return fmt.Errorf("parse %s: %w", path, err)
	}
	if published.LastCheck == lastCheck {
		return nil
	}
	published.LastCheck = lastCheck

	updated, err := json.MarshalIndent(&published, "", "  ")
	if err != nil {
		return fmt.Errorf("serialize %s: %w", path, err)
	}
	if bytes.HasSuffix(data, []byte("\n")) {
		updated = append(updated, '\n')
	}
	if err := os.WriteFile(path, updated, 0o644); err != nil {
		return fmt.Errorf("write %s: %w", path, err)
	}
	return nil
}

// MaxClearedFlagRatio is the share of a cloud's previously published true
// flags that one sync may clear before CheckMassClear refuses it. Microsoft
// rarely withdraws a framework from more than a few services in one edition
// of the compliance document, while a bad parse clears whole rows: the
// 2026-12-14 sync re-parsed an unchanged edition and cleared 391 of 1517
// Azure Government flags (26%) and 99 of 2940 Azure flags. 10% sits well
// above an honest edition's churn and well below such a parse failure.
const MaxClearedFlagRatio = 0.10

// maxClearExamples caps how many example services a refusal names.
const maxClearExamples = 10

// CloudClears counts, for one cloud, the flags that were true in the
// previous report and are false in the new one.
type CloudClears struct {
	// PreviousTrue is the number of true flags in the previous report, over
	// all its services.
	PreviousTrue int
	// Cleared is the number of flags true before and false now, over the
	// services present in both reports.
	Cleared int
}

// Ratio is Cleared over PreviousTrue (0 when nothing was true before).
func (c CloudClears) Ratio() float64 {
	if c.PreviousTrue == 0 {
		return 0
	}
	return float64(c.Cleared) / float64(c.PreviousTrue)
}

// exceeds reports whether the clears pass MaxClearedFlagRatio.
func (c CloudClears) exceeds() bool {
	return float64(c.Cleared) > MaxClearedFlagRatio*float64(c.PreviousTrue)
}

// ServiceClears names one service that lost flags, with how many per cloud.
type ServiceClears struct {
	ServiceName     string
	Azure           int
	AzureGovernment int
}

// ClearSummary is the result of CompareFlags.
type ClearSummary struct {
	Azure           CloudClears
	AzureGovernment CloudClears
	// Services lists every service that lost at least one flag, most
	// cleared flags first.
	Services []ServiceClears
	// Added and Removed count services present only in the new or only in
	// the previous report; their flags are not counted as cleared.
	Added   int
	Removed int
	// Previous counts the services of the previous report, and RemovedNames
	// names those the new one no longer has, sorted.
	Previous     int
	RemovedNames []string
}

// losesServices reports whether the new report has fewer services than the
// previous one by more than MaxClearedFlagRatio. It is the net loss, so an
// edition that renames services (as many added as removed) passes.
func (s ClearSummary) losesServices() bool {
	return float64(s.Removed-s.Added) > MaxClearedFlagRatio*float64(s.Previous)
}

// countTrue returns the number of true flags in f.
func countTrue(f ComplianceFrameworks) int {
	n := 0
	v := reflect.ValueOf(f)
	for i := 0; i < v.NumField(); i++ {
		if v.Field(i).Bool() {
			n++
		}
	}
	return n
}

// countCleared returns the number of flags true in before and false in after.
func countCleared(before, after ComplianceFrameworks) int {
	n := 0
	bv := reflect.ValueOf(before)
	av := reflect.ValueOf(after)
	for i := 0; i < bv.NumField(); i++ {
		if bv.Field(i).Bool() && !av.Field(i).Bool() {
			n++
		}
	}
	return n
}

// CompareFlags compares a previously published report with a newly built
// one, matching services by dedupKey, and counts per cloud the flags that
// were true before and are false now over the services present in both.
// Services only in one report are counted as added or removed, never as
// clears; Check limits the net loss of services separately.
func CompareFlags(prev, next *AzureComplianceReport) ClearSummary {
	var s ClearSummary
	nextByKey := make(map[string]ServiceEntry, len(next.Services))
	for _, svc := range next.Services {
		nextByKey[dedupKey(svc.ServiceName)] = svc
	}
	prevKeys := make(map[string]bool, len(prev.Services))
	for _, old := range prev.Services {
		s.Azure.PreviousTrue += countTrue(old.Azure)
		s.AzureGovernment.PreviousTrue += countTrue(old.AzureGovernment)
		key := dedupKey(old.ServiceName)
		if prevKeys[key] {
			continue // a duplicate row in the previous file; compare it once
		}
		prevKeys[key] = true
		cur, ok := nextByKey[key]
		if !ok {
			s.Removed++
			s.RemovedNames = append(s.RemovedNames, old.ServiceName)
			continue
		}
		sc := ServiceClears{
			ServiceName:     old.ServiceName,
			Azure:           countCleared(old.Azure, cur.Azure),
			AzureGovernment: countCleared(old.AzureGovernment, cur.AzureGovernment),
		}
		s.Azure.Cleared += sc.Azure
		s.AzureGovernment.Cleared += sc.AzureGovernment
		if sc.Azure+sc.AzureGovernment > 0 {
			s.Services = append(s.Services, sc)
		}
	}
	s.Previous = len(prevKeys)
	sort.Strings(s.RemovedNames)
	for key := range nextByKey {
		if !prevKeys[key] {
			s.Added++
		}
	}
	sort.SliceStable(s.Services, func(i, j int) bool {
		a, b := s.Services[i], s.Services[j]
		if a.Azure+a.AzureGovernment != b.Azure+b.AzureGovernment {
			return a.Azure+a.AzureGovernment > b.Azure+b.AzureGovernment
		}
		return strings.ToLower(a.ServiceName) < strings.ToLower(b.ServiceName)
	})
	return s
}

// String describes the summary in one line for the sync log.
func (s ClearSummary) String() string {
	return fmt.Sprintf("cleared %d of %d Azure flags (%.1f%%) and %d of %d Azure Government flags (%.1f%%); %d services added, %d removed",
		s.Azure.Cleared, s.Azure.PreviousTrue, 100*s.Azure.Ratio(),
		s.AzureGovernment.Cleared, s.AzureGovernment.PreviousTrue, 100*s.AzureGovernment.Ratio(),
		s.Added, s.Removed)
}

// Check applies the refusal rule: it returns an error naming the counts and
// up to 10 example services when the cleared flags exceed
// MaxClearedFlagRatio of the previous true flags in either cloud, and nil
// otherwise. It also refuses a report that lost more than that share of the
// published services (see losesServices): a parse that drops whole rows
// clears no flag of the rows it kept.
func (s ClearSummary) Check() error {
	if s.losesServices() {
		examples := s.RemovedNames
		more := ""
		if len(examples) > maxClearExamples {
			more = fmt.Sprintf(" and %d more", len(examples)-maxClearExamples)
			examples = examples[:maxClearExamples]
		}
		return fmt.Errorf("refusing to publish: the new report loses more than %.0f%% of the %d published services (%s); missing services: %s%s",
			100*MaxClearedFlagRatio, s.Previous, s, strings.Join(examples, "; "), more)
	}
	var clouds []string
	if s.Azure.exceeds() {
		clouds = append(clouds, "Azure")
	}
	if s.AzureGovernment.exceeds() {
		clouds = append(clouds, "Azure Government")
	}
	if len(clouds) == 0 {
		return nil
	}
	examples := make([]string, 0, maxClearExamples)
	for i, sc := range s.Services {
		if i == maxClearExamples {
			break
		}
		examples = append(examples, fmt.Sprintf("%s (Azure -%d, Azure Government -%d)", sc.ServiceName, sc.Azure, sc.AzureGovernment))
	}
	more := ""
	if n := len(s.Services) - len(examples); n > 0 {
		more = fmt.Sprintf(" and %d more", n)
	}
	return fmt.Errorf("refusing to publish: the new report clears more than %.0f%% of the published %s flags (%s); services losing the most flags: %s%s",
		100*MaxClearedFlagRatio, strings.Join(clouds, " and "), s, strings.Join(examples, "; "), more)
}

// CheckMassClear compares prev with next (see CompareFlags) and applies the
// refusal rule (see ClearSummary.Check). A nil prev, as on a first sync,
// passes.
func CheckMassClear(prev, next *AzureComplianceReport) (ClearSummary, error) {
	if prev == nil {
		return ClearSummary{}, nil
	}
	s := CompareFlags(prev, next)
	return s, s.Check()
}

// LoadPublished reads a published report from path.
func LoadPublished(path string) (*AzureComplianceReport, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", path, err)
	}
	var published AzureComplianceReport
	if err := json.Unmarshal(data, &published); err != nil {
		return nil, fmt.Errorf("parse %s: %w", path, err)
	}
	return &published, nil
}
