import type { ElevationObservation } from './ElevationParameter.ts';
import { FEATURES, feature, findPreset, type FeatureId } from './FeatureRegistry.ts';

export const METRICS = FEATURES;
export const METRIC_LABELS = Object.fromEntries(FEATURES.map(id => [id, feature(id).label])) as Record<FeatureId, string>;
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
export type ObservationSettings = Record<FeatureId, ObservationSetting>;
export type ObservationDrafts = Record<FeatureId, ObservationDraft>;

export function defaultSettings(): ObservationSettings {
  return Object.fromEntries(FEATURES.map(id => [id, {
    enabled: feature(id).defaultEnabled, weight: 1, observation: { ...feature(id).defaultObservation },
  }])) as ObservationSettings;
}

export function toDraft(setting: ObservationSetting): ObservationDraft {
  const { min, max, tolerance } = setting.observation;
  return { enabled: setting.enabled, weight: String(setting.weight), min: String(min), max: String(max), tolerance: String(tolerance) };
}
export function draftsFrom(settings: ObservationSettings): ObservationDrafts {
  return Object.fromEntries(FEATURES.map(id => [id, toDraft(settings[id])])) as ObservationDrafts;
}
export function parseObservation(metric: FeatureId, draft: ObservationDraft): ElevationObservation {
  if ([draft.min, draft.max, draft.tolerance].some(v => !v.trim())) throw new Error('Enter all range values');
  const observation = { min: Number(draft.min), max: Number(draft.max), tolerance: Number(draft.tolerance) };
  feature(metric).validate(observation);
  return observation;
}
export function applyDrafts(drafts: ObservationDrafts, previous: ObservationSettings, available: readonly FeatureId[], inspected: FeatureId): ObservationSettings {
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
export function presetForDraft(metric: FeatureId, draft: ObservationDraft) {
  try { return findPreset(metric, parseObservation(metric, draft)); } catch { return undefined; }
}
export function selectPreset(metric: FeatureId, draft: ObservationDraft, id: string): ObservationDraft {
  const p = feature(metric).presets.find(p => p.id === id);
  if (!p) return draft;
  return { ...draft, min: String(p.observation.min), max: String(p.observation.max), tolerance: String(p.observation.tolerance) };
}
