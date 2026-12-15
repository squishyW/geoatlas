"""Create positive-only plant evidence from a DOI-cited GBIF Simple CSV export."""
import argparse
import csv
import io
import json
import math
import os
import re
import zipfile
from contextlib import contextmanager
from pathlib import Path

import numpy as np

from elevation import WIDTH,HEIGHT,sha256
from land import write_raster
from grid import global_cell

TAXA={
    'palms':('family','Arecaceae'),
    'eucalyptus':('genus','Eucalyptus'),
    'birch':('genus','Betula'),
    'baobab':('genus','Adansonia'),
    'olive':('species','Olea europaea'),
    'cactus':('family','Cactaceae'),
}
FIELDS={'kingdom','family','genus','species','occurrenceStatus','decimalLatitude','decimalLongitude',
        'coordinateUncertaintyInMeters','license','datasetKey','issue'}
BAD_ISSUES={'ZERO_COORDINATE','COORDINATE_INVALID','COORDINATE_OUT_OF_RANGE','COUNTRY_COORDINATE_MISMATCH',
            'COORDINATE_REPROJECTION_FAILED','COORDINATE_REPROJECTION_SUSPICIOUS','PRESUMED_SWAPPED_COORDINATE',
            'PRESUMED_NEGATED_LATITUDE','PRESUMED_NEGATED_LONGITUDE','COUNTRY_MISMATCH',
            'TAXON_MATCH_NONE','TAXON_MATCH_HIGHERRANK','TAXON_MATCH_FUZZY'}
def allowed_license(value):
    value=value.strip().lower()
    return value in {'cc0_1_0','cc_by_4_0','cc0 1.0','cc by 4.0','cc0-1.0','cc-by-4.0'} or bool(
        re.fullmatch(r'https?://creativecommons\.org/(?:publicdomain/zero/1\.0|licenses/by/4\.0)/?(?:legalcode/?|deed(?:\.en)?/?)?',value))

@contextmanager
def open_export(path):
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            names=[n for n in archive.namelist() if n.lower().endswith(('.csv','.tsv')) and '/' not in n]
            if len(names)!=1:raise ValueError('Expected one GBIF Simple CSV file in the ZIP')
            with archive.open(names[0]) as raw,io.TextIOWrapper(raw,encoding='utf-8-sig',newline='') as stream:
                yield stream
    else:
        with path.open(encoding='utf-8-sig',newline='') as stream:yield stream

def classify_record(record,max_uncertainty=1000,allow_unknown_uncertainty=False):
    """Same first-failure quality filters for import and read-only audits."""
    if any(record.get(field) is None for field in FIELDS):
        return 'missing fields',None
    if record['kingdom']!='Plantae':
        return 'non-plant kingdom',None
    if record['occurrenceStatus'].strip().upper() not in {'PRESENT','DETECTED'}:
        return 'not positive occurrence status',None
    if not allowed_license(record['license']):
        return 'unsupported licence',None
    if not record['datasetKey'].strip() or BAD_ISSUES.intersection(record['issue'].replace(',',';').split(';')):
        return 'missing dataset key or flagged issue',None
    try:
        lat,lon=(float(record[key]) for key in ('decimalLatitude','decimalLongitude'))
        unknown=allow_unknown_uncertainty and not record['coordinateUncertaintyInMeters'].strip()
        uncertainty=None if unknown else float(record['coordinateUncertaintyInMeters'])
    except (ValueError,TypeError):
        return 'missing or nonnumeric coordinates/uncertainty',None
    if not (math.isfinite(lat) and math.isfinite(lon)
            and -90<=lat<=90 and -180<=lon<=180
            and (unknown or (math.isfinite(uncertainty) and 0<uncertainty<=max_uncertainty))) or (lat==0 and lon==0):
        return 'invalid coordinates or uncertainty outside limit',None
    return None,(lat,lon)

def aggregate_records(stream,keys,max_uncertainty=1000,width=WIDTH,height=HEIGHT,diagnostics=None,allow_unknown_uncertainty=False,unknown_counts=None):
    if not math.isfinite(max_uncertainty) or max_uncertainty<=0 or width<=0 or height<=0:
        raise ValueError('Invalid coordinate uncertainty or grid')
    reader=csv.DictReader(stream,delimiter='\t')
    if not FIELDS.issubset(reader.fieldnames or []):
        raise ValueError('Expected GBIF Simple CSV (tab-separated) with required taxonomy, licence, coordinates and issue fields')
    arrays={k:np.full((height,width),np.nan,dtype='<f4') for k in keys}
    counts={k:0 for k in keys};datasets={k:set() for k in keys}
    def tally(key):
        if diagnostics is not None: diagnostics[key]=diagnostics.get(key,0)+1
    for record in reader:
        tally('records read')
        reason, coordinates = classify_record(record,max_uncertainty,allow_unknown_uncertainty)
        if reason is not None:
            tally(reason);continue
        lat,lon=coordinates
        row, col = global_cell(lat, lon, width, height)
        matched=False
        for k in keys:
            field,name=TAXA[k]
            if record[field]==name:
                arrays[k][row,col]=1
                counts[k]+=1;datasets[k].add(record['datasetKey']);matched=True
                if unknown_counts is not None and not record['coordinateUncertaintyInMeters'].strip():
                    unknown_counts[k]=unknown_counts.get(k,0)+1
        tally('qualifying records' if matched else 'no selected taxon match')
    return arrays,counts,datasets

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir',type=Path,default=Path(os.environ.get('GEOATLAS_DATA_DIR','data')))
    parser.add_argument('--source',type=Path,required=True,help='GBIF Simple CSV ZIP or extracted tab-separated file')
    parser.add_argument('--doi',required=True,help='DOI issued by GBIF for this exact download')
    parser.add_argument('--taxa',nargs='+',choices=TAXA,default=list(TAXA))
    parser.add_argument('--max-uncertainty',type=float,default=1000)
    parser.add_argument('--extended',action='store_true',help='Include otherwise qualifying blank uncertainty; write separate extended rasters')
    args=parser.parse_args()
    doi=args.doi.removeprefix('https://doi.org/')
    if not re.fullmatch(r'10\.15468/dl\.[a-zA-Z0-9]+',doi):
        parser.error('Provide the DOI issued for the exact GBIF download (10.15468/dl.… )')
    keys=list(dict.fromkeys(args.taxa))
    diagnostics={}
    unknown_counts={}
    with open_export(args.source) as stream:
        arrays,counts,datasets=aggregate_records(stream,keys,args.max_uncertainty,diagnostics=diagnostics,allow_unknown_uncertainty=args.extended,unknown_counts=unknown_counts)
    print('GBIF import diagnostics:')
    for key,count in diagnostics.items():print(f'  {key}: {count:,}')
    digest=sha256(args.source)
    for k,data in arrays.items():
        if not counts[k]:
            print(f'{k}: no qualifying records; no output written (existing file unchanged)')
            continue
        suffix='-extended' if args.extended else ''
        out=args.data_dir/'processed'/(k+suffix);out.mkdir(parents=True,exist_ok=True)
        source={'name':f'GBIF occurrence download {doi}, {TAXA[k][1]}; adapted by GeoAtlas',
                'doi':doi,'url':'https://doi.org/'+doi,'license':'CC0 or CC BY 4.0 (per-record filtering; cite contributing datasets)',
                'datasetKeys':sorted(datasets[k]),'sourceSHA256':digest,'qualifyingRecords':counts[k],
                'maxCoordinateUncertaintyMetres':args.max_uncertainty,'taxon':TAXA[k][1],
                'coordinateQualityMode':'extended' if args.extended else 'strict',
                'unknownUncertaintyRecords':unknown_counts.get(k,0)}
        manifest=write_raster(out,k+suffix+'.f32',data,'gbif-presence-'+k+suffix+'-v1','presence',source,
            'At least one qualifying recorded presence in a 0.1-degree cell; all other cells NaN',
            'Presence-only observations, potentially historic, cultivated or introduced. Sampling bias and coordinate uncertainty apply. '
            'Unrecorded cells are unknown, not absence, and records are not an abundance or probability model.' +
            (' Extended coverage includes otherwise qualifying records with unspecified positional uncertainty; accuracy is not established.' if args.extended else ''))
        tmp=out/'manifest.json.part';tmp.write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8');tmp.replace(out/'manifest.json')
        print(f'{k}: {counts[k]:,} qualifying records, {manifest["validCells"]:,} cells; {unknown_counts.get(k,0):,} with unspecified uncertainty')
if __name__=='__main__':main()
