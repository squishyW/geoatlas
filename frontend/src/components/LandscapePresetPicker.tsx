import {useState,useRef} from 'react';
import {feature,type FeatureId} from '../features/FeatureRegistry';
import {LANDSCAPE_PRESETS,missingLandscapeClues,type LandscapePreset,type LandscapeLoadMode} from '../features/LandscapePresets';
import type {ObservationDrafts} from '../features/ObservationSettings';

export default function LandscapePresetPicker({available,drafts,activeCount,disabled,onLoad}:{
  available:readonly FeatureId[];drafts:ObservationDrafts;activeCount:number;disabled:boolean;
  onLoad:(preset:LandscapePreset,mode:LandscapeLoadMode)=>void;
}){
  const panel=useRef<HTMLDetailsElement>(null);
  const [selected,setSelected]=useState('');
  const [mode,setMode]=useState<LandscapeLoadMode>('replace');
  const preset=LANDSCAPE_PRESETS.find(p=>p.id===selected);
  const missing=preset?missingLandscapeClues(preset,available):[];
  const overlapping=preset?.clues.filter(c=>drafts[c.id].enabled)??[];
  const categories=[...new Set(LANDSCAPE_PRESETS.map(p=>p.category))];
  return <details className="landscape-presets" ref={panel}>
    <summary><strong>Landscape presets</strong> <small>{LANDSCAPE_PRESETS.filter(p=>!missingLandscapeClues(p,available).length).length} available</small></summary>
    <p className="muted">Start with a landscape, then edit its individual clues. These are exploratory combinations, not formal landscape classifications.</p>
    <label className="landscape-select">Choose landscape
      <select value={selected} disabled={disabled} onChange={e=>setSelected(e.target.value)}>
        <option value="">Select a preset…</option>
        {categories.map(category=><optgroup key={category} label={category}>
          {LANDSCAPE_PRESETS.filter(p=>p.category===category).map(p=><option key={p.id} value={p.id}>{p.label}{missingLandscapeClues(p,available).length?' (missing datasets)':''}</option>)}
        </optgroup>)}
      </select>
    </label>
    {preset&&<>
      <p>{preset.description}</p>
      <div className="landscape-preview">
        {preset.clues.map(c=><div key={c.id}>
          <strong>{feature(c.id).label}</strong>
          <small>{c.observation.min}–{c.observation.max} {feature(c.id).unit==='1'?'':feature(c.id).unit} · tolerance {c.observation.tolerance} · weight {c.weight}{missing.includes(c.id)?' · unavailable':mode==='merge'&&drafts[c.id].enabled?' · keep current':''}</small>
        </div>)}
      </div>
      {missing.length>0&&<p className="muted" role="status">Missing: {missing.map(id=>feature(id).label).join(', ')}. Open a library containing all required layers.</p>}
      <label className="landscape-select">Load mode
        <select value={mode} disabled={disabled} onChange={e=>setMode(e.target.value==='merge'?'merge':'replace')}>
          <option value="replace">Replace selected observations</option>
          <option value="merge">Add missing observations, keep existing</option>
        </select>
      </label>
      <p className="muted">{mode==='replace'?`Replaces ${activeCount} selected draft observation(s), including extra clues. The applied map stays unchanged until Apply.`:
        `Keeps existing clues and their settings, including ${overlapping.length} overlapping preset clue(s). Review correlated parameters before applying.`}</p>
      <button type="button" className="primary-button" disabled={disabled||missing.length>0} onClick={()=>{onLoad(preset,mode);if(panel.current)panel.current.open=false;}}>Load {preset.clues.length} preset clues</button>
    </>}
  </details>;
}
