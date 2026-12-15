import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds
from scipy.spatial import cKDTree

from coast_distance import xyz, sampled_coast, distance_grid, RADIUS_KM
from climate_seasonality import aggregate, LAYERS
from temperature import aggregate_temperature


class GeographyTests(unittest.TestCase):
    def test_coast_densifies_across_antimeridian(self):
        data={'type':'FeatureCollection','features':[{'geometry':{
            'type':'LineString','coordinates':[[179,0],[-179,0]]}}]}
        tree=cKDTree(sampled_coast(data))
        chord,_=tree.query(xyz(180,0))
        self.assertLess(2*RADIUS_KM*np.arcsin(chord/2),2.6)
        far,_=tree.query(xyz(0,0))
        self.assertGreater(far,1.99)

    def test_distance_grid_uses_land_and_kilometres(self):
        tree=cKDTree(xyz(np.array([-135.]),np.array([45.])))
        land=np.array([[1,0,1,1],[0,0,0,0]])
        data=distance_grid(tree,land)
        self.assertAlmostEqual(float(data[0,0]),0,places=4)
        self.assertTrue(np.isnan(data[0,1]))
        self.assertTrue(np.isnan(data[1]).all())
        self.assertAlmostEqual(float(data[0,2]),RADIUS_KM*np.pi/2,places=2)

    def test_climate_scale_applied_once_and_nodata_excluded(self):
        with MemoryFile() as mem:
            with mem.open(driver='GTiff',width=2,height=2,count=1,dtype='uint16',
                crs='EPSG:4326',transform=from_bounds(-2,-2,2,2,2,2),nodata=65535) as src:
                src.write(np.array([[100,300],[65535,0]],dtype='uint16'),1)
                src.scales=(0.1,)
                src.offsets=(0.,)
                data=aggregate(src,400,width=1,height=1,bounds=(-2,-2,2,2))
                self.assertAlmostEqual(float(data[0,0]),40/3,places=4)
                src.scales=(1.,)
                with self.assertRaisesRegex(ValueError,'scale/offset'):
                    aggregate(src,400,width=1,height=1,bounds=(-2,-2,2,2))

    def test_absolute_temperature_extremes_use_offset_and_signed_values(self):
        self.assertEqual(LAYERS['warmest-month-temperature'][0], 'bio5')
        self.assertEqual(LAYERS['coldest-month-temperature'][0], 'bio6')
        with MemoryFile() as mem:
            with mem.open(driver='GTiff',width=2,height=2,count=1,dtype='uint16',
                          crs='EPSG:4326',transform=from_bounds(-2,-2,2,2,2,2),nodata=0) as src:
                src.write(np.array([[2532,2932],[0,2732]],dtype='uint16'),1)
                src.scales=(0.1,)
                src.offsets=(-273.15,)
                result=aggregate_temperature(src,width=2,height=2,bounds=(-2,-2,2,2))
                np.testing.assert_allclose(result,[[-19.95,20.05],[np.nan,0.05]],atol=0.0001,equal_nan=True)
                mean=aggregate_temperature(src,width=1,height=1,bounds=(-2,-2,2,2))
                self.assertAlmostEqual(float(mean[0,0]),0.05,places=4)
                src.offsets=(0.,)
                with self.assertRaisesRegex(ValueError,'scale/offset'):
                    aggregate_temperature(src,width=1,height=1,bounds=(-2,-2,2,2))
