"""Prepare a verified sRGB topsoil colour raster on the GeoAtlas grid.

First pilot: CSIRO Soil and Landscape Grid of Australia, Soil Colour Release 1.
The original file must be obtained from the publisher and verified as dry
topsoil sRGB, not a rendered screenshot or an uncertainty/subsoil layer.
"""
import argparse
import json
import math
import os
from pathlib import Path

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.enums import ColorInterp, MaskFlags
from rasterio.transform import from_bounds
from rasterio.windows import Window, from_bounds as source_window, bounds as window_bounds

from elevation import BOUNDS, WIDTH, HEIGHT, sha256
from land import write_raster

DOI = '10.25919/h5g4-qm95'
SOURCE_URL = 'https://data.csiro.au/collection/csiro:55860?tab=data'
LINEAR = np.where(np.arange(256)/255 <= 0.04045, np.arange(256)/255/12.92,
                  ((np.arange(256)/255+0.055)/1.055)**2.4)


def encode_srgb(value):
    value=np.clip(value,0,1)
    return np.rint(255*np.where(value<=0.0031308,12.92*value,
                               1.055*value**(1/2.4)-0.055)).astype(np.uint32)


def aggregate_rgb(src,width=WIDTH,height=HEIGHT,bounds=BOUNDS,tile_size=16,progress=False):
    """Mean linear RGB of valid source centres; pack rounded sRGB in Float32."""
    if (src.crs!=CRS.from_epsg(4326) or src.transform.b!=0 or src.transform.d!=0
            or src.transform.a<=0 or src.transform.e>=0 or width<=0 or height<=0
            or not 1<=tile_size<=32):
        raise ValueError('Expected north-up EPSG:4326 raster and valid target dimensions')
    if any(d!='uint8' for d in src.dtypes):
        raise ValueError('Expected explicitly encoded 8-bit RGB or indexed colour')
    if any(not np.isclose(s,1) for s in src.scales) or any(not np.isclose(o,0) for o in src.offsets):
        raise ValueError('Unexpected colour scale/offset; check publisher encoding')
    palette=None
    if src.count==1 and src.colorinterp[0]==ColorInterp.palette:
        palette=np.zeros((256,4),dtype=np.uint8)
        for key,rgba in src.colormap(1).items():
            palette[key]=rgba
        if all(MaskFlags.all_valid in m for m in src.mask_flag_enums) and not (palette[:,3]==0).any():
            raise ValueError('Source needs a documented missing-data mask')
    elif src.count not in (3,4) or tuple(src.colorinterp[:3])!=(ColorInterp.red,ColorInterp.green,ColorInterp.blue):
        raise ValueError('Expected RGB-labelled bands or a documented indexed colour TIFF')
    elif src.count==4 and src.colorinterp[3]!=ColorInterp.alpha:
        raise ValueError('Fourth band must be alpha')
    elif src.count==3 and all(MaskFlags.all_valid in m for m in src.mask_flag_enums):
        raise ValueError('Source needs a documented missing-data mask; black is not assumed missing')
    out=np.full((height,width),np.nan,dtype='<f4')
    target=from_bounds(*bounds,width,height)
    with rasterio.Env(GDAL_CACHEMAX=32*1024**2,GDAL_NUM_THREADS='1'):
        for row in range(0,height,tile_size):
            for col in range(0,width,tile_size):
                h,w=min(tile_size,height-row),min(tile_size,width-col)
                tile=Window(col,row,w,h)
                sw=source_window(*window_bounds(tile,target),transform=src.transform)
                left=max(0,math.floor(sw.col_off)-1);top=max(0,math.floor(sw.row_off)-1)
                right=min(src.width,math.ceil(sw.col_off+sw.width)+1)
                bottom=min(src.height,math.ceil(sw.row_off+sw.height)+1)
                if right<=left or bottom<=top:continue
                if (right-left)*(bottom-top)>5_000_000:
                    raise ValueError('Source window too large; reduce --tile-size')
                xs=src.transform.c+(np.arange(left,right)+0.5)*src.transform.a
                ys=src.transform.f+(np.arange(top,bottom)+0.5)*src.transform.e
                cc=np.floor((xs-target.c)/target.a+1e-10).astype(np.int32)-col
                rr=np.floor((ys-target.f)/target.e+1e-10).astype(np.int32)-row
                cx=(cc>=0)&(cc<w);ry=(rr>=0)&(rr<h)
                if not cx.any() or not ry.any():continue
                window=Window(left,top,right-left,bottom-top)
                cell=(rr[ry,None]*w+cc[None,cx])
                if palette is not None:
                    raw=src.read(1,window=window,masked=True)[np.ix_(ry,cx)]
                    rgba=palette[raw.data]
                    good=~np.ma.getmaskarray(raw)&(rgba[:,:,3]>0)
                    rgb=np.moveaxis(rgba[:,:,:3],-1,0)
                else:
                    raw=src.read([1,2,3],window=window,masked=True)[:,ry,:][:,:,cx]
                    rgb=raw.data
                    good=~np.ma.getmaskarray(raw).any(axis=0)
                    if src.count==4:
                        alpha=src.read(4,window=window)[np.ix_(ry,cx)]
                        good&=alpha>0
                ids=cell[good]
                if not ids.size:continue
                count=np.bincount(ids,minlength=h*w)
                valid=count>0
                packed=np.zeros(h*w,dtype=np.uint32)
                for k,shift in enumerate((16,8,0)):
                    sums=np.bincount(ids,weights=LINEAR[rgb[k][good]],minlength=h*w)
                    mean=np.divide(sums,count,out=np.zeros(h*w),where=valid)
                    packed|=encode_srgb(mean)<<shift
                values=np.full(h*w,np.nan,dtype='<f4')
                values[valid]=packed[valid]
                out[row:row+h,col:col+w]=values.reshape(h,w)
            if progress:print(f'Aggregated rows {min(row+tile_size,height)}/{height}',flush=True)
    return out


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir',type=Path,default=Path(os.environ.get('GEOATLAS_DATA_DIR','data')))
    parser.add_argument('--source',type=Path,required=True,help='Publisher topsoil RGB/indexed GeoTIFF')
    parser.add_argument('--confirm-topsoil-srgb',action='store_true',required=True,
                        help='Confirm the source is the licensed CSIRO dry topsoil sRGB product')
    parser.add_argument('--tile-size',type=int,default=16,choices=range(1,33),metavar='1–32')
    args=parser.parse_args()
    with rasterio.open(args.source) as src:
        if not (110<=src.bounds.left<154 and 110<src.bounds.right<=156 and
                -46<=src.bounds.bottom<-9 and -46<src.bounds.top<=-8):
            raise ValueError('Expected Australian regional source extent')
        data=aggregate_rgb(src,tile_size=args.tile_size,progress=True)
    if not np.isfinite(data).any():raise ValueError('No valid soil colour cells')
    out=args.data_dir/'processed'/'soil-colour';out.mkdir(parents=True,exist_ok=True)
    source={'name':'Malone (2024), CSIRO SLGA Soil Colour, dry topsoil; adapted by GeoAtlas; CC BY 4.0',
            'doi':DOI,'url':SOURCE_URL,'license':'CC-BY-4.0','licenseUrl':'https://creativecommons.org/licenses/by/4.0/',
            'filename':args.source.name,'sha256':sha256(args.source)}
    manifest=write_raster(out,'soil-colour.f32',data,'soil-colour-srgb-v1','RGB24',source,
        'Mean linear-light RGB of valid source centres, converted to rounded 8-bit sRGB and packed RRGGBB',
        'Australian dry topsoil estimate only. No value outside valid source coverage. Representative colour, not a colour distribution. '
        'Pixel-centre aggregation approximates angular area; lighting, wetness and road cuts can differ.')
    tmp=out/'manifest.json.part';tmp.write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8');tmp.replace(out/'manifest.json')
    print(f'Wrote {out}; valid cells: {manifest["validCells"]:,}')


if __name__=='__main__':main()
