"""Loopback-only, on-demand native scientific raster tiles for development."""
import argparse
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
from threading import BoundedSemaphore
from urllib.parse import urlsplit

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.features import rasterize, bounds as geometry_bounds
from rasterio.windows import Window, bounds as window_bounds

from elevation import FILENAME as ELEVATION_FILE, is_supported_crs
from precipitation import FILENAME as PRECIPITATION_FILE, DATASET_ID as PRECIPITATION_ID
from temperature import FILENAME as TEMPERATURE_FILE, DATASET_ID as TEMPERATURE_ID, effective_nodata
from land import read_land

SIZE = 256
MIN_ZOOM = 6
PREFIX = '/geoatlas-detail'
RAW_ID = 'etopo-2022-v1-60s-surface-mean'
LAND_ID = 'etopo-2022-v1-60s-land-mean'
SPECS = {
    RAW_ID: ('elevation', ELEVATION_FILE, 7, 'm', 60),
    LAND_ID: ('elevation', ELEVATION_FILE, 7, 'm', 60),
    PRECIPITATION_ID: ('climate', PRECIPITATION_FILE, 8, 'mm/year', 30),
    TEMPERATURE_ID: ('climate', TEMPERATURE_FILE, 8, '°C', 30),
}


def tile_coordinates(z, x, y):
    if not MIN_ZOOM <= z <= 8 or not 0 <= x < 2**z or not 0 <= y < 2**z:
        raise ValueError('Invalid detail tile coordinates')
    offsets = (np.arange(SIZE) + 0.5) / SIZE
    lon = (x + offsets) / 2**z * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y + offsets) / 2**z))))
    return lon, lat


def sample_native(source, z, x, y, identifier, polygons=None):
    """Sample source pixel centres via inverse Mercator and a bounded read window.
    Return physical float32 values, little endian, NaN where absent.
    """
    lon, lat = tile_coordinates(z, x, y)
    t = source.transform
    if t.b != 0 or t.d != 0 or t.a <= 0 or t.e >= 0:
        raise ValueError('Expected north-up geographic source')
    cols = np.floor((lon - t.c) / t.a).astype(int)
    rows = np.floor((lat - t.f) / t.e).astype(int)
    good_x = (cols >= 0) & (cols < source.width)
    good_y = (rows >= 0) & (rows < source.height)
    result = np.full((SIZE, SIZE), np.nan, dtype='<f4')
    if not good_x.any() or not good_y.any():
        return result
    cc, rr = cols[good_x], rows[good_y]
    c0, r0 = int(cc.min()), int(rr.min())
    window = Window(c0, r0, int(cc.max()) - c0 + 1, int(rr.max()) - r0 + 1)
    if window.width * window.height > 4_000_000:
        raise ValueError('Source window too large')
    raw = source.read(1, window=window, masked=True).astype('float32').filled(np.nan)
    if identifier == TEMPERATURE_ID and effective_nodata(source) == 0:
        raw[raw == 0] = np.nan
    if polygons is not None:
        west, south, east, north = window_bounds(window, t)
        shapes = [g for (w,s,e,n),g in polygons if w <= east and e >= west and s <= north and n >= south]
        if not shapes:
            return result
        mask = rasterize(shapes, out_shape=raw.shape, transform=source.window_transform(window),
                         fill=0, default_value=1, dtype='uint8', all_touched=False, skip_invalid=False)
        raw[mask == 0] = np.nan
    if identifier in (PRECIPITATION_ID, TEMPERATURE_ID):
        raw *= np.float32(source.scales[0])
        raw += np.float32(source.offsets[0])
        if identifier == TEMPERATURE_ID:
            raw[(raw < -100) | (raw > 70)] = np.nan
        else:
            raw[raw < 0] = np.nan
    raw[~np.isfinite(raw)] = np.nan
    result[np.ix_(good_y, good_x)] = raw[np.ix_(rr-r0, cc-c0)]
    return result


def check_source(src, identifier):
    if src.count != 1 or not is_supported_crs(src.crs):
        raise ValueError('Expected one-band WGS84 source')
    seconds = SPECS[identifier][4]
    if not np.allclose(src.res, [seconds/3600]*2, rtol=0, atol=1e-8):
        raise ValueError('Unexpected native resolution')
    if identifier in (PRECIPITATION_ID, TEMPERATURE_ID):
        offset = -273.15 if identifier == TEMPERATURE_ID else 0
        if src.crs != CRS.from_epsg(4326) or src.dtypes[0] != 'uint16' or not np.isclose(src.scales[0],0.1) or not np.isclose(src.offsets[0],offset,atol=1e-4):
            raise ValueError('Unexpected climate source encoding')


class TileService:
    def __init__(self, data_dir):
        self.paths = {}
        self.polygons = None
        self.slots = BoundedSemaphore(2)
        path = data_dir / 'raw' / 'land' / 'ne_10m_land.geojson'
        if path.is_file():
            self.polygons = [(geometry_bounds(g), g) for g in read_land(path)]
        for identifier, (folder, filename, maxzoom, unit, seconds) in SPECS.items():
            path = data_dir / 'raw' / folder / filename
            if not path.is_file() or (identifier == LAND_ID and self.polygons is None):
                continue
            try:
                with rasterio.open(path) as src:
                    check_source(src, identifier)
                self.paths[identifier] = path
            except (ValueError, rasterio.errors.RasterioError) as error:
                print(f'Skipping {identifier}: {error}', flush=True)

    def catalogue(self):
        return {'schema':'geoatlas-detail-v1', 'landMask': self.polygons is not None,
                'datasets': [{'id': identifier, 'minZoom': MIN_ZOOM, 'maxZoom': SPECS[identifier][2],
                              'unit': SPECS[identifier][3], 'arcSeconds': SPECS[identifier][4]}
                             for identifier in self.paths]}

    @lru_cache(maxsize=64)
    def tile(self, identifier, mask, z, x, y):
        if identifier not in self.paths or z > SPECS[identifier][2]:
            raise ValueError('Unavailable detail dataset or zoom')
        if mask == 'land' and self.polygons is None:
            raise ValueError('Native land mask unavailable')
        if identifier == LAND_ID and mask != 'land':
            raise ValueError('Land elevation requires a land mask')
        with self.slots, rasterio.open(self.paths[identifier]) as src:
            return sample_native(src, z, x, y, identifier,
                                 self.polygons if mask == 'land' else None).tobytes()


def handler_for(service):
    class Handler(BaseHTTPRequestHandler):
        def send_bytes(self, status, data, content_type):
            self.send_response(status)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.end_headers()
            try:
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def do_GET(self):
            path = urlsplit(self.path).path
            if path == PREFIX + '/catalogue':
                return self.send_bytes(200, json.dumps(service.catalogue()).encode(), 'application/json')
            match = re.fullmatch(PREFIX + r'/tiles/([a-z0-9.-]+)/(land|all)/(\d{1,2})/(\d{1,4})/(\d{1,4})\.f32', path)
            if not match:
                return self.send_bytes(404, b'Not found', 'text/plain')
            identifier, mask, z, x, y = match.groups()
            try:
                tile_coordinates(int(z), int(x), int(y))
                data = service.tile(identifier, mask, int(z), int(x), int(y))
            except ValueError as error:
                return self.send_bytes(400, str(error).encode(), 'text/plain')
            except (OSError, rasterio.errors.RasterioError) as error:
                print(f'Tile read failed: {error}', flush=True)
                return self.send_bytes(500, b'Tile read failed', 'text/plain')
            return self.send_bytes(200, data, 'application/octet-stream')

        def log_message(self, fmt, *args):
            pass
    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(os.environ.get('GEOATLAS_DATA_DIR', 'data')))
    args = parser.parse_args()
    service = TileService(args.data_dir)
    print(json.dumps(service.catalogue(), indent=2), flush=True)
    server = ThreadingHTTPServer(('127.0.0.1', 8765), handler_for(service))
    print('GeoAtlas detail service: http://127.0.0.1:8765 (Ctrl+C to stop)', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
