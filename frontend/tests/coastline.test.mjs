import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CoastlineMask,clipPixels,COAST_MAX_ZOOM} from '../src/map/CoastlineMask.ts';
import {tilePixelCoordinate,TILE_SIZE} from '../src/layers/ReliefTiles.ts';

const feature=(coordinates)=>({type:'Feature',properties:{},geometry:{type:'Polygon',coordinates}});
const collection=(...features)=>({type:'FeatureCollection',features});
const rect=(w,s,e,n)=>[[w,s],[e,s],[e,n],[w,n],[w,s]];
const at=(tile,row,col)=>tile[row*TILE_SIZE+col];

test('coastline tile geometry preserves polygon holes and unions overlaps',()=>{
  const mask=new CoastlineMask(collection(
    feature([rect(-120,-60,120,60),rect(-30,-20,30,20)]),
    feature([rect(10,-10,50,10)])));
  const tile=mask.tile(0,0,0);
  for(let row=0;row<TILE_SIZE;row++)for(let col=0;col<TILE_SIZE;col++){
    const {lon,lat}=tilePixelCoordinate(0,0,0,col,row);
    const outer=lon>=-120&&lon<120&&lat>=-60&&lat<60;
    const hole=lon>=-30&&lon<30&&lat>=-20&&lat<20;
    const island=lon>=10&&lon<50&&lat>=-10&&lat<10;
    assert.equal(at(tile,row,col),Number((outer&&!hole)||island));
  }
  assert.equal(mask.tile(0,0,0),tile);
});

test('fine coastline tiles are independent of analytical cell boundaries',()=>{
  const z=14,x=8192,y=8192;
  const left=tilePixelCoordinate(z,x,y,0,0).lon;
  const right=tilePixelCoordinate(z,x,y,255,255).lon;
  const cut=(left+right)/2;
  const mask=new CoastlineMask(collection(feature([rect(-1,-1,cut,1)])));
  const tile=mask.tile(z,x,y);
  for(let row=0;row<TILE_SIZE;row++){
    assert.equal(at(tile,row,0),1);
    assert.equal(at(tile,row,255),0);
  }
  assert.throws(()=>mask.tile(COAST_MAX_ZOOM+1,0,0),/Invalid coastline tile/);
});

test('coastline alpha clipping does not modify compatibility colour or fill missing data',()=>{
  const rgba=new Uint8ClampedArray([10,20,30,200,40,50,60,255,70,80,90,0]);
  assert.deepEqual([...clipPixels(rgba,new Uint8Array([0,1,1]))],[10,20,30,0,40,50,60,255,70,80,90,0]);
  assert.throws(()=>clipPixels(rgba,new Uint8Array(1)),/size mismatch/);
});

test('real bundled Natural Earth mask is valid, including split antimeridian polygons',()=>{
  const data=JSON.parse(readFileSync(new URL('../src/map/ne_110m_land.geojson',import.meta.url),'utf8'));
  const mask=new CoastlineMask(data);
  const tile=mask.tile(0,0,0);
  assert.ok(tile.some(v=>v===0)&&tile.some(v=>v===1));
  assert.ok(mask.tile(4,0,8).every(v=>v===0||v===1));
  assert.ok(mask.tile(4,15,8).every(v=>v===0||v===1));
});

test('malformed coastline geometry fails explicitly',()=>{
  assert.throws(()=>new CoastlineMask(collection(feature([[[0,0],[1,1],[2,0],[3,1]]]))),/Unclosed/);
  assert.throws(()=>new CoastlineMask(collection()),/Empty/);
});
