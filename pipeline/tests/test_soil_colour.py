import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.enums import ColorInterp
from rasterio.transform import from_bounds
from soil_colour import aggregate_rgb


class SoilColourTests(unittest.TestCase):
    def test_linear_rgb_mean_valid_black_and_missing(self):
        bounds=(-2,-2,2,2)
        rgb=np.zeros((4,4,4),dtype='uint8')
        rgb[3]=255
        rgb[:3,0,0]=255
        rgb[:3,0,1]=255
        rgb[:3,:2,2:]=[0] # valid black
        rgb[3,2:,:2]=0 # missing
        rgb[0,2:,2:]=171
        rgb[1,2:,2:]=80
        rgb[2,2:,2:]=52
        with MemoryFile() as mem:
            with mem.open(driver='GTiff',width=4,height=4,count=4,dtype='uint8',
                          crs='EPSG:4326',transform=from_bounds(*bounds,4,4)) as src:
                src.colorinterp=(ColorInterp.red,ColorInterp.green,ColorInterp.blue,ColorInterp.alpha)
                src.write(rgb)
                result=aggregate_rgb(src,2,2,bounds,tile_size=1)
                ref=aggregate_rgb(src,2,2,bounds,tile_size=2)
        np.testing.assert_array_equal(result,ref)
        np.testing.assert_allclose(result,[[0xbcbcbc,0],[np.nan,0xab5034]],equal_nan=True)

    def test_unmasked_rgb_is_rejected(self):
        with MemoryFile() as mem:
            with mem.open(driver='GTiff',width=2,height=2,count=3,dtype='uint8',
                          crs='EPSG:4326',transform=from_bounds(-1,-1,1,1,2,2)) as src:
                src.colorinterp=(ColorInterp.red,ColorInterp.green,ColorInterp.blue)
                with self.assertRaisesRegex(ValueError,'missing-data mask'):
                    aggregate_rgb(src,1,1,(-1,-1,1,1))
