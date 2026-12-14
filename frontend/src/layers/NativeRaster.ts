import { fromBlob } from 'geotiff';
import { TILE_SIZE, tilePixelCoordinate } from './ReliefTiles.ts';
import { NATIVE_FILES, PIXELS, isNativeCover, nativeMinZoom, type NativeKey } from './NativeTileModel.ts';

type Tiff = Awaited<ReturnType<typeof fromBlob>>;
type Image = Awaited<ReturnType<Tiff['getImage']>>;

export interface NativeRaster {
  readonly image:Image;
  readonly west:number;
  readonly north:number;
  readonly dx:number;
  readonly dy:number;
  readonly width:number;
  readonly height:number;
  readonly key:NativeKey;
}
export async function openNativeRaster(key:NativeKey,file:File):Promise<NativeRaster>{
  if(file.name!==NATIVE_FILES[key]) throw new Error('Unexpected detail filename');
  const tiff=await fromBlob(file);
  const image=await tiff.getImage();
  const [west,north]=image.getOrigin();
  const [dx,dy]=image.getResolution();
  const width=image.getWidth(),height=image.getHeight();
  const climate=key==='precipitation'||key==='temperature';
  const cover=isNativeCover(key);
  const step=cover?1/1008:climate?1/120:1/60;
  const keys=image.getGeoKeys() as Record<string,unknown> | null;
  if(![west,north,dx,dy].every(Number.isFinite) || image.getSamplesPerPixel()!==1 || keys?.GeographicTypeGeoKey!==4326 ||
     Math.abs(dx-step)>1e-8 || Math.abs(dy+step)>1e-8 ||
     Math.abs(west+180)>0.02 || width!==(cover?362880:climate?43200:21600) ||
     height!==(cover?141120:climate?20880:10800) || !Number.isFinite(north) ||
     (cover?(Math.abs(north-80)>0.02||Math.abs(north+dy*height+60)>0.02):climate?(north<80||north>90||north+dy*height>-55):(Math.abs(north-90)>1e-8)))
     throw new Error('Unexpected prepared GeoTIFF grid: '+file.name);
  if(cover){
    const fd=image.getFileDirectory() as Record<string,unknown>;
    const bits=fd.BitsPerSample as ArrayLike<number>|undefined;
    const format=fd.SampleFormat as ArrayLike<number>|undefined;
    const nodata=image.getGDALNoData();
    if(bits?.[0]!==8||(format&&format[0]!==1)||(nodata!==null&&nodata!==255))
      throw new Error('Unexpected original LC100 fraction encoding: '+file.name);
  }
  return {image,west,north,dx,dy,width,height,key};
}

// Read the enclosing source window, including a one-sample halo for
// interpolation. Never invent values where the containing sample is missing.
export async function readNativeTile(source:NativeRaster,z:number,x:number,y:number,signal:AbortSignal,smooth=false):Promise<Float32Array>{
  signal.throwIfAborted();
  const {image,west,north,dx,dy,width,height,key}=source;
  if(z<nativeMinZoom(key))throw new Error('Native source requested below its minimum tile zoom');
  const cover=isNativeCover(key);
  const xs=Array.from({length:TILE_SIZE},(_,i)=>(tilePixelCoordinate(z,x,y,i,0).lon-west)/dx);
  const ys=Array.from({length:TILE_SIZE},(_,i)=>(tilePixelCoordinate(z,x,y,0,i).lat-north)/dy);
  const cols=xs.map(Math.floor), rows=ys.map(Math.floor);
  const cc=cols.filter(v=>v>=0&&v<width),rr=rows.filter(v=>v>=0&&v<height);
  const result=new Float32Array(PIXELS).fill(NaN);
  if(!cc.length||!rr.length)return result;
  const halo=smooth?1:0;
  const left=Math.max(0,Math.min(...cc)-halo),right=Math.min(width,Math.max(...cc)+1+halo);
  const top=Math.max(0,Math.min(...rr)-halo),bottom=Math.min(height,Math.max(...rr)+1+halo);
  if((right-left)*(bottom-top)>4_000_000)throw new Error('Detail read window too large');
  const raw=await image.readRasters({window:[left,top,right,bottom],samples:[0],interleave:true,signal}) as unknown as ArrayLike<number>;
  if(raw.length!==(right-left)*(bottom-top))throw new Error('Incorrect native window size');
  signal.throwIfAborted();
  const value=(r:number,c:number)=>{
    const rr=Math.max(0,Math.min(height-1,r)),cc=Math.max(0,Math.min(width-1,c));
    if(rr<top||rr>=bottom||cc<left||cc>=right)return NaN;
    const v=raw[(rr-top)*(right-left)+cc-left];
    return cover&&(v<0||v>100)?NaN:v;
  };
  for(let r=0;r<TILE_SIZE;r++){
    if(rows[r]<0||rows[r]>=height)continue;
    for(let c=0;c<TILE_SIZE;c++){
      if(cols[c]<0||cols[c]>=width)continue;
      const central=value(rows[r],cols[c]);
      if(!Number.isFinite(central))continue;
      if(!smooth){result[r*TILE_SIZE+c]=central;continue;}
      const xx=xs[c]-0.5,yy=ys[r]-0.5;
      const c0=Math.floor(xx),r0=Math.floor(yy),u=xx-c0,v=yy-r0;
      let sum=0,total=0;
      for(let j=0;j<=1;j++)for(let k=0;k<=1;k++){
        const w=(k?u:1-u)*(j?v:1-v);
        const n=value(r0+j,c0+k);
        if(Number.isFinite(n)&&w>0){sum+=w*n;total+=w;}
      }
      result[r*TILE_SIZE+c]=total>0?sum/total:central;
    }
  }
  return result;
}
