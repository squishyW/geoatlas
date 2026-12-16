import { assertCompatibility, type Compatibility } from '../features/Parameter.ts';

export interface WeightedEvidence {
  readonly score: Compatibility;
  readonly weight: number;
}
export interface InferenceResult {
  readonly compatibility: Compatibility;
  readonly coverage: number | null;
}
export type InferenceStrategy = (evidence: readonly WeightedEvidence[]) => InferenceResult;

function combine(evidence: readonly WeightedEvidence[], geometric: boolean): InferenceResult {
  // Scale by the largest weight to avoid overflow while preserving ratios.
  let scale = 0;
  for (const { score, weight } of evidence) {
    assertCompatibility(score);
    if (!Number.isFinite(weight) || weight < 0) throw new RangeError('Invalid evidence weight');
    scale = Math.max(scale, weight);
  }
  if (scale === 0) return { compatibility: null, coverage: null };
  let total = 0, known = 0, sum = 0;
  let zero = false;
  for (const { score, weight } of evidence) {
    if (weight === 0) continue;
    const w = weight / scale;
    total += w;
    if (score === null) continue;
    known += w;
    if (geometric) {
      if (score === 0) zero = true;
      else sum += w * Math.log(score);
    } else sum += w * score;
  }
  // A much heavier missing clue can push every known scaled weight
  // into the subnormal range. Preserve the full coverage denominator,
  // but compute compatibility in units of the largest known weight.
  if(known < 2 ** -1022 && evidence.some(e=>e.score!==null&&e.weight>0)){
    const supported=evidence.filter(e=>e.score!==null);
    return {compatibility:combine(supported,geometric).compatibility,coverage:known/total};
  }
  const compatibility = known === 0 ? null : geometric ? (zero ? 0 : Math.exp(sum / known)) : sum / known;
  return { compatibility, coverage: known / total };
}

export const weightedArithmetic: InferenceStrategy = evidence => combine(evidence, false);
export const weightedGeometric: InferenceStrategy = evidence => combine(evidence, true);


// Serializable selection shared by overview, inspector and native tile workers.
// Bump when scientific response, missing-data or aggregation semantics change.
export const MODEL_VERSION='weighted-compatibility-v1';
export type InferenceMode = 'geometric' | 'arithmetic';
export const preferredInferenceMode:InferenceMode='geometric';
export function inferenceStrategy(mode:InferenceMode=preferredInferenceMode):InferenceStrategy{
  return mode==='geometric'?weightedGeometric:weightedArithmetic;
}

export const defaultInferenceStrategy = inferenceStrategy(preferredInferenceMode);

// A presentation-only gate. Zero disables it, including for entirely unknown
// evidence. Small floating-point roundoff at an exact boundary is harmless.
export function meetsEvidenceCoverage(coverage:number|null,minimum=0):boolean {
  if(!Number.isFinite(minimum)||minimum<0||minimum>1)throw new RangeError('Minimum coverage must be between 0 and 1');
  return minimum===0||(coverage!==null&&coverage>0&&coverage+1e-12>=minimum);
}
