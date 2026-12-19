import dayjs from 'dayjs';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCopy } from './format';

export const presets = [
  'today',
  'last24h',
  'week',
  'month',
  'quarter',
  'year',
  'lastNHours',
  'custom',
  'all',
] as const;
export type Preset = (typeof presets)[number];
export type Dates = { preset: Preset; start?: string; end?: string; hours?: number };

export function datesFor(preset: Preset, start?: string, end?: string, hours = 6): Dates {
  const now = dayjs(),
    today = now.format('YYYY-MM-DD');
  if (
    start &&
    end &&
    dayjs(start).isValid() &&
    dayjs(end).isValid() &&
    dayjs(end).valueOf() >= dayjs(start).valueOf()
  )
    return { preset, start, end, hours };
  if (preset === 'all') return { preset };
  if (preset === 'last24h' || preset === 'lastNHours') {
    const n = preset === 'last24h' ? 24 : Math.min(99, Math.max(1, hours || 6));
    return { preset, hours: n, start: now.subtract(n, 'hour').toISOString(), end: now.toISOString() };
  }
  const days =
    preset === 'today'
      ? 1
      : preset === 'month'
        ? 30
        : preset === 'quarter'
          ? 90
          : preset === 'year'
            ? 365
            : 7;
  return {
    preset: preset === 'custom' ? 'week' : preset,
    start: now.subtract(days - 1, 'day').format('YYYY-MM-DD'),
    end: today,
  };
}
export function useDateLabels() {
  const copy = useCopy();
  return {
    today: copy('今天', 'Today'),
    last24h: copy('24 小时', '24 hours'),
    week: copy('近 7 天', 'Last 7 days'),
    month: copy('近 30 天', '30 days'),
    quarter: copy('近 90 天', '90 days'),
    year: copy('近一年', 'Year'),
    custom: copy('自定义', 'Custom'),
    lastNHours: copy('近 N 小时', 'Last N hours'),
    all: copy('全部', 'All time'),
  };
}
export function useDates() {
  const [params, setParams] = useSearchParams();
  const labels = useDateLabels();
  const value = params.get('preset') as Preset;
  const preset = presets.includes(value) ? value : params.get('start') ? 'custom' : 'week';
  const dates = useMemo(
    () =>
      datesFor(
        preset,
        params.get('start') || undefined,
        params.get('end') || undefined,
        Number(params.get('customHours')) || 6
      ),
    [params, preset]
  );
  const label =
    dates.preset === 'custom'
      ? [dates.start, dates.end]
          .filter((v, i, all) => i === 0 || v !== all[0])
          .map((v) => dayjs(v).format('M/D'))
          .join(' – ')
      : dates.preset === 'lastNHours'
        ? labels.lastNHours.replace('N', String(dates.hours))
        : labels[dates.preset];
  function setDates(next: Dates) {
    const q = new URLSearchParams(params);
    q.set('preset', next.preset);
    ['start', 'end', 'page', 'customHours', 'selected'].forEach((key) => q.delete(key));
    if (next.start) q.set('start', next.start);
    if (next.end) q.set('end', next.end);
    if (next.hours) q.set('customHours', String(next.hours));
    setParams(q, { replace: true });
  }
  return { dates, label, setDates };
}
export function sharedDates(query: string) {
  const params = new URLSearchParams(query);
  const next = new URLSearchParams();
  for (const name of ['preset', 'start', 'end', 'customHours', 'view']) {
    const value = params.get(name);
    if (value) next.set(name, value);
  }
  return next.size ? '?' + next.toString() : '';
}
