package kit

import (
	"context"
	"database/sql"
	"errors"
	"strings"
)

// DB é o recorte de *sql.DB que os domínios usam. *sql.DB e *sql.Tx satisfazem.
type DB interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

// IsUniqueViolation diz se err é violação de UNIQUE (Postgres SQLSTATE 23505 ou SQLite "UNIQUE constraint").
func IsUniqueViolation(err error) bool {
	var st interface{ SQLState() string }
	if errors.As(err, &st) {
		return st.SQLState() == "23505"
	}
	return err != nil && strings.Contains(err.Error(), "UNIQUE")
}
