import { useState } from 'react';
import WorldMap, { type Location } from './map/WorldMap';

const categories = ['Terrain', 'Climate', 'Hydrology', 'Soil & geology', 'Vegetation', 'Architecture', 'History & culture', 'Street View metas'];

export default function App() {
  const [location, setLocation] = useState<Location | null>(null);
  const [status, setStatus] = useState('Loading basemap…');
  const [query, setQuery] = useState('');
  return <div className="app">
    <header><div><h1>GeoAtlas</h1><p>Geographic inference & exploration</p></div><span className="version">0.0.1 · prototype</span></header>
    <main>
      <aside>
        <h2>Feature catalogue</h2>
        <label htmlFor="search">Search categories</label>
        <input id="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. terrain" />
        <p className="muted">Scientific layers are not installed yet.</p>
        <div className="categories">{categories.filter(c => c.toLowerCase().includes(query.toLowerCase())).map(c => <div key={c}>{c}<small>Planned</small></div>)}</div>
        <section><h2>Selected location</h2>
          {location ? <p>{location.lat.toFixed(4)}°, {location.lon.toFixed(4)}°</p> : <p className="muted">Click the map to inspect a location.</p>}
        </section>
      </aside>
      <div className="map-panel"><WorldMap onSelect={setLocation} onStatus={setStatus}/><div className="map-status" role="status">{status} · No inference layers</div></div>
    </main>
  </div>;
}
