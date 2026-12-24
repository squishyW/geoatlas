# GeoAtlas

An open-source interactive atlas for exploring the relationships between geography, climate, terrain, vegetation and human settlement.

GeoAtlas is a personal, non-commercial educational project, built for landscape study and post-round GeoGuessr practice. Explore individual scientific layers or combine observable landscape characteristics to find geographically compatible environments. It is not a calibrated location predictor.

**[Open GeoAtlas](https://squishyw.github.io/geoatlas/)** — the first public deployment is live.

## What you can do

- Explore scientific layers on a world map, or combine editable target ranges, tolerances and weights.
- Load landscape recipes and JSON observation presets.
- Inspect actual regional values, individual clue matches and missing evidence at a selected location.
- Record screenshot observations and review linked scientific hypotheses before applying them.
- Export and replay evaluation sessions; compare geometric and arithmetic aggregation, geographical area ranks and clue sensitivity.

## Getting started

The application requires a modern WebGL-capable browser. Choose **Open scientific catalogue** to explore the hosted release, or **Load demo datasets** to try artificial landscapes. Local prepared libraries are also supported.

1. In **Observations**, choose a few properties that describe the landscape, adjust their ranges and click **Apply**.
2. In **Data & map**, switch between combined compatibility, individual layers and evidence coverage.
3. Click the map (or enter coordinates in **Location**) to inspect the underlying regional values.
4. In **Evaluation**, optionally record a known location and compare strategies or export a reproducible report.

Scientific data loads on demand. A selected set of layers may require tens of megabytes of transfers.

## Export a globe texture (source build)

Choose **Data & map → Map display → Export AR texture** with a visible analytical layer. The browser downloads one north-up 3600 × 1800 RGBA PNG. Each pixel is the discrete colour of one 0.1° global cell, from west to east and north to south (Plate Carrée, EPSG:4326). Applied country and evidence filters and missing-data colours are preserved. Transparent cells reveal the underlying globe. Set opacity in the viewer.

The export excludes basemap tiles, zoom-specific detail, visual smoothing and coastline clipping. The PNG's `GeoAtlas` iTXt field contains grid, layer and source information. Keep the relevant dataset credits and reuse conditions with exported maps. To reproduce the analysis, save the evaluation session separately.

### Keep a local globe up to date

In a desktop browser with a local save picker, use **Sync AR** next to the
manual export button. Choose a dedicated file such as
`geoatlas-ar/local/geoatlas-live.png`. Each new map replaces that PNG.
Never select a reference image or a file you need to keep.

Switch a visible scientific layer or apply observations. The browser waits
350 ms after the last change, renders the global grid and shows the layer
and save time after writing. Rendering a complex analysis can take several
seconds. Pan, zoom and display opacity are independent of this export.
A hidden or unavailable overlay pauses updates and keeps the previous map.

**Stop AR sync** or reload the tab to end automatic updates. To resume,
choose **Sync AR** and select the file again. The handle is kept only in the
open tab. Use one writing tab per file. The viewer can reopen the last PNG
offline. Only a rendered map and its normal export metadata are saved.
No camera access, upload or additional server is involved.

## Public v1 scientific catalogue

The deployed catalogue `public-v1-rc2` contains 41 bundles and 42 selectable scientific parameters on the 0.1° global analytical grid, staged at approximately 250 MB compressed.

| Category | Parameters / source |
| --- | --- |
| Terrain | Elevation, variability, local relief and distance to coast; NOAA ETOPO 2022 and Natural Earth |
| Climate | Eight CHELSA v2.1 variables/derivations, 1981–2010 |
| Land cover and forests | Thirteen Copernicus LC100 2019 cover fractions and forest class shares |
| Soil and mineralogy | Seventeen J2014-C2/HWSD texture, represented mineral and experimental pigment layers |

Natural Earth also provides the analytical land fraction and country-cell domain. Plant occurrence/proximity and Global-AI aridity layers are not in the public catalogue; their redistribution review is deferred. Recipes requiring unavailable layers cannot be applied as-is. The more extensive local preview is not a public release.

## Scientific limitations

- Compatibility is a heuristic match, **not a probability**. Geographical area rank is not a Street View or gameplay probability.
- A 0.1° cell describes a regional aggregate, not a particular roadside scene. Climate normals and land-cover observations have historical reference periods.
- Missing observations are omitted from scoring and reported through evidence coverage. One zero-scoring clue can veto a geometric score; arithmetic aggregation is available for comparison.
- Clues can be correlated, thresholds are exploratory, and soil pigment indices are not calibrated colour measurements.
- Country labels and filters are based on generalized cell assignments, not exact point-in-polygon boundaries.

Initial practical tests used the fuller local preview, not this reduced public catalogue. They are exploratory, not a statistically representative validation.

## Development and documentation

Requires Node.js 22.12+ (or a compatible newer LTS).

```sh
cd frontend
npm ci
npm run dev
npm test
npm run build
```

See the [development guide](DEVELOPMENT.md) for detailed workflows and historical implementation notes, [scientific inference](docs/INFERENCE.md), [scene format](docs/SCENES.md), [data sources](docs/DATA_SOURCES.md), [release procedure](docs/RELEASE.md) and [roadmap](ROADMAP.md).

## Licensing and maintenance

Application code is [MIT licensed](LICENSE). Scientific data and basemap services retain their separate licences and attribution requirements. The hosted catalogue's `ATTRIBUTION.md` and individual manifests describe source credits, adaptations and reuse conditions; upstream HWSD material has separate non-commercial/educational terms. The MIT licence does not grant rights to third-party data.

GeoAtlas is a personal project maintained on a best-effort basis, without a commitment to regular updates or service availability. Contributions and issue reports are welcome.
