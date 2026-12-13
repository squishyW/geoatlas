import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';

export interface Location { lat: number; lon: number }
interface Props { onSelect: (location: Location) => void; onStatus: (status: string) => void }

export default function WorldMap({ onSelect, onStatus }: Props) {
  const container = useRef<HTMLDivElement>(null);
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
    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    map.on('load', () => onStatus('Basemap ready'));
    map.on('error', () => onStatus('Map resource failed to load; check your connection.'));
    map.on('click', event => onSelect({ lat: event.lngLat.lat, lon: event.lngLat.wrap().lng }));
    return () => map.remove();
  }, [onSelect, onStatus]);
  return <div ref={container} className="map" aria-label="Interactive world map" />;
}
