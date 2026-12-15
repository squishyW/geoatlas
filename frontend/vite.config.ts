import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { catalogueDevelopmentPlugin } from './dev/catalogue-middleware.mjs';

export default defineConfig(({mode,command,isPreview})=>{
  const env=loadEnv(mode,process.cwd(),'GEOATLAS_');
  const catalogueDir=process.env.GEOATLAS_CATALOGUE_DIR||env.GEOATLAS_CATALOGUE_DIR||resolve('public/catalogue');
  const development=command==='serve'&&!isPreview;
  const defaultRelease=development
    ?process.env.GEOATLAS_DEV_RELEASE||env.GEOATLAS_DEV_RELEASE||'overview-v4'
    :process.env.GEOATLAS_PUBLIC_RELEASE||env.GEOATLAS_PUBLIC_RELEASE||'overview-v1';
  if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(defaultRelease))throw new Error('Invalid configured catalogue release ID');
  return {
    define:{__GEOATLAS_DEFAULT_RELEASE__:JSON.stringify(defaultRelease)},
    plugins:[react(),catalogueDevelopmentPlugin(catalogueDir)],
    base:'./',
    worker:{format:'es'},
    // All current shell assets are bundled imports. The public directory has
    // generated scientific catalogues only; never copy them into dist.
    build:{copyPublicDir:false},
    server:{host:'localhost'},
    preview:{host:'localhost'}
  };
});
