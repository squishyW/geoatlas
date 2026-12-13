export interface GridDefinition {
  readonly id: string;
  readonly crs: 'EPSG:4326';
  readonly west: number;
  readonly east: number;
  readonly south: number;
  readonly north: number;
  readonly width: number;
  readonly height: number;
}

export interface Cell { readonly row: number; readonly column: number }
export interface Coordinate { readonly lat: number; readonly lon: number }
export interface CellBounds { west: number; east: number; south: number; north: number }

const EARTH_RADIUS_KM = 6371.0088;
const RAD = Math.PI / 180;

// Snap only floating-point roundoff near an integer grid boundary.
function boundaryFloor(value: number, dimension: number): number {
  const nearest = Math.round(value);
  return Math.floor(Math.abs(value - nearest) <= 8 * Number.EPSILON * dimension ? nearest : value);
}

export class GeographicGrid {
  readonly definition: Readonly<GridDefinition>;
  readonly longitudeStep: number;
  readonly latitudeStep: number;
  readonly cellCount: number;

  constructor(definition: GridDefinition) {
    const { id, crs, west, east, south, north, width, height } = definition;
    if (!id || crs !== 'EPSG:4326' || ![west, east, south, north].every(Number.isFinite) ||
        west < -180 || east > 180 || west >= east || south < -90 || north > 90 || south >= north ||
        !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
        !Number.isSafeInteger(width * height)) {
      throw new RangeError('Invalid geographic grid definition');
    }
    this.definition = Object.freeze({ ...definition });
    this.longitudeStep = (east - west) / width;
    this.latitudeStep = (north - south) / height;
    this.cellCount = width * height;
  }

  coordinateToCell(lat: number, lon: number): Cell | null {
    const { west, east, south, north, width, height } = this.definition;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < south || lat > north) return null;
    // Canonical longitude is [-180, 180). Regional grids do not wrap at their own edges.
    if (lon < -180 || lon >= 180) lon = ((lon % 360 + 540) % 360) - 180;
    if (lon < west || lon >= east) return null;
    const row = Math.min(height - 1, boundaryFloor((north - lat) / this.latitudeStep, height));
    const column = Math.min(width - 1, boundaryFloor((lon - west) / this.longitudeStep, width));
    return { row, column };
  }

  cellToIndex(row: number, column: number): number {
    const { width, height } = this.definition;
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || row >= height || column < 0 || column >= width) {
      throw new RangeError('Cell outside grid');
    }
    return row * width + column;
  }

  indexToCell(index: number): Cell {
    if (!Number.isSafeInteger(index) || index < 0 || index >= this.cellCount) throw new RangeError('Index outside grid');
    const { width } = this.definition;
    return { row: Math.floor(index / width), column: index % width };
  }

  getCellBounds(row: number, column: number): CellBounds {
    this.cellToIndex(row, column);
    const { west, east, north, south, width, height } = this.definition;
    return {
      west: west + column * this.longitudeStep,
      east: column === width - 1 ? east : west + (column + 1) * this.longitudeStep,
      north: north - row * this.latitudeStep,
      south: row === height - 1 ? south : north - (row + 1) * this.latitudeStep,
    };
  }

  cellToCoordinate(row: number, column: number): Coordinate {
    const b = this.getCellBounds(row, column);
    return { lat: (b.north + b.south) / 2, lon: (b.west + b.east) / 2 };
  }

  getCellArea(row: number, column: number): number {
    const b = this.getCellBounds(row, column);
    return EARTH_RADIUS_KM ** 2 * (b.east - b.west) * RAD *
      (Math.sin(b.north * RAD) - Math.sin(b.south * RAD));
  }
}

export function createGlobalGrid(resolution = 0.1): GeographicGrid {
  const width = Math.round(360 / resolution);
  const height = Math.round(180 / resolution);
  if (!Number.isFinite(resolution) || resolution <= 0 || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || Math.abs(width * resolution - 360) > 1e-10 || Math.abs(height * resolution - 180) > 1e-10) {
    throw new RangeError('Resolution must evenly divide 180 and 360 degrees');
  }
  return new GeographicGrid({ id: `global-wgs84-${width}x${height}`, crs: 'EPSG:4326', west: -180, east: 180, south: -90, north: 90, width, height });
}

export const GLOBAL_GRID = createGlobalGrid();
