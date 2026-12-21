import { platform, type Platform } from '@/dashboard/bridge';
import { appName } from '@/dashboard/format';
import type { MapType } from '@/store/settings';
import { wgsToGcj } from './geo';

export interface ExternalMapTarget {
  latitude: number;
  longitude: number;
  label?: string;
}

export interface ExternalMapPayload {
  provider: 'amap' | 'default';
  lat: number;
  lon: number;
  gcjLat: number;
  gcjLon: number;
  label: string;
}

function cleanLabel(label?: string) {
  const trimmed = label?.trim();
  if (!trimmed || trimmed === 'Unknown') return '';
  return trimmed;
}

function isMacBrowser() {
  if (typeof navigator === 'undefined') return false;
  return /Mac/i.test(navigator.platform || navigator.userAgent);
}

export function buildExternalMapLink(
  target: ExternalMapTarget,
  mapType: MapType,
  currentPlatform: Platform = platform()
): { href: string; payload: ExternalMapPayload } {
  const { latitude: lat, longitude: lon } = target;
  const [gcjLat, gcjLon] = wgsToGcj(lat, lon);
  const label = cleanLabel(target.label);
  const latStr = lat.toFixed(6);
  const lonStr = lon.toFixed(6);
  const gcjLatStr = gcjLat.toFixed(6);
  const gcjLonStr = gcjLon.toFixed(6);
  const displayName = label || `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

  if (mapType === 'amap') {
    const params = new URLSearchParams({
      position: `${gcjLonStr},${gcjLatStr}`,
      name: displayName,
      src: appName,
      coordinate: 'gaode',
      callnative: '1',
    });
    return {
      href: `https://uri.amap.com/marker?${params.toString()}`,
      payload: { provider: 'amap', lat, lon, gcjLat, gcjLon, label: displayName },
    };
  }

  const apple =
    currentPlatform === 'ios' ||
    currentPlatform === 'ipad' ||
    currentPlatform === 'mac' ||
    (currentPlatform === 'desktop' && isMacBrowser());

  let href: string;
  if (apple) {
    const params = new URLSearchParams({
      ll: `${latStr},${lonStr}`,
      q: displayName,
    });
    href = `https://maps.apple.com/?${params.toString()}`;
  } else if (currentPlatform === 'android') {
    const query = label ? `${latStr},${lonStr}(${encodeURIComponent(label)})` : `${latStr},${lonStr}`;
    href = `geo:${latStr},${lonStr}?q=${query}`;
  } else {
    href = `https://www.openstreetmap.org/?mlat=${latStr}&mlon=${lonStr}#map=16/${latStr}/${lonStr}`;
  }

  return {
    href,
    payload: { provider: 'default', lat, lon, gcjLat, gcjLon, label: displayName },
  };
}

export function openExternalMapNative(payload: ExternalMapPayload): boolean {
  const appleHandler = window.webkit?.messageHandlers?.openMap;
  if (appleHandler) {
    appleHandler.postMessage(payload);
    return true;
  }
  const androidHandler = window.cyberSystem?.openMap;
  if (androidHandler) {
    androidHandler(
      payload.provider,
      payload.lat,
      payload.lon,
      payload.gcjLat,
      payload.gcjLon,
      payload.label
    );
    return true;
  }
  return false;
}
