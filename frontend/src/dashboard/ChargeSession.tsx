import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, MapPin, SlidersHorizontal } from 'lucide-react';
import dayjs from 'dayjs';
import { formatCurrency } from '@/utils/format';
import { useSettingsStore } from '@/store/settings';
import type { ChargeDetail } from '@/types';
import { blank, useCopy, valid } from './format';
import { ChargePricingSheet } from './ChargePricingSheet';

function Station({ location }: { location: string }) {
  const copy = useCopy();
  const [open, toggle] = useState(false);
  const address = location && location !== 'Unknown' ? location : copy('未知地点', 'Unknown location');
  const [name, ...parts] = address.split(/[,，]\s*/).filter(Boolean);
  const expandable = parts.length > 0 || address.length > 26;
  const content = (
    <>
      <MapPin size={18} aria-hidden />
      <span>
        <strong>{name || address}</strong>
        {parts.length > 0 && <small>{parts.join(copy('，', ', '))}</small>}
      </span>
      {expandable && <ChevronDown size={16} aria-hidden />}
    </>
  );
  return expandable ? (
    <button className="charge-place" type="button" aria-expanded={open} onClick={() => toggle(!open)}>
      {content}
    </button>
  ) : (
    <div className="charge-place">{content}</div>
  );
}

function Level({ value }: { value: number }) {
  if (!valid(value) || value < 0 || value > 100) return <b>{blank}</b>;
  return (
    <b className="row session-level">
      <i aria-hidden>
        <span style={{ width: value + '%' }} />
      </i>
      {value}%
    </b>
  );
}

export function ChargeSession({ charge, after }: { charge: ChargeDetail; after: number }) {
  const copy = useCopy();
  const start = dayjs(charge.startDate);
  const end = charge.endDate ? dayjs(charge.endDate) : undefined;
  const crossesDay = end && !end.isSame(start, 'day');
  return (
    <div className="charge-session">
      <Station location={charge.location} />
      <ol className="charge-timeline">
        <li>
          <span>{copy('开始充电', 'Started')}</span>
          <time dateTime={charge.startDate}>{start.format('HH:mm')}</time>
          <Level value={charge.startBatteryLevel} />
        </li>
        <li>
          <span>{end ? copy('充电结束', 'Finished') : copy('当前电量', 'Current')}</span>
          {end ? (
            <time dateTime={charge.endDate}>
              {end.format('HH:mm')}
              {crossesDay && (
                <small>
                  {end.isSame(start.add(1, 'day'), 'day') ? copy('次日', 'Next day') : end.format('M/D')}
                </small>
              )}
            </time>
          ) : (
            <time>{copy('现在', 'Now')}</time>
          )}
          <Level value={after} />
        </li>
      </ol>
    </div>
  );
}

export function ChargeBill({
  charge,
  eta,
  onChange,
}: {
  charge: ChargeDetail;
  eta?: number;
  onChange: () => void;
}) {
  const copy = useCopy();
  const { currency, language } = useSettingsStore();
  const [open, setOpen] = useState(false);
  const { state, pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (state?.editCharge !== charge.id) return;
    setOpen(true);
    navigate(pathname + search, { replace: true, state: { fromDashboard: true } });
  }, [state, charge.id, navigate, pathname, search]);
  const active = !charge.endDate;
  const label = active
    ? copy('预计结束', 'Est. end')
    : charge.costSource === 'fence'
      ? copy('估算费用', 'Estimated cost')
      : charge.costSource === 'session'
        ? copy('实付费用', 'Paid')
        : copy('充电费用', 'Cost');
  const price = active
    ? valid(eta)
      ? dayjs()
          .add(eta * 60, 'minute')
          .format('HH:mm')
      : blank
    : valid(charge.cost)
      ? formatCurrency(charge.cost, currency, language)
      : copy('未设置', 'Not set');
  const unset = !active && !valid(charge.cost);
  return (
    <>
      <div className="between charge-info">
        <span>
          {label}
          <b className={unset ? 'unset' : undefined}>{price}</b>
        </span>
        <button type="button" className="edit-pricing text-action row" onClick={() => setOpen(true)}>
          <SlidersHorizontal size={16} />
          {copy('围栏与电价', 'Fence & pricing')}
        </button>
      </div>
      {open && (
        <ChargePricingSheet
          charge={charge}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            onChange();
          }}
        />
      )}
    </>
  );
}
