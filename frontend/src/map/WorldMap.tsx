import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { basemapStyle, BASEMAP_OPTIONS, BASEMAP_STARTUP_TIMEOUT, overlayAnchor, waterCoverLayers, type BasemapMode } from './Basemap';
import { renderSmoothTile, SMOOTH_MAX_ZOOM } from '../layers/SmoothTiles';
import { encodePixels, renderRasterTile, RELIEF_MAX_ZOOM, TILE_SIZE, type RasterOverlay } from '../layers/ReliefTiles';

import { CoastlineClient } from './CoastlineClient';
import { RenderedTileCache } from './RenderedTileCache';
import { COAST_MAX_ZOOM,clipPixels,clipEncodedTile } from './CoastlineMask';

export interface Location { lat: number; lon: number }
interface Props {
  onSelect: (location: Location) => void;
  onStatus: (status: string) => void;
  overlay: RasterOverlay | null;
  opacity: number;
  location:Location|null;
  focusLocation:Location|null;
  clipCoast:boolean;
  coastlineFile:File|null;
}
const LAYER = 'geoatlas-relief';
let protocolCounter = 0;

export default function WorldMap({ onSelect, onStatus, overlay, opacity, location,focusLocation,clipCoast,coastlineFile }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [readyMap, setReadyMap] = useState<maplibregl.Map | null>(null);
  const [basemap,setBasemap]=useState<BasemapMode>('streets');
  const [retry,setRetry]=useState(0);
  const [basemapWarning,setBasemapWarning]=useState('');
  const [fallbackReason,setFallbackReason]=useState('');
  const camera=useRef({center:[0,20] as [number,number],zoom:1.4,bearing:0,pitch:0});

  const [coastline,setCoastline]=useState<{client:CoastlineClient;file:File|null}|null>(null);
  const [coastNote,setCoastNote]=useState('');
  const useStreetWater=clipCoast&&readyMap!==null&&mapRef.current===readyMap&&waterCoverLayers(basemap,readyMap.getStyle().layers).length>0;
  const coastClient=clipCoast&&!useStreetWater&&coastline&&coastline.file===coastlineFile?coastline.client:null;
  useEffect(()=>{
    setCoastline(null);setCoastNote('');
    if(!clipCoast||!readyMap||mapRef.current!==readyMap||useStreetWater)return;
    const controller=new AbortController();
    let cancelled=false;
    let client:CoastlineClient;
    try{client=new CoastlineClient();}
    catch(error){setCoastNote('Coastline unavailable: '+(error instanceof Error?error.message:String(error)));return;}
    setCoastNote('Preparing coastline…');
    const timer=window.setTimeout(()=>controller.abort(new Error('Coastline initialization timed out')),30000);
    void client.open(coastlineFile,new URL('./ne_110m_land.geojson',import.meta.url).href,controller.signal).then(()=>{
      controller.signal.throwIfAborted();
      setCoastline({client,file:coastlineFile});
      setCoastNote(client.label+(client.warning?' · '+client.warning:''));
    }).catch(error=>{
      if(!cancelled)
        setCoastNote('Coastline unavailable: '+(error instanceof Error?error.message:String(error)));
      client.dispose();
    }).finally(()=>window.clearTimeout(timer));
    return ()=>{cancelled=true;window.clearTimeout(timer);controller.abort();client.dispose();};
  },[clipCoast,coastlineFile,readyMap,useStreetWater]);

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
        // Repeat the world horizontally; raster requests use canonical XYZ tiles.
        renderWorldCopies:true,
        // Retain more recently visited basemap and raster tiles, within a
        // per-source cap. The separate PNG cache covers renderer eviction.
        maxTileCacheSize:128,maxTileCacheZoomLevels:8,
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
    const cache=new RenderedTileCache();
    let disposed=false;
    const waterLayers=useStreetWater?waterCoverLayers(basemap,map.getStyle().layers):[];
    const maxZoom=Math.max(overlay.detail?.maxZoom??0,overlay.smooth?SMOOTH_MAX_ZOOM:RELIEF_MAX_ZOOM,coastClient?COAST_MAX_ZOOM:0);
    maplibregl.addProtocol(protocol, async (params, abortController) => {
      const match = params.url.match(/\/([0-9]+)\/([0-9]+)\/([0-9]+)$/);
      if (!match) throw new Error('Invalid GeoAtlas tile URL');
      abortController.signal.throwIfAborted();
      const [z,x,y] = match.slice(1).map(Number);
      const signal=abortController.signal;
      const key=z+'/'+x+'/'+y;
      const cached=cache.get(key);
      if(cached)return {data:cached};
      let cacheable=true;
      const finish=(data:ArrayBuffer)=>{
        signal.throwIfAborted();
        if(!disposed&&cacheable)cache.put(key,data);
        return {data};
      };
      let mask:Uint8Array|null=null;
      if(coastClient){
        try{mask=await coastClient.tile(z,x,y,signal);}
        catch(error){signal.throwIfAborted();cacheable=false;onStatus('Coastline tile unavailable; unmasked fallback: '+(error instanceof Error?error.message:String(error)));}
      }
      signal.throwIfAborted();
      // Water-only tiles need no scientific sampling or GeoTIFF reads.
      if(mask&&!mask.some(v=>v!==0)){
        const data=await encodePixels(new Uint8ClampedArray(TILE_SIZE*TILE_SIZE*4));
        return finish(data);
      }
      const coarse=()=>{
        const pixels=overlay.smooth
          ?renderSmoothTile(overlay.smooth,overlay.colorAt,z,x,y)
          :renderRasterTile(overlay.colorAt,z,x,y,maxZoom);
        return encodePixels(mask?clipPixels(pixels,mask):pixels);
      };
      let data:ArrayBuffer;
      if(overlay.detail&&z>=overlay.detail.minZoom&&z<=overlay.detail.maxZoom){
        try{
          data=await overlay.detail.loadTile(z,x,y,signal);
          if(mask)data=await clipEncodedTile(data,mask,signal);
        }catch(error){
          signal.throwIfAborted();
          cacheable=false;
          onStatus('Native tile unavailable; coarse fallback: '+(error instanceof Error?error.message:String(error)));
          data=await coarse();
        }
      }else data=await coarse();
      return finish(data);
    });
    const dispose = () => {
      disposed=true;
      cache.clear();
      if (mapRef.current === map) {
        for(const water of waterLayers)if(map.getLayer(water.id))map.removeLayer(water.id);
        if (map.getLayer(LAYER)) map.removeLayer(LAYER);
        if (map.getSource(LAYER)) map.removeSource(LAYER);
      }
      maplibregl.removeProtocol(protocol);
    };
    try {
      map.addSource(LAYER, {
        type: 'raster', tiles: [protocol + '://tiles/{z}/{x}/{y}'],
        tileSize: TILE_SIZE, maxzoom: maxZoom,
        attribution: overlay.attribution+(coastClient?' · Coastline: Natural Earth':''),
      });
      const anchor = overlayAnchor(map.getStyle().layers);
      map.addLayer({
        id: LAYER, type: 'raster', source: LAYER,
        paint: { 'raster-opacity': 0.8, 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
      }, anchor);
      for(const water of waterLayers)map.addLayer(water,anchor);
    } catch (error) {
      dispose();
      onStatus(error instanceof Error ? error.message : 'Raster overlay failed');
      return;
    }
    return dispose;
  }, [readyMap, overlay, onStatus,coastClient,useStreetWater,basemap]);

  useEffect(() => {
    if (readyMap && mapRef.current === readyMap && readyMap.getLayer(LAYER)) {
      readyMap.setPaintProperty(LAYER, 'raster-opacity', opacity);
    }
  }, [readyMap, overlay, opacity,coastClient,useStreetWater,basemap]);

  useEffect(()=>{
    if(!readyMap||mapRef.current!==readyMap||!location)return;
    const marker=new maplibregl.Marker({color:'#244d75',scale:0.75}).setLngLat([location.lon,location.lat]).addTo(readyMap);
    return ()=>{marker.remove();};
  },[readyMap,location]);

  useEffect(()=>{
    if(!readyMap||mapRef.current!==readyMap||!focusLocation||location!==focusLocation)return;
    const {lat,lon}=focusLocation;
    // Keep the scientific selection exact; only the Mercator camera is clamped.
    readyMap.jumpTo({center:[lon,Math.max(-85.051129,Math.min(85.051129,lat))],zoom:Math.max(6,readyMap.getZoom())});
  },[readyMap,focusLocation,location]);

  return <>
    <div ref={container} className="map" aria-label="Interactive world map"/>
    <div className="basemap-controls">
      <label htmlFor="basemap-mode">Basemap</label>
      <select id="basemap-mode" value={basemap} onChange={event=>chooseBasemap(event.target.value as BasemapMode)}>
        {Object.entries(BASEMAP_OPTIONS).map(([key,option])=><option key={key} value={key}>{option.label}</option>)}
      </select>
      <button type="button" onClick={()=>chooseBasemap(basemap==='outline'?'streets':basemap)}>{basemap==='outline'?'Retry streets':'Reload map'}</button>
      {clipCoast&&(useStreetWater||coastNote)&&<small className="coastline-note">{useStreetWater?'Coastline: street map water polygons':coastNote}</small>}
      {(fallbackReason||basemapWarning)&&<details className="basemap-warning"><summary>Map resource warning</summary><p>{fallbackReason||basemapWarning}</p>{fallbackReason&&basemapWarning&&<p>{basemapWarning}</p>}</details>}
    </div>
  </>;
}
