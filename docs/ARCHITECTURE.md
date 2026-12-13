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
