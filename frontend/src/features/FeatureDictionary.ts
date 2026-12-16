import type {ClueId,Scene,Scope} from './Scene.ts';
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
  function base(id:string,datasetIds:readonly string[],available:boolean){
    return {id,available,datasetIds,guidance:guidance(id as ClueId),scale:'0.1 degree analytical cell',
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

const variants=Object.entries(PLANT_PROXIMITY);
const relations=[
  ...(['needleleaf','broadleaf'] as const).map(group=>{
    const leaf=group==='needleleaf'?'Needleleaf':'Broadleaf';
    return {kind:'component',ids:[group+'Forest','evergreen'+leaf,'deciduous'+leaf],
      rule:'First share combines the latter two classes.'};
  }),
  {kind:'source contrast',ids:['temperatureRange','warmestMonthTemperature','coldestMonthTemperature'],
    rule:'BIO7 is the BIO5 minus BIO6 contrast at source. Aggregation and rounding can differ.'},
  {kind:'shared inputs',ids:['redSoil','yellowSoil','hematite','goethite'],
    rule:'Shared pigment inputs. Both indices use clay fractions, while the goethite layer also includes silt.'},
  ...EXTRA_IDS.map(taxon=>({kind:'exclusive variants',ids:[taxon,...variants.filter(([,p])=>p.taxon===taxon).map(([id])=>id)],
    rule:'Choose only one occurrence or proximity variant per taxon.'})).filter(r=>r.ids.length>1)
];

interface Guidance {
  supportedScopes:Scope[];
  maySupport:string;
  avoidInferring:string;
  uncertainty:string;
}
export function guidance(id:ClueId):Guidance|undefined{
  const regional:Scope[]=['landscape','regional'];
  if(id==='localRelief'||id==='variability')return {
    supportedScopes:regional,maySupport:'Wide unobstructed horizons, ridges or extensive plains.',
    avoidInferring:'A locally flat road cannot establish small regional elevation variation.',
    uncertainty:'A road can follow a flat valley floor within rugged terrain. The horizon may be obscured.'};
  if(id in FOREST_LAYERS)return {
    supportedScopes:regional,maySupport:'Repeated canopy type across extensive woodland.',
    avoidInferring:'An individual tree cannot establish substantial regional forest-class coverage.',
    uncertainty:'Mixed forest is separate. Roadside trees can be planted or atypical.'};
  if(id in COVER_LAYERS)return {
    supportedScopes:regional,
    maySupport:id==='builtUpCover'?'Extensive development across the landscape.':
      id==='cropCover'?'Repeated cultivated fields with consistent boundaries.':
      id==='grassCover'?'Extensive herbaceous cover beyond the verge.':
      id==='treeCover'?'Extensive canopy across the visible landscape.':'Repeated land cover across a broad landscape.',
    avoidInferring:id==='builtUpCover'?'One building cannot establish regional built-up share.':
      'A single field, tree or verge cannot establish regional cover percentage.',
    uncertainty:'Season, land management and camera framing can obscure the surrounding mosaic.'};
  if(id in PLANT_PROXIMITY||EXTRA_IDS.some(x=>x===id&&x!=='soilColour'))return {
    supportedScopes:['object','immediate','landscape'],maySupport:'A recognizable taxon may motivate checking recorded occurrences.',
    avoidInferring:'Records and proximity do not establish abundance. Missing or distant records do not establish absence.',
    uncertainty:'Plantings, incomplete sampling, misidentification and historical records.'};
  if(id==='soilColour'||id in SOIL_LAYERS||id==='redSoil'||id==='yellowSoil')return {
    supportedScopes:['immediate',...regional],maySupport:'Consistent dry exposed soil across multiple undisturbed sites.',
    avoidInferring:'A single patch of road fill or colour alone cannot establish regional mineral composition.',
    uncertainty:'Moisture, lighting, transported material and the difference between observed colour and mineral proxies.'};
  if(feature(id as FeatureId).category==='Climate')return {
    supportedScopes:['regional','climate'],maySupport:'Multiple consistent ecological indicators of a long-term climate hypothesis.',
    avoidInferring:'Dry ground in one image cannot establish annual rainfall or a pronounced dry season. Weather cannot establish climate normals.',
    uncertainty:'Season of capture, irrigation, drought and elevation can confound visual clues.'};
  if(id==='elevation')return {supportedScopes:regional,maySupport:'Regional context with an independent elevation reference.',
    avoidInferring:'Slope or a mountain silhouette alone cannot determine mean elevation.',
    uncertainty:'The camera and skyline can occupy different elevations.'};
  if(id==='coastDistance')return {supportedScopes:regional,maySupport:'Identifiable ocean shoreline in the landscape.',
    avoidInferring:'An unseen coast does not imply a large distance to shore.',
    uncertainty:'Lakes, visibility and generalized coastline geometry.'};
}

export function interpretationWarnings(scene:Scene|null,selected:readonly ClueId[]){
  const warnings=new Set<string>();
  const active=new Set<string>(selected);
  for(const r of relations){
    const hits=r.ids.filter(id=>active.has(id));
    if(hits.length<2)continue;
    if(r.kind==='component'&&!active.has(r.ids[0]))continue;
    if(r.kind==='source contrast'&&!active.has('temperatureRange'))continue;
    const label=r.kind==='component'?'Confirmed overlap':r.kind==='source contrast'?'Source relationship':'Shared inputs';
    warnings.add(label+' · '+hits.join(', ')+' — '+r.rule);
  }
  const temperature=new Map<string,string>();
  for(const h of scene?.hypotheses??[]){
    const id=h.observation.id;
    if(!active.has(id))continue;
    const g=guidance(id);
    for(const ref of h.evidenceIds){
      const visual=scene!.evidence.find(e=>e.id===ref)!;
      if(g&&(!g.supportedScopes.includes(visual.scope)||id in PLANT_PROXIMITY||EXTRA_IDS.some(x=>x===id&&id!=='soilColour')))
        warnings.add(id+' · '+ref+' — '+g.avoidInferring);
      if(['temperature','temperatureRange','coldestMonthTemperature','warmestMonthTemperature'].includes(id)){
        if(temperature.has(ref))warnings.add('Possible dependence · '+temperature.get(ref)+' and '+id+' use the same visual clue '+ref+'.');
        else temperature.set(ref,id);
      }
    }
  }
  return [...warnings];
}
