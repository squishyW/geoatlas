import type { RangeFeature } from './FeatureRegistry.ts';
import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { bindParameter } from './Parameter.ts';
import { elevationParameter,type ElevationObservation } from './ElevationParameter.ts';
import { compatibilityColor,COMPATIBILITY_PALETTE } from '../layers/CompatibilityPalette.ts';

export const PIGMENT_FOLDERS=['red-soil','yellow-soil'] as const;
export type PigmentKey=typeof PIGMENT_FOLDERS[number];
export function pigmentFeature(key:PigmentKey):RangeFeature {
  const red=key==='red-soil';
  const label=red?'Red / reddish soil':'Yellow / ochre soil';
  const id='j2014-c2-'+key+'-v1';
  const valid=(v:number)=>Number.isFinite(v)&&v>=0&&v<=100;
  const compile=(o:ElevationObservation)=>{
    if(o.min<0||o.max>100)throw new RangeError('Expected pigment index between 0 and 100');
    const evaluate=elevationParameter.compile(o);
    return (v:number)=>valid(v)?evaluate(v):null;
  };
  const presets=[
    {id:'broad',label:'Possible match',observation:{min:5,max:100,tolerance:5}},
    {id:'distinct',label:'Distinct '+(red?'red':'yellow')+' soil',observation:{min:20,max:100,tolerance:15}},
    {id:'strong',label:'Strong pigment signal',observation:{min:50,max:100,tolerance:15}},
  ];
  return {kind:'range',label,category:'Soil & geology',unit:'index',observationHint:'Experimental mineral-based proxy — not measured soil colour. Low scores do not establish absence.',
    description:'Clay-only J2014-C2 hematite (H) and goethite (G) mass proportions. Index = 100 × '+(red?'2H':'G')+' / (2H + G + 0.01). Factor 2 and regularizer 0.01 are exploratory, not calibrated; sand coatings, organic matter and moisture are not modelled. Do not double-weight this clue with related pigment or mineral observations.',
    datasetIds:[id],defaultEnabled:false,defaultObservation:presets[1].observation,presets,compile,validate:o=>{compile(o);},
    bind(raster,o){
      if(raster.manifest.id!==id||raster.manifest.unit!=='index'||raster.values.length!==GLOBAL_GRID.cellCount||
        Object.entries(GLOBAL_GRID.definition).some(([k,v])=>raster.manifest.grid[k as keyof typeof GLOBAL_GRID.definition]!==v))
        throw new Error('Expected aligned '+label+' pigment index raster');
      return bindParameter({id,name:label,compile},{grid:GLOBAL_GRID,readCell:i=>valid(raster.values[i])?raster.values[i]:null},o);
    },
    rawColor:v=>compatibilityColor(valid(v)?v/100:null),
    legend:COMPATIBILITY_PALETTE.map(s=>({value:s.value*100,color:s.color})),
    formatValue:v=>v.toFixed(1)+' / 100'};
}
