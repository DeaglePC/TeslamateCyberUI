import { attachLaunchPort, forgetLaunch, type LaunchHandler } from '@/services/launch';
export type Platform = 'desktop' | 'android' | 'ios' | 'ipad' | 'mac' | 'windows';
export type Tab = 'home' | 'drive' | 'charge' | 'settings';
export const routes: Record<Tab, string> = {
  home: '/',
  drive: '/drives',
  charge: '/charges',
  settings: '/settings',
};

type Bridge<T> = { postMessage: (payload: T) => void };
type PreviewEvent =
  | { action: 'clear' | 'unavailable' }
  | {
      action: 'save';
      at: number;
      name: string;
      english: boolean;
      light: boolean;
      metric: boolean;
      battery: number | null;
      range: string;
      odometer: string;
      cabin: string;
      outside: string;
      body?: string;
      group: number;
      row: number;
      count: number;
    };

declare global {
  interface Window {
    cyberNative?: Exclude<Platform, 'desktop'>;
    cyberPreview?: Bridge<PreviewEvent>;
    cyberNavigate?: (page: Tab) => void;
    cyberRefresh?: () => void;
    cyberOpenChargePricing?: (id: number) => boolean;
    cyberExport?: string;
    cyberSystem?: {
      setLightAppearance: (light: boolean) => void;
      openMap?: (
        provider: 'amap' | 'default',
        lat: number,
        lon: number,
        gcjLat: number,
        gcjLon: number,
        label: string
      ) => void;
    };
    webkit?: {
      messageHandlers?: {
        cyberTabs?: Bridge<{
          active: Tab;
          show: boolean;
          solid: boolean;
          appearance: string;
          accentHex?: string;
          pageHex?: string;
          cardHex?: string;
          language: string;
        }>;
        vehicleSnapshot?: Bridge<Record<string, unknown>>;
        dashboardPreview?: Bridge<PreviewEvent>;
        launchFleet?: LaunchHandler;
        openMap?: Bridge<{
          provider: 'amap' | 'default';
          lat: number;
          lon: number;
          gcjLat: number;
          gcjLon: number;
          label: string;
        }>;
      };
    };
  }
}

// Android transfers a private port to the bundled main document on load.
// A fast API response can arrive first. Preserve a pending clear even if
// the next connection is unavailable before the port has been attached.
function androidPreviewBridge(): Bridge<PreviewEvent> {
  let port: MessagePort | undefined;
  let pending: PreviewEvent | undefined;
  let clearFirst = false;
  window.addEventListener('message', (event) => {
    if (event.source !== null || event.data !== 'dashboardPreview' || !event.ports[0]) return;
    port?.close();
    port = event.ports[0];
    if (clearFirst) port.postMessage('{"action":"clear"}');
    if (window.cyberLaunch) attachLaunchPort(port);
    if (pending) port.postMessage(JSON.stringify(pending));
    clearFirst = false;
    pending = undefined;
  });
  return {
    postMessage(event) {
      if (port) port.postMessage(JSON.stringify(event));
      else if (event.action === 'clear') {
        clearFirst = true;
        pending = undefined;
      } else pending = event;
    },
  };
}

const androidPreview = typeof window !== 'undefined' && window.cyberNative === 'android'
  ? androidPreviewBridge()
  : undefined;

export function dashboardPreviewBridge() {
  if (window.cyberNative === 'windows') return window.cyberPreview;
  return androidPreview ?? window.webkit?.messageHandlers?.dashboardPreview;
}

export function clearDashboardPreview() {
  forgetLaunch();
  dashboardPreviewBridge()?.postMessage({ action: 'clear' });
}

export function platform(): Platform {
  if (window.cyberNative) return window.cyberNative;
  if (/Android/i.test(navigator.userAgent)) return 'android';
  if (
    /iPad/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
    return 'ipad';
  return /iPhone|iPod/i.test(navigator.userAgent) ? 'ios' : 'desktop';
}
export function notifyWatch(data: Record<string, unknown>) {
  const watch = window.webkit?.messageHandlers?.vehicleSnapshot;
  if (watch) watch.postMessage(JSON.parse(JSON.stringify(data)));
}
