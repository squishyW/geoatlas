import test from 'node:test';
import assert from 'node:assert/strict';
import {dictionary} from '../src/features/FeatureDictionary.ts';
import {FEATURES,feature} from '../src/features/FeatureRegistry.ts';
import {EXTRA_IDS} from '../src/features/ExtraFeatures.ts';

test('dictionary tracks registry, availability, accepted bounds and regional caveats',()=>{
  const {features}=dictionary({store:{rasters:new Map()},catalogue:null,
    available:['localRelief'],extraAvailable:['palms']});
  assert.deepEqual(features.map(f=>f.id),[...FEATURES,...EXTRA_IDS]);
  const by=id=>features.find(f=>f.id===id);
  assert.equal(by('palms').available,true);
  assert.equal(by('treeCover').available,false);
  assert.match(by('localRelief').warnings.join(' '),/road gradient/);
  assert.match(by('needleleafForest').warnings.join(' '),/individual tree/);
  assert.ok(by('evergreenNeedleleaf').overlap[0].ids.includes('needleleafForest'));
  for(const id of FEATURES){
    const {min,max}=by(id).bounds;
    const validate=x=>feature(id).validate({min:x,max:x,tolerance:1});
    validate(min??-100000);validate(max??100000);
    if(min!==null)assert.throws(()=>validate(min-1),id);
    if(max!==null)assert.throws(()=>validate(max+1),id);
  }
});
