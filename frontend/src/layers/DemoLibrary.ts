import {GLOBAL_GRID} from '../grid/GridDefinition.ts';
import {EXTRA_IDS,EXTRA_FEATURES,type ExtraId} from '../features/ExtraFeatures.ts';
import {FEATURES,feature,type FeatureId} from '../features/FeatureRegistry.ts';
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
  return {land,elevation,variability,localRelief:variability*3,
    precipitation:80+2600*wet,temperature:clamp(12+24*wave-0.003*elevation,-80,60),
    treeCover,bareCover,grassCover,cropCover,needleleafForest,broadleafForest,evergreenNeedleleaf,deciduousNeedleleaf,evergreenBroadleaf,deciduousBroadleaf,mixedForest};
}
function generatedRaster(id:string,unit:string,values:Float32Array,validCells:number):ScalarRaster{
  return {values,manifest:{id,unit,grid:GLOBAL_GRID.definition,file:'in-memory-demo.f32',
    bytes:values.byteLength,sha256:'not-applicable-in-memory-demo',validCells,
    sourceName:DEMO_SOURCE,limitations:'Deterministic synthetic test values; never use for real geographical inference.'}};
}
export function createDemoLibrary():DatasetStore{
  const arrays=Object.fromEntries(FEATURES.map(id=>[id,new Float32Array(GLOBAL_GRID.cellCount)])) as Record<FeatureId,Float32Array>;
  const extras=Object.fromEntries(EXTRA_IDS.map(id=>[id,new Float32Array(GLOBAL_GRID.cellCount).fill(NaN)])) as Record<ExtraId,Float32Array>;
  const extraCounts=Object.fromEntries(EXTRA_IDS.map(id=>[id,0])) as Record<ExtraId,number>;
  const land=new Float32Array(GLOBAL_GRID.cellCount);
  const {width,height,north,west}=GLOBAL_GRID.definition;
  let landCount=0,climateCount=0;
  const plants=EXTRA_IDS.filter(id=>id!=='soilColour');
  for(let row=0;row<height;row++){
    const lat=north-(row+0.5)*GLOBAL_GRID.latitudeStep;
    for(let col=0;col<width;col++){
      const lon=west+(col+0.5)*GLOBAL_GRID.longitudeStep;
      const i=row*width+col,v=demoSample(lat,lon);
      land[i]=v.land;
      landCount+=v.land;
      // A deliberately missing rectangle tests evidence coverage and unknown handling.
      const climateKnown=v.land===1&&!(lon>20&&lon<40&&lat>10&&lat<30);
      if(climateKnown)climateCount++;
      for(const id of FEATURES) arrays[id][i]=v.land&&((id!=='precipitation'&&id!=='temperature')||climateKnown)?v[id]:NaN;
      if(v.land){
        // Artificial colours and occurrence patterns deliberately unrelated to geography.
        const red=Math.round(85+125*(1-v.precipitation/3000));
        const green=Math.round(55+120*v.treeCover/100);
        const blue=Math.round(35+90*v.variability/400);
        extras.soilColour[i]=(red<<16)|(green<<8)|blue;
        extraCounts.soilColour++;
        for(let j=0;j<plants.length;j++){
          const id=plants[j];
          if(Math.sin((j+2)*lon*Math.PI/180+(j+1)*lat*Math.PI/180)>0.88){
            extras[id][i]=1;extraCounts[id]++;
          }
        }
      }
    }
  }
  const rasters=new Map<string,ScalarRaster>();
  for(const id of FEATURES){
    const f=feature(id);
    const raster=generatedRaster(f.datasetIds[0],f.unit,arrays[id],id==='precipitation'||id==='temperature'?climateCount:landCount);
    rasters.set(raster.manifest.id,raster);
  }
  for(const id of EXTRA_IDS){const f=EXTRA_FEATURES[id];rasters.set(f.id,generatedRaster(f.id,f.unit,extras[id],extraCounts[id]));}
  rasters.set(LAND_FRACTION_ID,generatedRaster(LAND_FRACTION_ID,'1',land,GLOBAL_GRID.cellCount));
  return {rasters,kind:'demo'};
}
