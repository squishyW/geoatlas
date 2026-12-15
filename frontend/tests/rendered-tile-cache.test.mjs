import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RenderedTileCache} from '../src/map/RenderedTileCache.ts';

const payload=(n,value=1)=>new Uint8Array(n).fill(value).buffer;

test('revisiting a tile reuses its PNG and promotes it in the LRU',()=>{
  const cache=new RenderedTileCache(100,2);
  assert.equal(cache.get('5/1/1'),undefined);
  cache.put('5/1/1',payload(4));
  cache.put('5/1/2',payload(4,2));
  assert.deepEqual(new Uint8Array(cache.get('5/1/1')),new Uint8Array([1,1,1,1]));
  cache.put('5/1/3',payload(4,3));
  assert.equal(cache.get('5/1/2'),undefined);
  assert.ok(cache.get('5/1/1'));
  assert.deepEqual(cache.stats,{entries:2,bytes:8,hits:2,misses:2});
});

test('memory budget, replacement, oversized tiles and clearing are bounded',()=>{
  const cache=new RenderedTileCache(10,4);
  cache.put('a',payload(4));
  cache.put('b',payload(4));
  cache.put('a',payload(7));
  assert.equal(cache.get('b'),undefined);
  assert.equal(cache.stats.bytes,7);
  cache.put('c',payload(11));
  assert.equal(cache.get('c'),undefined);
  assert.equal(cache.stats.entries,1);
  cache.clear();
  assert.deepEqual(cache.stats,{entries:0,bytes:0,hits:0,misses:0});
  assert.equal(cache.get('a'),undefined);
});

test('the renderer can mutate or transfer returned buffers without destroying cached data',()=>{
  const cache=new RenderedTileCache();
  const original=payload(4,9);
  cache.put('tile',original);
  structuredClone(original,{transfer:[original]});
  const first=cache.get('tile');
  new Uint8Array(first)[0]=0;
  structuredClone(first,{transfer:[first]});
  assert.deepEqual(new Uint8Array(cache.get('tile')),new Uint8Array([9,9,9,9]));
});

test('zero capacity disables storage',()=>{
  const cache=new RenderedTileCache(0,0);
  cache.put('tile',payload(1));
  assert.equal(cache.get('tile'),undefined);
  assert.throws(()=>new RenderedTileCache(-1,1),RangeError);
});
