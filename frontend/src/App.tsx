import { useMemo, useState } from 'react';
import WorldMap, { type Location } from './map/WorldMap';
import { loadLocalRaster, valueAt, type ScalarRaster } from './layers/ScalarRaster';
import { RELIEF_PALETTE, reliefColor, type RasterOverlay } from './layers/ReliefTiles';
import { COMPATIBILITY_PALETTE, compatibilityColor } from './layers/CompatibilityPalette';
import { bindElevationRaster } from './features/ElevationParameter';
import { GLOBAL_GRID } from './grid/GridDefinition';
import { domainAt, loadLandBundle } from './layers/LandBundle';
import { bindTerrainRaster, TERRAIN_METRICS } from './features/TerrainParameter';

import { OBSERVATION_PRESETS, matchingPreset, type ObservationMetric } from './features/ObservationPresets';
import { METRICS, METRIC_LABELS, defaultSettings, draftsFrom, applyDrafts, presetForDraft, selectPreset, type ObservationDraft } from './features/ObservationSettings';
import { combineParameters } from './engine/CombinedInference';

type Metric = ObservationMetric;

const categories = ['Terrain', 'Climate', 'Hydrology', 'Soil & geology', 'Vegetation', 'Architecture', 'History & culture', 'Street View metas'];

export default function App() {
  const [location, setLocation] = useState<Location | null>(null);
  const [status, setStatus] = useState('Loading basemap…');
  const [query, setQuery] = useState('');
  const [raster, setRaster] = useState<ScalarRaster | null>(null);
  const [landFraction, setLandFraction] = useState<ScalarRaster | null>(null);
  const [variability, setVariability] = useState<ScalarRaster | null>(null);
  const [localRelief, setLocalRelief] = useState<ScalarRaster | null>(null);
  const [metric, setMetric] = useState<Metric>('elevation');
  const [opacity, setOpacity] = useState(0.8);
  const [mode, setMode] = useState<'relief' | 'compatibility' | 'combined' | 'coverage'>('relief');
  const [settings, setSettings] = useState(defaultSettings);
  const [drafts, setDrafts] = useState(() => draftsFrom(defaultSettings()));
  const [filterError, setFilterError] = useState('');
  const [visible, setVisible] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const value = raster && location ? valueAt(raster, location.lat, location.lon) : null;
  const cell = location ? GLOBAL_GRID.coordinateToCell(location.lat, location.lon) : null;

  const available = METRICS.filter(m => m === 'elevation' ? Boolean(raster) : m === 'variability' ? Boolean(variability) : Boolean(localRelief));
  const observation = settings[metric].observation;
  const draft = drafts[metric];
  const draftPreset = presetForDraft(metric, draft);
  const appliedPreset = matchingPreset(metric, observation);
  const activeRaster = metric === 'elevation' ? raster : metric === 'variability' ? variability : localRelief;
  const metricName = metric === 'elevation' ? (landFraction ? 'Mean land elevation' : 'Mean surface relief') : TERRAIN_METRICS[metric].name;
  const terrainMax = metric === 'elevation' ? null : TERRAIN_METRICS[metric].displayMax;
  const parameters = useMemo(() => ({
    elevation: raster ? bindElevationRaster(raster, settings.elevation.observation) : null,
    variability: variability ? bindTerrainRaster(variability, 'variability', settings.variability.observation) : null,
    localRelief: localRelief ? bindTerrainRaster(localRelief, 'localRelief', settings.localRelief.observation) : null,
  }), [raster, variability, localRelief, settings]);
  const parameter = parameters[metric];
  const combined = useMemo(() => combineParameters(GLOBAL_GRID, METRICS.flatMap(m => {
    const p = parameters[m];
    return p && settings[m].enabled ? [{ parameter: p, weight: settings[m].weight }] : [];
  })), [parameters, settings]);
  const index = cell ? GLOBAL_GRID.cellToIndex(cell.row, cell.column) : null;
  const fraction = index !== null && landFraction ? landFraction.values[index] : null;
  const domain = fraction === null ? null : domainAt(fraction);
  const score = index !== null && parameter && domain !== 'outside' ? parameter.scoreAt(index) : null;
  const result = index !== null && domain !== 'outside' && combined.observationCount > 0 ? combined.evaluateAt(index) : null;
  const overlay = useMemo<RasterOverlay | null>(() => {
    if (!activeRaster || !visible || ((mode === 'combined' || mode === 'coverage') && combined.observationCount === 0)) return null;
    return {
      attribution: landFraction ? 'NOAA NCEI ETOPO 2022 · Natural Earth' : 'NOAA NCEI ETOPO 2022',
      colorAt: index => {
        if (landFraction && domainAt(landFraction.values[index]) === 'outside') return [0, 0, 0, 0];
        if (mode === 'combined' || mode === 'coverage') {
          const result = combined.evaluateAt(index);
          const s = mode === 'coverage' ? result.coverage : result.compatibility;
          return s === null && landFraction ? [156, 156, 156, 255] : compatibilityColor(s);
        }
        if (mode === 'compatibility' && parameter) {
          const s = parameter.scoreAt(index);
          return s === null && landFraction ? [156, 156, 156, 255] : compatibilityColor(s);
        }
        const raw = activeRaster.values[index];
        if (!Number.isFinite(raw)) return landFraction ? [156, 156, 156, 255] : [0, 0, 0, 0];
        return terrainMax === null ? reliefColor(raw) : compatibilityColor(Math.min(1, Math.max(0, raw / terrainMax)));
      },
    };
  }, [activeRaster, visible, mode, parameter, landFraction, terrainMax, combined]);

  function selectMetric(next: Metric) {
    setMetric(next); setFilterError('');
  }

  function updateDraft(m: Metric, patch: Partial<ObservationDraft>) {
    setDrafts(old => ({ ...old, [m]: { ...old[m], ...patch } }));
    setFilterError('');
  }

  function resetObservations() {
    const initial = defaultSettings();
    setSettings(initial); setDrafts(draftsFrom(initial)); setMetric('elevation');
    setMode('relief'); setFilterError('');
  }

  function applyObservation() {
    try {
      const next = applyDrafts(drafts, settings, available, metric);
      setSettings(next);
      setMode(mode === 'relief' ? 'combined' : mode);
      setVisible(true); setFilterError('');
    } catch (e) {
      setFilterError(e instanceof Error ? e.message : 'Invalid observation range');
    }
  }

  async function importFiles(files: File[]) {
    setLoading(true); setError('');
    try {
      if (files.length === 3 || files.length === 5) {
        const bundle = await loadLandBundle(files);
        setRaster(bundle.elevation); setLandFraction(bundle.fraction);
        setVariability(bundle.variability ?? null); setLocalRelief(bundle.localRelief ?? null);
      } else {
        const loaded = await loadLocalRaster(files);
        if (loaded.manifest.id !== 'etopo-2022-v1-60s-surface-mean' || loaded.manifest.unit !== 'm') {
          throw new Error('Select the original relief dataset or the complete land bundle');
        }
        setRaster(loaded); setLandFraction(null); setVariability(null); setLocalRelief(null);
      }
      resetObservations(); setVisible(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dataset import failed');
    } finally { setLoading(false); }
  }

  return <div className="app">
    <header><div><h1>GeoAtlas</h1><p>Geographic inference & exploration</p></div><span className="version">0.0.6 · multi-parameter inference</span></header>
    <main>
      <aside>
        <h2>Feature catalogue</h2>
        <label htmlFor="search">Search categories</label>
        <input id="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. terrain" />
        <div className="categories">{categories.filter(c => c.toLowerCase().includes(query.toLowerCase())).map(c => <div key={c}>{c}<small>{c === 'Terrain' && raster ? 'Relief loaded' : 'Planned'}</small></div>)}</div>
        <section>
          <h2>Surface relief</h2>
          <label htmlFor="dataset">Select all five terrain files, three land files, or two original relief files</label>
          <input id="dataset" type="file" accept=".json,.f32" multiple disabled={loading} onChange={e => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (files.length) void importFiles(files);
          }}/>
          <p className="muted" role="status">{loading ? 'Validating dataset…' : raster ? landFraction ? variability ? 'Terrain bundle loaded and checksums verified.' : 'Land bundle loaded and checksums verified.' : 'Dataset loaded and checksum verified.' : 'Files remain on your computer.'}</p>
          {error && <p className="error" role="alert">{error}</p>}
          {raster && <>
            <label className="check-label"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)}/> Show overlay</label>
            <label htmlFor="opacity">Opacity: {Math.round(opacity * 100)}%</label>
            <input id="opacity" type="range" min="0" max="1" step="0.05" value={opacity} onChange={e => setOpacity(Number(e.target.value))}/>
            <div className="view-switch" role="group" aria-label="Map view">
              <button type="button" aria-pressed={mode === 'relief'} onClick={() => setMode('relief')}>Raw values</button>
              <button type="button" aria-pressed={mode === 'compatibility'} onClick={() => setMode('compatibility')}>Single</button>
              <button type="button" aria-pressed={mode === 'combined'} onClick={() => setMode('combined')}>Combined</button>
              <button type="button" aria-pressed={mode === 'coverage'} onClick={() => setMode('coverage')}>Coverage</button>
            </div>
            <form className="elevation-filter" onSubmit={e => { e.preventDefault(); applyObservation(); }}>
              <h2>Active observations</h2>
              {METRICS.map(m => <div className="observation-summary" key={m}>
                <label className="check-label"><input type="checkbox" checked={drafts[m].enabled} disabled={!available.includes(m)} onChange={e => updateDraft(m, { enabled: e.target.checked })}/>{METRIC_LABELS[m]}</label>
                {available.includes(m) && <small>{settings[m].enabled ? 'Applied: ' + (matchingPreset(m, settings[m].observation)?.label ?? 'Custom') + ' · weight ' + settings[m].weight : 'Not active in combined view'}</small>}
              </div>)}
              <p className="muted">Enable observations to combine. Select a parameter below to edit its range and weight. Apply commits changes together. Single view uses the inspected parameter even if it is not enabled.</p>
              <h2>Edit / inspect parameter</h2>
              <label htmlFor="metric">Parameter</label>
              <select id="metric" value={metric} onChange={e => selectMetric(e.target.value as Metric)}>
                <option value="elevation">Elevation</option>
                <option value="variability" disabled={!variability}>Elevation variability (std)</option>
                <option value="localRelief" disabled={!localRelief}>Local relief (max − min)</option>
              </select>
              <label htmlFor="observation-preset">Named preset</label>
              <select id="observation-preset" value={draftPreset?.id ?? ''} onChange={e => {
                const id = e.target.value;
                setDrafts(old => ({ ...old, [metric]: selectPreset(metric, old[metric], id) })); setFilterError('');
              }}>
                <option value="" disabled>Custom values</option>
                {OBSERVATION_PRESETS[metric].map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
              <p className="muted">Presets fill the editable fields below. Click Apply observations to update the map. Ranges are approximate.</p>
              {metric !== 'elevation' && <p className="muted">Small values indicate flatter terrain within a cell. Larger values indicate greater vertical variation. Thresholds are exploratory, not universal.</p>}
              <label htmlFor="min-elevation">Minimum (m)</label>
              <input id="min-elevation" type="number" step="any" required value={draft.min} onChange={e => updateDraft(metric, { min: e.target.value })}/>
              <label htmlFor="max-elevation">Maximum (m)</label>
              <input id="max-elevation" type="number" step="any" required value={draft.max} onChange={e => updateDraft(metric, { max: e.target.value })}/>
              <label htmlFor="elevation-tolerance">Tolerance (m)</label>
              <input id="elevation-tolerance" type="number" min="0" step="any" required value={draft.tolerance} onChange={e => updateDraft(metric, { tolerance: e.target.value })}/>
              <label htmlFor="observation-weight">Weight (relative importance)</label>
              <input id="observation-weight" type="number" step="any" min="0" disabled={!draft.enabled} value={draft.weight} onChange={e => updateDraft(metric, { weight: e.target.value })}/>
              <button type="submit">Apply observations</button>
              <button type="button" onClick={resetObservations}>Reset observations</button>
              <p className="muted">{combined.observationCount} active applied observation(s). Weighted mean; a strong match can offset a mismatch. Variability and local relief are related: avoid double-weighting terrain.</p>
              {combined.observationCount === 0 && <p className="muted">No active observations. Enable at least one and apply to see combined results.</p>}
              {filterError && <p className="error" role="alert">{filterError}</p>}
              <p className="muted">Applied: {appliedPreset ? appliedPreset.label + ' · ' : 'Custom · '}{observation.min.toLocaleString()}–{observation.max.toLocaleString()} m; tolerance {observation.tolerance.toLocaleString()} m. Zero tolerance gives a strict range for this parameter (not a hard constraint on combined inference).</p>
            </form>
            {mode === 'relief' ? (terrainMax === null ? <div className="legend">{RELIEF_PALETTE.filter(s => s.value !== -1).map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{s.value.toLocaleString()} m</div>)}</div> :
              <div className="legend">{COMPATIBILITY_PALETTE.map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{(s.value * terrainMax).toLocaleString()} m{s.value === 1 ? '+' : ''}</div>)}</div>) :
              <><div className="legend">{COMPATIBILITY_PALETTE.map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{s.value.toFixed(2)}</div>)}</div><p className="muted">{mode === 'coverage' ? '0 = no known evidence; 1 = all active evidence known.' : '0 = no match; 1 = full match.'} {landFraction ? 'Transparent = outside land domain; grey = unknown.' : 'Transparent = no data.'} {mode !== 'coverage' && 'Scores are not probabilities.'}</p></>}
            <p className="muted">{landFraction ? 'Land-only elevation. Cells with any sampled land are included; offshore portions of coastal cells may still be coloured. Grey means missing elevation.' : 'Raw relief includes ocean depths. Load the land bundle to exclude ocean samples.'}</p>
            <p className="muted">{raster.manifest.sourceName}</p>
            <button type="button" disabled={loading} onClick={() => {setRaster(null); setLandFraction(null); setVariability(null); setLocalRelief(null); resetObservations(); setError('');}}>Unload dataset</button>
          </>}
        </section>
        <section><h2>Selected location</h2>
          {location ? <>
            <p>{location.lat.toFixed(4)}°, {location.lon.toFixed(4)}°</p>
            {cell && <p className="muted">Cell {cell.row}, {cell.column}</p>}
            {fraction !== null && <p>Sampled land fraction: <strong>{(fraction * 100).toFixed(1)}%</strong></p>}
            {domain === 'outside' && <p>Outside land domain</p>}
            {raster && domain !== 'outside' && <p>{landFraction ? 'Mean land elevation' : 'Mean surface relief'}: <strong>{value === null ? 'No data' : Math.round(value).toLocaleString() + ' m'}</strong></p>}
            {variability && index !== null && domain !== 'outside' && <p>Elevation variability: <strong>{Number.isFinite(variability.values[index]) ? variability.values[index].toFixed(1) + ' m' : 'No data'}</strong></p>}
            {localRelief && index !== null && domain !== 'outside' && <p>Local relief: <strong>{Number.isFinite(localRelief.values[index]) ? localRelief.values[index].toFixed(1) + ' m' : 'No data'}</strong></p>}
            {raster && mode === 'compatibility' && domain !== 'outside' && <p>Compatibility: <strong>{score === null ? 'Unknown' : score.toFixed(3)}</strong></p>}
            {result && (mode === 'combined' || mode === 'coverage') && <>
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
      <div className="map-panel"><WorldMap onSelect={setLocation} onStatus={setStatus} overlay={overlay} opacity={opacity}/><div className="map-status" role="status">{status} · {overlay ? (mode === 'relief' ? metricName : mode === 'combined' ? 'Combined compatibility' : mode === 'coverage' ? 'Evidence coverage' : metricName + ' compatibility') : 'No visible scientific layer'}</div></div>
    </main>
  </div>;
}
