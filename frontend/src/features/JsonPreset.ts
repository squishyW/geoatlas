import {FEATURES,feature,type FeatureId} from './FeatureRegistry.ts';
import {EXTRA_IDS,EXTRA_FEATURES,rgbFromHex,type ExtraId,type ExtraSettings} from './ExtraFeatures.ts';
import {PLANT_PROXIMITY} from './PlantProximityFeatures.ts';
import {isPlantProximity} from './PlantQuality.ts';
import {toDraft,type ObservationDrafts} from './ObservationSettings.ts';

export const JSON_PRESET_SCHEMA='geoatlas-preset-v1';
export const JSON_PRESET_MAX_CHARS=65536;
type Obj=Record<string,unknown>;
function object(value:unknown,label:string):Obj{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error(label+' must be an object');
  return value as Obj;
}
function keys(o:Obj,allowed:readonly string[],label:string){
  for(const key of Object.keys(o))if(!allowed.includes(key))throw new Error(label+': unexpected field '+key);
}
function number(o:Obj,key:string,label:string):number{
  const v=o[key];
  if(typeof v!=='number'||!Number.isFinite(v))throw new Error(label+': '+key+' must be a finite number');
  return v;
}

// All validation occurs on new draft objects. No applied settings, renderer,
// library state, map options or existing drafts are mutated.
export function importJsonPreset(text:string,drafts:ObservationDrafts,extraDrafts:ExtraSettings,
  available:readonly FeatureId[],extraAvailable:readonly ExtraId[]){
  if(text.length>JSON_PRESET_MAX_CHARS)throw new Error('Preset exceeds 64 KiB text limit');
  let decoded:unknown;
  try{decoded=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw new Error('Invalid JSON. Paste the JSON object without Markdown fences.');}
  const root=object(decoded,'Preset');
  keys(root,['schema','name','observations'],'Preset');
  if(root.schema!==JSON_PRESET_SCHEMA)throw new Error('Expected schema '+JSON_PRESET_SCHEMA);
  if(typeof root.name!=='string'||!root.name.trim()||root.name.length>120)throw new Error('Preset name must contain 1–120 characters');
  if(!Array.isArray(root.observations)||!root.observations.length||root.observations.length>FEATURES.length+EXTRA_IDS.length)
    throw new Error('Preset must contain at least one observation and no more than the registered feature count');
  const next={...drafts},extras={...extraDrafts};
  for(const id of FEATURES)next[id]={...drafts[id],enabled:false};
  for(const id of EXTRA_IDS)extras[id]={...extraDrafts[id],enabled:false};
  const seen=new Set<string>(),taxa=new Set<string>();
  for(const input of root.observations){
    const row=object(input,'Observation');
    const id=row.id;
    if(typeof id!=='string'||(!FEATURES.includes(id as FeatureId)&&!EXTRA_IDS.includes(id as ExtraId)))throw new Error('Unknown observation ID: '+String(id));
    if(seen.has(id))throw new Error('Duplicate observation: '+id);
    seen.add(id);
    const weight=number(row,'weight',id);
    if(weight<=0)throw new Error(id+': weight must be positive');
    if(FEATURES.includes(id as FeatureId)){
      const f=id as FeatureId;
      keys(row,['id','min','max','tolerance','weight'],id);
      if(!available.includes(f))throw new Error('Dataset unavailable: '+id);
      const observation={min:number(row,'min',id),max:number(row,'max',id),tolerance:number(row,'tolerance',id)};
      try{feature(f).validate(observation);}catch(e){throw new Error(id+': '+(e instanceof Error?e.message:String(e)));}
      if(isPlantProximity(f)){
        const taxon=PLANT_PROXIMITY[f].taxon;
        if(taxa.has(taxon))throw new Error('Choose only one plant clue for '+taxon);
        taxa.add(taxon);
      }
      next[f]=toDraft({enabled:true,observation,weight});
    }else{
      const f=id as ExtraId;
      if(!extraAvailable.includes(f))throw new Error('Dataset unavailable: '+id);
      if(f==='soilColour'){
        keys(row,['id','hex','sigma','weight'],id);
        if(typeof row.hex!=='string')throw new Error(id+': hex must be a six-digit sRGB colour');
        rgbFromHex(row.hex);
        const sigma=number(row,'sigma',id);
        if(sigma<=0)throw new Error(id+': sigma must be positive');
        extras[f]={enabled:true,hex:row.hex,sigma,weight};
      }else{
        keys(row,['id','weight'],id);
        if(taxa.has(f))throw new Error('Choose only one plant clue for '+f);
        taxa.add(f);
        extras[f]={...extraDrafts[f],enabled:true,weight};
      }
    }
  }
  return {name:root.name.trim(),count:seen.size,drafts:next,extraDrafts:extras};
}
