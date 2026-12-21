import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import dayjs from 'dayjs';
import { statsApi } from '@/services/api';
import { useSettingsStore } from '@/store/settings';
import { useResource } from '@/dashboard/useResource';
import { blank, distance, formatted, lengthUnit, useCopy, valid } from '@/dashboard/format';
import { Segment } from '@/dashboard/UI';
import './metrics.css';

interface Props {
  carId: number;
}

export function BatteryHealthCard({ carId }: Props) {
  const copy = useCopy();
  const { unit } = useSettingsStore();
  const kmUnit = lengthUnit(unit);
  const id = 'bat-' + useId().replace(/:/g, '');
  const boxRef = useRef<HTMLDivElement>(null);
  const [{ width: w, height: h }, setSize] = useState({ width: 0, height: 0 });
  const [axis, setAxis] = useState<'odo' | 'time'>('odo');
  const [active, setActive] = useState<number>();

  const res = useResource(`battery:${carId}`, (signal) => statsApi.getBattery(carId, signal));
  const data = res.data;

  const points = useMemo(() => {
    const raw = (data?.degradationHistory || [])
      .filter((p) => valid(p.estimatedCapacity) && p.estimatedCapacity > 0)
      .map((p) => ({
        date: p.date,
        ts: Date.parse(p.date),
        odo: valid(p.odometer) ? distance(p.odometer!, unit) : undefined,
        cap: p.estimatedCapacity,
        fullRange: valid(p.fullRangeKm)
          ? distance(p.fullRangeKm!, unit)
          : p.batteryLevel > 0
            ? distance((p.idealRangeKm * 100) / p.batteryLevel, unit)
            : undefined,
      }));
    return raw.sort((a, b) => a.ts - b.ts);
  }, [data, unit]);

  const hasOdo = useMemo(() => points.filter((p) => valid(p.odo)).length >= 2, [points]);
  const mode = hasOdo ? axis : 'time';

  const series = useMemo(() => {
    const filtered = mode === 'odo' ? points.filter((p) => valid(p.odo)) : points;
    return filtered.map((p) => ({ ...p, xVal: mode === 'odo' ? p.odo! : p.ts }));
  }, [points, mode]);

  const ready = series.length > 0;
  useLayoutEffect(() => {
    const node = boxRef.current;
    if (!node) return;
    const measure = () =>
      setSize((cur) =>
        cur.width === node.clientWidth && cur.height === node.clientHeight
          ? cur
          : { width: node.clientWidth, height: node.clientHeight }
      );
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, [ready]);

  // Simple linear regression trend line + residual std band
  const regression = useMemo(() => {
    if (series.length < 2) return null;
    const n = series.length;
    const meanX = series.reduce((s, p) => s + p.xVal, 0) / n;
    const meanY = series.reduce((s, p) => s + p.cap, 0) / n;
    let num = 0,
      den = 0;
    for (const p of series) {
      const dx = p.xVal - meanX;
      num += dx * (p.cap - meanY);
      den += dx * dx;
    }
    const slope = den > 0 ? num / den : 0;
    const intercept = meanY - slope * meanX;
    const trend = series.map((p) => slope * p.xVal + intercept);
    const variance =
      series.reduce((s, p, i) => s + (p.cap - trend[i]) ** 2, 0) / Math.max(1, n - 1);
    const std = Math.max(0.35, Math.min(2.5, Math.sqrt(variance) * 1.15));
    return { trend, std };
  }, [series]);

  const health = useMemo(() => {
    if (!data) return null;
    if (valid(data.healthPercent) && data.healthPercent! > 0) return Math.min(100, data.healthPercent!);
    if (data.originalCapacity > 0 && data.currentCapacity > 0) {
      return Math.min(100, Math.max(0, (data.currentCapacity / data.originalCapacity) * 100));
    }
    return null;
  }, [data]);

  const currentRange =
    valid(data?.currentFullRangeKm) && data!.currentFullRangeKm! > 0
      ? distance(data!.currentFullRangeKm!, unit)
      : series[series.length - 1]?.fullRange;

  const compact = w < 340;
  const l = compact ? 32 : 38,
    r = 12,
    t = 12,
    b = h - 24;
  const plotW = Math.max(1, w - l - r);
  const plotH = Math.max(1, b - t);

  const bounds = useMemo(() => {
    if (!series.length) return { minX: 0, maxX: 1, minY: 50, maxY: 70 };
    const xs = series.map((p) => p.xVal);
    const ys = series.map((p) => p.cap);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const padX = Math.max(1, (maxX - minX) * 0.04);
    const minCap = Math.min(...ys) - (regression?.std ?? 1);
    const maxCap = Math.max(...ys) + (regression?.std ?? 1);
    const minY = Math.floor((minCap - 0.8) * 2) / 2;
    const maxY = Math.ceil((maxCap + 0.8) * 2) / 2;
    return {
      minX: minX - padX,
      maxX: maxX + padX,
      minY,
      maxY: Math.max(minY + 3, maxY),
    };
  }, [series, regression]);

  const x = (v: number) => l + ((v - bounds.minX) / Math.max(1, bounds.maxX - bounds.minX)) * plotW;
  const y = (v: number) => b - ((v - bounds.minY) / Math.max(0.1, bounds.maxY - bounds.minY)) * plotH;

  function pickAt(e: PointerEvent<HTMLDivElement>) {
    if (!series.length || !w || !e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * w) / rect.width;
    let best = 0,
      bestDist = Infinity;
    series.forEach((p, i) => {
      const d = Math.abs(x(p.xVal) - px);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    setActive(best);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (!series.length) return;
    const i = active ?? series.length - 1;
    if (e.key === 'ArrowLeft') setActive(Math.max(0, i - 1));
    else if (e.key === 'ArrowRight') setActive(Math.min(series.length - 1, i + 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(series.length - 1);
    else if (e.key === 'Escape') setActive(undefined);
    else return;
    e.preventDefault();
  }

  const hover = active !== undefined ? series[active] : undefined;
  const yTicks = [0, 1, 2, 3].map((i) => bounds.minY + ((bounds.maxY - bounds.minY) * i) / 3);
  const xTickIndices =
    series.length <= 1
      ? series.map((_, i) => i)
      : Array.from(new Set([0, Math.floor((series.length - 1) / 2), series.length - 1]));

  return (
    <section className="panel metric-card battery-health-card" aria-label={copy('电池健康', 'Battery health')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h2>{copy('电池健康与衰减', 'Battery health')}</h2>
          <small>{copy('基于高电量充电记录估算可用容量', 'Estimated usable capacity from high-SoC charges')}</small>
        </div>
        {hasOdo && (
          <Segment
            label={copy('电池健康横轴', 'Battery health axis')}
            value={mode}
            onChange={(v) => {
              setActive(undefined);
              setAxis(v);
            }}
            choices={[
              ['odo', copy('里程', 'Odo')],
              ['time', copy('时间', 'Time')],
            ]}
          />
        )}
      </div>

      {res.pending && !data ? (
        <div className="skeleton" style={{ height: 200 }} />
      ) : !series.length ? (
        <div className="notice">{copy('高电量充电样本不足，暂无法估算电池衰减', 'Not enough high-SoC charge samples yet')}</div>
      ) : (
        <>
          <div className="metric-kpi-row">
            <div className="metric-kpi">
              {valid(health) ? formatted(health, 1) : blank}
              <span className="unit">%</span>
            </div>
            <div className="metric-meta">
              <span>
                {copy('可用容量', 'Usable')} <b>{formatted(data?.currentCapacity, 1)}</b> /{' '}
                {formatted(data?.originalCapacity, 1)} kWh
              </span>
              {valid(currentRange) && (
                <span>
                  {copy('估算满电', 'Full range')} <b>{formatted(currentRange, 0)} {kmUnit}</b>
                </span>
              )}
            </div>
          </div>

          {valid(health) && (
            <div className="metric-segments" aria-hidden>
              {Array.from({ length: 25 }, (_, i) => {
                const part = Math.min(100, Math.max(0, (health - i * 4) * 25));
                return (
                  <i
                    key={i}
                    className={part === 100 ? 'full' : part > 0 ? 'part' : ''}
                    style={
                      part > 0 && part < 100 ? ({ '--part': `${part}%` } as React.CSSProperties) : undefined
                    }
                  />
                );
              })}
            </div>
          )}

          <div
            ref={boxRef}
            className="viz-box"
            data-no-swipe
            tabIndex={0}
            role="slider"
            aria-label={copy('电池容量衰减趋势', 'Battery capacity trend')}
            aria-valuemin={0}
            aria-valuemax={Math.max(0, series.length - 1)}
            aria-valuenow={active ?? series.length - 1}
            onPointerDown={pickAt}
            onPointerMove={pickAt}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') setActive(undefined);
            }}
            onBlur={() => setActive(undefined)}
            onKeyDown={onKey}
          >
            {w > 0 && h > 0 && (
              <svg viewBox={`0 0 ${w} ${h}`} aria-hidden>
                <defs>
                  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--charge)" stopOpacity="0.2" />
                    <stop offset="100%" stopColor="var(--charge)" stopOpacity="0.03" />
                  </linearGradient>
                </defs>
                {yTicks.map((val, i) => (
                  <g key={i}>
                    <line x1={l} x2={w - r} y1={y(val)} y2={y(val)} className="viz-grid" />
                    <text x={l - 6} y={y(val) + 3.5} textAnchor="end" className="viz-axis">
                      {formatted(val, 1)}
                    </text>
                  </g>
                ))}
                {xTickIndices.map((idx, i) => {
                  const pt = series[idx];
                  const txt =
                    mode === 'odo'
                      ? pt.odo! >= 1000
                        ? `${formatted(pt.odo! / 1000, 0)}k ${kmUnit}`
                        : `${formatted(pt.odo!, 0)}`
                      : dayjs(pt.date).format('YY/M');
                  return (
                    <text
                      key={idx}
                      x={x(pt.xVal)}
                      y={h - 5}
                      textAnchor={i === 0 ? 'start' : i === xTickIndices.length - 1 ? 'end' : 'middle'}
                      className="viz-axis"
                    >
                      {txt}
                    </text>
                  );
                })}
                {regression && (
                  <>
                    <path
                      d={
                        'M' +
                        series
                          .map((p, i) => `${x(p.xVal).toFixed(1)} ${y(regression.trend[i] + regression.std).toFixed(1)}`)
                          .join(' L') +
                        ' L' +
                        [...series]
                          .reverse()
                          .map((p, revIdx) => {
                            const i = series.length - 1 - revIdx;
                            return `${x(p.xVal).toFixed(1)} ${y(regression.trend[i] - regression.std).toFixed(1)}`;
                          })
                          .join(' L') +
                        ' Z'
                      }
                      fill={`url(#${id})`}
                    />
                    <path
                      d={series
                        .map((p, i) => `${i ? 'L' : 'M'}${x(p.xVal).toFixed(1)} ${y(regression.trend[i]).toFixed(1)}`)
                        .join(' ')}
                      fill="none"
                      stroke="var(--charge)"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                    />
                  </>
                )}
                {hover && (
                  <line
                    x1={x(hover.xVal)}
                    x2={x(hover.xVal)}
                    y1={t}
                    y2={b}
                    stroke="var(--stroke)"
                  />
                )}
                {series.map((p, i) => (
                  <circle
                    key={p.date + i}
                    cx={x(p.xVal)}
                    cy={y(p.cap)}
                    r={active === i ? 5 : 3.2}
                    fill="var(--charge)"
                    fillOpacity={active === undefined || active === i ? 0.92 : 0.42}
                    stroke="var(--card)"
                    strokeWidth={1.6}
                  />
                ))}
              </svg>
            )}
            {hover && (
              <div
                className="viz-tip"
                style={{
                  left: Math.min(Math.max(4, w - 180), Math.max(4, x(hover.xVal) + (x(hover.xVal) > w / 2 ? -174 : 10))),
                  top: Math.max(4, Math.min(h - 68, y(hover.cap) - 34)),
                }}
              >
                <b>
                  {formatted(hover.cap, 1)} kWh
                  {valid(hover.fullRange) ? ` · ${formatted(hover.fullRange, 0)} ${kmUnit}` : ''}
                </b>
                <span>
                  {hover.date}
                  {valid(hover.odo) ? ` · ${formatted(hover.odo, 0)} ${kmUnit}` : ''}
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
