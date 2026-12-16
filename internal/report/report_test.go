package report

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func writeReport(t *testing.T, r *AzureComplianceReport, trailingNewline bool) string {
	t.Helper()
	data, err := json.MarshalIndent(r, "", "  ")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if trailingNewline {
		data = append(data, '\n')
	}
	path := filepath.Join(t.TempDir(), "azure-compliance.json")
	if err := os.WriteFile(path, data, 0o644); err != nil {
		t.Fatalf("write: %v", err)
	}
	return path
}

func sampleReport() *AzureComplianceReport {
	input := &ComplianceInput{
		SourceDocument: "Microsoft Azure Compliance Offerings",
		VerifiedDate:   "2026-11-16",
		Entries: []ServiceEntry{
			{ServiceName: "Azure Key Vault", Azure: ComplianceFrameworks{Soc1_2_3: true}},
			{ServiceName: "API Management & Gateway <v2>", AzureGovernment: ComplianceFrameworks{HipaaBaa: true}},
		},
	}
	return Build(input, "2026-11-16T03:32:57Z", "2026-11-16T03:32:57Z")
}

func TestRefreshLastCheckUpdatesOnlyLastCheck(t *testing.T) {
	for _, newline := range []bool{false, true} {
		original := sampleReport()
		path := writeReport(t, original, newline)
		before, _ := os.ReadFile(path)

		if err := RefreshLastCheck(path, "2026-11-30T04:52:43Z"); err != nil {
			t.Fatalf("RefreshLastCheck: %v", err)
		}

		after, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read: %v", err)
		}
		var got AzureComplianceReport
		if err := json.Unmarshal(after, &got); err != nil {
			t.Fatalf("unmarshal: %v", err)
		}
		if got.LastCheck != "2026-11-30T04:52:43Z" {
			t.Errorf("lastCheck = %q, want refreshed value", got.LastCheck)
		}
		if got.LastSync != original.LastSync {
			t.Errorf("lastSync = %q, want unchanged %q", got.LastSync, original.LastSync)
		}
		if got.GeneratedAt != original.GeneratedAt || len(got.Services) != len(original.Services) {
			t.Errorf("report content changed: %+v", got)
		}

		// Only the lastCheck line may differ, so the sync commit diff stays one line.
		want := strings.Replace(string(before), `"lastCheck": "2026-11-16T03:32:57Z"`, `"lastCheck": "2026-11-30T04:52:43Z"`, 1)
		if string(after) != want {
			t.Errorf("file changed beyond lastCheck (trailing newline %v):\n%s", newline, after)
		}
	}
}

func TestRefreshLastCheckSameValueLeavesFileAlone(t *testing.T) {
	path := writeReport(t, sampleReport(), false)
	before, _ := os.ReadFile(path)
	if err := RefreshLastCheck(path, "2026-11-16T03:32:57Z"); err != nil {
		t.Fatalf("RefreshLastCheck: %v", err)
	}
	after, _ := os.ReadFile(path)
	if string(after) != string(before) {
		t.Errorf("file rewritten although lastCheck did not change")
	}
}

func TestRefreshLastCheckPublishedDataRoundTrips(t *testing.T) {
	published, err := os.ReadFile(filepath.Join("..", "..", "data", "azure-compliance.json"))
	if err != nil {
		t.Skipf("published data not present: %v", err)
	}
	var r AzureComplianceReport
	if err := json.Unmarshal(published, &r); err != nil {
		t.Fatalf("parse published data: %v", err)
	}
	path := filepath.Join(t.TempDir(), "azure-compliance.json")
	if err := os.WriteFile(path, published, 0o644); err != nil {
		t.Fatalf("write: %v", err)
	}
	const newCheck = "2099-01-01T00:00:00Z"
	if err := RefreshLastCheck(path, newCheck); err != nil {
		t.Fatalf("RefreshLastCheck: %v", err)
	}
	after, _ := os.ReadFile(path)
	want := strings.Replace(string(published), `"lastCheck": "`+r.LastCheck+`"`, `"lastCheck": "`+newCheck+`"`, 1)
	if string(after) != want {
		t.Errorf("refreshing the published data changed more than lastCheck")
	}
}

func TestRefreshLastCheckMissingFile(t *testing.T) {
	if err := RefreshLastCheck(filepath.Join(t.TempDir(), "missing.json"), "2026-11-30T04:52:43Z"); err == nil {
		t.Error("want error for missing report file")
	}
}

func TestBuildDedupsHyphenAndSpaceVariants(t *testing.T) {
	soc := ComplianceFrameworks{Soc1_2_3: true}
	hipaa := ComplianceFrameworks{HipaaBaa: true}
	tests := []struct {
		name  string
		names []string
		want  []string
	}{
		{
			name:  "hyphen and space variants publish once, first kept",
			names: []string{"Azure Arc-enabled Kubernetes", "Azure Arc enabled Kubernetes"},
			want:  []string{"Azure Arc-enabled Kubernetes"},
		},
		{
			name:  "space variant first is the one kept",
			names: []string{"Azure Arc enabled servers", "Azure Arc-enabled servers"},
			want:  []string{"Azure Arc enabled servers"},
		},
		{
			name:  "case folded",
			names: []string{"Azure Key Vault", "azure key vault", "AZURE KEY VAULT"},
			want:  []string{"Azure Key Vault"},
		},
		{
			name:  "runs of spaces and hyphens are one separator",
			names: []string{"Azure Arc-enabled SQL Server", "azure  arc - enabled sql   server", " Azure Arc--enabled SQL Server "},
			want:  []string{"Azure Arc-enabled SQL Server"},
		},
		{
			name:  "unicode dashes fold like hyphens",
			names: []string{"Azure Arc-enabled VMware vSphere", "Azure Arc\u2011enabled VMware vSphere", "Azure Arc\u2013enabled VMware vSphere"},
			want:  []string{"Azure Arc-enabled VMware vSphere"},
		},
		{
			name:  "names that differ by more than separators stay apart",
			names: []string{"Azure Arc-enabled Kubernetes", "Azure Arc-enabled servers", "Azure Kubernetes Service"},
			want:  []string{"Azure Arc-enabled Kubernetes", "Azure Arc-enabled servers", "Azure Kubernetes Service"},
		},
		{
			name:  "separator is not deleted outright",
			names: []string{"Azure Arc-enabled Kubernetes", "Azure Arcenabled Kubernetes"},
			want:  []string{"Azure Arc-enabled Kubernetes", "Azure Arcenabled Kubernetes"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			input := &ComplianceInput{}
			for i, n := range tt.names {
				flags := soc
				if i > 0 {
					flags = hipaa
				}
				input.Entries = append(input.Entries, ServiceEntry{ServiceName: n, Azure: flags})
			}
			got := Build(input, "", "").Services
			var gotNames []string
			for _, s := range got {
				gotNames = append(gotNames, s.ServiceName)
			}
			if strings.Join(gotNames, "|") != strings.Join(tt.want, "|") {
				t.Fatalf("services = %q, want %q", gotNames, tt.want)
			}
			// The first name is kept; when duplicates were folded into it,
			// it carries their flags too.
			wantFlags := soc
			if len(tt.want) < len(tt.names) {
				wantFlags = ComplianceFrameworks{Soc1_2_3: true, HipaaBaa: true}
			}
			if got[0].Azure != wantFlags {
				t.Errorf("kept entry %q has flags %+v, want %+v", got[0].ServiceName, got[0].Azure, wantFlags)
			}
		})
	}
}

// TestBuildMergesDuplicateRowsAcrossClouds covers a service the source lists
// once per cloud (Microsoft Entra ID's Azure row and its Azure Government
// row): Build must publish one service carrying both clouds' flags, not drop
// the second row and show the service as missing from that cloud.
func TestBuildMergesDuplicateRowsAcrossClouds(t *testing.T) {
	azureOnly := ComplianceFrameworks{CsaStarCertification: true, Soc1_2_3: true, PciDss: true}
	govOnly := ComplianceFrameworks{Soc1_2_3: true, HipaaBaa: true, Hitrust: true}
	tests := []struct {
		name     string
		entries  []ServiceEntry
		wantName string
		wantAz   ComplianceFrameworks
		wantGov  ComplianceFrameworks
	}{
		{
			name: "azure row then government row differing in case",
			entries: []ServiceEntry{
				{ServiceName: "Microsoft Entra ID (Free and Premium P1 + P2)", Azure: azureOnly},
				{ServiceName: "MICROSOFT ENTRA ID (FREE AND PREMIUM P1 + P2)", AzureGovernment: govOnly},
			},
			wantName: "Microsoft Entra ID (Free and Premium P1 + P2)",
			wantAz:   azureOnly,
			wantGov:  govOnly,
		},
		{
			name: "government row then azure row differing in hyphens",
			entries: []ServiceEntry{
				{ServiceName: "Azure Arc enabled servers", AzureGovernment: govOnly},
				{ServiceName: "Azure Arc-enabled servers", Azure: azureOnly},
			},
			wantName: "Azure Arc enabled servers",
			wantAz:   azureOnly,
			wantGov:  govOnly,
		},
		{
			name: "overlapping flags are a union, never cleared",
			entries: []ServiceEntry{
				{ServiceName: "Azure Key Vault", Azure: azureOnly, AzureGovernment: govOnly},
				{ServiceName: "azure key vault", Azure: ComplianceFrameworks{GermanyC5: true}},
				{ServiceName: "Azure  Key-Vault", AzureGovernment: ComplianceFrameworks{PciDss: true}},
			},
			wantName: "Azure Key Vault",
			wantAz:   ComplianceFrameworks{CsaStarCertification: true, Soc1_2_3: true, PciDss: true, GermanyC5: true},
			wantGov:  ComplianceFrameworks{Soc1_2_3: true, HipaaBaa: true, Hitrust: true, PciDss: true},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Build(&ComplianceInput{Entries: tt.entries}, "", "").Services
			if len(got) != 1 {
				t.Fatalf("got %d services, want 1: %+v", len(got), got)
			}
			if got[0].ServiceName != tt.wantName {
				t.Errorf("name = %q, want %q", got[0].ServiceName, tt.wantName)
			}
			if got[0].Azure != tt.wantAz {
				t.Errorf("azure = %+v, want %+v", got[0].Azure, tt.wantAz)
			}
			if got[0].AzureGovernment != tt.wantGov {
				t.Errorf("azureGovernment = %+v, want %+v", got[0].AzureGovernment, tt.wantGov)
			}
		})
	}
}

func TestBuildClearsGovFlagsOutsideSourceColumns(t *testing.T) {
	// Appendix B (Azure Government Services in Audit Scope) has columns for
	// these 11 frameworks only.
	govColumns := ComplianceFrameworks{
		CsaStarCertification: true, CsaStarAttestation: true, Iso27001_27018: true,
		Iso27017: true, Iso27701: true, Iso9001_22301_20000: true, Soc1_2_3: true,
		HipaaBaa: true, Hitrust: true, PciDss: true, GermanyC5: true,
	}
	all := ComplianceFrameworks{
		CsaStarCertification: true, CsaStarAttestation: true, Iso27001_27018: true,
		Iso27017: true, Iso27701: true, Iso9001_22301_20000: true, Soc1_2_3: true,
		GsmaSasSm: true, HipaaBaa: true, Hitrust: true, KIsms: true, Pci3ds: true,
		PciDss: true, AustraliaIrap: true, GermanyC5: true, SingaporeMtcsLevel3: true,
		SpainEnsHigh: true,
	}
	// Appendix A (Azure Services in Audit Scope) has a column for every
	// framework but Australia IRAP.
	azureColumns := all
	azureColumns.AustraliaIrap = false
	tests := []struct {
		name    string
		entries []ServiceEntry
		wantAz  ComplianceFrameworks
		wantGov ComplianceFrameworks
	}{
		{
			name:    "kIsms in government is cleared",
			entries: []ServiceEntry{{ServiceName: "Azure IoT Central", AzureGovernment: ComplianceFrameworks{Soc1_2_3: true, KIsms: true}}},
			wantGov: ComplianceFrameworks{Soc1_2_3: true},
		},
		{
			name:    "gsmaSasSm and pci3ds in government are cleared",
			entries: []ServiceEntry{{ServiceName: "Azure VMWare Solution", AzureGovernment: ComplianceFrameworks{PciDss: true, GsmaSasSm: true, Pci3ds: true}}},
			wantGov: ComplianceFrameworks{PciDss: true},
		},
		{
			name:    "irap, mtcs and ens in government are cleared",
			entries: []ServiceEntry{{ServiceName: "Azure Key Vault", AzureGovernment: ComplianceFrameworks{AustraliaIrap: true, SingaporeMtcsLevel3: true, SpainEnsHigh: true}}},
			wantGov: ComplianceFrameworks{},
		},
		{
			name:    "every flag set keeps only the 11 government columns and all of azure but irap",
			entries: []ServiceEntry{{ServiceName: "Azure Virtual Network Manager", Azure: all, AzureGovernment: all}},
			wantAz:  azureColumns,
			wantGov: govColumns,
		},
		{
			name: "flags merged in from a duplicate row are cleared too",
			entries: []ServiceEntry{
				{ServiceName: "Azure Update Manager", AzureGovernment: ComplianceFrameworks{Soc1_2_3: true}},
				{ServiceName: "azure update manager", Azure: ComplianceFrameworks{Pci3ds: true}, AzureGovernment: ComplianceFrameworks{Pci3ds: true}},
			},
			wantAz:  ComplianceFrameworks{Pci3ds: true},
			wantGov: ComplianceFrameworks{Soc1_2_3: true},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Build(&ComplianceInput{Entries: tt.entries}, "", "").Services
			if len(got) != 1 {
				t.Fatalf("got %d services, want 1: %+v", len(got), got)
			}
			if got[0].Azure != tt.wantAz {
				t.Errorf("azure = %+v, want %+v", got[0].Azure, tt.wantAz)
			}
			if got[0].AzureGovernment != tt.wantGov {
				t.Errorf("azureGovernment = %+v, want %+v", got[0].AzureGovernment, tt.wantGov)
			}
		})
	}
}

func TestGovUnauditedFrameworksNameRealFields(t *testing.T) {
	keys := map[string]bool{}
	ft := reflect.TypeOf(ComplianceFrameworks{})
	for i := 0; i < ft.NumField(); i++ {
		keys[ft.Field(i).Tag.Get("json")] = true
	}
	for _, k := range govUnauditedFrameworks {
		if !keys[k] {
			t.Errorf("govUnauditedFrameworks names %q, which is no ComplianceFrameworks field", k)
		}
	}
	if len(govUnauditedFrameworks)+11 != ft.NumField() {
		t.Errorf("govUnauditedFrameworks has %d entries; with the 11 Government columns that should make %d frameworks", len(govUnauditedFrameworks), ft.NumField())
	}
}

func TestBuildClearsAzureFlagsOutsideSourceColumns(t *testing.T) {
	tests := []struct {
		name    string
		entries []ServiceEntry
		wantAz  ComplianceFrameworks
		wantGov ComplianceFrameworks
	}{
		{
			name:    "australiaIrap in azure is cleared",
			entries: []ServiceEntry{{ServiceName: "Azure Key Vault", Azure: ComplianceFrameworks{Soc1_2_3: true, AustraliaIrap: true}}},
			wantAz:  ComplianceFrameworks{Soc1_2_3: true},
		},
		{
			name:    "a service with only irap in azure ends with no azure flag",
			entries: []ServiceEntry{{ServiceName: "Azure Bastion", Azure: ComplianceFrameworks{AustraliaIrap: true}, AzureGovernment: ComplianceFrameworks{PciDss: true}}},
			wantGov: ComplianceFrameworks{PciDss: true},
		},
		{
			name:    "other azure frameworks the gov table lacks are kept",
			entries: []ServiceEntry{{ServiceName: "Azure Monitor", Azure: ComplianceFrameworks{KIsms: true, Pci3ds: true, GsmaSasSm: true, SingaporeMtcsLevel3: true, SpainEnsHigh: true}}},
			wantAz:  ComplianceFrameworks{KIsms: true, Pci3ds: true, GsmaSasSm: true, SingaporeMtcsLevel3: true, SpainEnsHigh: true},
		},
		{
			name: "irap merged in from a duplicate row is cleared too",
			entries: []ServiceEntry{
				{ServiceName: "Azure Firewall", Azure: ComplianceFrameworks{HipaaBaa: true}},
				{ServiceName: "azure firewall", Azure: ComplianceFrameworks{AustraliaIrap: true}},
			},
			wantAz: ComplianceFrameworks{HipaaBaa: true},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Build(&ComplianceInput{Entries: tt.entries}, "", "").Services
			if len(got) != 1 {
				t.Fatalf("got %d services, want 1: %+v", len(got), got)
			}
			if got[0].Azure != tt.wantAz {
				t.Errorf("azure = %+v, want %+v", got[0].Azure, tt.wantAz)
			}
			if got[0].AzureGovernment != tt.wantGov {
				t.Errorf("azureGovernment = %+v, want %+v", got[0].AzureGovernment, tt.wantGov)
			}
		})
	}
}

func TestAzureUnauditedFrameworksNameRealFields(t *testing.T) {
	keys := map[string]bool{}
	ft := reflect.TypeOf(ComplianceFrameworks{})
	for i := 0; i < ft.NumField(); i++ {
		keys[ft.Field(i).Tag.Get("json")] = true
	}
	for _, k := range azureUnauditedFrameworks {
		if !keys[k] {
			t.Errorf("azureUnauditedFrameworks names %q, which is no ComplianceFrameworks field", k)
		}
	}
	if len(azureUnauditedFrameworks)+16 != ft.NumField() {
		t.Errorf("azureUnauditedFrameworks has %d entries; with the 16 Azure columns that should make %d frameworks", len(azureUnauditedFrameworks), ft.NumField())
	}
}
