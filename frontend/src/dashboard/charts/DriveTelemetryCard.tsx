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
import { useSettingsStore } from '@/store/settings';
import { distance, formatted, useCopy } from '@/dashboard/format';
import type { DrivePosition } from '@/types';
import './metrics.css';

interface Props {
  positions: DrivePosition[];
  onSample?: (index?: number) => void;
}

export function DriveTelemetryCard({ positions, onSample }: Props) {
  const copy = useCopy();
  const { unit } = useSettingsStore();
  const speedUnit = unit === 'imperial' ? 'mph' : 'km/h';
  const id = 'tel-' + useId().replace(/:/g, '');
  const boxRef = useRef<HTMLDivElement>(null);
  const [{ width: w, height: h }, setSize] = useState({ width: 0, height: 0 });
  const [active, setActive] = useState<number>();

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
  }, []);

  const samples = useMemo(() => {
    if (!positions.length) return [];
    const target = Math.min(positions.length, 160);
    const step = positions.length / target;
    const out: {
      rawIdx: number;
      ts: number;
      time: string;
      speed: number;
      power: number;
    }[] = [];
    for (let i = 0; i < target; i++) {
      const start = Math.floor(i * step);
      const end = Math.min(Math.floor((i + 1) * step), positions.length);
      let maxSpd = positions[start].speed;
      let maxAbsPow = positions[start].power;
      for (let j = start + 1; j < end; j++) {
        if (positions[j].speed > maxSpd) maxSpd = positions[j].speed;
        if (Math.abs(positions[j].power) > Math.abs(maxAbsPow)) maxAbsPow = positions[j].power;
      }
      const p = positions[start];
      out.push({
        rawIdx: start,
        ts: Date.parse(p.date),
        time: dayjs(p.date).format('HH:mm'),
        speed: unit === 'imperial' ? distance(maxSpd, unit) : maxSpd,
        power: maxAbsPow,
      });
    }
    return out;
  }, [positions, unit]);

  const stats = useMemo(() => {
    let maxSpeed = 0,
      maxAccel = 0,
      maxRegen = 0,
      posEnergy = 0,
      negEnergy = 0;
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      const spd = unit === 'imperial' ? distance(p.speed, unit) : p.speed;
      if (spd > maxSpeed) maxSpeed = spd;
      if (p.power > maxAccel) maxAccel = p.power;
      if (p.power < maxRegen) maxRegen = p.power;
      if (i > 0) {
        const dt = Math.max(0, Math.min(60, (Date.parse(p.date) - Date.parse(positions[i - 1].date)) / 1000));
        if (p.power > 0) posEnergy += p.power * dt;
        else if (p.power < 0) negEnergy += Math.abs(p.power) * dt;
      }
    }
    const regenRatio = posEnergy > 0 ? Math.min(99, (negEnergy / posEnergy) * 100) : 0;
    return { maxSpeed, maxAccel, maxRegen: Math.abs(maxRegen), regenRatio };
  }, [positions, unit]);

  if (!samples.length) return null;

  const compact = w < 350;
  const l = compact ? 32 : 40,
    r = 10,
    topPad = 16,
    botPad = 22,
    gapH = 26;
  const plotW = Math.max(1, w - l - r);
  const availH = Math.max(80, h - topPad - botPad - gapH);
  const speedTop = topPad;
  const speedBot = speedTop + availH * 0.44;
  const powerTop = speedBot + gapH;
  const powerBot = h - botPad;

  const maxSpdAxis = Math.max(40, Math.ceil((stats.maxSpeed * 1.1) / 20) * 20);
  const maxPosPow = Math.max(30, Math.ceil((stats.maxAccel * 1.1) / 20) * 20);
  const maxNegPow = Math.max(20, Math.ceil((stats.maxRegen * 1.15) / 10) * 10);

  const x = (i: number) => l + (i / Math.max(1, samples.length - 1)) * plotW;
  const ySpd = (v: number) => speedBot - (Math.min(maxSpdAxis, Math.max(0, v)) / maxSpdAxis) * (speedBot - speedTop);
  const yPow = (v: number) =>
    powerBot - ((Math.min(maxPosPow, Math.max(-maxNegPow, v)) + maxNegPow) / (maxPosPow + maxNegPow)) * (powerBot - powerTop);
  const yZero = yPow(0);

  const speedLine = samples.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${ySpd(s.speed).toFixed(1)}`).join(' ');
  const speedArea = `${speedLine} L${x(samples.length - 1).toFixed(1)} ${speedBot.toFixed(1)} L${x(0).toFixed(1)} ${speedBot.toFixed(1)} Z`;

  const powerLine = samples.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${yPow(s.power).toFixed(1)}`).join(' ');
  const powerArea = `${powerLine} L${x(samples.length - 1).toFixed(1)} ${yZero.toFixed(1)} L${x(0).toFixed(1)} ${yZero.toFixed(1)} Z`;

  function show(idx?: number) {
    setActive(idx);
    onSample?.(idx === undefined ? undefined : samples[idx]?.rawIdx);
  }

  function pickAt(e: PointerEvent<HTMLDivElement>) {
    if (!w || !e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * w) / rect.width;
    const idx = Math.max(0, Math.min(samples.length - 1, Math.round(((px - l) / plotW) * (samples.length - 1))));
    show(idx);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = active ?? 0;
    if (e.key === 'ArrowLeft') show(Math.max(0, i - 1));
    else if (e.key === 'ArrowRight') show(Math.min(samples.length - 1, i + 1));
    else if (e.key === 'Home') show(0);
    else if (e.key === 'End') show(samples.length - 1);
    else if (e.key === 'Escape') show(undefined);
    else return;
    e.preventDefault();
  }

  const hover = active !== undefined ? samples[active] : undefined;
  const xTickIdx = Array.from(
    new Set([0, Math.floor((samples.length - 1) / 3), Math.floor(((samples.length - 1) * 2) / 3), samples.length - 1])
  );

  return (
    <section className="panel metric-card speed-power-card" aria-label={copy('速度与双向功率曲线', 'Speed and power telemetry')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h3>{copy('速度与驱动 / 动能回收', 'Speed, power & regen')}</h3>
          <small>{copy('上下双轨同步准星，0 kW 以下薄荷绿为动能回收', 'Synchronized tracks; mint below 0 kW is regen')}</small>
        </div>
        <span className="tag charging">
          {copy('回收率', 'Regen')} {formatted(stats.regenRatio, 1)}%
        </span>
      </div>

      <div className="metric-meta">
        <span>
          {copy('最高速度', 'Max')} <b>{formatted(stats.maxSpeed, 0)} {speedUnit}</b>
        </span>
        <span>
          {copy('最大输出', 'Accel')} <b>+{formatted(stats.maxAccel, 0)} kW</b>
        </span>
        <span>
          {copy('最大回收', 'Regen')} <b className="mint">-{formatted(stats.maxRegen, 0)} kW</b>
        </span>
      </div>

      <div
        ref={boxRef}
        className="viz-box tall"
        data-no-swipe
        tabIndex={0}
        role="slider"
        aria-label={copy('速度与功率遥测', 'Speed and power telemetry')}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, samples.length - 1)}
        aria-valuenow={active ?? 0}
        style={{ height: 'clamp(210px, 56cqw, 286px)' }}
        onPointerDown={pickAt}
        onPointerMove={pickAt}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') show(undefined);
        }}
        onBlur={() => show(undefined)}
        onKeyDown={onKey}
      >
        {w > 0 && h > 0 && (
          <svg viewBox={`0 0 ${w} ${h}`} aria-hidden>
            <defs>
              <linearGradient id={`${id}-spd`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--drive)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--drive)" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`${id}-pos`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--drive)" stopOpacity="0.32" />
                <stop offset="100%" stopColor="var(--drive)" stopOpacity="0.03" />
              </linearGradient>
              <linearGradient id={`${id}-neg`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--charge)" stopOpacity="0.06" />
                <stop offset="100%" stopColor="var(--charge)" stopOpacity="0.38" />
              </linearGradient>
              <clipPath id={`${id}-clip-pos`}>
                <rect x={l} y={powerTop} width={plotW} height={Math.max(0, yZero - powerTop)} />
              </clipPath>
              <clipPath id={`${id}-clip-neg`}>
                <rect x={l} y={yZero} width={plotW} height={Math.max(0, powerBot - yZero)} />
              </clipPath>
            </defs>

            {/* Track 1: Speed */}
            <text x={l} y={speedTop - 3} className="viz-axis">
              {copy('速度', 'Speed')} {speedUnit}
            </text>
            {[0, Math.round(maxSpdAxis / 2), maxSpdAxis].map((v) => (
              <g key={`s-${v}`}>
                <line x1={l} x2={w - r} y1={ySpd(v)} y2={ySpd(v)} className="viz-grid" />
                <text x={l - 6} y={ySpd(v) + 3.5} textAnchor="end" className="viz-axis">
                  {v}
                </text>
              </g>
            ))}
            <path d={speedArea} fill={`url(#${id}-spd)`} />
            <path d={speedLine} fill="none" stroke="var(--drive)" strokeWidth={1.9} strokeLinejoin="round" />

            {/* Track 2: Bi-directional Power */}
            <text x={l} y={powerTop - 3} className="viz-axis">
              {copy('功率', 'Power')} kW
            </text>
            {[maxPosPow, -maxNegPow].map((v) => (
              <g key={`p-${v}`}>
                <line x1={l} x2={w - r} y1={yPow(v)} y2={yPow(v)} className="viz-grid" />
                <text x={l - 6} y={yPow(v) + 3.5} textAnchor="end" className="viz-axis">
                  {v > 0 ? `+${v}` : v}
                </text>
              </g>
            ))}
            <line x1={l} x2={w - r} y1={yZero} y2={yZero} className="viz-zero" />
            <text x={l - 6} y={yZero + 3.5} textAnchor="end" className="viz-axis">
              0
            </text>
            <path d={powerArea} fill={`url(#${id}-pos)`} clipPath={`url(#${id}-clip-pos)`} />
            <path d={powerArea} fill={`url(#${id}-neg)`} clipPath={`url(#${id}-clip-neg)`} />
            <path
              d={powerLine}
              fill="none"
              stroke="var(--drive)"
              strokeWidth={1.8}
              strokeLinejoin="round"
              clipPath={`url(#${id}-clip-pos)`}
            />
            <path
              d={powerLine}
              fill="none"
              stroke="var(--charge)"
              strokeWidth={1.8}
              strokeLinejoin="round"
              clipPath={`url(#${id}-clip-neg)`}
            />

            {/* Shared X labels */}
            {xTickIdx.map((idx, i) => (
              <text
                key={idx}
                x={x(idx)}
                y={h - 4}
                textAnchor={i === 0 ? 'start' : i === xTickIdx.length - 1 ? 'end' : 'middle'}
                className="viz-axis"
              >
                {samples[idx].time}
              </text>
            ))}

            {/* Shared Crosshair */}
            {hover && (
              <g>
                <line x1={x(active!)} x2={x(active!)} y1={speedTop} y2={powerBot} stroke="var(--stroke)" />
                <circle
                  cx={x(active!)}
                  cy={ySpd(hover.speed)}
                  r={4}
                  fill="var(--drive)"
                  stroke="var(--card)"
                  strokeWidth={1.8}
                />
                <circle
                  cx={x(active!)}
                  cy={yPow(hover.power)}
                  r={4}
                  fill={hover.power >= 0 ? 'var(--drive)' : 'var(--charge)'}
                  stroke="var(--card)"
                  strokeWidth={1.8}
                />
              </g>
            )}
          </svg>
        )}
        {hover && (
          <div
            className="viz-tip"
            style={{
              left: Math.min(Math.max(4, w - 178), Math.max(4, x(active!) + (x(active!) > w / 2 ? -172 : 10))),
              top: 10,
            }}
          >
            <b>
              {formatted(hover.speed, 0)} {speedUnit} · {hover.power > 0 ? '+' : ''}
              {hover.power} kW
            </b>
            <span>
              {hover.time} · {hover.power >= 0 ? copy('驱动输出', 'Drive') : copy('动能回收', 'Regen')}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
