import type {InferencePlan} from '../engine/InferencePlan.ts';
import type {Compatibility} from './Parameter.ts';
export interface InspectorClue {id:string;label:string;value:string;target:string;weight:number;score:Compatibility}
export interface InspectorValue {id:string;label:string;category:string;value:string;status:'known'|'missing'|'unloaded'}
export type MatchBand='weak'|'partial'|'strong'|'unknown';
// Descriptive display bands only; never used by inference.
export function matchBand(score:Compatibility):MatchBand {
  return score===null?'unknown':score<.5?'weak':score<.8?'partial':'strong';
}
export function matchLabel(score:Compatibility):string{
  return score===null?'Unknown':score===0?'No match':score===1?'Full match':
    {weak:'Weak match',partial:'Partial match',strong:'Strong match',unknown:'Unknown'}[matchBand(score)];
}
export function formatInspectorScore(score:Compatibility):string{
  return score===null?'Unknown':score>0&&score<.001?'<0.001':score<1&&score>.999?'>0.999':score.toFixed(3);
}
export function groupInspectorClues<T extends Pick<InspectorClue,'score'>>(clues:readonly T[]){
  const bands:MatchBand[]=['weak','partial','strong','unknown'];
  return bands.map(band=>({band,clues:clues.filter(c=>matchBand(c.score)===band).sort((a,b)=>(a.score??0)-(b.score??0))})).filter(g=>g.clues.length);
}
export function groupInspectorValues(values:readonly InspectorValue[]){
  const groups=new Map<string,InspectorValue[]>();
  for(const v of values){const g=groups.get(v.category);if(g)g.push(v);else groups.set(v.category,[v]);}
  return [...groups].map(([category,values])=>({category,values,known:values.filter(v=>v.status==='known').length,
    missing:values.filter(v=>v.status==='missing').length,unloaded:values.filter(v=>v.status==='unloaded').length}));
}



// Inventory values include inactive and unloaded layers. Scientific scores
// and their order always come from the applied plan, never the inventory.
export function appliedClues(inspection:ReturnType<InferencePlan['inspect']>,values:readonly InspectorValue[],
  unitFor:(id:string)=>string):InspectorClue[]{
  return inspection.clues.map(({id,target,score,weight})=>{
    const {label,value}=values.find(v=>v.id===id)!;
    let description='Target: registered presence (not actual distribution)';
    if('min' in target){
      const unit=unitFor(id);
      description=`Target: ${target.min}–${target.max}${unit} · tolerance ${target.tolerance}${unit}`;
    }else if('hex' in target){
      description='Target: '+target.hex+' · ΔE uncertainty '+target.sigma;
    }
    return {id,label,value,target:description,weight,score};
  });
}
