import unittest
import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds
from seasonal_rainfall import rainfall_preference, aggregate_pair

class SeasonalRainfallTests(unittest.TestCase):
    def test_signed_ratio_zeros_missing_and_magnitude(self):
        warm=np.array([0,10,40,30,0,10,np.nan,-1],dtype='f4')
        cold=np.array([20,30,10,30,0,np.nan,10,2],dtype='f4')
        np.testing.assert_allclose(rainfall_preference(warm,cold),
            [1,.5,-.6,0,np.nan,np.nan,np.nan,np.nan],atol=1e-6,equal_nan=True)
        with self.assertRaisesRegex(ValueError,'Mismatched'):
            rainfall_preference(warm,cold[:2])

    def test_ratio_of_aggregated_means_and_scale(self):
        bounds=(-2,-2,2,2)
        with MemoryFile() as wm, MemoryFile() as cm:
            with wm.open(driver='GTiff',width=2,height=2,count=1,dtype='uint16',
                crs='EPSG:4326',transform=from_bounds(*bounds,2,2),nodata=65535) as w, \
                 cm.open(driver='GTiff',width=2,height=2,count=1,dtype='uint16',
                crs='EPSG:4326',transform=from_bounds(*bounds,2,2),nodata=65535) as c:
                w.scales=c.scales=(.1,)
                w.write(np.array([[0,100],[300,65535]],dtype='uint16'),1)
                c.write(np.array([[100,300],[100,65535]],dtype='uint16'),1)
                np.testing.assert_allclose(aggregate_pair(w,c,2,2,bounds),
                    [[1,.5],[-.5,np.nan]],atol=1e-6,equal_nan=True)
                self.assertAlmostEqual(float(aggregate_pair(w,c,1,1,bounds)[0,0]),1/9,places=6)
