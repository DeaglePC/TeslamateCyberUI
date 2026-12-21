package middleware

import (
	"encoding/json"
	"testing"
	"time"
)

func TestMockTelemetryFixturesValid(t *testing.T) {
	files := []string{
		"mock_data/api_v1_cars_id_stats_battery.json",
		"mock_data/api_v1_cars_id_stats_temp-efficiency.json",
		"mock_data/api_v1_cars_id_stats_dc-charging-curve.json",
		"mock_data/api_v1_cars_id_stats_sleep-health.json",
		"mock_data/api_v1_cars_id_stats_charging-mix.json",
		"mock_data/api_v1_cars_id_stats_habits.json",
	}
	for _, f := range files {
		raw, err := mockDataFS.ReadFile(f)
		if err != nil {
			t.Fatalf("missing embedded mock fixture %s: %v", f, err)
		}
		var env struct {
			Code int             `json:"code"`
			Data json.RawMessage `json:"data"`
		}
		if err := json.Unmarshal(raw, &env); err != nil || env.Code != 0 || len(env.Data) == 0 {
			t.Fatalf("invalid mock fixture %s: err=%v code=%d", f, err, env.Code)
		}
	}
}

func TestMockHistoryIsAligned(t *testing.T) {
	now := time.Date(2026, 12, 15, 18, 40, 0, 0, time.UTC)
	points, changes := mockHistory(now)
	if len(points) != len(changes) || len(points) == 0 || points[len(points)-1]["soc"] != 28 {
		t.Fatal("mock chart and status disagree")
	}
	for i, p := range points {
		if p["date"] != changes[i]["time"] || p["date"].(time.Time).After(now) {
			t.Fatalf("reading %d out of sync", i)
		}
		if i > 0 && !p["date"].(time.Time).After(points[i-1]["date"].(time.Time)) {
			t.Fatal("timestamps not sorted")
		}
	}
}
