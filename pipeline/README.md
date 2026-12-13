# Data pipeline

Reserved for reproducible Python processing. First task: obtain a documented ETOPO release, normalize to a common grid, validate nodata and export an elevation overlay.

## Land-only elevation (STEP 08)

From the pipeline directory, using Python 3.12 and the existing virtual environment, run:

```powershell
.\.venv\Scripts\python.exe land.py --data-dir "E:/GeoAtlasData"
```

This reuses the downloaded ETOPO GeoTIFF and fetches the pinned Natural Earth land GeoJSON. Outputs in processed/land: manifest.json, land-relief.f32, land-fraction.f32. Select all three together in the frontend. The original relief dataset is not overwritten. Run Python tests with `python -m unittest discover -s tests -v` using the virtual environment. Land geometry is generalized and does not reliably exclude inland water or capture every island.
