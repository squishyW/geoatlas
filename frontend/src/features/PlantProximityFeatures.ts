import type {RangeFeature} from './FeatureRegistry.ts';
import {GLOBAL_GRID} from '../grid/GridDefinition.ts';
import {bindParameter} from './Parameter.ts';
import {elevationParameter,type ElevationObservation} from './ElevationParameter.ts';
import {compatibilityColor,COMPATIBILITY_PALETTE} from '../layers/CompatibilityPalette.ts';

export const PLANT_PROXIMITY = {
  palmsNearby:{taxon:'palms',label:'Palms',extended:false},
  eucalyptusNearby:{taxon:'eucalyptus',label:'Eucalyptus',extended:false},
  birchNearby:{taxon:'birch',label:'Birch',extended:false},
  oliveNearby:{taxon:'olive',label:'Olive trees',extended:false},
  cactusNearby:{taxon:'cactus',label:'Cacti',extended:false},
  palmsNearbyExtended:{taxon:'palms',label:'Palms',extended:true},
  eucalyptusNearbyExtended:{taxon:'eucalyptus',label:'Eucalyptus',extended:true},
  birchNearbyExtended:{taxon:'birch',label:'Birch',extended:true},
  oliveNearbyExtended:{taxon:'olive',label:'Olive trees',extended:true},
  cactusNearbyExtended:{taxon:'cactus',label:'Cacti',extended:true},
} as const;
export type PlantProximityId=keyof typeof PLANT_PROXIMITY;
export const PLANT_PROXIMITY_FOLDERS=Object.values(PLANT_PROXIMITY).map(p=>p.taxon+'-proximity'+(p.extended?'-extended':''));
export const MIN_PROXIMITY_SCORE=0.15;

export function plantProximityFeature(key:PlantProximityId):RangeFeature {
  const {taxon,label,extended}=PLANT_PROXIMITY[key];
  const id='gbif-proximity-'+taxon+(extended?'-extended':'')+'-v1';
  const valid=(v:number)=>Number.isFinite(v)&&v>=0&&v<=20100;
  const compile=(o:ElevationObservation)=>{
    if(o.min<0||o.max>20100)throw new RangeError('Expected distance between 0 and 20100 km');
    const evaluate=elevationParameter.compile(o);
    return (v:number)=>valid(v)?MIN_PROXIMITY_SCORE+(1-MIN_PROXIMITY_SCORE)*evaluate(v)!:null;
  };
  const presets=[
    {id:'local',label:'Local records',observation:{min:0,max:10,tolerance:25}},
    {id:'regional',label:'Nearby records',observation:{min:0,max:25,tolerance:100}},
    {id:'broad',label:'Broad region',observation:{min:0,max:100,tolerance:200}},
  ];
  return {kind:'range',label:label+' nearby'+(extended?' (extended)':' (strict)'),category:'Vegetation',subcategory:extended?'Plant proximity — extended':'Plant proximity — strict',
    unit:'km',datasetIds:[id],defaultEnabled:false,defaultObservation:presets[1].observation,presets,
    observationHint:'Registered GBIF observations only. '+(extended?'Includes records with unspecified positional uncertainty. ':'Known coordinate uncertainty within import limit. ')+'Not a species distribution or abundance map. Low scores can reflect missing records, not absence.',
    description:'Great-circle distance to the centre of the nearest occupied 0.1° cell. Historical and cultivated records, sampling bias and straight-line crossings of water apply. The score fades outside the selected distance band but has a 0.15 floor to avoid a hard exclusion from missing records. The floor and distance presets are heuristic. Do not combine strict and extended modes or recorded presence of the same taxon.',
    compile,validate:o=>{compile(o);},
    bind(raster,o){
      if(raster.manifest.id!==id||raster.manifest.unit!=='km'||raster.values.length!==GLOBAL_GRID.cellCount||
        Object.entries(GLOBAL_GRID.definition).some(([k,v])=>raster.manifest.grid[k as keyof typeof GLOBAL_GRID.definition]!==v))
        throw new Error('Expected aligned '+label+' proximity raster');
      return bindParameter({id,name:label,compile},{grid:GLOBAL_GRID,readCell:i=>valid(raster.values[i])?raster.values[i]:null},o);
    },
    rawColor:v=>compatibilityColor(valid(v)?1-Math.min(1,v/300):null),
    legend:COMPATIBILITY_PALETTE.map(s=>({value:s.value*300,color:compatibilityColor(1-s.value).slice(0,3),suffix:s.value===1?'+':''})),
    formatValue:v=>v.toFixed(1)+' km'};
}
