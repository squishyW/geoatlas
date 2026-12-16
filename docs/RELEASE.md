# Public v1.0.0 release procedure

Status: public deployment live; final acceptance and v1.0.0 source tag pending. Freeze scientific inference and features for v1. Subsequent mathematical research and dataset expansion are optional.

## Catalogue

Use only the separately staged `public-v1-rc2` catalogue (41 bundles; 42 scientific parameters; approximately 250 MB). It was derived from `public-v1-rc1` with revised attribution, preserving raster bytes. Never deploy `overview-v4` or any localPreview catalogue. The owner confirmed RC2 generation and local production preview.

The public catalogue excludes GBIF plant layers and Global-AI aridity. Preserve all manifest and asset checksums and the attribution file. The code licence is separate from the dataset licences. In particular retain the upstream HWSD educational/non-commercial notice.

## Local release acceptance (PowerShell)

From the repository root:

```powershell
cd frontend
npm ci
npm test
$env:GEOATLAS_PUBLIC_RELEASE = "public-v1-rc2"
npm run build
npm run preview
```

Ensure `.env.local` points GEOATLAS_CATALOGUE_DIR at the existing release parent directory (e.g. E:/GeoAtlasData/public-release). Open the preview URL in a fresh browser session. Confirm the production default opens RC2. The production shell excludes scientific files; the local preview middleware serves them from disk. Complete the essential tests in [ACCEPTANCE.md](ACCEPTANCE.md), checking exact coordinate entry and disabled/unavailable recipes. Record results. Stop on any failure.

Run the Python pipeline unit tests using the existing pipeline environment as documented in its README. Do not regenerate data simply to build the frontend.

## Deployment

Target: GitHub Pages project site, using a separate `gh-pages` publishing branch, not scientific assets in `main`.

Assemble a clean staging directory from the tested `frontend/dist` shell. Include only the reviewed RC2 directory at `catalogue/public-v1-rc2/` and a root `.nojekyll`. Do not copy the whole local catalogue parent, preview datasets, raw data or credentials. Verify the catalogue descriptors/checksums, all asset paths, and total site size. GitHub Pages limits: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits .

Before adding catalogue files to Git, set `catalogue/** -text` in the publishing repository's `.gitattributes` and `git config core.autocrlf false`. Preserve exact source bytes: line-ending conversion invalidates manifest size and SHA-256 checks. Verify staged blob identity against the original files. After publishing the staging content, configure Settings → Pages to deploy from the root of `gh-pages`. Verify HTTPS site in a fresh browser: app shell, catalogue, lazy scientific asset fetches, raw and combined layers, inspector, session export/replay and evaluation. Browser console and network failures are release blockers. Local preview success is not a substitute for this check.

Only after successful public acceptance, tag the tested source commit `v1.0.0`, publish release notes, and update the README link/status. The tag is for application source; the catalogue release ID is independent. No scheduled maintenance or paid infrastructure is required.

## Deployment record — 2026-12-16

- Source build reference: `682ddb7f6f79adcff741dcb20eb90fc3289415d2` (source head at deployment preparation).
- Publishing branch: `248ab0f914d40894528cdd7e0f45f506ed039d23`.
- GitHub Pages deployment succeeded; all 86 declared catalogue file sizes matched the publishing branch tree after the line-ending correction. Owner confirmed the live catalogue opens. Final full regression output and remaining live functional smoke checks have not been independently recorded.
