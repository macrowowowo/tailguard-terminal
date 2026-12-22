# Dampak dan biaya TailGuard / TailGuard impact and cost

> **Ditarik pada 17 Desember 2026.** Angka gabah, rupiah, air, solar dan CO2 di berkas ini tidak lagi kami klaim. Hektare yang diperkirakan adalah lahan tanpa tanaman kemarau seperti biasanya, kebanyakan tidak terlihat ada tanaman, jadi bukan kehilangan panen. Disimpan sebagai catatan saja.
>
> **Withdrawn on 17 December 2026.** We no longer claim the rice, money, water, diesel and CO2 figures in this file. The expected hectares are land without its usual dry-season crop, mostly land where no crop was seen, so they are not harvest losses. Kept as a record only.

Dibuat oleh / made by `analysis/impact.py`. Sumber angka tangkapan / catch numbers from: satellite out23 (all modelled fields), n = 925 fields, 33 failures. 

> Memakai label satelit, belum bukti lapangan. / Uses satellite labels, not yet field evidence.

Tingkat gagal dipakai / failure rate used: 3.6% (dari / from satellite_all_modelled). Asumsi: tingkat ini berlaku untuk seluruh area (musim gadu kering seperti 2023). / ASSUMPTION: this rate holds for the whole area (a dry gadu like 2023).

## 1. Hasil utama (anggaran 20%) / Headline (20% budget)

**ID:** Dengan mengunjungi 20% sawah, TailGuard menangkap 94% sawah gagal, "ekor dulu" menangkap 0%. Tingkat gagal / failure rate = 3.6%. Hanya 50% sawah yang ditemukan dianggap bisa diselamatkan (ASUMSI).

**EN:** Visiting 20% of fields, TailGuard catches 94% of failed fields (95% CI 81-100%), tail-first catches 0% (CI 0-0%). We assume only 50% of the extra fields found are actually saved.

| | Area studi / Study area | Daerah irigasi / Scheme |
|---|---|---|
| Luas / Area (ha) | 8,000 | 87,000 |
| Sawah gagal / Failed (ha) | 285 | 3,104 |
| Tambahan ditemukan / Extra found (ha) | 268 | 2,914 |
| Diselamatkan / Rescued (ha) | 134 | 1,457 |
| Gabah dilindungi / Gabah protected (t) | 737 | 8,015 |
| Nilai / Value (HPP) | Rp 4.79 miliar | Rp 52.10 miliar |
| Air diarahkan ulang / Water re-targeted (m3) | 267,996 | 2,914,453 |
| Solar diarahkan ulang / Diesel re-targeted (L) | 9,678 | 105,244 |
| CO2 dari solar itu / CO2 of that diesel (t) | 25.9 | 282.1 |
| Nilai klaim AUTP yang bisa didukung / AUTP claim value supported | Rp 1.61 miliar | Rp 17.49 miliar |
| Premi AUTP bagian petani, semua sawah / AUTP farmer premium, all fields | Rp 288.0 juta | Rp 3.13 miliar |

**ID:** "Diarahkan ulang" berarti air dan solar yang sama dipakai di sawah yang benar-benar butuh, bukan dihemat. Klaim AUTP hanya berlaku jika sawah diasuransikan dan rusak >= 75%.

**EN:** "Re-targeted" means the same water and fuel go to fields that need it; it is not saved. AUTP claims only apply if the field was insured and damage was at least 75%.

## 2. Biaya per desa per musim / Cost per desa per season

| Komponen / Item | Rp |
|---|---|
| Data satelit / Satellite data | Rp 0 |
| Listrik laptop / Laptop electricity (10 menit/min, ASUMSI) | Rp 16 |
| Data HP / Phone data (ASUMSI) | Rp 25 |
| **Total** | **Rp 41** |
| Seluruh area studi (32 desa) / whole study box | Rp 1,301 |

Waktu kerja PPL tidak dihitung: PPL sudah berkunjung; TailGuard hanya mengubah urutan. / PPL time is not counted: PPLs already visit fields; TailGuard only changes the order.

## 3. Sensitivitas: nilai dilindungi di daerah irigasi / Sensitivity: value protected in the scheme

Baris = hasil panen (t/ha), kolom = anggaran kunjungan. / Rows = yield (t/ha), columns = visit budget.

| Hasil / Yield | 10% (TG 73% vs ekor 0%) | 20% (TG 94% vs ekor 0%) | 30% (TG 97% vs ekor 0%) |
|---|---|---|---|
| 4.0 t/ha | Rp 29.33 miliar | Rp 37.89 miliar | Rp 39.14 miliar |
| 4.5 t/ha | Rp 33.00 miliar | Rp 42.62 miliar | Rp 44.03 miliar |
| 5.0 t/ha | Rp 36.67 miliar | Rp 47.36 miliar | Rp 48.92 miliar |
| 5.5 t/ha | Rp 40.33 miliar | Rp 52.10 miliar | Rp 53.82 miliar |
| 6.0 t/ha | Rp 44.00 miliar | Rp 56.83 miliar | Rp 58.71 miliar |
| 6.5 t/ha | Rp 47.67 miliar | Rp 61.57 miliar | Rp 63.60 miliar |

Keberhasilan penyelamatan / rescue success: semua angka di atas berbanding lurus. Jika 50% diganti 25%, bagi dua. / All values scale linearly with RESCUE_SUCCESS: at 25% instead of 50%, halve them.

## 4. Asumsi / Assumptions

| Konstanta / Constant | Nilai / Value |
|---|---|
| `YIELD_T_PER_HA` | 5.50 |
| `HPP_GKP_RP_PER_KG` | 6,500 |
| `RESCUE_WATER_M3_PER_HA` | 1,000 |
| `PUMP_M3_PER_HOUR` | 36 |
| `PUMP_DIESEL_L_PER_HOUR` | 1.30 |
| `DIESEL_L_PER_HA` | 36.11 |
| `CO2_KG_PER_L_DIESEL` | 2.68 |
| `RESCUE_SUCCESS` | 0.50 |
| `AUTP_PREMIUM_FARMER_RP_PER_HA` | 36,000 |
| `AUTP_PAYOUT_MAX_RP_PER_HA` | 6,000,000 |
| `COMPUTE_MINUTES_PER_DESA` | 10 |
| `LAPTOP_WATTS` | 65 |
| `ELECTRICITY_RP_PER_KWH` | 1,444.70 |
| `PHONE_DATA_MB_PER_DESA` | 5 |
| `PHONE_DATA_RP_PER_MB` | 5 |
| study_ha / scheme_ha (args) | 8,000 / 87,000 |

Sumber tiap angka ada di komentar `analysis/impact.py`. / Sources for each number are in the comments of `analysis/impact.py`.

