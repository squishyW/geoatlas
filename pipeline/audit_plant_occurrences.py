"""Read-only country/taxon audit of an existing GBIF Simple CSV archive."""
import argparse
import csv
import math
from collections import Counter
from pathlib import Path

from plant_occurrences import FIELDS, TAXA, classify_record, open_export
from grid import global_cell


def audit(stream, taxon, country, max_uncertainty=1000):
    reader=csv.DictReader(stream,delimiter='\t')
    if not (FIELDS | {'countryCode','scientificName'}).issubset(reader.fieldnames or []):
        raise ValueError('Expected GBIF Simple CSV with countryCode and scientificName')
    field,name=TAXA[taxon]
    counts=Counter()
    species=Counter()
    accepted_species=Counter()
    cells=set()
    for record in reader:
        if (record.get('countryCode') or '').strip().upper()!=country:
            continue
        exact=record.get(field)==name
        # Diagnostic only: a name mention is not a verified taxonomic assignment.
        mention=name.casefold() in (record.get('scientificName') or '').casefold()
        if not exact and not mention:
            continue
        counts['candidate records']+=1
        species[record.get('species') or record.get('scientificName') or '(unknown)']+=1
        if not exact:
            counts['name mentions without matching interpreted taxon']+=1
            continue
        reason,coords=classify_record(record,max_uncertainty)
        if reason:
            counts[reason]+=1
            continue
        counts['qualifying records']+=1
        accepted_species[record.get('species') or record.get('scientificName') or '(unknown)']+=1
        cells.add(global_cell(*coords,3600,1800))
    counts['qualifying occupied cells']=len(cells)
    return counts,species,accepted_species


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source',type=Path,required=True)
    parser.add_argument('--taxon',choices=TAXA,required=True)
    parser.add_argument('--country',required=True,help='ISO two-letter country code, e.g. BR')
    parser.add_argument('--max-uncertainty',type=float,default=1000)
    args=parser.parse_args()
    country=args.country.strip().upper()
    if len(country)!=2 or not country.isascii() or not country.isalpha():
        parser.error('Expected two-letter country code')
    if not math.isfinite(args.max_uncertainty) or args.max_uncertainty<=0:
        parser.error('Expected positive finite uncertainty')
    with open_export(args.source) as stream:
        counts,species,accepted=audit(stream,args.taxon,country,args.max_uncertainty)
    print(f'{args.taxon} / {country} — read-only archive audit')
    for key in ('candidate records','qualifying records','qualifying occupied cells'):
        print(f'  {key}: {counts.pop(key,0):,}')
    for key,n in counts.most_common():
        print(f'  {key}: {n:,}')
    print('Top interpreted species / names (before quality filtering):')
    for name,n in species.most_common(15):print(f'  {name}: {n:,}')
    print('Top qualifying species / names:')
    for name,n in accepted.most_common(15):print(f'  {name}: {n:,}')


if __name__=='__main__':
    main()
