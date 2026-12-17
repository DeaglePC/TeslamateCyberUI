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

// GetCharges 获取充电记录列表
func (h *Handler) GetCharges(c *gin.Context) {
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

	key := fmt.Sprintf("charge:list:%d:%d:%d:%s:%s", carID, page, pageSize, formatOptTime(startDate), formatOptTime(endDate))
	result, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) (*model.ListResponse[model.ChargeListItem], time.Duration, error) {
		v, err := h.repo.Charge.GetList(ctx, carID, page, pageSize, startDate, endDate)
		return v, 5 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get charges: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get charges"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(result))
}

// GetChargeDetail 获取充电详情
func (h *Handler) GetChargeDetail(c *gin.Context) {
	chargeID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid charge ID"))
		return
	}

	detail, err := cache.GetOrLoad(c.Request.Context(), h.cache, fmt.Sprintf("charge:detail:%d", chargeID), func(ctx context.Context) (*model.ChargeDetail, time.Duration, error) {
		v, err := h.repo.Charge.GetDetail(ctx, chargeID)
		if err != nil || v == nil {
			return v, 0, err
		}
		if v.EndDate != nil {
			return v, 10 * time.Minute, nil
		}
		return v, 3 * time.Second, nil
	})
	if err != nil {
		logger.Errorf("Failed to get charge detail: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get charge detail"))
		return
	}

	if detail == nil {
		c.JSON(http.StatusNotFound, ErrorResponse(404, "Charge not found"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(detail))
}

// GetChargeStats 获取充电统计数据
func (h *Handler) GetChargeStats(c *gin.Context) {
	chargeID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid charge ID"))
		return
	}

	stats, err := cache.GetOrLoad(c.Request.Context(), h.cache, fmt.Sprintf("charge:stats:%d", chargeID), func(ctx context.Context) (*model.ChargeStats, time.Duration, error) {
		v, err := h.repo.Charge.GetStats(ctx, chargeID)
		if err != nil || v == nil {
			return v, 0, err
		}
		ttl := 10 * time.Minute
		if len(v.DataPoints) == 0 || time.Since(v.DataPoints[len(v.DataPoints)-1].Date) < 5*time.Minute {
			ttl = 3 * time.Second
		}
		return v, ttl, nil
	})
	if err != nil {
		logger.Errorf("Failed to get charge stats: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get charge stats"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(stats))
}

// GetChargeStatsSummary 获取充电统计概览
func (h *Handler) GetChargeStatsSummary(c *gin.Context) {
	idStr := c.Param("id")
	carID64, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid car ID"))
		return
	}
	carID := int16(carID64)

	// 解析时间筛选参数
	startDate := parseDateTime(c.Query("startDate"), false)
	endDate := parseDateTime(c.Query("endDate"), true)

	key := fmt.Sprintf("charge:summary:%d:%s:%s", carID, formatOptTime(startDate), formatOptTime(endDate))
	summary, err := cache.GetOrLoad(c.Request.Context(), h.cache, key, func(ctx context.Context) (*model.ChargeStatsSummary, time.Duration, error) {
		v, err := h.repo.Charge.GetStatsSummary(ctx, carID, startDate, endDate)
		return v, 15 * time.Second, err
	})
	if err != nil {
		logger.Errorf("Failed to get charge stats summary: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Failed to get charge stats summary"))
		return
	}

	c.JSON(http.StatusOK, SuccessResponse(summary))
}
