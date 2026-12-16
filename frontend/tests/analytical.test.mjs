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

import {compare} from '../src/engine/AreaEvaluation.ts';
test('great circle recovery crosses the antimeridian and accounts for latitude',async()=>{
  const input=fixture([[1,null,.5,0]]);
  input.grid=new GeographicGrid({...input.grid.definition,west:-180,east:-179.6,north:80.05,south:79.95});
  input.applied[0].parameter.grid=input.grid;
  const r=await run(input,{lat:80,lon:179.99});
  assert.equal(r.truth.status,'off-grid');
  const n=r.nearby[0];
  assert.equal(n.best,1);
  close(n.mean,.5);
  close(n.eligible,r.areas.eligible);
  close(n.known,r.areas.known);
  const equator=fixture([[1,.5,null,0]]);
  equator.grid=new GeographicGrid({...input.grid.definition,north:.05,south:-.05});
  equator.applied[0].parameter.grid=equator.grid;
  const e=await run(equator,{lat:0,lon:179.99});
  close(e.nearby[0].mean,1);
  close(e.nearby[1].mean,.75);
  close(e.nearby[2].mean,.5);
});
test('strategy comparison preserves input, omits missing and overlapping vetoes correctly',async()=>{
  const input=fixture([[0,0,null,1],[0,1,.5,null]]);
  const before=JSON.stringify(input);
  const [g,a]=await compare(input,['geometric','arithmetic'],input.grid.cellToCoordinate(0,1),
    {signal:new AbortController().signal,progress:()=>{},sensitivity:true});
  assert.equal(JSON.stringify(input),before);
  const unit=input.grid.getCellArea(0,0);
  assert.equal(g.truth.compatibility,0);
  close(a.truth.compatibility,2/3);
  assert.equal(g.rank.atLeast,1);
  close(a.rank.atLeast,.5);
  close(g.clues[0].known,3*unit);
  close(g.clues[0].zero,2*unit);
  close(g.clues[0].exclusiveVeto,unit);
  close(g.clues[0].overlappingVeto,unit);
  close(g.clues[0].without[1].area,2*unit);
  close(g.clues[1].without[1].area,unit);
  assert.equal(a.clues[0].exclusiveVeto,0);
});
test('cancelled scans never return a completed result',async()=>{
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(run(fixture([[1]]),null,'geometric',{signal:controller.signal}),{name:'AbortError'});
});

import {EvaluationRun,report} from '../src/engine/EvaluationRun.ts';
test('obsolete completions and errors cannot publish into a newer session',async()=>{
  const runner=new EvaluationRun(),published=[];
  let finish;
  const old=runner.start(signal=>new Promise(resolve=>{
    finish=()=>{assert.equal(signal.aborted,true);resolve('old');};
  }),v=>published.push(v),assert.fail);
  await runner.start(async()=> 'new',v=>published.push(v),assert.fail);
  finish();await old;
  const pending=runner.start(async()=>{throw Error('obsolete');},assert.fail,assert.fail);
  runner.cancel();await pending;
  assert.deepEqual(published,['new']);
});
test('benchmark ignores all exploration settings and respects exact ties',async()=>{
  const input=fixture([[1,1,1,1,.999999999]]);
  const truth=input.grid.cellToCoordinate(0,0);
  const evaluate=detail=>report(input,JSON.stringify({truth,policy:{strategy:'geometric',detail,smooth:detail,locked:!detail}}),
    true,{signal:new AbortController().signal,progress:()=>{},sensitivity:false});
  const first=await evaluate(false),replay=await evaluate(true);
  assert.deepEqual(first.results,replay.results);
  for(const r of first.results){
    close(r.rank.atLeast,.8);
    close(r.rank.tieMass,.8);
    assert.equal(r.rank.strictlyGreater,0);
  }
});

test('top-area cutoffs include exact boundary ties and median takes lower plateau',async()=>{
  for(const n of [1,5,10,50]){
    const input=fixture([Array.from({length:100},(_,i)=>i<n?1:0)]);
    const r=await run(input,input.grid.cellToCoordinate(0,0));
    assert.equal(r.rank.top1,n<=1);
    assert.equal(r.rank.top5,n<=5);
    assert.equal(r.rank.top10,n<=10);
    assert.equal(r.weightedMedian,0);
  }
});

test('median respects small genuine area differences and totals use compensated sums',async()=>{
  const input=fixture([[0,1,1]]);
  input.land=new Float32Array([1,1,1e-15]);
  assert.equal((await run(input)).weightedMedian,1);
  const all=fixture([Array(100).fill(1)]);
  const r=await run(all,null,'arithmetic',{sensitivity:true});
  assert.equal(r.coverage[4].area,r.areas.known);
  assert.equal(r.areas.candidates[3].area,r.areas.known);
  assert.equal(r.clues[0].known,r.areas.known);
});
test('nearly complete coverage remains in the partial bin under the tolerant presentation gate',async()=>{
  const input=fixture([[1],[null]]);
  input.applied[1].weight=1e-13;
  input.minimumCoverage=1;
  const r=await run(input,input.grid.cellToCoordinate(0,0));
  assert.ok(r.truth.coverage<1);
  assert.equal(r.truth.hidden,false);
  assert.equal(r.coverage[3].area,r.areas.known);
  assert.equal(r.coverage[4].area,0);
});
test('all longitudes near the pole and exact adjacent score ties',async()=>{
  const input=fixture([[1,1,1-Number.EPSILON,0]]);
  input.grid=new GeographicGrid({...input.grid.definition,north:90,south:89.9,west:-180,east:180});
  input.applied[0].parameter.grid=input.grid;
  const r=await run(input,{lat:90,lon:-180},'arithmetic');
  assert.equal(r.nearby[0].eligible,r.areas.eligible);
  assert.equal(r.rank.tieMass,.5);
});
test('abort at final progress cannot publish a stale scan',async()=>{
  const controller=new AbortController();
  await assert.rejects(run(fixture([[1]]),null,'geometric',{
    signal:controller.signal,progress:f=>{if(f===1)controller.abort();}
  }),{name:'AbortError'});
});
