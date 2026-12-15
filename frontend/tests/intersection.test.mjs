import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inferenceStrategy,preferredInferenceMode} from '../src/engine/Inference.ts';
import {combineParameters} from '../src/engine/CombinedInference.ts';
import {GLOBAL_GRID} from '../src/grid/GridDefinition.ts';

test('interactive default is geometric; arithmetic remains available',()=>{
  assert.equal(preferredInferenceMode,'geometric');
  const scores=[{score:1,weight:1},{score:0,weight:1}];
  assert.deepEqual(inferenceStrategy()(scores),{compatibility:0,coverage:1});
  assert.deepEqual(inferenceStrategy('arithmetic')(scores),{compatibility:0.5,coverage:1});
  scores[1].score=0.25;
  assert.equal(inferenceStrategy()(scores).compatibility,0.5);
  scores[1].score=null;
  assert.deepEqual(inferenceStrategy()(scores),{compatibility:1,coverage:0.5});
  assert.deepEqual(inferenceStrategy()([{score:null,weight:1}]),{compatibility:null,coverage:0});
  assert.deepEqual(inferenceStrategy()([]),{compatibility:null,coverage:null});
});
test('coarse inspector uses same explicit strategy as the map',()=>{
  const observations=[{parameter:{id:'a',grid:GLOBAL_GRID,scoreAt:()=>1},weight:2},
    {parameter:{id:'b',grid:GLOBAL_GRID,scoreAt:()=>0.125},weight:1}];
  assert.ok(Math.abs(combineParameters(GLOBAL_GRID,observations,inferenceStrategy()).evaluateAt(0).compatibility-0.5)<1e-12);
  assert.equal(combineParameters(GLOBAL_GRID,observations,inferenceStrategy('arithmetic')).evaluateAt(0).compatibility,2.125/3);
});
