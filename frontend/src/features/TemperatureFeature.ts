import type { RangeFeature } from './FeatureRegistry.ts';
import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { bindParameter, type ParameterDefinition } from './Parameter.ts';
import { elevationParameter, type ElevationObservation } from './ElevationParameter.ts';
import type { RasterColor } from '../layers/ReliefTiles.ts';

export const TEMPERATURE_ID = 'chelsa-v2.1-bio1-1981-2010';
const temperatureParameter: ParameterDefinition<number, ElevationObservation> = {
  id: 'annual-temperature', name: 'Mean annual temperature',
  compile(observation) {
    return elevationParameter.compile(observation);
  },
};
const palette = [
  {value: -50, color: [72, 48, 132]},
  {value: -25, color: [58, 91, 174]},
  {value: 0, color: [111, 188, 219]},
  {value: 10, color: [181, 216, 151]},
  {value: 20, color: [246, 213, 112]},
  {value: 30, color: [233, 124, 66]},
  {value: 40, color: [169, 43, 52]},
] as const;
export function temperatureColor(value: number): RasterColor {
  if (!Number.isFinite(value)) return [0,0,0,0];
  if (value <= palette[0].value) return [...palette[0].color,255];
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
export const temperatureFeature: RangeFeature = {
  kind: 'range', label: 'Mean annual temperature', category: 'Climate', unit: '°C',
  description: 'CHELSA 1981–2010 mean annual near-surface air temperature. Not current weather or seasonal extremes. Presets are exploratory, not formal climate zones.',
  datasetIds: [TEMPERATURE_ID],
  defaultEnabled: false, defaultObservation: {min:5,max:15,tolerance:3},
  presets: [
    preset('polar-cold','Extremely cold',-100,-20,5),
    preset('very-cold','Very cold',-20,-5,3),
    preset('cold','Cold',-5,5,3),
    preset('cool','Cool',5,10,2),
    preset('mild','Mild',10,15,2),
    preset('warm','Warm',15,22,3),
    preset('hot','Hot',22,28,2),
    preset('very-hot','Very hot',28,70,2),
    preset('temperate-range','Cool to mild',5,15,3),
  ],
  compile: o => { const evaluate = temperatureParameter.compile(o); return v => v < -100 || v > 70 ? null : evaluate(v); },
  validate: o => { temperatureParameter.compile(o); },
  bind(raster, observation) {
    if (raster.manifest.id !== TEMPERATURE_ID || raster.manifest.unit !== '°C' ||
        raster.values.length !== GLOBAL_GRID.cellCount ||
        Object.entries(GLOBAL_GRID.definition).some(([key,value]) =>
          raster.manifest.grid[key as keyof typeof GLOBAL_GRID.definition] !== value)) {
      throw new Error('Expected aligned CHELSA mean annual temperature in °C');
    }
    return bindParameter(temperatureParameter, {grid:GLOBAL_GRID,
      readCell(index) { const v=raster.values[index]; return Number.isFinite(v) && v >= -100 && v <= 70 ? v : null; }}, observation);
  },
  rawColor: temperatureColor, legend: palette,
  formatValue: value => value.toFixed(1) + ' °C',
};
