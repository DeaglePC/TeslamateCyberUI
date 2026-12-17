import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { carApi, chargeApi, driveApi, statsApi } from '@/services/api';
import type { ChargeListItem, DriveListItem } from '@/types';
import { useSettingsStore } from '@/store/settings';
import { useResource, invalidateResourceCache } from './useResource';
import { notifyWatch } from './bridge';
import { useWatchAppearance } from './useWatchAppearance';
import { range, carName, lengthUnit } from './format';
import { factoryPaint, vehicleBody } from '@/vehicle/model';
import { paints } from '@/vehicle/paint';

export type Trip = (DriveListItem & { kind: 'drive' }) | (ChargeListItem & { kind: 'charge' });
export function combineActivity(drives: DriveListItem[], charges: ChargeListItem[]): Trip[] {
  return [
    ...drives.map((d) => ({ ...d, kind: 'drive' as const })),
    ...charges.map((c) => ({ ...c, kind: 'charge' as const })),
  ].sort((a, b) => Date.parse(b.startDate) - Date.parse(a.startDate));
}

function useFleet() {
  const { selectedCarId, setSelectedCarId, apiKey, unit, language, amapKey, mapType } = useSettingsStore();
  const { themeAccent, wallpaper } = useWatchAppearance();
  // A credential change triggers a fresh read even if the URL was unchanged.
  const [revision, setRevision] = useState(0);
  const [inspecting, inspect] = useState(false);
  const cars = useResource('cars', (signal) => carApi.getAll(signal), 30000, true);
  const car = cars.data?.find((c) => c.id === selectedCarId) || cars.data?.[0];
  const id = car?.id;
  const status = useResource(
    id ? `status-${id}` : null,
    (signal) => carApi.getStatus(id!, signal),
    30000,
    true
  );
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
