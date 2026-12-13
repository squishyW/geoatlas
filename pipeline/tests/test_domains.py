import unittest

import numpy as np

from domains import country_grid, synthetic_coverage


def country(code, name, west, east):
    return {'type': 'Feature', 'properties': {'ADM0_A3': code, 'ADMIN': name},
            'geometry': {'type': 'Polygon', 'coordinates': [[
                [west, -1], [east, -1], [east, 1], [west, 1], [west, -1]
            ]]}}


class DomainTests(unittest.TestCase):
    def test_country_centres_and_deterministic_codes(self):
        collection = {'type': 'FeatureCollection', 'features': [
            country('BBB', 'Second', 0, 1), country('AAA', 'First', -2, -1)
        ]}
        grid, entries = country_grid(collection, 4, 2, (-2, -1, 2, 1))
        np.testing.assert_array_equal(grid, [[1, 0, 2, 0], [1, 0, 2, 0]])
        self.assertEqual(grid.dtype.str, '<u2')
        self.assertEqual([e['code'] for e in entries], ['AAA', 'BBB'])

    def test_synthetic_fixture_contains_all_states(self):
        data = synthetic_coverage(120, 80)
        self.assertEqual(data.dtype, np.uint8)
        self.assertEqual(set(np.unique(data)), {0, 1, 255})
        self.assertEqual(list(data[0, [0, 40, 80]]), [1, 0, 255])


if __name__ == '__main__':
    unittest.main()
