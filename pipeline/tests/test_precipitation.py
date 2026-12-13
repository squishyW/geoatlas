import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds

from precipitation import aggregate_precipitation


class PrecipitationTests(unittest.TestCase):
    def test_scale_and_nodata_weighted_average(self):
        bounds = (-2, -2, 2, 2)
        raw = np.array([[1000, 3000, 65535, 65535],
                        [5000, 65535, 65535, 65535],
                        [0, 0, 10000, 20000],
                        [0, 0, 30000, 40000]], dtype='uint16')
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=4, height=4, count=1,
                          dtype='uint16', nodata=65535, crs='EPSG:4326',
                          transform=from_bounds(*bounds, 4, 4)) as src:
                src.write(raw, 1)
                src.scales = (0.1,)
                src.offsets = (0.0,)
                data = aggregate_precipitation(src, 2, 2, bounds)
        np.testing.assert_allclose(data, [[300, np.nan], [0, 2500]], equal_nan=True)
        self.assertEqual(data.dtype.str, '<f4')

    def test_reject_unexpected_encoding(self):
        bounds = (-1, -1, 1, 1)
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=2, height=2, count=1, dtype='uint16',
                          nodata=65535, crs='EPSG:4326', transform=from_bounds(*bounds, 2, 2)) as src:
                with self.assertRaisesRegex(ValueError, 'scale/offset'):
                    aggregate_precipitation(src, 1, 1, bounds)
                src.scales = (0.1,)
                src.offsets = (10,)
                with self.assertRaisesRegex(ValueError, 'scale/offset'):
                    aggregate_precipitation(src, 1, 1, bounds)

    def test_no_numeric_nodata_preserves_zero_and_uint16_maximum(self):
        bounds = (-2, -2, 2, 2)
        raw = np.array([[0, 0, 65535, 65535],
                        [0, 0, 65535, 65535],
                        [1000, 1000, 2000, 2000],
                        [1000, 1000, 2000, 2000]], dtype='uint16')
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=4, height=4, count=1,
                          dtype='uint16', crs='EPSG:4326',
                          transform=from_bounds(*bounds, 4, 4)) as src:
                src.write(raw, 1)
                src.scales = (0.1,)
                self.assertIsNone(src.nodata)
                data = aggregate_precipitation(src, 2, 2, bounds)
        np.testing.assert_allclose(data, [[0, 6553.5], [100, 200]])

    def test_internal_mask_without_numeric_nodata(self):
        bounds = (-2, -2, 2, 2)
        raw = np.array([[1000, 65535, 65535, 65535],
                        [1000, 1000, 65535, 65535],
                        [0, 0, 65535, 65535],
                        [0, 0, 65535, 65535]], dtype='uint16')
        mask = np.array([[255, 0, 0, 0], [255, 255, 0, 0],
                         [255, 255, 255, 255], [255, 255, 255, 255]], dtype='uint8')
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=4, height=4, count=1,
                          dtype='uint16', crs='EPSG:4326',
                          transform=from_bounds(*bounds, 4, 4)) as src:
                src.write(raw, 1)
                src.write_mask(mask)
                src.scales = (0.1,)
                self.assertIsNone(src.nodata)
                data = aggregate_precipitation(src, 2, 2, bounds)
        np.testing.assert_allclose(data, [[100, np.nan], [0, 6553.5]], equal_nan=True)


if __name__ == '__main__':
    unittest.main()
