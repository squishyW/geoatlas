"""Derive winter-versus-summer rainfall preference from CHELSA BIO18 and BIO19."""
import argparse
import json
import os
from pathlib import Path
import numpy as np
import rasterio
from elevation import WIDTH, HEIGHT, BOUNDS, sha256
from land import write_raster
from climate_seasonality import obtain_bio, aggregate

FOLDER='seasonal-rainfall-preference'
DATASET_ID='chelsa-v2.1-bio18-bio19-seasonal-rainfall-preference-v1'

def rainfall_preference(warm,cold):
    """Ratio of regional quarter means; never interpret a zero total as balanced."""
    if warm.shape!=cold.shape:
        raise ValueError('Mismatched seasonal rainfall grids')
    valid=np.isfinite(warm)&np.isfinite(cold)&(warm>=0)&(cold>=0)
    total=warm+cold
    valid &= np.isfinite(total)&(total>0)
    result=np.full(warm.shape,np.nan,dtype='<f4')
    np.divide(cold-warm,total,out=result,where=valid)
    return result

def source_metadata(src,path,url,bio):
    return {'variable':bio.upper(),'url':url,'sha256':sha256(path),
            'scale':src.scales[0],'offset':src.offsets[0],'dtype':src.dtypes[0],
            'nodata':src.nodata,'maskFlags':[f.name for f in src.mask_flag_enums[0]]}

def aggregate_pair(warm,cold,width=WIDTH,height=HEIGHT,bounds=BOUNDS):
    if (warm.width,warm.height,warm.crs,warm.transform)!=(cold.width,cold.height,cold.crs,cold.transform):
        raise ValueError('BIO18 and BIO19 must have identical source grid geometry')
    # Both precipitation fields use the same validated scale and no offset.
    # As in the existing CHELSA precipitation pipeline, retain true zeros.
    w=aggregate(warm,6553.5,width,height,bounds)
    c=aggregate(cold,6553.5,width,height,bounds)
    return rainfall_preference(w,c)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir',type=Path,default=Path(os.environ.get('GEOATLAS_DATA_DIR','data')))
    args=parser.parse_args()
    wp,wu=obtain_bio(args.data_dir,'bio18')
    cp,cu=obtain_bio(args.data_dir,'bio19')
    with rasterio.open(wp) as warm,rasterio.open(cp) as cold:
        for bio,src in [('BIO18',warm),('BIO19',cold)]:
            print(f'{bio}: {src.width} x {src.height}; dtype={src.dtypes[0]}; scale={src.scales[0]}; offset={src.offsets[0]}; nodata={src.nodata}; masks={src.mask_flag_enums[0]}',flush=True)
            if not (np.isclose(src.res[0],1/120,atol=1e-8) and np.isclose(src.res[1],1/120,atol=1e-8)
                    and abs(src.bounds.left+180)<0.02 and abs(src.bounds.right-180)<0.02
                    and src.bounds.top>80 and src.bounds.bottom<-55):
                raise ValueError('Expected near-global original CHELSA 30 arc-second grid')
        data=aggregate_pair(warm,cold)
        source={'name':'CHELSA v2.1 BIO18/BIO19 (1981–2010), seasonal rainfall preference derived by GeoAtlas',
                'reference':'https://www.chelsa-climate.org/datasets/chelsa_bioclim',
                'baseline':'1981–2010','resolution':'30 arc-seconds',
                'warmestQuarter':source_metadata(warm,wp,wu,'bio18'),
                'coldestQuarter':source_metadata(cold,cp,cu,'bio19')}
    valid=data[np.isfinite(data)]
    if not valid.size or np.any((valid<-1)|(valid>1)):
        raise ValueError('Invalid seasonal rainfall preference values')
    out=args.data_dir/'processed'/FOLDER
    out.mkdir(parents=True,exist_ok=True)
    m=write_raster(out,FOLDER+'.f32',data,DATASET_ID,'1',source,
        'GDAL overlap-weighted mean of each quarter precipitation raster, decoded once; (cold-warm)/(cold+warm) of regional means',
        'Dimensionless contrast of mean monthly precipitation in the warmest and coldest quarters, not fixed calendar seasons or a climate classification. '
        'Both regional means must be valid and their sum positive; zero total is unknown. '
        'Source-declared gaps are excluded independently; unmarked zeros are retained as in the other CHELSA precipitation layers. '
        'If source validity footprints differ, regional means can represent different valid samples. Coarse land domain masks ocean in the app. '
        'Dry places with small nonzero rainfall can still have extreme ratios; combine with annual rainfall. Modelled 1981–2010 normal.')
    tmp=out/'manifest.json.part'
    tmp.write_text(json.dumps(m,indent=2)+'\n',encoding='utf-8')
    tmp.replace(out/'manifest.json')
    print(f'Wrote {out}; valid {valid.size:,}; range {valid.min():.4f} to {valid.max():.4f}',flush=True)

if __name__=='__main__':
    main()
