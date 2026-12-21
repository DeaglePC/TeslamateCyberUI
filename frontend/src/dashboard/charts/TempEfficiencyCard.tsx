import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { statsApi } from '@/services/api';
import { useSettingsStore } from '@/store/settings';
import { useResource } from '@/dashboard/useResource';
import { blank, distance, efficiency, formatted, lengthUnit, useCopy, valid } from '@/dashboard/format';
import './metrics.css';

interface Props {
  carId: number;
  startDate?: string;
  endDate?: string;
}

export function TempEfficiencyCard({ carId, startDate, endDate }: Props) {
  const copy = useCopy();
  const { unit } = useSettingsStore();
  const kmUnit = lengthUnit(unit);
  const tempUnit = unit === 'imperial' ? '°F' : '°C';
  const toTemp = (c: number) => (unit === 'imperial' ? Math.round((c * 9) / 5 + 32) : c);

  const boxRef = useRef<HTMLDivElement>(null);
  const [{ width: w, height: h }, setSize] = useState({ width: 0, height: 0 });
  const [active, setActive] = useState<number>();

  const res = useResource(
    `temp-eff:${carId}:${startDate || ''}:${endDate || ''}`,
    (signal) => statsApi.getTempEfficiency(carId, startDate, endDate, signal)
  );
  const data = res.data;

  const bins = useMemo(
    () =>
      (data?.bins || []).map((b) => ({
        ...b,
        med: efficiency(b.medianEfficiency, unit),
        p25: efficiency(b.p25Efficiency, unit),
        p75: efficiency(b.p75Efficiency, unit),
        dist: distance(b.totalDistance, unit),
        sweet: data?.bestTempBin !== undefined && Math.abs(b.tempBin - data.bestTempBin) <= 5 && b.tempBin >= data.bestTempBin,
      })),
    [data, unit]
  );

  const ready = bins.length > 0;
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
  const l = compact ? 34 : 40,
    r = 10,
    t = 14,
    b = h - 24;
  const plotW = Math.max(1, w - l - r);
  const plotH = Math.max(1, b - t);

  const { minY, maxY } = useMemo(() => {
    if (!bins.length) return { minY: 100, maxY: 200 };
    const lo = Math.min(...bins.map((bin) => bin.p25));
    const hi = Math.max(...bins.map((bin) => bin.p75));
    const pad = Math.max(10, (hi - lo) * 0.14);
    const min = Math.max(0, Math.floor((lo - pad) / 10) * 10);
    const max = Math.ceil((hi + pad) / 10) * 10;
    return { minY: min, maxY: Math.max(min + 40, max) };
  }, [bins]);

  const step = plotW / Math.max(1, bins.length);
  const x = (i: number) => l + step * (i + 0.5);
  const y = (v: number) => b - ((Math.min(maxY, Math.max(minY, v)) - minY) / Math.max(1, maxY - minY)) * plotH;

  function pickAt(e: PointerEvent<HTMLDivElement>) {
    if (!bins.length || !w || !e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * w) / rect.width;
    const idx = Math.max(0, Math.min(bins.length - 1, Math.floor((px - l) / Math.max(1, step))));
    setActive(idx);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (!bins.length) return;
    const i = active ?? 0;
    if (e.key === 'ArrowLeft') setActive(Math.max(0, i - 1));
    else if (e.key === 'ArrowRight') setActive(Math.min(bins.length - 1, i + 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(bins.length - 1);
    else if (e.key === 'Escape') setActive(undefined);
    else return;
    e.preventDefault();
  }

  const hover = active !== undefined ? bins[active] : undefined;
  const bestEff = valid(data?.bestEfficiency) && data!.bestEfficiency > 0 ? efficiency(data!.bestEfficiency, unit) : null;
  const sweetStart = bins.findIndex((bin) => bin.sweet);
  const sweetCount = bins.filter((bin) => bin.sweet).length;
  const yTicks = [0, 1, 2, 3].map((i) => minY + ((maxY - minY) * i) / 3);
  const pillW = Math.min(16, Math.max(7, step * 0.34));

  return (
    <section className="panel metric-card temp-eff-card" aria-label={copy('温度与能耗关系', 'Temperature vs efficiency')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h2>{copy('室外温度 × 能耗分布', 'Temperature vs. efficiency')}</h2>
          <small>{copy('胶囊区间为 P25–P75 四分位，实点为中位数', 'P25–P75 interquartile range & median')}</small>
        </div>
        <span className="tag idle">Wh/{kmUnit}</span>
      </div>

      {res.pending && !data ? (
        <div className="skeleton" style={{ height: 190 }} />
      ) : !bins.length ? (
        <div className="notice">{copy('此时段暂无足够温度与能耗行程数据', 'Not enough drives with temperature data')}</div>
      ) : (
        <>
          <div className="metric-kpi-row">
            <div className="metric-kpi">
              {valid(bestEff) ? formatted(bestEff, 0) : blank}
              <span className="unit">Wh/{kmUnit}</span>
            </div>
            <div className="metric-meta">
              {data?.bestTempBin !== undefined && (
                <span>
                  {copy('最佳温区', 'Sweet spot')}{' '}
                  <b>
                    {toTemp(data.bestTempBin)}–{toTemp(data.bestTempBin + 5)}
                    {tempUnit}
                  </b>
                </span>
              )}
              {valid(data?.coldPenaltyPercent) && data!.coldPenaltyPercent! > 0 && (
                <span>
                  {copy('低温增加', 'Cold penalty')} <b>+{formatted(data!.coldPenaltyPercent!, 0)}%</b>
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
            aria-label={copy('温度能耗区间图', 'Temperature efficiency range chart')}
            aria-valuemin={0}
            aria-valuemax={Math.max(0, bins.length - 1)}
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
                {sweetStart >= 0 && sweetCount > 0 && (
                  <g>
                    <rect
                      x={l + sweetStart * step + 2}
                      y={t}
                      width={Math.max(0, sweetCount * step - 4)}
                      height={plotH}
                      rx={8}
                      fill="color-mix(in srgb, var(--charge) 9%, transparent)"
                    />
                    <text
                      x={l + (sweetStart + sweetCount / 2) * step}
                      y={t + 11}
                      textAnchor="middle"
                      fontSize="10"
                      fill="var(--charge)"
                    >
                      {copy('最佳温区', 'Optimal')}
                    </text>
                  </g>
                )}
                {yTicks.map((val, i) => (
                  <g key={i}>
                    <line x1={l} x2={w - r} y1={y(val)} y2={y(val)} className="viz-grid" />
                    <text x={l - 6} y={y(val) + 3.5} textAnchor="end" className="viz-axis">
                      {Math.round(val)}
                    </text>
                  </g>
                ))}
                {bins.length > 1 && (
                  <path
                    d={bins.map((bin, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(bin.med).toFixed(1)}`).join(' ')}
                    fill="none"
                    stroke="var(--drive)"
                    strokeOpacity={0.78}
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {bins.map((bin, i) => {
                  const topY = y(bin.p75);
                  const botY = y(bin.p25);
                  const pillH = Math.max(8, botY - topY);
                  const tone = bin.sweet ? 'var(--charge)' : 'var(--drive)';
                  const dimmed = active !== undefined && active !== i;
                  const showLabel = !compact || bins.length <= 6 || i % 2 === 0 || i === bins.length - 1;
                  return (
                    <g key={bin.tempBin} opacity={dimmed ? 0.45 : 1}>
                      <rect
                        x={x(i) - pillW / 2}
                        y={topY}
                        width={pillW}
                        height={pillH}
                        rx={pillW / 2}
                        fill={`color-mix(in srgb, ${tone} 28%, transparent)`}
                        stroke={tone}
                        strokeOpacity={0.55}
                        strokeWidth={1}
                      />
                      <circle
                        cx={x(i)}
                        cy={y(bin.med)}
                        r={active === i ? 4.5 : 3.2}
                        fill={tone}
                        stroke="var(--card)"
                        strokeWidth={1.5}
                      />
                      {showLabel && (
                        <text x={x(i)} y={h - 5} textAnchor="middle" className="viz-axis">
                          {toTemp(bin.tempBin)}°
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
                  left: Math.min(Math.max(4, w - 190), Math.max(4, x(active!) + (x(active!) > w / 2 ? -185 : 12))),
                  top: 6,
                }}
              >
                <b>
                  {formatted(hover.med, 0)} Wh/{kmUnit}
                </b>
                <span>
                  {toTemp(hover.tempBin)}–{toTemp(hover.tempBin + 5)}
                  {tempUnit} · P25–P75 {formatted(hover.p25, 0)}–{formatted(hover.p75, 0)}
                </span>
                <span>
                  {hover.count} {copy('次行程', 'drives')} · {formatted(hover.dist, 0)} {kmUnit}
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
