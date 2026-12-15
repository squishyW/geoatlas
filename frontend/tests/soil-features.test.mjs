import {test} from 'node:test';
import assert from 'node:assert/strict';
import {feature,FEATURES} from '../src/features/FeatureRegistry.ts';
import {SOIL_LAYERS,SOIL_FOLDERS} from '../src/features/SoilFeatures.ts';
import {defaultSettings,draftsFrom} from '../src/features/ObservationSettings.ts';
import {rangeControl} from '../src/features/ObservationControls.ts';
import {demoSample} from '../src/layers/DemoLibrary.ts';

test('soil range observations use mass percentages and preserve unknown evidence',()=>{
  const keys=Object.keys(SOIL_LAYERS), settings=defaultSettings(),drafts=draftsFrom(settings);
  assert.equal(keys.length,15);
  assert.equal(new Set(SOIL_FOLDERS).size,15);
  const demo=demoSample(54,18);
  assert.ok(Math.abs(demo.soilClay+demo.soilSilt+demo.soilSand-100)<1e-10);
  for(const key of keys){
    const d=SOIL_LAYERS[key],f=feature(key);
    assert.ok(FEATURES.includes(key));
    assert.equal(f.unit,'%');
    assert.equal(f.datasetIds[0],'j2014-c2-'+d.folder+'-v1');
    assert.equal(settings[key].enabled,false);
    assert.equal(rangeControl(key,drafts[key]).step,d.step);
    assert.ok(Number.isFinite(demo[key])&&demo[key]>=0);
    const evaluate=f.compile({min:0,max:100,tolerance:0});
    assert.equal(evaluate(0),1);
    assert.equal(evaluate(NaN),null);
    assert.equal(evaluate(-1),null);
    assert.equal(evaluate(101),null);
    assert.throws(()=>f.validate({min:0,max:101,tolerance:0}));
  }
  assert.equal(rangeControl('hematite',drafts.hematite).step,0.01);
  assert.equal(feature('hematite').formatValue(0.64),'0.64%');
});
