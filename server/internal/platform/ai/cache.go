package ai

import (
	"sync"
	"time"
)

// cache guarda respostas por prompt, com validade e tamanho máximo (em memória, por processo).
type cache struct {
	ttl time.Duration
	max int
	now func() time.Time

	mu sync.Mutex
	m  map[string]cached
}

type cached struct {
	txt string
	at  time.Time
}

func newCache(ttl time.Duration, max int) *cache {
	return &cache{ttl: ttl, max: max, now: time.Now, m: map[string]cached{}}
}

func (c *cache) get(k string) (string, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	v, ok := c.m[k]
	if !ok || c.now().Sub(v.at) >= c.ttl {
		return "", false
	}
	return v.txt, true
}

func (c *cache) put(k, txt string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	if len(c.m) >= c.max { // cheio: joga fora os vencidos; se não bastar, esvazia
		for key, v := range c.m {
			if now.Sub(v.at) >= c.ttl {
				delete(c.m, key)
			}
		}
		if len(c.m) >= c.max {
			c.m = map[string]cached{}
		}
	}
	c.m[k] = cached{txt, now}
}
