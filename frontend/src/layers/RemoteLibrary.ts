import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { EXTRA_IDS,type ExtraId } from '../features/ExtraFeatures.ts';
import { FEATURES,feature,type FeatureId } from '../features/FeatureRegistry.ts';
import { parseRasterManifest,type RasterManifest } from './ScalarRaster.ts';
import { emptyStore } from './DatasetStore.ts';
import { loadExplorationDomain,type CountryDomain } from './ExplorationDomain.ts';
import { matches,prepareLocalSelection,type LocalCatalogue,type LocalEntry,type OpenedLocalLibrary,type LocalFeature } from './LocalLibrary.ts';

// V1 uses only immutable same-origin gzip overviews. Native transport will
// be added separately; never advertise unsupported resolution levels.
const MAX_METADATA=1024*1024;
const MAX_RELEASE=250_000_000;
const MAX_RASTER=GLOBAL_GRID.cellCount*4;
type Obj=Record<string,unknown>;
type Asset={url:string;bytes:number;sha256:string};
type RasterAsset=Asset&{file:string;decodedBytes:number;decodedSha256:string};
type Bundle={id:string;kind:'scientific'|'countries';features:LocalFeature[];required:boolean;manifest:Asset;assets:RasterAsset[]};
type Fetcher=typeof fetch;

function object(value:unknown):Obj{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid remote catalogue object');
  return value as Obj;
}
function hash(value:unknown):value is string{return typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);}
function size(value:unknown,max:number):value is number{return typeof value==='number'&&Number.isSafeInteger(value)&&value>0&&value<=max;}
function grid(value:unknown){
  const g=object(value);
  if(Object.entries(GLOBAL_GRID.definition).some(([k,v])=>g[k]!==v))throw new Error('Unsupported remote grid');
}
function descriptor(value:unknown,max:number):Asset{
  const a=object(value);
  if(typeof a.url!=='string'||!a.url.split('/').every(part=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part))||
    !size(a.bytes,max)||!hash(a.sha256))throw new Error('Invalid remote asset descriptor');
  return {url:a.url,bytes:a.bytes,sha256:a.sha256};
}
const PREVIEW_EXTRAS:readonly ExtraId[]=['palms','eucalyptus','birch','olive','cactus'];
function parseCatalogue(value:unknown){
  const root=object(value);
  if(root.schema!=='geoatlas-catalogue-v1'||typeof root.release!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(root.release)||
    !Array.isArray(root.bundles)||root.bundles.length<1||root.bundles.length>FEATURES.length+PREVIEW_EXTRAS.length+1)throw new Error('Unsupported remote catalogue');
  if(root.localPreview!==undefined&&root.localPreview!==true)throw new Error('Invalid local preview flag');
  const localPreview=root.localPreview===true;
  const attribution=descriptor(root.attribution,MAX_METADATA);
  if(attribution.url!=='ATTRIBUTION.md')throw new Error('Invalid attribution path');
  const bundles:Bundle[]=root.bundles.map(raw=>{
    const b=object(raw),o=object(b.overview);
    if(typeof b.id!=='string'||!/^[a-z][a-z0-9-]*$/.test(b.id)||
      (b.kind!=='scientific'&&b.kind!=='countries')||typeof b.required!=='boolean'||!Array.isArray(b.features)||
      b.features.some(f=>!FEATURES.includes(f as FeatureId)&&!(localPreview&&PREVIEW_EXTRAS.includes(f as ExtraId)))||!Array.isArray(b.nativeLevels)||b.nativeLevels.length||
      o.resolutionDegrees!==0.1||!Array.isArray(o.assets))throw new Error('Unsupported remote bundle');
    grid(o.grid);
    const terrain=b.id==='terrain',countries=b.kind==='countries';
    if(countries!==(b.id==='countries')||b.required!==terrain||
      o.assets.length!==(terrain?4:1)||b.features.length!==(terrain?3:countries?0:1)||
      (terrain&&!['elevation','variability','localRelief'].every(f=>(b.features as unknown[]).includes(f)))||
      (!terrain&&!countries&&(b.features as unknown[]).some(f=>['elevation','variability','localRelief'].includes(String(f)))))
      throw new Error('Invalid remote bundle members');
    const prefix='bundles/'+b.id+'/';
    const manifest=descriptor(o.manifest,MAX_METADATA);
    if(manifest.url!==prefix+'manifest.json')throw new Error('Invalid remote manifest path');
    const assets:RasterAsset[]=o.assets.map(raw=>{
      const a=object(raw),d=descriptor(a,MAX_RASTER+1024*1024);
      if(a.encoding!=='gzip'||typeof a.file!=='string'||!(/^[A-Za-z0-9_-]+\.(f32|u16)$/.test(a.file))||
        d.url!==prefix+a.file+'.gz'||a.decodedBytes!==GLOBAL_GRID.cellCount*(countries?2:4)||!hash(a.decodedSha256))
        throw new Error('Invalid remote raster asset');
      return {...d,file:a.file,decodedBytes:a.decodedBytes,decodedSha256:a.decodedSha256};
    });
    if(new Set(assets.map(a=>a.file)).size!==assets.length)throw new Error('Duplicate remote raster');
    return {id:b.id,kind:b.kind,required:b.required,features:b.features as LocalFeature[],manifest,assets};
  });
  const keys=bundles.flatMap(b=>b.features);
  if(new Set(bundles.map(b=>b.id)).size!==bundles.length||new Set(keys).size!==keys.length||
    bundles.filter(b=>b.required).length!==1)throw new Error('Duplicate or missing required remote bundle');
  const total=attribution.bytes+bundles.reduce((n,b)=>n+b.manifest.bytes+b.assets.reduce((s,a)=>s+a.bytes,0),0);
  if(total>MAX_RELEASE)throw new Error('Remote catalogue exceeds supported release budget');
  return {release:root.release,attribution,bundles,localPreview};
}

async function boundedRead(stream:ReadableStream<Uint8Array>|null,max:number,signal?:AbortSignal,exact?:number):Promise<ArrayBuffer>{
  if(!stream)throw new Error('Missing response body');
  const reader=stream.getReader();
  const buffer=new Uint8Array(max);
  let length=0;
  try{
    while(true){
      signal?.throwIfAborted();
      const {done,value}=await reader.read();
      if(done)break;
      if(length+value.length>max)throw new Error('Remote payload exceeds declared byte limit ('+max+' bytes)');
      buffer.set(value,length);length+=value.length;
    }
    signal?.throwIfAborted();
    if(exact!==undefined&&length!==exact)throw new Error('Remote payload size mismatch');
    return length===max?buffer.buffer:buffer.buffer.slice(0,length);
  }catch(error){void reader.cancel().catch(()=>{});throw error;}
  finally{reader.releaseLock();}
}
async function verify(bytes:ArrayBuffer,expected:string){
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(actual!==expected)throw new Error('Remote SHA-256 checksum mismatch');
}
async function request(url:URL,fetcher:Fetcher,signal?:AbortSignal){
  const response=await fetcher(url,{signal,credentials:'same-origin',redirect:'error'});
  if(!response.ok)throw new Error('HTTP '+response.status+' for '+url.pathname);
  return response;
}
function assetError(url:URL,error:unknown,signal?:AbortSignal):never{
  signal?.throwIfAborted();
  throw new Error(url.pathname+': '+(error instanceof Error?error.message:String(error)));
}
async function fetchAsset(base:URL,a:Asset,fetcher:Fetcher,signal?:AbortSignal){
  const url=new URL(a.url,base);
  try{
    const bytes=await boundedRead((await request(url,fetcher,signal)).body,a.bytes,signal,a.bytes);
    await verify(bytes,a.sha256);
    signal?.throwIfAborted();
    return bytes;
  }catch(error){assetError(url,error,signal);}
}
async function rasterFile(base:URL,a:RasterAsset,fetcher:Fetcher,signal?:AbortSignal){
  const url=new URL(a.url,base);
  try{
    const response=await request(url,fetcher,signal);
    // Fetch transparently removes HTTP Content-Encoding. Some static hosts
    // serve an existing .gz file as Content-Encoding: gzip instead of a
    // standalone gzip archive. In that case the body may already be decoded.
    const httpEncoded=Boolean(response.headers.get('Content-Encoding')?.split(',').some(v=>v.trim().toLowerCase()==='gzip'));
    const limit=httpEncoded?Math.max(a.bytes,a.decodedBytes):a.bytes;
    const body=await boundedRead(response.body,limit,signal);
    let decoded:ArrayBuffer;
    if(body.byteLength===a.bytes){
      // Usually the body is the stored gzip archive, including when a host
      // adds an extra HTTP compression layer. Verify it before decompressing.
      try{
        await verify(body,a.sha256);
      }catch(error){
        // Rare equal-length case: the HTTP-decoded body could have exactly
        // the same length as the archive. Accept only the decoded hash.
        if(!httpEncoded||body.byteLength!==a.decodedBytes)throw error;
        await verify(body,a.decodedSha256);
        signal?.throwIfAborted();
        return new File([body],a.file);
      }
      const stream=new Blob([body]).stream().pipeThrough(new DecompressionStream('gzip'));
      decoded=await boundedRead(stream,a.decodedBytes,signal,a.decodedBytes);
    }else if(httpEncoded&&body.byteLength===a.decodedBytes){
      decoded=body;
    }else{
      throw new Error('Remote payload size mismatch: received '+body.byteLength+
        ' bytes; expected '+a.bytes+' compressed'+(httpEncoded?' or '+a.decodedBytes+' decoded':''));
    }
    await verify(decoded,a.decodedSha256);
    signal?.throwIfAborted();
    return new File([decoded],a.file);
  }catch(error){assetError(url,error,signal);}
}
function matchAsset(m:Obj,a:RasterAsset){
  if(m.file!==a.file||m.bytes!==a.decodedBytes||m.sha256!==a.decodedSha256)
    throw new Error('Remote asset and scientific manifest disagree');
}
function realSource(raw:Obj){
  const source=object(raw.source);
  if(typeof source.name!=='string'||/synthetic/i.test(source.name))throw new Error('Invalid remote scientific provenance');
}

export async function discoverRemoteLibrary(url:URL,signal?:AbortSignal,fetcher:Fetcher=fetch):Promise<LocalCatalogue>{
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||!url.pathname.endsWith('/catalogue.json'))
    throw new Error('Invalid remote catalogue URL');
  if(typeof location!=='undefined'&&url.origin!==location.origin)throw new Error('Remote catalogue must use the application origin');
  const base=new URL('./',url);
  const text=new TextDecoder('utf-8',{fatal:true});
  const response=await request(url,fetcher,signal);
  const parsed=parseCatalogue(JSON.parse(text.decode(await boundedRead(response.body,MAX_METADATA,signal))));
  if(parsed.localPreview&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))
    throw new Error('Local evaluation catalogue may only be opened on localhost');
  const entries:LocalEntry[]=[];
  let countries:CountryDomain|null=null;
  let baseEntry:LocalEntry|undefined;
  // Validate all small manifests before reading any scientific raster.
  const manifests: {bundle:Bundle;bytes:ArrayBuffer;raw:Obj}[]=[];
  for(const bundle of parsed.bundles){
    const bytes=await fetchAsset(base,bundle.manifest,fetcher,signal);
    const raw=object(JSON.parse(text.decode(bytes)));
    realSource(raw);
    manifests.push({bundle,bytes,raw});
  }
  for(const {bundle,bytes,raw} of manifests){
    const readFiles=async(signal?:AbortSignal)=>{
      const files=[new File([bytes],'manifest.json')];
      for(const a of bundle.assets)files.push(await rasterFile(base,a,fetcher,signal));
      return files;
    };
    if(bundle.kind==='countries'){
      matchAsset(raw,bundle.assets[0]);
      continue;
    }
    const members=bundle.required?[raw,object(raw.landFraction),object(raw.variability),object(raw.localRelief)]:[raw];
    const scientific:RasterManifest[]=members.map(m=>{
      realSource(m);
      const manifest=parseRasterManifest(m);
      const asset=bundle.assets.find(a=>a.file===manifest.file);
      if(!asset)throw new Error('Missing remote manifest member');
      matchAsset(m,asset);
      return manifest;
    });
    if(new Set(scientific.map(m=>m.file)).size!==members.length||
      new Set(scientific.map(m=>m.id)).size!==members.length||
      !bundle.features.every(key=>scientific.some(m=>matches(m,key))))throw new Error('Invalid remote scientific identities');
    if(bundle.required&&(scientific[0].id!==feature('elevation').datasetIds[0]||
      scientific[1].id!=='natural-earth-land-fraction'||scientific[1].unit!=='1'||
      !matches(scientific[2],'variability')||!matches(scientific[3],'localRelief')))throw new Error('Invalid remote terrain bundle');
    const entry:LocalEntry={folder:bundle.id,manifests:scientific,keys:bundle.features,
      manifestText:text.decode(bytes),readFiles,transferBytes:bundle.assets.reduce((n,a)=>n+a.bytes,0)};
    entries.push(entry);
    if(bundle.required)baseEntry=entry;
  }
  const country=manifests.find(m=>m.bundle.kind==='countries');
  if(country){
    const loaded=await loadExplorationDomain([new File([country.bytes],'manifest.json'),await rasterFile(base,country.bundle.assets[0],fetcher,signal)]);
    if(loaded.kind!=='countries')throw new Error('Expected remote country domain');
    countries=loaded;
  }
  signal?.throwIfAborted();
  return {entries,base:baseEntry,features:FEATURES.filter(k=>entries.some(e=>e.keys.includes(k))),extras:EXTRA_IDS.filter(k=>entries.some(e=>e.keys.includes(k))),countries,
    folders:parsed.bundles.map(b=>b.id),release:parsed.release,attributionUrl:new URL(parsed.attribution.url,base).href};
}

export async function openRemoteLibrary(url:URL,signal?:AbortSignal,fetcher:Fetcher=fetch):Promise<OpenedLocalLibrary>{
  const catalogue=await discoverRemoteLibrary(url,signal,fetcher);
  const store=await prepareLocalSelection(catalogue,emptyStore(),[],signal);
  return {catalogue,store,countries:catalogue.countries,folders:catalogue.folders,coastlineFile:null,coastlineWarning:''};
}
