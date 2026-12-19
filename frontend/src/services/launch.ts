import { AxiosError } from 'axios';
import type { Car, CarStatus } from '@/types';

export type ListedCar = Car & { initialStatus?: CarStatus };
type Connection = { baseUrl: string; apiKey: string; selectedCarId: number | null };
type Profile = Connection & {
  english: boolean;
  light: boolean;
  metric: boolean;
  body?: string;
  group: number;
  row: number;
  count: number;
};
type Fleet = { cars: ListedCar[]; status?: CarStatus };
type NativeRequest = ({ action: 'take' } & Connection) | ({ action: 'remember' } & Profile);
export type LaunchHandler = { postMessage(value: NativeRequest): Promise<Fleet | null> };

declare global {
  interface Window {
    cyberLaunch?: boolean;
    takeEarlyCars?: (config: Connection) => { list: Promise<Response | null>; status?: Promise<Response | null> } | undefined;
  }
}

// The Android channel is sent only to the installed main document. No credentials
// go through global JavaScript interfaces, the display cache or the Watch.
let android: MessagePort | undefined;
let waiting: ((port: MessagePort) => void) | undefined;
let deferred: Profile | undefined;
export function attachLaunchPort(port: MessagePort) {
  android?.close();
  android = port;
  waiting?.(port);
  waiting = undefined;
  if (deferred) rememberLaunch(deferred);
  deferred = undefined;
}

function nativeTake(config: Connection): Promise<Fleet | null> {
  const message = { action: 'take' as const, ...config };
  return new Promise<Fleet | null>((resolve) => {
    let timer: number;
    const finish = (result: Fleet | null) => {
      clearTimeout(timer);
      waiting = undefined;
      resolve(result);
    };
    timer = window.setTimeout(() => finish(null), 2200);
    const apple = window.webkit?.messageHandlers?.launchFleet;
    if (apple) {
      apple.postMessage(message).then(finish, () => finish(null));
      return;
    }
    const take = (port: MessagePort) => {
      port.onmessage = (event) => {
        port.onmessage = null;
        try { finish(JSON.parse(event.data)); } catch { finish(null); }
      };
      port.postMessage(JSON.stringify(message));
    };
    if (android) take(android);
    else {
      // onPageFinished normally supplies the port just after this module runs.
      // If no bridge arrives, start the browser request without waiting for
      // the much longer native network timeout.
      const portTimeout = window.setTimeout(() => finish(null), 200);
      waiting = (port) => {
        clearTimeout(portTimeout);
        take(port);
      };
    }
  }).catch(() => null);
}

let remembered = '';
export function rememberLaunch(config: Profile) {
  const apple = window.webkit?.messageHandlers?.launchFleet;
  if (!apple && !window.cyberLaunch) return;
  if (!apple && !android) {
    deferred = config;
    return;
  }
  const value = { action: 'remember' as const, ...config };
  const encoded = JSON.stringify(value);
  if (remembered === encoded) return;
  remembered = encoded;
  if (apple) void apple.postMessage(value).catch(() => { remembered = ''; });
  else android?.postMessage(encoded);
}

type Pending = Connection & {
  list?: Promise<ListedCar[] | undefined>;
  status?: Promise<CarStatus | undefined>;
  expires: number;
};
let pending: Pending | undefined;

export function forgetLaunch() {
  deferred = undefined;
  remembered = '';
  pending = undefined;
}

async function unpack<T>(result: Promise<Response | null>): Promise<T | undefined> {
  const response = await result;
  if (!response || !response.ok) {
    const error = new AxiosError('Vehicle request failed');
    if (response) error.response = { status: response.status } as NonNullable<typeof error.response>;
    throw error;
  }
  const json = await response.json();
  if (json.code !== 0) throw new Error('Invalid vehicle response');
  return json.data as T;
}

// A launch response is a single-use handoff, scoped just like the normal API
// cache. The request finishes before React on fast connections.
export function beginLaunch({ baseUrl, apiKey, selectedCarId }: Connection) {
  const config = { baseUrl, apiKey: apiKey || '', selectedCarId };
  const take = window.takeEarlyCars;
  delete window.takeEarlyCars;
  if (!baseUrl || new URLSearchParams(location.search).get('backend')) return;
  const early = take?.(config);
  const expires = Date.now() + 12000;
  if (early) {
    const list = unpack<ListedCar[]>(early.list);
    const status = early.status && unpack<CarStatus>(early.status);
    // The component may not mount (e.g. a redirect or an offline document).
    void list.catch(() => {});
    void status?.catch(() => {});
    pending = { ...config, expires, list, status };
  } else if (selectedCarId && (window.cyberLaunch || window.webkit?.messageHandlers?.launchFleet)) {
    const result = nativeTake(config).then((value) => {
      if (!Array.isArray(value?.cars) || !value.cars.some((car) => car?.id === selectedCarId) ||
          value.status?.carId !== selectedCarId) return null;
      return value;
    });
    pending = {
      ...config, expires,
      list: result.then((v) => v?.cars),
      status: result.then((v) => v?.status),
    };
  }
}

export function verifiedFleet(baseUrl: string, apiKey: string, cars: ListedCar[]) {
  pending = { baseUrl, apiKey, selectedCarId: null, expires: Date.now() + 12000, list: Promise.resolve(cars) };
}

export function takeLaunch<T extends 'list' | 'status'>(field: T, config: Connection) {
  const entry = pending;
  if (!entry || Date.now() > entry.expires || entry.baseUrl !== config.baseUrl ||
      entry.apiKey !== (config.apiKey || '') || entry.selectedCarId !== config.selectedCarId) {
    pending = undefined;
    return;
  }
  const result = entry[field];
  delete entry[field];
  if (!entry.list && !entry.status) pending = undefined;
  return result;
}
