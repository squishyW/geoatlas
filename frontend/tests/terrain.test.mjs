import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLOBAL_GRID } from '../src/grid/GridDefinition.ts';
import { terrainParameter, bindTerrainRaster } from '../src/features/TerrainParameter.ts';
import { validateLandBundle } from '../src/layers/LandBundle.ts';

test('flatness and mountainousness use the same range evaluator', () => {
  const flat = terrainParameter('variability').compile({ min: 0, max: 30, tolerance: 20 });
  const rugged = terrainParameter('variability').compile({ min: 300, max: 2000, tolerance: 100 });
  assert.equal(flat(0), 1);
  assert.equal(flat(40), 0.5);
  assert.equal(flat(500), 0);
  assert.equal(rugged(500), 1);
  assert.equal(rugged(0), 0);
  for (const x of [NaN, Infinity, -1]) assert.equal(flat(x), null);
  assert.throws(() => terrainParameter('localRelief').compile({ min: -1, max: 50, tolerance: 0 }), RangeError);
});

test('terrain raster binding rejects wrong metric and preserves unknown', () => {
  const values = new Float32Array(GLOBAL_GRID.cellCount);
  values.set([20, 500, NaN]);
  const raster = { values, manifest: { id: 'etopo-2022-v1-60s-land-std', unit: 'm', grid: GLOBAL_GRID.definition } };
  const observation = { min: 0, max: 30, tolerance: 20 };
  const p = bindTerrainRaster(raster, 'variability', observation);
  assert.deepEqual([0,1,2].map(i => p.scoreAt(i)), [1,0,null]);
  assert.throws(() => bindTerrainRaster(raster, 'localRelief', observation));
});

test('extended bundle enforces paired and physically consistent metrics', () => {
  const raster = (id, unit, value) => ({ values: new Float32Array(GLOBAL_GRID.cellCount).fill(value), manifest: { id, unit, grid: GLOBAL_GRID.definition } });
  const elevation = raster('etopo-2022-v1-60s-land-mean', 'm', NaN);
  const fraction = raster('natural-earth-land-fraction', '1', 0);
  const variability = raster('etopo-2022-v1-60s-land-std', 'm', NaN);
  const localRelief = raster('etopo-2022-v1-60s-land-range', 'm', NaN);
  const bundle = { elevation, fraction, variability, localRelief };
  elevation.values[0] = 4000; fraction.values[0] = 1;
  variability.values[0] = 10; localRelief.values[0] = 30;
  validateLandBundle(bundle);
  assert.throws(() => validateLandBundle({ ...bundle, localRelief: undefined }), /Both terrain/);
  localRelief.values[0] = 5;
  assert.throws(() => validateLandBundle(bundle), /Invalid terrain values/);
  localRelief.values[0] = 30; variability.values[1] = 0;
  assert.throws(() => validateLandBundle(bundle), /Invalid terrain values/);
});
