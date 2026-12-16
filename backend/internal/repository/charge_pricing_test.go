package repository

import (
	"context"
	"database/sql"
	"errors"
	"math"
	"os"
	"strings"
	"testing"
	"time"

	"teslamate-cyberui/internal/model"

	"github.com/jmoiron/sqlx"
)

func chargeAmount(n float64) *float64 { return &n }

func TestPriceValidation(t *testing.T) {
	valid := model.PricingChange{Revision: "snapshot",
		Fence:       &model.ChargeFenceInput{Name: "家", Radius: 20, PricePerKWh: chargeAmount(.4567)},
		SessionCost: chargeAmount(0)}
	if !validChange(valid) {
		t.Fatal("valid price or free charge rejected")
	}
	for _, v := range []float64{-0.01, 1.001, 1e8, math.NaN(), math.Inf(1)} {
		if validChange(model.PricingChange{Revision: "test", SessionCost: &v}) {
			t.Errorf("accepted cost %g", v)
		}
	}
	for _, f := range []model.ChargeFenceInput{
		{Name: " ", Radius: 20}, {Name: strings.Repeat("家", 65), Radius: 5000}, {Name: "a\nb", Radius: 100},
		{Name: "a", Radius: 19}, {Name: "b", Radius: 5001}, {Name: "a", Radius: 70, PricePerKWh: chargeAmount(-1)},
		{Name: "a", Radius: 70, PricePerKWh: chargeAmount(10000)}, {Name: "a", Radius: 70, PricePerKWh: chargeAmount(.11111)},
	} {
		if validChange(model.PricingChange{Revision: "test", Fence: &f}) {
			t.Errorf("accepted %+v", f)
		}
	}
	for _, v := range []model.PricingChange{{}, {Revision: "test"}, {ClearSessionCost: true},
		{Revision: "test", ClearSessionCost: true, SessionCost: chargeAmount(0)},
		{Revision: "test", RemoveFence: true, Fence: valid.Fence}} {
		if validChange(v) {
			t.Errorf("accepted %+v", v)
		}
	}
}

func TestChargePricingPostgres(t *testing.T) {
	dsn := os.Getenv("CYBERUI_TEST_PG_DSN")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	db, err := sqlx.ConnectContext(ctx, "postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	_, err = db.ExecContext(ctx, `
	SET search_path TO pg_temp,pg_catalog;
	CREATE TEMP TABLE positions(id INT PRIMARY KEY, latitude NUMERIC, longitude NUMERIC);
	INSERT INTO positions VALUES(1,31.22,121.5),(2,31.2205,121.5),(3,31.2215,121.5),(4,0,0);
	CREATE TEMP TABLE addresses(id INT PRIMARY KEY,display_name TEXT);
	INSERT INTO addresses VALUES (1,'Station');
	CREATE TEMP TABLE geofences(id INT PRIMARY KEY,name TEXT);
	INSERT INTO geofences VALUES (1,'TeslaMate');
	CREATE TEMP TABLE charges(charging_process_id INT,charger_phases INT);
	CREATE TEMP TABLE charging_processes(id INT PRIMARY KEY,car_id INT,position_id INT,
		start_date timestamp DEFAULT '2026-01-02 17:30',end_date timestamp DEFAULT '2026-01-02 18:00',
		duration_min INT DEFAULT 30,charge_energy_added NUMERIC DEFAULT 5.1,charge_energy_used NUMERIC,
		cost NUMERIC,address_id INT DEFAULT 1,geofence_id INT,start_battery_level INT,end_battery_level INT,
		start_ideal_range_km NUMERIC,end_ideal_range_km NUMERIC,start_rated_range_km NUMERIC,
		end_rated_range_km NUMERIC,outside_temp_avg NUMERIC);
	INSERT INTO charging_processes(id,car_id,position_id,cost,charge_energy_used,geofence_id) VALUES
	(1,1,1,NULL,6.45,1),(2,1,2,NULL,NULL,NULL),(3,1,2,0,12,NULL),(4,1,2,3.5,7,NULL),
	(5,2,3,NULL,4,NULL),(6,2,4,NULL,NULL,NULL),(7,2,NULL,NULL,7,NULL),(8,2,1,NULL,9,NULL);
	UPDATE charging_processes SET end_date=NULL WHERE id=8;
	`)
	if err != nil {
		t.Fatal(err)
	}
	r := NewChargeRepository(db)
	load := func(id int64) *model.ChargePricing {
		t.Helper()
		data, err := r.GetPricing(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	save := func(id int64, change model.PricingChange) *model.ChargePricing {
		t.Helper()
		change.Revision = load(id).Revision
		data, err := r.SavePricing(ctx, id, change)
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	check := func(id int64, place string, cost *float64, source string) {
		t.Helper()
		d, err := r.GetDetail(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		if d.Location != place || d.CostSource != source || (cost == nil) != (d.Cost == nil) || cost != nil && *d.Cost != *cost {
			t.Fatalf("unexpected result for %d: %+v", id, d)
		}
	}
	before := load(2)
	check(1, "TeslaMate", nil, "")
	if src, err := chargeSource(ctx, db); err != nil || src != rawCharges {
		t.Fatalf("unexpected mutation on read: %v", err)
	}
	f := &model.ChargeFenceInput{Name: " 家 ", Radius: 100, PricePerKWh: chargeAmount(.7)}
	if _, err := r.SavePricing(ctx, 7, model.PricingChange{Revision: load(7).Revision, Fence: f}); !errors.Is(err, ErrInvalidPricing) {
		t.Fatal(err)
	}
	if src, err := chargeSource(ctx, db); err != nil || src != rawCharges {
		t.Fatalf("invalid save created tables: %v", err)
	}
	updated := save(1, model.PricingChange{Fence: f})
	if updated.Fence == nil || updated.Fence.Name != "家" || updated.SourceLocation != "TeslaMate" {
		t.Fatal(updated)
	}
	check(1, "家", chargeAmount(4.52), "fence")
	check(2, "家", chargeAmount(3.57), "fence")
	check(3, "家", chargeAmount(0), "")
	check(4, "家", chargeAmount(3.5), "")
	check(5, "Station", nil, "")
	check(8, "家", nil, "")
	if _, err := r.SavePricing(ctx, 8, model.PricingChange{Revision: load(8).Revision, SessionCost: chargeAmount(8)}); !errors.Is(err, ErrInvalidPricing) {
		t.Fatal(err)
	}
	if _, err := r.SavePricing(ctx, 2, model.PricingChange{Revision: before.Revision, Fence: f}); !errors.Is(err, ErrPricingChanged) {
		t.Fatal(err)
	}
	details := load(2)
	if details.Fence == nil || math.Abs(details.Fence.DistanceMeters-55.6) > .25 {
		t.Fatalf("distance %+v", details.Fence)
	}
	if _, err := r.SavePricing(ctx, 2, model.PricingChange{Revision: details.Revision, Fence: &model.ChargeFenceInput{Name: "too small", Radius: 20}}); !errors.Is(err, ErrInvalidPricing) {
		t.Fatal(err)
	}
	list, err := r.GetList(ctx, 1, 1, 15, nil, nil)
	if err != nil || len(list.Items) != 4 {
		t.Fatalf("bad list: %+v, %v", list, err)
	}
	for _, v := range list.Items {
		if v.Cost == nil || v.Location != "家" {
			t.Fatal(v)
		}
	}
	summary, err := r.GetStatsSummary(ctx, 1, nil, nil)
	if err != nil || summary.TotalCost != 11.59 || len(summary.DailyStats) != 1 || summary.DailyStats[0].Cost != 11.59 ||
		summary.DailyStats[0].PricedCount != 4 || summary.DailyStats[0].Date != "2026-01-03" ||
		len(summary.LocationStats) != 1 || summary.LocationStats[0].Count != 4 || summary.LocationStats[0].Location != "家" {
		t.Fatalf("summary: %+v, %v", summary, err)
	}
	save(4, model.PricingChange{SessionCost: chargeAmount(0)})
	check(4, "家", chargeAmount(0), "session")
	save(4, model.PricingChange{ClearSessionCost: true})
	check(4, "家", chargeAmount(3.5), "")
	save(7, model.PricingChange{SessionCost: chargeAmount(12.34)})
	check(7, "Station", chargeAmount(12.34), "session")
	if load(6).Latitude != nil || load(7).Longitude != nil {
		t.Fatal("invalid/missing GPS accepted")
	}
	save(5, model.PricingChange{Fence: &model.ChargeFenceInput{Name: "Work", Radius: 200, PricePerKWh: chargeAmount(1)}})
	check(2, "家", chargeAmount(3.57), "fence")
	check(5, "Work", chargeAmount(4), "fence")
	save(1, model.PricingChange{RemoveFence: true})
	check(1, "Work", chargeAmount(6.45), "fence")
	save(5, model.PricingChange{RemoveFence: true})
	check(1, "TeslaMate", nil, "")
	check(4, "Station", chargeAmount(3.5), "")
	if _, err := r.GetPricing(ctx, 999); !errors.Is(err, sql.ErrNoRows) {
		t.Fatal(err)
	}
	var changed bool
	if err := db.Get(&changed, `SELECT EXISTS(SELECT 1 FROM charging_processes WHERE id=1 AND (cost IS NOT NULL OR geofence_id!=1))
		OR (SELECT name FROM geofences WHERE id=1)!='TeslaMate'`); err != nil || changed {
		t.Fatalf("source changed %v", err)
	}
}
