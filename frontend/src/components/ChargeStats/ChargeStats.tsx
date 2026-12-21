import { useMemo } from 'react';
import type { ChargeStatsSummary } from '@/types';
import type { Dates } from '@/dashboard/dateRange';
import { useCopy } from '@/dashboard/format';
import { ChargeCalendarHeatmap } from './ChargeCalendarHeatmap';
import { ChargeLocationHeatmap } from './ChargeLocationHeatmap';
import { HabitHeatmapCard } from '@/dashboard/charts/HabitHeatmapCard';
import { useVehicle } from '@/dashboard/VehicleData';
import './charging.css';

interface Props {
  stats: ChargeStatsSummary;
  dates: Dates;
  onSelectDate: (date: string) => void;
}

export function ChargeStats({ stats, dates, onSelectDate }: Props) {
  const copy = useCopy();
  const { car } = useVehicle();
  const days = useMemo(() => (stats.dailyStats || []).filter((day) => day.count > 0), [stats]);
  return (
    <div className="space-y-4">
      <div className="charge-extras">
        <section className="panel charge-calendar">
          {days.length ? (
            <ChargeCalendarHeatmap data={days} range={dates} onSelectDate={onSelectDate} />
          ) : (
            <small>{copy('暂无每日充电数据', 'No daily charging data')}</small>
          )}
        </section>
        <section className="panel charge-locations">
          <ChargeLocationHeatmap data={stats.locationStats || []} />
        </section>
      </div>
      {car && (
        <HabitHeatmapCard carId={car.id} startDate={dates.start} endDate={dates.end} defaultMode="charge" />
      )}
    </div>
  );
}
