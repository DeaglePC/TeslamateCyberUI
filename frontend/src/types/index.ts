// API 响应类型
export interface ApiResponse<T> {
  code: number;
  message: string;
  data?: T;
}

// 分页
export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
}

export interface ListResponse<T> {
  items: T[];
  pagination: Pagination;
}

// 车辆
export interface Car {
  id: number;
  name?: string;
  model?: string;
  vin?: string;
  trimBadging?: string;
  exteriorColor?: string;
  wheelType?: string;
  marketingName?: string;
  displayPriority?: number;
  insertedAt: string;
  updatedAt: string;
}

// 车辆状态
export interface CarStatus {
  carId: number;
  name: string;
  model: string;
  state: string;
  since?: string;
  healthy: boolean;
  batteryLevel: number;
  hasBattery?: boolean;
  hasRange?: boolean;
  rangeUnit?: 'mi' | 'km';
  batteryTime?: string;
  usableBatteryLevel: number;
  idealRange: number;
  estRange: number;
  ratedRange: number;
  odometer: number;
  insideTemp?: number;
  outsideTemp?: number;
  isClimateOn: boolean;
  isPreconditioning: boolean;
  locked?: boolean;
  sentryMode?: boolean;
  pluggedIn?: boolean;
  scheduledChargingStartTime?: string;
  latitude?: number;
  longitude?: number;
  heading?: number;
  geofence?: string;
  softwareVersion: string;
}

// 充电记录列表项
export interface ChargeListItem {
  id: number;
  startDate: string;
  endDate?: string;
  durationMin: number;
  chargeEnergyAdded: number;
  startBatteryLevel: number;
  endBatteryLevel: number;
  location: string;
  cost?: number;
  latitude?: number;
  longitude?: number;
  chargeType: 'AC' | 'DC';
}

// 充电详情
export interface ChargeDetail {
  costSource?: 'session' | 'fence';
  id: number;
  startDate: string;
  endDate?: string;
  durationMin: number;
  chargeEnergyAdded: number;
  chargeEnergyUsed?: number;
  startBatteryLevel: number;
  endBatteryLevel: number;
  startIdealRangeKm: number;
  endIdealRangeKm: number;
  startRatedRangeKm: number;
  endRatedRangeKm: number;
  outsideTempAvg?: number;
  location: string;
  latitude?: number;
  longitude?: number;
  cost?: number;
  efficiency?: number;
  chargeType: 'AC' | 'DC';
}

export interface ChargeFenceInput {
  name: string;
  radius: number;
  pricePerKwh: number | null;
}

export interface ChargePricing {
  revision: string;
  sourceLocation: string;
  latitude: number | null;
  longitude: number | null;
  originalCost: number | null;
  billableEnergy: number | null;
  metered: boolean;
  sessionCost: number | null;
  active: boolean;
  fence: (ChargeFenceInput & {
    id: number;
    latitude: number;
    longitude: number;
    distanceMeters: number;
  }) | null;
}

export interface PricingChange {
  revision: string;
  fence?: ChargeFenceInput;
  removeFence?: boolean;
  sessionCost?: number;
  clearSessionCost?: boolean;
}

// 充电统计数据点
export interface ChargeDataPoint {
  date: string;
  batteryLevel: number;
  chargerPower: number;
  chargerVoltage: number;
  chargerCurrent: number;
  idealRangeKm: number;
  outsideTemp?: number;
}

export interface ChargeStats {
  chargingProcessId: number;
  dataPoints: ChargeDataPoint[];
}

export interface DailyChargeStat {
  duration?: number;
  pricedCount?: number;
  date: string;
  energyAdded: number;
  cost: number;
  count: number;
}

export interface ChargeLocationStat {
  location: string;
  latitude: number;
  longitude: number;
  count: number;
  totalEnergy: number;
}

export interface ChargeStatsSummary {
  totalEnergy: number;
  totalCost: number;
  totalCount: number;
  totalDuration: number;
  dailyStats: DailyChargeStat[];
  locationStats: ChargeLocationStat[];
}

// 驾驶记录列表项
export interface DriveListItem {
  id: number;
  startDate: string;
  endDate?: string;
  durationMin: number;
  distance: number;
  startLocation: string;
  endLocation: string;
  startBatteryLevel: number;
  endBatteryLevel: number;
  efficiency: number;
  speedMax: number;
}

// 驾驶详情
export interface DriveDetail {
  id: number;
  startDate: string;
  endDate?: string;
  durationMin: number;
  distance: number;
  startLocation: string;
  endLocation: string;
  startLatitude: number;
  startLongitude: number;
  endLatitude: number;
  endLongitude: number;
  startBatteryLevel: number;
  endBatteryLevel: number;
  startIdealRangeKm: number;
  endIdealRangeKm: number;
  efficiency: number;
  speedMax: number;
  speedAvg: number;
  powerMax: number;
  powerMin: number;
  outsideTempAvg?: number;
  insideTempAvg?: number;
}

// 驾驶轨迹点
export interface DrivePosition {
  date: string;
  latitude: number;
  longitude: number;
  speed: number;
  power: number;
  batteryLevel: number;
  elevation?: number;
  // 温度数据
  outsideTemp?: number;
  insideTemp?: number;
  // 胎压数据 (bar)
  tpmsPressureFL?: number;
  tpmsPressureFR?: number;
  tpmsPressureRL?: number;
  tpmsPressureRR?: number;
}

// 单次行程轨迹
export interface DriveTrack {
  driveId: number;
  startDate: string;
  positions: DrivePosition[];
}

// 驾驶统计摘要
export interface DriveStatsSummary {
  dailyStats?: { date: string; count: number; distance: number; duration: number; efficiency?: number }[];
  totalDistance: number;           // 记录距离 (km)
  medianDistance: number;          // 中位距离 (km)
  avgDailyDistance: number;        // 平均每日行驶距离 (km)
  maxSpeed: number;                // 最大速度 (km/h)
  driveCount: number;              // 驾驶次数
  daysInPeriod: number;            // 统计天数
  extrapolatedMonthlyKm: number;   // 月度里程外推 (km)
  extrapolatedAnnualKm: number;    // 年度里程外推 (km)
}

// 速度直方图数据项
export interface SpeedHistogramItem {
  speed: number;       // 速度区间 (km/h)
  elapsed: number;     // 占比百分比
  timeSeconds: number; // 时长秒数
}

// 概览统计
export interface OverviewStats {
  totalDistance: number;
  totalDrives: number;
  totalCharges: number;
  totalEnergyAdded: number;
  totalEnergyCost?: number;
  totalDriveDuration: number;
  totalChargeDuration: number;
  avgEfficiency: number;
  currentOdometer: number;
  // 温度信息
  outsideTemp?: number;
  insideTemp?: number;
  // 最后位置信息
  lastLatitude?: number;
  lastLongitude?: number;
  lastAddress?: string;
  lastLocationTime?: string;
  // 充电信息（正在充电时有值）
  isCharging: boolean;
  chargingVoltage?: number;
  chargingPower?: number;
  chargeEnergyAdded?: number;
  chargeDurationMin?: number;
  timeToFullCharge?: number;
}

// 能效统计
export interface EfficiencyDataPoint {
  date: string;
  distance: number;
  energyUsed: number;
  efficiency: number;
}

export interface EfficiencyStats {
  daily: EfficiencyDataPoint[];
  weekly: EfficiencyDataPoint[];
  monthly: EfficiencyDataPoint[];
}

// 电池统计
export interface BatteryDataPoint {
  date: string;
  odometer?: number;
  idealRangeKm: number;
  ratedRangeKm: number;
  fullRangeKm?: number;
  batteryLevel: number;
  estimatedCapacity: number;
}

export interface BatteryStats {
  degradationHistory: BatteryDataPoint[];
  currentCapacity: number;
  originalCapacity: number;
  degradationPercent: number;
  healthPercent?: number;
  currentFullRangeKm?: number;
  originalFullRangeKm?: number;
}

export interface TempEfficiencyBin {
  tempBin: number;
  count: number;
  totalDistance: number;
  medianEfficiency: number;
  p25Efficiency: number;
  p75Efficiency: number;
  avgEfficiency: number;
}

export interface TempEfficiencyStats {
  bins: TempEfficiencyBin[];
  bestTempBin?: number;
  bestEfficiency: number;
  overallAvgEfficiency: number;
  coldPenaltyPercent?: number;
}

export interface DCChargingCurvePoint {
  soc: number;
  medianPower: number;
  maxPower: number;
  minPower: number;
  sampleCount: number;
}

export interface DCChargingSession {
  chargeId: number;
  date: string;
  peakPower: number;
  points: { soc: number; power: number }[];
}

export interface DCChargingCurveStats {
  envelope: DCChargingCurvePoint[];
  sessions: DCChargingSession[];
  sessionCount: number;
  peakPower: number;
  taperSoc?: number;
  avg10To80Min?: number;
}

export interface StateBreakdownItem {
  state: 'asleep' | 'driving' | 'charging' | 'online' | 'offline' | string;
  minutes: number;
  percent: number;
}

export interface DailySleepStat {
  date: string;
  sleepPercent: number;
  parkedHours: number;
  drainSoc: number;
  drainPerHour: number;
  status: 'healthy' | 'awake' | 'drain' | 'nodata';
}

export interface VampireDrainEvent {
  startDate: string;
  endDate: string;
  durationHours: number;
  socLost: number;
  drainPerHour: number;
  energyLostKwh: number;
  location: string;
}

export interface SleepHealthStats {
  days: number;
  sleepPercent: number;
  avgDailyDrainSoc: number;
  awakeDays: number;
  totalVampireKwh: number;
  breakdown: StateBreakdownItem[];
  daily: DailySleepStat[];
  drainEvents: VampireDrainEvent[];
}

export interface ChargingMixStats {
  acEnergyAdded: number;
  acEnergyUsed: number;
  acCost: number;
  acCount: number;
  acDurationMin: number;
  dcEnergyAdded: number;
  dcEnergyUsed: number;
  dcCost: number;
  dcCount: number;
  dcDurationMin: number;
  totalEnergyAdded: number;
  totalEnergyUsed: number;
  energyLossKwh: number;
  chargingEfficiencyPct: number;
  totalCost: number;
  pricedCount: number;
  totalCount: number;
  totalDistanceKm: number;
  costPer100Km?: number;
  avgCostPerKwh?: number;
  acCostPerKwh?: number;
  dcCostPerKwh?: number;
}

export interface HabitCell {
  day: number; // 0=Mon..6=Sun
  hour: number; // 0..23
  count: number;
  value: number;
}

export interface HabitHeatmapStats {
  driveCells: HabitCell[];
  chargeCells: HabitCell[];
  peakDriveDay?: number;
  peakDriveHour?: number;
  offPeakChargePct: number;
  totalDrives: number;
  totalCharges: number;
}

// SOC历史数据点
export interface SocDataPoint {
  date: string;
  soc: number;
  rangeKm?: number; // 剩余续航里程(km)
}

// 状态时间线数据项
export interface StateTimelineItem {
  time: string;
  state: number; // 0=online, 1=driving, 2=charging, 3=offline, 4=asleep, 5=online, 6=updating
}

export interface DatabaseSize {
  sizeBytes: number;
  measuredAt: string;
  mock?: boolean;
}

