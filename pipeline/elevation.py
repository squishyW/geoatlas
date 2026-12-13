"""Download and aggregate ETOPO 2022 surface relief on the GeoAtlas grid."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
from urllib.request import urlopen

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.transform import from_bounds
from rasterio.windows import Window

URL = ('https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/'
       '60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif')
FILENAME = URL.rsplit('/', 1)[-1]
BOUNDS = (-180, -90, 180, 90)
WIDTH, HEIGHT = 3600, 1800


def sha256(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def download(path):
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix('.part')
    try:
        with urlopen(URL, timeout=60) as response, partial.open('wb') as out:
            shutil.copyfileobj(response, out, length=1024 * 1024)
        partial.replace(path)
    finally:
        partial.unlink(missing_ok=True)


def is_supported_crs(crs):
    """Accept WGS84 horizontally, with or without ETOPO's EGM2008 vertical CRS."""
    return crs is not None and (
        crs.to_epsg() in (4326, 9518)
        or crs == CRS.from_epsg(4326)
        or crs == CRS.from_epsg(9518)
    )


def aggregate(source, width, height, bounds=BOUNDS, batch_rows=32):
    """Mean of valid source pixels per aligned target cell; empty cells are NaN."""
    if not is_supported_crs(source.crs):
        raise ValueError(f'Expected EPSG:4326 or EPSG:9518 source; found {source.crs!s}')
    expected = from_bounds(*bounds, source.width, source.height)
    if not source.transform.almost_equals(expected, precision=1e-10):
        raise ValueError('Source grid is not aligned with target bounds')
    if width <= 0 or height <= 0 or batch_rows <= 0 or source.width % width or source.height % height:
        raise ValueError('Target grid must divide source dimensions exactly')
    fx, fy = source.width // width, source.height // height
    result = np.empty((height, width), dtype='<f4')
    for row in range(0, height, batch_rows):
        n = min(batch_rows, height - row)
        raw = source.read(1, window=Window(0, row * fy, source.width, n * fy), masked=True)
        values = raw.astype(np.float64).filled(np.nan).reshape(n, fy, width, fx)
        valid = np.isfinite(values)
        counts = valid.sum(axis=(1, 3))
        sums = np.where(valid, values, 0).sum(axis=(1, 3))
        result[row:row+n] = np.divide(sums, counts, out=np.full(sums.shape, np.nan), where=counts > 0)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(os.environ.get('GEOATLAS_DATA_DIR', 'data')))
    parser.add_argument('--source', type=Path, help='Use an existing official ETOPO 60s GeoTIFF instead of downloading')
    args = parser.parse_args()
    source_path = args.source or args.data_dir / 'raw' / 'elevation' / FILENAME
    if args.source is None:
        print(f'Obtaining {source_path}', flush=True)
        download(source_path)
    out = args.data_dir / 'processed' / 'elevation'
    out.mkdir(parents=True, exist_ok=True)
    with rasterio.open(source_path) as source:
        if (source.width, source.height) != (21600, 10800):
            raise ValueError('Expected official ETOPO 60s global dimensions (21600 x 10800)')
        source_crs = source.crs.to_wkt() if source.crs else None
        print(f'Source CRS: {source.crs}', flush=True)
        print('Aggregating 6 x 6 source blocks...', flush=True)
        data = aggregate(source, WIDTH, HEIGHT)
    binary = out / 'relief.f32'
    temporary = out / 'relief.f32.part'
    data.tofile(temporary)
    temporary.replace(binary)
    manifest = {
        'id': 'etopo-2022-v1-60s-surface-mean', 'grid': {'id': 'global-wgs84-3600x1800', 'crs': 'EPSG:4326',
        'west': -180, 'east': 180, 'south': -90, 'north': 90, 'width': WIDTH, 'height': HEIGHT},
        'layout': 'north-to-south, west-to-east, row-major', 'dtype': 'float32', 'byteOrder': 'little',
        'nodata': 'NaN', 'unit': 'm', 'file': binary.name, 'bytes': binary.stat().st_size,
        'sha256': sha256(binary), 'source': {'name': 'NOAA NCEI ETOPO 2022 v1 60s surface', 'url': URL,
        'doi': '10.25921/fd45-gt74', 'sha256': sha256(source_path),
        'crsWkt': source_crs, 'verticalDatum': 'EGM2008 (EPSG:3855), per NOAA ETOPO specification'},
        'aggregation': 'Arithmetic mean of finite, valid source pixels (angular grid, not area weighted)',
        'limitations': 'Includes bathymetry and mixed coastal cells; not land-only elevation.',
        'validCells': int(np.isfinite(data).sum()),
    }
    tmp_manifest = out / 'manifest.json.part'
    tmp_manifest.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    tmp_manifest.replace(out / 'manifest.json')
    print(f'Wrote {binary} ({binary.stat().st_size:,} bytes) and manifest.json')


if __name__ == '__main__':
    main()
