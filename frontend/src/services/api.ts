import type { ListedCar } from './launch';
import axios from 'axios';
import type {
  ApiResponse,
  DatabaseSize,
  ListResponse,
  CarStatus,
  ChargeListItem,
  ChargeDetail,
  ChargePricing,
  PricingChange,
  ChargeStats,
  DriveListItem,
  DriveDetail,
  DrivePosition,
  DriveTrack,
  DriveStatsSummary,
  SpeedHistogramItem,
  OverviewStats,
  EfficiencyStats,
  BatteryStats,
  TempEfficiencyStats,
  DCChargingCurveStats,
  SleepHealthStats,
  ChargingMixStats,
  HabitHeatmapStats,
  SocDataPoint,
  StateTimelineItem,
  ChargeStatsSummary
} from '@/types';

// Helper function to get settings from localStorage with memoized JSON parsing
let cachedSettingsRaw: string | null = null;
let cachedApiConfig = { baseUrl: '', apiKey: '' };

const getApiConfig = () => {
  try {
    const stored = localStorage.getItem('cyberui-settings');
    if (stored === cachedSettingsRaw) return cachedApiConfig;
    cachedSettingsRaw = stored;
    if (stored) {
      const settings = JSON.parse(stored);
      cachedApiConfig = {
        baseUrl: settings.state?.baseUrl || '',
        apiKey: settings.state?.apiKey || '',
      };
      return cachedApiConfig;
    }
  } catch {
    // ignore parse errors
  }
  cachedApiConfig = { baseUrl: '', apiKey: '' };
  return cachedApiConfig;
};

const api = axios.create({
  timeout: 10000,
});

// Request interceptor to set baseURL and API key
api.interceptors.request.use((config) => {
  const { baseUrl, apiKey } = getApiConfig();

  // If API base URL is not configured, reject the physical request
  if (!baseUrl) {
    return Promise.reject(new Error('no_api_config'));
  }

  // Set baseURL dynamically
  config.baseURL = `${baseUrl.replace(/\/+$/, '')}/api/v1`;
  // Add API key header
  if (apiKey) config.headers['X-API-Key'] = apiKey;

  return config;
});

// 响应拦截器
api.interceptors.response.use(
  (response) => {
    const data = response.data as ApiResponse<unknown>;
    if (data.code !== 0) {
      return Promise.reject(new Error(data.message || 'Request failed'));
    }
    return response;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// 车辆 API


export const carApi = {
  getAll: async (signal?: AbortSignal, includeFirstStatus = false): Promise<ListedCar[]> => {
    const res = await api.get<ApiResponse<ListedCar[]>>('/cars', {
      signal,
      params: includeFirstStatus ? { includeStatus: 'first' } : undefined,
    });
    return res.data.data || [];
  },

  getStatus: async (carId:number,signal?:AbortSignal): Promise<CarStatus> => {
    const res = await api.get<ApiResponse<CarStatus>>(`/cars/${carId}/status`,{signal});
    return res.data.data!;
  },
};

// 充电 API
export const chargeApi = {
  getPricing: async (id: number, signal?: AbortSignal): Promise<ChargePricing> => {
    const res = await api.get<ApiResponse<ChargePricing>>(`/charges/${id}/pricing`, { signal });
    if (!res.data.data?.revision) throw new Error('Charge pricing unavailable');
    return res.data.data;
  },

  savePricing: async (id: number, change: PricingChange): Promise<ChargePricing> => {
    const res = await api.put<ApiResponse<ChargePricing>>(`/charges/${id}/pricing`, change);
    if (!res.data.data?.revision) throw new Error('Charge pricing was not saved');
    return res.data.data;
  },

  getList: async (carId: number, page = 1, pageSize = 20, startDate?: string, endDate?: string, signal?: AbortSignal): Promise<ListResponse<ChargeListItem>> => {
    const res = await api.get<ApiResponse<ListResponse<ChargeListItem>>>(`/cars/${carId}/charges`, {
      params: { page, pageSize, startDate, endDate },
      signal,
    });
    return res.data.data || { items: [], pagination: { page, pageSize, total: 0 } };
  },

  getDetail: async (chargeId: number, signal?: AbortSignal): Promise<ChargeDetail> => {
    const res = await api.get<ApiResponse<ChargeDetail>>(`/charges/${chargeId}`, { signal });
    return res.data.data!;
  },

  getStats: async (chargeId: number, signal?: AbortSignal): Promise<ChargeStats> => {
    const res = await api.get<ApiResponse<ChargeStats>>(`/charges/${chargeId}/stats`, { signal });
    return res.data.data!;
  },

  getStatsSummary: async (carId: number, startDate?: string, endDate?: string, signal?: AbortSignal): Promise<ChargeStatsSummary> => {
    const res = await api.get<ApiResponse<ChargeStatsSummary>>(`/cars/${carId}/charges/stats_summary`, {
      params: { startDate, endDate },
      signal,
    });
    return res.data.data!;
  },
};

// 驾驶 API
export const driveApi = {
  getList: async (carId: number, page = 1, pageSize = 20, startDate?: string, endDate?: string, signal?: AbortSignal): Promise<ListResponse<DriveListItem>> => {
    const res = await api.get<ApiResponse<ListResponse<DriveListItem>>>(`/cars/${carId}/drives`, {
      params: { page, pageSize, startDate, endDate },
      signal,
    });
    return res.data.data || { items: [], pagination: { page, pageSize, total: 0 } };
  },

  getDetail: async (driveId: number, signal?: AbortSignal): Promise<DriveDetail> => {
    const res = await api.get<ApiResponse<DriveDetail>>(`/drives/${driveId}`, { signal });
    return res.data.data!;
  },

  getPositions: async (driveId: number, signal?: AbortSignal): Promise<DrivePosition[]> => {
    const res = await api.get<ApiResponse<DrivePosition[]>>(`/drives/${driveId}/positions`, { signal });
    return res.data.data || [];
  },

  getAllDrivesPositions: async (carId: number, startDate?: string, endDate?: string, signal?: AbortSignal): Promise<DriveTrack[]> => {
    const res = await api.get<ApiResponse<DriveTrack[]>>(`/cars/${carId}/drives/positions`, {
      params: { startDate, endDate },
      signal,
    });
    return res.data.data || [];
  },

  getStatsSummary: async (carId: number, startDate?: string, endDate?: string, signal?: AbortSignal): Promise<DriveStatsSummary> => {
    const res = await api.get<ApiResponse<DriveStatsSummary>>(`/cars/${carId}/drives/stats_summary`, {
      params: { startDate, endDate },
      signal,
    });
    return res.data.data!;
  },

  getSpeedHistogram: async (carId: number, startDate?: string, endDate?: string, signal?: AbortSignal): Promise<SpeedHistogramItem[]> => {
    const res = await api.get<ApiResponse<SpeedHistogramItem[]>>(`/cars/${carId}/drives/speed_histogram`, {
      params: { startDate, endDate },
      signal,
    });
    return res.data.data || [];
  },

  getDriveSpeedHistogram: async (driveId: number, signal?: AbortSignal): Promise<SpeedHistogramItem[]> => {
    const res = await api.get<ApiResponse<SpeedHistogramItem[]>>(`/drives/${driveId}/speed_histogram`, { signal });
    return res.data.data || [];
  },
};

// 统计 API
export const statsApi = {
  getDatabaseSize: async (signal?: AbortSignal): Promise<DatabaseSize> => {
    const res = await api.get<ApiResponse<DatabaseSize>>('/stats/database-size', { signal });
    const size = res.data.data;
    if (!size || !Number.isSafeInteger(size.sizeBytes) || size.sizeBytes < 0) {
      throw new Error('database_size_missing');
    }
    return size;
  },
  getOverview: async (carId:number,signal?:AbortSignal): Promise<OverviewStats> => {
    const res = await api.get<ApiResponse<OverviewStats>>(`/cars/${carId}/stats/overview`,{signal});
    return res.data.data!;
  },

  getEfficiency: async (carId: number, days = 30): Promise<EfficiencyStats> => {
    const res = await api.get<ApiResponse<EfficiencyStats>>(`/cars/${carId}/stats/efficiency`, {
      params: { days },
    });
    return res.data.data!;
  },

  getBattery: async (carId: number, signal?: AbortSignal): Promise<BatteryStats> => {
    const res = await api.get<ApiResponse<BatteryStats>>(`/cars/${carId}/stats/battery`, { signal });
    return res.data.data!;
  },

  getTempEfficiency: async (
    carId: number,
    startDate?: string,
    endDate?: string,
    signal?: AbortSignal
  ): Promise<TempEfficiencyStats> => {
    const res = await api.get<ApiResponse<TempEfficiencyStats>>(`/cars/${carId}/stats/temp-efficiency`, {
      params: { startDate, endDate },
      signal,
    });
    return res.data.data!;
  },

  getDCChargingCurve: async (
    carId: number,
    startDate?: string,
    endDate?: string,
    signal?: AbortSignal
  ): Promise<DCChargingCurveStats> => {
    const res = await api.get<ApiResponse<DCChargingCurveStats>>(`/cars/${carId}/stats/dc-charging-curve`, {
      params: { startDate, endDate },
      signal,
    });
    return res.data.data!;
  },

  getSleepHealth: async (carId: number, days = 30, signal?: AbortSignal): Promise<SleepHealthStats> => {
    const res = await api.get<ApiResponse<SleepHealthStats>>(`/cars/${carId}/stats/sleep-health`, {
      params: { days },
      signal,
    });
    return res.data.data!;
  },

  getChargingMix: async (
    carId: number,
    startDate?: string,
    endDate?: string,
    signal?: AbortSignal
  ): Promise<ChargingMixStats> => {
    const res = await api.get<ApiResponse<ChargingMixStats>>(`/cars/${carId}/stats/charging-mix`, {
      params: { startDate, endDate },
      signal,
    });
    return res.data.data!;
  },

  getHabits: async (
    carId: number,
    startDate?: string,
    endDate?: string,
    signal?: AbortSignal
  ): Promise<HabitHeatmapStats> => {
    const res = await api.get<ApiResponse<HabitHeatmapStats>>(`/cars/${carId}/stats/habits`, {
      params: { startDate, endDate },
      signal,
    });
    return res.data.data!;
  },

  getSocHistory: async (carId: number, hours = 24, from?: string, to?: string, signal?:AbortSignal): Promise<SocDataPoint[]> => {
    const params: Record<string, number|string> = { hours };
    if (from) params.from = from;
    if (to) params.to = to;
    const res = await api.get<ApiResponse<SocDataPoint[]>>(`/cars/${carId}/stats/soc-history`, {
      params,signal,
    });
    return res.data.data || [];
  },

  getStatesTimeline: async (carId: number, hours = 24, from?: string, to?: string, signal?:AbortSignal): Promise<StateTimelineItem[]> => {
    const params: Record<string, number|string> = { hours };
    if (from) params.from = from;
    if (to) params.to = to;
    const res = await api.get<ApiResponse<StateTimelineItem[]>>(`/cars/${carId}/stats/states-timeline`, {
      params,signal,
    });
    return res.data.data || [];
  },
};

// 设置 API
export const settingsApi = {
  get: async (): Promise<Record<string, string>> => {
    const res = await api.get<ApiResponse<Record<string, string>>>('/settings');
    return res.data.data || {};
  },

  update: async (key: string, value: string): Promise<void> => {
    await api.post('/settings', { key, value });
  },

  batchUpdate: async (settings: Record<string, string>): Promise<void> => {
    await api.put('/settings', settings);
  },
};

// 背景图片 API
export const backgroundApi = {
  // 获取背景图片
  get: async (): Promise<{ image: string; originalImage: string; hash: string }> => {
    const res = await api.get<ApiResponse<{ image: string; originalImage: string; hash: string }>>('/background-image', { timeout: 90000 });
    return {
      image: res.data.data?.image || '',
      originalImage: res.data.data?.originalImage || '',
      hash: res.data.data?.hash || '',
    };
  },

  // 仅获取背景图片的 MD5 Hash（轻量接口，用于缓存比对）
  getHash: async (): Promise<string> => {
    const res = await api.get<ApiResponse<{ hash: string }>>('/background-image/hash');
    return res.data.data?.hash || '';
  },

  // 上传背景图片（Base64 格式）
  upload: async (imageBase64: string, originalImage?: string): Promise<string> => {
    const payload: { image: string; originalImage?: string } = { image: imageBase64 };
    if (originalImage) {
      payload.originalImage = originalImage;
    }
    const res = await api.post<ApiResponse<{ hash?: string }>>('/background-image', payload, { timeout: 90000 });
    return res.data.data?.hash || '';
  },

  // 删除背景图片
  delete: async (): Promise<void> => {
    await api.delete('/background-image');
  },
};

