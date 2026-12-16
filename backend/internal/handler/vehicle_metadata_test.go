package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"teslamate-cyberui/internal/model"
	"teslamate-cyberui/internal/mqtt"
	"teslamate-cyberui/internal/repository"

	"github.com/gin-gonic/gin"
)

type testFleet struct{ repository.CarRepository }

func (testFleet) GetAll(context.Context) ([]model.Car, error) {
	return []model.Car{
		{ID: 8, Model: sql.NullString{Valid: true, String: " Y "}, ExteriorColor: sql.NullString{Valid: true, String: "DeepBlue"}},
		{ID: 9, ExteriorColor: sql.NullString{Valid: true, String: "  "}},
		{ID: 10},
	}, nil
}

func TestVehicleAppearance(t *testing.T) {
	previous := mqtt.GlobalCache
	mqtt.GlobalCache = mqtt.NewCache()
	t.Cleanup(func() { mqtt.GlobalCache = previous })
	mqtt.GlobalCache.Set(8, "model", "3")
	mqtt.GlobalCache.Set(8, "exterior_color", "Black")
	mqtt.GlobalCache.Set(9, "model", " X")
	mqtt.GlobalCache.Set(9, "exterior_color", "PearlWhite ")
	mqtt.GlobalCache.Set(9, "wheel_type", "Cyberstream20")
	mqtt.GlobalCache.Set(9, "trim_badging", "100D")
	mqtt.GlobalCache.Set(9, "other", "unused")
	mqtt.GlobalCache.Set(10, "exterior_color", "null")
	mqtt.GlobalCache.Set(10, "model", "unknown")
	h := NewHandler(&repository.Repository{Car: testFleet{}})
	router := gin.New()
	router.GET("/cars", h.GetCars)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/cars", nil))
	var r struct{ Data []map[string]any }
	if err := json.Unmarshal(w.Body.Bytes(), &r); err != nil || w.Code != 200 || len(r.Data) != 3 {
		t.Fatal(w.Body.String())
	}
	a, b, c := r.Data[0], r.Data[1], r.Data[2]
	if a["model"] != "Y" || a["exteriorColor"] != "DeepBlue" || a["wheelType"] != nil || b["model"] != "X" || b["exteriorColor"] != "PearlWhite" || b["wheelType"] != "Cyberstream20" || b["trimBadging"] != "100D" || b["other"] != nil || c["model"] != nil || c["exteriorColor"] != nil {
		t.Fatal(w.Body.String())
	}
}
