import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer,request} from 'node:http';
import {gzipSync} from 'node:zlib';
import {catalogueMiddleware} from '../dev/catalogue-middleware.mjs';

test('local catalogue transport streams archives unchanged and rejects arbitrary files',async t=>{
  const root=await mkdtemp(join(tmpdir(),'geoatlas-catalogue-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const directory=join(root,'public-release'),bundle=join(directory,'overview-v4','bundles','terrain');
  await mkdir(bundle,{recursive:true});
  const archive=gzipSync(Buffer.from('scientific fixture'));
  await writeFile(join(bundle,'elevation.f32.gz'),archive);
  await writeFile(join(bundle,'manifest.json'),'{}');
  await writeFile(join(directory,'overview-v4','catalogue.json'),'{"release":"overview-v4"}');
  await writeFile(join(root,'private.json'),'private');
  await writeFile(join(directory,'overview-v4','unlisted.txt'),'private');
  const middleware=catalogueMiddleware(directory);
  const server=createServer((req,res)=>{void middleware(req,res,()=>{res.statusCode=404;res.end('shell');});});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const prefix='/catalogue/overview-v4/';
  const get=async(path,options)=>fetch(base+path,options);
  const response=await get(prefix+'bundles/terrain/elevation.f32.gz');
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-encoding'),null);
  assert.equal(response.headers.get('content-length'),String(archive.length));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),archive);
  assert.deepEqual(await (await get(prefix+'catalogue.json')).json(),{release:'overview-v4'});
  const head=await get(prefix+'bundles/terrain/elevation.f32.gz',{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal((await head.arrayBuffer()).byteLength,0);
  assert.equal((await get(prefix+'catalogue.json',{method:'POST'})).status,405);
  for(const path of [prefix+'unlisted.txt',prefix+'bundles/terrain/missing.f32.gz',prefix+'%2e%2e/private.json','/catalogue/absent/catalogue.json'])
    assert.equal((await get(path)).status,404);
  const external=await new Promise((resolve,reject)=>{
    const req=request(base+prefix+'catalogue.json',{headers:{Host:'external.example'}},res=>{res.resume();resolve(res.statusCode);});
    req.on('error',reject);req.end();
  });
  assert.equal(external,403);
  // Symlink creation can be unavailable on Windows without privileges.
  try{await symlink(join(root,'private.json'),join(bundle,'private.f32.gz'),'file');}
  catch(error){if(!['EPERM','EACCES','ENOSYS'].includes(error.code))throw error;return;}
  assert.equal((await get(prefix+'bundles/terrain/private.f32.gz')).status,403);
});
