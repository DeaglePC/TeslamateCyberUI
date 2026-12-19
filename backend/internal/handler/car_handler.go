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
	cars, err := h.listCars(c.Request.Context(), c.Query("includeStatus") == "first")
	if err != nil {
		logger.Errorf("Failed to get cars: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get cars"))
		return
	}
	c.JSON(http.StatusOK, SuccessResponse(cars))
}

// This endpoint is behind the same authentication middleware as /cars.
// A vehicle lookup failure must not turn a valid key into an authentication error.
func (h *Handler) TestConnection(c *gin.Context) {
	result := gin.H{"status": "ok", "message": "API key is valid"}
	c.Header("Cache-Control", "no-store")
	if c.Query("includeStatus") == "first" {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		if cars, err := h.listCars(ctx, true); err == nil {
			result["cars"] = cars
		}
	}
	c.JSON(http.StatusOK, result)
}

func (h *Handler) listCars(ctx context.Context, includeFirst bool) ([]map[string]interface{}, error) {
	cars, err := cache.GetOrLoad(ctx, h.cache, "cars:all", func(ctx context.Context) ([]model.Car, time.Duration, error) {
		v, err := h.repo.Car.GetAll(ctx)
		return v, 30 * time.Second, err
	})
	if err != nil {
		return nil, err
	}

	// 转换为前端需要的格式
	result := make([]map[string]interface{}, 0, len(cars))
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

	// On first connection the client doesn't know which car to request yet.
	// Keep the list usable if the optional status lookup fails.
	if len(cars) > 0 && includeFirst {
		if status, err := h.carStatus(ctx, cars[0].ID); err == nil && status != nil {
			result[0]["initialStatus"] = status
		}
	}

	return result, nil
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
	status, err := h.carStatus(c.Request.Context(), int16(carID64))
	if err != nil {
		logger.Errorf("Failed to get car status: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get car status"))
		return
	}

	if status == nil {
		c.JSON(http.StatusNotFound, ErrorResponse(404, "Car not found"))
		return
	}
	c.JSON(http.StatusOK, SuccessResponse(status))
}

func (h *Handler) carStatus(ctx context.Context, carID int16) (*model.CarStatus, error) {
	cached, err := cache.GetOrLoad(ctx, h.cache, fmt.Sprintf("car:status:%d", carID), func(ctx context.Context) (*model.CarStatus, time.Duration, error) {
		v, err := h.repo.Car.GetStatus(ctx, carID)
		if err != nil || v == nil {
			return v, 0, err
		}
		return v, 3 * time.Second, nil
	})
	if err != nil || cached == nil {
		return nil, err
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
	return status, nil
}
