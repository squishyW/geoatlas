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

// Samples live at cell centres, not at cell corners. Wrap longitude only
// for a global grid; clamp latitude at the poles. Missing neighbours are
// omitted and weights renormalized, but missing/excluded centre cells stay missing.
export function interpolateScalar(grid:GeographicGrid, sample:NumericSample, lat:number,lon:number):number|null {
  const centre=grid.coordinateToCell(lat,lon);
  if(!centre)return null;
  const central=sample(grid.cellToIndex(centre.row,centre.column));
  if(central===null || !Number.isFinite(central))return null;
  const {west,east,north,width,height}=grid.definition;
  const global=west===-180&&east===180;
  const longitude=((lon%360+540)%360)-180;
  const x=(longitude-west)/grid.longitudeStep-0.5;
  const y=(north-lat)/grid.latitudeStep-0.5;
  const c0=Math.floor(x),r0=Math.floor(y),u=x-c0,v=y-r0;
  let sum=0,total=0;
  for(let dy=0;dy<=1;dy++)for(let dx=0;dx<=1;dx++){
    const weight=(dx?u:1-u)*(dy?v:1-v);
    if(weight<=0)continue;
    const r=Math.max(0,Math.min(height-1,r0+dy));
    const col=c0+dx;
    const c=global?((col%width)+width)%width:Math.max(0,Math.min(width-1,col));
    const value=sample(grid.cellToIndex(r,c));
    if(value===null||!Number.isFinite(value))continue;
    sum+=weight*value;total+=weight;
  }
  return total>0?sum/total:central;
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
export function smoothEvidenceSampler(grid:GeographicGrid,raster:CombinedSmoothRaster){
  const fields = raster.fields.map(f => ({ ...f, sample: cached(f.sample) }));
  const combine=raster.strategy?inferenceStrategy(raster.strategy):defaultInferenceStrategy;
  const evidence = fields.map(f => ({ score: null as number | null, weight: f.weight }));
  return (lat: number, lon: number) => {
    const cell = grid.coordinateToCell(lat, lon);
    if (!cell) return {compatibility:null,coverage:null};
    const index = grid.cellToIndex(cell.row, cell.column);
    for (const [j, field] of fields.entries()) {
      evidence[j].score = field.discrete ? field.sample(index) : interpolateScalar(grid, field.sample, lat, lon);
    }
    return combine(evidence);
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
  const n=2**z;
  if(![z,x,y].every(Number.isInteger)||z<0||z>SMOOTH_MAX_ZOOM||x<0||y<0||x>=n||y>=n)throw new RangeError('Invalid smooth tile coordinates');
  const pixels=new Uint8ClampedArray(TILE_SIZE*TILE_SIZE*4);
  const sample = 'sample' in raster ? smoothSampler(GLOBAL_GRID,raster) : null;
  const combined = 'fields' in raster ? smoothEvidenceSampler(GLOBAL_GRID,raster) : null;
  const minimum='fields' in raster?raster.minimumCoverage??0:0;
  const lons=Array.from({length:TILE_SIZE},(_,col)=>tilePixelCoordinate(z,x,y,col,0).lon);
  const lats=Array.from({length:TILE_SIZE},(_,row)=>tilePixelCoordinate(z,x,y,0,row).lat);
  for(let row=0;row<TILE_SIZE;row++)for(let col=0;col<TILE_SIZE;col++){
    const lat=lats[row],lon=lons[col];
    const evidence=combined?.(lat,lon);
    const value=evidence?evidence.compatibility:sample!(lat,lon);
    const cell=GLOBAL_GRID.coordinateToCell(lat,lon)!;
    const index=GLOBAL_GRID.cellToIndex(cell.row,cell.column);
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
