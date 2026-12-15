import {GLOBAL_GRID} from '../grid/GridDefinition.ts';
import {EXTRA_IDS,EXTRA_FEATURES,type ExtraId} from '../features/ExtraFeatures.ts';
import {feature,type FeatureId} from '../features/FeatureRegistry.ts';
import {LAND_FRACTION_ID,type DatasetStore} from './DatasetStore.ts';
import type {ScalarRaster} from './ScalarRaster.ts';

export const DEMO_SOURCE='SYNTHETIC DEMO — artificial values, not geographical evidence';
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));

// Periodic artificial fields deliberately unrelated to real continents or climate.
export function demoSample(lat:number,lon:number):Record<FeatureId,number>&{land:number}{
  const x=lon*Math.PI/180,y=lat*Math.PI/180;
  const wave=Math.sin(3*x+2*y)*Math.cos(4*y);
  const ridge=Math.abs(Math.sin(5*x-3*y)*Math.cos(3*y));
  const wet=(Math.cos(2*x+3*y)+1)/2;
  const land=Math.sin(2*x+3*y)+0.65*Math.cos(5*y-2*x)>-0.8?1:0;
  const elevation=200+4200*ridge**3;
  const variability=5+380*ridge**2;
  const treeCover=clamp(85*wet*(1-0.6*ridge),0,100);
  const bareCover=clamp(80*(1-wet)*ridge,0,100);
  const grassCover=Math.min(100-treeCover-bareCover,45*(1-ridge));
  const cropCover=Math.min(100-treeCover-bareCover-grassCover,60*(1-ridge)*wet);
  const shrubCover=Math.min(Math.max(0,100-treeCover-bareCover-grassCover-cropCover),35*(1-wet));
  const builtUpCover=Math.min(Math.max(0,100-treeCover-bareCover-grassCover-cropCover-shrubCover),20*wet*(1-ridge));
  // Artificial forest-class shares: mutually exclusive subtype fractions.
  const needle=0.15+0.65*(wave+1)/2;
  const mixedForest=treeCover*0.15*ridge;
  const unmixed=treeCover-mixedForest;
  const needleleafForest=unmixed*needle;
  const broadleafForest=unmixed-needleleafForest;
  const evergreenNeedleleaf=needleleafForest*(0.2+0.7*wet);
  const deciduousNeedleleaf=needleleafForest-evergreenNeedleleaf;
  const evergreenBroadleaf=broadleafForest*(0.1+0.8*wet);
  const deciduousBroadleaf=broadleafForest-evergreenBroadleaf;
  const soilClay=5+40*wet,soilSilt=10+30*ridge,soilSand=100-soilClay-soilSilt;
  return {land,elevation,variability,localRelief:variability*3,
    // Artificial proximity fields are fixtures, not a real distance calculation.
    palmsNearbyExtended:210*(1-wet),eucalyptusNearbyExtended:245*ridge,birchNearbyExtended:280*(1-ridge),oliveNearbyExtended:175*Math.abs(wave),cactusNearbyExtended:245*wet,
    palmsNearby:300*(1-wet),eucalyptusNearby:350*ridge,birchNearby:400*(1-ridge),oliveNearby:250*Math.abs(wave),cactusNearby:350*wet,
    redSoil:100*(.04*wet*ridge)/(.04*wet*ridge+.06*wet+.01),yellowSoil:100*(.06*wet)/(.04*wet*ridge+.06*wet+.01),
    soilClay,soilSilt,soilSand,hematite:2*wet*ridge,goethite:8*wet,calcite:20*(1-wet),kaolinite:25*wet,quartz:35*ridge,gypsum:2*(1-wet)**4,smectite:15*ridge,feldspars:12*(1-wet),illite:20*ridge,chlorite:8*wet,vermiculite:7*ridge,mica:10*(1-wet),
    precipitation:80+2600*wet,temperature:clamp(12+24*wave-0.003*elevation,-80,60),
    warmestMonthTemperature:clamp(12+24*wave-0.003*elevation,-80,60)+(5+55*Math.abs(wave))/2,
    coldestMonthTemperature:clamp(12+24*wave-0.003*elevation,-80,60)-(5+55*Math.abs(wave))/2,
    coastDistance:Math.max(0,800*(Math.sin(2*x+3*y)+0.65*Math.cos(5*y-2*x)+0.8)),
    temperatureRange:5+55*Math.abs(wave),precipitationSeasonality:10+180*(1-wet),driestMonth:200*wet**2,aridityIndex:0.02+2.5*wet**2,seasonalRainfallPreference:wave,
    treeCover,bareCover,grassCover,cropCover,shrubCover,builtUpCover,needleleafForest,broadleafForest,evergreenNeedleleaf,deciduousNeedleleaf,evergreenBroadleaf,deciduousBroadleaf,mixedForest};
}
function generatedRaster(id:string,unit:string,values:Float32Array,validCells:number):ScalarRaster{
  return {values,manifest:{id,unit,grid:GLOBAL_GRID.definition,file:'in-memory-demo.f32',
    bytes:values.byteLength,sha256:'not-applicable-in-memory-demo',validCells,
    sourceName:DEMO_SOURCE,limitations:'Deterministic synthetic test values; never use for real geographical inference.'}};
}
export type DemoKey = FeatureId | ExtraId | 'land';
const plants = EXTRA_IDS.filter(id => id !== 'soilColour');
type DemoSample = ReturnType<typeof demoSample>;

function isExtraKey(key: FeatureId | ExtraId): key is ExtraId {
  return Object.hasOwn(EXTRA_FEATURES, key);
}

function field(key: DemoKey): { id: string; unit: string; read: (s: DemoSample, lat: number, lon: number) => number } {
  if (key === 'land') return { id: LAND_FRACTION_ID, unit: '1', read: s => s.land };
  if (isExtraKey(key)) {
    const { id, unit } = EXTRA_FEATURES[key];
    if (key === 'soilColour') return { id, unit, read: s => {
      const r = Math.round(85 + 125 * (1 - s.precipitation / 3000));
      const g = Math.round(55 + 120 * s.treeCover / 100);
      const b = Math.round(35 + 90 * s.variability / 400);
      return s.land ? (r << 16) | (g << 8) | b : NaN;
    } };
    const j = plants.indexOf(key);
    return { id, unit, read: (s, lat, lon) =>
      s.land && Math.sin((j+2)*lon*Math.PI/180 + (j+1)*lat*Math.PI/180) > 0.88 ? 1 : NaN };
  }
  const f = feature(key);
  const climate = f.category==='Climate';
  return { id: f.datasetIds[0], unit: f.unit, read: (s, lat, lon) =>
    s.land && !(climate && lon > 20 && lon < 40 && lat > 10 && lat < 30) ? s[key] : NaN };
}

// The inspector can read every synthetic clue at a single cell without
// materializing any additional global rasters.
export function demoPoint(row: number, column: number) {
  const lat = GLOBAL_GRID.definition.north - (row + 0.5) * GLOBAL_GRID.latitudeStep;
  const lon = GLOBAL_GRID.definition.west + (column + 0.5) * GLOBAL_GRID.longitudeStep;
  const sample = demoSample(lat, lon);
  return (key: DemoKey) => Math.fround(field(key).read(sample, lat, lon));
}

export function generateDemoRasters(keys: readonly DemoKey[]): ScalarRaster[] {
  const fields = keys.map(key => ({ ...field(key), values: new Float32Array(GLOBAL_GRID.cellCount), count: 0 }));
  const { width, height, north, west } = GLOBAL_GRID.definition;
  for (let row = 0; row < height; row++) {
    const lat = north - (row + 0.5) * GLOBAL_GRID.latitudeStep;
    for (let col = 0; col < width; col++) {
      const lon = west + (col + 0.5) * GLOBAL_GRID.longitudeStep;
      const sample = demoSample(lat, lon);
      const index = row * width + col;
      for (const f of fields) {
        const value = f.read(sample, lat, lon);
        f.values[index] = value;
        if (Number.isFinite(value)) f.count++;
      }
    }
  }
  return fields.map(f => generatedRaster(f.id, f.unit, f.values, f.count));
}

export async function prepareDemoSelection(
  previous: DatasetStore | null, requested: readonly DemoKey[],
  generate: (keys: DemoKey[]) => Promise<ScalarRaster[]>,
): Promise<DatasetStore> {
  const rasters = new Map<string, ScalarRaster>();
  const missing: DemoKey[] = [];
  for (const key of new Set<DemoKey>(['land', ...requested])) {
    const id = field(key).id;
    const existing = previous?.kind === 'demo' && previous.rasters.get(id);
    if (existing) rasters.set(id, existing);
    else missing.push(key);
  }
  if (missing.length) {
    for (const raster of await generate(missing)) rasters.set(raster.manifest.id, raster);
  }
  return { kind: 'demo', rasters };
}
