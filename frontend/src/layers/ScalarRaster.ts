import { GLOBAL_GRID } from '../grid/GridDefinition.ts';

export interface RasterManifest {
  id: string;
  grid: typeof GLOBAL_GRID.definition;
  file: string;
  bytes: number;
  sha256: string;
  unit: string;
  validCells: number;
  sourceName: string;
  limitations: string;
}

export interface ScalarRaster {
  manifest: RasterManifest;
  values: Float32Array;
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Expected a manifest object');
  }
  return value as Record<string, unknown>;
}

export function parseRasterManifest(input: unknown): RasterManifest {
  const m = record(input);
  const grid = record(m.grid);
  const expected = GLOBAL_GRID.definition;
  for (const [key, value] of Object.entries(expected)) {
    if (grid[key] !== value) throw new Error('Unsupported grid: ' + key);
  }
  if (m.dtype !== 'float32' || m.byteOrder !== 'little' || m.nodata !== 'NaN' ||
      m.layout !== 'north-to-south, west-to-east, row-major') {
    throw new Error('Unsupported raster format');
  }
  if (typeof m.id !== 'string' || !m.id || typeof m.unit !== 'string' || !m.unit ||
      typeof m.file !== 'string' || !/^[A-Za-z0-9_-]+\.f32$/.test(m.file) ||
      m.bytes !== GLOBAL_GRID.cellCount * 4 ||
      typeof m.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(m.sha256) ||
      typeof m.validCells !== 'number' || !Number.isInteger(m.validCells) ||
      m.validCells < 0 || m.validCells > GLOBAL_GRID.cellCount) {
    throw new Error('Invalid raster metadata');
  }
  const source = record(m.source);
  if (typeof source.name !== 'string' || !source.name ||
      typeof m.limitations !== 'string') throw new Error('Missing dataset provenance');
  return {
    id: m.id, grid: expected, file: m.file, bytes: m.bytes,
    sha256: m.sha256, unit: m.unit, validCells: m.validCells,
    sourceName: source.name, limitations: m.limitations,
  };
}

export async function decodeRaster(manifest: RasterManifest, buffer: ArrayBuffer): Promise<ScalarRaster> {
  if (buffer.byteLength !== manifest.bytes) throw new Error('Raster file size does not match manifest');
  if (!globalThis.crypto?.subtle) throw new Error('Checksum validation requires HTTPS or localhost');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  const hash = Array.from(digest, x => x.toString(16).padStart(2, '0')).join('');
  if (hash !== manifest.sha256) throw new Error('Raster SHA-256 checksum mismatch');

  const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
  let values: Float32Array;
  if (littleEndian) {
    values = new Float32Array(buffer);
  } else {
    const view = new DataView(buffer);
    values = new Float32Array(GLOBAL_GRID.cellCount);
    for (let i = 0; i < values.length; i++) values[i] = view.getFloat32(i * 4, true);
  }
  let valid = 0;
  for (const value of values) {
    if (Number.isFinite(value)) valid++;
    else if (!Number.isNaN(value)) throw new Error('Unexpected infinite raster value');
  }
  if (valid !== manifest.validCells) throw new Error('Valid cell count does not match manifest');
  return { manifest, values };
}

export function valueAt(raster: ScalarRaster, lat: number, lon: number): number | null {
  const cell = GLOBAL_GRID.coordinateToCell(lat, lon);
  if (!cell) return null;
  const value = raster.values[GLOBAL_GRID.cellToIndex(cell.row, cell.column)];
  return Number.isFinite(value) ? value : null;
}

export async function loadLocalRaster(files: readonly File[]): Promise<ScalarRaster> {
  const manifestFile = files.find(file => file.name === 'manifest.json');
  if (!manifestFile || files.length !== 2) throw new Error('Select manifest.json and its .f32 file together');
  if (manifestFile.size > 1024 * 1024) throw new Error('Manifest exceeds 1 MiB');
  const manifest = parseRasterManifest(JSON.parse(await manifestFile.text()));
  const data = files.find(file => file.name === manifest.file);
  if (!data || data.size !== manifest.bytes) throw new Error('Missing or incorrectly sized raster file');
  return decodeRaster(manifest, await data.arrayBuffer());
}
