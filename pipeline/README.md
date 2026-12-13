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
