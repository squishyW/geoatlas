import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GLOBAL_GRID } from '../src/grid/GridDefinition.ts';
import { FEATURES, feature, findPreset } from '../src/features/FeatureRegistry.ts';
import { emptyStore, datasetFor, availableFeatures, domainFor, isRegisteredRaster, importDatasets, LAND_FRACTION_ID, RAW_RELIEF_ID } from '../src/layers/DatasetStore.ts';
import { defaultSettings, draftsFrom } from '../src/features/ObservationSettings.ts';

const raster = (id, unit = 'm', values = new Float32Array([0, 0.5, 1])) =>
  ({ manifest: { id, unit }, values });

test('registered features provide valid defaults, presets and visualization', () => {
  const settings = defaultSettings();
  const drafts = draftsFrom(settings);
  assert.deepEqual(Object.keys(settings), FEATURES);
  assert.deepEqual(Object.keys(drafts), FEATURES);
  for (const id of FEATURES) {
    const f = feature(id);
    f.validate(f.defaultObservation);
    assert.ok(findPreset(id, f.defaultObservation));
    assert.equal(f.rawColor(0).length, 4);
    assert.ok(f.legend.length > 0);
    for (const p of f.presets) f.validate(p.observation);
  }
  assert.equal(settings.elevation.enabled, true);
  assert.equal(settings.variability.enabled, false);
});

test('dataset matching prefers land-only elevation and checks units', () => {
  const raw = raster(RAW_RELIEF_ID);
  const land = raster(feature('elevation').datasetIds[0]);
  const std = raster(feature('variability').datasetIds[0], 'km');
  const store = { rasters: new Map([raw, land, std].map(r => [r.manifest.id, r])) };
  assert.equal(datasetFor(store, 'elevation'), land);
  assert.equal(datasetFor(store, 'variability'), undefined);
  assert.deepEqual(availableFeatures(store), ['elevation']);
  assert.equal(isRegisteredRaster(std), false);
  assert.deepEqual(availableFeatures(emptyStore()), []);
});

test('land domain is independent of which feature is inspected', () => {
  const fraction = raster(LAND_FRACTION_ID, '1');
  const store = { rasters: new Map([[LAND_FRACTION_ID, fraction]]) };
  assert.equal(domainFor(store, 0), 'outside');
  assert.equal(domainFor(store, 1), 'inside');
  assert.equal(domainFor(emptyStore(), 0), null);
});

test('legacy raw import replaces land bundle atomically; rejected imports leave original untouched', async () => {
  const previous = { rasters: new Map([[LAND_FRACTION_ID, raster(LAND_FRACTION_ID, '1')], [feature('localRelief').datasetIds[0], raster(feature('localRelief').datasetIds[0])]]) };
  const values = new Float32Array(GLOBAL_GRID.cellCount);
  const data = new File([values.buffer], 'relief.f32');
  const manifest = { id: RAW_RELIEF_ID, unit: 'm', grid: GLOBAL_GRID.definition,
    file: data.name, bytes: data.size, dtype: 'float32', byteOrder: 'little',
    layout: 'north-to-south, west-to-east, row-major', nodata: 'NaN',
    sha256: createHash('sha256').update(new Uint8Array(values.buffer)).digest('hex'),
    validCells: values.length, source: {name: 'Synthetic test'}, limitations: 'Test only' };
  const manifestFile = m => new File([JSON.stringify(m)], 'manifest.json');
  const next = await importDatasets(previous, [manifestFile(manifest), data]);
  assert.deepEqual([...next.rasters.keys()], [RAW_RELIEF_ID]);
  assert.equal(previous.rasters.size, 2);
  assert.equal(datasetFor(next, 'elevation').values[0], 0);
  await assert.rejects(importDatasets(next, [manifestFile({...manifest, id: 'unregistered'}), data]), /No registered feature/);
  await assert.rejects(importDatasets(next, [manifestFile({...manifest, sha256: '0'.repeat(64)}), data]), /checksum mismatch/);
  assert.deepEqual([...next.rasters.keys()], [RAW_RELIEF_ID]);
});
