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

type startupFleet struct {
	testFleet
	requests []int16
	status   *model.CarStatus
	err      error
}

func (f *startupFleet) GetStatus(_ context.Context, id int16) (*model.CarStatus, error) {
	f.requests = append(f.requests, id)
	return f.status, f.err
}

func TestFirstCarStatus(t *testing.T) {
	previous := mqtt.GlobalCache
	mqtt.GlobalCache = mqtt.NewCache()
	t.Cleanup(func() { mqtt.GlobalCache = previous })
	mqtt.GlobalCache.Set(8, "locked", "true")
	fleet := &startupFleet{status: &model.CarStatus{CarID: 8}}
	h := NewHandler(&repository.Repository{Car: fleet})
	router := gin.New()
	router.GET("/cars", h.GetCars)
	router.GET("/auth/test", h.TestConnection)
	router.GET("/cars/:id/status", h.GetCarStatus)
	get := func(url string, target any) {
		t.Helper()
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, url, nil))
		if err := json.Unmarshal(w.Body.Bytes(), target); err != nil || w.Code != 200 {
			t.Fatalf("%s: %d %s", url, w.Code, w.Body.String())
		}
	}
	type list struct {
		Data []struct {
			ID            int16
			InitialStatus *model.CarStatus
		}
	}
	var login struct {
		Status string
		Cars   []struct{ InitialStatus *model.CarStatus }
	}
	get("/auth/test", &login)
	if login.Status != "ok" || login.Cars != nil || len(fleet.requests) != 0 {
		t.Fatal("plain auth must not read vehicles")
	}
	var plain, initial, fallback list
	get("/cars", &plain)
	if len(plain.Data) != 3 || plain.Data[0].InitialStatus != nil || len(fleet.requests) != 0 {
		t.Fatal("plain fleet request must not load status")
	}
	get("/cars?includeStatus=first", &initial)
	if len(initial.Data) != 3 || initial.Data[1].InitialStatus != nil || initial.Data[2].InitialStatus != nil {
		t.Fatal("extra status must be limited to the first car")
	}
	get("/auth/test?includeStatus=first", &login)
	if len(login.Cars) != 3 || login.Cars[0].InitialStatus == nil || login.Cars[0].InitialStatus.CarID != 8 || login.Cars[1].InitialStatus != nil {
		t.Fatal("initial auth must only bundle the first vehicle status")
	}
	s := initial.Data[0].InitialStatus
	if s == nil || s.CarID != initial.Data[0].ID || s.Locked == nil || !*s.Locked || fleet.status.Locked != nil {
		t.Fatalf("unexpected initial status or mutated cache: %+v", s)
	}
	mqtt.GlobalCache.Set(8, "locked", "false")
	var direct struct{ Data model.CarStatus }
	get("/cars/8/status", &direct)
	if len(fleet.requests) != 1 || fleet.requests[0] != 8 || direct.Data.Locked == nil || *direct.Data.Locked {
		t.Fatal("both routes should reuse the same status and refresh MQTT fields")
	}
	h.cache.Clear()
	fleet.err = sql.ErrConnDone
	get("/cars?includeStatus=first", &fallback)
	if len(fallback.Data) != 3 || fallback.Data[0].InitialStatus != nil || len(fleet.requests) != 2 {
		t.Fatal("failed optional read should still return the list")
	}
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
