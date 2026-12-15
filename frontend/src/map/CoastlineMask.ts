import { TILE_SIZE,tilePixelCoordinate } from '../layers/ReliefTiles.ts';

// Natural Earth is already split at the antimeridian. Use its WGS84
// polygon edges directly, not the analytical grid or basemap screen pixels.
type Edge={x1:number;y1:number;x2:number;y2:number;polygon:number};
const BIN_SIZE=2;
const BIN_COUNT=180/BIN_SIZE;
const bin=(lat:number)=>Math.max(0,Math.min(BIN_COUNT-1,Math.floor((lat+90)/BIN_SIZE)));
export const COAST_MAX_ZOOM=14;
export const MAX_COAST_BYTES=32*1024*1024;
type JsonObject=Record<string,unknown>;
function object(value:unknown):JsonObject{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid coastline GeoJSON object');
  return value as JsonObject;
}
export class CoastlineMask {
  private bins:Edge[][]=Array.from({length:BIN_COUNT},()=>[]);
  private cache=new Map<string,Uint8Array>();
  constructor(input:unknown){
    const root=object(input);
    if(root.type!=='FeatureCollection'||!Array.isArray(root.features))throw new Error('Expected land FeatureCollection');
    let polygons=0,edges=0;
    for(const raw of root.features){
      const f=object(raw),g=object(f.geometry);
      if(f.type!=='Feature'||!['Polygon','MultiPolygon'].includes(String(g.type))||!Array.isArray(g.coordinates))throw new Error('Expected land polygons');
      const list=g.type==='Polygon'?[g.coordinates]:g.coordinates;
      for(const polygon of list){
        if(!Array.isArray(polygon)||!polygon.length)throw new Error('Empty land polygon');
        const id=polygons++;
        for(const ring of polygon){
          if(!Array.isArray(ring)||ring.length<4)throw new Error('Invalid coastline ring');
          const points=ring.map(p=>{
            if(!Array.isArray(p)||p.length<2||typeof p[0]!=='number'||typeof p[1]!=='number'||
              !Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>180.000001||Math.abs(p[1])>90.000001)
              throw new Error('Invalid coastline coordinate');
            return [Math.max(-180,Math.min(180,p[0])),Math.max(-90,Math.min(90,p[1]))] as const;
          });
          const first=points[0],last=points[points.length-1];
          if(first[0]!==last[0]||first[1]!==last[1])throw new Error('Unclosed coastline ring');
          for(let i=1;i<points.length;i++){
            const [x1,y1]=points[i-1],[x2,y2]=points[i];
            if(y1===y2)continue;
            if(++edges>2_000_000)throw new Error('Coastline geometry too complex');
            const edge={x1,y1,x2,y2,polygon:id};
            for(let k=bin(Math.min(y1,y2));k<=bin(Math.max(y1,y2));k++)this.bins[k].push(edge);
          }
        }
      }
    }
    if(!polygons||!edges)throw new Error('Empty coastline geometry');
  }

  // Even/odd intersections are calculated per polygon, then unioned.
  // This preserves holes and avoids cancelling overlapping polygons.
  tile(z:number,x:number,y:number):Uint8Array{
    const n=2**z;
    if(![z,x,y].every(Number.isInteger)||z<0||z>COAST_MAX_ZOOM||x<0||y<0||x>=n||y>=n)throw new RangeError('Invalid coastline tile');
    const key=z+'/'+x+'/'+y;
    const hit=this.cache.get(key);
    if(hit){this.cache.delete(key);this.cache.set(key,hit);return hit;}
    const mask=new Uint8Array(TILE_SIZE*TILE_SIZE);
    const step=360/n/TILE_SIZE;
    const west=x*360/n-180;
    const lats=Array.from({length:TILE_SIZE},(_,row)=>tilePixelCoordinate(z,x,y,0,row).lat);
    const north=lats[0],south=lats[TILE_SIZE-1];
    // Filter once per tile. At high zoom, only edges intersecting its narrow
    // latitude band are considered. Retain distant longitudes for parity.
    const candidates=new Set<Edge>();
    for(let k=bin(south);k<=bin(north);k++)for(const e of this.bins[k]){
      if(Math.max(e.y1,e.y2)>south&&Math.min(e.y1,e.y2)<=north)candidates.add(e);
    }
    const edges=[...candidates];
    for(let row=0;row<TILE_SIZE;row++){
      const lat=lats[row];
      const crossings=new Map<number,number[]>();
      for(const e of edges){
        // Half-open rule avoids double-counting vertices.
        if((e.y1>lat)===(e.y2>lat))continue;
        const lon=e.x1+(lat-e.y1)*(e.x2-e.x1)/(e.y2-e.y1);
        const values=crossings.get(e.polygon);
        if(values)values.push(lon);else crossings.set(e.polygon,[lon]);
      }
      for(const values of crossings.values()){
        values.sort((a,b)=>a-b);
        if(values.length%2)throw new Error('Invalid coastline intersections');
        for(let i=0;i<values.length;i+=2){
          const start=Math.max(0,Math.min(TILE_SIZE,Math.ceil((values[i]-west)/step-0.5)));
          const end=Math.max(0,Math.min(TILE_SIZE,Math.ceil((values[i+1]-west)/step-0.5)));
          if(end>start)mask.fill(1,row*TILE_SIZE+start,row*TILE_SIZE+end);
        }
      }
    }
    this.cache.set(key,mask);
    if(this.cache.size>128)this.cache.delete(this.cache.keys().next().value!);
    return mask;
  }
}
export function clipPixels<T extends ArrayBufferLike>(pixels:Uint8ClampedArray<T>,mask:Uint8Array):Uint8ClampedArray<T>{
  if(pixels.length!==mask.length*4)throw new Error('Coastline mask size mismatch');
  for(let i=0;i<mask.length;i++)if(mask[i]===0)pixels[i*4+3]=0;
  return pixels;
}
export async function clipEncodedTile(data:ArrayBuffer,mask:Uint8Array,signal:AbortSignal):Promise<ArrayBuffer>{
  signal.throwIfAborted();
  if(mask.length!==TILE_SIZE*TILE_SIZE)throw new Error('Invalid coastline mask size');
  if(mask.every(v=>v===1))return data;
  const image=await createImageBitmap(new Blob([data],{type:'image/png'}));
  try{
    signal.throwIfAborted();
    if(image.width!==TILE_SIZE||image.height!==TILE_SIZE)throw new Error('Invalid tile image size');
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=TILE_SIZE;
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('Canvas 2D unavailable');
    ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,TILE_SIZE,TILE_SIZE);
    clipPixels(pixels.data,mask);
    ctx.putImageData(pixels,0,0);
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Coastline PNG encoding failed')),'image/png'));
    signal.throwIfAborted();
    return blob.arrayBuffer();
  }finally{image.close();}
}
