import type { RangeFeature } from './FeatureRegistry.ts';
import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { bindParameter, type ParameterDefinition } from './Parameter.ts';
import { elevationParameter, type ElevationObservation } from './ElevationParameter.ts';
import type { RasterColor } from '../layers/ReliefTiles.ts';

export const COVER_LAYERS = {
  treeCover: {folder:'tree-cover',label:'Tree cover',description:'Estimated tree / forest cover fraction, not tree species or roadside tree density.',color:[27,105,66]},
  bareCover: {folder:'bare-cover',label:'Bare / sparse ground cover',description:'Estimated bare or sparsely vegetated ground fraction, not soil colour or desert climate.',color:[181,113,51]},
  grassCover: {folder:'grass-cover',label:'Grass cover',description:'Estimated herbaceous vegetation cover fraction, not necessarily natural grassland.',color:[99,150,55]},
  cropCover: {folder:'crop-cover',label:'Cropland cover',description:'Estimated crop cover fraction, not crop species, field boundaries or planting season.',color:[170,139,49]},
} as const;
export type CoverFeatureId = keyof typeof COVER_LAYERS;
export const COVER_FOLDERS = Object.values(COVER_LAYERS).map(layer=>layer.folder);

export function coverFeature(id:CoverFeatureId):RangeFeature {
  const layer=COVER_LAYERS[id];
  const datasetId='copernicus-lc100-v3.0.1-2019-'+layer.folder;
  const valid=(v:number)=>Number.isFinite(v)&&v>=0&&v<=100;
  const parameter:ParameterDefinition<number,ElevationObservation>={
    id:layer.folder,name:layer.label,
    compile(observation){
      if(observation.min<0||observation.max>100)throw new RangeError('Cover must be between 0 and 100 percent');
      const evaluate=elevationParameter.compile(observation);
      return value=>valid(value)?evaluate(value):null;
    },
  };
  const presets=[
    {id:'almost-none',label:'Almost none',observation:{min:0,max:5,tolerance:5}},
    {id:'sparse',label:'Sparse',observation:{min:5,max:20,tolerance:10}},
    {id:'moderate',label:'Moderate',observation:{min:20,max:50,tolerance:10}},
    {id:'abundant',label:'Abundant',observation:{min:50,max:80,tolerance:10}},
    {id:'dominant',label:'Dominant',observation:{min:80,max:100,tolerance:10}},
  ];
  const color=(value:number):RasterColor=>{
    if(!valid(value))return [0,0,0,0];
    const t=value/100;
    const start=[238,232,212];
    return [Math.round(start[0]+t*(layer.color[0]-start[0])),
      Math.round(start[1]+t*(layer.color[1]-start[1])),
      Math.round(start[2]+t*(layer.color[2]-start[2])),255];
  };
  return {
    kind:'range',label:layer.label,category:'Vegetation',unit:'%',datasetIds:[datasetId],
    description:layer.description+' Copernicus LC100, 2019; regional average. Presets are exploratory.',
    defaultEnabled:false,defaultObservation:{...presets[2].observation},presets,
    compile:o=>parameter.compile(o),validate:o=>{parameter.compile(o);},
    bind(raster,observation){
      if(raster.manifest.id!==datasetId||raster.manifest.unit!=='%'||
        raster.values.length!==GLOBAL_GRID.cellCount||
        Object.entries(GLOBAL_GRID.definition).some(([k,v])=>raster.manifest.grid[k as keyof typeof GLOBAL_GRID.definition]!==v))
        throw new Error('Expected aligned '+layer.label+' raster in percent');
      return bindParameter(parameter,{grid:GLOBAL_GRID,readCell(index){
        const value=raster.values[index];return valid(value)?value:null;
      }},observation);
    },
    rawColor:color,legend:[0,25,50,75,100].map(value=>({value,color:color(value).slice(0,3)})),
    formatValue:value=>value.toFixed(1)+'%',
  };
}
