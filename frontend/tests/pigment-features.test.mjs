import {test} from 'node:test';
import assert from 'node:assert/strict';
import {feature} from '../src/features/FeatureRegistry.ts';
import {rangeControl} from '../src/features/ObservationControls.ts';
import {defaultSettings,draftsFrom} from '../src/features/ObservationSettings.ts';
import {demoSample} from '../src/layers/DemoLibrary.ts';
test('observation-first pigment clues use explicit index units and unknown evidence',()=>{
  const drafts=draftsFrom(defaultSettings());
  for(const key of ['redSoil','yellowSoil']){
    const f=feature(key);
    assert.equal(f.unit,'index');
    assert.ok(f.observationHint);
    assert.equal(f.defaultEnabled,false);
    assert.equal(f.subcategory,undefined);
    assert.equal(rangeControl(key,drafts[key]).max,100);
    const evaluate=f.compile(f.defaultObservation);
    assert.equal(evaluate(NaN),null);
    assert.equal(evaluate(0),0);
    assert.equal(evaluate(50),1);
    assert.equal(evaluate(101),null);
    assert.ok(demoSample(0,0)[key]>=0);
  }
  assert.equal(feature('hematite').subcategory,'Advanced mineralogy');
});
