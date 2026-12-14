# Data pipeline

Reserved for reproducible Python processing. First task: obtain a documented ETOPO release, normalize to a common grid, validate nodata and export an elevation overlay.

## Land-only elevation (STEP 08)

From the pipeline directory, using Python 3.12 and the existing virtual environment, run:

```powershell
.\.venv\Scripts\python.exe land.py --data-dir "E:/GeoAtlasData"
```

This reuses the downloaded ETOPO GeoTIFF and fetches the pinned Natural Earth land GeoJSON. Outputs in processed/land: manifest.json, land-relief.f32, land-fraction.f32. Select all three together in the frontend. The original relief dataset is not overwritten. Run Python tests with `python -m unittest discover -s tests -v` using the virtual environment. Land geometry is generalized and does not reliably exclude inland water or capture every island.

## Terrain variability (STEP 09)

Reuse the cached ETOPO and Natural Earth inputs:

```powershell
.\.venv\Scripts\python.exe land.py --data-dir "E:/GeoAtlasData" --terrain
```

The separate processed/terrain directory contains manifest.json, land-relief.f32, land-fraction.f32, terrain-std.f32 and terrain-range.f32. Select all five files in the frontend. The existing processed/land bundle is not overwritten. Metrics are measured in metres and describe variation within the 0.1-degree cell. Insufficient land sample coverage produces NaN for both terrain metrics.

## Annual precipitation (STEP 12)

From the pipeline directory:

```powershell
.\.venv\Scripts\python.exe precipitation.py --data-dir "E:/GeoAtlasData"
```

This downloads CHELSA v2.1 BIO12 (1981–2010) once to raw/climate, checks native grid and scale/offset, averages valid samples by overlap onto the global grid, and writes processed/precipitation/manifest.json plus precipitation.f32. If the automatic download fails, obtain the original named GeoTIFF from the CHELSA-bioclim download portal and use --source. Source files are retained for future detail tiles. Import the two output files separately from the terrain bundle. Run existing Python and frontend tests. The original source is required; do not pass an already scaled or reprojected derivative.

## Mean annual temperature (STEP 13)

From the pipeline directory:

```powershell
.\.venv\Scripts\python.exe temperature.py --data-dir "E:/GeoAtlasData"
```

Downloads CHELSA v2.1 BIO1 (1981–2010) to raw/climate, checks native grid, uint16 encoding, scale 0.1 and offset -273.15, averages valid samples, and decodes once to °C. Explicit source nodata and masks are respected; only when neither is present, encoded zero is excluded because it would represent absolute zero. Negative Celsius values are valid. Outputs processed/temperature/manifest.json and temperature.f32. Import the pair separately alongside terrain and precipitation. The source can also be supplied via --source. Native source files remain available for future detail tiles.

## Exploration domains (STEP 14.1)

```powershell
.\.venv\Scripts\python.exe domains.py --data-dir "E:/GeoAtlasData" --synthetic
```

Downloads pinned Natural Earth admin-0 country polygons to raw/countries and assigns each 0.1-degree cell centre to one country or territory. Outputs processed/countries/manifest.json and countries.u16 (12.96 MB). The optional --synthetic flag creates processed/coverage-test/manifest.json and coverage.u8 (6.48 MB), a fictional checker pattern for testing three-state eligibility. It does NOT describe Google or other imagery. Import each pair separately using the Exploration domain picker, not the scientific dataset picker. Country selection is a union; empty selection is unrestricted. Country centre assignment is approximate and uses Natural Earth's de facto boundary representation. Zero means unassigned, not confirmed ocean. No imagery APIs are called.

## Native zoom detail (STEP 15.1 — retired runtime prototype)

Historical reference only. The current frontend does not use this service or its Vite proxy. Use the offline preparation instructions below instead.

No new source downloads or dependencies. In one PowerShell terminal in pipeline, start:

```powershell
.\.venv\Scripts\python.exe detail_server.py --data-dir "E:/GeoAtlasData"
```

The loopback-only service on 127.0.0.1:8765 lists available original GeoTIFFs from raw/elevation and raw/climate, and uses cached Natural Earth land geometry from raw/land for land-only samples. In a second terminal run the frontend with npm run dev (restart Vite after pulling the proxy config). Keep both terminals running. Import scientific bundles as usual and click Connect local detail service in Zoom detail, choose Raw values and select elevation, precipitation or temperature. Zoom from the world view to a regional view. Native tiles start at XYZ tile zoom 6, with maximum tile zoom 7 for ETOPO and 8 for CHELSA; MapLibre overzooms beyond those levels. The map's camera zoom may differ from tile zoom. Disconnect to return to the original coarse rendering. Std/range, Single, Combined and Evidence coverage are still 0.1 degrees. Location inspection remains the coarse analytical cell. The native samples are nearest source pixels, not finer-scale averages. Original input files must match the processed dataset release. Do not expose the development server or tile service publicly. No permanent tile cache is written; a 64-tile in-memory cache and two concurrent source reads bound the prototype's working set. Missing or excluded fine pixels are transparent. Native land geometry and coarse domain restrictions remain approximate.

## Automatic browser zoom and inference (STEP 15.2–15.5)

No runtime Python service. Prepare tiled GeoTIFFs once from the already downloaded original inputs:

```powershell
.\.venv\Scripts\python.exe prepare_detail.py --data-dir "E:/GeoAtlasData" --terrain-std
```

This creates processed/detail/detail-elevation.tif, detail-land.tif, detail-precipitation.tif and detail-temperature.tif. The optional flag also creates detail-variability-10km.tif. Original and coarse datasets are unchanged. The output files are compressed but potentially several GB in total; reserve roughly 10 GB of free space plus working space for temporary output/reprocessing. Source files are read in bounded strips, climate scaling/offset is applied once, and elevation uses native Natural Earth land classification. The native mask is also used during browser inference. Use the same original sources used for the coarse rasters; the prototype validates filenames, expected CRS/grid and source encoding but does not yet cross-verify native file hashes against the coarse manifests.

From frontend run npm install (new pinned geotiff 2.1.3 dependency; refresh and commit package-lock.json after verification), npm test, npm run build and npm run dev. Import the existing coarse scientific bundles, then select all the prepared detail TIFFs in the Zoom detail picker in a single operation. Automatic detail is enabled by default. Keep the land TIFF when using the land domain. No connection button or second terminal is needed. The frontend reads the selected files in two local workers with bounded 64-entry numerical tile caches per worker. File permissions must be granted again after refresh. Native tiles start at XYZ zoom 6 and are capped at 8; raw, single, combined and evidence coverage maps use native values where available. Non-native features retain their coarse values; missing native samples stay unknown. Country/imagery domains and the location inspector remain coarse. Beyond native resolution, no new information is available.

Experimental terrain std: approximately 10 km by 10 km local square centred on each 60s sample, 5 km half-width in both dimensions, longitude radius adjusted by latitude. It is not a geodesic circle. Uses valid land samples only, min four samples and at least half the land samples valid; wraps longitude, excludes centres outside Web Mercator latitude limits. The optional checkbox activates this different statistic at detail zoom only; overview and existing presets still describe angular cells. Local relief is retained as coarse. A consistent fixed-scale overview and calibrated presets are future work.

## Normal application workflow (STEP 15.6)

No new dataset generation is required for smooth maps. Run the frontend as usual. In Dataset library choose the existing GeoAtlasData directory (or processed). Supported existing scientific and country bundles load together; the terrain bundle supersedes land/elevation. The browser remembers the read-only folder handle where supported and may request permission on later visits. Individual imports remain under advanced controls. Test coverage is never loaded automatically. Smooth maps interpolate 0.1-degree data and preserve hard masks; they do not require prepared detail TIFFs. The optional native zoom path can load already prepared detail TIFFs directly from the saved directory and uses discrete mode. Keep original files for future development. No runtime Python server.

## Vegetation and land cover (STEP 16)

```powershell
.\.venv\Scripts\python.exe land_cover.py --data-dir "E:/GeoAtlasData"
```

Downloads the pinned Copernicus LC100 v3.0.1 2019 tree and bare cover fraction files (about 5.7 GB and 3.2 GB respectively). Optional additional layers:

```powershell
.\.venv\Scripts\python.exe land_cover.py --data-dir "E:/GeoAtlasData" --layers grass-cover crop-cover
```

Grass is approximately 7.3 GB and crops 3.0 GB. Each file is verified against the publisher's MD5 and retained in raw/land-cover. An existing original file is reused and validated; if a download fails, download the named original TIFF from https://zenodo.org/records/3939050 and use --layers <one-layer> --source <original-file>. The pipeline does not resume incomplete downloads. GDAL averages valid percentages to the common 0.1-degree grid, retaining genuine zero and treating 255 as missing. Outputs one manifest and 25.92 MB Float32 raster per processed/tree-cover, bare-cover, grass-cover or crop-cover. No new Python or npm dependencies. Reopen the saved dataset library in GeoAtlas to load the new parameters automatically. No native detail TIFFs or runtime server required. Existing terrain and climate files are unchanged.

### LC100 low-memory processing

The land-cover pipeline now averages bounded, overlapping windows (default 32 × 32 target cells), with a 16 MiB GDAL warp memory setting, 32 MiB GDAL block cache and one worker thread. These are working-buffer limits, not an absolute process memory cap. If memory is still constrained, rerun with --tile-size 16 (or 8). Existing checksum-verified original files are reused; completed older processed layers remain compatible. Progress is reported after each target row band. The change does not alter the analytical grid, output format or intended overlap-weighted mean.

## Laptop development without data (STEP 17)

Start the frontend and click Load demo datasets. No Python or scientific download is necessary. Nine synthetic fields and an artificial mask are generated in memory (~259 MB). The demo is visibly labelled and cannot be mixed with real libraries or native/domain files. Open a real saved library or import a real dataset to exit demo mode. The normal workflow is Observations (cards/presets/range sliders and Apply), Data & map (library and advanced display controls), Location (clicked cell and evidence). The basemap still uses its external provider.

## Forest types (STEP 17.4a)

```powershell
.\.venv\Scripts\python.exe forest_types.py --data-dir "E:/GeoAtlasData"
```

Downloads one original LC100 2019 discrete classification TIFF (~1.7 GB, publisher MD5 verified), or reuses the saved original. Unlike the cover fraction pipeline, this counts source pixel centres by class, never averages category codes. Bounded windows with default 16 target cells per side; use --tile-size 8 if memory is constrained. Produces five subtype shares and two broad leaf-type shares (seven 25.92 MB raster/manifest pairs), automatically discovered from the saved dataset directory. Open and closed forest classes are grouped by leaf type and phenology. Known nonforest land contributes to the denominator; water, missing and unclassified forest type do not. Mixed remains separate, so the two broad groups do not include mixed forest. These are mapped forest-class area shares, not tree canopy or species frequency. No additional dependencies. The laptop demo already generates synthetic values for all seven layers; no download necessary for UI testing.

## Adaptive zoom update (STEP 18)

Open the existing GeoAtlasData **root** directory, not only processed, to discover original LC100 cover TIFFs in raw/land-cover as well as processed/detail. No new preprocessing is necessary if those original cover TIFFs are already available. If desired and not already prepared, generate elevation/climate native detail with prepare_detail.py --data-dir "E:/GeoAtlasData" (optional --terrain-std). The browser automatically opens available detail files, uses native elevation/climate from XYZ tile zoom 6 and original LC100 cover from 9. Smooth mode no longer disables native data. Missing detail does not block the scientific library; map warnings identify decode fallback. Finer forest-class shares and soil/species layers are not yet available. Source validation and full browser verification remain pending.

## STEP 19 — Soil colour and individual plant observations

The laptop demo generates all seven new artificial layers automatically (no data downloads). Real data preparation is optional and separate. The application opens the saved library as before; the new folders are automatically detected.

### Australian soil-colour pilot

Obtain the **dry topsoil RGB or indexed-colour GeoTIFF** from Malone (2024), CSIRO SLGA Soil Colour, https://doi.org/10.25919/h5g4-qm95 (download page: https://data.csiro.au/collection/csiro:55860?tab=data). Confirm the source is the topsoil colour product and its encoding, rather than subsoil, uncertainty, or a rendered map screenshot. The publisher's file listing was not accessible during development; the actual filename, channel format and masking still need verification. The current adapter accepts a north-up EPSG:4326 uint8 RGB(A) or palette TIFF with a documented missing-data mask. If the published files differ, inspect their metadata before extending the adapter; do not silently assign a colour or mask.

```powershell
.\.venv\Scripts\python.exe soil_colour.py --data-dir "E:/GeoAtlasData" --source "PATH_TO_CONFIRMED_TOPSOIL_RGB.tif" --confirm-topsoil-srgb
```

The example path is a placeholder for your downloaded file. The script processes bounded windows, averages valid source pixel centres in linear-light RGB, converts to rounded sRGB, and encodes RRGGBB as an exactly representable Float32 integer. Missing cells remain NaN. Output: processed/soil-colour/manifest.json and soil-colour.f32. This pilot covers Australia only. Global source download and rights are unresolved.

### Individual plants (positive recorded evidence)

Use https://www.gbif.org/occurrence/search to select one or several of the supported taxa: Arecaceae, Eucalyptus, Betula, Adansonia, Olea europaea, Cactaceae. Filter to present, georeferenced records without geospatial issues and CC0 or CC BY 4.0. Request a Simple CSV download (GBIF account required), save the ZIP, and record its assigned DOI. The importer streams the TSV (also accepted unzipped), filters by taxonomy, presence, licence, known coordinate uncertainty (default <=1000 m), and rejects selected coordinate/taxonomic issues. For a single-taxon download select its folder key with --taxa. For example:

```powershell
.\.venv\Scripts\python.exe plant_occurrences.py --data-dir "E:/GeoAtlasData" --source "PATH_TO_GBIF_DOWNLOAD.zip" --doi "YOUR_GBIF_DOWNLOAD_DOI" --taxa palms
```

Both path and DOI are placeholders. The six keys are palms, eucalyptus, birch, baobab, olive, cactus. Omit --taxa for a multi-taxon export. Each output is a separate 25.92 MB raster/manifest pair in processed/<key>. A cell with a qualifying record is 1; cells without qualifying records remain NaN. This is recorded occurrence evidence, not abundance, true absence, ecological suitability or a calibrated probability. The download DOI, contributing dataset keys and source file hash are kept in the manifest; retain the GBIF download citation and comply with contributor attribution when distributing derivatives. Re-running a taxon replaces its layer if records qualify, not a merge. Raw exports are never required by the frontend.

No new npm or Python dependency. Tests: python -m unittest discover -s tests -v (in pipeline) and npm test / npm run build (in frontend). Four isolated Python tests on copied aggregation functions passed; full real source preparation and full frontend test/build remain pending.
