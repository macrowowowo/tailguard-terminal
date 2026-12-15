# Formulir lapangan / Field form

Versi cetak ada di **`FORMULIR-LAPANGAN.html`** (buka di browser, Cetak, A4, skala 100%). Isinya 4 halaman: (1) formulir per sawah, 4 sawah per halaman; (2) rekap peta kelompok, 18 titik per halaman; (3-4) petunjuk sesi peta kelompok dalam bahasa Indonesia dan Inggris. File ini adalah ringkasan teksnya.

**English.** The print version is **`FORMULIR-LAPANGAN.html`** (open in a browser, Print, A4, 100% scale). It has 4 pages: (1) per-field form, 4 fields per page; (2) group map tally, 18 points per page; (3-4) group session instructions in Indonesian and English. This file is the text summary.

## Kolom formulir = kolom data / Form boxes = data columns

| Di formulir / On the form | Kolom CSV / CSV column | Pilihan / Choices |
|---|---|---|
| No. titik | `point_id` | P0011, atau / or BARU-1 |
| Desa / lokasi | `desa` | |
| Cara | `cara` | dikunjungi, peta_kelompok, telepon |
| Gadu 2023 | `gadu_2023` | panen_normal, puso, tidak_tanam, palawija, tidak_tahu |
| Sumber air | `sumber_air` | irigasi, pompa, sumur, tadah_hujan, campuran, tidak_tahu |
| Golongan | `golongan` | teks bebas / free text |
| Kondisi sekarang | `kondisi_sekarang` | tanam, belum_tanam, bera, palawija, lainnya |
| Keyakinan | `keyakinan` | tinggi, sedang, rendah |
| Yang menjawab | `catatan` | pemilik / penggarap / keduanya beda |
| GPS lat, lon, akurasi | `gps_lat`, `gps_lon`, `gps_acc_m` | hanya jika dikunjungi / only if visited |
| Foto | `ada_foto` | ya / tidak |
| Tanggal + jam | `waktu_iso` | 2026-12-28T10:30 |
| Kode pengamat | `pengamat` | K1, K2 (bukan nama / not a name) |
| Catatan | `catatan` | |

`record_id`, `lat`, `lon` diisi tim saat mengetik (dari daftar titik). / `record_id`, `lat`, `lon` are filled in by the team when typing (from the point list).

## Kode rekap peta kelompok / Group tally codes

- Gadu 2023: **N** panen_normal, **P** puso, **T** tidak_tanam (bera), **W** palawija, **?** tidak_tahu
- Sumber air: **I** irigasi, **Po** pompa, **S** sumur, **H** tadah_hujan, **C** campuran, **?** tidak_tahu
- Keyakinan: **Ti** tinggi, **Se** sedang, **Re** rendah. Siapa: **M** pemilik, **G** penggarap, **MG** keduanya
- Sekarang: **Tn** tanam, **Bt** belum_tanam, **B** bera, **W** palawija, **L** lainnya

## Petunjuk sesi peta kelompok (5-10 petani)

1. Hanya orang dewasa. Bacakan skrip persetujuan untuk seluruh kelompok.
2. Bentangkan peta; tunjukkan dulu tempat yang dikenal (masjid, jalan, saluran, balai desa).
3. Jangan sebut apa kata satelit.
4. Ingatkan waktunya dengan kata petani: "kemarau panjang 2023", "tahun El Niño", "musim gadu 2023, tanam sekitar Juni-Juli, panen sekitar September-Oktober".
5. Untuk tiap titik bernomor: tanyakan siapa yang tahu sawah itu (utamakan penggarap; tanya pemilik juga bila ada), apa yang terjadi pada gadu 2023, sumber air, golongan, dan seberapa yakin.
6. Tandai peta: lingkaran = puso, silang = tidak tanam, centang = panen normal, W = palawija. Sawah gagal tanpa nomor diberi BARU-1, BARU-2, ...
7. Jika petani berbeda pendapat: catat jawaban terbanyak, keyakinan rendah, tulis "beda pendapat".
8. Foto peta dan formulir saja, kirim sesuai `PANDUAN-TASIKMALAYA.md`.

**English. Group map session (5-10 farmers).**
1. Adults only. Read the consent script to the whole group.
2. Lay out the map; first point out known places (mosque, road, canal, balai desa).
3. Never say what the satellite says.
4. Anchor the season in farmers' words: "kemarau panjang 2023" (the long dry season of 2023), "the El Niño year", "gadu 2023, planted about June-July, harvested about September-October".
5. For each numbered point: ask who knows the field (prefer the penggarap/cultivator; also ask the owner if present), what happened in gadu 2023, water source, golongan, and how sure they are.
6. Mark the map: circle = puso, cross = not planted, tick = normal harvest, W = palawija. A failed field with no number gets BARU-1, BARU-2, ...
7. If farmers disagree: record the majority answer, confidence low, write "disagreement".
8. Photograph only the map and forms, and send as in `PANDUAN-TASIKMALAYA.md`.
