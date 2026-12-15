import {FEATURES,feature,type FeatureId} from './FeatureRegistry.ts';
import {toDraft,type ObservationDrafts} from './ObservationSettings.ts';
import type {ElevationObservation} from './ElevationParameter.ts';

export interface LandscapeClue {
  readonly id:FeatureId;
  readonly observation:ElevationObservation;
  readonly weight:number;
}
export interface LandscapePreset {
  readonly id:string;
  readonly label:string;
  readonly category:'Terrain'|'Vegetation & climate'|'Human landscapes';
  readonly description:string;
  readonly clues:readonly LandscapeClue[];
}
export type LandscapeLoadMode='replace'|'merge';
const clue=(id:FeatureId,min:number,max:number,tolerance:number,weight=1):LandscapeClue=>({id,observation:{min,max,tolerance},weight});
const terrain='Terrain',vegetation='Vegetation & climate',human='Human landscapes';
// Exploratory landscape hypotheses for the regional 0.1-degree grid.
// Avoid counting a derived variable alongside its inputs, or a forest parent
// alongside its subtypes. Related clues share reduced weights where useful.
export const LANDSCAPE_PRESETS:readonly LandscapePreset[]=[
  {id:'flat-plains',label:'Flat plains',category:terrain,description:'Very little vertical variation; no assumption about elevation, climate or land use.',
    clues:[clue('variability',0,30,30,.5),clue('localRelief',0,100,100,.5)]},
  {id:'rolling-hills',label:'Rolling hills',category:terrain,description:'Moderately undulating terrain rather than flat plains or steep mountains.',
    clues:[clue('variability',30,100,40,.5),clue('localRelief',100,400,150,.5)]},
  {id:'mountains',label:'Mountainous terrain',category:terrain,description:'Substantial local elevation change; mountains need not be at high absolute altitude.',
    clues:[clue('variability',150,5000,100,.5),clue('localRelief',500,10000,300,.5)]},
  {id:'high-plateau',label:'High plateau',category:terrain,description:'High absolute elevation with relatively modest regional vertical variation.',
    clues:[clue('elevation',1500,6500,500),clue('localRelief',0,300,250)]},
  {id:'green-hills',label:'Rolling green hills',category:vegetation,description:'Grassy, moderately undulating country with enough long-term climatic moisture, mild-to-warm summers and relatively mild winters. Cold continental grasslands and tundra are weaker matches. Not a measurement of seasonal greenness.',
    clues:[clue('localRelief',100,400,150),clue('grassCover',35,100,25),clue('aridityIndex',.5,10,.35),clue('warmestMonthTemperature',17,35,5),clue('coldestMonthTemperature',-5,30,8,.75)]},
  {id:'tropical-rainforest',label:'Tropical rainforest',category:vegetation,description:'Warm winters, extensive broadleaf forest and humid climate. Plantations and other wet forests may also match.',
    clues:[clue('evergreenBroadleaf',45,100,30),clue('coldestMonthTemperature',15,35,5),clue('aridityIndex',.8,10,.4)]},
  {id:'dry-savanna',label:'Dry savanna',category:vegetation,description:'Warm seasonal grass and open tree cover, with limited climatic moisture.',
    clues:[clue('grassCover',30,85,25,.75),clue('treeCover',5,35,20,.75),clue('aridityIndex',.2,.65,.2),clue('coldestMonthTemperature',10,35,6)]},
  {id:'mediterranean',label:'Mediterranean-like landscape',category:vegetation,description:'Mild winters, warm summers, cold-season rainfall preference and sufficient annual rainfall. Approximate Mediterranean-like climate; not a formal Köppen class or a vegetation guarantee.',
    clues:[clue('warmestMonthTemperature',20,36,6,.75),clue('coldestMonthTemperature',-2,12,5,.75),clue('seasonalRainfallPreference',.35,1,.25,1.5),clue('precipitation',300,1400,150,1),clue('driestMonth',0,30,20,.5)]},
  {id:'hot-desert',label:'Hot desert',category:vegetation,description:'Sparse ground vegetation, very low climatic moisture, hot summers and a warm annual mean. The 18 °C annual boundary is a soft distinction from cold deserts, not a formal Köppen class.',
    clues:[clue('bareCover',50,100,35),clue('aridityIndex',0,.2,.1),clue('temperature',18,70,3),clue('warmestMonthTemperature',32,70,7,.5)]},
  {id:'cold-desert',label:'Cold desert',category:vegetation,description:'Sparse vegetation, very dry climate and a cool annual mean, with non-polar summer warmth. The 18 °C annual boundary is a soft distinction from hot deserts, not a formal Köppen class.',
    clues:[clue('bareCover',40,100,35),clue('aridityIndex',0,.25,.15),clue('temperature',-30,18,3),clue('warmestMonthTemperature',10,35,7,.5)]},
  {id:'boreal-forest',label:'Boreal forest',category:vegetation,description:'Needleleaf-dominated forest with cold winters and comparatively cool summers.',
    clues:[clue('needleleafForest',35,100,25),clue('coldestMonthTemperature',-45,-5,8,.75),clue('warmestMonthTemperature',12,25,6,.75)]},
  {id:'dry-shrubland',label:'Dry shrubland',category:vegetation,description:'Substantial low woody vegetation, relatively sparse tree cover, dry climate, warm summers and relatively mild winters. Cold continental shrublands and shrub tundra are weaker matches.',
    clues:[clue('shrubCover',25,100,20),clue('treeCover',0,25,15,.5),clue('aridityIndex',.1,.65,.2),clue('warmestMonthTemperature',18,70,5),clue('coldestMonthTemperature',-10,35,10,.75)]},
  {id:'flat-farmland',label:'Flat agricultural plains',category:human,description:'Broad cultivated areas with minimal regional relief; no crop species or climate assumed.',
    clues:[clue('cropCover',40,100,25),clue('variability',0,30,30,.5),clue('localRelief',0,100,100,.5)]},
  {id:'settled-countryside',label:'Settled agricultural countryside',category:human,description:'A mixture of cultivated land and measurable regional built-up cover. Zero built-up cover is not a match; the tight tolerance also reduces matches above the upper bound. Not a population density estimate.',
    clues:[clue('builtUpCover',.5,15,.5),clue('cropCover',25,85,25)]},
];

export function validateLandscapePreset(preset:LandscapePreset){
  if(!preset.clues.length)throw new Error('Empty landscape preset');
  const seen=new Set<FeatureId>();
  for(const c of preset.clues){
    if(!FEATURES.includes(c.id)||seen.has(c.id))throw new Error('Unknown or duplicate landscape clue: '+c.id);
    seen.add(c.id);
    if(!Number.isFinite(c.weight)||c.weight<=0)throw new Error('Invalid landscape weight: '+c.id);
    feature(c.id).validate(c.observation);
  }
}
export function missingLandscapeClues(preset:LandscapePreset,available:readonly FeatureId[]):FeatureId[]{
  return preset.clues.filter(c=>!available.includes(c.id)).map(c=>c.id);
}
export function loadLandscapeDrafts(preset:LandscapePreset,drafts:ObservationDrafts,available:readonly FeatureId[],mode:LandscapeLoadMode):ObservationDrafts{
  validateLandscapePreset(preset);
  const missing=missingLandscapeClues(preset,available);
  if(missing.length)throw new Error('Missing landscape datasets: '+missing.map(id=>feature(id).label).join(', '));
  if(mode!=='replace'&&mode!=='merge')throw new Error('Unsupported landscape load mode');
  const next={...drafts};
  if(mode==='replace')for(const id of FEATURES)next[id]={...drafts[id],enabled:false};
  for(const c of preset.clues){
    // Merge preserves the user's existing active range and weight. A repeated
    // feature never becomes a second clue and never gains cumulative weight.
    if(mode==='merge'&&drafts[c.id].enabled)continue;
    next[c.id]=toDraft({enabled:true,weight:c.weight,observation:c.observation});
  }
  return next;
}
