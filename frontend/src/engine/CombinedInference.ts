import type { GeographicGrid } from '../grid/GridDefinition.ts';
import type { EvaluatedParameter } from '../features/Parameter.ts';
import { defaultInferenceStrategy, type InferenceResult, type InferenceStrategy } from './Inference.ts';

export interface ActiveObservation {
  readonly parameter: EvaluatedParameter;
  readonly weight: number;
}

export interface CombinedInference {
  readonly grid: GeographicGrid;
  readonly observationCount: number;
  evaluateAt(index: number): InferenceResult;
  createSampler(): (index:number)=>{weight:number;score:number|null}[];
}

export function combineParameters(
  grid: GeographicGrid,
  observations: readonly ActiveObservation[],
  strategy: InferenceStrategy = defaultInferenceStrategy,
): CombinedInference {
  const active = observations.map(({ parameter, weight }) => {
    if (!Number.isFinite(weight) || weight < 0) throw new RangeError('Invalid observation weight');
    if (Object.entries(grid.definition).some(([key, value]) =>
      parameter.grid.definition[key as keyof typeof grid.definition] !== value)) {
      throw new Error('Observation grid does not match inference grid');
    }
    return { parameter, weight };
  }).filter(o => o.weight > 0);
  if (new Set(active.map(o => o.parameter.id)).size !== active.length) {
    throw new Error('Duplicate active parameter');
  }
  // Each consumer owns its scratch. Never share a mutable evidence buffer
  // between asynchronous scans, inspection and the live renderer.
  function createSampler(){
    const evidence=active.map(({weight})=>({weight,score:null as number|null}));
    return (index:number)=>{
      if (!Number.isSafeInteger(index) || index < 0 || index >= grid.cellCount) {
        throw new RangeError('Inference cell index outside grid');
      }
      for(let j=0;j<active.length;j++)evidence[j].score=active[j].parameter.scoreAt(index);
      return evidence;
    };
  }
  const sample=createSampler();
  return Object.freeze({
    grid, observationCount: active.length,createSampler,
    evaluateAt(index:number){return strategy(sample(index));}
  });
}
