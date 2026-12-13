import type { ElevationObservation } from './ElevationParameter.ts';
import type { TerrainMetric } from './TerrainParameter.ts';

export type ObservationMetric = 'elevation' | TerrainMetric;

export interface ObservationPreset {
  readonly id: string;
  readonly label: string;
  readonly observation: ElevationObservation;
}

function preset(id: string, label: string, min: number, max: number, tolerance: number): ObservationPreset {
  return Object.freeze({ id, label, observation: Object.freeze({ min, max, tolerance }) });
}

// Exploratory thresholds for the current 0.1-degree analytical grid.
// These are observation shortcuts, not calibrated or mutually exclusive classes.
export const OBSERVATION_PRESETS: Readonly<Record<ObservationMetric, readonly ObservationPreset[]>> = Object.freeze({
  elevation: Object.freeze([
    preset('below-sea-level', 'At or below sea level', -500, 0, 0),
    preset('low-lying', 'Low-lying terrain', 0, 100, 25),
    preset('low-altitude', 'Low altitude', 0, 500, 100),
    preset('mid-altitude', 'Medium altitude', 500, 1500, 200),
    preset('high-altitude', 'High altitude', 1500, 3000, 300),
    preset('very-high-altitude', 'Very high altitude', 3000, 9000, 300),
  ]),
  variability: Object.freeze([
    preset('very-flat', 'Very flat', 0, 10, 10),
    preset('flat', 'Flat', 0, 30, 20),
    preset('undulating', 'Undulating', 30, 100, 30),
    preset('hilly', 'Hilly', 100, 300, 50),
    preset('mountainous', 'Strongly mountainous', 300, 5000, 100),
  ]),
  localRelief: Object.freeze([
    preset('very-flat', 'Very flat', 0, 50, 25),
    preset('flat', 'Flat', 0, 100, 50),
    preset('moderate-relief', 'Moderate vertical variation', 100, 400, 100),
    preset('high-relief', 'High vertical variation', 400, 1000, 150),
    preset('strong-relief', 'Strong vertical variation', 1000, 10000, 200),
  ]),
});

export function matchingPreset(metric: ObservationMetric, observation: ElevationObservation): ObservationPreset | undefined {
  return OBSERVATION_PRESETS[metric].find(p =>
    p.observation.min === observation.min &&
    p.observation.max === observation.max &&
    p.observation.tolerance === observation.tolerance);
}
