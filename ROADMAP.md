# Roadmap

The observation engine, local libraries and native detail rendering are implemented. The current reliability milestone covers grid agreement, cell-local occurrence evidence, worker-generated demo layers and a bundled fallback map. Before a public scientific release, verify representative values against publisher files and trial a small manifest-driven download within a measured bandwidth budget. See the [delivery proposal](data/catalogue/README.md) and [coastline design](docs/ARCHITECTURE.md#proposed-independent-coastline-clipping).

## Original milestone sequence

- 0.0.1 — Interactive map, application shell, documentation.
- 0.0.2 — Reproducible elevation data pipeline and first raster overlay.
- 0.0.3 — Feature registry, typed observations and evaluators.
- 0.0.4 — Combine elevation, flatness, coastline distance and climate.
- 0.1.0 — Usable public release, tests, documentation and deployment.
- 0.2.0 — Soil, geology and vegetation.
- 0.3.0 — Optional, appropriately licensed community and camera metas.
- 0.4.0 — Explanations, history and geographic similarity search.
- 0.5.0 — Empirically validated statistical inference.

Milestones are provisional. No fabricated geographical data in production layers.

## Historical implementation notes

The steps below record the state at each milestone. The [README](README.md) describes the current application.

- STEP 12: annual precipitation (CHELSA BIO12).
- STEP 13: mean annual temperature (CHELSA BIO1; implementation complete, real-data verification pending).
- STEP 14: coverage-domain prototype and source/licensing audit; separate evidence coverage from panorama availability.
- STEP 15: multiresolution visualization prototype and geographic benchmarks.
- Then climate seasonality, vegetation, categorical climate, soil/geology and optional licensed camera/vehicle metas. Coastline distance is deferred. Ordering is provisional; source rights and actual dataset validation gate release.

- STEP 14.1: country restriction and three-state coverage prototype implemented; verify locally. Synthetic fixture only. STEP 14.2: resolve authorized Google coverage sources. STEP 14.3: real coverage geometry/tile adapter and rasterization after permission. STEP 15 may proceed in parallel with source research.

- STEP 15.1: on-demand local native raw tiles for ETOPO and CHELSA implemented; verify with real data. STEP 15.2: detail-aware numerical inspection, aligned fine inference and terrain-scale design; production static delivery to be evaluated separately.

- STEP 15.2–15.4: browser-side tiled GeoTIFF reads, automatic raw/single/combined/evidence detail, two-worker cache and cancellation implemented; verify locally. No Python runtime server. STEP 15.5: optional experimental fixed 10 km terrain std layer implemented, consistent overview and preset calibration pending. Detail-aware inspection and deployment remain future work.

- STEP 15.6: smooth mask-aware scalar visualization by default; single remembered local dataset library, advanced manual imports retained; native detail optional. Verify actual browser behaviour. Next prioritize post-round study workflow and convenient observation entry, then further geographical features and a versioned public static data catalogue. Real Google coverage remains pending authorized data.

- STEP 16: Copernicus 2019 tree, bare/sparse ground, grass and crop cover fractions. Default preparation downloads tree and bare; grass and crops optional. Automatic library discovery and smooth heatmaps supported. Real-source processing and full browser verification pending. Next: soil colour/properties and climate seasonality, followed by observation study workflow and further land-cover distinctions.

- STEP 17.1: in-memory synthetic demo library with all nine range features, explicit isolation and missing-data tests. STEP 17.2: shared typed model/evaluator registry (range, colour, categorical, boolean); heterogeneous feature ingestion/settings/UI still pending. Observation-first UI with category/search, cards, presets, two endpoint sliders, exact values and separate data/map and location tabs implemented. Verify local build, interaction and demo performance. Next: soil-colour source/adapter and actual colour observation card, then categorical sources.

- STEP 17.4a (prioritized before soil colour): five forest subtypes and two broad leaf-type shares from one LC100 discrete classification download. Individual range cards, presence presets, demo and library integration implemented. Isolated synthetic aggregation tests passed; original-data processing and frontend verification pending. Full multi-category observation controls and species-level distributions remain pending. Next: soil-colour source/adapter and colour control (STEP 17.3).

- STEP 18: Forest types nested under Vegetation, opacity returned to the observation panel, automatic native detail discovery and smooth mixed-resolution maps; prepared elevation/climate and original LC100 coverage detail supported, coarse fallback and diagnostics. Verify real-source metadata/decoding and zoom on the main computer. Next: STEP 17.3 soil-colour adapter and controls (regional pilot if global licensing/download unresolved), followed by individual tree taxa under Vegetation (source validation and dynamic dataset loading). Finer forest-class fractions, scale-consistent terrain metrics and a detail-aware inspector remain open.

- STEP 19: soil colour and six independently selectable plant/taxon presence observations integrated into observation panel, demo library, combined inference, native mixed-resolution inference, coverage and location inspection. Regional Australian RGB preparation adapter and GBIF DOI-cited Simple CSV presence-only importer implemented; no real source downloads or full frontend build verified. Four isolated Python aggregation tests passed; added frontend regression tests. Next: verify Australian topsoil encoding, prepare first real plant export, and implement independent coastline clipping; later validated modeled plant ranges, global soil colour and finer forest/soil layers. Do not interpret presence-only evidence as absence, density or probability.

- STEP 20.1–20.2: local catalogue and selected-layer transaction implemented. Supported manifests are discovered without decoding unselected raster payloads; Apply/inspection load and validate needed layers, keep terrain/country domain, reuse verified arrays and release inactive layers. Inspector/inventory distinguish unloaded data from missing values. Verify with real local files and run frontend regressions. STEP 20.3: byte-budget/cache and background validation; then independent coastline mask and public catalogue delivery.

- STEP 21A: interactive geometric intersection (arithmetic comparison), per-clue smooth combination, display tiles through z14, source-level native metadata diagnostics, OpenFreeMap Liberty street basemap and selected-location marker. Verify with laptop demo and real native files; independent coastline clipping and finer forest-class fractions still pending. No new scientific data downloads or dependencies.

- STEP 21B: first independent vector display coastline mask (existing local Natural Earth 1:10m / bundled 1:110m), browser worker, bounded tile cache, clipping for coarse/smooth/native overlays, UI alignment fixes. Four isolated geometry tests passed; run full frontend suite and test the real local mask. Detailed coastline source delivery, small-island scientific eligibility, lake coverage and performance remain open. Next: public on-demand scientific catalogue/delivery pilot.

- STEP 21B follow-up: prefer existing street-map water polygon compositing in Liberty and Positron; retain independent Natural Earth mask only as a fallback. Fixes clipping omissions from generalized outline where scientific data exist. Real small-island data coverage remains separate.

- STEP 22.1–22.2: measured real global overview compression (~89.81 MB excluding duplicate elevation/land and countries), versioned local gzip catalogue exporter and integrity/rollback tests. No deployment or remote reader yet. Next verify actual staged export and implement remote provider plus bounded browser cache; investigate COG/range sources for native detail (~1.80 GB prepared files exceed a single 1 GB site). Verify exact CHELSA citation and source rights before public release.

- STEP 22.3: implemented same-origin remote gzip catalogue reader with bounded downloads, compressed/decoded checksums and shared atomic selection loader; local Vite pilot and tests added. Next verify actual staged release in browser, then persistent cache, publication and native regional delivery.

- STEP 22.4a: viewport performance first pass — bounded MapLibre retention and 512-entry/48 MiB rendered PNG LRU per overlay revision; exclude degraded/aborted renders and invalidate on changes. Four isolated cache tests passed. Verify warm panning and zoom; profile cold render/main-thread interpolation before deciding on worker refactor or bounded prefetch. Persistent scientific download cache remains a distinct next step.

- STEP 23.1: added coastal distance (Natural Earth incl. Caspian), BIO7 annual temperature range, BIO15 rainfall seasonality and BIO14 driest-month precipitation; pipeline, presets, local/demo/public catalogue integration and regression tests committed. Validate source TIFF metadata and run real pipeline, then export new immutable catalogue. Next: individual vegetation occurrences and soil colour.

- STEP 23.2c: user generated all 15 soil rasters (1,496,747 valid texture cells, 1,481,517 mineral cells, zero invalid texture sums). Registered in Soil & geology, grouped pigments/texture/mineralogy, with exploratory ranges and synthetic demo fields. Optional overview export and attribution supported; existing releases unchanged. Local frontend tests, visual validation and release staging pending.

- STEP 23.2e: experimental red/yellow soil observation cards and native clay pigment index rasters, advanced mineralogy grouping, intuitive texture shortcuts, local/demo/optional catalogue registration. No direct global colour claims. Validate indices geographically before treating them as useful clues; no public deployment.

- STEP 23.3a: five GBIF proximity layers from validated occupied cells, local/demo registry and distance presets. Retain raw presence, defer baobab, block same-taxon duplicate evidence on Apply. Proximity is not absence or a species range model; validate local maps, then extend the catalogue (STEP 23.3b) and composite landscape presets (STEP 24).

- STEP 23.3a follow-up: user visually verified eucalyptus proximity (Australia/Iberia prominent; Brazil weak). Added prominent registered-observations warning in active selection and plant groups, plus read-only country/taxon archive audit using shared import quality filters. No change to quality criteria or distance scores. Investigate Brazilian coverage before adding alternative plantation evidence; proceed with catalogue and landscape presets independently.

- Brazilian eucalyptus audit: 1,885 candidate records, only 4 qualifying in 2 cells; 1,748 rejected in combined coordinate/uncertainty parse category. Relevant species already present. Added counterfactual blank-uncertainty audit to quantify potential extra coverage without changing strict import or raster data. Future decision on lower-confidence evidence is separate from catalogue and preset implementation.

- STEP 23.3a extension: Brazilian audit confirms all 1,748 parse-category exclusions were blank uncertainty alone (2 → 308 occupied cells). Implement optional extended occurrence and proximity rasters for five plants, with clear separate UI groups and duplicate protection. Strict layers unchanged; same uncalibrated distance model for comparison. Validate local data before catalogue integration.

- STEP 23.4a: user approved final release expansion. Consolidated strict/extended plant proximity into one visible card per taxon with advanced data quality toggle, extended preferred. Added pinned 2019 Copernicus shrub and built-up cover to pipeline, frontend, local native and optional catalogue registration. Remaining planned pre-release data: aridity and BIO5/BIO6; then catalogue consolidation and composite landscape presets. Local verification pending.

- STEP 23.4a follow-up: user observed abrupt built-up heatmap change at native zoom in Nigeria. Regional cover range matching now remains at 0.1° in combined, single compatibility and coverage modes; original LC100 native pixels remain accessible in raw view. Applied to all six native cover fractions for consistent semantics. Coastline distance moved to Terrain; no data regeneration. Regression tests added; local verification pending.

- STEP 23.4b: add CHELSA BIO5/BIO6 climate normals to existing climate pipeline using signed absolute-temperature decoder, frontend seasonal temperature group, demo and optional catalogue. User confirmed preceding land-cover zoom fix works. Next: aridity index and catalogue/preset consolidation. Local generation and tests pending.

- STEP 23.4c: user confirmed BIO5/BIO6 working. Implement annual Global-AI v3 (1970–2000) local ingestion, climate observation and demo. Final planned scientific parameter; exact Figshare redistribution terms pending, so not exported yet. Validate actual source encoding and ranges before release.
- Visualization polish idea (user): raw/global distribution and visible-viewport distribution without choosing compatibility ranges. Keep separate from scoring; fixed global colour scale vs viewport-relative scale with explicit numerical legends, robust optional percentile bounds and stable updates after pan/zoom. Normal basemap when no layer selected; consider terrain/land-cover natural view. Do not equate relative colours with compatibility or probability. Implement after catalogue and composite presets.
- STEP 23.4c follow-up: actual annual Global-AI v3 TIFF is untagged uint16 (43,200 × 21,600); three ocean probes were zero, seven land probes positive. Infer zero background for this encoding only, before averaging, with ambiguity documented; preserve source-declared validity elsewhere. Skip redundant negative scan for unsigned input. Added regression tests; local generation still pending.
- STEP 23.5: user completed aridity preparation. Add opt-in localhost-only overview-v3 staging for five strict occurrence, ten proximity and aridity layers, with source manifest preservation and explicit preview attribution. Default exporter excludes pending-review sources; existing immutable releases and 250 MB cap unchanged. Remote reader now recognizes preview plant extras and rejects non-loopback preview origins. Actual size, tests, browser validation and publication rights remain pending. Next: composite landscape presets.
- STEP 23.5 follow-up: actual overview-v3 compressed staging size measured 298,735,693 bytes. Raise synchronized exporter/reader release cap to 350 MB, preserving per-asset limits and lazy loading. Re-export and browser validation pending; local preview must not be deployed.

- STEP 24.1: user confirmed all overview-v3 parameters available. Added 14 editable composite landscape recipes in Terrain, Vegetation & climate and Human landscapes; each previews explicit ranges/tolerances/weights and checks all required datasets. Replace disables all other draft clues (including extras), merge preserves existing enabled settings and adds missing clues without duplicate weights. Loading does not apply or download anything; existing Apply transaction remains authoritative. Heuristic thresholds and reduced correlated-clue weights require practical map validation. New regression tests; local verification pending. Next: tune presets against real scenes, global/viewport visualization modes.
- STEP 24.2: user map showed Mediterranean recipe matching deserts and summer-rainfall regions. Add CHELSA BIO18/BIO19 regional rainfall contrast (cold-warm)/(cold+warm), signed climate observation with raw diverging palette. Revised recipe prioritizes winter rainfall, adds annual rainfall constraint, retains mild winter/warm summer and dry month. Use new immutable overview-v4 local preview; old v3 lacks required new clue. Thresholds, source processing and regression tests need local verification. This is a targeted exception to v1 dataset freeze; not a formal Köppen classification.
- STEP 24.3a: visual review of all 14 presets. Preserve nine recipes including Mediterranean. Refine green hills (BIO5 17–35 °C, tolerance 5), dry shrubland (BIO5 18–70 °C, tolerance 5), hot/cold deserts (BIO1 split at 18 °C with 3 °C tolerance; BIO5 weight 0.5; cold replaces BIO6 with BIO1), and settled countryside (built-up tolerance 0.5 percentage points, symmetric). No new data or catalogue export. Added complete-evidence regression fixtures using production geometric inference. Local tests and visual retest pending. STEP 24.3b remains: minimum evidence coverage presentation, separately from compatibility, consistently across discrete/smooth/native paths; missing data must not be interpreted as negative evidence. Then visualization normalization.
- STEP 24.3b: optional minimum evidence coverage filter, default off. Explicit missing-data disclosure, threshold slider and shortcuts, map legend and coarse location inspector status. Shared presentation gate across discrete, smooth and native combined rendering; Evidence/raw/single views and scoring unchanged. Added regression tests for thresholds, unknown and zero evidence, smoothing fallback, native/coarse mixed fields. Local tests and visual checks pending. Revisit green hills and dry shrubland after coverage testing; then global/viewport normalization.
