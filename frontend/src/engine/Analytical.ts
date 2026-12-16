import type {GeographicGrid,Coordinate} from '../grid/GridDefinition.ts';
import type {DomainStatus} from '../layers/LandBundle.ts';
import {combineParameters,type ActiveObservation} from './CombinedInference.ts';
import {inferenceStrategy,meetsEvidenceCoverage,type InferenceMode} from './Inference.ts';

import type {InferencePlan} from './InferencePlan.ts';

export interface AnalyticalInput {
  plan?:InferencePlan;
  grid:GeographicGrid;
  applied:readonly (ActiveObservation & {id:string})[];
  eligibility:(index:number)=>DomainStatus;
  land?:Float32Array;
  minimumCoverage:number;
}

export function analytical(input:AnalyticalInput,mode:InferenceMode){
  const {grid,applied,eligibility,land,minimumCoverage}=input;
  if(!applied.length||applied.some(o=>o.weight<=0))throw new Error('Apply observations before evaluation');
  if(land&&land.length!==grid.cellCount)throw new Error('Land grid mismatch');
  const strategy=inferenceStrategy(mode);
  if(input.plan&&(input.plan.grid!==grid||input.plan.applied!==applied))
    throw new Error('Analytical evidence differs from applied plan');
  const combined=input.plan?.mode===mode?input.plan.combined:combineParameters(grid,applied,strategy);
  const sample=combined.createSampler();
  function inspect(point:Coordinate|null){
    if(!point)return null;
    const cell=grid.coordinateToCell(point.lat,point.lon);
    const index=cell?grid.cellToIndex(cell.row,cell.column):null;
    const status=index===null?'off-grid':eligibility(index);
    const result=index!==null&&status==='inside'?combined.evaluateAt(index):null;
    return {cell,status,compatibility:result?.compatibility??null,coverage:result?.coverage??null,
      hidden:result?!meetsEvidenceCoverage(result.coverage,minimumCoverage):null,
      zero:result?.compatibility==null?null:result.compatibility===0};
  }
  return {inspect,sample,strategy};
}
