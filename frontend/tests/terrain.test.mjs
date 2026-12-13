import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLOBAL_GRID } from '../src/grid/GridDefinition.ts';
import { terrainParameter, bindTerrainRaster } from '../src/features/TerrainParameter.ts';
import { OBSERVATION_PRESETS, matchingPreset } from '../src/features/ObservationPresets.ts';
import { elevationParameter } from '../src/features/ElevationParameter.ts';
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

test('all named presets have unique metric-local IDs and valid observations', () => {
  for (const [metric, presets] of Object.entries(OBSERVATION_PRESETS)) {
    assert.equal(new Set(presets.map(p => p.id)).size, presets.length);
    for (const p of presets) {
      const evaluate = (metric === 'elevation' ? elevationParameter : terrainParameter(metric)).compile(p.observation);
      assert.equal(evaluate(p.observation.min), 1);
      assert.equal(evaluate(p.observation.max), 1);
      assert.equal(matchingPreset(metric, { ...p.observation }), p);
    }
  }
});

test('named terrain thresholds are metric-specific and edits become custom', () => {
  const flat = matchingPreset('variability', { min: 0, max: 30, tolerance: 20 });
  assert.equal(flat.id, 'flat');
  assert.equal(matchingPreset('localRelief', flat.observation), undefined);
  assert.equal(matchingPreset('variability', { ...flat.observation, tolerance: 21 }), undefined);
  assert.equal(matchingPreset('localRelief', { min: 0, max: 50, tolerance: 25 }).id, 'very-flat');
  assert.equal(matchingPreset('elevation', { min: 500, max: 1500, tolerance: 200 }).id, 'mid-altitude');
});
