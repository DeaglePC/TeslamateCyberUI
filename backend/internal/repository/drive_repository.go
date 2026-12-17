package repository

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"sync"
	"time"

	"teslamate-cyberui/internal/logger"
	"teslamate-cyberui/internal/model"

	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

// Tesla车型能效系数表 (kWh/km)
// 参考: Tesla官方能耗数据
// model + marketing_name 组合映射
var teslaEfficiencyMap = map[string]float64{
	// Model 3
	"Model 3 Standard Range":      0.131, // 131 Wh/km
	"Model 3 Standard Range Plus": 0.131,
	"Model 3 SR+":                 0.131,
	"Model 3 RWD":                 0.131,
	"Model 3 Long Range":          0.153, // 153 Wh/km
	"Model 3 LR":                  0.153,
	"Model 3 Performance":         0.163, // 163 Wh/km
	"Model 3 P":                   0.163,
	// Model Y
	"Model Y Long Range":  0.153, // 153 Wh/km
	"Model Y LR":          0.153,
	"Model Y Performance": 0.181, // 181 Wh/km
	"Model Y P":           0.181,
	"Model Y RWD":         0.143, // 143 Wh/km
	// Model S
	"Model S":             0.181, // 181 Wh/km
	"Model S Long Range":  0.181,
	"Model S Performance": 0.196,
	"Model S Plaid":       0.196,
	// Model X
	"Model X":             0.203, // 203 Wh/km
	"Model X Long Range":  0.203,
	"Model X Performance": 0.217,
	"Model X Plaid":       0.217,
}

// defaultEfficiency 默认能效系数 (Model 3/Y 的平均值)
const defaultEfficiency = 0.153

// getEfficiencyByModel 根据车型获取能效系数
// model: 数据库中的 model 字段 (如 "3", "Y", "S", "X")
// marketingName: 数据库中的 marketing_name 字段 (如 "SR+", "Long Range", "Performance")
func getEfficiencyByModel(model string, marketingName string) float64 {
	model = strings.TrimSpace(model)
	marketingName = strings.TrimSpace(marketingName)

	// 组合完整车型名称
	fullName := ""
	if model != "" {
		// 处理简写形式: "3" -> "Model 3"
		if model == "3" || strings.ToLower(model) == "model 3" {
			fullName = "Model 3"
		} else if model == "Y" || strings.ToLower(model) == "model y" {
			fullName = "Model Y"
		} else if model == "S" || strings.ToLower(model) == "model s" {
			fullName = "Model S"
		} else if model == "X" || strings.ToLower(model) == "model x" {
			fullName = "Model X"
		} else {
			fullName = model
		}
	}

	// 根据 marketing_name 确定具体配置
	marketingLower := strings.ToLower(marketingName)

	// 构建完整匹配key
	var matchKey string
	switch {
	case marketingLower == "sr+" || marketingLower == "sr" || marketingLower == "standard range" || marketingLower == "standard range plus" || marketingLower == "rwd":
		matchKey = fullName + " RWD"
	case strings.Contains(marketingLower, "long range") || marketingLower == "lr":
		matchKey = fullName + " Long Range"
	case strings.Contains(marketingLower, "performance") || marketingLower == "p" || marketingLower == "p3d" || marketingLower == "p3d+":
		matchKey = fullName + " Performance"
	case strings.Contains(marketingLower, "plaid"):
		matchKey = fullName + " Plaid"
	default:
		// 尝试直接拼接
		if marketingName != "" {
			matchKey = fullName + " " + marketingName
		} else {
			matchKey = fullName
		}
	}

	// 精确匹配
	if eff, ok := teslaEfficiencyMap[matchKey]; ok {
		return eff
	}

	// 尝试只用 fullName 匹配
	if eff, ok := teslaEfficiencyMap[fullName]; ok {
		return eff
	}

	// 智能判断（基于 marketing_name）
	if strings.Contains(marketingLower, "sr+") || strings.Contains(marketingLower, "sr") || marketingLower == "rwd" {
		if strings.Contains(strings.ToLower(fullName), "3") {
			return 0.131
		}
		if strings.Contains(strings.ToLower(fullName), "y") {
			return 0.143
		}
	}
	if strings.Contains(marketingLower, "long range") || marketingLower == "lr" {
		if strings.Contains(strings.ToLower(fullName), "3") || strings.Contains(strings.ToLower(fullName), "y") {
			return 0.153
		}
		if strings.Contains(strings.ToLower(fullName), "s") {
			return 0.181
		}
		if strings.Contains(strings.ToLower(fullName), "x") {
			return 0.203
		}
	}
	if strings.Contains(marketingLower, "performance") || marketingLower == "p" {
		if strings.Contains(strings.ToLower(fullName), "3") {
			return 0.163
		}
		if strings.Contains(strings.ToLower(fullName), "y") {
			return 0.181
		}
		if strings.Contains(strings.ToLower(fullName), "s") {
			return 0.196
		}
		if strings.Contains(strings.ToLower(fullName), "x") {
			return 0.217
		}
	}

	return defaultEfficiency
}

// DriveRepository 驾驶数据仓储接口
type DriveRepository interface {
	GetList(ctx context.Context, carID int16, page, pageSize int, startDate, endDate *time.Time) (*model.ListResponse[model.DriveListItem], error)
	GetDetail(ctx context.Context, driveID int64) (*model.DriveDetail, error)
	GetPositions(ctx context.Context, driveID int64) ([]model.DrivePosition, error)
	GetAllDrivesPositions(ctx context.Context, carID int16, startDate, endDate *time.Time) ([]model.DriveTrack, error)
	GetStatsSummary(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.DriveStatsSummary, error)
	GetSpeedHistogram(ctx context.Context, carID int16, startDate, endDate *time.Time) ([]model.SpeedHistogramItem, error)
	GetDriveSpeedHistogram(ctx context.Context, driveID int64) ([]model.SpeedHistogramItem, error)
}

type driveRepository struct {
	db *sqlx.DB
}

// NewDriveRepository 创建驾驶仓储
func NewDriveRepository(db *sqlx.DB) DriveRepository {
	return &driveRepository{db: db}
}

// GetList 获取驾驶记录列表
func (r *driveRepository) GetList(ctx context.Context, carID int16, page, pageSize int, startDate, endDate *time.Time) (*model.ListResponse[model.DriveListItem], error) {
	// 构建查询条件
	whereClause := "WHERE d.car_id = $1"
	args := []interface{}{carID}
	argIdx := 2

	if startDate != nil {
		whereClause += fmt.Sprintf(" AND d.start_date >= $%d", argIdx)
		args = append(args, *startDate)
		argIdx++
	}
	if endDate != nil {
		whereClause += fmt.Sprintf(" AND d.start_date <= $%d", argIdx)
		args = append(args, *endDate)
		argIdx++
	}

	offset := (page - 1) * pageSize
	countArgs := append([]interface{}(nil), args...)
	listArgs := append(append([]interface{}(nil), args...), pageSize, offset)

	// 先在 CTE 内完成过滤与分页，再只对当前页的记录做关联查询，并与 COUNT(*) 并发执行
	countQuery := fmt.Sprintf(`SELECT COUNT(*) FROM drives d %s`, whereClause)
	query := fmt.Sprintf(`
		WITH page_drives AS (
			SELECT
				d.id, d.car_id, d.start_date, d.end_date, d.duration_min, d.distance,
				d.start_address_id, d.end_address_id, d.start_geofence_id, d.end_geofence_id,
				d.start_position_id, d.end_position_id, d.speed_max,
				d.start_ideal_range_km, d.end_ideal_range_km
			FROM drives d
			%s
			ORDER BY d.start_date DESC
			LIMIT $%d OFFSET $%d
		)
		SELECT
			d.id,
			d.start_date,
			d.end_date,
			COALESCE(d.duration_min, 0),
			COALESCE(d.distance, 0),
			COALESCE(sa.display_name, sg.name, 'Unknown'),
			COALESCE(ea.display_name, eg.name, 'Unknown'),
			COALESCE(sp.battery_level, 0),
			COALESCE(ep.battery_level, 0),
			COALESCE(d.speed_max, 0),
			d.start_ideal_range_km,
			d.end_ideal_range_km,
			c.model,
			c.marketing_name
		FROM page_drives d
		LEFT JOIN cars c ON c.id = d.car_id
		LEFT JOIN addresses sa ON d.start_address_id = sa.id
		LEFT JOIN addresses ea ON d.end_address_id = ea.id
		LEFT JOIN geofences sg ON d.start_geofence_id = sg.id
		LEFT JOIN geofences eg ON d.end_geofence_id = eg.id
		LEFT JOIN positions sp ON d.start_position_id = sp.id
		LEFT JOIN positions ep ON d.end_position_id = ep.id
		ORDER BY d.start_date DESC
	`, whereClause, argIdx, argIdx+1)

	var (
		wg       sync.WaitGroup
		total    int
		countErr error
		items    []model.DriveListItem
		listErr  error
	)

	wg.Add(2)
	go func() {
		defer wg.Done()
		if err := r.db.GetContext(ctx, &total, countQuery, countArgs...); err != nil {
			logger.Errorf("Failed to count drives for car %d: %v", carID, err)
			countErr = err
		}
	}()

	go func() {
		defer wg.Done()
		rows, err := r.db.QueryContext(ctx, query, listArgs...)
		if err != nil {
			logger.Errorf("Failed to get drives for car %d: %v", carID, err)
			listErr = err
			return
		}
		defer rows.Close()

		items = make([]model.DriveListItem, 0, pageSize)
		for rows.Next() {
			var (
				id                int64
				startDt           sql.NullTime
				endDt             sql.NullTime
				durationMin       int
				distance          float64
				startLocation     string
				endLocation       string
				startBatteryLevel int
				endBatteryLevel   int
				speedMax          int
				startIdealRangeKm sql.NullFloat64
				endIdealRangeKm   sql.NullFloat64
				carModel          sql.NullString
				carMarketingName  sql.NullString
			)
			if err := rows.Scan(
				&id, &startDt, &endDt, &durationMin, &distance,
				&startLocation, &endLocation, &startBatteryLevel, &endBatteryLevel,
				&speedMax, &startIdealRangeKm, &endIdealRangeKm,
				&carModel, &carMarketingName,
			); err != nil {
				logger.Errorf("Failed to scan drive row: %v", err)
				continue
			}

			item := model.DriveListItem{
				ID:                id,
				DurationMin:       durationMin,
				Distance:          distance,
				StartLocation:     startLocation,
				EndLocation:       endLocation,
				StartBatteryLevel: startBatteryLevel,
				EndBatteryLevel:   endBatteryLevel,
				SpeedMax:          speedMax,
			}
			if startDt.Valid {
				item.StartDate = startDt.Time
			}
			if endDt.Valid {
				t := endDt.Time
				item.EndDate = &t
			}

			carEfficiency := getEfficiencyByModel(carModel.String, carMarketingName.String)
			if distance > 0 && startIdealRangeKm.Valid && endIdealRangeKm.Valid {
				rangeUsed := startIdealRangeKm.Float64 - endIdealRangeKm.Float64
				if rangeUsed > 0 {
					item.Efficiency = rangeUsed / distance * carEfficiency * 1000
				}
			}

			items = append(items, item)
		}
	}()

	wg.Wait()
	if countErr != nil {
		return nil, countErr
	}
	if listErr != nil {
		return nil, listErr
	}

	return &model.ListResponse[model.DriveListItem]{
		Items: items,
		Pagination: model.Pagination{
			Page:     page,
			PageSize: pageSize,
			Total:    total,
		},
	}, nil
}

// GetDetail 获取驾驶详情
func (r *driveRepository) GetDetail(ctx context.Context, driveID int64) (*model.DriveDetail, error) {
	query := `
		SELECT
			d.id,
			d.start_date,
			d.end_date,
			COALESCE(d.duration_min, 0) as duration_min,
			COALESCE(d.distance, 0) as distance,
			COALESCE(sa.display_name, sg.name, 'Unknown') as start_location,
			COALESCE(ea.display_name, eg.name, 'Unknown') as end_location,
			COALESCE(sp.latitude, 0) as start_latitude,
			COALESCE(sp.longitude, 0) as start_longitude,
			COALESCE(ep.latitude, 0) as end_latitude,
			COALESCE(ep.longitude, 0) as end_longitude,
			COALESCE(sp.battery_level, 0) as start_battery_level,
			COALESCE(ep.battery_level, 0) as end_battery_level,
			COALESCE(d.start_ideal_range_km, 0) as start_ideal_range_km,
			COALESCE(d.end_ideal_range_km, 0) as end_ideal_range_km,
			COALESCE(d.speed_max, 0) as speed_max,
			COALESCE(d.power_max, 0) as power_max,
			COALESCE(d.power_min, 0) as power_min,
			d.outside_temp_avg,
			d.inside_temp_avg,
			c.model as car_model,
			c.marketing_name as car_marketing_name
		FROM drives d
		LEFT JOIN cars c ON c.id = d.car_id
		LEFT JOIN addresses sa ON d.start_address_id = sa.id
		LEFT JOIN addresses ea ON d.end_address_id = ea.id
		LEFT JOIN geofences sg ON d.start_geofence_id = sg.id
		LEFT JOIN geofences eg ON d.end_geofence_id = eg.id
		LEFT JOIN positions sp ON d.start_position_id = sp.id
		LEFT JOIN positions ep ON d.end_position_id = ep.id
		WHERE d.id = $1
	`

	var row struct {
		ID                int64           `db:"id"`
		StartDate         sql.NullTime    `db:"start_date"`
		EndDate           sql.NullTime    `db:"end_date"`
		DurationMin       int             `db:"duration_min"`
		Distance          float64         `db:"distance"`
		StartLocation     string          `db:"start_location"`
		EndLocation       string          `db:"end_location"`
		StartLatitude     float64         `db:"start_latitude"`
		StartLongitude    float64         `db:"start_longitude"`
		EndLatitude       float64         `db:"end_latitude"`
		EndLongitude      float64         `db:"end_longitude"`
		StartBatteryLevel int             `db:"start_battery_level"`
		EndBatteryLevel   int             `db:"end_battery_level"`
		StartIdealRangeKm float64         `db:"start_ideal_range_km"`
		EndIdealRangeKm   float64         `db:"end_ideal_range_km"`
		SpeedMax          int             `db:"speed_max"`
		PowerMax          int             `db:"power_max"`
		PowerMin          int             `db:"power_min"`
		OutsideTempAvg    sql.NullFloat64 `db:"outside_temp_avg"`
		InsideTempAvg     sql.NullFloat64 `db:"inside_temp_avg"`
		CarModel          sql.NullString  `db:"car_model"`
		CarMarketingName  sql.NullString  `db:"car_marketing_name"`
	}

	if err := r.db.GetContext(ctx, &row, query, driveID); err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		logger.Errorf("Failed to get drive detail %d: %v", driveID, err)
		return nil, err
	}

	detail := &model.DriveDetail{
		ID:                row.ID,
		DurationMin:       row.DurationMin,
		Distance:          row.Distance,
		StartLocation:     row.StartLocation,
		EndLocation:       row.EndLocation,
		StartLatitude:     row.StartLatitude,
		StartLongitude:    row.StartLongitude,
		EndLatitude:       row.EndLatitude,
		EndLongitude:      row.EndLongitude,
		StartBatteryLevel: row.StartBatteryLevel,
		EndBatteryLevel:   row.EndBatteryLevel,
		StartIdealRangeKm: row.StartIdealRangeKm,
		EndIdealRangeKm:   row.EndIdealRangeKm,
		SpeedMax:          row.SpeedMax,
		PowerMax:          row.PowerMax,
		PowerMin:          row.PowerMin,
	}

	if row.StartDate.Valid {
		detail.StartDate = row.StartDate.Time
	}
	if row.EndDate.Valid {
		detail.EndDate = &row.EndDate.Time
	}
	if row.OutsideTempAvg.Valid {
		detail.OutsideTempAvg = &row.OutsideTempAvg.Float64
	}
	if row.InsideTempAvg.Valid {
		detail.InsideTempAvg = &row.InsideTempAvg.Float64
	}

	// 计算平均速度
	if row.DurationMin > 0 {
		detail.SpeedAvg = row.Distance / (float64(row.DurationMin) / 60.0)
	}

	// 计算能效 (Wh/km)
	// 根据车型获取能效系数
	carModel := ""
	carMarketingName := ""
	if row.CarModel.Valid {
		carModel = row.CarModel.String
	}
	if row.CarMarketingName.Valid {
		carMarketingName = row.CarMarketingName.String
	}
	carEfficiency := getEfficiencyByModel(carModel, carMarketingName)
	if row.Distance > 0 {
		rangeUsed := row.StartIdealRangeKm - row.EndIdealRangeKm
		if rangeUsed > 0 {
			detail.Efficiency = rangeUsed / row.Distance * carEfficiency * 1000
		}
	}

	return detail, nil
}

// GetPositions 获取驾驶轨迹点
func (r *driveRepository) GetPositions(ctx context.Context, driveID int64) ([]model.DrivePosition, error) {
	query := `
		SELECT 
			date,
			latitude,
			longitude,
			COALESCE(speed, 0),
			COALESCE(power, 0),
			COALESCE(battery_level, 0),
			elevation,
			outside_temp,
			inside_temp,
			tpms_pressure_fl,
			tpms_pressure_fr,
			tpms_pressure_rl,
			tpms_pressure_rr
		FROM positions
		WHERE drive_id = $1
		ORDER BY date ASC
	`

	rows, err := r.db.QueryContext(ctx, query, driveID)
	if err != nil {
		logger.Errorf("Failed to get drive positions %d: %v", driveID, err)
		return nil, err
	}
	defer rows.Close()

	positions := make([]model.DrivePosition, 0, 256)
	for rows.Next() {
		var (
			date           sql.NullTime
			lat, lon       float64
			speed, power   int
			batteryLevel   int
			elevation      sql.NullInt64
			outsideTemp    sql.NullFloat64
			insideTemp     sql.NullFloat64
			tpmsPressureFL sql.NullFloat64
			tpmsPressureFR sql.NullFloat64
			tpmsPressureRL sql.NullFloat64
			tpmsPressureRR sql.NullFloat64
		)

		if err := rows.Scan(
			&date, &lat, &lon, &speed, &power, &batteryLevel,
			&elevation, &outsideTemp, &insideTemp,
			&tpmsPressureFL, &tpmsPressureFR, &tpmsPressureRL, &tpmsPressureRR,
		); err != nil {
			continue
		}

		pos := model.DrivePosition{
			Latitude:     lat,
			Longitude:    lon,
			Speed:        speed,
			Power:        power,
			BatteryLevel: batteryLevel,
		}

		if date.Valid {
			pos.Date = date.Time
		}
		if elevation.Valid {
			elev := int(elevation.Int64)
			pos.Elevation = &elev
		}
		if outsideTemp.Valid {
			v := outsideTemp.Float64
			pos.OutsideTemp = &v
		}
		if insideTemp.Valid {
			v := insideTemp.Float64
			pos.InsideTemp = &v
		}
		if tpmsPressureFL.Valid {
			v := tpmsPressureFL.Float64
			pos.TpmsPressureFL = &v
		}
		if tpmsPressureFR.Valid {
			v := tpmsPressureFR.Float64
			pos.TpmsPressureFR = &v
		}
		if tpmsPressureRL.Valid {
			v := tpmsPressureRL.Float64
			pos.TpmsPressureRL = &v
		}
		if tpmsPressureRR.Valid {
			v := tpmsPressureRR.Float64
			pos.TpmsPressureRR = &v
		}

		positions = append(positions, pos)
	}

	return positions, nil
}

// GetAllDrivesPositions 获取指定时间范围内所有行程的轨迹点
func (r *driveRepository) GetAllDrivesPositions(ctx context.Context, carID int16, startDate, endDate *time.Time) ([]model.DriveTrack, error) {
	// 构建时间筛选条件，过滤掉距离小于2km的短途行程
	whereClause := "WHERE d.car_id = $1 AND d.end_date IS NOT NULL AND COALESCE(d.distance, 0) >= 2"
	args := []interface{}{carID}
	argIdx := 2

	if startDate != nil {
		whereClause += fmt.Sprintf(" AND d.start_date >= $%d", argIdx)
		args = append(args, *startDate)
		argIdx++
	}
	if endDate != nil {
		whereClause += fmt.Sprintf(" AND d.start_date <= $%d", argIdx)
		args = append(args, *endDate)
		argIdx++
	}

	// 获取所有符合条件的行程ID和开始时间
	driveQuery := fmt.Sprintf(`
		SELECT d.id, d.start_date
		FROM drives d
		%s
		ORDER BY d.start_date DESC
		LIMIT 100
	`, whereClause)

	driveRows, err := r.db.QueryContext(ctx, driveQuery, args...)
	if err != nil {
		logger.Errorf("Failed to get drives for positions: %v", err)
		return nil, err
	}
	defer driveRows.Close()

	var tracks []model.DriveTrack
	driveIDs := make([]int64, 0, 100)
	driveStartDates := make(map[int64]time.Time, 100)
	var minStart time.Time

	for driveRows.Next() {
		var id int64
		var startDateVal sql.NullTime
		if err := driveRows.Scan(&id, &startDateVal); err != nil {
			continue
		}
		driveIDs = append(driveIDs, id)
		if startDateVal.Valid {
			driveStartDates[id] = startDateVal.Time
			if minStart.IsZero() || startDateVal.Time.Before(minStart) {
				minStart = startDateVal.Time
			}
		}
	}

	if len(driveIDs) == 0 {
		return tracks, nil
	}

	// 批量获取所有轨迹点，按 drive_id 分组
	// 带上 minStart - 1 分钟的下界，触发 positions_date_timestamp_minmax_multi_ops_index (BRIN) 跳过历史块
	var (
		posRows *sql.Rows
		posErr  error
	)
	if !minStart.IsZero() {
		posQuery := `
			WITH numbered AS (
				SELECT 
					drive_id,
					date,
					latitude,
					longitude,
					COALESCE(speed, 0) AS speed,
					COALESCE(power, 0) AS power,
					COALESCE(battery_level, 0) AS battery_level,
					elevation,
					ROW_NUMBER() OVER (PARTITION BY drive_id ORDER BY date) AS rn,
					COUNT(*) OVER (PARTITION BY drive_id) AS total
				FROM positions
				WHERE drive_id = ANY($1) AND date >= $2
			)
			SELECT 
				drive_id, date, latitude, longitude, speed, power, battery_level, elevation
			FROM numbered
			WHERE rn = 1 OR rn = total OR rn % GREATEST(1, total / 100) = 0
			ORDER BY drive_id, date
		`
		posRows, posErr = r.db.QueryContext(ctx, posQuery, pq.Array(driveIDs), minStart.Add(-time.Minute))
	} else {
		posQuery := `
			WITH numbered AS (
				SELECT 
					drive_id,
					date,
					latitude,
					longitude,
					COALESCE(speed, 0) AS speed,
					COALESCE(power, 0) AS power,
					COALESCE(battery_level, 0) AS battery_level,
					elevation,
					ROW_NUMBER() OVER (PARTITION BY drive_id ORDER BY date) AS rn,
					COUNT(*) OVER (PARTITION BY drive_id) AS total
				FROM positions
				WHERE drive_id = ANY($1)
			)
			SELECT 
				drive_id, date, latitude, longitude, speed, power, battery_level, elevation
			FROM numbered
			WHERE rn = 1 OR rn = total OR rn % GREATEST(1, total / 100) = 0
			ORDER BY drive_id, date
		`
		posRows, posErr = r.db.QueryContext(ctx, posQuery, pq.Array(driveIDs))
	}
	if posErr != nil {
		logger.Errorf("Failed to get batch positions: %v", posErr)
		return nil, posErr
	}
	defer posRows.Close()

	// 按 drive_id 组织轨迹点
	trackMap := make(map[int64][]model.DrivePosition, len(driveIDs))

	for posRows.Next() {
		var (
			driveID      int64
			date         sql.NullTime
			lat, lon     float64
			speed, power int
			batteryLevel int
			elevation    sql.NullInt64
		)

		if err := posRows.Scan(&driveID, &date, &lat, &lon, &speed, &power, &batteryLevel, &elevation); err != nil {
			continue
		}

		pos := model.DrivePosition{
			Latitude:     lat,
			Longitude:    lon,
			Speed:        speed,
			Power:        power,
			BatteryLevel: batteryLevel,
		}
		if date.Valid {
			pos.Date = date.Time
		}
		if elevation.Valid {
			elev := int(elevation.Int64)
			pos.Elevation = &elev
		}

		trackMap[driveID] = append(trackMap[driveID], pos)
	}

	// 按照原始顺序构建结果
	tracks = make([]model.DriveTrack, 0, len(trackMap))
	for _, driveID := range driveIDs {
		if positions, ok := trackMap[driveID]; ok && len(positions) > 0 {
			tracks = append(tracks, model.DriveTrack{
				DriveID:   driveID,
				StartDate: driveStartDates[driveID],
				Positions: positions,
			})
		}
	}

	return tracks, nil
}

// GetStatsSummary 获取驾驶统计摘要
func (r *driveRepository) GetStatsSummary(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.DriveStatsSummary, error) {
	// 构建查询条件
	whereClause := "WHERE car_id = $1 AND end_date IS NOT NULL"
	args := []interface{}{carID}
	argIdx := 2

	if startDate != nil {
		whereClause += fmt.Sprintf(" AND start_date >= $%d", argIdx)
		args = append(args, *startDate)
		argIdx++
	}
	if endDate != nil {
		whereClause += fmt.Sprintf(" AND start_date <= $%d", argIdx)
		args = append(args, *endDate)
		argIdx++
	}

	var (
		wg              sync.WaitGroup
		totalDistance   float64
		maxSpeed        int
		driveCount      int
		medianDistance  float64
		periodDays      int
		statsErr        error
		firstRecordDate sql.NullTime
		modelName       sql.NullString
		marketingName   sql.NullString
		carErr          error
	)

	// 1. 合并总距离、最大速度、行程数、中位数和日期跨度为单次 drives 扫描
	wg.Add(1)
	go func() {
		defer wg.Done()
		aggQuery := fmt.Sprintf(`
			SELECT
				COALESCE(SUM(distance), 0),
				COALESCE(MAX(speed_max), 0),
				COUNT(*),
				COALESCE((percentile_cont(0.5) WITHIN GROUP (ORDER BY distance))::float8, 0),
				GREATEST(COALESCE(EXTRACT(DAY FROM (MAX(start_date) - MIN(start_date)))::int + 1, 1), 1)
			FROM drives
			%s
		`, whereClause)
		if err := r.db.QueryRowContext(ctx, aggQuery, args...).Scan(
			&totalDistance, &maxSpeed, &driveCount, &medianDistance, &periodDays,
		); err != nil {
			logger.Errorf("Failed to get drive stats summary for car %d: %v", carID, err)
			statsErr = err
		}
	}()

	// 2. 获取该车辆首次有记录的日期（仅在指定 endDate 时需要）
	if endDate != nil {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_ = r.db.GetContext(ctx, &firstRecordDate, `SELECT MIN(start_date) FROM drives WHERE car_id = $1 AND end_date IS NOT NULL`, carID)
		}()
	}

	// 3. 车型信息（用于计算每日能耗）
	wg.Add(1)
	go func() {
		defer wg.Done()
		carErr = r.db.QueryRowContext(ctx, "SELECT model, marketing_name FROM cars WHERE id=$1", carID).Scan(&modelName, &marketingName)
	}()

	wg.Wait()
	if statsErr != nil {
		return nil, statsErr
	}
	if carErr != nil {
		return nil, carErr
	}

	// 计算统计天数
	var daysInPeriod int
	if endDate != nil {
		actualStartDate := firstRecordDate.Time
		if startDate != nil && startDate.After(actualStartDate) {
			actualStartDate = *startDate
		}
		duration := endDate.Sub(actualStartDate)
		daysInPeriod = int(duration.Hours()/24) + 1
		if daysInPeriod < 1 {
			daysInPeriod = 1
		}
	} else {
		daysInPeriod = periodDays
		if daysInPeriod < 1 {
			daysInPeriod = 1
		}
	}

	avgDailyDistance := 0.0
	extrapolatedMonthlyKm := 0.0
	extrapolatedAnnualKm := 0.0
	if daysInPeriod > 0 {
		avgDailyDistance = totalDistance / float64(daysInPeriod)
		extrapolatedMonthlyKm = avgDailyDistance * (365.0 / 12.0)
		extrapolatedAnnualKm = avgDailyDistance * 365.0
	}

	daily := []model.DailyDriveStat{}
	dailyQuery := fmt.Sprintf(`
		SELECT to_char(start_date + interval '8 hours', 'YYYY-MM-DD') AS date,
			COUNT(*) AS count, COALESCE(SUM(distance),0) AS distance,
			COALESCE(SUM(duration_min),0) AS duration,
			CASE WHEN BOOL_AND(COALESCE(start_ideal_range_km >= end_ideal_range_km, false))
				THEN SUM(start_ideal_range_km-end_ideal_range_km) * $%d::float8 / NULLIF(SUM(distance),0)
			END AS efficiency
		FROM drives %s GROUP BY 1 ORDER BY 1
	`, argIdx, whereClause)
	factor := getEfficiencyByModel(modelName.String, marketingName.String) * 1000
	if err := r.db.SelectContext(ctx, &daily, dailyQuery, append(args, factor)...); err != nil {
		return nil, err
	}
	return &model.DriveStatsSummary{
		DailyStats:            daily,
		TotalDistance:         totalDistance,
		MedianDistance:        medianDistance,
		AvgDailyDistance:      avgDailyDistance,
		MaxSpeed:              maxSpeed,
		DriveCount:            driveCount,
		DaysInPeriod:          daysInPeriod,
		ExtrapolatedMonthlyKm: extrapolatedMonthlyKm,
		ExtrapolatedAnnualKm:  extrapolatedAnnualKm,
	}, nil
}

// GetSpeedHistogram 获取速度直方图数据
func (r *driveRepository) GetSpeedHistogram(ctx context.Context, carID int16, startDate, endDate *time.Time) ([]model.SpeedHistogramItem, error) {
	// 构建时间筛选条件
	timeFilter := ""
	args := []interface{}{carID}
	argIdx := 2

	if startDate != nil {
		timeFilter += fmt.Sprintf(" AND p.date >= $%d", argIdx)
		args = append(args, *startDate)
		argIdx++
	}
	if endDate != nil {
		timeFilter += fmt.Sprintf(" AND p.date <= $%d", argIdx)
		args = append(args, *endDate)
		argIdx++
	}

	// 参考 Grafana 的 SQL 查询；过滤 p.drive_id IS NOT NULL 跳过所有停车记录的大分区排序
	query := fmt.Sprintf(`
		WITH drivedata AS (
			SELECT
				ROUND(p.speed::numeric / 10, 0) * 10 AS speed_section,
				EXTRACT(EPOCH FROM (LEAD(p.date) OVER (PARTITION BY p.drive_id ORDER BY p.date) - p.date)) AS seconds_elapsed
			FROM positions p
			WHERE p.car_id = $1 AND p.drive_id IS NOT NULL %s AND p.ideal_battery_range_km IS NOT NULL
		)
		SELECT 
			speed_section AS speed,
			SUM(seconds_elapsed) * 100 / NULLIF(SUM(SUM(seconds_elapsed)) OVER (), 0) AS elapsed,
			SUM(seconds_elapsed) AS time_seconds
		FROM drivedata
		WHERE speed_section > 0
		GROUP BY speed_section
		ORDER BY speed_section
	`, timeFilter)

	rows, err := r.db.QueryxContext(ctx, query, args...)
	if err != nil {
		logger.Errorf("Failed to get speed histogram for car %d: %v", carID, err)
		return nil, err
	}
	defer rows.Close()

	var items []model.SpeedHistogramItem
	for rows.Next() {
		var item struct {
			Speed       sql.NullInt64   `db:"speed"`
			Elapsed     sql.NullFloat64 `db:"elapsed"`
			TimeSeconds sql.NullFloat64 `db:"time_seconds"`
		}

		if err := rows.StructScan(&item); err != nil {
			continue
		}

		histItem := model.SpeedHistogramItem{
			Speed:       int(item.Speed.Int64),
			Elapsed:     item.Elapsed.Float64,
			TimeSeconds: item.TimeSeconds.Float64,
		}

		items = append(items, histItem)
	}

	return items, nil
}

// GetDriveSpeedHistogram 获取单次驾驶的速度直方图数据
func (r *driveRepository) GetDriveSpeedHistogram(ctx context.Context, driveID int64) ([]model.SpeedHistogramItem, error) {
	// 参考 Grafana 的 SQL 查询，针对单次驾驶
	query := `
		WITH drivedata AS (
			SELECT
				ROUND(p.speed::numeric / 10, 0) * 10 AS speed_section,
				EXTRACT(EPOCH FROM (LEAD(p.date) OVER (ORDER BY p.date) - p.date)) AS seconds_elapsed,
				EXTRACT(EPOCH FROM (d.end_date - d.start_date)) AS duration
			FROM positions p
			JOIN drives d ON d.id = p.drive_id
			WHERE p.drive_id = $1
		)
		SELECT 
			speed_section AS speed,
			SUM(seconds_elapsed) * 100 / NULLIF(MAX(duration), 0) AS elapsed,
			SUM(seconds_elapsed) AS time_seconds
		FROM drivedata
		WHERE speed_section > 0
		GROUP BY speed_section
		ORDER BY speed_section
	`

	rows, err := r.db.QueryxContext(ctx, query, driveID)
	if err != nil {
		logger.Errorf("Failed to get drive speed histogram for drive %d: %v", driveID, err)
		return nil, err
	}
	defer rows.Close()

	var items []model.SpeedHistogramItem
	for rows.Next() {
		var item struct {
			Speed       sql.NullInt64   `db:"speed"`
			Elapsed     sql.NullFloat64 `db:"elapsed"`
			TimeSeconds sql.NullFloat64 `db:"time_seconds"`
		}

		if err := rows.StructScan(&item); err != nil {
			continue
		}

		histItem := model.SpeedHistogramItem{
			Speed:       int(item.Speed.Int64),
			Elapsed:     item.Elapsed.Float64,
			TimeSeconds: item.TimeSeconds.Float64,
		}

		items = append(items, histItem)
	}

	return items, nil
}
