import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { catalogueDevelopmentPlugin } from './dev/catalogue-middleware.mjs';

export default defineConfig(({mode})=>{
  const env=loadEnv(mode,process.cwd(),'GEOATLAS_');
  const catalogueDir=process.env.GEOATLAS_CATALOGUE_DIR||env.GEOATLAS_CATALOGUE_DIR||resolve('public/catalogue');
  return {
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
