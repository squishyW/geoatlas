"""Produce land-only elevation and sampled land fraction on the GeoAtlas grid."""
import argparse
import json
import os
from pathlib import Path
import shutil
from urllib.request import urlopen

import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.windows import Window

from elevation import BOUNDS, WIDTH, HEIGHT, FILENAME, URL, sha256, is_supported_crs

LAND_URL = ('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/'
            'v5.1.2/geojson/ne_10m_land.geojson')


def read_land(path):
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix('.part')
        try:
            with urlopen(LAND_URL, timeout=60) as response, tmp.open('wb') as out:
                shutil.copyfileobj(response, out)
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)
    data = json.loads(path.read_text(encoding='utf-8'))
    if data.get('type') != 'FeatureCollection':
        raise ValueError('Expected Natural Earth GeoJSON FeatureCollection')
    # Split multipolygons into individual polygons for spatial filtering.
    polygons = []
    for feature in data['features']:
        geometry = feature['geometry']
        if geometry['type'] == 'Polygon':
            polygons.append(geometry)
        elif geometry['type'] == 'MultiPolygon':
            polygons.extend({'type': 'Polygon', 'coordinates': p} for p in geometry['coordinates'])
        else:
            raise ValueError('Unexpected land geometry')
    if not polygons:
        raise ValueError('Empty land geometry')
    return polygons


def summarize(values, land, width, height):
    """Aggregate one aligned source block: land fraction and valid land mean."""
    if values.shape != land.shape or values.ndim != 2 or width <= 0 or height <= 0:
        raise ValueError('Invalid source block')
    h, w = values.shape
    if h % height or w % width:
        raise ValueError('Source block must divide target dimensions')
    fx, fy = w // width, h // height
    v = values.reshape(height, fy, width, fx)
    mask = land.astype(bool).reshape(height, fy, width, fx)
    valid = mask & np.isfinite(v)
    counts = valid.sum(axis=(1, 3))
    sums = np.where(valid, v, 0).sum(axis=(1, 3), dtype=np.float64)
    mean = np.divide(sums, counts, out=np.full(sums.shape, np.nan), where=counts > 0)
    fraction = mask.sum(axis=(1, 3)) / (fx * fy)
    return mean.astype('<f4'), fraction.astype('<f4')


def summarize_terrain(values, land, width, height):
    """Population standard deviation and range of finite land samples.

    Require at least four valid samples and at least half the classified land
    samples to be valid. This avoids treating a lone coastal sample as flat.
    """
    if values.shape != land.shape or values.ndim != 2 or width <= 0 or height <= 0:
        raise ValueError('Invalid source block')
    h, w = values.shape
    if h % height or w % width:
        raise ValueError('Source block must divide target dimensions')
    fx, fy = w // width, h // height
    v = values.astype(np.float64, copy=False).reshape(height, fy, width, fx)
    mask = land.astype(bool).reshape(height, fy, width, fx)
    valid = mask & np.isfinite(v)
    axes = (1, 3)
    counts = valid.sum(axis=axes)
    eligible = (counts >= 4) & (2 * counts >= mask.sum(axis=axes))
    sums = np.where(valid, v, 0).sum(axis=axes)
    mean = np.divide(sums, counts, out=np.zeros_like(sums), where=counts > 0)
    delta = np.where(valid, v - mean[:, None, :, None], 0)
    variance = np.divide((delta * delta).sum(axis=axes), counts,
                         out=np.full(mean.shape, np.nan), where=eligible)
    low = np.where(valid, v, np.inf).min(axis=axes)
    high = np.where(valid, v, -np.inf).max(axis=axes)
    relief = np.where(eligible, high - low, np.nan)
    return np.sqrt(variance).astype('<f4'), relief.astype('<f4')


def aggregate_land(source, polygons, width=WIDTH, height=HEIGHT, batch_rows=32, include_terrain=False):
    if not is_supported_crs(source.crs) or not source.transform.almost_equals(
            from_bounds(*BOUNDS, source.width, source.height), precision=1e-10):
        raise ValueError('Expected aligned global WGS84 ETOPO raster')
    if width <= 0 or height <= 0 or batch_rows <= 0 or source.width % width or source.height % height:
        raise ValueError('Invalid aggregation dimensions')
    fx, fy = source.width // width, source.height // height
    # Index by latitude bounds; rasterize only intersecting polygons for each strip.
    indexed = []
    for polygon in polygons:
        lats = [p[1] for ring in polygon['coordinates'] for p in ring]
        indexed.append((min(lats), max(lats), polygon))
    mean = np.empty((height, width), dtype='<f4')
    fraction = np.empty_like(mean)
    if include_terrain:
        variability = np.empty_like(mean)
        local_relief = np.empty_like(mean)
    for row in range(0, height, batch_rows):
        n = min(batch_rows, height - row)
        window = Window(0, row * fy, source.width, n * fy)
        transform = source.window_transform(window)
        top = transform.f
        bottom = top + transform.e * n * fy
        shapes = [p for lo, hi, p in indexed if hi >= bottom and lo <= top]
        mask = rasterize(shapes, out_shape=(n * fy, source.width), transform=transform,
                         fill=0, default_value=1, dtype='uint8', all_touched=False,
                         skip_invalid=False) if shapes else np.zeros((n * fy, source.width), dtype='uint8')
        values = source.read(1, window=window, masked=True).astype(np.float64).filled(np.nan)
        mean[row:row+n], fraction[row:row+n] = summarize(values, mask, width, n)
        if include_terrain:
            variability[row:row+n], local_relief[row:row+n] = summarize_terrain(values, mask, width, n)
        print(f'Land aggregation: {row+n}/{height} rows', flush=True)
    if include_terrain:
        return mean, fraction, variability, local_relief
    return mean, fraction


def write_raster(out, name, data, identifier, unit, source, aggregation, limitations):
    path = out / name
    tmp = path.with_suffix('.part')
    data.tofile(tmp)
    tmp.replace(path)
    return {
        'id': identifier, 'grid': {'id': 'global-wgs84-3600x1800', 'crs': 'EPSG:4326',
        'west': -180, 'east': 180, 'south': -90, 'north': 90, 'width': WIDTH, 'height': HEIGHT},
        'layout': 'north-to-south, west-to-east, row-major', 'dtype': 'float32', 'byteOrder': 'little',
        'nodata': 'NaN', 'unit': unit, 'file': name, 'bytes': path.stat().st_size,
        'sha256': sha256(path), 'validCells': int(np.isfinite(data).sum()), 'source': source,
        'aggregation': aggregation, 'limitations': limitations,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(os.environ.get('GEOATLAS_DATA_DIR', 'data')))
    parser.add_argument('--terrain', action='store_true', help='Also calculate terrain variability and local relief; write separate terrain bundle')
    args = parser.parse_args()
    source_path = args.data_dir / 'raw' / 'elevation' / FILENAME
    if not source_path.is_file():
        raise FileNotFoundError('Run elevation.py first: ' + str(source_path))
    land_path = args.data_dir / 'raw' / 'land' / 'ne_10m_land.geojson'
    polygons = read_land(land_path)
    with rasterio.open(source_path) as source:
        if (source.width, source.height) != (21600, 10800):
            raise ValueError('Expected official ETOPO 60s raster')
        result = aggregate_land(source, polygons, include_terrain=args.terrain)
        mean, fraction = result[:2]
        crs = source.crs.to_wkt()
    out = args.data_dir / 'processed' / ('terrain' if args.terrain else 'land')
    out.mkdir(parents=True, exist_ok=True)
    land_source = {'name': 'Natural Earth 1:10m land polygons, v5.1.2 repository release',
                   'url': LAND_URL, 'sha256': sha256(land_path), 'license': 'Public domain'}
    limitations = ('Land classified at source pixel centres using generalized coastline polygons; '
                   'small islands and inland waters may be missed. Fractions count samples, not exact area.')
    manifest = write_raster(out, 'land-relief.f32', mean, 'etopo-2022-v1-60s-land-mean', 'm',
        {'name': 'NOAA NCEI ETOPO 2022 and Natural Earth', 'url': URL,
         'sha256': sha256(source_path), 'crsWkt': crs, 'land': land_source},
        'Arithmetic mean of finite land-classified samples', limitations)
    manifest['landFraction'] = write_raster(out, 'land-fraction.f32', fraction, 'natural-earth-land-fraction', '1',
        land_source, 'Fraction of source pixel centres classified as land', limitations)
    if args.terrain:
        terrain_limits = (limitations + ' Terrain metrics use original 60-second samples within one '
                          '0.1-degree cell; physical width varies by latitude. At least four valid '
                          'land samples and at least half the classified land samples must be valid.')
        for key, name, data, identifier, aggregation in [
            ('variability', 'terrain-std.f32', result[2], 'etopo-2022-v1-60s-land-std',
             'Population standard deviation of finite land elevations within target cell'),
            ('localRelief', 'terrain-range.f32', result[3], 'etopo-2022-v1-60s-land-range',
             'Maximum minus minimum finite land elevation within target cell'),
        ]:
            manifest[key] = write_raster(out, name, data, identifier, 'm', manifest['source'],
                                         aggregation, terrain_limits)
    tmp = out / 'manifest.json.part'
    tmp.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    tmp.replace(out / 'manifest.json')
    print(f'Wrote land bundle to {out}; land cells: {np.count_nonzero(fraction):,}')


if __name__ == '__main__':
    main()
