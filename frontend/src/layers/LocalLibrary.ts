import { emptyStore, importDatasets, type DatasetStore } from './DatasetStore.ts';
import { loadExplorationDomain, type CountryDomain } from './ExplorationDomain.ts';
import { NATIVE_FILES, COVER_NATIVE_FILES } from './NativeTileModel.ts';
import { EXTRA_FEATURES } from '../features/ExtraFeatures.ts';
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
export async function loadLibrary(root:FileSystemDirectoryHandle):Promise<LoadedLibrary>{
  const processed=await directory(root,'processed')??root;
  const folders:string[]=[];
  let store=emptyStore();
  const terrain=await bundle(processed,'terrain',['land-relief.f32','land-fraction.f32','terrain-std.f32','terrain-range.f32']);
  const land=terrain?null:await bundle(processed,'land',['land-relief.f32','land-fraction.f32']);
  const elevation=terrain||land?null:await bundle(processed,'elevation',['relief.f32']);
  const base=terrain??land??elevation;
  if(base){
    store=await importDatasets(store,base);
    folders.push(terrain?'terrain':land?'land':'elevation');
  }
  for(const name of ['precipitation','temperature',...COVER_FOLDERS,...Object.values(EXTRA_FEATURES).map(f=>f.folder)]){
    const files=await bundle(processed,name,[name+'.f32']);
    if(files){store=await importDatasets(store,files);folders.push(name);}
  }
  if(!store.rasters.size)throw new Error('No supported scientific datasets found. Select GeoAtlasData or its processed directory.');
  const countryFiles=await bundle(processed,'countries',['countries.u16']);
  let countries:CountryDomain|null=null;
  if(countryFiles){
    const domain=await loadExplorationDomain(countryFiles);
    if(domain.kind!=='countries')throw new Error('Expected country domain in countries folder');
    countries=domain;folders.push('countries');
  }
  // Test imagery and experimental native detail are deliberately not auto-imported.
  return {store,countries,folders};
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
