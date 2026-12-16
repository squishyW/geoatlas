# GeoAtlas public scientific data attribution

GeoAtlas is an independent, non-commercial educational project. These 0.1-degree
rasters are adaptations, not the original publisher files. The original source
manifests record source versions, checksums, processing and limitations. The MIT
licence for the application code does not license the scientific data. No
endorsement by any source organisation is implied.

## NOAA ETOPO 2022 and Natural Earth

NOAA National Centers for Environmental Information (2022), ETOPO 2022 Global
Relief Model, 60 arc-second surface grid. https://doi.org/10.25921/fd45-gt74
CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/
GeoAtlas computes land-only mean elevation, elevation standard deviation and
local relief. Natural Earth v5.1.2 land, coastline and administrative boundaries
are public domain: https://www.naturalearthdata.com/about/terms-of-use/
GeoAtlas derives land fraction, approximate coast distance and country-cell
assignments. Country boundaries are generalized and do not imply endorsement.

## CHELSA v2.1 bioclimatic variables, 1981–2010

Brun, P., Zimmermann, N. E., Hari, C., Pellissier, L., and Karger, D. N. (2022).
CHELSA-BIOCLIM+ dataset. https://doi.org/10.16904/envidat.332
Model paper: https://doi.org/10.5194/essd-14-5573-2022
Publisher: https://www.chelsa-climate.org/datasets/chelsa_bioclim
CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/
GeoAtlas aggregates BIO1, BIO5, BIO6, BIO7, BIO12, BIO14 and BIO15; seasonal
rainfall contrast is derived from BIO18 and BIO19. These are historical climate
normals, not current weather.

## Copernicus LC100

Buchhorn, M., Smets, B., Bertels, L., De Roo, B., Lesiv, M., Tsendbazar, N.-E.,
Herold, M., and Fritz, S. (2020). Copernicus Global Land Service: Land Cover
100m: collection 3: epoch 2019: Globe (V3.0.1).
https://doi.org/10.5281/zenodo.3939050
CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
GeoAtlas aggregates cover fractions and classified forest-type shares.
These are regional estimates, not roadside vegetation observations.

## Soil texture and mineralogy

Gonçalves Ageitos, M., Obiso, V., Miller, R. L., Jorba, O., Klose, M., Dawson,
M., Balkanski, Y., Perlwitz, J., Basart, S., Di Tomaso, E., Escribano, J.,
Macchia, F., Montané, G., Meikle, C., Mahowald, N. M., Green, R. O., Thompson,
D. R., and Pérez García-Pando, C. (2023). Soil and airborne mineral fraction
 datasets accompanying Modeling dust mineralogical composition: sensitivity to
 soil mineralogy atlases and their expected climate impacts.
https://doi.org/10.5281/zenodo.8091828
Dataset record: https://publikationen.bibliothek.kit.edu/1000167730
Dataset licence as listed by KIT: CC BY 4.0
https://creativecommons.org/licenses/by/4.0/
Associated paper: https://doi.org/10.5194/acp-23-8623-2023
Original mineral atlas: Journet, E., Balkanski, Y., and Harrison, S. P. (2014).
https://doi.org/10.5194/acp-14-3801-2014

Upstream texture source: FAO/IIASA/ISRIC/ISS-CAS/JRC (2012). Harmonized World
Soil Database (version 1.2). FAO, Rome, Italy and IIASA, Laxenburg, Austria.
Copyright 2008–2012 FAO, IIASA, ISRIC, ISSCAS, JRC. Educational/non-commercial
redistribution is permitted with full acknowledgement; commercial use requires
permission from the copyright holders. See the reproduced HWSD licence:
https://opensource.umr-cnrm.fr/attachments/168/LICENSE_soil_data.txt
GeoAtlas distributes its adaptations for educational/non-commercial use and
makes no claim to grant commercial reuse rights to upstream HWSD material.

GeoAtlas derives represented mineral contributions, paired texture percentages,
and experimental clay pigment indices, then resamples the data. These are not
measured total mineral contents or calibrated soil colours.

## Scope

GBIF plant occurrence/proximity and Global-AI aridity data are not included.
Compatibility is a heuristic score, not a probability. Missing data, regional
aggregation and correlated clues limit interpretation.
