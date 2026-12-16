import { useMemo, useState, type CSSProperties } from 'react';
import dayjs from 'dayjs';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { DailyChargeStat } from '@/types';
import type { Dates } from '@/dashboard/dateRange';
import { formatted, useCopy } from '@/dashboard/format';

interface Props {
  data: DailyChargeStat[];
  range: Dates;
  onSelectDate: (date: string) => void;
}

// The server has already applied the range and grouped by local charging day.
// Jump directly between months with records, including across years.
export function ChargeCalendarHeatmap({ data, range, onSelectDate }: Props) {
  const copy = useCopy();
  const [choice, setChoice] = useState('');
  const { months, lookup, peak } = useMemo(() => {
    const lookup = new Map(data.map((d) => [d.date, d]));
    const months = Array.from(new Set(data.map((d) => d.date.slice(0, 7)))).sort();
    const peak = data.reduce((max, d) => Math.max(max, d.energyAdded), 1);
    return { months, lookup, peak };
  }, [data]);
  const month = months.includes(choice) ? choice : months[months.length - 1];
  const index = months.indexOf(month);
  const first = dayjs(month + '-01');
  const today = dayjs().format('YYYY-MM-DD');
  const from = range.start && dayjs(range.start).format('YYYY-MM-DD');
  const to = range.end ? dayjs(range.end).format('YYYY-MM-DD') : today;
  const dates = Array.from({ length: first.daysInMonth() }, (_, i) =>
    first.add(i, 'day').format('YYYY-MM-DD')
  );
  const total = dates.filter((d) => lookup.has(d)).length;
  const label = (s: string) =>
    dayjs(s + '-01')
      .locale('en')
      .format(copy('YYYY 年 M 月', 'MMMM YYYY'));
  const weekdays = copy('一 二 三 四 五 六 日', 'Mo Tu We Th Fr Sa Su').split(' ');
  return (
    <>
      <div className="between">
        <h2>{copy('充电日历', 'Charging calendar')}</h2>
        <small>{copy(`充电 ${total} 天`, total + (total === 1 ? ' day' : ' days'))} · kWh</small>
      </div>
      <div className="cal-nav between">
        <button
          type="button"
          className="icon-btn"
          disabled={!index}
          aria-label={copy('上一个充电月份', 'Previous charging month')}
          onClick={() => setChoice(months[index - 1])}
        >
          <ChevronLeft size={18} />
        </button>
        <div className="cal-month row">
          {label(month)}
          {months.length > 1 && (
            <>
              <ChevronDown size={14} aria-hidden />
              <select
                aria-label={copy('选择充电月份', 'Select charging month')}
                value={month}
                onChange={(e) => setChoice(e.target.value)}
              >
                {months.map((m) => (
                  <option value={m} key={m}>
                    {label(m)}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
        <button
          type="button"
          className="icon-btn"
          disabled={index === months.length - 1}
          aria-label={copy('下一个充电月份', 'Next charging month')}
          onClick={() => setChoice(months[index + 1])}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="cal-grid">
        {weekdays.map((d) => (
          <small key={d} aria-hidden>
            {d}
          </small>
        ))}
        {dates.map((date, i) => {
          const d = lookup.get(date);
          const style: CSSProperties = i === 0 ? { gridColumnStart: ((first.day() + 6) % 7) + 1 } : {};
          const current = date === today ? 'date' : undefined;
          if (!d)
            return (
              <span
                className="cal-day"
                style={style}
                key={date}
                aria-current={current}
                data-outside={(from && date < from) || date > to || undefined}
              >
                {i + 1}
              </span>
            );
          const description =
            date +
            ' · ' +
            d.count +
            copy(' 次充电', d.count === 1 ? ' session' : ' sessions') +
            ' · ' +
            formatted(d.energyAdded, 2) +
            ' kWh';
          const amount =
            d.energyAdded > 0 && d.energyAdded < 0.1
              ? '<0.1'
              : d.energyAdded.toFixed(d.energyAdded >= 99.95 ? 0 : 1);
          return (
            <button
              type="button"
              className="cal-day"
              key={date}
              aria-label={description}
              title={description}
              aria-current={current}
              onClick={() => onSelectDate(date)}
              style={
                {
                  ...style,
                  '--intensity': 12 + (23 * Math.max(0, d.energyAdded)) / peak + '%',
                } as CSSProperties
              }
            >
              {i + 1}
              <b>{amount}</b>
            </button>
          );
        })}
      </div>
    </>
  );
}
