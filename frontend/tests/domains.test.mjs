import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GLOBAL_GRID } from '../src/grid/GridDefinition.ts';
import { intersectDomains, countryStatus, imageryStatus, loadExplorationDomain } from '../src/layers/ExplorationDomain.ts';

test('intersection is three-valued; exclusion dominates uncertainty', () => {
  assert.equal(intersectDomains(null, 'inside', 'inside'), 'inside');
  assert.equal(intersectDomains('inside','unknown'), 'unknown');
  assert.equal(intersectDomains('unknown','outside'), 'outside');
  assert.equal(intersectDomains(null,null), 'inside');
});

test('country selection is a union, empty selection is unrestricted', () => {
  const d = {values: new Uint16Array([0,1,2,3])};
  assert.deepEqual([0,1,2,3].map(i=>countryStatus(d,new Set([1,3]),i)),
    ['unknown','inside','outside','inside']);
  assert.equal(countryStatus(d,new Set(),0),'inside');
  assert.equal(countryStatus(null,new Set([1]),0),'unknown');
});

test('imagery unknown is not absence', () => {
  const d = {values: new Uint8Array([0,1,255])};
  assert.deepEqual([0,1,2].map(i=>imageryStatus(d,i)),['outside','inside','unknown']);
  assert.equal(imageryStatus(null,0),'unknown');
});

function files(kind, bytes, extra = {}) {
  const filename = kind === 'countries' ? 'countries.u16' : 'coverage.u8';
  const m = {schema:'geoatlas-domain-v1',kind,grid:GLOBAL_GRID.definition,
    layout:'north-to-south, west-to-east, row-major',byteOrder:'little',
    dtype:kind==='countries'?'uint16':'uint8',file:filename,bytes:bytes.byteLength,
    sha256:createHash('sha256').update(bytes).digest('hex'),
    source:{name:'Synthetic fixture'},limitations:'Testing only',...extra};
  return [new File([JSON.stringify(m)],'manifest.json'),new File([bytes],filename)];
}

test('country binary decoding validates catalogue and cell codes', async () => {
  const bytes = new Uint8Array(GLOBAL_GRID.cellCount*2);
  new DataView(bytes.buffer).setUint16(0,300,true);
  const countries = [{value:300,code:'AAA',name:'Test country'}];
  const d = await loadExplorationDomain(files('countries',bytes,{countries}));
  assert.equal(d.values[0],300);
  assert.equal(d.values[1],0);
  await assert.rejects(loadExplorationDomain(files('countries',bytes,{countries:[{value:1,code:'AAA',name:'Test country'}]})),/Unknown country code/);
});

test('imagery import checks code values, provenance and checksum', async () => {
  const bytes = new Uint8Array(GLOBAL_GRID.cellCount).fill(255);
  bytes.set([0,1,255]);
  const extra = {provider:'synthetic',snapshot:'test-v1',synthetic:true};
  const d = await loadExplorationDomain(files('imagery',bytes,extra));
  assert.deepEqual([...d.values.slice(0,3)],[0,1,255]);
  await assert.rejects(loadExplorationDomain(files('imagery',bytes,{...extra,synthetic:false,provider:'google'})),/Only synthetic/);
  await assert.rejects(loadExplorationDomain(files('imagery',bytes,{...extra,sha256:'0'.repeat(64)})),/checksum mismatch/);
  bytes[0]=2;
  await assert.rejects(loadExplorationDomain(files('imagery',bytes,extra)),/Invalid imagery coverage code/);
});
