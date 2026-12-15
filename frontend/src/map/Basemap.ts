import type { StyleSpecification } from 'maplibre-gl';

export const streetStyle = 'https://tiles.openfreemap.org/styles/liberty';

// Keep roads, boundaries and labels above the scientific raster. The style
// provider's source attribution remains intact.
export function overlayAnchor(layers:readonly {id:string;type:string;'source-layer'?:string}[]):string|undefined{
  return layers.find(layer=>layer.type==='symbol'||layer.type==='line'&&/^(transportation|transportation_name|boundary)$/.test(layer['source-layer']??''))?.id;
}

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
