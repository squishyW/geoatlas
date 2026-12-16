import {inferenceStrategy,type InferenceMode,type WeightedEvidence} from './Inference.ts';

// Inspector only. Reuse the production aggregator, including its treatment
// of null, zero and remaining weight, rather than inverting a rounded score.
export function sensitivity<T extends WeightedEvidence>(clues:readonly T[],mode:InferenceMode){
  const evaluate=inferenceStrategy(mode);
  const original=evaluate(clues);
  const vetoes=clues.filter(c=>mode==='geometric'&&c.score===0&&c.weight>0);
  function omission(remaining:readonly T[]){
    const without=evaluate(remaining);
    const delta=without.compatibility===null||original.compatibility===null
      ?null:without.compatibility-original.compatibility;
    return {without,delta};
  }
  return {
    original,vetoes,
    rows:clues.map((clue,i)=>({clue,...omission(clues.filter((_,j)=>i!==j))})),
    allZeros:vetoes.length>1?omission(clues.filter(c=>c.score!==0)):null,
  };
}
