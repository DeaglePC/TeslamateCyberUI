package repository

import (
	"context"
	"database/sql"
	"fmt"
	"sync"
	"time"

	"teslamate-cyberui/internal/logger"
	"teslamate-cyberui/internal/model"

	"github.com/jmoiron/sqlx"
)

// ChargeRepository 充电数据仓储接口
type ChargeRepository interface {
	GetPricing(ctx context.Context, id int64) (*model.ChargePricing, error)
	SavePricing(ctx context.Context, id int64, change model.PricingChange) (*model.ChargePricing, error)
	GetList(ctx context.Context, carID int16, page, pageSize int, startDate, endDate *time.Time) (*model.ListResponse[model.ChargeListItem], error)
	GetDetail(ctx context.Context, chargeID int64) (*model.ChargeDetail, error)
	GetStats(ctx context.Context, chargeID int64) (*model.ChargeStats, error)
	GetStatsSummary(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.ChargeStatsSummary, error)
}

type chargeRepository struct {
	db *sqlx.DB
}

// NewChargeRepository 创建充电仓储
func NewChargeRepository(db *sqlx.DB) ChargeRepository {
	return &chargeRepository{db: db}
}

// GetList 获取充电记录列表
func (r *chargeRepository) GetList(ctx context.Context, carID int16, page, pageSize int, startDate, endDate *time.Time) (*model.ListResponse[model.ChargeListItem], error) {
	// 构建查询条件
	whereClause := "WHERE cp.car_id = $1"
	args := []interface{}{carID}
	argIdx := 2

	if startDate != nil {
		whereClause += fmt.Sprintf(" AND cp.start_date >= $%d", argIdx)
		args = append(args, *startDate)
		argIdx++
	}
	if endDate != nil {
		whereClause += fmt.Sprintf(" AND cp.start_date <= $%d", argIdx)
		args = append(args, *endDate)
		argIdx++
	}

	source, err := chargeSource(ctx, r.db)
	if err != nil {
		return nil, err
	}

	offset := (page - 1) * pageSize
	countArgs := append([]interface{}(nil), args...)
	listArgs := append(append([]interface{}(nil), args...), pageSize, offset)

	countQuery := fmt.Sprintf(`SELECT COUNT(*) FROM charging_processes cp %s`, whereClause)
	// 先在 CTE 内分页取出当前页 ID，避免对全部充电记录执行围栏 LATERAL 连接和 charges 聚合
	query := fmt.Sprintf(`
		WITH page_ids AS (
			SELECT cp.id, cp.start_date
			FROM charging_processes cp
			%s
			ORDER BY cp.start_date DESC
			LIMIT $%d OFFSET $%d
		)
		SELECT 
			cp.id,
			cp.start_date,
			cp.end_date,
			COALESCE(cp.duration_min, 0),
			COALESCE(cp.charge_energy_added, 0),
			COALESCE(cp.start_battery_level, 0),
			COALESCE(cp.end_battery_level, 0),
			cp.place,
			cp.display_cost,
			cp.station_lat,
			cp.station_lon,
			CASE WHEN NULLIF((
				SELECT mode() WITHIN GROUP (ORDER BY c.charger_phases)
				FROM charges c 
				WHERE c.charging_process_id = cp.id
			), 0) IS NULL THEN 'DC' ELSE 'AC' END
		FROM page_ids pi
		JOIN `+source+` ON cp.id = pi.id
		ORDER BY pi.start_date DESC
	`, whereClause, argIdx, argIdx+1)

	var (
		wg       sync.WaitGroup
		total    int
		countErr error
		items    []model.ChargeListItem
		listErr  error
	)

	wg.Add(2)
	go func() {
		defer wg.Done()
		if err := r.db.GetContext(ctx, &total, countQuery, countArgs...); err != nil {
			logger.Errorf("Failed to count charges for car %d: %v", carID, err)
			countErr = err
		}
	}()

	go func() {
		defer wg.Done()
		rows, err := r.db.QueryContext(ctx, query, listArgs...)
		if err != nil {
			logger.Errorf("Failed to get charges for car %d: %v", carID, err)
			listErr = err
			return
		}
		defer rows.Close()

		items = make([]model.ChargeListItem, 0, pageSize)
		for rows.Next() {
			var (
				id                int64
				startDt           sql.NullTime
				endDt             sql.NullTime
				durationMin       int
				chargeEnergyAdded float64
				startBatteryLevel int
				endBatteryLevel   int
				location          string
				cost              sql.NullFloat64
				lat               sql.NullFloat64
				lon               sql.NullFloat64
				chargeType        string
			)
			if err := rows.Scan(
				&id, &startDt, &endDt, &durationMin, &chargeEnergyAdded,
				&startBatteryLevel, &endBatteryLevel, &location, &cost,
				&lat, &lon, &chargeType,
			); err != nil {
				logger.Errorf("Failed to scan charge row: %v", err)
				continue
			}

			listItem := model.ChargeListItem{
				ID:                id,
				DurationMin:       durationMin,
				ChargeEnergyAdded: chargeEnergyAdded,
				StartBatteryLevel: startBatteryLevel,
				EndBatteryLevel:   endBatteryLevel,
				Location:          location,
				ChargeType:        chargeType,
			}
			if startDt.Valid {
				listItem.StartDate = startDt.Time
			}
			if endDt.Valid {
				t := endDt.Time
				listItem.EndDate = &t
			}
			if cost.Valid {
				v := cost.Float64
				listItem.Cost = &v
			}
			if lat.Valid {
				v := lat.Float64
				listItem.Latitude = &v
			}
			if lon.Valid {
				v := lon.Float64
				listItem.Longitude = &v
			}

			items = append(items, listItem)
		}
	}()

	wg.Wait()
	if countErr != nil {
		return nil, countErr
	}
	if listErr != nil {
		return nil, listErr
	}

	return &model.ListResponse[model.ChargeListItem]{
		Items: items,
		Pagination: model.Pagination{
			Page:     page,
			PageSize: pageSize,
			Total:    total,
		},
	}, nil
}

// GetDetail 获取充电详情
func (r *chargeRepository) GetDetail(ctx context.Context, chargeID int64) (*model.ChargeDetail, error) {
	source, err := chargeSource(ctx, r.db)
	if err != nil {
		return nil, err
	}
	query := `
		SELECT 
			cp.id,
			cp.start_date,
			cp.end_date,
			COALESCE(cp.duration_min, 0) as duration_min,
			COALESCE(cp.charge_energy_added, 0) as charge_energy_added,
			cp.charge_energy_used,
			COALESCE(cp.price_source, '') AS price_source,
			COALESCE(cp.start_battery_level, 0) as start_battery_level,
			COALESCE(cp.end_battery_level, 0) as end_battery_level,
			COALESCE(cp.start_ideal_range_km, 0) as start_ideal_range_km,
			COALESCE(cp.end_ideal_range_km, 0) as end_ideal_range_km,
			COALESCE(cp.start_rated_range_km, 0) as start_rated_range_km,
			COALESCE(cp.end_rated_range_km, 0) as end_rated_range_km,
			cp.outside_temp_avg,
			cp.place as location,
			cp.station_lat as latitude,
			cp.station_lon as longitude,
			cp.display_cost as cost,
			CASE WHEN NULLIF((
				SELECT mode() WITHIN GROUP (ORDER BY c.charger_phases)
				FROM charges c 
				WHERE c.charging_process_id = cp.id
			), 0) IS NULL THEN 'DC' ELSE 'AC' END as charge_type
		FROM ` + source + `
		WHERE cp.id = $1
	`

	var row struct {
		ID                int64           `db:"id"`
		StartDate         sql.NullTime    `db:"start_date"`
		EndDate           sql.NullTime    `db:"end_date"`
		DurationMin       int             `db:"duration_min"`
		ChargeEnergyAdded float64         `db:"charge_energy_added"`
		CostSource        string          `db:"price_source"`
		ChargeEnergyUsed  sql.NullFloat64 `db:"charge_energy_used"`
		StartBatteryLevel int             `db:"start_battery_level"`
		EndBatteryLevel   int             `db:"end_battery_level"`
		StartIdealRangeKm float64         `db:"start_ideal_range_km"`
		EndIdealRangeKm   float64         `db:"end_ideal_range_km"`
		StartRatedRangeKm float64         `db:"start_rated_range_km"`
		EndRatedRangeKm   float64         `db:"end_rated_range_km"`
		OutsideTempAvg    sql.NullFloat64 `db:"outside_temp_avg"`
		Location          string          `db:"location"`
		Latitude          sql.NullFloat64 `db:"latitude"`
		Longitude         sql.NullFloat64 `db:"longitude"`
		Cost              sql.NullFloat64 `db:"cost"`
		ChargeType        string          `db:"charge_type"`
	}

	if err := r.db.GetContext(ctx, &row, query, chargeID); err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		logger.Errorf("Failed to get charge detail %d: %v", chargeID, err)
		return nil, err
	}

	detail := &model.ChargeDetail{
		CostSource:        row.CostSource,
		ID:                row.ID,
		DurationMin:       row.DurationMin,
		ChargeEnergyAdded: row.ChargeEnergyAdded,
		StartBatteryLevel: row.StartBatteryLevel,
		EndBatteryLevel:   row.EndBatteryLevel,
		StartIdealRangeKm: row.StartIdealRangeKm,
		EndIdealRangeKm:   row.EndIdealRangeKm,
		StartRatedRangeKm: row.StartRatedRangeKm,
		EndRatedRangeKm:   row.EndRatedRangeKm,
		Location:          row.Location,
		ChargeType:        row.ChargeType,
	}

	if row.StartDate.Valid {
		detail.StartDate = row.StartDate.Time
	}
	if row.EndDate.Valid {
		detail.EndDate = &row.EndDate.Time
	}
	if row.ChargeEnergyUsed.Valid {
		detail.ChargeEnergyUsed = &row.ChargeEnergyUsed.Float64
	}
	if row.OutsideTempAvg.Valid {
		detail.OutsideTempAvg = &row.OutsideTempAvg.Float64
	}
	if row.Latitude.Valid {
		detail.Latitude = &row.Latitude.Float64
	}
	if row.Longitude.Valid {
		detail.Longitude = &row.Longitude.Float64
	}
	if row.Cost.Valid {
		detail.Cost = &row.Cost.Float64
	}

	// 计算充电效率
	if detail.ChargeEnergyUsed != nil && *detail.ChargeEnergyUsed > 0 && detail.ChargeEnergyAdded > 0 {
		eff := detail.ChargeEnergyAdded / *detail.ChargeEnergyUsed * 100
		detail.Efficiency = &eff
	}

	return detail, nil
}

// GetStats 获取充电过程统计数据
func (r *chargeRepository) GetStats(ctx context.Context, chargeID int64) (*model.ChargeStats, error) {
	query := `
		SELECT 
			date,
			COALESCE(battery_level, 0) as battery_level,
			COALESCE(charger_power, 0) as charger_power,
			COALESCE(charger_voltage, 0) as charger_voltage,
			COALESCE(charger_actual_current, 0) as charger_current,
			COALESCE(ideal_battery_range_km, 0) as ideal_range_km,
			outside_temp
		FROM charges
		WHERE charging_process_id = $1
		ORDER BY date ASC
	`

	rows, err := r.db.QueryContext(ctx, query, chargeID)
	if err != nil {
		logger.Errorf("Failed to get charge stats %d: %v", chargeID, err)
		return nil, err
	}
	defer rows.Close()

	allPoints := make([]model.ChargeDataPoint, 0, 256)
	for rows.Next() {
		var (
			date           sql.NullTime
			batteryLevel   int
			chargerPower   int
			chargerVoltage int
			chargerCurrent int
			idealRangeKm   float64
			outsideTemp    sql.NullFloat64
		)

		if err := rows.Scan(
			&date, &batteryLevel, &chargerPower, &chargerVoltage,
			&chargerCurrent, &idealRangeKm, &outsideTemp,
		); err != nil {
			continue
		}

		point := model.ChargeDataPoint{
			BatteryLevel:   batteryLevel,
			ChargerPower:   chargerPower,
			ChargerVoltage: chargerVoltage,
			ChargerCurrent: chargerCurrent,
			IdealRangeKm:   idealRangeKm,
		}

		if date.Valid {
			point.Date = date.Time
		}
		if outsideTemp.Valid {
			v := outsideTemp.Float64
			point.OutsideTemp = &v
		}

		allPoints = append(allPoints, point)
	}

	// 采样优化：只保留关键数据点（电量变化点、功率显著变化点）
	// 这样可以减少锯齿效果，同时保持曲线的关键特征
	var sampledPoints []model.ChargeDataPoint

	if len(allPoints) > 0 {
		// 始终保留第一个点
		sampledPoints = append(sampledPoints, allPoints[0])
		lastAddedBatteryLevel := allPoints[0].BatteryLevel
		lastAddedPower := allPoints[0].ChargerPower

		for i := 1; i < len(allPoints)-1; i++ {
			point := allPoints[i]

			// 保留条件：
			// 1. 电量变化了（每变化1%保留一个点）
			// 2. 功率变化超过3kW（捕捉充电功率的显著变化）
			batteryChanged := point.BatteryLevel != lastAddedBatteryLevel
			powerChangedSignificantly := abs(point.ChargerPower-lastAddedPower) >= 3

			if batteryChanged || powerChangedSignificantly {
				sampledPoints = append(sampledPoints, point)
				lastAddedBatteryLevel = point.BatteryLevel
				lastAddedPower = point.ChargerPower
			}
		}

		// 始终保留最后一个点
		if len(allPoints) > 1 {
			sampledPoints = append(sampledPoints, allPoints[len(allPoints)-1])
		}
	}

	return &model.ChargeStats{
		ChargingProcessID: chargeID,
		DataPoints:        sampledPoints,
	}, nil
}

// abs 返回整数的绝对值
func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
}

// GetStatsSummary 获取充电统计概览（包括总计、每日热力图数据、位置热力图数据）
func (r *chargeRepository) GetStatsSummary(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.ChargeStatsSummary, error) {
	summary := &model.ChargeStatsSummary{
		DailyStats:    []model.DailyChargeStat{},
		LocationStats: []model.ChargeLocationStat{},
	}

	source, err := chargeSource(ctx, r.db)
	if err != nil {
		return nil, err
	}
	// A single snapshot avoids counting a new price in the totals but not
	// the calendar. GROUPING SETS also runs geofence matching only once.
	rows, err := r.db.QueryxContext(ctx, `
		WITH sessions AS (
			SELECT TO_CHAR(cp.start_date + interval '8 hours','YYYY-MM-DD') AS day,
				cp.place, cp.station_lat, cp.station_lon, cp.duration_min,
				cp.charge_energy_added, cp.display_cost
			FROM `+source+`
			WHERE cp.car_id=$1
			  AND ($2::timestamp IS NULL OR cp.start_date >= $2)
			  AND ($3::timestamp IS NULL OR cp.start_date <= $3)
		)
		SELECT day, place, COUNT(*), COUNT(display_cost), COALESCE(SUM(duration_min),0),
			COALESCE(SUM(charge_energy_added),0), COALESCE(SUM(display_cost),0),
			COALESCE(AVG(station_lat),0), COALESCE(AVG(station_lon),0)
		FROM sessions
		GROUP BY GROUPING SETS ((), (day), (place))
		ORDER BY day ASC, place ASC`, carID, startDate, endDate)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var day, place sql.NullString
		var stat model.DailyChargeStat
		var lat, lon float64
		if err := rows.Scan(&day, &place, &stat.Count, &stat.PricedCount, &stat.Duration, &stat.EnergyAdded,
			&stat.Cost, &lat, &lon); err != nil {
			return nil, err
		}
		switch {
		case day.Valid:
			stat.Date = day.String
			summary.DailyStats = append(summary.DailyStats, stat)
		case place.Valid:
			summary.LocationStats = append(summary.LocationStats, model.ChargeLocationStat{
				Location: place.String, Latitude: lat, Longitude: lon, Count: stat.Count, TotalEnergy: stat.EnergyAdded,
			})
		default:
			summary.TotalCount = stat.Count
			summary.TotalCost = stat.Cost
			summary.TotalEnergy = stat.EnergyAdded
			summary.TotalDuration = stat.Duration
		}
	}
	return summary, rows.Err()
}
