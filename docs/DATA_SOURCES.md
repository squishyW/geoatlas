# Candidate data sources

| Source | Intended use | Status |
| --- | --- | --- |
| [Natural Earth](https://www.naturalearthdata.com/) | Land and water boundaries | Candidate |
| [ETOPO 2022](https://www.ncei.noaa.gov/products/etopo-global-relief-model) | Elevation and derived terrain | Candidate |
| [Köppen–Geiger](https://www.gloh2o.org/koppen/) | Climate | Candidate |
| [GBIF](https://www.gbif.org/) | Species observations | Candidate |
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

- [Admin-0 countries](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/), 1:10m, pinned repository release v5.1.2, public domain; exact source URL and SHA-256 recorded. Uses ADM0_A3 and ADMIN labels, not necessarily ISO sovereign-state codes. Generalized de facto boundaries and centre assignment mean small territories and boundary cells may be missed.
- Synthetic coverage fixture is generated locally and has no real-world significance. Google Street View is the desired imagery provider; actual imagery coverage and metadata remain pending a documented authorized source. No Google API ingestion is implemented.

## Copernicus LC100 cover fractions (STEP 16)

Buchhorn, M., Smets, B., Bertels, L., De Roo, B., Lesiv, M., Tsendbazar, N.-E., Herold, M. and Fritz, S. (2020). Copernicus Global Land Service: Land Cover 100m: collection 3: epoch 2019: Globe (V3.0.1). https://doi.org/10.5281/zenodo.3939050. Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). GeoAtlas adapts the Tree, Bare, Grass and Crops CoverFraction layers by aggregating valid encoded percentages onto the 0.1-degree grid. Source original filenames, publisher MD5, SHA-256, license and citation are retained in each manifest. The source is a satellite-derived 2019 estimate, not current conditions, species, roadside visibility, soil colour, or a full vegetation composition model. Outside the source footprint and missing samples are unknown. Source coastal and mixed-cell means are approximate and angular rather than precisely area-weighted. Original downloads and full production preprocessing remain to be verified locally.

## Forest-class shares (STEP 17.4a)

Same CC BY 4.0 LC100 2019 v3.0.1 source, DOI 10.5281/zenodo.3939050, using the Discrete-Classification-map (not the Forest-Type layer that labels sparse tree pixels). Class reference: https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_Landcover_100m_Proba-V-C3_Global . Codes 111/121 evergreen needleleaf, 112/122 evergreen broadleaf, 113/123 deciduous needleleaf, 114/124 deciduous broadleaf, 115/125 mixed. 116/126 unclassified forest, 0/255 missing and 80/200 water excluded from known terrestrial denominator. Counts at native pixel centres approximate angular area, not exact area-weighted canopy fraction. Broadleaf and needleleaf are sums of their respective two subtypes only. No species occurrence claim. Dataset source checksum and class codes are recorded in manifests.
