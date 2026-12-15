import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import type { SmoothRaster } from './SmoothTiles.ts';

export const TILE_SIZE = 256;
export const RELIEF_MAX_ZOOM = 6;
export type RasterColor = readonly [number, number, number, number];
export interface RasterOverlay {
  readonly colorAt: (index: number) => RasterColor;
  readonly attribution: string;
  readonly smooth?: SmoothRaster;
  readonly detail?: { readonly minZoom: number; readonly maxZoom: number; loadTile(z: number, x: number, y: number, signal: AbortSignal): Promise<ArrayBuffer> };
}
export const RELIEF_PALETTE = [
  { value: -8000, color: [15, 33, 75] },
  { value: -4000, color: [30, 79, 135] },
  { value: -1000, color: [76, 148, 192] },
  { value: -1, color: [155, 208, 221] },
  { value: 0, color: [71, 133, 83] },
  { value: 500, color: [153, 182, 101] },
  { value: 1500, color: [202, 166, 108] },
  { value: 3000, color: [151, 110, 82] },
  { value: 5000, color: [215, 203, 191] },
  { value: 8000, color: [250, 250, 248] },
] as const;

export function tilePixelCoordinate(z: number, x: number, y: number, column: number, row: number) {
  const scale = 2 ** z;
  const u = (x + (column + 0.5) / TILE_SIZE) / scale;
  const v = (y + (row + 0.5) / TILE_SIZE) / scale;
  return { lon: u * 360 - 180, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180 / Math.PI };
}

export function reliefColor(value: number): readonly [number, number, number, number] {
  if (!Number.isFinite(value)) return [0, 0, 0, 0];
  const stops = RELIEF_PALETTE;
  if (value <= stops[0].value) return [...stops[0].color, 255];
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1], b = stops[i];
    if (value <= b.value) {
      // The zero break represents negative vs nonnegative relief, not a land mask.
      if (a.value === -1 && b.value === 0) return [...(value < 0 ? a.color : b.color), 255];
      const t = (value - a.value) / (b.value - a.value);
      return [
        Math.round(a.color[0] + t * (b.color[0] - a.color[0])),
        Math.round(a.color[1] + t * (b.color[1] - a.color[1])),
        Math.round(a.color[2] + t * (b.color[2] - a.color[2])),
        255,
      ];
    }
  }
  return [...stops[stops.length - 1].color, 255];
}

export function renderRasterTile(colorAt: RasterOverlay['colorAt'], z: number, x: number, y: number, maxZoom = RELIEF_MAX_ZOOM): Uint8ClampedArray<ArrayBuffer> {
  const n = 2 ** z;
  if (![z, x, y].every(Number.isInteger) || z < 0 || z > maxZoom || x < 0 || y < 0 || x >= n || y >= n) {
    throw new RangeError('Invalid relief tile coordinates');
  }
  const pixels = new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4);
  const columns = new Int32Array(TILE_SIZE);
  for (let col = 0; col < TILE_SIZE; col++) {
    const p = tilePixelCoordinate(z, x, y, col, 0);
    columns[col] = GLOBAL_GRID.coordinateToCell(0, p.lon)!.column;
  }
  // At close zoom many pixels represent the same analytical cell. Reuse
  // its colour for the entire tile, rather than rescoring every pixel.
  // At low zoom most cells are unique; avoid cache overhead there.
  const cache=z>=4?new Map<number,RasterColor>():null;
  for (let row = 0; row < TILE_SIZE; row++) {
    const p = tilePixelCoordinate(z, x, y, 0, row);
    const offset = GLOBAL_GRID.coordinateToCell(p.lat, 0)!.row * GLOBAL_GRID.definition.width;
    for (let col = 0; col < TILE_SIZE; col++) {
      const index=offset+columns[col];
      let color=cache?.get(index);
      if(!color){color=colorAt(index);cache?.set(index,color);}
      pixels.set(color,(row*TILE_SIZE+col)*4);
    }
  }
  return pixels;
}

export function renderReliefTile(values: Float32Array, z: number, x: number, y: number): Uint8ClampedArray<ArrayBuffer> {
  if (values.length !== GLOBAL_GRID.cellCount) throw new RangeError('Invalid raster length');
  return renderRasterTile(index => reliefColor(values[index]), z, x, y);
}

export async function encodePixels(pixels: Uint8ClampedArray<ArrayBuffer>): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable');
  ctx.putImageData(new ImageData(pixels, TILE_SIZE, TILE_SIZE), 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('PNG encoding failed')), 'image/png'));
  return blob.arrayBuffer();
}

export function encodeRasterTile(colorAt: RasterOverlay['colorAt'], z: number, x: number, y: number, maxZoom = RELIEF_MAX_ZOOM): Promise<ArrayBuffer> {
  return encodePixels(renderRasterTile(colorAt, z, x, y, maxZoom));
}

export function encodeReliefTile(values: Float32Array, z: number, x: number, y: number): Promise<ArrayBuffer> {
  if (values.length !== GLOBAL_GRID.cellCount) throw new RangeError('Invalid raster length');
  return encodeRasterTile(index => reliefColor(values[index]), z, x, y);
}
