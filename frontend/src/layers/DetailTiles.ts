import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { TILE_SIZE, tilePixelCoordinate, encodePixels, type RasterColor } from './ReliefTiles.ts';
import type { DomainStatus } from './LandBundle.ts';

export interface DetailDataset {
  readonly id: string;
  readonly minZoom: number;
  readonly maxZoom: number;
  readonly unit: string;
  readonly arcSeconds: number;
}
export interface DetailCatalogue {
  readonly landMask: boolean;
  readonly datasets: readonly DetailDataset[];
}
const ROOT = '/geoatlas-detail';
export function parseDetailCatalogue(input: unknown): DetailCatalogue {
  if (!input || typeof input !== 'object') throw new Error('Invalid detail catalogue');
  const raw = input as Record<string, unknown>;
  if (raw.schema !== 'geoatlas-detail-v1' || typeof raw.landMask !== 'boolean' || !Array.isArray(raw.datasets)) {
    throw new Error('Unsupported detail service');
  }
  const datasets = raw.datasets.map((entry: unknown): DetailDataset => {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid detail dataset');
    const d = entry as Record<string, unknown>;
    if (typeof d.id !== 'string' || !/^[a-z0-9.-]+$/.test(d.id) ||
        typeof d.unit !== 'string' || !d.unit || d.minZoom !== 6 ||
        (d.maxZoom !== 7 && d.maxZoom !== 8) ||
        (d.arcSeconds !== 30 && d.arcSeconds !== 60)) throw new Error('Invalid detail dataset');
    return {id:d.id, unit:d.unit, minZoom:d.minZoom, maxZoom:d.maxZoom, arcSeconds:d.arcSeconds};
  });
  if (new Set(datasets.map(d=>d.id)).size !== datasets.length) throw new Error('Duplicate detail dataset');
  return {landMask:raw.landMask,datasets};
}

export async function connectDetailService(): Promise<DetailCatalogue> {
  const response = await fetch(ROOT + '/catalogue', {cache:'no-store', signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('Detail service unavailable. Start detail_server.py and restart Vite.');
  return parseDetailCatalogue(await response.json());
}

export function detailFor(catalogue: DetailCatalogue | null, id: string | undefined, unit: string | undefined, land: boolean): DetailDataset | undefined {
  if (!catalogue || (land && !catalogue.landMask)) return undefined;
  return catalogue.datasets.find(d=>d.id===id && d.unit===unit);
}

export function decodeDetailTile(buffer: ArrayBuffer): Float32Array {
  if (buffer.byteLength !== TILE_SIZE*TILE_SIZE*4) throw new Error('Invalid detail tile byte length');
  const values = new Float32Array(TILE_SIZE*TILE_SIZE);
  const view = new DataView(buffer);
  for (let i=0;i<values.length;i++) {
    const v=view.getFloat32(i*4,true);
    if (!Number.isFinite(v) && !Number.isNaN(v)) throw new Error('Infinite detail tile value');
    values[i]=v;
  }
  return values;
}

export function renderDetailTile(values: Float32Array, z: number, x: number, y: number,
  eligible: (index:number)=>DomainStatus, rawColor:(value:number)=>RasterColor): Uint8ClampedArray<ArrayBuffer> {
  const n=2**z;
  if (![z,x,y].every(Number.isInteger) || z<6 || z>8 || x<0 || y<0 || x>=n || y>=n ||
      values.length!==TILE_SIZE*TILE_SIZE) throw new RangeError('Invalid native tile');
  const pixels=new Uint8ClampedArray(TILE_SIZE*TILE_SIZE*4);
  const cols=new Int32Array(TILE_SIZE);
  for(let col=0;col<TILE_SIZE;col++) cols[col]=GLOBAL_GRID.coordinateToCell(0,tilePixelCoordinate(z,x,y,col,0).lon)!.column;
  for(let row=0;row<TILE_SIZE;row++){
    const offset=GLOBAL_GRID.coordinateToCell(tilePixelCoordinate(z,x,y,0,row).lat,0)!.row*GLOBAL_GRID.definition.width;
    for(let col=0;col<TILE_SIZE;col++){
      const i=row*TILE_SIZE+col;
      const status=eligible(offset+cols[col]);
      if(status==='outside') continue;
      if(status==='unknown') pixels.set([190,160,90,180],i*4);
      else if(Number.isFinite(values[i])) pixels.set(rawColor(values[i]),i*4);
    }
  }
  return pixels;
}

export async function loadDetailTile(dataset:DetailDataset, land:boolean,z:number,x:number,y:number,
  signal:AbortSignal, eligible:(index:number)=>DomainStatus, rawColor:(value:number)=>RasterColor):Promise<ArrayBuffer> {
  const response=await fetch(ROOT+'/tiles/'+dataset.id+'/'+(land?'land':'all')+'/'+z+'/'+x+'/'+y+'.f32',{signal});
  if(!response.ok) throw new Error('Native detail tile unavailable ('+response.status+'). Check local detail service.');
  const values=decodeDetailTile(await response.arrayBuffer());
  signal.throwIfAborted();
  return encodePixels(renderDetailTile(values,z,x,y,eligible,rawColor));
}
