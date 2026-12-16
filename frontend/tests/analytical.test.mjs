import test from 'node:test';
import assert from 'node:assert/strict';
import {GeographicGrid} from '../src/grid/GridDefinition.ts';
import {analytical} from '../src/engine/Analytical.ts';

function fixture(columns,rows=1){
  const width=columns[0].length/rows;
  const grid=new GeographicGrid({id:'fixture',crs:'EPSG:4326',west:0,east:width,south:0,north:rows,width,height:rows});
  const applied=columns.map((values,k)=>({id:String(k),weight:k+1,
    parameter:{grid,id:String(k),scoreAt:i=>values[i]}}));
  return {grid,applied,eligibility:()=> 'inside',minimumCoverage:0};
}
test('analytical inspection keeps eligibility, missing scores and zero distinct',()=>{
  const input=fixture([[0,null,1,1]]);
  input.eligibility=i=>['inside','inside','unknown','outside'][i];
  const {inspect}=analytical(input,'geometric');
  const at=i=>inspect(input.grid.cellToCoordinate(0,i));
  assert.equal(at(0).zero,true);
  assert.equal(at(1).zero,null);
  assert.equal(at(1).coverage,0);
  assert.equal(at(2).status,'unknown');
  assert.equal(at(3).status,'outside');
  assert.equal(at(3).coverage,null);
  assert.equal(inspect(null),null);
});

import {evaluateArea} from '../src/engine/AreaEvaluation.ts';
const run=(input,point=null,mode='geometric',opts={})=>evaluateArea(input,mode,point,
  {signal:new AbortController().signal,progress:()=>{},sensitivity:false,...opts});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, String(a)+' versus '+b);

test('latitude, fractional land, weighted median, and unscored area',async()=>{
  const input=fixture([[0,.5,1,null]],2);
  input.land=new Float32Array([.25,.5,1,.5]);
  const a=input.grid.getCellArea(0,0),b=input.grid.getCellArea(1,0);
  assert.ok(a<b);
  const r=await run(input);
  close(r.areas.eligible,.75*a+1.5*b);
  close(r.areas.known,.75*a+b);
  close(r.areas.unknown,.5*b);
  close(r.areas.zero,.25*a);
  close(r.coverage[0].area,.5*b);
  close(r.areas.candidates[1].area,.5*a+b);
  assert.equal(r.weightedMedian,1);
  assert.equal(r.maximum,1);
});
test('ties, filtered truth and rank bounds use all known scores before presentation',async()=>{
  const input=fixture([[.5,.5,1,0,null],[null,null,null,null,null]]);
  input.minimumCoverage=.8;
  const r=await run(input,input.grid.cellToCoordinate(0,0));
  assert.equal(r.truth.hidden,true);
  close(r.truth.coverage,1/3);
  close(r.areas.filtered,r.areas.eligible);
  close(r.rank.atLeast,.75);
  close(r.rank.strictlyGreater,.25);
  close(r.rank.tieMass,.5);
  close(r.rank.bounds[0],.6);
  close(r.rank.bounds[1],.8);
  assert.equal(r.weightedMedian,.5);
  assert.equal(r.rank.top10,false);
});
test('empty domain, missing evidence and outside truth remain explicit',async()=>{
  const input=fixture([[null,null]]);
  const point=input.grid.cellToCoordinate(0,0);
  const missing=await run(input,point);
  assert.equal(missing.rank,null);
  assert.equal(missing.maximum,null);
  assert.equal(missing.truth.status,'inside');
  assert.equal(missing.areas.unknown,missing.areas.eligible);
  const empty=await run({...input,eligibility:i=>i?'unknown':'outside'},point);
  assert.equal(empty.truth.status,'outside');
  assert.equal(empty.unknownEligibilityCells,1);
  assert.equal(empty.areas.eligible,0);
  assert.equal(empty.weightedMedian,null);
  assert.equal(empty.rank,null);
});
