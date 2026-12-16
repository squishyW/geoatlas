import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { feature, type FeatureId } from '../features/FeatureRegistry.ts';
import { type RangeObservation } from '../features/RangeObservation.ts';
import { defaultInferenceStrategy,inferenceStrategy,type InferenceMode } from '../engine/Inference.ts';
import { compatibilityColor,combinedCompatibilityColor } from './CompatibilityPalette.ts';
import { TILE_SIZE, tilePixelCoordinate, type RasterColor } from './ReliefTiles.ts';

export const DETAIL_MIN_ZOOM = 6;
export const DETAIL_MAX_ZOOM = 14;
export const PIXELS = TILE_SIZE * TILE_SIZE;
export const COVER_NATIVE_FILES = {
  treeCover:'PROBAV_LC100_global_v3.0.1_2019-nrt_Tree-CoverFraction-layer_EPSG-4326.tif',
  bareCover:'PROBAV_LC100_global_v3.0.1_2019-nrt_Bare-CoverFraction-layer_EPSG-4326.tif',
  grassCover:'PROBAV_LC100_global_v3.0.1_2019-nrt_Grass-CoverFraction-layer_EPSG-4326.tif',
  cropCover:'PROBAV_LC100_global_v3.0.1_2019-nrt_Crops-CoverFraction-layer_EPSG-4326.tif',
  shrubCover:'PROBAV_LC100_global_v3.0.1_2019-nrt_Shrub-CoverFraction-layer_EPSG-4326.tif',
  builtUpCover:'PROBAV_LC100_global_v3.0.1_2019-nrt_BuiltUp-CoverFraction-layer_EPSG-4326.tif',
} as const;
export const NATIVE_FILES = {
  ...COVER_NATIVE_FILES,
  elevation: 'detail-elevation.tif',
  precipitation: 'detail-precipitation.tif',
  temperature: 'detail-temperature.tif',
  variability: 'detail-variability-10km.tif',
  land: 'detail-land.tif',
} as const;
export type NativeKey = keyof typeof NATIVE_FILES;
export type NativeFeature = Exclude<NativeKey,'land'>;
export function isNativeCover(key:NativeKey):boolean{return Object.hasOwn(COVER_NATIVE_FILES,key);}
export function nativeMinZoom(key:NativeKey):number{return isNativeCover(key)?9:DETAIL_MIN_ZOOM;}
export type DetailMode = 'relief'|'compatibility'|'combined'|'coverage';

// A regional cover observation is defined at the analytical cell scale.
// A native 100 m cover percentage answers a different question; permit it
// only in raw inspection, not in observation matching or evidence coverage.
export function lockApplies(locked:boolean,mode:DetailMode){
  return locked && (mode==='combined'||mode==='coverage');
}

export function nativeAllowedForMode(key:NativeKey,mode:DetailMode):boolean {
  return !isNativeCover(key)||mode==='relief';
}

export interface TileField {
  readonly id: FeatureId;
  readonly weight: number;
  readonly observation: RangeObservation;
  readonly coarse: Float32Array;
  readonly native?: NativeFeature;
  readonly coarseIsScore?: boolean;
}
export interface NativeTileJob {
  readonly z:number; readonly x:number; readonly y:number;
  readonly mode:DetailMode;
  readonly fields:readonly TileField[];
  readonly extraScores?:readonly {values:Float32Array;weight:number}[];
  readonly eligibility:Uint8Array; // 0 excluded, 1 eligible, 2 unknown
  readonly maskLand:boolean;
  readonly hasLandDomain?:boolean;
  readonly smooth?:boolean;
  readonly strategy?:InferenceMode;
  readonly minimumCoverage?:number;
}
export function tileIndices(z:number,x:number,y:number):Int32Array {
  const n=2**z;
  if (![z,x,y].every(Number.isInteger) || z<DETAIL_MIN_ZOOM || z>DETAIL_MAX_ZOOM || x<0 || y<0 || x>=n || y>=n)
    throw new RangeError('Invalid detail tile coordinates');
  const indices=new Int32Array(PIXELS);
  const cols=new Int32Array(TILE_SIZE);
  for(let col=0;col<TILE_SIZE;col++) cols[col]=GLOBAL_GRID.coordinateToCell(0,tilePixelCoordinate(z,x,y,col,0).lon)!.column;
  for(let row=0;row<TILE_SIZE;row++){
    const offset=GLOBAL_GRID.coordinateToCell(tilePixelCoordinate(z,x,y,0,row).lat,0)!.row*GLOBAL_GRID.definition.width;
    for(let col=0;col<TILE_SIZE;col++) indices[row*TILE_SIZE+col]=offset+cols[col];
  }
  return indices;
}

export function renderNativePixels(job:NativeTileJob, data:ReadonlyMap<NativeKey,Float32Array>):Uint8ClampedArray<ArrayBuffer> {
  if(job.extraScores?.some(f=>f.values.length!==PIXELS||!Number.isFinite(f.weight)||f.weight<=0)||job.eligibility.length!==PIXELS || job.fields.some(f=>f.coarse.length!==PIXELS) ||
      (job.mode==='relief'||job.mode==='compatibility') && job.fields.length!==1)
    throw new Error('Invalid detail job');
  const land=job.maskLand?data.get('land'):undefined;
  if(job.maskLand && land?.length!==PIXELS) throw new Error('Native land mask required');
  // A coarse interpolated field already contains response scores. Only
  // raw measurements (including native samples) pass through compile().
  const fields=job.fields.map(f=>{
    const values=f.native?data.get(f.native):f.coarse;
    if(values?.length!==PIXELS) throw new Error('Missing native field: '+f.id);
    return {values,evaluate:f.coarseIsScore&&!f.native?(v:number)=>Number.isFinite(v)&&v>=0&&v<=1?v:null:feature(f.id).compile(f.observation),weight:f.weight,color:feature(f.id).rawColor};
  });
  const result=new Uint8ClampedArray(PIXELS*4);
  const unknown:RasterColor=(job.hasLandDomain??job.maskLand)?[156,156,156,255]:[0,0,0,0];
  const extras=job.extraScores??[];
  const combine=job.strategy?inferenceStrategy(job.strategy):defaultInferenceStrategy;
  const evidence=[...fields,...extras].map(f=>({score:null as number|null,weight:f.weight}));
  for(let i=0;i<PIXELS;i++){
    if(job.eligibility[i]===0 || (land && land[i]===0)) continue;
    if(job.eligibility[i]===2 || (land && land[i]!==1)){
      result.set([190,160,90,180],i*4); continue;
    }
    let color:RasterColor;
    if(job.mode==='relief'){
      const v=fields[0].values[i];
      color=Number.isFinite(v)?fields[0].color(v):unknown;
    }else if(job.mode==='compatibility'){
      const score=fields[0].evaluate(fields[0].values[i]);
      color=score===null?unknown:compatibilityColor(score);
    }else{
      for(let j=0;j<fields.length;j++) evidence[j].score=fields[j].evaluate(fields[j].values[i]);
      for(let j=0;j<extras.length;j++){const v=extras[j].values[i];evidence[fields.length+j].score=Number.isFinite(v)&&v>=0&&v<=1?v:null;}
      const combined=combine(evidence);
      color=job.mode==='coverage'?(combined.coverage===null?unknown:compatibilityColor(combined.coverage)):
        combinedCompatibilityColor(combined,job.minimumCoverage??0,unknown);
    }
    result.set(color,i*4);
  }
  return result;
}
