import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EXTRA_IDS,extraRaster,unpackRGB} from '../src/features/ExtraFeatures.ts';
import {FEATURES,feature} from '../src/features/FeatureRegistry.ts';
import {prepareDemoSelection,generateDemoRasters,demoPoint,demoSample,DEMO_SOURCE} from '../src/layers/DemoLibrary.ts';
import {availableFeatures,datasetFor,landFractionFor,importDatasets} from '../src/layers/DatasetStore.ts';
import {GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {createHash} from 'node:crypto';
import {requestDemoRasters} from '../src/layers/DemoWorker.ts';

test('synthetic samples are deterministic, bounded and internally coherent',()=>{
  for(let lat=-80;lat<=80;lat+=20)for(let lon=-180;lon<180;lon+=20){
    const v=demoSample(lat,lon);
    assert.deepEqual(v,demoSample(lat,lon));
    assert.ok(v.variability>=0&&v.localRelief>=2*v.variability);
    const fractions=[v.treeCover,v.bareCover,v.grassCover,v.cropCover];
    assert.ok(fractions.every(x=>x>=-1e-9&&x<=100));
    assert.ok(fractions.reduce((a,b)=>a+b,0)<=100+1e-9);
  }
});

test('demo rasters bind to every existing feature, and real imports replace rather than mix demo data',async()=>{
  const demo=await prepareDemoSelection(null,[...FEATURES,...EXTRA_IDS],async keys=>generateDemoRasters(keys));
  assert.equal(demo.kind,'demo');
  assert.deepEqual(availableFeatures(demo),FEATURES);
  for(const id of EXTRA_IDS)assert.equal(extraRaster(demo.rasters,id).manifest.sourceName,DEMO_SOURCE);
  const soil=extraRaster(demo.rasters,'soilColour').values;
  assert.ok(unpackRGB(soil.find(Number.isFinite))!==null);
  const palms=extraRaster(demo.rasters,'palms').values;
  assert.ok(palms.some(v=>v===1)&&palms.some(Number.isNaN));
  const fraction=landFractionFor(demo).values;
  const inside=fraction.findIndex(v=>v===1),outside=fraction.findIndex(v=>v===0);
  assert.ok(inside>=0&&outside>=0);
  const cell=GLOBAL_GRID.indexToCell(inside);
  const inspect=demoPoint(cell.row,cell.column);
  for(const id of EXTRA_IDS)assert.equal(inspect(id), extraRaster(demo.rasters,id).values[inside]);
  for(const id of FEATURES){
    const f=feature(id),r=datasetFor(demo,id);
    assert.equal(r.manifest.sourceName,DEMO_SOURCE);
    assert.equal(inspect(id),r.values[inside]);
    const p=f.bind(r,f.defaultObservation);
    assert.equal(p.scoreAt(outside),null);
    if(id!=='precipitation'&&id!=='temperature')assert.ok(p.scoreAt(inside)!==null);
  }
  const values=new Float32Array(GLOBAL_GRID.cellCount);
  const bytes=new Uint8Array(values.buffer), file=new File([bytes],'precipitation.f32');
  const manifest={id:feature('precipitation').datasetIds[0],grid:GLOBAL_GRID.definition,unit:'mm/year',file:file.name,bytes:file.size,
    dtype:'float32',byteOrder:'little',layout:'north-to-south, west-to-east, row-major',nodata:'NaN',
    sha256:createHash('sha256').update(bytes).digest('hex'),validCells:values.length,source:{name:'Real import fixture'},limitations:'Test fixture'};
  const real=await importDatasets(demo,[new File([JSON.stringify(manifest)],'manifest.json'),file]);
  assert.equal(real.kind,undefined);
  assert.deepEqual(availableFeatures(real),['precipitation']);
  assert.equal(demo.kind,'demo');
});

test('demo startup requests only land and elevation and reuses or releases layers on selection',async()=>{
  const batches=[];
  const generate=async keys=>{
    batches.push(keys);
    return keys.map(key=>({manifest:{id:key==='land'?'natural-earth-land-fraction':feature(key).datasetIds[0]}}));
  };
  const start=await prepareDemoSelection(null,['elevation'],generate);
  const more=await prepareDemoSelection(start,['elevation','temperature','temperature'],generate);
  const fewer=await prepareDemoSelection(more,['temperature'],generate);
  assert.deepEqual(batches,[['land','elevation'],['temperature']]);
  assert.equal(start.rasters.size,2);
  assert.equal(fewer.rasters.size,2);
  assert.equal(fewer.rasters.has(feature('elevation').datasetIds[0]),false);
  assert.equal(landFractionFor(fewer),landFractionFor(start));
  await assert.rejects(prepareDemoSelection(start,['precipitation'],async()=>{throw new Error('worker failed')}),/worker failed/);
  assert.equal(start.rasters.size,2);
});

test('a cancelled or failed demo worker is released and a new request can succeed', async t => {
  const workers = [];
  class TestWorker {
    constructor() { workers.push(this); }
    postMessage(keys) { this.keys = keys; }
    terminate() { this.terminated = true; }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'Worker', {configurable: true, value: TestWorker});
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'Worker', original);
    else delete globalThis.Worker;
  });
  const cancelled = new AbortController();
  const first = requestDemoRasters(['land', 'elevation'], cancelled.signal);
  assert.deepEqual(workers[0].keys, ['land', 'elevation']);
  cancelled.abort();
  await assert.rejects(first, {name: 'AbortError'});
  const signal = new AbortController().signal;
  const failed = requestDemoRasters(['palms'], signal);
  workers[1].onerror({message: 'fixture failure'});
  await assert.rejects(failed, /fixture failure/);
  const retry = requestDemoRasters(['palms'], signal);
  workers[2].onmessage({data: ['fixture raster']});
  assert.deepEqual(await retry, ['fixture raster']);
  assert.ok(workers.every(w => w.terminated));
});
