package middleware

import (
	"embed"
	"encoding/json"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"teslamate-cyberui/internal/logger"

	"github.com/gin-gonic/gin"
)

//go:embed mock_data/*.json
var mockDataFS embed.FS

// MockData 是一个用于返回假数据的Gin中间件
func MockData(enableMock bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		// 如果未开启Mock，或者不是API请求，直接放行
		if !enableMock || !strings.HasPrefix(c.Request.URL.Path, "/api/") {
			c.Next()
			return
		}

		if strings.HasSuffix(c.Request.URL.Path, "/pricing") {
			c.Header("Cache-Control", "no-store")
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"code": 403, "message": "Demo charges are read-only"})
			return
		}

		// 拦截所有非 GET 请求，在 Mock 模式下直接返回成功，不进行任何实际的修改或保存操作
		if c.Request.Method != http.MethodGet {
			logger.Infof("Mock enabled, intercepting %s request to %s, returning success", c.Request.Method, c.Request.URL.Path)
			c.JSON(http.StatusOK, gin.H{
				"code":    0,
				"message": "success (mock mode)",
				"data":    nil,
			})
			c.Abort()
			return
		}

		// 根据请求路径构建Mock文件路径
		// 例如：/api/v1/cars -> mock_data/api_v1_cars.json
		// /api/v1/cars/123/status -> mock_data/api_v1_cars_id_status.json

		path := strings.TrimPrefix(c.Request.URL.Path, "/")

		// 简单的路由参数模式替换，将数字ID替换为"id"以匹配通用mock文件
		// 这里可能需要根据实际路由设计进行调整
		parts := strings.Split(path, "/")
		for i, part := range parts {
			// 假设纯数字的是ID
			if isNumeric(part) {
				parts[i] = "id"
			}
		}

		fileName := strings.Join(parts, "_") + ".json"
		mockFilePath := filepath.Join("mock_data", fileName)

		logger.Debugf("Mock enabled, looking for mock data file: %s", mockFilePath)

		if fileName == "api_v1_stats_database-size.json" {
			c.Header("Cache-Control", "no-store")
			c.AbortWithStatusJSON(http.StatusOK, gin.H{
				"code": 0, "message": "success",
				"data": gin.H{"sizeBytes": 2480000000, "measuredAt": time.Now().UTC(), "mock": true},
			})
			return
		}

		if fileName == "api_v1_cars_id_stats_states-timeline.json" || fileName == "api_v1_cars_id_stats_soc-history.json" {
			// The chart uses absolute timestamps. Anchor both series to the same
			// clock so the demo doesn't turn into an empty chart as fixtures age.
			points, changes := mockHistory(time.Now().UTC().Truncate(time.Minute))
			if strings.HasSuffix(fileName, "states-timeline.json") {
				c.AbortWithStatusJSON(http.StatusOK, gin.H{"code": 0, "message": "success", "data": changes})
			} else {
				c.AbortWithStatusJSON(http.StatusOK, gin.H{"code": 0, "message": "success", "data": points})
			}
			return
		}

		// 尝试从嵌入的文件系统中读取Mock数据
		data, err := mockDataFS.ReadFile(mockFilePath)
		if err != nil {
			// 如果开启了Mock但是找不到对应的Mock文件，直接返回一个错误提示，而不是继续往下执行
			// 因为在Mock模式下，真实数据库连接可能没有初始化，往下执行会导致空指针异常（Panic）
			logger.Warnf("Mock file not found: %s, returning empty data", mockFilePath)
			c.JSON(http.StatusNotFound, gin.H{
				"code":    404,
				"message": "Mock data file not found: " + mockFilePath,
				"data":    nil,
			})
			c.Abort()
			return
		}

		logger.Infof("Serving mock data for %s from %s", c.Request.URL.Path, mockFilePath)

		if c.Query("includeStatus") == "first" && (fileName == "api_v1_auth_test.json" || fileName == "api_v1_cars.json") {
			var fleet struct{ Data []gin.H }
			var status struct{ Data gin.H }
			list, _ := mockDataFS.ReadFile("mock_data/api_v1_cars.json")
			reading, _ := mockDataFS.ReadFile("mock_data/api_v1_cars_id_status.json")
			if json.Unmarshal(list, &fleet) == nil && json.Unmarshal(reading, &status) == nil && len(fleet.Data) > 0 {
				fleet.Data[0]["initialStatus"] = status.Data
				var payload any = fleet.Data
				if fileName == "api_v1_auth_test.json" {
					payload = gin.H{"status": "ok", "cars": fleet.Data}
				}
				c.Header("Cache-Control", "no-store")
				c.AbortWithStatusJSON(http.StatusOK, gin.H{"code": 0, "data": payload})
				return
			}
		}
		// 返回Mock JSON数据
		c.Data(http.StatusOK, "application/json; charset=utf-8", data)
		// 终止后续的处理函数
		c.Abort()
	}
}

func isNumeric(s string) bool {
	for _, c := range s {
		if c < '0' || c > '9' {
			return false
		}
	}
	// 空字符串不算数字
	return len(s) > 0
}

// mockHistory supplies the same sample range for a custom date filter and
// the 24-hour / week presets. The client clips it to the requested interval.
func mockHistory(now time.Time) ([]map[string]any, []map[string]any) {
	type reading struct{ minutes, level, state int }
	samples := []reading{
		{10080, 78, 5}, {9540, 78, 1}, {9480, 69, 0}, {8900, 69, 1}, {8830, 53, 0},
		{8120, 53, 1}, {8080, 47, 0}, {7770, 47, 2}, {7540, 87, 0}, {6960, 87, 4},
		{6610, 87, 1}, {6520, 76, 0}, {5880, 76, 1}, {5820, 66, 0}, {5240, 66, 1},
		{5130, 42, 0}, {4630, 42, 1}, {4570, 28, 0}, {4520, 28, 2}, {4450, 90, 0},
		{3820, 90, 1}, {3760, 78, 0}, {3020, 78, 1}, {2970, 66, 0}, {2100, 66, 1},
		{2020, 58, 0}, {1210, 58, 1}, {1160, 49, 0}, {730, 49, 1}, {675, 39, 0},
		{310, 39, 1}, {242, 28, 0}, {0, 28, 3},
	}
	points, changes := make([]map[string]any, 0, len(samples)), make([]map[string]any, 0, len(samples))
	for _, s := range samples {
		stamp := now.Add(-time.Duration(s.minutes) * time.Minute)
		points = append(points, map[string]any{"date": stamp, "soc": s.level, "rangeKm": float64(s.level) * 4.6})
		changes = append(changes, map[string]any{"time": stamp, "state": s.state})
	}
	return points, changes
}
