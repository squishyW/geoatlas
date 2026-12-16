import {FEATURES,type FeatureId} from './FeatureRegistry.ts';
import {EXTRA_IDS,defaultExtras,type ExtraId,type ExtraSettings} from './ExtraFeatures.ts';
import {defaultSettings,draftsFrom,type ObservationSettings} from './ObservationSettings.ts';
import {importJsonPreset,JSON_PRESET_SCHEMA} from './JsonPreset.ts';
import type {InferenceMode} from '../engine/Inference.ts';
import type {CountryDomain,ImageryDomain} from '../layers/ExplorationDomain.ts';
import type {LocalCatalogue} from '../layers/LocalLibrary.ts';
import type {DatasetStore} from '../layers/DatasetStore.ts';

export const SESSION_LIMIT=131072;
export interface Metadata {
  name:string;
  notes:string;
  truth:{lat:number;lon:number}|null;
}
export interface Policy {
  strategy:InferenceMode;
  minimumCoverage:number;
  locked:boolean;
  smooth:boolean;
  detail:boolean;
  fixedStd:boolean;
}
export interface Context {
  store:DatasetStore;
  catalogue:LocalCatalogue|null;
  countries:CountryDomain|null;
  imagery:ImageryDomain|null;
  available:readonly FeatureId[];
  extraAvailable:readonly ExtraId[];
}

// Lazy library residency changes on inspection. Identify the whole available
// catalogue, never the transient subset of rasters currently in memory.
function identity({store,catalogue}:Context){
  const manifests=catalogue?catalogue.entries.flatMap(e=>e.manifests):
    [...store.rasters.values()].map(r=>r.manifest);
  return {
    release:catalogue?.release??null,
    datasets:store.kind==='demo'?['synthetic-demo-v1']:
      manifests.map(m=>m.id+'@'+m.sha256).sort()
  };
}
export function encodeSession(context:Context,meta:Metadata,policy:Policy,
  selected:ReadonlySet<number>,restrict:boolean,settings:ObservationSettings,extras:ExtraSettings){
  if(meta.truth&&(!Number.isFinite(meta.truth.lat)||!Number.isFinite(meta.truth.lon)))
    throw new Error('Invalid ground truth coordinates');
  const observations:unknown[]=[];
  for(const id of FEATURES){
    const s=settings[id];
    if(s.enabled) observations.push({id,...s.observation,weight:s.weight});
  }
  for(const id of EXTRA_IDS){
    const s=extras[id];
    if(s.enabled) observations.push(id==='soilColour'?{id,weight:s.weight,hex:s.hex,sigma:s.sigma}:{id,weight:s.weight});
  }
  if(!observations.length)throw new Error('Apply at least one observation before exporting');
  if(restrict&&!context.imagery)throw new Error('Missing active imagery domain');
  const countries=[...selected].sort((a,b)=>a-b);
  const domain={countries,countryHash:countries.length?context.countries?.sha256:null,
    imageryHash:restrict?context.imagery?.sha256:null};
  const text=JSON.stringify({schema:'geoatlas-session-v1',...meta,...identity(context),policy,domain,observations},null,2);
  decodeSession(text,context);
  return text;
}

function fields(value:unknown,keys:string):asserts value is Record<string,unknown>{
  const allowed=keys.split(' ');
  if(!value||typeof value!=='object'||Array.isArray(value)||
      Object.keys(value).length!==allowed.length||Object.keys(value).some(k=>!allowed.includes(k)))
    throw new Error('Expected exactly these session fields: '+keys);
}
function within(value:unknown,min:number,max:number):value is number{
  return typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
}
export function decodeSession(text:string,context:Context){
  if(text.length>SESSION_LIMIT)throw new Error('Session too large');
  const data:unknown=JSON.parse(text.replace(/^\uFEFF/,''));
  fields(data,'schema name notes truth release datasets policy domain observations');
  const {name,notes,truth,policy,domain,observations}=data;
  if(data.schema!=='geoatlas-session-v1'||typeof name!=='string'||!name.trim()||name.length>120||
     typeof notes!=='string'||notes.length>4096)throw new Error('Invalid session version, name or notes');
  const meta:Metadata={name,notes,truth:null};
  if(truth!==null){
    fields(truth,'lat lon');
    if(!within(truth.lat,-90,90)||!within(truth.lon,-180,180))throw new Error('Invalid ground truth coordinates');
    meta.truth={lat:truth.lat,lon:truth.lon};
  }
  const expected=identity(context);
  if(data.release!==expected.release)throw new Error('Catalogue release mismatch. Open the matching catalogue first.');
  if(!expected.datasets.length||JSON.stringify(data.datasets)!==JSON.stringify(expected.datasets))
    throw new Error('Unavailable or incompatible datasets. Check catalogue identities and checksums.');
  fields(policy,'strategy minimumCoverage locked smooth detail fixedStd');
  const {strategy,minimumCoverage,locked,smooth,detail,fixedStd}=policy;
  if((strategy!=='arithmetic'&&strategy!=='geometric')||!within(minimumCoverage,0,1)||
    typeof locked!=='boolean'||typeof smooth!=='boolean'||typeof detail!=='boolean'||typeof fixedStd!=='boolean')
    throw new Error('Invalid inference or resolution settings');
  const validated:Policy={strategy,minimumCoverage,locked,smooth,detail,fixedStd};
  fields(domain,'countries countryHash imageryHash');
  const {countries,countryHash,imageryHash}=domain;
  if(!Array.isArray(countries)||countries.length!==new Set(countries).size||
    countries.some(v=>!Number.isInteger(v)||!context.countries?.countries.some(c=>c.value===v))||
    countryHash!==(countries.length?context.countries?.sha256:null))
    throw new Error('Unavailable or incompatible country domain');
  if(imageryHash!==null&&imageryHash!==context.imagery?.sha256)
    throw new Error('Unavailable or incompatible imagery domain');
  const preset=importJsonPreset(JSON.stringify({schema:JSON_PRESET_SCHEMA,name,observations}),
    draftsFrom(defaultSettings()),defaultExtras(),context.available,context.extraAvailable);
  return {meta,policy:validated,selected:new Set<number>(countries),restrict:imageryHash!==null,preset};
}
