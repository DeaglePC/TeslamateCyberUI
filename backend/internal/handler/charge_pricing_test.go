package handler

import (
	"context"
	"database/sql"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"teslamate-cyberui/internal/middleware"
	"teslamate-cyberui/internal/model"
	"teslamate-cyberui/internal/repository"
)

type priceStub struct {
	repository.ChargeRepository
	calls  int
	err    error
	update model.PricingChange
}

func (s *priceStub) GetPricing(ctx context.Context, id int64) (*model.ChargePricing, error) {
	s.calls++
	if _, ok := ctx.Deadline(); !ok || id != 7 {
		return nil, sql.ErrNoRows
	}
	return &model.ChargePricing{Revision: "v1"}, s.err
}
func (s *priceStub) SavePricing(ctx context.Context, id int64, c model.PricingChange) (*model.ChargePricing, error) {
	s.update = c
	return s.GetPricing(ctx, id)
}

func TestChargePricingEndpoint(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const edit = `{"revision":"v1","sessionCost":0}`
	for _, test := range []struct {
		name, method, body string
		status             int
		err                error
		called             bool
	}{
		{"read", "GET", "", 200, nil, true}, {"free", "PUT", edit, 200, nil, true},
		{"unknown charge", "GET", "", 404, sql.ErrNoRows, true},
		{"read only", "PUT", edit, 403, repository.ErrPricingReadOnly, true},
		{"stale", "PUT", edit, 409, repository.ErrPricingChanged, true},
		{"bad price", "PUT", edit, 400, repository.ErrInvalidPricing, true},
		{"invalid ID", "GET", "", 400, nil, false},
		{"no key", "PUT", edit, 401, nil, false},
		{"mock read", "GET", "", 403, nil, false}, {"mock write", "PUT", edit, 403, nil, false},
		{"non JSON", "PUT", edit, 400, nil, false},
		{"trailing", "PUT", edit + edit, 400, nil, false},
		{"oversized", "PUT", edit + strings.Repeat(" ", 4200), 400, nil, false},
		{"invalid coordinates", "PUT", `{"revision":"v1","fence":{"latitude":25,"longitude":39}}`, 400, nil, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			s := &priceStub{err: test.err}
			h := NewHandler(&repository.Repository{Charge: s})
			router := gin.New()
			router.Use(middleware.APIKeyAuth("local-test"), middleware.MockData(strings.HasPrefix(test.name, "mock")))
			router.Handle(test.method, "/api/v1/charges/:id/pricing", h.ChargePricing)
			path := "/api/v1/charges/7/pricing"
			if test.name == "invalid ID" {
				path = "/api/v1/charges/0/pricing"
			}
			req := httptest.NewRequest(test.method, path, strings.NewReader(test.body))
			if test.name != "no key" {
				req.Header.Set("X-API-Key", "local-test")
			}
			if test.name != "non JSON" {
				req.Header.Set("Content-Type", "application/json")
			}
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			if res.Code != test.status || (s.calls > 0) != test.called {
				t.Fatalf("status %d, calls %d", res.Code, s.calls)
			}
			if res.Code == http.StatusOK && (res.Header().Get("Cache-Control") != "no-store" || !strings.Contains(res.Body.String(), "v1")) {
				t.Fatal("invalid response")
			}
			if test.name == "free" && (s.update.SessionCost == nil || *s.update.SessionCost != 0) {
				t.Fatal("lost free payment")
			}
		})
	}
}
