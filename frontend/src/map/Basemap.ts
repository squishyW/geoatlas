import type { StyleSpecification } from 'maplibre-gl';

export const demoStyle = 'https://demotiles.maplibre.org/style.json';

export function bundledStyle(landUrl: string): StyleSpecification {
  return {
    version: 8,
    sources: {
      land: { type: 'geojson', data: landUrl, attribution: 'Made with Natural Earth' },
    },
    layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': '#cbdde5' } },
      { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#edeae1' } },
    ],
  };
}
