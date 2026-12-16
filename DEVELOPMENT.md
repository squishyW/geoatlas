# GeoAtlas

GeoAtlas is a browser-based world atlas for landscape study and post-round GeoGuessr practice. Explore a single property or combine observations such as low relief, high tree cover and cool annual temperatures. Click a location to see the underlying values, the contribution of each clue and how much evidence is available.

See [Scientific inference](docs/INFERENCE.md) for the applied plan, sampling rules, model version and extension checklist. See [Catalogue acceptance](docs/ACCEPTANCE.md) for the real-data smoke tests and integration checks.

## Screenshot reasoning

In **Observations → Scene reasoning**, record visual evidence alone or import a [linked scene](docs/SCENES.md). Review original hypotheses, edit targets and use explicit Apply. Core and supporting proposals start enabled. Speculative proposals start disabled. These categories, identification certainty and regional representativeness have no mathematical influence. The lightweight JSON preset importer remains available.

Use **Evaluation → Evaluation session → Export feature dictionary** with the [screenshot-analysis template](docs/SCREENSHOT_PROMPT.md). V2 sessions optionally preserve the applied scene alongside actual scientific settings and separate evaluation notes. The original scene can also be exported independently.

## Development

Requires Node.js 22.12+ (or a compatible newer LTS) and npm.

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite. Run `npm test` for the frontend tests and `npm run build` for the type check and static production bundle. Serve `frontend/dist` over HTTPS or localhost. Map rendering requires WebGL. The default basemap is OpenFreeMap Liberty (OpenStreetMap roads and labels; requires an internet connection). If initialization fails or does not initialize within 30 seconds, the app uses a bundled Natural Earth world outline.

## Explore a map

1. Choose **Load demo datasets** to try artificial landscapes. A browser worker prepares elevation and a land mask. Applying or inspecting another clue generates the additional rasters on demand.
2. For real geography, prepare a library using the [Python pipeline](pipeline/README.md). Choose its folder in **Data & map**. GeoAtlas discovers supported manifests and loads selected raster bundles on demand, retaining the validated terrain bundle and country domain. Individual manifest/raster imports remain available. Scientific files stay on your machine. A public scientific catalogue is proposed.
3. Use **Raw layer** to explore a numerical property, or select observations, set ranges or weights and choose **Apply**. **Evidence** shows the fraction of active weight supported at each cell. Compatibility defaults to a weighted geometric mean over known observations; arithmetic averaging is selectable for comparison. A high score can have very little supporting evidence.
4. Click the map and open **Location** for the 0.1° analytical cell. With suitable local GeoTIFFs, zooming can display finer source values while the inspector continues to report the overview cell.

## Implemented observations

| Observations | Data adapters and scope |
| --- | --- |
| Elevation, elevation variability and local relief | NOAA ETOPO 2022 and an optional Natural Earth land domain |
| Mean annual temperature and annual precipitation | CHELSA 1981–2010 climate normals |
| Tree, bare, grass and crop cover, plus seven forest-class shares | Copernicus LC100, 2019 |
| Dry topsoil colour | Regional Australian CSIRO pilot with a user-supplied, confirmed source raster |
| Six plant groups | DOI-cited GBIF exports. Recorded presence contributes within its cell. Unrecorded cells remain unknown. |

Country filtering and a synthetic imagery-coverage fixture are available. Real Street View coverage, vehicle metas and licensed community clues are future work. Source adapters and fixture tests have different verification scope from a geographically benchmarked public dataset release.

See the [architecture and coastline design](docs/ARCHITECTURE.md), [public delivery proposal](data/catalogue/README.md), [data sources and attribution](docs/DATA_SOURCES.md) and [roadmap](ROADMAP.md). Application code uses the [MIT licence](LICENSE). Each dataset retains its own licence.

The basemap selector on the map also offers Positron, the previous world reference and the bundled offline outline. Use Reload map / Retry streets to recover after network failures; expand Map resource warning for details.

### Composite landscape presets (STEP 24.1)

Open Landscape presets in the observation panel. Choose one of 14 exploratory recipes, preview the exact clues and weights, then Load. Replace clears other draft selections (including extras); Merge adds missing clues and preserves active user edits. No duplicate feature weights are accumulated. Recipes are disabled when required datasets are missing; no partial application. Edit the resulting individual observations and click Apply to load and score them. Presets reuse existing layers, not additional data. Thresholds are uncalibrated landscape hypotheses; validate against representative scenes and avoid combining correlated evidence uncritically.

STEP 24.3a: refined five landscape presets following visual review: green hills and dry shrubland now include summer warmth, hot and cold deserts distinguish mean annual temperature around 18 °C, and settled agricultural countryside requires nonzero built-up evidence for a positive complete-evidence match. Thresholds remain exploratory, no new datasets. Missing evidence is still omitted by the inference engine; STEP 24.3b adds the separate coverage display filter.

STEP 24.3b: Minimum evidence coverage is a combined-heatmap display control (Off by default; 0–100% slider and shortcuts). Not every location contains every selected dataset value. Coverage measures known applied weight, not reliability or probability. Below-threshold cells are transparent; compatibility, Evidence view, raw/single maps and eligibility remain unchanged. The coarse inspector reports coverage and whether it meets the threshold; native detail may differ at individual pixels. No datasets regenerated.

STEP 24.3c: green hills and dry shrubland now include BIO6 (−5–30 °C, tolerance 8; −10–35 °C, tolerance 10 respectively; weight 0.75 each). User's 100% evidence screenshots retained northern matches, so these exploratory climate constraints intentionally reduce cold continental matches. Minimum evidence coverage controls and full missing-data explanation moved to Data & map, below Map view. Observations shows a compact reminder with Off/Edit only while a nonzero threshold is selected; Evidence shortcut and map legend remain. No scoring, data or catalogue changes. The other twelve recipes are unchanged.

### Disk-efficient local catalogue delivery

Set `GEOATLAS_CATALOGUE_DIR` in `frontend/.env.local` (see `frontend/.env.example`) to the exported release directory, for example `E:/GeoAtlasData/public-release`. Start `npm run dev` and use the same `?release=overview-v4` URL; Vite serves the existing archives directly at `/catalogue/<release>/...` on localhost. No copies to public or dist are needed. Without the setting, the development route can still use legacy `public/catalogue` copies. Restart Vite after changing the setting. The development/preview route is loopback-only, validates asset paths and streams gzip archives unchanged. Production builds now contain only the app shell; public catalogue hosting must be provisioned separately on the same origin. Do not deploy the local-preview exports. Verify the originals exist before deleting redundant local copies.

### STEP 25.1 — Gameplay usability

Development now defaults to overview-v4 at the ordinary localhost URL. Click Open scientific catalogue to load it; saved local libraries retain their existing restore behavior. `?release=overview-v2` etc. still override the default. Set GEOATLAS_DEV_RELEASE to change the dev default; GEOATLAS_PUBLIC_RELEASE is a separate build-time option (default overview-v1). Only approved releases may be hosted publicly. No files are moved or copied. Observations puts Apply/Clear above the preset picker, with Browse clues and Selected views; loading a preset closes its picker and opens Selected, showing all chosen clues regardless of browse category/search. Clear returns to Browse. Advanced inference strategy and native-detail diagnostics move to Data & map; nondefault strategy and active evidence filters retain compact reminders. No scoring changes. Natural/global and viewport heatmaps are deferred until after practical NMPZ evaluation.

STEP 25.2: Location inspector prioritizes coarse applied compatibility and evidence coverage, followed by collapsible colour-coded applied clue groups (weak/no match, partial, strong, unknown). Each clue shows the actual local value, applied target, tolerance, weight and score. Bands are descriptive only. Full parameter inventory is collapsed and grouped by category; distinguishes unloaded datasets from missing values, with no automatic downloads. Location/resolution, domain and interpolated values remain accessible. Applied results are available even while inspecting a raw layer. Scientific inference and datasets unchanged.

STEP 25.3 — Rendering efficiency: share separable interpolation geometry across observations within a tile (and native coarse preparation), reuse discrete colours within close-zoom tiles, preserve the current bounded PNG cache. Regression tests compare exact RGBA with the prior renderer at global, seam and close zoom and verify missing/coverage semantics. Run npm run benchmark:render for synthetic CPU-only before/after median times; does not measure network, PNG encoding, native IO or browser frame rate. No datasets, disk copies, persistent caches or score changes. Practical check: load one preset, apply another, pan/zoom and revisit, change opacity, click several locations, compare evidence and native views. Record any stalls before STEP 26 NMPZ evaluation.

### STEP 26 — JSON observation presets

During practice evaluation, use Observations → Import JSON preset. Paste JSON or open a .json file, then Load clues and Apply. A valid import replaces all draft selections, including extras; invalid imports leave existing drafts and applied map untouched. Example: `{"schema":"geoatlas-preset-v1","name":"Example","observations":[{"id":"localRelief","min":0,"max":150,"tolerance":100,"weight":1}]}`. Feature IDs are the exact keys in FeatureRegistry.ts and ExtraFeatures.ts. All range values use native dataset units. Soil colour uses id soilColour, hex, sigma, weight; recorded occurrence extras use id and weight. Plant proximity uses range fields. Unknown IDs, unavailable datasets, duplicate clues, conflicting plant variants, nonnumeric/invalid settings and unknown fields are rejected. No imports trigger downloads until Apply. The format is data-only; no map settings, code or network URLs are accepted.

### Evaluation sessions and diagnostics (STEP 26.1, 26.2 and partial 27)

Combined Apply validates enabled clues and requests their layers plus any required base bundle. Single match validates and previews the selected draft separately. Raw layer inspection needs no valid target. A failed selection leaves the applied map intact. The common inference default is geometric. Callers relying on the old implicit arithmetic engine or renderer default should now pass weightedArithmetic or the arithmetic mode explicitly. Neither formula changed.

1. Open a library or demo and Apply at least one observation. For repeatable evaluation, enable **Data & map → Map display → Lock Combined and Evidence**. Both views then use discrete 0.1° cells at every zoom. Raw and Single preview retain exploration settings. Unlocking restores smoothing and native preferences. Interpolated overview scores and finer native pixels can differ from analytical scores.
2. Expand **Evaluation → Evaluation session**. Enter a name, optional notes and optionally both ground-truth coordinates in decimal degrees. Export downloads a local geoatlas-session-v2 JSON file containing applied clues including extras, strategy, minimum coverage, resolution preferences, selected country values and active domain checksums. No screenshots, raster bytes, camera position or unapplied edits are included.
3. Open the same catalogue and any required domain files. Choose the JSON file and press **Replay and replace drafts**. Replay checks the release when present and the complete sorted list of available scientific raster IDs and SHA-256 checksums. Even additional datasets change this identity. Demo uses a separate version identity. Replay loads required clues through the existing library, replaces drafts and applied settings together on success, opens Combined and selects the saved truth for inspection if present. Unlocked native detail depends on locally available files. Sessions stay in the browser and downloaded JSON. New sessions pin weighted-compatibility-v1 and identify each applied analytical source separately. Older geoatlas-session-v1 files load under their original model and upgrade on export. Incompatible models and mismatched prepared sources are rejected before replay commits. Existing geoatlas-preset-v1 files still load editable drafts through Observations.
4. Click a location and expand **Location → Sensitivity and vetoes**. Each row compares the original analytical score to the result after omitting one clue and shows changed coverage. Missing data contributes no mismatch. Geometric zero matches are listed together, with an additional result omitting all vetoes when several occur. Removing clues changes normalization. Empty or wholly unknown evidence has no compatibility. These calculations never alter map scores.

The 14 landscape recipes remain the evaluation baseline. Sessions support manual replay and explicit quantitative evaluation.

### Quantitative evaluation (Batch 2)

Under **Evaluation → Evaluation session**, optionally enter both truth coordinates, or use **Use selected map location**, then open **Quantitative evaluation**. Run the applied strategy or compare geometric and arithmetic sequentially. The optional global sensitivity checkbox adds work for every applied clue. Evaluation does not change the map, strategy or observations. It always reads discrete analytical cells, regardless of lock, interpolation, native files, zoom, opacity or viewport. Changes to applied inputs or session metadata invalidate results. Cancel stops the scan at a cooperative checkpoint. No scan starts automatically.

**Export report** downloads geoatlas-report-v1 with the validated session, analytical model version, configuration and numerical results. Use the nested session object for replay. A report without a supplied name uses Evaluation. Native preferences in the session describe exploration only. **Export feature dictionary** provides geoatlas-features-v1, with registry IDs, target bounds, presets, active source metadata, availability and interpretation cautions. Synthetic demo data is explicitly flagged.

#### Interpreting areas and ranks

- Area is km² on the grid sphere (radius 6371.0088 km). Each latitude row uses the exact spherical area of its first cell because columns have equal angular width. Multiply by the validated terrestrial fraction when available. Otherwise count full cells, which may include water. Geographical extent does not measure gameplay probability.
- Only inside-domain cells contribute. Outside and unknown eligibility are excluded, with the latter counted separately. Eligible area equals scored plus unscored area. Zero is scored. Missing all positive-weight evidence gives a null score. Maximum, lower area-weighted median, zero area and inclusive candidate thresholds 0.25, 0.50, 0.75 and 0.90 use known scores. Coverage bins include all eligible cells and use [0,25%), [25,50%), [50,75%), [75,100%) and exactly 100%. Filtered area counts all eligible cells failing the production coverage gate, including insufficiently supported unknowns. It overlaps the other categories. The filter changes visibility only.
- For known truth, let G be area strictly above its full-precision score, T exactly tied area, K scored area and U unscored eligible area. Primary rank is (G+T)/K. Lower is better. Strict rank is G/K and tie mass is T/K. Top 1%, 5% and 10% require the entire tied group to fit. Bounds over all eligible area are (G+T)/(K+U) through (G+T+U)/(K+U). A filtered truth retains its rank and hidden flag. Missing, outside or unknown-eligibility truth cannot receive a rank.
- At 10, 25 and 50 km, include whole eligible cell weights when the cell centre is within the great-circle radius of the actual coordinate. Best and area-weighted mean use only known scores. Known and eligible extents are reported separately. Neighbourhoods may contain eligible cells even when the exact location is excluded.
- Optional sensitivity reports known and zero area per clue. Exclusive geometric veto means the only zero in that cell, shared means at least one other zero. Shared areas overlap. Arithmetic has no vetoes. Compare each omission against the common all-clue candidate areas. Omission renormalizes known weights and can expand or shrink area. These changes do not quantify Shannon information.
- Processing yields to the browser between bounded blocks. The weighted median uses eight byte-selection passes over temporary Float64 score and area pairs (16 bytes per scored cell, roughly 99 MiB for a completely scored world per strategy). No source raster copies are needed. Global omissions reuse sampled values but can require quadratic aggregation work in the number of clues. Browser memory reclamation and run time vary.
