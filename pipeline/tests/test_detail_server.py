import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds
from rasterio.features import bounds

from detail_server import sample_native, tile_coordinates, RAW_ID, LAND_ID, TEMPERATURE_ID, PRECIPITATION_ID


class NativeTileTests(unittest.TestCase):
    def test_tile_coordinates_and_native_orientation(self):
        lon, lat = tile_coordinates(6, 32, 32)
        self.assertTrue(np.all(np.diff(lon) > 0))
        self.assertTrue(np.all(np.diff(lat) < 0))
        self.assertGreater(lon[0], 0)
        self.assertLess(lat[0], 0)
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=4, height=4, count=1,
                          dtype='int16', crs='EPSG:4326',
                          transform=from_bounds(0,-6,6,0,4,4)) as src:
                src.write(np.arange(16,dtype='int16').reshape(4,4),1)
                result = sample_native(src,6,32,32,RAW_ID)
        self.assertEqual(result.shape,(256,256))
        self.assertEqual(result[0,0],0)
        self.assertEqual(result[-1,-1],15)

    def test_mask_and_climate_conversion(self):
        geometry = {'type':'Polygon','coordinates': [[(0,-6),(3,-6),(3,0),(0,0),(0,-6)]]}
        with MemoryFile() as mem:
            with mem.open(driver='GTiff', width=4,height=4,count=1,dtype='uint16',
                          crs='EPSG:4326',transform=from_bounds(0,-6,6,0,4,4)) as src:
                src.write(np.full((4,4),2800,dtype='uint16'),1)
                src.scales=(0.1,)
                src.offsets=(-273.15,)
                temp=sample_native(src,6,32,32,TEMPERATURE_ID,[(bounds(geometry),geometry)])
                self.assertAlmostEqual(float(temp[0,0]),6.85,places=3)
                self.assertTrue(np.isnan(temp[0,-1]))
                src.offsets=(0,)
                rain=sample_native(src,6,32,32,PRECIPITATION_ID)
                self.assertAlmostEqual(float(rain[0,0]),280)
                land=sample_native(src,6,32,32,LAND_ID,[(bounds(geometry),geometry)])
                self.assertTrue(np.isnan(land[-1,-1]))

    def test_reject_invalid_tile(self):
        for args in [(5,0,0),(9,0,0),(6,64,0),(6,0,-1)]:
            with self.assertRaises(ValueError):
                tile_coordinates(*args)
