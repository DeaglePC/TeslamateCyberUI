import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type TouchEvent,
} from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Moon,
  PanelLeft,
  RefreshCw,
  Route,
  Settings,
  Sun,
  Zap,
} from 'lucide-react';
import dayjs from 'dayjs';
import { useSettingsStore } from '@/store/settings';
import { isChineseLanguage } from '@/utils/locale';
import { getThemeColors } from '@/utils/theme';
import { Brand } from '@/dashboard/UI';
import { platform, routes, type Tab } from '@/dashboard/bridge';
import { useMedia } from '@/dashboard/media';
import { VehicleProvider, useVehicle } from '@/dashboard/VehicleData';
import { appName, carName, useCopy } from '@/dashboard/format';
import { VehiclePoster } from '@/vehicle/Vehicle';
import { VehicleSheet } from '@/dashboard/VehicleSheet';
import { sharedDates, useDates } from '@/dashboard/dateRange';
import DateSheet from '@/dashboard/DateSheet';

const tabs = Object.keys(routes) as Tab[];
const icons = { home: CarFront, drive: Route, charge: Zap, settings: Settings };
const os = platform();
const webGlass =
  CSS.supports('backdrop-filter', 'blur(8px)') || CSS.supports('-webkit-backdrop-filter', 'blur(8px)');

function Frame() {
  const copy = useCopy();
  const { theme, setTheme, solidNavigation, language, autoThemeFromBg, autoThemePrimaryColor } =
    useSettingsStore();
  const wallpaperColor = autoThemeFromBg ? autoThemePrimaryColor : '';
  const { car, cars, body, paint, status, refresh, inspecting, inspect, charges } = useVehicle();
  const latestCharge = charges.data?.items?.[0]?.id;
  const [datesOpen, showDates] = useState(false);
  const [folded, fold] = useState(false);
  const { dates, label, setDates } = useDates();
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const active = tabs.find((t) => t !== 'home' && pathname.startsWith(routes[t])) ?? 'home';
  const records = active === 'drive' || active === 'charge';
  const detail = records && /^\/(charges|drives)\/\d+/.test(pathname);
  const narrow = useMedia('(max-width: 749px)');
  const smallDesktop = useMedia('(max-width: 1023px)');
  const desktop = os === 'desktop' || os === 'mac' || os === 'windows';
  const tablet = !narrow && (os === 'ipad' || os === 'ios' || (smallDesktop && desktop));
  const android = os === 'android';
  const accessible = useMedia(
    '(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)'
  );
  const native = !!window.webkit?.messageHandlers?.cyberTabs;
  const glass = narrow && !native && webGlass && !solidNavigation && !accessible;
  const hideNav = narrow && detail;
  const material = native ? 'native' : glass ? 'glass' : android ? 'android' : 'solid';
  const scroll = useRef<HTMLElement>(null);
  const datesRef = useRef('');
  const names = {
    home: copy('车况', 'Status'),
    drive: copy('驾驶', 'Drives'),
    charge: copy('充电', 'Charging'),
    settings: copy('设置', 'Settings'),
  };
  const titles = {
    home: copy('车辆概览', 'Overview'),
    drive: copy('驾驶记录', 'Trips'),
    charge: copy('充电记录', 'Charging'),
    settings: names.settings,
  };
  const title =
    narrow && detail
      ? active === 'drive'
        ? copy('驾驶详情', 'Trip details')
        : copy('充电详情', 'Charge details')
      : narrow && active === 'home'
        ? car?.name || carName(car)
        : titles[active];
  const routeTo = useCallback(
    (target: Tab) =>
      routes[target] +
      (target === 'drive' || target === 'charge' ? (records ? sharedDates(search) : datesRef.current) : ''),
    [records, search]
  );
  const back = () => {
    if (state?.fromDashboard) navigate(-1);
    else navigate(routes[active] + search, { replace: true });
  };

  useEffect(() => {
    if (os !== 'ios' || !window.webkit?.messageHandlers?.vehicleSnapshot) return;
    // Only the recent charge shared with the paired Watch can open the
    // editor. Saving always requires an explicit action on the phone.
    window.cyberOpenChargePricing = (id) => {
      if (!id || latestCharge !== id || document.querySelector('dialog[open]')) return false;
      navigate('/charges/' + id, { state: { fromDashboard: true, editCharge: id } });
      return true;
    };
    return () => {
      delete window.cyberOpenChargePricing;
    };
  }, [latestCharge, navigate]);

  useLayoutEffect(() => {
    const colors = getThemeColors(theme, wallpaperColor);
    if (records) datesRef.current = sharedDates(search);
    document.title = title + ' · ' + appName;
    document.documentElement.dataset.material = material;
    const sync = () =>
      window.webkit?.messageHandlers?.cyberTabs?.postMessage({
        active,
        show: narrow && !detail && !document.querySelector('dialog[open]'),
        solid: solidNavigation || accessible,
        appearance: theme,
        accentHex: colors.primary,
        pageHex: colors.bg,
        cardHex: colors.cardBg,
        language: isChineseLanguage(language) ? 'zh' : 'en',
      });
    window.cyberNavigate = (target) => {
      if (tabs.includes(target) && !document.querySelector('dialog[open]')) navigate(routeTo(target));
    };
    window.addEventListener('cyber-navigation', sync);
    sync();
    return () => {
      window.removeEventListener('cyber-navigation', sync);
      delete window.cyberNavigate;
    };
  }, [
    active,
    material,
    narrow,
    detail,
    theme,
    wallpaperColor,
    solidNavigation,
    accessible,
    search,
    language,
    title,
    navigate,
    records,
    routeTo,
  ]);
  useLayoutEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    showDates(false);
  }, [active]);

  const touch = useRef<{ x: number; y: number; time: number }>();
  function swipeStart(e: TouchEvent) {
    touch.current = undefined;
    if (
      !narrow ||
      detail ||
      e.touches.length !== 1 ||
      (e.target as Element).closest('input,select,dialog,[data-no-swipe],.leaflet-container')
    )
      return;
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: Date.now() };
  }
  function swipeEnd(e: TouchEvent) {
    const start = touch.current;
    touch.current = undefined;
    if (!start || Date.now() - start.time > 500) return;
    const dx = e.changedTouches[0].clientX - start.x,
      dy = e.changedTouches[0].clientY - start.y;
    const target = tabs[tabs.indexOf(active) + (dx < 0 ? 1 : -1)];
    if (target && Math.abs(dx) > 56 && Math.abs(dx) > 2 * Math.abs(dy)) navigate(routeTo(target));
  }
  const drag = useRef<{ id: number; start: number; moved: boolean; index: number }>();
  function move(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || !glass || e.pointerId !== d.id) return;
    if (!d.moved && Math.abs(e.clientX - d.start) < 5) return;
    d.moved = true;
    const el = e.currentTarget,
      rect = el.getBoundingClientRect(),
      w = (rect.width - 10) / 4;
    const left = Math.max(0, Math.min(w * 3, e.clientX - rect.left - 5 - w / 2));
    d.index = Math.round(left / w);
    el.style.setProperty('--position', String(left) + 'px');
    el.style.setProperty('--shine', String((100 * (left + w / 2)) / rect.width) + '%');
    el.classList.add('dragging');
  }
  function release(e: PointerEvent<HTMLElement>, cancel = false) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const el = e.currentTarget;
    el.classList.remove('dragging', 'pressing');
    el.style.removeProperty('--position');
    el.style.removeProperty('--shine');
    if (d.moved && !cancel) navigate(routeTo(tabs[d.index]));
    if (cancel) drag.current = undefined;
  }
  const nav = (
    <nav
      className={narrow ? 'tabs' : tablet ? 'top-tabs' : 'rail-tabs'}
      aria-label={copy('主导航', 'Main navigation')}
      style={{ '--selected': tabs.indexOf(active) } as React.CSSProperties}
      onDragStart={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (!glass || !e.isPrimary || e.button !== 0) return;
        drag.current = { id: e.pointerId, start: e.clientX, moved: false, index: tabs.indexOf(active) };
        (e.target as Element).closest('a')?.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add('pressing');
      }}
      onPointerMove={move}
      onPointerUp={(e) => release(e)}
      onPointerCancel={(e) => release(e, true)}
      onClickCapture={(e) => {
        if (e.detail && drag.current?.moved) {
          e.stopPropagation();
          e.preventDefault();
        }
        drag.current = undefined;
      }}
    >
      {narrow && (!android || glass) && <i className="lens" aria-hidden />}
      {tabs.map((key) => {
        const Icon = icons[key];
        return (
          <Link
            key={key}
            to={routeTo(key)}
            draggable={false}
            className="nav-item"
            aria-label={names[key]}
            aria-current={active === key ? 'page' : undefined}
            title={names[key]}
          >
            <i>
              <Icon size={narrow ? 22 : 19} />
            </i>
            <span>{narrow || tablet || android ? names[key] : titles[key]}</span>
          </Link>
        );
      })}
    </nav>
  );
  return (
    <div className={`shell ${narrow ? 'narrow' : tablet ? 'tablet' : 'desktop'}${hideNav ? ' no-tabs' : ''}`}>
      {!narrow && !tablet && (
        <aside className={`sidebar ${folded || android ? 'fold' : ''}`}>
          <div className="between">
            <Brand />
            {!android && (
              <button
                className="icon-btn"
                onClick={() => fold(!folded)}
                aria-label={
                  folded ? copy('展开侧栏', 'Expand sidebar') : copy('收起侧栏', 'Collapse sidebar')
                }
              >
                <PanelLeft size={17} />
              </button>
            )}
          </div>
          {nav}
          {car && (
            <button
              className="garage"
              onClick={() => inspect(true)}
              aria-label={copy('车辆详情', 'Vehicle details')}
            >
              <span className="side-car">
                <VehiclePoster car={car} paint={paint} />
              </span>
              <span className="grow">
                <b>{car.name || carName(car)}</b>
                <small>{car.marketingName || carName(car)}</small>
              </span>
              <ChevronRight size={15} />
            </button>
          )}
        </aside>
      )}
      <div className="workspace">
        <header className="appbar between">
          <div className="row title">
            {hideNav && (
              <button className="icon-btn back" onClick={back} aria-label={copy('返回', 'Back')}>
                <ChevronLeft />
              </button>
            )}
            <h1>{title}</h1>
            {active === 'home' && car && narrow && (
              <button
                className="icon-btn title-info"
                aria-label={copy('车辆详情', 'Vehicle details')}
                onClick={() => inspect(true)}
              >
                {cars.data && cars.data.length > 1 ? <ChevronDown size={17} /> : <Info size={17} />}
              </button>
            )}
          </div>
          {tablet && nav}
          <div className="row head-actions">
            {records && !hideNav && (
              <button className="pill" onClick={() => showDates(true)}>
                <CalendarDays size={16} />
                {label}
                <ChevronDown size={14} />
              </button>
            )}
            {active === 'home' && (
              <button
                className="refresh row"
                onClick={refresh}
                disabled={status.pending || cars.pending}
                aria-label={copy('刷新车况', 'Refresh status')}
              >
                <small>
                  {status.pending
                    ? copy('更新中', 'Refreshing')
                    : status.updatedAt
                      ? copy('更新于 ', 'Updated ') + dayjs(status.updatedAt).format('HH:mm')
                      : copy('刷新', 'Refresh')}
                </small>
                <RefreshCw size={15} className={status.pending ? 'spinning' : ''} />
              </button>
            )}
            {!narrow && !tablet && (
              <button
                className="icon-btn surface"
                aria-label={copy('切换外观', 'Switch appearance')}
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              >
                {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
              </button>
            )}
          </div>
        </header>
        <main
          className="page-scroll"
          ref={scroll}
          onTouchStart={swipeStart}
          onTouchEnd={swipeEnd}
          onTouchCancel={() => (touch.current = undefined)}
        >
          <Outlet />
        </main>
        {narrow && !hideNav && !native && nav}
      </div>
      {inspecting && car && <VehicleSheet key={`${car.id}-${body}-${paint}`} />}
      {datesOpen && <DateSheet value={dates} onChange={setDates} close={() => showDates(false)} />}
    </div>
  );
}

export default function Layout() {
  return (
    <VehicleProvider>
      <Frame />
    </VehicleProvider>
  );
}
