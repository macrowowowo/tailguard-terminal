# TailGuard

TailGuard ranks rice land on Java by the chance of a dry-season planting shortfall (no dry-season rice crop seen, or planted and then lost), from free Sentinel-2 satellite imagery. It is an entry by two students, Ibrahim Akmal Abdullah and Mubashir Raza Hashmani, in GENIUS Olympiad Indonesia 2027 (AI category).

Live site: https://macrowowowo.github.io/tailguard-terminal/

- `index.html`, `app.js`, `java/`: desktop site (Java risk map, districts, model, evidence, and the first Indramayu study).
- `desa/`: phone app for extension workers (Java-wide 2026 lists for any village, 2023 replay for the 32 pilot villages).
- `tools/`: scripts that build the site data and refresh live BMKG and ONI data (GitHub Actions, every 6 hours).
- `before/`: the first published version, kept for comparison.

## Who did what

"We" means the two students. An AI coding assistant, Claude (Anthropic), run by Akmal's father, Agus Abdullah, wrote the code in this repository, downloaded the data and ran the tests. See Section 10 (Student Roles) of the paper for details.

## Data and licences

Sentinel-2 L2A and Sentinel-1 (ESA Copernicus), BMKG forecasts, NOAA ONI, Kemendagri boundaries via cahyadsn/wilayah_boundaries (MIT). MapLibre GL JS (BSD-3) and uPlot (MIT) are in `vendor/` with their licences.
