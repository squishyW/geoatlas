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
