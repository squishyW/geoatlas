import type {Coordinate} from '../grid/GridDefinition.ts';
import {meetsEvidenceCoverage,type InferenceMode} from './Inference.ts';
import {analytical,type AnalyticalInput} from './Analytical.ts';

export const thresholds=[.25,.5,.75,.9] as const;
const candidates=()=>thresholds.map(min=>({min,area:0}));
function count(bins:ReturnType<typeof candidates>,score:number|null,area:number){
  if(score!==null)for(const bin of bins)if(score>=bin.min)bin.area+=area;
}
export interface RunOptions {
  signal:AbortSignal;
  progress:(fraction:number)=>void;
  sensitivity:boolean;
}

// Nonnegative IEEE doubles have lexicographically ordered big-endian bytes.
// Select the lower weighted median in eight bounded passes without a blocking
// global sort, retaining only scored pairs in fixed-size chunks.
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
    let target=total/2;
    for(let byte=0;byte<8;byte++){
      const bins=new Float64Array(256);
      for(let b=0;b<this.blocks.length;b++){
        const block=this.blocks[b],end=Math.min(CHUNK,this.size-b*CHUNK)*16;
        entries:for(let i=0;i<end;i+=16){
          for(let j=0;j<byte;j++)if(block.getUint8(i+j)!==prefix.getUint8(j))continue entries;
          bins[block.getUint8(i+byte)]+=block.getFloat64(i+8);
        }
        await pause((byte+(b+1)/this.blocks.length)/8);
      }
      let chosen=0;
      for(let j=0;j<256;j++){
        if(!bins[j])continue;
        chosen=j;
        if(target<=bins[j])break;
        target-=bins[j];
      }
      prefix.setUint8(byte,chosen);
    }
    return prefix.getFloat64(0);
  }
}

function rank(greater:number,tied:number,known:number,unknown:number){
  const atLeast=Math.min(1,(greater+tied)/known);
  return {atLeast,strictlyGreater:greater/known,tieMass:tied/known,
    top1:atLeast<=.01,top5:atLeast<=.05,top10:atLeast<=.10,
    bounds:[atLeast*known/(known+unknown),(atLeast*known+unknown)/(known+unknown)]};
}

export async function evaluateArea(input:AnalyticalInput,mode:InferenceMode,point:Coordinate|null,options:RunOptions){
  const {grid,land,eligibility,minimumCoverage}=input;
  const {inspect,sample,strategy}=analytical(input,mode);
  const truth=inspect(point),target=truth?.compatibility??null;
  const areas={eligible:0,known:0,unknown:0,filtered:0,zero:0,candidates:candidates()};
  const coverage=[0,.25,.5,.75,1].map(min=>({min,area:0}));
  const median=new WeightedMedian();
  let greater=0,tied=0,maximum:number|null=null,unknownEligibilityCells=0;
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
    for(let col=0;col<width;col++){
      const i=row*width+col;
      if(i%128===0)await pause(.8*i/grid.cellCount);
      const status=eligibility(i);
      if(status==='unknown')unknownEligibilityCells++;
      if(status!=='inside')continue;
      const fraction=land?land[i]:1;
      if(!(fraction>0&&fraction<=1))throw new Error('Invalid eligible land fraction');
      const area=full*fraction;
      areas.eligible+=area;
      const evidence=sample(i);
      const result=strategy(evidence);
      const score=result.compatibility;
      coverage[Math.floor(result.coverage!*4)].area+=area;
      if(!meetsEvidenceCoverage(result.coverage,minimumCoverage))areas.filtered+=area;
      if(score===null){areas.unknown+=area;continue;}
      areas.known+=area;
      if(score===0)areas.zero+=area;
      count(areas.candidates,score,area);
      if(maximum===null||score>maximum)maximum=score;
      median.add(score,area);
      if(target!==null){
        if(score>target)greater+=area;
        else if(score===target)tied+=area;
      }
    }
  }
  const weightedMedian=await median.select(areas.known,f=>pause(.8+.2*f));
  options.signal.throwIfAborted();
  options.progress(1);
  return {mode,weighting:land?'land fraction':'full cells',areas,unknownEligibilityCells,
    coverage,maximum,weightedMedian,truth,
    rank:target===null||!areas.known?null:rank(greater,tied,areas.known,areas.unknown)};
}
