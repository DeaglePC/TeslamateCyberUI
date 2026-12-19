package cache

import (
	"context"
	"strings"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"
)

type entry struct {
	value     any
	expiresAt time.Time
}

// Cache is a bounded in-memory TTL cache with singleflight deduplication so
// concurrent requests for the same hot key execute only one database query.
type Cache struct {
	mu      sync.RWMutex
	items   map[string]entry
	maxSize int
	sf      singleflight.Group
}

func New(maxSize int) *Cache {
	if maxSize <= 0 {
		maxSize = 512
	}
	return &Cache{
		items:   make(map[string]entry, 64),
		maxSize: maxSize,
	}
}

func (c *Cache) Get(key string) (any, bool) {
	c.mu.RLock()
	e, ok := c.items[key]
	c.mu.RUnlock()
	if !ok {
		return nil, false
	}
	if time.Now().After(e.expiresAt) {
		c.mu.Lock()
		if cur, exists := c.items[key]; exists && time.Now().After(cur.expiresAt) {
			delete(c.items, key)
		}
		c.mu.Unlock()
		return nil, false
	}
	return e.value, true
}

func (c *Cache) Set(key string, value any, ttl time.Duration) {
	if ttl <= 0 {
		return
	}
	now := time.Now()
	c.mu.Lock()
	if len(c.items) >= c.maxSize {
		// Evict expired entries first; if still at capacity, drop a small batch.
		for k, v := range c.items {
			if now.After(v.expiresAt) {
				delete(c.items, k)
			}
		}
		if len(c.items) >= c.maxSize {
			dropped := 0
			for k := range c.items {
				delete(c.items, k)
				dropped++
				if dropped >= c.maxSize/4 {
					break
				}
			}
		}
	}
	c.items[key] = entry{
		value:     value,
		expiresAt: now.Add(ttl),
	}
	c.mu.Unlock()
}

func (c *Cache) InvalidatePrefix(prefix string) {
	c.mu.Lock()
	for k := range c.items {
		if strings.HasPrefix(k, prefix) {
			delete(c.items, k)
		}
	}
	c.mu.Unlock()
}

func (c *Cache) Clear() {
	c.mu.Lock()
	clear(c.items)
	c.mu.Unlock()
}

// GetOrLoad returns a cached value or runs loader once per concurrent key.
// The loader returns (value, ttl, error); returning ttl <= 0 skips caching.
func GetOrLoad[T any](ctx context.Context, c *Cache, key string, loader func(context.Context) (T, time.Duration, error)) (T, error) {
	var zero T
	if c == nil {
		v, _, err := loader(ctx)
		return v, err
	}
	if cached, ok := c.Get(key); ok {
		if typed, ok := cached.(T); ok {
			return typed, nil
		}
	}
	// Run loader inside singleflight with a detached deadline so one caller
	// canceling does not abort the shared DB fetch for waiting callers.
	val, err, _ := c.sf.Do(key, func() (any, error) {
		if cached, ok := c.Get(key); ok {
			return cached, nil
		}
		loadCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
		defer cancel()
		result, ttl, err := loader(loadCtx)
		if err != nil {
			return nil, err
		}
		if ttl > 0 {
			c.Set(key, result, ttl)
		}
		return result, nil
	})
	if err != nil {
		return zero, err
	}
	typed, ok := val.(T)
	if !ok {
		return zero, nil
	}
	return typed, nil
}
