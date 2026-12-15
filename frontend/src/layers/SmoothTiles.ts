import { GLOBAL_GRID, type GeographicGrid } from '../grid/GridDefinition.ts';
import { TILE_SIZE, tilePixelCoordinate, encodePixels, type RasterColor } from './ReliefTiles.ts';
import { defaultInferenceStrategy, inferenceStrategy,meetsEvidenceCoverage,type InferenceMode } from '../engine/Inference.ts';

export const SMOOTH_MAX_ZOOM = 14;
export type NumericSample = (index:number)=>number|null;
interface SmoothField {
  readonly sample: NumericSample;
  readonly weight: number;
  readonly discrete: boolean;
}
export type SmoothRaster = ({ sample: NumericSample } | { fields: readonly SmoothField[]; strategy?:InferenceMode; minimumCoverage?:number })
  & { palette: (value:number)=>RasterColor };

// Separable geometry: calculate each axis once per tile row/column and
// reuse across clues. Same centre, neighbour order and weights as the
// original scalar interpolation, including antimeridian and missing data.
interface Axis { centre:number; low:number; high:number; fraction:number }
interface Stencil { centre:number; i00:number; i01:number; i10:number; i11:number; w00:number; w01:number; w10:number; w11:number }
function axis(position:number,centre:number,size:number,wrap:boolean):Axis{
  const low=Math.floor(position);
  const bound=(v:number)=>wrap?((v%size)+size)%size:Math.max(0,Math.min(size-1,v));
  return {centre,low:bound(low),high:bound(low+1),fraction:position-low};
}
function longitudeAxis(grid:GeographicGrid,lon:number,centre:number):Axis{
  const {west,east,width}=grid.definition;
  const longitude=((lon%360+540)%360)-180;
  return axis((longitude-west)/grid.longitudeStep-.5,centre,width,west===-180&&east===180);
}
function latitudeAxis(grid:GeographicGrid,lat:number,centre:number):Axis{
  const {north,height}=grid.definition;
  return axis((north-lat)/grid.latitudeStep-.5,centre,height,false);
}
function stencil(x:Axis,y:Axis,width:number):Stencil{
  const u=x.fraction,v=y.fraction;
  return {centre:y.centre*width+x.centre,i00:y.low*width+x.low,i01:y.low*width+x.high,
    i10:y.high*width+x.low,i11:y.high*width+x.high,
    w00:(1-u)*(1-v),w01:u*(1-v),w10:(1-u)*v,w11:u*v};
}
function sampleStencil(sample:NumericSample,s:Stencil):number|null{
  const central=sample(s.centre);
  if(central===null||!Number.isFinite(central))return null;
  let sum=0,total=0;
  let value:number|null;
  if(s.w00>0){value=sample(s.i00);if(value!==null&&Number.isFinite(value)){sum+=s.w00*value;total+=s.w00;}}
  if(s.w01>0){value=sample(s.i01);if(value!==null&&Number.isFinite(value)){sum+=s.w01*value;total+=s.w01;}}
  if(s.w10>0){value=sample(s.i10);if(value!==null&&Number.isFinite(value)){sum+=s.w10*value;total+=s.w10;}}
  if(s.w11>0){value=sample(s.i11);if(value!==null&&Number.isFinite(value)){sum+=s.w11*value;total+=s.w11;}}
  return total>0?sum/total:central;
}
function pointStencil(grid:GeographicGrid,lat:number,lon:number):Stencil|null{
  const centre=grid.coordinateToCell(lat,lon);
  if(!centre)return null;
  return stencil(longitudeAxis(grid,lon,centre.column),latitudeAxis(grid,lat,centre.row),grid.definition.width);
}
export function interpolateScalar(grid:GeographicGrid,sample:NumericSample,lat:number,lon:number):number|null{
  const s=pointStencil(grid,lat,lon);
  return s?sampleStencil(sample,s):null;
}

// The global grid covers all valid XYZ tile pixels. Only 512 axis entries
// per tile, not a full coordinate grid or per-feature geometry cache.
export function tileInterpolationPlan(z:number,x:number,y:number){
  const n=2**z;
  if(![z,x,y].every(Number.isInteger)||z<0||z>SMOOTH_MAX_ZOOM||x<0||y<0||x>=n||y>=n)throw new RangeError('Invalid smooth tile coordinates');
  const grid=GLOBAL_GRID,width=grid.definition.width;
  const columns=Array.from({length:TILE_SIZE},(_,col)=>{
    const lon=tilePixelCoordinate(z,x,y,col,0).lon;
    return longitudeAxis(grid,lon,grid.coordinateToCell(0,lon)!.column);
  });
  const rows=Array.from({length:TILE_SIZE},(_,row)=>{
    const lat=tilePixelCoordinate(z,x,y,0,row).lat;
    return latitudeAxis(grid,lat,grid.coordinateToCell(lat,0)!.row);
  });
  return {at:(row:number,col:number)=>stencil(columns[col],rows[row],width),
    sample:(sample:NumericSample,row:number,col:number)=>sampleStencil(sample,stencil(columns[col],rows[row],width))};
}

function cached(sample: NumericSample): NumericSample {
  const cells = new Map<number, number | null>();
  return index => {
    if (!cells.has(index)) cells.set(index, sample(index));
    return cells.get(index)!;
  };
}

// Keep caches scoped to one tile or inspection. A presence record belongs
// exclusively to its containing cell, even when other clues are smoothed.
type CombinedSmoothRaster=Extract<SmoothRaster,{fields:readonly SmoothField[]}>;
function combinedSampler(raster:CombinedSmoothRaster){
  const fields=raster.fields.map(f=>({...f,sample:cached(f.sample)}));
  const combine=raster.strategy?inferenceStrategy(raster.strategy):defaultInferenceStrategy;
  const evidence=fields.map(f=>({score:null as number|null,weight:f.weight}));
  return (s:Stencil)=>{
    for(let j=0;j<fields.length;j++){
      const field=fields[j];
      evidence[j].score=field.discrete?field.sample(s.centre):sampleStencil(field.sample,s);
    }
    return combine(evidence);
  };
}
export function smoothEvidenceSampler(grid:GeographicGrid,raster:CombinedSmoothRaster){
  const evaluate=combinedSampler(raster);
  return (lat:number,lon:number)=>{
    const s=pointStencil(grid,lat,lon);
    return s?evaluate(s):{compatibility:null,coverage:null};
  };
}

// The inspector reads the underlying score, not a thresholded score.
export function smoothSampler(grid: GeographicGrid, raster: SmoothRaster) {
  if ('sample' in raster) {
    const sample = cached(raster.sample);
    return (lat: number, lon: number) => interpolateScalar(grid, sample, lat, lon);
  }
  const sample=smoothEvidenceSampler(grid,raster);
  return (lat:number,lon:number)=>sample(lat,lon).compatibility;
}

export function renderSmoothTile(raster:SmoothRaster, fallback:(index:number)=>RasterColor,z:number,x:number,y:number):Uint8ClampedArray<ArrayBuffer>{
  const plan=tileInterpolationPlan(z,x,y);
  const pixels=new Uint8ClampedArray(TILE_SIZE*TILE_SIZE*4);
  const sample='sample' in raster?cached(raster.sample):null;
  const combined='fields' in raster?combinedSampler(raster):null;
  const minimum='fields' in raster?raster.minimumCoverage??0:0;
  for(let row=0;row<TILE_SIZE;row++)for(let col=0;col<TILE_SIZE;col++){
    const s=plan.at(row,col);
    const evidence=combined?.(s);
    const value=evidence?evidence.compatibility:sampleStencil(sample!,s);
    const index=s.centre;
    // For wholly unknown cells defer to the discrete fallback, which preserves
    // domain exclusions/unknown-domain colour and applies the same coverage gate.
    // Never let a filtered partial match fall through to a visible palette.
    const color=evidence&&evidence.compatibility!==null&&!meetsEvidenceCoverage(evidence.coverage,minimum)
      ?[0,0,0,0]:value===null?fallback(index):raster.palette(value);
    pixels.set(color,(row*TILE_SIZE+col)*4);
  }
  return pixels;
}

export function encodeSmoothTile(raster:SmoothRaster,fallback:(index:number)=>RasterColor,z:number,x:number,y:number):Promise<ArrayBuffer>{
  return encodePixels(renderSmoothTile(raster,fallback,z,x,y));
}
