package state

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// chdirTemp moves the test into a fresh directory, because Load and Save
// resolve config.json against the working directory.
func chdirTemp(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	t.Chdir(dir)
	return dir
}

func writeConfig(t *testing.T, dir, body string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, configFileName), []byte(body), 0o644); err != nil {
		t.Fatalf("write config: %v", err)
	}
}

func readConfigKeys(t *testing.T, dir string) map[string]string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(dir, configFileName))
	if err != nil {
		t.Fatalf("read config: %v", err)
	}
	var m map[string]string
	if err := json.Unmarshal(data, &m); err != nil {
		t.Fatalf("parse config: %v\n%s", err, data)
	}
	return m
}

// TestLastCheckRefreshedWhenSourceUnchanged mirrors the skip path of
// cmd/sync: when the compliance document is unchanged, only lastCheck moves,
// while lastSync and the compliance version stay as they were (commit 29fe2a8).
func TestLastCheckRefreshedWhenSourceUnchanged(t *testing.T) {
	dir := chdirTemp(t)
	writeConfig(t, dir, `{
  "lastCheck": "2026-11-16T03:32:57Z",
  "lastSync": "2026-11-16T03:32:57Z",
  "last-compliance-check-version": "2026-10-31T05:35:16.7372213Z"
}`)

	prev := Load()
	if prev.LastComplianceVersion != "2026-10-31T05:35:16.7372213Z" {
		t.Fatalf("LastComplianceVersion = %q", prev.LastComplianceVersion)
	}

	checkTime := "2026-11-30T04:52:43Z"
	Save(RunState{
		LastCheck:             checkTime,
		LastSync:              prev.LastSync,
		LastComplianceVersion: prev.LastComplianceVersion,
	})

	got := Load()
	want := RunState{
		LastCheck:             checkTime,
		LastSync:              "2026-11-16T03:32:57Z",
		LastComplianceVersion: "2026-10-31T05:35:16.7372213Z",
	}
	if got != want {
		t.Fatalf("after skip-path save: got %+v, want %+v", got, want)
	}

	// The file keeps the key names the workflow and the site read.
	keys := readConfigKeys(t, dir)
	if keys["lastCheck"] != checkTime {
		t.Errorf("config.json lastCheck = %q, want %q", keys["lastCheck"], checkTime)
	}
	if keys["lastSync"] != "2026-11-16T03:32:57Z" {
		t.Errorf("config.json lastSync = %q", keys["lastSync"])
	}
	if keys["last-compliance-check-version"] != "2026-10-31T05:35:16.7372213Z" {
		t.Errorf("config.json last-compliance-check-version = %q", keys["last-compliance-check-version"])
	}
}

// TestLastCheckSavedWithoutConfig covers a first run: no config.json yet,
// so Load returns the zero state and Save creates the file in the working
// directory with the check time.
func TestLastCheckSavedWithoutConfig(t *testing.T) {
	dir := chdirTemp(t)

	if got := Load(); got != (RunState{}) {
		t.Fatalf("Load without config = %+v, want zero state", got)
	}

	Save(RunState{LastCheck: "2026-12-01T00:00:00Z"})

	if _, err := os.Stat(filepath.Join(dir, configFileName)); err != nil {
		t.Fatalf("config.json not created: %v", err)
	}
	if got := Load().LastCheck; got != "2026-12-01T00:00:00Z" {
		t.Fatalf("LastCheck = %q, want 2026-12-01T00:00:00Z", got)
	}
}

// TestLastCheckUnreadableConfig: a malformed config.json must not crash the
// sync; Load falls back to the zero state so the next Save rewrites it.
func TestLastCheckUnreadableConfig(t *testing.T) {
	dir := chdirTemp(t)
	writeConfig(t, dir, `{"lastCheck": `)

	if got := Load(); got != (RunState{}) {
		t.Fatalf("Load with malformed config = %+v, want zero state", got)
	}

	Save(RunState{LastCheck: "2026-12-02T00:00:00Z"})
	if got := Load().LastCheck; got != "2026-12-02T00:00:00Z" {
		t.Fatalf("LastCheck after rewrite = %q", got)
	}
}
