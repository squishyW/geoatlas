# Data sources

| Source | Intended use | Status |
| --- | --- | --- |
| [Natural Earth](https://www.naturalearthdata.com/) | Land, country boundaries and offline cartography | Integrated |
| [ETOPO 2022](https://www.ncei.noaa.gov/products/etopo-global-relief-model) | Elevation and derived terrain | Pipeline implemented |
| [CHELSA](https://www.chelsa-climate.org/datasets/chelsa_bioclim) | Temperature and precipitation | Pipeline implemented |
| [Copernicus LC100](https://zenodo.org/records/3939050) | Cover fractions and mapped forest types | Pipeline implemented |
| [Australian Soil and Landscape Grid](https://doi.org/10.25919/h5g4-qm95) | Regional dry topsoil colour | Adapter awaiting real-file verification |
| [Köppen–Geiger](https://www.gloh2o.org/koppen/) | Climate | Candidate |
| [GBIF](https://www.gbif.org/) | Recorded plant occurrences | Simple CSV importer implemented |
| [Plonk It](https://www.plonkit.net/) | Optional community knowledge | Licensing review required |
| [Cartometa](https://www.cartometa.com/) | Optional spatial metas | Licensing review required |

ETOPO and Natural Earth have been integrated into the pipeline; CHELSA annual precipitation ingestion is implemented, pending a real-data run. No community meta data has been ingested. Before ingestion record exact dataset release, download URL, checksum, license, attribution, spatial resolution, coverage, processing and limitations. Third-party imagery has separate rights. Do not scrape Google Street View.

## CHELSA BIO12

- Source: [CHELSA-bioclim](https://www.chelsa-climate.org/datasets/chelsa_bioclim), v2.1, 1981–2010, 30 arc-seconds, annual precipitation in kg/m²/year (equivalent to mm/year of water).
- Provider lists CC0-1.0; retain attribution and data citation [CHELSA-BIOCLIM+](https://doi.org/10.16904/envidat.332). Download URL and SHA-256 are recorded in output manifest.
- Native encoded scale 0.1, offset 0; source nodata excluded. Aggregation to 0.1 degrees uses GDAL overlap-weighted mean in angular space, not exact area weights. Source gaps remain unknown. Extreme wet values may be limited by encoding; climatology is modelled, historical and includes snow water equivalent.
- Community coverage/metas remain separate, versioned data with explicit redistribution rights; no bulk extraction from Google Street View or unlicensed community maps.

## CHELSA BIO1

- Same provider, version, reference period, native resolution, license and data citation as BIO12; variable: mean annual near-surface air temperature (°C).
- Decode encoded value as raw × 0.1 − 273.15. Source validity metadata is retained; when no numeric nodata or validity mask exists, zero encoding is excluded as physically invalid. Celsius zero and negative temperatures are valid.
- Angular overlap-weighted mean on the common grid, not a local weather forecast or seasonal extreme. Original native GeoTIFF is retained. Exact source metadata and checksum are recorded during processing. Real-file validation remains pending.

## Natural Earth country domains

The bundled cartographic fallback is the unmodified `ne_110m_land.geojson` from repository release v5.1.2 (138,160 bytes, SHA-256 `9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9`). It supplies a generalized world outline solely for display. The analytical land fraction uses a separate 1:10m source. [Pinned outline](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_land.geojson) · [Natural Earth public-domain terms](https://www.naturalearthdata.com/about/terms-of-use/)

- [Admin-0 countries](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/), 1:10m, pinned repository release v5.1.2, public domain; exact source URL and SHA-256 recorded. Uses ADM0_A3 and ADMIN labels, not necessarily ISO sovereign-state codes. Generalized de facto boundaries and centre assignment mean small territories and boundary cells may be missed.
- Synthetic coverage fixture is generated locally and has no real-world significance. Google Street View is the desired imagery provider; actual imagery coverage and metadata remain pending a documented authorized source. No Google API ingestion is implemented.

## Copernicus LC100 cover fractions (STEP 16)

Buchhorn, M., Smets, B., Bertels, L., De Roo, B., Lesiv, M., Tsendbazar, N.-E., Herold, M. and Fritz, S. (2020). Copernicus Global Land Service: Land Cover 100m: collection 3: epoch 2019: Globe (V3.0.1). https://doi.org/10.5281/zenodo.3939050. Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). GeoAtlas adapts the Tree, Bare, Grass and Crops CoverFraction layers by aggregating valid encoded percentages onto the 0.1-degree grid. Source original filenames, publisher MD5, SHA-256, license and citation are retained in each manifest. The source is a satellite-derived 2019 estimate, not current conditions, species, roadside visibility, soil colour, or a full vegetation composition model. Outside the source footprint and missing samples are unknown. Source coastal and mixed-cell means are approximate and angular rather than precisely area-weighted. Original downloads and full production preprocessing remain to be verified locally.

## Forest-class shares (STEP 17.4a)

Same CC BY 4.0 LC100 2019 v3.0.1 source, DOI 10.5281/zenodo.3939050, using the Discrete-Classification-map (not the Forest-Type layer that labels sparse tree pixels). Class reference: https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_Landcover_100m_Proba-V-C3_Global . Codes 111/121 evergreen needleleaf, 112/122 evergreen broadleaf, 113/123 deciduous needleleaf, 114/124 deciduous broadleaf, 115/125 mixed. 116/126 unclassified forest, 0/255 missing and 80/200 water excluded from known terrestrial denominator. Counts at native pixel centres approximate angular area, not exact area-weighted canopy fraction. Broadleaf and needleleaf are sums of their respective two subtypes only. No species occurrence claim. Dataset source checksum and class codes are recorded in manifests.

## Candidate next sources: soil colour and individual trees (research only)

Rizzo et al. (2023), Remote sensing of the Earth's soil color in space and time, DOI 10.1016/j.rse.2023.113845: 30 m mapped CIE XYZ soil colour from multi-year bare surface composites. Coverage is incomplete; the authors' thematic-products download page could not be opened during this review, and raster licensing/encoding are not yet verified. Do not equate RGB basemap colours or soil taxonomy with observed soil colour. Regional fallback for a first adapter: Soil and Landscape Grid of Australia, Soil Colour v3, Brendan Malone (2024), CC BY 4.0, ~90 m RGB soil colour estimates (https://researchdata.edu.au/soil-landscape-grid-release-1/2029726). Confirm actual depth, bands, encoding and download before ingestion.

Individual tree distribution candidates: van Tiel et al. (2024) modeled tree species distributions, article DOI 10.1038/s41467-024-48276-3; raster archive DOI 10.5281/zenodo.10911892. Archive file access and dataset license still need verification. Native-range modelling does not capture all cultivated and introduced trees. GlobalGeoTree (Mu et al., 2026, https://doi.org/10.5194/essd-18-1379-2026; GBIF derived occurrence data DOI 10.15468/dd.9qxqyy) contains permissively licensed geolocated records with attribution, but forest-filtered sampling is biased and cannot establish absence or roadside prevalence. Do not turn unobserved cells into species absence. For a first version prioritize selected taxa and positive evidence or validated distribution models; retain provenance and uncertainty. No species or soil dataset was imported in STEP 18.

## STEP 19 — initial soil colour and plant data adapters

- Malone, Brendan (2024), Soil and Landscape Grid National Soil Attribute Maps – Soil Colour (3 arc-second resolution), Release 1, CSIRO, https://doi.org/10.25919/h5g4-qm95, CC BY 4.0. Regional dry topsoil RGB predictions derived from soil observations and colour space conversions. The actual downloadable raster channel/mask metadata were not accessible; the adapter is restricted to confirmed Australian topsoil sRGB uint8 RGB(A) or palette source with documented missing-data handling. Output representative linear-light mean colour per valid angular cell, quantized to sRGB. Global Rizzo et al. source remains unresolved.
- GBIF Simple CSV occurrence downloads: https://techdocs.gbif.org/en/data-use/download-formats and https://www.gbif.org/citation-guidelines . Initial six taxa are palms (Arecaceae), Eucalyptus, birch (Betula), baobab (Adansonia), olive (Olea europaea), cacti (Cactaceae). Only qualifying present records with CC0 or CC BY 4.0 and known positional uncertainty are retained. The DOI and source contributing dataset keys accompany each derived layer. Source export and DOI supplied by the user; no automated scraping or bulk API downloads. Unrecorded cells are unknown. Record sampling is biased, and cultivated/introduced/historic records can occur. These layers do not establish native range, density or environmental suitability. Actual GBIF downloads remain to be tested.
- Coastline mask candidate: Natural Earth 1:10m land polygons https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/ ; detailed OSM land polygons https://osmdata.openstreetmap.de/data/land-polygons.html . Different geographic boundary accuracy from scientific raster spacing; detailed OSM data has ODbL obligations. No new coastline source imported in STEP 19.

## Street basemap (STEP 21A)

OpenFreeMap Liberty, https://tiles.openfreemap.org/styles/liberty ; public service documented at https://openfreemap.org/quick_start/ . OpenStreetMap-derived vector cartography, source attribution retained by MapLibre (including OSM contributors and relevant provider credits). Used only as a visual reference, not as scientific evidence or a downloaded dataset. The provider documents free keyless public use; availability is best effort. Bundled Natural Earth 1:110m outline remains the offline fallback.

## Independent display coastline (STEP 21B)

Reuses the existing Natural Earth v5.1.2 land polygons: local 1:10m raw/land/ne_10m_land.geojson from land.py, or bundled 1:110m world land outline. Natural Earth data is public domain. The display mask is generated per tile through z14 and does not change scientific eligibility. These are cartographically generalized outlines, and their scale denominators do not imply metre-level positional accuracy. Detailed OSM coastline integration remains a potential future upgrade.


## STEP 23.1 — coast distance and climate variability

Four additional range observations: coastDistance (km), temperatureRange (CHELSA BIO7, °C), precipitationSeasonality (BIO15, coefficient of variation ×100, %), driestMonth (BIO14, mm/month). These are independent measurements; presets are exploratory and related climate clues should not be double-weighted. Annual temperature range is not monthly temperature standard deviation. Dry-month precipitation does not identify the calendar month. CHELSA v2.1 baseline remains 1981–2010; see https://www.chelsa-climate.org/datasets/chelsa_bioclim. Source endpoints follow the existing historical CHELSA directory. Actual new TIFF metadata and availability are not verified; the pipeline checks 30 arc-second global extent, CRS, scale=0.1, offset=0 and plausible nonnegative values before writing. If a file differs, inspect the original metadata instead of forcing scaling. Source hashes and declared nodata/mask metadata are preserved. Public redistribution/provenance review is still required.

Coastal distance uses Natural Earth 1:10m coastline from the v5.1.2 repository tag, not the display mask. The source includes the Caspian Sea (https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-coastline/). Ordinary inland lakes are excluded. Existing terrain or land fraction defines eligibility. Densify line segments to at most 5 km spacing using a conservative angular bound, wrap antimeridian crossings, index 3D unit-sphere points with SciPy cKDTree, convert nearest chord to spherical kilometres, evaluate land-eligible cell centres in bounded row batches. Approximate, not exact vector-segment or road distance; coarse cell centres can lie offshore and generalized coast misses small islands. No native detail for these four observations. New SciPy dependency in pipeline requirements; no new frontend dependencies.

