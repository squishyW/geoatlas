import test from 'node:test';
import assert from 'node:assert/strict';
import {weightedArithmetic,weightedGeometric} from '../src/engine/Inference.ts';
import {sensitivity} from '../src/engine/Sensitivity.ts';
import {GeographicGrid} from '../src/grid/GridDefinition.ts';
import {evaluateArea} from '../src/engine/AreaEvaluation.ts';

const sum=list=>list.reduce((a,b)=>a+b,0);
function near(actual,expected){
  if(expected===null)return assert.equal(actual,null);
  assert.ok(actual!==null&&Math.abs(actual-expected)<=2e-12*Math.max(1,Math.abs(expected)),actual+' != '+expected);
}
// Reference uses unscaled weight fractions and a direct product of powers.
function reference(rows,mode){
  const valid=rows.filter(r=>r.score!==null&&r.weight>0);
  const known=sum(valid.map(r=>r.weight)),total=sum(rows.map(r=>r.weight));
  const score=!known?null:mode==='arithmetic'
    ?sum(valid.map(r=>r.score*(r.weight/known)))
    :valid.reduce((p,r)=>p*Math.pow(r.score,r.weight/known),1);
  return {score,coverage:total?known/total:null};
}
function random(seed){
  return list=>list[(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%list.length];
}
for(const [mode,aggregate] of [['geometric',weightedGeometric],['arithmetic',weightedArithmetic]]){
  test(mode+' retains known evidence even if scaling against missing weights underflows',()=>{
    for(const score of [0,.5,1])for(const missing of [1,Number.MAX_VALUE]){
      const r=aggregate([{score,weight:Number.MIN_VALUE},{score:null,weight:missing}]);
      near(r.compatibility,score);
      assert.equal(r.coverage,Number.MIN_VALUE/missing);
    }
    assert.equal(aggregate([{score:0,weight:Number.MIN_VALUE},{score:1,weight:Number.MAX_VALUE}]).compatibility,
      mode==='geometric'?0:1);
  });
  test(mode+' direct product or sum agrees with seeded evidence, normalization and omissions',()=>{
    const pick=random(839);
    for(let n=0;n<500;n++){
      const rows=Array.from({length:1+n%9},()=>({score:pick([0,.1,.25,.5,.5,.99,1,null,null]),
        weight:pick([0,1e-14,.01,.25,1,1,2,100,1e8,1e-40,4])}));
      const r=sensitivity(rows,mode);
      function check(got,subset){
        const expected=reference(subset,mode);
        near(got.compatibility,expected.score);near(got.coverage,expected.coverage);
      }
      check(r.original,rows);
      check(aggregate(rows.map(e=>({...e,weight:e.weight*1e250}))),rows);
      r.rows.forEach(({without},i)=>check(without,rows.filter((_,k)=>k!==i)));
      if(r.allZeros)check(r.allZeros.without,rows.filter(e=>e.score!==0));
    }
  });
  test(mode+' independent area, rank, median, recovery and global omission checks',async()=>{
    const pick=random(7531),width=10,height=6;
    const grid=new GeographicGrid({id:'audit',crs:'EPSG:4326',west:-180,east:-179,south:69.7,north:70.3,width,height});
    const rad=Math.PI/180,R=6371.0088;
    const truth={lat:70.05,lon:-179.95};
    const options={signal:new AbortController().signal,progress:()=>{},sensitivity:true};
    for(let trial=0;trial<20;trial++){
      const cells=Array.from({length:width*height},(_,i)=>{
        const row=Math.floor(i/width),col=i%width;
        const lat=(70.25-row*.1)*rad,lon=(-179.95+col*.1)*rad;
        const distance=R*Math.acos(Math.min(1,Math.sin(lat)*Math.sin(truth.lat*rad)+Math.cos(lat)*Math.cos(truth.lat*rad)*Math.cos(lon-truth.lon*rad)));
        const fraction=pick([.125,.25,.5,.75,1]);
        const area=2*R*R*.1*rad*Math.cos(lat)*Math.sin(.05*rad)*fraction;
        const status=i===20?'inside':pick(['inside','outside','inside','unknown','inside']);
        // Binary and missing measurements produce exact geometric plateaus.
        const evidence=[1,2,4].map(weight=>({weight,score:pick([0,0,1,1,1,null,null])}));
        if(i===20)evidence[0].score=1;
        return {area,fraction,distance,status,evidence,...reference(evidence,mode)};
      });
      const applied=[1,2,4].map((weight,k)=>({id:String(k),weight,parameter:{id:String(k),grid,scoreAt:i=>cells[i].evidence[k].score}}));
      const r=await evaluateArea({grid,applied,eligibility:i=>cells[i].status,minimumCoverage:.8,
        land:Float32Array.from(cells,c=>c.fraction)},mode,truth,options);
      const eligible=cells.filter(c=>c.status==='inside'),known=eligible.filter(c=>c.score!==null);
      const area=rows=>sum(rows.map(c=>c.area)),K=area(known),A=area(eligible);
      near(r.areas.eligible,A);near(r.areas.known,K);near(r.areas.unknown,area(eligible.filter(c=>c.score===null)));
      near(r.areas.filtered,area(eligible.filter(c=>c.coverage<.8)));
      const target=cells[20].score;
      near(r.truth.compatibility,target);
      const ge=area(known.filter(c=>c.score>=target));
      near(r.rank.atLeast,ge/K);near(r.rank.tieMass,area(known.filter(c=>c.score===target))/K);
      near(r.rank.strictlyGreater,area(known.filter(c=>c.score>target))/K);
      near(r.rank.bounds[0],ge/A);near(r.rank.bounds[1],(ge+A-K)/A);
      let cumulative=0;
      const median=[...known].sort((a,b)=>a.score-b.score).find(c=>(cumulative+=c.area)>=K/2);
      near(r.weightedMedian,median.score);
      for(const n of r.nearby){
        const local=known.filter(c=>c.distance<=n.km);
        near(n.eligible,area(eligible.filter(c=>c.distance<=n.km)));near(n.known,area(local));
        near(n.mean,sum(local.map(c=>c.score*c.area))/area(local));near(n.best,Math.max(...local.map(c=>c.score)));
      }
      for(const [k,clue] of r.clues.entries()){
        const zeros=eligible.filter(c=>c.evidence[k].score===0);
        const shared=zeros.filter(c=>c.evidence.some((e,j)=>j!==k&&e.score===0));
        near(clue.zero,area(zeros));near(clue.exclusiveVeto,mode==='geometric'?area(zeros)-area(shared):0);
        near(clue.overlappingVeto,mode==='geometric'?area(shared):0);
        for(const bin of clue.without)near(bin.area,area(eligible.filter(c=>
          reference(c.evidence.filter((_,j)=>j!==k),mode).score>=bin.min)));
      }
    }
  });
}
