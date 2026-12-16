import test from 'node:test';
import assert from 'node:assert/strict';
import {GeographicGrid} from '../src/grid/GridDefinition.ts';
import {analytical} from '../src/engine/Analytical.ts';

function fixture(columns,rows=1){
  const width=columns[0].length/rows;
  const grid=new GeographicGrid({id:'fixture',crs:'EPSG:4326',west:0,east:width,south:0,north:rows,width,height:rows});
  const applied=columns.map((values,k)=>({id:String(k),weight:k+1,
    parameter:{grid,id:String(k),scoreAt:i=>values[i]}}));
  return {grid,applied,eligibility:()=> 'inside',minimumCoverage:0};
}
test('analytical inspection keeps eligibility, missing scores and zero distinct',()=>{
  const input=fixture([[0,null,1,1]]);
  input.eligibility=i=>['inside','inside','unknown','outside'][i];
  const {inspect}=analytical(input,'geometric');
  const at=i=>inspect(input.grid.cellToCoordinate(0,i));
  assert.equal(at(0).zero,true);
  assert.equal(at(1).zero,null);
  assert.equal(at(1).coverage,0);
  assert.equal(at(2).status,'unknown');
  assert.equal(at(3).status,'outside');
  assert.equal(at(3).coverage,null);
  assert.equal(inspect(null),null);
});
