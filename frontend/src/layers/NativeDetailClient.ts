import { encodePixels } from './ReliefTiles.ts';
import { NATIVE_FILES, type NativeKey, type NativeTileJob } from './NativeTileModel.ts';

interface Reply { id:number; keys?:NativeKey[]; warnings?:string[]; pixels?:ArrayBuffer; error?:string }
interface Work {
  id:number; job:NativeTileJob; signal:AbortSignal;
  resolve:(pixels:ArrayBuffer)=>void; reject:(reason:unknown)=>void;
  cleanup:()=>void;
}
interface Slot { worker:Worker; active:Work|null }
const abortError=()=>new DOMException('Tile request cancelled','AbortError');

export class NativeDetailClient {
  readonly keys:ReadonlySet<NativeKey>;
  readonly warnings:readonly string[];
  private slots:Slot[];
  private queue:Work[]=[];
  private sequence=0;
  private disposed=false;

  private constructor(workers:Worker[],keys:NativeKey[],warnings:string[]){
    this.keys=new Set(keys);
    this.warnings=warnings;
    this.slots=workers.map(worker=>({worker,active:null}));
    for(const slot of this.slots){
      slot.worker.onmessage=(event:MessageEvent<Reply>)=>{
        const reply=event.data, work=slot.active;
        if(!work||reply.id!==work.id)return;
        slot.active=null;
        work.cleanup();
        if(work.signal.aborted)work.reject(abortError());
        else if(reply.error||!reply.pixels)work.reject(new Error(reply.error??'Missing detail tile'));
        else work.resolve(reply.pixels);
        this.pump();
      };
      slot.worker.onerror=()=>this.dispose(new Error('Native detail worker failed; reimport detail files'));
      slot.worker.onmessageerror=()=>this.dispose(new Error('Native detail worker message failed'));
    }
  }

  static async open(files:File[]):Promise<NativeDetailClient>{
    if(!files.length||files.length>Object.keys(NATIVE_FILES).length)throw new Error('Select prepared detail GeoTIFF files');
    const names=new Set(files.map(f=>f.name));
    if(names.size!==files.length||files.some(f=>!Object.values(NATIVE_FILES).some(name=>name===f.name)))throw new Error('Unexpected or duplicate detail file');
    const workers:Worker[]=[];
    try{
      for(let i=0;i<2;i++)workers.push(new Worker(new URL('./nativeDetail.worker.ts',import.meta.url),{type:'module'}));
      const lists=await Promise.all(workers.map(worker=>new Promise<{keys:NativeKey[];warnings:string[]}>((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(new Error('Detail metadata read timed out')),30000);
        const done=(error?:unknown,keys?:NativeKey[],warnings:string[]=[])=>{
          clearTimeout(timeout);
          if(error)reject(error);else resolve({keys:keys!,warnings});
        };
        worker.onmessage=(e:MessageEvent<Reply>)=>{
          if(e.data.id!==0)return;
          if(e.data.error||!e.data.keys)done(new Error(e.data.error??'Invalid detail catalogue'));
          else done(undefined,e.data.keys,e.data.warnings??[]);
        };
        worker.onerror=()=>done(new Error('Could not initialize GeoTIFF worker'));
        worker.onmessageerror=()=>done(new Error('Could not read detail metadata'));
        worker.postMessage({type:'init',id:0,files});
      })));
      const keys=lists[0].keys.filter(key=>lists.every(list=>list.keys.includes(key)));
      const warnings=[...new Set(lists.flatMap(list=>list.warnings))];
      for(const key of new Set(lists.flatMap(list=>list.keys)))if(!keys.includes(key))warnings.push('Inconsistent worker metadata for '+key+'; using overview.');
      if(!keys.length)throw new Error(warnings.join(' · ')||'No usable native detail sources');
      return new NativeDetailClient(workers,keys,warnings);
    }catch(error){workers.forEach(w=>w.terminate());throw error;}
  }

  private pump(){
    if(this.disposed)return;
    for(const slot of this.slots){
      if(slot.active)continue;
      let work:Work|undefined;
      while((work=this.queue.shift())&&work.signal.aborted){work.cleanup();work.reject(abortError());}
      if(!work)return;
      slot.active=work;
      const transfer:Transferable[]=[work.job.eligibility.buffer as ArrayBuffer,...work.job.fields.map(f=>f.coarse.buffer as ArrayBuffer),...(work.job.extraScores??[]).map(f=>f.values.buffer as ArrayBuffer)];
      try{slot.worker.postMessage({type:'tile',id:work.id,job:work.job},transfer);}
      catch(error){slot.active=null;work.cleanup();work.reject(error);this.pump();}
    }
  }

  async render(job:NativeTileJob,signal:AbortSignal):Promise<ArrayBuffer>{
    if(this.disposed)throw new Error('Detail files disconnected; reimport them');
    signal.throwIfAborted();
    const pixels=await new Promise<ArrayBuffer>((resolve,reject)=>{
      const id=++this.sequence;
      const cancel=()=>{
        const index=this.queue.findIndex(w=>w.id===id);
        if(index!==-1){const [w]=this.queue.splice(index,1);w.cleanup();reject(abortError());}
        else {
          const slot=this.slots.find(s=>s.active?.id===id);
          if(slot)slot.worker.postMessage({type:'cancel',id});
          reject(abortError());
        }
      };
      signal.addEventListener('abort',cancel,{once:true});
      const work:Work={id,job,signal,resolve,reject,cleanup:()=>signal.removeEventListener('abort',cancel)};
      this.queue.push(work);
      this.pump();
    });
    signal.throwIfAborted();
    return encodePixels(new Uint8ClampedArray(pixels));
  }

  dispose(reason:unknown=new Error('Detail files disconnected')){
    if(this.disposed)return;
    this.disposed=true;
    for(const work of this.queue){work.cleanup();work.reject(reason);}
    this.queue=[];
    for(const slot of this.slots){
      if(slot.active){slot.active.cleanup();slot.active.reject(reason);slot.active=null;}
      slot.worker.terminate();
    }
  }
}
