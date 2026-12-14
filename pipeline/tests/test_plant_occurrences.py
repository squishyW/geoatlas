import csv
import io
import unittest

import numpy as np
from plant_occurrences import FIELDS,aggregate_records,allowed_license


class PlantTests(unittest.TestCase):
    def test_presence_only_with_license_and_coordinate_filters(self):
        fields=sorted(FIELDS)
        stream=io.StringIO()
        writer=csv.DictWriter(stream,fieldnames=fields,delimiter='\t')
        writer.writeheader()
        base={k:'' for k in fields}
        base.update(kingdom='Plantae',family='Arecaceae',genus='Cocos',species='Cocos nucifera',
                    occurrenceStatus='PRESENT',decimalLatitude='20',decimalLongitude='40',
                    coordinateUncertaintyInMeters='25',license='CC_BY_4_0',datasetKey='fixture')
        for patch in ({},{'license':'CC_BY_NC_4_0'},{'coordinateUncertaintyInMeters':''},
                      {'occurrenceStatus':'ABSENT'},{'issue':'COUNTRY_COORDINATE_MISMATCH'},
                      {'coordinateUncertaintyInMeters':'1001'},
                      {'family':'Betulaceae','genus':'Betula','species':'Betula pendula','decimalLongitude':'-40'}):
            writer.writerow({**base,**patch})
        stream.seek(0)
        data,counts,datasets=aggregate_records(stream,['palms','birch'],width=36,height=18)
        self.assertEqual(counts,{'palms':1,'birch':1})
        self.assertEqual(datasets['palms'],{'fixture'})
        self.assertEqual(data['palms'][7,22],1)
        self.assertEqual(data['birch'][7,14],1)
        self.assertTrue(np.isnan(data['palms'][7,14]))
        self.assertEqual(np.isfinite(data['palms']).sum(),1)
        self.assertTrue(allowed_license('https://creativecommons.org/licenses/by/4.0/'))
        self.assertFalse(allowed_license('https://creativecommons.org/licenses/by-nc/4.0/'))

    def test_missing_export_fields_rejected(self):
        with self.assertRaisesRegex(ValueError,'required taxonomy'):
            aggregate_records(io.StringIO('latitude\tlongitude\n20\t40\n'),['palms'],width=2,height=2)
