package main

import (
	"html/template"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
)

func TestRenderTemplateDoesNotLeakErrorsOrPartialOutput(t *testing.T) {
	tmpl := template.Must(template.New("broken").Parse(`private prefix {{.Missing.Field}}`))
	w := httptest.NewRecorder()
	renderTemplate(w, tmpl, "broken", struct{}{})
	if w.Code != http.StatusInternalServerError || w.Body.String() != "Internal server error\n" {
		t.Fatalf("unexpected error response: %d %q", w.Code, w.Body.String())
	}
}

func TestParseTemplatesDoesNotLeakPaths(t *testing.T) {
	wd, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chdir(wd) })
	w := httptest.NewRecorder()
	if parseTemplates(w) != nil || w.Code != http.StatusInternalServerError || w.Body.String() != "Internal server error\n" {
		t.Fatalf("unexpected parse response: %d %q", w.Code, w.Body.String())
	}
}
