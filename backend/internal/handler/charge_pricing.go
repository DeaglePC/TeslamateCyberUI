package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"time"

	"teslamate-cyberui/internal/logger"
	"teslamate-cyberui/internal/model"
	"teslamate-cyberui/internal/repository"

	"github.com/gin-gonic/gin"
)

// GET and PUT share the same API key middleware as charge details. Results
// include location and billing information and must not enter the PWA cache.
func (h *Handler) ChargePricing(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid charge ID"))
		return
	}
	var result *model.ChargePricing
	ctx, cancel := context.WithTimeout(c.Request.Context(), 8*time.Second)
	defer cancel()
	if c.Request.Method == http.MethodPut {
		var change model.PricingChange
		decoder := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 4096))
		decoder.DisallowUnknownFields()
		if c.ContentType() != "application/json" || decoder.Decode(&change) != nil || decoder.Decode(new(any)) != io.EOF {
			c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid charge settings"))
			return
		}
		result, err = h.repo.Charge.SavePricing(ctx, id, change)
		if err == nil && h.cache != nil {
			h.cache.InvalidatePrefix("charge:")
			h.cache.InvalidatePrefix("overview:")
		}
	} else {
		result, err = h.repo.Charge.GetPricing(ctx, id)
	}
	switch {
	case err == nil:
		c.JSON(http.StatusOK, SuccessResponse(result))
	case errors.Is(err, sql.ErrNoRows):
		c.JSON(http.StatusNotFound, ErrorResponse(404, "Charge not found"))
	case errors.Is(err, repository.ErrPricingChanged):
		c.JSON(http.StatusConflict, ErrorResponse(409, "Charge changed. Reload before saving."))
	case errors.Is(err, repository.ErrInvalidPricing):
		c.JSON(http.StatusBadRequest, ErrorResponse(400, "Invalid charge settings"))
	case errors.Is(err, repository.ErrPricingReadOnly):
		c.JSON(http.StatusForbidden, ErrorResponse(403, "CyberUI charge settings are read-only"))
	default:
		logger.Errorf("Failed to access charge settings: %v", err)
		c.JSON(http.StatusInternalServerError, ErrorResponse(500, "Charge settings unavailable"))
	}
}
