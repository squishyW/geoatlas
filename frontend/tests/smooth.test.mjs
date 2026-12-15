import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GeographicGrid, GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {interpolateScalar, renderSmoothTile, smoothSampler,smoothEvidenceSampler, SMOOTH_MAX_ZOOM} from '../src/layers/SmoothTiles.ts';
import {tilePixelCoordinate, TILE_SIZE} from '../src/layers/ReliefTiles.ts';

const grid = new GeographicGrid({id:'test',crs:'EPSG:4326',west:0,east:2,south:0,north:2,width:2,height:2});
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, a+' != '+b);

test('a recorded occurrence influences only its own cell on a smooth combined map', () => {
  const plant = {weight: 1, discrete: true, sample: i => i === 0 ? 1 : null};
  const climate = {weight: 1, discrete: false, sample: () => 0};
  const sample = fields => smoothSampler(grid, {fields, palette: () => [0,0,0,0]});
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
