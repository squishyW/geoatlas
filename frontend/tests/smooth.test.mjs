import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GeographicGrid, GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {interpolateScalar, renderSmoothTile, smoothSampler,smoothEvidenceSampler,tileInterpolationPlan, SMOOTH_MAX_ZOOM} from '../src/layers/SmoothTiles.ts';
import {tilePixelCoordinate, TILE_SIZE,renderRasterTile} from '../src/layers/ReliefTiles.ts';

const grid = new GeographicGrid({id:'test',crs:'EPSG:4326',west:0,east:2,south:0,north:2,width:2,height:2});
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, a+' != '+b);

test('a recorded occurrence influences only its own cell on a smooth combined map', () => {
  const plant = {weight: 1, discrete: true, sample: i => i === 0 ? 1 : null};
  const climate = {weight: 1, discrete: false, sample: () => 0};
  const sample = fields => smoothSampler(grid, {fields, strategy:'arithmetic', palette: () => [0,0,0,0]});
  assert.equal(sample([climate, plant])(1.5, 0.99), 0.5);
  assert.equal(sample([climate, plant])(1.5, 1.01), 0);
  assert.equal(sample([plant])(1.5, 1.01), null);
  const gradient = {...climate, sample: i => i % 2, weight: 3};
  near(sample([gradient, plant])(1.5, 0.75), (0.25 * 3 + 1) / 4);
  near(sample([gradient, plant])(1.5, 1.25), 0.75);
});

test('bilinear interpolation uses cell centres and preserves exact samples',()=>{
  const values=[0,0.5,0.5,1];
  const sample=i=>values[i];
  for(let i=0;i<4;i++){
    const c=grid.indexToCell(i), p=grid.cellToCoordinate(c.row,c.column);
    near(interpolateScalar(grid,sample,p.lat,p.lon),values[i]);
  }
  near(interpolateScalar(grid,sample,1,1),0.5);
  near(interpolateScalar(grid,sample,1.25,0.75),0.25);
  assert.equal(interpolateScalar(grid,sample,3,1),null);
});

test('excluded or unknown centre remains unknown; invalid neighbours cannot bleed in',()=>{
  const sample=i=>i===0?0.8:null;
  near(interpolateScalar(grid,sample,1.01,0.99),0.8);
  assert.equal(interpolateScalar(grid,sample,0.99,0.99),null);
  assert.equal(interpolateScalar(grid,sample,1.01,1.01),null);
  const partlyKnown=i=>[0,1,null,1][i];
  near(interpolateScalar(grid,partlyKnown,1,1),2/3);
});

test('global interpolation wraps antimeridian and clamps latitude',()=>{
  const world=new GeographicGrid({id:'global-test',crs:'EPSG:4326',west:-180,east:180,south:-90,north:90,width:4,height:2});
  const sample=i=>[0,0,0,1][i%4];
  near(interpolateScalar(world,sample,45,-180),0.5);
  near(interpolateScalar(world,sample,45,180),0.5);
  near(interpolateScalar(world,sample,90,-135),0);
});

test('high zoom interpolates scalar values before palette and preserves masked cells',()=>{
  const z=11,x=1024,y=1024;
  const sample=i=> {
    const col=i%GLOBAL_GRID.definition.width;
    return col>=1802?null:col===1800?0:col===1801?1:0;
  };
  const rgba=renderSmoothTile({sample,palette:v=>[Math.round(v*255),0,0,255]},()=>[0,0,0,0],z,x,y);
  const shades=new Set();
  for(let c=0;c<TILE_SIZE;c++)shades.add(rgba[c*4]);
  assert.ok(shades.size>20);
  const masked=renderSmoothTile({sample:()=>null,palette:()=>[255,0,0,255]},()=>[190,160,90,180],z,x,y);
  assert.deepEqual([...masked.slice(0,4)],[190,160,90,180]);
  assert.throws(()=>renderSmoothTile({sample,palette:()=>[0,0,0,255]},()=>[0,0,0,0],SMOOTH_MAX_ZOOM+1,0,0),RangeError);
  const p=tilePixelCoordinate(z,x,y,0,0);
  assert.ok(p.lon>0&&p.lat<0);
});

test('smooth intersection combines continuous samples before aggregation, without spreading occurrence support',()=>{
  const a={weight:1,discrete:false,sample:i=>i%2===0?1:0};
  const b={weight:1,discrete:false,sample:i=>i%2===0?0:1};
  const plant={weight:1,discrete:true,sample:i=>i===0?1:null};
  const palette=()=>[0,0,0,0];
  const sample=smoothSampler(grid,{fields:[a,b],palette,strategy:'geometric'});
  near(sample(1.5,1),0.5);
  assert.equal(sample(1.5,0.5),0);
  assert.equal(sample(1.5,1.5),0);
  const onlyPlant=smoothSampler(grid,{fields:[plant],palette,strategy:'geometric'});
  assert.equal(onlyPlant(1.5,0.99),1);
  assert.equal(onlyPlant(1.5,1.01),null);
  const weak={weight:1,discrete:false,sample:()=>0.25};
  near(smoothSampler(grid,{fields:[a,weak],palette,strategy:'geometric'})(1.5,0.5),0.5);
  near(smoothSampler(grid,{fields:[a,weak],palette,strategy:'arithmetic'})(1.5,0.5),0.625);
});

test('smooth coverage gate uses weighted known centre evidence without changing inspection scores',()=>{
  const known={weight:3,discrete:false,sample:()=>1};
  const sparse={weight:1,discrete:true,sample:()=>null};
  const palette=()=>[241,125,45,255];
  const raster={fields:[known,sparse],palette,strategy:'geometric',minimumCoverage:.8};
  assert.deepEqual(smoothEvidenceSampler(grid,raster)(1.5,.5),{compatibility:1,coverage:.75});
  assert.equal(smoothSampler(grid,raster)(1.5,.5),1);
  // A deliberately visible fallback proves filtered partial scores do not leak.
  const fallback=()=>[190,160,90,180];
  const tile=renderSmoothTile(raster,fallback,0,0,0);
  assert.ok(tile.every(v=>v===0));
  const allowed=renderSmoothTile({...raster,minimumCoverage:.75},fallback,0,0,0);
  assert.deepEqual([...allowed.slice(0,4)],palette());
  assert.deepEqual([...renderSmoothTile({...raster,minimumCoverage:0},fallback,0,0,0).slice(0,4)],palette());
  const missing={...raster,fields:[{...known,sample:()=>null}]};
  assert.deepEqual([...renderSmoothTile(missing,fallback,0,0,0).slice(0,4)],fallback());
});

import {referenceRender,referenceInterpolate,benchmarkRaster,fallback} from './helpers/reference-renderer.mjs';
test('optimized tiles are byte-identical to reference at global, antimeridian and close zoom',()=>{
  const combined=benchmarkRaster();
  const raw={sample:i=>i%11===0?null:(i%317)-100,palette:v=>[Math.round(v+100)%256,40,120,255]};
  for(const [z,x,y] of [[0,0,0],[4,15,0],[9,0,230],[12,2048,2048]]){
    for(const raster of [combined,{...combined,strategy:'arithmetic',minimumCoverage:1},raw])
      assert.deepEqual(renderSmoothTile(raster,fallback,z,x,y),referenceRender(raster,fallback,z,x,y));
  }
});
test('native coarse sampling plan matches the previous scalar interpolation exactly',()=>{
  const plan=tileInterpolationPlan(9,511,220);
  const sample=i=>i%13===0?null:(i%113)/112;
  for(const row of [0,1,77,128,255])for(const col of [0,1,55,128,255]){
    const {lat,lon}=tilePixelCoordinate(9,511,220,col,row);
    assert.equal(plan.sample(sample,row,col),referenceInterpolate(GLOBAL_GRID,sample,lat,lon));
  }
});
test('discrete tile reuses cell colours at close zoom without changing pixels',()=>{
  const calls=new Map();
  const color=i=>{calls.set(i,(calls.get(i)??0)+1);return [i%256,10,20,255];};
  const tile=renderRasterTile(color,6,32,32);
  const expectedCells=new Set();
  const expected=new Uint8ClampedArray(TILE_SIZE*TILE_SIZE*4);
  // Derive the number of unique cells from the actual geographic grid and
  // tile coordinates, rather than assuming a fixed upper bound.
  for(let row=0;row<TILE_SIZE;row++)for(let col=0;col<TILE_SIZE;col++){
    const {lat,lon}=tilePixelCoordinate(6,32,32,col,row);
    const cell=GLOBAL_GRID.coordinateToCell(lat,lon);
    const i=GLOBAL_GRID.cellToIndex(cell.row,cell.column);
    expectedCells.add(i);
    expected.set([i%256,10,20,255],(row*TILE_SIZE+col)*4);
  }
  assert.ok(expectedCells.size<TILE_SIZE*TILE_SIZE,'Fixture must contain repeated cells');
  assert.equal(calls.size,expectedCells.size);
  for(const i of expectedCells)assert.equal(calls.get(i),1,'Cell '+i+' must be evaluated exactly once');
  assert.deepEqual(tile,expected);
});
