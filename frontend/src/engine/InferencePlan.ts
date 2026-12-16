import {GLOBAL_GRID} from '../grid/GridDefinition.ts';
import {datasetFor,landFractionFor,type DatasetStore} from '../layers/DatasetStore.ts';
import type {ScalarRaster} from '../layers/ScalarRaster.ts';
import {FEATURES,feature} from '../features/FeatureRegistry.ts';
import {EXTRA_IDS,extraRaster,bindExtra,type ExtraSettings} from '../features/ExtraFeatures.ts';
import {PLANT_PROXIMITY} from '../features/PlantProximityFeatures.ts';
import type {ObservationSettings} from '../features/ObservationSettings.ts';
import {combineParameters} from './CombinedInference.ts';
import {inferenceStrategy,MODEL_VERSION,type InferenceMode} from './Inference.ts';

// Snapshot identities and targets. Validated raster arrays remain owned by
// the library, which replaces rasters on import and never edits them in place.
function identity(raster:ScalarRaster|undefined,synthetic:boolean){
  if(!raster)throw new Error('Missing applied dataset');
  const {id,unit,sha256}=raster.manifest;
  return Object.freeze({id,unit,sha256:synthetic?null:sha256});
}

export function compilePlan(store:DatasetStore,settings:ObservationSettings,extras:ExtraSettings,mode:InferenceMode){
  const synthetic=store.kind==='demo';
  const ranges=Object.freeze(FEATURES.flatMap(id=>{
    const {enabled,weight,observation}=settings[id];
    if(!enabled||weight===0)return [];
    const raster=datasetFor(store,id);
    if(!raster)throw new Error('Missing applied dataset: '+id);
    const target=Object.freeze({...observation});
    const parameter=Object.freeze(feature(id).bind(raster,target));
    return [Object.freeze({id,weight,parameter,target,dataset:identity(raster,synthetic),
      response:id in PLANT_PROXIMITY?'proximity-floor':'linear-range',discrete:false})];
  }));
  const extra=Object.freeze(EXTRA_IDS.flatMap(id=>{
    const setting=extras[id];
    if(!setting.enabled||setting.weight===0)return [];
    const raster=extraRaster(store.rasters,id);
    if(!raster)throw new Error('Missing applied dataset: '+id);
    const parameter=Object.freeze(bindExtra(id,raster,{...setting}));
    const target=Object.freeze(id==='soilColour'?{hex:setting.hex,sigma:setting.sigma}:{});
    return [Object.freeze({id,weight:setting.weight,parameter,target,dataset:identity(raster,synthetic),
      response:id==='soilColour'?'deltaE76':'recorded-presence',discrete:id!=='soilColour'})];
  }));
  const applied=Object.freeze([...ranges,...extra]);
  const grid=Object.freeze(GLOBAL_GRID);
  const strategy=inferenceStrategy(mode);
  const combined=combineParameters(grid,applied,strategy);
  const land=landFractionFor(store);
  const sources=Object.freeze({synthetic,land:land?identity(land,synthetic):null,
    observations:Object.freeze(applied.map(({id,dataset})=>Object.freeze({id,dataset})))});
  const observations=Object.freeze(applied.map(({id,weight,target})=>Object.freeze({id,...target,weight})));
  function inspect(index:number){
    const evidence=combined.createSampler()(index);
    const result=strategy(evidence);
    return {result,clues:applied.map((o,i)=>({...o,score:evidence[i].score}))};
  }
  return Object.freeze({model:MODEL_VERSION,grid,mode,missing:'omit-unknown',resolution:'analytical-cell',
    applied,ranges,extra,combined,inspect,sources,observations});
}
export type InferencePlan=ReturnType<typeof compilePlan>;
