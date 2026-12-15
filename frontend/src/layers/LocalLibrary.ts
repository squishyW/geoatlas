import { FEATURES,feature,type FeatureId } from '../features/FeatureRegistry.ts';
import { EXTRA_IDS,type ExtraId } from '../features/ExtraFeatures.ts';
import { parseRasterManifest,type RasterManifest } from './ScalarRaster.ts';
import { emptyStore, importDatasets, LAND_FRACTION_ID, type DatasetStore } from './DatasetStore.ts';
import { loadExplorationDomain, type CountryDomain } from './ExplorationDomain.ts';
import { NATIVE_FILES, COVER_NATIVE_FILES } from './NativeTileModel.ts';
import { EXTRA_FEATURES } from '../features/ExtraFeatures.ts';
import { PLANT_PROXIMITY_FOLDERS } from '../features/PlantProximityFeatures.ts';
import { PIGMENT_FOLDERS } from '../features/PigmentFeatures.ts';
import { SOIL_FOLDERS } from '../features/SoilFeatures.ts';
import { GEOGRAPHY_FOLDERS } from '../features/GeographyFeatures.ts';
import { COVER_FOLDERS } from '../features/LandCoverFeatures.ts';

export interface LibraryHandle extends FileSystemDirectoryHandle {
  queryPermission(options:{mode:'read'}):Promise<PermissionState>;
  requestPermission(options:{mode:'read'}):Promise<PermissionState>;
}
type PickerWindow=Window & {showDirectoryPicker?:(options:{mode:'read';id:string})=>Promise<LibraryHandle>};
const DATABASE='geoatlas-local-library';
const STORE='handles';
const KEY='selected';
export const librarySupported=()=>typeof (window as PickerWindow).showDirectoryPicker==='function';
export async function chooseLibrary():Promise<LibraryHandle>{
  const picker=(window as PickerWindow).showDirectoryPicker;
  if(!picker)throw new Error('Folder access is unavailable in this browser; use individual imports.');
  return picker.call(window,{mode:'read',id:'geoatlas-data'});
}
function openDatabase():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DATABASE,1);
    request.onupgradeneeded=()=>{request.result.createObjectStore(STORE);};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
export async function rememberedLibrary():Promise<LibraryHandle|null>{
  const db=await openDatabase();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readonly');
    const req=tx.objectStore(STORE).get(KEY);
    req.onsuccess=()=>resolve((req.result as LibraryHandle|undefined)??null);
    req.onerror=()=>reject(req.error);
    tx.onabort=()=>reject(tx.error);
  });}finally{db.close();}
}
export async function rememberLibrary(handle:LibraryHandle|null):Promise<void>{
  const db=await openDatabase();
  try{await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite');
    const store=tx.objectStore(STORE);
    if(handle)store.put(handle,KEY);else store.delete(KEY);
    tx.oncomplete=()=>resolve();
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error);
  });}finally{db.close();}
}

async function directory(parent:FileSystemDirectoryHandle,name:string):Promise<FileSystemDirectoryHandle|null>{
  try{return await parent.getDirectoryHandle(name);}
  catch(error){if(error instanceof DOMException&&error.name==='NotFoundError')return null;throw error;}
}
async function bundle(parent:FileSystemDirectoryHandle,name:string,files:readonly string[]):Promise<File[]|null>{
  const dir=await directory(parent,name);
  if(!dir)return null;
  return Promise.all(['manifest.json',...files].map(async file=>(await dir.getFileHandle(file)).getFile()));
}
export interface LoadedLibrary {
  readonly store:DatasetStore;
  readonly countries:CountryDomain|null;
  readonly folders:readonly string[];
}
// Explicit eager import remains available to callers and legacy regression tests.
export async function loadLibrary(root:FileSystemDirectoryHandle):Promise<LoadedLibrary>{
  const catalogue=await discoverLibrary(root);
  const store=await prepareLocalSelection(catalogue,emptyStore(),[...catalogue.features,...catalogue.extras]);
  return {store,countries:catalogue.countries,folders:catalogue.folders};
}

// Metadata inventory is independent of decoded scientific arrays. Keep the
// existing bundle loader as the single authority for binary validation.
export type LocalFeature = FeatureId | ExtraId;
export interface LocalEntry {
  readonly folder:string;
  readonly manifests:readonly RasterManifest[];
  readonly keys:readonly LocalFeature[];
  readonly manifestText:string;
  readonly readFiles:(signal?:AbortSignal)=>Promise<File[]>;
  readonly transferBytes?:number;
}
export interface LocalCatalogue {
  readonly entries:readonly LocalEntry[];
  readonly features:readonly FeatureId[];
  readonly extras:readonly ExtraId[];
  readonly countries:CountryDomain|null;
  readonly folders:readonly string[];
  readonly base?:LocalEntry;
  readonly release?:string;
  readonly attributionUrl?:string;
}
export interface OpenedLocalLibrary extends LoadedLibrary {
  readonly catalogue:LocalCatalogue;
  readonly coastlineFile:File|null;
  readonly coastlineWarning:string;
}
export function matches(m:RasterManifest,key:LocalFeature):boolean{
  if(Object.hasOwn(EXTRA_FEATURES,key)){
    const f=EXTRA_FEATURES[key as ExtraId];
    return m.id===f.id&&m.unit===f.unit;
  }
  const f=feature(key as FeatureId);
  return f.datasetIds.includes(m.id)&&m.unit===f.unit;
}
async function inspectEntry(dir:FileSystemDirectoryHandle,folder:string,expected:readonly LocalFeature[],land:boolean):Promise<LocalEntry>{
  const mf=await (await dir.getFileHandle('manifest.json')).getFile();
  if(mf.size>1024*1024)throw new Error(folder+': manifest exceeds 1 MiB');
  const manifestText=await mf.text();
  const raw=JSON.parse(manifestText);
  const manifests=[parseRasterManifest(raw)];
  if(land){
    const mask=parseRasterManifest(raw.landFraction);
    if(mask.id!==LAND_FRACTION_ID||mask.unit!=='1')throw new Error(folder+': invalid land mask');
    manifests.push(mask);
    if(folder==='terrain')manifests.push(parseRasterManifest(raw.variability),parseRasterManifest(raw.localRelief));
    else if(raw.variability!==undefined||raw.localRelief!==undefined)throw new Error(folder+': unexpected terrain metrics');
    if(manifests[0].id!==feature('elevation').datasetIds[0])throw new Error(folder+': expected land elevation');
  }else if(folder==='elevation'&&manifests[0].id!==feature('elevation').datasetIds[1]){
    throw new Error(folder+': expected surface elevation');
  }
  if(new Set(manifests.map(m=>m.file)).size!==manifests.length||
    new Set(manifests.map(m=>m.id)).size!==manifests.length||
    !expected.every(key=>manifests.some(m=>matches(m,key))))throw new Error(folder+': invalid dataset identities');
  // File sizes are metadata; no arrayBuffer() or scientific decoding here.
  for(const m of manifests){
    const file=await (await dir.getFileHandle(m.file)).getFile();
    if(file.size!==m.bytes)throw new Error(folder+': incorrectly sized '+m.file);
  }
  return {folder,manifests,keys:expected,manifestText,async readFiles(signal){
    signal?.throwIfAborted();
    const mf=await (await dir.getFileHandle('manifest.json')).getFile();
    if(await mf.text()!==manifestText)throw new Error(folder+': manifest changed; reopen the library');
    const files=[mf];
    for(const m of manifests){
      signal?.throwIfAborted();
      files.push(await (await dir.getFileHandle(m.file)).getFile());
    }
    return files;
  }};
}
export async function discoverLibrary(root:FileSystemDirectoryHandle):Promise<LocalCatalogue>{
  const processed=await directory(root,'processed')??root;
  const entries:LocalEntry[]=[];
  let base:LocalEntry|undefined;
  for(const name of ['terrain','land','elevation']){
    const dir=await directory(processed,name);
    if(!dir)continue;
    base=await inspectEntry(dir,name,name==='terrain'?['elevation','variability','localRelief']:['elevation'],name!=='elevation');
    entries.push(base);
    break;
  }
  // Supported feature definitions still determine which folders are accepted.
  // The actual raster filenames, hashes and units come from their manifests.
  const names=['precipitation','temperature',...COVER_FOLDERS,...GEOGRAPHY_FOLDERS,...SOIL_FOLDERS,...PIGMENT_FOLDERS,...PLANT_PROXIMITY_FOLDERS,...Object.values(EXTRA_FEATURES).map(f=>f.folder)];
  for(const name of names){
    const dir=await directory(processed,name);
    if(!dir)continue;
    const mf=await (await dir.getFileHandle('manifest.json')).getFile();
    if(mf.size>1024*1024)throw new Error(name+': manifest exceeds 1 MiB');
    const manifest=parseRasterManifest(JSON.parse(await mf.text()));
    const keys:LocalFeature[]=[...FEATURES,...EXTRA_IDS].filter(key=>matches(manifest,key));
    if(keys.length!==1||keys[0]==='elevation'||keys[0]==='variability'||keys[0]==='localRelief')
      throw new Error(name+': unregistered or invalid standalone dataset');
    if(entries.some(entry=>entry.keys.includes(keys[0])))throw new Error(name+': duplicate feature '+keys[0]);
    entries.push(await inspectEntry(dir,name,keys,false));
  }
  if(!entries.length)throw new Error('No supported scientific datasets found. Select GeoAtlasData or its processed directory.');
  const countryFiles=await bundle(processed,'countries',['countries.u16']);
  let countries:CountryDomain|null=null;
  if(countryFiles){
    const domain=await loadExplorationDomain(countryFiles);
    if(domain.kind!=='countries')throw new Error('Expected country domain in countries folder');
    countries=domain;
  }
  return {entries,base,countries,features:FEATURES.filter(key=>entries.some(e=>e.keys.includes(key))),
    extras:EXTRA_IDS.filter(key=>entries.some(e=>e.keys.includes(key))),
    folders:[...entries.map(e=>e.folder),...(countries?['countries']:[])]};
}

export async function prepareLocalSelection(catalogue:LocalCatalogue,previous:DatasetStore,
  requested:readonly LocalFeature[],signal?:AbortSignal):Promise<DatasetStore>{
  signal?.throwIfAborted();
  const keys=new Set(requested);
  for(const key of keys)if(!catalogue.entries.some(e=>e.keys.includes(key)))throw new Error('Dataset not in library: '+key);
  let next=emptyStore();
  // Base stays pinned: it supplies eligibility and is cross-validated as a unit.
  // Every other entry is retained only if inspected or active.
  for(const entry of catalogue.entries){
    if(entry!==catalogue.base&&!entry.keys.some(key=>keys.has(key)))continue;
    signal?.throwIfAborted();
    const reused=previous.kind!=='demo'&&entry.manifests.every(m=>{
      const r=previous.rasters.get(m.id);
      return r?.manifest.sha256===m.sha256&&r.manifest.unit===m.unit;
    });
    if(reused){
      next={rasters:new Map([...next.rasters,...entry.manifests.map(m=>[m.id,previous.rasters.get(m.id)!] as const)])};
      continue;
    }
    const files=await entry.readFiles(signal);
    signal?.throwIfAborted();
    next=await importDatasets(next,files);
    signal?.throwIfAborted();
  }
  return next;
}
export async function openLocalLibrary(root:FileSystemDirectoryHandle):Promise<OpenedLocalLibrary>{
  const catalogue=await discoverLibrary(root);
  const initial=catalogue.features[0]??catalogue.extras[0];
  const store=await prepareLocalSelection(catalogue,emptyStore(),initial?[initial]:[]);
  let coastlineFile:File|null=null,coastlineWarning='';
  try{coastlineFile=await loadLocalCoastlineFile(root);}
  catch(error){coastlineWarning='Local coastline unavailable: '+(error instanceof Error?error.message:String(error));}
  return {catalogue,store,countries:catalogue.countries,folders:catalogue.folders,coastlineFile,coastlineWarning};
}

export async function loadLibraryNativeFiles(root:FileSystemDirectoryHandle,optional=false,includeRaw=true):Promise<File[]>{
  const processed=await directory(root,'processed')??root;
  const detail=await directory(processed,'detail');
  const files:File[]=[];
  async function collect(dir:FileSystemDirectoryHandle|null,names:readonly string[]){
    if(!dir)return;
    for(const name of names){
      try{files.push(await (await dir.getFileHandle(name)).getFile());}
      catch(error){if(!(error instanceof DOMException&&error.name==='NotFoundError'))throw error;}
    }
  }
  const coverNames=Object.values(COVER_NATIVE_FILES) as readonly string[];
  await collect(detail,Object.values(NATIVE_FILES).filter(name=>!coverNames.includes(name)));
  if(includeRaw){
    const raw=await directory(root,'raw');
    if(raw)await collect(await directory(raw,'land-cover'),coverNames);
  }
  if(!files.length&&!optional)throw new Error(!detail?'No prepared detail directory or original cover TIFFs.':'No prepared native detail TIFFs found.');
  return files;
}

// Optional source already downloaded by land.py. No extra download or
// analytical preprocessing is required. Failure must not block the library.
export async function loadLocalCoastlineFile(root:FileSystemDirectoryHandle):Promise<File|null>{
  const raw=await directory(root,'raw');
  const land=raw?await directory(raw,'land'):null;
  if(!land)return null;
  try{return await (await land.getFileHandle('ne_10m_land.geojson')).getFile();}
  catch(error){if(error instanceof DOMException&&error.name==='NotFoundError')return null;throw error;}
}
