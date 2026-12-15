import { openNativeRaster,readNativeTile,type NativeRaster } from './NativeRaster.ts';
import { NATIVE_FILES,renderNativePixels,type NativeKey,type NativeTileJob } from './NativeTileModel.ts';

type Input = {type:'init';id:number;files:File[]} | {type:'tile';id:number;job:NativeTileJob} | {type:'cancel';id:number};
const scope=self as unknown as {onmessage:((event:MessageEvent<Input>)=>void)|null;postMessage(message:unknown,transfer?:Transferable[]):void};
const sources=new Map<NativeKey,NativeRaster>();
const cache=new Map<string,Float32Array>();
const running=new Map<number,AbortController>();
async function getTile(key:NativeKey,job:NativeTileJob,signal:AbortSignal){
  const smooth=Boolean(job.smooth)&&key!=='land';
  const token=key+'/'+job.z+'/'+job.x+'/'+job.y+'/'+(smooth?'smooth':'nearest');
  const cached=cache.get(token);
  if(cached){cache.delete(token);cache.set(token,cached);return cached;}
  const source=sources.get(key);
  if(!source)throw new Error('Detail source not loaded: '+key);
  const values=await readNativeTile(source,job.z,job.x,job.y,signal,smooth);
  signal.throwIfAborted();
  cache.set(token,values);
  if(cache.size>64)cache.delete(cache.keys().next().value!);
  return values;
}
scope.onmessage=event=>{
  const m=event.data;
  if(m.type==='cancel'){running.get(m.id)?.abort();return;}
  const controller=new AbortController();
  running.set(m.id,controller);
  void (async()=>{
    try{
      if(m.type==='init'){
        const warnings:string[]=[];
        for(const file of m.files){
          const key=(Object.keys(NATIVE_FILES) as NativeKey[]).find(k=>NATIVE_FILES[k]===file.name);
          if(!key||sources.has(key))throw new Error('Unknown or duplicate detail file: '+file.name);
          try{sources.set(key,await openNativeRaster(key,file));}
          catch(error){warnings.push(file.name+': '+(error instanceof Error?error.message:String(error)));}
        }
        scope.postMessage({id:m.id,keys:[...sources.keys()],warnings});
      }else{
        const data=new Map<NativeKey,Float32Array>();
        const keys=new Set<NativeKey>();
        for(const f of m.job.fields)if(f.native)keys.add(f.native);
        if(m.job.maskLand)keys.add('land');
        for(const key of keys)data.set(key,await getTile(key,m.job,controller.signal));
        controller.signal.throwIfAborted();
        const pixels=renderNativePixels(m.job,data);
        scope.postMessage({id:m.id,pixels:pixels.buffer},[pixels.buffer]);
      }
    }catch(error){scope.postMessage({id:m.id,error:error instanceof Error?error.message:String(error)});}
    finally{running.delete(m.id);}
  })();
};
