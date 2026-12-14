import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds
from forest_types import aggregate_forest, TYPES, GROUPS


class ForestTypesTests(unittest.TestCase):
    def test_class_shares_and_unknown_not_absence(self):
        raw = np.array([[111, 121, 112, 122],
                        [30, 116, 113, 123],
                        [0, 255, 114, 124],
                        [200, 80, 115, 125]], dtype='uint8')
        bounds = (-2, -2, 2, 2)
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=4,height=4,count=1,dtype='uint8',
                          crs='EPSG:4326',nodata=255,transform=from_bounds(*bounds,4,4)) as src:
                src.write(raw,1)
                result=aggregate_forest(src,2,2,bounds,tile_size=1)
        self.assertEqual(set(result),set(TYPES)|set(GROUPS))
        np.testing.assert_allclose(result['evergreen-needleleaf'], [[200/3,0],[np.nan,0]],atol=1e-5)
        np.testing.assert_allclose(result['needleleaf-forest'], [[200/3,50],[np.nan,0]],atol=1e-5)
        np.testing.assert_allclose(result['broadleaf-forest'], [[0,50],[np.nan,50]])
        np.testing.assert_allclose(result['mixed-forest'], [[0,0],[np.nan,50]])

    def test_fractional_grid_and_partial_extent_independent_of_tile_size(self):
        raw=np.random.default_rng(42).choice([0,20,30,111,112,113,114,115,116,121,122,123,124,125,126,200,255],
                                             size=(19,27)).astype('uint8')
        bounds=(-2,-2,2,2)
        with MemoryFile() as mem:
            with mem.open(driver='GTiff',width=27,height=19,count=1,dtype='uint8',crs='EPSG:4326',nodata=255,
                          transform=from_bounds(-1.7,-1.2,1.8,1.3,27,19)) as src:
                src.write(raw,1)
                ref=aggregate_forest(src,9,7,bounds,tile_size=32)
                for side in (1,2,3,5):
                    actual=aggregate_forest(src,9,7,bounds,tile_size=side)
                    for key in ref:
                        np.testing.assert_array_equal(actual[key],ref[key])
                total=sum(ref[k] for k in TYPES)
                self.assertTrue(np.all(total[np.isfinite(total)]<=100.00001))

    def test_unknown_code_is_rejected(self):
        with MemoryFile() as mem:
            with mem.open(driver='GTiff',width=2,height=2,count=1,dtype='uint8',crs='EPSG:4326',
                          transform=from_bounds(-1,-1,1,1,2,2)) as src:
                src.write(np.full((2,2),42,dtype='uint8'),1)
                with self.assertRaisesRegex(ValueError,'Unexpected discrete classification'):
                    aggregate_forest(src,1,1,(-1,-1,1,1))
