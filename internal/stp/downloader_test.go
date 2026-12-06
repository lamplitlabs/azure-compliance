package stp

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const testGUID = "0b2b6f5e-1234-4c3a-9f1e-abcdef012345"

// useServer points the package at an httptest server for one test and puts
// the production URL back when the test ends. Tests that call it must not run
// in parallel, because apiBaseURL is package state.
func useServer(t *testing.T, handler http.Handler) {
	t.Helper()
	srv := httptest.NewServer(handler)
	old := apiBaseURL
	apiBaseURL = srv.URL
	t.Cleanup(func() {
		apiBaseURL = old
		srv.Close()
	})
}

func TestProductionURLs(t *testing.T) {
	if got, want := metadataURL(testGUID),
		"https://api.servicetrust.microsoft.com/api/v2/GetLiveDocumentIncludingOldSeriesDoc/"+testGUID+"/"; got != want {
		t.Errorf("metadataURL = %q, want %q", got, want)
	}
	if got, want := downloadURL(testGUID, "doc-42"),
		"https://api.servicetrust.microsoft.com/api/v2/downloadDocuments/"+testGUID+"/doc-42"; got != want {
		t.Errorf("downloadURL = %q, want %q", got, want)
	}
}

func TestDownloadPDFSuccess(t *testing.T) {
	pdf := []byte("%PDF-1.7\nfake compliance matrix\n%%EOF")
	var metaHits, dlHits int
	var dlAccept string

	mux := http.NewServeMux()
	mux.HandleFunc("/GetLiveDocumentIncludingOldSeriesDoc/"+testGUID+"/", func(w http.ResponseWriter, r *http.Request) {
		metaHits++
		if r.Method != http.MethodGet {
			t.Errorf("metadata method = %s, want GET", r.Method)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"doc-42","whenLastModified":"2026-11-30T08:15:00Z","title":"ignored"}`))
	})
	mux.HandleFunc("/downloadDocuments/"+testGUID+"/doc-42", func(w http.ResponseWriter, r *http.Request) {
		dlHits++
		dlAccept = r.Header.Get("Accept")
		w.Header().Set("Content-Type", "application/pdf")
		_, _ = w.Write(pdf)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
		http.NotFound(w, r)
	})
	useServer(t, mux)

	res, err := DownloadPDF(testGUID)
	if err != nil {
		t.Fatalf("DownloadPDF: %v", err)
	}
	if !bytes.Equal(res.PDFBytes, pdf) {
		t.Errorf("PDFBytes = %q, want %q", res.PDFBytes, pdf)
	}
	if res.WhenLastModified != "2026-11-30T08:15:00Z" {
		t.Errorf("WhenLastModified = %q, want 2026-11-30T08:15:00Z", res.WhenLastModified)
	}
	if metaHits != 1 || dlHits != 1 {
		t.Errorf("requests: metadata %d, download %d; want 1 each", metaHits, dlHits)
	}
	if dlAccept != "application/pdf" {
		t.Errorf("download Accept header = %q, want application/pdf", dlAccept)
	}
}

func TestDownloadPDFErrors(t *testing.T) {
	okMeta := func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"id":"doc-42","whenLastModified":"2026-11-30T08:15:00Z"}`))
	}
	tests := []struct {
		name     string
		meta     http.HandlerFunc
		download http.HandlerFunc
		wantErr  []string
	}{
		{
			name: "metadata status 500",
			meta: func(w http.ResponseWriter, r *http.Request) {
				http.Error(w, "portal is down", http.StatusInternalServerError)
			},
			wantErr: []string{"metadata request returned status 500", "portal is down"},
		},
		{
			name: "metadata without id",
			meta: func(w http.ResponseWriter, r *http.Request) {
				_, _ = w.Write([]byte(`{"whenLastModified":"2026-11-30T08:15:00Z"}`))
			},
			wantErr: []string{"metadata response missing 'id' field"},
		},
		{
			name: "malformed metadata JSON",
			meta: func(w http.ResponseWriter, r *http.Request) {
				_, _ = w.Write([]byte(`<html>not json</html>`))
			},
			wantErr: []string{"failed to parse metadata"},
		},
		{
			name: "download status 404",
			meta: okMeta,
			download: func(w http.ResponseWriter, r *http.Request) {
				http.Error(w, "no such document", http.StatusNotFound)
			},
			wantErr: []string{"download returned status 404", "no such document"},
		},
		{
			name: "download connection dropped",
			meta: okMeta,
			download: func(w http.ResponseWriter, r *http.Request) {
				hj, ok := w.(http.Hijacker)
				if !ok {
					t.Error("response writer cannot be hijacked")
					return
				}
				conn, _, err := hj.Hijack()
				if err != nil {
					t.Errorf("hijack: %v", err)
					return
				}
				_ = conn.Close()
			},
			wantErr: []string{"download request failed"},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			var dlHits int
			mux := http.NewServeMux()
			mux.HandleFunc("/GetLiveDocumentIncludingOldSeriesDoc/"+testGUID+"/", tc.meta)
			mux.HandleFunc("/downloadDocuments/"+testGUID+"/doc-42", func(w http.ResponseWriter, r *http.Request) {
				dlHits++
				if tc.download == nil {
					t.Errorf("download requested although the metadata step failed")
					http.NotFound(w, r)
					return
				}
				tc.download(w, r)
			})
			useServer(t, mux)

			res, err := DownloadPDF(testGUID)
			if err == nil {
				t.Fatalf("DownloadPDF returned %+v, want an error", res)
			}
			if res != nil {
				t.Errorf("result = %+v, want nil on error", res)
			}
			for _, want := range tc.wantErr {
				if !strings.Contains(err.Error(), want) {
					t.Errorf("error %q does not contain %q", err, want)
				}
			}
			if tc.download == nil && dlHits != 0 {
				t.Errorf("download hit %d times, want 0", dlHits)
			}
		})
	}
}

func TestDownloadPDFMetadataUnreachable(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	url := srv.URL
	srv.Close() // nothing listens there any more

	old := apiBaseURL
	apiBaseURL = url
	t.Cleanup(func() { apiBaseURL = old })

	_, err := DownloadPDF(testGUID)
	if err == nil || !strings.Contains(err.Error(), "metadata request failed") {
		t.Fatalf("error = %v, want it to name the metadata request", err)
	}
}
