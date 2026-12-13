import { useEffect, useMemo, useState } from 'react';
import WorldMap, { type Location } from './map/WorldMap';
import { type RasterOverlay } from './layers/ReliefTiles';
import { COMPATIBILITY_PALETTE, compatibilityColor } from './layers/CompatibilityPalette';
import { GLOBAL_GRID } from './grid/GridDefinition';

import { CATEGORIES, FEATURES, feature, findPreset, type FeatureId } from './features/FeatureRegistry';
import { emptyStore, importDatasets, datasetFor, availableFeatures, landFractionFor, domainFor } from './layers/DatasetStore';
import type { EvaluatedParameter } from './features/Parameter';
import { METRICS, METRIC_LABELS, defaultSettings, draftsFrom, applyDrafts, presetForDraft, selectPreset, type ObservationDraft } from './features/ObservationSettings';
import { combineParameters } from './engine/CombinedInference';
import { NativeDetailClient } from './layers/NativeDetailClient';
import { interpolateScalar } from './layers/SmoothTiles';
import { librarySupported, chooseLibrary, rememberedLibrary, rememberLibrary, loadLibrary, loadLibraryNativeFiles, type LibraryHandle, type LoadedLibrary } from './layers/LocalLibrary';
import { DETAIL_MIN_ZOOM, DETAIL_MAX_ZOOM, tileIndices, type NativeFeature, type TileField } from './layers/NativeTileModel';
import { countryStatus, imageryStatus, imageryColor, intersectDomains, loadExplorationDomain, type CountryDomain, type ImageryDomain } from './layers/ExplorationDomain';

type Metric = FeatureId;
const initialMetric = FEATURES[0];
function escapeAttribution(value: string) {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, c => entities[c]);
}

export default function App() {
  const [location, setLocation] = useState<Location | null>(null);
  const [status, setStatus] = useState('Loading basemap…');
  const [query, setQuery] = useState('');
  const [store, setStore] = useState(emptyStore);
  const [smooth, setSmooth] = useState(true);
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
          const loaded = await loadLibrary(handle);
          if (!cancelled) applyLoadedLibrary(loaded);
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
  const [metric, setMetric] = useState<Metric>(initialMetric);
  const [opacity, setOpacity] = useState(0.8);
  const [mode, setMode] = useState<'relief' | 'compatibility' | 'combined' | 'coverage'>('relief');
  const [settings, setSettings] = useState(defaultSettings);
  const [drafts, setDrafts] = useState(() => draftsFrom(defaultSettings()));
  const [filterError, setFilterError] = useState('');
  const [visible, setVisible] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const cell = location ? GLOBAL_GRID.coordinateToCell(location.lat, location.lon) : null;

  const available = useMemo(() => availableFeatures(store), [store]);
  const landFraction = landFractionFor(store);
  const activeFeature = feature(metric);
  const activeRaster = datasetFor(store, metric);
  const hasData = available.length > 0;
  const detailFields = useMemo(() => {
    const ids = mode === 'combined' || mode === 'coverage'
      ? available.filter(id => settings[id].enabled) : available.filter(id => id === metric);
    return ids.map(id => {
      const raster = datasetFor(store,id)!;
      let key: NativeFeature | undefined;
      if (id === 'elevation' && raster.manifest.id === 'etopo-2022-v1-60s-land-mean') key = 'elevation';
      else if (id === 'precipitation' || id === 'temperature') key = id;
      else if (id === 'variability' && useFixedStd) key = 'variability';
      const native = key && nativeClient?.keys.has(key) ? key : undefined;
      return {id,raster,native,weight:settings[id].weight,observation:settings[id].observation};
    });
  }, [store, available, settings, metric, mode, nativeClient, useFixedStd]);
  const useDetail = !smooth && detailEnabled && !showImagery && nativeClient !== null &&
    (!landFraction || nativeClient.keys.has('land')) && detailFields.some(f => f.native !== undefined);
  const observation = settings[metric].observation;
  const draft = drafts[metric];
  const draftPreset = presetForDraft(metric, draft);
  const appliedPreset = findPreset(metric, observation);
  const metricName = activeFeature.label;
  const parameters = useMemo(() => Object.fromEntries(FEATURES.map(id => {
    const raster = datasetFor(store, id);
    return [id, raster ? feature(id).bind(raster, settings[id].observation) : null];
  })) as Record<FeatureId, EvaluatedParameter | null>, [store, settings]);
  const parameter = parameters[metric];
  const combined = useMemo(() => combineParameters(GLOBAL_GRID, METRICS.flatMap(m => {
    const p = parameters[m];
    return p && settings[m].enabled ? [{ parameter: p, weight: settings[m].weight }] : [];
  })), [parameters, settings]);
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
  const result = index !== null && eligible === 'inside' && combined.observationCount > 0 ? combined.evaluateAt(index) : null;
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
    return {
      smooth: smooth && mode !== 'coverage' ? {
        sample: i => {
          if (eligibility(i) !== 'inside') return null;
          if (mode === 'combined') return combined.evaluateAt(i).compatibility;
          if (mode === 'compatibility') return parameter?.scoreAt(i) ?? null;
          const raw = activeRaster?.values[i] ?? NaN;
          return Number.isFinite(raw) ? raw : null;
        },
        palette: mode === 'relief' ? activeFeature.rawColor : compatibilityColor,
      } : undefined,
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
          const fields: TileField[] = detailFields.map(f => ({
            id:f.id,weight:f.weight,observation:f.observation,native:f.native,
            coarse:f.native?new Float32Array(indices.length):Float32Array.from(indices,i=>f.raster.values[i]),
          }));
          return nativeClient.render({z,x,y,mode,fields,eligibility:mask,maskLand:Boolean(landFraction)},signal);
        },
      } : undefined,
      attribution: Array.from(new Set((mode === 'combined' || mode === 'coverage'
        ? METRICS.filter(m => settings[m].enabled).map(m => datasetFor(store, m))
        : [activeRaster]).filter(r => r !== undefined).map(r => r.manifest.sourceName).concat(domainSources))).map(escapeAttribution).join(' · '),
      colorAt: index => {
        const status = eligibility(index);
        if (status === 'outside') return [0, 0, 0, 0];
        if (status === 'unknown') return [190, 160, 90, 180];
        if (mode === 'combined' || mode === 'coverage') {
          const result = combined.evaluateAt(index);
          const s = mode === 'coverage' ? result.coverage : result.compatibility;
          return s === null && landFraction ? [156, 156, 156, 255] : compatibilityColor(s);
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
  }, [activeRaster, visible, mode, parameter, landFraction, activeFeature, combined, store, settings, countries, selectedCountries, imagery, restrictImagery, showImagery, eligibility, useDetail, nativeClient, detailFields, smooth]);
  const displayedValue = location && overlay?.smooth
    ? interpolateScalar(GLOBAL_GRID, overlay.smooth.sample, location.lat, location.lon) : null;

  function selectMetric(next: Metric) {
    setMetric(next); setFilterError('');
  }

  function updateDraft(m: Metric, patch: Partial<ObservationDraft>) {
    setDrafts(old => ({ ...old, [m]: { ...old[m], ...patch } }));
    setFilterError('');
  }

  function resetObservations(nextMetric = available[0] ?? initialMetric) {
    const initial = defaultSettings();
    setSettings(initial); setDrafts(draftsFrom(initial)); setMetric(nextMetric);
    setMode('relief'); setShowImagery(false); setFilterError('');
  }

  function applyObservation() {
    try {
      const next = applyDrafts(drafts, settings, available, metric);
      setSettings(next);
      setMode(mode === 'relief' ? 'combined' : mode);
      setVisible(true); setShowImagery(false); setFilterError('');
    } catch (e) {
      setFilterError(e instanceof Error ? e.message : 'Invalid observation range');
    }
  }

  function applyLoadedLibrary(loaded: LoadedLibrary) {
    setStore(loaded.store);
    setCountries(loaded.countries);
    setSelectedCountries(new Set());
    setCountryQuery('');
    setImagery(null);
    setRestrictImagery(false);
    setNativeClient(null);
    setDetailEnabled(false);
    setUseFixedStd(false);
    setSmooth(true);
    setLibraryFolders(loaded.folders);
    setLibraryMessage('Library loaded and validated.');
    setError(''); setDomainError(''); setDetailError('');
    resetObservations(availableFeatures(loaded.store)[0] ?? initialMetric);
    setVisible(true);
  }

  async function openLibrary(saved: boolean) {
    setLibraryLoading(true); setLibraryError(''); setLibraryMessage('');
    try {
      const handle = saved ? libraryHandle : await chooseLibrary();
      if (!handle) throw new Error('No saved library');
      if (saved && await handle.requestPermission({mode:'read'}) !== 'granted') {
        throw new Error('Folder permission was not granted');
      }
      const loaded = await loadLibrary(handle);
      applyLoadedLibrary(loaded);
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

  async function importFiles(files: File[]) {
    setLoading(true); setError('');
    try {
      const next = await importDatasets(store, files);
      setStore(next);
      setLibraryFolders([]);
      if (files.length === 3 || files.length === 5 || !hasData || !next.rasters.has(activeRaster?.manifest.id ?? '')) {
        resetObservations(availableFeatures(next)[0] ?? initialMetric);
      }
      setVisible(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dataset import failed');
    } finally { setLoading(false); }
  }

  async function importNative(files: File[], fromLibrary = false) {
    setDetailConnecting(true); setDetailError('');
    try {
      if (fromLibrary) {
        if (!libraryHandle || await libraryHandle.requestPermission({mode:'read'}) !== 'granted')
          throw new Error('Folder permission was not granted');
        files = await loadLibraryNativeFiles(libraryHandle);
      }
      const client = await NativeDetailClient.open(files);
      setNativeClient(client); setDetailEnabled(true); setSmooth(false);
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : 'Detail file import failed');
    } finally { setDetailConnecting(false); }
  }

  async function importDomain(files: File[]) {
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
    <header><div><h1>GeoAtlas</h1><p>Geographic inference & exploration</p></div><span className="version">0.0.11 · smooth maps & dataset library</span></header>
    <main>
      <aside>
        <h2>Feature catalogue</h2>
        <label htmlFor="search">Search categories</label>
        <input id="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. terrain" />
        <div className="categories">{CATEGORIES.filter(c => c.toLowerCase().includes(query.toLowerCase())).map(c => <div key={c}>{c}<small>{FEATURES.some(id => feature(id).category === c) ? available.filter(id => feature(id).category === c).length + ' loaded' : 'Planned'}</small></div>)}</div>
        <section>
          <h2>Dataset library</h2>
          <p className="muted">Choose GeoAtlasData (or its processed folder) once. All supported scientific bundles and country boundaries are loaded together. Files stay on your computer.</p>
          {librarySupported() && <div className="library-controls">
            <button type="button" className="primary-button" disabled={libraryLoading || loading || domainLoading || detailConnecting}
              onClick={() => void openLibrary(Boolean(libraryHandle))}>
              {libraryLoading ? 'Loading library…' : libraryHandle ? 'Open saved library' : 'Choose dataset folder'}
            </button>
            {libraryHandle && <>
              <small>Saved folder: {libraryHandle.name}</small>
              <button type="button" disabled={libraryLoading || loading || domainLoading || detailConnecting} onClick={() => void openLibrary(false)}>Choose another folder</button>
              <button type="button" disabled={libraryLoading || loading || domainLoading || detailConnecting} onClick={() => void forgetLibrary()}>Forget saved folder</button>
            </>}
          </div>}
          {!librarySupported() && <p className="muted">Remembered folders require a compatible browser (e.g. desktop Chrome or Edge). Use individual imports below.</p>}
          {libraryMessage && <p className="muted" role="status">{libraryMessage}</p>}
          {libraryError && <p className="error" role="alert">{libraryError}</p>}
          {libraryFolders.length>0 && <p className="muted">Loaded: {libraryFolders.join(', ')}</p>}
          <details className="advanced-settings"><summary>Individual dataset import</summary>
          <label htmlFor="dataset">Select a complete terrain / land bundle or a registered manifest and raster pair</label>
          <input id="dataset" type="file" accept=".json,.f32" multiple disabled={loading || libraryLoading} onChange={e => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (files.length) void importFiles(files);
          }}/>
          <p className="muted" role="status">{loading ? 'Validating dataset…' : hasData ? store.rasters.size + ' raster(s) loaded and checksums verified.' : 'Files remain on your computer.'}</p>
          {error && <p className="error" role="alert">{error}</p>}
          </details>
          {hasData && <>
            <p className="muted">{store.rasters.size} verified scientific rasters loaded.</p>
            <label className="check-label"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)}/> Show overlay</label>
            <label htmlFor="opacity">Opacity: {Math.round(opacity * 100)}%</label>
            <input id="opacity" type="range" min="0" max="1" step="0.05" value={opacity} onChange={e => setOpacity(Number(e.target.value))}/>
            <div className="view-switch" role="group" aria-label="Map view">
              <button type="button" aria-pressed={!showImagery && mode === 'relief'} onClick={() => {setShowImagery(false); setMode('relief'); setVisible(true);}}>Raw values</button>
              <button type="button" aria-pressed={!showImagery && mode === 'compatibility'} onClick={() => {setShowImagery(false); setMode('compatibility'); setVisible(true);}}>Single</button>
              <button type="button" aria-pressed={!showImagery && mode === 'combined'} onClick={() => {setShowImagery(false); setMode('combined'); setVisible(true);}}>Combined</button>
              <button type="button" aria-pressed={!showImagery && mode === 'coverage'} onClick={() => {setShowImagery(false); setMode('coverage'); setVisible(true);}}>Evidence coverage</button>
            </div>
            <div className="view-switch" role="group" aria-label="Map rendering">
              <button type="button" aria-pressed={smooth} onClick={()=>setSmooth(true)}>Smooth map</button>
              <button type="button" aria-pressed={!smooth} onClick={()=>setSmooth(false)}>Discrete cells</button>
            </div>
            <p className="muted">{smooth ? 'Smooth interpolation of 0.1° data; does not increase scientific resolution. Evidence coverage and eligibility masks remain discrete.' : 'Discrete scientific samples; native detail can be enabled in advanced settings.'}</p>
            <form className="elevation-filter" onSubmit={e => { e.preventDefault(); applyObservation(); }}>
              <h2>Active observations</h2>
              {METRICS.map(m => <div className="observation-summary" key={m}>
                <label className="check-label"><input type="checkbox" checked={drafts[m].enabled} disabled={!available.includes(m)} onChange={e => updateDraft(m, { enabled: e.target.checked })}/>{METRIC_LABELS[m]}</label>
                {available.includes(m) && <small>{settings[m].enabled ? 'Applied: ' + (findPreset(m, settings[m].observation)?.label ?? 'Custom') + ' · weight ' + settings[m].weight : 'Not active in combined view'}</small>}
              </div>)}
              <p className="muted">Enable observations to combine. Select a parameter below to edit its range and weight. Apply commits changes together. Single view uses the inspected parameter even if it is not enabled.</p>
              <h2>Edit / inspect parameter</h2>
              <label htmlFor="metric">Parameter</label>
              <select id="metric" value={metric} onChange={e => selectMetric(e.target.value as Metric)}>
                {FEATURES.map(id => <option key={id} value={id} disabled={!available.includes(id)}>{feature(id).label}</option>)}
              </select>
              <label htmlFor="observation-preset">Named preset</label>
              <select id="observation-preset" value={draftPreset?.id ?? ''} onChange={e => {
                const id = e.target.value;
                setDrafts(old => ({ ...old, [metric]: selectPreset(metric, old[metric], id) })); setFilterError('');
              }}>
                <option value="" disabled>Custom values</option>
                {activeFeature.presets.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
              <p className="muted">Presets fill the editable fields below. Click Apply observations to update the map. Ranges are approximate.</p>
              <p className="muted">{activeFeature.description}</p>
              <label htmlFor="min-observation">Minimum ({activeFeature.unit})</label>
              <input id="min-observation" type="number" step="any" required value={draft.min} onChange={e => updateDraft(metric, { min: e.target.value })}/>
              <label htmlFor="max-observation">Maximum ({activeFeature.unit})</label>
              <input id="max-observation" type="number" step="any" required value={draft.max} onChange={e => updateDraft(metric, { max: e.target.value })}/>
              <label htmlFor="observation-tolerance">Tolerance ({activeFeature.unit})</label>
              <input id="observation-tolerance" type="number" min="0" step="any" required value={draft.tolerance} onChange={e => updateDraft(metric, { tolerance: e.target.value })}/>
              <label htmlFor="observation-weight">Weight (relative importance)</label>
              <input id="observation-weight" type="number" step="any" min="0" disabled={!draft.enabled} value={draft.weight} onChange={e => updateDraft(metric, { weight: e.target.value })}/>
              <button type="submit">Apply observations</button>
              <button type="button" onClick={() => resetObservations()}>Reset observations</button>
              <p className="muted">{combined.observationCount} active applied observation(s). Weighted mean; a strong match can offset a mismatch. Variability and local relief are related: avoid double-weighting terrain.</p>
              {combined.observationCount === 0 && <p className="muted">No active observations. Enable at least one and apply to see combined results.</p>}
              {filterError && <p className="error" role="alert">{filterError}</p>}
              <p className="muted">Applied: {appliedPreset ? appliedPreset.label + ' · ' : 'Custom · '}{observation.min.toLocaleString()}–{observation.max.toLocaleString()} {activeFeature.unit}; tolerance {observation.tolerance.toLocaleString()} {activeFeature.unit}. Zero tolerance gives a strict range for this parameter (not a hard constraint on combined inference).</p>
            </form>
            {showImagery ? null : mode === 'relief' ? <div className="legend">{activeFeature.legend.map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{s.value.toLocaleString()} {activeFeature.unit}{s.suffix ?? ''}</div>)}</div> :
              <><div className="legend">{COMPATIBILITY_PALETTE.map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{s.value.toFixed(2)}</div>)}</div><p className="muted">{mode === 'coverage' ? '0 = no known evidence; 1 = all active evidence known.' : '0 = no match; 1 = full match.'} {landFraction ? 'Transparent = outside land domain; grey = unknown.' : 'Transparent = no data.'} {mode !== 'coverage' && 'Scores are not probabilities.'}</p></>}
            <p className="muted">{landFraction ? 'Land domain active. Cells with any sampled land are included; offshore portions of coastal cells may still be coloured. Grey means missing data.' : 'No land domain loaded. Load the land bundle to exclude ocean cells.'}</p>
            <details className="advanced-settings"><summary>Dataset inventory</summary><div className="dataset-list">{Array.from(store.rasters.values()).map(r => <div key={r.manifest.id}><strong>{r.manifest.id}</strong><p className="muted">{r.manifest.sourceName} · {(r.manifest.bytes / 1e6).toFixed(2)} MB</p><p className="muted">{r.manifest.limitations}</p></div>)}</div>
            <button type="button" disabled={loading || libraryLoading} onClick={() => {setStore(emptyStore()); setLibraryFolders([]); setNativeClient(null); resetObservations(initialMetric); setError('');}}>Unload scientific datasets</button>
            </details>
          </>}
        </section>
        <section>
          <details className="advanced-settings"><summary>Advanced native zoom detail</summary>
          <p className="muted">Optional experimental native-resolution inference. The default smooth map requires no detail TIFFs. Native detail is available in Discrete cells mode, calculated locally without a server.</p>
          {libraryHandle && <button type="button" disabled={detailConnecting || libraryLoading} onClick={()=>void importNative([],true)}>Load native detail from saved library</button>}
          <label htmlFor="detail-files">Select detail .tif files together (including detail-land.tif)</label>
          <input id="detail-files" type="file" accept=".tif,.tiff" multiple disabled={detailConnecting || libraryLoading} onChange={e=>{
            const files=Array.from(e.currentTarget.files??[]);
            e.currentTarget.value='';
            if(files.length)void importNative(files);
          }}/>
          {detailConnecting && <p className="muted">Reading GeoTIFF metadata…</p>}
          {detailError && <p className="error" role="alert">{detailError}</p>}
          {nativeClient && <>
            <p className="muted">{nativeClient.keys.size} detail raster(s) loaded. Tile zoom 6–8; overzoom thereafter.</p>
            <label className="check-label"><input type="checkbox" checked={detailEnabled} onChange={e => setDetailEnabled(e.target.checked)}/> Enable native detail in discrete mode</label>
            {nativeClient.keys.has('variability') && <label className="check-label"><input type="checkbox" checked={useFixedStd} onChange={e=>setUseFixedStd(e.target.checked)}/> Experimental 10 km neighbourhood std at detail zoom</label>}
            {useDetail ? <p className="muted">Fine: {detailFields.filter(f=>f.native).map(f=>feature(f.id).label).join(', ')}. {detailFields.some(f=>!f.native)?'Coarse: '+detailFields.filter(f=>!f.native).map(f=>feature(f.id).label).join(', ')+'. ':''}Location inspector remains coarse.</p> :
              <p className="muted">{landFraction && !nativeClient.keys.has('land')?'Import detail-land.tif to enable land-masked detail.':smooth?'Switch to Discrete cells to use native detail.':'No enabled native source in this view, or native detail is disabled.'}</p>}
            {useFixedStd && <p className="muted">Experimental std uses a fixed approximately 10 km square footprint instead of the original angular cell; presets may not transfer exactly. The overview remains angular.</p>}
            <button type="button" disabled={detailConnecting} onClick={()=>setNativeClient(null)}>Unload detail files</button>
          </>}
          </details>
        </section>
        <section className="exploration-domain">
          <h2>Exploration domain</h2>
          <details className="advanced-settings"><summary>Individual domain / test coverage import</summary>
          <label htmlFor="domain-files">Import country or synthetic coverage manifest + binary raster</label>
          <input id="domain-files" type="file" accept=".json,.u16,.u8" multiple disabled={domainLoading || libraryLoading} onChange={e => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (files.length) void importDomain(files);
          }}/>
          {domainLoading && <p className="muted" role="status">Validating domain…</p>}
          {domainError && <p className="error" role="alert">{domainError}</p>}
          </details>
          <p className="muted">Country and imagery restrictions intersect with the land domain. They do not change geographical scores or evidence coverage.</p>
          {countries && <>
            <h3>Country restrictions</h3>
            <p className="muted">{selectedCountries.size ? selectedCountries.size + ' selected' : 'All countries (unrestricted)'}</p>
            <label htmlFor="country-search">Find countries / territories</label>
            <input id="country-search" value={countryQuery} onChange={e => setCountryQuery(e.target.value)} placeholder="e.g. Poland"/>
            <div className="country-options">
              {countries.countries.filter(c => (c.name + ' ' + c.code).toLowerCase().includes(countryQuery.toLowerCase())).map(c => <label key={c.value} className="check-label">
                <input type="checkbox" checked={selectedCountries.has(c.value)} onChange={e => setSelectedCountries(old => {
                  const next = new Set(old); if (e.target.checked) next.add(c.value); else next.delete(c.value); return next;
                })}/>{c.name} ({c.code})
              </label>)}
            </div>
            <button type="button" onClick={() => setSelectedCountries(new Set())}>Clear country restrictions</button>
            <p className="muted">{countries.sourceName}. {countries.limitations}</p>
            <button type="button" disabled={domainLoading} onClick={() => {setCountries(null); setSelectedCountries(new Set());}}>Unload countries</button>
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
            <button type="button" disabled={domainLoading} onClick={() => {setImagery(null); setRestrictImagery(false); setShowImagery(false);}}>Unload test coverage</button>
          </>}
          {(selectedCountries.size > 0 || restrictImagery) && <p className="muted">Excluded cells are transparent; amber cells have unknown eligibility and are not scored.</p>}
        </section>
        <section><h2>Selected location</h2>
          {location ? <>
            <p>{location.lat.toFixed(4)}°, {location.lon.toFixed(4)}°</p>
            {cell && <p className="muted">0.1° analytical cell {cell.row}, {cell.column} (coarse inspector)</p>}
            {fraction !== null && <p>Sampled land fraction: <strong>{(fraction * 100).toFixed(1)}%</strong></p>}
            {countries && <p>Country / territory: <strong>{selectedCountry?.name ?? 'Unknown / unassigned'}</strong></p>}
            {imageryAtLocation && <p>TEST imagery: <strong>{imageryAtLocation}</strong></p>}
            {domain === 'outside' && <p>Outside land domain</p>}
            {eligible && (selectedCountries.size > 0 || restrictImagery) && <p>Eligibility: <strong>{eligible}</strong></p>}
            {index !== null && domain !== 'outside' && available.map(id => {
              const raw = datasetFor(store, id)!.values[index];
              return <p key={id}>{feature(id).label}: <strong>{Number.isFinite(raw) ? feature(id).formatValue(raw) : 'No data'}</strong></p>;
            })}
            {hasData && !showImagery && mode === 'compatibility' && eligible === 'inside' && <p>Compatibility: <strong>{score === null ? 'Unknown' : score.toFixed(3)}</strong></p>}
            {displayedValue !== null && (mode === 'combined' || mode === 'compatibility') && <p>Displayed (interpolated) compatibility: <strong>{displayedValue.toFixed(3)}</strong></p>}
            {result && !showImagery && (mode === 'combined' || mode === 'coverage') && <>
              <p>Combined compatibility: <strong>{result.compatibility === null ? 'Unknown' : result.compatibility.toFixed(3)}</strong></p>
              <p>Evidence coverage: <strong>{result.coverage === null ? 'Unknown' : (result.coverage * 100).toFixed(1) + '%'}</strong></p>
              {METRICS.filter(m => settings[m].enabled && parameters[m]).map(m => {
                const s = parameters[m]!.scoreAt(index!);
                return <p className="muted" key={m}>{METRIC_LABELS[m]}: {s === null ? 'Unknown' : s.toFixed(3)} · weight {settings[m].weight}</p>;
              })}
            </>}
          </> : <p className="muted">Click the map to inspect a location.</p>}
        </section>
      </aside>
      <div className="map-panel"><WorldMap onSelect={setLocation} onStatus={setStatus} overlay={overlay} opacity={opacity}/><div className="map-status" role="status">{status} · {overlay ? (showImagery ? 'SYNTHETIC coverage — TEST ONLY' : (mode === 'relief' ? metricName : mode === 'combined' ? 'Combined compatibility' : mode === 'coverage' ? 'Evidence coverage' : metricName + ' compatibility') + (useDetail ? ' · native detail on zoom' : overlay.smooth ? ' · smooth / 0.1° data' : ' · 0.1° cells')) : 'No visible scientific layer'}</div></div>
    </main>
  </div>;
}
