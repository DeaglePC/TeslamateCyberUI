import dayjs from 'dayjs';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { Sheet } from './UI';
import { useCopy } from './format';
import { datesFor, presets, useDateLabels, type Dates } from './dateRange';

export default function DateSheet({
  value,
  onChange,
  close,
  history = false,
}: {
  value: Dates;
  onChange: (dates: Dates) => void;
  close: () => void;
  history?: boolean;
}) {
  const copy = useCopy(),
    labels = useDateLabels();
  const [preset, choose] = useState(value.preset);
  const [start, from] = useState(dayjs(value.start).format('YYYY-MM-DD'));
  const [end, to] = useState(dayjs(value.end).format('YYYY-MM-DD'));
  const [hours, setHours] = useState(String(value.hours || 6));
  const apply = (next: Dates) => {
    onChange(next);
    close();
  };
  return (
    <Sheet title={copy('日期范围', 'Date range')} onClose={close}>
      <div className="date-grid">
        {presets
          .filter((id) => !history || id !== 'all')
          .map((id) => (
            <button
              key={id}
              aria-pressed={id === preset}
              onClick={() => {
                choose(id);
                if (id !== 'custom' && id !== 'lastNHours') apply(datesFor(id));
              }}
            >
              {labels[id]}
              {id === preset && <Check size={16} />}
            </button>
          ))}
      </div>
      {preset === 'lastNHours' && (
        <form
          className="date-form"
          onSubmit={(e) => {
            e.preventDefault();
            apply(datesFor('lastNHours', undefined, undefined, Number(hours)));
          }}
        >
          <label>
            {copy('小时数', 'Hours')}
            <input
              type="number"
              required
              min={1}
              max={99}
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </label>
          <button className="action primary">{copy('应用', 'Apply')}</button>
        </form>
      )}
      {preset === 'custom' && (
        <form
          className="date-form"
          onSubmit={(e) => {
            e.preventDefault();
            apply(datesFor('custom', start, end));
          }}
        >
          <label>
            {copy('开始', 'Start')}
            <input type="date" required value={start} max={end} onChange={(e) => from(e.target.value)} />
          </label>
          <label>
            {copy('结束', 'End')}
            <input
              type="date"
              required
              value={end}
              min={start}
              max={dayjs().format('YYYY-MM-DD')}
              onChange={(e) => to(e.target.value)}
            />
          </label>
          <button className="action primary" disabled={!start || !end || end < start}>
            {copy('应用', 'Apply')}
          </button>
        </form>
      )}
    </Sheet>
  );
}
