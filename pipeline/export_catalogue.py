"""Stage a versioned, losslessly compressed GeoAtlas overview release locally.

This does not publish, download, modify the source data, or advertise native
assets. Run the existing scientific validation before releasing the staged data.
"""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tempfile

GRID = {'id': 'global-wgs84-3600x1800', 'crs': 'EPSG:4326',
        'west': -180, 'east': 180, 'south': -90, 'north': 90,
        'width': 3600, 'height': 1800}
LAYOUT = 'north-to-south, west-to-east, row-major'
COVER = {
    'tree-cover': 'treeCover', 'bare-cover': 'bareCover',
    'grass-cover': 'grassCover', 'crop-cover': 'cropCover',
    'needleleaf-forest': 'needleleafForest', 'broadleaf-forest': 'broadleafForest',
    'evergreen-needleleaf': 'evergreenNeedleleaf', 'deciduous-needleleaf': 'deciduousNeedleleaf',
    'evergreen-broadleaf': 'evergreenBroadleaf', 'deciduous-broadleaf': 'deciduousBroadleaf',
    'mixed-forest': 'mixedForest',
}
TERRAIN = [
    ('', 'etopo-2022-v1-60s-land-mean', 'm'),
    ('landFraction', 'natural-earth-land-fraction', '1'),
    ('variability', 'etopo-2022-v1-60s-land-std', 'm'),
    ('localRelief', 'etopo-2022-v1-60s-land-range', 'm'),
]
CLIMATE = {'precipitation': ('chelsa-v2.1-bio12-1981-2010', 'mm/year'),
           'temperature': ('chelsa-v2.1-bio1-1981-2010', '°C')}
OPTIONAL = {
    'seasonal-rainfall-preference': ('seasonalRainfallPreference', 'chelsa-v2.1-bio18-bio19-seasonal-rainfall-preference-v1', '1'),
    'warmest-month-temperature': ('warmestMonthTemperature', 'chelsa-v2.1-bio5-1981-2010', '°C'),
    'coldest-month-temperature': ('coldestMonthTemperature', 'chelsa-v2.1-bio6-1981-2010', '°C'),
    'shrub-cover': ('shrubCover', 'copernicus-lc100-v3.0.1-2019-shrub-cover', '%'),
    'built-up-cover': ('builtUpCover', 'copernicus-lc100-v3.0.1-2019-built-up-cover', '%'),
    'coast-distance': ('coastDistance', 'natural-earth-v5.1.2-coast-distance-km', 'km'),
    'temperature-range': ('temperatureRange', 'chelsa-v2.1-bio7-1981-2010', '°C'),
    'precipitation-seasonality': ('precipitationSeasonality', 'chelsa-v2.1-bio15-1981-2010', '%'),
    'driest-month': ('driestMonth', 'chelsa-v2.1-bio14-1981-2010', 'mm/month'),
    'red-soil': ('redSoil', 'j2014-c2-red-soil-v1', 'index'),
    'yellow-soil': ('yellowSoil', 'j2014-c2-yellow-soil-v1', 'index'),
    'hematite': ('hematite', 'j2014-c2-hematite-v1', '%'),
    'goethite': ('goethite', 'j2014-c2-goethite-v1', '%'),
    'soil-clay': ('soilClay', 'j2014-c2-soil-clay-v1', '%'),
    'soil-silt': ('soilSilt', 'j2014-c2-soil-silt-v1', '%'),
    'soil-sand': ('soilSand', 'j2014-c2-soil-sand-v1', '%'),
    'calcite': ('calcite', 'j2014-c2-calcite-v1', '%'),
    'kaolinite': ('kaolinite', 'j2014-c2-kaolinite-v1', '%'),
    'quartz': ('quartz', 'j2014-c2-quartz-v1', '%'),
    'gypsum': ('gypsum', 'j2014-c2-gypsum-v1', '%'),
    'smectite': ('smectite', 'j2014-c2-smectite-v1', '%'),
    'feldspars': ('feldspars', 'j2014-c2-feldspars-v1', '%'),
    'illite': ('illite', 'j2014-c2-illite-v1', '%'),
    'chlorite': ('chlorite', 'j2014-c2-chlorite-v1', '%'),
    'vermiculite': ('vermiculite', 'j2014-c2-vermiculite-v1', '%'),
    'mica': ('mica', 'j2014-c2-mica-v1', '%'),
}
PLANT_TAXA = ('palms', 'eucalyptus', 'birch', 'olive', 'cactus')
PREVIEW_ONLY = {'aridity-index': ('aridityIndex', 'global-ai-v3-1970-2000', '1')}
for taxon in PLANT_TAXA:
    PREVIEW_ONLY[taxon] = (taxon, 'gbif-presence-' + taxon + '-v1', 'presence')
    PREVIEW_ONLY[taxon + '-proximity'] = (taxon + 'Nearby', 'gbif-proximity-' + taxon + '-v1', 'km')
    PREVIEW_ONLY[taxon + '-proximity-extended'] = (taxon + 'NearbyExtended', 'gbif-proximity-' + taxon + '-extended-v1', 'km')

PREVIEW_ATTRIBUTION = """
## Local evaluation only — not approved for redistribution

- Global Aridity Index v3, 1970–2000: https://doi.org/10.6084/m9.figshare.7504448.v5 ;
  Zomer, Xu & Trabucco (2022), https://doi.org/10.1038/s41597-022-01493-1.
  Exact dataset-version redistribution terms remain under review. GeoAtlas averages local ratios;
  untagged zero background is inferred, not a publisher-confirmed validity mask.
- GBIF occurrence data: the exact download DOI, contributing dataset keys, licence filter,
  coordinate uncertainty policy and derivation are in each original scientific manifest.
  Resolve contributing dataset citations and applicable terms before redistribution.
  Strict and extended proximity are derived from registered occurrences, not actual species ranges.

This preview is for localhost evaluation. Do not deploy or distribute its files.
"""
ATTRIBUTION = """# GeoAtlas overview data attribution

These are GeoAtlas adaptations, not the original publisher files.
The original scientific manifests are retained alongside compressed rasters.
Compression is lossless; spatial aggregation was performed by the existing pipelines.

- NOAA NCEI ETOPO 2022: https://doi.org/10.25921/fd45-gt74 ; CC0 1.0.
  Land classification and terrain aggregation by GeoAtlas using Natural Earth.
- Natural Earth 1:10m land and country polygons, public domain:
  https://www.naturalearthdata.com/about/terms-of-use/
- CHELSA climatologies v2.1, 1981–2010, BIO1/BIO5/BIO6/BIO7/BIO12/BIO14/BIO15/BIO18/BIO19:
  https://www.chelsa-climate.org/datasets/chelsa_climatologies ; CC0 1.0.
  Karger et al. (2021), Climatologies at high resolution for the earth’s land
  surface areas, https://doi.org/10.16904/envidat.228 ; aggregated by GeoAtlas.
  The older local manifests cite BIOCLIM+ DOI .332; retain the original
  manifests for validation and resolve this citation discrepancy before publication.
- Copernicus Global Land Service LC100 Collection 3, 2019, v3.0.1,
  https://doi.org/10.5281/zenodo.3939050 ; CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/).
  Cover fractions and discrete forest-class shares aggregated by GeoAtlas.
  Buchhorn, M., Smets, B., Bertels, L., De Roo, B., Lesiv, M., Tsendbazar, N.-E.,
  Herold, M., and Fritz, S. (2020). No endorsement implied.

- Optional J2014-C2-SMA clay/silt mineral atlas and HWSD texture, Gonçalves Ageitos et al. (2023):
  https://doi.org/10.5281/zenodo.8091828 ; CC BY 4.0. GeoAtlas derives represented
  mineral contributions, experimental clay pigment indices and resamples the data; not direct colour or total mineral estimates.

This staged release is not a licence for unrelated datasets. Before publication,
verify exact source versions, citations, terms and scientific validity.
"""


def sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def descriptor(path, root):
    return {'url': path.relative_to(root).as_posix(), 'bytes': path.stat().st_size,
            'sha256': sha(path)}


def checked_metadata(m, expected_id=None, unit=None, countries=False):
    if not isinstance(m, dict) or m.get('grid') != GRID or m.get('layout') != LAYOUT:
        raise ValueError('Unsupported grid/layout')
    cells = GRID['width'] * GRID['height']
    if m.get('byteOrder') != 'little' or m.get('dtype') != ('uint16' if countries else 'float32'):
        raise ValueError('Unsupported binary encoding')
    if countries:
        if m.get('schema') != 'geoatlas-domain-v1' or m.get('kind') != 'countries' or not m.get('countries'):
            raise ValueError('Expected country domain')
        if m.get('file') != 'countries.u16':
            raise ValueError('Unexpected countries filename')
    else:
        if m.get('id') != expected_id or m.get('unit') != unit or m.get('nodata') != 'NaN':
            raise ValueError('Unexpected scientific raster identity')
        if not isinstance(m.get('validCells'), int) or not 0 <= m['validCells'] <= cells:
            raise ValueError('Invalid validCells')
        if not re.fullmatch(r'[A-Za-z0-9_-]+\.f32', str(m.get('file', ''))):
            raise ValueError('Unsafe raster filename')
    if m.get('bytes') != cells * (2 if countries else 4) or not re.fullmatch(r'[a-f0-9]{64}', str(m.get('sha256', ''))):
        raise ValueError('Invalid payload size/checksum')
    source = m.get('source')
    if not isinstance(source, dict) or not isinstance(source.get('name'), str) or not source['name'] or not isinstance(m.get('limitations'), str):
        raise ValueError('Missing provenance')
    if 'synthetic' in source['name'].lower():
        raise ValueError('Synthetic data cannot be included in this release')
    return m


def compress_asset(src, target, root, metadata):
    if src.stat().st_size != metadata['bytes']:
        raise ValueError(f'Incorrect source size: {src}')
    digest = hashlib.sha256()
    count = 0
    with src.open('rb') as f, target.open('wb') as out:
        with gzip.GzipFile(filename='', mode='wb', fileobj=out, compresslevel=6, mtime=0) as zipped:
            for chunk in iter(lambda: f.read(1024 * 1024), b''):
                count += len(chunk)
                digest.update(chunk)
                zipped.write(chunk)
    if count != metadata['bytes'] or digest.hexdigest() != metadata['sha256']:
        raise ValueError(f'Source SHA-256 mismatch: {src}')
    return {'file': metadata['file'], 'encoding': 'gzip',
            'decodedBytes': count, 'decodedSha256': digest.hexdigest(),
            **descriptor(target, root)}


def export_bundle(processed, stage, folder, keys, expected, countries=False):
    src = processed / folder
    mf = src / 'manifest.json'
    if mf.stat().st_size > 1024 * 1024:
        raise ValueError('Manifest too large: ' + folder)
    raw = mf.read_bytes()
    m = json.loads(raw)
    members = [checked_metadata(m, countries=True)] if countries else [
        checked_metadata(m[nested] if nested else m, identifier, unit)
        for nested, identifier, unit in expected]
    if len({v['file'] for v in members}) != len(members):
        raise ValueError('Duplicate bundle filenames: ' + folder)
    out = stage / 'bundles' / folder
    out.mkdir(parents=True)
    (out / 'manifest.json').write_bytes(raw)
    assets = [compress_asset(src / v['file'], out / (v['file'] + '.gz'), stage, v) for v in members]
    size = sum(a['bytes'] for a in assets)
    print(f'{folder}: {sum(a["decodedBytes"] for a in assets)/1e6:.2f} MB -> {size/1e6:.2f} MB', flush=True)
    return {'id': folder, 'kind': 'countries' if countries else 'scientific',
            'features': keys, 'required': folder == 'terrain',
            'overview': {'grid': GRID, 'resolutionDegrees': 0.1,
                         'manifest': descriptor(out / 'manifest.json', stage), 'assets': assets},
            'nativeLevels': []}


MAX_RELEASE_BYTES = 350_000_000


def export_release(data_dir, output, release, pilot=False, max_bytes=MAX_RELEASE_BYTES, local_preview=False):
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,63}', release):
        raise ValueError('Invalid release ID')
    processed = (data_dir / 'processed').resolve()
    output = output.resolve()
    if output == processed or processed in output.parents:
        raise ValueError('Output must be outside processed data')
    if pilot and local_preview:
        raise ValueError('Local preview requires the full overview, not pilot mode')
    if not 0 < max_bytes <= MAX_RELEASE_BYTES:
        raise ValueError(f'Invalid export byte budget; supported maximum is {MAX_RELEASE_BYTES:,} bytes')
    output.mkdir(parents=True, exist_ok=True)
    destination = output / release
    if destination.exists():
        raise FileExistsError(f'Release already exists: {destination}; choose a new release ID')
    stage = Path(tempfile.mkdtemp(prefix='.geoatlas-stage-', dir=output))
    try:
        bundles = [export_bundle(processed, stage, 'terrain',
                    ['elevation', 'variability', 'localRelief'], TERRAIN)]
        for folder, key in COVER.items():
            if pilot and folder != 'tree-cover':
                continue
            bundles.append(export_bundle(processed, stage, folder, [key],
                [('', 'copernicus-lc100-v3.0.1-2019-' + folder, '%')]))
        if not pilot:
            for folder, (identifier, unit) in CLIMATE.items():
                bundles.append(export_bundle(processed, stage, folder, [folder], [('', identifier, unit)]))
        if not pilot:
            for folder, (key, identifier, unit) in OPTIONAL.items():
                if (processed / folder).is_dir():
                    bundles.append(export_bundle(processed, stage, folder, [key], [('', identifier, unit)]))
        if local_preview:
            for folder, (key, identifier, unit) in PREVIEW_ONLY.items():
                if (processed / folder).is_dir():
                    bundles.append(export_bundle(processed, stage, folder, [key], [('', identifier, unit)]))
                else:
                    print(f'Local preview layer unavailable: {folder}', flush=True)
        if (processed / 'countries').is_dir():
            bundles.append(export_bundle(processed, stage, 'countries', [], [], countries=True))
        (stage / 'ATTRIBUTION.md').write_text(ATTRIBUTION + (PREVIEW_ATTRIBUTION if local_preview else ''), encoding='utf-8')
        catalogue = {'schema': 'geoatlas-catalogue-v1', 'release': release,
                     'attribution': descriptor(stage / 'ATTRIBUTION.md', stage),
                     'bundles': bundles}
        if local_preview:
            catalogue['localPreview'] = True
        (stage / 'catalogue.json').write_text(json.dumps(catalogue, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
        total = sum(p.stat().st_size for p in stage.rglob('*') if p.is_file())
        if total > max_bytes:
            raise ValueError(f'Release exceeds budget: {total:,} > {max_bytes:,} bytes')
        if destination.exists():
            raise FileExistsError(destination)
        stage.rename(destination)
        print(f'Staged {len(bundles)} bundles ({total/1e6:.2f} MB) at {destination}')
        return destination
    finally:
        if stage.exists():
            shutil.rmtree(stage)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(os.environ.get('GEOATLAS_DATA_DIR', 'data')))
    parser.add_argument('--output', type=Path, help='External staging directory (default: DATA_DIR/public-release)')
    parser.add_argument('--release', required=True, help='Immutable release identifier')
    parser.add_argument('--pilot', action='store_true', help='Only terrain, tree cover and optional countries')
    parser.add_argument('--local-preview', action='store_true', help='Include local-evaluation GBIF and aridity layers; never deploy this release')
    parser.add_argument('--max-mb', type=int, default=MAX_RELEASE_BYTES // 1_000_000, help='Maximum total output in decimal MB (up to 350)')
    args = parser.parse_args()
    export_release(args.data_dir, args.output or args.data_dir / 'public-release', args.release,
                   pilot=args.pilot, max_bytes=args.max_mb * 1_000_000, local_preview=args.local_preview)


if __name__ == '__main__':
    main()
