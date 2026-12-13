import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import type { ScalarRaster } from '../layers/ScalarRaster.ts';
import { bindParameter, type ParameterDefinition } from './Parameter.ts';

export interface ElevationObservation {
  readonly min: number;
  readonly max: number;
  readonly tolerance: number;
}

// The same evaluator supports raw relief and land-only mean elevation.
export const elevationParameter: ParameterDefinition<number, ElevationObservation> = {
  id: 'surface-relief',
  name: 'Mean surface relief',
  compile({ min, max, tolerance }) {
    if (![min, max, tolerance].every(Number.isFinite) || min > max || tolerance < 0) {
      throw new RangeError('Expected finite ordered elevation bounds and nonnegative tolerance');
    }
    return value => {
      if (!Number.isFinite(value)) return null;
      if (value >= min && value <= max) return 1;
      if (tolerance === 0) return 0;
      const distance = value < min ? min - value : value - max;
      return Math.max(0, 1 - distance / tolerance);
    };
  },
};

export function bindElevationRaster(raster: ScalarRaster, observation: ElevationObservation) {
  if (!['etopo-2022-v1-60s-surface-mean', 'etopo-2022-v1-60s-land-mean'].includes(raster.manifest.id) || raster.manifest.unit !== 'm' ||
      raster.values.length !== GLOBAL_GRID.cellCount ||
      Object.entries(GLOBAL_GRID.definition).some(([key, value]) =>
        raster.manifest.grid[key as keyof typeof GLOBAL_GRID.definition] !== value)) {
    throw new Error('Expected aligned ETOPO surface relief in metres');
  }
  return bindParameter(elevationParameter, {
    grid: GLOBAL_GRID,
    readCell(index) {
      const value = raster.values[index];
      return Number.isFinite(value) ? value : null;
    },
  }, observation);
}
