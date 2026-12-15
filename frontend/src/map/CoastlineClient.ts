type Reply={id:number;data?:ArrayBuffer;label?:string;warning?:string;error?:string};
type Request={type:'init';file:File|null;bundledUrl:string}|{type:'tile';z:number;x:number;y:number};
type Pending={resolve:(value:Reply)=>void;reject:(reason:unknown)=>void;cleanup:()=>void};
export class CoastlineClient{
  private worker:Worker;
  private pending=new Map<number,Pending>();
  private sequence=0;
  private disposed=false;
  label='';
  warning='';
  constructor(){
    this.worker=new Worker(new URL('./coastline.worker.ts',import.meta.url),{type:'module'});
    this.worker.onmessage=(event:MessageEvent<Reply>)=>{
      const reply=event.data,p=this.pending.get(reply.id);
      if(!p)return;
      this.pending.delete(reply.id);p.cleanup();
      if(reply.error)p.reject(new Error(reply.error));else p.resolve(reply);
    };
    this.worker.onerror=()=>this.dispose(new Error('Coastline worker failed'));
    this.worker.onmessageerror=()=>this.dispose(new Error('Coastline worker message failed'));
  }
  private request(message:Request,signal:AbortSignal):Promise<Reply>{
    signal.throwIfAborted();
    if(this.disposed)return Promise.reject(new Error('Coastline worker disconnected'));
    return new Promise((resolve,reject)=>{
      const id=++this.sequence;
      const abort=()=>{this.pending.delete(id);cleanup();reject(signal.reason??new DOMException('Aborted','AbortError'));};
      const cleanup=()=>signal.removeEventListener('abort',abort);
      this.pending.set(id,{resolve,reject,cleanup});
      signal.addEventListener('abort',abort,{once:true});
      try{this.worker.postMessage({...message,id});}
      catch(error){this.pending.delete(id);cleanup();reject(error);}
    });
  }
  async open(file:File|null,bundledUrl:string,signal:AbortSignal){
    const reply=await this.request({type:'init',file,bundledUrl},signal);
    if(!reply.label)throw new Error('Invalid coastline worker reply');
    this.label=reply.label;this.warning=reply.warning??'';
  }
  async tile(z:number,x:number,y:number,signal:AbortSignal){
    const reply=await this.request({type:'tile',z,x,y},signal);
    if(!reply.data||reply.data.byteLength!==256*256)throw new Error('Invalid coastline tile reply');
    return new Uint8Array(reply.data);
  }
  dispose(reason:unknown=new Error('Coastline worker disconnected')){
    if(this.disposed)return;
    this.disposed=true;this.worker.terminate();
    for(const p of this.pending.values()){p.cleanup();p.reject(reason);}
    this.pending.clear();
  }
}
