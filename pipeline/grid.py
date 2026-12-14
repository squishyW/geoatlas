"""Cell ownership on the north-up analytical grid (also used by GridDefinition.ts)."""

import math
import sys


def _boundary_floor(value, dimension):
    nearest = round(value)
    if abs(value - nearest) <= 8 * sys.float_info.epsilon * dimension:
        return nearest
    return math.floor(value)


def global_cell(lat, lon, width, height):
    """Assign a validated WGS84 point. The antimeridian belongs to column zero."""
    if lon == 180:
        lon = -180
    row = _boundary_floor((90 - lat) / (180 / height), height)
    col = _boundary_floor((lon + 180) / (360 / width), width)
    return min(height - 1, row), min(width - 1, col)
