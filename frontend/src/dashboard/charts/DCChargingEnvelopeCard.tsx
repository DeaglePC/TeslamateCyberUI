import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { statsApi } from '@/services/api';
import { useResource } from '@/dashboard/useResource';
import { blank, formatted, useCopy, valid } from '@/dashboard/format';
import './metrics.css';

interface Props {
  carId: number;
  startDate?: string;
  endDate?: string;
}

export function DCChargingEnvelopeCard({ carId, startDate, endDate }: Props) {
  const copy = useCopy();
  const id = 'dc-' + useId().replace(/:/g, '');
  const boxRef = useRef<HTMLDivElement>(null);
  const [{ width: w, height: h }, setSize] = useState({ width: 0, height: 0 });
  const [active, setActive] = useState<number>();

  const res = useResource(
    `dc-curve:${carId}:${startDate || ''}:${endDate || ''}`,
    (signal) => statsApi.getDCChargingCurve(carId, startDate, endDate, signal)
  );
  const data = res.data;

  const envelope = data?.envelope || [];
  const sessions = data?.sessions || [];

  const ready = envelope.length > 0;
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

  const compact = w < 350;
  const l = compact ? 32 : 38,
    r = 12,
    t = 14,
    b = h - 24;
  const plotW = Math.max(1, w - l - r);
  const plotH = Math.max(1, b - t);

  const maxPower = useMemo(() => {
    const top = Math.max(
      data?.peakPower || 0,
      ...envelope.map((p) => p.maxPower),
      ...sessions.flatMap((s) => s.points.map((p) => p.power))
    );
    return Math.max(50, Math.ceil((top * 1.1) / 25) * 25);
  }, [data, envelope, sessions]);

  const x = (soc: number) => l + (Math.min(100, Math.max(0, soc)) / 100) * plotW;
  const y = (kw: number) => b - (Math.min(maxPower, Math.max(0, kw)) / maxPower) * plotH;

  function pickAt(e: PointerEvent<HTMLDivElement>) {
    if (!envelope.length || !w || !e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * w) / rect.width;
    const soc = ((px - l) / plotW) * 100;
    let best = 0,
      bestDist = Infinity;
    envelope.forEach((p, i) => {
      const d = Math.abs(p.soc - soc);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    setActive(best);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (!envelope.length) return;
    const i = active ?? 0;
    if (e.key === 'ArrowLeft') setActive(Math.max(0, i - 1));
    else if (e.key === 'ArrowRight') setActive(Math.min(envelope.length - 1, i + 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(envelope.length - 1);
    else if (e.key === 'Escape') setActive(undefined);
    else return;
    e.preventDefault();
  }

  const hover = active !== undefined ? envelope[active] : undefined;
  const yTicks = [0, 1, 2, 3].map((i) => Math.round((maxPower * i) / 3));
  const xTicks = [10, 30, 50, 70, 90];

  const medianLine = envelope
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.soc).toFixed(1)} ${y(p.medianPower).toFixed(1)}`)
    .join(' ');
  const areaPath =
    envelope.length >= 2
      ? `${medianLine} L${x(envelope[envelope.length - 1].soc).toFixed(1)} ${b.toFixed(1)} L${x(envelope[0].soc).toFixed(1)} ${b.toFixed(1)} Z`
      : '';

  return (
    <section className="panel metric-card dc-envelope-card" aria-label={copy('DC 快充功率包络', 'DC charging envelope')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h2>{copy('DC 快充功率包络（按电量）', 'DC charging curve (by SoC)')}</h2>
          <small>
            {copy('浅线为历史超充轨迹，高亮线为中位功率', 'Thin traces show recent sessions; bold line is median')}
          </small>
        </div>
        {data && data.sessionCount > 0 && (
          <span className="tag charging">
            {data.sessionCount} {copy('次快充', 'DC')}
          </span>
        )}
      </div>

      {res.pending && !data ? (
        <div className="skeleton" style={{ height: 190 }} />
      ) : !envelope.length ? (
        <div className="notice">{copy('此时段暂无 DC 快充记录', 'No DC fast-charging sessions in this period')}</div>
      ) : (
        <>
          <div className="metric-kpi-row">
            <div className="metric-kpi">
              {valid(data?.peakPower) ? formatted(data!.peakPower, 0) : blank}
              <span className="unit">kW {copy('峰值', 'peak')}</span>
            </div>
            <div className="metric-meta">
              {valid(data?.taperSoc) && (
                <span>
                  {copy('降功率拐点', 'Taper')} <b>{data!.taperSoc}%</b>
                </span>
              )}
              {valid(data?.avg10To80Min) && (
                <span>
                  10→80% <b>{data!.avg10To80Min} {copy('分', 'min')}</b>
                </span>
              )}
            </div>
          </div>

          <div
            ref={boxRef}
            className="viz-box"
            data-no-swipe
            tabIndex={0}
            role="slider"
            aria-label={copy('DC 快充功率曲线', 'DC charging power curve')}
            aria-valuemin={0}
            aria-valuemax={Math.max(0, envelope.length - 1)}
            aria-valuenow={active ?? 0}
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
                    <stop offset="0%" stopColor="var(--charge)" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="var(--charge)" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {yTicks.map((val, i) => (
                  <g key={i}>
                    <line x1={l} x2={w - r} y1={y(val)} y2={y(val)} className="viz-grid" />
                    <text x={l - 6} y={y(val) + 3.5} textAnchor="end" className="viz-axis">
                      {val}
                    </text>
                  </g>
                ))}
                {xTicks.map((soc) => (
                  <text key={soc} x={x(soc)} y={h - 5} textAnchor="middle" className="viz-axis">
                    {soc}%
                  </text>
                ))}
                {sessions.map((s) => (
                  <path
                    key={s.chargeId}
                    d={s.points
                      .map((p, i) => `${i ? 'L' : 'M'}${x(p.soc).toFixed(1)} ${y(p.power).toFixed(1)}`)
                      .join(' ')}
                    fill="none"
                    stroke="var(--charge)"
                    strokeOpacity={0.22}
                    strokeWidth={1.25}
                    strokeLinecap="round"
                  />
                ))}
                {areaPath && <path d={areaPath} fill={`url(#${id})`} />}
                {medianLine && (
                  <path
                    d={medianLine}
                    fill="none"
                    stroke="var(--charge)"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {valid(data?.taperSoc) && (
                  <g>
                    <line
                      x1={x(data!.taperSoc!)}
                      x2={x(data!.taperSoc!)}
                      y1={t}
                      y2={b}
                      stroke="var(--time)"
                      strokeDasharray="2 3"
                      strokeOpacity={0.75}
                    />
                    <text
                      x={Math.min(w - r - 48, x(data!.taperSoc!) + 5)}
                      y={t + 10}
                      fontSize="10"
                      fill="var(--time)"
                    >
                      {copy('降功率', 'Taper')} {data!.taperSoc}%
                    </text>
                  </g>
                )}
                {hover && (
                  <g>
                    <line x1={x(hover.soc)} x2={x(hover.soc)} y1={t} y2={b} stroke="var(--stroke)" />
                    <circle
                      cx={x(hover.soc)}
                      cy={y(hover.medianPower)}
                      r={4.6}
                      fill="var(--charge)"
                      stroke="var(--card)"
                      strokeWidth={2}
                    />
                  </g>
                )}
              </svg>
            )}
            {hover && (
              <div
                className="viz-tip"
                style={{
                  left: Math.min(Math.max(4, w - 184), Math.max(4, x(hover.soc) + (x(hover.soc) > w / 2 ? -178 : 10))),
                  top: 6,
                }}
              >
                <b>{formatted(hover.medianPower, 0)} kW</b>
                <span>
                  SoC {hover.soc}% · {copy('区间', 'Range')} {formatted(hover.minPower, 0)}–{formatted(hover.maxPower, 0)} kW
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
