package db

import (
	"context"
	"database/sql"
	"fmt"
	"io/fs"
	"sort"
	"strings"
	"time"

	"rep-tracker/server/migrations"
)

// migrationLock é a chave do pg_advisory_lock: várias réplicas subindo juntas migram uma de cada vez.
const migrationLock = 7_318_204_551

// Migrate aplica, em ordem, as migrações de migrations/<driver>/ que ainda não rodaram.
// Cada arquivo roda numa transação e fica registrado em schema_migrations.
func Migrate(ctx context.Context, d *sql.DB, driver Driver) error {
	if driver == "" {
		driver = SQLite
	}
	files, err := fs.Glob(migrations.FS, string(driver)+"/*.sql")
	if err != nil {
		return err
	}
	sort.Strings(files)

	conn, err := d.Conn(ctx) // uma conexão só: o advisory lock é por sessão
	if err != nil {
		return err
	}
	defer conn.Close()
	if driver == Postgres {
		if _, err := conn.ExecContext(ctx, "SELECT pg_advisory_lock(?)", migrationLock); err != nil {
			return err
		}
		defer conn.ExecContext(context.Background(), "SELECT pg_advisory_unlock(?)", migrationLock)
	}
	if _, err := conn.ExecContext(ctx, "CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)"); err != nil {
		return err
	}
	for _, f := range files {
		version := strings.TrimSuffix(f[strings.LastIndex(f, "/")+1:], ".sql")
		var n int
		if err := conn.QueryRowContext(ctx, "SELECT COUNT(*) FROM schema_migrations WHERE version = ?", version).Scan(&n); err != nil {
			return err
		}
		if n > 0 {
			continue
		}
		body, err := fs.ReadFile(migrations.FS, f)
		if err != nil {
			return err
		}
		if err := apply(ctx, conn, version, string(body)); err != nil {
			return fmt.Errorf("%s: %w", f, err)
		}
	}
	if driver == SQLite {
		return sqliteLegacyFixups(ctx, conn)
	}
	return nil
}

func apply(ctx context.Context, conn *sql.Conn, version, body string) error {
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, stmt := range splitStatements(body) {
		if _, err := tx.ExecContext(ctx, stmt); err != nil {
			return fmt.Errorf("%w\n%s", err, stmt)
		}
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)", version, time.Now().UTC().Format(time.RFC3339)); err != nil {
		return err
	}
	return tx.Commit()
}

// splitStatements separa o arquivo em comandos por ";" no fim da linha, ignorando linhas de comentário.
// Mantém as migrações simples (sem funções/DO com ";" no meio).
func splitStatements(body string) []string {
	var out []string
	var cur strings.Builder
	for _, line := range strings.Split(body, "\n") {
		t := strings.TrimSpace(line)
		if t == "" || strings.HasPrefix(t, "--") {
			continue
		}
		cur.WriteString(line)
		cur.WriteString("\n")
		if strings.HasSuffix(t, ";") {
			out = append(out, strings.TrimSpace(cur.String()))
			cur.Reset()
		}
	}
	if s := strings.TrimSpace(cur.String()); s != "" {
		out = append(out, s)
	}
	return out
}

// sqliteLegacyFixups adiciona colunas que o SQLite não sabe criar com IF NOT EXISTS
// (bancos criados antes das migrações versionadas, e as colunas de vídeo de exercises).
func sqliteLegacyFixups(ctx context.Context, conn *sql.Conn) error {
	for _, c := range []struct{ table, col, def string }{
		{"events", "detail", "TEXT"},
		{"exercises", "video_url", "TEXT NOT NULL DEFAULT ''"},
		{"exercises", "video_thumb", "TEXT NOT NULL DEFAULT ''"},
	} {
		var n int
		if err := conn.QueryRowContext(ctx, "SELECT COUNT(*) FROM pragma_table_info(?) WHERE name = ?", c.table, c.col).Scan(&n); err != nil {
			return err
		}
		if n == 0 {
			if _, err := conn.ExecContext(ctx, "ALTER TABLE "+c.table+" ADD COLUMN "+c.col+" "+c.def); err != nil {
				return err
			}
		}
	}
	return nil
}
