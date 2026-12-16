import AreaResults from './AreaResults';
import type {AnalyticalInput} from '../engine/Analytical';
import {EvaluationRun,report} from '../engine/EvaluationRun';
import {useLayoutEffect,useState} from 'react';
import {SESSION_LIMIT,type Metadata} from '../features/EvaluationSession';

interface Props{
  disabled:boolean;
  input:AnalyticalInput;
  dictionary:()=>unknown;
  policyKey:string;
  encode:(meta:Metadata)=>string;
  replay:(text:string,done:(meta:Metadata)=>void)=>void;
}
function download(json:string,file:string){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  link.download=file;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
export default function EvaluationPanel({disabled,encode,replay,input,policyKey,dictionary}:Props){
  const [name,setName]=useState('');
  const [notes,setNotes]=useState('');
  const [lat,setLat]=useState('');
  const [lon,setLon]=useState('');
  const [text,setText]=useState('');
  const [reading,setReading]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [runner]=useState(()=>new EvaluationRun());
  const [progress,setProgress]=useState<number|null>(null);
  const [sensitivity,setSensitivity]=useState(false);
  const [result,setResult]=useState<Awaited<ReturnType<typeof report>>|null>(null);
  useLayoutEffect(()=>{
    setResult(null);setProgress(null);
    return ()=>runner.cancel();
  },[runner,input,policyKey,name,notes,lat,lon,sensitivity]);
  function attempt(action:()=>void){
    setError('');setMessage('');
    try{action();}catch(e){setError(e instanceof Error?e.message:'Invalid session');}
  }
  function snapshot(){
    if(Boolean(lat.trim())!==Boolean(lon.trim()))throw new Error('Enter both coordinates or leave both empty');
    const truth=lat.trim()?{lat:Number(lat),lon:Number(lon)}:null;
    return encode({name:name.trim()||'Evaluation',notes,truth});
  }
  function save(){
    if(!name.trim())throw new Error('Enter a session name');
    download(snapshot(),'geoatlas-session.json');
  }
  function run(both:boolean){
    const session=snapshot();
    setResult(null);setProgress(0);
    void runner.start(signal=>report(input,session,both,{signal,sensitivity,progress:f=>{if(!signal.aborted)setProgress(f);}}),
      value=>{setResult(value);setProgress(null);},
      e=>{setError(e instanceof Error?e.message:'Evaluation failed');setProgress(null);});
  }
  function restored(meta:Metadata){
    setName(meta.name);setNotes(meta.notes);
    setLat(meta.truth?.lat.toString()??'');setLon(meta.truth?.lon.toString()??'');
    setMessage('Applied session '+meta.name);
  }
  return <details className="advanced-settings"><summary>Evaluation session</summary>
    <p>Save applied clues with the current catalogue and map policy. Use the evaluation lock for repeatable analytical views.</p>
    <button type="button" disabled={disabled} onClick={()=>download(JSON.stringify(dictionary(),null,2),'geoatlas-features.json')}>Export feature dictionary</button>
    <fieldset disabled={disabled||reading}>
      <label>Name<input value={name} maxLength={120} onChange={e=>setName(e.target.value)}/></label>
      <label>Evaluation notes and post-reveal revisions (optional)<textarea value={notes} maxLength={4096} onChange={e=>setNotes(e.target.value)}/></label>
      <label>Ground truth latitude (optional)<input value={lat} onChange={e=>setLat(e.target.value)}/></label>
      <label>Longitude<input value={lon} onChange={e=>setLon(e.target.value)}/></label>
      <button type="button" onClick={()=>attempt(save)}>Export applied session</button>
      <label>Open session JSON<input type="file" accept=".json,application/json" onChange={async e=>{
        const file=e.target.files?.[0];e.target.value='';
        if(!file)return;
        setReading(true);setText('');setMessage('');setError('');
        try{
          if(file.size>SESSION_LIMIT*4)throw new Error('Session too large');
          setText(await file.text());
        }catch(e){setError(e instanceof Error?e.message:'Cannot read session');}
        finally{setReading(false);}
      }}/></label>
      <button type="button" disabled={!text} onClick={()=>attempt(()=>replay(text,restored))}>Replay and replace drafts</button>
    </fieldset>
    <details className="area-analysis"><summary>Quantitative evaluation</summary>
      <p>Discrete analytical cells only. Area is geographic extent, not gameplay probability. Coverage filtering does not affect ranking.</p>
      <label className="check-label"><input type="checkbox" checked={sensitivity} onChange={e=>setSensitivity(e.target.checked)}/> Include global sensitivity (slower)</label>
      <button type="button" disabled={disabled||reading||progress!==null} onClick={()=>attempt(()=>run(false))}>Run evaluation</button>
      <button type="button" disabled={disabled||reading||progress!==null} onClick={()=>attempt(()=>run(true))}>Compare strategies</button>
      {progress!==null&&<div role="status"><progress value={progress} max={1}/> {Math.floor(progress*100)}%
        <button type="button" onClick={()=>{runner.cancel();setProgress(null);setMessage('Cancelled');}}>Cancel</button></div>}
      {result&&<>
        <button type="button" onClick={()=>download(JSON.stringify(result,null,2),'geoatlas-report.json')}>Export report</button>
        {result.results.map(r=><AreaResults key={r.mode} result={r}/>)}
      </>}
    </details>
    {message&&<p role="status">{message}</p>}
    {error&&<p className="error" role="alert">{error}</p>}
  </details>;
}
