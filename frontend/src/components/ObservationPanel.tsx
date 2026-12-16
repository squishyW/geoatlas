import ScenePanel from './ScenePanel';
import type {Scene,Selection} from '../features/Scene';
import {useState} from 'react';
import {visibleObservationIds,type ObservationListMode} from '../features/ObservationList';
import ExtraObservationCards from './ExtraObservationCards';
import LandscapePresetPicker from './LandscapePresetPicker';
import JsonPresetImporter from './JsonPresetImporter';
import type {LandscapePreset,LandscapeLoadMode} from '../features/LandscapePresets';
import {EXTRA_FEATURES,type ExtraId,type ExtraSettings,type ExtraSetting} from '../features/ExtraFeatures';
import {FEATURES,feature,findPreset,type FeatureId} from '../features/FeatureRegistry';
import {presetForDraft,selectPreset,type ObservationDraft,type ObservationDrafts,type ObservationSettings} from '../features/ObservationSettings';
import {rangeControl,sliderBounds,moveRangeThumb} from '../features/ObservationControls';
import {PLANT_PROXIMITY,type PlantProximityId} from '../features/PlantProximityFeatures';
import {isPlantProximity,otherPlantQuality,visiblePlantQuality,type PlantQualityPreferences} from '../features/PlantQuality';

interface Props{
  scene:Scene|null;
  appliedScene:Scene|null;
  onSceneLoad:(source:string)=>void;
  onSelection:(next:Selection)=>void;
  available:readonly FeatureId[];
  extraAvailable:readonly ExtraId[];
  extraDrafts:ExtraSettings;
  extraApplied:ExtraSettings;
  onExtraPatch:(id:ExtraId,patch:Partial<ExtraSetting>)=>void;
  drafts:ObservationDrafts;
  settings:ObservationSettings;
  inspected:FeatureId;
  onPatch:(id:FeatureId,patch:Partial<ObservationDraft>)=>void;
  onPlantQuality:(from:PlantProximityId,to:PlantProximityId)=>void;
  onLandscapeLoad:(preset:LandscapePreset,mode:LandscapeLoadMode)=>void;
  onJsonLoad:(text:string)=>{name:string;count:number};
  onInspect:(id:FeatureId,mode:'relief'|'compatibility')=>void;
  onApply:()=>void;
  onClear:()=>void;
  error:string;
  disabled?:boolean;
}

function RangeCard({id,draft,applied,selected,onPatch,onInspect,disabled,plantQuality}:{
  id:FeatureId;draft:ObservationDraft;applied:ObservationSettings[FeatureId];selected:boolean;
  onPatch:(patch:Partial<ObservationDraft>)=>void;
  onInspect:(mode:'relief'|'compatibility')=>void;disabled:boolean;
  plantQuality?:{extended:boolean;canSwitch:boolean;onSwitch:()=>void;otherApplied:boolean};
}){
  const [expanded,setExpanded]=useState(false);
  const f=feature(id),preset=presetForDraft(id,draft);
  const label=isPlantProximity(id)?PLANT_PROXIMITY[id].label:f.label;
  const control=rangeControl(id,draft),[lo,hi]=sliderBounds(id,draft);
  const changed=draft.enabled!==applied.enabled || (draft.enabled &&
    (Number(draft.min)!==applied.observation.min||Number(draft.max)!==applied.observation.max||
    Number(draft.tolerance)!==applied.observation.tolerance||Number(draft.weight)!==applied.weight));
  const open=expanded;
  const pos=(n:number)=>100*(n-control.min)/(control.max-control.min);
  const rangeInputs=<>
      <div className="range-values"><span>Minimum <b>{lo.toLocaleString()} {f.unit}</b></span><span>Maximum <b>{hi.toLocaleString()} {f.unit}</b></span></div>
      <div className="range-preview" aria-hidden="true"><span style={{left:pos(lo)+'%',right:(100-pos(hi))+'%'}}/></div>
      <div className="range-inputs">
        <label>Min<input aria-label={f.label+' minimum'} type="range" min={control.min} max={control.max} step={control.step}
          value={lo} disabled={disabled} onChange={e=>onPatch({...moveRangeThumb(id,draft,'min',Number(e.target.value)),enabled:true})}/></label>
        <label>Max<input aria-label={f.label+' maximum'} type="range" min={control.min} max={control.max} step={control.step}
          value={hi} disabled={disabled} onChange={e=>onPatch({...moveRangeThumb(id,draft,'max',Number(e.target.value)),enabled:true})}/></label>
      </div>
      <div className="range-endpoints"><span>{control.min.toLocaleString()} {f.unit}</span><span>{control.max.toLocaleString()} {f.unit}</span></div>
  </>;
  return <article className={'clue-card'+(draft.enabled?' clue-active':'')}>
    <div className="clue-heading">
      <label className="check-label"><input type="checkbox" checked={draft.enabled} disabled={disabled}
        onChange={e=>{onPatch({enabled:e.target.checked});setExpanded(e.target.checked);}}/><strong>{label}</strong></label>
      <button type="button" className="quiet-button" aria-expanded={open} disabled={disabled}
        onClick={()=>setExpanded(!expanded)}>
        {open?'Collapse':'Edit'}
      </button>
    </div>
    <div className="clue-subtitle">{draft.enabled?(preset?.label??'Custom')+' · '+draft.min+'–'+draft.max+' '+f.unit:'Not selected'}{changed?' · unapplied':''}</div>
    {f.observationHint&&<small className="muted">{plantQuality?'Registered GBIF observations only; low scores do not establish absence.':f.observationHint}</small>}
    {open&&<div className="clue-body">
      <div className="preset-chips" aria-label={f.label+' presets'}>
        {f.presets.map(p=><button type="button" key={p.id} disabled={disabled}
          aria-pressed={preset?.id===p.id} onClick={()=>onPatch({...selectPreset(id,draft,p.id),enabled:true})}>{p.label}</button>)}
      </div>
      {f.observationHint?<details className="clue-advanced"><summary>{f.unit==='km'?'Adjust distance range':'Adjust index range'}</summary>{rangeInputs}</details>:rangeInputs}
      {plantQuality&&<details className="clue-advanced"><summary>Data quality</summary>
        <label className="check-label"><input type="checkbox" checked={!plantQuality.extended} disabled={disabled||!plantQuality.canSwitch} onChange={plantQuality.onSwitch}/>Strict coordinate quality</label>
        <p className="muted">{plantQuality.extended?'Extended: includes otherwise qualifying records with unspecified positional uncertainty.':'Strict: requires known positional uncertainty within the import limit.'}{!plantQuality.canSwitch?' Alternative dataset not available in this library.':''}</p>
        {plantQuality.otherApplied&&<small>Other quality mode is still applied. Apply observations to switch.</small>}
      </details>}
      <details className="clue-advanced"><summary>Exact values & importance</summary>
        <div className="exact-grid">
          {(['min','max','tolerance','weight'] as const).map(key=><label key={key}>{({min:'Minimum',max:'Maximum',tolerance:'Tolerance',weight:'Weight'})[key]}
            <input type="number" step="any" min={key==='tolerance'||key==='weight'?0:undefined} value={draft[key]} disabled={disabled}
              onChange={e=>onPatch({[key]:e.target.value})}/></label>)}
        </div>
        <p className="muted">{f.description} Tolerance controls the falloff outside the range; weight is relative importance.</p>
      </details>
      <div className="clue-inspect">
        <button type="button" disabled={disabled} onClick={()=>onInspect('relief')}>Raw layer</button>
        <button type="button" disabled={disabled} onClick={()=>onInspect('compatibility')}>Single match (draft preview)</button>
      </div>
      {selected&&<small>Selected for map inspection</small>}
      {applied.enabled&&<small>Applied: {findPreset(id,applied.observation)?.label??'Custom'} · weight {applied.weight}</small>}
    </div>}
  </article>;
}

export default function ObservationPanel({scene,appliedScene,onSceneLoad,onSelection,available,extraAvailable,extraDrafts,extraApplied,onExtraPatch,drafts,settings,inspected,onPatch,onLandscapeLoad,onJsonLoad,onPlantQuality,onInspect,onApply,onClear,error,disabled=false}:Props){
  const [category,setCategory]=useState('All');
  const [query,setQuery]=useState('');
  const [listMode,setListMode]=useState<ObservationListMode>('browse');
  const [plantPreferences,setPlantPreferences]=useState<PlantQualityPreferences>({});
  const visiblePlants=visiblePlantQuality(available,drafts,plantPreferences);
  const categories=['All',...new Set([...available.map(id=>feature(id).category),...extraAvailable.map(id=>EXTRA_FEATURES[id].category)])];
  const active=available.filter(id=>drafts[id].enabled);
  const applied=available.filter(id=>settings[id].enabled);
  const activeExtras=extraAvailable.filter(id=>extraDrafts[id].enabled);
  const appliedExtras=extraAvailable.filter(id=>extraApplied[id].enabled);
  const activeCount=active.length+activeExtras.length;
  const effectiveCategory=categories.includes(category)?category:'All';
  const matching=visibleObservationIds(FEATURES.filter(id=>available.includes(id)&&(!isPlantProximity(id)||visiblePlants.includes(id))),listMode,id=>drafts[id].enabled,id=>(effectiveCategory==='All'||feature(id).category===effectiveCategory)&&
    (feature(id).label+' '+feature(id).category+' '+(feature(id).subcategory??'')).toLowerCase().includes(query.trim().toLowerCase()));
  const matchingExtras=visibleObservationIds(extraAvailable,listMode,id=>extraDrafts[id].enabled,id=>(effectiveCategory==='All'||EXTRA_FEATURES[id].category===effectiveCategory)&&
    (EXTRA_FEATURES[id].label+' '+EXTRA_FEATURES[id].category+(id==='soilColour'?' soil colour color':' individual trees plants')).toLowerCase().includes(query.trim().toLowerCase()));
  const dirty=extraAvailable.some(id=>extraDrafts[id].enabled!==extraApplied[id].enabled||extraDrafts[id].enabled&&(extraDrafts[id].weight!==extraApplied[id].weight||id==='soilColour'&&(extraDrafts[id].hex!==extraApplied[id].hex||extraDrafts[id].sigma!==extraApplied[id].sigma)))||available.some(id=>drafts[id].enabled!==settings[id].enabled||
    drafts[id].enabled&&(['min','max','tolerance'] as const).some(k=>Number(drafts[id][k])!==settings[id].observation[k])||
    drafts[id].enabled&&Number(drafts[id].weight)!==settings[id].weight);
  return <section className="observation-panel">
    <div className="observation-title"><h2>Landscape observations</h2><small>{activeCount} selected</small></div>
    <p className="muted">Choose only what you can infer from the scene. Unselected clues do not influence the heatmap.</p>
    <div className="observation-actions">
      <button type="button" className="primary-button" disabled={disabled} onClick={onApply}>Apply {activeCount} observation{activeCount===1?'':'s'}</button>
      <button type="button" disabled={disabled} onClick={()=>{onClear();setListMode('browse');setCategory('All');setQuery('');}}>Clear</button>
      <small role="status">{dirty?'Changes waiting to be applied':(applied.length+appliedExtras.length)+' applied'}</small>
      {error&&<p className="error" role="alert">{error}</p>}
    </div>
    {activeCount>0&&<div className="selected-clues">{active.map(id=><button type="button" key={id} disabled={disabled}
      onClick={()=>onPatch(id,{enabled:false})} aria-label={'Remove '+feature(id).label}>{(isPlantProximity(id)?PLANT_PROXIMITY[id].label:feature(id).label)} ×</button>)}{activeExtras.map(id=><button type="button" key={id} disabled={disabled} onClick={()=>onExtraPatch(id,{enabled:false})} aria-label={'Remove '+EXTRA_FEATURES[id].label}>{EXTRA_FEATURES[id].label} ×</button>)}</div>}
    <LandscapePresetPicker available={available} drafts={drafts} activeCount={activeCount} disabled={disabled} onLoad={(preset,mode)=>{onLandscapeLoad(preset,mode);setCategory('All');setQuery('');setListMode('selected');}}/>
    <JsonPresetImporter disabled={disabled} onLoad={text=>{const loaded=onJsonLoad(text);setCategory('All');setQuery('');setListMode('selected');return loaded;}}/>
    <ScenePanel scene={scene} appliedScene={appliedScene} current={{drafts,extraDrafts}} disabled={disabled}
      appliedIds={[...applied,...appliedExtras]} selected={[...active,...activeExtras]}
      load={text=>{onSceneLoad(text);setListMode('selected');setCategory('All');setQuery('');}}
      change={next=>{onSelection(next);setListMode('selected');}}/>
    <div className="view-switch observation-list-switch" role="group" aria-label="Observation list">
      <button type="button" aria-pressed={listMode==='browse'} onClick={()=>setListMode('browse')}>Browse clues</button>
      <button type="button" aria-pressed={listMode==='selected'} onClick={()=>setListMode('selected')}>Selected ({activeCount})</button>
    </div>
    {listMode==='browse'&&<><div className="category-tabs" role="group" aria-label="Filter observations">
      {categories.map(c=><button key={c} type="button" aria-pressed={effectiveCategory===c} onClick={()=>setCategory(c)}>{c}</button>)}
    </div>
    <input aria-label="Find a parameter" placeholder="Find a parameter…" value={query} onChange={e=>setQuery(e.target.value)}/></>}

    {(active.some(id=>Object.hasOwn(PLANT_PROXIMITY,id))||applied.some(id=>Object.hasOwn(PLANT_PROXIMITY,id))||activeExtras.some(id=>id!=='soilColour')||appliedExtras.some(id=>id!=='soilColour'))&&<p className="muted"><strong>Plant data warning:</strong> Registered GBIF observations only. Sparse reporting, filtered records and plantations can distort the map. A low score or no record does not establish absence.</p>}
    {!matching.length&&!matchingExtras.length&&<p className="muted">{listMode==='selected'?'No selected clues. Browse clues or load a landscape preset to start.':'No matching available parameters.'}</p>}
    {matching.filter(id=>!feature(id).subcategory).map(id=><RangeCard key={id} id={id} draft={drafts[id]} applied={settings[id]} selected={id===inspected}
      disabled={disabled} onPatch={patch=>onPatch(id,patch)} onInspect={mode=>onInspect(id,mode)}/>)}
    {[...new Set(matching.flatMap(id=>feature(id).subcategory?[feature(id).subcategory!]:[]))].map(group=>{
      const ids=matching.filter(id=>feature(id).subcategory===group);
      return <details key={group} className="clue-subcategory" open={listMode==='selected'||query.trim()!==''?true:undefined}>
        <summary>{group} <small>{ids.filter(id=>drafts[id].enabled).length} selected / {ids.length}</small></summary>
        {group==='Plant proximity'&&<p className="muted"><strong>Registered observations only.</strong> Distance to reported GBIF records, not actual distribution or abundance. Coverage is uneven. Extended data are preferred when available; strict quality is in each clue’s advanced settings.</p>}
        {ids.map(id=><RangeCard key={isPlantProximity(id)?PLANT_PROXIMITY[id].taxon:id} id={id} draft={drafts[id]} applied={settings[id]} selected={id===inspected}
          plantQuality={isPlantProximity(id)?{extended:PLANT_PROXIMITY[id].extended,canSwitch:available.includes(otherPlantQuality(id)),
            otherApplied:settings[otherPlantQuality(id)].enabled,onSwitch:()=>{
              const other=otherPlantQuality(id);
              setPlantPreferences(old=>({...old,[PLANT_PROXIMITY[id].taxon]:PLANT_PROXIMITY[other].extended}));
              onPlantQuality(id,other);
            }}:undefined}
          disabled={disabled} onPatch={patch=>onPatch(id,patch)} onInspect={mode=>onInspect(id,mode)}/>)} 
      </details>;
    })}
    <ExtraObservationCards ids={matchingExtras} drafts={extraDrafts} applied={extraApplied} onPatch={onExtraPatch} disabled={disabled} searching={listMode==='selected'||query.trim()!==''}/>
    <p className="muted">Compatibility is a weighted match score, not a probability. Intersection mode penalizes weak matches. Avoid double-weighting closely related clues (e.g. needleleaf and evergreen needleleaf, or soil pigment indices and their source minerals).</p>
  </section>;
}
