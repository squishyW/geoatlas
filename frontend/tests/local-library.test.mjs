import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {loadLibrary, loadLibraryNativeFiles, discoverLibrary, openLocalLibrary, prepareLocalSelection, loadLocalCoastlineFile} from '../src/layers/LocalLibrary.ts';
import {extraRaster} from '../src/features/ExtraFeatures.ts';
import {COVER_NATIVE_FILES} from '../src/layers/NativeTileModel.ts';
import {availableFeatures, datasetFor} from '../src/layers/DatasetStore.ts';

function folder(name, children={}){
  return {name,
    async getDirectoryHandle(key){
      const child=children[key];
      if(!child || child instanceof File)throw new DOMException(key+' missing','NotFoundError');
      return child;
    },
    async getFileHandle(key){
      const file=children[key];
      if(!(file instanceof File))throw new DOMException(key+' missing','NotFoundError');
      return {getFile:async()=>file};
    }
  };
}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const grid=GLOBAL_GRID.definition;
const count=GLOBAL_GRID.cellCount;
function scalar(name,id,unit,values){
  const filename=name+'.f32';
  const data=new File([values.buffer],filename);
  const manifest={id,unit,grid,file:filename,bytes:data.size,dtype:'float32',
    byteOrder:'little',layout:'north-to-south, west-to-east, row-major',nodata:'NaN',
    sha256:sha(new Uint8Array(values.buffer)),validCells:count,source:{name:'Synthetic test'},limitations:'Test only'};
  return folder(name,{'manifest.json':new File([JSON.stringify(manifest)],'manifest.json'),[filename]:data});
}
function countries(){
  const data=new Uint8Array(count*2);
  new DataView(data.buffer).setUint16(0,1,true);
  const manifest={schema:'geoatlas-domain-v1',kind:'countries',grid,
    layout:'north-to-south, west-to-east, row-major',dtype:'uint16',byteOrder:'little',
    file:'countries.u16',bytes:data.length,sha256:sha(data),source:{name:'Synthetic test'},limitations:'Test only',
    countries:[{value:1,code:'AAA',name:'Test country'}]};
  return folder('countries',{'manifest.json':new File([JSON.stringify(manifest)],'manifest.json'),
    'countries.u16':new File([data],'countries.u16')});
}

test('library imports scientific bundles and countries together, ignores test imagery and native files',async()=>{
  const values=new Float32Array(count).fill(700);
  const processed=folder('processed',{
    precipitation:scalar('precipitation','chelsa-v2.1-bio12-1981-2010','mm/year',values),
    temperature:scalar('temperature','chelsa-v2.1-bio1-1981-2010','°C',new Float32Array(count).fill(12)),
    'tree-cover':scalar('tree-cover','copernicus-lc100-v3.0.1-2019-tree-cover','%',new Float32Array(count).fill(60)),
    countries:countries(),
    'coverage-test':folder('coverage-test'),
    detail:folder('detail')
  });
  const result=await loadLibrary(folder('GeoAtlasData',{processed}));
  assert.deepEqual(result.folders,['precipitation','temperature','tree-cover','countries']);
  assert.deepEqual(availableFeatures(result.store),['precipitation','temperature','treeCover']);
  assert.equal(datasetFor(result.store,'precipitation').values[0],700);
  assert.equal(datasetFor(result.store,'temperature').values[0],12);
  assert.equal(datasetFor(result.store,'treeCover').values[0],60);
  assert.equal(result.countries.values[0],1);
});

test('empty or incomplete library rejects; no silent substitution of legacy terrain',async()=>{
  await assert.rejects(loadLibrary(folder('processed')),/No supported scientific datasets/);
  await assert.rejects(loadLibrary(folder('processed',{terrain:folder('terrain'),land:folder('land')})),/missing/);
});

test('native detail files are optionally discovered from the same directory',async()=>{
  const mask=new File(['test'],'detail-land.tif');
  const elevation=new File(['test'],'detail-elevation.tif');
  const detail=folder('detail',{'detail-land.tif':mask,'detail-elevation.tif':elevation,
    'unrelated.tif':new File(['test'],'unrelated.tif')});
  const files=await loadLibraryNativeFiles(folder('processed',{detail}));
  assert.deepEqual(files.map(f=>f.name),['detail-elevation.tif','detail-land.tif']);
  await assert.rejects(loadLibraryNativeFiles(folder('processed')),/No prepared detail directory/);
});

test('remembered root discovers original cover TIFFs, while missing detail is optional',async()=>{
  const raw=folder('raw',{'land-cover':folder('land-cover',{
    [COVER_NATIVE_FILES.treeCover]:new File(['test'],COVER_NATIVE_FILES.treeCover)
  })});
  const root=folder('GeoAtlasData',{processed:folder('processed'),raw});
  assert.deepEqual((await loadLibraryNativeFiles(root,true)).map(f=>f.name),[COVER_NATIVE_FILES.treeCover]);
  assert.deepEqual(await loadLibraryNativeFiles(root,true,false),[]);
  assert.deepEqual(await loadLibraryNativeFiles(folder('processed'),true),[]);
});

test('soil and plant raster pairs are automatically discovered as typed observations',async()=>{
  const result=await loadLibrary(folder('processed',{
    'soil-colour':scalar('soil-colour','soil-colour-srgb-v1','RGB24',new Float32Array(count).fill(0xab5034)),
    palms:scalar('palms','gbif-presence-palms-v1','presence',new Float32Array(count).fill(1)),
  }));
  assert.deepEqual(result.folders,['soil-colour','palms']);
  assert.equal(extraRaster(result.store.rasters,'soilColour').values[0],0xab5034);
  assert.equal(extraRaster(result.store.rasters,'palms').values[0],1);
  assert.deepEqual(availableFeatures(result.store),[]);
});

test('metadata catalogue does not decode unselected scientific files; selection reuses and evicts layers',async()=>{
  const reads=[];
  const file=File.prototype.arrayBuffer;
  const instrumented=(name,id,unit,value)=>{
    const data=new Float32Array(count).fill(value);
    const f=new File([data.buffer],name+'.f32');
    f.arrayBuffer=async()=>{reads.push(name);return file.call(f);};
    const m={id,unit,grid,file:f.name,bytes:f.size,dtype:'float32',
      byteOrder:'little',layout:'north-to-south, west-to-east, row-major',nodata:'NaN',
      sha256:sha(new Uint8Array(data.buffer)),validCells:count,source:{name:'Synthetic test'},limitations:'Test only'};
    return folder(name,{'manifest.json':new File([JSON.stringify(m)],'manifest.json'),[f.name]:f});
  };
  const root=folder('processed',{
    precipitation:instrumented('precipitation','chelsa-v2.1-bio12-1981-2010','mm/year',700),
    temperature:instrumented('temperature','chelsa-v2.1-bio1-1981-2010','°C',12),
    palms:instrumented('palms','gbif-presence-palms-v1','presence',1)
  });
  const catalogue=await discoverLibrary(root);
  assert.deepEqual(reads,[]);
  assert.deepEqual(catalogue.features,['precipitation','temperature']);
  assert.deepEqual(catalogue.extras,['palms']);
  const start=await openLocalLibrary(root);
  assert.deepEqual(reads,['precipitation']);
  assert.deepEqual(availableFeatures(start.store),['precipitation']);
  const next=await prepareLocalSelection(start.catalogue,start.store,['precipitation','temperature','palms']);
  assert.deepEqual(reads,['precipitation','temperature','palms']);
  assert.equal(datasetFor(next,'precipitation'),datasetFor(start.store,'precipitation'));
  assert.equal(extraRaster(next.rasters,'palms').values[0],1);
  const last=await prepareLocalSelection(start.catalogue,next,['temperature']);
  assert.deepEqual(availableFeatures(last),['temperature']);
  assert.equal(last.rasters.size,1);
  assert.equal(datasetFor(last,'temperature'),datasetFor(next,'temperature'));
  assert.deepEqual(reads,['precipitation','temperature','palms']);
  const abort=new AbortController();abort.abort();
  await assert.rejects(prepareLocalSelection(catalogue,last,['palms'],abort.signal),{name:'AbortError'});
  await assert.rejects(prepareLocalSelection(catalogue,last,['soilColour']),/not in library/);
});

test('lazy transaction rejects corrupted payload and changed metadata without changing previous store',async()=>{
  const values=new Float32Array(count).fill(12);
  const filename='temperature.f32';
  const manifest={id:'chelsa-v2.1-bio1-1981-2010',unit:'°C',grid,file:filename,bytes:values.byteLength,
    dtype:'float32',byteOrder:'little',layout:'north-to-south, west-to-east, row-major',nodata:'NaN',
    sha256:sha(new Uint8Array(values.buffer)),validCells:count,source:{name:'Synthetic test'},limitations:'Test only'};
  const children={'manifest.json':new File([JSON.stringify(manifest)],'manifest.json'),
    [filename]:new File([new Float32Array(count).buffer],filename)};
  const root=folder('processed',{
    precipitation:scalar('precipitation','chelsa-v2.1-bio12-1981-2010','mm/year',new Float32Array(count).fill(700)),
    temperature:folder('temperature',children)
  });
  const start=await openLocalLibrary(root);
  await assert.rejects(prepareLocalSelection(start.catalogue,start.store,['temperature']),/checksum mismatch/);
  assert.deepEqual(availableFeatures(start.store),['precipitation']);
  children[filename]=new File([values.buffer],filename);
  children['manifest.json']=new File([JSON.stringify({...manifest,limitations:'Changed'})],'manifest.json');
  await assert.rejects(prepareLocalSelection(start.catalogue,start.store,['temperature']),/manifest changed/);
  assert.equal(datasetFor(start.store,'precipitation').values[0],700);
  children['manifest.json']=new File([JSON.stringify(manifest)],'manifest.json');
  const next=await prepareLocalSelection(start.catalogue,start.store,['temperature']);
  assert.equal(datasetFor(next,'temperature').values[0],12);
});

test('land bundle stays pinned and atomic when unrelated layers are selected',async()=>{
  const raster=(name,id,unit,value)=>{
    const values=new Float32Array(count).fill(value);
    const f=new File([values.buffer],name+'.f32');
    return [f,{id,unit,grid,file:f.name,bytes:f.size,dtype:'float32',byteOrder:'little',
      layout:'north-to-south, west-to-east, row-major',nodata:'NaN',sha256:sha(new Uint8Array(values.buffer)),
      validCells:count,source:{name:'Synthetic test'},limitations:'Test only'}];
  };
  const [elev,e]=raster('land-relief','etopo-2022-v1-60s-land-mean','m',50);
  const [mask,m]=raster('land-fraction','natural-earth-land-fraction','1',1);
  const [std,s]=raster('terrain-std','etopo-2022-v1-60s-land-std','m',5);
  const [range,r]=raster('terrain-range','etopo-2022-v1-60s-land-range','m',20);
  const terrain=folder('terrain',{[elev.name]:elev,[mask.name]:mask,[std.name]:std,[range.name]:range,
    'manifest.json':new File([JSON.stringify({...e,landFraction:m,variability:s,localRelief:r})],'manifest.json')});
  const root=folder('processed',{terrain,
    temperature:scalar('temperature','chelsa-v2.1-bio1-1981-2010','°C',new Float32Array(count).fill(12))});
  const start=await openLocalLibrary(root);
  assert.equal(start.store.rasters.size,4);
  const more=await prepareLocalSelection(start.catalogue,start.store,['temperature']);
  assert.equal(more.rasters.size,5);
  const less=await prepareLocalSelection(start.catalogue,more,[]);
  assert.equal(less.rasters.size,4);
  assert.equal(datasetFor(less,'variability'),datasetFor(start.store,'variability'));
});

test('optional detailed coastline is discovered from the existing raw land directory',async()=>{
  const coast=new File(['fixture'],'ne_10m_land.geojson');
  const root=folder('GeoAtlasData',{raw:folder('raw',{land:folder('land',{'ne_10m_land.geojson':coast})})});
  assert.equal(await loadLocalCoastlineFile(root),coast);
  assert.equal(await loadLocalCoastlineFile(folder('processed')),null);
  assert.equal(await loadLocalCoastlineFile(folder('GeoAtlasData',{raw:folder('raw',{land:folder('land')})})),null);
});
