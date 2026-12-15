import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds
import rasterio
from rasterio.warp import reproject, Resampling
from land_cover import aggregate_cover, filename, LAYERS


class CoverTests(unittest.TestCase):
    def test_mean_zero_missing_and_explicit_nodata(self):
        bounds = (-2, -2, 2, 2)
        raw = np.array([[0, 100, 255, 255],
                        [50, 255, 255, 255],
                        [0, 0, 100, 100],
                        [0, 0, 100, 100]], dtype='uint8')
        for nodata in (None, 255):
            with MemoryFile() as mem:
                with mem.open(driver='GTiff', width=4, height=4, count=1,
                              dtype='uint8', crs='EPSG:4326', nodata=nodata,
                              transform=from_bounds(*bounds, 4, 4)) as src:
                    src.write(raw, 1)
                    data = aggregate_cover(src, 2, 2, bounds)
            np.testing.assert_allclose(data, [[50, np.nan], [0, 100]], equal_nan=True)
            self.assertEqual(data.dtype.str, '<f4')

    def test_invalid_encoding_is_rejected(self):
        bounds = (-1,-1,1,1)
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=2,height=2,count=1,dtype='uint8',
                          crs='EPSG:4326',transform=from_bounds(*bounds,2,2)) as src:
                src.write(np.full((2,2),150,dtype='uint8'),1)
                with self.assertRaisesRegex(ValueError,'outside 0'):
                    aggregate_cover(src,1,1,bounds)
                src.scales=(0.1,)
                with self.assertRaisesRegex(ValueError,'scale'):
                    aggregate_cover(src,1,1,bounds)

    def test_tiled_matches_original_fractional_alignment_and_partial_extent(self):
        bounds = (-2, -2, 2, 2)
        raw = np.random.default_rng(42).integers(0, 101, (11, 17), dtype='uint8')
        raw[2:4, 3:5] = 255
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=17, height=11, count=1,
                          dtype='uint8', nodata=255, crs='EPSG:4326',
                          transform=from_bounds(-1.7,-0.9,1.7,1.3,17,11)) as src:
                src.write(raw, 1)
                expected = np.full((7, 9), np.nan, dtype='<f4')
                reproject(source=rasterio.band(src,1), destination=expected,
                          src_nodata=255, dst_nodata=np.nan, dst_crs=src.crs,
                          dst_transform=from_bounds(*bounds,9,7),
                          resampling=Resampling.average)
                for size in (1, 2, 3, 32):
                    with self.subTest(tile_size=size):
                        actual = aggregate_cover(src,9,7,bounds,tile_size=size)
                        np.testing.assert_allclose(actual,expected,atol=1e-4,equal_nan=True)

    def test_new_pinned_cover_layers(self):
        self.assertIn('2019-nrt_Shrub-CoverFraction', filename('shrub-cover'))
        self.assertIn('2019-nrt_BuiltUp-CoverFraction', filename('built-up-cover'))
        self.assertEqual(LAYERS['shrub-cover'][1], '5da6afc41700b9b4e7e9d130e5a8a6a4')
        self.assertEqual(LAYERS['built-up-cover'][1], 'ea75607eebe5ce1ea2171e6bcac1c8c5')
