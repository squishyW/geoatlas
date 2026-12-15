import {test} from 'node:test';
import assert from 'node:assert/strict';
import {feature} from '../src/features/FeatureRegistry.ts';
import {defaultSettings,draftsFrom} from '../src/features/ObservationSettings.ts';
import {rangeControl} from '../src/features/ObservationControls.ts';
import {PLANT_PROXIMITY,MIN_PROXIMITY_SCORE} from '../src/features/PlantProximityFeatures.ts';
test('plant proximity is soft evidence with a nonzero floor and unknown preserved',()=>{
  const drafts=draftsFrom(defaultSettings());
  assert.equal(Object.keys(PLANT_PROXIMITY).length,10);
  assert.notEqual(feature('eucalyptusNearby').datasetIds[0],feature('eucalyptusNearbyExtended').datasetIds[0]);
  assert.match(feature('eucalyptusNearbyExtended').observationHint,/unspecified/);
  for(const key of Object.keys(PLANT_PROXIMITY)){
    const f=feature(key), evaluate=f.compile(f.defaultObservation);
    assert.equal(f.unit,'km');
    assert.equal(evaluate(0),1);
    assert.equal(evaluate(25),1);
    assert.ok(evaluate(75)>MIN_PROXIMITY_SCORE&&evaluate(75)<1);
    assert.equal(evaluate(125),MIN_PROXIMITY_SCORE);
    assert.equal(evaluate(10000),MIN_PROXIMITY_SCORE);
    assert.equal(evaluate(NaN),null);
    assert.equal(evaluate(-1),null);
    assert.equal(rangeControl(key,drafts[key]).max,500);
    assert.equal(f.defaultEnabled,false);
  }
});
