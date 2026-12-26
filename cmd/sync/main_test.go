package main

import (
	"slices"
	"testing"
)

func TestMissingEnvListsAll(t *testing.T) {
	got := missingEnv(func(string) string { return "" })
	want := []string{"GIT_PERSONAL_TOKEN", "AZURE_OPENAI_ENDPOINT", "AZURE_OPENAI_API_KEY", "AZURE_OPENAI_DEPLOYMENT"}
	if !slices.Equal(got, want) {
		t.Fatalf("missingEnv = %v, want %v", got, want)
	}
	if got := missingEnv(func(string) string { return "set" }); len(got) != 0 {
		t.Fatalf("missingEnv with everything set = %v, want none", got)
	}
}
