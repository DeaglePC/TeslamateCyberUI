import { useState, useRef, useMemo, useId, useLayoutEffect, lazy, Suspense } from 'react';
import { ArrowRight, ChevronDown, Clock3, Gauge, Route, Zap } from 'lucide-react';
import dayjs from 'dayjs';
import { driveApi, chargeApi } from '@/services/api';
import { useSettingsStore } from '@/store/settings';
import { getLanguageMeta, isChineseLanguage } from '@/utils/locale';
import { useTranslation } from '@/utils/i18n';
import { formatSpeed, formatTemperature } from '@/utils/format';
import { simplifyPositions } from '@/utils/mapSampling';
import { MapCard, validLocation } from '@/components/MapCard';
import { useVehicle } from './VehicleData';
import { useResource } from './useResource';
import { useCopy, formatted, valid, lengthUnit, efficiency, distance, blank } from './format';
import { Chart } from './Chart';
import { FactDuration, Facts, KeyValue, Notice, Segment, type Fact } from './UI';
import { ChargeSession, ChargeBill } from './ChargeSession';
import './charging.css';
import { Share } from './Share';

const DriveAnalysis = lazy(() => import('@/pages/DriveDetail'));
const ChargeAnalysis = lazy(() => import('@/pages/ChargeDetail'));

type Kind = 'drive' | 'charge';

function DriveStop({
  label,
  address,
  date,
  clock,
}: {
  label: string;
  address: string;
  date?: string;
  clock: string;
}) {
  const copy = useCopy();
  const place = address?.trim();
  const text = place && place !== 'Unknown' ? place : copy('未知地点', 'Unknown place');
  const parts = text.split(/\s*[,，]\s*/).filter(Boolean);
  const separator = copy('，', ', ');
  // Keep a leading house number with its street.
  const split = /^\d+[a-zA-Z号]?$/.test(parts[0]) ? 2 : 1;
  const name = parts.slice(0, split).join(separator);
  const detail = parts.slice(split).join(separator);
  const addressId = useId();
  const subtitle = useRef<HTMLSpanElement>(null);
  const [expanded, expand] = useState(false);
  const [clipped, setClipped] = useState(false);

  // Only offer expansion when the compact address actually overflows.
  useLayoutEffect(() => {
    const el = subtitle.current;
    if (!el || expanded) return;
    const measure = () => setClipped(el.scrollWidth > el.clientWidth + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [detail, expanded]);

  return (
    <div className="drive-stop">
      <span className="sr-only">{label}</span>
      <strong>{name || text}</strong>
      <time dateTime={date}>{clock}</time>
      {detail && (
        <span ref={subtitle} id={addressId} className="stop-address" data-expanded={expanded}>
          {detail}
        </span>
      )}
      {detail && clipped && (
        <button
          type="button"
          aria-controls={addressId}
          aria-expanded={expanded}
          aria-label={copy(label + '完整地址', label + ' address')}
          onClick={() => expand(!expanded)}
          data-hide-on-share
        >
          <ChevronDown size={15} aria-hidden />
        </button>
      )}
    </div>
  );
}

export default function RecordDetail({
  kind,
  id,
  onPricingChange,
}: {
  kind: Kind;
  id: number;
  onPricingChange: () => void;
}) {
  const { revision, primary, summary, charging } = useVehicle();
  const drive = kind === 'drive';
  const [extra, expand] = useState(false);
  const [chartTab, setChartTab] = useState<'default' | 'other' | 'soc'>('default');
  const [cursor, showCursor] = useState<number>();
  const content = useRef<HTMLDivElement>(null);
  const copy = useCopy(),
    { language, unit } = useSettingsStore();
  const { t } = useTranslation(language);
  const requestKey = kind + '-' + id + '-' + revision;
  const details = useResource('detail:' + requestKey, async (signal) =>
    drive ? { drive: await driveApi.getDetail(id, signal) } : { charge: await chargeApi.getDetail(id, signal) }
  );
  const d = details.data?.drive,
    c = details.data?.charge;
  const car = d || c;
  const series = useResource('series:' + requestKey, async (signal) =>
    drive
      ? { positions: await driveApi.getPositions(id, signal) }
      : { stats: await chargeApi.getStats(id, signal) }
  );
  const positions = series.data?.positions,
    stats = series.data?.stats;
  const mapPositions = useMemo(
    () =>
      positions ? simplifyPositions(positions.filter((p) => validLocation(p.latitude, p.longitude))) : [],
    [positions]
  );
  const powerBySoc = !drive && chartTab === 'soc';
  const battery = drive ? chartTab === 'other' : chartTab === 'default';
  const linePoints = useMemo(() => {
    if (powerBySoc) {
      const buckets = new Map<number, { sum: number; count: number; v: number; a: number }>();
      for (const p of stats?.dataPoints ?? []) {
        if (!valid(p.batteryLevel) || p.batteryLevel < 0 || p.batteryLevel > 100) continue;
        const cur = buckets.get(p.batteryLevel) || { sum: 0, count: 0, v: 0, a: 0 };
        cur.sum += p.chargerPower;
        cur.count += 1;
        cur.v = p.chargerVoltage;
        cur.a = p.chargerCurrent;
        buckets.set(p.batteryLevel, cur);
      }
      return Array.from(buckets.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([soc, b], i) => ({
          at: soc,
          index: i,
          value: Math.round((b.sum / b.count) * 10) / 10,
          extra: [b.v + ' V', b.a + ' A'].join(' · '),
        }));
    }
    const source = positions ?? stats?.dataPoints ?? [];
    return source.map((p, i) => ({
      at: Date.parse(p.date),
      index: i,
      value: battery
        ? valid(p.batteryLevel) && p.batteryLevel >= 0 && p.batteryLevel <= 100
          ? p.batteryLevel
          : null
        : 'speed' in p
          ? valid(p.speed)
            ? distance(p.speed, unit)
            : null
          : p.chargerPower,
      extra:
        'chargerVoltage' in p ? [p.chargerVoltage + ' V', p.chargerCurrent + ' A'].join(' · ') : undefined,
    }));
  }, [positions, stats, battery, powerBySoc, unit]);
  if (!car)
    return details.pending ? (
      <div className="skeleton detail-placeholder" />
    ) : (
      <Notice text={copy('详情暂不可用', 'Details unavailable')} retry={details.refresh} />
    );
  const active = !car.endDate;
  const inProgress = !!c && active && charging;
  const start = Date.parse(car.startDate);
  const end = car.endDate ? Date.parse(car.endDate) : Date.now();
  const first = powerBySoc
    ? Math.max(0, Math.min(...(linePoints.length ? linePoints.map((p) => p.at) : [0])))
    : Math.min(start, linePoints[0]?.at ?? start);
  const last = powerBySoc
    ? Math.min(100, Math.max(first + 1, ...(linePoints.length ? linePoints.map((p) => p.at) : [100])))
    : Math.max(end, linePoints[linePoints.length - 1]?.at ?? end, first + 1);
  const labels: [number, string][] = Array.from({ length: 5 }, (_, i) => {
    const stamp = first + ((last - first) * i) / 4;
    return [stamp, powerBySoc ? `${Math.round(stamp)}%` : dayjs(stamp).format('HH:mm')];
  });
  const e = end > start ? end : start;
  const km = lengthUnit(unit);
  const duration = active
    ? inProgress && valid(summary?.chargeDurationMin)
      ? summary.chargeDurationMin
      : Math.floor((e - start) / 60000)
    : car.durationMin;
  const added = inProgress ? (summary?.chargeEnergyAdded ?? c?.chargeEnergyAdded) : c?.chargeEnergyAdded;
  const power = inProgress
    ? summary?.chargingPower
    : duration > 0 && valid(added)
      ? (added * 60) / duration
      : undefined;
  const before = car.startBatteryLevel,
    after = active ? (primary?.batteryLevel ?? car.endBatteryLevel) : car.endBatteryLevel;
  const facts: Fact[] = d
    ? [
        [t('distance'), formatted(distance(d.distance, unit), 1), km, Route, 'drive'],
        [t('duration'), <FactDuration minutes={duration} />, '', Clock3, 'time'],
        [
          copy('平均能耗', 'Avg. use'),
          d.efficiency ? formatted(efficiency(d.efficiency, unit)) : blank,
          'Wh/' + km,
          Gauge,
          'energy',
        ],
      ]
    : [
        [copy('已充入', 'Added'), formatted(added, 1), 'kWh', Zap, 'charge'],
        [t('duration'), <FactDuration minutes={duration} />, '', Clock3, 'time'],
        [
          active ? copy('当前功率', 'Power') : copy('平均功率', 'Avg. power'),
          formatted(power, 1),
          'kW',
          Gauge,
          'energy',
        ],
      ];
  const lineTitle = powerBySoc
    ? copy('功率 / 电量', 'Power / SoC')
    : battery
      ? copy('电量', 'Battery')
      : drive
        ? copy('速度', 'Speed')
        : copy('功率', 'Power');
  const lineUnit = battery ? '%' : drive ? (unit === 'imperial' ? 'mph' : 'km/h') : 'kW';
  const point = cursor !== undefined ? positions?.[cursor] : undefined;
  const geo = (latitude?: number, longitude?: number) =>
    validLocation(latitude, longitude) ? { latitude: latitude!, longitude: longitude! } : undefined;
  const location = d ? d.startLocation + ' → ' + d.endLocation : c?.location;
  return (
    <div className={'detail-content ' + kind} ref={content}>
      <div className="between detail-kicker">
        <div className="row">
          <i className={'act-icon ' + kind}>{drive ? <Route size={17} /> : <Zap size={17} />}</i>
          <h2>
            {dayjs(car.startDate)
              .locale(getLanguageMeta(language).dayjsLocale)
              .format(
                isChineseLanguage(language) || language === 'ja'
                  ? 'M 月 D 日 · ddd'
                  : language === 'ko'
                    ? 'M월 D일 · ddd'
                    : 'ddd, MMM D'
              )}
          </h2>
        </div>
        {d ? (
          <Share detail={d} contentRef={content} />
        ) : (
          <span className="tag">
            {c?.chargeType} · {active ? copy('充电中', 'Charging') : copy('已结束', 'Complete')}
          </span>
        )}
      </div>
      {c && <ChargeSession charge={c} after={after} />}
      {d && (
        <>
          <div className="stops">
            <DriveStop
              label={copy('起点', 'Start')}
              address={d.startLocation}
              date={d.startDate}
              clock={dayjs(d.startDate).format('HH:mm')}
            />
            <ArrowRight size={17} aria-hidden />
            <DriveStop
              label={active ? copy('当前位置', 'Current') : copy('终点', 'Destination')}
              address={d.endLocation}
              date={d.endDate}
              clock={
                d.endDate
                  ? dayjs(d.endDate).format(
                      dayjs(d.startDate).isSame(d.endDate, 'day') ? 'HH:mm' : 'M/D HH:mm'
                    )
                  : copy('现在', 'Now')
              }
            />
          </div>
          <MapCard
            positions={mapPositions}
            startMarker={geo(d.startLatitude, d.startLongitude)}
            endMarker={geo(d.endLatitude, d.endLongitude)}
            marker={geo(d.endLatitude, d.endLongitude)}
            cursor={point ? geo(point.latitude, point.longitude) : undefined}
            address={location}
            targetLabel={d.endLocation}
          />
          <div className="soc-change">
            <b>{before ?? blank}%</b>
            <div className="meter">
              <i style={{ width: Math.min(100, Math.max(0, before, after)) + '%' }} />
              <b style={{ width: Math.max(0, Math.min(100, before, after)) + '%' }} />
            </div>
            <b>
              {after ?? blank}%
              {valid(before) && valid(after) && after !== before && (
                <small className="soc-delta">
                  {after > before ? '+' : ''}
                  {after - before}%
                </small>
              )}
            </b>
          </div>
        </>
      )}
      <Facts items={facts} />
      {c && (
        <ChargeBill
          charge={c}
          eta={inProgress ? summary?.timeToFullCharge : undefined}
          onChange={() => {
            details.refresh();
            onPricingChange();
          }}
        />
      )}
      <section className="detail-chart">
        <div className="between">
          <h3>
            {lineTitle} <small>{lineUnit}</small>
          </h3>
          <Segment
            label={copy('详情图表', 'Chart metric')}
            value={chartTab}
            onChange={(key) => {
              showCursor(undefined);
              setChartTab(key);
            }}
            choices={
              drive
                ? [
                    ['default', copy('速度', 'Speed')],
                    ['other', copy('电量', 'Battery')],
                  ]
                : [
                    ['default', copy('电量', 'Battery')],
                    ['other', copy('功率', 'Power')],
                    ['soc', copy('功率/SoC', 'kW/SoC')],
                  ]
            }
          />
        </div>
        {series.error ? (
          <Notice text={copy('未能加载采样记录', 'Unable to load samples')} retry={series.refresh} />
        ) : series.pending ? (
          <div className="graph skeleton" />
        ) : (
          <Chart
            title={lineTitle}
            points={linePoints}
            from={first}
            to={last}
            labels={labels}
            label={(v) => (powerBySoc ? `SoC ${Math.round(v)}%` : dayjs(v).format('HH:mm:ss'))}
            unit={lineUnit}
            tone={battery ? 'energy' : kind}
            precision={powerBySoc ? 1 : 0}
            onSample={(p) => showCursor(powerBySoc ? undefined : p?.index)}
          />
        )}
      </section>
      {c && <MapCard marker={geo(c.latitude, c.longitude)} address={location} />}
      <button
        type="button"
        className="between disclosure"
        aria-expanded={extra}
        onClick={() => expand(!extra)}
      >
        {copy('更多数据和图表', 'More data and charts')}
        <ChevronDown size={16} />
      </button>
      {extra && (
        <div className="extra-details">
          {d ? (
            <KeyValue label={t('range')}>
              {formatted(distance(car.startIdealRangeKm, unit))} →{' '}
              {formatted(distance(car.endIdealRangeKm, unit))} {km}
            </KeyValue>
          ) : (
            <>
              <KeyValue label={copy('充电前续航', 'Range at start')}>
                {formatted(distance(car.startIdealRangeKm, unit))} {km}
              </KeyValue>
              {!active && (
                <KeyValue label={copy('充电后续航', 'Range at end')}>
                  {formatted(distance(car.endIdealRangeKm, unit))} {km}
                </KeyValue>
              )}
            </>
          )}
          {d && (
            <>
              <KeyValue label={t('avgSpeed')}>{formatSpeed(d.speedAvg, unit)}</KeyValue>
              <KeyValue label={t('maxSpeed')}>{formatSpeed(d.speedMax, unit)}</KeyValue>
              <KeyValue label={t('maxPower')}>{d.powerMax} kW</KeyValue>
              <KeyValue label={t('maxRegen')}>{Math.abs(d.powerMin)} kW</KeyValue>
            </>
          )}
          {c && (
            <>
              <KeyValue label={t('energyUsed')}>
                {valid(c.chargeEnergyUsed) ? formatted(c.chargeEnergyUsed, 2) + ' kWh' : blank}
              </KeyValue>
              <KeyValue label={t('chargeEfficiency')}>
                {valid(c.efficiency) ? formatted(c.efficiency, 1) + '%' : blank}
              </KeyValue>
            </>
          )}
          {valid(car.outsideTempAvg) && (
            <KeyValue label={t('avgTemp')}>{formatTemperature(car.outsideTempAvg, unit)}</KeyValue>
          )}
          <Suspense fallback={<div className="graph skeleton" />}>
            {d && positions && <DriveAnalysis id={id} positions={positions} onSample={showCursor} />}
            {c && stats && <ChargeAnalysis stats={stats} />}
          </Suspense>
        </div>
      )}
    </div>
  );
}
