import test from 'node:test';
import assert from 'node:assert/strict';
import {compilePlan} from '../src/engine/InferencePlan.ts';
import {inferenceStrategy} from '../src/engine/Inference.ts';
import {analytical} from '../src/engine/Analytical.ts';
import {sensitivity} from '../src/engine/Sensitivity.ts';
import {report} from '../src/engine/EvaluationRun.ts';
import {defaultSettings,applyDrafts} from '../src/features/ObservationSettings.ts';
import {defaultExtras,EXTRA_FEATURES} from '../src/features/ExtraFeatures.ts';
import {appliedClues} from '../src/features/InspectorPresentation.ts';
import {feature} from '../src/features/FeatureRegistry.ts';
import {GLOBAL_GRID as grid} from '../src/grid/GridDefinition.ts';
import {encodeSession,decodeSession,verifyReplay} from '../src/features/EvaluationSession.ts';
import {combinedCompatibilityColor,compatibilityColor} from '../src/layers/CompatibilityPalette.ts';
import {smoothEvidenceSampler} from '../src/layers/SmoothTiles.ts';
import {renderNativePixels,PIXELS} from '../src/layers/NativeTileModel.ts';

const raw={
  localRelief:[10,100,NaN,NaN],
  needleleafForest:[25,0,NaN,NaN],
  birchNearby:[100,0,NaN,NaN],
  soilColour:[0xab5034,0xab5035,NaN,NaN],
  palms:[1,NaN,NaN,1]
};
const available=['localRelief','needleleafForest','birchNearby'];
const extraAvailable=['soilColour','palms'];
const rasters=new Map();
for(const [id,samples] of Object.entries(raw)){
  const f=EXTRA_FEATURES[id]??feature(id);
  const manifest={id:f.id??f.datasetIds[0],grid:grid.definition,unit:f.unit,sha256:'b'.repeat(64)};
  // Only the first four indices are in the test domain.
  const values=Object.assign({length:grid.cellCount},samples);
  rasters.set(manifest.id,{values,manifest});
}
const store={rasters};
const context={store,catalogue:null,countries:null,imagery:null,available,extraAvailable};
function fixture(mode){
  const settings=defaultSettings(),extras=defaultExtras();
  for(const s of Object.values(settings))s.enabled=false;
  settings.localRelief={enabled:true,weight:2,observation:{min:0,max:10,tolerance:0}};
  settings.needleleafForest={enabled:true,weight:3,observation:{min:30,max:80,tolerance:10}};
  settings.birchNearby={enabled:true,weight:.25,observation:{min:0,max:1,tolerance:1}};
  settings.temperature={...settings.temperature,enabled:true,weight:0};
  extras.soilColour.enabled=true;
  extras.palms.enabled=true;
  const plan=compilePlan(store,settings,extras,mode);
  const input={plan,grid,applied:plan.applied,minimumCoverage:.9,eligibility:i=>i<4?'inside':'outside'};
  const policy={strategy:mode,minimumCoverage:.9,locked:false,smooth:true,detail:true,fixedStd:false};
  const text=encodeSession(context,{name:'Parity',truth:grid.cellToCoordinate(0,1),notes:''},policy,new Set(),false,plan);
  return {settings,extras,plan,input,text};
}

for(const mode of ['arithmetic','geometric']){
  test(mode+' mixed evidence agrees across plan, inspector, sensitivity, rendering, replay and report',async()=>{
    const {settings,extras,plan,input,text}=fixture(mode);
    const evaluate=inferenceStrategy(mode);
    const scan=analytical(input,mode);
    assert.equal(plan.applied.length,5);
    assert.ok(Object.isFrozen(plan)&&Object.isFrozen(plan.applied)&&Object.isFrozen(plan.ranges[0].target));
    settings.localRelief.observation.max=200;
    extras.soilColour.hex='#000000';
    assert.deepEqual(plan.inspect(0).clues.map(c=>c.score),[1,.5,.15,1,1]);
    const decoded=decodeSession(text,context);
    const replay=compilePlan(store,applyDrafts(decoded.preset.drafts,defaultSettings(),available),decoded.preset.extraDrafts,mode);
    verifyReplay(decoded,replay);
    const inventory=plan.applied.map(({id})=>({id,label:id,value:'fixture'})).reverse();
    for(let i=0;i<4;i++){
      const expected=evaluate(plan.applied.map(({id,weight,parameter,target})=>({
        weight,score:available.includes(id)?feature(id).compile(target)(raw[id][i]):parameter.scoreAt(i)
      })));
      const inspection=plan.inspect(i);
      assert.deepEqual(inspection.result,expected);
      const clues=appliedClues(inspection,inventory,()=> '');
      assert.deepEqual(sensitivity(clues,mode).original,expected);
      assert.deepEqual(plan.combined.evaluateAt(i),expected);
      assert.deepEqual(replay.combined.evaluateAt(i),expected);
      assert.deepEqual(scan.strategy(scan.sample(i)),expected);
      assert.deepEqual(combinedCompatibilityColor(plan.combined.evaluateAt(i),.9),
        i===0?compatibilityColor(expected.compatibility):[0,0,0,0]);
    }
    assert.equal(scan.inspect(grid.cellToCoordinate(0,4)).status,'outside');
    const options={signal:new AbortController().signal,progress:()=>{},sensitivity:true};
    const bad=JSON.parse(text);bad.observations[0].weight=77;
    await assert.rejects(report(input,JSON.stringify(bad),false,options),/snapshot/);
    const [result]=(await report(input,text,false,options)).results;
    assert.equal(result.truth.compatibility,plan.inspect(1).result.compatibility);
    assert.equal(result.truth.hidden,true);
    assert.equal(result.areas.unknown,grid.getCellArea(0,0));
    assert.equal(result.clues[0].overlappingVeto,mode==='geometric'?grid.getCellArea(0,0):0);
  });
  test(mode+' smoothing interpolates responses, native raw samples are evaluated once',()=>{
    const {plan}=fixture(mode);
    const [terrain,forest]=plan.ranges;
    const fields=[terrain,forest].map(c=>({sample:c.parameter.scoreAt,weight:c.weight,discrete:c.discrete}));
    const smooth=smoothEvidenceSampler(grid,{fields,strategy:mode,palette:compatibilityColor});
    const result=smooth(89.95,-179.90);
    const expected=inferenceStrategy(mode)([{score:.5,weight:2},{score:.25,weight:3}]);
    assert.ok(Math.abs(result.compatibility-expected.compatibility)<1e-10);
    assert.notEqual(result.compatibility,plan.inspect(1).result.compatibility);
    const filled=x=>new Float32Array(PIXELS).fill(x);
    const temperature={min:10,max:15,tolerance:10};
    const job={mode:'combined',strategy:mode,maskLand:false,eligibility:new Uint8Array(PIXELS).fill(1),fields:[
      {id:'temperature',native:'temperature',coarse:filled(100),observation:temperature,weight:2},
      {id:forest.id,coarse:filled(.25),coarseIsScore:true,observation:forest.target,weight:3}
    ]};
    const pixels=renderNativePixels(job,new Map([['temperature',filled(20)]]));
    assert.deepEqual([...pixels.slice(0,4)],compatibilityColor(expected.compatibility));
  });
}

import {importScene,selectScene} from '../src/features/Scene.ts';
for(const mode of ['arithmetic','geometric']){
  test(mode+' scene reasoning and speculative labels cannot affect identical applied evidence',async()=>{
    const {plan,input,text}=fixture(mode);
    const scene={schema:'geoatlas-scene-v1',name:'Scene',
      evidence:[{id:'one',description:'Flat road',scope:'immediate',certainty:'high'}],
      hypotheses:plan.observations.map(observation=>({observation,evidenceIds:['one'],
        classification:'speculative',representativeness:'low'}))};
    const proposed=importScene(JSON.stringify(scene),available,extraAvailable);
    const all=selectScene(proposed.scene,proposed,'speculative');
    const withScene=compilePlan(store,applyDrafts(all.drafts,defaultSettings(),available),all.extraDrafts,mode);
    assert.deepEqual(withScene.observations,plan.observations);
    for(let i=0;i<4;i++)assert.deepEqual(withScene.inspect(i).result,plan.inspect(i).result);
    const {name,truth,notes,policy}=JSON.parse(text);
    const rich=encodeSession(context,{name,truth,notes},policy,new Set(),false,withScene,scene);
    const opts={signal:new AbortController().signal,progress:()=>{},sensitivity:false};
    const r=await report({...input,plan:withScene,applied:withScene.applied},rich,false,opts);
    assert.deepEqual(r.session.scene,scene);
    assert.deepEqual(r.results,(await report(input,text,false,opts)).results);
  });
}
