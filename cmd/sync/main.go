package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/lamplitlabs/azure-compliance/internal/gist"
	"github.com/lamplitlabs/azure-compliance/internal/normalizer"
	"github.com/lamplitlabs/azure-compliance/internal/parser"
	"github.com/lamplitlabs/azure-compliance/internal/report"
	"github.com/lamplitlabs/azure-compliance/internal/state"
	"github.com/lamplitlabs/azure-compliance/internal/stp"
)

const (
	documentGUID = "7adf2d9e-d7b5-4e71-bad8-713e6a183cf3"
	gistID       = "6c34ec94d1bf0d851e91f6be4abbc908"
)

// steps are the calls a sync makes to the outside world, so a test can run the
// whole flow without them.
type steps struct {
	download   func(documentGUID string) (*stp.DownloadResult, error)
	parse      func(pdf []byte, endpoint, apiKey, deployment string) (*report.ComplianceInput, error)
	updateGist func(token, gistID, filename, content, description string) error
}

func main() {
	if err := run(steps{stp.DownloadPDF, parser.ParsePDF, gist.Update}); err != nil {
		log.Fatal(err)
	}
}

// run performs one sync, reading config.json in the working directory.
func run(do steps) error {
	if missing := missingEnv(os.Getenv); len(missing) > 0 {
		return fmt.Errorf("Required environment variables are not set: %s. Set them and run `go run ./cmd/sync` again.", strings.Join(missing, ", "))
	}
	githubToken := os.Getenv("GIT_PERSONAL_TOKEN")
	endpoint := os.Getenv("AZURE_OPENAI_ENDPOINT")
	apiKey := os.Getenv("AZURE_OPENAI_API_KEY")
	deployment := os.Getenv("AZURE_OPENAI_DEPLOYMENT")

	// Determine output directory (default: data/)
	outputDir := os.Getenv("OUTPUT_DIR")
	if outputDir == "" {
		outputDir = "data"
	}

	// Step 1: Download PDF from Service Trust Portal
	log.Println("[STP] Downloading PDF from Service Trust Portal...")
	result, err := do.download(documentGUID)
	if err != nil {
		return fmt.Errorf("[STP] Failed to download PDF: %w", err)
	}
	log.Printf("[STP] Downloaded %d KB, whenLastModified: %s", len(result.PDFBytes)/1024, result.WhenLastModified)

	// Step 2: Check if document has changed
	checkTime := time.Now().UTC().Format(time.RFC3339)
	runState := state.Load()
	if runState.LastComplianceVersion != "" && runState.LastComplianceVersion == result.WhenLastModified {
		log.Printf("[Compliance] Document unchanged (whenLastModified: %s). Skipping.", result.WhenLastModified)
		// Update lastCheck even when skipping (we did check)
		state.Save(state.RunState{
			LastCheck:             checkTime,
			LastSync:              runState.LastSync,
			LastComplianceVersion: runState.LastComplianceVersion,
		})
		// The published report carries lastCheck too; refresh it so the site
		// shows this check rather than the date of the last full sync.
		outputPath := filepath.Join(outputDir, "azure-compliance.json")
		if err := report.RefreshLastCheck(outputPath, checkTime); err != nil {
			log.Printf("[Output] WARNING: Failed to refresh lastCheck in %s: %v", outputPath, err)
		} else {
			log.Printf("[Output] Refreshed lastCheck in %s", outputPath)
		}
		return nil
	}

	// Step 3: Parse PDF via Azure OpenAI
	log.Println("[AI] Parsing PDF via Azure OpenAI...")
	inputFile, err := do.parse(result.PDFBytes, endpoint, apiKey, deployment)
	if err != nil {
		return fmt.Errorf("[AI] Failed to parse PDF: %w", err)
	}
	log.Printf("[AI] Extracted %d entries from: %s", len(inputFile.Entries), inputFile.SourceDocument)

	// Step 4: Normalize service names and build report
	for i := range inputFile.Entries {
		inputFile.Entries[i].ServiceName = normalizer.Normalize(inputFile.Entries[i].ServiceName)
	}

	complianceReport := report.Build(inputFile, checkTime, checkTime)
	log.Printf("[Report] Built report with %d normalized services.", len(complianceReport.Services))

	// Step 5: Refuse a build that clears a large share of the published flags.
	// A bad parse once cleared hundreds of checkmarks of an unchanged source
	// edition (the 2026-12-14 sync); stopping here writes nothing, leaves the
	// gist alone and keeps the saved state, so the next run parses again.
	outputPath := filepath.Join(outputDir, "azure-compliance.json")
	if err := guardMassClear(outputPath, complianceReport); err != nil {
		return err
	}

	// Step 6: Serialize to JSON
	jsonData, err := json.MarshalIndent(complianceReport, "", "  ")
	if err != nil {
		return fmt.Errorf("[Report] Failed to serialize report: %w", err)
	}

	// Step 7: Write JSON to data/ directory (for GitHub Pages)
	if err := os.MkdirAll(outputDir, 0o755); err != nil {
		return fmt.Errorf("[Output] Failed to create output directory: %w", err)
	}
	if err := os.WriteFile(outputPath, jsonData, 0o644); err != nil {
		return fmt.Errorf("[Output] Failed to write %s: %v", outputPath, err)
	}
	log.Printf("[Output] Wrote %s (%d bytes)", outputPath, len(jsonData))

	// Step 8: Update GitHub Gist (backward compatibility)
	syncDate := time.Now().UTC().Format("2006-01-02 15:04:05 UTC")
	description := fmt.Sprintf(
		"Azure Services Compliance Coverage Matrix | Based on Microsoft's official compliance offerings report from the Service Trust Portal | Last synced: %s",
		syncDate,
	)
	if err := do.updateGist(githubToken, gistID, "azure-compliance.json", string(jsonData), description); err != nil {
		log.Printf("[Gist] WARNING: Failed to update gist: %v", err)
	} else {
		log.Printf("[Gist] Updated gist %s", gistID)
	}

	// Step 9: Save run state
	state.Save(state.RunState{
		LastCheck:             checkTime,
		LastSync:              checkTime,
		LastComplianceVersion: result.WhenLastModified,
	})
	log.Println("[Compliance] Sync completed successfully.")
	return nil
}

// allowMassClearEnv names the environment variable that, set to 1, lets a
// sync publish a report that clears more flags than
// report.MaxClearedFlagRatio allows, or loses that share of the services: for
// a real source change, such as Microsoft withdrawing a framework from many
// services in one edition.
const allowMassClearEnv = "SYNC_ALLOW_MASS_CLEAR"

// guardMassClear compares the report published at path with next and returns
// an error when next clears too many of its flags or loses too many of its
// services, unless allowMassClearEnv
// is set to 1. A missing or unreadable published report does not block the
// sync (a first sync has none).
func guardMassClear(path string, next *report.AzureComplianceReport) error {
	prev, err := report.LoadPublished(path)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			log.Printf("[Guard] No published report at %s; skipping the cleared-flag check (first sync).", path)
		} else {
			log.Printf("[Guard] WARNING: Cannot read the published report, skipping the cleared-flag check: %v", err)
		}
		return nil
	}
	summary, err := report.CheckMassClear(prev, next)
	log.Printf("[Guard] Compared with %s: %s", path, summary)
	if err == nil {
		return nil
	}
	if os.Getenv(allowMassClearEnv) == "1" {
		log.Printf("[Guard] !!! WARNING: %s=1 overrides the cleared-flag check. Publishing anyway: %v", allowMassClearEnv, err)
		log.Printf("[Guard] !!! WARNING: Check the published matrix against the Service Trust Portal document before relying on it.")
		return nil
	}
	return fmt.Errorf("[Guard] %w. Nothing was written, the gist was not updated and the run state was not saved, so the next run retries. If the source really withdrew these flags or services, rerun with %s=1.", err, allowMassClearEnv)
}

// missingEnv names every required environment variable that getenv leaves
// empty, so one run reports all of them.
func missingEnv(getenv func(string) string) []string {
	var missing []string
	for _, key := range []string{"GIT_PERSONAL_TOKEN", "AZURE_OPENAI_ENDPOINT", "AZURE_OPENAI_API_KEY", "AZURE_OPENAI_DEPLOYMENT"} {
		if getenv(key) == "" {
			missing = append(missing, key)
		}
	}
	return missing
}
