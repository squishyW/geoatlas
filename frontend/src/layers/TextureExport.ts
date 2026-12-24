import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import type { RasterOverlay } from './ReliefTiles.ts';

// The grid and PNG both start at the north-west corner, in row-major order.
export async function renderTexture(
  colorAt: RasterOverlay['colorAt'],
  width: number, height: number,
  progress: (percent: number) => void, signal?: AbortSignal,
) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  let lastYield = performance.now();
  for (let row = 0; row < height; row++) {
    signal?.throwIfAborted();
    const end = (row + 1) * width;
    for (let i = row * width; i < end; i++) {
      pixels.set(colorAt(i), 4 * i);
    }
    // Yield between batches so the map and progress indicator stay responsive.
    if (performance.now() - lastYield >= 16) {
      progress(Math.floor(100 * (row + 1) / height));
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
  }
  progress(100);
  return pixels;
}

// PNG iTXt stores UTF-8 metadata in the same file, including dataset credits.
// Chunk layout: 4-byte length, type, data, CRC-32 of type and data.
export function metadataChunk(metadata: object) {
  const data = new TextEncoder().encode('GeoAtlas\0\0\0\0\0' + JSON.stringify(metadata));
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(new TextEncoder().encode('iTXt'), 4);
  chunk.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, -4)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  view.setUint32(chunk.length - 4, crc ^ 0xffffffff);
  return chunk;
}

export async function encodeTexture(
  overlay: RasterOverlay, layer: string, release: string | undefined,
  progress: (percent: number) => void, signal?: AbortSignal,
) {
  const { width, height } = GLOBAL_GRID.definition;
  const pixels = await renderTexture(overlay.colorAt, width, height, progress, signal);
  signal?.throwIfAborted();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable');
  ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
  const png = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png');
  });
  const metadata = metadataChunk({
    schema: 'geoatlas-texture-v1', layer, release,
    grid: GLOBAL_GRID.definition, projection: 'Plate Carree', origin: 'north-west',
    alpha: 'Transparent cells are masked, filtered or missing. Unknown land evidence may be grey.',
    attribution: overlay.attribution,
  });
  // Insert after the 8-byte PNG signature and the fixed 25-byte IHDR chunk.
  return new Blob([png.slice(0, 33), metadata, png.slice(33)], { type: 'image/png' });
}

export async function exportTexture(
  overlay: RasterOverlay, layer: string, release: string | undefined,
  progress: (percent: number) => void,
) {
  const file = await encodeTexture(overlay, layer, release, progress);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'geoatlas-' + layer + '.png';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
