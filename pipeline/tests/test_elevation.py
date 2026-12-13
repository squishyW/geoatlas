import unittest
import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds
from elevation import aggregate, BOUNDS


class AggregationTests(unittest.TestCase):
    def run_grid(self, values, width=2, height=2, **overrides):
        profile = dict(driver='GTiff', width=4, height=4, count=1, dtype='float32',
                       crs='EPSG:4326', transform=from_bounds(*BOUNDS, 4, 4), nodata=-9999)
        profile.update(overrides)
        with MemoryFile() as mem:
            with mem.open(**profile) as src:
                src.write(np.array(values, dtype='float32'), 1)
                return aggregate(src, width, height, batch_rows=1)

    def test_alignment_and_order(self):
        result = self.run_grid(np.arange(16).reshape(4, 4))
        np.testing.assert_array_equal(result, [[2.5, 4.5], [10.5, 12.5]])
        self.assertEqual(result.dtype.str, '<f4')
        self.assertEqual(result.tobytes()[:4], b'\x00\x00\x20\x40')

    def test_missing_and_negative_values(self):
        result = self.run_grid([[-9999, -9999, -5, -9999], [-9999, -9999, 3, 2],
                                [1, 2, 3, 4], [5, 6, 7, 8]])
        self.assertTrue(np.isnan(result[0, 0]))
        self.assertEqual(result[0, 1], 0)

    def test_invalid_alignment(self):
        with self.assertRaises(ValueError):
            self.run_grid(np.zeros((4, 4)), transform=from_bounds(-179, -90, 180, 90, 4, 4))

    def test_invalid_ratio(self):
        with self.assertRaises(ValueError):
            self.run_grid(np.zeros((4, 4)), width=3)

    def test_invalid_crs(self):
        with self.assertRaises(ValueError):
            self.run_grid(np.zeros((4, 4)), crs='EPSG:3857')


if __name__ == '__main__':
    unittest.main()
