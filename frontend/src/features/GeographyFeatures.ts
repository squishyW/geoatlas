import type { RangeFeature } from './FeatureRegistry.ts';
import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { bindParameter } from './Parameter.ts';
import { elevationParameter,type ElevationObservation } from './ElevationParameter.ts';
import { temperatureColor,temperatureFeature } from './TemperatureFeature.ts';
import { compatibilityColor,COMPATIBILITY_PALETTE } from '../layers/CompatibilityPalette.ts';

export const GEOGRAPHY_FOLDERS=['coast-distance','temperature-range','precipitation-seasonality','driest-month','warmest-month-temperature','coldest-month-temperature','aridity-index','seasonal-rainfall-preference'] as const;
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
export const coastDistanceFeature=nonnegativeFeature('natural-earth-v5.1.2-coast-distance-km','Distance to coastline','Terrain','km',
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

// Absolute temperature normals require signed Celsius values, unlike BIO7.
function extremeTemperatureFeature(bio:'bio5'|'bio6',label:string,description:string,presets:ReturnType<typeof preset>[],defaultIndex:number):RangeFeature {
  const id='chelsa-v2.1-'+bio+'-1981-2010';
  const valid=(v:number)=>Number.isFinite(v)&&v>=-100&&v<=70;
  const compile=(o:ElevationObservation)=>{
    if(o.min < -100 || o.max > 70)throw new RangeError('Expected Celsius bounds between -100 and 70');
    const evaluate=elevationParameter.compile(o);
    return (v:number)=>valid(v)?evaluate(v):null;
  };
  return {kind:'range',label,category:'Climate',subcategory:'Seasonal temperatures',unit:'°C',datasetIds:[id],
    description:description+' CHELSA 1981–2010 normal; regional average of local indices, not absolute records or current weather. Presets are exploratory. BIO7 is derived from BIO5 and BIO6; avoid double-weighting.',
    defaultEnabled:false,defaultObservation:presets[defaultIndex].observation,presets,compile,validate:o=>{compile(o);},
    bind(raster,o){
      if(raster.manifest.id!==id||raster.manifest.unit!=='°C'||raster.values.length!==GLOBAL_GRID.cellCount||
        Object.entries(GLOBAL_GRID.definition).some(([k,v])=>raster.manifest.grid[k as keyof typeof GLOBAL_GRID.definition]!==v))
        throw new Error('Expected aligned '+label+' raster in °C');
      return bindParameter({id,name:label,compile},{grid:GLOBAL_GRID,readCell:i=>valid(raster.values[i])?raster.values[i]:null},o);
    },
    rawColor:v=>temperatureColor(valid(v)?v:NaN),legend:temperatureFeature.legend,formatValue:v=>v.toFixed(1)+' °C'};
}
export const warmestMonthFeature=extremeTemperatureFeature('bio5','Warmest-month daytime temperature',
  'Mean daily maximum of the warmest month.',[
    preset('cold','Cold even in warmest month',-100,10,5),preset('cool','Cool summers',10,20,4),
    preset('warm','Warm summers',20,30,4),preset('hot','Hot summers',30,38,4),preset('extreme','Very hot summers',38,70,4)],2);
export const coldestMonthFeature=extremeTemperatureFeature('bio6','Coldest-month nighttime temperature',
  'Mean daily minimum of the coldest month (not a frost-free guarantee).',[
    preset('severe','Severe winter cold',-100,-20,5),preset('cold','Cold winters',-20,-5,4),
    preset('near-freezing','Near-freezing winters',-5,5,3),preset('mild','Mild winters',5,15,3),
    preset('warm','Warm winters',15,70,4)],2);

// UNEP dryland thresholds; the humid preset uses a finite editable upper bound.
const aiBase=nonnegativeFeature('global-ai-v3-1970-2000','Aridity index','Climate','1',
  'Annual precipitation / reference evapotranspiration, Global-AI v3 (1970–2000). Low values indicate dry climate; high values indicate a humid climate, not current moisture or vegetation. Distinct from CHELSA 1981–2010. Humid preset has a finite editable upper bound.',1.5,[
    preset('hyper-arid','Hyper-arid',0,0.05,0.02),preset('arid','Arid',0.05,0.2,0.05),
    preset('semi-arid','Semi-arid',0.2,0.5,0.1),preset('dry-subhumid','Dry subhumid',0.5,0.65,0.1),
    preset('humid','Humid (0.65–10)',0.65,10,0.15)]);
export const aridityFeature:RangeFeature={...aiBase,defaultObservation:aiBase.presets[2].observation,
  observationHint:'Long-term climatic dryness, not current weather. Lower index means drier climate.',formatValue:v=>v.toFixed(3)};

// Signed quarter-rainfall contrast. Raw map uses a distinct diverging palette;
// compatibility continues to use the normal match-score palette.
const seasonalId='chelsa-v2.1-bio18-bio19-seasonal-rainfall-preference-v1';
const seasonalValid=(v:number)=>Number.isFinite(v)&&v>=-1&&v<=1;
const seasonalCompile=(o:ElevationObservation)=>{
  if(o.min< -1||o.max>1)throw new RangeError('Expected seasonal rainfall bounds between -1 and 1');
  const evaluate=elevationParameter.compile(o);
  return (v:number)=>seasonalValid(v)?evaluate(v):null;
};
const seasonalPresets=[
  preset('summer-strong','Strong warm-season rainfall',-1,-.5,.15),
  preset('summer','Warm-season rainfall',-.5,-.2,.15),
  preset('balanced','Similar quarter rainfall',-.2,.2,.15),
  preset('winter','Cold-season rainfall',.2,.5,.15),
  preset('winter-strong','Strong cold-season rainfall',.5,1,.15),
];
function seasonalColor(v:number):[number,number,number,number]{
  if(!seasonalValid(v))return [0,0,0,0];
  const neutral=[224,224,210],end=v<0?[202,113,42]:[39,109,174],t=Math.abs(v);
  return [Math.round(neutral[0]+t*(end[0]-neutral[0])),Math.round(neutral[1]+t*(end[1]-neutral[1])),Math.round(neutral[2]+t*(end[2]-neutral[2])),255];
}
export const seasonalRainfallFeature:RangeFeature={kind:'range',label:'Seasonal rainfall preference',category:'Climate',unit:'1',datasetIds:[seasonalId],
  description:'(BIO19 − BIO18) / (BIO19 + BIO18), using regional mean monthly precipitation during the coldest and warmest quarters (CHELSA 1981–2010). Negative means warm-season rainfall, positive means cold-season rainfall. Zero means equal quarter means, not necessarily even rainfall through the year. Zero total is unknown. Does not distinguish a dry climate with a small absolute contrast; combine with annual rainfall.',
  observationHint:'−1: warm-season rainfall · +1: cold-season rainfall. Not a measure of total precipitation.',
  defaultEnabled:false,defaultObservation:seasonalPresets[2].observation,presets:seasonalPresets,
  compile:seasonalCompile,validate:o=>{seasonalCompile(o);},
  bind(raster,o){
    if(raster.manifest.id!==seasonalId||raster.manifest.unit!=='1'||raster.values.length!==GLOBAL_GRID.cellCount||
      Object.entries(GLOBAL_GRID.definition).some(([k,v])=>raster.manifest.grid[k as keyof typeof GLOBAL_GRID.definition]!==v))throw new Error('Expected aligned seasonal rainfall preference raster');
    return bindParameter({id:seasonalId,name:'Seasonal rainfall preference',compile:seasonalCompile},{grid:GLOBAL_GRID,readCell:i=>seasonalValid(raster.values[i])?raster.values[i]:null},o);
  },rawColor:seasonalColor,legend:[-1,-.5,0,.5,1].map(value=>({value,color:seasonalColor(value).slice(0,3)})),formatValue:v=>v.toFixed(2)};
