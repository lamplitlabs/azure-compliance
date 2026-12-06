package stp

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"
)

// apiBaseURL is the Service Trust Portal API root that both the metadata and
// the download URL are built from. It is a variable only so that tests can
// point it at an httptest server; production never changes it.
var apiBaseURL = "https://api.servicetrust.microsoft.com/api/v2"

// metadataURL returns the live-document metadata URL for a document GUID.
func metadataURL(documentGUID string) string {
	return fmt.Sprintf("%s/GetLiveDocumentIncludingOldSeriesDoc/%s/", apiBaseURL, documentGUID)
}

// downloadURL returns the PDF download URL for a document GUID and the id
// the metadata answer carries.
func downloadURL(documentGUID, id string) string {
	return fmt.Sprintf("%s/downloadDocuments/%s/%s", apiBaseURL, documentGUID, id)
}

// DownloadResult holds the downloaded PDF bytes and the document version.
type DownloadResult struct {
	PDFBytes         []byte
	WhenLastModified string
}

// metadataResponse represents the relevant fields from the STP metadata API.
type metadataResponse struct {
	ID               string `json:"id"`
	WhenLastModified string `json:"whenLastModified"`
}

// DownloadPDF fetches the compliance PDF from Microsoft's Service Trust Portal.
func DownloadPDF(documentGUID string) (*DownloadResult, error) {
	client := &http.Client{Timeout: 5 * time.Minute}

	// Step 1: Fetch metadata to get document ID and version
	resp, err := client.Get(metadataURL(documentGUID))
	if err != nil {
		return nil, fmt.Errorf("metadata request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("metadata request returned status %d: %s", resp.StatusCode, string(body))
	}

	var meta metadataResponse
	if err := json.NewDecoder(resp.Body).Decode(&meta); err != nil {
		return nil, fmt.Errorf("failed to parse metadata: %w", err)
	}

	if meta.ID == "" {
		return nil, fmt.Errorf("metadata response missing 'id' field")
	}

	// Step 2: Download the PDF
	req, err := http.NewRequest("GET", downloadURL(documentGUID, meta.ID), nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create download request: %w", err)
	}
	req.Header.Set("Accept", "application/pdf")

	dlResp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("download request failed: %w", err)
	}
	defer dlResp.Body.Close()

	if dlResp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(dlResp.Body)
		return nil, fmt.Errorf("download returned status %d: %s", dlResp.StatusCode, string(body))
	}

	pdfBytes, err := io.ReadAll(dlResp.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to read PDF body: %w", err)
	}

	return &DownloadResult{
		PDFBytes:         pdfBytes,
		WhenLastModified: meta.WhenLastModified,
	}, nil
}
