export type Platform = 'desktop' | 'android' | 'ios' | 'ipad' | 'mac';
export type Tab = 'home' | 'drive' | 'charge' | 'settings';
export const routes: Record<Tab, string> = {
  home: '/',
  drive: '/drives',
  charge: '/charges',
  settings: '/settings',
};

type Bridge<T> = { postMessage: (payload: T) => void };
declare global {
  interface Window {
    cyberNative?: 'ios' | 'ipad' | 'mac' | 'android';
    cyberNavigate?: (page: Tab) => void;
    cyberRefresh?: () => void;
    cyberOpenChargePricing?: (id: number) => boolean;
    cyberExport?: string;
    cyberSystem?: { setLightAppearance: (light: boolean) => void };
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
      };
    };
  }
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
