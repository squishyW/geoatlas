import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveCatalogueRelease} from '../src/layers/CatalogueRelease.ts';
import {visibleObservationIds} from '../src/features/ObservationList.ts';

test('default release and explicit immutable URL overrides',()=>{
  assert.equal(resolveCatalogueRelease('','overview-v4'),'overview-v4');
  assert.equal(resolveCatalogueRelease('?release=overview-v2','overview-v4'),'overview-v2');
  assert.equal(resolveCatalogueRelease('?other=1','overview-v1'),'overview-v1');
  for(const search of ['?release=','?release=../raw','?release=a%2Fb','?release='+ 'a'.repeat(65)])
    assert.throws(()=>resolveCatalogueRelease(search,'overview-v4'),/Invalid published release/);
  assert.throws(()=>resolveCatalogueRelease('','../raw'),/Invalid published release/);
});
test('selected view ignores browse filters and preserves original order and selection',()=>{
  const ids=['terrain','forest','plant','soil'];
  const selected=new Set(['forest','soil']);
  const matches=id=>id==='terrain';
  assert.deepEqual(visibleObservationIds(ids,'browse',id=>selected.has(id),matches),['terrain']);
  assert.deepEqual(visibleObservationIds(ids,'selected',id=>selected.has(id),matches),['forest','soil']);
  assert.deepEqual(visibleObservationIds(ids,'selected',()=>false,matches),[]);
  assert.deepEqual(ids,['terrain','forest','plant','soil']);
  assert.deepEqual([...selected],['forest','soil']);
});
