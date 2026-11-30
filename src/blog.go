package main

import (
	"fmt"
	"net/http"
	"os"
	"strings"
)

// blogHandler serves blog content. For /blog it renders the blog index page.
// For /blog/{post-name} it renders the corresponding post template.
func blogHandler(w http.ResponseWriter, r *http.Request) {
	val := os.Getenv(EnvEnableBlog)
	if val != FeatureEnabled {
		logger.Printf("404: Blog disabled via feature flag (value: '%s')", val)
		renderNotFound(w, r)
		return
	}

	path := r.URL.Path
	segments := strings.Split(path, "/")

	// Extract the post name from the URL path (e.g., /blog/my-post -> "my-post")
	postName := segments[len(segments)-1]

	t := parseTemplates(w)
	if t == nil {
		return
	}

	var templateName string
	if postName == "" {
		templateName = TmplBlogIndex
	} else {
		templateName = fmt.Sprintf("%s.html", postName)
	}

	if t.Lookup(templateName) == nil {
		logger.Printf("404: Blog template %s not found", templateName)
		renderNotFound(w, r)
		return
	}
	renderTemplate(w, t, templateName, getPageData(nil))
}
