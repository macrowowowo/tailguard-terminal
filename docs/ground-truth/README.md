# TailGuard open ground-truth data

Version 0, 18 December 2026. **0 checks so far.** The first field check is planned for the Tasikmalaya visit, early January 2027.

TailGuard's shortfall label is made from Sentinel-2 images, not from the ground. This folder is where what people on the ground saw is published, one row per field check, so that anyone can compare the satellite label with it. The web page is `groundtruth.html` at the site root.

## Files

| File | What |
|---|---|
| `checks.csv` | The checks. Today only the header row |
| `schema.json` | Table Schema (Frictionless Data) for `checks.csv`, field by field, in English and Indonesian, with the allowed codes and their meaning |
| `README.md` | This file |

## What is never in this data

- Names, NIK, phone numbers, the recorder's initials
- Free-text notes, the water rotation group (golongan)
- The exact GPS point. `lat` and `lon` are rounded to 3 decimals, about 110 m
- Photos. The `photo` column only says whether one was taken
- Any check where the person who answered did not agree to publication (`consent` must be `ya`)

## Where the rows come from

1. **The blind 60-spot check** (`protocol` = `blind60`). 60 spots of 80 m rice land, 30 within 25 km of Tasikmalaya and 30 around Lakbok, Padaherang and Banjar. Half were flagged by the satellite and half were not, and the list the visitors carry does not say which. At each spot the visitor asks four questions (crop July to November 2026, harvest, why, and whether 2025 was the same) and writes the answers at the spot. The key that says which spots were flagged is held by an adult who does not visit, and is opened only after the answers are typed in and their fingerprint is published. Rows are added here after that, whatever they show.
2. **The field check form in the Desa tool** (`protocol` = `app`, `desa/#cek` on the site). Farmers, PPL or P3A record what they saw. Records stay on the phone until exported as CSV. They are added here only with consent and after the columns below are mapped.

## Mapping from the Desa tool export

| Desa export column | Column here |
|---|---|
| `record_id` | `check_id` |
| `point_id` | `spot_id`, only when it is a code from the field list |
| `waktu_iso` | `date`, day only |
| `musim` | `season` (a record without `musim` asked about 2023) |
| `lat`, `lon` (or `gps_lat`, `gps_lon` when empty) | `lat`, `lon`, rounded to 3 decimals |
| `gadu_2026` or `gadu_2023`, by `musim` | `outcome` |
| `kondisi_sekarang` | `condition_now` |
| `sumber_air` | `water_source` |
| `keyakinan` | `confidence` |
| `cara` | `method` |
| `ada_foto` | `photo` |
| `setuju_publik` (ya or tidak, the last column of the export) | `consent` (only ya is published) |
| `desa`, `gps_acc_m`, `golongan`, `catatan`, `pengamat`, the photo | left out |

## How to compare with the satellite label

For each row, find the nearest scored cell in `java/data/cells/<TILE>_<YEAR>.bin` (format in `data.html`). Bit 3 of the cell code is the satellite shortfall label for that season. Rounding moves a point by up to about 80 m, so compare with the cells within 120 m and report how many agree. Count `panen_normal` as normal and `puso` or `tidak_tanam` as shortfall. How `panen_rendah`, `palawija` and the rest are counted for the blind check is fixed by the students in a signed and dated pass mark before the first visit.

## Licence

Data in this folder is released under Creative Commons Attribution 4.0 (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/

## How to cite

Abdullah, I. A. and Hashmani, M. R. (2026). TailGuard open ground-truth data, version 0. https://macrowowowo.github.io/tailguard-terminal/groundtruth.html
