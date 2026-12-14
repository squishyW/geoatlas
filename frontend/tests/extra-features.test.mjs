import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EXTRA_IDS,EXTRA_FEATURES,defaultExtras,extraRaster,unpackRGB,rgbFromHex,bindExtra,validateExtras,validateExtraRaster} from '../src/features/ExtraFeatures.ts';
import {GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {combineParameters} from '../src/engine/CombinedInference.ts';

const fixture=(id,initial)=>{
  const f=EXTRA_FEATURES[id], values=new Float32Array(GLOBAL_GRID.cellCount).fill(NaN);
  values.set(initial);
  return {values,manifest:{id:f.id,unit:f.unit,grid:GLOBAL_GRID.definition}};
};

test('packed RGB is exact and treated as a three-channel colour, not a scalar interval',()=>{
  assert.deepEqual(unpackRGB(0x000000),[0,0,0]);
  assert.deepEqual(unpackRGB(0xffffff),[255,255,255]);
  assert.deepEqual(rgbFromHex('#ab5034'),[171,80,52]);
  assert.equal(unpackRGB(NaN),null);
  assert.equal(unpackRGB(0x1000000),null);
  assert.equal(unpackRGB(0.5),null);
  const r=fixture('soilColour',[0xab5034,0xab5035,0xffffff,NaN]);
  validateExtraRaster(r);
  const parameter=bindExtra('soilColour',r,{...defaultExtras().soilColour,enabled:true});
  assert.equal(parameter.scoreAt(0),1);
  assert.ok(parameter.scoreAt(1)>parameter.scoreAt(2));
  assert.equal(parameter.scoreAt(3),null);
});

test('recorded plant presence is positive evidence and all unrecorded cells remain unknown',()=>{
  const r=fixture('palms',[1,NaN,1,NaN]);
  validateExtraRaster(r);
  const parameter=bindExtra('palms',r,defaultExtras().palms);
  assert.equal(parameter.scoreAt(0),1);
  assert.equal(parameter.scoreAt(1),null);
  r.values[1]=0;
  assert.throws(()=>validateExtraRaster(r),/Invalid presence/);
  assert.equal(parameter.scoreAt(1),null);
});

test('extra observations participate in normal weighted inference and coverage',()=>{
  const soil=fixture('soilColour',[0xab5034,0xffffff,NaN]);
  const plants=fixture('birch',[1,NaN,1]);
  const map=new Map([[soil.manifest.id,soil],[plants.manifest.id,plants]]);
  const settings=defaultExtras();
  settings.soilColour.enabled=true;settings.birch.enabled=true;settings.palms.enabled=true;
  const applied=validateExtras(settings,map);
  assert.equal(applied.palms.enabled,false);
  const combined=combineParameters(GLOBAL_GRID,EXTRA_IDS.filter(id=>applied[id].enabled).map(id=>({
    parameter:bindExtra(id,extraRaster(map,id),applied[id]),weight:applied[id].weight
  })));
  assert.equal(combined.evaluateAt(0).compatibility,1);
  assert.equal(combined.evaluateAt(0).coverage,1);
  assert.ok(combined.evaluateAt(1).compatibility<1);
  assert.equal(combined.evaluateAt(1).coverage,0.5);
  assert.equal(combined.evaluateAt(2).compatibility,1);
  assert.equal(combined.evaluateAt(2).coverage,0.5);
  settings.birch.weight=0;
  assert.throws(()=>validateExtras(settings,map),/weight must be positive/);
});
