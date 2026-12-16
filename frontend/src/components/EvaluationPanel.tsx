import {useState} from 'react';
import {SESSION_LIMIT,type Metadata} from '../features/EvaluationSession';

interface Props{
  disabled:boolean;
  encode:(meta:Metadata)=>string;
  replay:(text:string,done:(meta:Metadata)=>void)=>void;
}
export default function EvaluationPanel({disabled,encode,replay}:Props){
  const [name,setName]=useState('');
  const [notes,setNotes]=useState('');
  const [lat,setLat]=useState('');
  const [lon,setLon]=useState('');
  const [text,setText]=useState('');
  const [reading,setReading]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  function attempt(action:()=>void){
    setError('');setMessage('');
    try{action();}catch(e){setError(e instanceof Error?e.message:'Invalid session');}
  }
  function save(){
    if(!name.trim())throw new Error('Enter a session name');
    if(Boolean(lat.trim())!==Boolean(lon.trim()))throw new Error('Enter both coordinates or leave both empty');
    const truth=lat.trim()?{lat:Number(lat),lon:Number(lon)}:null;
    const json=encode({name,notes,truth});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    link.download='geoatlas-session.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  function restored(meta:Metadata){
    setName(meta.name);setNotes(meta.notes);
    setLat(meta.truth?.lat.toString()??'');setLon(meta.truth?.lon.toString()??'');
    setMessage('Applied session '+meta.name);
  }
  return <details className="advanced-settings"><summary>Evaluation session</summary>
    <p>Save applied clues with the current catalogue and map policy. Use the evaluation lock for repeatable analytical views.</p>
    <fieldset disabled={disabled||reading}>
      <label>Name<input value={name} maxLength={120} onChange={e=>setName(e.target.value)}/></label>
      <label>Notes (optional)<textarea value={notes} maxLength={4096} onChange={e=>setNotes(e.target.value)}/></label>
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
    {message&&<p role="status">{message}</p>}
    {error&&<p className="error" role="alert">{error}</p>}
  </details>;
}
