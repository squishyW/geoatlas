# Data pipeline

The scripts prepare scientific files offline. Create a virtual environment in the pipeline directory and install the pinned dependencies. Python 3.12 is the development target. The fixture suite also runs on Python 3.13.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Choose a data directory with enough free space for the original rasters and the processed bundles. The examples below use E:/GeoAtlasData. Start with the elevation overlay.

```powershell
.\.venv\Scripts\python.exe elevation.py --data-dir "E:/GeoAtlasData"
```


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

The old `detail_server.py` is a retired development prototype. The frontend reads optional native files directly.

## Automatic browser zoom and inference (STEP 15.2–15.5)

No runtime Python service. Prepare tiled GeoTIFFs once from the already downloaded original inputs:

```powershell
.\.venv\Scripts\python.exe prepare_detail.py --data-dir "E:/GeoAtlasData" --terrain-std
```

This creates processed/detail/detail-elevation.tif, detail-land.tif, detail-precipitation.tif and detail-temperature.tif. The optional flag also creates detail-variability-10km.tif. Original and coarse datasets are unchanged. The output files are compressed but potentially several GB in total; reserve roughly 10 GB of free space plus working space for temporary output/reprocessing. Source files are read in bounded strips, climate scaling/offset is applied once, and elevation uses native Natural Earth land classification. The native mask is also used during browser inference. Use the same original sources used for the coarse rasters; the prototype validates filenames, expected CRS/grid and source encoding but does not yet cross-verify native file hashes against the coarse manifests.

Open the processed library in **Data & map** or select the prepared TIFFs in the individual native file picker. Two browser workers read the data with a 64-entry numerical tile cache each. Native elevation and climate start at XYZ zoom 6, original LC100 cover starts at 9, and detail rendering caps at 12. Raw, single, combined and evidence views use native samples where available. Other clues and the location inspector retain the overview resolution.

Experimental terrain std: approximately 10 km by 10 km local square centred on each 60s sample, 5 km half-width in both dimensions, longitude radius adjusted by latitude. It is not a geodesic circle. Uses valid land samples only, min four samples and at least half the land samples valid; wraps longitude, excludes centres outside Web Mercator latitude limits. The optional checkbox activates this different statistic at detail zoom only; overview and existing presets still describe angular cells. Local relief is retained as coarse. A consistent fixed-scale overview and calibrated presets are future work.

## Normal application workflow (STEP 15.6)

No new dataset generation is required for smooth maps. Run the frontend as usual. In Dataset library choose the existing GeoAtlasData directory (or processed). Supported existing scientific and country bundles load together; the terrain bundle supersedes land/elevation. The browser remembers the read-only folder handle where supported and may request permission on later visits. Individual imports remain under advanced controls. Test coverage is never loaded automatically. Smooth maps interpolate 0.1-degree data and preserve hard masks; they do not require prepared detail TIFFs. The optional native zoom path reads prepared detail TIFFs in both smooth and discrete modes. Keep original files for future development. No runtime Python server.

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

Click **Load demo datasets** to use the observation controls without Python or a scientific download. A worker prepares the synthetic land mask and elevation first, then generates additional rasters on Apply or inspection. Initial raster storage is 51.84 MB. Opening a real library replaces the demo. The bundled Natural Earth outline is available when the external basemap cannot initialize.

## Forest types (STEP 17.4a)

```powershell
.\.venv\Scripts\python.exe forest_types.py --data-dir "E:/GeoAtlasData"
```

Downloads one original LC100 2019 discrete classification TIFF (~1.7 GB, publisher MD5 verified), or reuses the saved original. Unlike the cover fraction pipeline, this counts source pixel centres by class, never averages category codes. Bounded windows with default 16 target cells per side; use --tile-size 8 if memory is constrained. Produces five subtype shares and two broad leaf-type shares (seven 25.92 MB raster/manifest pairs), automatically discovered from the saved dataset directory. Open and closed forest classes are grouped by leaf type and phenology. Known nonforest land contributes to the denominator; water, missing and unclassified forest type do not. Mixed remains separate, so the two broad groups do not include mixed forest. These are mapped forest-class area shares, not tree canopy or species frequency. No additional dependencies. The laptop demo already generates synthetic values for all seven layers; no download necessary for UI testing.

## Adaptive zoom update (STEP 18)

Open the existing GeoAtlasData **root** directory, not only processed, to discover original LC100 cover TIFFs in raw/land-cover as well as processed/detail. No new preprocessing is necessary if those original cover TIFFs are already available. If desired and not already prepared, generate elevation/climate native detail with prepare_detail.py --data-dir "E:/GeoAtlasData" (optional --terrain-std). The browser automatically opens available detail files, uses native elevation/climate from XYZ tile zoom 6 and original LC100 cover from 9. Smooth mode no longer disables native data. Missing detail does not block the scientific library; map warnings identify decode fallback. Finer forest-class shares and soil/species layers are not yet available. Source validation and full browser verification remain pending.

## STEP 19 — Soil colour and individual plant observations

All seven observations are available on demand in the synthetic demo. Real data preparation is optional and separate. The application opens the saved library as before; the new folders are automatically detected.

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

Run the pipeline fixture suite from this directory and the frontend tests and build from `frontend`. Verification against actual publisher files remains a separate release task.

## Local library update (STEP 20)

Existing processed files remain compatible; no regeneration or downloads are necessary. Select the GeoAtlasData root in the app. Manifest discovery lists supported observations immediately after the initial validated base loads. Select and Apply a clue (or inspect its raw layer) to load its actual raster, and clear/remove clues to release unused arrays. Data & map → Dataset inventory shows Loaded/Not loaded and the resident scientific raster-array byte count. Location displays Not loaded for unselected sources rather than scientific No data. A checksum or changed-manifest failure leaves the last applied map visible. Reopen the library after changing source files. Terrain remains atomic/pinned; countries and native TIFF metadata are still opened on library startup. Manual imports retain loaded real rasters and switch to manual mode; reopen folder to resume lazy discovery.

## Map/inference update (STEP 21A)

No new source files required. Inference defaults to weighted geometric compatibility in the interactive app; arithmetic can be selected. Smooth/native display tiles extend through zoom 14 without changing source resolution. A failed native metadata source is reported separately so other valid native sources remain available. Forest-class shares remain 0.1°; independent coastline clipping is pending. The online street basemap uses OpenFreeMap Liberty, retaining the bundled offline outline fallback.

## Coastline display (STEP 21B)

No new preprocessing required. Opening the GeoAtlasData root automatically makes raw/land/ne_10m_land.geojson available to the display-mask worker. If absent or invalid, the app uses the bundled generalized world outline. Data & map → Clip heatmap to coastline toggles the mask. Clipping is visual only, and the original land/terrain bundle remains the analytical domain. The artificial demo defaults to unclipped; enable clipping to preview the mask without scientific datasets.

For OpenFreeMap Liberty and Positron, coastline display now preferentially uses the existing street map's water polygons; the local Natural Earth file is only used for independent fallback clipping. The 0.1-degree analytical domain and all processed files remain unchanged.

## Stage a public overview release (STEP 22)

```powershell
.\.venv\Scripts\python.exe export_catalogue.py --data-dir "E:/GeoAtlasData" --release overview-v1
```

Stages all 16 core observations and optional countries at E:/GeoAtlasData/public-release/overview-v1. Use --pilot for terrain and tree cover only, or --output to choose another external directory. No source download, regeneration, upload or Git data commit. Gzip compression preserves Float32 bytes, NaN and scientific metadata; both compressed and decoded SHA-256 are recorded. The exporter rejects mismatched source sizes/hashes, invalid manifests, existing release IDs and packages over the default 150 MB budget. Fine TIFFs are not included. Test the exporter with `.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_export_catalogue.py -v`. The output is a staging artifact, not a browser-readable remote library yet. Review source citations and scientific validity before publication.

STEP 22.3: the exported catalogue can now be served locally from frontend/public/catalogue/overview-v1 and opened through the application's published library button. See data/catalogue/README.md for the PowerShell copy and verification commands. No data re-export is required.

## STEP 23.1 — coast distance and climate variability

Four additional range observations: coastDistance (km), temperatureRange (CHELSA BIO7, °C), precipitationSeasonality (BIO15, coefficient of variation ×100, %), driestMonth (BIO14, mm/month). These are independent measurements; presets are exploratory and related climate clues should not be double-weighted. Annual temperature range is not monthly temperature standard deviation. Dry-month precipitation does not identify the calendar month. CHELSA v2.1 baseline remains 1981–2010; see https://www.chelsa-climate.org/datasets/chelsa_bioclim. Source endpoints follow the existing historical CHELSA directory. Actual new TIFF metadata and availability are not verified; the pipeline checks 30 arc-second global extent, CRS, scale=0.1, offset=0 and plausible nonnegative values before writing. If a file differs, inspect the original metadata instead of forcing scaling. Source hashes and declared nodata/mask metadata are preserved. Public redistribution/provenance review is still required.

Coastal distance uses Natural Earth 1:10m coastline from the v5.1.2 repository tag, not the display mask. The source includes the Caspian Sea (https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-coastline/). Ordinary inland lakes are excluded. Existing terrain or land fraction defines eligibility. Densify line segments to at most 5 km spacing using a conservative angular bound, wrap antimeridian crossings, index 3D unit-sphere points with SciPy cKDTree, convert nearest chord to spherical kilometres, evaluate land-eligible cell centres in bounded row batches. Approximate, not exact vector-segment or road distance; coarse cell centres can lie offshore and generalized coast misses small islands. No native detail for these four observations. New SciPy dependency in pipeline requirements; no new frontend dependencies.

From the repository root in PowerShell:

```powershell
cd pipeline
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe coast_distance.py --data-dir "E:/GeoAtlasData"
.\.venv\Scripts\python.exe climate_seasonality.py --data-dir "E:/GeoAtlasData"
.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_geography.py -v
```

The scripts download missing originals only; the coastal vector is small relative to climate TIFFs. The climate script can run one layer at a time with --layers temperature-range, --layers precipitation-seasonality or --layers driest-month. Existing data remain in place. Reopen the local GeoAtlasData library to discover the new folders. Demo values are synthetic. New tests cover antimeridian distance, masking, climate scaling and frontend preset/slider registration. Full tests and real-data processing have not been executed in the editing environment (Git clone blocked by DNS).

## STEP 23.2c — Soil mineralogy preparation

Use the two original J2014-C2-SMA CLAY/SILT NetCDF files from https://doi.org/10.5281/zenodo.8091828 (CC BY 4.0) in DATA_DIR/raw/soil-mineralogy. Install requirements, then run from pipeline:

```powershell
.\.venv\Scripts\python.exe soil_mineralogy.py --data-dir "E:/GeoAtlasData"
.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_soil_mineralogy.py -v
```

Pinned original MD5 checks, coordinate validation (4322 x 2160 with two out-of-domain longitude centres removed), source variable metadata checks, mineral proportions 0..1 versus texture percentages 0..100 despite shared %w labels. Multiply texture percentages by mineral proportions and sum only represented fractions before overlap-weighted averaging to the standard grid. Do not normalize mineral sums or infer sand mineralogy. Invalid paired texture and source gaps remain unknown. Twelve mineral contributions plus clay/silt/derived sand: 15 independent Float32 bundles. Select a subset via --layers. These are modelled dominant-soil-unit estimates, not direct soil colours or full soil mineral measurements. Frontend and published catalogue registration remain separate pending real-data validation; no changes to existing releases. Tests and real-source execution pending local verification.

STEP 23.2c follow-up: all 15 soil folders now registered for local, synthetic demo and optional overview export. Slider ceilings use rounded observed maxima; mineral presets are exploratory and not colour predictions. Existing processed rasters do not need regeneration. Open local library or stage a new immutable release after frontend validation.

## STEP 23.2e — Observation-first soil pigment indices

Run `./.venv/Scripts/python.exe soil_mineralogy.py --data-dir "E:/GeoAtlasData" --layers red-soil yellow-soil` from pipeline. No downloads or regeneration of existing layers. Each index is 0–100 (not percent/probability): red=100*2H/(2H+G+0.01), yellow=100*G/(2H+G+0.01), where H/G are clay-only mass fractions. Compute at native grid before average resampling. Valid zero pigments yield zero; invalid or missing either pigment yields NaN. Factor 2 gives hematite greater heuristic weight, regularizer suppresses traces; neither is calibrated. No sand/coating/organic/moisture model. Visible clues have presets; technical minerals remain under Advanced mineralogy. Compare known locations; do not treat low scores as proof of absence. Browser and actual data validation pending.

GBIF compatibility: positive occurrence statuses `Detected` and legacy `Present` are both accepted (case-insensitive). The importer reports first-failure rejection counts; coordinate uncertainty, licence and taxonomic requirements remain unchanged. No need to redownload a newer Simple CSV solely for this status change.

## STEP 23.3a — Plant proximity

After importing the five GBIF presence rasters, run from pipeline:

```powershell
.\.venv\Scripts\python.exe plant_proximity.py --data-dir "E:/GeoAtlasData"
.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_plant_proximity.py -v
```

No new source downloads. Reuses SciPy and verifies the original occurrence and land-mask manifests, checksums and values. Computes distance to the nearest occupied 0.1-degree cell centre on a unit sphere, including across the antimeridian, in bounded row batches. Land-only output in five new folders (palms/eucalyptus/birch/olive/cactus-proximity); source DOI, contributor keys and occurrence raster hash are retained. The original presence layers are unchanged. Baobab is deferred. Reopen local library and choose Vegetation → Plant proximity. Default distance band 0–25 km with 100 km linear falloff and 0.15 compatibility floor; these are exploratory, not probabilities. Raw view is distance, not habitat. Apply rejects simultaneous proximity and recorded presence of the same taxon. Demo fields are synthetic placeholders. Remote catalogue registration and redistribution review remain pending. Local real-data execution and frontend tests are not yet verified.

Read-only GBIF diagnostic: `./.venv/Scripts/python.exe audit_plant_occurrences.py --source "E:/GeoAtlasData/raw/plants/0002682-261214114630708.zip" --taxon eucalyptus --country BR`. Reports interpreted taxon matches, name-only candidates, first rejection reasons, qualifying cells and species counts. Does not modify any data. Same quality filter as importer; no relaxation. It cannot diagnose records missing from the export itself.

The country audit also reports a counterfactual breakdown of blank coordinate uncertainty: otherwise qualifying coordinates, other coordinate problems, and additional occupied cells. These are counts only, not a relaxation of the importer, a verified positional accuracy estimate or a new raster.

### Extended plant coverage

Brazil audit: 4 strict eucalyptus records in 2 cells; 1,748 otherwise qualifying records with blank uncertainty add 306 cells. Optional `--extended` for both plant scripts creates separate rasters, retaining original strict layers. Blank uncertainty only is accepted; malformed or excessive known uncertainty, other quality issues and licence restrictions remain rejected. Manifests count unknown-uncertainty records and retain source attribution. Extended proximity uses the same experimental distance score as strict, not a calibrated uncertainty weighting; compare the two modes or adjust importance. Apply prevents same-taxon duplicate selection. Extended presence rasters are intermediate files; strict presence remains the advanced raw view. No catalogue publishing changes in this step.

## STEP 23.4a — Final cover expansion and plant quality UI

New pinned Copernicus LC100 2019 files from https://zenodo.org/records/3939050: Shrub (5.6 GB) and BuiltUp (585.1 MB). Run `./.venv/Scripts/python.exe land_cover.py --data-dir "E:/GeoAtlasData" --layers shrub-cover built-up-cover --tile-size 16`. Uses existing MD5 validation and bounded aggregation. Existing cover layers are not regenerated. Optional overview export and native local TIFF discovery supported. Built-up is regional cover, not population density. Plant proximity cards now show one taxon each, prefer extended when present and switch modes in Data quality; switching preserves draft range, weight and enabled state, and takes effect on Apply. Strict-only libraries still work. Existing plant data unchanged. Tests and actual raster outputs require local verification.

## STEP 23.4b — CHELSA BIO5 and BIO6

Run `./.venv/Scripts/python.exe climate_seasonality.py --data-dir "E:/GeoAtlasData" --layers warmest-month-temperature coldest-month-temperature`. Uses original 1981–2010 CHELSA v2.1 TIFFs, existing absolute-temperature decoding (uint16, scale 0.1, offset -273.15, effective nodata fallback), source metadata validation and regional aggregation. No other layers regenerated. Two optional local/demo/catalogue features with signed Celsius bounds and exploratory climate presets. BIO7 = BIO5 − BIO6 at source scale; avoid duplicate evidence. Source files and tests require local validation. New features remain at 0.1° at all zoom levels.

## STEP 23.4c — Global annual aridity index (local evaluation)

Use the article-cited Figshare version 5 (https://doi.org/10.6084/m9.figshare.7504448.v5). Download the annual archive and extract only ai_v3_yr.tif, including from the nested annual archive if needed, into raw/aridity/. Run `./.venv/Scripts/python.exe aridity.py --data-dir "E:/GeoAtlasData"`. Source checksum is recorded, not independently verified against a published digest. Pipeline requires integer EPSG:4326 30 arc-second raster, validates negative encoded samples in signed sources, averages and decodes once by 0.0001. The original annual uint16 TIFF lacks NoData and mask metadata: the user sampled zero at three ocean locations and positive values at all tested land locations. For this encoding only, zero is inferred background and excluded before averaging; genuine encoded land zeros cannot be distinguished. Explicit validity metadata takes precedence and valid zeros are retained when identifiable. Effective NoData and policy are recorded in the manifest. Unit 1 (dimensionless), 1970–2000 WorldClim climate normal; not the CHELSA baseline. Actual source metadata and tests pending. Local and demo frontend supported; remote exporter deliberately excludes this layer until exact version's redistribution terms are resolved (CC BY 4.0 listing vs non-commercial wording). Do not publish this raster until reviewed.

## STEP 24.2 — Seasonal rainfall preference

Run `./.venv/Scripts/python.exe seasonal_rainfall.py --data-dir "E:/GeoAtlasData"`. Automatically obtains CHELSA v2.1 BIO18 and BIO19 (1981–2010), checks matching source geometry and encoding, aggregates each with the existing precipitation decoder, and derives (cold-warm)/(cold+warm) from the regional means. Range [-1,1]; zero total or missing quarter means unknown. Unmarked precipitation zeros remain valid as in the existing CHELSA pipeline, with independent source validity caveat documented. No other layers regenerated. Raw source hashes retained. New Climate feature uses a signed diverging palette and editable presets. Only the derived layer is exposed/exported. Revised Mediterranean recipe uses seasonal preference plus annual precipitation, driest month, and BIO5/BIO6 instead of seasonality magnitude alone. Thresholds exploratory. Run `python -m unittest discover -s tests -p test_seasonal_rainfall.py -v`; actual source metadata and maps need validation.
