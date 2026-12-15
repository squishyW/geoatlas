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
