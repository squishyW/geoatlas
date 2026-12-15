import {PLANT_PROXIMITY,type PlantProximityId} from './PlantProximityFeatures.ts';
import type {FeatureId} from './FeatureRegistry.ts';
import type {ObservationDrafts} from './ObservationSettings.ts';

const ids=Object.keys(PLANT_PROXIMITY) as PlantProximityId[];
export type PlantTaxon=typeof PLANT_PROXIMITY[PlantProximityId]['taxon'];
export type PlantQualityPreferences=Partial<Record<PlantTaxon,boolean>>;
export function isPlantProximity(id:FeatureId):id is PlantProximityId {
  return Object.hasOwn(PLANT_PROXIMITY,id);
}
export function otherPlantQuality(id:PlantProximityId):PlantProximityId {
  const p=PLANT_PROXIMITY[id];
  return ids.find(k=>PLANT_PROXIMITY[k].taxon===p.taxon&&PLANT_PROXIMITY[k].extended!==p.extended)!;
}
// Active drafts take precedence over a UI preference. Otherwise prefer extended
// when present; old libraries with only strict data remain usable.
export function visiblePlantQuality(available:readonly FeatureId[],drafts:ObservationDrafts,preferences:PlantQualityPreferences):PlantProximityId[] {
  return ids.filter(id=>!PLANT_PROXIMITY[id].extended).flatMap(strict=>{
    const extended=otherPlantQuality(strict),taxon=PLANT_PROXIMITY[strict].taxon;
    const modes=[strict,extended].filter(id=>available.includes(id));
    const active=modes.find(id=>drafts[id].enabled);
    const preferred=preferences[taxon]===false?strict:extended;
    return active?[active]:modes.includes(preferred)?[preferred]:modes.slice(0,1);
  });
}
export function switchPlantQuality(drafts:ObservationDrafts,from:PlantProximityId,to:PlantProximityId,available:readonly FeatureId[]):ObservationDrafts {
  if(otherPlantQuality(from)!==to||!available.includes(from)||!available.includes(to))return drafts;
  return {...drafts,[from]:{...drafts[from],enabled:false},[to]:{...drafts[from]}};
}
