package repository

import (
	"context"
	"database/sql"
	"sync"

	"teslamate-cyberui/internal/logger"
	"teslamate-cyberui/internal/model"

	"github.com/jmoiron/sqlx"
)

// CarRepository 车辆数据仓储接口
type CarRepository interface {
	GetAll(ctx context.Context) ([]model.Car, error)
	GetByID(ctx context.Context, id int16) (*model.Car, error)
	GetStatus(ctx context.Context, carID int16) (*model.CarStatus, error)
}

type carRepository struct {
	db *sqlx.DB
}

// NewCarRepository 创建车辆仓储
func NewCarRepository(db *sqlx.DB) CarRepository {
	return &carRepository{db: db}
}

// GetAll 获取所有车辆
func (r *carRepository) GetAll(ctx context.Context) ([]model.Car, error) {
	query := `
		SELECT 
			id, eid, vid, vin, model, efficiency, inserted_at, updated_at,
			name, trim_badging, exterior_color, spoiler_type, wheel_type,
			display_priority, marketing_name
		FROM cars 
		ORDER BY display_priority ASC, id ASC
	`
	var cars []model.Car
	if err := r.db.SelectContext(ctx, &cars, query); err != nil {
		logger.Errorf("Failed to get all cars: %v", err)
		return nil, err
	}
	return cars, nil
}

// GetByID 根据ID获取车辆
func (r *carRepository) GetByID(ctx context.Context, id int16) (*model.Car, error) {
	query := `
		SELECT 
			id, eid, vid, vin, model, efficiency, inserted_at, updated_at,
			name, trim_badging, exterior_color, spoiler_type, wheel_type,
			display_priority, marketing_name
		FROM cars 
		WHERE id = $1
	`
	var car model.Car
	if err := r.db.GetContext(ctx, &car, query, id); err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		logger.Errorf("Failed to get car by id %d: %v", id, err)
		return nil, err
	}
	return &car, nil
}

// GetStatus 获取车辆实时状态
func (r *carRepository) GetStatus(ctx context.Context, carID int16) (*model.CarStatus, error) {
	// 获取车辆基本信息
	car, err := r.GetByID(ctx, carID)
	if err != nil {
		return nil, err
	}
	if car == nil {
		return nil, nil
	}

	status := &model.CarStatus{
		CarID: carID,
	}

	if car.Name.Valid {
		status.Name = car.Name.String
	}
	if car.Model.Valid {
		status.Model = car.Model.String
	}
	if car.TrimBadging.Valid {
		status.Model = status.Model + " " + car.TrimBadging.String
	}

	type positionSnapshot struct {
		ID                  int64           `db:"id"`
		Date                sql.NullTime    `db:"date"`
		Latitude            sql.NullFloat64 `db:"latitude"`
		Longitude           sql.NullFloat64 `db:"longitude"`
		Odometer            sql.NullFloat64 `db:"odometer"`
		BatteryLevel        sql.NullInt64   `db:"battery_level"`
		IdealBatteryRangeKm sql.NullFloat64 `db:"ideal_battery_range_km"`
		EstBatteryRangeKm   sql.NullFloat64 `db:"est_battery_range_km"`
		RatedBatteryRangeKm sql.NullFloat64 `db:"rated_battery_range_km"`
		UsableBatteryLevel  sql.NullInt64   `db:"usable_battery_level"`
		InsideTemp          sql.NullFloat64 `db:"inside_temp"`
		OutsideTemp         sql.NullFloat64 `db:"outside_temp"`
		IsClimateOn         sql.NullBool    `db:"is_climate_on"`
	}

	type batterySample struct {
		Date         sql.NullTime
		BatteryLevel sql.NullInt64
		IdealRangeKm sql.NullFloat64
		RatedRangeKm sql.NullFloat64
	}

	var (
		wg             sync.WaitGroup
		preferredRange = "ideal"
		unitOfLength   = "km"
		stateVal       struct {
			State     string       `db:"state"`
			StartDate sql.NullTime `db:"start_date"`
		}
		hasState     bool
		latestPos    positionSnapshot
		hasPos       bool
		posBatt      batterySample
		hasPosBatt   bool
		chargeBatt   batterySample
		hasCharge    bool
		chargeErr    error
		geofenceName sql.NullString
		version      sql.NullString
	)

	// 1. Settings (preferred_range, unit_of_length)
	wg.Add(1)
	go func() {
		defer wg.Done()
		var s struct {
			PreferredRange string `db:"preferred_range"`
			UnitOfLength   string `db:"unit_of_length"`
		}
		if err := r.db.GetContext(ctx, &s, `SELECT preferred_range, unit_of_length FROM settings ORDER BY id DESC LIMIT 1`); err == nil {
			if s.PreferredRange != "" {
				preferredRange = s.PreferredRange
			}
			if s.UnitOfLength != "" {
				unitOfLength = s.UnitOfLength
			}
		}
	}()

	// 2. Latest state: hit TeslaMate's unique partial index (end_date IS NULL) first
	wg.Add(1)
	go func() {
		defer wg.Done()
		err := r.db.GetContext(ctx, &stateVal, `
			SELECT state, start_date FROM states
			WHERE car_id = $1 AND end_date IS NULL
			LIMIT 1
		`, carID)
		if err == sql.ErrNoRows {
			err = r.db.GetContext(ctx, &stateVal, `
				SELECT state, start_date FROM states
				WHERE car_id = $1
				ORDER BY start_date DESC
				LIMIT 1
			`, carID)
		}
		if err == nil {
			hasState = true
		}
	}()

	// 3. Latest position + battery sample + geofence using TeslaMate's indexed path:
	// positions_car_id_date__ideal_battery_range_km_IS_NOT_NULL_index avoids a
	// multi-million-row sequential scan; a tiny PK tail check preserves exactness
	// if the newest row happened to have ideal_battery_range_km IS NULL.
	wg.Add(1)
	go func() {
		defer wg.Done()
		const cols = `
			id, date, latitude, longitude, odometer, battery_level,
			ideal_battery_range_km, est_battery_range_km, rated_battery_range_km,
			usable_battery_level, inside_temp, outside_temp, is_climate_on
		`
		var anchor positionSnapshot
		err := r.db.GetContext(ctx, &anchor, `
			SELECT `+cols+`
			FROM positions
			WHERE car_id = $1 AND ideal_battery_range_km IS NOT NULL
			ORDER BY date DESC
			LIMIT 1
		`, carID)
		if err == nil {
			latestPos = anchor
			hasPos = true
			if anchor.BatteryLevel.Valid && anchor.Date.Valid {
				posBatt = batterySample{
					Date:         anchor.Date,
					BatteryLevel: anchor.BatteryLevel,
					IdealRangeKm: anchor.IdealBatteryRangeKm,
					RatedRangeKm: anchor.RatedBatteryRangeKm,
				}
				hasPosBatt = true
			}
			// Check tail rows inserted after anchor via primary key index (0.01ms)
			var newer positionSnapshot
			if err := r.db.GetContext(ctx, &newer, `
				SELECT `+cols+`
				FROM positions
				WHERE car_id = $1 AND id > $2
				ORDER BY date DESC
				LIMIT 1
			`, carID, anchor.ID); err == nil && (!anchor.Date.Valid || (newer.Date.Valid && !newer.Date.Time.Before(anchor.Date.Time))) {
				latestPos = newer
				if newer.BatteryLevel.Valid && newer.Date.Valid {
					posBatt = batterySample{
						Date:         newer.Date,
						BatteryLevel: newer.BatteryLevel,
						IdealRangeKm: newer.IdealBatteryRangeKm,
						RatedRangeKm: newer.RatedBatteryRangeKm,
					}
					hasPosBatt = true
				}
			}
			// If anchor lacked battery_level (extremely rare), look up latest battery_level via index
			if !hasPosBatt {
				var b positionSnapshot
				if err := r.db.GetContext(ctx, &b, `
					SELECT id, date, battery_level, ideal_battery_range_km, rated_battery_range_km
					FROM positions
					WHERE car_id = $1 AND ideal_battery_range_km IS NOT NULL AND battery_level IS NOT NULL
					ORDER BY date DESC
					LIMIT 1
				`, carID); err == nil && b.Date.Valid && b.BatteryLevel.Valid {
					posBatt = batterySample{
						Date:         b.Date,
						BatteryLevel: b.BatteryLevel,
						IdealRangeKm: b.IdealBatteryRangeKm,
						RatedRangeKm: b.RatedBatteryRangeKm,
					}
					hasPosBatt = true
				}
			}
		} else if err == sql.ErrNoRows {
			// Fallback for databases where ideal_battery_range_km was never populated
			if err := r.db.GetContext(ctx, &latestPos, `
				SELECT `+cols+`
				FROM positions
				WHERE car_id = $1
				ORDER BY date DESC
				LIMIT 1
			`, carID); err == nil {
				hasPos = true
				if latestPos.BatteryLevel.Valid && latestPos.Date.Valid {
					posBatt = batterySample{
						Date:         latestPos.Date,
						BatteryLevel: latestPos.BatteryLevel,
						IdealRangeKm: latestPos.IdealBatteryRangeKm,
						RatedRangeKm: latestPos.RatedBatteryRangeKm,
					}
					hasPosBatt = true
				}
			}
		}

		// Haversine geofence lookup on the single latest coordinate
		if hasPos && latestPos.Latitude.Valid && latestPos.Longitude.Valid {
			_ = r.db.GetContext(ctx, &geofenceName, `
				SELECT g.name
				FROM geofences g
				WHERE POWER(SIN(RADIANS((g.latitude - $1) / 2)), 2) +
				      COS(RADIANS($1)) * COS(RADIANS(g.latitude)) *
				      POWER(SIN(RADIANS((g.longitude - $2) / 2)), 2)
				      <= POWER(SIN(g.radius::float8 / 12742000), 2)
				ORDER BY g.radius ASC
				LIMIT 1
			`, latestPos.Latitude.Float64, latestPos.Longitude.Float64)
		}
	}()

	// 4. Latest charge battery reading (uses charges_date_index backward scan)
	wg.Add(1)
	go func() {
		defer wg.Done()
		err := r.db.QueryRowxContext(ctx, `
			SELECT c.date, c.battery_level, c.ideal_battery_range_km, c.rated_battery_range_km
			FROM charges c
			JOIN charging_processes p ON p.id = c.charging_process_id
			WHERE p.car_id = $1 AND c.battery_level IS NOT NULL
			ORDER BY c.date DESC
			LIMIT 1
		`, carID).Scan(&chargeBatt.Date, &chargeBatt.BatteryLevel, &chargeBatt.IdealRangeKm, &chargeBatt.RatedRangeKm)
		if err == nil {
			hasCharge = true
		} else if err != sql.ErrNoRows {
			chargeErr = err
		}
	}()

	// 5. Latest software version
	wg.Add(1)
	go func() {
		defer wg.Done()
		_ = r.db.GetContext(ctx, &version, `
			SELECT version FROM updates
			WHERE car_id = $1
			ORDER BY start_date DESC
			LIMIT 1
		`, carID)
	}()

	wg.Wait()

	if chargeErr != nil {
		return nil, chargeErr
	}

	if hasState {
		status.State = stateVal.State
		if stateVal.StartDate.Valid {
			status.Since = &stateVal.StartDate.Time
		}
	}

	// Pick the fresher battery sample across positions and charges
	status.RangeUnit = unitOfLength
	var chosen *batterySample
	if hasPosBatt && hasCharge {
		if chargeBatt.Date.Time.After(posBatt.Date.Time) {
			chosen = &chargeBatt
		} else {
			chosen = &posBatt
		}
	} else if hasPosBatt {
		chosen = &posBatt
	} else if hasCharge {
		chosen = &chargeBatt
	}

	if chosen != nil && chosen.BatteryLevel.Valid {
		status.HasBattery = true
		if chosen.Date.Valid {
			t := chosen.Date.Time
			status.BatteryTime = &t
		}
		status.BatteryLevel = int(chosen.BatteryLevel.Int64)
		rangeKm := chosen.IdealRangeKm
		if preferredRange == "rated" {
			rangeKm = chosen.RatedRangeKm
		}
		status.HasRange = rangeKm.Valid
		if rangeKm.Valid {
			status.IdealRange = rangeKm.Float64
			if unitOfLength == "mi" {
				status.IdealRange *= 0.621371
			}
		}
	}

	if hasPos {
		if latestPos.Latitude.Valid {
			v := latestPos.Latitude.Float64
			status.Latitude = &v
		}
		if latestPos.Longitude.Valid {
			v := latestPos.Longitude.Float64
			status.Longitude = &v
		}
		if latestPos.Odometer.Valid {
			status.Odometer = latestPos.Odometer.Float64
		}
		if latestPos.RatedBatteryRangeKm.Valid {
			status.RatedRange = latestPos.RatedBatteryRangeKm.Float64
		}
		if latestPos.UsableBatteryLevel.Valid {
			status.UsableBatteryLevel = int(latestPos.UsableBatteryLevel.Int64)
		}
		if latestPos.InsideTemp.Valid {
			v := latestPos.InsideTemp.Float64
			status.InsideTemp = &v
		}
		if latestPos.OutsideTemp.Valid {
			v := latestPos.OutsideTemp.Float64
			status.OutsideTemp = &v
		}
		if latestPos.IsClimateOn.Valid {
			status.IsClimateOn = latestPos.IsClimateOn.Bool
		}
		if geofenceName.Valid {
			v := geofenceName.String
			status.Geofence = &v
		}
	}

	if version.Valid {
		status.SoftwareVersion = version.String
	}

	status.Healthy = true

	return status, nil
}
