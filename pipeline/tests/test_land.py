import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds

from elevation import BOUNDS
from land import summarize, aggregate_land


class LandTests(unittest.TestCase):
    def test_coastal_mean_excludes_ocean_and_retains_negative_land(self):
        values = np.array([[-10, -900], [30, -700]], dtype=float)
        mask = np.array([[1, 0], [1, 0]], dtype='uint8')
        mean, fraction = summarize(values, mask, 1, 1)
        self.assertEqual(mean[0, 0], 10)
        self.assertEqual(fraction[0, 0], 0.5)
        self.assertEqual(mean.dtype.str, '<f4')

    def test_outside_domain_and_missing_land_are_distinct(self):
        values = np.array([[np.nan, -900], [np.nan, -700]])
        mask = np.array([[1, 0], [1, 0]], dtype='uint8')
        mean, fraction = summarize(values, mask, 2, 1)
        self.assertTrue(np.isnan(mean).all())
        np.testing.assert_array_equal(fraction, [[1, 0]])

    def test_polygon_rasterization_and_row_alignment(self):
        polygon = {'type': 'Polygon', 'coordinates': [[
            [-180, -90], [0, -90], [0, 90], [-180, 90], [-180, -90]]]}
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=4, height=4, count=1,
                          dtype='float32', crs='EPSG:4326',
                          transform=from_bounds(*BOUNDS, 4, 4)) as src:
                src.write(np.arange(16, dtype='float32').reshape(4, 4), 1)
                mean, fraction = aggregate_land(src, [polygon], width=2, height=2, batch_rows=1)
        np.testing.assert_array_equal(fraction, [[1, 0], [1, 0]])
        np.testing.assert_allclose(mean, [[2.5, np.nan], [10.5, np.nan]], equal_nan=True)

    def test_invalid_dimensions(self):
        with self.assertRaises(ValueError):
            summarize(np.zeros((4, 4)), np.ones((4, 4)), 3, 2)


if __name__ == '__main__':
    unittest.main()
