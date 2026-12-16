import { lazy, Suspense, useState } from 'react';
import dayjs from 'dayjs';
import { Expand, MapPin, MapPinOff } from 'lucide-react';
import type { UniversalMapProps } from './UniversalMap';
import { useCopy, valid } from '@/dashboard/format';
import { Sheet } from '@/dashboard/UI';

function MapUnavailable() {
  const copy = useCopy();
  return (
    <div className="map-missing">
      <MapPinOff size={20} />
      {copy('地图资源未能加载', 'Map unavailable')}
    </div>
  );
}
const MapLayer = lazy(() =>
  import('./UniversalMap')
    .then((m) => ({ default: m.UniversalMap }))
    .catch(() => ({ default: MapUnavailable }))
);
export function validLocation(lat?: number, lon?: number) {
  return valid(lat) && valid(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0);
}
type MapProps = UniversalMapProps & { address?: string; timestamp?: string; home?: boolean };
export function MapCard({ address, timestamp, home = false, ...props }: MapProps) {
  const copy = useCopy();
  const [open, show] = useState(false);
  const route = !!props.positions?.length;
  const distribution = !!props.heatmapData?.length;
  const hasLocation = route || distribution || validLocation(props.marker?.latitude, props.marker?.longitude);
  const label = props.fenceRadius
    ? copy('地理围栏范围', 'Geofence area')
    : distribution
      ? copy('充电地点分布', 'Charging locations')
      : route
        ? copy('行程路线', 'Route')
        : copy('车辆位置', 'Location');
  const coords =
    hasLocation && props.marker
      ? props.marker.latitude.toFixed(5) + ', ' + props.marker.longitude.toFixed(5)
      : '';
  const title = address && address !== 'Unknown' ? address : coords || copy('暂无定位', 'No location');
  const body = (interactive: boolean) => (
    <Suspense fallback={<div className="skeleton map-placeholder" />}>
      <MapLayer {...props} interactive={interactive} />
    </Suspense>
  );
  return (
    <section className={home ? 'panel location' : 'detail-map'} aria-label={label} data-no-swipe>
      {hasLocation ? (
        <>
          {body(false)}
          <button className="expand-map" onClick={() => show(true)} aria-label={label}>
            <span className="grow-icon">
              <Expand size={16} />
            </span>
          </button>
        </>
      ) : (
        <div className="map-missing">
          <MapPinOff size={22} />
          {copy('暂无位置信息', 'No position available')}
        </div>
      )}
      {home && (
        <div className="map-caption">
          <div className="row">
            <MapPin size={17} />
            <b title={title}>{title}</b>
          </div>
          <small>
            {timestamp ? copy('定位于 ', 'Located ') + dayjs(timestamp).format('M/D HH:mm') : coords}
          </small>
        </div>
      )}
      {open && (
        <Sheet title={label} className="map-dialog" onClose={() => show(false)}>
          <div className="expanded-map">{body(true)}</div>
          <div className="map-bottom row">
            <MapPin size={16} />
            <b>{distribution ? label : title}</b>
          </div>
        </Sheet>
      )}
    </section>
  );
}
