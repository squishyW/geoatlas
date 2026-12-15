import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchBand,matchLabel,formatInspectorScore,groupInspectorClues,groupInspectorValues} from '../src/features/InspectorPresentation.ts';
test('match bands separate zero, unknown, partial and strong scores',()=>{
  assert.equal(matchBand(null),'unknown');assert.equal(matchLabel(null),'Unknown');assert.equal(matchLabel(0),'No match');
  assert.equal(matchBand(.499),'weak');assert.equal(matchBand(.5),'partial');assert.equal(matchBand(.799),'partial');assert.equal(matchBand(.8),'strong');
  assert.equal(matchLabel(1),'Full match');assert.equal(formatInspectorScore(.0001),'<0.001');assert.equal(formatInspectorScore(.9999),'>0.999');assert.equal(formatInspectorScore(0),'0.000');
});
test('clues are sorted without mutating applied evidence',()=>{
  const clues=[{id:'a',score:1,weight:1},{id:'b',score:null,weight:3},{id:'c',score:.3,weight:2},{id:'d',score:0,weight:1},{id:'e',score:.65,weight:1}];
  const before=structuredClone(clues);
  assert.deepEqual(groupInspectorClues(clues).map(g=>[g.band,g.clues.map(c=>c.id)]),[['weak',['d','c']],['partial',['e']],['strong',['a']],['unknown',['b']]]);
  assert.deepEqual(clues,before);assert.deepEqual(groupInspectorClues([]),[]);
});
test('inventory distinguishes unloaded, missing and known zero',()=>{
  const row=(id,category,status,value)=>({id,label:id,category,status,value});
  const values=[row('relief','Terrain','known','0 m'),row('height','Terrain','unloaded','Not loaded'),row('precipitation','Climate','missing','No data'),row('temperature','Climate','known','0 °C')];
  assert.deepEqual(groupInspectorValues(values).map(({category,known,missing,unloaded})=>({category,known,missing,unloaded})),[
    {category:'Terrain',known:1,missing:0,unloaded:1},{category:'Climate',known:1,missing:1,unloaded:0}]);
});
