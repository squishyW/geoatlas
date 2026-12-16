import {compare,type RunOptions} from './AreaEvaluation.ts';
import type {AnalyticalInput} from './Analytical.ts';
import {MODEL_VERSION,type InferenceMode} from './Inference.ts';
import {verifyReportSnapshot} from '../features/EvaluationSession.ts';
import type {Coordinate} from '../grid/GridDefinition.ts';

export async function report(input:AnalyticalInput,sessionJSON:string,both:boolean,options:RunOptions){
  // Only called with the validated, locally encoded session snapshot.
  const session=JSON.parse(sessionJSON) as {policy:{strategy:InferenceMode};truth:Coordinate|null};
  if(input.plan)verifyReportSnapshot(session,input.plan,input.minimumCoverage);
  const modes:InferenceMode[]=both?['geometric','arithmetic']:[session.policy.strategy];
  const results=await compare(input,modes,session.truth,options);
  return {schema:'geoatlas-report-v1',model:MODEL_VERSION,session,
    configuration:{grid:input.grid.definition,resolution:'analytical cells only',areaUnit:'km²',
      sensitivity:options.sensitivity,modes,coverageFilter:'display only',
      rankDenominator:'eligible known area',nearby:'great-circle cell centres',
      coverageBins:'lower inclusive, upper exclusive; 1 separate'},results};
}

// One owner per panel. Replacement and session changes invalidate queued
// completions as well as asking the scan to stop.
export class EvaluationRun {
  private current?:AbortController;
  cancel(){
    this.current?.abort();
    this.current=undefined;
  }
  async start<T>(work:(signal:AbortSignal)=>Promise<T>,publish:(result:T)=>void,failed:(e:unknown)=>void){
    this.cancel();
    const controller=this.current=new AbortController();
    try{
      const result=await work(controller.signal);
      if(this.current===controller)publish(result);
    }catch(error){
      if(this.current===controller)failed(error);
    }finally{
      if(this.current===controller)this.current=undefined;
    }
  }
}
