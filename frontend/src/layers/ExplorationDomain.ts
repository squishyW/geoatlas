import { GLOBAL_GRID } from '../grid/GridDefinition.ts';
import type { DomainStatus } from './LandBundle.ts';
import type { RasterColor } from './ReliefTiles.ts';

export interface CountryEntry { readonly value: number; readonly code: string; readonly name: string }
interface DomainBase { readonly sha256:string; readonly sourceName: string; readonly limitations: string }
export interface CountryDomain extends DomainBase {
  readonly kind: 'countries';
  readonly values: Uint16Array;
  readonly countries: readonly CountryEntry[];
}
export interface ImageryDomain extends DomainBase {
  readonly kind: 'imagery';
  readonly values: Uint8Array;
  readonly provider: string;
  readonly snapshot: string;
  readonly synthetic: boolean;
}
export type ExplorationDomain = CountryDomain | ImageryDomain;

export function intersectDomains(...statuses: readonly (DomainStatus | null)[]): DomainStatus {
  if (statuses.includes('outside')) return 'outside';
  return statuses.includes('unknown') ? 'unknown' : 'inside';
}
export function countryStatus(domain: CountryDomain | null, selected: ReadonlySet<number>, index: number): DomainStatus {
  if (!selected.size) return 'inside';
  const value = domain?.values[index];
  if (!value) return 'unknown';
  return selected.has(value) ? 'inside' : 'outside';
}
export function imageryStatus(domain: ImageryDomain | null, index: number): DomainStatus {
  const value = domain?.values[index];
  return value === 1 ? 'inside' : value === 0 ? 'outside' : 'unknown';
}
export function imageryColor(status: DomainStatus): RasterColor {
  return status === 'inside' ? [50, 140, 219, 255] :
    status === 'outside' ? [85, 85, 85, 140] : [190, 160, 90, 180];
}
function object(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Invalid domain manifest');
  return v as Record<string, unknown>;
}
export async function loadExplorationDomain(files: readonly File[]): Promise<ExplorationDomain> {
  const mf = files.find(f => f.name === 'manifest.json');
  if (files.length !== 2 || !mf || mf.size > 1024 * 1024) throw new Error('Select domain manifest.json and its binary raster together');
  const m = object(JSON.parse(await mf.text()));
  const grid = object(m.grid);
  const source = object(m.source);
  const countries = m.kind === 'countries';
  if (m.schema !== 'geoatlas-domain-v1' || (!countries && m.kind !== 'imagery') ||
      Object.entries(GLOBAL_GRID.definition).some(([k,v]) => grid[k] !== v) ||
      m.layout !== 'north-to-south, west-to-east, row-major' || m.byteOrder !== 'little' ||
      m.dtype !== (countries ? 'uint16' : 'uint8') ||
      typeof m.file !== 'string' || !/^[A-Za-z0-9_-]+\.(u16|u8)$/.test(m.file) ||
      m.bytes !== GLOBAL_GRID.cellCount * (countries ? 2 : 1) ||
      typeof m.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(m.sha256) ||
      typeof source.name !== 'string' || !source.name || typeof m.limitations !== 'string') {
    throw new Error('Unsupported or invalid domain manifest');
  }
  const f = files.find(f => f.name === m.file);
  if (!f || f.size !== m.bytes) throw new Error('Missing or incorrectly sized domain raster');
  const buffer = await f.arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), v => v.toString(16).padStart(2,'0')).join('');
  if (hash !== m.sha256) throw new Error('Domain SHA-256 checksum mismatch');
  const base = { sha256:hash, sourceName: source.name, limitations: m.limitations };
  if (countries) {
    if (!Array.isArray(m.countries) || !m.countries.length) throw new Error('Missing country catalogue');
    const entries: CountryEntry[] = m.countries.map(raw => {
      const e = object(raw);
      if (typeof e.value !== 'number' || !Number.isInteger(e.value) || e.value < 1 || e.value > 65535 ||
          typeof e.code !== 'string' || !e.code || typeof e.name !== 'string' || !e.name) throw new Error('Invalid country entry');
      return { value:e.value, code:e.code, name:e.name };
    });
    const ids = new Set(entries.map(e=>e.value));
    if (ids.size !== entries.length || new Set(entries.map(e=>e.code)).size !== entries.length) throw new Error('Duplicate country entry');
    const bytes = new DataView(buffer);
    const values = new Uint16Array(GLOBAL_GRID.cellCount);
    for (let i=0;i<values.length;i++) {
      values[i] = bytes.getUint16(i*2,true);
      if (values[i] && !ids.has(values[i])) throw new Error('Unknown country code in raster');
    }
    return {...base, kind:'countries', values, countries:entries.sort((a,b)=>a.name.localeCompare(b.name))};
  }
  if (typeof m.provider !== 'string' || !m.provider || typeof m.snapshot !== 'string' || !m.snapshot ||
      typeof m.synthetic !== 'boolean') throw new Error('Missing imagery provenance');
  // Until a real provider adapter is reviewed, accept only explicit synthetic fixtures.
  if (!m.synthetic || m.provider !== 'synthetic') throw new Error('Only synthetic imagery fixtures are supported in this prototype');
  const values = new Uint8Array(buffer);
  for (const v of values) if (v !== 0 && v !== 1 && v !== 255) throw new Error('Invalid imagery coverage code');
  return {...base, kind:'imagery', values, provider:m.provider, snapshot:m.snapshot, synthetic:m.synthetic};
}
