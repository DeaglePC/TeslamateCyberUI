import type { ListedCar } from './launch';
export type ConnectionProblem = 'missing' | 'invalid' | 'auth' | 'timeout' | 'server' | 'wrongServer';

export function serverAddress(input: string): string {
  const value = input.trim();
  if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\?#<>]/.test(value)) return '';
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password || url.port === '0') return '';
    return url.origin + url.pathname.replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
  } catch {
    return '';
  }
}

// A valid /health response doesn't prove that the user can access vehicle data.
// Verify a candidate separately, before either field enters the persisted store.
export async function testConnection(
  input: string,
  apiKey: string,
  signal: AbortSignal
): Promise<ConnectionProblem | { cars?: ListedCar[] }> {
  const url = serverAddress(input);
  if (!url) return input.trim() ? 'invalid' : 'missing';
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) return 'server';
  signal.addEventListener('abort', cancel, { once: true });
  const timer = window.setTimeout(cancel, 10000);
  try {
    const res = await fetch(url + '/api/v1/auth/test?includeStatus=first', {
      headers: apiKey.trim() ? { 'X-API-Key': apiKey.trim() } : {},
      signal: controller.signal,
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    if (res.status === 401 || res.status === 403) return 'auth';
    if (!res.ok) return 'server';
    const result = await res.json().catch(() => null);
    if (result?.status !== 'ok' && !(result?.code === 0 && result.data?.status === 'ok'))
      return 'wrongServer';
    const cars = result.status === 'ok' ? result.cars : result.data.cars;
    return Array.isArray(cars) ? { cars } : {};
  } catch {
    return controller.signal.aborted ? 'timeout' : 'server';
  } finally {
    signal.removeEventListener('abort', cancel);
    clearTimeout(timer);
  }
}
