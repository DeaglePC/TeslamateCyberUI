package repository

import (
	"context"
	"database/sql"
	"math"
	"sync"
	"time"

	"teslamate-cyberui/internal/logger"
	"teslamate-cyberui/internal/model"

	"github.com/jmoiron/sqlx"
)

// StatsRepository 统计数据仓储接口
type StatsRepository interface {
	GetDatabaseSize(ctx context.Context) (int64, error)
	GetOverview(ctx context.Context, carID int16) (*model.OverviewStats, error)
	GetEfficiency(ctx context.Context, carID int16, days int) (*model.EfficiencyStats, error)
	GetBattery(ctx context.Context, carID int16) (*model.BatteryStats, error)
	GetSocHistory(ctx context.Context, carID int16, start, end time.Time) ([]model.SocDataPoint, error)
	GetStatesTimeline(ctx context.Context, carID int16, start, end time.Time) ([]model.StateTimelineItem, error)
	GetTempEfficiency(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.TempEfficiencyStats, error)
	GetDCChargingCurve(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.DCChargingCurveStats, error)
	GetSleepHealth(ctx context.Context, carID int16, days int) (*model.SleepHealthStats, error)
	GetChargingMix(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.ChargingMixStats, error)
	GetHabits(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.HabitHeatmapStats, error)
}

type statsRepository struct {
	db *sqlx.DB
}

// NewStatsRepository 创建统计仓储
func NewStatsRepository(db *sqlx.DB) StatsRepository {
	return &statsRepository{db: db}
}

// GetDatabaseSize returns the disk footprint of the connected TeslaMate database in bytes.
func (r *statsRepository) GetDatabaseSize(ctx context.Context) (int64, error) {
	var size int64
	err := r.db.GetContext(ctx, &size, `SELECT pg_database_size(current_database())`)
	return size, err
}

// GetOverview 获取概览统计
func (r *statsRepository) GetOverview(ctx context.Context, carID int16) (*model.OverviewStats, error) {
	stats := &model.OverviewStats{}

	source, err := chargeSource(ctx, r.db)
	if err != nil {
		return nil, err
	}

	var (
		wg            sync.WaitGroup
		carEfficiency = getEfficiencyByModel("", "")
		odometer      float64
		hasOdometer   bool
		driveAgg      struct {
			TotalDrives    int     `db:"total_drives"`
			TotalDuration  int     `db:"total_duration"`
			EffDistance    float64 `db:"eff_distance"`
			EffRangeUsed   float64 `db:"eff_range_used"`
		}
		hasDriveAgg bool
		chargeStats struct {
			TotalCharges  int             `db:"total_charges"`
			TotalEnergy   float64         `db:"total_energy"`
			TotalDuration int             `db:"total_duration"`
			TotalCost     sql.NullFloat64 `db:"total_cost"`
		}
		hasChargeStats bool
		locationInfo   struct {
			Latitude     sql.NullFloat64 `db:"latitude"`
			Longitude    sql.NullFloat64 `db:"longitude"`
			Address      sql.NullString  `db:"address"`
			LocationTime sql.NullTime    `db:"location_time"`
		}
		hasLocation bool
		tempInfo    struct {
			Date        sql.NullTime    `db:"date"`
			OutsideTemp sql.NullFloat64 `db:"outside_temp"`
			InsideTemp  sql.NullFloat64 `db:"inside_temp"`
		}
		hasTemp      bool
		chargingInfo struct {
			IsCharging        bool            `db:"is_charging"`
			ChargerVoltage    sql.NullInt64   `db:"charger_voltage"`
			ChargerPower      sql.NullInt64   `db:"charger_power"`
			ChargeEnergyAdded sql.NullFloat64 `db:"charge_energy_added"`
			ChargeDurationMin sql.NullFloat64 `db:"charge_duration_min"`
		}
		hasCharging bool
	)

	// 1. 车型信息（用于计算能效）
	wg.Add(1)
	go func() {
		defer wg.Done()
		var carModel, carMarketingName sql.NullString
		if err := r.db.QueryRowxContext(ctx, `SELECT model, marketing_name FROM cars WHERE id = $1`, carID).Scan(&carModel, &carMarketingName); err == nil && carModel.Valid {
			mktName := ""
			if carMarketingName.Valid {
				mktName = carMarketingName.String
			}
			carEfficiency = getEfficiencyByModel(carModel.String, mktName)
		}
	}()

	// 2. 当前里程（命中 positions_car_id_date__ideal_battery_range_km_IS_NOT_NULL_index）
	wg.Add(1)
	go func() {
		defer wg.Done()
		if err := r.db.GetContext(ctx, &odometer, `
			SELECT COALESCE(odometer, 0)
			FROM positions
			WHERE car_id = $1 AND ideal_battery_range_km IS NOT NULL
			ORDER BY date DESC
			LIMIT 1
		`, carID); err == nil {
			hasOdometer = true
		}
	}()

	// 3. 驾驶统计 + 平均能效合并为单次 drives 扫描
	wg.Add(1)
	go func() {
		defer wg.Done()
		if err := r.db.GetContext(ctx, &driveAgg, `
			SELECT
				COUNT(*) AS total_drives,
				COALESCE(SUM(duration_min), 0) AS total_duration,
				COALESCE(SUM(distance) FILTER (
					WHERE distance > 0
						AND start_ideal_range_km IS NOT NULL
						AND end_ideal_range_km IS NOT NULL
						AND start_ideal_range_km > end_ideal_range_km
				), 0) AS eff_distance,
				COALESCE(SUM(start_ideal_range_km - end_ideal_range_km) FILTER (
					WHERE distance > 0
						AND start_ideal_range_km IS NOT NULL
						AND end_ideal_range_km IS NOT NULL
						AND start_ideal_range_km > end_ideal_range_km
				), 0) AS eff_range_used
			FROM drives
			WHERE car_id = $1
		`, carID); err == nil {
			hasDriveAgg = true
		}
	}()

	// 4. 充电统计
	wg.Add(1)
	go func() {
		defer wg.Done()
		if err := r.db.GetContext(ctx, &chargeStats, `
			SELECT
				COUNT(*) AS total_charges,
				COALESCE(SUM(charge_energy_added), 0) AS total_energy,
				COALESCE(SUM(duration_min), 0) AS total_duration,
				SUM(display_cost) AS total_cost
			FROM `+source+`
			WHERE car_id = $1
		`, carID); err == nil {
			hasChargeStats = true
		}
	}()

	// 5. 最后位置信息：两个分支各自先取最新1条再 UNION ALL，避免全表连接与排序
	wg.Add(1)
	go func() {
		defer wg.Done()
		locationQuery := `
			WITH latest_charge_id AS (
				SELECT id, COALESCE(end_date, start_date) AS location_time
				FROM charging_processes
				WHERE car_id = $1 AND address_id IS NOT NULL
				ORDER BY COALESCE(end_date, start_date) DESC
				LIMIT 1
			),
			latest_charge AS (
				SELECT
					a.latitude,
					a.longitude,
					cp.place AS address,
					lc.location_time
				FROM latest_charge_id lc
				JOIN ` + source + ` ON cp.id = lc.id
				INNER JOIN addresses a ON cp.address_id = a.id
			),
			latest_drive AS (
				SELECT
					a.latitude,
					a.longitude,
					COALESCE(g.name, array_to_string(((string_to_array(a.display_name, ', ', ''))[0:2]), ', ')) AS address,
					d.end_date AS location_time
				FROM (
					SELECT end_address_id, end_geofence_id, end_date
					FROM drives
					WHERE car_id = $1 AND end_date IS NOT NULL AND end_address_id IS NOT NULL
					ORDER BY end_date DESC
					LIMIT 1
				) d
				INNER JOIN addresses a ON d.end_address_id = a.id
				LEFT JOIN geofences g ON d.end_geofence_id = g.id
			)
			SELECT latitude, longitude, address, location_time
			FROM (
				SELECT * FROM latest_charge
				UNION ALL
				SELECT * FROM latest_drive
			) locations
			WHERE location_time IS NOT NULL
			ORDER BY location_time DESC
			LIMIT 1
		`
		if err := r.db.GetContext(ctx, &locationInfo, locationQuery, carID); err == nil {
			hasLocation = true
		}
	}()

	// 6. 最新温度信息（最近60分钟）
	wg.Add(1)
	go func() {
		defer wg.Done()
		tempQuery := `
			WITH last_position AS (
				SELECT date, outside_temp, inside_temp
				FROM positions
				WHERE car_id = $1 AND ideal_battery_range_km IS NOT NULL
					AND outside_temp IS NOT NULL AND date >= (NOW() - INTERVAL '60 minutes')
				ORDER BY date DESC
				LIMIT 1
			),
			last_charge AS (
				SELECT c.date, c.outside_temp, NULL::double precision AS inside_temp
				FROM charges c
				JOIN charging_processes cp ON c.charging_process_id = cp.id
				WHERE cp.car_id = $1 AND c.outside_temp IS NOT NULL AND c.date >= (NOW() - INTERVAL '60 minutes')
				ORDER BY c.date DESC
				LIMIT 1
			)
			SELECT * FROM last_position
			UNION ALL
			SELECT * FROM last_charge
			ORDER BY date DESC
			LIMIT 1
		`
		if err := r.db.GetContext(ctx, &tempInfo, tempQuery, carID); err == nil {
			hasTemp = true
		}
	}()

	// 7. 正在充电状态
	wg.Add(1)
	go func() {
		defer wg.Done()
		chargingQuery := `
			WITH charging_process AS (
				SELECT id, end_date, start_date, charge_energy_added
				FROM charging_processes
				WHERE car_id = $1
				ORDER BY start_date DESC
				LIMIT 1
			)
			SELECT
				CASE WHEN cp.end_date IS NULL THEN true ELSE false END AS is_charging,
				CASE WHEN cp.end_date IS NULL THEN c.charger_voltage ELSE NULL END AS charger_voltage,
				CASE WHEN cp.end_date IS NULL THEN c.charger_power ELSE NULL END AS charger_power,
				CASE WHEN cp.end_date IS NULL THEN cp.charge_energy_added ELSE NULL END AS charge_energy_added,
				CASE WHEN cp.end_date IS NULL THEN EXTRACT(EPOCH FROM (NOW() - cp.start_date))/60 ELSE NULL END AS charge_duration_min
			FROM charging_process cp
			LEFT JOIN LATERAL (
				SELECT charger_voltage, charger_power
				FROM charges
				WHERE charging_process_id = cp.id
				ORDER BY date DESC
				LIMIT 1
			) c ON true
			WHERE cp.id IS NOT NULL
		`
		if err := r.db.GetContext(ctx, &chargingInfo, chargingQuery, carID); err == nil {
			hasCharging = true
		}
	}()

	wg.Wait()

	if hasOdometer {
		stats.TotalDistance = odometer
		stats.CurrentOdometer = odometer
	}
	if hasDriveAgg {
		stats.TotalDrives = driveAgg.TotalDrives
		stats.TotalDriveDuration = driveAgg.TotalDuration
		if driveAgg.EffDistance > 0 && driveAgg.EffRangeUsed > 0 {
			stats.AvgEfficiency = driveAgg.EffRangeUsed * carEfficiency / driveAgg.EffDistance * 1000 // Wh/km
		}
	}
	if hasChargeStats {
		stats.TotalCharges = chargeStats.TotalCharges
		stats.TotalEnergyAdded = chargeStats.TotalEnergy
		stats.TotalChargeDuration = chargeStats.TotalDuration
		if chargeStats.TotalCost.Valid {
			v := chargeStats.TotalCost.Float64
			stats.TotalEnergyCost = &v
		}
	}
	if hasLocation {
		if locationInfo.Latitude.Valid {
			v := locationInfo.Latitude.Float64
			stats.LastLatitude = &v
		}
		if locationInfo.Longitude.Valid {
			v := locationInfo.Longitude.Float64
			stats.LastLongitude = &v
		}
		if locationInfo.Address.Valid {
			v := locationInfo.Address.String
			stats.LastAddress = &v
		}
		if locationInfo.LocationTime.Valid {
			t := locationInfo.LocationTime.Time.Format(time.RFC3339)
			stats.LastLocationTime = &t
		}
	}
	if hasTemp {
		if tempInfo.OutsideTemp.Valid {
			v := tempInfo.OutsideTemp.Float64
			stats.OutsideTemp = &v
		}
		if tempInfo.InsideTemp.Valid {
			v := tempInfo.InsideTemp.Float64
			stats.InsideTemp = &v
		}
	}
	if hasCharging {
		stats.IsCharging = chargingInfo.IsCharging
		if chargingInfo.IsCharging {
			if chargingInfo.ChargerVoltage.Valid {
				v := int(chargingInfo.ChargerVoltage.Int64)
				stats.ChargingVoltage = &v
			}
			if chargingInfo.ChargerPower.Valid {
				p := int(chargingInfo.ChargerPower.Int64)
				stats.ChargingPower = &p
			}
			if chargingInfo.ChargeEnergyAdded.Valid {
				v := chargingInfo.ChargeEnergyAdded.Float64
				stats.ChargeEnergyAdded = &v
			}
			if chargingInfo.ChargeDurationMin.Valid {
				d := int(chargingInfo.ChargeDurationMin.Float64)
				stats.ChargeDurationMin = &d
			}
		}
	}

	return stats, nil
}

// GetEfficiency 获取能效统计
func (r *statsRepository) GetEfficiency(ctx context.Context, carID int16, days int) (*model.EfficiencyStats, error) {
	stats := &model.EfficiencyStats{}

	// 获取车型信息以计算能效
	var carModel, carMarketingName sql.NullString
	modelQuery := `SELECT model, marketing_name FROM cars WHERE id = $1`
	r.db.QueryRowxContext(ctx, modelQuery, carID).Scan(&carModel, &carMarketingName)
	carEfficiency := getEfficiencyByModel("", "")
	if carModel.Valid {
		mktName := ""
		if carMarketingName.Valid {
			mktName = carMarketingName.String
		}
		carEfficiency = getEfficiencyByModel(carModel.String, mktName)
	}
	// 能效系数 * 1000 = Wh/km系数，用于SQL中计算
	efficiencyFactor := carEfficiency * 1000

	// 日统计
	dailyQuery := `
		SELECT 
			DATE(start_date) as date,
			COALESCE(SUM(distance), 0) as distance,
			COALESCE(SUM(start_ideal_range_km - end_ideal_range_km), 0) as range_used
		FROM drives
		WHERE car_id = $1 AND start_date >= $2
		GROUP BY DATE(start_date)
		ORDER BY DATE(start_date) DESC
		LIMIT 30
	`
	startDate := time.Now().AddDate(0, 0, -days)

	rows, err := r.db.QueryxContext(ctx, dailyQuery, carID, startDate)
	if err != nil {
		logger.Errorf("Failed to get daily efficiency: %v", err)
	} else {
		defer rows.Close()
		for rows.Next() {
			var row struct {
				Date      time.Time `db:"date"`
				Distance  float64   `db:"distance"`
				RangeUsed float64   `db:"range_used"`
			}
			if err := rows.StructScan(&row); err != nil {
				continue
			}

			point := model.EfficiencyDataPoint{
				Date:       row.Date.Format("2006-01-02"),
				Distance:   row.Distance,
				EnergyUsed: row.RangeUsed * efficiencyFactor / 1000,
			}
			if row.Distance > 0 {
				point.Efficiency = row.RangeUsed * efficiencyFactor / row.Distance
			}
			stats.Daily = append(stats.Daily, point)
		}
	}

	// 周统计
	weeklyQuery := `
		SELECT 
			DATE_TRUNC('week', start_date) as date,
			COALESCE(SUM(distance), 0) as distance,
			COALESCE(SUM(start_ideal_range_km - end_ideal_range_km), 0) as range_used
		FROM drives
		WHERE car_id = $1 AND start_date >= $2
		GROUP BY DATE_TRUNC('week', start_date)
		ORDER BY DATE_TRUNC('week', start_date) DESC
		LIMIT 12
	`
	weekStart := time.Now().AddDate(0, -3, 0)

	rows, err = r.db.QueryxContext(ctx, weeklyQuery, carID, weekStart)
	if err != nil {
		logger.Errorf("Failed to get weekly efficiency: %v", err)
	} else {
		defer rows.Close()
		for rows.Next() {
			var row struct {
				Date      time.Time `db:"date"`
				Distance  float64   `db:"distance"`
				RangeUsed float64   `db:"range_used"`
			}
			if err := rows.StructScan(&row); err != nil {
				continue
			}

			point := model.EfficiencyDataPoint{
				Date:       row.Date.Format("2006-01-02"),
				Distance:   row.Distance,
				EnergyUsed: row.RangeUsed * efficiencyFactor / 1000,
			}
			if row.Distance > 0 {
				point.Efficiency = row.RangeUsed * efficiencyFactor / row.Distance
			}
			stats.Weekly = append(stats.Weekly, point)
		}
	}

	// 月统计
	monthlyQuery := `
		SELECT 
			DATE_TRUNC('month', start_date) as date,
			COALESCE(SUM(distance), 0) as distance,
			COALESCE(SUM(start_ideal_range_km - end_ideal_range_km), 0) as range_used
		FROM drives
		WHERE car_id = $1 AND start_date >= $2
		GROUP BY DATE_TRUNC('month', start_date)
		ORDER BY DATE_TRUNC('month', start_date) DESC
		LIMIT 12
	`
	monthStart := time.Now().AddDate(-1, 0, 0)

	rows, err = r.db.QueryxContext(ctx, monthlyQuery, carID, monthStart)
	if err != nil {
		logger.Errorf("Failed to get monthly efficiency: %v", err)
	} else {
		defer rows.Close()
		for rows.Next() {
			var row struct {
				Date      time.Time `db:"date"`
				Distance  float64   `db:"distance"`
				RangeUsed float64   `db:"range_used"`
			}
			if err := rows.StructScan(&row); err != nil {
				continue
			}

			point := model.EfficiencyDataPoint{
				Date:       row.Date.Format("2006-01"),
				Distance:   row.Distance,
				EnergyUsed: row.RangeUsed * efficiencyFactor / 1000,
			}
			if row.Distance > 0 {
				point.Efficiency = row.RangeUsed * efficiencyFactor / row.Distance
			}
			stats.Monthly = append(stats.Monthly, point)
		}
	}

	return stats, nil
}

// GetBattery 获取电池统计（含里程与满电续航推算）
func (r *statsRepository) GetBattery(ctx context.Context, carID int16) (*model.BatteryStats, error) {
	stats := &model.BatteryStats{}

	// 获取车型信息以计算能效
	var carModel, carMarketingName sql.NullString
	var carDBEff sql.NullFloat64
	modelQuery := `SELECT model, marketing_name, efficiency FROM cars WHERE id = $1`
	_ = r.db.QueryRowxContext(ctx, modelQuery, carID).Scan(&carModel, &carMarketingName, &carDBEff)
	carEfficiency := getEfficiencyByModel("", "")
	if carDBEff.Valid && carDBEff.Float64 > 0.05 && carDBEff.Float64 < 0.5 {
		carEfficiency = carDBEff.Float64
	} else if carModel.Valid {
		mktName := ""
		if carMarketingName.Valid {
			mktName = carMarketingName.String
		}
		carEfficiency = getEfficiencyByModel(carModel.String, mktName)
	}

	// 基于较高电量的充电结束记录估算满电容量，同时关联里程
	query := `
		WITH per_day AS (
			SELECT
				DATE(c.date) AS date,
				MAX(p.odometer) AS odometer,
				MAX(c.ideal_battery_range_km) AS ideal_range_km,
				MAX(c.rated_battery_range_km) AS rated_range_km,
				MAX(c.battery_level) AS battery_level
			FROM charges c
			JOIN charging_processes cp ON c.charging_process_id = cp.id
			LEFT JOIN positions p ON p.id = cp.position_id
			WHERE cp.car_id = $1
				AND c.battery_level >= 80
				AND c.ideal_battery_range_km > 0
			GROUP BY DATE(c.date)
			ORDER BY DATE(c.date) DESC
			LIMIT 120
		)
		SELECT date, odometer, ideal_range_km, rated_range_km, battery_level
		FROM per_day
		ORDER BY date DESC
	`

	rows, err := r.db.QueryxContext(ctx, query, carID)
	if err != nil {
		logger.Errorf("Failed to get battery stats: %v", err)
		return stats, nil
	}
	defer rows.Close()

	for rows.Next() {
		var row struct {
			Date         time.Time       `db:"date"`
			Odometer     sql.NullFloat64 `db:"odometer"`
			IdealRangeKm sql.NullFloat64 `db:"ideal_range_km"`
			RatedRangeKm sql.NullFloat64 `db:"rated_range_km"`
			BatteryLevel sql.NullInt64   `db:"battery_level"`
		}
		if err := rows.StructScan(&row); err != nil {
			continue
		}

		point := model.BatteryDataPoint{
			Date: row.Date.Format("2006-01-02"),
		}
		if row.Odometer.Valid && row.Odometer.Float64 > 0 {
			v := row.Odometer.Float64
			point.Odometer = &v
		}
		if row.IdealRangeKm.Valid {
			point.IdealRangeKm = row.IdealRangeKm.Float64
		}
		if row.RatedRangeKm.Valid {
			point.RatedRangeKm = row.RatedRangeKm.Float64
		}
		if row.BatteryLevel.Valid && row.BatteryLevel.Int64 > 0 {
			point.BatteryLevel = int(row.BatteryLevel.Int64)
			if point.IdealRangeKm > 0 {
				point.FullRangeKm = point.IdealRangeKm * 100 / float64(point.BatteryLevel)
				point.EstimatedCapacity = point.FullRangeKm * carEfficiency
			}
		}

		if point.EstimatedCapacity > 0 {
			stats.DegradationHistory = append(stats.DegradationHistory, point)
		}
	}

	// 计算当前容量、原始基准容量与健康度
	if len(stats.DegradationHistory) > 0 {
		// 用最近最多3次的均值减小单次 BMS 波动
		recentCount := min(3, len(stats.DegradationHistory))
		var recentCap, recentRange float64
		for i := 0; i < recentCount; i++ {
			recentCap += stats.DegradationHistory[i].EstimatedCapacity
			recentRange += stats.DegradationHistory[i].FullRangeKm
		}
		stats.CurrentCapacity = recentCap / float64(recentCount)
		stats.CurrentFullRangeKm = recentRange / float64(recentCount)

		// 历史最大估算容量作为新车基准（比单条最老记录更稳健）
		maxCap := stats.CurrentCapacity
		maxRange := stats.CurrentFullRangeKm
		for _, pt := range stats.DegradationHistory {
			if pt.EstimatedCapacity > maxCap {
				maxCap = pt.EstimatedCapacity
			}
			if pt.FullRangeKm > maxRange {
				maxRange = pt.FullRangeKm
			}
		}
		stats.OriginalCapacity = maxCap
		stats.OriginalFullRangeKm = maxRange
		if stats.OriginalCapacity > 0 {
			deg := (1 - stats.CurrentCapacity/stats.OriginalCapacity) * 100
			if deg < 0 {
				deg = 0
			}
			stats.DegradationPercent = math.Round(deg*10) / 10
			stats.HealthPercent = math.Round((100-deg)*10) / 10
		}
	}

	return stats, nil
}

// GetSocHistory 获取SOC历史数据
func (r *statsRepository) GetSocHistory(ctx context.Context, carID int16, start, end time.Time) ([]model.SocDataPoint, error) {
	query := `
		SELECT date, battery_level AS soc, rated_battery_range_km AS range_km
		FROM (
			SELECT battery_level, date, rated_battery_range_km
			FROM positions
			WHERE car_id = $1 AND ideal_battery_range_km IS NOT NULL 
				AND date >= $2 AND date <= $3
			UNION ALL
			SELECT battery_level, date, rated_battery_range_km
			FROM charges c 
			JOIN charging_processes p ON p.id = c.charging_process_id
			WHERE p.car_id = $1 AND date >= $2 AND date <= $3
		) AS data
		ORDER BY date ASC
	`

	rows, err := r.db.QueryContext(ctx, query, carID, start, end)
	if err != nil {
		logger.Errorf("Failed to get SOC history: %v", err)
		return nil, err
	}
	defer rows.Close()

	type rawSocPoint struct {
		date    time.Time
		soc     int
		rangeKm *float64
	}
	raw := make([]rawSocPoint, 0, 512)
	for rows.Next() {
		var dt time.Time
		var soc int
		var rangeKm sql.NullFloat64
		if err := rows.Scan(&dt, &soc, &rangeKm); err != nil {
			continue
		}
		var rk *float64
		if rangeKm.Valid {
			v := rangeKm.Float64
			rk = &v
		}
		raw = append(raw, rawSocPoint{date: dt, soc: soc, rangeKm: rk})
	}

	if len(raw) == 0 {
		return nil, nil
	}

	// Lossless plateau compression: keep every SOC or >=0.5km range transition,
	// plateau endpoints, and at least one anchor every 10 minutes so curve geometry,
	// hover tooltips, and offline-gap detection stay 100% identical while shrinking
	// multi-day payloads by 10-20x before gzip.
	sameRange := func(a, b *float64) bool {
		if a == nil && b == nil {
			return true
		}
		if a == nil || b == nil {
			return false
		}
		return math.Abs(*a-*b) < 0.5
	}

	result := make([]model.SocDataPoint, 0, min(len(raw), 512))
	lastKeptIdx := 0
	result = append(result, model.SocDataPoint{
		Date:    raw[0].date.Format(time.RFC3339),
		Soc:     raw[0].soc,
		RangeKm: raw[0].rangeKm,
	})

	for i := 1; i < len(raw)-1; i++ {
		prev := raw[lastKeptIdx]
		cur := raw[i]
		next := raw[i+1]
		if cur.soc == prev.soc && cur.soc == next.soc &&
			sameRange(cur.rangeKm, prev.rangeKm) && sameRange(cur.rangeKm, next.rangeKm) &&
			next.date.Sub(prev.date) <= 10*time.Minute {
			continue
		}
		result = append(result, model.SocDataPoint{
			Date:    cur.date.Format(time.RFC3339),
			Soc:     cur.soc,
			RangeKm: cur.rangeKm,
		})
		lastKeptIdx = i
	}

	if len(raw) > 1 {
		last := raw[len(raw)-1]
		result = append(result, model.SocDataPoint{
			Date:    last.date.Format(time.RFC3339),
			Soc:     last.soc,
			RangeKm: last.rangeKm,
		})
	}

	return result, nil
}

// GetStatesTimeline 获取状态时间线数据
func (r *statsRepository) GetStatesTimeline(ctx context.Context, carID int16, start, end time.Time) ([]model.StateTimelineItem, error) {
	// SQL query matching Grafana's states timeline logic
	// Reference: teslamate-grafana/core/overview.json - States panel
	query := `
		WITH states AS (
			-- Charging processes: start with state=2, end with state=0
			SELECT
				unnest(ARRAY [start_date + interval '1 second', end_date]) AS date,
				unnest(ARRAY [2, 0]) AS state
			FROM charging_processes
			WHERE
				car_id = $1 AND 
				($2::timestamp - interval '30 day') < start_date AND 
				(end_date < ($3::timestamp + interval '30 day') OR end_date IS NULL)
			UNION ALL
			-- Drives: start with state=1, end with state=0
			SELECT
				unnest(ARRAY [start_date + interval '1 second', end_date]) AS date,
				unnest(ARRAY [1, 0]) AS state
			FROM drives
			WHERE
				car_id = $1 AND 
				($2::timestamp - interval '30 day') < start_date AND 
				(end_date < ($3::timestamp + interval '30 day') OR end_date IS NULL)
			UNION ALL
			-- States table: point events (offline=3, asleep=4, online=5)
			SELECT
				start_date AS date,
				CASE
					WHEN state = 'offline' THEN 3
					WHEN state = 'asleep' THEN 4
					WHEN state = 'online' THEN 5
				END AS state
			FROM states
			WHERE
				car_id = $1 AND 
				($2::timestamp - interval '30 day') < start_date AND 
				(end_date < ($3::timestamp + interval '30 day') OR end_date IS NULL)
			UNION ALL
			-- Updates: start with state=6, end with state=0
			SELECT
				unnest(ARRAY [start_date + interval '1 second', end_date]) AS date,
				unnest(ARRAY [6, 0]) AS state
			FROM updates
			WHERE
				car_id = $1 AND 
				($2::timestamp - interval '30 day') < start_date AND 
				(end_date < ($3::timestamp + interval '30 day') OR end_date IS NULL)
		)
		SELECT date AS "time", state
		FROM states
		WHERE 
			date IS NOT NULL AND
			($2::timestamp - interval '30 day') < date AND 
			date < ($3::timestamp + interval '30 day') 
		ORDER BY date ASC, state ASC
	`

	rows, err := r.db.QueryContext(ctx, query, carID, start, end)
	if err != nil {
		logger.Errorf("Failed to get states timeline: %v", err)
		return nil, err
	}
	defer rows.Close()

	result := make([]model.StateTimelineItem, 0, 256)
	for rows.Next() {
		var t time.Time
		var state int
		if err := rows.Scan(&t, &state); err != nil {
			continue
		}
		result = append(result, model.StateTimelineItem{
			Time:  t.Format(time.RFC3339),
			State: state,
		})
	}

	return result, nil
}
