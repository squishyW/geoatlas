import {createReadStream} from 'node:fs';
import {realpath,stat} from 'node:fs/promises';
import {resolve,relative,isAbsolute,sep} from 'node:path';

const release='[A-Za-z0-9][A-Za-z0-9_-]{0,63}';
const asset='(?:catalogue\\.json|ATTRIBUTION\\.md|bundles/[a-z][a-z0-9-]*/(?:manifest\\.json|[A-Za-z0-9_-]+\\.(?:f32|u16)\\.gz))';
const route=new RegExp('^/catalogue/('+release+')/('+asset+')$');
const loopback=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);
const localHost=/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

function inside(root,target){
  const rel=relative(root,target);
  return rel!==''&&rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel);
}
function reject(res,status,message){
  res.statusCode=status;
  res.setHeader('Content-Type','text/plain; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  res.end(message);
}

// Serve only exported catalogue assets, never raw or processed source files.
// Validate the literal URL and resolved filesystem target (including symlinks).
// Same-origin loopback HTTP; .gz is an archive, not HTTP Content-Encoding.
export function catalogueMiddleware(directory){
  const root=resolve(directory);
  return async function(req,res,next){
    const path=(req.url??'').split('?')[0];
    if(path!=='/catalogue'&&!path.startsWith('/catalogue/'))return next();
    if(!loopback.has(req.socket.remoteAddress)||!localHost.test(req.headers.host??''))
      return reject(res,403,'Catalogue development server is loopback-only');
    if(req.method!=='GET'&&req.method!=='HEAD'){
      res.setHeader('Allow','GET, HEAD');
      return reject(res,405,'Method not allowed');
    }
    const match=route.exec(path);
    if(!match)return reject(res,404,'Invalid catalogue asset path');
    let target,info;
    try{
      const actualRoot=await realpath(root);
      target=await realpath(resolve(actualRoot,match[1],match[2]));
      if(!inside(actualRoot,target))return reject(res,403,'Asset outside catalogue root');
      info=await stat(target);
      if(!info.isFile())return reject(res,404,'Catalogue asset not found');
    }catch(error){
      if(error?.code==='ENOENT'||error?.code==='ENOTDIR')return reject(res,404,'Catalogue asset not found; check GEOATLAS_CATALOGUE_DIR and release');
      return reject(res,500,'Catalogue asset could not be opened');
    }
    res.setHeader('Content-Type',path.endsWith('.json')?'application/json; charset=utf-8':path.endsWith('.md')?'text/markdown; charset=utf-8':'application/gzip');
    res.setHeader('Content-Length',info.size);
    res.setHeader('Cache-Control','private, no-cache');
    res.setHeader('X-Content-Type-Options','nosniff');
    if(req.method==='HEAD')return res.end();
    const stream=createReadStream(target);
    stream.on('error',()=>{if(res.headersSent)res.destroy();else{res.removeHeader('Content-Length');reject(res,500,'Catalogue read failed');}});
    res.on('close',()=>stream.destroy());
    stream.pipe(res);
  };
}

export function catalogueDevelopmentPlugin(directory){
  const middleware=catalogueMiddleware(directory);
  return {
    name:'geoatlas-local-catalogue',
    configureServer(server){server.middlewares.use(middleware);},
    configurePreviewServer(server){server.middlewares.use(middleware);}
  };
}
