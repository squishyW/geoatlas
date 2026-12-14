"""Aggregate mapped forest classes from one LC100 discrete classification TIFF."""
import argparse
import json
import math
import os
from pathlib import Path

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.transform import from_bounds
from rasterio.windows import Window, from_bounds as source_window, bounds as window_bounds

from elevation import BOUNDS, WIDTH, HEIGHT, sha256
from land import write_raster
from land_cover import BASE, download, verify, dataset_id

FILENAME = 'PROBAV_LC100_global_v3.0.1_2019-nrt_Discrete-Classification-map_EPSG-4326.tif'
URL = BASE + FILENAME + '?download=1'
MD5 = '6898fbe3fb46a1110cd65e3a81ed7624'
TYPES = {
    'evergreen-needleleaf': (111, 121),
    'evergreen-broadleaf': (112, 122),
    'deciduous-needleleaf': (113, 123),
    'deciduous-broadleaf': (114, 124),
    'mixed-forest': (115, 125),
}
GROUPS = {'needleleaf-forest': ('evergreen-needleleaf', 'deciduous-needleleaf'),
          'broadleaf-forest': ('evergreen-broadleaf', 'deciduous-broadleaf')}
# 0 = known nonforest land; 1..5 = forest classes; 6 = missing, water,
# unknown or unclassified forest type. Unknown must not be interpreted as absence.
LUT = np.full(256, 7, dtype='uint8')
LUT[[20, 30, 40, 50, 60, 70, 90, 100]] = 0
for i, codes in enumerate(TYPES.values(), 1):
    LUT[list(codes)] = i
LUT[[0, 80, 116, 126, 200, 255]] = 6


def aggregate_forest(src, width=WIDTH, height=HEIGHT, bounds=BOUNDS, tile_size=16, progress=False):
    """Regional share of classified terrestrial pixel centres, not canopy cover.

    Each source centre is assigned to exactly one target cell. Class codes
    are never averaged; a small per-window histogram counts each type.
    """
    if (src.crs != CRS.from_epsg(4326) or src.count != 1 or src.dtypes[0] != 'uint8'
            or src.transform.b != 0 or src.transform.d != 0
            or src.transform.a <= 0 or src.transform.e >= 0
            or src.nodata not in (None, 0, 255)
            or not np.isclose(src.scales[0], 1) or not np.isclose(src.offsets[0], 0)):
        raise ValueError('Expected north-up single-band uint8 LC100 discrete classification')
    if width <= 0 or height <= 0 or not 1 <= tile_size <= 32:
        raise ValueError('Invalid target dimensions or tile size (1–32)')
    target = from_bounds(*bounds, width, height)
    output = {key: np.full((height,width),np.nan,dtype='<f4') for key in (*TYPES,*GROUPS)}
    with rasterio.Env(GDAL_CACHEMAX=32*1024**2, GDAL_NUM_THREADS='1'):
        for row in range(0,height,tile_size):
            for col in range(0,width,tile_size):
                h,w=min(tile_size,height-row),min(tile_size,width-col)
                tile=Window(col,row,w,h)
                sw=source_window(*window_bounds(tile,target),transform=src.transform)
                left=max(0,math.floor(sw.col_off)-1)
                top=max(0,math.floor(sw.row_off)-1)
                right=min(src.width,math.ceil(sw.col_off+sw.width)+1)
                bottom=min(src.height,math.ceil(sw.row_off+sw.height)+1)
                if right<=left or bottom<=top:
                    continue
                if (right-left)*(bottom-top)>12_000_000:
                    raise ValueError('Source window too large; reduce --tile-size')
                # Use the same global coordinate calculation for every tile.
                xs=src.transform.c+(np.arange(left,right)+0.5)*src.transform.a
                ys=src.transform.f+(np.arange(top,bottom)+0.5)*src.transform.e
                cc=np.floor((xs-target.c)/target.a+1e-10).astype(np.int32)-col
                rr=np.floor((ys-target.f)/target.e+1e-10).astype(np.int32)-row
                cx=(cc>=0)&(cc<w)
                ry=(rr>=0)&(rr<h)
                if not cx.any() or not ry.any():
                    continue
                raw=src.read(1,window=Window(left,top,right-left,bottom-top),masked=True).filled(255)
                groups=LUT[raw[np.ix_(ry,cx)]]
                if (groups==7).any():
                    raise ValueError('Unexpected discrete classification code')
                cell=rr[ry,None]*w+cc[None,cx]
                counts=np.bincount((cell*7+groups).ravel(),minlength=h*w*7).reshape(h,w,7)
                denominator=counts[:,:,:6].sum(axis=2)
                valid=denominator>0
                for i,key in enumerate(TYPES,1):
                    result=np.full((h,w),np.nan,dtype='<f4')
                    np.divide(counts[:,:,i]*100.0,denominator,out=result,where=valid)
                    output[key][row:row+h,col:col+w]=result
                for key,(a,b) in GROUPS.items():
                    output[key][row:row+h,col:col+w]=np.minimum(100,output[a][row:row+h,col:col+w]+output[b][row:row+h,col:col+w])
            if progress:
                print(f'Aggregated rows {min(row+tile_size,height)}/{height}',flush=True)
    return output


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir',type=Path,default=Path(os.environ.get('GEOATLAS_DATA_DIR','data')))
    parser.add_argument('--source',type=Path,help='Existing original Zenodo classification TIFF')
    parser.add_argument('--tile-size',type=int,choices=range(1,33),default=16,metavar='1–32')
    args=parser.parse_args()
    path=args.source or args.data_dir/'raw'/'land-cover'/FILENAME
    if args.source:
        verify(path,MD5)
    else:
        download(path,URL,MD5)
    with rasterio.open(path) as src:
        if (abs(src.bounds.left+180)>0.02 or abs(src.bounds.right-180)>0.02
                or src.bounds.top<78 or src.bounds.bottom>-59
                or not all(0.0007<v<0.0012 for v in src.res)):
            raise ValueError('Expected original near-global LC100 grid')
        print(f'{src.width} x {src.height}; nodata {src.nodata}; aggregating forest classes',flush=True)
        rasters=aggregate_forest(src,tile_size=args.tile_size,progress=True)
    digest=sha256(path)
    for key,data in rasters.items():
        if not np.isfinite(data).any():
            raise ValueError('No classified terrestrial cells')
        codes=TYPES[key] if key in TYPES else tuple(c for member in GROUPS[key] for c in TYPES[member])
        source={'name':'Copernicus LC100 v3.0.1 (2019), discrete land cover adapted by GeoAtlas; CC BY 4.0',
                'url':URL,'sha256':digest,'publishedMD5':MD5,'doi':'10.5281/zenodo.3939050',
                'license':'CC-BY-4.0','licenseUrl':'https://creativecommons.org/licenses/by/4.0/',
                'year':2019,'resolution':'100 m','classCodes':list(codes),
                'citation':'Buchhorn et al. (2020), Copernicus Global Land Service: Land Cover 100m: collection 3: epoch 2019: Globe, V3.0.1'}
        out=args.data_dir/'processed'/key
        out.mkdir(parents=True,exist_ok=True)
        manifest=write_raster(out,key+'.f32',data,dataset_id(key),'%',source,
            'Percentage of classified terrestrial source pixel centres in selected open/closed forest classes; angular grid',
            'Regional mapped forest class share, not canopy percentage, species presence, or roadside visibility. '
            'Water, missing, and unclassified forest type are excluded from denominator; no known terrestrial pixels means unknown. '
            'Mixed forest is separate and not attributed to broadleaf or needleleaf. Centre counting approximates angular area.')
        tmp=out/'manifest.json.part'
        tmp.write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
        tmp.replace(out/'manifest.json')
        print(f'Wrote {out}; valid cells: {manifest["validCells"]:,}',flush=True)


if __name__=='__main__':
    main()
