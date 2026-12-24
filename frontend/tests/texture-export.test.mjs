import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { metadataChunk, renderTexture } from '../src/layers/TextureExport.ts';
import { GLOBAL_GRID } from '../src/grid/GridDefinition.ts';

test('export preserves north-west row order and cell alpha, independent of display opacity', async () => {
  const colors = [[0, 0, 0, 0], [190, 160, 90, 180], [156, 156, 156, 255], [35, 54, 74, 255]];
  const progress = [];
  const pixels = await renderTexture(i => colors[i], 2, 2, p => progress.push(p));
  assert.deepEqual([...pixels], colors.flat());
  assert.equal(progress.at(-1), 100);
});

test('export propagates sampling failures rather than downloading a partial texture', async () => {
  await assert.rejects(renderTexture(() => { throw new Error('sample failed'); }, 2, 2, () => {}), /sample failed/);
});

test('PNG metadata preserves Unicode and the full global grid with a valid CRC', () => {
  const metadata = { attribution: 'Źródło · 0.1°', grid: GLOBAL_GRID.definition };
  const chunk = Buffer.from(metadataChunk(metadata));
  assert.equal(chunk.readUInt32BE(), chunk.length - 12);
  assert.equal(chunk.toString('ascii', 4, 8), 'iTXt');
  const [key, compression, method, language, translation, json] = chunk.subarray(8, -4).toString().split('\0');
  assert.deepEqual([key, compression, method, language, translation], ['GeoAtlas', '', '', '', '']);
  assert.deepEqual(JSON.parse(json), metadata);
  assert.equal(chunk.readUInt32BE(chunk.length - 4), crc32(chunk.subarray(4, -4)));
});

import { writeTexture } from '../src/layers/TextureSync.ts';

test('cancelled renders stop sampling an obsolete map', async () => {
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(renderTexture(() => {
    calls++;
    controller.abort();
    return [0,0,0,0];
  }, 2, 4, () => {}, controller.signal), { name: 'AbortError' });
  assert.equal(calls, 2);
});

test('sync commits a complete snapshot or aborts the replacement', async () => {
  for (const action of ['save', 'stop', 'fail']) {
    const controller = new AbortController();
    const events = [];
    const png = new Blob(['map']);
    const file = { createWritable: async () => ({
      write: async data => {
        assert.equal(data, png);
        events.push('write');
        if (action === 'stop') controller.abort();
        if (action === 'fail') throw new Error('disk full');
      },
      abort: async () => events.push('abort'),
      close: async () => events.push('close'),
    }) };
    const result = writeTexture(file, png, controller.signal);
    if (action === 'save') await result;
    else await assert.rejects(result, action === 'stop' ? { name: 'AbortError' } : /disk full/);
    assert.deepEqual(events, ['write', action === 'save' ? 'close' : 'abort']);
  }
});

test('oversized and obsolete maps never open a writer', async () => {
  const controller = new AbortController();
  await assert.rejects(writeTexture({}, { size: 40 * 1024 * 1024 + 1 }, controller.signal), /40 MiB/);
  controller.abort();
  await assert.rejects(writeTexture({}, new Blob(), controller.signal), { name: 'AbortError' });
});
