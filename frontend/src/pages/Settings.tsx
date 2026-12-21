import { useEffect, useRef, useState, type FormEvent } from 'react';
import { isAxiosError } from 'axios';
import dayjs from 'dayjs';
import {
  Check,
  ChevronRight,
  Coins,
  Database,
  Gauge,
  Languages,
  Layers,
  LoaderCircle,
  LockKeyhole,
  Map,
  MapPin,
  Palette,
  Server,
  ShieldCheck,
  SunMoon,
  Type,
  RefreshCw,
  Info,
  CheckCircle2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useSettingsStore, type MapType } from '@/store/settings';
import { statsApi } from '@/services/api';
import { loadAMapSDK } from '@/services/amap';
import { carName, storageSize, useCopy } from '@/dashboard/format';
import { useResource } from '@/dashboard/useResource';
import { useVehicle } from '@/dashboard/VehicleData';
import { KeyValue, Metric, Segment, SettingRow, Sheet } from '@/dashboard/UI';
import { notifyWatch } from '@/dashboard/bridge';
import { SecretField, ServerForm } from '@/components/SetupModal';
import { VehiclePoster } from '@/vehicle/Vehicle';

import Personalization from './Personalization';
import { themeName } from '@/utils/theme';
import {
  CURRENCIES,
  LANGUAGES,
  currencySymbol,
  getLanguageMeta,
  isChineseLanguage,
} from '@/utils/locale';
type Panel = 'server' | 'maps' | 'database' | 'appearance' | 'language' | 'currency' | 'about';

function Maps({ editKey, onClose }: { editKey: boolean; onClose: () => void }) {
  const { amapKey, mapType, configureMap } = useSettingsStore();
  const [mode, select] = useState<MapType>(editKey ? 'amap' : mapType);
  const [reuse, retain] = useState(!!amapKey);
  const [key, setKey] = useState('');
  const [error, warn] = useState('');
  const [pending, setPending] = useState(false);
  const [confirm, ask] = useState(false);
  const mounted = useRef(true);
  const copy = useCopy();
  useEffect(() => {
    mounted.current = true;
    if (editKey && !reuse) document.getElementById('amapKey')?.focus();
    return () => {
      mounted.current = false;
    };
  }, [editKey, reuse]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const next = confirm ? 'openstreet' : mode;
    const candidate = confirm ? '' : next === 'openstreet' || reuse ? amapKey : key.trim();
    if (next === 'amap' && (!candidate || /\s/.test(candidate))) {
      warn(copy('请填写有效的 Web 端 Key。', 'Enter a Web JS API key.'));
      document.getElementById('amapKey')?.focus();
      return;
    }
    setPending(true);
    warn('');
    if (next === 'amap') {
      try {
        await loadAMapSDK(candidate);
      } catch {
        if (mounted.current) {
          setPending(false);
          retain(false);
          warn(
            copy(
              '地图加载失败，请确认网络、Web 端 Key 和高德安全设置。',
              'Map failed to load. Check your network, Web key and AMap security setup.'
            )
          );
        }
        return;
      }
    }
    if (!mounted.current) return;
    try {
      await configureMap(next, candidate);
      if (mounted.current) onClose();
    } catch {
      if (mounted.current) {
        setPending(false);
        warn(copy('地图设置未保存，请检查服务器连接。', 'Unable to save. Check the server connection.'));
      }
    }
  };
  return (
    <Sheet
      title={confirm ? copy('移除高德密钥', 'Remove AMap key') : copy('地图服务', 'Map service')}
      onClose={confirm ? () => ask(false) : onClose}
    >
      <form className="cfg-form" autoComplete="off" onSubmit={submit}>
        {confirm ? (
          <p>
            {copy(
              '移除后将切换至 OpenStreetMap。再次使用高德时需要重新填写密钥。',
              'Maps will switch to OpenStreetMap. You can add a new key later.'
            )}
          </p>
        ) : (
          <>
            <div className="cfg-sources" role="group" aria-label={copy('地图来源', 'Provider')}>
              {(['openstreet', 'amap'] as const).map((provider) => (
                <button
                  type="button"
                  key={provider}
                  disabled={pending}
                  aria-pressed={mode === provider}
                  onClick={() => {
                    select(provider);
                    warn('');
                  }}
                >
                  {provider === 'openstreet' ? 'OpenStreetMap' : copy('高德地图', 'AMap')}
                  {mode === provider && <CheckCircle2 size={16} />}
                </button>
              ))}
            </div>
            <div>
              <div className="cfg-heading">
                <label htmlFor="amapKey">{copy('高德地图 API Key', 'AMap API Key')}</label>
                <a
                  className="cfg-link"
                  href="https://console.amap.com/dev/key/app"
                  rel="noreferrer"
                  target="_blank"
                >
                  {copy('获取 Key', 'Get key')}
                </a>
              </div>
              {reuse ? (
                <div className="cfg-input">
                  <ShieldCheck size={18} />
                  <span className="grow">{copy('已配置', 'Configured')}</span>
                  <button
                    className="cfg-link"
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      retain(false);
                      select('amap');
                    }}
                  >
                    {copy('更换', 'Replace')}
                  </button>
                </div>
              ) : (
                <SecretField
                  id="amapKey"
                  placeholder={copy('输入 Web 端 Key', 'Enter Web key')}
                  value={key}
                  onChange={(v) => {
                    setKey(v);
                    if (v.trim()) select('amap');
                    warn('');
                  }}
                  disabled={pending}
                  invalid={!!error}
                />
              )}
              <div className="hint" id="amapKey-hint">
                {copy('请选择 Web 端（JS API）类型的 Key。', 'Use a Web (JS API) key.')}
              </div>
            </div>
            <div className="cfg-note">
              <Info size={16} />
              {mode === 'amap'
                ? copy(
                    '中国大陆以外的地区使用 OpenStreetMap。',
                    'Outside mainland China the app uses OpenStreetMap.'
                  )
                : copy('OpenStreetMap 无需密钥。', 'OpenStreetMap does not need a key.')}
            </div>
          </>
        )}
        {error && <span role="alert">{error}</span>}
        <button className={confirm ? 'action danger' : 'action primary'} disabled={pending}>
          {pending ? <LoaderCircle size={18} className="spinning" /> : null}
          {confirm
            ? copy('确认移除', 'Remove')
            : mode === 'amap'
              ? copy('验证并启用', 'Verify and enable')
              : copy('保存地图设置', 'Save map settings')}
        </button>
        {confirm ? (
          <button type="button" disabled={pending} onClick={() => ask(false)}>
            {copy('取消', 'Cancel')}
          </button>
        ) : (
          amapKey && (
            <button
              type="button"
              className="danger"
              disabled={pending}
              onClick={() => {
                ask(true);
                warn('');
              }}
            >
              {copy('移除高德密钥', 'Remove AMap key')}
            </button>
          )
        )}
      </form>
    </Sheet>
  );
}

export default function Settings() {
  const copy = useCopy();
  const navigate = useNavigate();
  const { car, paint, inspect, connected, cars, refresh, status } = useVehicle();
  const {
    baseUrl,
    apiKey,
    mapType,
    amapKey,
    language,
    setLanguage,
    currency,
    setCurrency,
    theme,
    backgroundImage,
    autoThemeFromBg,
    setTheme,
    unit,
    setUnit,
    largeText,
    setLargeText,
    solidNavigation,
    setSolidNavigation,
  } = useSettingsStore();
  const [panel, open] = useState<Panel>();
  const [editKey, edit] = useState(false);
  const close = () => open(undefined);
  const supportsGlass =
    typeof CSS !== 'undefined' &&
    (CSS.supports('backdrop-filter', 'blur(8px)') || CSS.supports('-webkit-backdrop-filter', 'blur(8px)'));
  const storage = useResource('database-size', (signal) => statsApi.getDatabaseSize(signal), 0, false, false);
  const { data, error, pending } = storage;
  const size = data && !error ? storageSize(data.sizeBytes) : null;
  const http = isAxiosError(error) ? error.response?.status : undefined;
  const problem =
    http === 403
      ? copy('无查看权限', 'Permission denied')
      : http === 401
        ? copy('认证失败', 'Unauthorized')
        : http === 404 || (error instanceof Error && error.message === 'database_size_missing')
          ? copy('服务器未提供', 'Not provided')
          : http === 504 || (isAxiosError(error) && error.code === 'ECONNABORTED')
            ? copy('读取超时', 'Timed out')
            : copy('读取失败', 'Unavailable');
  const ok = copy('已配置', 'Configured');
  const check = connected
    ? copy('已连接', 'Connected')
    : cars.pending
      ? copy('连接中', 'Connecting')
      : copy('连接中断', 'Disconnected');
  useEffect(() => {
    if (data || error)
      notifyWatch({
        storageOnly: true,
        databaseBytes: error ? null : data?.sizeBytes,
        mock: data?.mock || false,
      });
  }, [data, error]);
  return (
    <div className="prefs">
      <div className="prefs-column">
        <section className="panel pref-group">
          <div className="between">
            <h2>{copy('服务器', 'Server')}</h2>
            <span className={connected ? 'connected' : 'warning'}>{check}</span>
          </div>
          <SettingRow label={copy('服务器地址', 'Server URL')} icon={Server} onClick={() => open('server')}>
            {baseUrl}
          </SettingRow>
          <SettingRow
            label={copy('服务器 API Key', 'Server API key')}
            icon={LockKeyhole}
            onClick={() => open('server')}
          >
            {apiKey ? ok : copy('未设置', 'Not set')}
          </SettingRow>
        </section>
        <section className="panel pref-group">
          <h2>{copy('地图服务', 'Map service')}</h2>
          <SettingRow
            label={copy('地图来源', 'Provider')}
            icon={Map}
            color="time"
            onClick={() => {
              edit(false);
              open('maps');
            }}
          >
            {mapType === 'amap' && amapKey ? copy('高德地图', 'AMap') : 'OpenStreetMap'}
          </SettingRow>
          <SettingRow
            label={copy('高德地图 API Key', 'AMap API key')}
            icon={MapPin}
            color="time"
            onClick={() => {
              edit(true);
              open('maps');
            }}
          >
            {amapKey ? ok : <span className="cfg-link">{copy('未配置', 'Add key')}</span>}
          </SettingRow>
        </section>
        <section className="panel pref-group">
          <div className="between">
            <h2>{copy('数据存储', 'Storage')}</h2>
            <small>{data?.mock ? copy('服务端 · 示例', 'Server · demo') : copy('服务端', 'Server')}</small>
          </div>
          <SettingRow
            label={copy('数据库大小', 'Database size')}
            icon={Database}
            color="charge"
            onClick={() => open('database')}
          >
            <b className="storage-size">
              {pending ? copy('读取中…', 'Loading…') : size ? size.value + ' ' + size.unit : problem}
            </b>
          </SettingRow>
        </section>
      </div>
      <div className="prefs-column">
        {car && (
          <section className="panel pref-group">
            <h2>{copy('我的车辆', 'My vehicle')}</h2>
            <button className="pref-row garage-row" onClick={() => inspect(true)}>
              <span className="settings-car">
                <VehiclePoster car={car} paint={paint} />
              </span>
              <span className="grow">
                <b>{car.name || carName(car)}</b>
                <small>{car.marketingName || carName(car)}</small>
              </span>
              <ChevronRight size={17} />
            </button>
          </section>
        )}
        <section className="panel pref-group">
          <h2>{copy('显示偏好', 'Preferences')}</h2>
          <SettingRow label={copy('外观', 'Theme')} icon={SunMoon} color="time">
            <Segment
              label={copy('外观', 'Theme')}
              choices={[
                ['dark', copy('深色', 'Dark')],
                ['light', copy('浅色', 'Light')],
              ]}
              value={theme === 'light' ? 'light' : 'dark'}
              onChange={setTheme}
            />
          </SettingRow>
          <SettingRow label={copy('距离单位', 'Units')} icon={Gauge}>
            <Segment
              label={copy('距离单位', 'Units')}
              choices={[
                ['metric', copy('公里', 'km')],
                ['imperial', copy('英里', 'mi')],
              ]}
              value={unit}
              onChange={setUnit}
            />
          </SettingRow>
          <SettingRow
            label={copy('语言', 'Language')}
            icon={Languages}
            color="energy"
            onClick={() => open('language')}
          >
            {getLanguageMeta(language).nativeName}
          </SettingRow>
          <SettingRow
            label={copy('货币', 'Currency')}
            icon={Coins}
            color="charge"
            onClick={() => open('currency')}
          >
            {currencySymbol(currency) === currency
              ? currency
              : `${currencySymbol(currency)} ${currency}`}
          </SettingRow>
          {supportsGlass && (
            <SettingRow label={copy('液态玻璃', 'Liquid Glass')} icon={Layers} color="energy">
              <Segment
                label={copy('液态玻璃', 'Liquid Glass')}
                value={solidNavigation ? 'off' : 'auto'}
                choices={[
                  ['auto', copy('自动', 'Auto')],
                  ['off', copy('不透明', 'Solid')],
                ]}
                onChange={(n) => setSolidNavigation(n === 'off')}
              />
            </SettingRow>
          )}
          <SettingRow label={copy('文字大小', 'Text size')} icon={Type}>
            <Segment
              label={copy('文字大小', 'Text size')}
              value={largeText ? 'large' : 'regular'}
              choices={[
                ['regular', copy('标准', 'Default')],
                ['large', copy('较大', 'Large')],
              ]}
              onChange={(n) => setLargeText(n === 'large')}
            />
          </SettingRow>
          <SettingRow
            label={copy('主题与背景', 'Themes and wallpaper')}
            icon={Palette}
            color="cost"
            onClick={() => open('appearance')}
          >
            <span className="appearance-current">
              {backgroundImage ? <img alt="" src={backgroundImage} /> : <i aria-hidden />}
              {themeName(autoThemeFromBg && backgroundImage ? 'auto' : theme, language)}
            </span>
          </SettingRow>
        </section>
        <section className="panel pref-group">
          <SettingRow label={copy('数据与来源', 'Data & credits')} icon={Info} onClick={() => open('about')}>
            {status.updatedAt ? dayjs(status.updatedAt).format('HH:mm') : ''}
          </SettingRow>
        </section>
      </div>
      {panel === 'server' && (
        <Sheet title={copy('服务器连接', 'Server connection')} onClose={close}>
          <ServerForm
            editing
            onComplete={() => {
              close();
              refresh();
              if (!useSettingsStore.getState().baseUrl) {
                if (window.cyberNative) window.location.hash = '#/';
                else window.history.replaceState(null, '', '/');
              } else if (baseUrl !== useSettingsStore.getState().baseUrl) navigate('/', { replace: true });
            }}
          />
        </Sheet>
      )}
      {panel === 'maps' && <Maps editKey={editKey} onClose={close} />}
      {panel === 'database' && (
        <Sheet title={copy('数据库大小', 'Database size')} onClose={close}>
          <div className="cfg-form">
            <div className="db-reading">
              <div className="row">
                <Database size={19} /> TeslaMate · PostgreSQL {data?.mock && copy('· 示例', '· Demo')}
              </div>
              <Metric value={pending ? '…' : size?.value || '—'} unit={size?.unit} />
              <small role="status">
                {pending
                  ? copy('读取中…', 'Loading…')
                  : error
                    ? problem
                    : data
                      ? data.sizeBytes.toLocaleString('en-US') + copy(' 字节', ' bytes')
                      : ''}
              </small>
            </div>
            <div className="cfg-note">
              <Info size={16} />
              {copy(
                '整库占用包括数据表和索引，不含本机缓存。',
                'Includes tables and indexes on the server. Local cache is excluded.'
              )}
            </div>
            <div>
              <KeyValue label={copy('服务器', 'Server')}>{baseUrl}</KeyValue>
              <KeyValue label={copy('更新时间', 'Measured')}>
                {data && !error && dayjs(data.measuredAt).isValid()
                  ? dayjs(data.measuredAt).format('YYYY/M/D HH:mm:ss')
                  : '—'}
              </KeyValue>
            </div>
            <button disabled={pending} className="action primary" onClick={storage.refresh}>
              <RefreshCw size={16} className={pending ? 'spinning' : ''} />
              {error ? copy('重新获取', 'Retry') : copy('刷新大小', 'Refresh size')}
            </button>
          </div>
        </Sheet>
      )}
      {panel === 'appearance' && <Personalization onClose={close} />}
      {panel === 'language' && (
        <Sheet title={copy('语言', 'Language')} onClose={close}>
          <div className="cfg-form">
            <div className="locale-grid" role="group" aria-label={copy('语言', 'Language')}>
              {LANGUAGES.map((item) => {
                const selected = item.code === language;
                return (
                  <button
                    key={item.code}
                    type="button"
                    className="locale-option"
                    aria-pressed={selected}
                    onClick={() => {
                      setLanguage(item.code);
                      close();
                    }}
                  >
                    <span className="locale-option-copy">
                      <b>{item.nativeName}</b>
                      <small>
                        {currencySymbol(item.defaultCurrency)} {item.defaultCurrency}
                      </small>
                    </span>
                    {selected && <Check size={16} />}
                  </button>
                );
              })}
            </div>
            <div className="cfg-note">
              <Info size={16} />
              {copy(
                '切换语言时将自动切换对应默认货币，也可在「货币」中随时单独调整。',
                'Switching language updates the default currency automatically. You can change currency separately at any time.'
              )}
            </div>
          </div>
        </Sheet>
      )}
      {panel === 'currency' && (
        <Sheet title={copy('货币', 'Currency')} onClose={close}>
          <div className="cfg-form">
            <div className="locale-grid" role="group" aria-label={copy('货币', 'Currency')}>
              {CURRENCIES.map((item) => {
                const selected = item.code === currency;
                const display = isChineseLanguage(language) ? item.zhName : item.enName;
                return (
                  <button
                    key={item.code}
                    type="button"
                    className="locale-option"
                    aria-pressed={selected}
                    onClick={() => {
                      setCurrency(item.code);
                      close();
                    }}
                  >
                    <span className="locale-option-copy">
                      <b>
                        {item.symbol === item.code ? item.code : `${item.symbol} ${item.code}`}
                      </b>
                      <small>{display}</small>
                    </span>
                    {selected && <Check size={16} />}
                  </button>
                );
              })}
            </div>
            <div className="cfg-note">
              <Info size={16} />
              {copy(
                '用于充电费用、电价与账单统计显示。',
                'Currency used for charging costs and pricing display.'
              )}
            </div>
          </div>
        </Sheet>
      )}
      {panel === 'about' && (
        <Sheet title={copy('数据与来源', 'Data & credits')} onClose={close}>
          <div className="credits">
            <p>
              {copy(
                '车况数据来自你连接的 TeslaMate，前台每 30 秒更新。能耗按续航变化估算。',
                'Data comes from your TeslaMate server. Vehicle status refreshes every 30 seconds while visible. Energy consumption is estimated from range changes.'
              )}
            </p>
            <p>{copy('Cybertruck 采用 CyberUI 自制模型', 'CyberUI model for Cybertruck')} · MIT</p>
            <p>
              {copy('其他车型使用社区模型', 'Other vehicles use community models')} ·{' '}
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
                CC BY 4.0
              </a>
            </p>
            <p>
              {copy('已压缩网格并调整材质与灯光。', 'Compressed mesh, new materials and lighting.')}{' '}
              <a href="/vehicle/CREDITS.txt" target="_blank" rel="noreferrer">
                {copy('模型来源与许可', 'Model sources and licensing')}
              </a>
            </p>
            <p>OpenFreeMap · © OpenMapTiles · © OpenStreetMap · {copy('高德地图', 'AMap')}</p>
            <a href="https://github.com/DeaglePC/TeslamateCyberUI" target="_blank" rel="noreferrer">
              TeslaMate CyberUI · GitHub
            </a>
          </div>
        </Sheet>
      )}
    </div>
  );
}
