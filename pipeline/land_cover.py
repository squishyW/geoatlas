"""Download pinned Copernicus LC100 2019 cover fractions and aggregate them."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling
from rasterio.windows import Window, from_bounds as source_window, bounds as window_bounds, transform as window_transform

from elevation import BOUNDS, WIDTH, HEIGHT, sha256
from land import write_raster

BASE = 'https://zenodo.org/records/3939050/files/'
LAYERS = {
    'tree-cover': ('Tree', '37b7914dd88503a41b88f6445700e425'),
    'bare-cover': ('Bare', 'f2c9432c37ced7af02b6d9207036c2dc'),
    'grass-cover': ('Grass', '129da8d091706d52e98e4d253a49a1ba'),
    'crop-cover': ('Crops', '70fbae5079a9af854025abe33a4aecde'),
    'shrub-cover': ('Shrub', '5da6afc41700b9b4e7e9d130e5a8a6a4'),
    'built-up-cover': ('BuiltUp', 'ea75607eebe5ce1ea2171e6bcac1c8c5'),
}


def filename(layer):
    return f'PROBAV_LC100_global_v3.0.1_2019-nrt_{LAYERS[layer][0]}-CoverFraction-layer_EPSG-4326.tif'


def dataset_id(layer):
    return 'copernicus-lc100-v3.0.1-2019-' + layer


def verify(path, expected):
    with path.open('rb') as f:
        digest = hashlib.file_digest(f, 'md5').hexdigest()
    if digest != expected:
        raise ValueError(f'Published MD5 does not match {path}; replace with original Zenodo file')


def download(path, url, expected):
    if path.exists():
        verify(path, expected)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.part')
    digest = hashlib.md5()
    try:
        with urlopen(url, timeout=180) as response, tmp.open('wb') as out:
            done = 0
            next_report = 256 * 1024**2
            while chunk := response.read(4 * 1024**2):
                out.write(chunk)
                digest.update(chunk)
                done += len(chunk)
                if done >= next_report:
                    print(f'Downloaded {done / 1e9:.2f} GB', flush=True)
                    next_report += 256 * 1024**2
        if digest.hexdigest() != expected:
            raise ValueError('Downloaded file failed published MD5 validation')
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def aggregate_cover(src, width=WIDTH, height=HEIGHT, bounds=BOUNDS, tile_size=32, progress=False):
    if src.crs != CRS.from_epsg(4326) or src.count != 1 or src.dtypes[0] != 'uint8':
        raise ValueError('Expected single-band uint8 EPSG:4326 cover fraction')
    if src.nodata not in (None, 255):
        raise ValueError(f'Unexpected cover-fraction nodata {src.nodata}; expected 255 or no tag')
    if not np.isclose(src.scales[0], 1) or not np.isclose(src.offsets[0], 0):
        raise ValueError('Unexpected cover-fraction scale or offset')
    if width <= 0 or height <= 0 or not 1 <= tile_size <= 64:
        raise ValueError('Invalid target dimensions or tile size (1–64)')
    if src.transform.b != 0 or src.transform.d != 0 or src.transform.a <= 0 or src.transform.e >= 0:
        raise ValueError('Expected north-up geographic cover raster')
    data = np.full((height, width), np.nan, dtype='<f4')
    target = from_bounds(*bounds, width, height)
    # Explicit bounded source windows avoid large GDAL allocations on
    # LC100's >51-billion-pixel originals. All tiles share one target transform.
    with rasterio.Env(GDAL_CACHEMAX=32 * 1024**2, GDAL_NUM_THREADS='1'):
        for row in range(0, height, tile_size):
            for col in range(0, width, tile_size):
                tile = Window(col, row, min(tile_size, width-col), min(tile_size, height-row))
                # A one-target-cell halo avoids GDAL's single-cell partial
                # overlap edge case. Crop the halo after averaging.
                work_left, work_top = max(0,col-1), max(0,row-1)
                work = Window(work_left, work_top,
                              min(width,col+tile.width+1)-work_left,
                              min(height,row+tile.height+1)-work_top)
                sw = source_window(*window_bounds(work, target), transform=src.transform)
                # Round outward and add a one-source-pixel halo for fractional edges.
                left = max(0, math.floor(sw.col_off)-1)
                top = max(0, math.floor(sw.row_off)-1)
                right = min(src.width, math.ceil(sw.col_off+sw.width)+1)
                bottom = min(src.height, math.ceil(sw.row_off+sw.height)+1)
                if right <= left or bottom <= top:
                    continue
                window = Window(left, top, right-left, bottom-top)
                if window.width * window.height > 50_000_000:
                    raise ValueError('Source window too large; reduce --tile-size')
                raw = src.read(1, window=window, masked=True).filled(255)
                result = np.full((int(work.height), int(work.width)), np.nan, dtype='<f4')
                reproject(source=raw, destination=result, src_nodata=255,
                          src_transform=src.window_transform(window), src_crs=src.crs,
                          dst_nodata=np.nan, dst_crs=src.crs,
                          dst_transform=window_transform(work, target),
                          resampling=Resampling.average, warp_mem_limit=16, num_threads=1)
                r0, c0 = row-work_top, col-work_left
                h, w = int(tile.height), int(tile.width)
                data[row:row+h, col:col+w] = result[r0:r0+h, c0:c0+w]
            if progress:
                print(f'Aggregated rows {min(row+tile_size,height)}/{height}', flush=True)
    finite = data[np.isfinite(data)]
    if np.isinf(data).any() or np.any((finite < 0) | (finite > 100.00001)):
        raise ValueError('Unexpected cover fraction outside 0–100 percent')
    np.minimum(data, 100, out=data)
    return data


def process(layer, data_dir, source_path=None, tile_size=32):
    name = filename(layer)
    url = BASE + name + '?download=1'
    expected = LAYERS[layer][1]
    path = source_path or data_dir / 'raw' / 'land-cover' / name
    print(f'Obtaining {path}', flush=True)
    if source_path is None:
        download(path, url, expected)
    else:
        verify(path, expected)
    with rasterio.open(path) as src:
        if (abs(src.bounds.left + 180) > 0.02 or abs(src.bounds.right - 180) > 0.02
                or src.bounds.top < 78 or src.bounds.bottom > -59
                or not all(0.0007 < v < 0.0012 for v in src.res)):
            raise ValueError('Expected original near-global LC100 grid')
        print(f'{src.width} x {src.height}; nodata {src.nodata}; aggregating {layer}', flush=True)
        data = aggregate_cover(src, tile_size=tile_size, progress=True)
        source = {'name': f'Copernicus LC100 v3.0.1 (2019), {LAYERS[layer][0]} cover fraction, adapted by GeoAtlas; CC BY 4.0',
                  'url': url, 'sha256': sha256(path), 'publishedMD5': expected,
                  'doi': '10.5281/zenodo.3939050', 'license': 'CC-BY-4.0',
                  'licenseUrl': 'https://creativecommons.org/licenses/by/4.0/',
                  'year': 2019, 'resolution': '100 m', 'nodata': 255,
                  'citation': 'Buchhorn et al. (2020), Copernicus Global Land Service: Land Cover 100m: collection 3: epoch 2019: Globe, V3.0.1'}
    if not np.isfinite(data).any():
        raise ValueError('No valid cover fraction cells')
    out = data_dir / 'processed' / layer
    out.mkdir(parents=True, exist_ok=True)
    manifest = write_raster(out, layer + '.f32', data, dataset_id(layer), '%', source,
        'GDAL overlap-weighted mean of valid source cover percentages in angular space',
        '2019 satellite-derived regional land cover estimate; not roadside visibility or present-day vegetation. '
        'Source footprint and missing samples remain unknown; zero is a valid observation. '
        'Coastal and mixed cells average available samples; not exact area-weighted coverage.')
    tmp = out / 'manifest.json.part'
    tmp.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    tmp.replace(out / 'manifest.json')
    print(f'Wrote {out}; valid cells: {manifest["validCells"]:,}; range: {np.nanmin(data):.2f}–{np.nanmax(data):.2f} %', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(os.environ.get('GEOATLAS_DATA_DIR', 'data')))
    parser.add_argument('--layers', nargs='+', choices=LAYERS, default=['tree-cover', 'bare-cover'])
    parser.add_argument('--source', type=Path, help='Original local Zenodo TIFF; requires exactly one selected layer')
    parser.add_argument('--tile-size', type=int, default=32, choices=range(1,65), metavar='1–64',
                        help='Target tile side in cells (default 32; use 16 or 8 for low memory)')
    args = parser.parse_args()
    if args.source and len(args.layers) != 1:
        parser.error('--source requires one --layers value')
    for layer in dict.fromkeys(args.layers):
        process(layer, args.data_dir, args.source, args.tile_size)


if __name__ == '__main__':
    main()
