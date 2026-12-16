import {FEATURES,feature,type FeatureId} from './FeatureRegistry.ts';
import {EXTRA_IDS,EXTRA_FEATURES} from './ExtraFeatures.ts';
import {COVER_LAYERS,FOREST_LAYERS} from './LandCoverFeatures.ts';
import {SOIL_LAYERS} from './SoilFeatures.ts';
import {PLANT_PROXIMITY} from './PlantProximityFeatures.ts';
import type {Context} from './EvaluationSession.ts';

// Accepted numerical target limits, not slider extents or observed extrema.
function bounds(id:FeatureId){
  if(id==='temperature'||id==='elevation')return {min:null,max:null};
  if(id==='warmestMonthTemperature'||id==='coldestMonthTemperature')return {min:-100,max:70};
  if(id==='seasonalRainfallPreference')return {min:-1,max:1};
  if(id in PLANT_PROXIMITY)return {min:0,max:20100};
  if(id in COVER_LAYERS||id in SOIL_LAYERS||id==='redSoil'||id==='yellowSoil')return {min:0,max:100};
  return {min:0,max:null};
}

export function dictionary({store,catalogue,available,extraAvailable}:Context){
  const manifests=catalogue?catalogue.entries.flatMap(e=>e.manifests):
    [...store.rasters.values()].map(r=>r.manifest);
  const variants=Object.entries(PLANT_PROXIMITY);
  const relations=[
    {ids:['needleleafForest','evergreenNeedleleaf','deciduousNeedleleaf'],rule:'First share combines the latter two classes.'},
    {ids:['broadleafForest','evergreenBroadleaf','deciduousBroadleaf'],rule:'First share combines the latter two classes.'},
    {ids:['temperatureRange','warmestMonthTemperature','coldestMonthTemperature'],rule:'BIO7 is the BIO5 minus BIO6 contrast at source. Aggregation and rounding can differ.'},
    {ids:['redSoil','yellowSoil','hematite','goethite'],rule:'Shared pigment inputs. Both indices use clay fractions, while the goethite layer also includes silt.'},
    ...EXTRA_IDS.map(taxon=>({ids:[taxon,...variants.filter(([,p])=>p.taxon===taxon).map(([id])=>id)],
      rule:'Choose only one occurrence or proximity variant per taxon.'})).filter(r=>r.ids.length>1)
  ];
  function base(id:string,datasetIds:readonly string[],available:boolean){
    return {id,available,datasetIds,scale:'0.1 degree analytical cell',
      sources:manifests.filter(m=>datasetIds.includes(m.id)).map(({id,sourceName,limitations})=>({id,sourceName,limitations})),
      overlap:relations.filter(r=>r.ids.includes(id))};
  }
  return {schema:'geoatlas-features-v1',release:catalogue?.release??null,synthetic:store.kind==='demo',
    targetRules:'Finite ordered bounds, null means no declared limit. Tolerance >= 0. Weight > 0. Presets are exploratory.',
    features:[
      ...FEATURES.map(id=>{
        const f=feature(id);
        const terrain=id==='localRelief'||id==='variability';
        const definition=terrain?(id==='localRelief'?'Maximum minus minimum land elevation.':'Standard deviation of land elevations.'):f.description;
        return {...base(id,f.datasetIds,available.includes(id)),kind:f.kind,label:f.label,unit:f.unit,
          definition,bounds:bounds(id),presets:f.presets,warnings:[f.observationHint,
            terrain?'Regional elevation variation cannot establish local road gradient.':null,
            id in FOREST_LAYERS?'Regional mapped forest-class share among classified terrestrial pixels. An individual tree does not imply substantial regional coverage.':null
          ].filter(Boolean)};
      }),
      ...EXTRA_IDS.map(id=>{
        const f=EXTRA_FEATURES[id],colour=id==='soilColour';
        return {...base(id,[f.id],extraAvailable.includes(id)),label:f.label,unit:f.unit,
          kind:colour?'colour':'occurrence',presets:[],
          definition:colour?'Regional dry topsoil sRGB colour. Use hex and positive sigma in Delta E76.':'GBIF recorded presence within the cell.',
          warnings:[colour?'Australian pilot. Lighting and moisture can alter visible soil colour.':'No record is unknown. Presence does not measure abundance or natural range.']};
      })
    ]};
}
