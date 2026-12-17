import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  activityIntervals,
  batteryTrace,
  closest,
  detailTrace,
  displayPoints,
  splitReadings,
  type Point,
} from './curves';
import { blank, formatted, useCopy, valid } from './format';
import type { StateTimelineItem } from '@/types';

interface Props {
  title: string;
  points: Point[];
  from: number;
  to: number;
  labels: [number, string][];
  unit: string;
  label: (stamp: number) => string;
  tone: string;
  kind?: 'history' | 'bars' | 'detail';
  states?: StateTimelineItem[];
  onSample?: (point?: Point) => void;
  onPick?: (point: Point) => void;
  precision?: number;
}
const ticks = [0, 1, 2, 3, 4];
const noStates: StateTimelineItem[] = [];
const rgb: Record<number, string> = {
  0: 'strip-idle',
  1: 'drive',
  2: 'charge',
  3: 'offline',
  4: 'sleep',
  5: 'strip-idle',
  6: 'time',
};
const stroke = (tone: string) => 'var(--' + tone + ')';

export function Chart({
  title,
  points: input,
  from,
  to,
  labels,
  unit,
  label,
  tone,
  kind = 'detail',
  states = noStates,
  onSample,
  onPick,
  precision = 0,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const id = 'chart-' + useId().replace(/:/g, '');
  const copy = useCopy();
  const [{ width: w, height: h }, resize] = useState({ width: 0, height: 0 });
  const [index, pick] = useState<number>();
  const history = kind === 'history',
    bars = kind === 'bars',
    compact = w < 360;
  const l = compact ? 31 : 40,
    r = compact ? 9 : 14,
    t = 11,
    b = h - (history ? 48 : 28),
    width = Math.max(1, w - l - r);
  // Skip missing SOC samples for both the line and the cursor. Detail charts
  // still use nulls to mark gaps in measured speed, power and other series.
  const points = useMemo(
    () =>
      input
        .filter((p) => valid(p.at) && p.at >= from && p.at <= to && (!history || valid(p.value)))
        .sort((a, c) => a.at - c.at),
    [input, from, to, history]
  );
  const intervals = useMemo(() => activityIntervals(states, from, to), [states, from, to]);
  const plot = useMemo(() => {
    const [low, high] = points.reduce(
      ([min, max], p) => (valid(p.value) ? [Math.min(min, p.value), Math.max(max, p.value)] : [min, max]),
      [Infinity, -Infinity]
    );
    const percent = unit === '%';
    const actualMin = Number.isFinite(low) ? Math.min(0, low) : 0;
    const actualMax = Number.isFinite(high) ? Math.max(0, high) : 0;
    const jump = Math.max(1, (actualMax - actualMin) / 4);
    const magnitude = 10 ** Math.floor(Math.log10(jump));
    const step = (Math.ceil((jump / magnitude) * 2) * magnitude) / 2;
    const min = percent ? 0 : Math.floor(actualMin / step) * step;
    const max = percent ? 100 : Math.max(min + step * 4, Math.ceil(actualMax / step) * step);
    const x = (at: number) => l + (width * (at - from)) / Math.max(1, to - from);
    const y = (v: number) => b - ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * (b - t);
    const paths =
      bars || !w
        ? []
        : splitReadings(points, intervals).map((group) => {
            const series = displayPoints(group, x);
            const pixels = series.map((p) => [x(p.at), y(p.value!)] as [number, number]);
            const result = history
              ? batteryTrace(pixels, series, Math.min(9, Math.max(1, b - t) * 0.08))
              : detailTrace(pixels);
            return {
              ...result,
              start: pixels[0],
              end: pixels[pixels.length - 1],
              single: pixels.length === 1,
            };
          });
    return { min, max, low, high, x, y, paths };
  }, [points, unit, from, to, w, width, b, l, history, bars, intervals]);
  const { min, max, low, high, x, y, paths } = plot;
  useLayoutEffect(() => {
    const node = ref.current!;
    const measure = () =>
      resize((v) =>
        v.width === node.clientWidth && v.height === node.clientHeight
          ? v
          : { width: node.clientWidth, height: node.clientHeight }
      );
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    pick(undefined);
  }, [points]);
  const last = points[points.length - 1];
  const hover = index === undefined ? undefined : points[index];
  const display = hover || last;
  const pointText = (p: Point) => (valid(p.value) ? formatted(p.value, precision) + ' ' + unit : blank);
  function show(i?: number) {
    const next = i === undefined ? undefined : Math.max(0, Math.min(points.length - 1, i));
    pick(next);
    onSample?.(next === undefined ? undefined : points[next]);
  }
  function track(e: PointerEvent<HTMLDivElement>) {
    if (!points.length || !e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) * w) / rect.width;
    show(closest(points, from + ((px - l) * (to - from)) / width));
  }
  function keyDown(e: KeyboardEvent) {
    if (!points.length) return;
    const i = index ?? points.length - 1;
    if (e.key === 'Home') show(0);
    else if (e.key === 'End') show(points.length - 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') show(i - 1);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') show(i + 1);
    else if (e.key === 'Escape' && hover) {
      e.stopPropagation();
      show();
    } else if (e.key === 'Enter' && display && onPick) onPick(display);
    else return;
    e.preventDefault();
  }
  const stateAt = (p: Point) =>
    intervals.find((s) => s.start <= p.at && (s.end > p.at || (s.end === to && p.at === to)))?.state;
  const stateLabels = [
    copy('停放', 'Parked'),
    copy('行驶', 'Driving'),
    copy('充电', 'Charging'),
    copy('离线', 'Offline'),
    copy('休眠', 'Asleep'),
    copy('在线', 'Online'),
    copy('更新', 'Updating'),
  ];
  const dot = last && stateAt(last) === 2 ? 'charge' : tone;
  const gap = width / Math.max(1, points.length),
    barWidth = Math.min(34, Math.max(2, gap * 0.52));
  const available = !!last && (valid(low) || bars);
  return (
    <div
      className={`graph ${kind === 'detail' ? 'series' : kind}-chart`}
      data-no-swipe
      ref={ref}
      role={available ? 'slider' : undefined}
      aria-label={title}
      aria-valuemin={0}
      aria-valuemax={Math.max(points.length - 1, 0)}
      aria-valuenow={index ?? Math.max(points.length - 1, 0)}
      aria-valuetext={display ? label(display.at) + ' ' + pointText(display) : blank}
      tabIndex={available ? 0 : -1}
      onPointerDown={track}
      onPointerMove={track}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') show();
      }}
      onPointerCancel={() => show()}
      onBlur={() => show()}
      onKeyDown={keyDown}
      onFocus={(e) => {
        if (e.currentTarget.matches(':focus-visible')) show(index ?? points.length - 1);
      }}
      onClick={() => {
        if (hover) onPick?.(hover);
      }}
    >
      {!available && <div className="notice">{copy('此时段暂无数据', 'No data for this period')}</div>}
      {w > 0 && available && (
        <svg viewBox={`0 0 ${w} ${h}`} aria-hidden>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke(tone)} stopOpacity=".17" />
              <stop offset="52%" stopColor={stroke(tone)} stopOpacity=".045" />
              <stop offset="100%" stopColor={stroke(tone)} stopOpacity="0" />
            </linearGradient>
            {history && (
              <linearGradient id={`${id}-charge`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--charge)" stopOpacity=".24" />
                <stop offset="62%" stopColor="var(--charge)" stopOpacity=".04" />
                <stop offset="100%" stopColor="var(--charge)" stopOpacity="0" />
              </linearGradient>
            )}
            {bars && (
              <linearGradient id={`${id}-bar`} x1="0" y1="0" x2="0" y2="1">
                <stop stopColor={stroke(tone)} stopOpacity="1" />
                <stop offset="1" stopColor={stroke(tone)} stopOpacity=".74" />
              </linearGradient>
            )}
          </defs>
          {ticks.map((i) => {
            const val = min + ((max - min) * i) / 4;
            const text =
              Math.abs(val) >= 10000 ? formatted(val / 1000, 1) + 'k' : Number(val.toFixed(1)).toString();
            return (
              <g key={i}>
                <path
                  d={`M${l} ${y(val)} H${w - r}`}
                  fill="none"
                  stroke="var(--line)"
                  strokeDasharray={i ? '3 4' : undefined}
                />
                <text x={l - 7} y={y(val) + 3.5} textAnchor="end">
                  {text}
                  {i === 4 && unit === '%' ? '%' : ''}
                </text>
              </g>
            );
          })}
          {bars ? (
            points.map((p, i) => {
              const level = y(p.value ?? 0);
              const bx = x(p.at) - barWidth / 2;
              const bh = Math.max(1, b - level);
              const by = Math.min(level, b - 1);
              const r = p.value ? Math.min(6, barWidth / 2.6, bh) : 0;
              const d =
                r > 0
                  ? `M${bx} ${by + bh}V${by + r}Q${bx} ${by} ${bx + r} ${by}H${bx + barWidth - r}Q${bx + barWidth} ${by} ${bx + barWidth} ${by + r}V${by + bh}Z`
                  : `M${bx} ${by}H${bx + barWidth}V${by + bh}H${bx}Z`;
              return (
                <path
                  key={i}
                  className="bar"
                  d={d}
                  fill={p.value ? `url(#${id}-bar)` : 'var(--stroke)'}
                  opacity={index === undefined || index === i ? 1 : 0.45}
                />
              );
            })
          ) : (
            <>
              {paths.map(({ start, end, line, charges, single }, i) =>
                single ? (
                  <circle key={i} cx={start[0]} cy={start[1]} r="3" fill={stroke(tone)} />
                ) : (
                  <g key={i} strokeLinecap="round" strokeLinejoin="round">
                    <path className="chart-area" fill={`url(#${id})`} d={`${line} V${b} H${start[0]} Z`} />
                    {history &&
                      charges.map((d, j) => {
                        const startX = d.slice(1).split(' ')[0];
                        return (
                          <path
                            key={`a-${j}`}
                            className="charge-area"
                            fill={`url(#${id}-charge)`}
                            d={`${d} V${b} H${startX} Z`}
                          />
                        );
                      })}
                    <path
                      className="chart-line"
                      fill="none"
                      stroke={stroke(tone)}
                      strokeWidth="2.2"
                      d={line}
                    />
                    {charges.map((d, j) => (
                      <path
                        key={j}
                        className="charge-trace"
                        fill="none"
                        stroke="var(--charge)"
                        strokeWidth="2.6"
                        d={d}
                      />
                    ))}
                    {end[0] === x(last.at) && (
                      <circle
                        cx={end[0]}
                        cy={end[1]}
                        r="4.6"
                        stroke="var(--card)"
                        strokeWidth="2"
                        fill={stroke(dot)}
                      />
                    )}
                  </g>
                )
              )}
              {history && (
                <g className="activity-strip">
                  <rect rx="3" x={l} width={width} height="6" y={b + 11} fill="var(--strip-idle)" />
                  {intervals.map((e, i) => {
                    const rawLen = x(e.end) - x(e.start),
                      charging = e.state === 2,
                      driving = e.state === 1,
                      len = driving ? Math.max(2.5, rawLen) : charging ? Math.max(4, rawLen) : rawLen;
                    return (
                      <rect
                        key={i}
                        rx={Math.min(2.5, len / 2)}
                        x={x(e.start)}
                        width={len}
                        y={b + (charging ? 8.5 : driving ? 10.5 : 11)}
                        height={charging ? 11 : driving ? 7 : 6}
                        fill={stroke(rgb[e.state] || 'strip-idle')}
                      />
                    );
                  })}
                </g>
              )}
            </>
          )}
          {labels.map(([at, text], i) => (
            <text
              key={i}
              x={x(at)}
              y={h - 5}
              textAnchor={bars ? 'middle' : i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}
            >
              {text}
            </text>
          ))}
          {hover && (
            <g>
              <path d={`M${x(hover.at)} ${t} V${b + (history ? 19 : 0)}`} stroke="var(--stroke)" />
              {valid(hover.value) && (
                <circle
                  cx={x(hover.at)}
                  cy={y(hover.value)}
                  r={5}
                  fill={stroke(stateAt(hover) === 2 ? 'charge' : tone)}
                  stroke="var(--card)"
                  strokeWidth={2}
                />
              )}
            </g>
          )}
        </svg>
      )}
      {hover && (
        <div
          className="chart-tip"
          style={{
            left: Math.min(w - 146, Math.max(0, x(hover.at) + (x(hover.at) > w / 2 ? -152 : 10))),
            top: Math.max(0, Math.min(h - 83, y(hover.value ?? 0) - 47)),
          }}
        >
          <b>{pointText(hover)}</b>
          <span>{label(hover.at)}</span>
          {(hover.extra || stateAt(hover) !== undefined) && (
            <span>{[stateLabels[stateAt(hover) ?? -1], hover.extra].filter(Boolean).join(' · ')}</span>
          )}
        </div>
      )}
      <span className="sr-only">
        {valid(low) && valid(high)
          ? `${formatted(low, precision)} – ${formatted(high, precision)} ${unit}`
          : ''}
      </span>
    </div>
  );
}
