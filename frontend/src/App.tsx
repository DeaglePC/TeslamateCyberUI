import { beginLaunch, verifiedFleet } from '@/services/launch';
import { BrowserRouter, HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useEffect, useLayoutEffect, useState, Suspense, lazy } from 'react';
import { useSettingsStore } from '@/store/settings';
import { getLanguageMeta, isChineseLanguage } from '@/utils/locale';
import { getThemeColors } from '@/utils/theme';
import { extractDominantColor } from '@/utils/colorExtractor';
import { getUrlParams, clearUrlParams } from '@/utils/urlParams';
import { serverAddress, testConnection } from '@/services/connection';
import { clearDashboardPreview, notifyWatch, platform } from '@/dashboard/bridge';
import {
  attachGlassSpecularTracker,
  mountLiquidGlassOptics,
  unmountLiquidGlassOptics,
} from '@/dashboard/liquidGlass';
import { useMedia } from '@/dashboard/media';
import Layout from '@/components/Layout';
import Setup, { type Candidate } from '@/components/SetupModal';
import { Notice } from '@/dashboard/UI';
import { appName, useCopy } from '@/dashboard/format';
import Home from '@/pages/Home';

const Records = lazy(() => import('@/pages/Records'));
const Settings = lazy(() => import('@/pages/Settings'));
const Router = window.cyberNative ? HashRouter : BrowserRouter;
const supportsGlass =
  typeof CSS !== 'undefined' &&
  (CSS.supports('backdrop-filter', 'blur(8px)') || CSS.supports('-webkit-backdrop-filter', 'blur(8px)'));
const link = getUrlParams();
beginLaunch(useSettingsStore.getState());
if (link.backend || link.apikey) clearUrlParams();

function App() {
  const store = useSettingsStore();
  const {
    theme,
    baseUrl,
    apiKey,
    backgroundImage,
    cardOpacity,
    cardBlur,
    largeText,
    solidNavigation,
    autoThemeFromBg,
    autoThemePrimaryColor,
    setAutoThemePrimaryColor,
    fetchRemoteSettings,
    configureServer,
  } = store;
  const [verifying, setVerifying] = useState(Boolean(link.backend));
  const [candidate, setCandidate] = useState<Candidate>();
  const copy = useCopy();
  const accessible = useMedia(
    '(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)'
  );
  useEffect(() => {
    if (!link.backend) return;
    const address = link.backend,
      key = link.apikey || '';
    const controller = new AbortController();
    void testConnection(address, key, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (typeof result === 'string') setCandidate({ address, key, problem: result });
      else {
        const url = serverAddress(address);
        configureServer(url, key);
        if (result.cars) verifiedFleet(url, key, result.cars);
      }
      setVerifying(false);
    });
    return () => controller.abort();
  }, [configureServer]);

  useEffect(() => {
    if (baseUrl && !verifying && !candidate) void fetchRemoteSettings();
  }, [baseUrl, apiKey, verifying, candidate, fetchRemoteSettings]);

  useEffect(() => {
    if (!baseUrl && !verifying) {
      clearDashboardPreview();
      notifyWatch({ connected: false, language: store.language });
    }
  }, [baseUrl, verifying, store.language]);

  useEffect(() => {
    let current = true;
    if (autoThemeFromBg && backgroundImage) {
      void extractDominantColor(backgroundImage)
        .then((color) => {
          if (current) setAutoThemePrimaryColor(color);
        })
        .catch(() => {
          if (current) setAutoThemePrimaryColor('');
        });
    }
    return () => {
      current = false;
    };
  }, [autoThemeFromBg, backgroundImage, setAutoThemePrimaryColor]);

  useLayoutEffect(() => {
    const el = document.documentElement;
    const wallpaperColor = autoThemeFromBg ? autoThemePrimaryColor : '';
    const alt = !!wallpaperColor || !['light', 'dark'].includes(theme);
    const colors = getThemeColors(theme, wallpaperColor);
    const glassOn = supportsGlass && !solidNavigation && !accessible;
    el.dataset.theme = theme === 'light' ? 'light' : 'dark';
    el.dataset.platform = platform();
    el.dataset.glass = glassOn ? 'on' : 'off';
    if (glassOn && mountLiquidGlassOptics()) {
      el.dataset.glassOptics = 'refract';
    } else {
      el.dataset.glassOptics = 'css';
      if (!glassOn) unmountLiquidGlassOptics();
    }
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    el.toggleAttribute('data-standalone', standalone);
    window.cyberSystem?.setLightAppearance(theme === 'light');
    el.classList.toggle('large-text', largeText);
    el.lang = getLanguageMeta(store.language).htmlLang;
    for (const name of ['--page', '--accent', '--card', '--tab-active']) el.style.removeProperty(name);
    el.toggleAttribute('data-tinted', alt);
    if (alt) {
      el.style.setProperty('--page', colors.bg);
      el.style.setProperty('--accent', colors.primary);
      el.style.setProperty('--tab-active', colors.primary);
      el.style.setProperty('--card', colors.cardBg);
    }
    el.style.setProperty('--card-opacity', String(cardOpacity) + '%');
    el.style.setProperty('--card-blur', cardBlur + 'px');
    el.style.setProperty('--theme-bg', colors.bg);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.bg);
  }, [theme, largeText, solidNavigation, accessible, cardOpacity, cardBlur, store.language, autoThemeFromBg, autoThemePrimaryColor]);

  useEffect(() => {
    const glassOn = supportsGlass && !solidNavigation && !accessible;
    if (!glassOn) return;
    return attachGlassSpecularTracker();
  }, [solidNavigation, accessible]);

  const connecting = !baseUrl || Boolean(candidate) || verifying;
  useLayoutEffect(() => {
    if (connecting) document.title = appName;
    const manifest = isChineseLanguage(store.language) ? '/manifest.json' : '/manifest-en.json';
    const link = document.querySelector('link[rel="manifest"]');
    if (link && link.getAttribute('href') !== manifest) link.setAttribute('href', manifest);
  }, [store.language, connecting]);

  useEffect(() => {
    if (connecting)
      window.webkit?.messageHandlers?.cyberTabs?.postMessage({
        active: 'home',
        show: false,
        appearance: theme,
        solid: true,
        language: isChineseLanguage(store.language) ? 'zh' : 'en',
      });
  }, [connecting, theme, store.language]);

  if (verifying)
    return (
      <div className="onboarding">
        <Notice loading text={copy('正在连接…', 'Connecting…')} />
      </div>
    );
  if (connecting) return <Setup initial={candidate} onComplete={() => setCandidate(undefined)} />;
  return (
    <div className={backgroundImage ? 'cyber background-set' : 'cyber'}>
      {backgroundImage && (
        <div className="custom-backdrop" style={{ backgroundImage: `url("${backgroundImage}")` }} />
      )}
      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Suspense fallback={<Notice loading text={copy('加载中…', 'Loading…')} />}>
          <Routes>
            <Route path="/" element={<Layout key={baseUrl} />}>
              <Route index element={<Home />} />
              <Route path="drives/:id?" element={<Records kind="drive" />} />
              <Route path="charges/:id?" element={<Records kind="charge" />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </Router>
    </div>
  );
}

export default App;
