import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {renderSmoothTile} from '../src/layers/SmoothTiles.ts';
import {referenceRender,benchmarkRaster,fallback} from '../tests/helpers/reference-renderer.mjs';
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
for(const count of [3,5,10]){
  const raster=benchmarkRaster(count);
  for(const [z,x,y] of [[2,2,1],[9,255,255]]){
    const args=[raster,fallback,z,x,y];
    assert.deepEqual(renderSmoothTile(...args),referenceRender(...args));
    const old=[],next=[];
    for(let n=0;n<5;n++){
      let start=performance.now();referenceRender(...args);old.push(performance.now()-start);
      start=performance.now();renderSmoothTile(...args);next.push(performance.now()-start);
    }
    const a=median(old),b=median(next);
    console.log(`${count} clues | zoom ${z} | reference ${a.toFixed(1)} ms | optimized ${b.toFixed(1)} ms | ${(a/b).toFixed(2)}x | identical RGBA`);
  }
}
console.log('Synthetic CPU-only medians; exclude PNG encoding, downloads, browser and native GeoTIFF IO.');
