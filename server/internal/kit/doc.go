// Package kit é a base compartilhada dos domínios em internal/: contratos
// pequenos (DB, Auth, Notifier, ActivityRecorder), helpers de JSON/HTTP e
// formato de horário. Só depende da stdlib; nenhum domínio importa outro
// domínio, todos importam kit. Assim cada domínio vira um microserviço sem
// arrastar os vizinhos.
package kit
