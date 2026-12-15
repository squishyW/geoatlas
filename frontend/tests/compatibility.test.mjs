import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLOBAL_GRID } from '../src/grid/GridDefinition.ts';
import { compatibilityColor, COMPATIBILITY_PALETTE,combinedCompatibilityColor } from '../src/layers/CompatibilityPalette.ts';
import { renderRasterTile, renderReliefTile, reliefColor, tilePixelCoordinate, TILE_SIZE } from '../src/layers/ReliefTiles.ts';
import { elevationParameter } from '../src/features/ElevationParameter.ts';

test('compatibility palette exact stops and interpolation', () => {
  for (const stop of COMPATIBILITY_PALETTE) assert.deepEqual(compatibilityColor(stop.value), [...stop.color, 255]);
  assert.deepEqual(compatibilityColor(0.125), [48, 82, 108, 255]);
});
test('unknown is transparent, zero is a visible mismatch, invalid scores rejected', () => {
  assert.deepEqual(compatibilityColor(null), [0, 0, 0, 0]);
  assert.equal(compatibilityColor(0)[3], 255);
  for (const value of [-0.1, 1.1, NaN, Infinity]) assert.throws(() => compatibilityColor(value), RangeError);
});
test('Web Mercator tile samples map to north-up grid cells', () => {
  const z = 2, x = 1, y = 2;
  const pixels = renderRasterTile(i => [i % 251, Math.floor(i / 3600) % 251, 0, 255], z, x, y);
  assert.equal(pixels.length, TILE_SIZE * TILE_SIZE * 4);
  for (const [col, row] of [[0, 0], [255, 255], [128, 128], [55, 190]]) {
    const { lat, lon } = tilePixelCoordinate(z, x, y, col, row);
    const cell = GLOBAL_GRID.coordinateToCell(lat, lon);
    const index = GLOBAL_GRID.cellToIndex(cell.row, cell.column);
    const offset = (row * TILE_SIZE + col) * 4;
    assert.deepEqual([...pixels.slice(offset, offset + 4)], [index % 251, cell.row % 251, 0, 255]);
  }
});
test('generic tile renderer preserves strict matches, soft matches and unknowns', () => {
  const evaluate = elevationParameter.compile({min: 500, max: 1500, tolerance: 200});
  const tile = renderRasterTile(index => compatibilityColor(evaluate(index % 2 ? 400 : 1000)), 0, 0, 0);
  for (const [col,row] of [[0,0],[32,180],[255,255]]) {
    const {lat,lon} = tilePixelCoordinate(0,0,0,col,row);
    const cell = GLOBAL_GRID.coordinateToCell(lat,lon);
    const index = GLOBAL_GRID.cellToIndex(cell.row,cell.column);
    const offset = (row*TILE_SIZE+col)*4;
    assert.deepEqual([...tile.slice(offset,offset+4)], [...compatibilityColor(index % 2 ? 0.5 : 1)]);
  }
  assert.ok(renderRasterTile(() => compatibilityColor(null),0,0,0).every(v=>v===0));
  const strict = elevationParameter.compile({min:500,max:1500,tolerance:0});
  assert.equal(strict(400),0);
});
test('raw relief rendering still works and invalid tiles are rejected', () => {
  const values = new Float32Array(GLOBAL_GRID.cellCount).fill(1000);
  const pixels = renderReliefTile(values, 0, 0, 0);
  assert.deepEqual([...pixels.slice(0,4)], [...reliefColor(1000)]);
  assert.throws(() => renderReliefTile(new Float32Array(2),0,0,0),RangeError);
  for (const [z,x,y] of [[-1,0,0],[7,0,0],[0,1,0],[0,0,-1],[0.5,0,0]]) {
    assert.throws(() => renderRasterTile(() => compatibilityColor(1),z,x,y),RangeError);
  }
});

test('combined display coverage gate preserves scores, known mismatches and exact threshold',()=>{
  const partial={compatibility:1,coverage:.75};
  const unknown=[156,156,156,255];
  assert.deepEqual(combinedCompatibilityColor(partial,0,unknown),compatibilityColor(1));
  assert.deepEqual(combinedCompatibilityColor(partial,.75,unknown),compatibilityColor(1));
  assert.deepEqual(combinedCompatibilityColor(partial,.8,unknown),[0,0,0,0]);
  assert.deepEqual(partial,{compatibility:1,coverage:.75});
  assert.deepEqual(combinedCompatibilityColor({compatibility:0,coverage:1},1,unknown),compatibilityColor(0));
  assert.deepEqual(combinedCompatibilityColor({compatibility:null,coverage:0},0,unknown),unknown);
  assert.deepEqual(combinedCompatibilityColor({compatibility:null,coverage:0},.5,unknown),[0,0,0,0]);
  assert.deepEqual(combinedCompatibilityColor({compatibility:1,coverage:1-1e-15},1,unknown),compatibilityColor(1));
  assert.throws(()=>combinedCompatibilityColor(partial,1.1),RangeError);
});
