import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import 'dayjs/locale/zh-tw';
import 'dayjs/locale/ja';
import 'dayjs/locale/ko';
import 'dayjs/locale/de';
import 'dayjs/locale/fr';
import 'dayjs/locale/es';
import 'dayjs/locale/it';
import 'dayjs/locale/pt';
import 'dayjs/locale/nl';
import relativeTime from 'dayjs/plugin/relativeTime';
import duration from 'dayjs/plugin/duration';
import {
  getLanguageMeta,
  isChineseLanguage,
  type CurrencyType,
  type LanguageType,
} from '@/utils/locale';

dayjs.extend(relativeTime);
dayjs.extend(duration);
dayjs.locale('zh-cn');

export function formatDate(date: string | Date, format = 'YYYY-MM-DD HH:mm'): string {
  return dayjs(date).format(format);
}

export function formatRelativeTime(date: string | Date, language: LanguageType = 'zh'): string {
  return dayjs(date).locale(getLanguageMeta(language).dayjsLocale).fromNow();
}

export function formatDuration(minutes: number, language: LanguageType = 'zh'): string {
  const hourSuffix =
    language === 'zh'
      ? '小时'
      : language === 'zh-TW'
        ? '小時'
        : language === 'ja'
          ? '時間'
          : language === 'ko'
            ? '시간'
            : 'h';
  const minSuffix =
    language === 'zh' || language === 'zh-TW'
      ? '分钟'.replace('钟', language === 'zh-TW' ? '鐘' : '钟')
      : language === 'ja'
        ? '分'
        : language === 'ko'
          ? '분'
          : 'm';
  if (minutes < 60) {
    return `${minutes}${minSuffix}`;
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) {
    return `${hours}${hourSuffix}`;
  }
  return `${hours}${hourSuffix} ${mins}${minSuffix}`;
}

export function formatDistance(km: number, unit: 'metric' | 'imperial' = 'metric'): string {
  if (unit === 'imperial') {
    const miles = km * 0.621371;
    return `${miles.toFixed(1)} mi`;
  }
  if (km < 1) {
    return `${(km * 1000).toFixed(0)} m`;
  }
  return `${km.toFixed(1)} km`;
}

export function formatEnergy(kwh: number): string {
  if (kwh < 1) {
    return `${(kwh * 1000).toFixed(0)} Wh`;
  }
  return `${kwh.toFixed(2)} kWh`;
}

export function formatEfficiency(whPerKm: number, unit: 'metric' | 'imperial' = 'metric'): string {
  if (unit === 'imperial') {
    const whPerMile = whPerKm * 1.60934;
    return `${whPerMile.toFixed(0)} Wh/mi`;
  }
  return `${whPerKm.toFixed(0)} Wh/km`;
}

export function formatTemperature(celsius: number, unit: 'metric' | 'imperial' = 'metric'): string {
  if (unit === 'imperial') {
    const fahrenheit = (celsius * 9) / 5 + 32;
    return `${fahrenheit.toFixed(1)}°F`;
  }
  return `${celsius.toFixed(1)}°C`;
}

export function formatSpeed(kmh: number, unit: 'metric' | 'imperial' = 'metric'): string {
  if (unit === 'imperial') {
    const mph = kmh * 0.621371;
    return `${mph.toFixed(0)} mph`;
  }
  return `${kmh.toFixed(0)} km/h`;
}

export function formatCurrency(
  amount: number,
  currency: CurrencyType = 'CNY',
  language: LanguageType = 'zh'
): string {
  const locale = getLanguageMeta(language).intlLocale;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    }).format(amount);
  } catch {
    return new Intl.NumberFormat(isChineseLanguage(language) ? 'zh-CN' : 'en-US', {
      style: 'currency',
      currency: 'CNY',
    }).format(amount);
  }
}

export function formatNumber(num: number, decimals = 0): string {
  return new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatPercentage(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}
