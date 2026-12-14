import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { encodeSmoothTile, SMOOTH_MAX_ZOOM } from '../layers/SmoothTiles';
import { encodeRasterTile, RELIEF_MAX_ZOOM, TILE_SIZE, type RasterOverlay } from '../layers/ReliefTiles';

export interface Location { lat: number; lon: number }
interface Props {
  onSelect: (location: Location) => void;
  onStatus: (status: string) => void;
  overlay: RasterOverlay | null;
  opacity: number;
}
const LAYER = 'geoatlas-relief';
let protocolCounter = 0;

export default function WorldMap({ onSelect, onStatus, overlay, opacity }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [readyMap, setReadyMap] = useState<maplibregl.Map | null>(null);

  useEffect(() => {
    if (!container.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: 'https://demotiles.maplibre.org/style.json',
        center: [0, 20], zoom: 1.4, minZoom: 0,
        renderWorldCopies: false,
      });
    } catch {
      onStatus('Map initialization failed. Check WebGL support.');
      return;
    }
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    map.on('load', () => { setReadyMap(map); onStatus('Basemap ready'); });
    map.on('error', event => onStatus('Map error: ' + event.error.message));
    map.on('click', event => onSelect({ lat: event.lngLat.lat, lon: event.lngLat.wrap().lng }));
    return () => { mapRef.current = null; map.remove(); };
  }, [onSelect, onStatus]);

  useEffect(() => {
    const map = readyMap;
    if (!map || mapRef.current !== map || !overlay) return;
    const protocol = 'geoatlasrelief' + (++protocolCounter);
    maplibregl.addProtocol(protocol, async (params, abortController) => {
      const match = params.url.match(/\/([0-9]+)\/([0-9]+)\/([0-9]+)$/);
      if (!match) throw new Error('Invalid GeoAtlas tile URL');
      abortController.signal.throwIfAborted();
      const [z,x,y] = match.slice(1).map(Number);
      const coarse = () => overlay.smooth
        ? encodeSmoothTile(overlay.smooth,overlay.colorAt,z,x,y)
        : encodeRasterTile(overlay.colorAt,z,x,y,Math.max(RELIEF_MAX_ZOOM,overlay.detail?.maxZoom??0));
      let data:ArrayBuffer;
      if(overlay.detail && z>=overlay.detail.minZoom && z<=overlay.detail.maxZoom){
        try{data=await overlay.detail.loadTile(z,x,y,abortController.signal);}
        catch(error){
          abortController.signal.throwIfAborted();
          onStatus('Native tile unavailable; coarse fallback: '+(error instanceof Error?error.message:String(error)));
          data=await coarse();
        }
      }else data=await coarse();
      abortController.signal.throwIfAborted();
      return { data };
    });
    const dispose = () => {
      if (mapRef.current === map) {
        if (map.getLayer(LAYER)) map.removeLayer(LAYER);
        if (map.getSource(LAYER)) map.removeSource(LAYER);
      }
      maplibregl.removeProtocol(protocol);
    };
    try {
      map.addSource(LAYER, {
        type: 'raster', tiles: [protocol + '://tiles/{z}/{x}/{y}'],
        tileSize: TILE_SIZE, maxzoom: Math.max(overlay.detail?.maxZoom ?? 0, overlay.smooth ? SMOOTH_MAX_ZOOM : RELIEF_MAX_ZOOM),
        attribution: overlay.attribution,
      });
      const firstSymbol = map.getStyle().layers.find(layer => layer.type === 'symbol');
      map.addLayer({
        id: LAYER, type: 'raster', source: LAYER,
        paint: { 'raster-opacity': 0.8, 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
      }, firstSymbol?.id);
    } catch (error) {
      dispose();
      onStatus(error instanceof Error ? error.message : 'Raster overlay failed');
      return;
    }
    return dispose;
  }, [readyMap, overlay, onStatus]);

  useEffect(() => {
    if (readyMap && mapRef.current === readyMap && readyMap.getLayer(LAYER)) {
      readyMap.setPaintProperty(LAYER, 'raster-opacity', opacity);
    }
  }, [readyMap, overlay, opacity]);

  return <div ref={container} className="map" aria-label="Interactive world map" />;
}
