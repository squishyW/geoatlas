import {FEATURES,type FeatureId} from './FeatureRegistry.ts';
import {EXTRA_IDS,defaultExtras,type ExtraId,type ExtraSettings} from './ExtraFeatures.ts';
import {defaultSettings,draftsFrom,type ObservationDrafts} from './ObservationSettings.ts';
import {importJsonPreset,JSON_PRESET_SCHEMA} from './JsonPreset.ts';

export const SCENE_LIMIT=65536;
export const scopes=['object','immediate','landscape','regional','climate'] as const;
export type Scope=typeof scopes[number];
const levels=['low','medium','high'] as const;
type Level=typeof levels[number];
export const classes=['core','supporting','speculative'] as const;
export type Classification=typeof classes[number];
export type ClueId=FeatureId|ExtraId;
export interface Visual {
  id:string;description:string;scope:Scope;certainty:Level;
  alternatives?:string[];notes?:string;
}
type Proposal={id:ClueId;weight:number;min?:number;max?:number;tolerance?:number;hex?:string;sigma?:number};
export interface Hypothesis {
  observation:Proposal;evidenceIds:string[];classification:Classification;
  relationship?:string;representativeness?:Level;reasoning?:string;limitations?:string;
}
export interface Scene {
  schema:'geoatlas-scene-v1';name:string;notes?:string;evidence:Visual[];hypotheses:Hypothesis[];
}
export interface Selection {drafts:ObservationDrafts;extraDrafts:ExtraSettings}

function fields(v:unknown,keys:string):asserts v is Record<string,unknown>{
  if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Expected a scene object');
  for(const key of Object.keys(v))if(!keys.split(' ').includes(key))throw new Error('Unexpected scene field '+key);
}
function text(v:unknown,max:number,label:string):asserts v is string{
  if(typeof v!=='string'||!v.trim()||v.length>max)throw new Error(label+' must contain 1–'+max+' characters');
}
function choice(v:unknown,options:readonly string[],label:string){
  if(typeof v!=='string'||!options.includes(v))throw new Error('Invalid '+label+'. Choose '+options.join(', '));
}
function optional(v:Record<string,unknown>,keys:string){
  for(const key of keys.split(' '))if(key in v)text(v[key],1000,key);
}

export function importScene(source:string,available:readonly FeatureId[],extras:readonly ExtraId[]){
  if(source.length>SCENE_LIMIT)throw new Error('Scene exceeds 65,536 characters');
  let root:unknown;
  try{root=JSON.parse(source.replace(/^\uFEFF/,''));}catch{throw new Error('Invalid scene JSON');}
  fields(root,'schema name evidence hypotheses notes');
  if(root.schema!=='geoatlas-scene-v1')throw new Error('Expected geoatlas-scene-v1');
  text(root.name,120,'Scene name');
  optional(root,'notes');
  if(!Array.isArray(root.evidence)||!root.evidence.length||root.evidence.length>100)
    throw new Error('Provide 1–100 visual observations');
  const ids=new Set<string>();
  for(const e of root.evidence){
    fields(e,'id description scope certainty alternatives notes');
    text(e.id,64,'Evidence ID');
    if(!/^[A-Za-z0-9_-]+$/.test(e.id)||ids.has(e.id))throw new Error('Invalid or duplicate evidence ID '+e.id);
    ids.add(e.id);
    text(e.description,1000,'Description');
    choice(e.scope,scopes,'scope');choice(e.certainty,levels,'certainty');
    optional(e,'notes');
    if('alternatives' in e){
      if(!Array.isArray(e.alternatives)||e.alternatives.length>8)throw new Error('Expected up to eight alternatives');
      for(const alt of e.alternatives)text(alt,240,'Alternative');
    }
  }
  if(!Array.isArray(root.hypotheses)||root.hypotheses.length>FEATURES.length+EXTRA_IDS.length)
    throw new Error('Expected a bounded hypotheses array');
  for(const h of root.hypotheses){
    fields(h,'observation evidenceIds classification relationship representativeness reasoning limitations');
    if(!Array.isArray(h.evidenceIds)||!h.evidenceIds.length||h.evidenceIds.some(id=>!ids.has(id))||
      new Set(h.evidenceIds).size!==h.evidenceIds.length)throw new Error('Missing, duplicate or unknown evidence reference');
    choice(h.classification,classes,'classification');
    if('representativeness' in h)choice(h.representativeness,levels,'representativeness');
    optional(h,'relationship reasoning limitations');
  }
  // Validate ALL proposals together, including initially disabled variants.
  const drafts=draftsFrom(defaultSettings()),extraDrafts=defaultExtras();
  for(const id of FEATURES)drafts[id].enabled=false;
  const original=root.hypotheses.length?importJsonPreset(JSON.stringify({
    schema:JSON_PRESET_SCHEMA,name:root.name,observations:root.hypotheses.map(h=>h.observation)
  }),drafts,extraDrafts,available,extras):{drafts,extraDrafts};
  const scene=root as unknown as Scene;
  return {scene,...selectScene(scene,original,'supporting')};
}

export function entry(selection:Selection,id:ClueId){
  return Object.hasOwn(selection.drafts,id)?selection.drafts[id as FeatureId]:selection.extraDrafts[id as ExtraId];
}
export function selectScene(scene:Scene,current:Selection,through:Classification):Selection{
  const next={drafts:{...current.drafts},extraDrafts:{...current.extraDrafts}};
  for(const h of scene.hypotheses){
    const id=h.observation.id,enabled=classes.indexOf(h.classification)<=classes.indexOf(through);
    if(Object.hasOwn(next.drafts,id)){
      const f=id as FeatureId;
      next.drafts[f]={...next.drafts[f],enabled};
    }else{
      const f=id as ExtraId;
      next.extraDrafts[f]={...next.extraDrafts[f],enabled};
    }
  }
  return next;
}
export function edited(h:Hypothesis,current:Selection){
  const original=h.observation;
  const now=entry(current,original.id);
  if(Number(now.weight)!==original.weight)return true;
  if('min' in now)return (['min','max','tolerance'] as const).some(k=>!now[k].trim()||Number(now[k])!==original[k]);
  return original.id==='soilColour'&&(now.hex!==original.hex||now.sigma!==original.sigma);
}

// Restore proposed values for omitted hypotheses without enabling them.
// The session's applied observations always win, including edited targets.
export function restoreProposals(applied:Selection,proposed:Selection):Selection{
  const drafts={...applied.drafts},extraDrafts={...applied.extraDrafts};
  for(const id of FEATURES)if(!drafts[id].enabled)drafts[id]={...proposed.drafts[id],enabled:false};
  for(const id of EXTRA_IDS)if(!extraDrafts[id].enabled)extraDrafts[id]={...proposed.extraDrafts[id],enabled:false};
  return {drafts,extraDrafts};
}

// Only successful transactions dispatch these transitions. In particular,
// replacement of the draft never retags an already applied map.
export interface Provenance {scene:Scene|null;appliedScene:Scene|null}
export const emptyProvenance:Provenance={scene:null,appliedScene:null};
export function provenance(previous:Provenance,event:
  {type:'draft'|'commit'|'restore';scene:Scene|null}|{type:'clear'|'preset'}):Provenance{
  switch(event.type){
    case 'draft':return {...previous,scene:event.scene};
    case 'commit':return {...previous,appliedScene:event.scene};
    case 'restore':return {scene:event.scene,appliedScene:event.scene};
    case 'preset':return {...previous,scene:null};
    case 'clear':return emptyProvenance;
  }
}
