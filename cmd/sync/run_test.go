package main

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/lamplitlabs/azure-compliance/internal/report"
	"github.com/lamplitlabs/azure-compliance/internal/state"
	"github.com/lamplitlabs/azure-compliance/internal/stp"
)

const (
	dataPath   = "data/azure-compliance.json"
	newVersion = "2027-01-04T00:00:00Z"
)

// syncDir moves the test into an empty directory with the environment a sync
// needs, so run reads and writes only there.
func syncDir(t *testing.T) {
	t.Helper()
	t.Chdir(t.TempDir())
	for _, key := range []string{"GIT_PERSONAL_TOKEN", "AZURE_OPENAI_ENDPOINT", "AZURE_OPENAI_API_KEY", "AZURE_OPENAI_DEPLOYMENT"} {
		t.Setenv(key, "test")
	}
	t.Setenv("OUTPUT_DIR", "")
	t.Setenv(allowMassClearEnv, "")
}

// fakeSteps answers a sync with a document of the given version that names n
// services, and records what is sent to the gist.
func fakeSteps(version string, n int, gistContent *[]string, gistErr error) steps {
	return steps{
		download: func(string) (*stp.DownloadResult, error) {
			return &stp.DownloadResult{PDFBytes: []byte("%PDF"), WhenLastModified: version}, nil
		},
		parse: func([]byte, string, string, string) (*report.ComplianceInput, error) {
			input := &report.ComplianceInput{}
			for i := range n {
				input.Entries = append(input.Entries, report.ServiceEntry{
					ServiceName: fmt.Sprintf("Service %02d", i),
					Azure:       report.ComplianceFrameworks{HipaaBaa: true},
				})
			}
			return input, nil
		},
		updateGist: func(_, _, _, content, _ string) error {
			*gistContent = append(*gistContent, content)
			return gistErr
		},
	}
}

func read(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestSyncPublishesSameReportToSiteAndGist(t *testing.T) {
	syncDir(t)
	var gists []string
	if err := run(fakeSteps(newVersion, 10, &gists, nil)); err != nil {
		t.Fatal(err)
	}
	if len(gists) != 1 || gists[0] != read(t, dataPath) {
		t.Fatalf("gist updates = %d, want one equal to %s", len(gists), dataPath)
	}
	got := state.Load()
	if got.LastComplianceVersion != newVersion || got.LastSync == "" || got.LastSync != got.LastCheck {
		t.Fatalf("saved state = %+v", got)
	}
}

func TestSyncOfUnchangedDocumentOnlyRefreshesLastCheck(t *testing.T) {
	syncDir(t)
	var gists []string
	if err := run(fakeSteps(newVersion, 10, &gists, nil)); err != nil {
		t.Fatal(err)
	}
	old := state.RunState{LastCheck: "2000-01-01T00:00:00Z", LastSync: "2000-01-01T00:00:00Z", LastComplianceVersion: newVersion}
	state.Save(old)
	do := fakeSteps(newVersion, 10, &gists, nil)
	do.parse = func([]byte, string, string, string) (*report.ComplianceInput, error) {
		t.Fatal("an unchanged document was parsed again")
		return nil, nil
	}
	if err := run(do); err != nil {
		t.Fatal(err)
	}
	got := state.Load()
	if got.LastCheck == old.LastCheck || got.LastSync != old.LastSync {
		t.Fatalf("saved state = %+v", got)
	}
	published, err := report.LoadPublished(dataPath)
	if err != nil {
		t.Fatal(err)
	}
	if published.LastCheck != got.LastCheck || len(published.Services) != 10 || len(gists) != 1 {
		t.Fatalf("lastCheck = %q, services = %d, gist updates = %d", published.LastCheck, len(published.Services), len(gists))
	}
}

// A refused or failed sync must leave the site, the gist and the saved state as
// they were, so the next run tries the same document again.
func TestFailedSyncChangesNothing(t *testing.T) {
	failures := map[string]func(*steps){
		"download": func(do *steps) {
			do.download = func(string) (*stp.DownloadResult, error) { return nil, errors.New("portal down") }
		},
		"parse": func(do *steps) {
			do.parse = func([]byte, string, string, string) (*report.ComplianceInput, error) {
				return nil, errors.New("model down")
			}
		},
		"lost services": func(*steps) {},
	}
	for name, sabotage := range failures {
		t.Run(name, func(t *testing.T) {
			syncDir(t)
			var gists []string
			if err := run(fakeSteps("v1", 10, &gists, nil)); err != nil {
				t.Fatal(err)
			}
			wantData, wantState := read(t, dataPath), read(t, "config.json")
			do := fakeSteps("v2", 3, &gists, nil)
			sabotage(&do)
			if err := run(do); err == nil {
				t.Fatal("run succeeded")
			}
			if read(t, dataPath) != wantData || read(t, "config.json") != wantState || len(gists) != 1 {
				t.Fatalf("a failed sync published or saved something (gist updates %d)", len(gists))
			}
		})
	}
}

func TestSyncWithoutEnvironmentNamesIt(t *testing.T) {
	syncDir(t)
	t.Setenv("GIT_PERSONAL_TOKEN", "")
	err := run(steps{})
	if err == nil || !strings.Contains(err.Error(), "GIT_PERSONAL_TOKEN") {
		t.Fatalf("run = %v", err)
	}
}
