package gist

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// fakeGitHub answers every request with status, so a test reaches no network,
// and returns the requests made and their bodies.
func fakeGitHub(t *testing.T, status int) (requests *[]*http.Request, bodies *[]string) {
	t.Helper()
	requests, bodies = new([]*http.Request), new([]string)
	original := http.DefaultTransport
	t.Cleanup(func() { http.DefaultTransport = original })
	http.DefaultTransport = roundTrip(func(r *http.Request) (*http.Response, error) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			return nil, err
		}
		*requests = append(*requests, r)
		*bodies = append(*bodies, string(body))
		return &http.Response{
			StatusCode: status,
			Header:     http.Header{"Content-Type": {"application/json"}},
			Body:       io.NopCloser(strings.NewReader("{}")),
			Request:    r,
		}, nil
	})
	return requests, bodies
}

// The public Gist is how older users of the data still read it, so an update
// must replace that file of that Gist, signed with the given token.
func TestUpdateReplacesTheGistFile(t *testing.T) {
	requests, bodies := fakeGitHub(t, http.StatusOK)

	if err := Update("secret", "abc123", "data.json", `{"services":[]}`, "Last synced: today"); err != nil {
		t.Fatal(err)
	}

	if len(*requests) != 1 {
		t.Fatalf("requests = %d, want 1", len(*requests))
	}
	r := (*requests)[0]
	if got, want := r.Method+" "+r.URL.String(), "PATCH https://api.github.com/gists/abc123"; got != want {
		t.Errorf("request = %q, want %q", got, want)
	}
	if got := r.Header.Get("Authorization"); got != "Bearer secret" {
		t.Errorf("Authorization = %q", got)
	}
	var sent struct {
		Description string `json:"description"`
		Files       map[string]struct {
			Content string `json:"content"`
		} `json:"files"`
	}
	if err := json.Unmarshal([]byte((*bodies)[0]), &sent); err != nil {
		t.Fatal(err)
	}
	if sent.Description != "Last synced: today" || len(sent.Files) != 1 || sent.Files["data.json"].Content != `{"services":[]}` {
		t.Errorf("body = %s", (*bodies)[0])
	}
}

// A refused update must be an error, so the sync log warns that the Gist is
// stale instead of saying it was updated.
func TestUpdateReportsARefusal(t *testing.T) {
	fakeGitHub(t, http.StatusNotFound)

	err := Update("secret", "abc123", "data.json", "{}", "d")
	if err == nil || !strings.Contains(err.Error(), "abc123") {
		t.Fatalf("Update = %v, want an error naming the gist", err)
	}
}
