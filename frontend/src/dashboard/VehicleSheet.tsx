import { useState } from 'react';
import dayjs from 'dayjs';
import { useLocation, useNavigate } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { useSettingsStore } from '@/store/settings';
import { useTranslation } from '@/utils/i18n';
import { formatDistance, formatTemperature } from '@/utils/format';
import { Vehicle } from '@/vehicle/Vehicle';
import { catalog, previewPaints } from '@/vehicle/model';
import { paintName, paints, type Paint } from '@/vehicle/paint';
import { useVehicle } from './VehicleData';
import { blank, carName, useCopy, valid } from './format';
import { KeyValue, Sheet } from './UI';

export function VehicleSheet() {
  const { car, cars, body, primary: status, summary, inspect, paint } = useVehicle();
  const [preview, setPreview] = useState<Paint>();
  const shown = preview || paint;
  const { language, unit, setSelectedCarId } = useSettingsStore();
  const { t } = useTranslation(language);
  const copy = useCopy();
  const location = useLocation(),
    navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [reset, setReset] = useState(0);
  const [showVIN, reveal] = useState(false);
  const odo = status?.odometer || summary?.currentOdometer;
  const temp = (value?: number) => (valid(value) ? formatTemperature(value, unit) : blank);
  return (
    <Sheet
      title={copy('车辆详情', 'Vehicle details')}
      onClose={() => inspect(false)}
      className="vehicle-sheet"
    >
      {cars.data && cars.data.length > 1 && (
        <select
          aria-label={copy('选择车辆', 'Choose vehicle')}
          value={car?.id}
          onChange={(e) => {
            const path = location.pathname.match(/^\/(drives|charges)/);
            if (path) {
              const search = new URLSearchParams(location.search);
              search.delete('selected');
              search.delete('page');
              navigate({ pathname: path[0], search: search.toString() }, { replace: true });
            }
            reveal(false);
            setPreview(undefined);
            setSelectedCarId(Number(e.target.value));
          }}
        >
          {cars.data.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name || carName(c)}
            </option>
          ))}
        </select>
      )}
      <Vehicle
        className="vehicle-inspector"
        car={car}
        paint={shown}
        onAvailability={setReady}
        reset={reset}
      />
      {ready && (
        <div className="between">
          <small>{copy('横拖旋转 360°', 'Drag horizontally to rotate 360°')}</small>
          <button type="button" className="text-action row" onClick={() => setReset((n) => n + 1)}>
            <RotateCcw size={14} />
            {copy('复位', 'Reset')}
          </button>
        </div>
      )}
      {body && (
        <>
          <div className="finishes" role="group" aria-label={copy('车漆预览', 'Preview paint')}>
            {previewPaints(body, paint).map((id) => (
              <button
                key={id}
                type="button"
                aria-label={paintName(id, language)}
                aria-pressed={shown === id}
                onClick={() => setPreview(id === paint ? undefined : id)}
              >
                <i style={{ background: paints[id].swatch }} />
              </button>
            ))}
          </div>
          <div className="paint-status" aria-live="polite">
            {preview ? (
              <>
                <span>
                  {copy('试色', 'Preview')} · {paintName(preview, language)}
                </span>
                <button className="text-action" onClick={() => setPreview(undefined)}>
                  {copy('恢复原车颜色', 'Restore factory paint')}
                </button>
              </>
            ) : paint === 'neutral' ? (
              copy('未识别车漆，暂用中性灰展示', 'Paint unknown, showing neutral gray')
            ) : (
              copy('跟随 TeslaMate', 'From TeslaMate') + ' · ' + paintName(paint, language)
            )}
          </div>
        </>
      )}
      <h2>{car?.name || carName(car)}</h2>
      <p>{[carName(car), car?.marketingName, car?.trimBadging].filter(Boolean).join(' · ')}</p>
      {car?.vin && (
        <KeyValue label="VIN">
          <button onClick={() => reveal(!showVIN)} aria-label={copy('显示或隐藏 VIN', 'Show or hide VIN')}>
            {showVIN ? car.vin : '•••••••••' + car.vin.slice(-5)}
          </button>
        </KeyValue>
      )}
      {car?.exteriorColor && (
        <KeyValue label={copy('原车颜色', 'Exterior color')}>
          {paint === 'neutral' ? car.exteriorColor : paintName(paint, language)}
        </KeyValue>
      )}
      {status?.batteryTime && (
        <KeyValue label={copy('电量采样时间', 'Battery reading')}>
          {dayjs(status.batteryTime).format('YYYY/M/D HH:mm')}
        </KeyValue>
      )}
      <KeyValue label={t('odometer')}>{valid(odo) ? formatDistance(odo, unit) : blank}</KeyValue>
      <KeyValue label={copy('车内 / 车外', 'Inside / outside')}>
        {temp(status?.insideTemp ?? summary?.insideTemp)} /{' '}
        {temp(status?.outsideTemp ?? summary?.outsideTemp)}
      </KeyValue>
      <KeyValue label={copy('车锁', 'Lock')}>
        {status?.locked === undefined
          ? blank
          : status.locked
            ? copy('已锁车', 'Locked')
            : copy('未锁车', 'Unlocked')}
      </KeyValue>
      <KeyValue label={t('softwareVersion')}>{status?.softwareVersion || blank}</KeyValue>
      {summary?.isCharging && (
        <>
          <KeyValue label={copy('充电电压', 'Voltage')}>
            {valid(summary.chargingVoltage) ? summary.chargingVoltage + ' V' : blank}
          </KeyValue>
          <KeyValue label={copy('已充入', 'Added')}>
            {valid(summary.chargeEnergyAdded) ? summary.chargeEnergyAdded + ' kWh' : blank}
          </KeyValue>
        </>
      )}
      {body && (
        <small className="credit">
          {copy('车模与试色仅供参考', 'Model and colors for illustration')} · {catalog[body].author} ·{' '}
          <a href="/vehicle/CREDITS.txt" target="_blank" rel="noreferrer">
            {catalog[body].license === 'Tesla App'
              ? copy('App 资源 · 仅本机预览', 'App asset · Local preview')
              : catalog[body].license}
          </a>
        </small>
      )}
    </Sheet>
  );
}
