package report

import (
	"encoding/json"
	"os"
	"path/filepath"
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
				{ServiceName: "Azure  Key-Vault", AzureGovernment: ComplianceFrameworks{AustraliaIrap: true}},
			},
			wantName: "Azure Key Vault",
			wantAz:   ComplianceFrameworks{CsaStarCertification: true, Soc1_2_3: true, PciDss: true, GermanyC5: true},
			wantGov:  ComplianceFrameworks{Soc1_2_3: true, HipaaBaa: true, Hitrust: true, AustraliaIrap: true},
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
