import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { statsApi } from '@/services/api';
import { useResource } from '@/dashboard/useResource';
import { blank, formatted, useCopy, valid } from '@/dashboard/format';
import './metrics.css';

interface Props {
  carId: number;
  days?: number;
}

const STATE_META: Record<string, { zh: string; en: string; color: string }> = {
  asleep: { zh: '休眠', en: 'Asleep', color: 'var(--raised)' },
  driving: { zh: '行驶', en: 'Driving', color: 'var(--drive)' },
  charging: { zh: '充电', en: 'Charging', color: 'var(--charge)' },
  online: { zh: '哨兵/在线', en: 'Sentry / Awake', color: 'var(--time)' },
  offline: { zh: '离线', en: 'Offline', color: 'var(--line)' },
};

export function SleepHealthCard({ carId, days = 30 }: Props) {
  const copy = useCopy();
  const [hoveredState, setHoveredState] = useState<string>();
  const [hoveredDay, setHoveredDay] = useState<number>();

  const res = useResource(`sleep-health:${carId}:${days}`, (signal) =>
    statsApi.getSleepHealth(carId, days, signal)
  );
  const data = res.data;

  const breakdown = useMemo(() => (data?.breakdown || []).filter((b) => b.percent > 0), [data]);
  const daily = data?.daily || [];
  const activeDay = hoveredDay !== undefined ? daily[hoveredDay] : undefined;

  const statusText = (s: string) => {
    if (s === 'drain') return copy('哨兵/显著掉电', 'Elevated drain');
    if (s === 'awake') return copy('轻度唤醒', 'Light wake');
    if (s === 'healthy') return copy('正常休眠', 'Healthy sleep');
    return copy('无记录', 'No data');
  };

  return (
    <section className="panel metric-card sleep-health-card" aria-label={copy('休眠健康与哨兵掉电', 'Sleep health and vampire drain')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h2>{copy('休眠健康与停放掉电', 'Sleep health & vampire drain')}</h2>
          <small>{copy(`近 ${days} 天状态占比与每日静置损耗`, `Last ${days} days state mix & daily idle drain`)}</small>
        </div>
        {data && (
          <span className={`tag ${data.awakeDays > 5 ? 'attention' : 'idle'}`}>
            {copy(`异常 ${data.awakeDays} 天`, `${data.awakeDays} alert d`)}
          </span>
        )}
      </div>

      {res.pending && !data ? (
        <div className="skeleton" style={{ height: 200 }} />
      ) : !data || (!breakdown.length && !daily.length) ? (
        <div className="notice">{copy('暂无状态与休眠记录', 'No state or sleep history yet')}</div>
      ) : (
        <>
          <div className="metric-kpi-row">
            <div className="metric-kpi">
              {valid(data.sleepPercent) ? formatted(data.sleepPercent, 1) : blank}
              <span className="unit">% {copy('休眠', 'asleep')}</span>
            </div>
            <div className="metric-meta">
              <span>
                {copy('日均静置', 'Avg drain')} <b>-{formatted(data.avgDailyDrainSoc, 2)}%</b>
              </span>
              <span>
                {copy('累计损耗', 'Total')} <b>{formatted(data.totalVampireKwh, 1)} kWh</b>
              </span>
            </div>
          </div>

          {breakdown.length > 0 && (
            <>
              <div className="cat-bar" role="group" aria-label={copy('车辆状态占比条', 'Vehicle states breakdown')}>
                {breakdown.map((b) => {
                  const meta = STATE_META[b.state] || STATE_META.offline;
                  const dimmed = hoveredState && hoveredState !== b.state;
                  return (
                    <button
                      key={b.state}
                      type="button"
                      aria-label={`${copy(meta.zh, meta.en)} ${b.percent}%`}
                      style={{
                        width: `${Math.max(1.2, b.percent)}%`,
                        background: meta.color,
                        opacity: dimmed ? 0.35 : 1,
                      }}
                      onMouseEnter={() => setHoveredState(b.state)}
                      onMouseLeave={() => setHoveredState(undefined)}
                      onFocus={() => setHoveredState(b.state)}
                      onBlur={() => setHoveredState(undefined)}
                    />
                  );
                })}
              </div>
              <div className="cat-legend">
                {breakdown.map((b) => {
                  const meta = STATE_META[b.state] || STATE_META.offline;
                  return (
                    <span
                      key={b.state}
                      className="cat-legend-item"
                      style={{ opacity: hoveredState && hoveredState !== b.state ? 0.45 : 1 }}
                    >
                      <i className="cat-dot" style={{ background: meta.color }} />
                      {copy(meta.zh, meta.en)} <b>{formatted(b.percent, 1)}%</b>
                    </span>
                  );
                })}
              </div>
            </>
          )}

          {daily.length > 0 && (
            <>
              <div className="tracker-head">
                <span>{copy(`近 ${daily.length} 天静置追踪`, `Last ${daily.length} days tracker`)}</span>
                <b>
                  {activeDay
                    ? `${dayjs(activeDay.date).format('M/D')} · ${statusText(activeDay.status)}${
                        activeDay.status !== 'nodata' ? ` (-${formatted(activeDay.drainSoc, 1)}%)` : ''
                      }`
                    : copy('悬停查看单日掉电', 'Hover day for drain')}
                </b>
              </div>
              <div
                className="tracker-strip"
                style={{ gridTemplateColumns: `repeat(${daily.length}, minmax(0, 1fr))` }}
                role="group"
                aria-label={copy('每日休眠健康格子', 'Daily sleep tracker')}
              >
                {daily.map((d, i) => (
                  <button
                    key={d.date}
                    type="button"
                    className="tracker-cell"
                    data-status={d.status}
                    data-active={hoveredDay === i || undefined}
                    aria-label={`${d.date} ${statusText(d.status)} -${formatted(d.drainSoc, 1)}%`}
                    onMouseEnter={() => setHoveredDay(i)}
                    onMouseLeave={() => setHoveredDay(undefined)}
                    onFocus={() => setHoveredDay(i)}
                    onBlur={() => setHoveredDay(undefined)}
                    onClick={() => setHoveredDay(hoveredDay === i ? undefined : i)}
                  />
                ))}
              </div>
            </>
          )}

          {data.drainEvents.length > 0 && (
            <div className="drain-list">
              {data.drainEvents.slice(0, 3).map((ev, i) => (
                <div key={ev.startDate + i} className="drain-item">
                  <span className="drain-item-place" title={ev.location || undefined}>
                    {dayjs(ev.startDate).format('M/D')} · {ev.location || copy('停放掉电', 'Parked drain')}
                  </span>
                  <span className="drain-item-val">
                    -{ev.socLost}%
                    <small>
                      {formatted(ev.durationHours, 1)}h · {formatted(ev.drainPerHour, 2)}%/h
                    </small>
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
