import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDetailCatalogue,detailFor,decodeDetailTile,renderDetailTile} from '../src/layers/DetailTiles.ts';

const raw={schema:'geoatlas-detail-v1',landMask:true,datasets:[
  {id:'sample',unit:'m',minZoom:6,maxZoom:7,arcSeconds:60}
]};

test('detail catalogue validates sources and mask availability',()=>{
  const catalogue=parseDetailCatalogue(raw);
  assert.equal(detailFor(catalogue,'sample','m',true).maxZoom,7);
  assert.equal(detailFor(catalogue,'sample','mm',false),undefined);
  assert.equal(detailFor({...catalogue,landMask:false},'sample','m',true),undefined);
  assert.throws(()=>parseDetailCatalogue({...raw,datasets:[raw.datasets[0],raw.datasets[0]]}),/Duplicate/);
});

test('native tile decoding is little endian and preserves NaN',()=>{
  const buffer=new ArrayBuffer(256*256*4);
  const view=new DataView(buffer);
  view.setFloat32(0,-12.5,true);
  view.setFloat32(4,NaN,true);
  const values=decodeDetailTile(buffer);
  assert.equal(values[0],-12.5);
  assert.ok(Number.isNaN(values[1]));
  assert.throws(()=>decodeDetailTile(new ArrayBuffer(4)),/length/);
  view.setFloat32(0,Infinity,true);
  assert.throws(()=>decodeDetailTile(buffer),/Infinite/);
});

test('native pixels retain coarse eligibility and unknown masks',()=>{
  const values=new Float32Array(256*256).fill(100);
  values[1]=NaN;
  const color=()=>[12,34,56,255];
  const inside=renderDetailTile(values,6,32,32,()=> 'inside',color);
  assert.deepEqual([...inside.slice(0,8)],[12,34,56,255,0,0,0,0]);
  assert.ok(renderDetailTile(values,6,32,32,()=> 'outside',color).every(v=>v===0));
  assert.deepEqual([...renderDetailTile(values,6,32,32,()=> 'unknown',color).slice(0,4)],[190,160,90,180]);
});
