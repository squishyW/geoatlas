import unittest
import numpy as np
from plant_proximity import distance_to_presence
from coast_distance import RADIUS_KM

class ProximityTests(unittest.TestCase):
    def test_antimeridian_and_mask(self):
        p = np.full((3, 36), np.nan)
        p[1, 0] = 1
        land = np.ones(p.shape)
        land[0, 0] = 0
        result = distance_to_presence(p, land)
        self.assertEqual(result[1, 0], 0)
        self.assertAlmostEqual(result[1, 35], RADIUS_KM * np.pi/18, places=3)
        self.assertAlmostEqual(result[1, 1], result[1, 35], places=3)
        self.assertTrue(np.isnan(result[0, 0]))
        self.assertGreater(result[1, 18], result[1, 1])

    def test_no_presence_or_invalid_values(self):
        p = np.full((2, 4), np.nan)
        with self.assertRaisesRegex(ValueError, 'No qualifying'):
            distance_to_presence(p, np.ones_like(p))
        p[0, 0] = 0
        with self.assertRaisesRegex(ValueError, 'presence-only'):
            distance_to_presence(p, np.ones_like(p))
