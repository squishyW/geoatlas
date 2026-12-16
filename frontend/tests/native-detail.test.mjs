import {test} from 'node:test';
import {NativeDetailClient} from '../src/layers/NativeDetailClient.ts';
import assert from 'node:assert/strict';
import {PIXELS,tileIndices,renderNativePixels,nativeMinZoom,nativeAllowedForMode,COVER_NATIVE_FILES} from '../src/layers/NativeTileModel.ts';
import {compatibilityColor} from '../src/layers/CompatibilityPalette.ts';
import {GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {tilePixelCoordinate} from '../src/layers/ReliefTiles.ts';

const filled=v=>new Float32Array(PIXELS).fill(v);
const field=(id,native,coarse,observation,weight=1)=>({id,native,coarse,observation,weight});
const observation={min:500,max:1500,tolerance:0};
const job={strategy:'arithmetic',z:6,x:32,y:32,mode:'combined',eligibility:new Uint8Array(PIXELS).fill(1),maskLand:true,
  fields:[field('elevation','elevation',filled(0),observation,2),
          field('precipitation',undefined,filled(100),observation,1)]};
const pixel=(array,i)=>[...array.slice(i*4,i*4+4)];

test('native combined inference recomputes scores and retains coarse evidence',()=>{
  const elevation=filled(1000);
  elevation[1]=0;
  elevation[2]=NaN;
  const data=new Map([['elevation',elevation],['land',filled(1)]]);
  const pixels=renderNativePixels(job,data);
  assert.deepEqual(pixel(pixels,0),[...compatibilityColor(2/3)]);
  assert.deepEqual(pixel(pixels,1),[...compatibilityColor(0)]);
  assert.deepEqual(pixel(pixels,2),[...compatibilityColor(0)]);
  const coverage=renderNativePixels({...job,mode:'coverage'},data);
  assert.deepEqual(pixel(coverage,2),[...compatibilityColor(1/3)]);
});

test('native no data stays unknown; land and domain masks dominate',()=>{
  const land=filled(1);land[0]=0;
  const eligibility=new Uint8Array(PIXELS).fill(1);eligibility[1]=2;eligibility[2]=0;
  const data=new Map([['elevation',filled(NaN)],['land',land]]);
  const pixels=renderNativePixels({...job,mode:'compatibility',fields:[job.fields[0]],eligibility},data);
  assert.deepEqual(pixel(pixels,0),[0,0,0,0]);
  assert.deepEqual(pixel(pixels,1),[190,160,90,180]);
  assert.deepEqual(pixel(pixels,2),[0,0,0,0]);
  assert.deepEqual(pixel(pixels,3),[156,156,156,255]);
});

test('detail grid lookup follows the existing analytical grid',()=>{
  const indices=tileIndices(8,128,128);
  const p=tilePixelCoordinate(8,128,128,20,30);
  const c=GLOBAL_GRID.coordinateToCell(p.lat,p.lon);
  assert.equal(indices[30*256+20],GLOBAL_GRID.cellToIndex(c.row,c.column));
  assert.equal(tileIndices(12,2048,2048).length,PIXELS);
  assert.equal(tileIndices(14,8192,8192).length,PIXELS);
  assert.throws(()=>tileIndices(15,0,0),RangeError);
});

test('LC100 finer cover is delayed until bounded close-zoom reads',()=>{
  assert.equal(nativeMinZoom('treeCover'),9);
  assert.equal(nativeMinZoom('bareCover'),9);
  assert.equal(nativeMinZoom('grassCover'),9);
  assert.equal(nativeMinZoom('cropCover'),9);
  assert.equal(nativeMinZoom('elevation'),6);
});
test('mixed-resolution renderer consumes interpolated coarse compatibility without applying range twice',()=>{
  const fine=filled(1000);
  const fields=[field('elevation','elevation',filled(0),observation,2),
    {...field('precipitation',undefined,filled(0.5),observation,1),coarseIsScore:true}];
  const data=new Map([['elevation',fine],['land',filled(1)]]);
  const pixels=renderNativePixels({...job,fields},data);
  assert.deepEqual(pixel(pixels,0),[...compatibilityColor(2.5/3)]);
  fields[1].coarse[0]=NaN;
  assert.deepEqual(pixel(renderNativePixels({...job,fields},data),0),[...compatibilityColor(1)]);
});

test('native combined mode retains colour and occurrence evidence without treating unknown as zero',()=>{
  const data=new Map([['elevation',filled(1000)],['land',filled(1)]]);
  const soil=filled(0.5),plants=filled(NaN);
  plants[1]=1;
  const mixed={...job,fields:[job.fields[0]],extraScores:[{values:soil,weight:1},{values:plants,weight:1}]};
  const pixels=renderNativePixels(mixed,data);
  assert.deepEqual(pixel(pixels,0),[...compatibilityColor(2.5/3)]);
  assert.deepEqual(pixel(pixels,1),[...compatibilityColor(3.5/4)]);
  const coverage=renderNativePixels({...mixed,mode:'coverage'},data);
  assert.deepEqual(pixel(coverage,0),[...compatibilityColor(0.75)]);
  assert.deepEqual(pixel(coverage,1),[...compatibilityColor(1)]);
});

test('intersection is applied to mixed native and coarse clues, with coverage unchanged',()=>{
  const fine=filled(1000);
  const fields=[field('elevation','elevation',filled(0),observation,2),
    {...field('treeCover',undefined,filled(0.25),observation,1),coarseIsScore:true}];
  fields[1].coarse[1]=0;fields[1].coarse[2]=NaN;
  const data=new Map([['elevation',fine],['land',filled(1)]]);
  const geometric={...job,fields,strategy:'geometric'};
  const pixels=renderNativePixels(geometric,data);
  assert.deepEqual(pixel(pixels,0),[...compatibilityColor(Math.pow(0.25,1/3))]);
  assert.deepEqual(pixel(pixels,1),[...compatibilityColor(0)]);
  assert.deepEqual(pixel(pixels,2),[...compatibilityColor(1)]);
  assert.deepEqual(pixel(renderNativePixels({...geometric,strategy:'arithmetic'},data),0),[...compatibilityColor(0.75)]);
  assert.deepEqual(pixel(renderNativePixels({...geometric,mode:'coverage'},data),2),[...compatibilityColor(2/3)]);
});

test('native metadata client keeps common valid layers and reports rejected sources',async t=>{
  const workers=[];
  const old=Object.getOwnPropertyDescriptor(globalThis,'Worker');
  class FakeWorker{
    constructor(){this.index=workers.length;workers.push(this);}
    postMessage(m){
      const keys=this.index===0?['elevation','grassCover']:['elevation'];
      queueMicrotask(()=>this.onmessage({data:{id:m.id,keys,warnings:['tree cover invalid']}}));
    }
    terminate(){this.terminated=true;}
  }
  Object.defineProperty(globalThis,'Worker',{configurable:true,value:FakeWorker});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'Worker',old);else delete globalThis.Worker;});
  const files=[new File(['fixture'],'detail-elevation.tif')];
  const client=await NativeDetailClient.open(files);
  assert.deepEqual([...client.keys],['elevation']);
  assert.ok(client.warnings.includes('tree cover invalid'));
  assert.ok(client.warnings.some(w=>w.includes('grassCover')));
  client.dispose();
  assert.ok(workers.every(w=>w.terminated));
});

test('regional cover compatibility and coverage never switch to native pixel semantics',()=>{
  for(const key of Object.keys(COVER_NATIVE_FILES)){
    assert.equal(nativeAllowedForMode(key,'relief'),true);
    for(const mode of ['compatibility','combined','coverage'])assert.equal(nativeAllowedForMode(key,mode),false);
  }
  for(const key of ['elevation','temperature','precipitation','variability']){
    assert.equal(nativeAllowedForMode(key,'combined'),true);
  }
  const observation={min:5,max:25,tolerance:10};
  const native= nativeAllowedForMode('builtUpCover','combined')?'builtUpCover':undefined;
  const fields=[field('builtUpCover',native,filled(15),observation)];
  const data=new Map([['builtUpCover',filled(100)],['land',filled(1)]]);
  for(const z of [8,9,12]){
    const result=renderNativePixels({...job,z,fields,strategy:'geometric'},data);
    assert.deepEqual(pixel(result,0),[...compatibilityColor(1)]);
  }
});

test('native combined gate counts coarse and native evidence and leaves other modes unfiltered',()=>{
  const fine=filled(1000);
  const fields=[field('elevation','elevation',filled(0),observation,2),
    {...field('treeCover',undefined,filled(1),observation,1),coarseIsScore:true}];
  fields[1].coarse[1]=NaN;
  fields[1].coarse[2]=0;
  const data=new Map([['elevation',fine],['land',filled(1)]]);
  const combined={...job,fields,strategy:'geometric',minimumCoverage:.75};
  const pixels=renderNativePixels(combined,data);
  assert.deepEqual(pixel(pixels,0),compatibilityColor(1));
  assert.deepEqual(pixel(pixels,1),[0,0,0,0]);
  assert.deepEqual(pixel(pixels,2),compatibilityColor(0));
  assert.deepEqual(pixel(renderNativePixels({...combined,minimumCoverage:0},data),1),compatibilityColor(1));
  assert.deepEqual(pixel(renderNativePixels({...combined,mode:'coverage'},data),1),compatibilityColor(2/3));
  assert.deepEqual(pixel(renderNativePixels({...combined,mode:'compatibility',fields:[fields[0]]},data),1),compatibilityColor(1));
});

import {lockApplies} from '../src/layers/NativeTileModel.ts';
test('evaluation lock only affects combined results and their evidence',()=>{
  for(const mode of ['combined','coverage','relief','compatibility']){
    assert.equal(lockApplies(true,mode),['combined','coverage'].includes(mode));
    assert.equal(lockApplies(false,mode),false);
  }
});
