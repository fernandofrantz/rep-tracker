package main

import (
	"flag"
	"log"
	"net/http"
	"os"
	"path/filepath"
)

func main() {
	addr := flag.String("addr", ":8787", "endereço HTTP")
	dbPath := flag.String("db", "data/rep.db", "arquivo SQLite")
	root := flag.String("root", "..", "pasta servida como site estático (raiz do repo)")
	flag.Parse()

	if err := os.MkdirAll(filepath.Dir(*dbPath), 0o755); err != nil {
		log.Fatal(err)
	}
	app, err := NewApp(*dbPath, *root)
	if err != nil {
		log.Fatal(err)
	}
	defer app.Close()
	log.Printf("rep-tracker server ouvindo em %s (site estático: %s, banco: %s)", *addr, *root, *dbPath)
	log.Fatal(http.ListenAndServe(*addr, app.Handler()))
}
