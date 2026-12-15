package kit

import (
	"context"
	"database/sql"
)

// DB é o recorte de *sql.DB que os domínios usam. *sql.DB e *sql.Tx satisfazem.
type DB interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}
