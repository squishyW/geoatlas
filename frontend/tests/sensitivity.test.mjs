import test from 'node:test';
import assert from 'node:assert/strict';
import {sensitivity} from '../src/engine/Sensitivity.ts';
import {inferenceStrategy} from '../src/engine/Inference.ts';

const evidence=Object.freeze([0,.25,1,null].map((score,i)=>Object.freeze({score,weight:i+1})));
for(const mode of ['geometric','arithmetic']){
  test(mode+' omissions use exact analytical weights and missingness',()=>{
    const report=sensitivity(evidence,mode);
    const evaluate=inferenceStrategy(mode);
    assert.deepEqual(report.original,evaluate(evidence));
    assert.equal(report.vetoes.length,mode==='geometric'?1:0);
    assert.equal(report.allZeros,null);
    report.rows.forEach(({without,delta},i)=>{
      assert.deepEqual(without,evaluate(evidence.filter((_,j)=>i!==j)));
      assert.equal(delta,without.compatibility-report.original.compatibility);
    });
    assert.equal(report.rows[3].without.coverage,1);
    assert.equal(report.rows[3].delta,0);
    assert.ok(report.rows[0].delta>0);
    const [row]=sensitivity([evidence[0]],mode).rows;
    assert.deepEqual(row.without,{compatibility:null,coverage:null});
    assert.equal(row.delta,null);
  });
}
test('multiple vetoes recover only together, retaining missing observations',()=>{
  const clues=[...evidence,{score:0,weight:.01}];
  const r=sensitivity(clues,'geometric');
  assert.equal(r.vetoes.length,2);
  assert.equal(r.rows[0].without.compatibility,0);
  assert.equal(r.rows[4].without.compatibility,0);
  assert.deepEqual(r.allZeros.without,inferenceStrategy('geometric')(evidence.slice(1)));
  assert.ok(r.allZeros.delta>0);
  assert.equal(sensitivity(clues,'arithmetic').allZeros,null);
  assert.deepEqual(sensitivity([clues[0],clues[4],clues[3]],'geometric').allZeros.without,
    {compatibility:null,coverage:0});
  assert.equal(sensitivity([clues[0],clues[4]],'geometric').allZeros.delta,null);
});
