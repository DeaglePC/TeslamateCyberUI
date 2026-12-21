package model

// OverviewStats 概览统计
type OverviewStats struct {
	TotalDistance       float64  `json:"totalDistance"`
	TotalDrives         int      `json:"totalDrives"`
	TotalCharges        int      `json:"totalCharges"`
	TotalEnergyAdded    float64  `json:"totalEnergyAdded"`
	TotalEnergyCost     *float64 `json:"totalEnergyCost,omitempty"`
	TotalDriveDuration  int      `json:"totalDriveDuration"`
	TotalChargeDuration int      `json:"totalChargeDuration"`
	AvgEfficiency       float64  `json:"avgEfficiency"`
	CurrentOdometer     float64  `json:"currentOdometer"`
	// 温度信息
	OutsideTemp *float64 `json:"outsideTemp,omitempty"`
	InsideTemp  *float64 `json:"insideTemp,omitempty"`
	// 最后位置信息
	LastLatitude     *float64 `json:"lastLatitude,omitempty"`
	LastLongitude    *float64 `json:"lastLongitude,omitempty"`
	LastAddress      *string  `json:"lastAddress,omitempty"`
	LastLocationTime *string  `json:"lastLocationTime,omitempty"`
	// 充电信息（正在充电时有值）
	IsCharging      bool `json:"isCharging"`
	ChargingVoltage *int `json:"chargingVoltage,omitempty"`
	ChargingPower   *int `json:"chargingPower,omitempty"`
	// 以下字段在正在充电时提供更详细的历史和预测数据
	ChargeEnergyAdded *float64 `json:"chargeEnergyAdded,omitempty"`
	ChargeDurationMin *int     `json:"chargeDurationMin,omitempty"`
	TimeToFullCharge  *float64 `json:"timeToFullCharge,omitempty"` // 单位通常为小时，可以从 MQTT 获得
}

// EfficiencyStats 能效统计
type EfficiencyStats struct {
	Daily   []EfficiencyDataPoint `json:"daily"`
	Weekly  []EfficiencyDataPoint `json:"weekly"`
	Monthly []EfficiencyDataPoint `json:"monthly"`
}

// EfficiencyDataPoint 能效数据点
type EfficiencyDataPoint struct {
	Date       string  `json:"date"`
	Distance   float64 `json:"distance"`
	EnergyUsed float64 `json:"energyUsed"`
	Efficiency float64 `json:"efficiency"`
}

// BatteryStats 电池统计
type BatteryStats struct {
	DegradationHistory  []BatteryDataPoint `json:"degradationHistory"`
	CurrentCapacity     float64            `json:"currentCapacity"`
	OriginalCapacity    float64            `json:"originalCapacity"`
	DegradationPercent  float64            `json:"degradationPercent"`
	HealthPercent       float64            `json:"healthPercent"`
	CurrentFullRangeKm  float64            `json:"currentFullRangeKm"`
	OriginalFullRangeKm float64            `json:"originalFullRangeKm"`
}

// BatteryDataPoint 电池数据点
type BatteryDataPoint struct {
	Date              string   `json:"date"`
	Odometer          *float64 `json:"odometer,omitempty"`
	IdealRangeKm      float64  `json:"idealRangeKm"`
	RatedRangeKm      float64  `json:"ratedRangeKm"`
	FullRangeKm       float64  `json:"fullRangeKm"`
	BatteryLevel      int      `json:"batteryLevel"`
	EstimatedCapacity float64  `json:"estimatedCapacity"`
}

// TempEfficiencyBin 温度区间能效统计
type TempEfficiencyBin struct {
	TempBin          int     `json:"tempBin"`          // 温度区间下限 (°C)，如 -5, 0, 5, ..., 35
	Count            int     `json:"count"`            // 行程数
	TotalDistance    float64 `json:"totalDistance"`    // 总里程 (km)
	MedianEfficiency float64 `json:"medianEfficiency"` // 中位能耗 (Wh/km)
	P25Efficiency    float64 `json:"p25Efficiency"`    // P25 能耗 (Wh/km)
	P75Efficiency    float64 `json:"p75Efficiency"`    // P75 能耗 (Wh/km)
	AvgEfficiency    float64 `json:"avgEfficiency"`    // 加权平均能耗 (Wh/km)
}

// TempEfficiencyStats 温度与能耗关系统计
type TempEfficiencyStats struct {
	Bins                 []TempEfficiencyBin `json:"bins"`
	BestTempBin          *int                `json:"bestTempBin,omitempty"`
	BestEfficiency       float64             `json:"bestEfficiency"`
	OverallAvgEfficiency float64             `json:"overallAvgEfficiency"`
	ColdPenaltyPercent   *float64            `json:"coldPenaltyPercent,omitempty"`
}

// DCChargingCurvePoint DC快充功率包络点（按 SoC%）
type DCChargingCurvePoint struct {
	Soc         int     `json:"soc"`
	MedianPower float64 `json:"medianPower"`
	MaxPower    float64 `json:"maxPower"`
	MinPower    float64 `json:"minPower"`
	SampleCount int     `json:"sampleCount"`
}

// DCChargingSessionPoint 单次DC快充曲线采样点
type DCChargingSessionPoint struct {
	Soc   int     `json:"soc"`
	Power float64 `json:"power"`
}

// DCChargingSession 单次历史DC快充轨迹
type DCChargingSession struct {
	ChargeID  int64                    `json:"chargeId"`
	Date      string                   `json:"date"`
	PeakPower float64                  `json:"peakPower"`
	Points    []DCChargingSessionPoint `json:"points"`
}

// DCChargingCurveStats DC快充功率包络统计
type DCChargingCurveStats struct {
	Envelope     []DCChargingCurvePoint `json:"envelope"`
	Sessions     []DCChargingSession    `json:"sessions"`
	SessionCount int                    `json:"sessionCount"`
	PeakPower    float64                `json:"peakPower"`
	TaperSoc     *int                   `json:"taperSoc,omitempty"`
	Avg10To80Min *int                   `json:"avg10To80Min,omitempty"`
}

// StateBreakdownItem 车辆状态占比
type StateBreakdownItem struct {
	State   string  `json:"state"` // asleep | driving | charging | online | offline
	Minutes float64 `json:"minutes"`
	Percent float64 `json:"percent"`
}

// DailySleepStat 每日休眠与停放掉电健康
type DailySleepStat struct {
	Date          string  `json:"date"`
	SleepPercent  float64 `json:"sleepPercent"`
	ParkedHours   float64 `json:"parkedHours"`
	DrainSoc      float64 `json:"drainSoc"`
	DrainPerHour  float64 `json:"drainPerHour"`
	Status        string  `json:"status"` // healthy | awake | drain | nodata
}

// VampireDrainEvent 显著停放掉电事件
type VampireDrainEvent struct {
	StartDate     string  `json:"startDate"`
	EndDate       string  `json:"endDate"`
	DurationHours float64 `json:"durationHours"`
	SocLost       int     `json:"socLost"`
	DrainPerHour  float64 `json:"drainPerHour"`
	EnergyLostKwh float64 `json:"energyLostKwh"`
	Location      string  `json:"location"`
}

// SleepHealthStats 车辆休眠与哨兵掉电统计
type SleepHealthStats struct {
	Days             int                  `json:"days"`
	SleepPercent     float64              `json:"sleepPercent"`
	AvgDailyDrainSoc float64              `json:"avgDailyDrainSoc"`
	AwakeDays        int                  `json:"awakeDays"`
	TotalVampireKwh  float64              `json:"totalVampireKwh"`
	Breakdown        []StateBreakdownItem `json:"breakdown"`
	Daily            []DailySleepStat     `json:"daily"`
	DrainEvents      []VampireDrainEvent  `json:"drainEvents"`
}

// ChargingMixStats AC/DC 充电结构、损耗与百公里电费
type ChargingMixStats struct {
	AcEnergyAdded         float64  `json:"acEnergyAdded"`
	AcEnergyUsed          float64  `json:"acEnergyUsed"`
	AcCost                float64  `json:"acCost"`
	AcCount               int      `json:"acCount"`
	AcDurationMin         int      `json:"acDurationMin"`
	DcEnergyAdded         float64  `json:"dcEnergyAdded"`
	DcEnergyUsed          float64  `json:"dcEnergyUsed"`
	DcCost                float64  `json:"dcCost"`
	DcCount               int      `json:"dcCount"`
	DcDurationMin         int      `json:"dcDurationMin"`
	TotalEnergyAdded      float64  `json:"totalEnergyAdded"`
	TotalEnergyUsed       float64  `json:"totalEnergyUsed"`
	EnergyLossKwh         float64  `json:"energyLossKwh"`
	ChargingEfficiencyPct float64  `json:"chargingEfficiencyPct"`
	TotalCost             float64  `json:"totalCost"`
	PricedCount           int      `json:"pricedCount"`
	TotalCount            int      `json:"totalCount"`
	TotalDistanceKm       float64  `json:"totalDistanceKm"`
	CostPer100Km          *float64 `json:"costPer100Km,omitempty"`
	AvgCostPerKwh         *float64 `json:"avgCostPerKwh,omitempty"`
	AcCostPerKwh          *float64 `json:"acCostPerKwh,omitempty"`
	DcCostPerKwh          *float64 `json:"dcCostPerKwh,omitempty"`
}

// HabitCell 7×24 热力图单元格
type HabitCell struct {
	Day   int     `json:"day"`   // 0=周一 .. 6=周日
	Hour  int     `json:"hour"`  // 0..23
	Count int     `json:"count"` // 频次
	Value float64 `json:"value"` // 里程(km) 或 电量(kWh)
}

// HabitHeatmapStats 7×24 用车与充电习惯热力统计
type HabitHeatmapStats struct {
	DriveCells       []HabitCell `json:"driveCells"`
	ChargeCells      []HabitCell `json:"chargeCells"`
	PeakDriveDay     *int        `json:"peakDriveDay,omitempty"`
	PeakDriveHour    *int        `json:"peakDriveHour,omitempty"`
	OffPeakChargePct float64     `json:"offPeakChargePct"`
	TotalDrives      int         `json:"totalDrives"`
	TotalCharges     int         `json:"totalCharges"`
}

// SocDataPoint SOC历史数据点
type SocDataPoint struct {
	Date    string   `json:"date"`
	Soc     int      `json:"soc"`
	RangeKm *float64 `json:"rangeKm,omitempty"` // 剩余续航里程(km)
}

// StateTimelineItem 状态时间线数据项
type StateTimelineItem struct {
	Time  string `json:"time"`
	State int    `json:"state"` // 0=online, 1=driving, 2=charging, 3=offline, 4=asleep, 5=online, 6=updating
}

// Pagination 分页参数
type Pagination struct {
	Page     int `json:"page"`
	PageSize int `json:"pageSize"`
	Total    int `json:"total"`
}

// ListResponse 列表响应
type ListResponse[T any] struct {
	Items      []T        `json:"items"`
	Pagination Pagination `json:"pagination"`
}
