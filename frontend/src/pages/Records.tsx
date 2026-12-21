import { useMemo, useState, lazy, Suspense } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Gauge,
  BarChart3,
  Plug,
  Route,
  Timer,
  Zap,
} from 'lucide-react';
import { useParams, useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import dayjs from 'dayjs';
import { useSettingsStore } from '@/store/settings';
import { currencyStatUnit, getLanguageMeta } from '@/utils/locale';
import { driveApi, chargeApi } from '@/services/api';
import type { DriveStatsSummary, ChargeStatsSummary } from '@/types';
import { useResource, invalidateResourceCache } from '@/dashboard/useResource';
import { useVehicle, combineActivity } from '@/dashboard/VehicleData';
import { useDates, datesFor, type Dates } from '@/dashboard/dateRange';
import { useMedia } from '@/dashboard/media';
import { Activity } from '@/dashboard/Activity';
import { FactDuration, Metric, Notice, Segment } from '@/dashboard/UI';
import { Chart } from '@/dashboard/Chart';
import RecordDetail from '@/dashboard/RecordDetail';
import {
  useCopy,
  lengthUnit,
  distance,
  efficiency,
  formatted,
  valid,
  shortDay,
  blank,
} from '@/dashboard/format';

const DriveExtras = lazy(() => import('./DriveList'));
const ChargeExtras = lazy(() => import('./ChargeList'));
const TempEfficiencyCard = lazy(() =>
  import('@/dashboard/charts/TempEfficiencyCard').then((m) => ({ default: m.TempEfficiencyCard }))
);
const DCChargingEnvelopeCard = lazy(() =>
  import('@/dashboard/charts/DCChargingEnvelopeCard').then((m) => ({ default: m.DCChargingEnvelopeCard }))
);
const ChargingMixCard = lazy(() =>
  import('@/dashboard/charts/ChargingMixCard').then((m) => ({ default: m.ChargingMixCard }))
);
const HabitHeatmapCard = lazy(() =>
  import('@/dashboard/charts/HabitHeatmapCard').then((m) => ({ default: m.HabitHeatmapCard }))
);
type Kind = 'drive' | 'charge';
type Stats = { drive: DriveStatsSummary; charge?: never } | { charge: ChargeStatsSummary; drive?: never };
type Day = { date: string; count: number; total: number; minutes?: number; other?: number; priced?: number };

export default function Records({ kind }: { kind: Kind }) {
  const { car, cars, refreshCharging } = useVehicle();
  const { id } = useParams();
  const detail = Number(id);
  const { search } = useLocation();
  const navigate = useNavigate();
  const copy = useCopy(),
    { language, unit } = useSettingsStore();
  const [params, update] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(params.get('page')) || 1));
  const stats = params.get('view') === 'stats';
  const wide = useMedia('(min-width: 750px)');
  const { dates, setDates } = useDates();
  const { start, end } = dates;
  const drive = kind === 'drive';
  const showList = (!detail || wide) && !stats;
  const key = car ? [car.id, kind, start, end].join('/') : null;
  const records = useResource(key && showList ? 'list:' + key + '/' + page : null, async (signal) => {
    if (drive) {
      const d = await driveApi.getList(car!.id, page, 15, start, end, signal);
      return { list: combineActivity(d.items ?? [], []), pagination: d.pagination };
    }
    const c = await chargeApi.getList(car!.id, page, 15, start, end, signal);
    return { list: combineActivity([], c.items ?? []), pagination: c.pagination };
  });
  const totals = useResource<Stats>(key && (showList || stats) ? 'summary:' + key : null, async (signal) =>
    drive
      ? { drive: await driveApi.getStatsSummary(car!.id, start, end, signal) }
      : { charge: await chargeApi.getStatsSummary(car!.id, start, end, signal) }
  );
  const path = drive ? '/drives' : '/charges';
  const items = records.data?.list || [];
  const pageInfo = records.data?.pagination;
  const pages = pageInfo ? Math.ceil(pageInfo.total / Math.max(1, pageInfo.pageSize)) : 0;
  const selectedId = detail || Number(params.get('selected')) || (wide && items[0]?.id);
  function change(key: string, value?: string) {
    const q = new URLSearchParams(search);
    if (value) q.set(key, value);
    else q.delete(key);
    q.delete('selected');
    if (detail) navigate(path + '?' + q.toString(), { replace: true });
    else update(q, { replace: true });
  }
  function select(id: number) {
    if (!wide) navigate(path + '/' + id + search, { state: { fromDashboard: true } });
    else if (detail) navigate(path + '/' + id + search, { replace: true, state: { fromDashboard: true } });
    else
      update(
        (prev) => {
          prev.set('selected', String(id));
          return prev;
        },
        { replace: true }
      );
  }
  const single = (date: string) => {
    const q = new URLSearchParams({ preset: 'custom', start: date, end: date });
    navigate(path + '?' + q.toString());
  };
  const sum = totals.data?.drive
    ? formatted(distance(totals.data.drive.totalDistance, unit), 1) + ' ' + lengthUnit(unit)
    : totals.data?.charge
      ? formatted(totals.data.charge.totalEnergy, 1) + ' kWh'
      : '';
  const content = selectedId ? (
    <section className="panel record-detail" key={kind + selectedId}>
      <RecordDetail
        kind={kind}
        id={selectedId}
        onPricingChange={() => {
          invalidateResourceCache();
          records.refresh();
          totals.refresh();
          refreshCharging();
        }}
      />
    </section>
  ) : null;
  const empty = (
    <div className="blank-state">
      <CalendarDays size={30} />
      <span>{copy('此时段暂无记录', 'No records in this period')}</span>
      {dates.preset !== 'all' && (
        <button className="text-action" onClick={() => setDates(datesFor('all'))}>
          {copy('查看全部记录', 'See all records')}
        </button>
      )}
    </div>
  );
  if (!car)
    return (
      <Notice
        text={
          cars.pending
            ? copy('正在载入车辆', 'Loading vehicles')
            : copy('暂无可用车辆', 'No vehicle available')
        }
        retry={cars.pending ? undefined : cars.refresh}
      />
    );
  if (!wide && detail) return <div className="solo-detail">{content}</div>;
  return (
    <div className="records">
      <div className="record-bar between">
        <Segment
          label={copy('切换记录和统计', 'Record view')}
          choices={[
            ['list', copy('记录', 'Records')],
            ['stats', copy('统计', 'Stats')],
          ]}
          value={stats ? 'stats' : 'list'}
          onChange={(v) => change('view', v === 'stats' ? 'stats' : undefined)}
        />
        {!stats && pageInfo && (
          <small>
            {pageInfo.total}
            {copy(' 次', ' records')}
            {sum && ' · ' + sum}
          </small>
        )}
      </div>
      {stats ? (
        totals.data ? (
          <Statistics
            key={kind}
            summary={totals.data}
            carId={car.id}
            dates={dates}
            selectDate={single}
            empty={empty}
          />
        ) : (
          <Notice
            loading={totals.pending}
            retry={totals.pending ? undefined : totals.refresh}
            text={
              totals.pending ? copy('统计中…', 'Calculating…') : copy('统计加载失败', 'Summary unavailable')
            }
          />
        )
      ) : (
        <div className={`record-split ${wide && selectedId ? 'has-selection' : ''}`}>
          <section className="panel entries" key={key + '-' + page}>
            {records.pending && !records.data ? (
              <div className="skeleton detail-placeholder" />
            ) : records.error ? (
              <Notice text={copy('记录加载失败', 'Unable to load records')} retry={records.refresh} />
            ) : !items.length ? (
              empty
            ) : null}
            {items.map((item, i) => (
              <div key={item.id}>
                {(i === 0 || !dayjs(item.startDate).isSame(items[i - 1]?.startDate, 'day')) && (
                  <div className="date-label">
                    {shortDay(item.startDate, language)}{' '}
                    <span>
                      {dayjs(item.startDate)
                        .locale(getLanguageMeta(language).dayjsLocale)
                        .format('ddd')}
                    </span>
                  </div>
                )}
                <Activity item={item} selected={selectedId === item.id} onClick={() => select(item.id)} />
              </div>
            ))}
            {pages > 1 && (
              <div className="pagination between">
                <button
                  className="icon-btn"
                  disabled={page === 1}
                  aria-label={copy('上一页', 'Previous')}
                  onClick={() => change('page', String(page - 1))}
                >
                  <ChevronLeft />
                </button>
                <span>
                  {page} / {pages}
                </span>
                <button
                  className="icon-btn"
                  disabled={page >= pages}
                  aria-label={copy('下一页', 'Next')}
                  onClick={() => change('page', String(page + 1))}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </section>
          {wide && content}
        </div>
      )}
    </div>
  );
}

function Statistics({
  summary,
  carId,
  dates,
  selectDate,
  empty,
}: {
  summary: Stats;
  carId: number;
  dates: Dates;
  selectDate: (date: string) => void;
  empty: React.ReactNode;
}) {
  const { unit, language, currency } = useSettingsStore(),
    copy = useCopy();
  const { drive, charge } = summary;
  const [metric, setMetric] = useState(0);
  const [more, showMore] = useState(false);
  const rows = useMemo<Day[]>(
    () =>
      drive
        ? (drive.dailyStats || []).map((d) => ({
            date: d.date,
            count: d.count,
            total: distance(d.distance, unit),
            minutes: d.duration,
            other: valid(d.efficiency) ? efficiency(d.efficiency, unit) : undefined,
          }))
        : (charge.dailyStats || [])
            .filter((d) => d.count > 0)
            .map((d) => ({
              date: d.date,
              count: d.count,
              total: d.energyAdded,
              minutes: d.duration,
              priced: d.pricedCount ?? d.count,
              other: d.pricedCount === 0 ? undefined : d.cost,
            })),
    [drive, charge, unit]
  );
  const days = useMemo(() => {
    if (!dates.start || !dates.end || !rows.length) return rows;
    const from = dayjs(dates.start).startOf('day');
    const count = dayjs(dates.end).startOf('day').diff(from, 'day') + 1;
    const lookup = new Map(rows.map((r) => [r.date, r]));
    if (
      count > 366 ||
      count < 1 ||
      rows.some((d) => dayjs(d.date).isBefore(from) || dayjs(d.date).isAfter(dayjs(dates.end).endOf('day')))
    )
      return rows;
    return Array.from({ length: count }, (_, i) => {
      const date = from.add(i, 'day').format('YYYY-MM-DD');
      return lookup.get(date) || { date, total: 0, count: 0, minutes: 0, other: undefined };
    });
  }, [rows, dates.start, dates.end]);
  const count = drive ? drive.driveCount : charge.totalCount;
  if (!count) return <section className="panel">{empty}</section>;
  const km = lengthUnit(unit);
  const minutes = drive
    ? rows.length && rows.every((row) => valid(row.minutes))
      ? rows.reduce((v, d) => v + d.minutes!, 0)
      : null
    : charge.totalDuration;
  const total = drive ? distance(drive.totalDistance, unit) : charge.totalEnergy;
  const priced = rows.reduce((sum, day) => sum + (day.priced ?? 0), 0);
  const partial = charge && priced > 0 && priced < count;
  const other = drive
    ? total && rows.length && rows.every((row) => valid(row.other))
      ? rows.reduce((v, d) => v + d.total * d.other!, 0) / total
      : null
    : priced
      ? charge.totalCost
      : null;
  const metrics = [
    {
      title: drive ? copy('行驶里程', 'Distance') : copy('充入电量', 'Energy'),
      unit: drive ? km : 'kWh',
      value: total,
      field: 'total',
      precision: 1,
      Icon: BarChart3,
      tone: drive ? 'drive' : 'charge',
    },
    {
      title: drive ? copy('行程次数', 'Trips') : copy('充电次数', 'Sessions'),
      unit: copy('次', ''),
      value: count,
      field: 'count',
      precision: 0,
      Icon: drive ? Route : Zap,
      tone: drive ? 'drive' : 'charge',
    },
    {
      title: copy('总时长', 'Duration'),
      unit: copy('分', 'min'),
      value: minutes,
      field: 'minutes',
      precision: 0,
      Icon: Timer,
      tone: 'time',
    },
    {
      title: drive
        ? copy('平均能耗', 'Avg. use')
        : partial
          ? copy('已知费用', 'Known cost')
          : copy('充电费用', 'Cost'),
      unit: drive ? 'Wh/' + km : currencyStatUnit(currency, language),
      value: other,
      field: 'other',
      precision: drive ? 0 : 2,
      Icon: drive ? Gauge : Plug,
      tone: drive ? 'energy' : 'cost',
    },
  ] as const;
  const { title, unit: suffix, tone, field, precision } = metrics[metric];
  const points = days.map((d, i) => ({ at: i, value: d[field] ?? null }));
  const totalLabels = Math.min(days.length, 6);
  const labels: [number, string][] = Array.from({ length: totalLabels }, (_, i) => {
    const n = Math.round(((days.length - 1) * i) / Math.max(1, totalLabels - 1));
    return [n, dayjs(days[n].date).format('M/D')];
  });
  // Only the chart needs zero-filled dates for an uninterrupted time axis.
  const detailDays = drive ? days : rows;
  return (
    <div className="stats-view">
      <section className="panel metric-tabs">
        {metrics.map(({ title, value, unit, Icon, tone, precision, field }, i) => (
          <button
            key={i}
            className="stat"
            aria-pressed={metric === i}
            onClick={() => setMetric(i)}
            style={{ '--metric-color': `var(--${tone})` } as React.CSSProperties}
          >
            <span className="row">
              <Icon size={16} />
              {title}
            </span>
            {field === 'minutes' ? (
              <Metric value={<FactDuration minutes={value} />} />
            ) : (
              <Metric value={formatted(value, precision)} unit={unit} />
            )}
          </button>
        ))}
      </section>
      {days.length > 0 ? (
        <div className="stats-grid">
          <div className="panel daily">
            <div className="between">
              <h2>{title}</h2>
              <small>
                {suffix} ·{' '}
                {field === 'other' && partial
                  ? copy(`已计费 ${priced}/${count} 次`, `${priced}/${count} priced`)
                  : copy('按日', 'Daily')}
              </small>
            </div>
            <Chart
              title={title}
              tone={tone}
              unit={suffix}
              precision={precision}
              kind="bars"
              points={points}
              from={-0.5}
              to={days.length - 0.5}
              labels={labels}
              label={(i) => days[i]?.date || ''}
              onPick={(p) => {
                if (days[p.at]?.count) selectDate(days[p.at].date);
              }}
            />
          </div>
          <div className="panel breakdown">
            <div className="between">
              <h2>{copy('每日明细', 'Daily breakdown')}</h2>
              <small>{suffix}</small>
            </div>
            <div className="daily-rows">
              {detailDays
                .slice()
                .reverse()
                .map((d) => (
                  <button
                    type="button"
                    className="day-row"
                    key={d.date}
                    disabled={!d.count}
                    onClick={() => selectDate(d.date)}
                  >
                    <span>{shortDay(d.date, language)}</span>
                    <small>
                      {field === 'other' && d.priced && d.priced < d.count
                        ? copy(`已计 ${d.priced}/${d.count}`, `${d.priced}/${d.count} priced`)
                        : dayjs(d.date)
                            .locale(getLanguageMeta(language).dayjsLocale)
                            .format('ddd')}
                    </small>
                    <b>{valid(d[field]) ? formatted(d[field], precision) : blank}</b>
                    <ChevronRight size={14} />
                  </button>
                ))}
            </div>
          </div>
        </div>
      ) : (
        <Notice text={copy('当前服务器没有提供每日数据', 'Daily breakdown unavailable on this server')} />
      )}
      <div className="analytics-grid">
        <Suspense fallback={<div className="panel skeleton" style={{ minHeight: 220 }} />}>
          {drive ? (
            <TempEfficiencyCard carId={carId} startDate={dates.start} endDate={dates.end} />
          ) : (
            <ChargingMixCard carId={carId} startDate={dates.start} endDate={dates.end} />
          )}
        </Suspense>
        <Suspense fallback={<div className="panel skeleton" style={{ minHeight: 220 }} />}>
          {drive ? (
            <HabitHeatmapCard carId={carId} startDate={dates.start} endDate={dates.end} defaultMode="drive" />
          ) : (
            <DCChargingEnvelopeCard carId={carId} startDate={dates.start} endDate={dates.end} />
          )}
        </Suspense>
      </div>
      <button
        type="button"
        className="panel disclosure between"
        aria-expanded={more}
        onClick={() => showMore(!more)}
      >
        {drive
          ? copy('里程分析、路线和速度分布', 'Mileage, routes and speed distribution')
          : copy('充电日历和地点分布', 'Charging calendar and locations')}
        <ChevronDown size={17} />
      </button>
      {more && (
        <Suspense fallback={<div className="skeleton graph" />}>
          {drive ? (
            <DriveExtras carId={carId} startDate={dates.start} endDate={dates.end} />
          ) : (
            <ChargeExtras stats={charge} dates={dates} onSelectDate={selectDate} />
          )}
        </Suspense>
      )}
    </div>
  );
}
