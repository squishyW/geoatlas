"""Approximate spherical distance to Natural Earth mapped coastline."""
import argparse
import json
import os
from pathlib import Path
import shutil
from urllib.request import urlopen

import numpy as np
from scipy.spatial import cKDTree
from elevation import WIDTH, HEIGHT, sha256
from land import write_raster

URL = ('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/'
       'v5.1.2/geojson/ne_10m_coastline.geojson')
RADIUS_KM = 6371.0088
MAX_STEP_KM = 5.0


def xyz(lon, lat):
    lon, lat = np.deg2rad(lon), np.deg2rad(lat)
    return np.stack((np.cos(lat)*np.cos(lon), np.cos(lat)*np.sin(lon), np.sin(lat)), axis=-1)


def sampled_coast(data, max_step=MAX_STEP_KM):
    if data.get('type') != 'FeatureCollection' or not np.isfinite(max_step) or max_step <= 0:
        raise ValueError('Expected coastline FeatureCollection and positive step')
    points = []
    for f in data['features']:
        g = f['geometry']
        if g['type'] not in ('LineString', 'MultiLineString'):
            raise ValueError('Expected coastline lines')
        lines = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']
        for line in lines:
            p = np.asarray(line, dtype=float)
            if p.ndim != 2 or p.shape[1] != 2 or len(p) < 2 or not np.isfinite(p).all() or np.any(np.abs(p) > [180.000001,90.000001]):
                raise ValueError('Invalid coastline coordinates')
            for a,b in zip(p[:-1],p[1:]):
                dx = (b[0]-a[0]+180)%360-180
                dy = b[1]-a[1]
                # Conservative angular length bound; spacing <= max_step on sphere.
                n = max(1,int(np.ceil(np.hypot(dx,dy)*np.pi/180*RADIUS_KM/max_step)))
                t = np.arange(n)/n
                points.append(xyz(a[0]+dx*t,a[1]+dy*t))
            points.append(xyz(p[-1:,0],p[-1:,1]))
    if not points:
        raise ValueError('Empty coastline')
    return np.concatenate(points)


def distance_grid(tree, land):
    height,width=land.shape
    out=np.full(land.shape,np.nan,dtype='<f4')
    for start in range(0,height,32):
        row,col=np.nonzero(land[start:start+32]>0)
        if not len(row):
            continue
        lat=90-(row+start+0.5)*180/height
        lon=-180+(col+0.5)*360/width
        chord,_=tree.query(xyz(lon,lat),workers=4)
        out[row+start,col]=(2*RADIUS_KM*np.arcsin(np.clip(chord/2,0,1))).astype('<f4')
        if start%256==0:
            print(f'Coast distance: {start}/{height} rows',flush=True)
    return out


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir',type=Path,default=Path(os.environ.get('GEOATLAS_DATA_DIR','data')))
    args=parser.parse_args()
    root=args.data_dir
    path=root/'raw'/'land'/'ne_10m_coastline.geojson'
    if not path.exists():
        path.parent.mkdir(parents=True,exist_ok=True)
        tmp=path.with_suffix('.part')
        try:
            with urlopen(URL,timeout=120) as response,tmp.open('wb') as out:
                shutil.copyfileobj(response,out)
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)
    processed=root/'processed'
    base=next((processed/name for name in ('terrain','land') if (processed/name/'manifest.json').exists()),None)
    if base is None:
        raise ValueError('Prepare land or terrain bundle first')
    manifest=json.loads((base/'manifest.json').read_text(encoding='utf-8'))['landFraction']
    mask=base/manifest['file']
    if manifest['id']!='natural-earth-land-fraction' or manifest['bytes']!=WIDTH*HEIGHT*4 or sha256(mask)!=manifest['sha256']:
        raise ValueError('Invalid land fraction source')
    land=np.fromfile(mask,dtype='<f4').reshape(HEIGHT,WIDTH)
    if not np.isfinite(land).all() or np.any((land<0)|(land>1)):
        raise ValueError('Invalid land fraction values')
    print('Indexing coastline samples...',flush=True)
    samples=sampled_coast(json.loads(path.read_text(encoding='utf-8')))
    data=distance_grid(cKDTree(samples),land)
    out=processed/'coast-distance'
    out.mkdir(parents=True,exist_ok=True)
    m=write_raster(out,'coast-distance.f32',data,'natural-earth-v5.1.2-coast-distance-km','km',
        {'name':'Natural Earth 1:10m coastline, v5.1.2 repository release','url':URL,
         'sha256':sha256(path),'license':'Public domain','landMaskSha256':manifest['sha256']},
        'Nearest densified coastline sample on unit sphere; great-circle kilometres from cell centre',
        'Approximate spherical distance; samples at most 5 km apart along generalized lon/lat lines. '
        'Coastal cell centres may lie offshore; small islands and coast geometry can be missing. '
        'Natural Earth includes the Caspian Sea; other inland lake shores are not included. Outside land domain remains unknown.')
    tmp=out/'manifest.json.part'
    tmp.write_text(json.dumps(m,indent=2)+'\n',encoding='utf-8')
    tmp.replace(out/'manifest.json')
    print(f'Wrote {out}; maximum {np.nanmax(data):.1f} km')


if __name__=='__main__':
    main()
