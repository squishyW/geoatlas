import type { ScalarRaster } from '../layers/ScalarRaster.ts';
import { RELIEF_PALETTE, reliefColor, type RasterColor } from '../layers/ReliefTiles.ts';
import { COMPATIBILITY_PALETTE, compatibilityColor } from '../layers/CompatibilityPalette.ts';
import { bindElevationRaster, elevationParameter, type ElevationObservation } from './ElevationParameter.ts';
import { bindTerrainRaster, terrainParameter, TERRAIN_METRICS } from './TerrainParameter.ts';
import { OBSERVATION_PRESETS, type ObservationPreset } from './ObservationPresets.ts';
import type { EvaluatedParameter } from './Parameter.ts';
import { precipitationFeature } from './PrecipitationFeature.ts';
import { temperatureFeature } from './TemperatureFeature.ts';
import { coverFeature } from './LandCoverFeatures.ts';
import { coastDistanceFeature,temperatureRangeFeature,precipitationSeasonalityFeature,driestMonthFeature,warmestMonthFeature,coldestMonthFeature,aridityFeature,seasonalRainfallFeature } from './GeographyFeatures.ts';

import { soilFeature } from './SoilFeatures.ts';
import { pigmentFeature } from './PigmentFeatures.ts';
import { plantProximityFeature } from './PlantProximityFeatures.ts';

export interface RangeFeature {
  readonly kind: 'range';
  readonly label: string;
  readonly category: string;
  readonly subcategory?: string;
  readonly description: string;
  readonly observationHint?: string;
  readonly unit: string;
  // Preferred dataset first. Land-only elevation takes priority over raw relief.
  readonly datasetIds: readonly string[];
  readonly defaultObservation: ElevationObservation;
  readonly defaultEnabled: boolean;
  readonly presets: readonly ObservationPreset[];
  readonly compile: (observation: ElevationObservation) => (value:number) => number | null;
  readonly validate: (observation: ElevationObservation) => void;
  readonly bind: (raster: ScalarRaster, observation: ElevationObservation) => EvaluatedParameter;
  readonly rawColor: (value: number) => RasterColor;
  readonly legend: readonly { value: number; color: readonly number[]; suffix?: string }[];
  readonly formatValue: (value: number) => string;
}

export const CATEGORIES = ['Terrain', 'Climate', 'Hydrology', 'Soil & geology', 'Vegetation', 'Human geography', 'Architecture', 'History & culture', 'Street View metas'] as const;

function terrainFeature(metric: 'variability' | 'localRelief', label: string): RangeFeature {
  const definition = TERRAIN_METRICS[metric];
  return {
    kind: 'range', label, category: 'Terrain', description: 'Small values indicate flatter terrain within a cell; thresholds are exploratory.',
    unit: 'm', datasetIds: [definition.rasterId], defaultObservation: definition.defaultObservation,
    defaultEnabled: false, presets: OBSERVATION_PRESETS[metric],
    compile: observation => terrainParameter(metric).compile(observation),
    validate: observation => { terrainParameter(metric).compile(observation); },
    bind: (raster, observation) => bindTerrainRaster(raster, metric, observation),
    rawColor: value => compatibilityColor(Math.min(1, Math.max(0, value / definition.displayMax))),
    legend: COMPATIBILITY_PALETTE.map(s => ({ value: s.value * definition.displayMax, color: s.color, suffix: s.value === 1 ? '+' : '' })),
    formatValue: value => value.toFixed(1) + ' m',
  };
}

export const FEATURE_REGISTRY = {
  elevation: {
    kind: 'range', label: 'Elevation', category: 'Terrain', description: 'Mean elevation within the analytical cell. Raw relief includes bathymetry.',
    unit: 'm', datasetIds: ['etopo-2022-v1-60s-land-mean', 'etopo-2022-v1-60s-surface-mean'],
    defaultObservation: { min: 500, max: 1500, tolerance: 200 }, defaultEnabled: true,
    presets: OBSERVATION_PRESETS.elevation,
    compile: observation => elevationParameter.compile(observation),
    validate: observation => { elevationParameter.compile(observation); },
    bind: bindElevationRaster, rawColor: reliefColor,
    legend: RELIEF_PALETTE.filter(s => s.value !== -1),
    formatValue: value => Math.round(value).toLocaleString() + ' m',
  },
  variability: terrainFeature('variability', 'Elevation variability (std)'),
  localRelief: terrainFeature('localRelief', 'Local relief (max − min)'),
  precipitation: precipitationFeature,
  temperature: temperatureFeature,
  treeCover: coverFeature('treeCover'),
  bareCover: coverFeature('bareCover'),
  grassCover: coverFeature('grassCover'),
  cropCover: coverFeature('cropCover'),
  shrubCover: coverFeature('shrubCover'),
  builtUpCover: coverFeature('builtUpCover'),
  needleleafForest: coverFeature('needleleafForest'),
  broadleafForest: coverFeature('broadleafForest'),
  evergreenNeedleleaf: coverFeature('evergreenNeedleleaf'),
  deciduousNeedleleaf: coverFeature('deciduousNeedleleaf'),
  evergreenBroadleaf: coverFeature('evergreenBroadleaf'),
  deciduousBroadleaf: coverFeature('deciduousBroadleaf'),
  mixedForest: coverFeature('mixedForest'),
  coastDistance:coastDistanceFeature,
  warmestMonthTemperature:warmestMonthFeature,
  coldestMonthTemperature:coldestMonthFeature,
  temperatureRange:temperatureRangeFeature,
  precipitationSeasonality:precipitationSeasonalityFeature,
  driestMonth:driestMonthFeature,
  aridityIndex:aridityFeature,
  seasonalRainfallPreference:seasonalRainfallFeature,
  redSoil:pigmentFeature('red-soil'),
  yellowSoil:pigmentFeature('yellow-soil'),
  soilClay:soilFeature('soilClay'),
  soilSilt:soilFeature('soilSilt'),
  soilSand:soilFeature('soilSand'),
  hematite:soilFeature('hematite'),
  goethite:soilFeature('goethite'),
  calcite:soilFeature('calcite'),
  kaolinite:soilFeature('kaolinite'),
  quartz:soilFeature('quartz'),
  gypsum:soilFeature('gypsum'),
  smectite:soilFeature('smectite'),
  feldspars:soilFeature('feldspars'),
  illite:soilFeature('illite'),
  chlorite:soilFeature('chlorite'),
  vermiculite:soilFeature('vermiculite'),
  mica:soilFeature('mica'),
  palmsNearbyExtended:plantProximityFeature('palmsNearbyExtended'),
  eucalyptusNearbyExtended:plantProximityFeature('eucalyptusNearbyExtended'),
  birchNearbyExtended:plantProximityFeature('birchNearbyExtended'),
  oliveNearbyExtended:plantProximityFeature('oliveNearbyExtended'),
  cactusNearbyExtended:plantProximityFeature('cactusNearbyExtended'),
  palmsNearby:plantProximityFeature('palmsNearby'),
  eucalyptusNearby:plantProximityFeature('eucalyptusNearby'),
  birchNearby:plantProximityFeature('birchNearby'),
  oliveNearby:plantProximityFeature('oliveNearby'),
  cactusNearby:plantProximityFeature('cactusNearby'),
} satisfies Record<string, RangeFeature>;

export type FeatureId = keyof typeof FEATURE_REGISTRY;
export const FEATURES = Object.keys(FEATURE_REGISTRY) as FeatureId[];
export function feature(id: FeatureId): RangeFeature { return FEATURE_REGISTRY[id]; }

export function findPreset(id: FeatureId, observation: ElevationObservation): ObservationPreset | undefined {
  return feature(id).presets.find(p => p.observation.min === observation.min &&
    p.observation.max === observation.max && p.observation.tolerance === observation.tolerance);
}
