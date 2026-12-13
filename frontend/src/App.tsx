import { useMemo, useState } from 'react';
import WorldMap, { type Location } from './map/WorldMap';
import { loadLocalRaster, valueAt, type ScalarRaster } from './layers/ScalarRaster';
import { RELIEF_PALETTE, reliefColor, type RasterOverlay } from './layers/ReliefTiles';
import { COMPATIBILITY_PALETTE, compatibilityColor } from './layers/CompatibilityPalette';
import { bindElevationRaster, elevationParameter, type ElevationObservation } from './features/ElevationParameter';
import { GLOBAL_GRID } from './grid/GridDefinition';
import { domainAt, loadLandBundle } from './layers/LandBundle';

const categories = ['Terrain', 'Climate', 'Hydrology', 'Soil & geology', 'Vegetation', 'Architecture', 'History & culture', 'Street View metas'];

export default function App() {
  const [location, setLocation] = useState<Location | null>(null);
  const [status, setStatus] = useState('Loading basemap…');
  const [query, setQuery] = useState('');
  const [raster, setRaster] = useState<ScalarRaster | null>(null);
  const [landFraction, setLandFraction] = useState<ScalarRaster | null>(null);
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

  const parameter = useMemo(() => raster ? bindElevationRaster(raster, observation) : null, [raster, observation]);
  const index = cell ? GLOBAL_GRID.cellToIndex(cell.row, cell.column) : null;
  const fraction = index !== null && landFraction ? landFraction.values[index] : null;
  const domain = fraction === null ? null : domainAt(fraction);
  const score = index !== null && parameter && domain !== 'outside' ? parameter.scoreAt(index) : null;
  const overlay = useMemo<RasterOverlay | null>(() => {
    if (!raster || !visible) return null;
    return {
      attribution: landFraction ? 'NOAA NCEI ETOPO 2022 · Natural Earth' : 'NOAA NCEI ETOPO 2022',
      colorAt: index => {
        if (landFraction && domainAt(landFraction.values[index]) === 'outside') return [0, 0, 0, 0];
        if (mode === 'compatibility' && parameter) {
          const s = parameter.scoreAt(index);
          return s === null && landFraction ? [156, 156, 156, 255] : compatibilityColor(s);
        }
        return landFraction && Number.isNaN(raster.values[index]) ? [156, 156, 156, 255] : reliefColor(raster.values[index]);
      },
    };
  }, [raster, visible, mode, parameter, landFraction]);

  function applyObservation() {
    try {
      if (Object.values(draft).some(value => !value.trim())) throw new Error('Enter all three values.');
      const next = { min: Number(draft.min), max: Number(draft.max), tolerance: Number(draft.tolerance) };
      elevationParameter.compile(next);
      setObservation(next); setMode('compatibility'); setVisible(true); setFilterError('');
    } catch (e) {
      setFilterError(e instanceof Error ? e.message : 'Invalid elevation range');
    }
  }

  async function importFiles(files: File[]) {
    setLoading(true); setError('');
    try {
      if (files.length === 3) {
        const bundle = await loadLandBundle(files);
        setRaster(bundle.elevation); setLandFraction(bundle.fraction);
      } else {
        const loaded = await loadLocalRaster(files);
        if (loaded.manifest.id !== 'etopo-2022-v1-60s-surface-mean' || loaded.manifest.unit !== 'm') {
          throw new Error('Select the original relief dataset or the complete land bundle');
        }
        setRaster(loaded); setLandFraction(null);
      }
      setVisible(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dataset import failed');
    } finally { setLoading(false); }
  }

  return <div className="app">
    <header><div><h1>GeoAtlas</h1><p>Geographic inference & exploration</p></div><span className="version">0.0.4 · land-domain preview</span></header>
    <main>
      <aside>
        <h2>Feature catalogue</h2>
        <label htmlFor="search">Search categories</label>
        <input id="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. terrain" />
        <div className="categories">{categories.filter(c => c.toLowerCase().includes(query.toLowerCase())).map(c => <div key={c}>{c}<small>{c === 'Terrain' && raster ? 'Relief loaded' : 'Planned'}</small></div>)}</div>
        <section>
          <h2>Surface relief</h2>
          <label htmlFor="dataset">Select the three land bundle files together, or the original two relief files</label>
          <input id="dataset" type="file" accept=".json,.f32" multiple disabled={loading} onChange={e => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (files.length) void importFiles(files);
          }}/>
          <p className="muted" role="status">{loading ? 'Validating dataset…' : raster ? landFraction ? 'Land bundle loaded and checksums verified.' : 'Dataset loaded and checksum verified.' : 'Files remain on your computer.'}</p>
          {error && <p className="error" role="alert">{error}</p>}
          {raster && <>
            <label className="check-label"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)}/> Show overlay</label>
            <label htmlFor="opacity">Opacity: {Math.round(opacity * 100)}%</label>
            <input id="opacity" type="range" min="0" max="1" step="0.05" value={opacity} onChange={e => setOpacity(Number(e.target.value))}/>
            <div className="view-switch" role="group" aria-label="Map view">
              <button type="button" aria-pressed={mode === 'relief'} onClick={() => setMode('relief')}>Relief</button>
              <button type="button" aria-pressed={mode === 'compatibility'} onClick={() => setMode('compatibility')}>Compatibility</button>
            </div>
            <form className="elevation-filter" onSubmit={e => { e.preventDefault(); applyObservation(); }}>
              <h2>Elevation observation</h2>
              <label htmlFor="min-elevation">Minimum (m)</label>
              <input id="min-elevation" type="number" step="any" required value={draft.min} onChange={e => setDraft(d => ({ ...d, min: e.target.value }))}/>
              <label htmlFor="max-elevation">Maximum (m)</label>
              <input id="max-elevation" type="number" step="any" required value={draft.max} onChange={e => setDraft(d => ({ ...d, max: e.target.value }))}/>
              <label htmlFor="elevation-tolerance">Tolerance (m)</label>
              <input id="elevation-tolerance" type="number" min="0" step="any" required value={draft.tolerance} onChange={e => setDraft(d => ({ ...d, tolerance: e.target.value }))}/>
              <button type="submit">Apply elevation filter</button>
              {filterError && <p className="error" role="alert">{filterError}</p>}
              <p className="muted">Applied: {observation.min.toLocaleString()}–{observation.max.toLocaleString()} m; tolerance {observation.tolerance.toLocaleString()} m. Zero tolerance gives a strict range.</p>
            </form>
            {mode === 'relief' ? <div className="legend">{RELIEF_PALETTE.filter(s => s.value !== -1).map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{s.value.toLocaleString()} m</div>)}</div> :
              <><div className="legend">{COMPATIBILITY_PALETTE.map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{s.value.toFixed(2)}</div>)}</div><p className="muted">0 = no match; 1 = full match. {landFraction ? 'Transparent = outside land domain; grey = unknown.' : 'Transparent = no data.'} Scores are not probabilities.</p></>}
            <p className="muted">{landFraction ? 'Land-only elevation. Cells with any sampled land are included; offshore portions of coastal cells may still be coloured. Grey means missing elevation.' : 'Raw relief includes ocean depths. Load the land bundle to exclude ocean samples.'}</p>
            <p className="muted">{raster.manifest.sourceName}</p>
            <button type="button" disabled={loading} onClick={() => {setRaster(null); setLandFraction(null); setError('');}}>Unload dataset</button>
          </>}
        </section>
        <section><h2>Selected location</h2>
          {location ? <>
            <p>{location.lat.toFixed(4)}°, {location.lon.toFixed(4)}°</p>
            {cell && <p className="muted">Cell {cell.row}, {cell.column}</p>}
            {fraction !== null && <p>Sampled land fraction: <strong>{(fraction * 100).toFixed(1)}%</strong></p>}
            {domain === 'outside' && <p>Outside land domain</p>}
            {raster && domain !== 'outside' && <p>{landFraction ? 'Mean land elevation' : 'Mean surface relief'}: <strong>{value === null ? 'No data' : Math.round(value).toLocaleString() + ' m'}</strong></p>}
            {raster && mode === 'compatibility' && domain !== 'outside' && <p>Compatibility: <strong>{score === null ? 'Unknown' : score.toFixed(3)}</strong></p>}
          </> : <p className="muted">Click the map to inspect a location.</p>}
        </section>
      </aside>
      <div className="map-panel"><WorldMap onSelect={setLocation} onStatus={setStatus} overlay={overlay} opacity={opacity}/><div className="map-status" role="status">{status} · {overlay ? (mode === 'relief' ? (landFraction ? 'Land elevation' : 'Surface relief') : (landFraction ? 'Land elevation compatibility' : 'Surface relief compatibility')) : 'No visible scientific layer'}</div></div>
    </main>
  </div>;
}
