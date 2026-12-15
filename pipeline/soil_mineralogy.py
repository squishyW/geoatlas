"""Prepare J2014-C2 soil texture and represented mineral mass contributions."""
import argparse
import hashlib
import json
import os
from pathlib import Path

import numpy as np
from netCDF4 import Dataset
from rasterio.crs import CRS
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling

from elevation import WIDTH, HEIGHT, BOUNDS, sha256
from land import write_raster

DOI = '10.5281/zenodo.8091828'
FILES = {
    'clay': ('J2014-C2-SMA_CLAY_minfrac_0.083deg.nc', '7ead21fa521e262c172536ac29a53741'),
    'silt': ('J2014-C2-SMA_SILT_minfrac_0.083deg.nc', '66936cf745a7a174ea2c08cefcf2dd5e'),
}
MINERALS = {
    'hematite': ('clay',),
    'goethite': ('clay', 'silt'),
    'calcite': ('clay', 'silt'),
    'kaolinite': ('clay',),
    'quartz': ('clay', 'silt'),
    'gypsum': ('clay', 'silt'),
    'smectite': ('clay',),
    'feldspars': ('clay', 'silt'),
    'illite': ('clay',),
    'chlorite': ('clay', 'silt'),
    'vermiculite': ('clay',),
    'mica': ('silt',),
}
PIGMENTS = ('red-soil', 'yellow-soil')
LAYERS = ('soil-clay', 'soil-silt', 'soil-sand', *MINERALS, *PIGMENTS)


def validate_grid(ds):
    lon = np.asarray(ds.variables['longitude'][:])
    lat = np.asarray(ds.variables['latitude'][:])
    expected_lon = -180 - 1/24 + np.arange(4322)/12
    expected_lat = 90 - 1/24 - np.arange(2160)/12
    if (lon.shape != expected_lon.shape or lat.shape != expected_lat.shape
            or not np.allclose(lon, expected_lon, rtol=0, atol=2e-5)
            or not np.allclose(lat, expected_lat, rtol=0, atol=2e-5)):
        raise ValueError('Unexpected source coordinates; do not assume grid alignment')


def read_layer(ds, name, maximum):
    var = ds.variables[name]
    if (var.dimensions != ('latitude', 'longitude') or var.shape != (2160, 4322)
            or getattr(var, 'units', None) != '%w'
            or getattr(var, '_FillValue', None) != -9999):
        raise ValueError(f'Unexpected metadata for {name}')
    # The pinned files have two out-of-domain longitude centres.
    a = np.ma.asarray(var[:, 1:-1], dtype=np.float32).filled(np.nan)
    finite = np.isfinite(a)
    if np.isinf(a).any() or np.any(finite & ((a < 0) | (a > maximum))):
        raise ValueError(f'{name}: unexpected range for pinned source encoding')
    if not finite.any():
        raise ValueError(f'{name}: no valid values')
    return a


def texture_mask(clay, silt):
    return (np.isfinite(clay) & np.isfinite(silt) &
            (clay >= 0) & (silt >= 0) & (clay + silt <= 100.0001))


def derive_texture(clay, silt, key):
    valid = texture_mask(clay, silt)
    if key == 'soil-clay':
        values = clay
    elif key == 'soil-silt':
        values = silt
    elif key == 'soil-sand':
        values = np.maximum(0, 100 - clay - silt)
    else:
        raise ValueError(key)
    return np.where(valid, values, np.nan).astype('<f4')


def mineral_contribution(clay, silt, fractions):
    """Texture in percent; mineral proportions in 0..1. No assumed sand mineralogy."""
    valid = texture_mask(clay, silt)
    result = np.zeros(clay.shape, dtype=np.float32)
    for size, fraction in fractions.items():
        if size not in ('clay', 'silt'):
            raise ValueError(size)
        valid &= np.isfinite(fraction) & (fraction >= 0) & (fraction <= 1)
        result += (clay if size == 'clay' else silt) * fraction
    return np.where(valid, result, np.nan).astype('<f4')


def pigment_index(hematite, goethite, key):
    """Experimental clay-only pigment index, 0..100; not a colour measurement."""
    valid = (np.isfinite(hematite) & np.isfinite(goethite) &
             (hematite >= 0) & (hematite <= 1) & (goethite >= 0) & (goethite <= 1))
    red = 2 * hematite
    denominator = red + goethite + 0.01
    if key == 'red-soil':
        numerator = red
    elif key == 'yellow-soil':
        numerator = goethite
    else:
        raise ValueError(key)
    return np.where(valid, 100 * numerator / np.where(valid, denominator, 1), np.nan).astype('<f4')


def aggregate(values, width=WIDTH, height=HEIGHT, bounds=BOUNDS):
    dst = np.full((height, width), np.nan, dtype='<f4')
    crs = CRS.from_epsg(4326)
    reproject(source=values, destination=dst, src_crs=crs, dst_crs=crs,
              src_transform=from_bounds(*BOUNDS, values.shape[1], values.shape[0]),
              dst_transform=from_bounds(*bounds, width, height),
              src_nodata=np.nan, dst_nodata=np.nan, resampling=Resampling.average,
              warp_mem_limit=64, num_threads=1)
    return dst


def prepare(root, keys):
    raw = root / 'raw' / 'soil-mineralogy'
    paths = {size: raw / filename for size, (filename, _) in FILES.items()}
    for size, path in paths.items():
        digest = hashlib.md5(path.read_bytes()).hexdigest()
        if digest != FILES[size][1]:
            raise ValueError(f'{path.name}: publisher MD5 mismatch')
    source = {'name': 'Gonçalves Ageitos et al. (2023), J2014-C2-SMA; adapted by GeoAtlas',
              'doi': DOI, 'url': 'https://doi.org/' + DOI,
              'license': 'CC-BY-4.0',
              'licenseUrl': 'https://creativecommons.org/licenses/by/4.0/',
              'files': {size: {'filename': path.name, 'sha256': sha256(path)}
                        for size, path in paths.items()},
              'resolution': '1/12 degree; two out-of-domain longitude columns removed',
              'sourceEncoding': 'Mineral mass proportions 0..1; HWSD texture percentages 0..100; source labels both %w'}
    with Dataset(paths['clay']) as c, Dataset(paths['silt']) as s:
        for ds in (c, s):
            validate_grid(ds)
        for name in ('longitude', 'latitude'):
            if not np.array_equal(c.variables[name][:], s.variables[name][:]):
                raise ValueError('Clay and silt coordinates differ')
        clay = read_layer(c, 'CLAY', 100)
        silt = read_layer(s, 'SILT', 100)
        bad = np.isfinite(clay) & np.isfinite(silt) & ~texture_mask(clay, silt)
        print(f'Paired texture cells: {texture_mask(clay,silt).sum():,}; invalid texture sums: {bad.sum():,}')
        for key in dict.fromkeys(keys):
            unit = '%'
            if key in PIGMENTS:
                h = read_layer(c, 'HEMATITE', 1)
                g = read_layer(c, 'GOETHITE', 1)
                native = pigment_index(h, g, key)
                del h, g
                unit = 'index'
                method = 'Experimental clay-only pigment index: 100 times ' + ('2H' if key == 'red-soil' else 'G') + ' / (2H + G + 0.01), H/G native mineral mass proportions; computed before resampling'
                limitations = ('Heuristic red/yellow pigment compatibility proxy, not observed colour, probability or mineral mass percent. '
                               'Factor 2 and regularizer 0.01 are uncalibrated; no soil texture weighting, sand mineralogy, organic matter or moisture. '
                               'Low index is weak model evidence, not proof of colour absence.')
            elif key in MINERALS:
                fractions = {size: read_layer(c if size == 'clay' else s, key.upper(), 1)
                             for size in MINERALS[key]}
                native = mineral_contribution(clay, silt, fractions)
                method = 'Sum of texture percentage times mineral mass proportion for represented size fractions, before resampling'
                limitations = ('Modelled ' + key + ' contribution from ' + ' and '.join(MINERALS[key]) +
                               ' size fractions, expressed as percent of soil mass; sand mineralogy and other unrepresented fractions unknown. '
                               'Not measured total mineral content, soil colour, or a calibrated colour predictor.')
                del fractions
            else:
                native = derive_texture(clay, silt, key)
                method = 'HWSD paired clay/silt percentages; sand derived as 100 minus clay minus silt'
                limitations = 'Modelled soil texture; invalid or missing paired source values excluded.'
            data = aggregate(native)
            del native
            if not np.isfinite(data).any():
                raise ValueError(key + ': no valid output cells')
            out = root / 'processed' / key
            out.mkdir(parents=True, exist_ok=True)
            m = write_raster(out, key + '.f32', data, 'j2014-c2-' + key + '-v1', unit,
                             source, method + '; GDAL overlap-weighted mean of valid angular cells',
                             limitations + ' Dominant soil-unit atlas; missing data remain NaN. No normalization of mineral sums.')
            tmp = out / 'manifest.json.part'
            tmp.write_text(json.dumps(m, indent=2) + '\n', encoding='utf-8')
            tmp.replace(out / 'manifest.json')
            valid = data[np.isfinite(data)]
            print(f'{key}: {valid.size:,} cells; min {valid.min():.4f}, max {valid.max():.4f}, p95 {np.percentile(valid,95):.4f} {unit}', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(os.environ.get('GEOATLAS_DATA_DIR', 'data')))
    parser.add_argument('--layers', nargs='+', choices=LAYERS, default=list(LAYERS))
    args = parser.parse_args()
    prepare(args.data_dir, args.layers)


if __name__ == '__main__':
    main()
