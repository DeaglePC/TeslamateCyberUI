import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import dayjs from 'dayjs';
import { useSettingsStore } from '@/store/settings';
import { formatted, useCopy, valid } from '@/dashboard/format';
import type { DrivePosition } from '@/types';
import './metrics.css';

interface Props {
  positions: DrivePosition[];
}

type WheelKey = 'tpmsPressureFL' | 'tpmsPressureFR' | 'tpmsPressureRL' | 'tpmsPressureRR';

export function TpmsCard({ positions }: Props) {
  const copy = useCopy();
  const { unit } = useSettingsStore();
  const [showTrend, setShowTrend] = useState(false);

  const imperial = unit === 'imperial';
  const pUnit = imperial ? 'psi' : 'bar';
  const conv = (bar: number) => (imperial ? bar * 14.5038 : bar);
  const prec = imperial ? 1 : 2;

  const summary = useMemo(() => {
    const keys: { key: WheelKey; short: string; name: string; color: string }[] = [
      { key: 'tpmsPressureFL', short: 'FL', name: copy('左前', 'Front L'), color: 'var(--drive)' },
      { key: 'tpmsPressureFR', short: 'FR', name: copy('右前', 'Front R'), color: 'var(--charge)' },
      { key: 'tpmsPressureRL', short: 'RL', name: copy('左后', 'Rear L'), color: 'var(--time)' },
      { key: 'tpmsPressureRR', short: 'RR', name: copy('右后', 'Rear R'), color: 'var(--cost)' },
    ];
    const wheels = keys.map((w) => {
      const vals = positions.map((p) => p[w.key]).filter((v): v is number => valid(v) && v > 0);
      if (!vals.length) return { ...w, start: undefined, end: undefined, delta: undefined };
      const start = vals[0];
      const end = vals[vals.length - 1];
      return { ...w, start, end, delta: end - start };
    });
    const ends = wheels.map((w) => w.end).filter((v): v is number => valid(v));
    if (!ends.length) return null;
    const minEnd = Math.min(...ends);
    const maxEnd = Math.max(...ends);
    const spread = maxEnd - minEnd;
    return { wheels, minEnd, maxEnd, spread };
  }, [positions, copy]);

  const trend = useMemo(() => {
    if (!showTrend || !summary) return null;
    const rows = positions.filter((p) => valid(p.tpmsPressureFL) || valid(p.tpmsPressureFR));
    if (rows.length < 2) return null;
    const step = Math.max(1, Math.floor(rows.length / 80));
    const sampled = rows.filter((_, i) => i % step === 0 || i === rows.length - 1);
    const allVals: number[] = [];
    sampled.forEach((p) => {
      (['tpmsPressureFL', 'tpmsPressureFR', 'tpmsPressureRL', 'tpmsPressureRR'] as WheelKey[]).forEach((k) => {
        if (valid(p[k]) && p[k]! > 0) allVals.push(conv(p[k]!));
      });
    });
    if (!allVals.length) return null;
    const lo = Math.min(...allVals);
    const hi = Math.max(...allVals);
    const pad = Math.max(imperial ? 1.5 : 0.1, (hi - lo) * 0.25);
    return { sampled, minY: lo - pad, maxY: hi + pad };
  }, [showTrend, summary, positions, imperial]);

  if (!summary) return null;

  const isAlert = (bar?: number) => valid(bar) && (bar < 2.5 || summary.maxEnd - bar > 0.22);
  const [fl, fr, rl, rr] = summary.wheels;

  const renderWheel = (w: (typeof summary.wheels)[number]) => {
    const alert = isAlert(w.end);
    const deltaVal = valid(w.delta) ? conv(w.delta) : undefined;
    return (
      <div key={w.short} className={`tpms-wheel${alert ? ' alert' : ''}`}>
        <div className="tpms-wheel-label">
          <span>{w.name}</span>
          <span>{w.short}</span>
        </div>
        <strong>
          {valid(w.end) ? formatted(conv(w.end), prec) : '—'}
          <small>{pUnit}</small>
        </strong>
        {valid(deltaVal) && (
          <span className={`tpms-delta ${alert ? 'warn' : deltaVal > 0.01 ? 'up' : ''}`}>
            {deltaVal >= 0 ? '+' : ''}
            {formatted(deltaVal, prec)} {copy('行程升温', 'trip Δ')}
          </span>
        )}
      </div>
    );
  };

  return (
    <section className="panel metric-card tpms-card" aria-label={copy('四轮胎压', 'Tire pressure')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h3>{copy('四轮胎压监测', 'Tire pressure (TPMS)')}</h3>
          <small>
            {summary.spread > 0.2
              ? copy(`四轮最大压差 ${formatted(conv(summary.spread), prec)} ${pUnit}`, `Max spread ${formatted(conv(summary.spread), prec)} ${pUnit}`)
              : copy('四轮压差均衡', 'Balanced across all 4 tires')}
          </small>
        </div>
        <span className={`tag ${summary.minEnd < 2.5 || summary.spread > 0.22 ? 'attention' : 'charging'}`}>
          {summary.minEnd < 2.5
            ? copy('胎压偏低', 'Low')
            : summary.spread > 0.22
              ? copy('左右偏差', 'Imbalance')
              : copy('正常', 'Normal')}
        </span>
      </div>

      <div className="tpms-layout">
        <div className="tpms-col">
          {renderWheel(fl)}
          {renderWheel(rl)}
        </div>
        <svg viewBox="0 0 80 156" className="tpms-car-svg" aria-hidden>
          <rect x="16" y="10" width="48" height="136" rx="20" fill="var(--soft)" stroke="currentColor" strokeWidth="1.6" />
          <path d="M23 44 Q40 36 57 44 L54 66 Q40 62 26 66 Z" fill="var(--card)" stroke="currentColor" strokeWidth="1.1" />
          <path d="M25 108 Q40 114 55 108 L53 96 Q40 100 27 96 Z" fill="var(--card)" stroke="currentColor" strokeWidth="1.1" />
          <rect x="8" y="28" width="6" height="24" rx="3" fill={isAlert(fl.end) ? 'var(--warn)' : 'var(--charge)'} />
          <rect x="66" y="28" width="6" height="24" rx="3" fill={isAlert(fr.end) ? 'var(--warn)' : 'var(--charge)'} />
          <rect x="8" y="102" width="6" height="24" rx="3" fill={isAlert(rl.end) ? 'var(--warn)' : 'var(--charge)'} />
          <rect x="66" y="102" width="6" height="24" rx="3" fill={isAlert(rr.end) ? 'var(--warn)' : 'var(--charge)'} />
        </svg>
        <div className="tpms-col">
          {renderWheel(fr)}
          {renderWheel(rr)}
        </div>
      </div>

      <button
        type="button"
        className="text-action row"
        style={{ alignSelf: 'center' }}
        aria-expanded={showTrend}
        onClick={() => setShowTrend(!showTrend)}
      >
        {showTrend ? copy('收起胎压曲线', 'Hide pressure curve') : copy('查看全程胎压变化', 'Show pressure curve')}
        <ChevronDown size={14} style={{ transform: showTrend ? 'rotate(180deg)' : undefined }} />
      </button>

      {trend && (
        <div className="viz-box compact" style={{ height: 146 }}>
          <svg viewBox="0 0 360 146" preserveAspectRatio="none" aria-hidden>
            {[0, 0.5, 1].map((tRatio, idx) => {
              const val = trend.minY + (trend.maxY - trend.minY) * (1 - tRatio);
              const py = 12 + tRatio * 108;
              return (
                <g key={idx}>
                  <line x1="36" x2="352" y1={py} y2={py} className="viz-grid" />
                  <text x="31" y={py + 3.5} textAnchor="end" className="viz-axis">
                    {formatted(val, prec)}
                  </text>
                </g>
              );
            })}
            {summary.wheels.map((w) => {
              const pts = trend.sampled
                .map((p, i) => {
                  const v = p[w.key];
                  if (!valid(v) || v <= 0) return null;
                  const px = 36 + (i / Math.max(1, trend.sampled.length - 1)) * 316;
                  const py = 120 - ((conv(v) - trend.minY) / Math.max(0.01, trend.maxY - trend.minY)) * 108;
                  return `${px.toFixed(1)} ${py.toFixed(1)}`;
                })
                .filter(Boolean) as string[];
              if (pts.length < 2) return null;
              return (
                <path
                  key={w.short}
                  d={'M' + pts.join(' L')}
                  fill="none"
                  stroke={w.color}
                  strokeWidth={1.6}
                  strokeLinecap="round"
                />
              );
            })}
            <text x="36" y="140" className="viz-axis">
              {dayjs(trend.sampled[0].date).format('HH:mm')}
            </text>
            <text x="352" y="140" textAnchor="end" className="viz-axis">
              {dayjs(trend.sampled[trend.sampled.length - 1].date).format('HH:mm')}
            </text>
          </svg>
        </div>
      )}
    </section>
  );
}
