import test from 'node:test';
import assert from 'node:assert/strict';
import {importScene,selectScene,edited,restoreProposals} from '../src/features/Scene.ts';
import {FEATURES} from '../src/features/FeatureRegistry.ts';
import {EXTRA_IDS} from '../src/features/ExtraFeatures.ts';

const range=id=>({id,min:0,max:10,tolerance:5,weight:1});
const example={schema:'geoatlas-scene-v1',name:'Trial',
  evidence:[{id:'road',description:'Flat road',certainty:'high',scope:'immediate',alternatives:['Valley floor']}],
  hypotheses:[
    {observation:range('localRelief'),evidenceIds:['road'],classification:'speculative',representativeness:'low'},
    {observation:{id:'soilColour',hex:'#ab5034',sigma:10,weight:1},evidenceIds:['road'],classification:'core'},
    {observation:{id:'palms',weight:2},evidenceIds:['road'],classification:'supporting'}
  ]};
const load=(scene=example)=>importScene(JSON.stringify(scene),FEATURES,EXTRA_IDS);

test('scene selection is descriptive, includes extras and preserves edits without mutating proposals',()=>{
  const initial=load(),{scene}=initial;
  assert.equal(initial.drafts.localRelief.enabled,false);
  assert.ok(initial.extraDrafts.soilColour.enabled&&initial.extraDrafts.palms.enabled);
  const core=selectScene(scene,initial,'core');
  assert.equal(core.extraDrafts.palms.enabled,false);
  assert.equal(core.extraDrafts.soilColour.enabled,true);
  const all=selectScene(scene,core,'speculative');
  all.drafts.localRelief.max='25';
  assert.equal(edited(scene.hypotheses[0],all),true);
  assert.equal(edited(scene.hypotheses[0],initial),false);
  assert.equal(selectScene(scene,all,'supporting').drafts.localRelief.max,'25');
  assert.equal(restoreProposals(all,initial).drafts.localRelief.max,'25');
  assert.equal(restoreProposals(core,initial).extraDrafts.palms.enabled,false);
  assert.deepEqual(scene,example);
});
test('visual-only scenes require no datasets or scoring',()=>{
  const x=importScene(JSON.stringify({...example,hypotheses:[]}),[],[]);
  assert.equal(Object.values(x.drafts).some(d=>d.enabled),false);
});
test('invalid links, duplicate identifiers, metadata and conflicting inactive proposals fail atomically',()=>{
  const previous=load(),before=JSON.stringify(previous);
  for(const change of [
    s=>s.evidence.push(s.evidence[0]),s=>s.hypotheses.push(s.hypotheses[0]),
    s=>delete s.hypotheses[0].evidenceIds,s=>s.hypotheses[0].evidenceIds=['x'],
    s=>s.hypotheses[0].evidenceIds=['road','road'],s=>s.hypotheses[0].classification='other',
    s=>s.evidence[0].certainty=1,s=>s.evidence[0].scope='global',s=>s.notes='x'.repeat(1001),
    s=>s.evidence[0].alternatives=[null],s=>s.hypotheses[0].representativeness=0,
    s=>s.image='data',s=>s.hypotheses[0].observation=range('palmsNearby'),
    s=>s.hypotheses[0].observation.tolerance=-1,s=>s.hypotheses[1].observation.sigma=0
  ]){
    const s=structuredClone(example);change(s);assert.throws(()=>load(s));
  }
  assert.throws(()=>importScene(JSON.stringify(example),[],EXTRA_IDS),/unavailable/);
  assert.throws(()=>importScene(' '.repeat(65537),[],[]),/exceeds/);
  assert.equal(JSON.stringify(previous),before);
});

import {guidance,interpretationWarnings} from '../src/features/FeatureDictionary.ts';
test('guidance and non-blocking warnings distinguish components from possible dependence',()=>{
  for(const id of [...FEATURES,...EXTRA_IDS])assert.ok(guidance(id)?.supportedScopes.length,id);
  const scene=load().scene;
  const ids=['localRelief','temperature','coldestMonthTemperature','precipitationSeasonality','needleleafForest','evergreenNeedleleaf','palms'];
  scene.hypotheses=ids.map(id=>({...scene.hypotheses[0],observation:range(id)}));
  const before=JSON.stringify(scene);
  const warnings=interpretationWarnings(scene,ids).join(' ');
  for(const re of [/flat road/,/individual tree/,/dry season/,/Possible dependence/,/Confirmed overlap/,/abundance/])
    assert.match(warnings,re);
  assert.deepEqual(interpretationWarnings(null,['evergreenNeedleleaf','deciduousNeedleleaf']),[]);
  assert.equal(JSON.stringify(scene),before);
});

import {provenance,emptyProvenance} from '../src/features/Scene.ts';
import {applyDrafts,defaultSettings} from '../src/features/ObservationSettings.ts';
import {importJsonPreset} from '../src/features/JsonPreset.ts';
test('draft replacement, validation failures, successful Apply and ordinary presets isolate provenance',()=>{
  const initial=load();
  const previous=provenance(emptyProvenance,{type:'restore',scene:initial.scene});
  const replacement=load({...example,name:'Different'});
  let current=provenance(previous,{type:'draft',scene:replacement.scene});
  assert.equal(current.appliedScene.name,'Trial');
  const draft=selectScene(replacement.scene,replacement,'speculative');
  draft.drafts.localRelief.min='';
  assert.throws(()=>applyDrafts(draft.drafts,defaultSettings(),FEATURES));
  assert.equal(current.appliedScene,previous.appliedScene);
  assert.throws(()=>load({...example,hypotheses:[{}]}));
  assert.equal(current.scene,replacement.scene);
  draft.drafts.localRelief.min='0';
  applyDrafts(draft.drafts,defaultSettings(),FEATURES);
  current=provenance(current,{type:'commit',scene:current.scene});
  assert.equal(current.appliedScene.name,'Different');
  importJsonPreset(JSON.stringify({schema:'geoatlas-preset-v1',name:'Plain',observations:[range('localRelief')]}),
    draft.drafts,draft.extraDrafts,FEATURES,EXTRA_IDS);
  current=provenance(current,{type:'preset'});
  assert.equal(current.scene,null);
  assert.equal(current.appliedScene.name,'Different');
  assert.deepEqual(provenance(current,{type:'commit',scene:current.scene}),emptyProvenance);
});

import {readFileSync} from 'node:fs';
test('all documented examples import with the active feature registry',()=>{
  for(const file of ['SCENES.md','SCREENSHOT_PROMPT.md']){
    const doc=readFileSync(new URL('../../docs/'+file,import.meta.url),'utf8');
    const examples=[...doc.matchAll(/```json\s+([\s\S]*?)```/g)];
    assert.ok(examples.length>0);
    for(const [,json] of examples)importScene(json,FEATURES,EXTRA_IDS);
  }
});
