import csv
import io
import json
import unittest
from pathlib import Path

import numpy as np
from plant_occurrences import FIELDS,aggregate_records,allowed_license


class PlantTests(unittest.TestCase):
    def test_records_and_inspector_agree_on_decimal_boundaries(self):
        examples = json.loads((Path(__file__).parent / 'fixtures/grid-boundaries.json').read_text())
        stream = io.StringIO()
        writer = csv.DictWriter(stream, fieldnames=sorted(FIELDS), delimiter='\t')
        writer.writeheader()
        for lat, lon, _, _ in examples:
            writer.writerow(dict(kingdom='Plantae', family='Arecaceae', occurrenceStatus='PRESENT',
                                 license='CC0_1_0', datasetKey='fixture', decimalLatitude=lat,
                                 decimalLongitude=lon, coordinateUncertaintyInMeters=10))
        stream.seek(0)
        rasters, _, _ = aggregate_records(stream, ['palms'])
        cells = set(zip(*np.where(rasters['palms'] == 1)))
        self.assertEqual(cells, {(row, col) for _, _, row, col in examples})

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

    def test_current_and_legacy_positive_status(self):
        stream=io.StringIO()
        writer=csv.DictWriter(stream,fieldnames=sorted(FIELDS),delimiter='\t')
        writer.writeheader()
        base=dict(kingdom='Plantae',family='Arecaceae',decimalLatitude=20,
                  decimalLongitude=40,coordinateUncertaintyInMeters=25,
                  license='CC0_1_0',datasetKey='fixture')
        for status in ('Present','PRESENT','Detected','DETECTED','Absent','NotDetected','NOT_DETECTED',''):
            writer.writerow({**base,'occurrenceStatus':status})
        stream.seek(0)
        diagnostics={}
        _,counts,_=aggregate_records(stream,['palms'],width=36,height=18,diagnostics=diagnostics)
        self.assertEqual(counts,{'palms':4})
        self.assertEqual(diagnostics['records read'],8)
        self.assertEqual(diagnostics['not positive occurrence status'],4)
        self.assertEqual(diagnostics['qualifying records'],4)

    def test_extended_only_relaxes_blank_uncertainty(self):
        stream=io.StringIO()
        writer=csv.DictWriter(stream,fieldnames=sorted(FIELDS),delimiter='\t')
        writer.writeheader()
        base=dict(kingdom='Plantae',family='Arecaceae',occurrenceStatus='Detected',
                  decimalLatitude=20,decimalLongitude=40,coordinateUncertaintyInMeters=25,
                  license='CC0_1_0',datasetKey='fixture')
        for patch in ({},{'coordinateUncertaintyInMeters':'','decimalLongitude':-40},
                      {'coordinateUncertaintyInMeters':'bad'},
                      {'coordinateUncertaintyInMeters':1001},
                      {'coordinateUncertaintyInMeters':'','decimalLatitude':'bad'},
                      {'coordinateUncertaintyInMeters':'','issue':'COUNTRY_COORDINATE_MISMATCH'}):
            writer.writerow({**base,**patch})
        stream.seek(0)
        strict,counts,_=aggregate_records(stream,['palms'],width=36,height=18)
        self.assertEqual(counts['palms'],1)
        stream.seek(0)
        unknown={}
        extended,counts,_=aggregate_records(stream,['palms'],width=36,height=18,
                                             allow_unknown_uncertainty=True,unknown_counts=unknown)
        self.assertEqual(counts['palms'],2)
        self.assertEqual(unknown['palms'],1)
        self.assertEqual(np.isfinite(extended['palms']).sum(),2)
        self.assertTrue(np.all(extended['palms'][np.isfinite(strict['palms'])]==1))

    def test_missing_export_fields_rejected(self):
        with self.assertRaisesRegex(ValueError,'required taxonomy'):
            aggregate_records(io.StringIO('latitude\tlongitude\n20\t40\n'),['palms'],width=2,height=2)
