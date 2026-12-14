import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EXTRA_IDS,extraRaster,unpackRGB} from '../src/features/ExtraFeatures.ts';
import {FEATURES,feature} from '../src/features/FeatureRegistry.ts';
import {createDemoLibrary,demoSample,DEMO_SOURCE} from '../src/layers/DemoLibrary.ts';
import {availableFeatures,datasetFor,landFractionFor,importDatasets} from '../src/layers/DatasetStore.ts';
import {GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {createHash} from 'node:crypto';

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
  const demo=createDemoLibrary();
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
  for(const id of FEATURES){
    const f=feature(id),r=datasetFor(demo,id);
    assert.equal(r.manifest.sourceName,DEMO_SOURCE);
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
