package db

import "testing"

func TestRebind(t *testing.T) {
	cases := map[string]string{
		"SELECT 1":                               "SELECT 1",
		"SELECT * FROM t WHERE a = ? AND b = ?":  "SELECT * FROM t WHERE a = $1 AND b = $2",
		"SELECT '?' , \"x?\" FROM t WHERE a = ?": "SELECT '?' , \"x?\" FROM t WHERE a = $1",
		"-- e aí?\nSELECT ?":                     "-- e aí?\nSELECT $1",
		"INSERT INTO t VALUES (?,?,?)":           "INSERT INTO t VALUES ($1,$2,$3)",
	}
	for in, want := range cases {
		if got := Rebind(in); got != want {
			t.Errorf("Rebind(%q) = %q, quer %q", in, got, want)
		}
	}
}

func TestSplitStatements(t *testing.T) {
	got := splitStatements("-- c\nCREATE TABLE a (\n x INT\n);\n\nCREATE INDEX i ON a(x);\n")
	if len(got) != 2 || got[1] != "CREATE INDEX i ON a(x);" {
		t.Fatalf("%q", got)
	}
}
