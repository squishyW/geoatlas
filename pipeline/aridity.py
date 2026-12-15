"""Aggregate the original annual Global-AI v3 raster (1970–2000). Local use only pending terms review."""
import argparse
import json
import os
from pathlib import Path
import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling
from rasterio.enums import MaskFlags
from elevation import WIDTH, HEIGHT, BOUNDS, sha256
from land import write_raster

DOI = '10.6084/m9.figshare.7504448.v5'
FILENAME = 'ai_v3_yr.tif'
DATASET_ID = 'global-ai-v3-1970-2000'
DECODE = 0.0001

def effective_nodata(src):
    """Infer background only for the untagged uint16 encoding of annual Global-AI v3."""
    if src.nodata is not None or MaskFlags.all_valid not in src.mask_flag_enums[0]:
        return src.nodata
    if src.dtypes[0] == 'uint16':
        return 0
    raise ValueError('No source nodata or validity mask; inspect original encoding before aggregation')

def aggregate_aridity(src, width=WIDTH, height=HEIGHT, bounds=BOUNDS):
    if src.crs != CRS.from_epsg(4326) or src.count != 1 or np.dtype(src.dtypes[0]).kind not in 'iu':
        raise ValueError('Expected single-band integer EPSG:4326 Global-AI v3 raster')
    if not (np.isclose(src.scales[0], 1) or np.isclose(src.scales[0], DECODE)) or not np.isclose(src.offsets[0], 0):
        raise ValueError('Unexpected scale/offset; inspect original source metadata')
    nodata = effective_nodata(src)
    if width <= 0 or height <= 0:
        raise ValueError('Invalid target dimensions')
    # Negative sentinels cannot occur in unsigned rasters; avoid a redundant full read.
    # Preserve explicitly valid zeros; for the untagged uint16 source alone,
    # zero is ambiguous and excluded as inferred background before aggregation.
    if np.dtype(src.dtypes[0]).kind == 'i':
        for _, window in src.block_windows(1):
            a = src.read(1, window=window, masked=True)
            if np.any(a.compressed() < 0):
                raise ValueError('Unexpected negative encoded aridity; inspect source nodata')
    data = np.full((height, width), np.nan, dtype='<f4')
    reproject(source=rasterio.band(src,1), destination=data, src_nodata=nodata,
        dst_nodata=np.nan, dst_crs=CRS.from_epsg(4326),
        dst_transform=from_bounds(*bounds,width,height), resampling=Resampling.average,
        warp_mem_limit=128, num_threads=2)
    data *= np.float32(DECODE)
    if np.isinf(data).any() or np.any(data[np.isfinite(data)] < 0) or not np.isfinite(data).any():
        raise ValueError('Invalid aggregated aridity values')
    return data

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir',type=Path,default=Path(os.environ.get('GEOATLAS_DATA_DIR','data')))
    parser.add_argument('--source',type=Path,help='Extracted original annual ai_v3_yr.tif from Figshare version 5')
    args=parser.parse_args()
    path=args.source or args.data_dir/'raw'/'aridity'/FILENAME
    if not path.is_file():
        parser.error(f'Missing {path}; extract {FILENAME} from the annual archive at https://doi.org/{DOI}')
    if path.name.lower()!=FILENAME:
        parser.error(f'Expected the original annual {FILENAME}, not an ET0 or monthly raster')
    with rasterio.open(path) as src:
        print(f'{src.width} x {src.height}; dtype={src.dtypes[0]}; scale={src.scales[0]}; offset={src.offsets[0]}; nodata={src.nodata}; masks={src.mask_flag_enums[0]}',flush=True)
        if not (np.isclose(src.res[0],1/120,atol=1e-8) and np.isclose(src.res[1],1/120,atol=1e-8)
                and abs(src.bounds.left+180)<0.02 and abs(src.bounds.right-180)<0.02
                and src.bounds.top>75 and src.bounds.bottom<-55):
            raise ValueError('Expected near-global original 30 arc-second grid')
        nodata=effective_nodata(src)
        inferred_zero=src.nodata is None and nodata == 0
        if inferred_zero:
            print('Using inferred zero background for untagged uint16 annual Global-AI v3; genuine encoded zeros cannot be distinguished.',flush=True)
        data=aggregate_aridity(src)
        source={'name':'Global Aridity Index v3 (1970–2000), adapted by GeoAtlas',
                'doi':DOI,'url':'https://doi.org/'+DOI,'citation':'Zomer, Xu & Trabucco (2022), Scientific Data 9, 409; doi:10.1038/s41597-022-01493-1',
                'sha256':sha256(path),'baseline':'1970–2000','resolution':'30 arc-seconds',
                'decodeMultiplier':DECODE,'sourceScale':src.scales[0],'sourceOffset':src.offsets[0],
                'dtype':src.dtypes[0],'nodata':src.nodata,'effectiveNodata':nodata,
                'nodataPolicy':'Inferred zero background from ocean sample checks; encoded land zeros ambiguous' if inferred_zero else 'Source validity metadata',
                'maskFlags':[flag.name for flag in src.mask_flag_enums[0]],
                'license':'Local evaluation only; exact version redistribution terms require verification'}
    out=args.data_dir/'processed'/'aridity-index'
    out.mkdir(parents=True,exist_ok=True)
    m=write_raster(out,'aridity-index.f32',data,DATASET_ID,'1',source,
        'GDAL overlap-weighted mean of valid annual local AI ratios; integer encoding decoded once by 0.0001',
        'Annual precipitation divided by reference evapotranspiration (FAO-56 Penman–Monteith); WorldClim 1970–2000, not CHELSA 1981–2010. '
        'Regional mean of local ratios, not ratio of regional means. Not soil moisture, current drought, irrigation or roadside conditions. '
        'High ratios are valid; source gaps remain unknown. Local use pending redistribution terms review. ' +
        ('Untagged zero treated as inferred background before aggregation; genuine encoded zero values cannot be separated from missing data.' if inferred_zero else 'Source validity metadata used; valid zeros retained.'))
    tmp=out/'manifest.json.part'
    tmp.write_text(json.dumps(m,indent=2)+'\n',encoding='utf-8')
    tmp.replace(out/'manifest.json')
    valid=data[np.isfinite(data)]
    print(f'Wrote {out}; valid {valid.size:,}; min {valid.min():.4f}, max {valid.max():.4f}, p95 {np.percentile(valid,95):.4f}',flush=True)

if __name__=='__main__':
    main()
