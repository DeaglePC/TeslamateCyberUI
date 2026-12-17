import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { CalendarDays } from 'lucide-react';
import { statsApi } from '@/services/api';
import { useSettingsStore } from '@/store/settings';
import { ActivityTimeline } from './ActivityTimeline';
import { Chart } from '@/dashboard/Chart';
import { distance, formatted, lengthUnit, useCopy, valid } from '@/dashboard/format';
import { useResource } from '@/dashboard/useResource';
import { useVehicle } from '@/dashboard/VehicleData';
import { Notice, Segment } from '@/dashboard/UI';
import { datesFor, useDateLabels, type Dates } from '@/dashboard/dateRange';
import DateSheet from '@/dashboard/DateSheet';

const hour = 3600000;
const duration: Record<string, number> = { last24h: 24, week: 168, month: 720, quarter: 2160, year: 8760 };
export function SocHistoryChart({ carId }: { carId: number }) {
  const copy = useCopy(),
    dateLabels = useDateLabels();
  const { revision } = useVehicle();
  const unit = useSettingsStore((s) => s.unit);
  const [period, select] = useState<Dates>(() => datesFor('week'));
  const [open, setOpen] = useState(false);
  const key = 'soc:' + [carId, period.preset, period.start, period.end, revision].join('/');
  const range = useResource(
    key,
    async (signal) => {
      const now = Date.now(),
        custom = period.preset === 'custom',
        today = period.preset === 'today';
      const hours = duration[period.preset] || period.hours || 24;
      const from = today
        ? dayjs().startOf('day').valueOf()
        : custom
          ? dayjs(period.start).startOf('day').valueOf()
          : period.preset === 'week'
            ? dayjs().subtract(6, 'day').startOf('day').valueOf()
            : now - hours * hour;
      const to = custom ? dayjs(period.end).endOf('day').valueOf() : now;
      const query = [carId, hours, new Date(from).toISOString(), new Date(to).toISOString(), signal] as const;
      const [readings, states] = await Promise.all([
        statsApi.getSocHistory(...query),
        statsApi.getStatesTimeline(...query).catch(() => null),
      ]);
      return { readings, states, from, to };
    },
    180000
  );
  const readings = range.data?.readings;
  const points = useMemo(
    () =>
      readings?.map((row) => ({
        at: Date.parse(row.date),
        value: valid(row.soc) && row.soc >= 0 && row.soc <= 100 ? row.soc : null,
        extra: valid(row.rangeKm)
          ? formatted(distance(row.rangeKm, unit)) + ' ' + lengthUnit(unit)
          : undefined,
      })) ?? [],
    [readings, unit]
  );
  const { from = 0, to = 0, states = [] } = range.data || {};
  const daily = to - from <= hour * 24;
  const labelCount = daily
    ? 5
    : period.preset === 'week'
      ? 7
      : Math.min(7, Math.ceil((to - from) / hour / 24));
  const labels: [number, string][] = Array.from({ length: labelCount }, (_, i) => {
    const v =
      period.preset === 'week' && i < labelCount - 1
        ? dayjs(from).add(i, 'day').valueOf()
        : from + ((to - from) * i) / Math.max(1, labelCount - 1);
    return [v, dayjs(v).format(daily ? 'HH:mm' : 'M/D')];
  });
  const title = copy('电量与活动', 'Battery & activity');
  const custom = period.preset !== 'last24h' && period.preset !== 'week';
  return (
    <section className="panel timeline">
      <div className="between section-heading">
        <h2>{title}</h2>
        <div className="row">
          <Segment
            label={copy('电量历史时段', 'History range')}
            choices={[
              ['last24h', copy('24 小时', '24h')],
              ['week', copy('7 天', '7d')],
            ]}
            value={period.preset}
            onChange={(n) => select(datesFor(n))}
          />
          <button
            className={`icon-btn ${custom ? 'selected' : ''}`}
            aria-label={copy('其他日期', 'Other dates')}
            onClick={() => setOpen(true)}
          >
            <CalendarDays size={17} />
          </button>
        </div>
      </div>
      {custom && (
        <button className="range-caption" onClick={() => setOpen(true)}>
          {period.preset === 'custom'
            ? period.start + ' – ' + period.end
            : dateLabels[period.preset].replace('N', String(period.hours))}
        </button>
      )}
      {!range.data ? (
        range.error ? (
          <Notice text={copy('电量记录加载失败', 'History unavailable')} retry={range.refresh} />
        ) : (
          <div className="graph skeleton" />
        )
      ) : (
        <>
          <Chart
            kind="history"
            title={title}
            unit="%"
            tone="energy"
            points={points}
            states={states ?? undefined}
            from={from}
            to={to}
            labels={labels}
            label={(stamp) => dayjs(stamp).format('M/D HH:mm')}
          />
          {range.error || !states ? (
            <Notice text={copy('历史数据更新不完整', 'Incomplete history')} retry={range.refresh} />
          ) : null}
          <ActivityTimeline data={states ?? []} from={from} to={to} />
        </>
      )}
      {open && <DateSheet history value={period} onChange={select} close={() => setOpen(false)} />}
    </section>
  );
}
