import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {feature,findPreset} from '../src/features/FeatureRegistry.ts';
import {COVER_LAYERS} from '../src/features/LandCoverFeatures.ts';
import {defaultSettings} from '../src/features/ObservationSettings.ts';

test('cover features have independent bounded evaluators and defaults',()=>{
  for(const id of Object.keys(COVER_LAYERS)){
    const f=feature(id);
    assert.equal(f.unit,'%');
    assert.equal(defaultSettings()[id].enabled,false);
    assert.ok(findPreset(id,f.defaultObservation));
    const evaluate=f.compile({min:0,max:20,tolerance:20});
    assert.deepEqual([0,20,30,40,100,NaN,-1,101].map(evaluate),[1,1,0.5,0,0,null,null,null]);
    assert.throws(()=>f.validate({min:-1,max:10,tolerance:0}),/between/);
    assert.throws(()=>f.validate({min:0,max:101,tolerance:0}),/between/);
    assert.deepEqual(f.rawColor(NaN),[0,0,0,0]);
  }
});

test('fraction raster binding preserves valid zero and unknown values',()=>{
  const f=feature('treeCover');
  const values=new Float32Array(GLOBAL_GRID.cellCount);
  values.set([0,20,30,NaN,101]);
  const raster={values,manifest:{id:f.datasetIds[0],unit:'%',grid:GLOBAL_GRID.definition}};
  const p=f.bind(raster,{min:0,max:20,tolerance:20});
  assert.deepEqual([0,1,2,3,4].map(i=>p.scoreAt(i)),[1,1,0.5,null,null]);
  assert.throws(()=>feature('bareCover').bind(raster,f.defaultObservation),/Expected aligned/);
});

test('new cover layers are distinct and built-up has settlement-specific presets',()=>{
  assert.equal(feature('shrubCover').category,'Vegetation');
  assert.equal(feature('builtUpCover').category,'Human geography');
  assert.equal(feature('builtUpCover').presets[0].observation.max,1);
  assert.notEqual(feature('shrubCover').datasetIds[0],feature('builtUpCover').datasetIds[0]);
});
