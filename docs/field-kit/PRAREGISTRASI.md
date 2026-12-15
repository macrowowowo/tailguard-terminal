# Praregistrasi TailGuard: hipotesis, ambang lulus/gagal, dan rencana analisis
# TailGuard pre-registration: hypotheses, pass/fail thresholds and analysis plan

**Tanggal / Date:** 15 Desember 2026
**Status:** dikomit ke git **sebelum** data lapangan apa pun dikumpulkan. Hash commit dan tanggalnya adalah bukti waktu. Setelah commit ini, hipotesis, ambang, dan aturan analisis **tidak diubah**. Perubahan apa pun ditulis di bagian "Perubahan setelah praregistrasi" di bawah, dengan tanggal dan alasannya.
**Status:** committed to git **before** any field data is collected. The commit hash and date are the timestamp. After this commit the hypotheses, thresholds and analysis rules are **not changed**. Any change goes in "Changes after pre-registration" below, with its date and reason.

**Tim / Team:** dua siswa kelas 11, GENIUS Olympiad Indonesia 2027, kategori AI. / two grade-11 students, GENIUS Olympiad Indonesia 2027, AI category.

---

## 1. Latar belakang singkat

TailGuard memakai Sentinel-1 (radar) dan Sentinel-2 (optik) untuk memberi label gagal panen padi pada musim gadu 2023 (kemarau El Niño) di 1.600 titik sampel dalam kotak 11 x 11 km di Indramayu. Hasil label satelit: 1.502 sehat, 53 gagal (puso), 28 tidak ditanam. Model risiko (regresi logistik, 6 fitur) mencapai AUC 0,915, tetapi koordinat saja 0,931 dan elevasi saja 0,925, jadi model kami **tidak** lebih baik dari aturan sederhana itu. Kegagalan terjadi di dekat **hulu** saluran, di tanah tinggi, bukan di ekor seperti yang biasa dipercaya. Semua ini masih berdasarkan label satelit. Praregistrasi ini menetapkan cara kami mengujinya terhadap kenyataan di lapangan.

**English.** TailGuard used Sentinel-1 (radar) and Sentinel-2 (optical) to label rice failure in the 2023 El Niño dry season (gadu) for 1,600 sampled points in an 11 x 11 km box in Indramayu. Satellite labels: 1,502 healthy, 53 failed (puso), 28 never planted. The risk model (logistic regression, 6 features) has AUC 0.915, but coordinates alone give 0.931 and elevation alone 0.925, so our model is **not** better than those simple rules. Failures sat near the canal **head**, on high ground, not at the tail as commonly believed. All of this rests on satellite labels. This pre-registration fixes how we will test it against what really happened.

## 2. Hipotesis

**H1 - Label satelit cocok dengan petani.** Label satelit gadu 2023 (bermasalah = gagal atau tidak ditanam, vs sehat) sama dengan jawaban petani/cek lapangan pada **sedikitnya 75%** sawah.

**H2 - Tanah tinggi dekat hulu lebih sering gagal daripada ekor.** Sawah di tanah tinggi dekat hulu (`hac` > 0 m dan `pos` <= 0,33) memiliki tingkat puso menurut petani yang **lebih tinggi** daripada sawah ekor (`pos` >= 0,67).

**H3 - Sumber air menjelaskan kegagalan di hulu.** Di antara sawah tanah tinggi (`hac` > 0), sawah tanpa irigasi gravitasi (pompa, sumur, tadah hujan, campuran) memiliki tingkat puso **lebih tinggi** daripada sawah dengan `irigasi` gravitasi.

**English.**
- **H1 - Satellite labels match farmers.** The 2023 gadu satellite label (problem = failed or not planted, vs healthy) agrees with the farmer / field check for **at least 75%** of fields.
- **H2 - High ground near the head failed more than the tail.** Fields on high ground near the head (`hac` > 0 m and `pos` <= 0.33) have a **higher** farmer-reported puso rate than tail fields (`pos` >= 0.67).
- **H3 - Water source explains head failures.** Among high-ground fields (`hac` > 0), fields without gravity irrigation (pompa, sumur, tadah hujan, campuran) have a **higher** puso rate than fields on gravity `irigasi`.

## 3. Ambang lulus / gagal

| | Lulus | Lulus kuat | Gagal | Tidak dapat disimpulkan |
|---|---|---|---|---|
| H1 | kesepakatan >= 75% | batas bawah 95% CI >= 75% | kesepakatan < 75% | < 30 sawah terbanding, atau < 10 sawah bermasalah |
| H2 | selisih > 0 **dan** 95% CI bootstrap selisih tidak memuat 0 | juga p Fisher < 0,01 | selisih <= 0, atau CI memuat 0 | < 15 sawah di salah satu kelompok |
| H3 | selisih > 0 **dan** p Fisher (dua sisi) < 0,05 | - | selisih <= 0, atau p >= 0,05 | < 10 sawah di salah satu kelompok |

Ukuran tambahan untuk H1 (dilaporkan, bukan penentu): Cohen's kappa; kami menyebut kesepakatan "bermakna" bila kappa >= 0,40. Plan B (penilai buta): data penilai dianggap andal bila Fleiss' kappa >= 0,40.

**English.**

| | Pass | Strong pass | Fail | Inconclusive |
|---|---|---|---|---|
| H1 | agreement >= 75% | lower 95% CI bound >= 75% | agreement < 75% | < 30 compared fields, or < 10 problem fields |
| H2 | difference > 0 **and** its 95% bootstrap CI excludes 0 | also Fisher p < 0.01 | difference <= 0, or CI includes 0 | < 15 fields in either group |
| H3 | difference > 0 **and** two-sided Fisher p < 0.05 | - | difference <= 0, or p >= 0.05 | < 10 fields in either group |

Secondary for H1 (reported, not deciding): Cohen's kappa; we call agreement "meaningful" if kappa >= 0.40. Plan B (blinded raters): rater data counts as reliable if Fleiss' kappa >= 0.40.

## 4. Hasil utama produk (juga dipraregistrasi)

**Perbandingan anggaran sama.** Dengan anggaran kunjungan 20% sawah, kami menghitung berapa sawah puso (menurut petani) yang tertangkap oleh: (1) "ekor dulu", (2) risiko TailGuard, (3) tinggi di atas saluran dulu, (4) elevasi dulu, (5) acak, (6) ranking buta PPL bila ada. Klaim kami: TailGuard menangkap **lebih banyak** daripada "ekor dulu" (95% CI selisih tidak memuat 0). Kami juga **wajib** melaporkan bila elevasi atau tinggi di atas saluran sama baik atau lebih baik dari TailGuard. Anggaran 10% dan 30% dilaporkan sebagai pelengkap.

**English. Same-budget comparison.** At a 20% visit budget we count how many farmer-confirmed puso fields are caught by: (1) tail first, (2) TailGuard risk, (3) height above canal first, (4) elevation first, (5) random, (6) the PPL's blind ranking if we get one. Our claim: TailGuard catches **more** than tail first (95% CI of the difference excludes 0). We **must** also report it if elevation or height above canal is as good as or better than TailGuard. The 10% and 30% budgets are reported as supporting results.

## 5. Rencana sampel

Ada dua lokasi. Tidak ada kunjungan ke Indramayu saat ini (tidak ada kontak), jadi Indramayu divalidasi lewat Plan B dan jalur jarak jauh; Tasikmalaya lewat sesi kelompok oleh keluarga.

**Indramayu (data `pos` dan `hac` sudah ada, jadi H1, H2, H3 bisa diuji).** Titik dipilih **sebelum** bertanya, dari `desa/data/fields.json`, secara berlapis (strata):

| Strata | Isi | Jumlah |
|---|---|---|
| S1 | label satelit `failed` | semua yang terjangkau, maks. 53 |
| S2 | label satelit `never_planted` | semua yang terjangkau, maks. 28 |
| S3 | tanah tinggi dekat hulu (`hac` > 0, `pos` <= 0,33) berlabel sehat | semua, 18 |
| S4 | ekor (`pos` >= 0,67) berlabel sehat | acak 30 |
| S5 | sehat lainnya | acak 30 |

Target 60-150 titik, minimal 60. Pemilihan acak memakai seed 2027 dan dicatat. Sampel ini sengaja **diperkaya** dengan sawah bermasalah, jadi kesepakatan H1 diukur pada sampel yang lebih sulit daripada populasi (yang 95% sehat); kami melaporkan juga hasil per strata. Jalur: (a) grup WhatsApp dengan ketua poktan yang melingkari titik bernomor di peta, (b) kunjungan bila nanti ada kontak P3A, (c) Plan B: 3 penilai buta memberi label sekitar 300 chip Sentinel-2.

**Tasikmalaya (situs kedua, uji "apakah bisa dipindah").** Pipeline dijalankan dulu untuk satu area sawah irigasi. Titik dipilih dengan aturan yang sama: semua titik bermasalah menurut satelit di wilayah sesi, ditambah titik sehat acak dengan jumlah yang sama. Satu sesi kelompok 5-10 petani, target 40-80 titik. H1 diuji per lokasi dan gabungan. H2 dan H3 di Tasikmalaya hanya diuji bila `pos` dan `hac` sudah dihitung untuk lokasi itu; jika belum, dilaporkan sebagai "tidak diuji".

**Aturan data.** Hanya titik bernomor dari daftar yang dihitung; titik baru (`BARU-n`) dicatat terpisah. Jawaban `tidak_tahu` dikeluarkan. `palawija` dilaporkan terpisah. Jika satu sawah punya dua jawaban, dipakai jawaban dengan keyakinan tertinggi. Pemilik dan penggarap ditanya bila keduanya ada; jika berbeda, keduanya dicatat di `catatan` dan dipakai jawaban penggarap (yang mengolah sawah pada 2023).

**English.**
There are two sites. There is no Indramayu trip for now (no contact), so Indramayu is validated through Plan B and remote routes; Tasikmalaya through group sessions run by family.

**Indramayu (`pos` and `hac` exist, so H1, H2, H3 can be tested).** Points are chosen **before** asking, from `desa/data/fields.json`, by strata: S1 satellite `failed` (all reachable, up to 53); S2 satellite `never_planted` (all reachable, up to 28); S3 high ground near the head (`hac` > 0, `pos` <= 0.33) labelled healthy (all 18); S4 tail (`pos` >= 0.67) labelled healthy (random 30); S5 other healthy (random 30). Target 60-150 points, at least 60. Random picks use seed 2027 and are recorded. The sample is deliberately **enriched** with problem fields, so H1 agreement is measured on a harder sample than the population (95% healthy); we also report results per stratum. Routes: (a) WhatsApp with poktan leaders who circle numbered points on a map, (b) a visit if a P3A contact appears later, (c) Plan B: 3 blinded raters label about 300 Sentinel-2 chips.

**Tasikmalaya (second site, the "does it transfer?" test).** The pipeline is run first for one irrigated sawah area. Points follow the same rule: every satellite problem point inside the session area plus the same number of random healthy points. One group session of 5-10 farmers, target 40-80 points. H1 is tested per site and combined. H2 and H3 are tested in Tasikmalaya only if `pos` and `hac` have been computed there; otherwise they are reported as "not tested".

**Data rules.** Only numbered points from the list count; new points (`BARU-n`) are recorded separately. `tidak_tahu` answers are excluded. `palawija` is reported separately. If a field has two answers, the most confident one is used. Owner and penggarap (tenant / cultivator) are both asked when present; if they differ, both go in `catatan` and the penggarap's answer is used (they worked the field in 2023).

## 6. Rencana analisis

Semua analisis dijalankan dengan `analysis/validate.py` (versi pada commit ini), tanpa mengubah kode setelah melihat data, kecuali perbaikan bug yang dicatat di bawah:

```
python3 analysis/validate.py --checks <ekspor_cek_lapangan.csv> \
    --raters <folder_penilai> --key desa/nilai/chips/key.json \
    --ppl-rank <ranking_ppl.csv> --out analysis/out/
```

- H1: bagian A (akurasi, presisi, recall, kappa, 95% CI bootstrap 2.000 kali, seed 2027), juga per `keyakinan` dan per `cara`, plus tampilan 3 kelas (gagal / bera / sehat).
- H2, H3: bagian C (tingkat puso per sumber air, uji Fisher, CI bootstrap).
- Hasil produk: bagian B (anggaran sama 10/20/30%).
- Plan B: bagian D (Fleiss' kappa, tiap penilai vs satelit).
- Dampak: `analysis/impact.py` memakai hasil 20%.
- Setiap angka dengan n < 30 diberi peringatan dan tidak ditampilkan tanpa ukuran sampelnya.

**English.** All analysis runs with `analysis/validate.py` (the version in this commit), with no code changes after seeing data except logged bug fixes. H1: section A (accuracy, precision, recall, kappa, 95% bootstrap CI with 2,000 resamples, seed 2027), also by `keyakinan` and `cara`, plus the 3-class view (failed / fallow / healthy). H2, H3: section C (puso rate by water source, Fisher test, bootstrap CI). Product result: section B (same budget at 10/20/30%). Plan B: section D (Fleiss' kappa, each rater vs satellite). Impact: `analysis/impact.py` with the 20% result. Any number with n < 30 carries a warning and is never shown without its sample size.

## 7. Apa yang kami laporkan jika hipotesis gagal

- **H1 gagal** (kesepakatan < 75%): kami melaporkan tingkat salah label dan dari mana asalnya (tabel 3 kelas). Jika kesalahan utama adalah "bera yang disengaja disebut gagal", ceritanya menjadi: *peta gagal panen dari satelit mencampuradukkan bera yang disengaja dengan gagal panen; kami mengukur seberapa sering, dan membangun detektor 3 kelas (gagal / bera / sehat)*. Klaim tentang hulu vs ekor ditarik atau ditandai "belum terbukti".
- **H2 gagal**: kami menulis bahwa pola "hulu tanah tinggi" yang terlihat dari satelit **tidak** dikonfirmasi petani, dan bahwa daftar "Kunjungi Dulu" di aplikasi belum boleh diklaim lebih baik dari kebiasaan sekarang. Hasil anggaran sama tetap dilaporkan apa adanya.
- **H3 gagal**: sumber air tidak menjelaskan kegagalan di hulu; kami mencantumkan penjelasan lain yang mungkin (jadwal golongan, tanam terlambat, tanah) sebagai pertanyaan terbuka, tanpa mengklaimnya.
- **Tidak dapat disimpulkan** (sampel terlalu kecil): kami melaporkan angka mentah dengan CI lebar dan menyebut sampel tidak cukup. Kami tidak menggabungkan atau memilih subkelompok setelah melihat data agar terlihat lulus.
- **TailGuard tidak lebih baik dari elevasi**: slide "di mana kami tidak lebih baik" tetap ada, dan kami menyarankan aturan elevasi sederhana bila itu memang yang terbaik.

**English.**
- **H1 fails** (agreement < 75%): we report the label error rate and where it comes from (3-class table). If the main error is "planned fallow called failed", the story becomes: *satellite crop-failure maps confuse planned fallow with failure; we measured how often, and built a 3-class detector (failed / fallow / healthy)*. Head-vs-tail claims are withdrawn or marked "not shown".
- **H2 fails**: we write that the satellite "high-ground head" pattern was **not** confirmed by farmers, and that the app's "Kunjungi Dulu" list cannot be claimed better than current practice. The same-budget result is still reported as is.
- **H3 fails**: water source does not explain head failures; we list other possible causes (golongan schedule, late planting, soil) as open questions, without claiming them.
- **Inconclusive** (sample too small): we report raw counts with wide CIs and say the sample was not enough. We do not merge or pick subgroups after seeing the data to make something pass.
- **TailGuard no better than elevation**: the "where we are not better" slide stays, and we recommend the simple elevation rule if that is what works best.

## 8. Etika / Ethics

Hanya orang dewasa, persetujuan lisan dengan `SKRIP-PERSETUJUAN.md`, tanpa nama atau NIK, foto sawah saja dan wajah diburamkan (UU PDP No. 27/2022). Lihat `PANDUAN-TASIKMALAYA.md`.

**English.** Adults only, verbal consent using `SKRIP-PERSETUJUAN.md`, no names or NIK, photos of fields only with faces blurred (Personal Data Protection Law No. 27/2022). See `PANDUAN-TASIKMALAYA.md`.

## Perubahan setelah praregistrasi / Changes after pre-registration

_(kosong / empty)_
