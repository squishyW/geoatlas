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
