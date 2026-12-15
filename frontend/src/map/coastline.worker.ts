import { CoastlineMask,MAX_COAST_BYTES } from './CoastlineMask.ts';

type Input={type:'init';id:number;file:File|null;bundledUrl:string}|{type:'tile';id:number;z:number;x:number;y:number};
const scope=self as unknown as {onmessage:((event:MessageEvent<Input>)=>void)|null;postMessage(message:unknown,transfer?:Transferable[]):void};
let mask:CoastlineMask|null=null;

async function read(blob:Blob){
  if(blob.size===0||blob.size>MAX_COAST_BYTES)throw new Error('Invalid coastline file size');
  return new CoastlineMask(JSON.parse(await blob.text()));
}
scope.onmessage=event=>{
  const m=event.data;
  void (async()=>{
    try{
      if(m.type==='init'){
        let warning='',label='Natural Earth 1:110m (bundled)';
        if(m.file){
          try{mask=await read(m.file);label='Natural Earth 1:10m (local)';}
          catch(error){warning='Detailed coastline rejected; using bundled outline: '+(error instanceof Error?error.message:String(error));}
        }
        if(!mask){
          const response=await fetch(m.bundledUrl);
          if(!response.ok)throw new Error('Bundled coastline HTTP '+response.status);
          mask=await read(await response.blob());
        }
        scope.postMessage({id:m.id,label,warning});
      }else{
        if(!mask)throw new Error('Coastline is not initialized');
        // Copy before transferring so the worker retains its bounded tile cache.
        const data=mask.tile(m.z,m.x,m.y).slice();
        scope.postMessage({id:m.id,data:data.buffer},[data.buffer]);
      }
    }catch(error){scope.postMessage({id:m.id,error:error instanceof Error?error.message:String(error)});}
  })();
};
