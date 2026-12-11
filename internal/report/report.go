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

// clearGovUnaudited sets every framework in govUnauditedFrameworks to false
// in svc's Azure Government flags, logging each flag it clears.
func clearGovUnaudited(svc *ServiceEntry) {
	gv := reflect.ValueOf(&svc.AzureGovernment).Elem()
	gt := gv.Type()
	for _, key := range govUnauditedFrameworks {
		for i := 0; i < gt.NumField(); i++ {
			if gt.Field(i).Tag.Get("json") != key {
				continue
			}
			if gv.Field(i).Bool() {
				log.Printf("[COMPLIANCE WARNING] Service '%s' had Azure Government '%s', which the source's Government table has no column for. Cleared it.", svc.ServiceName, key)
				gv.Field(i).SetBool(false)
			}
		}
	}
}

// Build creates the final compliance report from parsed input. Entries that
// share a dedupKey are merged into one service under the first entry's name,
// each framework flag in each cloud covered when either entry covers it, so a
// service the source lists once per cloud publishes as one row carrying both.
// Azure Government flags for frameworks the source's Government table has no
// column for (govUnauditedFrameworks) are cleared.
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
