import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { basemapStyle, BASEMAP_OPTIONS, BASEMAP_STARTUP_TIMEOUT, overlayAnchor, type BasemapMode } from './Basemap';
import { encodeSmoothTile, SMOOTH_MAX_ZOOM } from '../layers/SmoothTiles';
import { encodeRasterTile, RELIEF_MAX_ZOOM, TILE_SIZE, type RasterOverlay } from '../layers/ReliefTiles';

export interface Location { lat: number; lon: number }
interface Props {
  onSelect: (location: Location) => void;
  onStatus: (status: string) => void;
  overlay: RasterOverlay | null;
  opacity: number;
  location:Location|null;
}
const LAYER = 'geoatlas-relief';
let protocolCounter = 0;

export default function WorldMap({ onSelect, onStatus, overlay, opacity, location }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [readyMap, setReadyMap] = useState<maplibregl.Map | null>(null);
  const [basemap,setBasemap]=useState<BasemapMode>('streets');
  const [retry,setRetry]=useState(0);
  const [basemapWarning,setBasemapWarning]=useState('');
  const [fallbackReason,setFallbackReason]=useState('');
  const camera=useRef({center:[0,20] as [number,number],zoom:1.4,bearing:0,pitch:0});

  function chooseBasemap(mode:BasemapMode){
    setFallbackReason('');
    setBasemapWarning('');
    setBasemap(mode);
    setRetry(n=>n+1);
  }

  useEffect(() => {
    if (!container.current) return;
    const label=BASEMAP_OPTIONS[basemap].label;
    setReadyMap(null);
    setBasemapWarning('');
    onStatus('Loading '+label+'…');
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: basemapStyle(basemap,new URL('./ne_110m_land.geojson', import.meta.url).href),
        ...camera.current,minZoom:0,
        renderWorldCopies:false,
      });
    } catch (error) {
      onStatus('Map initialization failed. Check WebGL support.');
      setBasemapWarning(error instanceof Error?error.message:String(error));
      return;
    }
    mapRef.current=map;
    map.addControl(new maplibregl.NavigationControl(),'top-right');
    let loaded=false;
    let lastError='';
    // A tile, glyph or sprite error is not proof that the style failed.
    // Wait for style readiness and report resource failures separately.
    const timer=basemap==='outline'?undefined:window.setTimeout(()=>{
      if(mapRef.current!==map||loaded)return;
      setFallbackReason(label+' did not initialize. '+(lastError||'Startup timed out.'));
      setBasemap('outline');
    },BASEMAP_STARTUP_TIMEOUT);
    const ready=()=>{
      if(mapRef.current!==map||loaded)return;
      loaded=true;
      window.clearTimeout(timer);
      setReadyMap(map);
      onStatus(label+' ready');
    };
    map.on('style.load',ready);
    map.on('load',ready);
    map.on('error',event=>{
      if(mapRef.current!==map)return;
      lastError=event.error.message;
      console.warn('GeoAtlas map resource error:',event.error);
      setBasemapWarning(lastError);
    });
    map.on('click',event=>onSelect({lat:event.lngLat.lat,lon:event.lngLat.wrap().lng}));
    return ()=>{
      window.clearTimeout(timer);
      const center=map.getCenter();
      camera.current={center:[center.lng,center.lat],zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()};
      mapRef.current=null;
      map.remove();
    };
  },[basemap,retry,onSelect,onStatus]);

  useEffect(() => {
    const map = readyMap;
    if (!map || mapRef.current !== map || !overlay) return;
    const protocol = 'geoatlasrelief' + (++protocolCounter);
    maplibregl.addProtocol(protocol, async (params, abortController) => {
      const match = params.url.match(/\/([0-9]+)\/([0-9]+)\/([0-9]+)$/);
      if (!match) throw new Error('Invalid GeoAtlas tile URL');
      abortController.signal.throwIfAborted();
      const [z,x,y] = match.slice(1).map(Number);
      const coarse = () => overlay.smooth
        ? encodeSmoothTile(overlay.smooth,overlay.colorAt,z,x,y)
        : encodeRasterTile(overlay.colorAt,z,x,y,Math.max(RELIEF_MAX_ZOOM,overlay.detail?.maxZoom??0));
      let data:ArrayBuffer;
      if(overlay.detail && z>=overlay.detail.minZoom && z<=overlay.detail.maxZoom){
        try{data=await overlay.detail.loadTile(z,x,y,abortController.signal);}
        catch(error){
          abortController.signal.throwIfAborted();
          onStatus('Native tile unavailable; coarse fallback: '+(error instanceof Error?error.message:String(error)));
          data=await coarse();
        }
      }else data=await coarse();
      abortController.signal.throwIfAborted();
      return { data };
    });
    const dispose = () => {
      if (mapRef.current === map) {
        if (map.getLayer(LAYER)) map.removeLayer(LAYER);
        if (map.getSource(LAYER)) map.removeSource(LAYER);
      }
      maplibregl.removeProtocol(protocol);
    };
    try {
      map.addSource(LAYER, {
        type: 'raster', tiles: [protocol + '://tiles/{z}/{x}/{y}'],
        tileSize: TILE_SIZE, maxzoom: Math.max(overlay.detail?.maxZoom ?? 0, overlay.smooth ? SMOOTH_MAX_ZOOM : RELIEF_MAX_ZOOM),
        attribution: overlay.attribution,
      });
      const anchor = overlayAnchor(map.getStyle().layers);
      map.addLayer({
        id: LAYER, type: 'raster', source: LAYER,
        paint: { 'raster-opacity': 0.8, 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
      }, anchor);
    } catch (error) {
      dispose();
      onStatus(error instanceof Error ? error.message : 'Raster overlay failed');
      return;
    }
    return dispose;
  }, [readyMap, overlay, onStatus]);

  useEffect(() => {
    if (readyMap && mapRef.current === readyMap && readyMap.getLayer(LAYER)) {
      readyMap.setPaintProperty(LAYER, 'raster-opacity', opacity);
    }
  }, [readyMap, overlay, opacity]);

  useEffect(()=>{
    if(!readyMap||mapRef.current!==readyMap||!location)return;
    const marker=new maplibregl.Marker({color:'#244d75',scale:0.75}).setLngLat([location.lon,location.lat]).addTo(readyMap);
    return ()=>{marker.remove();};
  },[readyMap,location]);

  return <>
    <div ref={container} className="map" aria-label="Interactive world map"/>
    <div className="basemap-controls">
      <label htmlFor="basemap-mode">Basemap</label>
      <select id="basemap-mode" value={basemap} onChange={event=>chooseBasemap(event.target.value as BasemapMode)}>
        {Object.entries(BASEMAP_OPTIONS).map(([key,option])=><option key={key} value={key}>{option.label}</option>)}
      </select>
      <button type="button" onClick={()=>chooseBasemap(basemap==='outline'?'streets':basemap)}>{basemap==='outline'?'Retry streets':'Reload map'}</button>
      {(fallbackReason||basemapWarning)&&<details className="basemap-warning"><summary>Map resource warning</summary><p>{fallbackReason||basemapWarning}</p>{fallbackReason&&basemapWarning&&<p>{basemapWarning}</p>}</details>}
    </div>
  </>;
}
