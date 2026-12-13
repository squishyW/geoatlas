import type { GeographicGrid } from '../grid/GridDefinition.ts';

export type Compatibility = number | null;

export interface ParameterSource<Raw> {
  readonly grid: GeographicGrid;
  readCell(index: number): Raw | null;
}

export interface ParameterDefinition<Raw, Observation> {
  readonly id: string;
  readonly name: string;
  // Validate the observation once and return a reusable evaluator.
  compile(observation: Observation): (value: Raw) => Compatibility;
}

export interface EvaluatedParameter {
  readonly id: string;
  readonly grid: GeographicGrid;
  scoreAt(index: number): Compatibility;
}

export function assertCompatibility(score: Compatibility): void {
  if (score !== null && (!Number.isFinite(score) || score < 0 || score > 1)) {
    throw new RangeError('Compatibility must be in [0,1] or null');
  }
}

export function bindParameter<Raw, Observation>(
  definition: ParameterDefinition<Raw, Observation>,
  source: ParameterSource<Raw>,
  observation: Observation,
): EvaluatedParameter {
  const evaluate = definition.compile(observation);
  const grid = source.grid;
  return {
    id: definition.id, grid,
    scoreAt(index) {
      if (!Number.isSafeInteger(index) || index < 0 || index >= grid.cellCount) {
        throw new RangeError('Parameter cell index outside grid');
      }
      const value = source.readCell(index);
      if (value === null) return null;
      const score = evaluate(value);
      assertCompatibility(score);
      return score;
    },
  };
}
