import test from 'node:test';
import assert from 'node:assert/strict';
import {checkImporter} from '../src/features/ImportHint.ts';

test('known file types point to the right workspace and never replace validation',()=>{
  const targets={preset:'Import JSON preset',scene:'Scene reasoning',session:'Open session JSON'};
  for(const kind of Object.keys(targets)){
    for(const version of kind==='session'?[1,2]:[1]){
      const source='\uFEFF'+JSON.stringify({schema:'geoatlas-'+kind+'-v'+version});
      for(const target of Object.keys(targets)){
        if(kind===target)assert.equal(checkImporter(source,target),source);
        else assert.throws(()=>checkImporter(source,target),new RegExp(targets[kind]));
      }
    }
  }
  for(const source of ['{','null','{"schema":"geoatlas-session-v99"}']){
    assert.equal(checkImporter(source,'preset'),source);
  }
});
