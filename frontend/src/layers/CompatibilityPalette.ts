import { assertCompatibility, type Compatibility } from '../features/Parameter.ts';
import type { RasterColor } from './ReliefTiles.ts';

export const COMPATIBILITY_PALETTE = [
  { value: 0, color: [35, 54, 74] },
  { value: 0.25, color: [61, 110, 142] },
  { value: 0.5, color: [88, 161, 152] },
  { value: 0.75, color: [221, 193, 91] },
  { value: 1, color: [241, 125, 45] },
] as const;

export function compatibilityColor(score: Compatibility): RasterColor {
  assertCompatibility(score);
  if (score === null) return [0, 0, 0, 0];
  const i = Math.min(3, Math.floor(score * 4));
  const a = COMPATIBILITY_PALETTE[i], b = COMPATIBILITY_PALETTE[i + 1];
  const t = (score - a.value) / (b.value - a.value);
  return [
    Math.round(a.color[0] + t * (b.color[0] - a.color[0])),
    Math.round(a.color[1] + t * (b.color[1] - a.color[1])),
    Math.round(a.color[2] + t * (b.color[2] - a.color[2])),
    255,
  ];
}
