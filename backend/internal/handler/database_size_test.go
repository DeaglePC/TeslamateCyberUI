package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"teslamate-cyberui/internal/middleware"
	"teslamate-cyberui/internal/repository"

	"github.com/gin-gonic/gin"
	"github.com/lib/pq"
)

type measuredStats struct {
	repository.StatsRepository
	err   error
	calls int
}

func (s *measuredStats) GetDatabaseSize(ctx context.Context) (int64, error) {
	s.calls++
	if _, ok := ctx.Deadline(); !ok {
		return 0, errors.New("missing deadline")
	}
	return 1 << 35, s.err
}

func TestDatabaseSize(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tt := range []struct {
		name string
		auth bool
		err  error
		want int
	}{
		{"unauthorized", false, nil, 401},
		{"success", true, nil, 200},
		{"permissions", true, &pq.Error{Code: "42501"}, 403},
		{"timeout", true, context.DeadlineExceeded, 504},
		{"unavailable", true, errors.New("sensitive SQL detail"), 503},
	} {
		t.Run(tt.name, func(t *testing.T) {
			stats := &measuredStats{err: tt.err}
			h := NewHandler(&repository.Repository{Stats: stats})
			router := gin.New()
			router.GET("/api/v1/stats/database-size", middleware.APIKeyAuth("test"), h.GetDatabaseSize)
			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/api/v1/stats/database-size", nil)
			if tt.auth {
				req.Header.Set("X-API-Key", "test")
			}
			router.ServeHTTP(w, req)
			if w.Code != tt.want || (stats.calls == 1) != tt.auth {
				t.Fatalf("status=%d, queries=%d", w.Code, stats.calls)
			}
			var v struct {
				Code    int    `json:"code"`
				Message string `json:"message"`
				Data    *struct {
					Size int64     `json:"sizeBytes"`
					At   time.Time `json:"measuredAt"`
				} `json:"data"`
			}
			if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
				t.Fatal(err)
			}
			if tt.want == 200 {
				if v.Code != 0 || v.Data == nil || v.Data.Size != 1<<35 || v.Data.At.IsZero() || w.Header().Get("Cache-Control") != "no-store" {
					t.Fatal(w.Body.String())
				}
			} else if v.Code != tt.want || v.Data != nil || v.Message == "sensitive SQL detail" {
				t.Fatal(w.Body.String())
			}
		})
	}
}
