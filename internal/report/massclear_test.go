package report

import (
	"errors"
	"fmt"
	"io/fs"
	"path/filepath"
	"strings"
	"testing"
)

// fullFlags returns a framework set with every flag true.
func fullFlags() ComplianceFrameworks {
	return ComplianceFrameworks{
		CsaStarCertification: true, CsaStarAttestation: true, Iso27001_27018: true,
		Iso27017: true, Iso27701: true, Iso9001_22301_20000: true, Soc1_2_3: true,
		HipaaBaa: true, Hitrust: true, PciDss: true, GermanyC5: true,
	}
}

// fleet returns n services named "Service NN", each with every flag above in
// both clouds.
func fleet(n int) *AzureComplianceReport {
	r := &AzureComplianceReport{}
	for i := 0; i < n; i++ {
		r.Services = append(r.Services, ServiceEntry{
			ServiceName:     fmt.Sprintf("Service %02d", i),
			Azure:           fullFlags(),
			AzureGovernment: fullFlags(),
		})
	}
	return r
}

// clone copies a report deeply enough for the tests to edit its services.
func clone(r *AzureComplianceReport) *AzureComplianceReport {
	c := *r
	c.Services = append([]ServiceEntry(nil), r.Services...)
	return &c
}

func TestCheckMassClearRefusesGovernmentMassClear(t *testing.T) {
	// Like 2026-12-14: whole services lose every Government flag.
	prev := fleet(40)
	next := clone(prev)
	for i := 0; i < 12; i++ { // 12 of 40 services: 30% of Government flags
		next.Services[i].AzureGovernment = ComplianceFrameworks{}
	}
	next.Services[20].Azure.Soc1_2_3 = false

	s, err := CheckMassClear(prev, next)
	if err == nil {
		t.Fatalf("expected refusal, got nil (%s)", s)
	}
	if s.AzureGovernment.Cleared != 12*11 || s.AzureGovernment.PreviousTrue != 40*11 {
		t.Errorf("Government clears = %+v, want 132 of 440", s.AzureGovernment)
	}
	if s.Azure.Cleared != 1 {
		t.Errorf("Azure clears = %d, want 1", s.Azure.Cleared)
	}
	msg := err.Error()
	for _, want := range []string{"Azure Government", "132 of 440", "Service 00", "and 3 more"} {
		if !strings.Contains(msg, want) {
			t.Errorf("error %q does not mention %q", msg, want)
		}
	}
	if strings.Contains(msg, "Service 11") {
		t.Errorf("error names more than %d examples: %q", maxClearExamples, msg)
	}
	if strings.Contains(msg, "published Azure and") {
		t.Errorf("error blames the Azure cloud, which lost one flag: %q", msg)
	}
}

func TestCheckMassClearRefusesAzureMassClearAlone(t *testing.T) {
	prev := fleet(10)
	next := clone(prev)
	for i := 0; i < 2; i++ { // 22 of 110 Azure flags: 20%
		next.Services[i].Azure = ComplianceFrameworks{}
	}
	if _, err := CheckMassClear(prev, next); err == nil || !strings.Contains(err.Error(), "published Azure flags") {
		t.Fatalf("expected an Azure refusal, got %v", err)
	}
}

func TestCheckMassClearAllowsAFewFlips(t *testing.T) {
	prev := fleet(40)
	next := clone(prev)
	next.Services[3].AzureGovernment.Hitrust = false
	next.Services[7].Azure.Iso27701 = false
	next.Services[9].Azure.GermanyC5 = false
	next.Services[2].Azure.GsmaSasSm = true // a flag gained is not a clear

	s, err := CheckMassClear(prev, next)
	if err != nil {
		t.Fatalf("a few flips refused: %v", err)
	}
	if s.Azure.Cleared != 2 || s.AzureGovernment.Cleared != 1 || len(s.Services) != 3 {
		t.Errorf("summary = %+v", s)
	}
}

func TestCheckMassClearAllowsExactlyTheThreshold(t *testing.T) {
	prev := fleet(10) // 110 flags per cloud; 11 is exactly 10%
	next := clone(prev)
	next.Services[0].AzureGovernment = ComplianceFrameworks{}
	if _, err := CheckMassClear(prev, next); err != nil {
		t.Fatalf("10%% exactly refused: %v", err)
	}
	next.Services[1].AzureGovernment.PciDss = false
	if _, err := CheckMassClear(prev, next); err == nil {
		t.Fatal("12 of 110 cleared, want refusal")
	}
}

func TestCompareFlagsIgnoresAddedAndRemovedServices(t *testing.T) {
	prev := fleet(10)
	next := clone(prev)
	// Remove three services (33 flags per cloud): not clears.
	next.Services = next.Services[3:]
	// Add new ones, one with no flags at all.
	next.Services = append(next.Services,
		ServiceEntry{ServiceName: "Brand New Service", Azure: fullFlags()},
		ServiceEntry{ServiceName: "Empty Newcomer"},
	)
	// A renamed spelling of an existing service still matches by dedupKey.
	next.Services[0].ServiceName = "service-03"

	s, err := CheckMassClear(prev, next)
	if err != nil {
		t.Fatalf("added and removed services refused: %v", err)
	}
	if s.Azure.Cleared != 0 || s.AzureGovernment.Cleared != 0 {
		t.Errorf("clears counted: %+v", s)
	}
	if s.Added != 2 || s.Removed != 3 {
		t.Errorf("added %d removed %d, want 2 and 3", s.Added, s.Removed)
	}
}

func TestCheckMassClearRefusesDroppedServices(t *testing.T) {
	// A parse that returns only some rows clears no flag of the rows it
	// kept, so the lost services themselves must stop the publish.
	prev := fleet(40)
	next := clone(prev)
	next.Services = next.Services[12:]

	s, err := CheckMassClear(prev, next)
	if err == nil {
		t.Fatalf("12 of 40 services lost, want refusal (%s)", s)
	}
	for _, want := range []string{"40 published services", "12 removed", "Service 00", "and 2 more"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("error %q does not mention %q", err, want)
		}
	}
}

func TestCheckMassClearServiceLossThresholdAndRenames(t *testing.T) {
	prev := fleet(40)
	next := clone(prev)
	next.Services = next.Services[4:] // exactly 10%
	if _, err := CheckMassClear(prev, next); err != nil {
		t.Fatalf("10%% of services lost refused: %v", err)
	}
	next.Services = next.Services[1:]
	if _, err := CheckMassClear(prev, next); err == nil {
		t.Fatal("5 of 40 services lost, want refusal")
	}

	// An edition that renames many services keeps their number.
	renamed := clone(prev)
	for i := 0; i < 20; i++ {
		renamed.Services[i].ServiceName = fmt.Sprintf("Renamed %02d", i)
	}
	if s, err := CheckMassClear(prev, renamed); err != nil {
		t.Fatalf("renames refused: %v (%s)", err, s)
	}
}

func TestCheckMassClearNilPreviousPasses(t *testing.T) {
	if _, err := CheckMassClear(nil, fleet(3)); err != nil {
		t.Fatalf("first sync refused: %v", err)
	}
}

func TestCheckMassClearEmptyPreviousPasses(t *testing.T) {
	if _, err := CheckMassClear(&AzureComplianceReport{}, fleet(3)); err != nil {
		t.Fatalf("empty previous report refused: %v", err)
	}
}

// TestCheckMassClearOnPublishedData replays the 2026-12-14 failure against
// the published matrix: clearing every Government flag of the services the
// bad parse emptied must be refused, and republishing the same data passes.
func TestCheckMassClearOnPublishedData(t *testing.T) {
	prev, err := LoadPublished(filepath.Join("..", "..", "data", "azure-compliance.json"))
	if err != nil {
		t.Skipf("published data not available: %v", err)
	}
	if _, err := CheckMassClear(prev, clone(prev)); err != nil {
		t.Fatalf("unchanged data refused: %v", err)
	}

	next := clone(prev)
	cleared := 0
	for i := range next.Services {
		if cleared*10 > govTrue(prev)*3 { // about 30%, as on 2026-12-14
			break
		}
		cleared += countTrue(next.Services[i].AzureGovernment)
		next.Services[i].AzureGovernment = ComplianceFrameworks{}
	}
	if _, err := CheckMassClear(prev, next); err == nil {
		t.Fatalf("clearing %d published Government flags was not refused", cleared)
	}
}

func govTrue(r *AzureComplianceReport) int {
	n := 0
	for _, s := range r.Services {
		n += countTrue(s.AzureGovernment)
	}
	return n
}

func TestLoadPublishedMissingFileIsNotExist(t *testing.T) {
	_, err := LoadPublished(filepath.Join(t.TempDir(), "absent.json"))
	if !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("err = %v, want fs.ErrNotExist", err)
	}
}
