import csv
import io
import unittest
from audit_plant_occurrences import audit
from plant_occurrences import FIELDS

class AuditTests(unittest.TestCase):
    def test_country_and_import_filters(self):
        stream=io.StringIO()
        writer=csv.DictWriter(stream,fieldnames=sorted(FIELDS|{'countryCode','scientificName'}),delimiter='\t')
        writer.writeheader()
        base=dict(kingdom='Plantae',genus='Eucalyptus',species='Eucalyptus grandis',
                  scientificName='Eucalyptus grandis',countryCode='BR',occurrenceStatus='Detected',
                  decimalLatitude=-20,decimalLongitude=-45,coordinateUncertaintyInMeters=25,
                  license='CC0_1_0',datasetKey='fixture')
        for patch in ({},{'countryCode':'AU'},{'coordinateUncertaintyInMeters':''},
                      {'genus':'','scientificName':'Eucalyptus hybrid'}):
            writer.writerow({**base,**patch})
        stream.seek(0)
        counts,_,accepted=audit(stream,'eucalyptus','BR')
        self.assertEqual(counts['candidate records'],3)
        self.assertEqual(counts['qualifying records'],1)
        self.assertEqual(counts['qualifying occupied cells'],1)
        self.assertEqual(counts['missing or nonnumeric coordinates/uncertainty'],1)
        self.assertEqual(counts['name mentions without matching interpreted taxon'],1)
        self.assertEqual(accepted['Eucalyptus grandis'],1)
