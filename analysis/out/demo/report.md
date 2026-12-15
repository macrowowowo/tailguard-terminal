# Laporan validasi TailGuard / TailGuard validation report

File cek / checks file: `analysis/out/demo/demo_checks.csv`  
Dibuat oleh / made by `analysis/validate.py`; bootstrap 2000x, seed 2027. (!) = n < 30.

> **DEMO.** Ini BUKAN data lapangan: 'kebenaran' di sini adalah cek visual tim atas 60 chip Sentinel-2 (labelcheck), yang dipilih sengaja banyak gagal. Hanya untuk menguji pipeline. / This is NOT field data: 'truth' here is the team's own visual check of 60 Sentinel-2 chips (labelcheck), deliberately enriched with failures. It only exercises the pipeline.

## 0. Data masuk / Input

- Baris di file / rows in file: 59; sawah dicek / fields checked: 59; titik BARU / new points: 0; ID tidak dikenal / unknown ids: 0; cek ganda dibuang / duplicate checks dropped: 0
- Dikeluarkan / excluded: tidak_tahu 4, palawija 0 (dilaporkan terpisah / reported separately), tanpa label satelit / no satellite label 0

## A. Label satelit vs kebenaran lapangan / Satellite label vs field truth

**ID:** "Masalah" = puso atau tidak tanam (lapangan) dan failed atau never_planted (satelit). Akurasi = seberapa sering keduanya sama. Presisi = dari sawah yang disebut bermasalah oleh satelit, berapa yang benar. Recall = dari sawah yang benar-benar bermasalah, berapa yang ditemukan satelit. Kappa = kesepakatan setelah dikurangi kebetulan (0 = seperti menebak, 1 = sempurna).

**EN:** "Problem" = puso or not planted (field) and failed or never_planted (satellite). Accuracy = how often they agree. Precision = of fields the satellite flagged, how many were real problems. Recall = of real problem fields, how many the satellite found. Kappa = agreement beyond chance (0 = guessing, 1 = perfect).

**Semua / All** - n = 55

| | Lapangan: masalah / Field: problem | Lapangan: sehat / Field: healthy |
|---|---|---|
| Satelit: masalah / Satellite: problem | 16 (TP) | 10 (FP) |
| Satelit: sehat / Satellite: healthy | 8 (FN) | 21 (TN) |

| Ukuran / Metric | Nilai / Value | 95% CI |
|---|---|---|
| accuracy | 0.673 | [0.545, 0.800] |
| precision | 0.615 | [0.409, 0.806] |
| recall | 0.667 | [0.454, 0.846] |
| kappa | 0.341 | [0.083, 0.569] |

3 kelas / 3 classes (baris = lapangan, kolom = satelit / rows = field, columns = satellite):

| | failed | not_planted | healthy |
|---|---|---|---|
| failed | 10 | 6 | 8 |
| not_planted | 0 | 0 | 0 |
| healthy | 8 | 2 | 21 |

Akurasi 3 kelas / 3-class accuracy: 0.564 [0.436, 0.691]; kappa 0.221 [0.009, 0.415]; tingkat salah label / label error rate 43.6%; bera disebut gagal / fallow called failed: 0

### Per keyakinan

| grup / group | n | akurasi / accuracy | kappa | recall | precision |
|---|---|---|---|---|---|
| rendah | 0 (!) | - | - | - | - |
| sedang | 55 | 0.673 | 0.341 | 0.667 | 0.615 |

### Per cara

| grup / group | n | akurasi / accuracy | kappa | recall | precision |
|---|---|---|---|---|---|
| visual_check | 55 | 0.673 | 0.341 | 0.667 | 0.615 |

**H1 (>= 75%):** akurasi / accuracy 67.3%, batas bawah CI / CI low 54.5% -> GAGAL / FAIL; kappa >= 0.40: tidak / no

## B. Perbandingan anggaran sama (hasil utama) / Same-budget comparison (headline)

**ID:** Jika PPL hanya bisa mengunjungi 10%, 20% atau 30% sawah, berapa sawah gagal yang tertangkap oleh tiap cara memilih? Angka = jumlah gagal yang tertangkap (persentase dari semua gagal, 95% CI bootstrap). Baris terakhir = selisih TailGuard dikurangi "ekor dulu"; jika CI tidak memuat 0, selisihnya nyata.

**EN:** If a PPL can only visit 10%, 20% or 30% of fields, how many failed fields does each way of choosing catch? Cell = failures caught (share of all failures, 95% bootstrap CI). Last row = TailGuard minus tail-first; if its CI excludes 0 the difference is real.

### B1. Kebenaran lapangan: puso / Field truth: puso

Sumber label / label source: **field: puso** - n = 25 sawah/fields, 4 gagal/failures (dibuang karena skor kosong / dropped for missing score: 34)

> PERINGATAN/WARNING: n=25 < 30, hasil sangat tidak pasti / very uncertain

| Cara memilih / Ranking | Top 10% (3 sawah) | Top 20% (5 sawah) | Top 30% (8 sawah) |
|---|---|---|---|
| Ekor dulu / Tail first | 0 (0.0%, CI [0.0%, 0.0%]) | 0 (0.0%, CI [0.0%, 0.0%]) | 0 (0.0%, CI [0.0%, 25.0%]) |
| Risiko TailGuard / TailGuard risk | 1 (25.0%, CI [0.0%, 100.0%]) | 1 (25.0%, CI [0.0%, 100.0%]) | 2 (50.0%, CI [0.0%, 100.0%]) |
| Tinggi di atas saluran dulu / Height above canal first | 1 (25.0%, CI [0.0%, 100.0%]) | 2 (50.0%, CI [0.0%, 100.0%]) | 3 (75.0%, CI [20.0%, 100.0%]) |
| Elevasi dulu / Elevation first | 1 (25.0%, CI [0.0%, 100.0%]) | 1 (25.0%, CI [0.0%, 100.0%]) | 3 (75.0%, CI [0.0%, 100.0%]) |
| Acak (harapan) / Random (expected) | 0.48 (12.0%) | 0.8 (20.0%) | 1.28 (32.0%) |
| **TailGuard - ekor dulu / minus tail first** | +1 [+0, +3] | +1 [+0, +3] | +2 [+0, +5] |

### B2. Lapangan: puso + tidak tanam / Field: puso + not planted

Sumber label / label source: **field: puso + tidak_tanam** - n = 25 sawah/fields, 4 gagal/failures (dibuang karena skor kosong / dropped for missing score: 34)

> PERINGATAN/WARNING: n=25 < 30, hasil sangat tidak pasti / very uncertain

| Cara memilih / Ranking | Top 10% (3 sawah) | Top 20% (5 sawah) | Top 30% (8 sawah) |
|---|---|---|---|
| Ekor dulu / Tail first | 0 (0.0%, CI [0.0%, 0.0%]) | 0 (0.0%, CI [0.0%, 0.0%]) | 0 (0.0%, CI [0.0%, 25.0%]) |
| Risiko TailGuard / TailGuard risk | 1 (25.0%, CI [0.0%, 100.0%]) | 1 (25.0%, CI [0.0%, 100.0%]) | 2 (50.0%, CI [0.0%, 100.0%]) |
| Tinggi di atas saluran dulu / Height above canal first | 1 (25.0%, CI [0.0%, 100.0%]) | 2 (50.0%, CI [0.0%, 100.0%]) | 3 (75.0%, CI [20.0%, 100.0%]) |
| Elevasi dulu / Elevation first | 1 (25.0%, CI [0.0%, 100.0%]) | 1 (25.0%, CI [0.0%, 100.0%]) | 3 (75.0%, CI [0.0%, 100.0%]) |
| Acak (harapan) / Random (expected) | 0.48 (12.0%) | 0.8 (20.0%) | 1.28 (32.0%) |
| **TailGuard - ekor dulu / minus tail first** | +1 [+0, +3] | +1 [+0, +3] | +2 [+0, +5] |

### B3. Label satelit, semua sawah termodel / Satellite labels, all modelled fields

Sumber label / label source: **satellite out23 (all modelled fields)** - n = 925 sawah/fields, 33 gagal/failures (dibuang karena skor kosong / dropped for missing score: 0)

| Cara memilih / Ranking | Top 10% (93 sawah) | Top 20% (185 sawah) | Top 30% (278 sawah) |
|---|---|---|---|
| Ekor dulu / Tail first | 0 (0.0%, CI [0.0%, 0.0%]) | 0 (0.0%, CI [0.0%, 0.0%]) | 0 (0.0%, CI [0.0%, 0.0%]) |
| Risiko TailGuard / TailGuard risk | 24 (72.7%, CI [54.8%, 85.7%]) | 31 (93.9%, CI [81.2%, 100.0%]) | 32 (97.0%, CI [90.0%, 100.0%]) |
| Tinggi di atas saluran dulu / Height above canal first | 21 (63.6%, CI [48.6%, 81.0%]) | 24 (72.7%, CI [59.5%, 89.3%]) | 27 (81.8%, CI [68.8%, 94.3%]) |
| Elevasi dulu / Elevation first | 24 (72.7%, CI [59.3%, 87.9%]) | 28 (84.8%, CI [73.7%, 97.3%]) | 32 (97.0%, CI [88.5%, 100.0%]) |
| Acak (harapan) / Random (expected) | 3.318 (10.1%) | 6.6 (20.0%) | 9.918 (30.1%) |
| **TailGuard - ekor dulu / minus tail first** | +24 [+15, +32] | +31 [+21, +41] | +32 [+22, +44] |

Catatan / note: B3 memakai label satelit, jadi bukan bukti lapangan; risiko TailGuard adalah prediksi out-of-fold (tidak melihat sawah itu saat dilatih). / B3 uses satellite labels, so it is not field evidence; TailGuard risk is out-of-fold (the model never saw that field in training).

## C. Sumber air, H2 dan H3 / Water source, H2 and H3

n = 55

Tingkat puso per sumber air (semua) / Failure rate by water source (all):

| sumber_air | n | gagal / failed | rate | 95% CI (Wilson) |
|---|---|---|---|---|
| tidak_diisi | 55 | 24 | 43.6% | [31.4%, 56.7%] |

Hanya tanah tinggi (hac > 0) / High ground only (hac > 0):

| sumber_air | n | gagal / failed | rate | 95% CI (Wilson) |
|---|---|---|---|---|
| tidak_diisi | 31 | 19 | 61.3% | [43.8%, 76.3%] |

**H2 (lapangan / field truth):** tanah tinggi dekat hulu (hac>0, pos<=0.33) / high ground near head: 1/4; ekor / tail (pos>=0.67): 0/8; selisih / difference 25.0% CI [0.0%, 77.7%], Fisher p = 0.333 -> TIDAK DAPAT DISIMPULKAN / INCONCLUSIVE (sampel terlalu kecil / sample too small)  
> PERINGATAN/WARNING: n=4 < 30, hasil sangat tidak pasti / very uncertain

**H2 (referensi label satelit, semua sawah / satellite-label reference, all fields):** tanah tinggi dekat hulu (hac>0, pos<=0.33) / high ground near head: 8/27; ekor / tail (pos>=0.67): 0/417; selisih / difference 29.6% CI [12.5%, 47.4%], Fisher p = 6.31e-11 -> LULUS / PASS  
> PERINGATAN/WARNING: n=27 < 30, hasil sangat tidak pasti / very uncertain

**H3:** tanah tinggi tanpa irigasi gravitasi / high ground without gravity irrigation: 0/0; dengan irigasi / with irigasi: 0/0 - belum ada data sumber air / no water-source data yet -> TIDAK DAPAT DISIMPULKAN / INCONCLUSIVE (sampel terlalu kecil / sample too small)

## D. Penilai Plan B / Plan B raters

Tidak dijalankan (tanpa --raters) / not run (no --raters).

