import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LANDSCAPE_PRESETS,validateLandscapePreset,missingLandscapeClues,loadLandscapeDrafts} from '../src/features/LandscapePresets.ts';
import {FEATURES,feature} from '../src/features/FeatureRegistry.ts';
import {defaultSettings,draftsFrom,applyDrafts} from '../src/features/ObservationSettings.ts';
import {weightedGeometric} from '../src/engine/Inference.ts';

const get=id=>LANDSCAPE_PRESETS.find(p=>p.id===id);
const enabled=drafts=>FEATURES.filter(id=>drafts[id].enabled);
test('all landscape recipes have unique identities, valid ranges and positive weights',()=>{
  assert.equal(LANDSCAPE_PRESETS.length,14);
  assert.equal(new Set(LANDSCAPE_PRESETS.map(p=>p.id)).size,LANDSCAPE_PRESETS.length);
  for(const p of LANDSCAPE_PRESETS){
    validateLandscapePreset(p);
    for(const c of p.clues){
      const midpoint=(c.observation.min+c.observation.max)/2;
      assert.equal(feature(c.id).compile(c.observation)(midpoint),1);
    }
    const previous=defaultSettings(),drafts=draftsFrom(previous);
    const next=loadLandscapeDrafts(p,drafts,FEATURES,'replace');
    const applied=applyDrafts(next,previous,FEATURES,'elevation');
    assert.deepEqual(new Set(enabled(next)),new Set(p.clues.map(c=>c.id)));
    assert.equal(FEATURES.filter(id=>applied[id].enabled).length,p.clues.length);
    assert.deepEqual(drafts,draftsFrom(previous));
  }
});
test('replace disables unrelated drafts without changing their values; merge keeps overlapping edits',()=>{
  const drafts=draftsFrom(defaultSettings());
  drafts.cropCover={enabled:true,min:'17',max:'33',tolerance:'7',weight:'2.5'};
  drafts.temperature.enabled=true;
  const p=get('flat-farmland');
  const merged=loadLandscapeDrafts(p,drafts,FEATURES,'merge');
  assert.deepEqual(merged.cropCover,drafts.cropCover);
  assert.equal(merged.temperature.enabled,true);
  assert.deepEqual(loadLandscapeDrafts(p,merged,FEATURES,'merge'),merged);
  const replaced=loadLandscapeDrafts(p,drafts,FEATURES,'replace');
  assert.equal(replaced.temperature.enabled,false);
  assert.equal(replaced.temperature.min,drafts.temperature.min);
  assert.equal(replaced.cropCover.min,'40');
  assert.equal(replaced.cropCover.weight,'1');
  assert.equal(drafts.temperature.enabled,true);
});
test('missing layers reject the whole recipe and leave drafts intact',()=>{
  const p=get('hot-desert'),drafts=draftsFrom(defaultSettings());
  const available=FEATURES.filter(id=>id!=='aridityIndex');
  assert.deepEqual(missingLandscapeClues(p,available),['aridityIndex']);
  assert.throws(()=>loadLandscapeDrafts(p,drafts,available,'replace'),/Missing landscape datasets/);
  assert.deepEqual(drafts,draftsFrom(defaultSettings()));
});
test('duplicate features and invalid weights are rejected',()=>{
  const p=get('flat-plains');
  assert.throws(()=>validateLandscapePreset({...p,clues:[p.clues[0],p.clues[0]]}),/duplicate/);
  assert.throws(()=>validateLandscapePreset({...p,clues:[{...p.clues[0],weight:0}]}),/weight/);
});

test('Mediterranean recipe discriminates warm-season rainfall and very dry annual totals',()=>{
  const p=get('mediterranean');
  const evidence={warmestMonthTemperature:28,coldestMonthTemperature:5,seasonalRainfallPreference:.7,precipitation:600,driestMonth:10};
  const score=values=>p.clues.reduce((s,c)=>s*Math.pow(feature(c.id).compile(c.observation)(values[c.id]),c.weight),1);
  assert.equal(score(evidence),1);
  assert.equal(score({...evidence,seasonalRainfallPreference:-.7}),0);
  assert.equal(score({...evidence,precipitation:75}),0);
  assert.deepEqual(missingLandscapeClues(p,FEATURES.filter(id=>id!=='seasonalRainfallPreference')),['seasonalRainfallPreference']);
});

// Synthetic complete-evidence fixtures exercise the production inference strategy,
// not geographical calibration or missing-data visualization.
const landscapeScore=(id,values)=>weightedGeometric(get(id).clues.map(c=>({
  score:feature(c.id).compile(c.observation)(values[c.id]),weight:c.weight
}))).compatibility;

test('green hills and dry shrubland favor sufficiently warm summers over tundra',()=>{
  const hills={localRelief:200,grassCover:60,aridityIndex:.9,warmestMonthTemperature:21,coldestMonthTemperature:3};
  assert.equal(landscapeScore('green-hills',hills),1);
  assert.equal(landscapeScore('green-hills',{...hills,warmestMonthTemperature:10}),0);
  const shrubs={shrubCover:50,treeCover:10,aridityIndex:.4,warmestMonthTemperature:25,coldestMonthTemperature:2};
  assert.equal(landscapeScore('dry-shrubland',shrubs),1);
  assert.equal(landscapeScore('dry-shrubland',{...shrubs,warmestMonthTemperature:10}),0);
});
test('desert recipes distinguish annual warmth even for equally hot summers',()=>{
  const hot={bareCover:75,aridityIndex:.1,temperature:24,warmestMonthTemperature:34};
  const cold={...hot,temperature:6};
  assert.equal(landscapeScore('hot-desert',hot),1);
  assert.equal(landscapeScore('cold-desert',hot),0);
  assert.equal(landscapeScore('hot-desert',cold),0);
  assert.equal(landscapeScore('cold-desert',cold),1);
  const transitional={...hot,temperature:17};
  assert.ok(landscapeScore('hot-desert',transitional)>0);
  assert.equal(landscapeScore('cold-desert',transitional),1);
  assert.equal(landscapeScore('cold-desert',{...cold,warmestMonthTemperature:0}),0);
});
test('settled countryside requires nonzero measured built-up cover',()=>{
  const farm={cropCover:60,builtUpCover:2};
  assert.equal(landscapeScore('settled-countryside',farm),1);
  assert.equal(landscapeScore('settled-countryside',{...farm,builtUpCover:0}),0);
  const sparse=landscapeScore('settled-countryside',{...farm,builtUpCover:.25});
  assert.ok(sparse>0&&sparse<1);
  assert.equal(landscapeScore('settled-countryside',{...farm,builtUpCover:20}),0);
});

test('winter warmth distinguishes temperate hills and shrubs from equally warm subarctic summers',()=>{
  const hills={localRelief:200,grassCover:60,aridityIndex:.9,warmestMonthTemperature:21,coldestMonthTemperature:3};
  const shrubs={shrubCover:50,treeCover:10,aridityIndex:.4,warmestMonthTemperature:25,coldestMonthTemperature:2};
  for(const [id,values,boundary,weight] of [
    ['green-hills',hills,-13,.75],['dry-shrubland',shrubs,-20,.75]
  ]){
    const winter=get(id).clues.find(c=>c.id==='coldestMonthTemperature');
    assert.equal(winter.weight,weight);
    assert.equal(landscapeScore(id,values),1);
    assert.equal(landscapeScore(id,{...values,coldestMonthTemperature:-30}),0);
    assert.equal(landscapeScore(id,{...values,coldestMonthTemperature:boundary}),0);
    const transition=landscapeScore(id,{...values,coldestMonthTemperature:boundary+2});
    assert.ok(transition>0&&transition<1);
    assert.equal(landscapeScore(id,{...values,coldestMonthTemperature:NaN}),1);
    assert.deepEqual(missingLandscapeClues(get(id),FEATURES.filter(k=>k!=='coldestMonthTemperature')),['coldestMonthTemperature']);
  }
});
