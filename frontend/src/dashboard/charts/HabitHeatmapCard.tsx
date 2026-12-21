import { useMemo, useState } from 'react';
import { statsApi } from '@/services/api';
import { useSettingsStore } from '@/store/settings';
import { useResource } from '@/dashboard/useResource';
import { distance, formatted, lengthUnit, useCopy } from '@/dashboard/format';
import { Segment } from '@/dashboard/UI';
import './metrics.css';

interface Props {
  carId: number;
  startDate?: string;
  endDate?: string;
  defaultMode?: 'drive' | 'charge';
}

export function HabitHeatmapCard({ carId, startDate, endDate, defaultMode = 'drive' }: Props) {
  const copy = useCopy();
  const { unit } = useSettingsStore();
  const kmUnit = lengthUnit(unit);
  const [mode, setMode] = useState<'drive' | 'charge'>(defaultMode);
  const [picked, setPicked] = useState<{ day: number; hour: number }>();

  const res = useResource(
    `habits:${carId}:${startDate || ''}:${endDate || ''}`,
    (signal) => statsApi.getHabits(carId, startDate, endDate, signal)
  );
  const data = res.data;

  const days = copy('一 二 三 四 五 六 日', 'Mo Tu We Th Fr Sa Su').split(' ');
  const fullDays = copy('周一 周二 周三 周四 周五 周六 周日', 'Mon Tue Wed Thu Fri Sat Sun').split(' ');

  const { lookup, maxCount } = useMemo(() => {
    const cells = mode === 'drive' ? data?.driveCells || [] : data?.chargeCells || [];
    const map = new Map<string, { count: number; value: number }>();
    let peak = 1;
    for (const c of cells) {
      map.set(`${c.day}-${c.hour}`, { count: c.count, value: c.value });
      if (c.count > peak) peak = c.count;
    }
    return { lookup: map, maxCount: peak };
  }, [data, mode]);

  const activeCell = picked ? lookup.get(`${picked.day}-${picked.hour}`) : undefined;
  const toneVar = mode === 'drive' ? 'var(--drive)' : 'var(--charge)';

  const hasData = (data?.totalDrives || 0) > 0 || (data?.totalCharges || 0) > 0;

  return (
    <section className="panel metric-card habit-heatmap-card" aria-label={copy('用车与充电时段分布', 'Driving and charging habits')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h2>{copy('7×24 用车与充电习惯', '7×24 Driving & charging habits')}</h2>
          <small>
            {picked
              ? `${fullDays[picked.day]} ${String(picked.hour).padStart(2, '0')}:00 · ${activeCell?.count ?? 0} ${copy('次', 'x')}${
                  activeCell?.value
                    ? mode === 'drive'
                      ? ` · ${formatted(distance(activeCell.value, unit), 1)} ${kmUnit}`
                      : ` · ${formatted(activeCell.value, 1)} kWh`
                    : ''
                }`
              : mode === 'drive'
                ? data?.peakDriveDay !== undefined && data?.peakDriveHour !== undefined
                  ? copy(
                      `高频出发：${fullDays[data.peakDriveDay]} ${String(data.peakDriveHour).padStart(2, '0')}:00`,
                      `Peak departure: ${fullDays[data.peakDriveDay]} ${String(data.peakDriveHour).padStart(2, '0')}:00`
                    )
                  : copy('星期 × 时段出发频次分布', 'Departure frequency by weekday & hour')
                : copy(
                    `深夜谷电占比（23:00–07:00）：${formatted(data?.offPeakChargePct, 1)}%`,
                    `Off-peak share (23:00–07:00): ${formatted(data?.offPeakChargePct, 1)}%`
                  )}
          </small>
        </div>
        <Segment
          label={copy('切换驾驶和充电习惯', 'Habit mode')}
          value={mode}
          onChange={(v) => {
            setPicked(undefined);
            setMode(v);
          }}
          choices={[
            ['drive', copy('驾驶', 'Drives')],
            ['charge', copy('充电', 'Charges')],
          ]}
        />
      </div>

      {res.pending && !data ? (
        <div className="skeleton" style={{ height: 170 }} />
      ) : !hasData ? (
        <div className="notice">{copy('此时段暂无时段分布数据', 'No habit data in this period')}</div>
      ) : (
        <>
          <div className="habit-grid" role="grid" aria-label={copy('7乘24时段热力图', '7 by 24 punchcard heatmap')}>
            {days.map((label, dayIdx) => (
              <div key={dayIdx} style={{ display: 'contents' }}>
                <span className="habit-day" aria-hidden>
                  {label}
                </span>
                {Array.from({ length: 24 }, (_, hour) => {
                  const cell = lookup.get(`${dayIdx}-${hour}`);
                  const ratio = cell ? cell.count / maxCount : 0;
                  const pct = cell ? Math.round(20 + ratio * 76) : 0;
                  const isActive = picked?.day === dayIdx && picked?.hour === hour;
                  return (
                    <button
                      key={`${dayIdx}-${hour}`}
                      type="button"
                      className="habit-cell"
                      data-active={isActive || undefined}
                      aria-label={`${fullDays[dayIdx]} ${String(hour).padStart(2, '0')}:00 ${cell?.count ?? 0}`}
                      style={
                        cell
                          ? { background: `color-mix(in srgb, ${toneVar} ${pct}%, var(--soft))` }
                          : undefined
                      }
                      onMouseEnter={() => setPicked({ day: dayIdx, hour })}
                      onMouseLeave={() => setPicked(undefined)}
                      onFocus={() => setPicked({ day: dayIdx, hour })}
                      onBlur={() => setPicked(undefined)}
                      onClick={() => setPicked(isActive ? undefined : { day: dayIdx, hour })}
                    />
                  );
                })}
              </div>
            ))}
          </div>
          <div className="habit-hours" aria-hidden>
            <span />
            <span>00:00</span>
            <span>04:00</span>
            <span>08:00</span>
            <span>12:00</span>
            <span>16:00</span>
            <span>20:00</span>
          </div>
        </>
      )}
    </section>
  );
}
