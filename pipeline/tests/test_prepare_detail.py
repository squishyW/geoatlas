import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds

from prepare_detail import fixed_std, source_values, TEMPERATURE_ID, PRECIPITATION_ID


class PrepareDetailTests(unittest.TestCase):
    def test_constant_high_plateau_is_flat_and_unknown_is_not_flat(self):
        values=np.full((5,20),4000,dtype='float32')
        land=np.ones_like(values,dtype='uint8')
        result=fixed_std(values,land,2,1,[0],1/60)
        np.testing.assert_allclose(result,0)
        values[:,:]=np.nan
        self.assertTrue(np.isnan(fixed_std(values,land,2,1,[0],1/60)).all())

    def test_fixed_neighbourhood_wraps_longitude(self):
        values=np.full((5,20),100,dtype='float32')
        values[:,-1]=200
        land=np.ones_like(values,dtype='uint8')
        result=fixed_std(values,land,2,1,[0],1/60)
        self.assertAlmostEqual(float(result[0,0]),40)
        self.assertAlmostEqual(float(result[0,10]),0)
        land[:,0]=0
        self.assertTrue(np.isnan(fixed_std(values,land,2,1,[0],1/60)[0,0]))

    def test_climate_decoding_is_applied_once(self):
        with MemoryFile() as mem:
            with mem.open(driver='GTiff',width=2,height=2,count=1,dtype='uint16',
                          crs='EPSG:4326',transform=from_bounds(0,0,2,2,2,2)) as src:
                from rasterio.windows import Window
                src.write(np.array([[0,2800],[2700,3000]],dtype='uint16'),1)
                src.scales=(0.1,)
                src.offsets=(-273.15,)
                temp=source_values(src,Window(0,0,2,2),TEMPERATURE_ID)
                np.testing.assert_allclose(temp,[[np.nan,6.85],[-3.15,26.85]],atol=0.0001)
                src.offsets=(0,)
                rain=source_values(src,Window(0,0,2,2),PRECIPITATION_ID)
                np.testing.assert_allclose(rain,[[0,280],[270,300]])
