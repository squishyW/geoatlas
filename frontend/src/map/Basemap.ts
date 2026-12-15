import type { StyleSpecification, FillLayerSpecification } from 'maplibre-gl';

export const streetStyle = 'https://tiles.openfreemap.org/styles/liberty';
export const BASEMAP_OPTIONS = {
  streets: {label:'Streets (Liberty)',url:streetStyle},
  light: {label:'Streets (Positron)',url:'https://tiles.openfreemap.org/styles/positron'},
  world: {label:'World reference',url:'https://demotiles.maplibre.org/style.json'},
  outline: {label:'Offline outline',url:null},
} as const;
export type BasemapMode=keyof typeof BASEMAP_OPTIONS;
export const BASEMAP_STARTUP_TIMEOUT=30_000;

export function basemapStyle(mode:BasemapMode,landUrl:string):string|StyleSpecification {
  return BASEMAP_OPTIONS[mode].url??bundledStyle(landUrl);
}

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

// The two OpenFreeMap styles use the same explicit OpenMapTiles water layer.
 // Repaint that geometry immediately above the scientific raster, while
 // keeping the original style, roads, labels and attribution intact.
export const WATER_COVER_PREFIX='geoatlas-water-cover-';
export function waterCoverLayers(mode:BasemapMode,layers:StyleSpecification['layers']):FillLayerSpecification[]{
  if(mode!=='streets'&&mode!=='light')return [];
  return layers.flatMap(layer=>{
    if(layer.type!=='fill'||layer['source-layer']!=='water'||layer.layout?.visibility==='none'||
       layer.id.startsWith(WATER_COVER_PREFIX)||layer.paint?.['fill-pattern'])return [];
    return [{...layer,id:WATER_COVER_PREFIX+layer.id,paint:{...layer.paint,'fill-opacity':1}}];
  });
}
