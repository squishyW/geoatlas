import {weightedArithmetic} from '../src/engine/Inference.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGlobalGrid, GeographicGrid } from '../src/grid/GridDefinition.ts';
import { combineParameters } from '../src/engine/CombinedInference.ts';
import { weightedGeometric } from '../src/engine/Inference.ts';
import { defaultSettings, draftsFrom, applyDrafts, parseObservation, selectPreset, presetForDraft } from '../src/features/ObservationSettings.ts';

const grid = createGlobalGrid(90);
const parameter = (id, scores, g = grid) => ({ id, grid: g, scoreAt: i => scores[i] ?? null });

test('combined score respects weights, known zero and unknown coverage', () => {
  const a = parameter('a', [1, 0, null, null]);
  const b = parameter('b', [0, 1, 0.6, null]);
  const combined = combineParameters(grid, [{ parameter: a, weight: 2 }, { parameter: b, weight: 1 }],weightedArithmetic);
  assert.equal(combined.observationCount, 2);
  assert.deepEqual(combined.evaluateAt(0), { compatibility: 2/3, coverage: 1 });
  assert.deepEqual(combined.evaluateAt(1), { compatibility: 1/3, coverage: 1 });
  assert.deepEqual(combined.evaluateAt(2), { compatibility: 0.6, coverage: 1/3 });
  assert.deepEqual(combined.evaluateAt(3), { compatibility: null, coverage: 0 });
});

test('zero weights are inactive and an empty selection is not a match', () => {
  const never = { id: 'zero', grid, scoreAt: () => { throw new Error('Should not evaluate'); } };
  const combined = combineParameters(grid, [{ parameter: never, weight: 0 }]);
  assert.equal(combined.observationCount, 0);
  assert.deepEqual(combined.evaluateAt(0), { compatibility: null, coverage: null });
});

test('grid mismatches, duplicate active IDs and invalid indices are rejected', () => {
  const a = parameter('a', [1]);
  const otherGrid = new GeographicGrid({ ...grid.definition, north: 80 });
  assert.throws(() => combineParameters(grid, [{ parameter: parameter('b', [1], otherGrid), weight: 1 }]), /grid/);
  assert.throws(() => combineParameters(grid, [{ parameter: a, weight: 1 }, { parameter: a, weight: 2 }]), /Duplicate/);
  assert.throws(() => combineParameters(grid, [{ parameter: a, weight: -1 }]), RangeError);
  const c = combineParameters(grid, [{ parameter: a, weight: 1 }],weightedArithmetic);
  assert.throws(() => c.evaluateAt(-1), RangeError);
  assert.throws(() => c.evaluateAt(grid.cellCount), RangeError);
});

test('strategy remains injectable without changing parameters', () => {
  const observations = [{ parameter: parameter('a', [1]), weight: 1 }, { parameter: parameter('b', [0]), weight: 1 }];
  assert.equal(combineParameters(grid, observations,weightedArithmetic).evaluateAt(0).compatibility, 0.5);
  assert.equal(combineParameters(grid, observations).evaluateAt(0).compatibility, 0);
  assert.equal(combineParameters(grid, observations, weightedGeometric).evaluateAt(0).compatibility, 0);
});

test('independent presets and weights survive applying other observations', () => {
  const original = defaultSettings();
  const draft = draftsFrom(original);
  draft.elevation = selectPreset('elevation', draft.elevation, 'very-high-altitude');
  draft.variability = { ...selectPreset('variability', draft.variability, 'very-flat'), enabled: true, weight: '2' };
  const next = applyDrafts(draft, original, ['elevation', 'variability', 'localRelief'], 'variability');
  assert.equal(next.elevation.observation.min, 3000);
  assert.equal(next.variability.observation.max, 10);
  assert.equal(next.variability.weight, 2);
  assert.equal(next.localRelief.enabled, false);
  assert.equal(original.elevation.observation.min, 500);
  assert.equal(presetForDraft('variability', draft.variability).id, 'very-flat');
});

test('unavailable observations stay disabled; invalid active drafts fail atomically', () => {
  const original = defaultSettings();
  const draft = draftsFrom(original);
  draft.variability = { ...draft.variability, enabled: true, weight: '0' };
  const available = ['elevation', 'variability'];
  assert.throws(() => applyDrafts(draft, original, available, 'elevation'), /Weight must be positive/);
  assert.equal(original.variability.enabled, false);
  assert.equal(applyDrafts(draft, original, ['elevation'], 'elevation').variability.enabled, false);
  draft.variability.enabled = false;
  draft.variability.min = '-10';
  assert.doesNotThrow(() => applyDrafts(draft, original, available, 'elevation'));
  assert.throws(() => parseObservation('variability',draft.variability), /negative/);
});

import {importJsonPreset} from '../src/features/JsonPreset.ts';
import {defaultExtras} from '../src/features/ExtraFeatures.ts';
test('valid import ignores malformed former inspection target',()=>{
  const applied=defaultSettings(), drafts=draftsFrom(applied);
  drafts.variability.min='';
  const available=['variability','elevation'];
  const preset={schema:'geoatlas-preset-v1',name:'test',observations:[
    {id:'elevation',min:0,max:100,tolerance:20,weight:1}
  ]};
  const next=importJsonPreset(JSON.stringify(preset),drafts,defaultExtras(),available,[]);
  assert.throws(()=>parseObservation('variability',next.drafts.variability));
  const result=applyDrafts(next.drafts,applied,available);
  assert.equal(result.variability.enabled,false);
  assert.equal(result.elevation.observation.max,100);
  assert.deepEqual(applied,defaultSettings());
});
