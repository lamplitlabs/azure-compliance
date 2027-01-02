package parser

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"reflect"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/lamplitlabs/azure-compliance/internal/normalizer"
	"github.com/lamplitlabs/azure-compliance/internal/report"
	"github.com/ledongthuc/pdf"
)

const (
	batchSize      = 80
	maxConcurrency = 5
	maxRetries     = 3
)

// retryBaseDelay is the unit of the quadratic backoff between attempts in
// callAzureOpenAI (attempt 2 waits 4x, attempt 3 waits 9x). It is a variable
// rather than a constant so tests can shorten it and exercise the 429/5xx
// retry path without sleeping for real.
var retryBaseDelay = 10 * time.Second

// ParsePDF extracts compliance data from a PDF using Azure OpenAI.
func ParsePDF(pdfBytes []byte, endpoint, apiKey, deployment string) (*report.ComplianceInput, error) {
	// Step 1: Extract text from PDF
	log.Println("[AI] Extracting text from PDF...")
	pdfText, err := extractText(pdfBytes)
	if err != nil {
		return nil, fmt.Errorf("failed to extract PDF text: %w", err)
	}
	log.Printf("[AI] Extracted %d characters from PDF.", len(pdfText))

	// Step 2: Get list of all service names
	log.Println("[AI] Step 1: Getting list of all service names...")
	serviceNames, err := getServiceNames(endpoint, apiKey, deployment, pdfText)
	if err != nil {
		return nil, fmt.Errorf("failed to get service names: %w", err)
	}
	log.Printf("[AI] Found %d services. Processing in batches of %d...", len(serviceNames), batchSize)

	// Step 3: Process in batches concurrently
	batches := chunk(serviceNames, batchSize)
	log.Printf("[AI] Processing %d batches concurrently (max %d at a time)...", len(batches), maxConcurrency)

	type batchResult struct {
		index   int
		entries []report.ServiceEntry
		err     error
	}

	results := make([]batchResult, len(batches))
	sem := make(chan struct{}, maxConcurrency)
	var wg sync.WaitGroup

	for i, batch := range batches {
		wg.Add(1)
		go func(idx int, b []string) {
			defer wg.Done()
			sem <- struct{}{}        // acquire semaphore
			defer func() { <-sem }() // release semaphore

			log.Printf("[AI] Processing batch %d/%d (%d services)...", idx+1, len(batches), len(b))
			entries, err := getComplianceEntries(endpoint, apiKey, deployment, pdfText, b)
			results[idx] = batchResult{index: idx, entries: entries, err: err}
			if err != nil {
				log.Printf("[AI] Batch %d failed: %v", idx+1, err)
			} else {
				log.Printf("[AI] Batch %d returned %d entries.", idx+1, len(entries))
			}
		}(i, batch)
	}

	wg.Wait()

	var allEntries []report.ServiceEntry
	for _, r := range results {
		if r.err != nil {
			return nil, fmt.Errorf("batch %d failed: %w", r.index+1, r.err)
		}
		allEntries = append(allEntries, r.entries...)
	}

	if len(allEntries) == 0 {
		return nil, fmt.Errorf("Azure OpenAI returned zero service entries from the PDF")
	}

	log.Printf("[AI] Extracted %d service entries total.", len(allEntries))

	return &report.ComplianceInput{
		SourceDocument: "Microsoft Azure Compliance Offerings",
		VerifiedDate:   time.Now().UTC().Format("2006-01-02"),
		Entries:        allEntries,
	}, nil
}

func extractText(pdfBytes []byte) (string, error) {
	reader := bytes.NewReader(pdfBytes)
	r, err := pdf.NewReader(reader, int64(len(pdfBytes)))
	if err != nil {
		return "", fmt.Errorf("failed to open PDF: %w", err)
	}

	var sb strings.Builder
	numPages := r.NumPage()
	for i := 1; i <= numPages; i++ {
		page := r.Page(i)
		if page.V.IsNull() {
			continue
		}
		text, err := page.GetPlainText(nil)
		if err != nil {
			log.Printf("[AI] Warning: failed to extract text from page %d: %v", i, err)
			continue
		}
		sb.WriteString(fmt.Sprintf("--- Page %d ---\n", i))
		sb.WriteString(text)
		sb.WriteString("\n\n")
	}

	return sb.String(), nil
}

// azureOpenAIRequest represents the request body for Azure OpenAI Chat Completions.
type azureOpenAIRequest struct {
	Messages       []chatMessage   `json:"messages"`
	ResponseFormat *responseFormat `json:"response_format,omitempty"`
}

type chatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type responseFormat struct {
	Type       string          `json:"type"`
	JSONSchema json.RawMessage `json:"json_schema,omitempty"`
}

type azureOpenAIResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
}

type serviceNamesResponse struct {
	ServiceNames []string `json:"serviceNames"`
}

func getServiceNames(endpoint, apiKey, deployment, pdfText string) ([]string, error) {
	messages := []chatMessage{
		{
			Role:    "system",
			Content: "You extract Azure service names from compliance documents. Return ONLY a JSON object with a serviceNames array of service name strings exactly as they appear in the document.",
		},
		{
			Role:    "user",
			Content: fmt.Sprintf("List ALL Azure service names from both the Azure and Azure Government compliance tables in this document. Return a JSON object with a serviceNames array of unique service names.\n\n%s", pdfText),
		},
	}

	schema := json.RawMessage(`{
		"name": "service_names",
		"strict": false,
		"schema": {
			"type": "object",
			"properties": {
				"serviceNames": {
					"type": "array",
					"items": { "type": "string" }
				}
			},
			"required": ["serviceNames"]
		}
	}`)

	content, err := callAzureOpenAI(endpoint, apiKey, deployment, messages, &responseFormat{
		Type:       "json_schema",
		JSONSchema: schema,
	})
	if err != nil {
		return nil, err
	}

	var resp serviceNamesResponse
	if err := json.Unmarshal([]byte(content), &resp); err != nil {
		return nil, fmt.Errorf("failed to parse service names: %w", err)
	}

	// Deduplicate
	seen := make(map[string]bool)
	var unique []string
	for _, name := range resp.ServiceNames {
		lower := strings.ToLower(strings.TrimSpace(name))
		if !seen[lower] && lower != "" {
			seen[lower] = true
			unique = append(unique, strings.TrimSpace(name))
		}
	}

	return unique, nil
}

// getComplianceEntries asks the model for the ticks of serviceNames and returns
// them once a reply passes readBatchReply. A damaged reply is asked for again,
// at most maxRetries replies in all; the error then says what the last one
// lacked, so the sync stops instead of publishing a gap as "not covered".
func getComplianceEntries(endpoint, apiKey, deployment, pdfText string, serviceNames []string) ([]report.ServiceEntry, error) {
	var serviceList strings.Builder
	for i, name := range serviceNames {
		serviceList.WriteString(fmt.Sprintf("%d. %s\n", i+1, name))
	}

	messages := []chatMessage{
		{
			Role:    "system",
			Content: buildSystemPrompt(),
		},
		{
			Role: "user",
			Content: fmt.Sprintf(`Here is the extracted text from the PDF:

%s

Extract compliance data ONLY for these specific services:
%s

%s`, pdfText, serviceList.String(), buildUserPrompt()),
		},
	}

	schema := json.RawMessage(getResponseSchema())

	var lastErr error
	for reply := 1; reply <= maxRetries; reply++ {
		content, err := callAzureOpenAI(endpoint, apiKey, deployment, messages, &responseFormat{
			Type:       "json_schema",
			JSONSchema: schema,
		})
		if err != nil {
			return nil, err
		}
		entries, err := readBatchReply(content, serviceNames)
		if err == nil {
			return entries, nil
		}
		lastErr = err
		log.Printf("[AI] Damaged reply %d/%d: %v", reply, maxRetries, err)
	}
	return nil, fmt.Errorf("all %d replies were damaged, the last one: %w", maxRetries, lastErr)
}

// readBatchReply decodes one batch reply and checks it against the asked
// service names. Every asked service needs an entry, and every entry needs all
// frameworks as true or false in both clouds and at least one of them true.
// Entries nobody asked for are dropped. Each entry is returned under the name
// that was asked for. The error lists everything that is wrong, by service.
func readBatchReply(content string, asked []string) ([]report.ServiceEntry, error) {
	// The clouds stay raw here because decoding them into
	// report.ComplianceFrameworks would read a missing key as false.
	var reply struct {
		Entries []struct {
			ServiceName     string          `json:"serviceName"`
			Azure           json.RawMessage `json:"azure"`
			AzureGovernment json.RawMessage `json:"azureGovernment"`
		} `json:"entries"`
	}
	if err := json.Unmarshal([]byte(content), &reply); err != nil {
		return nil, fmt.Errorf("failed to parse compliance entries: %w", err)
	}

	replied := make([]string, len(reply.Entries))
	for i, e := range reply.Entries {
		replied[i] = e.ServiceName
	}
	names, missing := matchReplyNames(asked, replied)

	var problems []string
	for _, name := range missing {
		problems = append(problems, fmt.Sprintf("'%s' has no entry", name))
	}
	entries := make([]report.ServiceEntry, 0, len(reply.Entries))
	for i, e := range reply.Entries {
		if names[i] == "" {
			log.Printf("[AI] WARNING: Dropped '%s' from a reply: it is not one of the services asked for.", e.ServiceName)
			continue
		}
		azure, azureProblem := readFrameworks(e.Azure)
		gov, govProblem := readFrameworks(e.AzureGovernment)
		if azureProblem != "" {
			problems = append(problems, fmt.Sprintf("'%s' has %s in azure", names[i], azureProblem))
		}
		if govProblem != "" {
			problems = append(problems, fmt.Sprintf("'%s' has %s in azureGovernment", names[i], govProblem))
		}
		if azureProblem == "" && govProblem == "" && azure == (report.ComplianceFrameworks{}) && gov == azure {
			problems = append(problems, fmt.Sprintf("'%s' has no framework in either cloud", names[i]))
		}
		entries = append(entries, report.ServiceEntry{ServiceName: names[i], Azure: azure, AzureGovernment: gov})
	}
	if len(problems) > 0 {
		return nil, fmt.Errorf("incomplete compliance entries: %s", strings.Join(problems, "; "))
	}
	return entries, nil
}

// readFrameworks reads one cloud object of a reply. The problem is empty when
// the object holds true or false under the JSON key of every field of
// report.ComplianceFrameworks; other keys are ignored.
func readFrameworks(raw json.RawMessage) (fw report.ComplianceFrameworks, problem string) {
	var cells map[string]json.RawMessage
	if err := json.Unmarshal(raw, &cells); err != nil || cells == nil {
		return fw, "no frameworks object"
	}
	var bad []string
	v := reflect.ValueOf(&fw).Elem()
	for i := 0; i < v.NumField(); i++ {
		key := v.Type().Field(i).Tag.Get("json")
		switch string(cells[key]) {
		case "true":
			v.Field(i).SetBool(true)
		case "false":
		default:
			bad = append(bad, key)
		}
	}
	if len(bad) > 0 {
		return fw, "no true or false for " + strings.Join(bad, ", ")
	}
	return fw, ""
}

// matchReplyNames finds the asked service each replied name stands for. names
// holds one asked name per replied name, "" when nobody asked for it; missing
// lists the asked services no replied name stands for.
//
// Asked names that publish as one row (see rowKey) count as one service. A
// name that matches no row exactly may still match one when spaces and hyphens
// are left out, or when the asked name's trailing "(...)" is. Those looser
// readings need exactly one asked service to fit, and never add to a service
// that a closer reading already answered: the entry may belong to another one.
func matchReplyNames(asked, replied []string) (names, missing []string) {
	var rows []string
	seen := make(map[string]bool)
	for _, name := range asked {
		if key := rowKey(name); !seen[key] {
			seen[key] = true
			rows = append(rows, name)
		}
	}

	names = make([]string, len(replied))
	answered := make(map[string]bool)
	for _, reading := range []struct{ asked, replied func(string) string }{
		{rowKey, rowKey},
		{compactKey, compactKey},
		{func(name string) string { return compactKey(trimParenthesis(name)) }, compactKey},
	} {
		fits := make(map[string][]string)
		for _, row := range rows {
			key := reading.asked(row)
			fits[key] = append(fits[key], row)
		}
		var found []string
		for i, name := range replied {
			if names[i] != "" {
				continue
			}
			if fit := fits[reading.replied(name)]; len(fit) == 1 && !answered[fit[0]] {
				names[i] = fit[0]
				found = append(found, fit[0])
			}
		}
		for _, row := range found {
			answered[row] = true
		}
	}

	for _, row := range rows {
		if !answered[row] {
			missing = append(missing, row)
		}
	}
	return names, missing
}

// rowKey is equal for names the sync publishes as one row: it normalizes the
// name as the sync does, then folds case, spaces and hyphens as report.Build
// does when it merges duplicates.
func rowKey(name string) string {
	return strings.Join(strings.FieldsFunc(strings.ToLower(normalizer.Normalize(name)), func(r rune) bool {
		return unicode.IsSpace(r) || unicode.Is(unicode.Pd, r)
	}), " ")
}

// compactKey is rowKey without its spaces, so "Multi-Factor" and "Multifactor"
// are equal.
func compactKey(name string) string {
	return strings.ReplaceAll(rowKey(name), " ", "")
}

// trimParenthesis removes a trailing "(...)", with any pair nested in it.
func trimParenthesis(name string) string {
	name = strings.TrimSpace(name)
	if !strings.HasSuffix(name, ")") {
		return name
	}
	depth := 0
	for i := len(name) - 1; i > 0; i-- {
		switch name[i] {
		case ')':
			depth++
		case '(':
			depth--
		}
		if depth == 0 {
			return strings.TrimSpace(name[:i])
		}
	}
	return name
}

func callAzureOpenAI(endpoint, apiKey, deployment string, messages []chatMessage, respFmt *responseFormat) (string, error) {
	url := fmt.Sprintf("%s/openai/deployments/%s/chat/completions?api-version=2025-04-01-preview", strings.TrimRight(endpoint, "/"), deployment)

	reqBody := azureOpenAIRequest{
		Messages:       messages,
		ResponseFormat: respFmt,
	}

	bodyBytes, err := json.Marshal(reqBody)
	if err != nil {
		return "", fmt.Errorf("failed to marshal request: %w", err)
	}

	log.Printf("[AI] Request payload size: %d bytes", len(bodyBytes))

	client := &http.Client{Timeout: 10 * time.Minute}

	var lastErr error
	for attempt := 1; attempt <= maxRetries; attempt++ {
		if attempt > 1 {
			backoff := time.Duration(attempt*attempt) * retryBaseDelay
			log.Printf("[AI] Retry %d/%d after %v...", attempt, maxRetries, backoff)
			time.Sleep(backoff)
		}

		req, err := http.NewRequest("POST", url, bytes.NewReader(bodyBytes))
		if err != nil {
			return "", fmt.Errorf("failed to create request: %w", err)
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("api-key", apiKey)

		resp, err := client.Do(req)
		if err != nil {
			lastErr = fmt.Errorf("request failed (attempt %d): %w", attempt, err)
			log.Printf("[AI] HTTP request failed (attempt %d): %v", attempt, err)
			continue
		}

		respBody, err := io.ReadAll(resp.Body)
		resp.Body.Close()
		if err != nil {
			lastErr = fmt.Errorf("failed to read response (attempt %d): %w", attempt, err)
			log.Printf("[AI] Failed to read response body (attempt %d): %v", attempt, err)
			continue
		}

		if resp.StatusCode == 429 || resp.StatusCode >= 500 {
			lastErr = fmt.Errorf("Azure OpenAI returned status %d (attempt %d): %s", resp.StatusCode, attempt, string(respBody))
			log.Printf("[AI] Retryable error %d (attempt %d): %s", resp.StatusCode, attempt, string(respBody))
			continue
		}

		if resp.StatusCode != http.StatusOK {
			return "", fmt.Errorf("Azure OpenAI returned status %d: %s", resp.StatusCode, string(respBody))
		}

		var openAIResp azureOpenAIResponse
		if err := json.Unmarshal(respBody, &openAIResp); err != nil {
			return "", fmt.Errorf("failed to parse response: %w", err)
		}

		if len(openAIResp.Choices) == 0 {
			return "", fmt.Errorf("Azure OpenAI returned no choices")
		}

		return openAIResp.Choices[0].Message.Content, nil
	}

	return "", fmt.Errorf("all %d attempts failed: %w", maxRetries, lastErr)
}

func buildSystemPrompt() string {
	return `You are an Azure compliance data extraction specialist.
You will be given a PDF document from Microsoft's Service Trust Portal
that contains a compliance offerings matrix for Azure services.

The document has a matrix showing Azure services as rows and compliance
frameworks as columns. There are two separate tables: one for Azure
(commercial) and one for Azure Government.

The 17 compliance frameworks to report (the output keys; this is NOT the
order or the set of columns in either table) are:
1. CSA STAR Certification
2. CSA STAR Attestation
3. ISO 27001, 27018
4. ISO 27017
5. ISO 27701
6. ISO 9001, 22301, 20000-1
7. SOC 1, 2, 3
8. GSMA SAS-SM
9. HIPAA BAA
10. HITRUST
11. K-ISMS
12. PCI 3DS
13. PCI DSS
14. Australia IRAP
15. Germany C5
16. Singapore MTCS Level 3
17. Spain ENS High

Rules:
- Extract EVERY Azure service row from both the Azure and Azure Government tables.
- Match the Azure (commercial) table's columns by their header text, never
  by position or by the numbered list above. Read each column's header and
  map it to the framework of the same name. A column whose header is not one
  of the 17 frameworks (for example "Singapore OSPAR", which sits at the
  right edge of the Azure table) must be ignored: never copy its cells into
  a neighbouring framework such as Spain ENS High or Singapore MTCS Level 3.
  A framework with no column of its own in the Azure table (for example
  Australia IRAP, which the November 2026 edition does not have) is always
  false in azure, whatever the Azure Government table says for that service.
- The Azure Government table has only 11 columns: CSA STAR Certification;
  CSA STAR Attestation; ISO 27001, 27018; ISO 27017; ISO 27701;
  ISO 9001, 22301, 20000-1; SOC 1, 2, 3; HIPAA BAA; HITRUST; PCI DSS;
  Germany C5. Every other framework (GSMA SAS-SM, K-ISMS, PCI 3DS,
  Australia IRAP, Singapore MTCS Level 3, Spain ENS High) is always false
  in azureGovernment, whatever the Azure table says for that service.
  Match the Azure Government table's columns by header text too.
- For each service, set each framework flag to true if the cell contains a checkmark,
  "Yes", or similar positive indicator; set to false otherwise.
- Use the exact service names as they appear in the document.
- Set sourceDocument to the full document title as it appears in the PDF.
- Set verifiedDate to today's date in ISO 8601 format.
- Do NOT skip any service or framework. Be exhaustive.`
}

func buildUserPrompt() string {
	return `Extract the full Azure compliance offerings matrix from this PDF.
There are two tables: one for Azure (commercial) and one for Azure Government.

For each Azure service, return its compliance status across all 17 frameworks
for both Azure and Azure Government clouds.

Match each table's columns by their header text, not by their position: ignore
a column whose header is not one of the 17 frameworks (such as "Singapore OSPAR"
in the Azure table), and set a framework that has no column in a table (such as
Australia IRAP in the Azure table) to false for that cloud.

Return a JSON object with this structure:
{
  "sourceDocument": "<full document title and version from the PDF>",
  "verifiedDate": "<today's date YYYY-MM-DD>",
  "entries": [
    {
      "serviceName": "<Azure service name as listed>",
      "azure": {
        "csaStarCertification": true/false,
        "csaStarAttestation": true/false,
        "iso27001_27018": true/false,
        "iso27017": true/false,
        "iso27701": true/false,
        "iso9001_22301_20000": true/false,
        "soc1_2_3": true/false,
        "gsmaSasSm": true/false,
        "hipaaBaa": true/false,
        "hitrust": true/false,
        "kIsms": true/false,
        "pci3ds": true/false,
        "pciDss": true/false,
        "australiaIrap": true/false,
        "germanyC5": true/false,
        "singaporeMtcsLevel3": true/false,
        "spainEnsHigh": true/false
      },
      "azureGovernment": {
        "csaStarCertification": true/false,
        "csaStarAttestation": true/false,
        "iso27001_27018": true/false,
        "iso27017": true/false,
        "iso27701": true/false,
        "iso9001_22301_20000": true/false,
        "soc1_2_3": true/false,
        "gsmaSasSm": true/false,
        "hipaaBaa": true/false,
        "hitrust": true/false,
        "kIsms": true/false,
        "pci3ds": true/false,
        "pciDss": true/false,
        "australiaIrap": true/false,
        "germanyC5": true/false,
        "singaporeMtcsLevel3": true/false,
        "spainEnsHigh": true/false
      }
    }
  ]
}

If a service only appears in one table (e.g., only in Azure, not in Azure Government),
set all flags for the missing cloud to false.`
}

func getResponseSchema() string {
	return `{
		"name": "compliance_input_file",
		"strict": false,
		"schema": {
			"type": "object",
			"properties": {
				"sourceDocument": { "type": "string" },
				"verifiedDate": { "type": "string" },
				"entries": {
					"type": "array",
					"items": {
						"type": "object",
						"properties": {
							"serviceName": { "type": "string" },
							"azure": {
								"type": "object",
								"properties": {
									"csaStarCertification": { "type": "boolean" },
									"csaStarAttestation": { "type": "boolean" },
									"iso27001_27018": { "type": "boolean" },
									"iso27017": { "type": "boolean" },
									"iso27701": { "type": "boolean" },
									"iso9001_22301_20000": { "type": "boolean" },
									"soc1_2_3": { "type": "boolean" },
									"gsmaSasSm": { "type": "boolean" },
									"hipaaBaa": { "type": "boolean" },
									"hitrust": { "type": "boolean" },
									"kIsms": { "type": "boolean" },
									"pci3ds": { "type": "boolean" },
									"pciDss": { "type": "boolean" },
									"australiaIrap": { "type": "boolean" },
									"germanyC5": { "type": "boolean" },
									"singaporeMtcsLevel3": { "type": "boolean" },
									"spainEnsHigh": { "type": "boolean" }
								},
								"required": ["csaStarCertification", "csaStarAttestation", "iso27001_27018", "iso27017", "iso27701", "iso9001_22301_20000", "soc1_2_3", "gsmaSasSm", "hipaaBaa", "hitrust", "kIsms", "pci3ds", "pciDss", "australiaIrap", "germanyC5", "singaporeMtcsLevel3", "spainEnsHigh"]
							},
							"azureGovernment": {
								"type": "object",
								"properties": {
									"csaStarCertification": { "type": "boolean" },
									"csaStarAttestation": { "type": "boolean" },
									"iso27001_27018": { "type": "boolean" },
									"iso27017": { "type": "boolean" },
									"iso27701": { "type": "boolean" },
									"iso9001_22301_20000": { "type": "boolean" },
									"soc1_2_3": { "type": "boolean" },
									"gsmaSasSm": { "type": "boolean" },
									"hipaaBaa": { "type": "boolean" },
									"hitrust": { "type": "boolean" },
									"kIsms": { "type": "boolean" },
									"pci3ds": { "type": "boolean" },
									"pciDss": { "type": "boolean" },
									"australiaIrap": { "type": "boolean" },
									"germanyC5": { "type": "boolean" },
									"singaporeMtcsLevel3": { "type": "boolean" },
									"spainEnsHigh": { "type": "boolean" }
								},
								"required": ["csaStarCertification", "csaStarAttestation", "iso27001_27018", "iso27017", "iso27701", "iso9001_22301_20000", "soc1_2_3", "gsmaSasSm", "hipaaBaa", "hitrust", "kIsms", "pci3ds", "pciDss", "australiaIrap", "germanyC5", "singaporeMtcsLevel3", "spainEnsHigh"]
							}
						},
						"required": ["serviceName", "azure", "azureGovernment"]
					}
				}
			},
			"required": ["sourceDocument", "verifiedDate", "entries"]
		}
	}`
}

func chunk(slice []string, size int) [][]string {
	var chunks [][]string
	for i := 0; i < len(slice); i += size {
		end := i + size
		if end > len(slice) {
			end = len(slice)
		}
		chunks = append(chunks, slice[i:end])
	}
	return chunks
}
