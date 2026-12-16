import {weightedArithmetic} from '../src/engine/Inference.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {OBSERVATION_MODELS,rgbToLab,deltaE76,bindObservationModel} from '../src/features/ObservationModels.ts';
import {GeographicGrid} from '../src/grid/GridDefinition.ts';
import {combineParameters} from '../src/engine/CombinedInference.ts';

const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);

test('CIELAB conversion, colour uncertainty and invalid colour samples',()=>{
  const black=rgbToLab([0,0,0]),white=rgbToLab([255,255,255]);
  near(black[0],0);near(white[0],100,0.001);
  near(white[1],0,0.001);near(white[2],0,0.001);
  near(deltaE76(white,black),100,0.001);
  const target=[170,70,30];
  const narrow=OBSERVATION_MODELS.colour.definition('soil','Soil colour').compile({rgb:target,sigma:10});
  const wide=OBSERVATION_MODELS.colour.definition('soil','Soil colour').compile({rgb:target,sigma:30});
  assert.equal(narrow(target),1);
  assert.ok(narrow([160,75,35])>narrow([50,120,180]));
  assert.ok(wide([160,75,35])>narrow([160,75,35]));
  assert.equal(narrow([NaN,0,0]),null);
  assert.throws(()=>rgbToLab([256,0,0]));
  assert.throws(()=>OBSERVATION_MODELS.colour.definition('soil','Soil').compile({rgb:target,sigma:0}));
});

test('categorical fractions support partial affinities and unknown composition',()=>{
  const evaluate=OBSERVATION_MODELS.categorical.definition('forest','Forest type').compile({affinity:{needleleaf:1,mixed:0.5}});
  near(evaluate({needleleaf:0.5,mixed:0.2,broadleaf:0.3}),0.6);
  assert.equal(evaluate({broadleaf:1}),0);
  assert.equal(evaluate({needleleaf:0.2}),null);
  assert.equal(evaluate({needleleaf:1.2,broadleaf:-0.2}),null);
  assert.throws(()=>OBSERVATION_MODELS.categorical.definition('forest','Forest').compile({affinity:{needleleaf:0}}));
});

test('heterogeneous models use the unchanged weighted inference engine',()=>{
  const grid=new GeographicGrid({id:'test',crs:'EPSG:4326',west:0,east:2,south:0,north:1,width:2,height:1});
  const source=values=>({grid,readCell:i=>values[i]});
  const range=bindObservationModel(OBSERVATION_MODELS.range,'height','Height',source([1000,0]),{min:500,max:1500,tolerance:100});
  const colour=bindObservationModel(OBSERVATION_MODELS.colour,'soil','Soil',source([[170,70,30],null]),{rgb:[170,70,30],sigma:20});
  const category=bindObservationModel(OBSERVATION_MODELS.categorical,'forest','Forest',source([{pine:0.5,other:0.5},{pine:1}]),{affinity:{pine:1}});
  const island=bindObservationModel(OBSERVATION_MODELS.boolean,'island','Island',source([false,true]),{expected:true});
  const combined=combineParameters(grid,[range,colour,category,island].map(parameter=>({parameter,weight:1})),weightedArithmetic);
  near(combined.evaluateAt(0).compatibility,0.625);
  near(combined.evaluateAt(0).coverage,1);
  near(combined.evaluateAt(1).compatibility,2/3);
  near(combined.evaluateAt(1).coverage,0.75);
});
