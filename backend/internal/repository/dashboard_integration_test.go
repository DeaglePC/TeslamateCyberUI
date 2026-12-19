package repository

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jmoiron/sqlx"
)

// Set CYBERUI_TEST_PG_DSN to a disposable PostgreSQL instance. Unqualified
// table names resolve exclusively to this connection's temporary schema.
func TestDashboardPostgres(t *testing.T) {
	dsn := os.Getenv("CYBERUI_TEST_PG_DSN")
	if dsn == "" {
		t.Skip("requires an isolated PostgreSQL test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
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
    CREATE TEMP TABLE ui_settings(key text PRIMARY KEY, value text NOT NULL);
    INSERT INTO ui_settings VALUES ('theme','dark'), ('backgroundImage',repeat('x',1000000)),
      ('backgroundOriginalImage',repeat('y',3000000)), ('backgroundImageHash','hash');
    CREATE TEMP TABLE cars (id int, eid bigint, vid bigint, vin text, model text, efficiency float, inserted_at timestamp, updated_at timestamp, name text, trim_badging text, exterior_color text, spoiler_type text, wheel_type text, display_priority int, marketing_name text);
    INSERT INTO cars VALUES(1,1,1,NULL,'3',.13,now(),now(),'Dashboard','RWD',NULL,NULL,NULL,1,'SR+');
    CREATE TEMP TABLE settings(id int, preferred_range text,unit_of_length text);
    INSERT INTO settings VALUES(1,'ideal','km');
    CREATE TEMP TABLE states(car_id int,state text,start_date timestamp);
    CREATE TEMP TABLE updates(car_id int,version text,start_date timestamp);
    CREATE TEMP TABLE geofences(id int,latitude float,longitude float,radius float,name text);
    INSERT INTO geofences VALUES(1,31.23,121.5,120,'Garage');
    CREATE TEMP TABLE addresses(id int,display_name text);
    CREATE TEMP TABLE positions(id int,car_id int,date timestamp,battery_level int,ideal_battery_range_km float,
      latitude float,longitude float,odometer float,est_battery_range_km float,rated_battery_range_km float,
      usable_battery_level int,inside_temp float,outside_temp float,is_climate_on bool);
    INSERT INTO positions VALUES(1,1,'2026-01-01 13:00',36,180,31.23,121.5,8681,173,198,35,22,28,false);
    CREATE TEMP TABLE charging_processes(id int,car_id int,start_date timestamp,duration_min int,
      charge_energy_added float,cost float,address_id int,geofence_id int,position_id int);
    INSERT INTO charging_processes VALUES (1,1,'2026-01-01 17:00',20,5.5,null,null,1,1),
      (2,1,'2026-01-01 19:00',10,4.2,0,null,1,1);
    CREATE TEMP TABLE charges(charging_process_id int,date timestamp,battery_level int,ideal_battery_range_km float,
      rated_battery_range_km float);
    INSERT INTO charges VALUES(1,'2026-01-01 17:15',47,235),(2,'2026-01-01 19:09',53,265);
    CREATE TEMP TABLE drives(car_id int,start_date timestamp,end_date timestamp,duration_min int,distance float,
      start_ideal_range_km float,end_ideal_range_km float,speed_max int);
    INSERT INTO drives VALUES(1,'2026-01-01 15:00','2026-01-01 15:25',25,16,280,260,99),
      (1,'2026-01-01 16:10','2026-01-01 16:55',45,34,250,214,108),
      (1,'2026-01-01 21:00',null,15,9,200,null,66);
    `)
	if err != nil {
		t.Fatal(err)
	}
	settings := NewUISettingRepository(db)
	prefs, err := settings.GetAll("backgroundImage", "backgroundOriginalImage", "backgroundImageHash")
	if err != nil || len(prefs) != 1 || prefs[0].Key != "theme" || prefs[0].Value != "dark" {
		t.Fatalf("unexpected startup preferences: %d records, %v", len(prefs), err)
	}
	original, err := settings.Get("backgroundOriginalImage")
	if err != nil || len(original.Value) != 3000000 {
		t.Fatalf("original wallpaper unavailable: %v", err)
	}
	status, err := NewCarRepository(db).GetStatus(ctx, 1)
	if err != nil {
		t.Fatal(err)
	}
	if !status.HasBattery || status.BatteryLevel != 53 || status.IdealRange != 265 ||
		status.Geofence == nil || *status.Geofence != "Garage" || status.BatteryTime == nil {
		t.Fatalf("unexpected status: %+v", status)
	}
	start := time.Date(2026, 1, 1, 16, 0, 0, 0, time.UTC)
	end := start.Add(24*time.Hour - time.Second)
	drives, err := NewDriveRepository(db).GetStatsSummary(ctx, 1, &start, &end)
	if err != nil {
		t.Fatal(err)
	}
	if len(drives.DailyStats) != 1 || drives.TotalDistance != 34 || drives.DailyStats[0].Date != "2026-01-02" ||
		drives.DailyStats[0].Duration != 45 || drives.DailyStats[0].Efficiency == nil {
		t.Fatalf("unexpected drives: %+v", drives)
	}
	charges, err := NewChargeRepository(db).GetStatsSummary(ctx, 1, &start, &end)
	if err != nil {
		t.Fatal(err)
	}
	if len(charges.DailyStats) != 1 || charges.TotalCount != 2 || charges.DailyStats[0].Date != "2026-01-02" ||
		charges.DailyStats[0].PricedCount != 1 || charges.DailyStats[0].Duration != 30 {
		t.Fatalf("unexpected charges: %+v", charges)
	}
	size, err := NewStatsRepository(db).GetDatabaseSize(ctx)
	if err != nil || size <= 0 {
		t.Fatalf("size=%d, err=%v", size, err)
	}
}
