import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet';
import 'maplibre-gl/dist/maplibre-gl.css';

// OpenFreeMap uses OpenStreetMap data. Leaflet owns the camera and all
// interactive overlays, so switching the tile source never changes a route.
export function VectorTiles({ light, fallback }: { light: boolean; fallback: () => void }) {
  const map = useMap();
  useEffect(() => {
    let layer: ReturnType<typeof maplibreGL> | undefined;
    let loaded = false;
    const timeout = window.setTimeout(() => {
      if (!loaded) fallback();
    }, 8000);
    try {
      const style = 'https://tiles.openfreemap.org/styles/' + (light ? 'positron' : 'dark');
      layer = maplibreGL({
        style,
        attributionControl: false,
        interactive: false,
        canvasContextAttributes: { preserveDrawingBuffer: true, powerPreference: 'low-power' },
      });
      layer.addTo(map);
      const scene = layer.getMaplibreMap();
      scene.once('load', () => {
        loaded = true;
        clearTimeout(timeout);
      });
      scene.on('error', (e) => {
        if (!loaded && (!scene.getStyle() || ('sourceId' in e && e.sourceId === 'openmaptiles'))) fallback();
      });
    } catch {
      // Leaflet registers the layer before MapLibre creates the WebGL context.
      // If that fails, the plugin's normal onRemove would dereference a missing
      // scene and leave the broken layer registered when switching pages.
      if (layer && map.hasLayer(layer) && !layer.getMaplibreMap()) {
        layer.onRemove = function () {
          this.getContainer()?.remove();
          return this;
        };
        map.removeLayer(layer);
      }
      fallback();
    }
    return () => {
      clearTimeout(timeout);
      if (layer && map.hasLayer(layer)) map.removeLayer(layer);
    };
  }, [map, light, fallback]);
  return null;
}
