import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FOREST_LAYERS,COVER_FOLDERS} from '../src/features/LandCoverFeatures.ts';
import {feature,findPreset} from '../src/features/FeatureRegistry.ts';
import {demoSample} from '../src/layers/DemoLibrary.ts';
import {defaultSettings,draftsFrom} from '../src/features/ObservationSettings.ts';
import {rangeControl} from '../src/features/ObservationControls.ts';

test('forest type observations are independent and default to presence',()=>{
  const drafts=draftsFrom(defaultSettings());
  for(const [id,layer] of Object.entries(FOREST_LAYERS)){
    const f=feature(id);
    assert.equal(f.category,'Vegetation');
    assert.equal(f.subcategory,'Forest types');
    assert.equal(f.defaultEnabled,false);
    assert.ok(COVER_FOLDERS.includes(layer.folder));
    assert.equal(findPreset(id,f.defaultObservation).id,'present');
    assert.deepEqual(rangeControl(id,drafts[id]),{min:0,max:100,step:1});
    const evaluate=f.compile(f.defaultObservation);
    assert.deepEqual([0,2.5,5,100,NaN,101].map(evaluate),[0,0.5,1,1,null,null]);
  }
});

test('demo forest classes form coherent groups',()=>{
  for(let lat=-80;lat<=80;lat+=20)for(let lon=-180;lon<180;lon+=20){
    const v=demoSample(lat,lon);
    assert.ok(Object.keys(FOREST_LAYERS).every(k=>v[k]>=0&&v[k]<=100));
    assert.ok(Math.abs(v.needleleafForest-v.evergreenNeedleleaf-v.deciduousNeedleleaf)<1e-9);
    assert.ok(Math.abs(v.broadleafForest-v.evergreenBroadleaf-v.deciduousBroadleaf)<1e-9);
    assert.ok(Math.abs(v.treeCover-v.needleleafForest-v.broadleafForest-v.mixedForest)<1e-9);
  }
});
