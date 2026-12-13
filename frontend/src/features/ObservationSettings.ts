import type { ElevationObservation } from './ElevationParameter.ts';
import { OBSERVATION_PRESETS, matchingPreset, type ObservationMetric } from './ObservationPresets.ts';
import { elevationParameter } from './ElevationParameter.ts';
import { terrainParameter, TERRAIN_METRICS } from './TerrainParameter.ts';

export const METRICS: readonly ObservationMetric[] = ['elevation', 'variability', 'localRelief'];
export const METRIC_LABELS: Record<ObservationMetric, string> = {
  elevation: 'Elevation', variability: 'Elevation variability (std)', localRelief: 'Local relief (max − min)',
};
export interface ObservationSetting {
  enabled: boolean;
  weight: number;
  observation: ElevationObservation;
}
export interface ObservationDraft {
  enabled: boolean;
  weight: string;
  min: string;
  max: string;
  tolerance: string;
}
export type ObservationSettings = Record<ObservationMetric, ObservationSetting>;
export type ObservationDrafts = Record<ObservationMetric, ObservationDraft>;

export function defaultSettings(): ObservationSettings {
  return {
    elevation: { enabled: true, weight: 1, observation: { min: 500, max: 1500, tolerance: 200 } },
    variability: { enabled: false, weight: 1, observation: { ...TERRAIN_METRICS.variability.defaultObservation } },
    localRelief: { enabled: false, weight: 1, observation: { ...TERRAIN_METRICS.localRelief.defaultObservation } },
  };
}

export function toDraft(setting: ObservationSetting): ObservationDraft {
  const { min, max, tolerance } = setting.observation;
  return { enabled: setting.enabled, weight: String(setting.weight), min: String(min), max: String(max), tolerance: String(tolerance) };
}
export function draftsFrom(settings: ObservationSettings): ObservationDrafts {
  return { elevation: toDraft(settings.elevation), variability: toDraft(settings.variability), localRelief: toDraft(settings.localRelief) };
}
export function parseObservation(metric: ObservationMetric, draft: ObservationDraft): ElevationObservation {
  if ([draft.min, draft.max, draft.tolerance].some(v => !v.trim())) throw new Error('Enter all range values');
  const observation = { min: Number(draft.min), max: Number(draft.max), tolerance: Number(draft.tolerance) };
  (metric === 'elevation' ? elevationParameter : terrainParameter(metric)).compile(observation);
  return observation;
}
export function applyDrafts(drafts: ObservationDrafts, previous: ObservationSettings, available: readonly ObservationMetric[], inspected: ObservationMetric): ObservationSettings {
  const next = { ...previous };
  for (const metric of METRICS) {
    const d = drafts[metric];
    if (!available.includes(metric)) {
      next[metric] = { ...previous[metric], enabled: false };
      continue;
    }
    try {
      // Disabled observations do not block applying other filters, unless explicitly inspected.
      const observation = d.enabled || metric === inspected ? parseObservation(metric, d) : previous[metric].observation;
      const weight = d.enabled ? Number(d.weight) : previous[metric].weight;
      if (d.enabled && (!d.weight.trim() || !Number.isFinite(weight) || weight <= 0)) throw new Error('Weight must be positive');
      next[metric] = { enabled: d.enabled, weight, observation };
    } catch (error) {
      throw new Error(METRIC_LABELS[metric] + ': ' + (error instanceof Error ? error.message : 'Invalid observation'));
    }
  }
  return next;
}
export function presetForDraft(metric: ObservationMetric, draft: ObservationDraft) {
  try { return matchingPreset(metric, parseObservation(metric, draft)); } catch { return undefined; }
}
export function selectPreset(metric: ObservationMetric, draft: ObservationDraft, id: string): ObservationDraft {
  const p = OBSERVATION_PRESETS[metric].find(p => p.id === id);
  if (!p) return draft;
  return { ...draft, min: String(p.observation.min), max: String(p.observation.max), tolerance: String(p.observation.tolerance) };
}
