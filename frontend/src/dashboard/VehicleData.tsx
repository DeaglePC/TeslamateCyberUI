import { rememberLaunch, takeLaunch } from '@/services/launch';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isAxiosError } from 'axios';
import { carApi, chargeApi, driveApi, statsApi } from '@/services/api';
import type { ChargeListItem, DriveListItem } from '@/types';
import { useSettingsStore } from '@/store/settings';
import { isChineseLanguage } from '@/utils/locale';
import { useResource, invalidateResourceCache } from './useResource';
import { clearDashboardPreview, dashboardPreviewBridge, notifyWatch } from './bridge';
import { useWatchAppearance } from './useWatchAppearance';
import { range, carName, distance, formatted, lengthUnit, temperature, valid } from './format';
import { factoryPaint, vehicleBody } from '@/vehicle/model';
import { paints, posterFrame } from '@/vehicle/paint';

export type Trip = (DriveListItem & { kind: 'drive' }) | (ChargeListItem & { kind: 'charge' });
export function combineActivity(drives: DriveListItem[], charges: ChargeListItem[]): Trip[] {
  return [
    ...drives.map((d) => ({ ...d, kind: 'drive' as const })),
    ...charges.map((c) => ({ ...c, kind: 'charge' as const })),
  ].sort((a, b) => Date.parse(b.startDate) - Date.parse(a.startDate));
}

function useFleet() {
  const { baseUrl, selectedCarId, setSelectedCarId, apiKey, unit, language, amapKey, mapType, theme } = useSettingsStore();
  const { themeAccent, wallpaper } = useWatchAppearance();
  // A credential change triggers a fresh read even if the URL was unchanged.
  const [revision, setRevision] = useState(0);
  const [inspecting, inspect] = useState(false);
  const cars = useResource('cars', async (signal, prime) => {
    const early = takeLaunch('list', { baseUrl, apiKey, selectedCarId });
    const list = (early && await early) ?? await carApi.getAll(signal, selectedCarId == null);
    const first = list[0];
    // Older servers return just the list. The normal status request then runs.
    if (selectedCarId == null && first?.initialStatus && first.initialStatus.carId === first.id) {
      prime(`status-${first.id}`, first.initialStatus);
    }
    return list;
  }, 30000, true);
  const car = cars.data?.find((c) => c.id === selectedCarId) || cars.data?.[0];
  const id = car?.id;
  // Start both requests together on cold launches. Only expose a status
  // (or its error) after the list confirms the selection for this server.
  const statusId = id ?? (cars.pending ? selectedCarId : null);
  const requestedStatus = useResource(
    statusId ? `status-${statusId}` : null,
    async (signal) => {
      const early = takeLaunch('status', { baseUrl, apiKey, selectedCarId: statusId });
      const reading = early && await early;
      if (reading && reading.carId === statusId) return reading;
      return carApi.getStatus(statusId!, signal);
    },
    30000,
    true
  );
  const status = car
    ? requestedStatus
    : { ...requestedStatus, data: undefined, error: undefined, updatedAt: undefined };
  const overview = useResource(
    id ? `summary-${id}` : null,
    (signal) => statsApi.getOverview(id!, signal),
    30000,
    true
  );
  const drives = useResource(id ? `drives-${id}` : null, (signal) => driveApi.getList(id!, 1, 8, undefined, undefined, signal), 120000);
  const charges = useResource(id ? `charges-${id}` : null, (signal) => chargeApi.getList(id!, 1, 8, undefined, undefined, signal), 120000);
  const recent = useMemo(
    () => combineActivity(drives.data?.items || [], charges.data?.items || []),
    [drives.data, charges.data]
  );
  const primary = status.data,
    summary = overview.data;
  const charging = summary?.isCharging ?? primary?.state === 'charging';
  const connected = !!cars.data && !cars.error && !status.error;
  const body = car && vehicleBody(car);
  const paint = car ? factoryPaint(car) : 'neutral';
  const { refresh: refreshCars } = cars;
  const { refresh: refreshStatus } = status;
  const { refresh: refreshOverview } = overview;
  const { refresh: refreshDrives } = drives;
  const { refresh: refreshCharges } = charges;
  const refreshCharging = useCallback(() => {
    invalidateResourceCache();
    refreshOverview();
    refreshCharges();
  }, [refreshOverview, refreshCharges]);
  const refresh = useCallback(() => {
    invalidateResourceCache();
    refreshCars();
    refreshStatus();
    refreshOverview();
    refreshDrives();
    refreshCharges();
    setRevision((n) => n + 1);
  }, [refreshCars, refreshStatus, refreshOverview, refreshDrives, refreshCharges]);
  useEffect(() => {
    if (id && id !== selectedCarId) setSelectedCarId(id);
  }, [id, selectedCarId, setSelectedCarId]);
  useEffect(() => {
    const reload = () => refresh();
    window.addEventListener('online', reload);
    window.cyberRefresh = () => {
      reload();
      if (window.webkit?.messageHandlers?.vehicleSnapshot) {
        const origin = useSettingsStore.getState().baseUrl;
        void statsApi
          .getDatabaseSize()
          .then((result) => {
            if (origin === useSettingsStore.getState().baseUrl)
              notifyWatch({ storageOnly: true, databaseBytes: result.sizeBytes, mock: result.mock });
          })
          .catch(() => {
            if (origin === useSettingsStore.getState().baseUrl)
              notifyWatch({ storageOnly: true, databaseBytes: null });
          });
      }
    };
    return () => {
      window.removeEventListener('online', reload);
      delete window.cyberRefresh;
    };
  }, [refresh]);
  const [credential, setCredential] = useState(apiKey);
  useEffect(() => {
    if (apiKey !== credential) {
      setCredential(apiKey);
      refresh();
    }
  }, [apiKey, credential, refresh]);
  useEffect(() => {
    const preview = dashboardPreviewBridge();
    if (!preview) return;
    const denied = [cars.error, status.error].some(
      (error) => isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0)
    );
    if (denied || (cars.data && !car) || (primary && primary.carId !== car?.id)) {
      clearDashboardPreview();
      return;
    }
    if (cars.error || status.error) {
      preview.postMessage({ action: 'unavailable' });
      return;
    }
    if (!car || car.id !== selectedCarId || !primary || !status.updatedAt) return;
    // Only the fields shown on the launch screen. Never persist the response,
    // route, location, lock state, credentials, or a vehicle identifier.
    const odometer = primary.odometer || summary?.currentOdometer;
    const name = car.name || carName(car);
    const display = {
      english: !isChineseLanguage(language), light: theme === 'light', metric: unit === 'metric',
      body: body ?? undefined, ...posterFrame(paint),
    };
    rememberLaunch({ baseUrl, apiKey: apiKey || '', selectedCarId, ...display });
    preview.postMessage({
      action: 'save',
      at: status.updatedAt,
      name: name === car.vin ? 'Tesla' : name.slice(0, 80),
      ...display,
      battery: primary.hasBattery !== false && valid(primary.batteryLevel) &&
        primary.batteryLevel >= 0 && primary.batteryLevel <= 100 ? primary.batteryLevel : null,
      range: formatted(range(primary, unit)),
      odometer: formatted(valid(odometer) ? distance(odometer, unit) : undefined),
      cabin: temperature(summary?.insideTemp ?? primary.insideTemp, unit),
      outside: temperature(summary?.outsideTemp ?? primary.outsideTemp, unit),
    });
  }, [baseUrl, apiKey, cars.data, cars.error, car, selectedCarId, primary, summary, status.updatedAt, status.error,
      language, theme, unit, body, paint]);
  useEffect(() => {
    if (!window.webkit?.messageHandlers?.vehicleSnapshot) return;
    if (!car || !primary) {
      // Wait for the new vehicle instead of replacing the Watch dashboard
      // with an empty snapshot while the selection is still loading.
      if ((cars.data || cars.error) && (!car || status.error))
        notifyWatch({
          connected: true,
          themeAccent,
          wallpaper,
          empty: !cars.data?.length,
          stale: !!cars.error || !!status.error,
          language,
        });
      return;
    }
    const drive = drives.data?.items?.[0],
      charge = charges.data?.items?.[0];
    // Send only the glance, never a server URL, API key, VIN, or complete trips.
    notifyWatch({
      connected: true,
      themeAccent,
      wallpaper,
      stale: !connected,
      language,
      unit: lengthUnit(unit),
      name: car.name || carName(car),
      model: car.model,
      body,
      paint,
      paintHex: paints[paint].swatch,
      at: status.updatedAt,
      charging,
      state: primary.state,
      battery: primary.hasBattery === false ? undefined : primary.batteryLevel,
      range: range(primary, unit) ?? undefined,
      locked: primary.locked,
      location: primary.geofence || summary?.lastAddress,
      latitude: primary.latitude ?? summary?.lastLatitude,
      longitude: primary.longitude ?? summary?.lastLongitude,
      cabin: primary.insideTemp ?? summary?.insideTemp,
      outside: primary.outsideTemp ?? summary?.outsideTemp,
      odometer: primary.odometer || summary?.currentOdometer,
      power: summary?.chargingPower,
      etaHours: summary?.timeToFullCharge,
      added: summary?.chargeEnergyAdded,
      duration: summary?.chargeDurationMin,
      mapKeySaved: !!amapKey,
      usingAmap: mapType === 'amap',
      drive: drive && {
        start: drive.startDate,
        min: drive.durationMin,
        from: drive.startLocation,
        to: drive.endLocation,
        distance: drive.distance,
        efficiency: drive.efficiency,
        before: drive.startBatteryLevel,
        after: drive.endBatteryLevel,
      },
      charge: charge && {
        id: charge.id,
        start: charge.startDate,
        end: charge.endDate,
        min: charge.durationMin,
        location: charge.location,
        energy: charge.chargeEnergyAdded,
        cost: charge.cost,
        before: charge.startBatteryLevel,
        after: charge.endDate ? charge.endBatteryLevel : primary.batteryLevel,
      },
    });
  }, [
    car,
    primary,
    summary,
    connected,
    themeAccent,
    wallpaper,
    charging,
    body,
    paint,
    drives.data,
    charges.data,
    status.updatedAt,
    status.error,
    cars.data,
    cars.error,
    amapKey,
    mapType,
    unit,
    language,
  ]);
  return useMemo(
    () => ({
      cars,
      car,
      primary,
      summary,
      status,
      overview,
      drives,
      charges,
      recent,
      charging,
      connected,
      body,
      paint,
      refresh,
      refreshCharging,
      revision,
      inspecting,
      inspect,
    }),
    [
      cars,
      car,
      primary,
      summary,
      status,
      overview,
      drives,
      charges,
      recent,
      charging,
      connected,
      body,
      paint,
      refresh,
      refreshCharging,
      revision,
      inspecting,
    ]
  );
}
const Fleet = createContext<ReturnType<typeof useFleet> | null>(null);
export function VehicleProvider({ children }: { children: ReactNode }) {
  const data = useFleet();
  return <Fleet.Provider value={data}>{children}</Fleet.Provider>;
}
export function useVehicle() {
  const data = useContext(Fleet);
  if (!data) throw new Error('Missing vehicle provider');
  return data;
}
