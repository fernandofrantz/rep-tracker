package forms

import "testing"

func TestParseRealForm(t *testing.T) {
	tm, err := DefaultTemplate()
	if err != nil {
		t.Fatal(err)
	}
	if len(tm.Sections) != 11 || tm.Sections[0].Title != "1. Identificação" {
		t.Fatalf("seções: %d %q", len(tm.Sections), tm.Sections[0].Title)
	}
	n := 0
	for _, s := range tm.Sections {
		n += len(s.Questions)
	}
	if n < 40 || !tm.Sections[0].Questions[0].Required {
		t.Fatalf("perguntas: %d", n)
	}
	html := "<html><script>var FB_PUBLIC_LOAD_DATA_ = " + string(defaultFormData) + ";</script></html>"
	if _, err := parseFormHTML(html); err != nil {
		t.Fatal(err)
	}
	if _, ok := validFormURL("https://evil.com/forms/x"); ok {
		t.Fatal("aceitou URL estranha")
	}
}
