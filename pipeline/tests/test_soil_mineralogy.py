import unittest
import numpy as np
from soil_mineralogy import derive_texture, mineral_contribution, aggregate

class SoilMineralogyTests(unittest.TestCase):
    def test_units_and_combination(self):
        c = np.array([[30., 0., 30.]], dtype=np.float32)
        s = np.array([[25., 20., 25.]], dtype=np.float32)
        h = np.array([[.08, .08, np.nan]], dtype=np.float32)
        np.testing.assert_allclose(mineral_contribution(c,s,{'clay':h}),
                                   [[2.4,0,np.nan]], rtol=1e-6)
        g = np.array([[.04, .1, .1]], dtype=np.float32)
        np.testing.assert_allclose(mineral_contribution(c,s,{'clay':h,'silt':g}),
                                   [[3.4,2,np.nan]], rtol=1e-6)

    def test_texture_missing_and_invalid(self):
        c = np.array([[30., 60., np.nan, 0.]])
        s = np.array([[25., 60., 10., 0.]])
        np.testing.assert_allclose(derive_texture(c,s,'soil-sand'),[[45,np.nan,np.nan,100]])
        np.testing.assert_allclose(derive_texture(c,s,'soil-clay'),[[30,np.nan,np.nan,0]])

    def test_average_preserves_zero_and_missing(self):
        a = np.array([[0,2,np.nan,np.nan],[0,np.nan,np.nan,np.nan]], dtype=np.float32)
        result = aggregate(a, width=2, height=1)
        np.testing.assert_allclose(result, [[2/3,np.nan]], rtol=1e-6)

if __name__ == '__main__':
    unittest.main()
