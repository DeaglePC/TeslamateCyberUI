import { lazy, Suspense, useCallback, useEffect, useRef, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, useMap, Tooltip, CircleMarker, Circle } from 'react-leaflet';
import L from 'leaflet';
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

export interface UniversalMapProps {
    cursor?: { latitude: number; longitude: number };
    interactive?: boolean;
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

// Generate colors for multiple tracks
function getTrackColor(index: number, totalTracks: number, baseColor: string): string {
    // For single track, use the base color
    if (totalTracks === 1) return baseColor;

    // Generate colors with varying hue based on index
    const hue = (index * 360 / totalTracks) % 360;
    return `hsl(${hue}, 70%, 50%)`;
}

// Helper to fit bounds
function BoundsFitter({ positions, marker, heatmapData, fenceRadius }: { positions?: [number, number][]; marker?: [number, number]; heatmapData?: [number, number][]; fenceRadius?: number }) {
    const map = useMap();
    useEffect(() => {
        const observer = new ResizeObserver(() => map.invalidateSize({pan: false}));
        observer.observe(map.getContainer());
        return () => observer.disconnect();
    }, [map]);
    useEffect(() => {
        if (positions && positions.length > 0) {
            map.fitBounds(positions, { padding: [32, 34], maxZoom: 16, animate:false });
        } else if (heatmapData && heatmapData.length > 0) {
            map.fitBounds(heatmapData, { padding: [40, 40], maxZoom: 16 });
        } else if (marker && fenceRadius) {
            map.fitBounds(L.latLng(marker).toBounds(2 * fenceRadius), {padding:[12,12],maxZoom:18,animate:false});
        } else if (marker) {
            map.setView(marker, 15, {animate:false});
        }
    }, [positions, marker, heatmapData, map, fenceRadius]);
    return null;
}

export function UniversalMap({ cursor, interactive=true, positions = [], tracks = [], marker, fenceRadius, startMarker, endMarker, heatmapData = [], className = '' }: UniversalMapProps) {
    const mapRef = useRef<HTMLDivElement>(null);
    const mapInstanceRef = useRef<unknown>(null);
    const { theme, amapKey, mapType, language } = useSettingsStore();
    const [failedKey,setFailedKey] = useState('');
    const [tileFailed,failTile] = useState(false);
    const loaded=useRef(false);
    const [raster,setRaster]=useState(!window.WebGL2RenderingContext);
    const fallback=useCallback(()=>setRaster(true),[]);
    const cursorRef = useRef<{show:()=>void;hide:()=>void;setCenter:(p:number[])=>void}>();

    // Memoize heatmapData to avoid unnecessary re-renders when data content is the same
    const stableHeatmapData = useMemo(() => heatmapData, [JSON.stringify(heatmapData)]);
    const stablePositions = useMemo(() => positions, [
        positions.length,
        positions[0]?.latitude, positions[0]?.longitude,
        positions[positions.length - 1]?.latitude, positions[positions.length - 1]?.longitude,
    ]);
    const stableTracks = useMemo(() => tracks, [JSON.stringify(tracks)]);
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

    // Leaflet Icons
    const startIcon = L.divIcon({
        className: 'start-marker',
        html: `<div style="background:${colors.primary};width:16px;height:16px;border-radius:50%;border:3px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8]
    });

    const endIcon = L.divIcon({
        className: 'end-marker',
        html: `<div style="background:${colors.secondary};width:16px;height:16px;border-radius:50%;border:3px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8]
    });

    const singleIcon = L.divIcon({
        className: 'custom-marker',
        html: '<div class="location-pin"><svg width="18" height="18" viewBox="0 0 24 24" fill="white"><path d="M12 2 21 22 12 18 3 22Z"/></svg></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10],
    });

    // Data prep
    const leafletPathPositions = useMemo(()=>stablePositions.map(p => [p.latitude, p.longitude] as [number, number]),[stablePositions]);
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
    const leafletTracks = tracks.map(track => ({
        driveId: track.driveId,
        startDate: track.startDate,
        positions: track.positions.map(p => [p.latitude, p.longitude] as [number, number])
    }));

    // Get all positions for bounds fitting in multi-track mode
    const allTrackPositions: [number, number][] = leafletTracks.flatMap(t => t.positions);

    let center: [number, number] = [0, 0];
    if (isPathMode && leafletPathPositions.length > 0) center = leafletPathPositions[0];
    else if (isMultiTrackMode && allTrackPositions.length > 0) center = allTrackPositions[0];
    else if (isMarkerMode && leafletMarkerPosition) center = leafletMarkerPosition;
    else if (isHeatmapMode && leafletHeatmapPositions.length > 0) center = leafletHeatmapPositions[0];

    // AMap Effect
    useEffect(() => {
        if (!useAmap || !mapRef.current || !amapKey || !hasData) return;

        let mounted = true;

        const initMap = async () => {
            try {
                // Use cached SDK loader to avoid repeated API calls
                const AMap = await loadAMapSDK(amapKey);

                if (!mounted || !mapRef.current) return;

                const map = new AMap.Map(mapRef.current, {
                    zoom: 14,
                    mapStyle: theme === 'light' ? 'amap://styles/normal' : 'amap://styles/dark',
                    dragEnable: interactive, zoomEnable: interactive,
                    WebGLParams: {
                        preserveDrawingBuffer: true,
                    },
                });

                if (interactive && AMap.ToolBar) map.addControl(new AMap.ToolBar());
                // Path Mode
                if (isPathMode) {
                    const path = stablePositions.map(p => {
                        const [gLat, gLon] = wgsToGcj(p.latitude, p.longitude);
                        return [gLon, gLat];
                    });

                    const polyline = new AMap.Polyline({
                        path,
                        strokeColor: colors.primary,
                        strokeWeight: 4,
                        strokeOpacity: 0.8,
                    });
                    map.add(polyline);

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
                    map.setFitView();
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
                    map.setFitView();
                }
                // Single Marker Mode
                else if (isMarkerMode && stableMarker) {
                    const [gLat, gLon] = wgsToGcj(stableMarker.latitude, stableMarker.longitude);
                    const center = [gLon, gLat];
                    map.setZoomAndCenter(15, center);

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
                        map.setFitView([fence],true,[12,12,12,12],18);
                    } else map.add(amapMarker);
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
                    map.setFitView();
                }

                mapInstanceRef.current = map;
            } catch {
                if (mounted) setFailedKey(amapKey);
            }
        };

        initMap();

        return () => {
            mounted = false;
            cursorRef.current=undefined;
            if (mapInstanceRef.current) {
                // @ts-expect-error AMap destroy
                mapInstanceRef.current.destroy?.();
                mapInstanceRef.current = null;
            }
        };
    }, [useAmap, stablePositions, stableTracks, stableMarker, stableHeatmapData, amapKey, colors, theme, interactive, isPathMode, isMultiTrackMode, isMarkerMode, isHeatmapMode, fenceRadius]);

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
                className={`w-full h-full rounded-lg overflow-hidden ${className}`}
                data-no-swipe
                data-map-container
            />
        );
    }

    return (
        <div
            className={`w-full h-full ${className}`}
            data-no-swipe
            data-map-container
        >
            <MapContainer
                center={center}
                zoom={13}
                className="w-full h-full rounded-lg overflow-hidden"
                style={{ zIndex: 0 }}
                fadeAnimation={false} zoomAnimation={interactive}
                zoomControl={interactive} dragging={interactive} touchZoom={interactive} keyboard={interactive}
                scrollWheelZoom={interactive} doubleClickZoom={interactive}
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
                        <Polyline
                            positions={leafletPathPositions}
                            pathOptions={{ color: colors.primary, weight: 4, opacity: 0.8 }}
                        />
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
                        <BoundsFitter positions={leafletPathPositions} />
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
                        <BoundsFitter positions={allTrackPositions} />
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
                        <BoundsFitter marker={leafletMarkerPosition} fenceRadius={fenceRadius} />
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
                {isHeatmapMode && <BoundsFitter heatmapData={leafletHeatmapPositions} />}

            </MapContainer>
            <div className="map-credits">
                {!raster&&<><a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">© OpenMapTiles</a> · </>}
                <a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
            </div>
            {(tileFailed||wantsAMap)&&<small className="map-message">{tileFailed?(language==='zh'?'底图暂不可用':'Tiles unavailable'):(language==='zh'?'高德不可用，已切换地图':'AMap unavailable, using OSM')}</small>}
        </div>
    );
}
