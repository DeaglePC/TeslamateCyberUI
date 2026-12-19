import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { MapCard, validLocation } from '@/components/MapCard';
import { formatted, useCopy } from '@/dashboard/format';
import type { ChargeLocationStat } from '@/types';

export function ChargeLocationHeatmap({ data }: { data: ChargeLocationStat[] }) {
  const copy = useCopy();
  const [all, showAll] = useState(false);
  const { ranked, points } = useMemo(() => {
    const ranked = [...data].sort((a, b) => b.totalEnergy - a.totalEnergy || b.count - a.count);
    const points = ranked
      .filter((p) => validLocation(p.latitude, p.longitude))
      .map((p) => ({
        latitude: p.latitude,
        longitude: p.longitude,
        count: p.count,
        value: p.totalEnergy,
        label: p.location,
      }));
    return { ranked, points };
  }, [data]);
  const peak = ranked[0]?.totalEnergy || 1;
  return (
    <>
      <div className="between">
        <h2>{copy('地点分布', 'Charging locations')}</h2>
        <small>
          {ranked.length}
          {copy(' 处', ranked.length === 1 ? ' place' : ' places')}
        </small>
      </div>
      {!!points.length && <MapCard heatmapData={points} />}
      {!ranked.length && <small>{copy('暂无充电地点数据', 'No charging locations available')}</small>}
      <ol className="place-ranking">
        {(all ? ranked : ranked.slice(0, 3)).map(({ location, totalEnergy, count }, i) => {
          const name = location && location !== 'Unknown' ? location : copy('未知地点', 'Unknown place');
          return (
            <li key={i}>
              <div className="between">
                <span title={name}>{name}</span>
                <small>
                  {count}
                  {copy(' 次', count === 1 ? ' visit' : ' visits')}
                </small>
                <b>
                  {formatted(totalEnergy, 1)} <small>kWh</small>
                </b>
              </div>
              <div className="place-track">
                <i style={{ width: Math.max(0, (totalEnergy / peak) * 100) + '%' }} />
              </div>
            </li>
          );
        })}
      </ol>
      {ranked.length > 3 && (
        <button type="button" className="text-action row" aria-expanded={all} onClick={() => showAll(!all)}>
          {all ? copy('收起地点', 'Show fewer places') : copy('查看全部地点', 'All locations')}{' '}
          <ChevronDown size={15} />
        </button>
      )}
    </>
  );
}
