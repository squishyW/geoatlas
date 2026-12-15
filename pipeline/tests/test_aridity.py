import unittest
import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds
from aridity import aggregate_aridity

class AridityTests(unittest.TestCase):
    def test_integer_decode_once_zero_and_nodata(self):
        for scale in (1,0.0001):
            with MemoryFile() as mem:
                with mem.open(driver='GTiff',width=2,height=2,count=1,dtype='int32',
                    crs='EPSG:4326',transform=from_bounds(-2,-2,2,2,2,2),nodata=-9999) as src:
                    src.write(np.array([[0,5000],[-9999,20000]],dtype='int32'),1)
                    src.scales=(scale,)
                    result=aggregate_aridity(src,width=2,height=2,bounds=(-2,-2,2,2))
                    np.testing.assert_allclose(result,[[0,.5],[np.nan,2]],atol=1e-6,equal_nan=True)
                    mean=aggregate_aridity(src,width=1,height=1,bounds=(-2,-2,2,2))
                    self.assertAlmostEqual(float(mean[0,0]),2.5/3,places=6)

    def test_unmarked_negative_rejected(self):
        with MemoryFile() as mem:
            with mem.open(driver='GTiff',width=2,height=2,count=1,dtype='int32',
                crs='EPSG:4326',transform=from_bounds(-2,-2,2,2,2,2),nodata=-9999) as src:
                src.write(np.array([[0,-1],[5000,20000]],dtype='int32'),1)
                with self.assertRaisesRegex(ValueError,'negative'):
                    aggregate_aridity(src,width=1,height=1,bounds=(-2,-2,2,2))
