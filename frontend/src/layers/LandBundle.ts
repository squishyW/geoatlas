import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import { decodeRaster, parseRasterManifest, type ScalarRaster } from './ScalarRaster.ts';

export interface LandBundle {
  readonly elevation: ScalarRaster;
  readonly fraction: ScalarRaster;
  readonly variability?: ScalarRaster;
  readonly localRelief?: ScalarRaster;
}
export type DomainStatus = 'inside' | 'outside' | 'unknown';

export function domainAt(fraction: number): DomainStatus {
  if (!Number.isFinite(fraction)) return 'unknown';
  if (fraction < 0 || fraction > 1) throw new RangeError('Invalid land fraction');
  return fraction === 0 ? 'outside' : 'inside';
}

export function validateLandBundle(bundle: LandBundle): void {
  const { elevation, fraction, variability, localRelief } = bundle;
  if (elevation.manifest.id !== 'etopo-2022-v1-60s-land-mean' || elevation.manifest.unit !== 'm' ||
      fraction.manifest.id !== 'natural-earth-land-fraction' || fraction.manifest.unit !== '1' ||
      elevation.values.length !== GLOBAL_GRID.cellCount || fraction.values.length !== GLOBAL_GRID.cellCount) {
    throw new Error('Invalid land bundle');
  }
  if (Boolean(variability) !== Boolean(localRelief)) throw new Error('Both terrain metrics are required');
  if (variability && localRelief &&
      (variability.manifest.id !== 'etopo-2022-v1-60s-land-std' ||
       localRelief.manifest.id !== 'etopo-2022-v1-60s-land-range' ||
       [variability, localRelief].some(r => r.manifest.unit !== 'm' || r.values.length !== GLOBAL_GRID.cellCount))) {
    throw new Error('Invalid terrain metrics');
  }
  for (let i = 0; i < fraction.values.length; i++) {
    const status = domainAt(fraction.values[i]);
    if (status === 'unknown') throw new Error('Expected complete land fraction coverage');
    if (status === 'outside' && !Number.isNaN(elevation.values[i])) throw new Error('Outside-domain cell contains elevation');
    if (variability && localRelief) {
      const std = variability.values[i], range = localRelief.values[i];
      if (Number.isNaN(std) && Number.isNaN(range)) continue;
      if (status !== 'inside' || !Number.isFinite(elevation.values[i]) ||
          !Number.isFinite(std) || !Number.isFinite(range) || std < 0 || range < 0 ||
          std > range / 2 + 0.001) throw new Error('Invalid terrain values');
    }
  }
}

export async function loadLandBundle(files: readonly File[]): Promise<LandBundle> {
  const mf = files.find(f => f.name === 'manifest.json');
  if (!mf || ![3, 5].includes(files.length) || mf.size > 1024 * 1024) throw new Error('Select all three land files or all five terrain files together');
  const raw = JSON.parse(await mf.text());
  const elevationManifest = parseRasterManifest(raw);
  const fractionManifest = parseRasterManifest(raw.landFraction);
  const terrain = files.length === 5;
  if (terrain !== (raw.variability !== undefined) || terrain !== (raw.localRelief !== undefined)) {
    throw new Error('Incomplete terrain bundle');
  }
  const variabilityManifest = terrain ? parseRasterManifest(raw.variability) : null;
  const reliefManifest = terrain ? parseRasterManifest(raw.localRelief) : null;
  const manifests = [elevationManifest, fractionManifest, variabilityManifest, reliefManifest].filter(m => m !== null);
  if (new Set(manifests.map(m => m.file)).size !== manifests.length) throw new Error('Expected separate raster files');
  async function load(manifest: ReturnType<typeof parseRasterManifest>) {
    const f = files.find(f => f.name === manifest.file);
    if (!f || f.size !== manifest.bytes) throw new Error('Missing or incorrectly sized ' + manifest.file);
    return decodeRaster(manifest, await f.arrayBuffer());
  }
  const elevation = await load(elevationManifest);
  const fraction = await load(fractionManifest);
  const bundle = { elevation, fraction, variability: variabilityManifest ? await load(variabilityManifest) : undefined,
    localRelief: reliefManifest ? await load(reliefManifest) : undefined };
  validateLandBundle(bundle);
  return bundle;
}
