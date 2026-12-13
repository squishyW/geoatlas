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
