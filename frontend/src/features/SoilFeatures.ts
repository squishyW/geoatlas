import type { RangeFeature } from './FeatureRegistry.ts';
import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { bindParameter } from './Parameter.ts';
import { elevationParameter,type ElevationObservation } from './ElevationParameter.ts';
import { compatibilityColor,COMPATIBILITY_PALETTE } from '../layers/CompatibilityPalette.ts';

// Slider ceilings rounded above the observed output maxima (texture: physical 100%).
// Thresholds are exploratory shortcuts informed by the processed ranges, not calibrated soil classes.
export const SOIL_LAYERS = {
  hematite: {folder:"hematite",label:"Hematite",group:"Advanced mineralogy",max:6,step:0.01,low:0.1,high:0.65,description:"Red and reddish-brown pigmentation indicator; clay-derived only."},
  goethite: {folder:"goethite",label:"Goethite",group:"Advanced mineralogy",max:30,step:0.1,low:0.5,high:3.7,description:"Yellow and ochre pigmentation indicator; clay and silt contributions."},
  soilClay: {folder:"soil-clay",label:"Clay content",group:"Soil texture",max:100,step:1,low:15,high:40,description:"HWSD clay mass percentage."},
  soilSilt: {folder:"soil-silt",label:"Silt content",group:"Soil texture",max:100,step:1,low:20,high:50,description:"HWSD silt mass percentage."},
  soilSand: {folder:"soil-sand",label:"Sand content",group:"Soil texture",max:100,step:1,low:30,high:70,description:"Derived as 100 minus clay and silt percentages."},
  calcite: {folder:"calcite",label:"Calcite",group:"Advanced mineralogy",max:55,step:0.1,low:1,high:9.3,description:"Calcareous soil indicator; clay and silt contributions."},
  kaolinite: {folder:"kaolinite",label:"Kaolinite",group:"Advanced mineralogy",max:55,step:0.1,low:4,high:19.1,description:"Can indicate strong weathering; clay-derived contribution."},
  quartz: {folder:"quartz",label:"Quartz",group:"Advanced mineralogy",max:65,step:0.5,low:10,high:43,description:"Clay and silt contributions; does not include quartz in sand."},
  gypsum: {folder:"gypsum",label:"Gypsum",group:"Advanced mineralogy",max:6,step:0.01,low:0.05,high:0.5,description:"Clay and silt contributions; rare nonzero values in this model."},
  smectite: {folder:"smectite",label:"Smectite",group:"Advanced mineralogy",max:45,step:0.1,low:1,high:8.5,description:"Swelling clay mineral; clay-derived contribution."},
  feldspars: {folder:"feldspars",label:"Feldspars",group:"Advanced mineralogy",max:25,step:0.1,low:2,high:10.2,description:"Clay and silt contributions."},
  illite: {folder:"illite",label:"Illite",group:"Advanced mineralogy",max:50,step:0.1,low:3,high:12.2,description:"Clay-derived contribution."},
  chlorite: {folder:"chlorite",label:"Chlorite",group:"Advanced mineralogy",max:20,step:0.1,low:1,high:6.2,description:"Clay and silt contributions."},
  vermiculite: {folder:"vermiculite",label:"Vermiculite",group:"Advanced mineralogy",max:30,step:0.1,low:0.5,high:5.4,description:"Clay-derived contribution."},
  mica: {folder:"mica",label:"Mica",group:"Advanced mineralogy",max:25,step:0.1,low:1,high:7,description:"Silt-derived contribution."},
} as const;
export type SoilFeatureId=keyof typeof SOIL_LAYERS;
export const SOIL_FOLDERS=Object.values(SOIL_LAYERS).map(s=>s.folder);

export function soilFeature(key:SoilFeatureId):RangeFeature {
  const d=SOIL_LAYERS[key];
  const id='j2014-c2-'+d.folder+'-v1';
  const valid=(v:number)=>Number.isFinite(v)&&v>=0&&v<=100;
  const compile=(o:ElevationObservation)=>{
    if(o.min<0||o.max>100)throw new RangeError('Expected soil mass percentage between 0 and 100');
    const evaluate=elevationParameter.compile(o);
    return (v:number)=>valid(v)?evaluate(v):null;
  };
  const texture=d.group==='Soil texture';
  const presets=[
    {id:'low',label:texture?'Low content':'Low concentration',observation:{min:0,max:d.low,tolerance:d.step*5}},
    {id:'moderate',label:texture?'Moderate content':'Moderate concentration',observation:{min:d.low,max:d.high,tolerance:d.step*5}},
    {id:'high',label:texture?(key==='soilSand'?'Sandy soil':key==='soilClay'?'Clay-rich soil':'Silty soil'):'High concentration',observation:{min:d.high,max:d.max,tolerance:d.step*5}},
  ];
  return {kind:'range',label:d.label,category:'Soil & geology',subcategory:d.group,unit:'%',
    datasetIds:[id],defaultEnabled:false,defaultObservation:presets[1].observation,presets,
    description:d.description+' Modelled J2014-C2 / HWSD soil-unit atlas. '+(d.group==='Soil texture'?'Texture proportions are related; avoid double-weighting.':'Percentage of soil mass contributed by represented particle-size fractions, not measured total mineral content or visible soil colour. Unrepresented fractions are unknown.')+' Presets are exploratory; missing values are unknown.',
    compile,validate:o=>{compile(o);},
    bind(raster,o){
      if(raster.manifest.id!==id||raster.manifest.unit!=='%'||raster.values.length!==GLOBAL_GRID.cellCount||
        Object.entries(GLOBAL_GRID.definition).some(([k,v])=>raster.manifest.grid[k as keyof typeof GLOBAL_GRID.definition]!==v))
        throw new Error('Expected aligned '+d.label+' raster in percent');
      return bindParameter({id,name:d.label,compile},{grid:GLOBAL_GRID,readCell:i=>valid(raster.values[i])?raster.values[i]:null},o);
    },
    rawColor:v=>compatibilityColor(valid(v)?Math.min(1,v/d.max):null),
    legend:COMPATIBILITY_PALETTE.map(s=>({value:s.value*d.max,color:s.color,suffix:s.value===1?'+':''})),
    formatValue:v=>v.toFixed(d.step<0.1?2:1)+'%'};
}
