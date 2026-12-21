import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { settingsApi, backgroundApi } from '@/services/api';
import { getCachedBackground, setCachedBackground, clearCachedBackground } from '@/utils/bgCache';
import { isPreset } from '@/utils/theme';
import { clearDashboardPreview } from '@/dashboard/bridge';
import {
  defaultCurrencyForLanguage,
  detectBrowserLanguage,
  isCurrency,
  isLanguage,
  type CurrencyType,
  type LanguageType,
} from '@/utils/locale';

export type { CurrencyType, LanguageType };
export type ThemeType = 'cyber' | 'tesla' | 'dark' | 'light' | 'tech' | 'aurora';
export type UnitType = 'metric' | 'imperial';
export type MapType = 'amap' | 'openstreet';
export const defaultEffects = { cardOpacity: 70, cardBlur: 16 };
export type AppearanceChange = Partial<
  typeof defaultEffects & { theme: ThemeType; autoThemeFromBg: boolean }
>;

// Older clients use "auto" as a theme. Keep that wire format while retaining
// the user's preset, so light mode and a switch back to manual survive reloads.
function themeSettings(theme: ThemeType, adaptive: boolean) {
  return { theme: adaptive ? 'auto' : theme, manualTheme: theme, autoThemeFromBg: String(adaptive) };
}

function effectValue(value: string | undefined, fallback: number, max: number) {
  const n = Number(value);
  return value?.trim() && Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n))) : fallback;
}

const initialLanguage = detectBrowserLanguage();
const initialCurrency = defaultCurrencyForLanguage(initialLanguage);

interface SettingsState {
  theme: ThemeType;
  unit: UnitType;
  language: LanguageType;
  currency: CurrencyType;
  selectedCarId: number | null;
  largeText: boolean;
  solidNavigation: boolean;
  watchWallpaper: boolean;
  setWatchWallpaper: (value: boolean) => void;
  setLargeText: (value: boolean) => void;
  setSolidNavigation: (value: boolean) => void;
  configureServer: (baseUrl: string, apiKey: string) => void;
  configureMap: (mapType: MapType, amapKey: string) => Promise<void>;
  amapKey: string;
  baseUrl: string;
  apiKey: string;
  mapType: MapType;
  backgroundImage: string; // Base64 格式的背景图片
  backgroundOriginalImage: string; // 原始背景图片（用于重新裁剪）
  backgroundLoaded: boolean; // 标记背景图片是否已加载
  cardOpacity: number; // 卡片透明度 (0-100)
  cardBlur: number; // 卡片模糊度 (0-30px)
  autoThemeFromBg: boolean; // 是否根据背景图片自动计算主题色
  autoThemePrimaryColor: string; // 自动计算出的主题主色
  setTheme: (theme: ThemeType) => void;
  setUnit: (unit: UnitType) => void;
  setLanguage: (language: LanguageType) => void;
  setCurrency: (currency: CurrencyType) => void;
  setSelectedCarId: (id: number | null) => void;
  saveAppearance: (change: AppearanceChange) => Promise<void>;
  setAutoThemePrimaryColor: (color: string) => void;
  uploadBackgroundImage: (image: string, originalImage?: string) => Promise<void>;
  deleteBackgroundImage: () => Promise<void>;
  fetchRemoteSettings: () => Promise<void>;
  fetchBackgroundImage: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      unit: 'metric',
      language: initialLanguage,
      currency: initialCurrency,
      selectedCarId: null,
      largeText: false,
      solidNavigation: false,
      watchWallpaper: false,
      setWatchWallpaper: (watchWallpaper) => set({ watchWallpaper }),
      setLargeText: (largeText) => set({ largeText }),
      setSolidNavigation: (solidNavigation) => set({ solidNavigation }),
      configureServer: (baseUrl, apiKey) => {
        const changed = baseUrl !== get().baseUrl;
        if (changed || apiKey !== get().apiKey || !baseUrl) clearDashboardPreview();
        set({
          baseUrl,
          apiKey,
          ...(changed && {
            selectedCarId: null,
            backgroundImage: '',
            backgroundOriginalImage: '',
            backgroundLoaded: false,
            autoThemePrimaryColor: '',
            watchWallpaper: false,
          }),
        });
        if (changed) void clearCachedBackground();
      },
      configureMap: async (mapType, amapKey) => {
        const server = get().baseUrl;
        const next = { mapType: amapKey ? mapType : ('openstreet' as const), amapKey };
        // Toggling providers must not send a previously stored key to another host.
        await settingsApi.batchUpdate(amapKey === get().amapKey ? { mapType: next.mapType } : next);
        if (server === get().baseUrl) set(next);
      },
      amapKey: '',
      baseUrl: '',
      apiKey: '',
      mapType: 'openstreet', // 默认使用开源地图，无需配置
      backgroundImage: '',
      backgroundOriginalImage: '',
      backgroundLoaded: false,
      ...defaultEffects,
      autoThemeFromBg: false,
      autoThemePrimaryColor: '',
      setTheme: (theme) => {
        set({ theme });
        settingsApi.batchUpdate(themeSettings(theme, get().autoThemeFromBg)).catch(() => {});
      },
      saveAppearance: async (change) => {
        const { baseUrl, apiKey, theme, autoThemeFromBg } = get();
        const payload: Record<string, string> = {};
        if (change.theme !== undefined || change.autoThemeFromBg !== undefined) {
          Object.assign(
            payload,
            themeSettings(change.theme ?? theme, change.autoThemeFromBg ?? autoThemeFromBg)
          );
        }
        if (change.cardOpacity !== undefined) payload.cardOpacity = String(change.cardOpacity);
        if (change.cardBlur !== undefined) payload.cardBlur = String(change.cardBlur);
        await settingsApi.batchUpdate(payload);
        if (get().baseUrl === baseUrl && get().apiKey === apiKey) set(change);
      },
      setUnit: (unit) => {
        set({ unit });
        settingsApi.update('unit', unit).catch(() => {});
      },
      setLanguage: (language) => {
        const currency = defaultCurrencyForLanguage(language);
        set({ language, currency });
        settingsApi.batchUpdate({ language, currency }).catch(() => {});
      },
      setCurrency: (currency) => {
        set({ currency });
        settingsApi.update('currency', currency).catch(() => {});
      },
      setSelectedCarId: (id) => {
        if (get().selectedCarId !== id) clearDashboardPreview();
        set({ selectedCarId: id });
      },
      setAutoThemePrimaryColor: (color) => {
        set({ autoThemePrimaryColor: color });
      },
      uploadBackgroundImage: async (image, originalImage = '') => {
        const { baseUrl, apiKey } = get();
        // The upload already returns the new digest. A separate hash read can
        // race another device's wallpaper or fail after a successful upload.
        const hash = await backgroundApi.upload(image, originalImage);
        if (get().baseUrl !== baseUrl || get().apiKey !== apiKey) return;
        set({
          backgroundImage: image,
          backgroundOriginalImage: originalImage,
          backgroundLoaded: true,
          autoThemePrimaryColor: '',
        });
        if (hash) await setCachedBackground(hash, image, originalImage, baseUrl);
        else await clearCachedBackground();
      },
      deleteBackgroundImage: async () => {
        const { baseUrl, apiKey } = get();
        await backgroundApi.delete();
        if (get().baseUrl !== baseUrl || get().apiKey !== apiKey) return;
        const { autoThemeFromBg, theme } = get();
        set({
          backgroundImage: '',
          backgroundOriginalImage: '',
          backgroundLoaded: true,
          autoThemePrimaryColor: '',
          autoThemeFromBg: false,
          watchWallpaper: false,
        });
        // The deletion is authoritative even if syncing the preset separately fails.
        if (autoThemeFromBg) await settingsApi.batchUpdate(themeSettings(theme, false)).catch(() => {});
        await clearCachedBackground();
      },
      fetchBackgroundImage: async () => {
        const { baseUrl, apiKey, backgroundImage } = get();
        if (!baseUrl) return;
        const current = () =>
          get().baseUrl === baseUrl && get().apiKey === apiKey && get().backgroundImage === backgroundImage;
        let cached = await getCachedBackground(baseUrl);
        if (!current()) return;
        try {
          if (cached?.hash) {
            const serverHash = await backgroundApi.getHash();
            if (!current()) return;
            if (cached.hash === serverHash) {
              set({
                backgroundImage: cached.image,
                backgroundOriginalImage: cached.originalImage,
                backgroundLoaded: true,
              });
              return;
            }
            // A confirmed change or deletion invalidates the offline fallback.
            cached = null;
            await clearCachedBackground();
            if (!current()) return;
          }
          const { image, originalImage, hash } = await backgroundApi.get();
          if (!current()) return;
          set({
            backgroundImage: image,
            backgroundOriginalImage: originalImage,
            backgroundLoaded: true,
            ...(!image && { autoThemeFromBg: false, autoThemePrimaryColor: '', watchWallpaper: false }),
          });
          if (image && hash) await setCachedBackground(hash, image, originalImage, baseUrl);
          else if (cached) await clearCachedBackground();
        } catch {
          if (current())
            set({
              backgroundLoaded: true,
              ...(cached?.image && {
                backgroundImage: cached.image,
                backgroundOriginalImage: cached.originalImage,
              }),
            });
        }
      },
      fetchRemoteSettings: async () => {
        const state = get();
        if (!state.baseUrl) return;
        try {
          const settings = await settingsApi.get();
          if (get().baseUrl !== state.baseUrl || get().apiKey !== state.apiKey) return;
          const savedTheme = settings.theme === 'auto' ? settings.manualTheme : settings.theme;
          set((prev) => {
            const nextLang = isLanguage(settings.language) ? settings.language : prev.language;
            const nextCurrency = isCurrency(settings.currency)
              ? settings.currency
              : nextLang !== prev.language
                ? defaultCurrencyForLanguage(nextLang)
                : prev.currency;
            return {
              theme: isPreset(savedTheme) ? savedTheme : prev.theme,
              unit: (settings.unit as UnitType) || prev.unit,
              language: nextLang,
              currency: nextCurrency,
              amapKey: settings.amapKey ?? prev.amapKey,
              mapType: (settings.mapType as MapType) || prev.mapType,
              cardOpacity: effectValue(settings.cardOpacity, prev.cardOpacity, 100),
              cardBlur: effectValue(settings.cardBlur, prev.cardBlur, 30),
              autoThemeFromBg:
                settings.autoThemeFromBg !== undefined
                  ? settings.autoThemeFromBg === 'true'
                  : settings.theme
                    ? settings.theme === 'auto'
                    : prev.autoThemeFromBg,
            };
          });
        } catch {
          // A settings failure should not prevent loading a cached wallpaper.
        }
        if (get().baseUrl === state.baseUrl && get().apiKey === state.apiKey)
          await get().fetchBackgroundImage();
      },
    }),
    {
      name: 'cyberui-settings',
      merge: (saved, current) => {
        const prev = saved as (Partial<Omit<SettingsState, 'theme'>> & { theme?: string }) | undefined;
        const language = isLanguage(prev?.language) ? prev.language : current.language;
        const currency = isCurrency(prev?.currency)
          ? prev.currency
          : defaultCurrencyForLanguage(language);
        return {
          ...current,
          ...prev,
          language,
          currency,
          theme: isPreset(prev?.theme) ? prev.theme : current.theme,
          autoThemeFromBg: prev?.autoThemeFromBg ?? prev?.theme === 'auto',
        };
      },
      // 不持久化背景图片到 localStorage（太大）
      partialize: (state) => ({
        theme: state.theme,
        unit: state.unit,
        language: state.language,
        currency: state.currency,
        selectedCarId: state.selectedCarId,
        largeText: state.largeText,
        solidNavigation: state.solidNavigation,
        watchWallpaper: state.watchWallpaper,
        amapKey: state.amapKey,
        baseUrl: state.baseUrl,
        apiKey: state.apiKey,
        mapType: state.mapType,
        cardOpacity: state.cardOpacity,
        cardBlur: state.cardBlur,
        autoThemeFromBg: state.autoThemeFromBg,
        // backgroundImage 不保存到 localStorage
        // autoThemePrimaryColor 不保存到 localStorage（从图片动态计算）
      }),
    }
  )
);
