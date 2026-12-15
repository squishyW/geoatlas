import type { RangeFeature } from './FeatureRegistry.ts';
import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { bindParameter } from './Parameter.ts';
import { elevationParameter,type ElevationObservation } from './ElevationParameter.ts';
import { compatibilityColor,COMPATIBILITY_PALETTE } from '../layers/CompatibilityPalette.ts';

export const GEOGRAPHY_FOLDERS=['coast-distance','temperature-range','precipitation-seasonality','driest-month'] as const;
const preset=(id:string,label:string,min:number,max:number,tolerance:number)=>({id,label,observation:{min,max,tolerance}});
function nonnegativeFeature(id:string,label:string,category:string,unit:string,description:string,displayMax:number,presets:ReturnType<typeof preset>[]):RangeFeature{
  const valid=(v:number)=>Number.isFinite(v)&&v>=0;
  const compile=(o:ElevationObservation)=>{
    if(o.min<0)throw new RangeError('Expected nonnegative observation bounds');
    const evaluate=elevationParameter.compile(o);
    return (v:number)=>valid(v)?evaluate(v):null;
  };
  return {kind:'range',label,category,unit,description,datasetIds:[id],defaultEnabled:false,
    defaultObservation:presets[1].observation,presets,compile,validate:o=>{compile(o);},
    bind(raster,o){
      if(raster.manifest.id!==id||raster.manifest.unit!==unit||raster.values.length!==GLOBAL_GRID.cellCount||
        Object.entries(GLOBAL_GRID.definition).some(([k,v])=>raster.manifest.grid[k as keyof typeof GLOBAL_GRID.definition]!==v))
        throw new Error('Expected aligned '+label+' raster');
      return bindParameter({id,name:label,compile},{grid:GLOBAL_GRID,readCell:i=>valid(raster.values[i])?raster.values[i]:null},o);
    },
    rawColor:v=>compatibilityColor(valid(v)?Math.min(1,v/displayMax):null),
    legend:COMPATIBILITY_PALETTE.map(s=>({value:s.value*displayMax,color:s.color,suffix:s.value===1?'+':''})),
    formatValue:v=>v.toFixed(1)+' '+unit};
}
export const coastDistanceFeature=nonnegativeFeature('natural-earth-v5.1.2-coast-distance-km','Distance to coastline','Hydrology','km',
  'Approximate great-circle distance from the cell centre to Natural Earth coastline (ocean and Caspian Sea); not road distance or ordinary lake proximity. Generalized coastline and coarse grid limit near-shore precision.',1500,[
    preset('coastal','Coastal (0–25 km)',0,25,15),preset('near-coast','Near coast (0–100 km)',0,100,50),
    preset('regional','100–500 km inland',100,500,100),preset('inland','Far inland',500,20000,200)]);
export const temperatureRangeFeature=nonnegativeFeature('chelsa-v2.1-bio7-1981-2010','Annual temperature range','Climate','°C',
  'CHELSA BIO7: warmest-month mean daily maximum minus coldest-month mean daily minimum. 1981–2010 normal, not current weather. Presets are exploratory.',60,[
    preset('weak','Small annual range',0,15,5),preset('moderate','Moderate annual range',15,30,5),
    preset('strong','Large annual range',30,50,8),preset('extreme','Very large annual range',50,100,10)]);
export const precipitationSeasonalityFeature=nonnegativeFeature('chelsa-v2.1-bio15-1981-2010','Rainfall seasonality','Climate','%',
  'CHELSA BIO15: coefficient of variation (100 × standard deviation / mean) of monthly precipitation. High values indicate uneven rainfall, not necessarily low annual rainfall. Can exceed 100%.',200,[
    preset('uniform','Rainfall evenly distributed',0,30,15),preset('seasonal','Seasonal rainfall',30,80,15),
    preset('strong','Strongly seasonal rainfall',80,150,25),preset('extreme','Very concentrated rainy season',150,400,40)]);
export const driestMonthFeature=nonnegativeFeature('chelsa-v2.1-bio14-1981-2010','Driest-month precipitation','Climate','mm/month',
  'CHELSA BIO14: precipitation in the driest climatological month, including snow water equivalent. Does not identify which month is driest. 1981–2010 normal.',200,[
    preset('dry','Very dry month',0,10,10),preset('dry-season','Dry month',0,30,15),
    preset('moist','Moderate dry-month rainfall',30,80,20),preset('wet','Wet even in driest month',80,1000,30)]);
