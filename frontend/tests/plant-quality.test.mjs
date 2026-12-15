import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings,draftsFrom} from '../src/features/ObservationSettings.ts';
import {visiblePlantQuality,switchPlantQuality} from '../src/features/PlantQuality.ts';
const strict='eucalyptusNearby',extended='eucalyptusNearbyExtended';
test('one visible plant mode, default extended with strict-only fallback',()=>{
  const drafts=draftsFrom(defaultSettings());
  assert.deepEqual(visiblePlantQuality([strict,extended],drafts,{}),[extended]);
  assert.deepEqual(visiblePlantQuality([strict],drafts,{}),[strict]);
  assert.deepEqual(visiblePlantQuality([extended],drafts,{eucalyptus:false}),[extended]);
  assert.deepEqual(visiblePlantQuality([strict,extended],drafts,{eucalyptus:false}),[strict]);
});
test('switch transfers editable settings and activation without duplicate evidence',()=>{
  const drafts=draftsFrom(defaultSettings());
  drafts[extended]={enabled:true,min:'0',max:'100',tolerance:'200',weight:'0.4'};
  const next=switchPlantQuality(drafts,extended,strict,[strict,extended]);
  assert.deepEqual(next[strict],drafts[extended]);
  assert.equal(next[extended].enabled,false);
  assert.equal(drafts[extended].enabled,true);
  assert.deepEqual(visiblePlantQuality([strict,extended],next,{}),[strict]);
  assert.equal(switchPlantQuality(drafts,extended,strict,[extended]),drafts);
  const inactive={...drafts,[extended]:{...drafts[extended],enabled:false}};
  assert.equal(switchPlantQuality(inactive,extended,strict,[strict,extended])[strict].enabled,false);
});
