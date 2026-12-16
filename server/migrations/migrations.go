// Package migrations guarda as migrações SQL versionadas, uma pasta por dialeto.
// Cada arquivo NNNN_nome.sql roda uma vez, em ordem, dentro de uma transação.
package migrations

import "embed"

//go:embed postgres/*.sql sqlite/*.sql
var FS embed.FS
