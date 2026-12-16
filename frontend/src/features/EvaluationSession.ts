import {importScene,restoreProposals,type Scene} from './Scene.ts';
import type {InferencePlan} from '../engine/InferencePlan.ts';
import {type FeatureId} from './FeatureRegistry.ts';
import {defaultExtras,type ExtraId,type ExtraSettings} from './ExtraFeatures.ts';
import {defaultSettings,draftsFrom} from './ObservationSettings.ts';
import {importJsonPreset,JSON_PRESET_SCHEMA} from './JsonPreset.ts';
import {MODEL_VERSION,type InferenceMode} from '../engine/Inference.ts';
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
  selected:ReadonlySet<number>,restrict:boolean,plan:InferencePlan,scene:Scene|null=null){
  if(meta.truth&&(!Number.isFinite(meta.truth.lat)||!Number.isFinite(meta.truth.lon)))
    throw new Error('Invalid ground truth coordinates');
  if(plan.mode!==policy.strategy)throw new Error('Strategy differs from applied plan');
  const {observations,sources,model}=plan;
  if(!observations.length)throw new Error('Apply at least one observation before exporting');
  if(restrict&&!context.imagery)throw new Error('Missing active imagery domain');
  const countries=[...selected].sort((a,b)=>a-b);
  const domain={countries,countryHash:countries.length?context.countries?.sha256:null,
    imageryHash:restrict?context.imagery?.sha256:null};
  const text=JSON.stringify({schema:'geoatlas-session-v2',model,sources,...meta,...identity(context),policy,domain,observations,...(scene?{scene}:{})},null,scene?0:2);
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
  const legacy=typeof data==='object'&&data!==null&&'schema' in data&&data.schema==='geoatlas-session-v1';
  const hasScene=!legacy&&typeof data==='object'&&data!==null&&'scene' in data;
  fields(data,'schema name notes truth release datasets policy domain observations'+
    (legacy?'':' model sources')+(hasScene?' scene':''));
  const model=legacy?'weighted-compatibility-v1':data.model;
  if(model!==MODEL_VERSION)throw new Error('Incompatible inference model');
  if(!legacy&&data.schema!=='geoatlas-session-v2')throw new Error('Unsupported session version');
  const {name,notes,truth,policy,domain,observations}=data;
  if(typeof name!=='string'||!name.trim()||name.length>120||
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
  const appliedPreset=importJsonPreset(JSON.stringify({schema:JSON_PRESET_SCHEMA,name,observations}),
    draftsFrom(defaultSettings()),defaultExtras(),context.available,context.extraAvailable);
  // The scene is an original proposal. Only the plan's observations may
  // be enabled on replay, regardless of scene class or proposed targets.
  const proposal=hasScene?importScene(JSON.stringify(data.scene),context.available,context.extraAvailable):null;
  const preset=proposal?{...appliedPreset,...restoreProposals(appliedPreset,proposal)}:appliedPreset;
  if(!legacy){
    const sources=data.sources;
    fields(sources,'synthetic land observations');
    if(sources.synthetic!==(context.store.kind==='demo')||!Array.isArray(sources.observations)||
      sources.observations.length!==preset.count)throw new Error('Incompatible analytical sources');
    function dataset(value:unknown){
      fields(value,'id unit sha256');
      if(typeof value.id!=='string'||typeof value.unit!=='string'||
         (context.store.kind==='demo'?value.sha256!==null:!expected.datasets.includes(value.id+'@'+value.sha256)))
        throw new Error('Incompatible analytical dataset');
    }
    if(sources.land!==null)dataset(sources.land);
    for(const entry of sources.observations){
      fields(entry,'id dataset');
      if(typeof entry.id!=='string')throw new Error('Invalid source ID');
      dataset(entry.dataset);
    }
  }
  return {scene:proposal?.scene??null,model,sources:legacy?null:data.sources,meta,policy:validated,selected:new Set<number>(countries),restrict:imageryHash!==null,preset};
}

// Lazy replay can only verify the selected manifest after preparing the
// requested bundles. Compare JSON structurally, ignoring object key order.
function sameJSON(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  return Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([key,v])=>
    Object.hasOwn(b,key)&&sameJSON(v,(b as Record<string,unknown>)[key]));
}
export function verifyReplay(session:ReturnType<typeof decodeSession>,plan:InferencePlan){
  if(session.policy.strategy!==plan.mode||session.model!==plan.model||
     (session.sources!==null&&!sameJSON(session.sources,plan.sources)))
    throw new Error('Prepared analytical sources or model do not match this session');
}

export function verifyReportSnapshot(session:unknown,plan:InferencePlan,minimumCoverage:number){
  const s=session as Record<string,unknown>;
  const policy=s?.policy as Policy;
  if(s?.schema!=='geoatlas-session-v2'||s.model!==plan.model||policy?.strategy!==plan.mode||
    policy.minimumCoverage!==minimumCoverage||!sameJSON(s.sources,plan.sources)||!sameJSON(s.observations,plan.observations))
    throw new Error('Evaluation snapshot differs from applied plan');
}
