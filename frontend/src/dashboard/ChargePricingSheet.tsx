import { useState, type FormEvent } from 'react';
import { isAxiosError } from 'axios';
import { MapPin, MapPinOff, Scan, X } from 'lucide-react';
import { MapCard, validLocation } from '@/components/MapCard';
import { chargeApi } from '@/services/api';
import { useSettingsStore } from '@/store/settings';
import { formatCurrency } from '@/utils/format';
import { currencyUnit } from '@/utils/locale';
import type { ChargeDetail, ChargePricing, PricingChange } from '@/types';
import { useResource } from './useResource';
import { Notice, Sheet } from './UI';
import { formatted, valid, useCopy } from './format';

interface Props {
  charge: ChargeDetail;
  onClose: () => void;
  onSaved: () => void;
}

const statusOf = (error: unknown) => (isAxiosError(error) ? error.response?.status : undefined);
const cleanDecimal = (s: string) => s.trim().replace(/[，。,]/g, '.');
const decimal = (s: string) => (s === '' ? null : Number(s));
const isRate = (s: string) => s === '' || (/^(?:\d+|\d*\.\d{1,4})$/.test(s) && Number(s) < 10000);
const isCost = (s: string) => s === '' || (/^(?:\d+|\d*\.\d{1,2})$/.test(s) && Number(s) < 1e8);

export function ChargePricingSheet({ charge, onClose, onSaved }: Props) {
  const copy = useCopy();
  const [saving, busy] = useState(false);
  const pricing = useResource(
    'pricing/' + charge.id,
    (signal) => chargeApi.getPricing(charge.id, signal),
    0,
    false,
    false
  );
  const status = statusOf(pricing.error);
  const unavailable =
    status === 403
      ? copy('此服务器的充电记录为只读。', 'Charges on this server are read-only.')
      : status === 404
        ? copy('未找到这笔充电或服务器版本过旧。', 'Charge missing or server update required.')
        : copy('无法载入围栏与电价，请检查服务器连接。', 'Unable to load prices. Check the connection.');
  return (
    <Sheet
      title={copy('围栏与电价', 'Fence & pricing')}
      className="pricing-sheet"
      onClose={onClose}
      closeDisabled={saving}
    >
      {pricing.pending ? (
        <Notice text={copy('读取中…', 'Loading…')} loading />
      ) : pricing.error || !pricing.data ? (
        <Notice text={unavailable} retry={pricing.refresh} />
      ) : (
        <PricingForm
          charge={charge}
          initial={pricing.data}
          onSaved={onSaved}
          reload={pricing.refresh}
          saving={saving}
          busy={busy}
        />
      )}
    </Sheet>
  );
}

function PricingForm({
  charge,
  initial,
  onSaved,
  reload,
  saving,
  busy,
}: {
  charge: ChargeDetail;
  initial: ChargePricing;
  onSaved: () => void;
  reload: () => void;
  saving: boolean;
  busy: (value: boolean) => void;
}) {
  const copy = useCopy();
  const { currency, language } = useSettingsStore();
  const unitLabel = currencyUnit(currency, language);
  const { fence, sourceLocation, latitude, longitude, active, sessionCost, originalCost } = initial;
  const hasGPS = validLocation(latitude ?? undefined, longitude ?? undefined);
  const place = sourceLocation && sourceLocation !== 'Unknown' ? sourceLocation : '';
  const suggested = place.split(/[,，]/)[0].trim();
  const [enabled, enable] = useState(!!fence);
  const [name, setName] = useState(fence?.name ?? (suggested.length <= 32 ? suggested : ''));
  const [radius, setRadius] = useState(String(fence?.radius ?? 100));
  const [rate, setRate] = useState(String(fence?.pricePerKwh ?? ''));
  const [amount, setAmount] = useState(String(sessionCost ?? ''));
  const [confirmRemove, confirm] = useState(false);
  const [failure, fail] = useState<number>();
  const price = decimal(rate),
    cost = decimal(amount);
  const remove = !!fence && !enabled;
  const minRadius = Math.max(20, Math.ceil(fence?.distanceMeters ?? 0));
  const radiusOk = /^\d+$/.test(radius) && Number(radius) >= minRadius && Number(radius) <= 5000;
  const nameOk = name.trim().length > 0 && Array.from(name.trim()).length <= 64 && !/\p{Cc}/u.test(name);
  const fenceChanged =
    enabled &&
    (name.trim() !== fence?.name || Number(radius) !== fence?.radius || price !== fence?.pricePerKwh);
  const hasChanges = fenceChanged || remove || cost !== sessionCost;
  const ready =
    hasChanges &&
    (!remove || confirmRemove) &&
    isCost(amount) &&
    (!enabled || (hasGPS && nameOk && radiusOk && isRate(rate)));
  const { metered, billableEnergy: energy } = initial;
  const estimate =
    enabled && isRate(rate) && price != null && valid(energy) && energy >= 0
      ? Number((energy * price).toPrecision(12))
      : null;
  const effective = cost ?? originalCost ?? estimate;
  const error =
    failure === 409
      ? copy(
          '这笔记录已在别处更新。请重新载入，再确认价格。',
          'This record changed. Reload to check the new price.'
        )
      : failure === 403
        ? copy('服务器没有保存电价设置的权限。', 'The server cannot save pricing settings.')
        : failure === 400
          ? copy('请检查围栏范围和金额。', 'Check the radius and amounts.')
          : copy(
              '保存失败，输入已保留。请检查连接后重试。',
              'Unable to save. Check the connection and retry.'
            );
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!ready || saving || failure === 409) return;
    const change: PricingChange = { revision: initial.revision };
    if (remove) change.removeFence = true;
    if (fenceChanged) change.fence = { name: name.trim(), radius: Number(radius), pricePerKwh: price };
    if (cost !== sessionCost) {
      if (cost == null) change.clearSessionCost = true;
      else change.sessionCost = cost;
    }
    busy(true);
    fail(undefined);
    try {
      await chargeApi.savePricing(charge.id, change);
      onSaved();
    } catch (e) {
      fail(statusOf(e) ?? 0);
    } finally {
      busy(false);
    }
  }
  return (
    <form className="cfg-form pricing-form" onSubmit={save} noValidate>
      <div className="pricing-address row">
        {hasGPS ? <MapPin size={17} /> : <MapPinOff size={17} />}
        <span title={place}>{place || copy('未知地点', 'Unknown place')}</span>
      </div>
      <fieldset disabled={saving}>
        {hasGPS ? (
          <>
            <button
              type="button"
              className="fence-switch row"
              role="switch"
              aria-checked={enabled}
              onClick={() => {
                enable(!enabled);
                confirm(false);
              }}
            >
              <Scan size={18} />
              {copy('地理围栏', 'Geofence')}
              <span className="appearance-switch" aria-hidden />
            </button>
            {enabled ? (
              <>
                <label>
                  <span>{copy('围栏名称', 'Fence name')}</span>
                  <span className="cfg-input">
                    <input
                      name="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={64}
                      placeholder={copy('例如，家或公司', 'Home or work')}
                      aria-invalid={!nameOk}
                    />
                  </span>
                </label>
                <div className="fence-fields">
                  <label>
                    <span>{copy('半径', 'Radius')}</span>
                    <span className="cfg-input">
                      <input
                        inputMode="numeric"
                        name="radius"
                        value={radius}
                        onChange={(e) => setRadius(e.target.value.trim())}
                        aria-invalid={!radiusOk}
                        maxLength={5}
                        required
                      />
                      m
                    </span>
                  </label>
                  <label>
                    <span>{copy('充电单价', 'Energy price')}</span>
                    <span className="cfg-input">
                      <input
                        inputMode="decimal"
                        name="price"
                        value={rate}
                        onChange={(e) => setRate(cleanDecimal(e.target.value))}
                        aria-invalid={!isRate(rate)}
                        maxLength={12}
                        placeholder={copy('可选', 'Optional')}
                      />
                      {unitLabel}/kWh
                    </span>
                  </label>
                </div>
                {!nameOk && <small role="alert">{copy('请填写围栏名称。', 'Enter a fence name.')}</small>}
                {!radiusOk && (
                  <small role="alert">
                    {copy('半径范围为 ', 'Radius must be ')}
                    {minRadius}–5000 m
                  </small>
                )}
                {!isRate(rate) && (
                  <small role="alert">
                    {copy(
                      '请输入 0 至 9999.9999 的单价，最多 4 位小数。',
                      'Enter 0 to 9999.9999 with up to 4 decimals.'
                    )}
                  </small>
                )}
                <MapCard
                  marker={{
                    latitude: fence?.latitude ?? latitude!,
                    longitude: fence?.longitude ?? longitude!,
                  }}
                  fenceRadius={radiusOk ? Number(radius) : (fence?.radius ?? 100)}
                  address={name.trim() || place}
                />
                <small>
                  {copy(
                    '围栏内所有车辆的历史和后续充电都显示此名称。单价只补算缺少费用的记录。',
                    'The name applies to past and future charges for all cars in this area. The rate fills in missing costs only.'
                  )}
                </small>
              </>
            ) : remove ? (
              <label className="remove-fence">
                <input type="checkbox" checked={confirmRemove} onChange={(e) => confirm(e.target.checked)} />
                {copy(
                  '确认删除围栏「' + fence.name + '」。所有车辆将取消此名称和电价，已填的实付金额保留。',
                  'Remove “' + fence.name + '” and its rate for all cars. Payments will be kept.'
                )}
              </label>
            ) : (
              <small>
                {copy(
                  '以本次充电位置为中心，设置地点名称和每度电的价格。',
                  'Give this location a name and a rate per kWh.'
                )}
              </small>
            )}
          </>
        ) : (
          <small>{copy('缺少定位，无法建立围栏。', 'No position available for a geofence.')}</small>
        )}
        {!active ? (
          <div className="single-payment">
            <label>
              <span>{copy('本次实付', 'Payment for this charge')}</span>
              <span className="cfg-input">
                <input
                  inputMode="decimal"
                  name="cost"
                  value={amount}
                  onChange={(e) => setAmount(cleanDecimal(e.target.value))}
                  aria-invalid={!isCost(amount)}
                  maxLength={13}
                  placeholder={copy('留空使用原费用或估算值', 'Use original or estimated cost')}
                />
                {amount !== '' && (
                  <button
                    type="button"
                    className="clear-price"
                    aria-label={copy('清除本次实付', 'Clear payment')}
                    onClick={() => setAmount('')}
                  >
                    <X size={16} />
                  </button>
                )}
                {unitLabel}
              </span>
            </label>
            {!isCost(amount) ? (
              <small role="alert">
                {copy(
                  '请输入非负金额，最多 8 位整数和 2 位小数。',
                  'Enter up to 8 whole digits and 2 decimals.'
                )}
              </small>
            ) : (
              <div className="price-preview between" aria-live="polite">
                <small>
                  {cost != null
                    ? copy('仅用于这笔充电', 'Only this charge')
                    : originalCost != null
                      ? copy('TeslaMate 原费用', 'TeslaMate cost')
                      : estimate != null
                        ? copy(metered ? '用电量 ' : '充入量 ', metered ? 'Metered ' : 'Added ') +
                          formatted(energy, 2) +
                          ' kWh × ' +
                          rate
                        : copy('尚未计费', 'No price yet')}
                </small>
                {effective != null && <b>{formatCurrency(effective, currency, language)}</b>}
              </div>
            )}
          </div>
        ) : (
          <small>{copy('充电结束后可填写本次实付。', 'Enter a payment after charging ends.')}</small>
        )}
      </fieldset>
      {failure !== undefined && (
        <div role="alert">
          {error}
          {failure === 409 && (
            <button type="button" className="text-action" onClick={reload}>
              {copy('重新载入', 'Reload')}
            </button>
          )}
        </div>
      )}
      <div className="pricing-save">
        <small>
          {copy(
            '电价设置单独保存，TeslaMate 原始记录保持不变。',
            'Pricing is saved separately. TeslaMate records stay unchanged.'
          )}
        </small>
        <button
          type="submit"
          disabled={!ready || saving || failure === 409}
          className={'action ' + (remove ? 'danger' : 'primary')}
        >
          {saving
            ? copy('保存中…', 'Saving…')
            : remove
              ? copy('删除围栏并保存', 'Remove fence and save')
              : copy('保存', 'Save')}
        </button>
      </div>
    </form>
  );
}
