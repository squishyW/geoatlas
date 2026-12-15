// Cache only successfully rendered, immutable PNG payloads, scoped to one
// scientific overlay revision. A returned buffer may be transferred by the
// map renderer, so the cache must own its own bytes.
export const TILE_CACHE_MAX_BYTES=48*1024*1024;
export const TILE_CACHE_MAX_ENTRIES=512;

export class RenderedTileCache {
  private entries=new Map<string,ArrayBuffer>();
  private used=0;
  private hits=0;
  private misses=0;
  private readonly maxBytes:number;
  private readonly maxEntries:number;
  constructor(maxBytes=TILE_CACHE_MAX_BYTES,maxEntries=TILE_CACHE_MAX_ENTRIES){
    if(!Number.isSafeInteger(maxBytes)||maxBytes<0||!Number.isSafeInteger(maxEntries)||maxEntries<0)
      throw new RangeError('Invalid tile cache limits');
    this.maxBytes=maxBytes;this.maxEntries=maxEntries;
  }
  get(key:string):ArrayBuffer|undefined{
    const data=this.entries.get(key);
    if(!data){this.misses++;return undefined;}
    this.hits++;
    this.entries.delete(key);this.entries.set(key,data);
    return data.slice(0);
  }
  put(key:string,data:ArrayBuffer){
    const previous=this.entries.get(key);
    if(previous){this.used-=previous.byteLength;this.entries.delete(key);}
    if(!this.maxEntries||!data.byteLength||data.byteLength>this.maxBytes)return;
    const copy=data.slice(0);
    this.entries.set(key,copy);this.used+=copy.byteLength;
    while(this.entries.size>this.maxEntries||this.used>this.maxBytes){
      const oldest=this.entries.keys().next().value!;
      this.used-=this.entries.get(oldest)!.byteLength;
      this.entries.delete(oldest);
    }
  }
  get stats(){return {entries:this.entries.size,bytes:this.used,hits:this.hits,misses:this.misses};}
  clear(){this.entries.clear();this.used=0;this.hits=0;this.misses=0;}
}
