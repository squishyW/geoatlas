import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLOBAL_GRID } from '../src/grid/GridDefinition.ts';
import { domainAt, validateLandBundle } from '../src/layers/LandBundle.ts';
import { bindElevationRaster } from '../src/features/ElevationParameter.ts';

test('land domain is independent of elevation sign and unknown scores', () => {
  assert.equal(domainAt(0), 'outside');
  assert.equal(domainAt(1 / 36), 'inside');
  assert.equal(domainAt(1), 'inside');
  assert.equal(domainAt(NaN), 'unknown');
  assert.throws(() => domainAt(-0.1), RangeError);
  assert.throws(() => domainAt(1.1), RangeError);
});

test('land bundle validates domain consistency and supports negative land elevation', () => {
  const values = new Float32Array(GLOBAL_GRID.cellCount).fill(NaN);
  const fractions = new Float32Array(GLOBAL_GRID.cellCount);
  values[0] = -20;
  fractions[0] = 0.5;
  fractions[1] = 1; // land with missing elevation
  const elevation = { values, manifest: { id: 'etopo-2022-v1-60s-land-mean', unit: 'm', grid: GLOBAL_GRID.definition } };
  const fraction = { values: fractions, manifest: { id: 'natural-earth-land-fraction', unit: '1', grid: GLOBAL_GRID.definition } };
  const bundle = { elevation, fraction };
  validateLandBundle(bundle);
  const p = bindElevationRaster(elevation, { min: -50, max: 0, tolerance: 0 });
  assert.equal(p.scoreAt(0), 1);
  assert.equal(p.scoreAt(1), null);
  assert.equal(domainAt(fractions[1]), 'inside');
  assert.equal(domainAt(fractions[2]), 'outside');
  values[2] = 100;
  assert.throws(() => validateLandBundle(bundle), /Outside-domain/);
  values[2] = NaN;
  fractions[2] = NaN;
  assert.throws(() => validateLandBundle(bundle), /complete land fraction/);
});
