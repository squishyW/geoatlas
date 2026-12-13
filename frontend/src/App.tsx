import { useMemo, useState } from 'react';
import WorldMap, { type Location } from './map/WorldMap';
import { loadLocalRaster, valueAt, type ScalarRaster } from './layers/ScalarRaster';
import { RELIEF_PALETTE, reliefColor, type RasterOverlay } from './layers/ReliefTiles';
import { COMPATIBILITY_PALETTE, compatibilityColor } from './layers/CompatibilityPalette';
import { bindElevationRaster, elevationParameter, type ElevationObservation } from './features/ElevationParameter';
import { GLOBAL_GRID } from './grid/GridDefinition';
import { domainAt, loadLandBundle } from './layers/LandBundle';
import { bindTerrainRaster, terrainParameter, TERRAIN_METRICS } from './features/TerrainParameter';

import { OBSERVATION_PRESETS, matchingPreset, type ObservationMetric } from './features/ObservationPresets';

type Metric = ObservationMetric;
const ELEVATION_DEFAULT = { min: 500, max: 1500, tolerance: 200 };
function toDraft(o: ElevationObservation) {
  return { min: String(o.min), max: String(o.max), tolerance: String(o.tolerance) };
}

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
  const [mode, setMode] = useState<'relief' | 'compatibility'>('relief');
  const [observation, setObservation] = useState<ElevationObservation>({ min: 500, max: 1500, tolerance: 200 });
  const [draft, setDraft] = useState({ min: '500', max: '1500', tolerance: '200' });
  const [filterError, setFilterError] = useState('');
  const [visible, setVisible] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const value = raster && location ? valueAt(raster, location.lat, location.lon) : null;
  const cell = location ? GLOBAL_GRID.coordinateToCell(location.lat, location.lon) : null;

  const draftPreset = Object.values(draft).some(v => !v.trim()) ? undefined : matchingPreset(metric, {
    min: Number(draft.min), max: Number(draft.max), tolerance: Number(draft.tolerance),
  });
  const appliedPreset = matchingPreset(metric, observation);
  const activeRaster = metric === 'elevation' ? raster : metric === 'variability' ? variability : localRelief;
  const metricName = metric === 'elevation' ? (landFraction ? 'Mean land elevation' : 'Mean surface relief') : TERRAIN_METRICS[metric].name;
  const terrainMax = metric === 'elevation' ? null : TERRAIN_METRICS[metric].displayMax;
  const parameter = useMemo(() => activeRaster ? (metric === 'elevation'
    ? bindElevationRaster(activeRaster, observation)
    : bindTerrainRaster(activeRaster, metric, observation)) : null, [activeRaster, observation, metric]);
  const index = cell ? GLOBAL_GRID.cellToIndex(cell.row, cell.column) : null;
  const fraction = index !== null && landFraction ? landFraction.values[index] : null;
  const domain = fraction === null ? null : domainAt(fraction);
  const score = index !== null && parameter && domain !== 'outside' ? parameter.scoreAt(index) : null;
  const overlay = useMemo<RasterOverlay | null>(() => {
    if (!activeRaster || !visible) return null;
    return {
      attribution: landFraction ? 'NOAA NCEI ETOPO 2022 · Natural Earth' : 'NOAA NCEI ETOPO 2022',
      colorAt: index => {
        if (landFraction && domainAt(landFraction.values[index]) === 'outside') return [0, 0, 0, 0];
        if (mode === 'compatibility' && parameter) {
          const s = parameter.scoreAt(index);
          return s === null && landFraction ? [156, 156, 156, 255] : compatibilityColor(s);
        }
        const raw = activeRaster.values[index];
        if (!Number.isFinite(raw)) return landFraction ? [156, 156, 156, 255] : [0, 0, 0, 0];
        return terrainMax === null ? reliefColor(raw) : compatibilityColor(Math.min(1, Math.max(0, raw / terrainMax)));
      },
    };
  }, [activeRaster, visible, mode, parameter, landFraction, terrainMax]);

  function selectMetric(next: Metric) {
    const defaults = next === 'elevation' ? ELEVATION_DEFAULT : TERRAIN_METRICS[next].defaultObservation;
    setMetric(next); setObservation(defaults); setDraft(toDraft(defaults)); setFilterError('');
  }

  function applyObservation() {
    try {
      if (Object.values(draft).some(value => !value.trim())) throw new Error('Enter all three values.');
      const next = { min: Number(draft.min), max: Number(draft.max), tolerance: Number(draft.tolerance) };
      (metric === 'elevation' ? elevationParameter : terrainParameter(metric)).compile(next);
      setObservation(next); setMode('compatibility'); setVisible(true); setFilterError('');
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
      selectMetric('elevation'); setVisible(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dataset import failed');
    } finally { setLoading(false); }
  }

  return <div className="app">
    <header><div><h1>GeoAtlas</h1><p>Geographic inference & exploration</p></div><span className="version">0.0.5 · terrain preview</span></header>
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
              <button type="button" aria-pressed={mode === 'compatibility'} onClick={() => setMode('compatibility')}>Compatibility</button>
            </div>
            <form className="elevation-filter" onSubmit={e => { e.preventDefault(); applyObservation(); }}>
              <h2>Terrain observation</h2>
              <label htmlFor="metric">Parameter</label>
              <select id="metric" value={metric} onChange={e => selectMetric(e.target.value as Metric)}>
                <option value="elevation">Elevation</option>
                <option value="variability" disabled={!variability}>Elevation variability (std)</option>
                <option value="localRelief" disabled={!localRelief}>Local relief (max − min)</option>
              </select>
              <label htmlFor="observation-preset">Named preset</label>
              <select id="observation-preset" value={draftPreset?.id ?? ''} onChange={e => {
                const preset = OBSERVATION_PRESETS[metric].find(p => p.id === e.target.value);
                if (preset) { setDraft(toDraft(preset.observation)); setFilterError(''); }
              }}>
                <option value="" disabled>Custom values</option>
                {OBSERVATION_PRESETS[metric].map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
              <p className="muted">Presets fill the editable fields below. Click Apply filter to update the map. Ranges are approximate.</p>
              {metric !== 'elevation' && <p className="muted">Small values indicate flatter terrain within a cell. Larger values indicate greater vertical variation. Thresholds are exploratory, not universal.</p>}
              <label htmlFor="min-elevation">Minimum (m)</label>
              <input id="min-elevation" type="number" step="any" required value={draft.min} onChange={e => setDraft(d => ({ ...d, min: e.target.value }))}/>
              <label htmlFor="max-elevation">Maximum (m)</label>
              <input id="max-elevation" type="number" step="any" required value={draft.max} onChange={e => setDraft(d => ({ ...d, max: e.target.value }))}/>
              <label htmlFor="elevation-tolerance">Tolerance (m)</label>
              <input id="elevation-tolerance" type="number" min="0" step="any" required value={draft.tolerance} onChange={e => setDraft(d => ({ ...d, tolerance: e.target.value }))}/>
              <button type="submit">Apply filter</button>
              {filterError && <p className="error" role="alert">{filterError}</p>}
              <p className="muted">Applied: {appliedPreset ? appliedPreset.label + ' · ' : 'Custom · '}{observation.min.toLocaleString()}–{observation.max.toLocaleString()} m; tolerance {observation.tolerance.toLocaleString()} m. Zero tolerance gives a strict range.</p>
            </form>
            {mode === 'relief' ? (terrainMax === null ? <div className="legend">{RELIEF_PALETTE.filter(s => s.value !== -1).map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{s.value.toLocaleString()} m</div>)}</div> :
              <div className="legend">{COMPATIBILITY_PALETTE.map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{(s.value * terrainMax).toLocaleString()} m{s.value === 1 ? '+' : ''}</div>)}</div>) :
              <><div className="legend">{COMPATIBILITY_PALETTE.map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{s.value.toFixed(2)}</div>)}</div><p className="muted">0 = no match; 1 = full match. {landFraction ? 'Transparent = outside land domain; grey = unknown.' : 'Transparent = no data.'} Scores are not probabilities.</p></>}
            <p className="muted">{landFraction ? 'Land-only elevation. Cells with any sampled land are included; offshore portions of coastal cells may still be coloured. Grey means missing elevation.' : 'Raw relief includes ocean depths. Load the land bundle to exclude ocean samples.'}</p>
            <p className="muted">{raster.manifest.sourceName}</p>
            <button type="button" disabled={loading} onClick={() => {setRaster(null); setLandFraction(null); setVariability(null); setLocalRelief(null); selectMetric('elevation'); setError('');}}>Unload dataset</button>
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
          </> : <p className="muted">Click the map to inspect a location.</p>}
        </section>
      </aside>
      <div className="map-panel"><WorldMap onSelect={setLocation} onStatus={setStatus} overlay={overlay} opacity={opacity}/><div className="map-status" role="status">{status} · {overlay ? (mode === 'relief' ? metricName : metricName + ' compatibility') : 'No visible scientific layer'}</div></div>
    </main>
  </div>;
}
