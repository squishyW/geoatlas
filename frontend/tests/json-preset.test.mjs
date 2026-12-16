import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importJsonPreset,JSON_PRESET_SCHEMA} from '../src/features/JsonPreset.ts';
import {FEATURES} from '../src/features/FeatureRegistry.ts';
import {defaultSettings,draftsFrom} from '../src/features/ObservationSettings.ts';
import {EXTRA_IDS,defaultExtras} from '../src/features/ExtraFeatures.ts';
const range=(id,min=0,max=100,tolerance=10,weight=1)=>({id,min,max,tolerance,weight});
const json=observations=>JSON.stringify({schema:JSON_PRESET_SCHEMA,name:'Practice round',observations});
function setup(){
 const drafts=draftsFrom(defaultSettings()),extras=defaultExtras();
 extras.palms.enabled=true;
 return {drafts,extras,load:(text,available=FEATURES,extraAvailable=EXTRA_IDS)=>importJsonPreset(text,drafts,extras,available,extraAvailable)};
}
test('valid JSON replaces drafts only, preserves exact values and leaves input unchanged',()=>{
 const f=setup(),before=structuredClone([f.drafts,f.extras]);
 const next=f.load(json([range('localRelief',200,1000,200,.75),range('temperature',4,15,5,.75),{id:'soilColour',hex:'#ab5034',sigma:20,weight:.5}]));
 assert.equal(next.count,3);assert.equal(next.name,'Practice round');
 assert.deepEqual(next.drafts.localRelief,{enabled:true,min:'200',max:'1000',tolerance:'200',weight:'0.75'});
 assert.equal(next.drafts.elevation.enabled,false);assert.equal(next.extraDrafts.palms.enabled,false);
 assert.equal(next.extraDrafts.soilColour.enabled,true);assert.deepEqual([f.drafts,f.extras],before);
});
test('invalid or unavailable clues reject whole preset without changing previous drafts',()=>{
 const f=setup(),before=structuredClone([f.drafts,f.extras]);
 for(const rows of [[],[range('unknown')],[range('treeCover',0,101)],[range('treeCover',10,5)],[range('treeCover',0,100,-1)],[range('treeCover',0,100,10,0)],
 [range('treeCover'),range('treeCover')],[{...range('treeCover'),min:'0'}],[{...range('treeCover'),typo:1}],
 [range('palmsNearby'),range('palmsNearbyExtended')],[range('palmsNearby'),{id:'palms',weight:1}],
 [{id:'soilColour',hex:'red',sigma:20,weight:1}],[{id:'soilColour',hex:'#ab5034',sigma:0,weight:1}]]){
   assert.throws(()=>f.load(json(rows)));
 }
 assert.throws(()=>f.load(json([range('treeCover')]),['elevation']),/unavailable/);
 assert.throws(()=>f.load(json([{id:'palms',weight:1}]),FEATURES,[]),/unavailable/);
 assert.throws(()=>f.load('not json'),/Invalid JSON/);
 assert.throws(()=>f.load(' '.repeat(65537)),/limit/);
 assert.deepEqual([f.drafts,f.extras],before);
});
test('round 3 range preset and optional plant records use registered IDs',()=>{
 const f=setup();
 const next=f.load(json([range('localRelief',200,1000,200,1),range('treeCover',45,90,25,1),range('evergreenNeedleleaf',15,80,15,1),range('precipitation',800,2500,500,.5),range('temperature',4,15,5,.75),range('builtUpCover',0,10,10,.5)]));
 assert.equal(next.count,6);assert.equal(next.drafts.deciduousNeedleleaf.enabled,false);
 assert.equal(f.load(json([{id:'palms',weight:1}])).extraDrafts.palms.enabled,true);
});
