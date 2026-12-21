import { useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import dayjs from 'dayjs';
import { useSettingsStore } from '@/store/settings';
import { formatted, temperature, useCopy, valid } from '@/dashboard/format';
import type { ChargeStats, DrivePosition, SpeedHistogramItem } from '@/types';
import './metrics.css';

function useMeasure(ref: React.RefObject<HTMLDivElement>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const node = ref.current;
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
  }, [ref]);
  return size;
}

export function ElevationProfileCard({ positions }: { positions: DrivePosition[] }) {
  const copy = useCopy();
  const { unit } = useSettingsStore();
  const imperial = unit === 'imperial';
  const eleUnit = imperial ? 'ft' : 'm';
  const conv = (m: number) => (imperial ? Math.round(m * 3.28084) : Math.round(m));
  const id = 'ele-' + useId().replace(/:/g, '');
  const boxRef = useRef<HTMLDivElement>(null);
  const { width: w, height: h } = useMeasure(boxRef);
  const [active, setActive] = useState<number>();

  const { samples, up, down } = useMemo(() => {
    const validPts = positions.filter((p) => valid(p.elevation));
    if (validPts.length < 2) return { samples: [], up: 0, down: 0 };
    let gain = 0,
      loss = 0;
    for (let i = 1; i < validPts.length; i++) {
      const diff = validPts[i].elevation! - validPts[i - 1].elevation!;
      if (diff > 0) gain += diff;
      else loss += Math.abs(diff);
    }
    const target = Math.min(validPts.length, 120);
    const step = validPts.length / target;
    const list = Array.from({ length: target }, (_, i) => {
      const p = validPts[Math.floor(i * step)];
      return { time: dayjs(p.date).format('HH:mm'), ele: conv(p.elevation!) };
    });
    return { samples: list, up: conv(gain), down: conv(loss) };
  }, [positions, imperial]);

  if (!samples.length) return null;

  const l = 38,
    r = 10,
    t = 12,
    b = h - 22;
  const minVal = Math.min(...samples.map((s) => s.ele));
  const maxVal = Math.max(...samples.map((s) => s.ele));
  const pad = Math.max(8, (maxVal - minVal) * 0.14);
  const minY = Math.floor(minVal - pad);
  const maxY = Math.ceil(maxVal + pad);
  const x = (i: number) => l + (i / Math.max(1, samples.length - 1)) * Math.max(1, w - l - r);
  const y = (v: number) => b - ((v - minY) / Math.max(1, maxY - minY)) * Math.max(1, b - t);

  const line = samples.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s.ele).toFixed(1)}`).join(' ');
  const area = `${line} L${x(samples.length - 1).toFixed(1)} ${b.toFixed(1)} L${x(0).toFixed(1)} ${b.toFixed(1)} Z`;

  function pick(e: PointerEvent<HTMLDivElement>) {
    if (!w || !e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * w) / rect.width;
    setActive(Math.max(0, Math.min(samples.length - 1, Math.round(((px - l) / Math.max(1, w - l - r)) * (samples.length - 1)))));
  }

  const hover = active !== undefined ? samples[active] : undefined;

  return (
    <section className="panel metric-card" aria-label={copy('海拔曲线', 'Elevation profile')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h3>{copy('海拔曲线', 'Elevation profile')}</h3>
        </div>
        <div className="metric-meta">
          <span className="row" style={{ gap: 3, color: 'var(--charge)' }}>
            <ArrowUpRight size={14} />+{up} {eleUnit}
          </span>
          <span className="row" style={{ gap: 3, color: 'var(--time)' }}>
            <ArrowDownRight size={14} />-{down} {eleUnit}
          </span>
        </div>
      </div>
      <div
        ref={boxRef}
        className="viz-box compact"
        data-no-swipe
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setActive(undefined);
        }}
      >
        {w > 0 && h > 0 && (
          <svg viewBox={`0 0 ${w} ${h}`} aria-hidden>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--time)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--time)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((ratio, i) => {
              const v = Math.round(minY + (maxY - minY) * ratio);
              return (
                <g key={i}>
                  <line x1={l} x2={w - r} y1={y(v)} y2={y(v)} className="viz-grid" />
                  <text x={l - 6} y={y(v) + 3.5} textAnchor="end" className="viz-axis">
                    {v}
                  </text>
                </g>
              );
            })}
            <path d={area} fill={`url(#${id})`} />
            <path d={line} fill="none" stroke="var(--time)" strokeWidth={2} strokeLinejoin="round" />
            <text x={l} y={h - 4} className="viz-axis">
              {samples[0].time}
            </text>
            <text x={w - r} y={h - 4} textAnchor="end" className="viz-axis">
              {samples[samples.length - 1].time}
            </text>
            {hover && (
              <g>
                <line x1={x(active!)} x2={x(active!)} y1={t} y2={b} stroke="var(--stroke)" />
                <circle cx={x(active!)} cy={y(hover.ele)} r={4} fill="var(--time)" stroke="var(--card)" strokeWidth={1.8} />
              </g>
            )}
          </svg>
        )}
        {hover && (
          <div
            className="viz-tip"
            style={{
              left: Math.min(Math.max(4, w - 130), Math.max(4, x(active!) + (x(active!) > w / 2 ? -124 : 10))),
              top: 6,
            }}
          >
            <b>
              {hover.ele} {eleUnit}
            </b>
            <span>{hover.time}</span>
          </div>
        )}
      </div>
    </section>
  );
}

export function DriveTempCard({ positions }: { positions: DrivePosition[] }) {
  const copy = useCopy();
  const { unit } = useSettingsStore();
  const tempUnit = unit === 'imperial' ? '°F' : '°C';
  const boxRef = useRef<HTMLDivElement>(null);
  const { width: w, height: h } = useMeasure(boxRef);
  const [active, setActive] = useState<number>();

  const samples = useMemo(() => {
    const validPts = positions.filter((p) => valid(p.outsideTemp) || valid(p.insideTemp));
    if (validPts.length < 2) return [];
    const target = Math.min(validPts.length, 90);
    const step = validPts.length / target;
    return Array.from({ length: target }, (_, i) => {
      const p = validPts[Math.floor(i * step)];
      return {
        time: dayjs(p.date).format('HH:mm'),
        out: valid(p.outsideTemp) ? (unit === 'imperial' ? (p.outsideTemp! * 9) / 5 + 32 : p.outsideTemp!) : null,
        inn: valid(p.insideTemp) ? (unit === 'imperial' ? (p.insideTemp! * 9) / 5 + 32 : p.insideTemp!) : null,
      };
    });
  }, [positions, unit]);

  if (!samples.length) return null;

  const vals = samples.flatMap((s) => [s.out, s.inn].filter((v): v is number => valid(v)));
  const minY = Math.floor(Math.min(...vals) - 2);
  const maxY = Math.ceil(Math.max(...vals) + 2);
  const l = 38,
    r = 10,
    t = 12,
    b = h - 22;
  const x = (i: number) => l + (i / Math.max(1, samples.length - 1)) * Math.max(1, w - l - r);
  const y = (v: number) => b - ((v - minY) / Math.max(1, maxY - minY)) * Math.max(1, b - t);

  const buildPath = (pickVal: (s: (typeof samples)[number]) => number | null) =>
    samples
      .map((s, i) => {
        const v = pickVal(s);
        return valid(v) ? `${x(i).toFixed(1)} ${y(v).toFixed(1)}` : null;
      })
      .filter(Boolean)
      .map((pt, i) => `${i ? 'L' : 'M'}${pt}`)
      .join(' ');

  const outPath = buildPath((s) => s.out);
  const inPath = buildPath((s) => s.inn);

  function pick(e: PointerEvent<HTMLDivElement>) {
    if (!w || !e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * w) / rect.width;
    setActive(Math.max(0, Math.min(samples.length - 1, Math.round(((px - l) / Math.max(1, w - l - r)) * (samples.length - 1)))));
  }

  const hover = active !== undefined ? samples[active] : undefined;

  return (
    <section className="panel metric-card" aria-label={copy('车内外温度', 'Temperatures')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h3>{copy('车内外温度', 'Cabin & outside temperature')}</h3>
        </div>
        <div className="cat-legend">
          <span className="cat-legend-item">
            <i className="cat-dot" style={{ background: 'var(--time)' }} />
            {copy('车内', 'Cabin')}
          </span>
          <span className="cat-legend-item">
            <i className="cat-dot" style={{ background: 'var(--drive)' }} />
            {copy('车外', 'Outside')}
          </span>
        </div>
      </div>
      <div
        ref={boxRef}
        className="viz-box compact"
        data-no-swipe
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setActive(undefined);
        }}
      >
        {w > 0 && h > 0 && (
          <svg viewBox={`0 0 ${w} ${h}`} aria-hidden>
            {[0, 0.5, 1].map((ratio, i) => {
              const v = Math.round(minY + (maxY - minY) * ratio);
              return (
                <g key={i}>
                  <line x1={l} x2={w - r} y1={y(v)} y2={y(v)} className="viz-grid" />
                  <text x={l - 6} y={y(v) + 3.5} textAnchor="end" className="viz-axis">
                    {v}°
                  </text>
                </g>
              );
            })}
            {outPath && <path d={outPath} fill="none" stroke="var(--drive)" strokeWidth={1.9} />}
            {inPath && <path d={inPath} fill="none" stroke="var(--time)" strokeWidth={1.9} />}
            <text x={l} y={h - 4} className="viz-axis">
              {samples[0].time}
            </text>
            <text x={w - r} y={h - 4} textAnchor="end" className="viz-axis">
              {samples[samples.length - 1].time}
            </text>
            {hover && <line x1={x(active!)} x2={x(active!)} y1={t} y2={b} stroke="var(--stroke)" />}
          </svg>
        )}
        {hover && (
          <div
            className="viz-tip"
            style={{
              left: Math.min(Math.max(4, w - 160), Math.max(4, x(active!) + (x(active!) > w / 2 ? -154 : 10))),
              top: 6,
            }}
          >
            <b>
              {valid(hover.inn) ? `${formatted(hover.inn, 1)}${tempUnit}` : '—'} /{' '}
              {valid(hover.out) ? `${formatted(hover.out, 1)}${tempUnit}` : '—'}
            </b>
            <span>
              {hover.time} · {copy('车内 / 车外', 'Cabin / Outside')}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

const fmtSec = (seconds: number) => {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m}m`;
  const hr = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${hr}h ${rem}m` : `${hr}h`;
};

export function SpeedHistogramCard({ data, title }: { data: SpeedHistogramItem[]; title?: string }) {
  const copy = useCopy();
  const { unit } = useSettingsStore();
  const imperial = unit === 'imperial';
  const spdUnit = imperial ? 'mph' : 'km/h';
  const id = 'spd-' + useId().replace(/:/g, '');
  const boxRef = useRef<HTMLDivElement>(null);
  const { width: w, height: h } = useMeasure(boxRef);
  const [active, setActive] = useState<number>();

  if (!data.length) return null;

  const maxPct = Math.max(10, Math.ceil(Math.max(...data.map((d) => d.elapsed)) / 5) * 5);
  const l = 34,
    r = 10,
    t = 12,
    b = h - 24;
  const plotW = Math.max(1, w - l - r);
  const step = plotW / data.length;
  const barW = Math.min(28, Math.max(4, step * 0.6));
  const x = (i: number) => l + step * (i + 0.5);
  const y = (v: number) => b - (v / maxPct) * Math.max(1, b - t);

  function pick(e: PointerEvent<HTMLDivElement>) {
    if (!w || !e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * w) / rect.width;
    setActive(Math.max(0, Math.min(data.length - 1, Math.floor((px - l) / Math.max(1, step)))));
  }

  const hover = active !== undefined ? data[active] : undefined;

  return (
    <section className="panel metric-card" aria-label={title || copy('速度分布', 'Speed distribution')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h3>{title || copy('速度分布', 'Speed distribution')}</h3>
          <small>{copy('各速度区间行驶时长占比', 'Driving time distribution by speed')}</small>
        </div>
        <span className="tag idle">{spdUnit}</span>
      </div>
      <div
        ref={boxRef}
        className="viz-box"
        data-no-swipe
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setActive(undefined);
        }}
      >
        {w > 0 && h > 0 && (
          <svg viewBox={`0 0 ${w} ${h}`} aria-hidden>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--drive)" stopOpacity="1" />
                <stop offset="100%" stopColor="var(--drive)" stopOpacity="0.62" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((ratio, i) => {
              const v = Math.round(maxPct * ratio);
              return (
                <g key={i}>
                  <line x1={l} x2={w - r} y1={y(v)} y2={y(v)} className="viz-grid" />
                  <text x={l - 6} y={y(v) + 3.5} textAnchor="end" className="viz-axis">
                    {v}%
                  </text>
                </g>
              );
            })}
            {data.map((d, i) => {
              const top = y(d.elapsed);
              const bh = Math.max(2, b - top);
              const rad = Math.min(5, barW / 2.2, bh);
              const bx = x(i) - barW / 2;
              const spdLabel = imperial ? Math.round(d.speed * 0.621371) : d.speed;
              const showTick = data.length <= 8 || i % Math.ceil(data.length / 6) === 0 || i === data.length - 1;
              return (
                <g key={d.speed}>
                  <rect
                    x={bx}
                    y={top}
                    width={barW}
                    height={bh}
                    rx={rad}
                    fill={`url(#${id})`}
                    opacity={active === undefined ? 0.55 + (d.elapsed / maxPct) * 0.45 : active === i ? 1 : 0.35}
                  />
                  {showTick && (
                    <text x={x(i)} y={h - 5} textAnchor="middle" className="viz-axis">
                      {spdLabel}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
        {hover && (
          <div
            className="viz-tip"
            style={{
              left: Math.min(Math.max(4, w - 150), Math.max(4, x(active!) + (x(active!) > w / 2 ? -145 : 10))),
              top: 6,
            }}
          >
            <b>
              {imperial ? Math.round(hover.speed * 0.621371) : hover.speed} {spdUnit}
            </b>
            <span>
              {formatted(hover.elapsed, 1)}% · {fmtSec(hover.timeSeconds)}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

export function ChargeCurveAnalysisCard({ stats }: { stats: ChargeStats }) {
  const copy = useCopy();
  const { unit } = useSettingsStore();
  const id = 'chg-an-' + useId().replace(/:/g, '');
  const boxRef = useRef<HTMLDivElement>(null);
  const { width: w, height: h } = useMeasure(boxRef);
  const [active, setActive] = useState<number>();

  const pts = stats?.dataPoints || [];
  if (pts.length < 2) return null;

  const maxV = Math.max(250, Math.ceil(Math.max(...pts.map((p) => p.chargerVoltage)) / 50) * 50);
  const maxA = Math.max(32, Math.ceil(Math.max(...pts.map((p) => p.chargerCurrent)) / 10) * 10);
  const peakPower = Math.max(...pts.map((p) => p.chargerPower));
  const avgTemp = pts.filter((p) => valid(p.outsideTemp)).reduce((s, p, _, a) => s + p.outsideTemp! / a.length, 0);
  const hasTemp = pts.some((p) => valid(p.outsideTemp));

  const l = 36,
    r = 34,
    t = 12,
    b = h - 22;
  const x = (i: number) => l + (i / Math.max(1, pts.length - 1)) * Math.max(1, w - l - r);
  const yV = (v: number) => b - (v / maxV) * Math.max(1, b - t);
  const yA = (a: number) => b - (a / maxA) * Math.max(1, b - t);

  const vPath = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${yV(p.chargerVoltage).toFixed(1)}`).join(' ');
  const aPath = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${yA(p.chargerCurrent).toFixed(1)}`).join(' ');

  function pick(e: PointerEvent<HTMLDivElement>) {
    if (!w || !e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * w) / rect.width;
    setActive(Math.max(0, Math.min(pts.length - 1, Math.round(((px - l) / Math.max(1, w - l - r)) * (pts.length - 1)))));
  }

  const hover = active !== undefined ? pts[active] : undefined;

  return (
    <section className="panel metric-card charge-electrical-card" aria-label={copy('电压与电流曲线', 'Voltage and current')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h3>{copy('电压与电流曲线', 'Voltage & current')}</h3>
          <small>
            {copy('峰值功率', 'Peak')} {peakPower} kW
            {hasTemp ? ` · ${copy('环境均温', 'Avg temp')} ${temperature(avgTemp, unit)}${unit === 'imperial' ? '°F' : '°C'}` : ''}
          </small>
        </div>
        <div className="cat-legend">
          <span className="cat-legend-item">
            <i className="cat-dot" style={{ background: 'var(--charge)' }} />
            V
          </span>
          <span className="cat-legend-item">
            <i className="cat-dot" style={{ background: 'var(--drive)' }} />
            A
          </span>
        </div>
      </div>
      <div
        ref={boxRef}
        className="viz-box compact"
        data-no-swipe
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setActive(undefined);
        }}
      >
        {w > 0 && h > 0 && (
          <svg viewBox={`0 0 ${w} ${h}`} aria-hidden>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--charge)" stopOpacity="0.16" />
                <stop offset="100%" stopColor="var(--charge)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((ratio, i) => (
              <g key={i}>
                <line x1={l} x2={w - r} y1={b - ratio * (b - t)} y2={b - ratio * (b - t)} className="viz-grid" />
                <text x={l - 5} y={b - ratio * (b - t) + 3.5} textAnchor="end" className="viz-axis">
                  {Math.round(maxV * ratio)}
                </text>
                <text x={w - r + 5} y={b - ratio * (b - t) + 3.5} textAnchor="start" className="viz-axis">
                  {Math.round(maxA * ratio)}
                </text>
              </g>
            ))}
            <path d={`${vPath} L${x(pts.length - 1)} ${b} L${x(0)} ${b} Z`} fill={`url(#${id})`} />
            <path d={vPath} fill="none" stroke="var(--charge)" strokeWidth={1.9} />
            <path d={aPath} fill="none" stroke="var(--drive)" strokeWidth={1.8} />
            <text x={l} y={h - 4} className="viz-axis">
              {dayjs(pts[0].date).format('HH:mm')}
            </text>
            <text x={w - r} y={h - 4} textAnchor="end" className="viz-axis">
              {dayjs(pts[pts.length - 1].date).format('HH:mm')}
            </text>
            {hover && <line x1={x(active!)} x2={x(active!)} y1={t} y2={b} stroke="var(--stroke)" />}
          </svg>
        )}
        {hover && (
          <div
            className="viz-tip"
            style={{
              left: Math.min(Math.max(4, w - 164), Math.max(4, x(active!) + (x(active!) > w / 2 ? -158 : 10))),
              top: 6,
            }}
          >
            <b>
              {hover.chargerVoltage} V · {hover.chargerCurrent} A
            </b>
            <span>
              {dayjs(hover.date).format('HH:mm')} · {hover.chargerPower} kW · {hover.batteryLevel}%
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
