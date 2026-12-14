import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { GeographicGrid, createGlobalGrid, GLOBAL_GRID as grid } from '../src/grid/GridDefinition.ts';

test('inspector and occurrence importer agree on cell ownership', () => {
  const examples = JSON.parse(readFileSync(new URL('../../pipeline/tests/fixtures/grid-boundaries.json', import.meta.url)));
  for (const [lat, lon, row, column] of examples) {
    assert.deepEqual(grid.coordinateToCell(lat, lon), {row, column});
  }
});

const close = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

test('global dimensions and configurable resolution', () => {
  assert.equal(grid.definition.width, 3600);
  assert.equal(grid.definition.height, 1800);
  assert.equal(grid.cellCount, 6480000);
  assert.equal(createGlobalGrid(0.05).cellCount, 25920000);
  for (const r of [0, -1, NaN, Infinity, 7]) assert.throws(() => createGlobalGrid(r), RangeError);
});
test('north-west origin and row-major indexing', () => {
  assert.equal(grid.cellToIndex(0, 0), 0);
  assert.equal(grid.cellToIndex(1, 0), 3600);
  assert.equal(grid.cellToIndex(1799, 3599), 6479999);
  assert.deepEqual(grid.indexToCell(6479999), { row: 1799, column: 3599 });
});
test('centres and exact boundaries', () => {
  const c = grid.cellToCoordinate(0, 0);
  close(c.lat, 89.95); close(c.lon, -179.95);
  const b = grid.getCellBounds(0, 0);
  close(b.north, 90); close(b.south, 89.9); close(b.west, -180); close(b.east, -179.9);
  assert.deepEqual(grid.coordinateToCell(0, 0), { row: 900, column: 1800 });
  assert.deepEqual(grid.coordinateToCell(89.9, -179.9), { row: 1, column: 1 });
  assert.deepEqual(grid.coordinateToCell(89.900001, -179.900001), { row: 0, column: 0 });
});
test('antimeridian, wrapping and poles', () => {
  for (const lon of [-540, -180, 180, 540]) assert.deepEqual(grid.coordinateToCell(90, lon), { row: 0, column: 0 });
  assert.deepEqual(grid.coordinateToCell(-90, 179.99), { row: 1799, column: 3599 });
  assert.deepEqual(grid.coordinateToCell(0, 361), grid.coordinateToCell(0, 1));
  assert.deepEqual(grid.coordinateToCell(0, -361), grid.coordinateToCell(0, -1));
});
test('invalid coordinates, indices and definitions', () => {
  for (const [lat, lon] of [[91, 0], [-91, 0], [NaN, 0], [0, Infinity]]) assert.equal(grid.coordinateToCell(lat, lon), null);
  for (const [r, c] of [[-1, 0], [0, 3600], [1800, 0], [0.5, 0], [NaN, 0]]) assert.throws(() => grid.cellToIndex(r, c), RangeError);
  for (const i of [-1, grid.cellCount, 0.5, NaN]) assert.throws(() => grid.indexToCell(i), RangeError);
  assert.throws(() => new GeographicGrid({ ...grid.definition, width: 0 }), RangeError);
  assert.throws(() => new GeographicGrid({ ...grid.definition, north: 91 }), RangeError);
});
test('regional grids reject coordinates beyond their own extent', () => {
  const regional = new GeographicGrid({ id: 'regional', crs: 'EPSG:4326', west: 10, east: 20, south: 40, north: 50, width: 100, height: 100 });
  assert.deepEqual(regional.coordinateToCell(50, 10), { row: 0, column: 0 });
  assert.equal(regional.coordinateToCell(45, 20), null);
  assert.equal(regional.coordinateToCell(45, 9.9), null);
  assert.equal(regional.coordinateToCell(39.9, 15), null);
  assert.deepEqual(regional.coordinateToCell(40, 19.99), { row: 99, column: 99 });
});
test('cell centre and index round trips throughout the grid', () => {
  for (let r = 0; r < grid.definition.height; r += 37) {
    for (let c = 0; c < grid.definition.width; c += 53) {
      const p = grid.cellToCoordinate(r, c);
      assert.deepEqual(grid.coordinateToCell(p.lat, p.lon), { row: r, column: c });
      assert.deepEqual(grid.indexToCell(grid.cellToIndex(r, c)), { row: r, column: c });
    }
  }
});
test('spherical area varies with latitude and sums to Earth surface', () => {
  const equator = grid.getCellArea(899, 0);
  assert.ok(equator > 123 && equator < 125);
  assert.ok(grid.getCellArea(0, 0) < equator);
  close(grid.getCellArea(0, 0), grid.getCellArea(1799, 0));
  let total = 0;
  for (let r = 0; r < grid.definition.height; r++) total += grid.getCellArea(r, 0) * grid.definition.width;
  close(total / (4 * Math.PI * 6371.0088 ** 2), 1, 1e-12);
});
