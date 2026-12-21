import { statsApi } from '@/services/api';
import { useSettingsStore } from '@/store/settings';
import { currencySymbol } from '@/utils/locale';
import { useResource } from '@/dashboard/useResource';
import { blank, formatted, lengthUnit, useCopy, valid } from '@/dashboard/format';
import './metrics.css';

interface Props {
  carId: number;
  startDate?: string;
  endDate?: string;
}

export function ChargingMixCard({ carId, startDate, endDate }: Props) {
  const copy = useCopy();
  const { unit, currency: currencyCode } = useSettingsStore();
  const kmUnit = lengthUnit(unit);
  const currency = currencySymbol(currencyCode);

  const res = useResource(
    `charging-mix:${carId}:${startDate || ''}:${endDate || ''}`,
    (signal) => statsApi.getChargingMix(carId, startDate, endDate, signal)
  );
  const data = res.data;

  const acPct =
    data && data.totalEnergyAdded > 0 ? Math.round((data.acEnergyAdded / data.totalEnergyAdded) * 1000) / 10 : 0;
  const dcPct = data && data.totalEnergyAdded > 0 ? Math.max(0, Math.round((100 - acPct) * 10) / 10) : 0;

  const effPct =
    data && data.totalEnergyUsed > 0
      ? Math.min(100, Math.max(0, (data.totalEnergyAdded / data.totalEnergyUsed) * 100))
      : 0;
  const lossPct = Math.max(0, 100 - effPct);

  const costPer100 =
    valid(data?.costPer100Km) && data!.costPer100Km! > 0
      ? unit === 'imperial'
        ? data!.costPer100Km! * 1.60934
        : data!.costPer100Km!
      : null;

  return (
    <section className="panel metric-card charging-mix-card" aria-label={copy('AC/DC 结构与充电损耗', 'AC/DC mix and efficiency')}>
      <div className="metric-head">
        <div className="metric-head-copy">
          <h2>{copy('AC / DC 结构与用电账单', 'AC / DC mix & efficiency')}</h2>
          <small>{copy('快慢充占比、电网实耗损耗与百公里电费', 'AC/DC split, grid-to-battery loss & cost per 100')}</small>
        </div>
        {data && data.chargingEfficiencyPct > 0 && (
          <span className="tag charging">
            {copy('充电效率', 'Eff.')} {formatted(data.chargingEfficiencyPct, 1)}%
          </span>
        )}
      </div>

      {res.pending && !data ? (
        <div className="skeleton" style={{ height: 190 }} />
      ) : !data || data.totalCount === 0 ? (
        <div className="notice">{copy('此时段暂无充电账单数据', 'No charging mix data in this period')}</div>
      ) : (
        <>
          <div className="metric-kpi-row">
            <div className="metric-kpi">
              {valid(costPer100) ? `${currency}${formatted(costPer100, 2)}` : blank}
              <span className="unit">/ 100 {kmUnit}</span>
            </div>
            <div className="metric-meta">
              <span>
                {copy('综合单价', 'Avg')}{' '}
                <b>{valid(data.avgCostPerKwh) ? `${currency}${formatted(data.avgCostPerKwh, 2)}/kWh` : blank}</b>
              </span>
              <span>
                {copy('损耗电量', 'Loss')} <b>{formatted(data.energyLossKwh, 1)} kWh</b>
              </span>
            </div>
          </div>

          {/* AC vs DC Proportion Bar */}
          <div className="cat-bar" aria-label={copy('AC 与 DC 电量占比', 'AC vs DC energy split')}>
            {acPct > 0 && <span style={{ width: `${acPct}%`, background: 'var(--charge)' }} />}
            {dcPct > 0 && <span style={{ width: `${dcPct}%`, background: 'var(--drive)' }} />}
          </div>

          <div className="mix-split-grid">
            <div className="mix-tile">
              <div className="mix-tile-head">
                <span className="cat-legend-item">
                  <i className="cat-dot" style={{ background: 'var(--charge)' }} />
                  AC {copy('慢充', 'AC')} ({formatted(acPct, 0)}%)
                </span>
                <span>
                  {data.acCount} {copy('次', 'x')}
                </span>
              </div>
              <strong>
                {formatted(data.acEnergyAdded, 1)}
                <small>kWh</small>
              </strong>
              <small>
                {valid(data.acCostPerKwh)
                  ? `${currency}${formatted(data.acCostPerKwh, 2)}/kWh · ${currency}${formatted(data.acCost, 1)}`
                  : copy('未设置电价', 'Unpriced')}
              </small>
            </div>
            <div className="mix-tile">
              <div className="mix-tile-head">
                <span className="cat-legend-item">
                  <i className="cat-dot" style={{ background: 'var(--drive)' }} />
                  DC {copy('快充', 'DC')} ({formatted(dcPct, 0)}%)
                </span>
                <span>
                  {data.dcCount} {copy('次', 'x')}
                </span>
              </div>
              <strong>
                {formatted(data.dcEnergyAdded, 1)}
                <small>kWh</small>
              </strong>
              <small>
                {valid(data.dcCostPerKwh)
                  ? `${currency}${formatted(data.dcCostPerKwh, 2)}/kWh · ${currency}${formatted(data.dcCost, 1)}`
                  : copy('未设置电价', 'Unpriced')}
              </small>
            </div>
          </div>

          {/* Grid-to-battery energy flow */}
          {data.totalEnergyUsed > 0 && (
            <div className="flow-box">
              <div className="flow-labels">
                <span>
                  {copy('电网实耗', 'Grid used')} <b>{formatted(data.totalEnergyUsed, 1)} kWh</b>
                </span>
                <span>
                  {copy('充入电池', 'Added')} <b>{formatted(data.totalEnergyAdded, 1)} kWh</b> ·{' '}
                  {copy('损耗', 'Loss')} <b>{formatted(lossPct, 1)}%</b>
                </span>
              </div>
              <div className="flow-bar" aria-hidden>
                <i className="flow-added" style={{ width: `${effPct}%` }} />
                {lossPct > 0.2 && <i className="flow-loss" style={{ width: `${lossPct}%` }} />}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
