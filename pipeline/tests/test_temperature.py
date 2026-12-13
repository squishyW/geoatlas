import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds

from temperature import aggregate_temperature


class TemperatureTests(unittest.TestCase):
    def test_scale_offset_zero_fallback_and_negative_temperature(self):
        bounds = (-2, -2, 2, 2)
        raw = np.array([[2600, 2800, 0, 0],
                        [2700, 0, 0, 0],
                        [3000, 3000, 2730, 2730],
                        [3000, 3000, 2730, 2730]], dtype='uint16')
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=4, height=4, count=1,
                          dtype='uint16', crs='EPSG:4326',
                          transform=from_bounds(*bounds, 4, 4)) as src:
                src.write(raw, 1)
                src.scales = (0.1,)
                src.offsets = (-273.15,)
                data = aggregate_temperature(src, 2, 2, bounds)
        np.testing.assert_allclose(data, [[-3.15, np.nan], [26.85, -0.15]],
                                   atol=0.0001, equal_nan=True)

    def test_explicit_nodata_and_offset_validation(self):
        bounds = (-1, -1, 1, 1)
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=2, height=2, count=1,
                          dtype='uint16', nodata=65535, crs='EPSG:4326',
                          transform=from_bounds(*bounds, 2, 2)) as src:
                src.write(np.array([[2800, 65535], [2800, 2800]], dtype='uint16'), 1)
                src.scales = (0.1,)
                with self.assertRaisesRegex(ValueError, 'scale/offset'):
                    aggregate_temperature(src, 1, 1, bounds)
                src.offsets = (-273.15,)
                data = aggregate_temperature(src, 1, 1, bounds)
        np.testing.assert_allclose(data, [[6.85]], atol=0.0001)


if __name__ == '__main__':
    unittest.main()
