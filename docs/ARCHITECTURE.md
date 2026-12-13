# Architecture

React + TypeScript + Vite frontend; MapLibre GL JS for rendering. Offline Python pipeline for reproducible scientific data processing. No backend required initially.

## Boundaries

- Map: rendering and interaction only.
- Feature catalogue: stable identifiers, categories, units, source metadata.
- Evaluators: transform raw values and observations into compatibility scores in [0,1] or null (unknown).
- Engine: combine scores without feature-specific logic.
- Pipeline: download, verify, normalize, derive and export datasets.

Start with a weighted mean of known scores, accompanied by evidence coverage. Do not equate missing data with absence. Scores are not probabilities. Strict intersections and probabilistic models are later options.

Use a documented common grid, explicit CRS, cell registration, nodata and resampling rules. Categorical and continuous data need different resampling. Use physical distances for terrain calculations. Keep raw and generated datasets outside Git; publish reproducible recipes and manifests.

The first basemap is a development-only external demo style. Select a production provider or self-hosted basemap before deployment.

## Agreed analytical conventions

- Global rectangular EPSG:4326 grid: 0.1 degrees, 3600 columns by 1800 rows, north-west origin, row-major indexing. Grid definitions are configurable. Cell areas use a spherical approximation; rendering uses Web Mercator separately.
- Dataset-specific aggregation and typed raw values; do not confuse display interpolation with scientific resolution.
- A ParameterSource reads typed raw values by cell index. A ParameterDefinition compiles a typed observation once into an evaluator. bindParameter produces a uniform scoreAt(index) interface returning [0,1] compatibility or null.
- Scores are not calibrated probabilities. Missing evidence is excluded from compatibility and reported separately as weighted evidence coverage. All-unknown evidence produces unknown compatibility; no active weights produces unknown coverage too.
- Weighted arithmetic is the default inference strategy; weighted geometric is available internally. No strategy selector in V1.
- ETOPO relief range evaluator uses inclusive bounds and optional linear falloff in metres. It includes bathymetry until land-only processing is implemented.
- Zero-cost browser-first operation; local raw and processed data may live outside the repository via GEOATLAS_DATA_DIR. Python 3.12 is the pipeline development target.
- Higher-resolution rendering, data pyramids and regional inference are future work.

## First compatibility overlay (STEP 07)

The applied elevation observation binds to the imported relief raster. The renderer accepts a generic colorAt(index) callback, shared by raw relief and compatibility views; no full compatibility raster is allocated. MapLibre requests tiles at the current zoom, which sample the aligned 0.1-degree analytical grid using nearest neighbour. An explicit Apply action invalidates the previous tile source so typing and opacity changes do not regenerate tiles. The compatibility palette uses visible low scores and transparent unknown values. This is a single-parameter preview of mean surface relief (including bathymetry), not a land-only or calibrated probability map. Multiresolution data and combined inference are later steps.

## Land domain (STEP 08)

Natural Earth 1:10m land polygons (repository release v5.1.2) are rasterized at the original ETOPO 60-second source pixel centres before aggregation. Each analytical cell stores a mean of finite land-classified elevations and a separate sampled land fraction (land samples / all samples). A fraction greater than zero includes the cell in the inference domain; zero excludes it. Missing elevation inside the domain is unknown, not a mismatch. Negative land elevations remain valid. The paired Float32 rasters and nested manifest are loaded and validated together. The original two-file relief dataset remains supported for raw relief exploration.

This is a coarse domain: fractions are sample counts, not exact area, and small islands, inland waters and offshore parts of mixed cells may not be represented accurately. Land-only inference uses transparent outside-domain cells and grey unknown land cells. Future domains (coverage, country restrictions) should be independent of parameter compatibility. Next terrain parameter: local elevation standard deviation or range computed from valid land samples before downsampling, not absolute elevation. Preserve spatial scale and minimum sample-count metadata.

## Terrain variability (STEP 09)

The optional five-file terrain bundle contains land elevation, land fraction, population standard deviation and maximum-minus-minimum elevation range, with a shared manifest. Both terrain metrics are calculated from original finite 60-second land samples in each analytical 0.1-degree cell before downsampling. At least four valid land samples and at least half the classified land samples must be valid; otherwise both metrics are unknown. This is within-cell variation, not slope, viewshed, or a fixed-distance neighbourhood; the angular cell's physical width changes with latitude. The initial range defaults are exploratory, not statistically calibrated flatness classes.

The frontend binds each metric to the same range/tolerance evaluator and can show raw values or compatibility for one metric at a time. Raw terrain colours saturate at 500 m standard deviation or 2000 m range; numerical inspection retains the original values. Changing the selected metric resets the observation to that metric's default. Existing two-file relief and three-file land imports remain supported. The next step is joint inference over independently enabled observations; standard deviation and range are related and should not be treated as independent probabilistic evidence.

## Named observation presets (STEP 09.1)

ObservationPresets.ts is the metric-specific catalogue of stable preset IDs, labels and numeric range/tolerance values. Presets populate the editable draft fields and use the same evaluator as custom observations. A preset is recognized by exact numeric equality; manually changing any field to a nonmatching combination shows Custom values. The map changes only on Apply filter, and the applied observation is displayed separately. Presets are exploratory shortcuts for the current dataset and analytical resolution, not calibrated or mutually exclusive terrain classes. Elevation presets describe altitude, not flatness. Future multi-parameter controls should reuse this catalogue; compound landscape presets (e.g. high plateau = high elevation plus low variability) are a separate future feature.

## Multi-parameter inference (STEP 10)

CombinedInference.ts binds multiple weighted evaluated parameters to the same grid, validates grid alignment and unique active IDs, and invokes the chosen inference strategy for each requested cell. The default remains weighted arithmetic; no strategy selector is exposed. Known zero is a mismatch but not a veto. Missing scores are omitted from the mean and reduce weighted coverage. No active observations gives unknown compatibility and unknown coverage, and the UI hides the combined overlay. The land domain is applied before scoring. Coverage is available as its own map and is reported alongside compatibility and per-parameter scores in the location inspector.

ObservationSettings.ts maintains separate draft and applied configurations for each metric, including enable flag, named or custom range and positive relative weight. Editing a metric no longer resets the other observations. Apply validates and commits enabled observations and the inspected observation atomically; unavailable parameters cannot become active. Disabled, uninspected drafts are retained for later editing. Raw and single views inspect the selected metric independently of combined selection. Imports and Reset restore elevation-only defaults. Terrain standard deviation and range are correlated; prefer one or divide their combined weight. A future strict intersection mode and compound landscape presets remain possible without changing the existing evaluator contract.

## Feature registry and dataset store (STEP 11)

FeatureRegistry.ts is the central registry for scalar range observations. Each entry supplies category, label, description, unit, ordered compatible dataset IDs, default observation, presets, validation/binding, value formatting and raw visualization. Feature IDs and the lists of observation controls, selectors, presets, legends and inspected values are derived from the registry. New scalar range features can register a definition without adding feature-specific branches to App.tsx or ObservationSettings.ts. The generic ParameterDefinition and inference contracts remain unchanged; categorical, RGB and other observation editors and raster representations still require additional adapters.

DatasetStore.ts owns the in-memory manifest-ID-to-raster mapping. Imports are validated before replacing the store. Existing two-file raw relief, three-file land and five-file terrain bundles remain supported; base bundles are replaced atomically, removing stale domain and terrain rasters. Registered additional scalar manifest/raster pairs can be added incrementally without discarding unrelated datasets. Land-only elevation takes precedence over raw relief when both are present. The land domain remains independent of the selected feature. Unknown or incompatible dataset IDs/units are rejected; checksum/grid validation is retained. The UI lists provenance, file sizes and limitations. Local data stays outside Git; refresh still requires reimporting, and per-dataset unload, persistence and streaming are future work.

## Annual precipitation (STEP 12)

The independently imported CHELSA BIO12 scalar layer uses the same range observation, weighted combination and coverage logic as terrain. The feature registry imports PrecipitationFeature.ts; no App.tsx changes are required. The raw palette uses dry-to-wet colours, distinct from compatibility. Thresholds are exploratory precipitation classes, not formal aridity classifications. The native source is retained for future high-resolution tiles. Processing does not treat unknown precipitation as zero.

## Upcoming domain and rendering work

After adding temperature, prioritize a coverage-domain prototype and multiresolution display before expanding the catalogue substantially. Street View coverage is an eligibility domain (inside/outside/unknown), distinct from scientific evidence coverage. Camera generation, vehicle and other metas are optional dated observations with provenance and known/unknown semantics; country-level coverage is only a coarse approximation. Use only data that can lawfully be imported and redistributed, or explicitly user-supplied local data under its applicable terms. Do not equate no record with no imagery or scrape providers.

0.1-degree inference and nearest-neighbour rendering remain unchanged for now. Display interpolation can reduce visible blockiness but cannot add scientific detail. A future native-resolution/LOD tile provider will use preserved source data and on-demand visible tiles, with explicit scale and nodata rules. Raw detail and combined inference must be distinguished: fine raw tiles do not make coarse compatibility more precise; fine combined inference requires aligned higher-resolution data and scale-aware derived terrain metrics. Consider optional smoothing only for display and never blend across the land-domain boundary or missing values. Keep memory and hosting costs bounded.

## Mean annual temperature (STEP 13)

CHELSA BIO1 shares the BIO12 baseline and grid conventions but uses an affine scale/offset conversion to Celsius. TemperatureFeature.ts registers a scalar range feature with cold-to-hot raw colours, named exploratory presets and support for negative values. Imports are independent; the inference engine and UI remain unchanged. Mean annual temperature and precipitation are related but neither captures seasonal variability. The next priority is a versioned coverage-domain prototype and licensing research, then higher-resolution map tiles and geographical benchmarks.

## Exploration domains (STEP 14.1)

ExplorationDomain.ts separates eligibility from weighted compatibility and evidence coverage. Land, selected countries (union), and optional imagery eligibility intersect: outside dominates unknown, unknown dominates inside; inactive domains are neutral. Outside cells are transparent, unknown eligibility is amber and unscored. Raw values remain inspectable on land even outside user-selected restrictions. Natural Earth admin-0 polygons are rasterized by cell centre into little-endian uint16 country IDs (zero = unassigned), with a manifest catalogue. The imagery prototype uses uint8 codes 0 outside, 1 inside, 255 unknown; its deliberately artificial pattern is explicitly marked TEST ONLY. A separate versioned domain loader validates grid, byte size, checksum, metadata, catalogue and values. Country and imagery imports do not replace scientific rasters. The prototype only accepts explicitly synthetic imagery; no real imagery importer or roadline layer is implemented yet. A provider adapter requires rights review and source-specific semantics, including what constitutes confirmed absence. Do not equate absence of observations with confirmed absence of imagery. Higher-resolution vector/tile coverage and density display remain future work.

## Native zoom detail (STEP 15.1 — superseded prototype)

A development-only local Python service reads bounded GeoTIFF windows and serves 256x256 little-endian Float32 Web Mercator XYZ tiles on demand. The browser uses its existing registered raw palettes and applies the same 0.1-degree eligibility constraints at each tile pixel; native land masks additionally exclude ocean samples when the land domain is active. The catalogue advertises compatible dataset IDs and units, native angular resolution and supported tile zooms. The Vite same-origin proxy forwards requests to loopback port 8765. No new dependencies or global high-resolution arrays; the service uses a 64-tile memory cache and two concurrent raster reads. Start/stop is explicit. No arbitrary filesystem paths are accepted from requests. Native source identity is based on expected filename and encoding, not a byte-for-byte comparison with the processed manifest; use the original source files that produced the analytical rasters.

Low zooms retain the existing analytical tiles; raw views switch to nearest native samples at tile zoom 6 (ETOPO source max zoom 7, CHELSA max zoom 8). Overzoom does not increase native resolution. Detail applies to elevation, precipitation and temperature only. Std/range are scale-dependent and remain at the original 0.1-degree footprint. All compatibility scores, evidence coverage, location inspection and country/imagery eligibility remain coarse. Missing fine data is transparent, not zero. The service is optional and intended for local development; production static tile delivery, fine-grained combined inference, optional display smoothing and regional numerical inspection remain separate milestones.

## Browser multiresolution inference (STEP 15.2–15.5)

Offline prepare_detail.py creates tiled, compressed EPSG:4326 native-resolution physical-value TIFFs and a native uint8 land mask. The prototype Python HTTP service is retained only as a historical/reference implementation; no frontend network calls or Vite proxy are required for detail. GeoTIFF.js 2.1.3 reads selected local File objects in two module Web Workers. Each worker caches up to 64 numerical Web Mercator tiles. The client schedules at most two active jobs, removes cancelled queued work, signals cancellation to active reads, transfers tile buffers and terminates workers on unload/replacement. Full-resolution global rasters are not loaded into RAM. Detail files are selected together; a new import replaces the previous detail set. Their source identity is validated by expected filename and grid, not yet by a signed/checksummed cross-dataset catalogue.

Raw, single compatibility, combined and evidence coverage use automatic native tiles at XYZ zoom 6–8. Features with an available supported detail source use nearest native sample values at the tile pixel centre, otherwise use their existing coarse cell sample. The feature registry now supplies compile() so the same evaluator is used by coarse and detailed inference; defaultInferenceStrategy remains weighted arithmetic. Known missing native values are not substituted by coarse values. Coarse land/country/imagery eligibility is retained and intersected with native land classification when the land domain is active. The UI lists which active features use native versus coarse data. Numerical inspection remains explicitly coarse, and higher zoom overzooms rather than creating new scientific samples. This is mixed-resolution inference, not yet a globally uniform fine analytical grid. Both the sample support and the score may change between overview and detail.

The optional experimental native terrain variability layer is a latitude-adjusted approximately 10 km square neighbourhood (5 km half-width), calculated using summed-area tables over bounded strips of native ETOPO, wrapping longitude. Centre and contributing samples are land-only; min four valid and at least half land samples valid. The experimental opt-in prevents silently substituting a statistic with different spatial support. At overview zoom variability remains the original angular cell statistic; local relief remains coarse. A consistent fixed-scale coarse overview, physical-distance calibration, detail-aware inspector and static hosting strategy are still pending. No new Python dependencies. The base map still requires its external map provider.
