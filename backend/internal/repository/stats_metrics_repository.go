package repository

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"sort"
	"time"

	"teslamate-cyberui/internal/logger"
	"teslamate-cyberui/internal/model"
)

func (r *statsRepository) resolveCarEfficiency(ctx context.Context, carID int16) float64 {
	var carModel, carMarketingName sql.NullString
	var carDBEff sql.NullFloat64
	if err := r.db.QueryRowxContext(ctx, `SELECT model, marketing_name, efficiency FROM cars WHERE id = $1`, carID).
		Scan(&carModel, &carMarketingName, &carDBEff); err == nil {
		if carDBEff.Valid && carDBEff.Float64 > 0.05 && carDBEff.Float64 < 0.5 {
			return carDBEff.Float64
		}
		if carModel.Valid {
			mkt := ""
			if carMarketingName.Valid {
				mkt = carMarketingName.String
			}
			return getEfficiencyByModel(carModel.String, mkt)
		}
	}
	return getEfficiencyByModel("", "")
}

// GetTempEfficiency 获取室外温度 × 能耗分布（5°C 分箱，含四分位区间）
func (r *statsRepository) GetTempEfficiency(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.TempEfficiencyStats, error) {
	stats := &model.TempEfficiencyStats{Bins: []model.TempEfficiencyBin{}}
	carEffWh := r.resolveCarEfficiency(ctx, carID) * 1000.0

	where := `WHERE car_id = $1
		AND distance >= 2
		AND outside_temp_avg IS NOT NULL
		AND start_ideal_range_km IS NOT NULL
		AND end_ideal_range_km IS NOT NULL
		AND start_ideal_range_km > end_ideal_range_km`
	args := []interface{}{carID}
	argIdx := 2
	if startDate != nil {
		where += fmt.Sprintf(" AND start_date >= $%d", argIdx)
		args = append(args, *startDate)
		argIdx++
	}
	if endDate != nil {
		where += fmt.Sprintf(" AND start_date <= $%d", argIdx)
		args = append(args, *endDate)
		argIdx++
	}

	query := fmt.Sprintf(`
		WITH samples AS (
			SELECT
				(FLOOR(outside_temp_avg / 5.0) * 5)::int AS temp_bin,
				distance,
				(start_ideal_range_km - end_ideal_range_km) AS range_used,
				((start_ideal_range_km - end_ideal_range_km) * $%d / distance) AS eff
			FROM drives
			%s
		)
		SELECT
			temp_bin,
			COUNT(*) AS count,
			COALESCE(SUM(distance), 0) AS total_distance,
			PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY eff) AS median_eff,
			PERCENTILE_CONT(0.25) WITHIN GROUP (ORDER BY eff) AS p25_eff,
			PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY eff) AS p75_eff,
			CASE WHEN SUM(distance) > 0 THEN SUM(range_used) * $%d / SUM(distance) ELSE 0 END AS avg_eff
		FROM samples
		WHERE eff > 40 AND eff < 500
		GROUP BY temp_bin
		ORDER BY temp_bin ASC
	`, argIdx, where, argIdx)
	args = append(args, carEffWh)

	rows, err := r.db.QueryxContext(ctx, query, args...)
	if err != nil {
		logger.Errorf("Failed to get temp efficiency: %v", err)
		return nil, err
	}
	defer rows.Close()

	var totalDist, weightedEff float64
	bestIdx := -1
	var coldDist, coldWeighted float64
	for rows.Next() {
		var row struct {
			TempBin       int     `db:"temp_bin"`
			Count         int     `db:"count"`
			TotalDistance float64 `db:"total_distance"`
			MedianEff     float64 `db:"median_eff"`
			P25Eff        float64 `db:"p25_eff"`
			P75Eff        float64 `db:"p75_eff"`
			AvgEff        float64 `db:"avg_eff"`
		}
		if err := rows.StructScan(&row); err != nil {
			continue
		}
		bin := model.TempEfficiencyBin{
			TempBin:          row.TempBin,
			Count:            row.Count,
			TotalDistance:    math.Round(row.TotalDistance*10) / 10,
			MedianEfficiency: math.Round(row.MedianEff*10) / 10,
			P25Efficiency:    math.Round(row.P25Eff*10) / 10,
			P75Efficiency:    math.Round(row.P75Eff*10) / 10,
			AvgEfficiency:    math.Round(row.AvgEff*10) / 10,
		}
		stats.Bins = append(stats.Bins, bin)
		totalDist += row.TotalDistance
		weightedEff += row.TotalDistance * row.AvgEff
		if row.TempBin <= 0 {
			coldDist += row.TotalDistance
			coldWeighted += row.TotalDistance * row.AvgEff
		}
		if row.Count >= 2 || bestIdx == -1 {
			if bestIdx == -1 || bin.MedianEfficiency < stats.Bins[bestIdx].MedianEfficiency {
				bestIdx = len(stats.Bins) - 1
			}
		}
	}

	if totalDist > 0 {
		stats.OverallAvgEfficiency = math.Round((weightedEff/totalDist)*10) / 10
	}
	if bestIdx >= 0 {
		b := stats.Bins[bestIdx].TempBin
		stats.BestTempBin = &b
		stats.BestEfficiency = stats.Bins[bestIdx].MedianEfficiency
		if coldDist > 0 && stats.BestEfficiency > 0 {
			coldAvg := coldWeighted / coldDist
			penalty := math.Round(((coldAvg-stats.BestEfficiency)/stats.BestEfficiency)*1000) / 10
			if penalty > 0 {
				stats.ColdPenaltyPercent = &penalty
			}
		}
	}

	return stats, nil
}

// GetDCChargingCurve 获取历史 DC 快充功率包络（按 SoC%）
func (r *statsRepository) GetDCChargingCurve(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.DCChargingCurveStats, error) {
	stats := &model.DCChargingCurveStats{
		Envelope: []model.DCChargingCurvePoint{},
		Sessions: []model.DCChargingSession{},
	}

	where := `WHERE cp.car_id = $1 AND cp.end_date IS NOT NULL`
	args := []interface{}{carID}
	argIdx := 2
	if startDate != nil {
		where += fmt.Sprintf(" AND cp.start_date >= $%d", argIdx)
		args = append(args, *startDate)
		argIdx++
	}
	if endDate != nil {
		where += fmt.Sprintf(" AND cp.start_date <= $%d", argIdx)
		args = append(args, *endDate)
		argIdx++
	}

	// 1. 找出 DC 快充会话（最大功率 >= 25 kW 或 无交流相位）并按 5% SoC 分箱求包络
	envQuery := fmt.Sprintf(`
		WITH dc_sessions AS (
			SELECT cp.id, cp.start_date, cp.duration_min, cp.start_battery_level, cp.end_battery_level
			FROM charging_processes cp
			%s
			AND EXISTS (
				SELECT 1 FROM charges c
				WHERE c.charging_process_id = cp.id
					AND c.charger_power >= 25
					AND (c.charger_phases IS NULL OR c.charger_phases = 0)
			)
		),
		per_session_bucket AS (
			SELECT
				c.charging_process_id,
				(FLOOR(c.battery_level / 5.0) * 5)::int AS soc_bin,
				AVG(c.charger_power)::float8 AS avg_power,
				MAX(c.charger_power)::float8 AS max_power
			FROM charges c
			JOIN dc_sessions ds ON ds.id = c.charging_process_id
			WHERE c.battery_level BETWEEN 0 AND 100
				AND c.charger_power > 0
			GROUP BY c.charging_process_id, soc_bin
		)
		SELECT
			soc_bin,
			PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY avg_power) AS median_power,
			MAX(max_power) AS max_power,
			MIN(avg_power) AS min_power,
			COUNT(*) AS sample_count
		FROM per_session_bucket
		GROUP BY soc_bin
		ORDER BY soc_bin ASC
	`, where)

	rows, err := r.db.QueryxContext(ctx, envQuery, args...)
	if err != nil {
		logger.Errorf("Failed to get DC charging envelope: %v", err)
		return nil, err
	}
	defer rows.Close()

	var peakPower float64
	peakIdx := -1
	for rows.Next() {
		var row struct {
			SocBin      int     `db:"soc_bin"`
			MedianPower float64 `db:"median_power"`
			MaxPower    float64 `db:"max_power"`
			MinPower    float64 `db:"min_power"`
			SampleCount int     `db:"sample_count"`
		}
		if err := rows.StructScan(&row); err != nil {
			continue
		}
		pt := model.DCChargingCurvePoint{
			Soc:         row.SocBin,
			MedianPower: math.Round(row.MedianPower*10) / 10,
			MaxPower:    math.Round(row.MaxPower*10) / 10,
			MinPower:    math.Round(row.MinPower*10) / 10,
			SampleCount: row.SampleCount,
		}
		stats.Envelope = append(stats.Envelope, pt)
		if pt.MaxPower > peakPower {
			peakPower = pt.MaxPower
		}
		if peakIdx == -1 || pt.MedianPower > stats.Envelope[peakIdx].MedianPower {
			peakIdx = len(stats.Envelope) - 1
		}
	}
	stats.PeakPower = math.Round(peakPower*10) / 10

	// 找到显著降功率拐点（峰值后首次跌破峰值 75%）
	if peakIdx >= 0 && stats.Envelope[peakIdx].MedianPower > 0 {
		threshold := stats.Envelope[peakIdx].MedianPower * 0.75
		for i := peakIdx + 1; i < len(stats.Envelope); i++ {
			if stats.Envelope[i].MedianPower <= threshold {
				taper := stats.Envelope[i].Soc
				stats.TaperSoc = &taper
				break
			}
		}
	}

	// 2. 拉取最近最多 6 次 DC 会话用于叠加历史曲线，并统计总会话数与估算 10→80% 时长
	sessionQuery := fmt.Sprintf(`
		WITH dc_sessions AS (
			SELECT
				cp.id,
				cp.start_date,
				COALESCE(cp.duration_min, 0) AS duration_min,
				COALESCE(cp.start_battery_level, 0) AS start_soc,
				COALESCE(cp.end_battery_level, 0) AS end_soc,
				MAX(c.charger_power) AS peak_power
			FROM charging_processes cp
			JOIN charges c ON c.charging_process_id = cp.id
			%s
				AND (c.charger_phases IS NULL OR c.charger_phases = 0)
			GROUP BY cp.id, cp.start_date, cp.duration_min, cp.start_battery_level, cp.end_battery_level
			HAVING MAX(c.charger_power) >= 25
			ORDER BY cp.start_date DESC
		)
		SELECT id, start_date, duration_min, start_soc, end_soc, peak_power FROM dc_sessions
	`, where)

	sRows, err := r.db.QueryxContext(ctx, sessionQuery, args...)
	if err == nil {
		defer sRows.Close()
		var recentIDs []int64
		sessionMeta := make(map[int64]*model.DCChargingSession)
		var estSum float64
		var estCount int
		for sRows.Next() {
			var s struct {
				ID          int64     `db:"id"`
				StartDate   time.Time `db:"start_date"`
				DurationMin int       `db:"duration_min"`
				StartSoc    int       `db:"start_soc"`
				EndSoc      int       `db:"end_soc"`
				PeakPower   float64   `db:"peak_power"`
			}
			if err := sRows.StructScan(&s); err != nil {
				continue
			}
			stats.SessionCount++
			if s.StartSoc <= 25 && s.EndSoc >= 75 && s.EndSoc > s.StartSoc && s.DurationMin > 5 {
				est := float64(s.DurationMin) * 70.0 / float64(s.EndSoc-s.StartSoc)
				estSum += est
				estCount++
			}
			if len(recentIDs) < 6 {
				recentIDs = append(recentIDs, s.ID)
				sessionMeta[s.ID] = &model.DCChargingSession{
					ChargeID:  s.ID,
					Date:      s.StartDate.Format("2006-01-02"),
					PeakPower: math.Round(s.PeakPower*10) / 10,
					Points:    []model.DCChargingSessionPoint{},
				}
			}
		}
		if estCount > 0 {
			avg := int(math.Round(estSum / float64(estCount)))
			stats.Avg10To80Min = &avg
		}
		for _, id := range recentIDs {
			pRows, pErr := r.db.QueryxContext(ctx, `
				SELECT (FLOOR(battery_level / 5.0) * 5)::int AS soc, AVG(charger_power)::float8 AS power
				FROM charges
				WHERE charging_process_id = $1 AND battery_level BETWEEN 0 AND 100 AND charger_power > 0
				GROUP BY soc
				ORDER BY soc ASC
			`, id)
			if pErr != nil {
				continue
			}
			sess := sessionMeta[id]
			for pRows.Next() {
				var pt struct {
					Soc   int     `db:"soc"`
					Power float64 `db:"power"`
				}
				if err := pRows.StructScan(&pt); err == nil {
					sess.Points = append(sess.Points, model.DCChargingSessionPoint{
						Soc:   pt.Soc,
						Power: math.Round(pt.Power*10) / 10,
					})
				}
			}
			pRows.Close()
			if len(sess.Points) >= 2 {
				stats.Sessions = append(stats.Sessions, *sess)
			}
		}
	}

	return stats, nil
}

// GetSleepHealth 获取近 N 天车辆状态占比、每日休眠健康度与停放掉电事件
func (r *statsRepository) GetSleepHealth(ctx context.Context, carID int16, days int) (*model.SleepHealthStats, error) {
	if days < 7 || days > 90 {
		days = 30
	}
	now := time.Now().UTC()
	since := now.AddDate(0, 0, -days)
	carEff := r.resolveCarEfficiency(ctx, carID)

	stats := &model.SleepHealthStats{
		Days:        days,
		Breakdown:   []model.StateBreakdownItem{},
		Daily:       []model.DailySleepStat{},
		DrainEvents: []model.VampireDrainEvent{},
	}

	// 1. 状态汇总（drives + charging_processes + states）
	var driveMin, chargeMin float64
	_ = r.db.GetContext(ctx, &driveMin, `
		SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (LEAST(COALESCE(end_date, NOW()), $3) - GREATEST(start_date, $2))) / 60.0), 0)
		FROM drives
		WHERE car_id = $1 AND start_date < $3 AND COALESCE(end_date, NOW()) > $2
	`, carID, since, now)

	_ = r.db.GetContext(ctx, &chargeMin, `
		SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (LEAST(COALESCE(end_date, NOW()), $3) - GREATEST(start_date, $2))) / 60.0), 0)
		FROM charging_processes
		WHERE car_id = $1 AND start_date < $3 AND COALESCE(end_date, NOW()) > $2
	`, carID, since, now)

	stateMins := map[string]float64{
		"asleep":   0,
		"online":   0,
		"offline":  0,
		"driving":  math.Max(0, driveMin),
		"charging": math.Max(0, chargeMin),
	}

	sRows, err := r.db.QueryxContext(ctx, `
		SELECT
			state,
			COALESCE(SUM(EXTRACT(EPOCH FROM (LEAST(COALESCE(end_date, NOW()), $3) - GREATEST(start_date, $2))) / 60.0), 0) AS mins
		FROM states
		WHERE car_id = $1 AND start_date < $3 AND COALESCE(end_date, NOW()) > $2
		GROUP BY state
	`, carID, since, now)
	if err == nil {
		defer sRows.Close()
		for sRows.Next() {
			var row struct {
				State string  `db:"state"`
				Mins  float64 `db:"mins"`
			}
			if err := sRows.StructScan(&row); err == nil {
				switch row.State {
				case "asleep":
					stateMins["asleep"] += math.Max(0, row.Mins)
				case "online":
					stateMins["online"] += math.Max(0, row.Mins)
				case "offline":
					stateMins["offline"] += math.Max(0, row.Mins)
				}
			}
		}
	}

	// states.online 在 TeslaMate 中包含驾驶与充电时段，扣除后代表纯停放唤醒/哨兵时长
	if stateMins["online"] > driveMin+chargeMin {
		stateMins["online"] -= driveMin + chargeMin
	} else {
		stateMins["online"] = math.Max(0, stateMins["online"]*0.25)
	}

	totalMin := 0.0
	for _, m := range stateMins {
		totalMin += m
	}
	order := []string{"asleep", "driving", "charging", "online", "offline"}
	for _, st := range order {
		pct := 0.0
		if totalMin > 0 {
			pct = math.Round((stateMins[st]/totalMin)*1000) / 10
		}
		stats.Breakdown = append(stats.Breakdown, model.StateBreakdownItem{
			State:   st,
			Minutes: math.Round(stateMins[st]),
			Percent: pct,
		})
	}
	if totalMin > 0 {
		stats.SleepPercent = math.Round((stateMins["asleep"]/totalMin)*1000) / 10
	}

	// 2. 停放间隔掉电分析（相邻行程/充电之间的静置段）
	drainQuery := `
		WITH events AS (
			SELECT
				start_date,
				end_date,
				start_battery_level,
				end_battery_level,
				start_ideal_range_km,
				end_ideal_range_km,
				COALESCE(g.name, a.display_name, '') AS location
			FROM drives d
			LEFT JOIN geofences g ON d.end_geofence_id = g.id
			LEFT JOIN addresses a ON d.end_address_id = a.id
			WHERE d.car_id = $1 AND d.end_date IS NOT NULL AND d.start_date >= $2 - INTERVAL '2 days'
			UNION ALL
			SELECT
				cp.start_date,
				cp.end_date,
				cp.start_battery_level,
				cp.end_battery_level,
				cp.start_ideal_range_km,
				cp.end_ideal_range_km,
				COALESCE(g.name, a.display_name, '') AS location
			FROM charging_processes cp
			LEFT JOIN geofences g ON cp.geofence_id = g.id
			LEFT JOIN addresses a ON cp.address_id = a.id
			WHERE cp.car_id = $1 AND cp.end_date IS NOT NULL AND cp.start_date >= $2 - INTERVAL '2 days'
		),
		gaps AS (
			SELECT
				end_date AS park_start,
				LEAD(start_date) OVER (ORDER BY start_date) AS park_end,
				end_battery_level AS soc_before,
				LEAD(start_battery_level) OVER (ORDER BY start_date) AS soc_after,
				end_ideal_range_km AS range_before,
				LEAD(start_ideal_range_km) OVER (ORDER BY start_date) AS range_after,
				location
			FROM events
		)
		SELECT
			park_start,
			park_end,
			EXTRACT(EPOCH FROM (park_end - park_start)) / 3600.0 AS hours,
			COALESCE(soc_before - soc_after, 0) AS soc_lost,
			COALESCE(range_before - range_after, 0) AS range_lost,
			location
		FROM gaps
		WHERE park_end IS NOT NULL
			AND park_end >= $2
			AND park_end > park_start + INTERVAL '2 hours'
			AND soc_before IS NOT NULL
			AND soc_after IS NOT NULL
			AND soc_before >= soc_after
		ORDER BY park_start ASC
	`

	loc := time.FixedZone("CST", 8*3600)
	if tz, err := time.LoadLocation("Asia/Shanghai"); err == nil {
		loc = tz
	}
	dailyDrain := make(map[string]struct {
		soc   float64
		hours float64
	})

	dRows, dErr := r.db.QueryxContext(ctx, drainQuery, carID, since)
	if dErr == nil {
		defer dRows.Close()
		for dRows.Next() {
			var g struct {
				ParkStart time.Time `db:"park_start"`
				ParkEnd   time.Time `db:"park_end"`
				Hours     float64   `db:"hours"`
				SocLost   int       `db:"soc_lost"`
				RangeLost float64   `db:"range_lost"`
				Location  string    `db:"location"`
			}
			if err := dRows.StructScan(&g); err != nil {
				continue
			}
			dayKey := g.ParkEnd.In(loc).Format("2006-01-02")
			entry := dailyDrain[dayKey]
			entry.soc += float64(g.SocLost)
			entry.hours += g.Hours
			dailyDrain[dayKey] = entry

			energyLost := math.Max(0, g.RangeLost*carEff)
			stats.TotalVampireKwh += energyLost
			if g.SocLost >= 2 && g.Hours >= 2 {
				stats.DrainEvents = append(stats.DrainEvents, model.VampireDrainEvent{
					StartDate:     g.ParkStart.Format(time.RFC3339),
					EndDate:       g.ParkEnd.Format(time.RFC3339),
					DurationHours: math.Round(g.Hours*10) / 10,
					SocLost:       g.SocLost,
					DrainPerHour:  math.Round((float64(g.SocLost)/g.Hours)*100) / 100,
					EnergyLostKwh: math.Round(energyLost*100) / 100,
					Location:      g.Location,
				})
			}
		}
	}
	stats.TotalVampireKwh = math.Round(stats.TotalVampireKwh*10) / 10

	// 按掉电量降序保留最多 8 条显著事件
	sort.Slice(stats.DrainEvents, func(i, j int) bool {
		return stats.DrainEvents[i].SocLost > stats.DrainEvents[j].SocLost
	})
	if len(stats.DrainEvents) > 8 {
		stats.DrainEvents = stats.DrainEvents[:8]
	}

	// 3. 每日休眠率（按日拆分 states；TeslaMate 存储 UTC timestamp without time zone）
	dailySleepPct := make(map[string]float64)
	dsRows, dsErr := r.db.QueryxContext(ctx, `
		SELECT
			to_char(timezone('Asia/Shanghai', timezone('UTC', start_date)), 'YYYY-MM-DD') AS day,
			SUM(CASE WHEN state IN ('asleep', 'offline') THEN EXTRACT(EPOCH FROM (COALESCE(end_date, NOW()) - start_date)) ELSE 0 END) AS sleep_sec,
			SUM(EXTRACT(EPOCH FROM (COALESCE(end_date, NOW()) - start_date))) AS total_sec
		FROM states
		WHERE car_id = $1 AND start_date >= $2
		GROUP BY day
	`, carID, since)
	if dsErr == nil {
		defer dsRows.Close()
		for dsRows.Next() {
			var row struct {
				Day      string  `db:"day"`
				SleepSec float64 `db:"sleep_sec"`
				TotalSec float64 `db:"total_sec"`
			}
			if err := dsRows.StructScan(&row); err == nil && row.TotalSec > 0 {
				dailySleepPct[row.Day] = math.Round((row.SleepSec/row.TotalSec)*1000) / 10
			}
		}
	}

	// 构建连续 N 天 Tracker 数组
	todayLocal := now.In(loc)
	var sumDrain float64
	var activeDays int
	for i := days - 1; i >= 0; i-- {
		dayStr := todayLocal.AddDate(0, 0, -i).Format("2006-01-02")
		sleepPct, hasSleep := dailySleepPct[dayStr]
		drain, hasDrain := dailyDrain[dayStr]
		status := "healthy"
		drainRate := 0.0
		if drain.hours > 0 {
			drainRate = math.Round((drain.soc/drain.hours)*100) / 100
		}
		if !hasSleep && !hasDrain {
			status = "nodata"
		} else if drain.soc >= 2.5 || drainRate >= 0.25 {
			status = "drain"
			stats.AwakeDays++
		} else if drain.soc >= 1.0 || (hasSleep && sleepPct < 55) {
			status = "awake"
		}
		if hasSleep || hasDrain {
			sumDrain += drain.soc
			activeDays++
		}
		stats.Daily = append(stats.Daily, model.DailySleepStat{
			Date:         dayStr,
			SleepPercent: sleepPct,
			ParkedHours:  math.Round(drain.hours*10) / 10,
			DrainSoc:     math.Round(drain.soc*10) / 10,
			DrainPerHour: drainRate,
			Status:       status,
		})
	}
	if activeDays > 0 {
		stats.AvgDailyDrainSoc = math.Round((sumDrain/float64(activeDays))*100) / 100
	}

	return stats, nil
}

// GetChargingMix 获取 AC/DC 充电结构、电网损耗效率与百公里电费
func (r *statsRepository) GetChargingMix(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.ChargingMixStats, error) {
	source, err := chargeSource(ctx, r.db)
	if err != nil {
		return nil, err
	}

	stats := &model.ChargingMixStats{}
	where := "WHERE cp.car_id = $1"
	args := []interface{}{carID}
	argIdx := 2
	if startDate != nil {
		where += fmt.Sprintf(" AND cp.start_date >= $%d", argIdx)
		args = append(args, *startDate)
		argIdx++
	}
	if endDate != nil {
		where += fmt.Sprintf(" AND cp.start_date <= $%d", argIdx)
		args = append(args, *endDate)
		argIdx++
	}

	query := fmt.Sprintf(`
		WITH classified AS (
			SELECT
				cp.id,
				COALESCE(cp.charge_energy_added, 0) AS energy_added,
				GREATEST(COALESCE(cp.charge_energy_used, 0), COALESCE(cp.charge_energy_added, 0)) AS energy_used,
				COALESCE(cp.duration_min, 0) AS duration_min,
				cp.display_cost,
				CASE WHEN NULLIF((
					SELECT mode() WITHIN GROUP (ORDER BY c.charger_phases)
					FROM charges c
					WHERE c.charging_process_id = cp.id
				), 0) IS NULL THEN 'DC' ELSE 'AC' END AS charge_type
			FROM %s
			%s
		)
		SELECT
			charge_type,
			COUNT(*) AS count,
			COALESCE(SUM(energy_added), 0) AS energy_added,
			COALESCE(SUM(energy_used), 0) AS energy_used,
			COALESCE(SUM(duration_min), 0) AS duration_min,
			COALESCE(SUM(display_cost), 0) AS cost,
			COUNT(display_cost) AS priced_count
		FROM classified
		GROUP BY charge_type
	`, source, where)

	rows, err := r.db.QueryxContext(ctx, query, args...)
	if err != nil {
		logger.Errorf("Failed to get charging mix: %v", err)
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var row struct {
			ChargeType  string  `db:"charge_type"`
			Count       int     `db:"count"`
			EnergyAdded float64 `db:"energy_added"`
			EnergyUsed  float64 `db:"energy_used"`
			DurationMin int     `db:"duration_min"`
			Cost        float64 `db:"cost"`
			PricedCount int     `db:"priced_count"`
		}
		if err := rows.StructScan(&row); err != nil {
			continue
		}
		if row.ChargeType == "DC" {
			stats.DcCount = row.Count
			stats.DcEnergyAdded = math.Round(row.EnergyAdded*10) / 10
			stats.DcEnergyUsed = math.Round(row.EnergyUsed*10) / 10
			stats.DcDurationMin = row.DurationMin
			stats.DcCost = math.Round(row.Cost*100) / 100
		} else {
			stats.AcCount = row.Count
			stats.AcEnergyAdded = math.Round(row.EnergyAdded*10) / 10
			stats.AcEnergyUsed = math.Round(row.EnergyUsed*10) / 10
			stats.AcDurationMin = row.DurationMin
			stats.AcCost = math.Round(row.Cost*100) / 100
		}
		stats.TotalCount += row.Count
		stats.PricedCount += row.PricedCount
	}

	stats.TotalEnergyAdded = math.Round((stats.AcEnergyAdded+stats.DcEnergyAdded)*10) / 10
	stats.TotalEnergyUsed = math.Round((stats.AcEnergyUsed+stats.DcEnergyUsed)*10) / 10
	stats.EnergyLossKwh = math.Round(math.Max(0, stats.TotalEnergyUsed-stats.TotalEnergyAdded)*10) / 10
	stats.TotalCost = math.Round((stats.AcCost+stats.DcCost)*100) / 100
	if stats.TotalEnergyUsed > 0 {
		stats.ChargingEfficiencyPct = math.Round((stats.TotalEnergyAdded/stats.TotalEnergyUsed)*1000) / 10
	}

	// 同时间段总行驶里程，用于估算百公里电费
	driveWhere := "WHERE car_id = $1"
	driveArgs := []interface{}{carID}
	dIdx := 2
	if startDate != nil {
		driveWhere += fmt.Sprintf(" AND start_date >= $%d", dIdx)
		driveArgs = append(driveArgs, *startDate)
		dIdx++
	}
	if endDate != nil {
		driveWhere += fmt.Sprintf(" AND start_date <= $%d", dIdx)
		driveArgs = append(driveArgs, *endDate)
	}
	var totalDist float64
	_ = r.db.GetContext(ctx, &totalDist, fmt.Sprintf(`SELECT COALESCE(SUM(distance), 0) FROM drives %s`, driveWhere), driveArgs...)
	stats.TotalDistanceKm = math.Round(totalDist*10) / 10

	if stats.PricedCount > 0 && stats.TotalCost > 0 {
		if stats.TotalEnergyAdded > 0 {
			v := math.Round((stats.TotalCost/stats.TotalEnergyAdded)*100) / 100
			stats.AvgCostPerKwh = &v
		}
		if stats.AcEnergyAdded > 0 && stats.AcCost > 0 {
			v := math.Round((stats.AcCost/stats.AcEnergyAdded)*100) / 100
			stats.AcCostPerKwh = &v
		}
		if stats.DcEnergyAdded > 0 && stats.DcCost > 0 {
			v := math.Round((stats.DcCost/stats.DcEnergyAdded)*100) / 100
			stats.DcCostPerKwh = &v
		}
		if stats.TotalDistanceKm >= 10 {
			v := math.Round((stats.TotalCost/stats.TotalDistanceKm*100)*100) / 100
			stats.CostPer100Km = &v
		}
	}

	return stats, nil
}

// GetHabits 获取 7×24 用车与充电习惯热力图
func (r *statsRepository) GetHabits(ctx context.Context, carID int16, startDate, endDate *time.Time) (*model.HabitHeatmapStats, error) {
	stats := &model.HabitHeatmapStats{
		DriveCells:  []model.HabitCell{},
		ChargeCells: []model.HabitCell{},
	}

	buildWhere := func(col string) (string, []interface{}) {
		w := "WHERE car_id = $1"
		a := []interface{}{carID}
		idx := 2
		if startDate != nil {
			w += fmt.Sprintf(" AND %s >= $%d", col, idx)
			a = append(a, *startDate)
			idx++
		}
		if endDate != nil {
			w += fmt.Sprintf(" AND %s <= $%d", col, idx)
			a = append(a, *endDate)
		}
		return w, a
	}

	// 1. 驾驶 7×24（ISODOW: 1=周一..7=周日 -> 0..6；TeslaMate 存储 UTC timestamp without time zone）
	dWhere, dArgs := buildWhere("start_date")
	dRows, err := r.db.QueryxContext(ctx, fmt.Sprintf(`
		SELECT
			(EXTRACT(ISODOW FROM timezone('Asia/Shanghai', timezone('UTC', start_date)))::int - 1) AS day,
			EXTRACT(HOUR FROM timezone('Asia/Shanghai', timezone('UTC', start_date)))::int AS hour,
			COUNT(*) AS count,
			COALESCE(SUM(distance), 0) AS value
		FROM drives
		%s
		GROUP BY day, hour
		ORDER BY day, hour
	`, dWhere), dArgs...)
	if err != nil {
		logger.Errorf("Failed to get drive habits: %v", err)
		return nil, err
	}
	defer dRows.Close()

	peakCount := 0
	for dRows.Next() {
		var c model.HabitCell
		if err := dRows.StructScan(&c); err != nil {
			continue
		}
		c.Value = math.Round(c.Value*10) / 10
		stats.DriveCells = append(stats.DriveCells, c)
		stats.TotalDrives += c.Count
		if c.Count > peakCount {
			peakCount = c.Count
			d, h := c.Day, c.Hour
			stats.PeakDriveDay = &d
			stats.PeakDriveHour = &h
		}
	}

	// 2. 充电 7×24
	cWhere, cArgs := buildWhere("start_date")
	cRows, err := r.db.QueryxContext(ctx, fmt.Sprintf(`
		SELECT
			(EXTRACT(ISODOW FROM timezone('Asia/Shanghai', timezone('UTC', start_date)))::int - 1) AS day,
			EXTRACT(HOUR FROM timezone('Asia/Shanghai', timezone('UTC', start_date)))::int AS hour,
			COUNT(*) AS count,
			COALESCE(SUM(charge_energy_added), 0) AS value
		FROM charging_processes
		%s
		GROUP BY day, hour
		ORDER BY day, hour
	`, cWhere), cArgs...)
	if err != nil {
		logger.Errorf("Failed to get charge habits: %v", err)
		return nil, err
	}
	defer cRows.Close()

	var totalChargeEnergy, offPeakEnergy float64
	for cRows.Next() {
		var c model.HabitCell
		if err := cRows.StructScan(&c); err != nil {
			continue
		}
		c.Value = math.Round(c.Value*10) / 10
		stats.ChargeCells = append(stats.ChargeCells, c)
		stats.TotalCharges += c.Count
		totalChargeEnergy += c.Value
		if c.Hour >= 23 || c.Hour < 7 {
			offPeakEnergy += c.Value
		}
	}
	if totalChargeEnergy > 0 {
		stats.OffPeakChargePct = math.Round((offPeakEnergy/totalChargeEnergy)*1000) / 10
	}

	return stats, nil
}
