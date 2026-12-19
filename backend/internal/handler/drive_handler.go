package handler

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"teslamate-cyberui/internal/cache"
	"teslamate-cyberui/internal/logger"
	"teslamate-cyberui/internal/model"

	"github.com/gin-gonic/gin"
)

// GetDrives 获取驾驶记录列表
func (h *Handler) GetDrives(c *gin.Context) {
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

	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	pageSize, _ := strconv.Atoi(c.DefaultQuery("pageSize", "20"))

	if page < 1 {
		page = 1
	}
	if pageSize < 1 || pageSize > 100 {
		pageSize = 20
	}

	// 解析时间筛选参数
	startDate := parseDateTime(c.Query("startDate"), false)
	endDate := parseDateTime(c.Query("endDate"), true)

	key := fmt.Sprintf("drive:list:%d:%d:%d:%s:%s", carID, page, pageSize, formatOptTime(startDate), formatOptTime(endDate))
	result, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) (*model.ListResponse[model.DriveListItem], time.Duration, error) {
		v, err := h.repo.Drive.GetList(ctx, carID, page, pageSize, startDate, endDate)
		return v, 5 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get drives: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get drives"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(result))
}

// GetDriveDetail 获取驾驶详情
func (h *Handler) GetDriveDetail(c *gin.Context) {
	driveID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid drive ID"))
		return
	}

	detail, err := cache.GetOrLoad(c.Request.Context(), h.cache, fmt.Sprintf("drive:detail:%d", driveID), func(ctx context.Context) (*model.DriveDetail, time.Duration, error) {
		v, err := h.repo.Drive.GetDetail(ctx, driveID)
		if err != nil || v == nil {
			return v, 0, err
		}
		if v.EndDate != nil {
			return v, 10 * time.Minute, nil
		}
		return v, 3 * time.Second, nil
	})
	if err != nil {
		logger.Errorf("Failed to get drive detail: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get drive detail"))
		return
	}

	if detail == nil {
		c.JSON(http.StatusNotFound, ErrorResponse(404, "Drive not found"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(detail))
}

// GetDrivePositions 获取驾驶轨迹
func (h *Handler) GetDrivePositions(c *gin.Context) {
	driveID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid drive ID"))
		return
	}

	positions, err := cache.GetOrLoad(c.Request.Context(), h.cache, fmt.Sprintf("drive:positions:%d", driveID), func(ctx context.Context) ([]model.DrivePosition, time.Duration, error) {
		v, err := h.repo.Drive.GetPositions(ctx, driveID)
		if err != nil {
			return nil, 0, err
		}
		ttl := 10 * time.Minute
		if len(v) == 0 || time.Since(v[len(v)-1].Date) < 5*time.Minute {
			ttl = 3 * time.Second
		}
		return v, ttl, nil
	})
	if err != nil {
		logger.Errorf("Failed to get drive positions: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get drive positions"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(positions))
}

// GetAllDrivesPositions 获取指定时间范围内所有行程的轨迹
func (h *Handler) GetAllDrivesPositions(c *gin.Context) {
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

	// 解析时间筛选参数
	startDate := parseDateTime(c.Query("startDate"), false)
	endDate := parseDateTime(c.Query("endDate"), true)

	key := fmt.Sprintf("drive:allpos:%d:%s:%s", carID, formatOptTime(startDate), formatOptTime(endDate))
	tracks, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) ([]model.DriveTrack, time.Duration, error) {
		v, err := h.repo.Drive.GetAllDrivesPositions(ctx, carID, startDate, endDate)
		return v, 30 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get all drives positions: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get drives positions"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(tracks))
}

// GetDriveStatsSummary 获取驾驶统计摘要
func (h *Handler) GetDriveStatsSummary(c *gin.Context) {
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

	// 解析时间筛选参数
	startDate := parseDateTime(c.Query("startDate"), false)
	endDate := parseDateTime(c.Query("endDate"), true)

	key := fmt.Sprintf("drive:summary:%d:%s:%s", carID, formatOptTime(startDate), formatOptTime(endDate))
	result, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) (*model.DriveStatsSummary, time.Duration, error) {
		v, err := h.repo.Drive.GetStatsSummary(ctx, carID, startDate, endDate)
		return v, 15 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get drive stats summary: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get drive stats summary"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(result))
}

// GetSpeedHistogram 获取速度直方图数据
func (h *Handler) GetSpeedHistogram(c *gin.Context) {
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

	// 解析时间筛选参数
	startDate := parseDateTime(c.Query("startDate"), false)
	endDate := parseDateTime(c.Query("endDate"), true)

	key := fmt.Sprintf("drive:speedhist:%d:%s:%s", carID, formatOptTime(startDate), formatOptTime(endDate))
	result, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) ([]model.SpeedHistogramItem, time.Duration, error) {
		v, err := h.repo.Drive.GetSpeedHistogram(ctx, carID, startDate, endDate)
		return v, 60 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get speed histogram: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get speed histogram"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(result))
}

// GetDriveSpeedHistogram 获取单次驾驶的速度直方图数据
func (h *Handler) GetDriveSpeedHistogram(c *gin.Context) {
	driveID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid drive ID"))
		return
	}

	result, err := cache.GetOrLoad(c.Request.Context(), h.cache, fmt.Sprintf("drive:speedhist:one:%d", driveID), func(ctx context.Context) ([]model.SpeedHistogramItem, time.Duration, error) {
		v, err := h.repo.Drive.GetDriveSpeedHistogram(ctx, driveID)
		return v, 5 * time.Minute, err
	})
	if err != nil {
		logger.Errorf("Failed to get drive speed histogram: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get drive speed histogram"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(result))
}
