import type { RangeFeature } from './FeatureRegistry.ts';
import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { bindParameter, type ParameterDefinition } from './Parameter.ts';
import { elevationParameter, type ElevationObservation } from './ElevationParameter.ts';
import type { RasterColor } from '../layers/ReliefTiles.ts';

export const PRECIPITATION_ID = 'chelsa-v2.1-bio12-1981-2010';
const precipitationParameter: ParameterDefinition<number, ElevationObservation> = {
  id: 'annual-precipitation', name: 'Annual precipitation',
  compile(observation) {
    if (observation.min < 0) throw new RangeError('Precipitation cannot be negative');
    const evaluate = elevationParameter.compile(observation);
    return value => value < 0 ? null : evaluate(value);
  },
};
const palette = [
  {value: 0, color: [202, 164, 99]},
  {value: 250, color: [239, 218, 154]},
  {value: 500, color: [183, 208, 142]},
  {value: 1000, color: [80, 163, 128]},
  {value: 2000, color: [44, 119, 164]},
  {value: 3000, color: [52, 62, 151], suffix: '+'},
] as const;
export function precipitationColor(value: number): RasterColor {
  if (!Number.isFinite(value) || value < 0) return [0,0,0,0];
  for (let i=1;i<palette.length;i++) {
    const a=palette[i-1], b=palette[i];
    if (value <= b.value) {
      const t=(value-a.value)/(b.value-a.value);
      return [Math.round(a.color[0]+t*(b.color[0]-a.color[0])),
        Math.round(a.color[1]+t*(b.color[1]-a.color[1])),
        Math.round(a.color[2]+t*(b.color[2]-a.color[2])),255];
    }
  }
  return [...palette[palette.length-1].color,255];
}
function preset(id: string, label: string, min: number, max: number, tolerance: number) {
  return {id,label,observation:{min,max,tolerance}};
}
export const precipitationFeature: RangeFeature = {
  kind: 'range', label: 'Annual precipitation', category: 'Climate', unit: 'mm/year',
  description: 'CHELSA 1981–2010 mean annual precipitation, including snow water equivalent. Rainfall classes are exploratory, not formal aridity classes.',
  datasetIds: [PRECIPITATION_ID],
  defaultEnabled: false, defaultObservation: {min:500,max:1000,tolerance:100},
  presets: [
    preset('very-dry','Very dry (hyper-arid rainfall)',0,100,25),
    preset('dry','Dry (arid rainfall)',100,250,50),
    preset('semi-arid','Semi-arid rainfall',250,500,75),
    preset('moderate','Moderately wet',500,1000,100),
    preset('humid','Humid',1000,2000,200),
    preset('very-humid','Very humid',2000,3000,300),
    preset('extremely-wet','Extremely wet',3000,10000,300),
  ],
  compile: o => precipitationParameter.compile(o),
  validate: o => { precipitationParameter.compile(o); },
  bind(raster, observation) {
    if (raster.manifest.id !== PRECIPITATION_ID || raster.manifest.unit !== 'mm/year' ||
        raster.values.length !== GLOBAL_GRID.cellCount ||
        Object.entries(GLOBAL_GRID.definition).some(([key,value]) =>
          raster.manifest.grid[key as keyof typeof GLOBAL_GRID.definition] !== value)) {
      throw new Error('Expected aligned CHELSA annual precipitation in mm/year');
    }
    return bindParameter(precipitationParameter, {grid:GLOBAL_GRID,
      readCell(index) { const v=raster.values[index]; return Number.isFinite(v) && v>=0 ? v : null; }}, observation);
  },
  rawColor: precipitationColor, legend: palette,
  formatValue: value => Math.round(value).toLocaleString() + ' mm/year',
};
