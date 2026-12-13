import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { decodeRaster, parseRasterManifest, type ScalarRaster } from './ScalarRaster.ts';

export interface LandBundle {
  readonly elevation: ScalarRaster;
  readonly fraction: ScalarRaster;
}
export type DomainStatus = 'inside' | 'outside' | 'unknown';

export function domainAt(fraction: number): DomainStatus {
  if (!Number.isFinite(fraction)) return 'unknown';
  if (fraction < 0 || fraction > 1) throw new RangeError('Invalid land fraction');
  return fraction === 0 ? 'outside' : 'inside';
}

export function validateLandBundle(bundle: LandBundle): void {
  const { elevation, fraction } = bundle;
  if (elevation.manifest.id !== 'etopo-2022-v1-60s-land-mean' || elevation.manifest.unit !== 'm' ||
      fraction.manifest.id !== 'natural-earth-land-fraction' || fraction.manifest.unit !== '1' ||
      elevation.values.length !== GLOBAL_GRID.cellCount || fraction.values.length !== GLOBAL_GRID.cellCount) {
    throw new Error('Invalid land bundle');
  }
  for (let i = 0; i < fraction.values.length; i++) {
    const status = domainAt(fraction.values[i]);
    if (status === 'unknown') throw new Error('Expected complete land fraction coverage');
    if (status === 'outside' && !Number.isNaN(elevation.values[i])) throw new Error('Outside-domain cell contains elevation');
  }
}

export async function loadLandBundle(files: readonly File[]): Promise<LandBundle> {
  const mf = files.find(f => f.name === 'manifest.json');
  if (!mf || files.length !== 3 || mf.size > 1024 * 1024) throw new Error('Select the three land bundle files together');
  const raw = JSON.parse(await mf.text());
  const elevationManifest = parseRasterManifest(raw);
  const fractionManifest = parseRasterManifest(raw.landFraction);
  if (elevationManifest.file === fractionManifest.file) throw new Error('Expected separate elevation and land fraction files');
  async function load(manifest: ReturnType<typeof parseRasterManifest>) {
    const f = files.find(f => f.name === manifest.file);
    if (!f || f.size !== manifest.bytes) throw new Error('Missing or incorrectly sized ' + manifest.file);
    return decodeRaster(manifest, await f.arrayBuffer());
  }
  const elevation = await load(elevationManifest);
  const fraction = await load(fractionManifest);
  const bundle = { elevation, fraction };
  validateLandBundle(bundle);
  return bundle;
}
