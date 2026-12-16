import {checkImporter} from '../features/ImportHint';
import {useRef,useState} from 'react';
import {JSON_PRESET_MAX_CHARS} from '../features/JsonPreset';
const example=JSON.stringify({schema:'geoatlas-preset-v1',name:'Example',observations:[{id:'localRelief',min:0,max:150,tolerance:100,weight:1}]},null,2);
export default function JsonPresetImporter({disabled,onLoad}:{disabled:boolean;onLoad:(text:string)=>{name:string;count:number}}){
  const [text,setText]=useState('');
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [reading,setReading]=useState(false);
  const panel=useRef<HTMLDetailsElement>(null);
  const file=useRef<HTMLInputElement>(null);
  function edit(value:string){setText(value);setError('');setMessage('');}
  function load(){
    try{
      const result=onLoad(checkImporter(text,'preset'));
      setError('');setMessage(result.name+' · '+result.count+' clues loaded. Review and Apply.');
      setText('');
      if(panel.current)panel.current.open=false;
    }catch(e){setError(e instanceof Error?e.message:String(e));setMessage('');}
  }
  return <div className="json-preset">
    <details className="landscape-presets" ref={panel}>
      <summary><strong>Import JSON preset</strong></summary>
      <p className="muted">Paste a GeoAtlas preset or open a JSON file. Loading replaces all selected draft clues; the applied map stays unchanged until Apply.</p>
      <textarea aria-label="JSON preset" placeholder={example} value={text} maxLength={JSON_PRESET_MAX_CHARS} rows={7} spellCheck={false} disabled={disabled||reading} onChange={e=>edit(e.target.value)}/>
      <div className="json-preset-actions">
        <button type="button" disabled={disabled||reading} onClick={()=>file.current?.click()}>Open .json</button>
        <button type="button" disabled={disabled||reading} onClick={()=>edit(example)}>Example</button>
        <button type="button" className="primary-button" disabled={disabled||reading||!text.trim()} onClick={load}>Load clues</button>
      </div>
      <input ref={file} type="file" accept=".json,application/json" hidden disabled={disabled||reading} onChange={async e=>{
        const chosen=e.target.files?.[0];e.target.value='';
        if(!chosen)return;
        if(chosen.size>JSON_PRESET_MAX_CHARS){setError('JSON file exceeds 64 KiB');return;}
        edit('');setReading(true);
        try{edit(checkImporter(await chosen.text(), 'preset'));}catch(err){setError(err instanceof Error?err.message:String(err));}
        finally{setReading(false);}
      }}/>
      {error&&<p className="error" role="alert">{error}</p>}
      <details className="clue-advanced"><summary>Format</summary><p className="muted">Use schema geoatlas-preset-v1, a name and observations array. Range clues use id, min, max, tolerance and weight. Soil colour uses id, hex, sigma and weight; recorded plants use id and weight. IDs are case-sensitive. Values use each dataset's native unit, not normalized scores.</p></details>
    </details>
    {message&&<small role="status">{message}</small>}
  </div>;
}
