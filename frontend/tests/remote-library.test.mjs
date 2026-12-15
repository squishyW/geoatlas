import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createServer} from 'node:http';
import {GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {discoverRemoteLibrary,openRemoteLibrary} from '../src/layers/RemoteLibrary.ts';
import {prepareLocalSelection} from '../src/layers/LocalLibrary.ts';
import {datasetFor} from '../src/layers/DatasetStore.ts';

const url=new URL('https://example.test/geoatlas/catalogue/overview-v1/catalogue.json');
const grid=GLOBAL_GRID.definition;
const count=GLOBAL_GRID.cellCount;
const sha=data=>createHash('sha256').update(data).digest('hex');
const bytes=value=>Buffer.from(JSON.stringify(value),'utf8');

function fixture(){
  const files=new Map(),reads=[];
  const base=new URL('./',url);
  const add=(path,data)=>{
    files.set(new URL(path,base).href,data);
    return {url:path,bytes:data.byteLength,sha256:sha(data)};
  };
  const make=(folder,file,id,unit,value)=>{
    const data=Buffer.from(new Float32Array(count).fill(value).buffer);
    const m={id,unit,grid,file,bytes:data.byteLength,dtype:'float32',
      byteOrder:'little',layout:'north-to-south, west-to-east, row-major',nodata:'NaN',
      sha256:sha(data),validCells:count,source:{name:'Fixture data'},limitations:'Test only'};
    const asset={...add('bundles/'+folder+'/'+file+'.gz',gzipSync(data)),file,
      encoding:'gzip',decodedBytes:m.bytes,decodedSha256:m.sha256};
    return {m,asset};
  };
  const bundle=(id,features,required,manifest,assets)=>({id,kind:'scientific',features,required,
    overview:{grid,resolutionDegrees:0.1,manifest:add('bundles/'+id+'/manifest.json',bytes(manifest)),assets},nativeLevels:[]});
  const e=make('terrain','land-relief.f32','etopo-2022-v1-60s-land-mean','m',50);
  const l=make('terrain','land-fraction.f32','natural-earth-land-fraction','1',1);
  const s=make('terrain','terrain-std.f32','etopo-2022-v1-60s-land-std','m',5);
  const r=make('terrain','terrain-range.f32','etopo-2022-v1-60s-land-range','m',20);
  const t=make('tree-cover','tree-cover.f32','copernicus-lc100-v3.0.1-2019-tree-cover','%',40);
  const catalogue={schema:'geoatlas-catalogue-v1',release:'overview-v1',attribution:add('ATTRIBUTION.md',Buffer.from('Fixture')),
    bundles:[bundle('terrain',['elevation','variability','localRelief'],true,{...e.m,landFraction:l.m,variability:s.m,localRelief:r.m},[e.asset,l.asset,s.asset,r.asset]),
    bundle('tree-cover',['treeCover'],false,t.m,[t.asset])]};
  const update=()=>files.set(url.href,bytes(catalogue));
  update();
  const fetcher=async(input,init)=>{
    init?.signal?.throwIfAborted();
    reads.push(String(input));
    const data=files.get(String(input));
    return data?new Response(data):new Response('missing',{status:404});
  };
  return {files,reads,fetcher,catalogue,update,make,bundle,tree:new URL(t.asset.url,base).href};
}

test('published catalogue discovers metadata and downloads only required or selected layers',async()=>{
  const f=fixture();
  const start=await openRemoteLibrary(url,undefined,f.fetcher);
  assert.deepEqual(start.catalogue.features,['elevation','variability','localRelief','treeCover']);
  assert.equal(start.store.rasters.size,4);
  assert.ok(!f.reads.includes(f.tree));
  assert.equal(datasetFor(start.store,'elevation').values[0],50);
  const next=await prepareLocalSelection(start.catalogue,start.store,['treeCover']);
  assert.equal(datasetFor(next,'treeCover').values[0],40);
  assert.equal(f.reads.filter(r=>r===f.tree).length,1);
  await prepareLocalSelection(start.catalogue,next,['treeCover']);
  assert.equal(f.reads.filter(r=>r===f.tree).length,1);
  const less=await prepareLocalSelection(start.catalogue,next,[]);
  assert.equal(less.rasters.size,4);
  assert.equal(datasetFor(less,'treeCover'),undefined);
});

test('compressed corruption does not mutate prior selection',async()=>{
  const f=fixture();
  const start=await openRemoteLibrary(url,undefined,f.fetcher);
  const corrupt=Buffer.from(f.files.get(f.tree));corrupt[10]^=1;f.files.set(f.tree,corrupt);
  await assert.rejects(prepareLocalSelection(start.catalogue,start.store,['treeCover']),/SHA-256 checksum mismatch/);
  assert.equal(start.store.rasters.size,4);
  assert.equal(datasetFor(start.store,'elevation').values[0],50);
});

test('catalogue rejects path escapes, unsupported native levels and aborted reads',async()=>{
  const f=fixture();
  f.catalogue.bundles[1].overview.assets[0].url='../escape.gz';f.update();
  await assert.rejects(discoverRemoteLibrary(url,undefined,f.fetcher),/descriptor/);
  assert.equal(f.reads.length,1);
  const other=fixture();other.catalogue.bundles[1].nativeLevels=[{resolutionDegrees:0.01}];other.update();
  await assert.rejects(discoverRemoteLibrary(url,undefined,other.fetcher),/Unsupported remote bundle/);
  const controller=new AbortController();controller.abort();
  await assert.rejects(discoverRemoteLibrary(url,controller.signal,other.fetcher),{name:'AbortError'});
});

test('actual HTTP gzip delivery is decoded by fetch and still validated by GeoAtlas',async t=>{
  const f=fixture();
  const server=createServer((req,res)=>{
    const data=f.files.get(new URL(req.url,url.origin).href);
    if(!data){res.writeHead(404);res.end();return;}
    res.writeHead(200,req.url.endsWith('.gz')?{'Content-Encoding':'gzip','Content-Length':data.length}:{'Content-Length':data.length});
    res.end(data);
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
  const local=new URL(url.pathname,'http://127.0.0.1:'+server.address().port);
  const start=await openRemoteLibrary(local);
  assert.equal(datasetFor(start.store,'elevation').values[0],50);
  const selected=await prepareLocalSelection(start.catalogue,start.store,['treeCover']);
  assert.equal(datasetFor(selected,'treeCover').values[0],40);
});

test('HTTP-decoded corrupt data are rejected with asset path',async()=>{
  const f=fixture();
  const fetcher=async(input,init)=>{
    const response=await f.fetcher(input,init);
    if(String(input)!==f.tree)return response;
    const decoded=gunzipSync(f.files.get(f.tree));decoded[0]^=1;
    return new Response(decoded,{headers:{'Content-Encoding':'gzip'}});
  };
  const start=await openRemoteLibrary(url,undefined,fetcher);
  await assert.rejects(prepareLocalSelection(start.catalogue,start.store,['treeCover']),
    /tree-cover\.f32\.gz: Remote SHA-256 checksum mismatch/);
  assert.equal(start.store.rasters.size,4);
});

test('oversize HTTP-decoded raster still rejects rather than bypassing length validation',async()=>{
  const f=fixture();
  const fetcher=async(input,init)=>{
    const response=await f.fetcher(input,init);
    if(String(input)!==f.tree)return response;
    return new Response(new Uint8Array(count*4+1),{headers:{'Content-Encoding':'gzip'}});
  };
  const start=await openRemoteLibrary(url,undefined,fetcher);
  await assert.rejects(prepareLocalSelection(start.catalogue,start.store,['treeCover']),
    /tree-cover\.f32\.gz: Remote payload exceeds declared byte limit/);
});

test('local preview supports registered occurrence extras and refuses non-local origins',async()=>{
  const f=fixture();
  const p=f.make('palms','palms.f32','gbif-presence-palms-v1','presence',1);
  f.catalogue.bundles.push(f.bundle('palms',['palms'],false,p.m,[p.asset]));
  f.update();
  await assert.rejects(discoverRemoteLibrary(url,undefined,f.fetcher),/Unsupported remote bundle/);
  f.catalogue.localPreview=true;f.update();
  await assert.rejects(discoverRemoteLibrary(url,undefined,f.fetcher),/localhost/);
  const local=new URL(url.pathname,'http://localhost:5173');
  const fetcher=(input,init)=>f.fetcher(new URL(new URL(input).pathname,url.origin),init);
  const start=await openRemoteLibrary(local,undefined,fetcher);
  assert.deepEqual(start.catalogue.extras,['palms']);
  assert.ok(!start.store.rasters.has(p.m.id));
  const next=await prepareLocalSelection(start.catalogue,start.store,['palms']);
  assert.equal(next.rasters.get(p.m.id).values[0],1);
});
