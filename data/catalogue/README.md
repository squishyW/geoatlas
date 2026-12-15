# Proposed public dataset catalogue

GeoAtlas currently reads scientific bundles from local files. This is a design for a static, publicly accessible catalogue. Publication, network-backed scientific layers and persistent scientific caches are future work.

## Release layout

Keep the application and a small versioned catalogue on a free static host. Prepare and validate licensed data offline. Publish only selected compressed overviews or regional tile packs as immutable release assets outside the source repository. Use relative same-origin URLs for the first pilot. A cross-origin host must support CORS and, for ranged GeoTIFF reads, byte ranges. Verify actual responses before advertising that asset.

| Catalogue field | Purpose |
| --- | --- |
| Schema version, release ID and feature ID | Select a supported reader and bind an existing GeoAtlas feature |
| Manifest URL and SHA-256 | Pin the existing scientific manifest, including grid, unit, source release, DOI, licence, attribution, processing, limitations and nodata |
| Asset URL, transfer encoding, byte counts and hash | Show download size and verify the fetched payload and decoded raster against their respective hashes |
| Bundle members and dependencies | Fetch the paired land mask or complete terrain bundle atomically |
| Footprint, resolution and available zooms | Choose a supported overview or native tile at the requested location |
| Optional tile index or range manifest | Pin tile coordinates, lengths and hashes independently so verifying a viewport does not require the entire original file |

For example, the entry for the existing tree-cover feature would reference its 2019 LC100 manifest and a compressed derivative of `tree-cover.f32`. The loader decompresses to the current little-endian Float32 layout and verifies the manifest's 25,920,000-byte raster and SHA-256. A native asset must identify the same source release and processing as its overview. Retain the publisher citation, licence link and adaptation credit in the rendered layer inventory.

## Browser load transaction

1. Fetch the catalogue and validate its schema. Display the available observations, footprints and download sizes. A fresh visit downloads scientific bytes only for a chosen starter layer or an explicit selection.
2. On Apply or inspection, resolve required assets, reuse verified cache entries, deduplicate concurrent requests and fetch missing dependencies with bounded concurrency. Label unavailable or still-loading assets in the UI. Keep the previous applied map visible until the complete requested set validates.
3. Verify units, grid, length, checksums and source metadata with the existing importers. Publish the new selection atomically. Cancel obsolete requests and discard stale completions. A failed or unsupported layer has a retry or local-import path. Never silently omit a selected weight to display a stronger match.
4. Cache immutable downloaded bytes by hash in browser storage when quota permits. Bound decoded memory to the inspected and active layers plus a byte-limited visible-tile cache. Evict unused entries first and continue in memory when persistent storage is unavailable. Reusing an old complete release is safe if a newer catalogue fails to load.

## Zero-budget pilot

Publish a small validated overview for land elevation and tree cover, then measure cold-load bytes, decoded memory and requests per session. A single uncompressed scalar overview costs 25.92 MB. Estimate monthly traffic from **measured compressed bytes per cold visit × cold visits**, including masks and repeat downloads after cache eviction. Full global native imagery and unrestricted prefetch would consume a free allowance quickly.

GitHub Pages is one candidate for a public educational frontend and small pilot assets. Its documented limits include a 1 GB published site and a soft 100 GB monthly bandwidth limit. Build the small release artifact outside Git, set an explicit byte budget and enable only the assets that fit. If demand exceeds the allowance, keep the application, bundled outline and local import path available through a reduced catalogue. No paid overage service is part of this design. [GitHub Pages usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## Local implementation checkpoint (STEP 20)

Local filesystem discovery and transactional selected loading are now implemented using the existing manifest parsers and importer. The application separates the inventory from resident arrays, keeps base bundles atomic and distinguishes unloaded from unknown evidence. This provides a concrete transaction to reuse for remote assets later; network fetch, compressed transfer, persistent cache, explicit byte budget and publication remain unimplemented.

## STEP 22.1–22.2: local overview release staging

Run `pipeline/export_catalogue.py --data-dir E:/GeoAtlasData --release overview-v1` from the pipeline directory. Default output is DATA_DIR/public-release/overview-v1, external to the Git checkout when using E:/GeoAtlasData. The exporter requires the complete 16-parameter core library: terrain (four rasters), climate (two), cover fractions (four) and forest types (seven). Optional countries are included. `--pilot` selects terrain, tree cover and optional countries. Alternative land/elevation bundles, synthetic imagery, original TIFFs, prepared detail TIFFs and unverified soil/plant data are excluded. Existing source manifests are copied exactly, not rewritten. Release IDs are immutable; use a different ID for a new export. The default 150 decimal MB budget includes manifests and attribution. On failure staging is removed; the source dataset directory is never altered.

The implemented schema is geoatlas-catalogue-v1. A catalogue has release, attribution (relative URL/size/SHA-256) and bundles. Each bundle has id, kind (scientific or countries), features (registered feature IDs), required (terrain pinned), overview (grid, resolutionDegrees, manifest descriptor, assets), and nativeLevels (empty for this release). Each asset records its original filename, encoding=gzip, relative URL, compressed bytes/hash and decoded bytes/hash. The loader will check the compressed and decoded payloads and reconstruct the original File pairs/bundles for existing validation. URLs are relative to the versioned release directory. Native level descriptors will be specified after validating real ranged reads and storage constraints; no fine detail is advertised by the current exporter. A plain gzip asset can be served as a file; if a host declares HTTP Content-Encoding: gzip and Fetch transparently decodes it, the reader accepts the exact decoded size and hash instead. The initial local staging command does not deploy anything, and browser network loading and persistence are not yet implemented.

Main-computer measurement (decimal MB, rounded): 518.40 MB across all .f32 files compressed to 120.94 MB. Removing redundant raw elevation and land bundles leaves approximately 89.81 MB for 16 scientific parameters plus the land mask, before optional countries/manifests. Prepared detail TIFFs total about 1,797.75 MB. The overview fits a 1 GB static site; the complete native detail set does not. A staged subset such as elevation, land and temperature could be investigated for COG/range delivery; actual sizes and host compatibility must be measured after COG preparation. CHELSA's official site lists COG and CC0; actual source endpoints, CORS and range behavior remain to be verified. Its publisher citation points to EnviDat DOI .228, while earlier local BIO1/BIO12 manifests cite .332 (BIOCLIM+); resolve provenance before public publication. Export verifies byte counts/checksums and expected metadata, not every scientific value or source licence independently. Run the existing full validation and review attribution before deploying.

## STEP 22.3 — localhost published library pilot

The remote provider now opens a same-origin geoatlas-catalogue-v1 release, validates all catalogue descriptors and small scientific manifests before reading scientific arrays, and uses the existing transactional loader for both local and remote bundles. Terrain is pinned and optional countries load on opening; other scientific gzip assets are requested only for Apply or inspection. Reads are bounded by declared sizes; compressed and decoded SHA-256 are checked, gzip expansion is limited to expected decoded length, and the original importer revalidates the scientific bundle. Failed or cancelled selections do not replace the previous applied map. V1 accepts only supported overview layers, no remote native levels. The release selector uses catalogue/overview-v1/catalogue.json relative to the application base. The attribution file is linked in Data & map; its catalogue descriptor is checked structurally, not fetched or hashed by the browser. The catalogue itself is trusted from the application origin (checksums are integrity checks, not signatures).

For local testing from the repository root in PowerShell, copy the existing exported release into Vite's public directory:

```powershell
New-Item -ItemType Directory -Force frontend/public/catalogue/overview-v1 | Out-Null
Copy-Item "E:/GeoAtlasData/public-release/overview-v1/*" -Destination "frontend/public/catalogue/overview-v1" -Recurse -Force
cd frontend
npm test
npm run build
npm run dev
```

Open published datasets in Data & map or the start panel. The files are served over local HTTP by Vite, not uploaded. The generated catalogue folder is Git-ignored. Local scientific/native library and demo remain available. No additional dependencies. This pilot uses in-memory selected raster reuse only; browser-managed HTTP caching may apply, but explicit persistent cache/quota/eviction and high-resolution network reads remain future work. Remote regression tests were added and full Node test discovery restored. The full suite/build and actual HTTP integration must be executed locally; the editing environment cannot clone the repo (DNS failure).

### HTTP gzip compatibility correction

Vite/sirv may serve explicitly requested .gz assets with Content-Encoding: gzip. Fetch can therefore return the decoded Float32 or UInt16 bytes. The remote reader now bounds such responses by the larger of the declared compressed and decoded sizes. If the archive is received, its compressed hash is verified before decompression; if HTTP has already decoded it, the decoded size and hash must match exactly. Both paths retain the original scientific importer validation. Errors include the failing asset path. The catalogue and exported files do not need regeneration. Regression tests cover real local HTTP gzip delivery, decoded corruption and oversize rejection. Full suite and browser retest are pending.

STEP 22.4a: added bounded in-memory caching for rendered map tiles to improve revisiting regions. This does not yet persist downloaded gzip assets across sessions; the scientific asset cache remains a separate next milestone.

STEP 23.1: exporter includes coast-distance, temperature-range, precipitation-seasonality and driest-month if their processed folders exist. Missing optional layers are not advertised. The existing required core is unchanged. Exporter and remote-reader byte caps raised to 250 MB; existing overview-v1 remains unchanged. After validating the new files, stage --release overview-v2, copy into frontend/public/catalogue/overview-v2 and open the app with ?release=overview-v2. Default remains overview-v1. No public deployment or native detail added.

STEP 23.2c: exporter includes all 15 optional J2014-C2 soil layers if present, with attribution. Stage overview-v3 after visual validation. Existing 250 MB budget remains; measure compressed release size. Plant occurrence and direct colour layers are not yet supported by the remote catalogue. Existing overview-v1/v2 remain unchanged.

STEP 23.2e: optional red-soil and yellow-soil index bundles supported; unit `index`, not percent. Existing releases immutable. Generate both and stage a new release after validation.

## STEP 23.5 — overview-v3 local consolidation

The complete local-evaluation catalogue can now include the five GBIF strict presence layers, five strict proximity layers, five extended proximity layers and Global-AI aridity, in addition to the previously registered soil, cover and CHELSA layers. These are opt-in via `--local-preview`; default export excludes them pending attribution/redistribution review. The preview carries a localPreview flag and the reader rejects it on non-loopback origins. This is a guard against accidental use, not a substitute for keeping preview files out of any deployment artifact. Extended raw presence is an intermediate, and baobab and unprepared direct soil colour remain excluded.

Stage from pipeline with `./.venv/Scripts/python.exe export_catalogue.py --data-dir "E:/GeoAtlasData" --release overview-v3 --local-preview`. Keep the existing 250 MB cap until measured. If over budget, report the measured total; do not silently omit datasets. Copy into frontend/public/catalogue/overview-v3 for localhost testing, use ?release=overview-v3. Older releases and default selector remain unchanged. Do not deploy the preview or a Vite dist containing it. Final licence/citation review, actual compressed size, full regression/build and browser verification remain pending.

STEP 23.5 follow-up: the full local preview measured 298,735,693 bytes (298.74 decimal MB), exceeding the former 250 MB cap. Exporter default and supported maximum, and remote reader total declared asset budget, are now 350 MB. Individual asset and metadata bounds, checksum validation, lazy loading, preview restriction and immutable releases are unchanged. Re-export overview-v3 after pulling this change; the failed staging attempt did not create the release directory.

STEP 24.2: optional seasonal-rainfall-preference derived CHELSA BIO18/BIO19 layer registered. Stage a new immutable local preview release overview-v4 after generation, with --local-preview and the existing 350 MB cap. Existing v3 remains unchanged; the revised Mediterranean preset requires the new layer. Copy v4 into frontend/public/catalogue and use ?release=overview-v4. Do not deploy the local preview.

## STEP 24.4 — Separate local catalogue storage from application builds

The preceding copy-to-public instructions are superseded for development. Configure `frontend/.env.local` with `GEOATLAS_CATALOGUE_DIR=E:/GeoAtlasData/public-release` (adjust for your system). Vite dev and preview expose the existing files at the same-origin `/catalogue/<release>/...` route, bound to localhost. Only validated catalogue asset paths are served; gzip files are streamed without HTTP content encoding. No raw/processed directory access. The legacy default root is public/catalogue when no setting is supplied. Production builds disable copying the generated public directory; the app shell remains separate from dataset releases. Future public deployment needs a same-origin static catalogue route and approved release files; local previews must remain local. Verify exported originals, then remove redundant frontend/public/catalogue copies and incomplete dist if desired. No regeneration needed. Regression test covers transport and path restrictions; browser/build verification pending.

STEP 25.1: ordinary Vite development URL now defaults to overview-v4 when opening the scientific catalogue; optional GEOATLAS_DEV_RELEASE overrides it. Explicit ?release= still selects older immutable versions. Production build default stays overview-v1 (GEOATLAS_PUBLIC_RELEASE only for approved releases). No new catalogue or copying needed. Preview serves the built app's configured release, not the dev default; explicit URL override remains available on localhost.
