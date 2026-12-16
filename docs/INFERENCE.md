# Scientific inference in GeoAtlas

## From edits to scores

1. FeatureRegistry and ExtraFeatures define stable feature IDs, units, accepted raster IDs, validation and binding. RangeObservation compiles the original inclusive interval with linear shoulders. At tolerance zero only the interval matches. Feature validators keep their own measurement bounds. Proximity applies its existing 0.15 floor. RGB is unpacked before Lab colour scoring. Presence is true or unknown.
2. App keeps editable drafts separate. Single preview validates its own target. Apply prepares the selected datasets and compiles the candidate before publishing any state. A failed replay keeps the previous applied selection. The memoized plan depends on applied settings, loaded data and strategy. Typing in drafts does not invalidate it.
3. InferencePlan.compilePlan takes a snapshot in registry order. Each active entry has a feature ID, evaluator ID, dataset identity and unit, frozen target, response kind, weight and sampling policy. Disabled and zero-weight entries are inactive. Frozen metadata and bindings reference library-owned validated arrays. Imports replace arrays. Never edit a bound buffer in place.
4. CombinedInference validates alignment, weights and duplicate parameters. Each createSampler call owns a reusable evidence buffer. Consume it before the next sample or take a copy. The discrete map uses combined.evaluateAt. Plan inspection reads one cell and produces scores in the same order. InspectorPresentation adds display labels without re-evaluating the observations.
5. Inference selects the explicit mode. With known positive weight, arithmetic returns the weighted mean and geometric returns the exponential of the weighted mean of logs, with any known zero forcing zero. Unknown scores are omitted. Coverage divides known weight by active weight. All missing yields null compatibility and zero coverage. An empty selection yields two nulls. Coverage filtering is a display decision.

## Sampling and diagnostics

The 0.1° analytical cell is authoritative. Eligibility intersects land, country and optional imagery restrictions outside the plan. Unknown eligibility differs from unknown evidence. SmoothTiles interpolates continuous response scores before combination and keeps recorded occurrences discrete. The centre must be known. NativeTileModel evaluates raw finer measurements with the registered compiler and accepts precomputed coarse scores without applying the response twice. Native cover is raw exploration only. Different sampled inputs can give different results. The lock selects discrete Combined and Evidence views.

Sensitivity recombines inspector clues after omissions. Analytical and AreaEvaluation use the same plan and independent sampling scratch for each run. Comparison changes only the aggregator. Global sensitivity reuses evidence references within the current cell. Quantitative work ignores exploration preferences. The README defines area denominators, coverage bins and rank. EvaluationRun owns cancellation and publication. Results and progress expire when the panel input or session configuration changes.

## Reproducibility

Inference.MODEL_VERSION identifies scientific scoring semantics independently of JSON structure. geoatlas-session-v2 records the plan targets, selected analytical dataset IDs, units and SHA-256 values including the land domain, plus the full available catalogue inventory. Demo uses a synthetic identity. Domain masks have their own checksums. Replay validates the input, prepares lazy sources and verifies the compiled bindings before commit. geoatlas-session-v1 is explicitly mapped to weighted-compatibility-v1. Its original catalogue checks remain, but it has no independent record of bound datasets. New exports upgrade it to v2. geoatlas-preset-v1 remains draft-only.

geoatlas-report-v1 embeds the session and model. Report generation checks the plan against that snapshot. Older reports retain their original numerical results. The Batch 3 compensated summation and median-boundary fixes apply to newly calculated area summaries. Native assets are never required for analytical replay.

## Extending the model

- For another strategy, version the mathematical contract in Inference.ts, add explicit mode selection and validation, and define zero, missing, coverage and empty behavior. Update session codecs, comparison mode lists, UI labels and sensitivity assumptions about vetoes. Keep previous versions executable or reject them explicitly. Never silently reinterpret a legacy session.
- For another response curve, start in RangeObservation.ts. Route raw binding and native compilation through the same feature definition. Extend target validation, the frozen plan, preset and session schemas, feature dictionary and inspector description. Preserve the existing linear path. Test endpoints and missing data independently before testing interpolation.
- For confidence-aware inference the minimum scientific changes are observation settings including extras, InferencePlan, CombinedInference evidence construction and Inference aggregation. Propagate any new evidence field through SmoothTiles, native job preparation and NativeTileModel, inspector clues and omission diagnostics. Version persistence and add controls only after parity tests pass. No raster pipeline changes are implied.

Run the mixed-evidence plan tests, analytical and session tests, the complete frontend suite, TypeScript, production build and rendering benchmark. Compare numerical scores on equivalent inputs and pixel outputs separately.

## Descriptive reasoning (Batch 4)

Scene.ts validates visual evidence separately and submits all proposed targets together to JsonPreset.ts. Selection changes draft enablement only. The provenance reducer tracks original draft and applied scenes separately. The application commits reasoning after successful binding and replay verification. Inspector and session export use only the applied snapshot. FeatureDictionary.ts supplies both exported interpretation guidance and non-blocking warnings. ScenePanel.tsx displays these separately from analytical results.

EvaluationSession.ts validates the optional scene in v2 independently of the applied rows. On replay only omitted drafts inherit original proposal settings and remain disabled. The scorer never reads these descriptive labels. Future mathematical reliability parameters require explicit versioned scientific inputs and independent calibration. See [scene semantics](SCENES.md).
