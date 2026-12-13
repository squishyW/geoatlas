import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds

from elevation import BOUNDS
from land import summarize_terrain, aggregate_land


class TerrainTests(unittest.TestCase):
    def test_constant_offset_invariance(self):
        values = np.array([[0, 10], [20, 30]], dtype=float)
        mask = np.ones_like(values)
        std, relief = summarize_terrain(values, mask, 1, 1)
        high_std, high_relief = summarize_terrain(values + 4000, mask, 1, 1)
        np.testing.assert_array_equal(std, high_std)
        np.testing.assert_array_equal(relief, high_relief)
        self.assertAlmostEqual(float(std[0, 0]), np.std(values), places=5)
        self.assertEqual(relief[0, 0], 30)

    def test_flat_high_plateau(self):
        std, relief = summarize_terrain(np.full((6, 6), 4000.), np.ones((6, 6)), 1, 1)
        self.assertEqual(std[0, 0], 0)
        self.assertEqual(relief[0, 0], 0)

    def test_exclude_ocean_and_missing_values(self):
        v = np.array([[10, 20, -900], [30, 40, -800], [np.nan, 50, -700]])
        mask = np.array([[1, 1, 0], [1, 1, 0], [1, 1, 0]])
        std, relief = summarize_terrain(v, mask, 1, 1)
        self.assertAlmostEqual(float(std[0, 0]), np.std([10, 20, 30, 40, 50]), places=5)
        self.assertEqual(relief[0, 0], 40)

    def test_insufficient_samples_are_unknown(self):
        v = np.arange(36, dtype=float).reshape(6, 6)
        for mask, data in [(np.zeros_like(v), v), (np.ones_like(v), np.where(v < 4, v, np.nan)),
                           (v < 3, v)]:
            std, relief = summarize_terrain(data, mask, 1, 1)
            self.assertTrue(np.isnan(std[0, 0]))
            self.assertTrue(np.isnan(relief[0, 0]))

    def test_aggregation_alignment(self):
        polygon = {'type': 'Polygon', 'coordinates': [[
            [-180, -90], [0, -90], [0, 90], [-180, 90], [-180, -90]]]}
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=4, height=4, count=1,
                          dtype='float32', crs='EPSG:4326',
                          transform=from_bounds(*BOUNDS, 4, 4)) as src:
                src.write(np.arange(16, dtype='float32').reshape(4, 4), 1)
                mean, fraction, std, relief = aggregate_land(
                    src, [polygon], width=2, height=2, batch_rows=1, include_terrain=True)
        np.testing.assert_array_equal(fraction, [[1, 0], [1, 0]])
        np.testing.assert_allclose(mean, [[2.5, np.nan], [10.5, np.nan]], equal_nan=True)
        np.testing.assert_allclose(std, [[np.std([0,1,4,5]), np.nan], [np.std([8,9,12,13]), np.nan]], equal_nan=True)
        np.testing.assert_allclose(relief, [[5, np.nan], [5, np.nan]], equal_nan=True)


if __name__ == '__main__':
    unittest.main()
