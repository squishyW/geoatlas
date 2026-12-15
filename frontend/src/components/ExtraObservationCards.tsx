import {EXTRA_FEATURES,SOIL_SWATCHES,type ExtraId,type ExtraSettings,type ExtraSetting} from '../features/ExtraFeatures';

export default function ExtraObservationCards({ids,drafts,applied,onPatch,disabled,searching=false}:{
  ids:readonly ExtraId[];drafts:ExtraSettings;applied:ExtraSettings;
  onPatch:(id:ExtraId,patch:Partial<ExtraSetting>)=>void;disabled:boolean;searching?:boolean;
}){
  const soil=ids.includes('soilColour'),plants=ids.filter(id=>id!=='soilColour');
  const toggle=(id:ExtraId,enabled:boolean)=>onPatch(id,{enabled});
  return <>
    {soil&&<article className={'clue-card'+(drafts.soilColour.enabled?' clue-active':'')}>
      <label className="check-label"><input type="checkbox" checked={drafts.soilColour.enabled} disabled={disabled}
        onChange={e=>toggle('soilColour',e.target.checked)}/><strong>Soil colour</strong></label>
      <p className="muted">Representative dry soil colour, not the colour of the entire landscape.</p>
      <div className="soil-swatches">{SOIL_SWATCHES.map(s=><button type="button" key={s.hex} disabled={disabled}
        aria-pressed={drafts.soilColour.hex===s.hex} onClick={()=>onPatch('soilColour',{hex:s.hex,enabled:true})}>
        <span style={{background:s.hex}}/>{s.label}</button>)}</div>
      <label className="soil-custom">Custom colour<input type="color" value={drafts.soilColour.hex} disabled={disabled}
        onChange={e=>onPatch('soilColour',{hex:e.target.value,enabled:true})}/></label>
      <label>Colour uncertainty (ΔE): {drafts.soilColour.sigma}
        <input type="range" min="5" max="60" step="1" value={drafts.soilColour.sigma} disabled={disabled}
          onChange={e=>onPatch('soilColour',{sigma:Number(e.target.value)})}/></label>
      <details className="clue-advanced"><summary>Importance & model</summary>
        <label>Weight<input type="number" min="0.1" step="0.1" value={Number.isFinite(drafts.soilColour.weight)?drafts.soilColour.weight:''} disabled={disabled}
          onChange={e=>onPatch('soilColour',{weight:e.target.valueAsNumber})}/></label>
        <p className="muted">CIELAB colour distance with a Gaussian falloff. Lighting, wetness and road cuts can differ from mapped dry topsoil.</p>
      </details>
      <small>{applied.soilColour.enabled?'Applied · '+applied.soilColour.hex:'Not applied'}</small>
    </article>}
    {plants.length>0&&<details className="clue-subcategory" open={searching?true:undefined}>
      <summary>Recorded plant occurrences (advanced) <small>{plants.filter(id=>drafts[id].enabled).length} selected / {plants.length}</small></summary>
      <p className="muted">Registered GBIF observations only, not a distribution or abundance map. Unrecorded cells are unknown, not absence; coverage is uneven. Records can include cultivated plants. Use the Plant proximity group for a smoother distance-based clue; do not select both for the same taxon.</p>
      {plants.map(id=><article key={id} className={'clue-card'+(drafts[id].enabled?' clue-active':'')}>
        <label className="check-label"><input type="checkbox" checked={drafts[id].enabled} disabled={disabled}
          onChange={e=>toggle(id,e.target.checked)}/><strong>{EXTRA_FEATURES[id].label}</strong></label>
        <small>{applied[id].enabled?'Applied':'Not applied'}</small>
        {drafts[id].enabled&&<label>Relative importance<input type="number" min="0.1" step="0.1" value={Number.isFinite(drafts[id].weight)?drafts[id].weight:''} disabled={disabled}
          onChange={e=>onPatch(id,{weight:e.target.valueAsNumber})}/></label>}
      </article>)}
    </details>}
  </>;
}
