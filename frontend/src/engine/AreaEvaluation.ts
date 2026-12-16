import type {Coordinate} from '../grid/GridDefinition.ts';
import {meetsEvidenceCoverage,type InferenceMode} from './Inference.ts';
import {analytical,type AnalyticalInput} from './Analytical.ts';

export const thresholds=[.25,.5,.75,.9] as const;
const candidates=()=>thresholds.map(min=>({min,area:new AreaSum()}));
function count(bins:ReturnType<typeof candidates>,score:number|null,area:number){
  if(score!==null)for(const bin of bins)if(score>=bin.min)bin.area.add(area);
}
export interface RunOptions {
  signal:AbortSignal;
  progress:(fraction:number)=>void;
  sensitivity:boolean;
}

// Compensate area sums at quantile and membership boundaries. Scores are
// still compared exactly, including adjacent representable values.
class AreaSum {
  value=0;
  error=0;
  add(area:number){
    const y=area-this.error;
    const next=this.value+y;
    this.error=(next-this.value)-y;
    this.value=next;
  }
}
function totals(bins:readonly {min:number;area:AreaSum}[]){
  return bins.map(({min,area})=>({min,area:area.value}));
}
// Select the lower weighted median by ordered big-endian score bytes.
// Carry cumulative area across passes instead of subtracting from a
// shrinking target or relaxing the boundary by a global epsilon.
const CHUNK=8192;
class WeightedMedian {
  blocks:DataView[]=[];
  size=0;
  add(score:number,area:number){
    const offset=this.size++%CHUNK;
    if(!offset)this.blocks.push(new DataView(new ArrayBuffer(CHUNK*16)));
    const block=this.blocks[this.blocks.length-1];
    block.setFloat64(offset*16,score||0);
    block.setFloat64(offset*16+8,area);
  }
  async select(total:number,pause:(progress:number)=>Promise<void>){
    if(!this.size)return null;
    const prefix=new DataView(new ArrayBuffer(8));
    const target=total/2,below=new AreaSum();
    for(let byte=0;byte<8;byte++){
      const bins=Array.from({length:256},()=>new AreaSum());
      for(let b=0;b<this.blocks.length;b++){
        const block=this.blocks[b],end=Math.min(CHUNK,this.size-b*CHUNK)*16;
        entries:for(let i=0;i<end;i+=16){
          for(let j=0;j<byte;j++)if(block.getUint8(i+j)!==prefix.getUint8(j))continue entries;
          bins[block.getUint8(i+byte)].add(block.getFloat64(i+8));
        }
        await pause((byte+(b+1)/this.blocks.length)/8);
      }
      let chosen=0;
      for(let j=0;j<256;j++){
        if(!bins[j].value)continue;
        chosen=j;
        if(below.value+(bins[j].value-below.error)>=target)break;
        below.add(bins[j].value);
      }
      prefix.setUint8(byte,chosen);
    }
    return prefix.getFloat64(0);
  }
}

function rank(greater:number,tied:number,known:number,unknown:number){
  const atLeast=Math.min(1,(greater+tied)/known);
  return {atLeast,strictlyGreater:greater/known,tieMass:tied/known,
    top1:atLeast<=.01+Number.EPSILON,top5:atLeast<=.05+Number.EPSILON,top10:atLeast<=.10+Number.EPSILON,
    bounds:[atLeast*known/(known+unknown),(atLeast*known+unknown)/(known+unknown)]};
}

function distance(a:Coordinate,b:Coordinate){
  const rad=Math.PI/180;
  const h=Math.sin((a.lat-b.lat)*rad/2)**2+
    Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lon-b.lon)*rad/2)**2;
  return 12742.0176*Math.asin(Math.sqrt(Math.min(1,h)));
}

export async function evaluateArea(input:AnalyticalInput,mode:InferenceMode,point:Coordinate|null,options:RunOptions){
  const {grid,land,eligibility,minimumCoverage}=input;
  const {inspect,sample,strategy}=analytical(input,mode);
  const truth=inspect(point),target=truth?.compatibility??null;
  const filtered=new AreaSum(),zero=new AreaSum(),retained=candidates();
  const coverage=[0,.25,.5,.75,1].map(min=>({min,area:new AreaSum()}));
  const nearby=point?[10,25,50].map(km=>({km,best:null as number|null,sum:new AreaSum(),known:new AreaSum(),eligible:new AreaSum()})):[];
  const clues=options.sensitivity?input.applied.map(({id})=>({
    id,known:new AreaSum(),zero:new AreaSum(),exclusiveVeto:new AreaSum(),overlappingVeto:new AreaSum(),without:candidates()
  })):[];
  // Each omission references the same mutable per-cell samples. Recombine
  // with production normalization, avoiding subtraction of nearly equal sums.
  let omissions:ReturnType<typeof sample>[]|undefined;
  const median=new WeightedMedian();
  const known=new AreaSum(),unknown=new AreaSum(),greater=new AreaSum(),tied=new AreaSum();
  let maximum:number|null=null,unknownEligibilityCells=0;
  let last=performance.now();
  async function pause(progress:number){
    options.signal.throwIfAborted();
    if(performance.now()-last<10)return;
    options.progress(progress);
    await new Promise(resolve=>setTimeout(resolve,0));
    options.signal.throwIfAborted();
    last=performance.now();
  }
  const {width,height}=grid.definition;
  for(let row=0;row<height;row++){
    const full=grid.getCellArea(row,0);
    // Latitude separation alone is a lower bound on great-circle distance.
    const near=point&&Math.abs(grid.cellToCoordinate(row,0).lat-point.lat)*Math.PI/180*6371.0088<=50;
    for(let col=0;col<width;col++){
      const i=row*width+col;
      if(i%128===0)await pause(.8*i/grid.cellCount);
      const status=eligibility(i);
      if(status==='unknown')unknownEligibilityCells++;
      if(status!=='inside')continue;
      const fraction=land?land[i]:1;
      if(!(fraction>0&&fraction<=1))throw new Error('Invalid eligible land fraction');
      const area=full*fraction;
      const evidence=sample(i);
      const result=strategy(evidence);
      const score=result.compatibility;
      if(near&&point){
        const km=distance(point,grid.cellToCoordinate(row,col));
        for(const n of nearby)if(km<=n.km){
          n.eligible.add(area);
          if(score!==null){
            n.known.add(area);n.sum.add(area*score);
            if(n.best===null||score>n.best)n.best=score;
          }
        }
      }
      if(clues.length){
        omissions??=clues.map((_,j)=>evidence.filter((_,k)=>k!==j));
        let zeros=0;
        for(const e of evidence)if(e.score===0)zeros++;
        for(let j=0;j<clues.length;j++){
          const c=clues[j],s=evidence[j].score;
          if(s!==null)c.known.add(area);
          if(s===0){
            c.zero.add(area);
            if(mode==='geometric'){
              if(zeros===1)c.exclusiveVeto.add(area);
              else c.overlappingVeto.add(area);
            }
          }
          if(mode==='geometric'&&zeros>Number(s===0))continue;
          count(c.without,strategy(omissions[j]).compatibility,area);
        }
      }
      coverage[Math.floor(result.coverage!*4)].area.add(area);
      if(!meetsEvidenceCoverage(result.coverage,minimumCoverage))filtered.add(area);
      if(score===null){unknown.add(area);continue;}
      known.add(area);
      if(score===0)zero.add(area);
      count(retained,score,area);
      if(maximum===null||score>maximum)maximum=score;
      median.add(score,area);
      if(target!==null){
        if(score>target)greater.add(area);
        else if(score===target)tied.add(area);
      }
    }
  }
  const areas={known:known.value,unknown:unknown.value,eligible:known.value+unknown.value,
    filtered:filtered.value,zero:zero.value,candidates:totals(retained)};
  const weightedMedian=await median.select(areas.known,f=>pause(.8+.2*f));
  median.blocks.length=0;
  options.signal.throwIfAborted();
  options.progress(1);
  options.signal.throwIfAborted();
  return {mode,weighting:land?'land fraction':'full cells',areas,unknownEligibilityCells,
    coverage:totals(coverage),maximum,weightedMedian,truth,
    clues:clues.map(c=>({id:c.id,known:c.known.value,zero:c.zero.value,exclusiveVeto:c.exclusiveVeto.value,
      overlappingVeto:c.overlappingVeto.value,without:totals(c.without)})),
    nearby:nearby.map(n=>({km:n.km,best:n.best,known:n.known.value,eligible:n.eligible.value,
      mean:n.known.value?n.sum.value/n.known.value:null})),
    rank:target===null||!areas.known?null:rank(greater.value,tied.value,areas.known,areas.unknown)};
}

export async function compare(input:AnalyticalInput,modes:readonly InferenceMode[],
  point:Coordinate|null,options:RunOptions){
  const results=[];
  for(const mode of modes){
    const base=results.length;
    results.push(await evaluateArea(input,mode,point,{...options,
      progress:f=>options.progress((base+f)/modes.length)}));
    options.signal.throwIfAborted();
  }
  return results;
}
