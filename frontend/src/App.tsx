import {importScene,provenance,emptyProvenance,type Selection} from './features/Scene';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import WorldMap, { type Location } from './map/WorldMap';
import {dictionary} from './features/FeatureDictionary';
import TextureExportButton from './components/TextureExportButton';
import EvaluationPanel from './components/EvaluationPanel';
import {encodeSession,decodeSession,verifyReplay,type Metadata} from './features/EvaluationSession';
import ObservationPanel from './components/ObservationPanel';
import {importJsonPreset} from './features/JsonPreset';
import LocationInspector from './components/LocationInspector';
import {appliedClues,type InspectorValue} from './features/InspectorPresentation';
import {loadLandscapeDrafts,type LandscapePreset,type LandscapeLoadMode} from './features/LandscapePresets';
import {EXTRA_IDS,EXTRA_FEATURES,defaultExtras,extraRaster,validateExtras,unpackRGB,type ExtraId,type ExtraSetting} from './features/ExtraFeatures';
import { demoPoint, prepareDemoSelection, type DemoKey } from './layers/DemoLibrary';
import { requestDemoRasters } from './layers/DemoWorker';
import { TILE_SIZE, type RasterOverlay } from './layers/ReliefTiles';
import { COMPATIBILITY_PALETTE, compatibilityColor,combinedCompatibilityColor } from './layers/CompatibilityPalette';
import { GLOBAL_GRID } from './grid/GridDefinition';

import { FEATURES, feature, type FeatureId } from './features/FeatureRegistry';
import { PLANT_PROXIMITY,type PlantProximityId } from './features/PlantProximityFeatures';
import { switchPlantQuality } from './features/PlantQuality';
import { emptyStore, importDatasets, datasetFor, availableFeatures, landFractionFor, domainFor, type DatasetStore } from './layers/DatasetStore';
import type { EvaluatedParameter } from './features/Parameter';
import { defaultSettings, draftsFrom, parseObservation, applyDrafts, type ObservationDraft } from './features/ObservationSettings';
import { preferredInferenceMode,type InferenceMode } from './engine/Inference';
import {compilePlan} from './engine/InferencePlan';
import { NativeDetailClient } from './layers/NativeDetailClient';
import { tileInterpolationPlan, smoothSampler } from './layers/SmoothTiles';
import { librarySupported, chooseLibrary, rememberedLibrary, rememberLibrary, openLocalLibrary, prepareLocalSelection, loadLibraryNativeFiles, type LibraryHandle, type LoadedLibrary, type LocalCatalogue, type OpenedLocalLibrary } from './layers/LocalLibrary';
import { openRemoteLibrary } from './layers/RemoteLibrary';
import {resolveCatalogueRelease} from './layers/CatalogueRelease';
declare const __GEOATLAS_DEFAULT_RELEASE__: string;
import { DETAIL_MIN_ZOOM, DETAIL_MAX_ZOOM, tileIndices, nativeMinZoom, lockApplies, nativeAllowedForMode, type NativeFeature, type TileField } from './layers/NativeTileModel';
import { countryStatus, imageryStatus, imageryColor, intersectDomains, loadExplorationDomain, type CountryDomain, type ImageryDomain } from './layers/ExplorationDomain';

type Metric = FeatureId;
const initialMetric = FEATURES[0];
function blankSettings(){
  const settings=defaultSettings();
  for(const id of FEATURES) settings[id].enabled=false;
  return settings;
}
function escapeAttribution(value: string) {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, c => entities[c]);
}

export default function App() {
  const [location, setLocation] = useState<Location | null>(null);
  const [focusLocation,setFocusLocation]=useState<Location|null>(null);
  const [latitude,setLatitude]=useState('');
  const [longitude,setLongitude]=useState('');
  const [coordinateError,setCoordinateError]=useState('');
  const [status, setStatus] = useState('Loading basemap…');
  const [sidebar, setSidebar] = useState<'observations'|'data'|'location'|'evaluation'>('observations');
  const [store, setStore] = useState(emptyStore);
  const [catalogue,setCatalogue]=useState<LocalCatalogue|null>(null);
  const [coastlineFile,setCoastlineFile]=useState<File|null>(null);
  const [coastlineWarning,setCoastlineWarning]=useState('');
  const [clipCoast,setClipCoast]=useState(true);
  const selectionRequest = useRef<AbortController | null>(null);
  useEffect(() => () => selectionRequest.current?.abort(), []);
  const [locked,setLocked]=useState(false);
  const [smoothPreference, setSmooth] = useState(true);
  const [libraryHandle, setLibraryHandle] = useState<LibraryHandle | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(librarySupported);
  const [libraryMessage, setLibraryMessage] = useState('');
  const [libraryError, setLibraryError] = useState('');
  const [libraryFolders, setLibraryFolders] = useState<readonly string[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (!librarySupported()) return;
    void (async () => {
      try {
        const handle = await rememberedLibrary();
        if (cancelled) return;
        setLibraryHandle(handle);
        if (!handle) return;
        const permission = await handle.queryPermission({mode:'read'});
        if (cancelled) return;
        if (permission === 'granted') {
          const loaded = await openLocalLibrary(handle);
          if (cancelled) return;
          const detail = await autoNative(handle);
          if (cancelled) {detail.client?.dispose();return;}
          applyLoadedLibrary(loaded, detail.client, detail.message);
        } else {
          setLibraryMessage('Saved folder found. Click Open saved library to grant access.');
        }
      } catch (e) {
        if (!cancelled) setLibraryError(e instanceof Error ? e.message : 'Could not restore saved library');
      } finally {
        if (!cancelled) setLibraryLoading(false);
      }
    })();
    return () => {cancelled = true;};
  }, []);
  const [nativeClient, setNativeClient] = useState<NativeDetailClient | null>(null);
  const [useFixedStd, setUseFixedStd] = useState(false);
  useEffect(() => () => nativeClient?.dispose(), [nativeClient]);
  const [detailEnabled, setDetailEnabled] = useState(false);
  const [detailConnecting, setDetailConnecting] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [countries, setCountries] = useState<CountryDomain | null>(null);
  const [imagery, setImagery] = useState<ImageryDomain | null>(null);
  const [selectedCountries, setSelectedCountries] = useState<ReadonlySet<number>>(() => new Set());
  const [countryQuery, setCountryQuery] = useState('');
  const [restrictImagery, setRestrictImagery] = useState(false);
  const [showImagery, setShowImagery] = useState(false);
  const [domainLoading, setDomainLoading] = useState(false);
  const [domainError, setDomainError] = useState('');
  const [preview,setPreview]=useState<ReturnType<typeof parseObservation>|null>(null);
  const [metric, setMetric] = useState<Metric>(initialMetric);
  const [opacity, setOpacity] = useState(0.65);
  const [strategy,setStrategy]=useState<InferenceMode>(preferredInferenceMode);
  // 0 = off. This is a display preference, not part of applied observations.
  const [minimumCoverage,setMinimumCoverage]=useState(0);
  const [inferenceOpen,setInferenceOpen]=useState(true);
  const [evidenceSettingsOpen,setEvidenceSettingsOpen]=useState(false);
  const [mode, setMode] = useState<'relief' | 'compatibility' | 'combined' | 'coverage'>('relief');
  const [extraDrafts,setExtraDrafts]=useState(defaultExtras);
  const [extraApplied,setExtraApplied]=useState(defaultExtras);
  const [settings, setSettings] = useState(blankSettings);
  const [{scene,appliedScene},dispatchScene]=useReducer(provenance,emptyProvenance);
  const [drafts, setDrafts] = useState(() => draftsFrom(blankSettings()));
  const [filterError, setFilterError] = useState('');
  const [visible, setVisible] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const cell = location ? GLOBAL_GRID.coordinateToCell(location.lat, location.lon) : null;

  const isDemo = store.kind === 'demo';
  const available = useMemo(() => store.kind === 'demo' ? FEATURES : catalogue ? catalogue.features : availableFeatures(store), [store,catalogue]);
  const landFraction = landFractionFor(store);
  const activeFeature = feature(metric);
  const activeRaster = datasetFor(store, metric);
  const extraAvailable=useMemo(()=>store.kind === 'demo' ? EXTRA_IDS : catalogue ? catalogue.extras : EXTRA_IDS.filter(id=>extraRaster(store.rasters,id)),[store,catalogue]);
  const plan=useMemo(()=>compilePlan(store,settings,extraApplied,strategy),[store,settings,extraApplied,strategy]);
  const {applied,combined,extra:extraParameters}=plan;
  const dataBusy=loading||libraryLoading||domainLoading||detailConnecting;
  const hasData = available.length > 0 || extraAvailable.length>0;
  const syntheticPoint = isDemo && cell ? demoPoint(cell.row, cell.column) : null;
  const detailFields = useMemo(() => {
    const fields = mode === 'combined' || mode === 'coverage'
      ? plan.ranges : [{id:metric,weight:settings[metric].weight,target:preview??settings[metric].observation}];
    return fields.flatMap(({id,weight,target}) => {
      const raster = datasetFor(store,id);
      if(!raster)return [];
      let key: NativeFeature | undefined;
      if (id === 'elevation' && raster.manifest.id === 'etopo-2022-v1-60s-land-mean') key = 'elevation';
      else if (id === 'precipitation' || id === 'temperature') key = id;
      else if (id === 'variability' && useFixedStd) key = 'variability';
      else if (id==='treeCover'||id==='bareCover'||id==='grassCover'||id==='cropCover'||id==='shrubCover'||id==='builtUpCover') key=id;
      const native = key && nativeAllowedForMode(key,mode) && nativeClient?.keys.has(key) ? key : undefined;
      return [{id,raster,native,weight,observation:target}];
    });
  }, [store, plan, settings, metric, mode, preview, nativeClient, useFixedStd]);
  const analyticalOnly=lockApplies(locked,mode);
  const smooth=smoothPreference&&!analyticalOnly;
  const useDetail = !analyticalOnly && !isDemo && detailEnabled && !showImagery && nativeClient !== null &&
    detailFields.some(f => f.native !== undefined);
  const metricName = activeFeature.label;
  const parameter=useMemo(()=>mode==='compatibility'&&activeRaster
    ? activeFeature.bind(activeRaster,preview??settings[metric].observation):null,
    [mode,activeRaster,activeFeature,preview,settings,metric]);
  const index = cell ? GLOBAL_GRID.cellToIndex(cell.row, cell.column) : null;
  const fraction = index !== null && landFraction ? landFraction.values[index] : null;
  const domain = index === null ? null : domainFor(store, index);
  const countryValue = index === null ? undefined : countries?.values[index];
  const selectedCountry = countries?.countries.find(c => c.value === countryValue);
  const eligibility = useMemo(() => (i: number, includeImagery = true) => intersectDomains(
    domainFor(store, i), countryStatus(countries, selectedCountries, i),
    includeImagery && restrictImagery ? imageryStatus(imagery, i) : null,
  ), [store, countries, selectedCountries, imagery, restrictImagery]);
  const eligible = index === null ? null : eligibility(index);
  const imageryAtLocation = index === null || !imagery ? null : imageryStatus(imagery, index);
  const score = index !== null && parameter && eligible === 'inside' ? parameter.scoreAt(index) : null;
  const inspection=index!==null&&eligible==='inside'&&applied.length?plan.inspect(index):null;
  const result=inspection?.result??null;
  const overlay = useMemo<RasterOverlay | null>(() => {
    if (!visible) return null;
    const domainSources = [
      ...(landFraction ? [landFraction.manifest.sourceName] : []),
      ...(countries && selectedCountries.size ? [countries.sourceName] : []),
      ...(imagery && restrictImagery ? [imagery.sourceName] : []),
    ];
    if (showImagery && imagery) return {
      attribution: [...new Set([imagery.sourceName, ...domainSources])].map(escapeAttribution).join(' · '),
      colorAt: i => eligibility(i, false) === 'outside' ? [0,0,0,0] :
        eligibility(i, false) === 'unknown' ? imageryColor('unknown') : imageryColor(imageryStatus(imagery, i)),
    };
    if (((mode === 'combined' || mode === 'coverage') ? combined.observationCount === 0 : !activeRaster)) return null;
    const eligibleSample = (p: EvaluatedParameter) => (i: number) => eligibility(i) === 'inside' ? p.scoreAt(i) : null;
    // Sample each clue before combining at every zoom. Interpolating a joint
    // score would smear occurrence evidence and obscure differing resolutions.
    let smoothLayer: RasterOverlay['smooth'];
    if (smooth && mode === 'combined') {
      smoothLayer = {
        strategy,
        minimumCoverage,
        fields: applied.map(p=>({sample:eligibleSample(p.parameter),weight:p.weight,discrete:p.discrete})),
        palette: compatibilityColor,
      };
    } else if (smooth && mode !== 'coverage') {
      smoothLayer = {
        sample: i => {
          if (eligibility(i) !== 'inside') return null;
          if (mode === 'compatibility') return parameter?.scoreAt(i) ?? null;
          const raw = activeRaster?.values[i] ?? NaN;
          return Number.isFinite(raw) ? raw : null;
        },
        palette: mode === 'relief' ? activeFeature.rawColor : compatibilityColor,
      };
    }
    return {
      smooth: smoothLayer,
      detail: useDetail && nativeClient ? {
        minZoom: DETAIL_MIN_ZOOM, maxZoom: DETAIL_MAX_ZOOM,
        loadTile: (z,x,y,signal) => {
          signal.throwIfAborted();
          const indices = tileIndices(z,x,y);
          const mask = new Uint8Array(indices.length);
          for (let i=0;i<indices.length;i++) {
            const status=eligibility(indices[i]);
            mask[i]=status==='inside'?1:status==='outside'?0:2;
          }
          const interpolation=smooth&&mode!=='coverage'?tileInterpolationPlan(z,x,y):null;
          const fields: TileField[] = detailFields.map(f => {
            const coarse = new Float32Array(indices.length);
            const native=f.native&&z>=nativeMinZoom(f.native)?f.native:undefined;
            const interpolate=smooth&&mode!=='coverage'&&!native;
            const scoreMode=interpolate&&mode!=='relief';
            if (!native) {
              if (interpolate) {
                const evaluator=mode==='compatibility'?parameter:plan.ranges.find(o=>o.id===f.id)?.parameter;
                const cache=new Map<number,number|null>();
                const sample=(i:number)=>{
                  if(!cache.has(i))cache.set(i,eligibility(i)==='inside'?(scoreMode?(evaluator?.scoreAt(i)??null):(Number.isFinite(f.raster.values[i])?f.raster.values[i]:null)):null);
                  return cache.get(i)!;
                };
                for(let r=0;r<TILE_SIZE;r++)for(let c=0;c<TILE_SIZE;c++){
                  coarse[r*TILE_SIZE+c]=interpolation!.sample(sample,r,c)??NaN;
                }
              } else for(let i=0;i<indices.length;i++)coarse[i]=f.raster.values[indices[i]];
            }
            return {id:f.id,weight:f.weight,observation:f.observation,native,coarse,coarseIsScore:scoreMode};
          });
          const extraScores=(mode==='combined'||mode==='coverage')?extraParameters.map(p=>{
            const values=new Float32Array(indices.length);
            const cache=new Map<number,number|null>();
            const sample=(i:number)=>{
              if(!cache.has(i))cache.set(i,eligibility(i)==='inside'?p.parameter.scoreAt(i):null);
              return cache.get(i)!;
            };
            if(smooth&&mode==='combined'&&!p.discrete){
              for(let r=0;r<TILE_SIZE;r++)for(let c=0;c<TILE_SIZE;c++)
                values[r*TILE_SIZE+c]=interpolation!.sample(sample,r,c)??NaN;
            }else for(let i=0;i<indices.length;i++)values[i]=sample(indices[i])??NaN;
            return {values,weight:p.weight};
          }):[];
          return nativeClient.render({z,x,y,mode,strategy,minimumCoverage,fields,extraScores,eligibility:mask,maskLand:Boolean(landFraction&&nativeClient.keys.has('land')),hasLandDomain:Boolean(landFraction),smooth:smooth&&mode!=='coverage'},signal);
        },
      } : undefined,
      attribution: Array.from(new Set((mode === 'combined' || mode === 'coverage'
        ? plan.ranges.map(o=>datasetFor(store,o.id))
        : [activeRaster]).filter(r => r !== undefined).map(r => r.manifest.sourceName).concat(domainSources,mode==='combined'||mode==='coverage'?extraParameters.map(p=>extraRaster(store.rasters,p.id)!.manifest.sourceName):[]))).map(escapeAttribution).join(' · '),
      colorAt: index => {
        const status = eligibility(index);
        if (status === 'outside') return [0, 0, 0, 0];
        if (status === 'unknown') return [190, 160, 90, 180];
        if (mode === 'combined' || mode === 'coverage') {
          const result = combined.evaluateAt(index);
          const unknown=landFraction?[156,156,156,255] as const:[0,0,0,0] as const;
          if(mode==='combined')return combinedCompatibilityColor(result,minimumCoverage,unknown);
          return result.coverage===null?unknown:compatibilityColor(result.coverage);
        }
        if (mode === 'compatibility' && parameter) {
          const s = parameter.scoreAt(index);
          return s === null && landFraction ? [156, 156, 156, 255] : compatibilityColor(s);
        }
        const raw = activeRaster?.values[index] ?? NaN;
        if (!Number.isFinite(raw)) return landFraction ? [156, 156, 156, 255] : [0, 0, 0, 0];
        return activeFeature.rawColor(raw);
      },
    };
  }, [activeRaster, visible, mode, parameter, landFraction, activeFeature, combined, store, settings, countries, selectedCountries, imagery, restrictImagery, showImagery, eligibility, useDetail, nativeClient, detailFields, smooth, plan,applied,extraParameters,strategy,minimumCoverage]);
  const displayedValue = location && overlay?.smooth
    ? smoothSampler(GLOBAL_GRID, overlay.smooth)(location.lat, location.lon) : null;

  // Inspection uses the same bound parameters and applied settings as inference.
  const inspectorValues:InspectorValue[]=[];

  if(index!==null&&domain!=='outside'){
    for(const id of available){
      const f=feature(id),raster=datasetFor(store,id);
      const raw=syntheticPoint?syntheticPoint(id):raster?.values[index];
      const status=!syntheticPoint&&!raster?'unloaded':typeof raw==='number'&&Number.isFinite(raw)?'known':'missing';
      const value=status==='unloaded'?'Not loaded':status==='known'?f.formatValue(raw!):'No data';
      inspectorValues.push({id,label:f.label,category:f.category,status,value});
    }
    for(const id of extraAvailable){
      const f=EXTRA_FEATURES[id],raster=extraRaster(store.rasters,id);
      const raw=syntheticPoint?syntheticPoint(id):raster?.values[index];
      const rgb=id==='soilColour'&&typeof raw==='number'?unpackRGB(raw):null;
      const status=!syntheticPoint&&!raster?'unloaded':(id==='soilColour'?rgb!==null:raw===1)?'known':'missing';
      const value=status==='unloaded'?'Not loaded':id==='soilColour'?(rgb?'RGB '+rgb.join(', '):'No data'):raw===1?'Recorded presence':'Unknown (no record)';
      inspectorValues.push({id,label:f.label,category:f.category,status,value});
    }
  }
  const inspectorClues=inspection?appliedClues(inspection,inspectorValues,id=>{
    const unit=feature(id as FeatureId).unit;
    return unit==='1'?'':' '+unit;
  }):[];

  async function withSelectedLayers(keys: readonly DemoKey[], apply: (next: DatasetStore) => void, demo=isDemo) {
    selectionRequest.current?.abort();
    const request = new AbortController();
    selectionRequest.current = request;
    setLoading(true);
    setFilterError('');
    setLibraryError('');
    try {
      const next = demo
        ? await prepareDemoSelection(store, keys, missing => requestDemoRasters(missing, request.signal))
        : catalogue ? await prepareLocalSelection(catalogue,store,keys.filter((key):key is Exclude<DemoKey,'land'>=>key!=='land'),request.signal)
        : store;
      request.signal.throwIfAborted();
      apply(next);
    } catch (e) {
      if (!request.signal.aborted) {
        const message = e instanceof Error ? e.message : 'Selected layer loading failed';
        setFilterError(message);
        setLibraryError(message);
      }
    } finally {
      if (!request.signal.aborted) {
        selectionRequest.current = null;
        setLoading(false);
      }
    }
  }

  function inspectFeature(next:Metric, view:'relief'|'compatibility') {
    if(dataBusy||selectionRequest.current)return;
    let target:typeof preview=null;
    try { if(view==='compatibility') target=parseObservation(next,drafts[next]); }
    catch(e){setFilterError(e instanceof Error?e.message:'Invalid target');return;}
    const show = () => { setPreview(target); setFilterError(''); setMetric(next); setMode(view); setShowImagery(false); setVisible(true); };
    if (!isDemo&&!catalogue) { show(); return; }
    const active=plan.ranges.map(o=>o.id);
    const extras=plan.extra.map(o=>o.id);
    void withSelectedLayers([next, ...active, ...extras], library => { setStore(library); show(); });
  }

  function updateDraft(m: Metric, patch: Partial<ObservationDraft>) {
    setDrafts(old => ({ ...old, [m]: { ...old[m], ...patch } }));
    setFilterError('');
  }

  function setSelection(next:Selection){
    setDrafts(next.drafts);setExtraDrafts(next.extraDrafts);setFilterError('');
  }
  function loadScene(source:string){
    const next=importScene(source,available,extraAvailable);
    setSelection(next);dispatchScene({type:'draft',scene:next.scene});
  }

  function loadLandscape(preset:LandscapePreset,mode:LandscapeLoadMode){
    try{
      const next=loadLandscapeDrafts(preset,drafts,available,mode);
      setDrafts(next);dispatchScene({type:'preset'});
      if(mode==='replace')setExtraDrafts(old=>Object.fromEntries(EXTRA_IDS.map(id=>[id,{...old[id],enabled:false}])) as typeof old);
      setFilterError('');
    }catch(error){setFilterError(error instanceof Error?error.message:'Could not load landscape preset');}
  }

  function loadJsonPreset(text:string){
    const next=importJsonPreset(text,drafts,extraDrafts,available,extraAvailable);
    setSelection(next);dispatchScene({type:'preset'});
    return {name:next.name,count:next.count};
  }

  function updatePlantQuality(from:PlantProximityId,to:PlantProximityId){
    dispatchScene({type:'preset'});
    setDrafts(old=>switchPlantQuality(old,from,to,available));
    setFilterError('');
  }

  function updateExtra(id:ExtraId,patch:Partial<ExtraSetting>){setExtraDrafts(old=>({...old,[id]:{...old[id],...patch}}));setFilterError('');}

  function resetObservations(nextMetric = available[0] ?? initialMetric) {
    dispatchScene({type:'clear'});
    setExtraDrafts(defaultExtras());setExtraApplied(defaultExtras());
    const initial = blankSettings();
    setSettings(initial); setDrafts(draftsFrom(initial)); setPreview(null); setMetric(nextMetric);
    setMode('relief'); setShowImagery(false); setFilterError('');
  }

  const evaluationInput=useMemo(()=>({plan,grid:plan.grid,applied,eligibility,
    land:landFraction?.values,minimumCoverage}),[plan,applied,eligibility,landFraction,minimumCoverage]);
  const sessionContext={store,catalogue,countries,imagery,available,extraAvailable};
  function replaySession(text:string,done:(meta:Metadata)=>void){
    const session=decodeSession(text,sessionContext);
    const {policy,meta,preset}=session;
    applySelection(preset.drafts,preset.extraDrafts,prepared=>{
      verifyReplay(session,prepared);
      dispatchScene({type:'restore',scene:session.scene});
      setDrafts(preset.drafts);setExtraDrafts(preset.extraDrafts);
      setStrategy(policy.strategy);setMinimumCoverage(policy.minimumCoverage);
      setLocked(policy.locked);setSmooth(policy.smooth);
      setDetailEnabled(policy.detail);setUseFixedStd(policy.fixedStd);
      setSelectedCountries(session.selected);setRestrictImagery(session.restrict);
      setLocation(meta.truth);
      done(meta);
    },policy.strategy);
  }

  function applyObservation() {
    try {
      applySelection(drafts,extraDrafts,()=>dispatchScene({type:'commit',scene}));
    } catch (e) {
      setFilterError(e instanceof Error ? e.message : 'Invalid observation range');
    }
  }

  function applySelection(input:typeof drafts,extraInput:typeof extraDrafts,committed?:(prepared:ReturnType<typeof compilePlan>)=>void,mode:InferenceMode=strategy){
      const next = applyDrafts(input, settings, available);
      const selectedPlantTaxa=new Set<string>();
      for(const [key,p] of Object.entries(PLANT_PROXIMITY)){
        if(!next[key as FeatureId].enabled)continue;
        if(selectedPlantTaxa.has(p.taxon)||(extraAvailable.includes(p.taxon)&&extraInput[p.taxon].enabled))
          throw new Error('Choose only one '+p.label+' clue: strict, extended or recorded occurrences.');
        selectedPlantTaxa.add(p.taxon);
      }
      const apply = (library: DatasetStore) => {
        if(available.some(id=>next[id].enabled&&!datasetFor(library,id)) ||
           extraAvailable.some(id=>extraInput[id].enabled&&!extraRaster(library.rasters,id)))
          throw new Error('Missing selected dataset');
        const extras = validateExtras(extraInput, library.rasters);
        // Verify all bindings before publishing any part of the selection.
        const prepared=compilePlan(library,next,extras,mode);
        committed?.(prepared);
        setPreview(null);
        setStore(library);
        setSettings(next); setExtraApplied(extras);
        setMode('combined');
        setVisible(true); setShowImagery(false); setFilterError('');
      };
      if (isDemo||catalogue) {
        const active = available.filter(id => next[id].enabled);
        const extras = extraAvailable.filter(id => extraInput[id].enabled);
        void withSelectedLayers([...active, ...extras], apply);
      } else apply(store);
  }

  async function autoNative(handle:LibraryHandle):Promise<{client:NativeDetailClient|null;message:string}>{
    try {
      const files=await loadLibraryNativeFiles(handle,true);
      if(!files.length)return {client:null,message:'No finer rasters found; using 0.1° data.'};
      try{const client=await NativeDetailClient.open(files);return {client,message:client.warnings.length?'Some finer sources unavailable; their overviews are retained: '+client.warnings.join(' · '):''};}
      catch(error){
        const prepared=await loadLibraryNativeFiles(handle,true,false);
        if(prepared.length&&prepared.length<files.length)return {client:await NativeDetailClient.open(prepared),message:'Original vegetation detail could not open; prepared detail retained: '+(error instanceof Error?error.message:String(error))};
        throw error;
      }
    } catch(e) {return {client:null,message:'Finer data unavailable: '+(e instanceof Error?e.message:String(e))};}
  }

  function applyLoadedLibrary(loaded: LoadedLibrary|OpenedLocalLibrary, detail:NativeDetailClient|null=null, detailMessage='') {
    setStore(loaded.store);
    setCatalogue('catalogue' in loaded?loaded.catalogue:null);
    setCoastlineFile('coastlineFile' in loaded?loaded.coastlineFile:null);
    setCoastlineWarning('coastlineWarning' in loaded?loaded.coastlineWarning:'');
    setClipCoast(loaded.store.kind!=='demo');
    setCountries(loaded.countries);
    setSelectedCountries(new Set());
    setCountryQuery('');
    setImagery(null);
    setRestrictImagery(false);
    setNativeClient(detail);
    setDetailEnabled(Boolean(detail));
    setUseFixedStd(false);
    setSmooth(true);
    setLibraryFolders(loaded.folders);
    setSidebar('observations');
    setLibraryMessage('catalogue' in loaded?'Library indexed. Selected layers are checksum-verified on demand.':'Library loaded and validated.');
    setError(''); setDomainError(''); setDetailError(detailMessage);
    resetObservations(availableFeatures(loaded.store)[0] ?? initialMetric);
    setVisible(true);
  }

  async function openPublishedLibrary(){
    selectionRequest.current?.abort();
    const request=new AbortController();
    selectionRequest.current=request;
    setLibraryLoading(true);setLibraryError('');
    try{
      const release=resolveCatalogueRelease(window.location.search,__GEOATLAS_DEFAULT_RELEASE__);
      const url=new URL('catalogue/'+release+'/catalogue.json',document.baseURI);
      const loaded=await openRemoteLibrary(url,request.signal);
      request.signal.throwIfAborted();
      applyLoadedLibrary(loaded,null,'Published overview: 0.1° data; native detail requires a local library.');
      setLibraryMessage('Published release '+loaded.catalogue.release+' opened. Other observations download on Apply or inspection.');
    }catch(error){
      if(!request.signal.aborted)setLibraryError('Could not open published data: '+(error instanceof Error?error.message:String(error)));
    }finally{
      if(selectionRequest.current===request){selectionRequest.current=null;setLibraryLoading(false);}
    }
  }

  async function openLibrary(saved: boolean) {
    setLibraryLoading(true); setLibraryError(''); setLibraryMessage('');
    try {
      const handle = saved ? libraryHandle : await chooseLibrary();
      if (!handle) throw new Error('No saved library');
      if (saved && await handle.requestPermission({mode:'read'}) !== 'granted') {
        throw new Error('Folder permission was not granted');
      }
      const loaded = await openLocalLibrary(handle);
      const detail=await autoNative(handle);
      applyLoadedLibrary(loaded,detail.client,detail.message);
      setLibraryHandle(handle);
      try { await rememberLibrary(handle); }
      catch { setLibraryMessage('Library loaded for this session; browser could not save the folder handle.'); }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setLibraryError(e instanceof Error ? e.message : 'Library import failed');
    } finally {setLibraryLoading(false);}
  }

  async function forgetLibrary() {
    try {
      await rememberLibrary(null);
      setLibraryHandle(null);
      setLibraryMessage('Saved folder forgotten. Loaded data remains available this session.');
      setLibraryError('');
    } catch (e) {setLibraryError(e instanceof Error ? e.message : 'Could not forget saved folder');}
  }

  function loadDemo(){
    void withSelectedLayers([initialMetric], demo => {
      applyLoadedLibrary({store:demo,countries:null,folders:[]});
      setLibraryMessage('Demo loaded. Additional synthetic layers are generated on demand.');
    },true);
  }

  function clearObservations(){
    dispatchScene({type:'clear'});
    setExtraDrafts(defaultExtras());setExtraApplied(defaultExtras());
    const initial=blankSettings();
    setSettings(initial);setDrafts(draftsFrom(initial));
    setMode('combined');setShowImagery(false);setFilterError('');
    if (isDemo||catalogue) void withSelectedLayers([],setStore);
  }

  async function importFiles(files: File[]) {
    setLoading(true); setError('');
    try {
      const next = await importDatasets(store, files);
      setStore(next);
      const sourcesChanged=[...store.rasters].some(([id,r])=>next.rasters.get(id)?.manifest.sha256!==r.manifest.sha256);
      if(catalogue||isDemo||sourcesChanged){
        setNativeClient(null);
        setDetailEnabled(false);
        setCoastlineFile(null);
        setCoastlineWarning('');
      }
      setCatalogue(null);
      setLibraryFolders([]);
      if(catalogue){setLibraryMessage('Manual import mode: currently loaded rasters retained; reopen the folder to restore on-demand discovery.');}
      if(isDemo){setCountries(null);setSelectedCountries(new Set());setImagery(null);setRestrictImagery(false);setLibraryMessage('Real dataset loaded.');}
      const replaced=plan.applied.some(o=>next.rasters.get(o.dataset.id)?.manifest.sha256!==o.dataset.sha256);
      if (isDemo || catalogue || replaced || plan.ranges.some(o=>!datasetFor(next,o.id)) || files.length === 3 || files.length === 5 || !hasData || !next.rasters.has(activeRaster?.manifest.id ?? '')) {
        resetObservations(availableFeatures(next)[0] ?? initialMetric);
      }
      setVisible(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dataset import failed');
    } finally { setLoading(false); }
  }

  async function importNative(files: File[], fromLibrary = false) {
    if(isDemo)return;
    setDetailConnecting(true); setDetailError('');
    try {
      if (fromLibrary) {
        if (!libraryHandle || await libraryHandle.requestPermission({mode:'read'}) !== 'granted')
          throw new Error('Folder permission was not granted');
        files = await loadLibraryNativeFiles(libraryHandle);
      }
      const client = await NativeDetailClient.open(files);
      setNativeClient(client); setDetailEnabled(true);
      setDetailError(client.warnings.join(' · '));
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : 'Detail file import failed');
    } finally { setDetailConnecting(false); }
  }

  async function importDomain(files: File[]) {
    if(isDemo)return;
    setDomainLoading(true); setDomainError('');
    try {
      const loaded = await loadExplorationDomain(files);
      if (loaded.kind === 'countries') {
        setCountries(loaded); setSelectedCountries(new Set()); setCountryQuery('');
      } else {
        setImagery(loaded); setRestrictImagery(false); setShowImagery(true); setVisible(true);
      }
    } catch (e) {
      setDomainError(e instanceof Error ? e.message : 'Domain import failed');
    } finally { setDomainLoading(false); }
  }

  return <div className="app">
    <header><div><h1>GeoAtlas</h1><p>Geographic inference & exploration</p></div><span className="version">v1.0.0</span></header>
    <main>
      <aside>
        <div className="sidebar-tabs" role="group" aria-label="Workspace">
          {(['observations','data','location','evaluation'] as const).map(tab=><button type="button" key={tab} aria-pressed={sidebar===tab}
            onClick={()=>setSidebar(tab)}>{tab==='observations'?'Observations':tab==='data'?'Data & map':tab==='location'?'Location':'Evaluation'}</button>)}
        </div>
        {isDemo&&<div className="demo-warning" role="status">DEMO · synthetic values, not real geography</div>}
        {loading && selectionRequest.current && <p role="status">{isDemo?'Preparing synthetic layers…':'Loading selected scientific layers…'}</p>}
        <div hidden={sidebar!=='observations'}>
          {!hasData?<section className="start-panel"><h2>Start exploring</h2>
            <p className="muted">Open the scientific catalogue to start. Local libraries and the synthetic demo are alternatives.</p>
            <button type="button" className="primary-button" disabled={dataBusy} onClick={()=>void openPublishedLibrary()}>Open scientific catalogue</button>
            <button type="button" disabled={dataBusy} onClick={()=>void (librarySupported()?openLibrary(Boolean(libraryHandle)):Promise.resolve(setSidebar('data')))}>Open local dataset library</button>
            <button type="button" disabled={dataBusy} onClick={loadDemo}>Load demo datasets</button>
            {libraryError&&<p className="error">{libraryError}</p>}
          </section>:<>
            <div className="quick-map">
              <button type="button" aria-pressed={mode==='combined'&&!showImagery} onClick={()=>{setMode('combined');setShowImagery(false);setVisible(true);}}>Combined heatmap</button>
              <button type="button" aria-pressed={mode==='coverage'&&!showImagery} onClick={()=>{setMode('coverage');setShowImagery(false);setVisible(true);}}>Evidence</button>
            </div>
            {strategy!=='geometric'&&<div className="active-coverage-filter"><small>Matching: Average (arithmetic)</small><button type="button" onClick={()=>setStrategy('geometric')}>Reset</button><button type="button" onClick={()=>{setSidebar('data');setInferenceOpen(true);}}>Edit</button></div>}
            {minimumCoverage>0&&<div className="active-coverage-filter">
              <small>Evidence filter: ≥ {Math.round(minimumCoverage*100)}%{mode!=='combined'?' (combined only)':''}</small>
              <button type="button" onClick={()=>setMinimumCoverage(0)} aria-label="Turn off minimum evidence coverage">Off</button>
              <button type="button" onClick={()=>{setSidebar('data');setInferenceOpen(true);setEvidenceSettingsOpen(true);}}>Edit</button>
            </div>}
            <div className="quick-opacity"><label htmlFor="quick-opacity">Overlay {Math.round(opacity*100)}%</label><input id="quick-opacity" type="range" min="0" max="1" step="0.05" value={opacity} onChange={e=>setOpacity(Number(e.target.value))}/></div>
            <ObservationPanel scene={scene} appliedScene={appliedScene} onSceneLoad={loadScene} onSelection={setSelection} available={available} extraAvailable={extraAvailable} extraDrafts={extraDrafts} extraApplied={extraApplied} onExtraPatch={updateExtra} drafts={drafts} settings={settings} inspected={metric}
              onPatch={updateDraft} onLandscapeLoad={loadLandscape} onJsonLoad={loadJsonPreset} onPlantQuality={updatePlantQuality} onInspect={inspectFeature} onApply={applyObservation} onClear={clearObservations} error={filterError}
              disabled={dataBusy}/>
          </>}
        </div>
        <div hidden={sidebar!=='data'}>
          {libraryMessage && <p className="muted" role="status">{libraryMessage}</p>}
          {libraryError && <p className="error" role="alert">{libraryError}</p>}
          <details className="workspace-group" open={!hasData}>
            <summary>Scientific library<small>{libraryLoading?'Loading…':isDemo?'Demo':catalogue?.release??(hasData?'Loaded':'Choose data')}</small></summary>
          <div className="library-controls">
            <button type="button" className="primary-button" disabled={dataBusy} onClick={()=>void openPublishedLibrary()}>Open published datasets</button>
            {catalogue?.release&&<small>Published release: {catalogue.release} · {catalogue.attributionUrl&&<a href={catalogue.attributionUrl} target="_blank" rel="noreferrer">Source attribution</a>}</small>}
          </div>
          {librarySupported() && <div className="library-controls">
            <button type="button" className="primary-button" disabled={dataBusy}
              onClick={() => void openLibrary(Boolean(libraryHandle))}>
              {libraryLoading ? 'Loading library…' : libraryHandle ? 'Open saved library' : 'Choose dataset folder'}
            </button>
            {libraryHandle && <>
              <small>Saved folder: {libraryHandle.name}</small>
              <button type="button" disabled={dataBusy} onClick={() => void openLibrary(false)}>Choose another folder</button>
              <button type="button" disabled={dataBusy} onClick={() => void forgetLibrary()}>Forget saved folder</button>
            </>}
          </div>}
          {!librarySupported() && <p className="muted">Remembered folders require a compatible browser (e.g. desktop Chrome or Edge). Use individual imports below.</p>}
          <details className="advanced-settings local-library-help"><summary>Local library help</summary>
          <p className="muted">Choose GeoAtlasData (or its processed folder) once. The catalogue is discovered from manifests; scientific arrays load when selected. The terrain bundle and country domain remain available. Files stay on your computer.</p>
          </details>
          </details>
          {hasData && <>
          <details className="workspace-group" open>
            <summary>Map display<small>{!visible?'Hidden':showImagery?'Test coverage':({relief:'Raw',compatibility:'Preview',combined:'Combined',coverage:'Coverage'})[mode]+' · '+Math.round(opacity*100)+'%'}</small></summary>
            <label className="check-label"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)}/> Show overlay</label>
            <label htmlFor="opacity">Opacity: {Math.round(opacity * 100)}%</label>
            <input id="opacity" type="range" min="0" max="1" step="0.05" value={opacity} onChange={e => setOpacity(Number(e.target.value))}/>
            <div className="view-switch" role="group" aria-label="Map view">
              <button type="button" disabled={dataBusy} aria-pressed={!showImagery && mode === 'relief'} onClick={() => {inspectFeature(metric,'relief');}}>Raw values</button>
              <button type="button" disabled={dataBusy} aria-pressed={!showImagery && mode === 'compatibility'} onClick={() => {inspectFeature(metric,'compatibility');}}>Single preview</button>
              <button type="button" disabled={dataBusy} aria-pressed={!showImagery && mode === 'combined'} onClick={() => {setShowImagery(false); setMode('combined'); setVisible(true);}}>Combined</button>
              <button type="button" disabled={dataBusy} aria-pressed={!showImagery && mode === 'coverage'} onClick={() => {setShowImagery(false); setMode('coverage'); setVisible(true);}}>Evidence coverage</button>
            </div>
            <label className="check-label"><input type="checkbox" checked={locked} onChange={e=>setLocked(e.target.checked)}/> Lock Combined and Evidence to discrete 0.1° cells at every zoom</label>
            <div className="view-switch" role="group" aria-label="Map rendering">
              <button type="button" disabled={analyticalOnly} aria-pressed={smooth} onClick={()=>setSmooth(true)}>Smooth map</button>
              <button type="button" disabled={analyticalOnly} aria-pressed={!smooth} onClick={()=>setSmooth(false)}>Discrete cells</button>
            </div>
            <label className="check-label"><input type="checkbox" checked={clipCoast} disabled={!isDemo&&!landFraction} onChange={e=>setClipCoast(e.target.checked)}/> Clip heatmap to coastline{isDemo?' (demo preview)':''}</label>
            {coastlineWarning&&<p className="muted">{coastlineWarning}</p>}
            <TextureExportButton overlay={overlay} disabled={dataBusy || showImagery}
              layer={(isDemo ? 'demo-' : '') + (mode === 'relief' || mode === 'compatibility' ? mode + '-' + metric : mode)}
              release={catalogue?.release} />
            <details className="advanced-settings"><summary>Resolution and map colours</summary>
            <p className="muted">{useDetail?'Native zoom available: '+detailFields.filter(f=>f.native).map(f=>feature(f.id).label+' (z'+nativeMinZoom(f.native!)+')').join(', ')+'. Other clues remain coarse.':isDemo?'Demo uses artificial 0.1° cells.':'0.1° overview; no active finer source.'}</p>
            {!isDemo&&detailError&&<p className="muted">{detailError}</p>}
            <p className="muted">{analyticalOnly ? 'Evaluation lock active. Raw and Single retain exploration settings.' : smooth ? 'Smooth interpolation of 0.1° data; does not increase scientific resolution. Evidence coverage and eligibility masks remain discrete.' : 'Discrete scientific samples; finer sources are used automatically when available.'}</p>
              <p className="muted">Scores are not probabilities. Grey indicates unknown evidence on land. Transparent cells may be outside the domain, missing data or below the coverage threshold.</p>
            <p className="muted">{isDemo?'Artificial data; clipping is a visual preview only.':landFraction?'Street-map water geometry clips the display when available. Coarse land eligibility still controls inference; clipping cannot restore missing scientific data.':'No land domain loaded. Coastline clipping is disabled to preserve unmasked source values.'}</p>
            </details>
          </details>
          <details className="workspace-group" open={inferenceOpen} onToggle={e=>setInferenceOpen(e.currentTarget.open)}>
            <summary>Inference settings<small>{(strategy==='geometric'?'Intersection':'Average')+(minimumCoverage?' · ≥'+Math.round(minimumCoverage*100)+'%':'')}</small></summary>
            <label className="combine-clues">Combine clues<select value={strategy} onChange={e=>setStrategy(e.target.value as InferenceMode)}><option value="geometric">Intersection (geometric)</option><option value="arithmetic">Average (arithmetic)</option></select></label>
            <p className="muted">{strategy==='geometric'?'Known zero vetoes the match; weak clues reduce it strongly. Unknown evidence is reported separately.':'Strong clues can compensate for weak matches. Unknown evidence is reported separately.'}</p>
            <details className="evidence-settings" open={evidenceSettingsOpen} onToggle={event=>setEvidenceSettingsOpen(event.currentTarget.open)}>
              <summary>Minimum evidence coverage <strong>{minimumCoverage===0?'Off':Math.round(minimumCoverage*100)+'%'}</strong></summary>
              <p className="muted">Not every location contains data for every observation. Scientific datasets have different geographical coverage and missing values. Evidence coverage is the share of selected observation weight with known values at a location, not the chance of a match.</p>
              <label htmlFor="minimum-coverage">Required coverage: {minimumCoverage===0?'Any (filter off)':Math.round(minimumCoverage*100)+'%'}</label>
              <input id="minimum-coverage" type="range" min="0" max="100" step="5" value={Math.round(minimumCoverage*100)} onChange={event=>setMinimumCoverage(Number(event.target.value)/100)}/>
              <div className="evidence-choices" role="group" aria-label="Coverage shortcuts">{[0,.5,.75,1].map(value=><button type="button" key={value} aria-pressed={minimumCoverage===value} onClick={()=>setMinimumCoverage(value)}>{value===0?'Off':Math.round(value*100)+'%'}</button>)}</div>
              <p className="muted">Only the combined heatmap is filtered. Locations below the threshold have no heatmap colour; their scores are unchanged. The Evidence map remains unfiltered. Missing evidence is not a mismatch. Known values can still be uncertain or biased.</p>
            </details>
          </details>
          </>}
          <details className="workspace-group">
            <summary>Search area<small>{(selectedCountries.size?selectedCountries.size+' selected':'All countries')+(restrictImagery?' · test mask':'')}</small></summary>
          {!countries&&<p className="muted">{isDemo?'Country restrictions are unavailable in the demo.':'Open a library or import countries in Advanced settings.'}</p>}
          {countries && <>
            <label htmlFor="country-search">Find countries / territories</label>
            <input id="country-search" value={countryQuery} onChange={e => setCountryQuery(e.target.value)} placeholder="e.g. Poland"/>
            <div className="country-options">
              {countries.countries.filter(c => (c.name + ' ' + c.code).toLowerCase().includes(countryQuery.toLowerCase())).map(c => <label key={c.value} className="check-label">
                <input type="checkbox" checked={selectedCountries.has(c.value)} onChange={e => setSelectedCountries(old => {
                  const next = new Set(old); if (e.target.checked) next.add(c.value); else next.delete(c.value); return next;
                })}/>{c.name} ({c.code})
              </label>)}
            </div>
            <p className="muted">{selectedCountries.size ? selectedCountries.size + ' selected' : 'All countries (unrestricted)'}</p>
            <button type="button" onClick={() => setSelectedCountries(new Set())}>Clear country restrictions</button>
            <details className="advanced-settings"><summary>Country source and limitations</summary>
            <p className="muted">{countries.sourceName}. {countries.limitations}</p>
            <button type="button" disabled={dataBusy} onClick={() => {setCountries(null); setSelectedCountries(new Set());}}>Unload countries</button>
            </details>
          </>}
          {imagery && <>
            <h3>Synthetic imagery — TEST ONLY</h3>
            <p className="error">Artificial data. This is not Google Street View coverage.</p>
            <label className="check-label"><input type="checkbox" checked={restrictImagery} onChange={e => {setRestrictImagery(e.target.checked); setShowImagery(false); setVisible(true);}}/> Restrict scientific overlays to test coverage</label>
            <label className="check-label"><input type="checkbox" checked={showImagery} onChange={e => {setShowImagery(e.target.checked); setVisible(true);}}/> Show test coverage map</label>
            {showImagery && <div className="legend">
              <div><span style={{background:'rgb(50,140,219)'}}/> Known coverage (test)</div>
              <div><span style={{background:'rgb(85,85,85)'}}/> Outside coverage (test)</div>
              <div><span style={{background:'rgb(190,160,90)'}}/> Unknown coverage (test)</div>
            </div>}
            <p className="muted">{imagery.snapshot} · {imagery.limitations}</p>
            <button type="button" disabled={dataBusy} onClick={() => {setImagery(null); setRestrictImagery(false); setShowImagery(false);}}>Unload test coverage</button>
          </>}
          <p className="muted">Country and imagery restrictions intersect with the land domain. They do not change geographical scores or evidence coverage.</p>
          {(selectedCountries.size > 0 || restrictImagery) && <p className="muted">Excluded cells are transparent; amber cells have unknown eligibility and are not scored.</p>}
          </details>
          <details className="workspace-group">
            <summary>Dataset inventory<small>{store.rasters.size+' loaded'}</small></summary>
          {libraryFolders.length>0 && <p className="muted">Discovered: {libraryFolders.join(', ')}</p>}
          {hasData && <>
            <p className="muted">{store.rasters.size} {isDemo?'synthetic demo':'verified scientific'} rasters loaded · {(Array.from(store.rasters.values()).reduce((sum,r)=>sum+r.values.byteLength,0)/1e6).toFixed(2)} MB of raster arrays.{catalogue?' '+(catalogue.features.length+catalogue.extras.length)+' observations available.':''}</p>
            <div className="dataset-list">{catalogue?.release&&<p className="muted">Compressed transfer size per bundle: {catalogue.entries.map(e=>e.folder+' '+((e.transferBytes??0)/1e6).toFixed(2)+' MB').join(' · ')}. Loaded arrays are retained only while required.</p>}{(catalogue?catalogue.entries.flatMap(e=>e.manifests):Array.from(store.rasters.values()).map(r=>r.manifest)).map(m => <div key={m.id}><strong>{m.id}</strong><p className="muted">{m.sourceName} · {(m.bytes / 1e6).toFixed(2)} MB · {store.rasters.has(m.id)?'Loaded':'Not loaded'}</p><p className="muted">{m.limitations}</p></div>)}</div>
            <button type="button" disabled={dataBusy} onClick={() => {setStore(emptyStore()); setCatalogue(null); setCoastlineFile(null); setCoastlineWarning(''); setLibraryFolders([]); setNativeClient(null); setCountries(null); setSelectedCountries(new Set()); setImagery(null); setRestrictImagery(false); setLibraryMessage(''); resetObservations(initialMetric); setError('');}}>Unload scientific datasets</button>
          </>}
          </details>
          <details className="workspace-group">
            <summary>Advanced settings<small>{nativeClient?'Native connected':'Imports & tools'}</small></summary>
          <details className="advanced-settings"><summary>Individual dataset import</summary>
          <label htmlFor="dataset">Select a complete terrain / land bundle or a registered manifest and raster pair</label>
          <input id="dataset" type="file" accept=".json,.f32" multiple disabled={dataBusy} onChange={e => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (files.length) void importFiles(files);
          }}/>
          <p className="muted" role="status">{loading ? 'Validating dataset…' : hasData ? isDemo ? 'Synthetic demo rasters loaded.' : store.rasters.size + ' raster(s) loaded and checksums verified.' : 'Files remain on your computer.'}</p>
          {error && <p className="error" role="alert">{error}</p>}
          </details>
        {!isDemo&&<section>
          <details className="advanced-settings"><summary>Individual domain / test coverage import</summary>
          <label htmlFor="domain-files">Import country or synthetic coverage manifest + binary raster</label>
          <input id="domain-files" type="file" accept=".json,.u16,.u8" multiple disabled={dataBusy} onChange={e => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (files.length) void importDomain(files);
          }}/>
          {domainLoading && <p className="muted" role="status">Validating domain…</p>}
          {domainError && <p className="error" role="alert">{domainError}</p>}
          </details>
          <details className="advanced-settings"><summary>Advanced native zoom detail</summary>
          <p className="muted">Prepared detail TIFFs and original Copernicus cover TIFFs are discovered automatically when the saved library opens. Native land-cover resolution is available in raw-layer inspection only; cover compatibility and coverage keep the regional 0.1° scale. Other supported detail sources can refine on zoom. No Python runtime server.</p>
          {libraryHandle && <button type="button" disabled={dataBusy} onClick={()=>void importNative([],true)}>Load native detail from saved library</button>}
          <label htmlFor="detail-files">Select detail .tif files together (including detail-land.tif)</label>
          <input id="detail-files" type="file" accept=".tif,.tiff" multiple disabled={dataBusy} onChange={e=>{
            const files=Array.from(e.currentTarget.files??[]);
            e.currentTarget.value='';
            if(files.length)void importNative(files);
          }}/>
          {detailConnecting && <p className="muted">Reading GeoTIFF metadata…</p>}
          {detailError && <p className="error" role="alert">{detailError}</p>}
          {nativeClient && <>
            <p className="muted">{nativeClient.keys.size} detail raster(s) loaded. Tile zoom 6–14 (original cover from 9); native sample spacing remains unchanged.</p>
            <label className="check-label"><input type="checkbox" checked={detailEnabled} onChange={e => setDetailEnabled(e.target.checked)}/> Use finer data automatically on zoom (where appropriate)</label>
            {nativeClient.keys.has('variability') && <label className="check-label"><input type="checkbox" checked={useFixedStd} onChange={e=>setUseFixedStd(e.target.checked)}/> Experimental 10 km neighbourhood std at detail zoom</label>}
            {useDetail ? <p className="muted">Fine: {detailFields.filter(f=>f.native).map(f=>feature(f.id).label).join(', ')}. {detailFields.some(f=>!f.native)?'Coarse: '+detailFields.filter(f=>!f.native).map(f=>feature(f.id).label).join(', ')+'. ':''}Location inspector remains coarse.</p> :
              <p className="muted">{'No enabled native source in this view, or native detail is disabled.'}</p>}
            {useFixedStd && <p className="muted">Experimental std uses a fixed approximately 10 km square footprint instead of the original angular cell; presets may not transfer exactly. The overview remains angular.</p>}
            <button type="button" disabled={detailConnecting} onClick={()=>setNativeClient(null)}>Unload detail files</button>
          </>}
          </details>
        </section>}
          <button type="button" className="demo-button" disabled={dataBusy} onClick={loadDemo}>Load demo datasets (test only)</button>
          </details>
        </div>
        <div hidden={sidebar!=='evaluation'}>
          {libraryError&&filterError===libraryError&&<p className="error" role="alert">{libraryError}</p>}
          <EvaluationPanel location={location} dictionary={()=>dictionary(sessionContext)} input={evaluationInput}
            policyKey={JSON.stringify([strategy,locked,smoothPreference,detailEnabled,useFixedStd])}
            disabled={!hasData||dataBusy}
            replay={replaySession} encode={meta=>encodeSession(sessionContext,meta,
              {strategy,minimumCoverage,locked,smooth:smoothPreference,detail:detailEnabled,fixedStd:useFixedStd},
              selectedCountries,restrictImagery,plan,appliedScene)}/>
        </div>
        <div hidden={sidebar!=='location'}>
          <details className="workspace-group coordinate-entry" open>
            <summary>Set exact coordinates</summary>
            <form onSubmit={event=>{
              event.preventDefault();
              const lat=Number(latitude),lon=Number(longitude);
              if(!latitude.trim()||!longitude.trim()||!Number.isFinite(lat)||!Number.isFinite(lon)||lat < -90||lat > 90||lon < -180||lon > 180){
                setCoordinateError('Enter latitude from −90 to 90 and longitude from −180 to 180.');
                return;
              }
              const next={lat,lon};
              setCoordinateError('');
              setLocation(next);
              setFocusLocation(next);
            }}>
              <div className="coordinates">
                <label>Latitude<input value={latitude} type="number" step="any" min={-90} max={90} required placeholder="e.g. 54.516679" onChange={event=>{setLatitude(event.target.value);setCoordinateError('');}}/></label>
                <label>Longitude<input value={longitude} type="number" step="any" min={-180} max={180} required placeholder="e.g. -128.563842" onChange={event=>{setLongitude(event.target.value);setCoordinateError('');}}/></label>
              </div>
              <button type="submit" className="primary-button">Go to coordinates</button>
              {coordinateError&&<p className="error" role="alert">{coordinateError}</p>}
            </form>
          </details>
           <LocationInspector scene={appliedScene} applied={{drafts:draftsFrom(settings),extraDrafts:extraApplied}} location={location} cell={cell} country={countries?selectedCountry?.name??'Unknown / unassigned':null}
             fraction={fraction} domain={domain} eligible={eligible} imagery={imageryAtLocation} result={result}
             clues={inspectorClues} values={inspectorValues} strategy={strategy} minimumCoverage={minimumCoverage} nativeDetail={useDetail} locked={locked} smoothed={Boolean(overlay?.smooth)}
             single={hasData&&!showImagery&&mode==='compatibility'&&eligible==='inside'?{label:metricName,score}:null}
             interpolated={displayedValue!==null&&(mode==='combined'||mode==='compatibility')&&!showImagery?{label:mode==='combined'?'combined':metricName,score:displayedValue}:null}/>
         </div>
       </aside>
      <div className="map-panel"><WorldMap onSelect={setLocation} onStatus={setStatus} overlay={overlay} opacity={opacity} location={location} focusLocation={focusLocation} clipCoast={clipCoast&&(isDemo||Boolean(landFraction))} coastlineFile={coastlineFile}/><div className="map-status" role="status">{isDemo?'SYNTHETIC DEMO · ':''}{status} · {overlay ? (showImagery ? 'SYNTHETIC coverage — TEST ONLY' : (mode === 'relief' ? metricName : mode === 'combined' ? 'Combined compatibility ('+strategy+')' : mode === 'coverage' ? 'Evidence coverage' : metricName + ' draft preview') + (useDetail ? ' · native detail on zoom' : overlay.smooth ? ' · smooth / 0.1° data' : ' · 0.1° cells')) : 'No visible scientific layer'}</div>
      {overlay&&!showImagery&&<div className="map-key" aria-label="Map legend">
        <strong>{mode==='relief'?metricName:mode==='coverage'?'Evidence coverage':'Compatibility'}</strong>
        <div className="map-key-gradient" style={{background:'linear-gradient(90deg, '+(mode==='relief'?activeFeature.legend:COMPATIBILITY_PALETTE).map(s=>'rgb('+s.color.join(',')+')').join(', ')+')'}}/>
        <div className="map-key-labels"><span>{mode==='relief'?activeFeature.legend[0].value+' '+activeFeature.unit:mode==='coverage'?'0%':'0 · No match'}</span><span>{mode==='relief'?activeFeature.legend[activeFeature.legend.length-1].value+' '+activeFeature.unit:mode==='coverage'?'100%':'1 · Full match'}</span></div>
        {mode!=='relief'&&mode!=='coverage'&&<small>Compatibility, not probability</small>}
        {mode==='combined'&&minimumCoverage>0&&<small>Coverage ≥ {Math.round(minimumCoverage*100)}% · lower coverage hidden</small>}
      </div>}
      </div>
    </main>
  </div>;
}
