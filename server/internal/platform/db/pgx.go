package db

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/stdlib"
)

// pgDriverName é o driver database/sql do Postgres usado pelo servidor: pgx com duas adaptações
// pra manter o SQL dos domínios portátil entre SQLite e Postgres:
//   - placeholders "?" viram "$1, $2, ..." (Rebind);
//   - TIMESTAMPTZ volta como texto UTC no formato do kit ("2006-01-02T15:04:05.000000000Z"),
//     que é como o SQLite guarda e como os domínios já leem.
const pgDriverName = "rep-pgx"

// TSLayout é o formato de instantes no banco (igual ao kit.TSLayout / clock).
const TSLayout = "2006-01-02T15:04:05.000000000Z"

func init() { sql.Register(pgDriverName, pgDriver{}) }

type pgDriver struct{}

func (pgDriver) Open(dsn string) (driver.Conn, error) {
	c, err := stdlib.GetDefaultDriver().Open(dsn)
	if err != nil {
		return nil, err
	}
	return &pgConn{Conn: c.(*stdlib.Conn)}, nil
}

type pgConn struct{ *stdlib.Conn }

func (c *pgConn) Prepare(q string) (driver.Stmt, error) {
	return c.PrepareContext(context.Background(), q)
}

func (c *pgConn) PrepareContext(ctx context.Context, q string) (driver.Stmt, error) {
	s, err := c.Conn.PrepareContext(ctx, Rebind(q))
	if err != nil {
		return nil, err
	}
	return &pgStmt{Stmt: s.(*stdlib.Stmt)}, nil
}

func (c *pgConn) ExecContext(ctx context.Context, q string, args []driver.NamedValue) (driver.Result, error) {
	return c.Conn.ExecContext(ctx, Rebind(q), args)
}

func (c *pgConn) QueryContext(ctx context.Context, q string, args []driver.NamedValue) (driver.Rows, error) {
	r, err := c.Conn.QueryContext(ctx, Rebind(q), args)
	if err != nil {
		return nil, err
	}
	return &pgRows{rows: r.(*stdlib.Rows)}, nil
}

type pgStmt struct{ *stdlib.Stmt }

func (s *pgStmt) QueryContext(ctx context.Context, args []driver.NamedValue) (driver.Rows, error) {
	r, err := s.Stmt.QueryContext(ctx, args)
	if err != nil {
		return nil, err
	}
	return &pgRows{rows: r.(*stdlib.Rows)}, nil
}

// pgRows expõe só driver.Rows (sem embutir *stdlib.Rows): assim o database/sql não usa o
// scan direto do pgx (RowsColumnScanner) e todo valor passa pelo Next abaixo.
type pgRows struct{ rows *stdlib.Rows }

func (r *pgRows) Columns() []string { return r.rows.Columns() }
func (r *pgRows) Close() error      { return r.rows.Close() }

func (r *pgRows) Next(dest []driver.Value) error {
	if err := r.rows.Next(dest); err != nil {
		return err
	}
	for i, v := range dest {
		if t, ok := v.(time.Time); ok {
			dest[i] = t.UTC().Format(TSLayout)
		}
	}
	return nil
}

// Rebind troca os "?" de q por "$1", "$2", ... ignorando strings ('...'), identificadores ("...") e comentários "--".
func Rebind(q string) string {
	if !strings.Contains(q, "?") {
		return q
	}
	var b strings.Builder
	b.Grow(len(q) + 8)
	n := 0
	for i := 0; i < len(q); i++ {
		ch := q[i]
		switch {
		case ch == '\'' || ch == '"':
			j := i + 1
			for j < len(q) && q[j] != ch {
				j++
			}
			if j >= len(q) {
				j = len(q) - 1
			}
			b.WriteString(q[i : j+1])
			i = j
		case ch == '-' && i+1 < len(q) && q[i+1] == '-':
			j := strings.IndexByte(q[i:], '\n')
			if j < 0 {
				b.WriteString(q[i:])
				return b.String()
			}
			b.WriteString(q[i : i+j+1])
			i += j
		case ch == '?':
			n++
			b.WriteByte('$')
			b.WriteString(strconv.Itoa(n))
		default:
			b.WriteByte(ch)
		}
	}
	return b.String()
}
