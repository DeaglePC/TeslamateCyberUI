import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useMemo, useState, type MutableRefObject } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, useMap, Tooltip, CircleMarker, Circle } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useSettingsStore } from '@/store/settings';
import { isOutOfChina, wgsToGcj } from '@/utils/geo';
import { getThemeColors } from '@/utils/theme';
import { DrivePosition, DriveTrack } from '@/types';
import { loadAMapSDK } from '@/services/amap';

function UseRaster({fallback}:{fallback:()=>void; light:boolean}){
    useEffect(fallback,[fallback]);
    return null;
}
const VectorTiles = lazy(()=>import('./VectorTiles').then(m=>({default:m.VectorTiles})).catch(()=>({default:UseRaster})));

// Fix for default marker icon in Leaflet
import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';

const DefaultIcon = L.icon({
    iconUrl: icon,
    shadowUrl: iconShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41]
});

L.Marker.prototype.options.icon = DefaultIcon;

export interface HeatmapPoint {
    latitude: number;
    longitude: number;
    count: number;
    value: number; // energy or other weight
    label?: string;
}

export interface MapController {
    zoomIn: () => void;
    zoomOut: () => void;
    reset: () => void;
}

export interface UniversalMapProps {
    cursor?: { latitude: number; longitude: number };
    interactive?: boolean;
    scrollWheel?: boolean;
    controllerRef?: MutableRefObject<MapController | null>;
    fenceRadius?: number; // meters, centered on the charging marker
    // For Path mode (Drive)
    positions?: DrivePosition[];
    // For Multi-track mode (multiple drives)
    tracks?: DriveTrack[];
    // For Single Point mode (Charge)
    marker?: {
        latitude: number;
        longitude: number;
    };
    // Explicit start/end markers (use drive detail's start/end coords for accuracy)
    startMarker?: {
        latitude: number;
        longitude: number;
    };
    endMarker?: {
        latitude: number;
        longitude: number;
    };
    // For Heatmap mode
    heatmapData?: HeatmapPoint[];
    className?: string;
}

// Speed-band palette aligned with CyberUI v3 tokens (mint -> blue -> periwinkle -> amber)
function speedBandColor(speedKmh: number): string {
    if (speedKmh < 30) return '#34d399';
    if (speedKmh < 70) return '#4da6ff';
    if (speedKmh < 105) return '#939fff';
    return '#f5ba59';
}

interface ColoredSegment<T> {
    color: string;
    points: T[];
}

function buildSpeedSegments<T>(
    positions: DrivePosition[],
    project: (p: DrivePosition) => T,
    fallbackColor: string
): ColoredSegment<T>[] {
    if (positions.length < 2) return [];
    const hasSpeed = positions.some((p) => Number.isFinite(p.speed) && p.speed > 0);
    if (!hasSpeed) return [{ color: fallbackColor, points: positions.map(project) }];

    const segments: ColoredSegment<T>[] = [];
    for (let i = 0; i < positions.length - 1; i++) {
        const avgSpeed = ((positions[i].speed || 0) + (positions[i + 1].speed || 0)) / 2;
        const color = speedBandColor(avgSpeed);
        const a = project(positions[i]);
        const b = project(positions[i + 1]);
        const prev = segments[segments.length - 1];
        if (prev && prev.color === color) {
            prev.points.push(b);
        } else {
            segments.push({ color, points: [a, b] });
        }
    }
    return segments;
}

// Generate colors for multiple tracks
function getTrackColor(index: number, totalTracks: number, baseColor: string): string {
    // For single track, use the base color
    if (totalTracks === 1) return baseColor;

    // Generate colors with varying hue based on index
    const hue = (index * 360 / totalTracks) % 360;
    return `hsl(${hue}, 70%, 50%)`;
}

// Helper to fit bounds and expose zoom/reset controller + Ctrl/Cmd wheel zoom
function BoundsFitter({
    positions,
    marker,
    heatmapData,
    fenceRadius,
    interactive,
    scrollWheel,
    controllerRef,
}: {
    positions?: [number, number][];
    marker?: [number, number];
    heatmapData?: [number, number][];
    fenceRadius?: number;
    interactive: boolean;
    scrollWheel: boolean;
    controllerRef?: MutableRefObject<MapController | null>;
}) {
    const map = useMap();
    const fit = useCallback((animate: boolean) => {
        if (positions && positions.length > 0) {
            map.fitBounds(positions, { padding: [32, 34], maxZoom: 16, animate });
        } else if (heatmapData && heatmapData.length > 0) {
            map.fitBounds(heatmapData, { padding: [40, 40], maxZoom: 16, animate });
        } else if (marker && fenceRadius) {
            map.fitBounds(L.latLng(marker).toBounds(2 * fenceRadius), { padding: [12, 12], maxZoom: 18, animate });
        } else if (marker) {
            map.setView(marker, 15, { animate });
        }
    }, [positions, marker, heatmapData, map, fenceRadius]);

    useLayoutEffect(() => {
        // Disconnect before DOM removal. A final zero-size resize otherwise queues a
        // MapLibre animation frame that runs after Leaflet has removed the layer.
        const container = map.getContainer();
        const observer = new ResizeObserver(() => {
            if (container.isConnected && container.clientWidth && container.clientHeight) {
                map.invalidateSize({ pan: false });
            }
        });
        observer.observe(container);
        return () => observer.disconnect();
    }, [map]);

    useEffect(() => {
        fit(false);
    }, [fit]);

    useEffect(() => {
        if (!controllerRef) return;
        controllerRef.current = {
            zoomIn: () => map.zoomIn(),
            zoomOut: () => map.zoomOut(),
            reset: () => fit(true),
        };
        return () => {
            controllerRef.current = null;
        };
    }, [controllerRef, map, fit]);

    useEffect(() => {
        if (!interactive || scrollWheel) return;
        const container = map.getContainer();
        let lastZoom = 0;
        const onWheel = (e: WheelEvent) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            const now = Date.now();
            if (now - lastZoom < 140) return;
            lastZoom = now;
            if (e.deltaY < 0) map.zoomIn();
            else if (e.deltaY > 0) map.zoomOut();
        };
        container.addEventListener('wheel', onWheel, { passive: false });
        return () => container.removeEventListener('wheel', onWheel);
    }, [map, interactive, scrollWheel]);

    return null;
}

export function UniversalMap({ cursor, interactive=true, scrollWheel=true, controllerRef, positions = [], tracks = [], marker, fenceRadius, startMarker, endMarker, heatmapData = [], className = '' }: UniversalMapProps) {
    const mapRef = useRef<HTMLDivElement>(null);
    const mapInstanceRef = useRef<unknown>(null);
    const { theme, amapKey, mapType, language } = useSettingsStore();
    const [failedKey,setFailedKey] = useState('');
    const [tileFailed,failTile] = useState(false);
    const loaded=useRef(false);
    const [raster,setRaster]=useState(!window.WebGL2RenderingContext);
    const fallback=useCallback(()=>setRaster(true),[]);
    const cursorRef = useRef<{show:()=>void;hide:()=>void;setCenter:(p:number[])=>void}>();
    const coarsePointer = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    const allowDrag = interactive && (scrollWheel || !coarsePointer);
    const allowBareWheel = interactive && scrollWheel;

    // Memoize inputs with lightweight structural signatures instead of JSON.stringify on every render
    const heatmapSignature = heatmapData.length
        ? `${heatmapData.length}:${heatmapData[0].latitude},${heatmapData[0].longitude},${heatmapData[0].value}:${heatmapData[heatmapData.length - 1].latitude},${heatmapData[heatmapData.length - 1].longitude},${heatmapData[heatmapData.length - 1].value}`
        : '';
    const stableHeatmapData = useMemo(() => heatmapData, [heatmapSignature]);
    const stablePositions = useMemo(() => positions, [
        positions.length,
        positions[0]?.latitude, positions[0]?.longitude,
        positions[positions.length - 1]?.latitude, positions[positions.length - 1]?.longitude,
    ]);
    const tracksSignature = tracks.length
        ? `${tracks.length}:${tracks[0]?.driveId}:${tracks[tracks.length - 1]?.driveId}:${tracks[0]?.positions?.length ?? 0}`
        : '';
    const stableTracks = useMemo(() => tracks, [tracksSignature]);
    const stableMarker = useMemo(() => marker, [marker?.latitude, marker?.longitude]);

    // Use global theme colors for consistency with DriveDetail page
    const themeColors = useMemo(() => getThemeColors(theme === 'cyber'?'dark':theme), [theme]);
    const colors = useMemo(() => ({
        primary: themeColors.chart[0],
        secondary: themeColors.chart?.[1] || themeColors.accent,  // Same as DriveDetail
        bg: themeColors.bg
    }), [themeColors]);

    // Strategy Determination - use stable refs
    const isPathMode = stablePositions.length > 0;
    const isMultiTrackMode = stableTracks.length > 0;
    const isMarkerMode = !!stableMarker;
    const isHeatmapMode = stableHeatmapData.length > 0;
    const hasData = isPathMode || isMultiTrackMode || isMarkerMode || isHeatmapMode;

    // Check location for China checking
    let checkLat = 0, checkLon = 0;
    if (isPathMode) { checkLat = stablePositions[0].latitude; checkLon = stablePositions[0].longitude; }
    else if (isMultiTrackMode && stableTracks[0]?.positions?.length > 0) {
        checkLat = stableTracks[0].positions[0].latitude;
        checkLon = stableTracks[0].positions[0].longitude;
    }
    else if (isMarkerMode && stableMarker) { checkLat = stableMarker.latitude; checkLon = stableMarker.longitude; }
    else if (isHeatmapMode && stableHeatmapData.length > 0) { checkLat = stableHeatmapData[0].latitude; checkLon = stableHeatmapData[0].longitude; }

    const isChina = hasData && !isOutOfChina(checkLat, checkLon);

    // 使用高德地图的条件：
    // 1. 用户选择了高德地图 (mapType === 'amap')
    // 2. 并且配置了高德地图 API Key
    // 3. 并且位置在中国境内（高德地图在境外数据不准确）
    const wantsAMap = mapType === 'amap' && !!amapKey && isChina;
    const useAmap = wantsAMap && failedKey !== amapKey;
    useEffect(()=>{if(!wantsAMap)setFailedKey('');},[wantsAMap]);

    // Leaflet Icons (memoized to avoid re-creating DivIcon objects on every render)
    const startIcon = useMemo(() => L.divIcon({
        className: 'start-marker',
        html: `<div style="background:${colors.primary};width:16px;height:16px;border-radius:50%;border:3px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8]
    }), [colors.primary]);

    const endIcon = useMemo(() => L.divIcon({
        className: 'end-marker',
        html: `<div style="background:${colors.secondary};width:16px;height:16px;border-radius:50%;border:3px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8]
    }), [colors.secondary]);

    const singleIcon = useMemo(() => L.divIcon({
        className: 'custom-marker',
        html: '<div class="location-pin"><svg width="18" height="18" viewBox="0 0 24 24" fill="white"><path d="M12 2 21 22 12 18 3 22Z"/></svg></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10],
    }), []);

    // Data prep
    const leafletPathPositions = useMemo(()=>stablePositions.map(p => [p.latitude, p.longitude] as [number, number]),[stablePositions]);
    const leafletSpeedSegments = useMemo(
        () => buildSpeedSegments(stablePositions, (p) => [p.latitude, p.longitude] as [number, number], colors.primary),
        [stablePositions, colors.primary]
    );
    const leafletMarkerPosition = useMemo(()=>stableMarker ? [stableMarker.latitude, stableMarker.longitude] as [number, number] : undefined,[stableMarker]);
    const leafletHeatmapPositions = useMemo(()=>stableHeatmapData.map(p => [p.latitude,p.longitude] as [number,number]),[stableHeatmapData]);

    // Use explicit start/end markers if provided, otherwise fall back to first/last positions
    const leafletStartMarker: [number, number] | undefined = startMarker
        ? [startMarker.latitude, startMarker.longitude]
        : leafletPathPositions.length > 0 ? leafletPathPositions[0] : undefined;
    const leafletEndMarker: [number, number] | undefined = endMarker
        ? [endMarker.latitude, endMarker.longitude]
        : leafletPathPositions.length > 0 ? leafletPathPositions[leafletPathPositions.length - 1] : undefined;

    // Multi-track data prep
    const leafletTracks = useMemo(() => stableTracks.map(track => ({
        driveId: track.driveId,
        startDate: track.startDate,
        positions: track.positions.map(p => [p.latitude, p.longitude] as [number, number])
    })), [stableTracks]);

    // Get all positions for bounds fitting in multi-track mode
    const allTrackPositions: [number, number][] = useMemo(
        () => leafletTracks.flatMap(t => t.positions),
        [leafletTracks]
    );

    let center: [number, number] = [0, 0];
    if (isPathMode && leafletPathPositions.length > 0) center = leafletPathPositions[0];
    else if (isMultiTrackMode && allTrackPositions.length > 0) center = allTrackPositions[0];
    else if (isMarkerMode && leafletMarkerPosition) center = leafletMarkerPosition;
    else if (isHeatmapMode && leafletHeatmapPositions.length > 0) center = leafletHeatmapPositions[0];

    // AMap Effect
    useEffect(() => {
        if (!useAmap || !mapRef.current || !amapKey || !hasData) return;

        let mounted = true;
        let cleanupWheel: (() => void) | undefined;

        const initMap = async () => {
            try {
                // Use cached SDK loader to avoid repeated API calls
                const AMap = await loadAMapSDK(amapKey);

                if (!mounted || !mapRef.current) return;

                // Compute initial GCJ-02 center & zoom BEFORE constructing AMap.Map
                // so the map opens directly on the target location with zero pan/fly animation.
                let initialCenter: [number, number] | undefined;
                let initialZoom = isMarkerMode && !fenceRadius ? 15 : 14;
                if (isPathMode && stablePositions.length > 0) {
                    const mid = stablePositions[Math.floor(stablePositions.length / 2)];
                    const [gLat, gLon] = wgsToGcj(mid.latitude, mid.longitude);
                    initialCenter = [gLon, gLat];
                } else if (isMultiTrackMode && stableTracks[0]?.positions?.length > 0) {
                    const first = stableTracks[0].positions[0];
                    const [gLat, gLon] = wgsToGcj(first.latitude, first.longitude);
                    initialCenter = [gLon, gLat];
                } else if (isMarkerMode && stableMarker) {
                    const [gLat, gLon] = wgsToGcj(stableMarker.latitude, stableMarker.longitude);
                    initialCenter = [gLon, gLat];
                    initialZoom = fenceRadius ? 16 : 15;
                } else if (isHeatmapMode && stableHeatmapData.length > 0) {
                    const [gLat, gLon] = wgsToGcj(stableHeatmapData[0].latitude, stableHeatmapData[0].longitude);
                    initialCenter = [gLon, gLat];
                }

                const map = new AMap.Map(mapRef.current, {
                    zoom: initialZoom,
                    ...(initialCenter ? { center: initialCenter } : {}),
                    mapStyle: theme === 'light' ? 'amap://styles/normal' : 'amap://styles/dark',
                    dragEnable: allowDrag,
                    zoomEnable: interactive,
                    scrollWheel: allowBareWheel,
                    doubleClickZoom: interactive,
                    touchZoom: interactive,
                    WebGLParams: {
                        preserveDrawingBuffer: true,
                    },
                });
                let applyView = (_immediately: boolean) => {};
                // Path Mode
                if (isPathMode) {
                    const path = stablePositions.map(p => {
                        const [gLat, gLon] = wgsToGcj(p.latitude, p.longitude);
                        return [gLon, gLat];
                    });

                    const speedSegments = buildSpeedSegments(
                        stablePositions,
                        (p) => {
                            const [gLat, gLon] = wgsToGcj(p.latitude, p.longitude);
                            return [gLon, gLat];
                        },
                        colors.primary
                    );
                    const polylines = speedSegments.map((seg) => new AMap.Polyline({
                        path: seg.points,
                        strokeColor: seg.color,
                        strokeWeight: 4,
                        strokeOpacity: 0.9,
                        lineJoin: 'round',
                        lineCap: 'round',
                    }));
                    if (polylines.length) map.add(polylines);

                    // Use explicit start/end markers if provided, otherwise use path endpoints
                    const startPos = startMarker
                        ? (() => { const [gLat, gLon] = wgsToGcj(startMarker.latitude, startMarker.longitude); return [gLon, gLat]; })()
                        : path[0];
                    const endPos = endMarker
                        ? (() => { const [gLat, gLon] = wgsToGcj(endMarker.latitude, endMarker.longitude); return [gLon, gLat]; })()
                        : path[path.length - 1];

                    const startMk = new AMap.Marker({
                        position: startPos,
                        content: `<div style="background:${colors.primary};width:16px;height:16px;border-radius:50%;border:3px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>`,
                        anchor: 'center',
                        offset: new AMap.Pixel(0, 0),
                    });

                    const endMk = new AMap.Marker({
                        position: endPos,
                        content: `<div style="background:${colors.secondary};width:16px;height:16px;border-radius:50%;border:3px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>`,
                        anchor: 'center',
                        offset: new AMap.Pixel(0, 0),
                    });

                    map.add([startMk, endMk]);
                    applyView = (immediately: boolean) => map.setFitView(null, immediately);
                    applyView(true);
                    const moving = new AMap.CircleMarker({center:path[0],radius:6,strokeColor:'#fff',strokeWeight:2,fillColor:colors.primary,fillOpacity:1,zIndex:200});
                    map.add(moving); moving.hide(); cursorRef.current=moving;
                }
                // Multi-track Mode
                else if (isMultiTrackMode) {
                    const polylines: unknown[] = [];
                    stableTracks.forEach((track, idx) => {
                        if (track.positions.length < 2) return;

                        const path = track.positions.map(p => {
                            const [gLat, gLon] = wgsToGcj(p.latitude, p.longitude);
                            return [gLon, gLat];
                        });

                        const trackColor = getTrackColor(idx, stableTracks.length, colors.primary);
                        const polyline = new AMap.Polyline({
                            path,
                            strokeColor: trackColor,
                            strokeWeight: 3,
                            strokeOpacity: 0.7,
                        });
                        polylines.push(polyline);
                    });
                    map.add(polylines);
                    applyView = (immediately: boolean) => map.setFitView(null, immediately);
                    applyView(true);
                }
                // Single Marker Mode
                else if (isMarkerMode && stableMarker) {
                    const [gLat, gLon] = wgsToGcj(stableMarker.latitude, stableMarker.longitude);
                    const center = [gLon, gLat];

                    const amapMarker = new AMap.Marker({
                        position: center,
                        offset: new AMap.Pixel(-10, -10),
                        content: `<div style="width: 20px; height: 20px; border-radius: 50%; background: ${colors.primary}; border: 3px solid white; box-shadow: 0 0 10px ${colors.primary};"></div>`,
                    });
                    if (fenceRadius) {
                        const fence = new AMap.Circle({center, radius:fenceRadius, strokeWeight:2,
                            strokeColor:colors.primary,fillColor:colors.primary,fillOpacity:0.18});
                        map.add([fence,new AMap.CircleMarker({center,radius:5,strokeColor:'#fff',strokeWeight:2,
                            fillColor:colors.primary,fillOpacity:1,zIndex:200})]);
                        applyView = (immediately: boolean) => map.setFitView([fence], immediately, [12, 12, 12, 12], 18);
                        applyView(true);
                    } else {
                        map.add(amapMarker);
                        applyView = (immediately: boolean) => map.setZoomAndCenter(15, center, immediately);
                    }
                }
                // Heatmap Mode (Circles)
                else if (isHeatmapMode) {
                    const circles = stableHeatmapData.map(p => {
                        const [gLat, gLon] = wgsToGcj(p.latitude, p.longitude);
                        // Scale radius by value (energy)
                        const radius = Math.max(10, Math.min(100, Math.sqrt(p.value) * 5));

                        return new AMap.CircleMarker({
                            center: [gLon, gLat],
                            radius: radius,
                            strokeColor: colors.primary,
                            strokeWeight: 1,
                            strokeOpacity: 0.5,
                            fillColor: colors.primary,
                            fillOpacity: 0.4,
                            zIndex: 10,
                            bubble: true,
                        });
                    });
                    map.add(circles);
                    applyView = (immediately: boolean) => map.setFitView(null, immediately);
                    applyView(true);
                }

                if (controllerRef) {
                    controllerRef.current = {
                        zoomIn: () => map.zoomIn(),
                        zoomOut: () => map.zoomOut(),
                        reset: () => applyView(false),
                    };
                }

                if (interactive && !allowBareWheel && mapRef.current) {
                    const host = mapRef.current;
                    let lastZoom = 0;
                    const onWheel = (e: WheelEvent) => {
                        if (!e.ctrlKey && !e.metaKey) return;
                        e.preventDefault();
                        const now = Date.now();
                        if (now - lastZoom < 140) return;
                        lastZoom = now;
                        if (e.deltaY < 0) map.zoomIn();
                        else if (e.deltaY > 0) map.zoomOut();
                    };
                    host.addEventListener('wheel', onWheel, { passive: false });
                    cleanupWheel = () => host.removeEventListener('wheel', onWheel);
                }

                mapInstanceRef.current = map;
                requestAnimationFrame(() => {
                    if (!mounted) return;
                    map.resize?.();
                    applyView(true);
                });
            } catch {
                if (mounted) setFailedKey(amapKey);
            }
        };

        initMap();

        return () => {
            mounted = false;
            cleanupWheel?.();
            if (controllerRef) controllerRef.current = null;
            cursorRef.current=undefined;
            if (mapInstanceRef.current) {
                // @ts-expect-error AMap destroy
                mapInstanceRef.current.destroy?.();
                mapInstanceRef.current = null;
            }
        };
    }, [useAmap, stablePositions, stableTracks, stableMarker, stableHeatmapData, amapKey, colors, theme, interactive, allowDrag, allowBareWheel, controllerRef, isPathMode, isMultiTrackMode, isMarkerMode, isHeatmapMode, fenceRadius]);

    useEffect(()=>{
        if (!cursor || !cursorRef.current) {cursorRef.current?.hide();return;}
        const [lat,lon]=wgsToGcj(cursor.latitude,cursor.longitude);
        cursorRef.current.setCenter([lon,lat]);
        cursorRef.current.show();
    }, [cursor]);

    if (!hasData) return null;

    if (useAmap) {
        return (
            <div
                ref={mapRef}
                className={`w-full h-full rounded-lg overflow-hidden ${allowDrag ? 'map-interactive' : ''} ${className}`}
                data-no-swipe
                data-map-container
            />
        );
    }

    return (
        <div
            className={`w-full h-full ${allowDrag ? 'map-interactive' : ''} ${className}`}
            data-no-swipe
            data-map-container
        >
            <MapContainer
                center={center}
                zoom={isMarkerMode && !fenceRadius ? 15 : 13}
                className="w-full h-full rounded-lg overflow-hidden"
                style={{ zIndex: 0 }}
                fadeAnimation={false} zoomAnimation={interactive}
                zoomControl={false} dragging={allowDrag} touchZoom={interactive} keyboard={interactive}
                scrollWheelZoom={allowBareWheel} doubleClickZoom={interactive}
                attributionControl={false}
            >
                {raster?<TileLayer
                    className="osm-raster"
                    eventHandlers={{
                      tileload:()=>{loaded.current=true;failTile(false);},
                      tileerror:()=>{if(!loaded.current)failTile(true);},
                    }}
                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                />:<Suspense fallback={null}><VectorTiles light={theme==='light'} fallback={fallback}/></Suspense>}

                {cursor && isPathMode && <CircleMarker center={[cursor.latitude,cursor.longitude]} radius={6} pathOptions={{color:'#fff',weight:2,fillColor:colors.primary,fillOpacity:1}}/>}
                {isPathMode && (
                    <>
                        {leafletSpeedSegments.map((seg, idx) => (
                            <Polyline
                                key={idx}
                                positions={seg.points}
                                pathOptions={{ color: seg.color, weight: 4.2, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }}
                            />
                        ))}
                        {leafletStartMarker && (
                            <Marker position={leafletStartMarker} icon={startIcon} keyboard={interactive} interactive={interactive} title={language==='zh'?'起点':'Start'}>
                                <Tooltip>{language==='zh'?'起点':'Start'}</Tooltip>
                            </Marker>
                        )}
                        {leafletEndMarker && (
                            <Marker position={leafletEndMarker} icon={endIcon} keyboard={interactive} interactive={interactive} title={language==='zh'?'终点':'Destination'}>
                                <Tooltip>{language==='zh'?'终点':'Destination'}</Tooltip>
                            </Marker>
                        )}
                        <BoundsFitter positions={leafletPathPositions} interactive={interactive} scrollWheel={allowBareWheel} controllerRef={controllerRef} />
                    </>
                )}

                {isMultiTrackMode && !isPathMode && (
                    <>
                        {leafletTracks.map((track, idx) => {
                            if (track.positions.length < 2) return null;
                            const trackColor = getTrackColor(idx, leafletTracks.length, colors.primary);
                            return (
                                <Polyline
                                    key={track.driveId}
                                    positions={track.positions}
                                    pathOptions={{ color: trackColor, weight: 3, opacity: 0.7 }}
                                />
                            );
                        })}
                        <BoundsFitter positions={allTrackPositions} interactive={interactive} scrollWheel={allowBareWheel} controllerRef={controllerRef} />
                    </>
                )}

                {isMarkerMode && !isPathMode && !isMultiTrackMode && leafletMarkerPosition && (
                    <>
                        {fenceRadius ? <>
                            <Circle center={leafletMarkerPosition} radius={fenceRadius} interactive={false}
                                pathOptions={{color:colors.primary,weight:2,fillOpacity:0.18}}/>
                            <CircleMarker center={leafletMarkerPosition} radius={5} interactive={false}
                                pathOptions={{color:'#fff',weight:2,fillColor:colors.primary,fillOpacity:1}}/>
                        </> : <Marker position={leafletMarkerPosition} icon={singleIcon} keyboard={false} interactive={false} title={language==='zh'?'位置':'Location'} />}
                        <BoundsFitter marker={leafletMarkerPosition} fenceRadius={fenceRadius} interactive={interactive} scrollWheel={allowBareWheel} controllerRef={controllerRef} />
                    </>
                )}

                {isHeatmapMode && !isPathMode && !isMultiTrackMode && heatmapData.map((p, i) => (
                    <CircleMarker
                        key={i}
                        center={[p.latitude, p.longitude]}
                        pathOptions={{
                            color: colors.primary,
                            fillColor: colors.primary,
                            fillOpacity: 0.4,
                            weight: 1
                        }}
                        radius={Math.max(5, Math.min(30, Math.sqrt(p.value)))}
                    >
                        <Tooltip>
                            <div className="text-sm">
                                <div className="font-bold">{p.label}</div>
                                <div>{p.count} charges</div>
                                <div>{p.value.toFixed(1)} kWh</div>
                            </div>
                        </Tooltip>
                    </CircleMarker>
                ))}
                {isHeatmapMode && <BoundsFitter heatmapData={leafletHeatmapPositions} interactive={interactive} scrollWheel={allowBareWheel} controllerRef={controllerRef} />}

            </MapContainer>
            <div className="map-credits">
                {!raster&&<><a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">© OpenMapTiles</a> · </>}
                <a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
            </div>
            {(tileFailed||wantsAMap)&&<small className="map-message">{tileFailed?(language==='zh'?'底图暂不可用':'Tiles unavailable'):(language==='zh'?'高德不可用，已切换地图':'AMap unavailable, using OSM')}</small>}
        </div>
    );
}
