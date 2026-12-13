import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGlobalGrid, GLOBAL_GRID } from '../src/grid/GridDefinition.ts';
import { bindParameter } from '../src/features/Parameter.ts';
import { elevationParameter, bindElevationRaster } from '../src/features/ElevationParameter.ts';
import { defaultInferenceStrategy, weightedArithmetic, weightedGeometric } from '../src/engine/Inference.ts';

const obs = { min: 500, max: 1500, tolerance: 200 };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12);

test('range is inclusive and tolerance falls linearly on both sides', () => {
  const score = elevationParameter.compile(obs);
  for (const x of [500, 1000, 1500]) assert.equal(score(x), 1);
  for (const x of [400, 1600]) assert.equal(score(x), 0.5);
  for (const x of [299, 300, 1700, 1701]) assert.equal(score(x), 0);
});
test('strict range, negative elevations and missing values', () => {
  const score = elevationParameter.compile({ min: -100, max: 0, tolerance: 0 });
  assert.equal(score(-50), 1);
  assert.equal(score(1), 0);
  for (const x of [NaN, Infinity, -Infinity]) assert.equal(score(x), null);
});
test('invalid observations are rejected on binding', () => {
  for (const o of [{ ...obs, min: 2000 }, { ...obs, tolerance: -1 }, { ...obs, max: Infinity }]) {
    assert.throws(() => elevationParameter.compile(o), RangeError);
  }
});
test('universal parameter supports non-numeric data and propagates missing data', () => {
  const grid = createGlobalGrid(90);
  let compilations = 0;
  const parameter = { id: 'soil', name: 'Soil', compile: target => {
    compilations++;
    return rgb => rgb[0] === target ? 1 : 0;
  }};
  const source = { grid, readCell: i => [[180, 90, 40], [80, 90, 100], null][i] ?? null };
  const bound = bindParameter(parameter, source, 180);
  assert.deepEqual([0, 1, 2].map(i => bound.scoreAt(i)), [1, 0, null]);
  assert.equal(compilations, 1);
  for (const i of [-1, grid.cellCount, 0.5]) assert.throws(() => bound.scoreAt(i), RangeError);
  const invalid = bindParameter({ ...parameter, compile: () => () => 2 }, source, 180);
  assert.throws(() => invalid.scoreAt(0), RangeError);
});
test('bind real raster format without copying values; reject incompatible raster', () => {
  const values = new Float32Array(GLOBAL_GRID.cellCount);
  values.set([500, 400, NaN, -200]);
  const raster = { values, manifest: { id: 'etopo-2022-v1-60s-surface-mean', unit: 'm', grid: GLOBAL_GRID.definition } };
  const p = bindElevationRaster(raster, obs);
  assert.deepEqual([0, 1, 2, 3].map(i => p.scoreAt(i)), [1, 0.5, null, 0]);
  assert.throws(() => bindElevationRaster({ ...raster, manifest: { ...raster.manifest, unit: 'km' } }, obs));
  assert.throws(() => bindElevationRaster({ ...raster, manifest: { ...raster.manifest, grid: { ...GLOBAL_GRID.definition, west: -179 } } }, obs));
});
test('weighted arithmetic ignores unknown evidence, but reports coverage', () => {
  const e = [{ score: 0.8, weight: 2 }, { score: 0.2, weight: 1 }, { score: null, weight: 3 }];
  const result = weightedArithmetic(e);
  close(result.compatibility, 0.6); close(result.coverage, 0.5);
  assert.equal(defaultInferenceStrategy, weightedArithmetic);
});
test('weighted geometric penalizes weak matches and preserves known zero', () => {
  close(weightedGeometric([{ score: 1, weight: 1 }, { score: 0.25, weight: 1 }]).compatibility, 0.5);
  assert.deepEqual(weightedGeometric([{ score: 0, weight: 1 }, { score: null, weight: 1 }]), { compatibility: 0, coverage: 0.5 });
});
test('all unknown, no active evidence and invalid weights', () => {
  for (const strategy of [weightedArithmetic, weightedGeometric]) {
    assert.deepEqual(strategy([{ score: null, weight: 2 }]), { compatibility: null, coverage: 0 });
    assert.deepEqual(strategy([]), { compatibility: null, coverage: null });
    assert.deepEqual(strategy([{ score: 0, weight: 0 }]), { compatibility: null, coverage: null });
    assert.throws(() => strategy([{ score: 1, weight: -1 }]), RangeError);
    assert.throws(() => strategy([{ score: 2, weight: 1 }]), RangeError);
  }
});
