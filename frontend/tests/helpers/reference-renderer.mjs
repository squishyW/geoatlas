import {GLOBAL_GRID} from '../../src/grid/GridDefinition.ts';
import {TILE_SIZE,tilePixelCoordinate} from '../../src/layers/ReliefTiles.ts';
import {defaultInferenceStrategy,inferenceStrategy,meetsEvidenceCoverage} from '../../src/engine/Inference.ts';

export function referenceInterpolate(grid,sample,lat,lon){
  const centre=grid.coordinateToCell(lat,lon);
  if(!centre)return null;
  const central=sample(grid.cellToIndex(centre.row,centre.column));
  if(central===null||!Number.isFinite(central))return null;
  const {west,east,north,width,height}=grid.definition;
  const global=west===-180&&east===180;
  const longitude=((lon%360+540)%360)-180;
  const x=(longitude-west)/grid.longitudeStep-.5,y=(north-lat)/grid.latitudeStep-.5;
  const c0=Math.floor(x),r0=Math.floor(y),u=x-c0,v=y-r0;
  let sum=0,total=0;
  for(let dy=0;dy<=1;dy++)for(let dx=0;dx<=1;dx++){
    const weight=(dx?u:1-u)*(dy?v:1-v);
    if(weight<=0)continue;
    const r=Math.max(0,Math.min(height-1,r0+dy)),col=c0+dx;
    const c=global?((col%width)+width)%width:Math.max(0,Math.min(width-1,col));
    const value=sample(grid.cellToIndex(r,c));
    if(value===null||!Number.isFinite(value))continue;
    sum+=weight*value;total+=weight;
  }
  return total>0?sum/total:central;
}
const cached=sample=>{const cells=new Map();return i=>{if(!cells.has(i))cells.set(i,sample(i));return cells.get(i);};};
export function referenceRender(raster,fallback,z,x,y){
  const pixels=new Uint8ClampedArray(TILE_SIZE*TILE_SIZE*4);
  const fields=raster.fields?.map(f=>({...f,sample:cached(f.sample)}));
  const sample=raster.sample?cached(raster.sample):null;
  const combine=raster.strategy?inferenceStrategy(raster.strategy):defaultInferenceStrategy;
  const evidence=fields?.map(f=>({score:null,weight:f.weight}));
  const lats=Array.from({length:TILE_SIZE},(_,r)=>tilePixelCoordinate(z,x,y,0,r).lat);
  const lons=Array.from({length:TILE_SIZE},(_,c)=>tilePixelCoordinate(z,x,y,c,0).lon);
  for(let row=0;row<TILE_SIZE;row++)for(let col=0;col<TILE_SIZE;col++){
    const lat=lats[row],lon=lons[col],cell=GLOBAL_GRID.coordinateToCell(lat,lon);
    const index=GLOBAL_GRID.cellToIndex(cell.row,cell.column);
    let result=null;
    if(fields){
      for(const [j,field] of fields.entries())evidence[j].score=field.discrete?field.sample(index):referenceInterpolate(GLOBAL_GRID,field.sample,lat,lon);
      result=combine(evidence);
    }
    const value=result?result.compatibility:referenceInterpolate(GLOBAL_GRID,sample,lat,lon);
    const color=result&&value!==null&&!meetsEvidenceCoverage(result.coverage,raster.minimumCoverage??0)?[0,0,0,0]:value===null?fallback(index):raster.palette(value);
    pixels.set(color,(row*TILE_SIZE+col)*4);
  }
  return pixels;
}
export function benchmarkRaster(count=5){
  const fields=Array.from({length:count},(_,j)=>({weight:1+j*.25,discrete:j===count-1,
    sample:i=>(i+j*7)%29===0?null:j===count-1?(i%5===0?1:null):((i*(j+3))%101)/100}));
  return {fields,strategy:'geometric',minimumCoverage:.5,palette:v=>[Math.round(v*255),Math.round((1-v)*255),80,255]};
}
export const fallback=i=>i%3===0?[0,0,0,0]:[190,160,90,180];
