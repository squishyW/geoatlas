import test from 'node:test';
import assert from 'node:assert/strict';
import {compilePlan} from '../src/engine/InferencePlan.ts';
import {GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {EXTRA_FEATURES} from '../src/features/ExtraFeatures.ts';
import {encodeSession,decodeSession,verifyReplay} from '../src/features/EvaluationSession.ts';
import {applyDrafts,defaultSettings} from '../src/features/ObservationSettings.ts';
import {defaultExtras} from '../src/features/ExtraFeatures.ts';

const rasters=new Map();
for(const id of ['elevation','localRelief','soilColour','palms']){
  const f=EXTRA_FEATURES[id]??feature(id);
  const manifest={id:f.id??f.datasetIds[0],grid:GLOBAL_GRID.definition,unit:f.unit,sha256:'a'.repeat(64)};
  rasters.set(manifest.id,{manifest,values:new Array(GLOBAL_GRID.cellCount)});
}
const ctx={available:['elevation'],extraAvailable:['soilColour','palms'],
  catalogue:{release:'overview-v4',entries:[{manifests:[...rasters.values()].map(r=>r.manifest)}]},
  countries:{sha256:'country',countries:[{value:3}]},imagery:{sha256:'coverage'},store:{rasters}};
const meta={name:'Trial',notes:'test',truth:{lat:33,lon:-11}};
const policy={strategy:'arithmetic',minimumCoverage:.75,locked:true,smooth:true,detail:false,fixedStd:false};
const applied=defaultSettings(), extras=defaultExtras();
for(const s of Object.values(applied))s.enabled=false;
applied.elevation.enabled=true;
extras.palms.enabled=true;
extras.soilColour.enabled=true;
function save(context=ctx){
  return encodeSession(context,meta,policy,new Set([3]),true,compilePlan(context.store,applied,extras,policy.strategy));
}
test('session restores applied scalar, colour and occurrence clues, domain and policy',()=>{
  const text=save();
  const r=decodeSession(text,ctx);
  assert.deepEqual(r.policy,policy);
  assert.deepEqual(r.meta,meta);
  assert.deepEqual(r.selected,new Set([3]));
  assert.equal(r.restrict,true);
  assert.deepEqual(r.preset.extraDrafts,extras);
  assert.deepEqual(applyDrafts(r.preset.drafts,defaultSettings(),ctx.available),applied);
  r.preset.drafts.elevation.min='broken';
  assert.equal(save(),text);
});
test('session rejects invalid metadata, settings, domains, clues and incompatible libraries',()=>{
  const text=save();
  for(const change of [s=>s.extra=true,s=>s.schema='geoatlas-preset-v1',s=>s.truth.lat=91,
    s=>s.truth.lon=null,s=>s.policy.detail=0,s=>s.policy.minimumCoverage=2,s=>s.policy.strategy='other',
    s=>s.domain.countries=[2],s=>s.domain.countries=[3,3],s=>s.domain.countryHash=null,
    s=>s.domain.imageryHash='wrong',s=>s.datasets=[],s=>s.release='v1',s=>s.notes=4,
    s=>s.observations.push(s.observations[0]),s=>s.observations[0].weight=-1]){
    const data=JSON.parse(text);change(data);
    assert.throws(()=>decodeSession(JSON.stringify(data),ctx));
  }
  assert.throws(()=>decodeSession(text,{...ctx,extraAvailable:[]}),/unavailable/);
  assert.equal(save(),text);
});
test('demo identity is independent of lazy residency and incompatible with real data',()=>{
  const demo={...ctx,catalogue:null,store:{kind:'demo',rasters}};
  const text=save(demo);
  assert.equal(decodeSession(text,demo).meta.name,meta.name);
  assert.throws(()=>decodeSession(text,ctx),/release/);
});

test('missing restricted imagery cannot silently produce unrestricted replay',()=>{
  assert.throws(()=>save({...ctx,imagery:null}),/imagery/);
});

import {createGlobalGrid} from '../src/grid/GridDefinition.ts';
import {feature} from '../src/features/FeatureRegistry.ts';
import {report} from '../src/engine/EvaluationRun.ts';
test('session JSON replay reconstructs identical two-strategy analytical results',async()=>{
  const grid=createGlobalGrid(90);
  const context={...ctx,available:['elevation','localRelief']};
  const settings=defaultSettings();
  for(const id in settings)settings[id].enabled=context.available.includes(id);
  const blank=defaultExtras();
  const encode=s=>encodeSession(context,meta,policy,new Set(),false,compilePlan(context.store,s,blank,policy.strategy));
  const text=encode(settings);
  const decoded=decodeSession(text,context);
  const replay=applyDrafts(decoded.preset.drafts,defaultSettings(),context.available);
  function analyse(s){
    const applied=context.available.map(id=>{
      const score=feature(id).compile(s[id].observation);
      return {id,weight:s[id].weight,parameter:{id,grid,scoreAt:i=>score(i*150)}};
    });
    return report({grid,applied,eligibility:()=> 'inside',minimumCoverage:policy.minimumCoverage},
      encode(s),true,{sensitivity:true,signal:new AbortController().signal,progress:()=>{}});
  }
  assert.deepEqual(await analyse(settings),await analyse(replay));
});

test('legacy v1 is pinned to the original model and v2 verifies bound sources after loading',()=>{
  const data=JSON.parse(save());
  const plan=compilePlan(ctx.store,applied,extras,policy.strategy);
  verifyReplay(decodeSession(save(),ctx),plan);
  const bad=structuredClone(data);
  bad.sources.observations[0].dataset.unit='incompatible';
  assert.throws(()=>verifyReplay(decodeSession(JSON.stringify(bad),ctx),plan),/sources/);
  assert.throws(()=>decodeSession(JSON.stringify({...data,model:'future'}),ctx),/model/);
  delete data.model;delete data.sources;data.schema='geoatlas-session-v1';
  const legacy=decodeSession(JSON.stringify(data),ctx);
  assert.equal(legacy.model,'weighted-compatibility-v1');
  verifyReplay(legacy,plan);
});

test('scene replay keeps original proposals separate from applied edits, notes and omissions',()=>{
  const plan=compilePlan(ctx.store,applied,extras,policy.strategy);
  const scene={schema:'geoatlas-scene-v1',name:'Before reveal',notes:'Original',
    evidence:[{id:'a',description:'Flat road',scope:'immediate',certainty:'high'}],
    hypotheses:['elevation','localRelief'].map(id=>({evidenceIds:['a'],classification:'speculative',
      representativeness:'low',observation:{id,min:0,max:50,tolerance:20,weight:3}}))};
  const context={...ctx,available:['elevation','localRelief']};
  const text=encodeSession(context,meta,policy,new Set([3]),true,plan,scene);
  const decoded=decodeSession(text,context);
  assert.deepEqual(decoded.scene,scene);
  assert.equal(decoded.meta.notes,meta.notes);
  assert.equal(decoded.preset.drafts.localRelief.enabled,false);
  assert.equal(decoded.preset.drafts.localRelief.max,'50');
  const next=applyDrafts(decoded.preset.drafts,defaultSettings(),context.available);
  const replay=compilePlan(ctx.store,next,decoded.preset.extraDrafts,policy.strategy);
  verifyReplay(decoded,replay);
  assert.deepEqual(replay.observations,plan.observations);
  assert.deepEqual(JSON.parse(text).observations,JSON.parse(save()).observations);
  assert.equal(decodeSession(save(),ctx).scene,null);
  const bad=JSON.parse(text);
  bad.scene.hypotheses[0].evidenceIds=['missing'];
  assert.throws(()=>decodeSession(JSON.stringify(bad),context),/reference/);
});
