package handler

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"teslamate-cyberui/internal/cache"
	"teslamate-cyberui/internal/logger"
	"teslamate-cyberui/internal/model"
	"teslamate-cyberui/internal/mqtt"

	"github.com/gin-gonic/gin"
)

// TeslaMate may publish vehicle_config over MQTT before all columns are
// populated. Read only missing fields and only from this vehicle's topics.
func vehicleField(carID int16, topic string, column sql.NullString) string {
	if column.Valid {
		if value := strings.TrimSpace(column.String); value != "" {
			return value
		}
	}
	value, _ := mqtt.GlobalCache.Get(carID, topic)
	value = strings.TrimSpace(value)
	if strings.EqualFold(value, "null") || strings.EqualFold(value, "unknown") {
		return ""
	}
	return value
}

// GetCars 获取车辆列表
func (h *Handler) GetCars(c *gin.Context) {
	cars, err := cache.GetOrLoad(c.Request.Context(), h.cache, "cars:all", func(ctx context.Context) ([]model.Car, time.Duration, error) {
		v, err := h.repo.Car.GetAll(ctx)
		return v, 30 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get cars: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get cars"))
		return
	}

	// 转换为前端需要的格式
	var result []map[string]interface{}
	for _, car := range cars {
		item := map[string]interface{}{
			"id":         car.ID,
			"insertedAt": car.InsertedAt,
			"updatedAt":  car.UpdatedAt,
		}
		if car.Name.Valid {
			item["name"] = car.Name.String
		}
		if value := vehicleField(car.ID, "model", car.Model); value != "" {
			item["model"] = value
		}
		if car.VIN.Valid {
			item["vin"] = car.VIN.String
		}
		if value := vehicleField(car.ID, "trim_badging", car.TrimBadging); value != "" {
			item["trimBadging"] = value
		}
		if value := vehicleField(car.ID, "exterior_color", car.ExteriorColor); value != "" {
			item["exteriorColor"] = value
		}
		if value := vehicleField(car.ID, "wheel_type", car.WheelType); value != "" {
			item["wheelType"] = value
		}
		if value := vehicleField(car.ID, "marketing_name", car.MarketingName); value != "" {
			item["marketingName"] = value
		}
		item["displayPriority"] = car.DisplayPriority
		result = append(result, item)
	}

	c.JSON(http.StatusOK, SuccessResponse(result))
}

// GetCarStatus 获取车辆状态
func (h *Handler) GetCarStatus(c *gin.Context) {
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

	cached, err := cache.GetOrLoad(c.Request.Context(), h.cache, fmt.Sprintf("car:status:%d", carID), func(ctx context.Context) (*model.CarStatus, time.Duration, error) {
		v, err := h.repo.Car.GetStatus(ctx, carID)
		if err != nil || v == nil {
			return v, 0, err
		}
		return v, 3 * time.Second, nil
	})
	if err != nil {
		logger.Errorf("Failed to get car status: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get car status"))
		return
	}

	if cached == nil {
		c.JSON(http.StatusNotFound, ErrorResponse(404, "Car not found"))
		return
	}

	// Copy before overlaying live MQTT values so concurrent readers never race
	statusVal := *cached
	status := &statusVal

	// An absent or malformed MQTT value means unknown, not unlocked.
	metrics := mqtt.GlobalCache.GetAllForCar(carID)
	for name, target := range map[string]**bool{
		"locked": &status.Locked, "plugged_in": &status.PluggedIn, "sentry_mode": &status.SentryMode,
	} {
		if value, err := strconv.ParseBool(metrics[name]); err == nil {
			*target = &value
		}
	}
	c.JSON(http.StatusOK, SuccessResponse(status))
}
