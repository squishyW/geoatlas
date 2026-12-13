"""Build country-centre domain and an explicitly synthetic imagery fixture."""
import argparse
import json
import os
from pathlib import Path
import shutil
from urllib.request import urlopen

import numpy as np
from rasterio.features import rasterize
from rasterio.transform import from_bounds

from elevation import BOUNDS, WIDTH, HEIGHT, sha256

COUNTRIES_URL = ('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/'
                 'v5.1.2/geojson/ne_10m_admin_0_countries.geojson')


def download(path):
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.part')
    try:
        with urlopen(COUNTRIES_URL, timeout=120) as response, tmp.open('wb') as out:
            shutil.copyfileobj(response, out)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def country_grid(collection, width=WIDTH, height=HEIGHT, bounds=BOUNDS):
    if collection.get('type') != 'FeatureCollection':
        raise ValueError('Expected country GeoJSON FeatureCollection')
    grouped = {}
    for f in collection['features']:
        p = f['properties']
        code = p['ADM0_A3']
        name = p.get('ADMIN') or p.get('NAME')
        g = f['geometry']
        if not isinstance(code, str) or not code or not isinstance(name, str) or not name:
            raise ValueError('Missing country code or name')
        if g['type'] not in ('Polygon', 'MultiPolygon'):
            raise ValueError('Expected polygon geometry')
        entry = grouped.setdefault(code, (name, []))
        if entry[0] != name:
            raise ValueError('Conflicting country names for ' + code)
        entry[1].append(g)
    if not grouped or len(grouped) > 65535:
        raise ValueError('Invalid country catalogue size')
    entries = []
    shapes = []
    for i, (code, (name, geometries)) in enumerate(sorted(grouped.items()), 1):
        entries.append({'value': i, 'code': code, 'name': name})
        shapes.extend((g, i) for g in geometries)
    result = rasterize(shapes, out_shape=(height, width),
                       transform=from_bounds(*bounds, width, height), fill=0,
                       dtype='uint16', all_touched=False, skip_invalid=False)
    return result.astype('<u2', copy=False), entries


def synthetic_coverage(width=WIDTH, height=HEIGHT):
    # Abstract test pattern. No relationship to any imagery provider.
    row, col = np.ogrid[:height, :width]
    return np.where((row // 40 + col // 40) % 3 == 0, 1,
                    np.where((row // 40 + col // 40) % 3 == 1, 0, 255)).astype('uint8')


def write_domain(out, data, kind, source, limitations, **extra):
    out.mkdir(parents=True, exist_ok=True)
    name = 'countries.u16' if kind == 'countries' else 'coverage.u8'
    path = out / name
    tmp = path.with_suffix('.part')
    data.tofile(tmp)
    tmp.replace(path)
    manifest = {'schema': 'geoatlas-domain-v1', 'kind': kind,
        'grid': {'id': 'global-wgs84-3600x1800', 'crs': 'EPSG:4326',
                 'west': -180, 'east': 180, 'south': -90, 'north': 90,
                 'width': WIDTH, 'height': HEIGHT},
        'layout': 'north-to-south, west-to-east, row-major',
        'dtype': 'uint16' if kind == 'countries' else 'uint8',
        'byteOrder': 'little', 'file': name, 'bytes': path.stat().st_size,
        'sha256': sha256(path), 'source': source, 'limitations': limitations, **extra}
    tmp = out / 'manifest.json.part'
    tmp.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    tmp.replace(out / 'manifest.json')
    print(f'Wrote {out}: {manifest["bytes"]:,} bytes')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(os.environ.get('GEOATLAS_DATA_DIR', 'data')))
    parser.add_argument('--source', type=Path, help='Original Natural Earth admin-0 GeoJSON')
    parser.add_argument('--synthetic', action='store_true', help='Also generate a fictional coverage test fixture')
    args = parser.parse_args()
    path = args.source or args.data_dir / 'raw' / 'countries' / 'ne_10m_admin_0_countries.geojson'
    if args.source is None:
        download(path)
    data, entries = country_grid(json.loads(path.read_text(encoding='utf-8')))
    write_domain(args.data_dir / 'processed' / 'countries', data, 'countries',
        {'name': 'Natural Earth admin-0 countries v5.1.2', 'url': COUNTRIES_URL,
         'sha256': sha256(path), 'license': 'Public domain'},
        'Cell-centre assignment, generalized de facto boundaries; small territories and border cells may be missed. Zero means no country assigned, not confirmed ocean.',
        countries=entries)
    if args.synthetic:
        write_domain(args.data_dir / 'processed' / 'coverage-test', synthetic_coverage(), 'imagery',
            {'name': 'SYNTHETIC TEST ONLY', 'license': 'CC0-1.0'},
            'Artificial checker pattern. Does not represent real Street View or any imagery availability.',
            provider='synthetic', synthetic=True, snapshot='test-v1')


if __name__ == '__main__':
    main()
