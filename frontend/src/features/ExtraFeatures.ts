import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { OBSERVATION_MODELS, type RGB } from './ObservationModels.ts';
import { bindParameter, type EvaluatedParameter } from './Parameter.ts';
import type { ScalarRaster } from '../layers/ScalarRaster.ts';

export const EXTRA_FEATURES = {
  soilColour:{label:'Soil colour',category:'Soil & geology',folder:'soil-colour',id:'soil-colour-srgb-v1',unit:'RGB24'},
  palms:{label:'Palms (Arecaceae)',category:'Vegetation',folder:'palms',id:'gbif-presence-palms-v1',unit:'presence'},
  eucalyptus:{label:'Eucalyptus (genus)',category:'Vegetation',folder:'eucalyptus',id:'gbif-presence-eucalyptus-v1',unit:'presence'},
  birch:{label:'Birch (Betula)',category:'Vegetation',folder:'birch',id:'gbif-presence-birch-v1',unit:'presence'},
  baobab:{label:'Baobab (Adansonia)',category:'Vegetation',folder:'baobab',id:'gbif-presence-baobab-v1',unit:'presence'},
  olive:{label:'Olive (Olea europaea)',category:'Vegetation',folder:'olive',id:'gbif-presence-olive-v1',unit:'presence'},
  cactus:{label:'Cacti (Cactaceae)',category:'Vegetation',folder:'cactus',id:'gbif-presence-cactus-v1',unit:'presence'},
} as const;
export type ExtraId=keyof typeof EXTRA_FEATURES;
export const EXTRA_IDS=Object.keys(EXTRA_FEATURES) as ExtraId[];
// Colour compatibility is a scalar score. Occurrence evidence is cell-local.
export function isOccurrence(id: ExtraId): boolean {
  return EXTRA_FEATURES[id].unit === 'presence';
}
export const SOIL_SWATCHES=[
  {label:'Red',hex:'#ab5034'},{label:'Orange',hex:'#c48649'},
  {label:'Yellow',hex:'#d4b674'},{label:'Brown',hex:'#846249'},
  {label:'Dark',hex:'#403832'},{label:'Pale',hex:'#d5cbbc'},
  {label:'Grey',hex:'#90918b'},{label:'Reddish brown',hex:'#8f4839'},
] as const;
export interface ExtraSetting {enabled:boolean;weight:number;hex:string;sigma:number}
export type ExtraSettings=Record<ExtraId,ExtraSetting>;
export function defaultExtras():ExtraSettings{
  return Object.fromEntries(EXTRA_IDS.map(id=>[id,{enabled:false,weight:1,hex:'#ab5034',sigma:20}])) as ExtraSettings;
}
export function rgbFromHex(hex:string):RGB{
  if(!/^#[0-9a-f]{6}$/i.test(hex))throw new Error('Expected six-digit sRGB colour');
  return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];
}
// All unsigned 24-bit RGB integers are exactly representable in Float32.
// Packed values are storage only: never interpolate or average these integers.
export function unpackRGB(value:number):RGB|null{
  if(!Number.isInteger(value)||value<0||value>0xffffff)return null;
  return [(value>>>16)&255,(value>>>8)&255,value&255];
}
export function extraRaster(rasters:ReadonlyMap<string,ScalarRaster>,id:ExtraId):ScalarRaster|undefined{
  const f=EXTRA_FEATURES[id],r=rasters.get(f.id);
  return r?.manifest.unit===f.unit?r:undefined;
}
export function isExtraRaster(r:ScalarRaster):boolean{
  return EXTRA_IDS.some(id=>EXTRA_FEATURES[id].id===r.manifest.id&&EXTRA_FEATURES[id].unit===r.manifest.unit);
}
export function validateExtraRaster(r:ScalarRaster){
  if(!isExtraRaster(r))throw new Error('Unknown extra feature raster');
  for(const v of r.values){
    if(Number.isNaN(v))continue;
    if(r.manifest.unit==='RGB24'?unpackRGB(v)===null:v!==1)
      throw new Error('Invalid '+r.manifest.unit+' raster value');
  }
}
export function bindExtra(id:ExtraId,raster:ScalarRaster,setting:ExtraSetting):EvaluatedParameter{
  const f=EXTRA_FEATURES[id];
  if(raster.manifest.id!==f.id||raster.manifest.unit!==f.unit||raster.values.length!==GLOBAL_GRID.cellCount||
    Object.entries(GLOBAL_GRID.definition).some(([k,v])=>raster.manifest.grid[k as keyof typeof GLOBAL_GRID.definition]!==v))
    throw new Error('Unaligned '+f.label+' dataset');
  if(id==='soilColour')return bindParameter(OBSERVATION_MODELS.colour.definition(f.id,f.label),{
    grid:GLOBAL_GRID,readCell:i=>unpackRGB(raster.values[i])
  },{rgb:rgbFromHex(setting.hex),sigma:setting.sigma});
  return bindParameter(OBSERVATION_MODELS.boolean.definition(f.id,f.label),{
    grid:GLOBAL_GRID,readCell:i=>raster.values[i]===1?true:null
  },{expected:true});
}
export function validateExtras(draft:ExtraSettings,rasters:ReadonlyMap<string,ScalarRaster>):ExtraSettings{
  const next=defaultExtras();
  for(const id of EXTRA_IDS){
    const value=draft[id],raster=extraRaster(rasters,id);
    if(!value.enabled||!raster)continue;
    if(!Number.isFinite(value.weight)||value.weight<=0)throw new Error(EXTRA_FEATURES[id].label+': weight must be positive');
    bindExtra(id,raster,value);
    next[id]={...value};
  }
  return next;
}
