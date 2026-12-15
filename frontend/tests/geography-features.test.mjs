import {test} from 'node:test';
import assert from 'node:assert/strict';
import {feature,FEATURES} from '../src/features/FeatureRegistry.ts';
import {defaultSettings,draftsFrom} from '../src/features/ObservationSettings.ts';
import {rangeControl} from '../src/features/ObservationControls.ts';
import {demoSample} from '../src/layers/DemoLibrary.ts';

test('new geography features have explicit units, presets and slider ranges',()=>{
  const keys=['coastDistance','temperatureRange','precipitationSeasonality','driestMonth'];
  const settings=defaultSettings(),drafts=draftsFrom(settings);
  const demo=demoSample(54,18);
  for(const key of keys){
    assert.ok(FEATURES.includes(key));
    const f=feature(key);
    assert.equal(settings[key].enabled,false);
    assert.ok(f.presets.length>=3);
    const c=rangeControl(key,drafts[key]);
    assert.ok(c.min<=f.defaultObservation.min&&c.max>=f.defaultObservation.max);
    assert.ok(Number.isFinite(demo[key])&&demo[key]>=0);
    const evaluate=f.compile(f.defaultObservation);
    assert.equal(evaluate(f.defaultObservation.min),1);
    assert.equal(evaluate(NaN),null);
    assert.equal(evaluate(-1),null);
    assert.throws(()=>f.validate({min:-1,max:10,tolerance:1}));
  }
  assert.equal(feature('coastDistance').unit,'km');
  assert.equal(feature('coastDistance').category,'Terrain');
  assert.equal(feature('temperatureRange').unit,'°C');
  assert.equal(feature('precipitationSeasonality').unit,'%');
  assert.equal(feature('driestMonth').unit,'mm/month');
  assert.equal(feature('precipitationSeasonality').compile({min:100,max:200,tolerance:10})(150),1);
});

test('BIO5 and BIO6 are signed climate normals with independent presets',()=>{
  const demo=demoSample(54,18),drafts=draftsFrom(defaultSettings());
  for(const [key,bio] of [['warmestMonthTemperature','bio5'],['coldestMonthTemperature','bio6']]){
    const f=feature(key);
    assert.equal(f.unit,'°C');assert.equal(f.category,'Climate');assert.equal(f.defaultEnabled,false);
    assert.equal(f.datasetIds[0],'chelsa-v2.1-'+bio+'-1981-2010');
    assert.equal(f.compile({min:-20,max:-5,tolerance:2})(-10),1);
    assert.equal(f.compile(f.defaultObservation)(NaN),null);
    assert.equal(f.compile(f.defaultObservation)(-101),null);
    assert.equal(rangeControl(key,drafts[key]).min,-100);
  }
  assert.ok(Math.abs(demo.warmestMonthTemperature-demo.coldestMonthTemperature-demo.temperatureRange)<1e-9);
});

test('aridity is dimensionless, nonnegative, preserves zero and permits humid values above one',()=>{
  const f=feature('aridityIndex'),drafts=draftsFrom(defaultSettings());
  assert.equal(f.unit,'1');assert.equal(f.category,'Climate');assert.equal(f.defaultEnabled,false);
  assert.equal(f.datasetIds[0],'global-ai-v3-1970-2000');
  assert.equal(f.compile({min:0,max:.05,tolerance:0})(0),1);
  assert.equal(f.compile({min:.65,max:10,tolerance:0})(2),1);
  assert.equal(f.compile(f.defaultObservation)(NaN),null);
  assert.equal(f.compile(f.defaultObservation)(-1),null);
  assert.equal(rangeControl('aridityIndex',drafts.aridityIndex).step,.01);
  assert.ok(Number.isFinite(demoSample(54,18).aridityIndex));
});

test('seasonal rainfall preference is signed, bounded and independently visualized',()=>{
  const f=feature('seasonalRainfallPreference'),drafts=draftsFrom(defaultSettings());
  assert.equal(f.unit,'1');assert.equal(f.category,'Climate');assert.equal(f.defaultEnabled,false);
  const evaluate=f.compile({min:.35,max:1,tolerance:.25});
  assert.equal(evaluate(-.5),0);assert.equal(evaluate(.5),1);assert.equal(evaluate(NaN),null);
  assert.equal(evaluate(1.01),null);assert.equal(evaluate(-1.01),null);
  assert.throws(()=>f.validate({min:-1.1,max:0,tolerance:.1}));
  assert.throws(()=>f.validate({min:0,max:1.1,tolerance:.1}));
  assert.deepEqual(rangeControl('seasonalRainfallPreference',drafts.seasonalRainfallPreference),{min:-1,max:1,step:.01});
  assert.notDeepEqual(f.rawColor(-1),f.rawColor(1));assert.deepEqual(f.rawColor(NaN),[0,0,0,0]);
  assert.ok(Math.abs(demoSample(54,18).seasonalRainfallPreference)<=1);
});
