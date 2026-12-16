import type { ThemeType } from '@/store/settings';
import { generateThemeFromColor } from '@/utils/colorExtractor';

// Complete theme color definitions
export interface ThemeColors {
  // Base colors
  primary: string;
  muted: string;
  success: string;
  warning: string;
  danger: string;
  accent: string;

  // Background colors
  bg: string;
  cardBg: string;
  border: string;

  // Gradient for charts
  gradient: [string, string];

  // Timeline state colors
  timeline: {
    driving: string;
    charging: string;
    offline: string;
    asleep: string;
    online: string;
    updating: string;
  };

  // Chart colors (for multi-series charts)
  chart: string[];
}

// Keep the operational colors (charge, drive, low battery) stable when
// changing the surrounding surfaces and accent.
const dark: ThemeColors = {
  primary: '#65b0ff',
  muted: '#a7acb3',
  success: '#54dab0',
  warning: '#ffbb67',
  danger: '#ff837c',
  accent: '#9cb2d6',
  bg: '#111213',
  cardBg: '#1e1f20',
  border: 'rgba(219,227,242,.12)',
  gradient: ['#9cb2d640', '#9cb2d601'],
  timeline: {
    driving: '#55acff',
    charging: '#39c7a1',
    offline: '#55595c',
    asleep: '#44484d',
    online: '#9299a3',
    updating: '#ffbb67',
  },
  chart: ['#55acff', '#39c7a1', '#939fff', '#f5ba59', '#cc8fe8'],
};
const light: ThemeColors = {
  primary: '#0a5bbc',
  muted: '#5e6877',
  success: '#006c50',
  warning: '#984909',
  danger: '#b83238',
  accent: '#52647e',
  bg: '#f4f6f8',
  cardBg: '#ffffff',
  border: 'rgba(38,55,81,.12)',
  gradient: ['#52647e35', '#52647e01'],
  timeline: {
    driving: '#2176dc',
    charging: '#078967',
    offline: '#bfc5ce',
    asleep: '#dce2e9',
    online: '#8290a3',
    updating: '#984909',
  },
  chart: ['#2176dc', '#078967', '#5867d6', '#ad6106', '#924bbb'],
};

export const themeNames: Record<ThemeType | 'auto', { zh: string; en: string }> = {
  dark: { zh: '深色', en: 'Dark' },
  light: { zh: '浅色', en: 'Light' },
  cyber: { zh: '赛博', en: 'Cyber' },
  tesla: { zh: '特斯拉', en: 'Tesla' },
  tech: { zh: '科技蓝', en: 'Indigo' },
  aurora: { zh: '极光', en: 'Aurora' },
  auto: { zh: '自动取色', en: 'Adaptive' },
};
export const themeConfigs: Record<ThemeType, ThemeColors> = {
  dark,
  light,
  cyber: { ...dark, primary: '#60dacc', bg: '#0e1618', cardBg: '#1a282b' },
  tesla: { ...dark, primary: '#ff8b90', bg: '#181314', cardBg: '#281f21' },
  tech: { ...dark, primary: '#98acff', bg: '#101421', cardBg: '#1c2436' },
  aurora: { ...dark, primary: '#e2a4f1', bg: '#191421', cardBg: '#2a2134' },
};

export function isPreset(value: unknown): value is ThemeType {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(themeConfigs, value);
}
export function getThemeColors(theme: ThemeType, wallpaperColor = ''): ThemeColors {
  const base = isPreset(theme) ? themeConfigs[theme] : dark;
  return wallpaperColor ? { ...base, ...generateThemeFromColor(wallpaperColor, theme === 'light') } : base;
}
