import { useState } from 'react';
import WorldMap, { type Location } from './map/WorldMap';
import { loadLocalRaster, valueAt, type ScalarRaster } from './layers/ScalarRaster';
import { RELIEF_PALETTE } from './layers/ReliefTiles';
import { GLOBAL_GRID } from './grid/GridDefinition';

const categories = ['Terrain', 'Climate', 'Hydrology', 'Soil & geology', 'Vegetation', 'Architecture', 'History & culture', 'Street View metas'];

export default function App() {
  const [location, setLocation] = useState<Location | null>(null);
  const [status, setStatus] = useState('Loading basemap…');
  const [query, setQuery] = useState('');
  const [raster, setRaster] = useState<ScalarRaster | null>(null);
  const [opacity, setOpacity] = useState(0.8);
  const [visible, setVisible] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const value = raster && location ? valueAt(raster, location.lat, location.lon) : null;
  const cell = location ? GLOBAL_GRID.coordinateToCell(location.lat, location.lon) : null;

  async function importFiles(files: File[]) {
    setLoading(true); setError('');
    try {
      const loaded = await loadLocalRaster(files);
      if (loaded.manifest.id !== 'etopo-2022-v1-60s-surface-mean' || loaded.manifest.unit !== 'm') {
        throw new Error('This prototype expects the ETOPO surface relief dataset');
      }
      setRaster(loaded); setVisible(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dataset import failed');
    } finally { setLoading(false); }
  }

  return <div className="app">
    <header><div><h1>GeoAtlas</h1><p>Geographic inference & exploration</p></div><span className="version">0.0.2 · relief preview</span></header>
    <main>
      <aside>
        <h2>Feature catalogue</h2>
        <label htmlFor="search">Search categories</label>
        <input id="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. terrain" />
        <div className="categories">{categories.filter(c => c.toLowerCase().includes(query.toLowerCase())).map(c => <div key={c}>{c}<small>{c === 'Terrain' && raster ? 'Relief loaded' : 'Planned'}</small></div>)}</div>
        <section>
          <h2>Surface relief</h2>
          <label htmlFor="dataset">Select manifest.json and relief.f32 together</label>
          <input id="dataset" type="file" accept=".json,.f32" multiple disabled={loading} onChange={e => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (files.length) void importFiles(files);
          }}/>
          <p className="muted" role="status">{loading ? 'Validating dataset…' : raster ? 'Dataset loaded and checksum verified.' : 'Files remain on your computer.'}</p>
          {error && <p className="error" role="alert">{error}</p>}
          {raster && <>
            <label className="check-label"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)}/> Show relief</label>
            <label htmlFor="opacity">Opacity: {Math.round(opacity * 100)}%</label>
            <input id="opacity" type="range" min="0" max="1" step="0.05" value={opacity} onChange={e => setOpacity(Number(e.target.value))}/>
            <div className="legend">{RELIEF_PALETTE.filter(s => s.value !== -1).map(s => <div key={s.value}><span style={{background: 'rgb(' + s.color.join(',') + ')'}}/>{s.value.toLocaleString()} m</div>)}</div>
            <p className="muted">Negative values include ocean depths and below-sea-level land. Mixed coastal cells are not land-only elevation.</p>
            <p className="muted">{raster.manifest.sourceName}</p>
            <button type="button" disabled={loading} onClick={() => {setRaster(null); setError('');}}>Unload dataset</button>
          </>}
        </section>
        <section><h2>Selected location</h2>
          {location ? <>
            <p>{location.lat.toFixed(4)}°, {location.lon.toFixed(4)}°</p>
            {cell && <p className="muted">Cell {cell.row}, {cell.column}</p>}
            {raster && <p>Mean surface relief: <strong>{value === null ? 'No data' : Math.round(value).toLocaleString() + ' m'}</strong></p>}
          </> : <p className="muted">Click the map to inspect a location.</p>}
        </section>
      </aside>
      <div className="map-panel"><WorldMap onSelect={setLocation} onStatus={setStatus} raster={visible ? raster : null} opacity={opacity}/><div className="map-status" role="status">{status} · {raster && visible ? 'Surface relief' : 'No visible scientific layer'}</div></div>
    </main>
  </div>;
}
