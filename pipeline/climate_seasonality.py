"""Prepare CHELSA v2.1 climate seasonality and dry-month clues."""
import argparse
import json
import os
from pathlib import Path
import shutil
from urllib.request import urlopen
import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling
from elevation import WIDTH, HEIGHT, BOUNDS, sha256
from land import write_raster
from temperature import aggregate_temperature, effective_nodata

BASE='https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010/bio/'
TEMPERATURE_EXTREMES={'warmest-month-temperature','coldest-month-temperature'}
LAYERS={
    'warmest-month-temperature':('bio5','°C','Mean daily maximum temperature of warmest month',70),
    'coldest-month-temperature':('bio6','°C','Mean daily minimum temperature of coldest month',70),
    'temperature-range':('bio7','°C','Annual temperature range',150),
    'precipitation-seasonality':('bio15','%','Monthly precipitation coefficient of variation times 100',400),
    'driest-month':('bio14','mm/month','Precipitation in driest climatological month',6553.5),
}


def aggregate(source, maximum, width=WIDTH,height=HEIGHT,bounds=BOUNDS):
    if source.crs!=CRS.from_epsg(4326) or source.count!=1:
        raise ValueError('Expected single-band EPSG:4326 CHELSA')
    scale,offset=source.scales[0],source.offsets[0]
    if not np.isclose(scale,0.1) or not np.isclose(offset,0):
        raise ValueError(f'Unexpected scale/offset {scale}, {offset}; inspect publisher metadata before conversion')
    data=np.full((height,width),np.nan,dtype='<f4')
    reproject(source=rasterio.band(source,1),destination=data,
        src_nodata=source.nodata,dst_nodata=np.nan,dst_crs=CRS.from_epsg(4326),
        dst_transform=from_bounds(*bounds,width,height),resampling=Resampling.average,
        warp_mem_limit=128,num_threads=2)
    data*=np.float32(scale)
    valid=data[np.isfinite(data)]
    if not len(valid) or np.isinf(data).any() or np.any((valid<0)|(valid>maximum+0.01)):
        raise ValueError('Unexpected physical values; inspect scale and nodata')
    return data


def obtain_bio(root,bio):
    filename=f'CHELSA_{bio}_1981-2010_V.2.1.tif'
    path=root/'raw'/'climate'/filename
    url=BASE+filename
    if not path.exists():
        path.parent.mkdir(parents=True,exist_ok=True)
        tmp=path.with_suffix('.part')
        try:
            print(f'Downloading {filename}',flush=True)
            with urlopen(url,timeout=120) as response,tmp.open('wb') as out:
                shutil.copyfileobj(response,out,length=1024*1024)
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)
    return path,url


def prepare(root,key):
    bio,unit,label,maximum=LAYERS[key]
    path,url=obtain_bio(root,bio)
    filename=path.name
    with rasterio.open(path) as src:
        print(f'{filename}: {src.width} x {src.height}; dtype={src.dtypes[0]}; scale={src.scales[0]}; offset={src.offsets[0]}; nodata={src.nodata}; masks={src.mask_flag_enums[0]}',flush=True)
        if not (np.isclose(src.res[0],1/120,atol=1e-8) and np.isclose(src.res[1],1/120,atol=1e-8)
                and abs(src.bounds.left+180)<0.02 and abs(src.bounds.right-180)<0.02
                and src.bounds.top>80 and src.bounds.bottom<-55):
            raise ValueError('Expected near-global original CHELSA 30 arc-second grid')
        data=aggregate_temperature(src) if key in TEMPERATURE_EXTREMES else aggregate(src,maximum)
        if not np.isfinite(data).any():
            raise ValueError('No valid CHELSA cells')
        source={'name':f'CHELSA v2.1 {bio.upper()} (1981–2010)','url':url,'sha256':sha256(path),
            'reference':'https://www.chelsa-climate.org/datasets/chelsa_bioclim',
            'baseline':'1981–2010','resolution':'30 arc-seconds',
            'scale':src.scales[0],'offset':src.offsets[0],'dtype':src.dtypes[0],
            'nodata':src.nodata,'maskFlags':[f.name for f in src.mask_flag_enums[0]]}
        if key in TEMPERATURE_EXTREMES:
            source['effectiveNodata']=effective_nodata(src)
    out=root/'processed'/key
    out.mkdir(parents=True,exist_ok=True)
    m=write_raster(out,key+'.f32',data,f'chelsa-v2.1-{bio}-1981-2010',unit,source,
        'GDAL overlap-weighted mean of valid encoded samples; scale and offset applied once' if key in TEMPERATURE_EXTREMES else
        'GDAL overlap-weighted mean of valid encoded samples, scale applied once',
        f'{label}; modelled climatological normal, not current weather. '
        'Averaging local indices is not recalculating the index from monthly regional means. ' +
        ('Source gaps remain unknown; encoded zero is excluded when no validity metadata exists.' if key in TEMPERATURE_EXTREMES else
         'Source-declared gaps remain unknown; unmarked samples treated as valid.'))
    tmp=out/'manifest.json.part'
    tmp.write_text(json.dumps(m,indent=2)+'\n',encoding='utf-8')
    tmp.replace(out/'manifest.json')
    print(f'Wrote {out}; valid {m["validCells"]:,}; range {np.nanmin(data):.2f}–{np.nanmax(data):.2f} {unit}',flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir',type=Path,default=Path(os.environ.get('GEOATLAS_DATA_DIR','data')))
    parser.add_argument('--layers',nargs='+',choices=LAYERS,default=['temperature-range','precipitation-seasonality','driest-month'])
    args=parser.parse_args()
    for key in args.layers:
        prepare(args.data_dir,key)


if __name__=='__main__':
    main()
