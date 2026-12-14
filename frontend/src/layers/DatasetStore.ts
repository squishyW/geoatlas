import { isExtraRaster,validateExtraRaster } from '../features/ExtraFeatures.ts';
import { FEATURES, feature, type FeatureId } from '../features/FeatureRegistry.ts';
import { loadLandBundle, domainAt, type DomainStatus } from './LandBundle.ts';
import { loadLocalRaster, type ScalarRaster } from './ScalarRaster.ts';

export const LAND_FRACTION_ID = 'natural-earth-land-fraction';
export const RAW_RELIEF_ID = 'etopo-2022-v1-60s-surface-mean';

export interface DatasetStore {
  readonly kind?: 'demo';
  readonly rasters: ReadonlyMap<string, ScalarRaster>;
}

export function emptyStore(): DatasetStore {
  return { rasters: new Map() };
}

export function isRegisteredRaster(raster: ScalarRaster): boolean {
  return isExtraRaster(raster)||FEATURES.some(id => {
    const f = feature(id);
    return f.datasetIds.includes(raster.manifest.id) && f.unit === raster.manifest.unit;
  });
}

export function datasetFor(store: DatasetStore, id: FeatureId): ScalarRaster | undefined {
  const f = feature(id);
  for (const datasetId of f.datasetIds) {
    const raster = store.rasters.get(datasetId);
    if (raster && raster.manifest.unit === f.unit) return raster;
  }
  return undefined;
}

export function availableFeatures(store: DatasetStore): FeatureId[] {
  return FEATURES.filter(id => datasetFor(store, id) !== undefined);
}

export function landFractionFor(store: DatasetStore): ScalarRaster | undefined {
  return store.rasters.get(LAND_FRACTION_ID);
}
export function domainFor(store: DatasetStore, index: number): DomainStatus | null {
  const fraction = landFractionFor(store);
  return fraction ? domainAt(fraction.values[index]) : null;
}

// A base relief/land/terrain import replaces the previous base as one atomic unit.
// Standalone registered features can be loaded incrementally by their manifest IDs.
export async function importDatasets(current: DatasetStore, files: readonly File[]): Promise<DatasetStore> {
  // A real import never inherits any synthetic rasters.
  if (current.kind === 'demo') current = emptyStore();
  if (files.length === 3 || files.length === 5) {
    const bundle = await loadLandBundle(files);
    const next = new Map(current.rasters);
    for (const id of [...feature('elevation').datasetIds, ...feature('variability').datasetIds, ...feature('localRelief').datasetIds, LAND_FRACTION_ID]) next.delete(id);
    for (const raster of [bundle.elevation, bundle.fraction, bundle.variability, bundle.localRelief]) {
      if (raster) next.set(raster.manifest.id, raster);
    }
    return { rasters: next };
  }
  const raster = await loadLocalRaster(files);
  if(isExtraRaster(raster))validateExtraRaster(raster);
  if (!isRegisteredRaster(raster)) throw new Error('No registered feature accepts this dataset ID and unit');
  if (raster.manifest.id === RAW_RELIEF_ID) {
    const next = new Map(current.rasters);
    for (const id of [...feature('elevation').datasetIds, ...feature('variability').datasetIds, ...feature('localRelief').datasetIds, LAND_FRACTION_ID]) next.delete(id);
    next.set(raster.manifest.id, raster);
    return { rasters: next };
  }
  if ([...feature('elevation').datasetIds, ...feature('variability').datasetIds, ...feature('localRelief').datasetIds].includes(raster.manifest.id)) {
    throw new Error('Land and terrain rasters must be imported as a complete bundle');
  }
  return { rasters: new Map([...current.rasters, [raster.manifest.id, raster]]) };
}
