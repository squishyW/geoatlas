import {checkImporter} from '../features/ImportHint';
import {useState} from 'react';
import {classes,edited,entry,scopes,SCENE_LIMIT,selectScene,type Scene,type Selection,type Hypothesis,type Visual,type ClueId} from '../features/Scene';
import {interpretationWarnings} from '../features/FeatureDictionary';
import {feature,type FeatureId} from '../features/FeatureRegistry';
import {EXTRA_FEATURES,type ExtraId} from '../features/ExtraFeatures';

function label(id:ClueId){
  return Object.hasOwn(EXTRA_FEATURES,id)?EXTRA_FEATURES[id as ExtraId].label:feature(id as FeatureId).label;
}
function VisualNote({item:v}:{item:Visual}){
  return <p><strong>{v.id} · {v.description}</strong><br/>{v.scope} · identification {v.certainty}
    {v.alternatives?.length?<><br/>Alternatives · {v.alternatives.join(' / ')}</>:null}
    {v.notes&&<><br/>{v.notes}</>}</p>;
}
function Reasoning({scene,h}:{scene:Scene;h:Hypothesis}){
  return <div>
    {h.evidenceIds.map(id=><VisualNote key={id} item={scene.evidence.find(e=>e.id===id)!}/>)}
    <p>Regional representativeness · {h.representativeness??'unspecified'}</p>
    {h.relationship&&<p>Interpretation · {h.relationship}</p>}
    {h.reasoning&&<p>Rationale · {h.reasoning}</p>}
    {h.limitations&&<p>Limitations · {h.limitations}</p>}
    <small>Original proposal</small><pre>{JSON.stringify(h.observation)}</pre>
  </div>;
}
export function Warnings({scene,ids}:{scene:Scene|null;ids:ClueId[]}){
  const messages=interpretationWarnings(scene,ids);
  return messages.length?<details className="scene-review"><summary>Interpretation cautions ({messages.length})</summary>
    {messages.map(m=><p key={m}>{m}</p>)}<small>Advisory only. Scores are unchanged.</small>
  </details>:null;
}
export function AppliedReasoning({scene,ids,applied}:{scene:Scene|null;ids:ClueId[];applied:Selection}){
  return <>
    {scene&&<details className="scene-review"><summary>Applied scene · {scene.name}</summary>
      {scene.notes&&<p>{scene.notes}</p>}
      {scene.hypotheses.filter(h=>ids.includes(h.observation.id)).map(h=>
        <details key={h.observation.id}><summary>{label(h.observation.id)} · {h.classification}
          {edited(h,applied)?' · edited':''}</summary><Reasoning scene={scene} h={h}/></details>)}
    </details>}
    <Warnings scene={scene} ids={ids}/>
  </>;
}

const example=JSON.stringify({schema:'geoatlas-scene-v1',name:'Roadside',
  evidence:[{id:'road',description:'Flat road ahead',scope:'immediate',certainty:'high'}],hypotheses:[]},null,2);

function VisualDraft({disabled,compose}:{disabled:boolean;compose:(text:string)=>void}){
  const [name,setName]=useState('');
  const [description,setDescription]=useState('');
  const [scope,setScope]=useState<Visual['scope']>('immediate');
  const [certainty,setCertainty]=useState<Visual['certainty']>('medium');
  return <details className="visual-draft">
    <summary>Start a visual-only scene</summary>
    <label>Name<input value={name} maxLength={120} onChange={e=>setName(e.target.value)}/></label>
    <label>What can you see?<textarea rows={2} value={description} maxLength={1000} onChange={e=>setDescription(e.target.value)}/></label>
    <label>Scope<select value={scope} onChange={e=>setScope(e.target.value as Visual['scope'])}>
      {scopes.map(s=><option key={s}>{s}</option>)}
    </select></label>
    <label>Identification certainty<select value={certainty} onChange={e=>setCertainty(e.target.value as Visual['certainty'])}>
      <option>low</option><option>medium</option><option>high</option>
    </select></label>
    <button type="button" disabled={disabled||!name.trim()||!description.trim()} onClick={()=>compose(JSON.stringify({
      schema:'geoatlas-scene-v1',name,evidence:[{id:'visual1',description,scope,certainty}],hypotheses:[]
    },null,2))}>Fill JSON below</button>
  </details>;
}

interface Props {
  scene:Scene|null;
  appliedScene:Scene|null;
  current:Selection;
  appliedIds:ClueId[];
  selected:ClueId[];
  disabled:boolean;
  load:(source:string)=>void;
  change:(next:Selection)=>void;
}
export default function ScenePanel({scene,appliedScene,current,appliedIds,selected,disabled,load,change}:Props){
  const [text,setText]=useState('');
  const [error,setError]=useState('');
  const [reading,setReading]=useState(false);
  function save(original:Scene){
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(original)],{type:'application/json'}));
    link.download='geoatlas-scene.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  function toggle(h:Hypothesis,enabled:boolean){
    const id=h.observation.id;
    if(Object.hasOwn(current.drafts,id)){
      const f=id as FeatureId;
      change({...current,drafts:{...current.drafts,[f]:{...current.drafts[f],enabled}}});
    }else{
      const f=id as ExtraId;
      change({...current,extraDrafts:{...current.extraDrafts,[f]:{...current.extraDrafts[f],enabled}}});
    }
  }
  return <>
    <details className="scene-review"><summary>Scene reasoning{scene?' · '+scene.name:''}</summary>
      <p>Load a screenshot interpretation or edit the visual-only example. Loading replaces drafts. Apply updates the map.</p>
      <VisualDraft disabled={disabled||reading} compose={v=>{setText(v);setError('');}}/>
      <textarea aria-label="Scene JSON" rows={5} value={text} placeholder="geoatlas-scene-v1" disabled={disabled||reading}
        onChange={e=>{setText(e.target.value);setError('');}}/>
      <input type="file" aria-label="Open scene JSON" accept=".json,application/json" disabled={disabled||reading}
        onChange={async e=>{
          const file=e.target.files?.[0];e.target.value='';
          if(!file)return;
          setError('');setReading(true);setText('');
          try{
            if(file.size>SCENE_LIMIT*4)throw new Error('Scene file too large');
            setText(checkImporter(await file.text(), 'scene'));
          }catch(e){setError(e instanceof Error?e.message:'Cannot read scene');}
          finally{setReading(false);}
        }}/>
      <div className="scene-import-actions">
      <button type="button" disabled={disabled||reading} onClick={()=>{setText(example);setError('');}}>Example</button>
      <button type="button" disabled={disabled||reading||!text.trim()} onClick={()=>{
        try{load(checkImporter(text,'scene'));setText('');setError('');}
        catch(e){setError(e instanceof Error?e.message:'Invalid scene');}
      }}>Load scene drafts</button>
      </div>
      {error&&<p className="error" role="alert">{error}</p>}
      {scene&&<>
        <h3>{scene.name}</h3>{scene.notes&&<p>{scene.notes}</p>}
        <button type="button" onClick={()=>save(scene)}>Export original scene</button>
        <details><summary>Visual evidence ({scene.evidence.length})</summary>
          {scene.evidence.map(v=><VisualNote key={v.id} item={v}/>)}
        </details>
        {scene.hypotheses.length===0?<p>Visual notes only. No scientific targets proposed.</p>:<>
          <p>Choose scene drafts below. Other manually added clues keep their selection. Edit targets in Selected.</p>
          {classes.map((c,i)=><button type="button" disabled={disabled} key={c}
            onClick={()=>change(selectScene(scene,current,c))}>{['Core only','Core + supporting','Include speculative'][i]}</button>)}
          {scene.hypotheses.map(h=>{
            const id=h.observation.id;
            return <div key={id}>
              <label className="check-label"><input type="checkbox" disabled={disabled} checked={entry(current,id).enabled}
                onChange={e=>toggle(h,e.target.checked)}/>{label(id)} · {h.classification}</label>
              <details><summary>{edited(h,current)?'Edited draft':'Original settings'} · review reasoning</summary>
                <Reasoning scene={scene} h={h}/>
              </details>
            </div>;
          })}
        </>}
        <small>Loading an ordinary preset or switching plant variants detaches draft reasoning. Export the original first to retain it.</small>
      </>}
    </details>
    {(scene||appliedScene)&&<p className="muted">Applied · {appliedScene?.name??'ordinary clues'} · {appliedIds.map(label).join(', ')||'none'}
      {scene!==appliedScene?' · reasoning change pending Apply':''}</p>}
    <Warnings scene={scene} ids={selected}/>
  </>;
}
