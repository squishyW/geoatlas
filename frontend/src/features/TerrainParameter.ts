import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import type { ScalarRaster } from '../layers/ScalarRaster.ts';
import { bindParameter, type ParameterDefinition } from './Parameter.ts';
import { elevationParameter, type ElevationObservation } from './ElevationParameter.ts';

export type TerrainMetric = 'variability' | 'localRelief';

export const TERRAIN_METRICS = {
  variability: {
    id: 'terrain-variability', rasterId: 'etopo-2022-v1-60s-land-std',
    name: 'Elevation variability (standard deviation)',
    defaultObservation: { min: 0, max: 30, tolerance: 20 },
    displayMax: 500,
  },
  localRelief: {
    id: 'terrain-range', rasterId: 'etopo-2022-v1-60s-land-range',
    name: 'Local relief (max − min)',
    defaultObservation: { min: 0, max: 100, tolerance: 50 },
    displayMax: 2000,
  },
} as const;

export function terrainParameter(metric: TerrainMetric): ParameterDefinition<number, ElevationObservation> {
  const definition = TERRAIN_METRICS[metric];
  return {
    id: definition.id, name: definition.name,
    compile(observation) {
      if (observation.min < 0) throw new RangeError('Terrain variation cannot be negative');
      const evaluate = elevationParameter.compile(observation);
      return value => value < 0 ? null : evaluate(value);
    },
  };
}

export function bindTerrainRaster(raster: ScalarRaster, metric: TerrainMetric, observation: ElevationObservation) {
  if (raster.manifest.id !== TERRAIN_METRICS[metric].rasterId || raster.manifest.unit !== 'm' ||
      raster.values.length !== GLOBAL_GRID.cellCount ||
      Object.entries(GLOBAL_GRID.definition).some(([key, value]) =>
        raster.manifest.grid[key as keyof typeof GLOBAL_GRID.definition] !== value)) {
    throw new Error('Expected aligned terrain metric in metres');
  }
  return bindParameter(terrainParameter(metric), {
    grid: GLOBAL_GRID,
    readCell(index) {
      const value = raster.values[index];
      return Number.isFinite(value) && value >= 0 ? value : null;
    },
  }, observation);
}
