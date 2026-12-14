import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {GLOBAL_GRID} from '../src/grid/GridDefinition.ts';
import {loadLibrary, loadLibraryNativeFiles} from '../src/layers/LocalLibrary.ts';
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
