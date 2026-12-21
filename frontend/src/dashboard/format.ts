import { useCallback } from 'react';
import dayjs from 'dayjs';
import { catalog, vehicleBody } from '@/vehicle/model';
import { useSettingsStore, type UnitType, type LanguageType } from '@/store/settings';
import { getLanguageMeta, isChineseLanguage } from '@/utils/locale';
import { translateCopy } from '@/utils/translations';
import type { Car, CarStatus } from '@/types';

export const appName = 'Watt a Drive';
export const blank = '—';
export const valid = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const formatted = (v?: number | null, precision = 0) =>
  valid(v)
    ? v.toLocaleString('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision })
    : blank;
export const lengthUnit = (unit: UnitType) => (unit === 'metric' ? 'km' : 'mi');
export const distance = (v: number, unit: UnitType) => v * (unit === 'imperial' ? 0.621371 : 1);
export const range = (status: CarStatus, unit: UnitType) =>
  !valid(status.idealRange) || status.hasRange === false
    ? null
    : distance(status.idealRange / (status.rangeUnit === 'mi' ? 0.621371 : 1), unit);
export const efficiency = (wh: number, unit: UnitType) => (unit === 'imperial' ? wh / 0.621371 : wh);
export const temperature = (temp: number | undefined, unit: UnitType) =>
  valid(temp) ? formatted(unit === 'imperial' ? temp * 1.8 + 32 : temp, 1) : blank;
export function shortDay(date: string, lang: LanguageType) {
  const when = dayjs(date);
  if (when.isSame(dayjs(), 'day')) return translateCopy(lang, 'Today', '今天');
  if (when.isSame(dayjs().subtract(1, 'day'), 'day')) return translateCopy(lang, 'Yesterday', '昨天');
  const cjk = isChineseLanguage(lang) || lang === 'ja';
  const sameYearFormat =
    lang === 'ko' ? 'M월 D일' : cjk ? 'M 月 D 日' : 'MMM D';
  return when
    .locale(getLanguageMeta(lang).dayjsLocale)
    .format(when.isSame(dayjs(), 'year') ? sameYearFormat : 'YYYY/M/D');
}
export function carName(car?: Car) {
  const body = car && vehicleBody(car);
  return body ? catalog[body].name : car?.model || car?.name || 'Tesla';
}
export function storageSize(bytes: number) {
  const i = Math.min(5, Math.floor(Math.log10(Math.max(1, bytes)) / 3));
  return {
    value: formatted(bytes / 1000 ** i, i === 0 ? 0 : 2),
    unit: ['B', 'KB', 'MB', 'GB', 'TB', 'PB'][i],
  };
}
export function useCopy() {
  const language = useSettingsStore((s) => s.language);
  return useCallback(
    (chinese: string, english: string) => translateCopy(language, english, chinese),
    [language]
  );
}
