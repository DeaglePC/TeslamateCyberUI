package handler

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"teslamate-cyberui/internal/cache"
	"teslamate-cyberui/internal/logger"
	"teslamate-cyberui/internal/model"
	"teslamate-cyberui/internal/mqtt"

	"github.com/gin-gonic/gin"
	"github.com/lib/pq"
)

// GetDatabaseSize is read on demand, never as part of polling a vehicle.
func (h *Handler) GetDatabaseSize(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
	defer cancel()
	c.Header("Cache-Control", "no-store")
	size, err := h.repo.Stats.GetDatabaseSize(ctx)
	if err != nil {
		var pg *pq.Error
		switch {
		case errors.As(err, &pg) && pg.Code == "42501":
			c.JSON(http.StatusForbidden, ErrorResponse(403, "Database size permission denied"))
		case errors.Is(ctx.Err(), context.DeadlineExceeded), errors.Is(err, context.DeadlineExceeded):
			c.JSON(http.StatusGatewayTimeout, ErrorResponse(504, "Database size query timed out"))
		default:
			c.JSON(http.StatusServiceUnavailable, ErrorResponse(503, "Database size unavailable"))
		}
		return
	}
	c.JSON(http.StatusOK, SuccessResponse(gin.H{
		"sizeBytes": size, "measuredAt": time.Now().UTC(),
	}))
}

// GetOverviewStats 获取概览统计
func (h *Handler) GetOverviewStats(c *gin.Context) {
	idStr := c.Param("id")
	carID64, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid car ID"))
		return
	}
	if carID64 < -32768 || carID64 > 32767 {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Car ID out of valid range"))
		return
	}
	carID := int16(carID64)

	cached, err := cache.GetOrLoad(c.Request.Context(), h.cache, fmt.Sprintf("overview:%d", carID), func(ctx context.Context) (*model.OverviewStats, time.Duration, error) {
		v, err := h.repo.Stats.GetOverview(ctx, carID)
		if err != nil || v == nil {
			return v, 0, err
		}
		return v, 5 * time.Second, nil
	})
	if err != nil {
		logger.Errorf("Failed to get overview stats: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get overview stats"))
		return
	}

	statsVal := *cached
	stats := &statsVal

	// 如果正在充电，尝试从 MQTT 缓存中获取最新的补充数据
	if stats.IsCharging {
		carState := mqtt.GlobalCache.GetAllForCar(carID)

		// 充入电量 (charge_energy_added)
		if val, ok := carState["charge_energy_added"]; ok {
			if f, err := strconv.ParseFloat(val, 64); err == nil {
				stats.ChargeEnergyAdded = &f
			}
		}

		// 剩余充满时间 (time_to_full_charge)
		if val, ok := carState["time_to_full_charge"]; ok {
			if f, err := strconv.ParseFloat(val, 64); err == nil {
				stats.TimeToFullCharge = &f
			}
		}
	}

	c.JSON(http.StatusOK, SuccessResponse(stats))
}

// GetEfficiencyStats 获取能效统计
func (h *Handler) GetEfficiencyStats(c *gin.Context) {
	idStr := c.Param("id")
	carID64, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid car ID"))
		return
	}
	if carID64 < -32768 || carID64 > 32767 {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Car ID out of valid range"))
		return
	}
	carID := int16(carID64)

	days, _ := strconv.Atoi(c.DefaultQuery("days", "30"))
	if days < 1 || days > 365 {
		days = 30
	}

	stats, err := cache.GetOrLoad(c.Request.Context(), h.cache, fmt.Sprintf("stats:efficiency:%d:%d", carID, days), func(ctx context.Context) (*model.EfficiencyStats, time.Duration, error) {
		v, err := h.repo.Stats.GetEfficiency(ctx, carID, days)
		return v, 30 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get efficiency stats: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get efficiency stats"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(stats))
}

// GetBatteryStats 获取电池统计
func (h *Handler) GetBatteryStats(c *gin.Context) {
	idStr := c.Param("id")
	carID64, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid car ID"))
		return
	}
	if carID64 < -32768 || carID64 > 32767 {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Car ID out of valid range"))
		return
	}
	carID := int16(carID64)

	stats, err := cache.GetOrLoad(c.Request.Context(), h.cache, fmt.Sprintf("stats:battery:%d", carID), func(ctx context.Context) (*model.BatteryStats, time.Duration, error) {
		v, err := h.repo.Stats.GetBattery(ctx, carID)
		return v, 60 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get battery stats: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get battery stats"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(stats))
}

// GetSocHistory 获取SOC历史数据
func (h *Handler) GetSocHistory(c *gin.Context) {
	idStr := c.Param("id")
	carID64, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid car ID"))
		return
	}
	if carID64 < -32768 || carID64 > 32767 {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Car ID out of valid range"))
		return
	}
	carID := int16(carID64)

	var start, end time.Time
	fromStr := c.Query("from")
	toStr := c.Query("to")

	hours, _ := strconv.Atoi(c.DefaultQuery("hours", "24"))
	start, end = parseTimeRange(fromStr, toStr, hours)

	ttl := 15 * time.Second
	if time.Since(end) > 10*time.Minute {
		ttl = 5 * time.Minute
	}
	key := fmt.Sprintf("stats:soc:%d:%d:%d", carID, start.Truncate(time.Minute).Unix(), end.Truncate(time.Minute).Unix())
	data, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) ([]model.SocDataPoint, time.Duration, error) {
		v, err := h.repo.Stats.GetSocHistory(ctx, carID, start, end)
		return v, ttl, err
	})
	if err != nil {
		logger.Errorf("Failed to get SOC history: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get SOC history"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(data))
}

// GetStatesTimeline 获取状态时间线数据
func (h *Handler) GetStatesTimeline(c *gin.Context) {
	idStr := c.Param("id")
	carID64, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid car ID"))
		return
	}
	if carID64 < -32768 || carID64 > 32767 {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Car ID out of valid range"))
		return
	}
	carID := int16(carID64)

	var start, end time.Time
	fromStr := c.Query("from")
	toStr := c.Query("to")

	hours, _ := strconv.Atoi(c.DefaultQuery("hours", "24"))
	start, end = parseTimeRange(fromStr, toStr, hours)

	ttl := 15 * time.Second
	if time.Since(end) > 10*time.Minute {
		ttl = 5 * time.Minute
	}
	key := fmt.Sprintf("stats:timeline:%d:%d:%d", carID, start.Truncate(time.Minute).Unix(), end.Truncate(time.Minute).Unix())
	data, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) ([]model.StateTimelineItem, time.Duration, error) {
		v, err := h.repo.Stats.GetStatesTimeline(ctx, carID, start, end)
		return v, ttl, err
	})
	if err != nil {
		logger.Errorf("Failed to get states timeline: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get states timeline"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(data))
}

func parseCarIDParam(c *gin.Context) (int16, bool) {
	carID64, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid car ID"))
		return 0, false
	}
	if carID64 < -32768 || carID64 > 32767 {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Car ID out of valid range"))
		return 0, false
	}
	return int16(carID64), true
}

// GetTempEfficiencyStats 获取室外温度 × 能耗分布
func (h *Handler) GetTempEfficiencyStats(c *gin.Context) {
	carID, ok := parseCarIDParam(c)
	if !ok {
		return
	}
	startDate := parseDateTime(c.Query("startDate"), false)
	endDate := parseDateTime(c.Query("endDate"), true)
	key := fmt.Sprintf("stats:temp-efficiency:%d:%s:%s", carID, formatOptTime(startDate), formatOptTime(endDate))
	data, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) (*model.TempEfficiencyStats, time.Duration, error) {
		v, err := h.repo.Stats.GetTempEfficiency(ctx, carID, startDate, endDate)
		return v, 60 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get temp efficiency stats: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get temp efficiency stats"))
		return
	}
	c.JSON(http.StatusOK, SuccessResponse(data))
}

// GetDCChargingCurveStats 获取历史 DC 快充功率包络
func (h *Handler) GetDCChargingCurveStats(c *gin.Context) {
	carID, ok := parseCarIDParam(c)
	if !ok {
		return
	}
	startDate := parseDateTime(c.Query("startDate"), false)
	endDate := parseDateTime(c.Query("endDate"), true)
	key := fmt.Sprintf("stats:dc-curve:%d:%s:%s", carID, formatOptTime(startDate), formatOptTime(endDate))
	data, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) (*model.DCChargingCurveStats, time.Duration, error) {
		v, err := h.repo.Stats.GetDCChargingCurve(ctx, carID, startDate, endDate)
		return v, 60 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get DC charging curve stats: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get DC charging curve stats"))
		return
	}
	c.JSON(http.StatusOK, SuccessResponse(data))
}

// GetSleepHealthStats 获取车辆状态占比与30天休眠/哨兵掉电健康
func (h *Handler) GetSleepHealthStats(c *gin.Context) {
	carID, ok := parseCarIDParam(c)
	if !ok {
		return
	}
	days, _ := strconv.Atoi(c.DefaultQuery("days", "30"))
	if days < 7 || days > 90 {
		days = 30
	}
	key := fmt.Sprintf("stats:sleep-health:%d:%d", carID, days)
	data, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) (*model.SleepHealthStats, time.Duration, error) {
		v, err := h.repo.Stats.GetSleepHealth(ctx, carID, days)
		return v, 60 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get sleep health stats: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get sleep health stats"))
		return
	}
	c.JSON(http.StatusOK, SuccessResponse(data))
}

// GetChargingMixStats 获取 AC/DC 结构、充电损耗与百公里电费
func (h *Handler) GetChargingMixStats(c *gin.Context) {
	carID, ok := parseCarIDParam(c)
	if !ok {
		return
	}
	startDate := parseDateTime(c.Query("startDate"), false)
	endDate := parseDateTime(c.Query("endDate"), true)
	key := fmt.Sprintf("stats:charging-mix:%d:%s:%s", carID, formatOptTime(startDate), formatOptTime(endDate))
	data, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) (*model.ChargingMixStats, time.Duration, error) {
		v, err := h.repo.Stats.GetChargingMix(ctx, carID, startDate, endDate)
		return v, 60 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get charging mix stats: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get charging mix stats"))
		return
	}
	c.JSON(http.StatusOK, SuccessResponse(data))
}

// GetHabitHeatmapStats 获取 7×24 用车与充电习惯热力统计
func (h *Handler) GetHabitHeatmapStats(c *gin.Context) {
	carID, ok := parseCarIDParam(c)
	if !ok {
		return
	}
	startDate := parseDateTime(c.Query("startDate"), false)
	endDate := parseDateTime(c.Query("endDate"), true)
	key := fmt.Sprintf("stats:habits:%d:%s:%s", carID, formatOptTime(startDate), formatOptTime(endDate))
	data, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) (*model.HabitHeatmapStats, time.Duration, error) {
		v, err := h.repo.Stats.GetHabits(ctx, carID, startDate, endDate)
		return v, 60 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get habit heatmap stats: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get habit heatmap stats"))
		return
	}
	c.JSON(http.StatusOK, SuccessResponse(data))
}

// parseTimeRange parses time range from query parameters
// Supports formats: YYYY-MM-DD, YYYY-MM-DDTHH:mm:ss (local Beijing time), RFC3339
// Returns UTC time for database queries
func parseTimeRange(fromStr, toStr string, defaultHours int) (start, end time.Time) {
	if fromStr != "" && toStr != "" {
		location := beijingLocation()

		// Try parsing as simple date first (YYYY-MM-DD)
		s, err1 := time.ParseInLocation("2006-01-02", fromStr, location)
		e, err2 := time.ParseInLocation("2006-01-02", toStr, location)
		if err1 == nil && err2 == nil {
			start = s.UTC()
			end = e.Add(24*time.Hour - time.Second).UTC() // End of the day
			return
		}

		// Try RFC3339 (with timezone)
		s, err1 = time.Parse(time.RFC3339, fromStr)
		e, err2 = time.Parse(time.RFC3339, toStr)
		if err1 == nil && err2 == nil {
			start = s
			end = e
			return
		}

		// Try local datetime format (YYYY-MM-DDTHH:mm:ss) without timezone
		// Assume Beijing time, convert to UTC
		const localLayout = "2006-01-02T15:04:05"
		s, err1 = time.ParseInLocation(localLayout, fromStr, location)
		e, err2 = time.ParseInLocation(localLayout, toStr, location)
		if err1 == nil && err2 == nil {
			start = s.UTC()
			end = e.UTC()
			return
		}
	}

	// Fallback to hours-based range
	if defaultHours < 1 {
		defaultHours = 24
	}
	end = time.Now().UTC()
	start = end.Add(-time.Duration(defaultHours) * time.Hour)
	return
}
