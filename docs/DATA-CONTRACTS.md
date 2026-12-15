# Data contracts between the parts of TailGuard Desa

Every part reads and writes these exact shapes. Change one, update this file.

## Built by tools/build_desa_data.py (from data/*)
- `desa/data/fields.json`: an array of study fields, `{id, lon, lat, desa, risk, rank, risk26, pos, hac, dcan, elev, main, plant23, plant22, plant26, out23, fail26, pk22, pk23, pk25, pk26, ratio, ratio26, up, why[]}`.
  - `plant*` = transplanting day of year detected from Sentinel-1.
  - `out23` is one of `healthy`, `failed`, `never_planted`, null.
  - `pos` = head (0) to tail (1) along the canal.
  - `hac` = height above nearest canal, in m.
  - `risk` = 2023 out-of-fold predicted failure probability; `rank` 1 = highest.
- `desa/data/wilayah.json`: `[{kode, nama, kec, kab, lat, lng, bbox, n, gagal23, tanam26}]`. `kode` is the Kemendagri adm4 code, which BMKG uses.
- `desa/data/series/<kode>.json`: `{point_id: {vh: [[date, dB]...], ndvi: [[date, ndvi]...]}}` for 2022–2023.
- `desa/data/meta.json`

## Written by Mac jobs (tools/mac/*), read by the app
- `desa/data/live/bmkg/<kode>.json`: `{fetched_utc, kode, source: "BMKG", response: <raw BMKG JSON>}`
- `desa/data/live/oni.json`: `{fetched_utc, source: "NOAA CPC ONI", latest: {season, year, anom}, series: [{season, year, anom}]}` (last 36 values)
- `desa/data/rendeng_2026.json`: `{generated_utc, window: [start, end], last_s1, method, fields: {point_id: {status, plant_date, vh_min_db}}}`. `status` is one of `tanam`, `belum`, `tidak_jelas`.
- `desa/data/series26/<kode>.json`: same shape as `series/`, for 2025-06 to now.

## Field-check export (app → analysis), CSV, UTF-8, header row
`record_id, point_id, desa, lat, lon, gps_lat, gps_lon, gps_acc_m, kondisi_sekarang, gadu_2023, sumber_air, golongan, keyakinan, cara, catatan, ada_foto, waktu_iso, pengamat`

| Column | Allowed values |
|---|---|
| `point_id` | a study field id, or `BARU-n` for a field that isn't in the sample |
| `kondisi_sekarang` | `tanam`, `belum_tanam`, `bera`, `palawija`, `lainnya` |
| `gadu_2023` | `panen_normal`, `puso`, `tidak_tanam`, `palawija`, `tidak_tahu` |
| `sumber_air` | `irigasi`, `pompa`, `sumur`, `tadah_hujan`, `campuran`, `tidak_tahu` |
| `keyakinan` | `tinggi`, `sedang`, `rendah` |
| `cara` | `dikunjungi` (visited), `peta_kelompok` (marked on a map with a group), `telepon` |

## Plan B rater export, CSV
`rater, chip_id, point_id, label, seconds, waktu_iso`

- `label` is one of `gagal`, `bera`, `sehat`, `tidak_bisa`.
- `chip_id` is anonymised. The map from chip to point lives in `desa/nilai/chips/key.json`, which raters must not open.

## Added 15 Dec: files written by the Mac jobs that the app also reads

- `desa/data/live/status.json`: `{ "fetched_utc": ISO, "bmkg": {"ok": n, "failed": [kode...]}, "oni": "ok"|"failed" }`. Written by `tools/mac/fetch_live.py`; only for checking the run.
- `desa/data/region_jabar/`: West Java 100 m transplanting map from `tools/mac/westjava_region.py` (see `tools/mac/README.md`). Status codes: 0 no data, 1 planted, 2 not yet planted, 3 not rice/unclear, 4 cloud/radar gap. Labelled "belum divalidasi" outside the two test sites.
