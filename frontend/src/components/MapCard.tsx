import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent } from 'react';
import dayjs from 'dayjs';
import { Expand, LocateFixed, MapPin, MapPinOff, Minus, Navigation, Plus } from 'lucide-react';
import type { MapController, UniversalMapProps } from './UniversalMap';
import { useCopy, valid } from '@/dashboard/format';
import { useSettingsStore } from '@/store/settings';
import { Sheet } from '@/dashboard/UI';
import { buildExternalMapLink, openExternalMapNative } from '@/utils/mapLinks';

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
type MapProps = UniversalMapProps & {
  address?: string;
  targetLabel?: string;
  timestamp?: string;
  home?: boolean;
};
export function MapCard({ address, targetLabel, timestamp, home = false, ...props }: MapProps) {
  const copy = useCopy();
  const { unit, mapType } = useSettingsStore();
  const [open, show] = useState(false);
  const [dialogReady, setDialogReady] = useState(false);
  const inlineMap = useRef<MapController | null>(null);
  const dialogMap = useRef<MapController | null>(null);
  useEffect(() => {
    if (!open) {
      setDialogReady(false);
      return;
    }
    const id = requestAnimationFrame(() => setDialogReady(true));
    return () => cancelAnimationFrame(id);
  }, [open]);
  const route = !!props.positions?.length;
  const hasSpeedRoute = !!props.positions?.some((p) => valid(p.speed) && p.speed > 0);
  const distribution = !!props.heatmapData?.length;
  const hasLocation = route || distribution || validLocation(props.marker?.latitude, props.marker?.longitude);
  const canInteract = !props.fenceRadius;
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
  const targetPoint = validLocation(props.marker?.latitude, props.marker?.longitude)
    ? props.marker
    : validLocation(props.endMarker?.latitude, props.endMarker?.longitude)
      ? props.endMarker
      : props.positions?.length
        ? (() => {
            const last = props.positions[props.positions.length - 1];
            return validLocation(last?.latitude, last?.longitude)
              ? { latitude: last.latitude, longitude: last.longitude }
              : undefined;
          })()
        : undefined;
  const externalLabel =
    targetLabel?.trim() && targetLabel !== 'Unknown'
      ? targetLabel.trim()
      : address && address !== 'Unknown'
        ? address.includes(' → ')
          ? address.split(' → ').pop()!.trim()
          : address
        : undefined;
  const externalLink = targetPoint
    ? buildExternalMapLink({ ...targetPoint, label: externalLabel }, mapType)
    : undefined;
  const openMapLabel =
    mapType === 'amap' ? copy('在高德地图中打开', 'Open in AMap') : copy('在地图 App 中打开', 'Open in Maps');
  const openMapShort = mapType === 'amap' ? copy('高德地图', 'AMap') : copy('打开地图', 'Open Maps');
  const isExternalHttps = !!externalLink?.href.startsWith('https://');
  const handleOpenExternal = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!externalLink) return;
    if (openExternalMapNative(externalLink.payload)) e.preventDefault();
  };
  const body = (interactive: boolean, scrollWheel: boolean, controllerRef: typeof inlineMap) => (
    <Suspense fallback={<div className="skeleton map-placeholder" />}>
      <MapLayer {...props} interactive={interactive} scrollWheel={scrollWheel} controllerRef={controllerRef} />
    </Suspense>
  );
  const controls = (controllerRef: typeof inlineMap, allowExpand: boolean) => (
    <div className="map-controls" data-no-swipe>
      {allowExpand && (
        <button
          type="button"
          className="map-ctrl expand-map"
          onClick={() => show(true)}
          aria-label={copy('放大查看', 'Expand') + ' ' + label}
          title={copy('全屏查看', 'Expand map')}
        >
          <Expand size={15} />
        </button>
      )}
      {externalLink && (
        <a
          className="map-ctrl map-open"
          href={externalLink.href}
          target={isExternalHttps ? '_blank' : undefined}
          rel={isExternalHttps ? 'noreferrer' : undefined}
          onClick={handleOpenExternal}
          aria-label={openMapLabel}
          title={openMapLabel}
        >
          <Navigation size={15} />
        </a>
      )}
      {(canInteract || !allowExpand) && (
        <>
          <div className="map-zoom" role="group" aria-label={copy('地图缩放', 'Map zoom')}>
            <button
              type="button"
              className="map-ctrl"
              onClick={() => controllerRef.current?.zoomIn()}
              aria-label={copy('放大地图', 'Zoom in')}
              title={copy('放大', 'Zoom in')}
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              className="map-ctrl"
              onClick={() => controllerRef.current?.zoomOut()}
              aria-label={copy('缩小地图', 'Zoom out')}
              title={copy('缩小', 'Zoom out')}
            >
              <Minus size={15} />
            </button>
          </div>
          <button
            type="button"
            className="map-ctrl"
            onClick={() => controllerRef.current?.reset()}
            aria-label={copy('复位视角', 'Reset map view')}
            title={copy('复位视角', 'Reset view')}
          >
            <LocateFixed size={15} />
          </button>
        </>
      )}
    </div>
  );
  return (
    <section className={home ? 'panel location' : 'detail-map'} aria-label={label} data-no-swipe>
      {hasLocation ? (
        <>
          {body(canInteract, false, inlineMap)}
          {controls(inlineMap, true)}
          {hasSpeedRoute && (
            <div className="map-legend" aria-hidden>
              <span>{copy('慢', 'Slow')}</span>
              <i className="map-legend-bar" />
              <span>{unit === 'imperial' ? '65+ mph' : '105+ km/h'}</span>
            </div>
          )}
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
          <div className="expanded-map">
            {dialogReady ? body(true, true, dialogMap) : <div className="skeleton map-placeholder" />}
            {controls(dialogMap, false)}
          </div>
          <div className="map-bottom between">
            <div className="row grow">
              <MapPin size={16} />
              <b>{distribution ? label : title}</b>
            </div>
            {externalLink && (
              <a
                className="pill map-open-pill"
                href={externalLink.href}
                target={isExternalHttps ? '_blank' : undefined}
                rel={isExternalHttps ? 'noreferrer' : undefined}
                onClick={handleOpenExternal}
                aria-label={openMapLabel}
              >
                <Navigation size={14} />
                {openMapShort}
              </a>
            )}
          </div>
        </Sheet>
      )}
    </section>
  );
}
