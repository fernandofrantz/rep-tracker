package notify

import "context"

// NopPusher não envia nada (seed, testes, ambiente sem internet).
type NopPusher struct{}

func (NopPusher) Send(context.Context, Subscription, []byte, string) (int, error) { return 201, nil }
