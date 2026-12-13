"""Prepare browser-readable numerical detail rasters. No running server required."""
import argparse
import json
import os
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import rasterize, bounds as geometry_bounds
from rasterio.windows import Window, bounds as window_bounds

from detail_server import SPECS, RAW_ID, LAND_ID, PRECIPITATION_ID, TEMPERATURE_ID, check_source
from land import read_land
from temperature import effective_nodata

NAMES = {LAND_ID: 'detail-elevation.tif', PRECIPITATION_ID: 'detail-precipitation.tif',
         TEMPERATURE_ID: 'detail-temperature.tif'}
MASK_NAME = 'detail-land.tif'
STD_NAME = 'detail-variability-10km.tif'
EARTH_KM = 6371.0088
HALF_KM = 5.0


def profile(src, dtype, nodata):
    return dict(driver='GTiff', width=src.width, height=src.height, count=1,
                crs='EPSG:4326', transform=src.transform, dtype=dtype, nodata=nodata,
                tiled=True, blockxsize=256, blockysize=256, compress='DEFLATE',
                predictor=3 if dtype == 'float32' else 1, BIGTIFF='IF_SAFER')


def source_values(src, window, identifier):
    raw = src.read(1, window=window, masked=True).astype('float32').filled(np.nan)
    if identifier == TEMPERATURE_ID and effective_nodata(src) == 0:
        raw[raw == 0] = np.nan
    if identifier in (PRECIPITATION_ID, TEMPERATURE_ID):
        raw *= np.float32(src.scales[0])
        raw += np.float32(src.offsets[0])
        if identifier == TEMPERATURE_ID:
            raw[(raw < -100) | (raw > 70)] = np.nan
        else:
            raw[raw < 0] = np.nan
    raw[~np.isfinite(raw)] = np.nan
    return raw


def mask_window(src, window, indexed):
    west, south, east, north = window_bounds(window, src.transform)
    shapes = [g for (w,s,e,n),g in indexed if w <= east and e >= west and s <= north and n >= south]
    shape = (int(window.height), int(window.width))
    if not shapes:
        return np.zeros(shape, dtype='uint8')
    return rasterize(shapes, out_shape=shape, transform=src.window_transform(window),
                     fill=0, default_value=1, dtype='uint8', all_touched=False, skip_invalid=False)


def prepare(data_dir, output, indexed):
    for identifier, name in NAMES.items():
        folder, filename, _, _, _ = SPECS[identifier]
        path = data_dir / 'raw' / folder / filename
        if not path.is_file():
            raise FileNotFoundError(path)
        target = output / name
        tmp = target.with_suffix('.part.tif')
        mask_tmp = output / 'detail-land.part.tif'
        with rasterio.open(path) as src:
            check_source(src, identifier)
            with rasterio.open(tmp, 'w', **profile(src, 'float32', np.nan)) as dst:
                mask_dst = rasterio.open(mask_tmp, 'w', **profile(src, 'uint8', None)) if identifier == LAND_ID else None
                try:
                    # Full-width strips aligned to tile rows: bounded RAM, no per-pixel file opens.
                    for row in range(0, src.height, 256):
                        window = Window(0,row,src.width,min(256,src.height-row))
                        values = source_values(src,window,identifier)
                        if mask_dst is not None:
                            mask = mask_window(src,window,indexed)
                            mask_dst.write(mask,1,window=window)
                            values[mask == 0] = np.nan
                        dst.write(values,1,window=window)
                        print(f'{name}: {row+int(window.height)}/{src.height}',flush=True)
                finally:
                    if mask_dst is not None:
                        mask_dst.close()
        tmp.replace(target)
        if identifier == LAND_ID:
            mask_tmp.replace(output / MASK_NAME)


def rect_sum(integral, top, bottom, left, right):
    return integral[bottom,right]-integral[top,right]-integral[bottom,left]+integral[top,left]


def integral_array(a):
    result = np.zeros((a.shape[0]+1,a.shape[1]+1),dtype=np.float64)
    result[1:,1:] = np.cumsum(np.cumsum(a,axis=0,dtype=np.float64),axis=1,dtype=np.float64)
    return result


def fixed_std(values, land, row0, row_count, latitudes, angular_step, half_km=HALF_KM):
    """Fixed approximate physical square, centered at each native pixel; wrap longitude.
    values/land include north/south halo. row0 indexes first requested row in the strip.
    """
    if values.shape != land.shape or values.ndim != 2 or len(latitudes) != row_count:
        raise ValueError('Invalid terrain strip')
    km = EARTH_KM * np.radians(angular_step)
    dy = int(np.floor(half_km/km))
    radii = [int(np.floor(half_km/(km*np.cos(np.radians(lat))))) if abs(lat)<=85.05113 else 0 for lat in latitudes]
    pad = max(radii, default=0)
    if pad >= values.shape[1]//2:
        raise ValueError('Terrain window too wide for raster')
    finite = np.isfinite(values) & (land != 0)
    v = np.where(finite,values,0).astype(np.float64)
    def padded(a):
        return np.pad(a,((0,0),(pad,pad)),mode='wrap') if pad else a
    counts, lands, sums, squares = [integral_array(padded(a)) for a in (finite,land!=0,v,v*v)]
    width=values.shape[1]
    cols=np.arange(width)+pad
    out=np.full((row_count,width),np.nan,dtype='<f4')
    for i,lat in enumerate(latitudes):
        if abs(lat)>85.05113:
            continue
        r=row0+i
        top=max(0,r-dy)
        bottom=min(values.shape[0],r+dy+1)
        dx=radii[i]
        left,right=cols-dx,cols+dx+1
        n=rect_sum(counts,top,bottom,left,right)
        l=rect_sum(lands,top,bottom,left,right)
        ok=(land[r]!=0)&(n>=4)&(2*n>=l)
        if not ok.any():
            continue
        mean=rect_sum(sums,top,bottom,left,right)[ok]/n[ok]
        var=rect_sum(squares,top,bottom,left,right)[ok]/n[ok]-mean*mean
        out[i,ok]=np.sqrt(np.maximum(var,0))
    return out


def prepare_std(output):
    path=output/NAMES[LAND_ID]
    tmp=output/'detail-variability-10km.part.tif'
    with rasterio.open(path) as src, rasterio.open(output/MASK_NAME) as mask:
        step=abs(src.transform.e)
        halo=int(np.floor(HALF_KM/(EARTH_KM*np.radians(step))))
        with rasterio.open(tmp,'w',**profile(src,'float32',np.nan)) as dst:
            for row in range(0,src.height,32):
                n=min(32,src.height-row)
                start=max(0,row-halo)
                end=min(src.height,row+n+halo)
                window=Window(0,start,src.width,end-start)
                v=src.read(1,window=window)
                land=mask.read(1,window=window)
                lats=src.transform.f+(np.arange(row,row+n)+0.5)*src.transform.e
                data=fixed_std(v,land,row-start,n,lats,step)
                dst.write(data,1,window=Window(0,row,src.width,n))
                if row%256==0:
                    print(f'{STD_NAME}: {row+n}/{src.height}',flush=True)
    tmp.replace(output/STD_NAME)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir',type=Path,default=Path(os.environ.get('GEOATLAS_DATA_DIR','data')))
    parser.add_argument('--terrain-std',action='store_true',help='Also compute experimental fixed physical neighbourhood std')
    args=parser.parse_args()
    output=args.data_dir/'processed'/'detail'
    output.mkdir(parents=True,exist_ok=True)
    path=args.data_dir/'raw'/'land'/'ne_10m_land.geojson'
    if not path.is_file():
        raise FileNotFoundError('Run land.py first to obtain the pinned land polygons')
    indexed=[(geometry_bounds(g),g) for g in read_land(path)]
    prepare(args.data_dir,output,indexed)
    if args.terrain_std:
        prepare_std(output)
    print(f'Detail rasters ready: {output}',flush=True)


if __name__=='__main__':
    main()
