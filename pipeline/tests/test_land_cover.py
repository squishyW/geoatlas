import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds
from land_cover import aggregate_cover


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
