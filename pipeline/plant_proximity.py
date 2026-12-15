"""Great-circle distance to GBIF occupied overview cells, not a species range model."""
import argparse
import json
import os
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

from elevation import WIDTH, HEIGHT, sha256
from land import write_raster
from coast_distance import xyz, RADIUS_KM

TAXA = ('palms', 'eucalyptus', 'birch', 'olive', 'cactus')
GRID = {'id': 'global-wgs84-3600x1800', 'crs': 'EPSG:4326',
        'west': -180, 'east': 180, 'south': -90, 'north': 90,
        'width': WIDTH, 'height': HEIGHT}


def read_raster(folder, manifest, identifier, unit):
    name = manifest.get('file')
    if (manifest.get('id') != identifier or manifest.get('unit') != unit
            or manifest.get('grid') != GRID or manifest.get('dtype') != 'float32'
            or manifest.get('byteOrder') != 'little' or manifest.get('nodata') != 'NaN'
            or manifest.get('layout') != 'north-to-south, west-to-east, row-major'
            or manifest.get('bytes') != WIDTH * HEIGHT * 4
            or not isinstance(name, str) or Path(name).name != name):
        raise ValueError(f'Unexpected raster metadata: {identifier}')
    path = folder / name
    if path.stat().st_size != manifest['bytes'] or sha256(path) != manifest['sha256']:
        raise ValueError(f'Invalid raster payload: {identifier}')
    a = np.fromfile(path, dtype='<f4').reshape(HEIGHT, WIDTH)
    if np.isinf(a).any() or np.isfinite(a).sum() != manifest['validCells']:
        raise ValueError(f'Invalid raster values: {identifier}')
    return a


def cell_xyz(row, col, height, width):
    return xyz(-180 + (col + .5) * 360 / width,
               90 - (row + .5) * 180 / height)


def distance_to_presence(presence, land):
    if presence.ndim != 2 or presence.shape != land.shape:
        raise ValueError('Expected aligned presence and land grids')
    if np.any(~np.isnan(presence) & (presence != 1)):
        raise ValueError('Expected presence-only 1 or NaN')
    if not np.isfinite(land).all() or np.any((land < 0) | (land > 1)):
        raise ValueError('Invalid land fractions')
    h, w = presence.shape
    rows, cols = np.nonzero(presence == 1)
    if not len(rows):
        raise ValueError('No qualifying occurrence cells')
    tree = cKDTree(cell_xyz(rows, cols, h, w))
    result = np.full((h, w), np.nan, dtype='<f4')
    for start in range(0, h, 32):
        row, col = np.nonzero(land[start:start+32] > 0)
        if not len(row):
            continue
        row += start
        chord, _ = tree.query(cell_xyz(row, col, h, w), workers=2)
        result[row, col] = 2 * RADIUS_KM * np.arcsin(np.clip(chord / 2, 0, 1))
    return result


def prepare(root, taxa, extended=False):
    processed = root / 'processed'
    base = next((processed / k for k in ('terrain', 'land')
                 if (processed / k / 'manifest.json').exists()), None)
    if base is None:
        raise ValueError('Prepare land or terrain first')
    mask = json.loads((base / 'manifest.json').read_text(encoding='utf-8'))['landFraction']
    land = read_raster(base, mask, 'natural-earth-land-fraction', '1')
    for key in dict.fromkeys(taxa):
        suffix = '-extended' if extended else ''
        folder = processed / (key + suffix)
        manifest = json.loads((folder / 'manifest.json').read_text(encoding='utf-8'))
        presence = read_raster(folder, manifest, 'gbif-presence-' + key + suffix + '-v1', 'presence')
        source = dict(manifest['source'])
        source.update(name=source['name'] + '; nearest occupied-cell distance by GeoAtlas',
                      occurrenceRasterSHA256=manifest['sha256'], landMaskSHA256=mask['sha256'])
        print(f'{key}: indexing {manifest["validCells"]:,} occupied cells', flush=True)
        result = distance_to_presence(presence, land)
        out = processed / (key + '-proximity' + suffix)
        out.mkdir(parents=True, exist_ok=True)
        m = write_raster(out, key + '-proximity' + suffix + '.f32', result,
                         'gbif-proximity-' + key + suffix + '-v1', 'km', source,
                         'Nearest occupied 0.1-degree cell centre on unit sphere; great-circle kilometres; land-only output',
                         'Distance to qualifying recorded occurrences, not actual plant distance, abundance, habitat suitability, or probability. '
                         'Sampling bias, historical and cultivated records, coordinate uncertainty and grid approximation apply. '
                         'Long distance is weak recording proximity, not evidence of species absence. Straight-line distance may cross water.' +
                         (' Extended coverage includes records with unknown positional uncertainty.' if extended else ''))
        tmp = out / 'manifest.json.part'
        tmp.write_text(json.dumps(m, indent=2) + '\n', encoding='utf-8')
        tmp.replace(out / 'manifest.json')
        print(f'{key}: {m["validCells"]:,} land cells; maximum {np.nanmax(result):.1f} km', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(os.environ.get('GEOATLAS_DATA_DIR', 'data')))
    parser.add_argument('--taxa', nargs='+', choices=TAXA, default=list(TAXA))
    parser.add_argument('--extended', action='store_true', help='Use separate extended occurrence rasters')
    args = parser.parse_args()
    prepare(args.data_dir, args.taxa, args.extended)


if __name__ == '__main__':
    main()
