import { fromBlob } from 'geotiff';
import { TILE_SIZE, tilePixelCoordinate } from './ReliefTiles.ts';
import { NATIVE_FILES, PIXELS, type NativeKey } from './NativeTileModel.ts';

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
}
export async function openNativeRaster(key:NativeKey,file:File):Promise<NativeRaster>{
  if(file.name!==NATIVE_FILES[key]) throw new Error('Unexpected detail filename');
  const tiff=await fromBlob(file);
  const image=await tiff.getImage();
  const [west,north]=image.getOrigin();
  const [dx,dy]=image.getResolution();
  const width=image.getWidth(),height=image.getHeight();
  const climate=key==='precipitation'||key==='temperature';
  const step=climate?1/120:1/60;
  const keys=image.getGeoKeys() as Record<string,unknown> | null;
  if(![west,north,dx,dy].every(Number.isFinite) || image.getSamplesPerPixel()!==1 || keys?.GeographicTypeGeoKey!==4326 ||
     Math.abs(dx-step)>1e-8 || Math.abs(dy+step)>1e-8 ||
     Math.abs(west+180)>0.02 || width!==(climate?43200:21600) ||
     (climate?height!==20880:height!==10800) || !Number.isFinite(north) ||
     (climate?(north<80||north>90||north+dy*height>-55):(Math.abs(north-90)>1e-8)))
     throw new Error('Unexpected prepared GeoTIFF grid: '+file.name);
  return {image,west,north,dx,dy,width,height};
}

export async function readNativeTile(source:NativeRaster,z:number,x:number,y:number,signal:AbortSignal):Promise<Float32Array>{
  signal.throwIfAborted();
  const {image,west,north,dx,dy,width,height}=source;
  const cols=Array.from({length:TILE_SIZE},(_,i)=>Math.floor((tilePixelCoordinate(z,x,y,i,0).lon-west)/dx));
  const rows=Array.from({length:TILE_SIZE},(_,i)=>Math.floor((tilePixelCoordinate(z,x,y,0,i).lat-north)/dy));
  const cc=cols.filter(v=>v>=0&&v<width),rr=rows.filter(v=>v>=0&&v<height);
  const result=new Float32Array(PIXELS).fill(NaN);
  if(!cc.length||!rr.length)return result;
  const left=Math.min(...cc),right=Math.max(...cc)+1,top=Math.min(...rr),bottom=Math.max(...rr)+1;
  if((right-left)*(bottom-top)>4_000_000)throw new Error('Detail read window too large');
  const raw=await image.readRasters({window:[left,top,right,bottom],samples:[0],interleave:true,signal}) as unknown as ArrayLike<number>;
  if(raw.length!==(right-left)*(bottom-top))throw new Error('Incorrect native window size');
  signal.throwIfAborted();
  for(let r=0;r<TILE_SIZE;r++){
    if(rows[r]<top||rows[r]>=bottom)continue;
    for(let c=0;c<TILE_SIZE;c++){
      if(cols[c]<left||cols[c]>=right)continue;
      const v=raw[(rows[r]-top)*(right-left)+cols[c]-left];
      result[r*TILE_SIZE+c]=Number.isFinite(v)?v:NaN;
    }
  }
  return result;
}
