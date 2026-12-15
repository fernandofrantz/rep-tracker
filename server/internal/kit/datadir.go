package kit

import (
	"context"
	"path/filepath"
)

// DataDir devolve a pasta do arquivo SQLite principal (onde guardar chaves e
// afins), ou "data" se o banco for em memória.
func DataDir(ctx context.Context, db DB) string {
	var file string
	if err := db.QueryRowContext(ctx, "SELECT file FROM pragma_database_list WHERE name = 'main'").Scan(&file); err != nil || file == "" {
		return "data"
	}
	return filepath.Dir(file)
}

// NopNotifier descarta avisos (domínio notify fora do ar não derruba os outros).
type NopNotifier struct{}

func (NopNotifier) Notify(context.Context, Notification) error { return nil }
