import {feature,type FeatureId} from './FeatureRegistry.ts';
import type {ObservationDraft} from './ObservationSettings.ts';

export interface RangeControl { min:number; max:number; step:number; }
// Slider ranges cover the existing named presets. Exact values remain editable.
const controls:Partial<Record<FeatureId,RangeControl>>={
  elevation:{min:-500,max:9000,step:25},
  variability:{min:0,max:5000,step:5},
  localRelief:{min:0,max:10000,step:25},
  precipitation:{min:0,max:10000,step:25},
  temperature:{min:-100,max:70,step:1},
  coastDistance:{min:0,max:3000,step:5},
  warmestMonthTemperature:{min:-100,max:70,step:1},
  coldestMonthTemperature:{min:-100,max:70,step:1},
  temperatureRange:{min:0,max:100,step:1},
  precipitationSeasonality:{min:0,max:400,step:5},
  driestMonth:{min:0,max:1000,step:5},
  aridityIndex:{min:0,max:3,step:0.01},
  seasonalRainfallPreference:{min:-1,max:1,step:0.01},
  palmsNearbyExtended:{min:0,max:500,step:5},
  eucalyptusNearbyExtended:{min:0,max:500,step:5},
  birchNearbyExtended:{min:0,max:500,step:5},
  oliveNearbyExtended:{min:0,max:500,step:5},
  cactusNearbyExtended:{min:0,max:500,step:5},
  palmsNearby:{min:0,max:500,step:5},
  eucalyptusNearby:{min:0,max:500,step:5},
  birchNearby:{min:0,max:500,step:5},
  oliveNearby:{min:0,max:500,step:5},
  cactusNearby:{min:0,max:500,step:5},
  redSoil:{min:0,max:100,step:1},
  yellowSoil:{min:0,max:100,step:1},
  hematite:{min:0,max:6,step:0.01},
  goethite:{min:0,max:30,step:0.1},
  soilClay:{min:0,max:100,step:1},
  soilSilt:{min:0,max:100,step:1},
  soilSand:{min:0,max:100,step:1},
  calcite:{min:0,max:55,step:0.1},
  kaolinite:{min:0,max:55,step:0.1},
  quartz:{min:0,max:65,step:0.5},
  gypsum:{min:0,max:6,step:0.01},
  smectite:{min:0,max:45,step:0.1},
  feldspars:{min:0,max:25,step:0.1},
  illite:{min:0,max:50,step:0.1},
  chlorite:{min:0,max:20,step:0.1},
  vermiculite:{min:0,max:30,step:0.1},
  mica:{min:0,max:25,step:0.1},
  treeCover:{min:0,max:100,step:1},
  bareCover:{min:0,max:100,step:1},
  grassCover:{min:0,max:100,step:1},
  cropCover:{min:0,max:100,step:1},
};
export function rangeControl(id:FeatureId,draft:ObservationDraft):RangeControl{
  const c=controls[id]??(feature(id).unit==='%'?{min:0,max:100,step:1}:undefined);
  if(!c)throw new Error('No slider range for '+id);
  const a=Number(draft.min),b=Number(draft.max);
  const preset=feature(id).defaultObservation;
  // Extend for custom values, so editing exact inputs never silently clamps them.
  return {min:Math.min(c.min,Number.isFinite(a)?a:preset.min),
    max:Math.max(c.max,Number.isFinite(b)?b:preset.max),step:c.step};
}
export function sliderBounds(id:FeatureId,draft:ObservationDraft):[number,number]{
  const c=rangeControl(id,draft), defaults=feature(id).defaultObservation;
  const a=draft.min.trim()&&Number.isFinite(Number(draft.min))?Number(draft.min):defaults.min;
  const b=draft.max.trim()&&Number.isFinite(Number(draft.max))?Number(draft.max):defaults.max;
  return [Math.max(c.min,Math.min(c.max,a)),Math.max(c.min,Math.min(c.max,Math.max(a,b)))];
}
export function moveRangeThumb(id:FeatureId,draft:ObservationDraft,thumb:'min'|'max',value:number):Partial<ObservationDraft>{
  const control=rangeControl(id,draft);
  if(!Number.isFinite(value))throw new RangeError('Invalid slider value');
  const v=Math.max(control.min,Math.min(control.max,value));
  const [lo,hi]=sliderBounds(id,draft);
  // Moving past the other thumb stops at it; no implicit changes to tolerance.
  return thumb==='min'?{min:String(Math.min(v,hi)),max:String(hi)}:
    {min:String(lo),max:String(Math.max(v,lo))};
}
