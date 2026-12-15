import gzip
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import export_catalogue as exporter


class ExportCatalogueTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.grid = {**exporter.GRID, 'width': 2, 'height': 2}
        mock = patch.object(exporter, 'GRID', self.grid)
        mock.start()
        self.addCleanup(mock.stop)
        self.payload = b'\x00' * 16
        self.processed = self.root / 'processed'
        self.output = self.root / 'public-release'

    def raster(self, folder, name, identifier, unit):
        directory = self.processed / folder
        directory.mkdir(parents=True, exist_ok=True)
        (directory / name).write_bytes(self.payload)
        return {'grid': self.grid, 'layout': exporter.LAYOUT, 'id': identifier,
                'unit': unit, 'file': name, 'dtype': 'float32', 'byteOrder': 'little',
                'nodata': 'NaN', 'bytes': len(self.payload), 'validCells': 4,
                'sha256': hashlib.sha256(self.payload).hexdigest(),
                'source': {'name': 'Fixture publisher'}, 'limitations': 'Unit test fixture'}

    def manifest(self, folder, value):
        (self.processed / folder / 'manifest.json').write_text(json.dumps(value), encoding='utf-8')

    def make_pilot(self):
        parts = [self.raster('terrain', f'member-{i}.f32', identifier, unit)
                 for i, (_, identifier, unit) in enumerate(exporter.TERRAIN)]
        self.manifest('terrain', {**parts[0], 'landFraction': parts[1],
                       'variability': parts[2], 'localRelief': parts[3]})
        self.manifest('tree-cover', self.raster('tree-cover', 'tree-cover.f32',
                      'copernicus-lc100-v3.0.1-2019-tree-cover', '%'))

    def test_lossless_export_and_manifest_preservation(self):
        self.make_pilot()
        dest = exporter.export_release(self.root, self.output, 'v1', pilot=True)
        catalogue = json.loads((dest / 'catalogue.json').read_text(encoding='utf-8'))
        self.assertEqual([b['id'] for b in catalogue['bundles']], ['terrain', 'tree-cover'])
        for bundle in catalogue['bundles']:
            overview = bundle['overview']
            manifest = dest / overview['manifest']['url']
            self.assertEqual(manifest.read_bytes(), (self.processed / bundle['id'] / 'manifest.json').read_bytes())
            self.assertEqual(exporter.sha(manifest), overview['manifest']['sha256'])
            self.assertEqual(bundle['nativeLevels'], [])
            for asset in overview['assets']:
                path = dest / asset['url']
                self.assertEqual(exporter.sha(path), asset['sha256'])
                self.assertEqual(path.stat().st_size, asset['bytes'])
                self.assertEqual(gzip.decompress(path.read_bytes()), self.payload)
                self.assertEqual(asset['decodedSha256'], hashlib.sha256(self.payload).hexdigest())
        with self.assertRaises(FileExistsError):
            exporter.export_release(self.root, self.output, 'v1', pilot=True)

    def test_soil_optional_registration(self):
        expected = {'soil-clay': 'soilClay', 'soil-silt': 'soilSilt', 'soil-sand': 'soilSand',
                    'hematite': 'hematite', 'goethite': 'goethite', 'calcite': 'calcite',
                    'kaolinite': 'kaolinite', 'quartz': 'quartz', 'gypsum': 'gypsum',
                    'smectite': 'smectite', 'feldspars': 'feldspars', 'illite': 'illite',
                    'chlorite': 'chlorite', 'vermiculite': 'vermiculite', 'mica': 'mica'}
        for folder, key in expected.items():
            self.assertEqual(exporter.OPTIONAL[folder], (key, 'j2014-c2-' + folder + '-v1', '%'))

    def test_preview_registration_and_default_exclusion(self):
        self.make_pilot()
        for folder in exporter.COVER:
            if folder=='tree-cover':
                continue
            self.manifest(folder,self.raster(folder,folder+'.f32',
                'copernicus-lc100-v3.0.1-2019-'+folder,'%'))
        for folder,(identifier,unit) in exporter.CLIMATE.items():
            self.manifest(folder,self.raster(folder,folder+'.f32',identifier,unit))
        for folder,(key,identifier,unit) in exporter.PREVIEW_ONLY.items():
            self.manifest(folder,self.raster(folder,folder+'.f32',identifier,unit))
        standard=exporter.export_release(self.root,self.output,'standard')
        preview=exporter.export_release(self.root,self.output,'preview',local_preview=True)
        a=json.loads((standard/'catalogue.json').read_text(encoding='utf-8'))
        b=json.loads((preview/'catalogue.json').read_text(encoding='utf-8'))
        self.assertNotIn('localPreview',a)
        self.assertTrue(b['localPreview'])
        self.assertTrue(set(exporter.PREVIEW_ONLY).isdisjoint(x['id'] for x in a['bundles']))
        self.assertTrue(set(exporter.PREVIEW_ONLY).issubset(x['id'] for x in b['bundles']))
        self.assertIn('Local evaluation only',(preview/'ATTRIBUTION.md').read_text(encoding='utf-8'))
        with self.assertRaisesRegex(ValueError,'full overview'):
            exporter.export_release(self.root,self.output,'invalid',pilot=True,local_preview=True)

    def test_failure_leaves_no_release(self):
        self.make_pilot()
        (self.processed / 'tree-cover' / 'tree-cover.f32').write_bytes(b'x' * 16)
        with self.assertRaisesRegex(ValueError, 'SHA-256 mismatch'):
            exporter.export_release(self.root, self.output, 'bad', pilot=True)
        self.assertEqual(list(self.output.iterdir()), [])
        (self.processed / 'tree-cover' / 'tree-cover.f32').write_bytes(self.payload)
        with self.assertRaisesRegex(ValueError, 'exceeds budget'):
            exporter.export_release(self.root, self.output, 'too-big', pilot=True, max_bytes=1)
        self.assertEqual(list(self.output.iterdir()), [])

    def test_release_budget_matches_supported_maximum(self):
        self.assertEqual(exporter.MAX_RELEASE_BYTES, 350_000_000)
        self.make_pilot()
        with self.assertRaisesRegex(ValueError, 'supported maximum'):
            exporter.export_release(self.root,self.output,'oversized-budget',pilot=True,max_bytes=350_000_001)

    def test_seasonal_rainfall_registration(self):
        self.assertEqual(exporter.OPTIONAL['seasonal-rainfall-preference'],
                         ('seasonalRainfallPreference','chelsa-v2.1-bio18-bio19-seasonal-rainfall-preference-v1','1'))
