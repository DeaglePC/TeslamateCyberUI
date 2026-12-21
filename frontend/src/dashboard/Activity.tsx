import { ArrowRight, ChevronRight, Route, Zap } from 'lucide-react';
import dayjs from 'dayjs';
import { useSettingsStore } from '@/store/settings';
import { useCopy, distance, formatted, shortDay, lengthUnit, blank, valid } from './format';
import { formatDuration, formatCurrency } from '@/utils/format';
import type { Trip } from './VehicleData';
import { Metric } from './UI';

export function Activity({
  item,
  selected = false,
  showDay = false,
  onClick,
}: {
  item: Trip;
  selected?: boolean;
  showDay?: boolean;
  onClick: () => void;
}) {
  const { unit, language, currency } = useSettingsStore();
  const copy = useCopy();
  const drive = item.kind === 'drive';
  const stamp = dayjs(item.startDate).format('HH:mm');
  const fallback = copy('未知地点', 'Unknown place');
  const active = !item.endDate;
  return (
    <button
      type="button"
      className={`activity-row ${selected ? 'selected' : ''}`}
      onClick={onClick}
      aria-current={selected || undefined}
    >
      <i className={`act-icon ${item.kind}`}>{drive ? <Route size={17} /> : <Zap size={17} />}</i>
      <div className="act-body">
        <div className="act-title">
          {drive ? (
            <>
              <b>{item.startLocation || fallback}</b>
              <ArrowRight size={13} />
              <b>{item.endLocation || fallback}</b>
            </>
          ) : (
            <b>{item.location || fallback}</b>
          )}
        </div>
        <small>
          {showDay ? shortDay(item.startDate, language) + ' ' : ''}
          {stamp} ·{' '}
          {active ? (
            <em>{drive ? copy('驾驶中', 'Driving') : copy('充电中', 'Charging')}</em>
          ) : (
            formatDuration(item.durationMin, language)
          )}
          {!drive && item.chargeType ? ' · ' + item.chargeType : ''}
          {!drive && !active && !showDay && valid(item.cost)
            ? ' · ' + formatCurrency(item.cost, currency, language)
            : ''}
        </small>
      </div>
      <div className="row-val">
        <Metric
          value={drive ? formatted(distance(item.distance, unit), 1) : formatted(item.chargeEnergyAdded, 1)}
          unit={drive ? lengthUnit(unit) : 'kWh'}
        />
        <small>
          {item.startBatteryLevel ?? blank}% →{' '}
          {active && !item.endBatteryLevel ? blank : item.endBatteryLevel + '%'}
        </small>
      </div>
      <ChevronRight size={14} />
    </button>
  );
}
