package middleware

import (
	"testing"
	"time"
)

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
