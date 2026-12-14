import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FEATURES,feature} from '../src/features/FeatureRegistry.ts';
import {defaultSettings,draftsFrom,selectPreset} from '../src/features/ObservationSettings.ts';
import {rangeControl,sliderBounds,moveRangeThumb} from '../src/features/ObservationControls.ts';

test('sliders cover all registered presets and do not silently clamp custom input',()=>{
  const drafts=draftsFrom(defaultSettings());
  for(const id of FEATURES)for(const p of feature(id).presets){
    const d=selectPreset(id,drafts[id],p.id);
    const c=rangeControl(id,d);
    assert.ok(c.min<=p.observation.min&&c.max>=p.observation.max);
    assert.deepEqual(sliderBounds(id,d),[p.observation.min,p.observation.max]);
  }
  const custom={...drafts.elevation,min:'-2000',max:'12000'};
  assert.deepEqual(sliderBounds('elevation',custom),[-2000,12000]);
});

test('moving an endpoint cannot cross the other one or modify weight and tolerance',()=>{
  const d=draftsFrom(defaultSettings()).elevation;
  assert.deepEqual(moveRangeThumb('elevation',d,'min',1800),{min:'1500',max:'1500'});
  assert.deepEqual(moveRangeThumb('elevation',d,'max',200),{min:'500',max:'500'});
  assert.deepEqual(moveRangeThumb('elevation',d,'min',200),{min:'200',max:'1500'});
  assert.throws(()=>moveRangeThumb('elevation',d,'max',NaN));
});
