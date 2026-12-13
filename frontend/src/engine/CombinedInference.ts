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
  return {
    grid, observationCount: active.length,
    evaluateAt(index) {
      if (!Number.isSafeInteger(index) || index < 0 || index >= grid.cellCount) {
        throw new RangeError('Inference cell index outside grid');
      }
      return strategy(active.map(({parameter, weight}) => ({ score: parameter.scoreAt(index), weight })));
    },
  };
}
