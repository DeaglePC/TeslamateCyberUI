export type LanguageType =
  | 'zh'
  | 'zh-TW'
  | 'en'
  | 'ja'
  | 'ko'
  | 'de'
  | 'fr'
  | 'es'
  | 'it'
  | 'pt'
  | 'nl';

export type CurrencyType =
  | 'CNY'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'JPY'
  | 'KRW'
  | 'HKD'
  | 'TWD'
  | 'CAD'
  | 'AUD'
  | 'CHF'
  | 'SGD'
  | 'NOK'
  | 'SEK';

export interface LanguageOption {
  code: LanguageType;
  nativeName: string;
  englishName: string;
  htmlLang: string;
  intlLocale: string;
  dayjsLocale: string;
  defaultCurrency: CurrencyType;
}

export interface CurrencyOption {
  code: CurrencyType;
  symbol: string;
  zhName: string;
  enName: string;
  zeroDecimal?: boolean;
}

export const LANGUAGES: readonly LanguageOption[] = [
  { code: 'zh', nativeName: '简体中文', englishName: 'Chinese (Simplified)', htmlLang: 'zh-CN', intlLocale: 'zh-CN', dayjsLocale: 'zh-cn', defaultCurrency: 'CNY' },
  { code: 'zh-TW', nativeName: '繁體中文', englishName: 'Chinese (Traditional)', htmlLang: 'zh-TW', intlLocale: 'zh-TW', dayjsLocale: 'zh-tw', defaultCurrency: 'TWD' },
  { code: 'en', nativeName: 'English', englishName: 'English', htmlLang: 'en', intlLocale: 'en-US', dayjsLocale: 'en', defaultCurrency: 'USD' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', htmlLang: 'ja', intlLocale: 'ja-JP', dayjsLocale: 'ja', defaultCurrency: 'JPY' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', htmlLang: 'ko', intlLocale: 'ko-KR', dayjsLocale: 'ko', defaultCurrency: 'KRW' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', htmlLang: 'de', intlLocale: 'de-DE', dayjsLocale: 'de', defaultCurrency: 'EUR' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', htmlLang: 'fr', intlLocale: 'fr-FR', dayjsLocale: 'fr', defaultCurrency: 'EUR' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', htmlLang: 'es', intlLocale: 'es-ES', dayjsLocale: 'es', defaultCurrency: 'EUR' },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', htmlLang: 'it', intlLocale: 'it-IT', dayjsLocale: 'it', defaultCurrency: 'EUR' },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', htmlLang: 'pt', intlLocale: 'pt-PT', dayjsLocale: 'pt', defaultCurrency: 'EUR' },
  { code: 'nl', nativeName: 'Nederlands', englishName: 'Dutch', htmlLang: 'nl', intlLocale: 'nl-NL', dayjsLocale: 'nl', defaultCurrency: 'EUR' },
];

export const CURRENCIES: readonly CurrencyOption[] = [
  { code: 'CNY', symbol: '¥', zhName: '人民币', enName: 'Chinese Yuan' },
  { code: 'USD', symbol: '$', zhName: '美元', enName: 'US Dollar' },
  { code: 'EUR', symbol: '€', zhName: '欧元', enName: 'Euro' },
  { code: 'GBP', symbol: '£', zhName: '英镑', enName: 'British Pound' },
  { code: 'JPY', symbol: '¥', zhName: '日元', enName: 'Japanese Yen', zeroDecimal: true },
  { code: 'KRW', symbol: '₩', zhName: '韩元', enName: 'South Korean Won', zeroDecimal: true },
  { code: 'HKD', symbol: 'HK$', zhName: '港币', enName: 'Hong Kong Dollar' },
  { code: 'TWD', symbol: 'NT$', zhName: '新台币', enName: 'New Taiwan Dollar' },
  { code: 'CAD', symbol: 'CA$', zhName: '加元', enName: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', zhName: '澳元', enName: 'Australian Dollar' },
  { code: 'CHF', symbol: 'CHF', zhName: '瑞士法郎', enName: 'Swiss Franc' },
  { code: 'SGD', symbol: 'S$', zhName: '新加坡元', enName: 'Singapore Dollar' },
  { code: 'NOK', symbol: 'kr', zhName: '挪威克朗', enName: 'Norwegian Krone' },
  { code: 'SEK', symbol: 'kr', zhName: '瑞典克朗', enName: 'Swedish Krona' },
];

const LANGUAGE_MAP = new Map<string, LanguageOption>(LANGUAGES.map((l) => [l.code, l]));
const CURRENCY_MAP = new Map<string, CurrencyOption>(CURRENCIES.map((c) => [c.code, c]));

export function isLanguage(value: unknown): value is LanguageType {
  return typeof value === 'string' && LANGUAGE_MAP.has(value);
}

export function isCurrency(value: unknown): value is CurrencyType {
  return typeof value === 'string' && CURRENCY_MAP.has(value);
}

export function getLanguageMeta(language: LanguageType): LanguageOption {
  return LANGUAGE_MAP.get(language) ?? LANGUAGES[0];
}

export function getCurrencyMeta(currency: CurrencyType): CurrencyOption {
  return CURRENCY_MAP.get(currency) ?? CURRENCIES[0];
}

export function defaultCurrencyForLanguage(language: LanguageType): CurrencyType {
  return getLanguageMeta(language).defaultCurrency;
}

export function isChineseLanguage(language: LanguageType): boolean {
  return language === 'zh' || language === 'zh-TW';
}

export function currencySymbol(currency: CurrencyType): string {
  return getCurrencyMeta(currency).symbol;
}

export function currencyUnit(currency: CurrencyType, language: LanguageType): string {
  if (currency === 'CNY' && language === 'zh') return '元';
  if (currency === 'CNY' && language === 'zh-TW') return '元';
  return getCurrencyMeta(currency).symbol;
}

export function currencyStatUnit(currency: CurrencyType, language: LanguageType): string {
  if (currency === 'CNY' && (language === 'zh' || language === 'zh-TW')) return '元';
  return currency;
}

export function detectBrowserLanguage(): LanguageType {
  if (typeof navigator === 'undefined' || !navigator.language) return 'zh';
  const raw = navigator.language.toLowerCase();
  if (raw.startsWith('zh-tw') || raw.startsWith('zh-hk') || raw.startsWith('zh-hant')) return 'zh-TW';
  if (raw.startsWith('zh')) return 'zh';
  if (raw.startsWith('ja')) return 'ja';
  if (raw.startsWith('ko')) return 'ko';
  if (raw.startsWith('de')) return 'de';
  if (raw.startsWith('fr')) return 'fr';
  if (raw.startsWith('es')) return 'es';
  if (raw.startsWith('it')) return 'it';
  if (raw.startsWith('pt')) return 'pt';
  if (raw.startsWith('nl')) return 'nl';
  return 'en';
}
