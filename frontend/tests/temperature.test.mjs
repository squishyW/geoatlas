import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GLOBAL_GRID } from '../src/grid/GridDefinition.ts';
import { feature } from '../src/features/FeatureRegistry.ts';
import { TEMPERATURE_ID, temperatureColor } from '../src/features/TemperatureFeature.ts';
import { PRECIPITATION_ID } from '../src/features/PrecipitationFeature.ts';
import { importDatasets, datasetFor, availableFeatures } from '../src/layers/DatasetStore.ts';

test('temperature supports negative observations and unknown values', () => {
  const values = new Float32Array(GLOBAL_GRID.cellCount);
  values.set([-20,-10,-5,0,NaN]);
  const raster = {values,manifest:{id:TEMPERATURE_ID,unit:'°C',grid:GLOBAL_GRID.definition}};
  const f = feature('temperature');
  const p = f.bind(raster,{min:-20,max:-10,tolerance:10});
  assert.deepEqual([0,1,2,3,4].map(i=>p.scoreAt(i)),[1,1,0.5,0,null]);
  assert.throws(()=>f.bind({...raster,manifest:{...raster.manifest,unit:'K'}},f.defaultObservation));
  assert.deepEqual(temperatureColor(NaN),[0,0,0,0]);
  assert.deepEqual(temperatureColor(-60),temperatureColor(-50));
  assert.notDeepEqual(temperatureColor(-20),temperatureColor(20));
});

test('temperature imports independently of precipitation', async () => {
  const values = new Float32Array(GLOBAL_GRID.cellCount).fill(-5);
  const data = new File([values.buffer],'temperature.f32');
  const manifest = {id:TEMPERATURE_ID,unit:'°C',grid:GLOBAL_GRID.definition,file:data.name,
    bytes:data.size,dtype:'float32',byteOrder:'little',layout:'north-to-south, west-to-east, row-major',
    nodata:'NaN',sha256:createHash('sha256').update(new Uint8Array(values.buffer)).digest('hex'),
    validCells:values.length,source:{name:'Synthetic test'},limitations:'Test only'};
  const rain = {manifest:{id:PRECIPITATION_ID,unit:'mm/year'},values:new Float32Array([700])};
  const previous = {rasters:new Map([[PRECIPITATION_ID,rain]])};
  const next = await importDatasets(previous,[new File([JSON.stringify(manifest)],'manifest.json'),data]);
  assert.deepEqual(availableFeatures(next),['precipitation','temperature']);
  assert.equal(datasetFor(next,'precipitation'),rain);
  assert.equal(datasetFor(next,'temperature').values[0],-5);
  assert.equal(previous.rasters.size,1);
});
