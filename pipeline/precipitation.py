"""Normalize CHELSA v2.1 BIO12 (1981–2010) to the GeoAtlas grid."""
import argparse
import json
import os
from pathlib import Path
import shutil
from urllib.request import urlopen

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.enums import MaskFlags
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling

from elevation import BOUNDS, WIDTH, HEIGHT, sha256
from land import write_raster

FILENAME = 'CHELSA_bio12_1981-2010_V.2.1.tif'
URL = ('https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/'
       '1981-2010/bio/' + FILENAME)
DATASET_ID = 'chelsa-v2.1-bio12-1981-2010'


def download(path):
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.part')
    try:
        with urlopen(URL, timeout=120) as response, tmp.open('wb') as out:
            shutil.copyfileobj(response, out, length=1024 * 1024)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def aggregate_precipitation(source, width=WIDTH, height=HEIGHT, bounds=BOUNDS):
    """Average encoded valid pixels by overlap, then decode to mm/year."""
    if source.crs != CRS.from_epsg(4326) or source.count != 1:
        raise ValueError('Expected single-band EPSG:4326 CHELSA raster')
    # A GeoTIFF can declare all samples valid or supply a separate validity mask
    # without a numeric nodata tag. Do not invent a sentinel (0 and 65535
    # can be legitimate encoded BIO12 values).
    if source.nodata is None and MaskFlags.all_valid in source.mask_flag_enums[0]:
        if source.dtypes[0] != 'uint16':
            raise ValueError('Expected uint16 BIO12 when no nodata or validity mask is declared')
    if not np.isclose(source.scales[0], 0.1) or not np.isclose(source.offsets[0], 0):
        raise ValueError(f'Unexpected BIO12 scale/offset: {source.scales[0]}, {source.offsets[0]}; expected 0.1, 0')
    if width <= 0 or height <= 0:
        raise ValueError('Invalid target dimensions')
    data = np.full((height, width), np.nan, dtype='<f4')
    reproject(source=rasterio.band(source, 1), destination=data,
              src_nodata=source.nodata, dst_nodata=np.nan,
              dst_crs=CRS.from_epsg(4326), dst_transform=from_bounds(*bounds, width, height),
              resampling=Resampling.average, warp_mem_limit=128, num_threads=2)
    data *= np.float32(source.scales[0])
    if np.isinf(data).any() or np.any(data[np.isfinite(data)] < 0):
        raise ValueError('Invalid precipitation values')
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(os.environ.get('GEOATLAS_DATA_DIR', 'data')))
    parser.add_argument('--source', type=Path, help='Use an already downloaded original CHELSA BIO12 GeoTIFF')
    args = parser.parse_args()
    path = args.source or args.data_dir / 'raw' / 'climate' / FILENAME
    if args.source is None:
        print(f'Obtaining {path}', flush=True)
        download(path)
    with rasterio.open(path) as src:
        if not (np.isclose(src.res[0], 1/120, atol=1e-8) and np.isclose(src.res[1], 1/120, atol=1e-8)
                and abs(src.bounds.left + 180) < 0.02 and abs(src.bounds.right - 180) < 0.02
                and src.bounds.top > 80 and src.bounds.bottom < -55):
            raise ValueError('Expected near-global original CHELSA 30 arc-second grid')
        print(f'Source: {src.width} x {src.height}; scale {src.scales[0]}; aggregating...', flush=True)
        print(f'Dtype: {src.dtypes[0]}; nodata: {src.nodata}; '
              f'mask flags: {[flag.name for flag in src.mask_flag_enums[0]]}', flush=True)
        data = aggregate_precipitation(src)
        source = {'name': 'CHELSA v2.1 BIO12 (1981–2010)', 'url': URL,
                  'sha256': sha256(path), 'license': 'CC0-1.0',
                  'reference': 'https://www.chelsa-climate.org/datasets/chelsa_bioclim',
                  'doi': '10.16904/envidat.332', 'baseline': '1981–2010',
                  'resolution': '30 arc-seconds', 'scale': src.scales[0], 'offset': src.offsets[0],
                  'dtype': src.dtypes[0], 'nodata': src.nodata,
                  'maskFlags': [flag.name for flag in src.mask_flag_enums[0]]}
    if not np.isfinite(data).any():
        raise ValueError('No valid precipitation cells')
    out = args.data_dir / 'processed' / 'precipitation'
    out.mkdir(parents=True, exist_ok=True)
    manifest = write_raster(out, 'precipitation.f32', data, DATASET_ID, 'mm/year', source,
        'GDAL overlap-weighted mean of valid source samples in angular grid; scale applied once',
        'Modelled 1981–2010 climate normal, including snow water equivalent; not current rainfall. '
        'Source-declared gaps remain unknown; unmarked samples are treated as valid. Coastal means depend on available source samples. '
        'Very high precipitation may be limited by source encoding; aggregation smooths local extremes.')
    tmp = out / 'manifest.json.part'
    tmp.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    tmp.replace(out / 'manifest.json')
    print(f'Wrote {out}; valid cells: {manifest["validCells"]:,}; maximum: {np.nanmax(data):.1f} mm/year')


if __name__ == '__main__':
    main()
