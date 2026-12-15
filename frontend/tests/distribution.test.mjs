import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {bundledStyle,streetStyle,overlayAnchor,basemapStyle,BASEMAP_OPTIONS,BASEMAP_STARTUP_TIMEOUT} from '../src/map/Basemap.ts';

function json(relative) {
  return JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'));
}

test('all declared direct dependencies have lockfile entries for clean installs', () => {
  const manifest = json('../package.json');
  const {packages} = json('../package-lock.json');
  for (const kind of ['dependencies', 'devDependencies']) {
    assert.deepEqual(packages[''][kind], manifest[kind]);
    for (const name of Object.keys(manifest[kind])) assert.ok(packages['node_modules/' + name], name);
  }
  assert.equal(packages['node_modules/geotiff'].version, manifest.dependencies.geotiff);
});

test('fallback style uses the bundled world polygons without remote resources', () => {
  const asset = '../src/map/ne_110m_land.geojson';
  const style = bundledStyle(asset);
  assert.equal(style.sources.land.data, asset);
  assert.equal(style.layers.find(layer => layer.type === 'fill').source, 'land');
  assert.doesNotMatch(JSON.stringify(style), /https?:\/\//);
  const land = json(asset);
  const digest = createHash('sha256').update(readFileSync(new URL(asset, import.meta.url))).digest('hex');
  assert.equal(digest, '9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9');
  assert.equal(land.type, 'FeatureCollection');
  assert.ok(land.features.length > 50);
  assert.ok(land.features.every(f => ['Polygon', 'MultiPolygon'].includes(f.geometry.type)));
});

test('detailed street basemap and scientific overlay order preserve roads and labels',()=>{
  assert.equal(streetStyle,'https://tiles.openfreemap.org/styles/liberty');
  assert.equal(overlayAnchor([
    {id:'land',type:'fill'},
    {id:'water',type:'fill'},
    {id:'road',type:'line','source-layer':'transportation'},
    {id:'city',type:'symbol'}
  ]),'road');
  assert.equal(overlayAnchor([{id:'land',type:'fill'},{id:'city',type:'symbol'}]),'city');
  assert.equal(overlayAnchor(bundledStyle('local').layers),undefined);
});

test('online street styles can be selected again after offline fallback',()=>{
  assert.equal(basemapStyle('streets','local'),streetStyle);
  assert.equal(basemapStyle('light','local'),'https://tiles.openfreemap.org/styles/positron');
  assert.equal(basemapStyle('world','local'),'https://demotiles.maplibre.org/style.json');
  assert.deepEqual(basemapStyle('outline','local'),bundledStyle('local'));
  assert.equal(BASEMAP_OPTIONS.outline.url,null);
  assert.equal(BASEMAP_STARTUP_TIMEOUT,30000);
});
