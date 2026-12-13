import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GLOBAL_GRID } from '../src/grid/GridDefinition.ts';
import { feature } from '../src/features/FeatureRegistry.ts';
import { PRECIPITATION_ID, precipitationColor } from '../src/features/PrecipitationFeature.ts';
import { importDatasets, datasetFor, availableFeatures, LAND_FRACTION_ID } from '../src/layers/DatasetStore.ts';

test('precipitation binds independent numeric observations in mm/year', () => {
  const values = new Float32Array(GLOBAL_GRID.cellCount);
  values.set([0, 100, 150, NaN, -1]);
  const raster = { values, manifest: { id: PRECIPITATION_ID, unit:'mm/year', grid:GLOBAL_GRID.definition } };
  const f = feature('precipitation');
  const p = f.bind(raster, {min:0,max:100,tolerance:100});
  assert.deepEqual([0,1,2,3,4].map(i=>p.scoreAt(i)), [1,1,0.5,null,null]);
  assert.throws(()=>f.validate({min:-1,max:10,tolerance:0}), /negative/);
  assert.throws(()=>f.bind({...raster,manifest:{...raster.manifest,unit:'m'}},f.defaultObservation));
  assert.deepEqual(precipitationColor(NaN), [0,0,0,0]);
  assert.deepEqual(precipitationColor(3000), precipitationColor(5000));
});

test('precipitation pair imports alongside existing land and elevation rasters', async () => {
  const values = new Float32Array(GLOBAL_GRID.cellCount).fill(700);
  const data = new File([values.buffer], 'precipitation.f32');
  const manifest = {id:PRECIPITATION_ID, unit:'mm/year', grid:GLOBAL_GRID.definition, file:data.name,
    bytes:data.size, dtype:'float32', byteOrder:'little', layout:'north-to-south, west-to-east, row-major',
    nodata:'NaN', sha256:createHash('sha256').update(new Uint8Array(values.buffer)).digest('hex'),
    validCells:values.length, source:{name:'Synthetic test'}, limitations:'Test only'};
  const elevation = {manifest:{id:feature('elevation').datasetIds[0],unit:'m'},values:new Float32Array([10])};
  const fraction = {manifest:{id:LAND_FRACTION_ID,unit:'1'},values:new Float32Array([1])};
  const previous = {rasters:new Map([[elevation.manifest.id,elevation],[LAND_FRACTION_ID,fraction]])};
  const next = await importDatasets(previous,[new File([JSON.stringify(manifest)],'manifest.json'),data]);
  assert.deepEqual(availableFeatures(next),['elevation','precipitation']);
  assert.equal(datasetFor(next,'elevation'),elevation);
  assert.equal(next.rasters.get(LAND_FRACTION_ID),fraction);
  assert.equal(datasetFor(next,'precipitation').values[0],700);
  assert.equal(previous.rasters.size,2);
});
