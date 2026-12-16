export interface RangeObservation {
  readonly min: number;
  readonly max: number;
  readonly tolerance: number;
}

export function compileRange({min,max,tolerance}:RangeObservation) {
  if (![min, max, tolerance].every(Number.isFinite) || min > max || tolerance < 0) {
    throw new RangeError('Expected finite ordered bounds and nonnegative tolerance');
  }
  return (value:number) => {
    if (!Number.isFinite(value)) return null;
    if (value >= min && value <= max) return 1;
    if (tolerance === 0) return 0;
    const distance = value < min ? min - value : value - max;
    return Math.max(0, 1 - distance / tolerance);
  };
}
