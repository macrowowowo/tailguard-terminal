#!/usr/bin/env python3
"""
TailGuard Desa - impact and cost calculator (impact.py)
=======================================================

WITHDRAWN on 17 December 2026. We no longer claim these figures. The expected
hectares are land without its usual dry-season crop, mostly land where no crop
was seen, so they are not harvest losses. Kept as a record. Every report this
script writes says so at the top.

Question: if a PPL visits the top 20% of fields chosen by TailGuard instead of
"tail first", how much extra rice, money, water and diesel does that touch?

The chain of reasoning (every step is one line of code below):

  failed hectares      = area (ha) x failure rate
  extra failures found = failed ha x (share caught by TailGuard - share caught by tail-first)
  hectares rescued     = extra failures found x RESCUE_SUCCESS   (ASSUMPTION)
  rice protected (t)   = hectares rescued x yield
  money protected (Rp) = rice (kg) x HPP price
  water re-targeted    = extra failures found x rescue water per ha
  diesel, CO2          = extra failures found x pump litres per ha x CO2 per litre

"Re-targeted" means the same water and fuel go to fields that really need it,
instead of fields that did not. It is NOT a saving of water or fuel.

Every number we did not measure ourselves is a named constant with a source
or an "ASSUMPTION" tag. Change them and re-run; nothing is hidden.

Usage
-----
  python3 analysis/impact.py --results analysis/out/demo/results.json \
      --source satellite_all_modelled --out analysis/out/demo/impact_satellite.md
  python3 analysis/impact.py --tg-share 0.94 --tail-share 0.0 --failure-rate 0.036
"""

import argparse
import json
import os

# ----------------------------------------------------------------------------
# Constants. Source in the comment, or ASSUMPTION when we chose the number.
# ----------------------------------------------------------------------------

YIELD_T_PER_HA = 5.5
# Gabah (GKP) yield per hectare. Indramayu sawah typically 5-6.5 t/ha (BPS
# Kabupaten Indramayu, productivity tables). ASSUMPTION: 5.5 t/ha as a middle value.

HPP_GKP_RP_PER_KG = 6_500
# Government purchase price (HPP) for GKP at farm gate, Rp 6,500/kg.
# Source: Inpres 4/2026 as reported in national news. CHECK the Inpres text.

RESCUE_WATER_M3_PER_HA = 1_000
# One rescue irrigation (about 10 cm of water over 1 ha = 1,000 m3).
# ASSUMPTION based on 100 mm x 10,000 m2.

PUMP_M3_PER_HOUR = 36
# ASSUMPTION: small 3-inch diesel pump common in Pantura, about 10 L/s = 36 m3/h.
PUMP_DIESEL_L_PER_HOUR = 1.3
# ASSUMPTION: small 5-6.5 hp diesel engine burns about 1.0-1.5 L/h.
DIESEL_L_PER_HA = RESCUE_WATER_M3_PER_HA / PUMP_M3_PER_HOUR * PUMP_DIESEL_L_PER_HOUR
# = 1000 / 36 x 1.3 = about 36 L per ha per rescue irrigation (derived, so also an ASSUMPTION).

CO2_KG_PER_L_DIESEL = 2.68
# Source: IPCC 2006 Guidelines default for diesel (about 2.68 kg CO2 per litre burned).

RESCUE_SUCCESS = 0.5
# ASSUMPTION: share of failing fields that are actually saved when found early
# (water must be available, the farmer must act). We picked 50% to stay modest.
# This is the most uncertain number here: the sensitivity table shows its weight.

AUTP_PREMIUM_FARMER_RP_PER_HA = 36_000
# AUTP (Asuransi Usaha Tani Padi): premium Rp 180,000/ha/season, government pays 80%,
# farmer pays Rp 36,000/ha. Source: Kementan, Pedoman AUTP.
AUTP_PAYOUT_MAX_RP_PER_HA = 6_000_000
# AUTP pays up to Rp 6 juta/ha when damage is at least 75%. Source: Kementan, Pedoman AUTP.

DATA_COST_RP = 0
# Sentinel-1/2 (ESA Copernicus) via Microsoft Planetary Computer: free. Source: ESA open data policy.
COMPUTE_MINUTES_PER_DESA = 10
# ASSUMPTION: about 10 minutes of laptop time per desa per season to fetch and process
# (time it with tools/ on your Mac and replace this number).
LAPTOP_WATTS = 65
# ASSUMPTION: typical laptop power draw under load.
ELECTRICITY_RP_PER_KWH = 1_444.70
# PLN household tariff R-1 (>1,300 VA), Rp 1,444.70/kWh. Source: PLN tariff adjustment
# announcements 2024-2026 (unchanged). CHECK current quarter.
PHONE_DATA_MB_PER_DESA = 5
# ASSUMPTION: offline app downloads about 5 MB of new data per desa per season.
PHONE_DATA_RP_PER_MB = 5
# ASSUMPTION: about Rp 5,000 per GB of mobile data = about Rp 5 per MB.

DEFAULT_STUDY_HA = 8_000
# ASSUMPTION: the 11 x 11 km box is 12,100 ha; about two thirds is sawah. Check with a land-cover map.
DEFAULT_SCHEME_HA = 87_000
# ASSUMPTION: Daerah Irigasi Rentang serves roughly 87,000 ha. CHECK with BBWS Cimanuk-Cisanggarung.
DEFAULT_DESA_COUNT = 32
# Source: desa/data/meta.json, n_desa_with_fields = 32 in our study box.

SENS_YIELDS = [4.0, 4.5, 5.0, 5.5, 6.0, 6.5]


# ----------------------------------------------------------------------------
# Calculations
# ----------------------------------------------------------------------------

def impact(area_ha, failure_rate, tg_share, tail_share, yield_t=YIELD_T_PER_HA):
    """All impact numbers for one area and one budget."""
    failed_ha = area_ha * failure_rate
    extra_found_ha = failed_ha * (tg_share - tail_share)
    rescued_ha = extra_found_ha * RESCUE_SUCCESS
    tonnes = rescued_ha * yield_t
    rupiah = tonnes * 1000 * HPP_GKP_RP_PER_KG
    water_m3 = extra_found_ha * RESCUE_WATER_M3_PER_HA
    diesel_l = extra_found_ha * DIESEL_L_PER_HA
    co2_t = diesel_l * CO2_KG_PER_L_DIESEL / 1000
    return {"area_ha": area_ha, "failed_ha": failed_ha, "extra_found_ha": extra_found_ha,
            "rescued_ha": rescued_ha, "tonnes_gabah": tonnes, "rupiah": rupiah,
            "water_m3_retargeted": water_m3, "diesel_l_retargeted": diesel_l,
            "co2_t_retargeted": co2_t,
            # If the extra fields found were insured, the AUTP claim value they could support:
            "autp_claim_value_rp": extra_found_ha * AUTP_PAYOUT_MAX_RP_PER_HA,
            # Farmer-share premium for insuring the whole area for one season (context):
            "autp_premium_farmers_rp": area_ha * AUTP_PREMIUM_FARMER_RP_PER_HA}


def cost_per_desa():
    kwh = LAPTOP_WATTS / 1000 * COMPUTE_MINUTES_PER_DESA / 60
    elec = kwh * ELECTRICITY_RP_PER_KWH
    phone = PHONE_DATA_MB_PER_DESA * PHONE_DATA_RP_PER_MB
    return {"data_rp": DATA_COST_RP, "compute_minutes": COMPUTE_MINUTES_PER_DESA,
            "electricity_rp": elec, "phone_data_rp": phone,
            "total_rp": DATA_COST_RP + elec + phone}


def read_shares(path, source):
    """Read share of failures caught by TailGuard and tail-first at each budget."""
    with open(path, encoding="utf-8") as f:
        res = json.load(f)
    sb = res["b"][source]
    if not sb.get("budgets"):
        raise SystemExit(f"No same-budget results for {source} (no failures?)")
    shares = {}
    for b, v in sb["budgets"].items():
        shares[int(b)] = (v["tailguard_risk"]["share_of_failures"], v["tail_first"]["share_of_failures"],
                          v["tailguard_risk"]["share_ci95"], v["tail_first"]["share_ci95"])
    rate = sb["n_failures"] / sb["n_fields"]
    note = (f"{sb['label_source']}, n = {sb['n_fields']} fields, {sb['n_failures']} failures. "
            + (sb.get("warning") or ""))
    return shares, rate, note, res.get("demo_note")


# ----------------------------------------------------------------------------
# Report
# ----------------------------------------------------------------------------

def rp(x):
    """Format rupiah in words people use: juta (million), miliar (billion)."""
    if abs(x) >= 1e9:
        return f"Rp {x / 1e9:,.2f} miliar"
    if abs(x) >= 1e6:
        return f"Rp {x / 1e6:,.1f} juta"
    return f"Rp {x:,.0f}"


def pct_ci(ci):
    if not isinstance(ci, list) or None in ci:
        return "-"
    return f"{100 * ci[0]:.0f}-{100 * ci[1]:.0f}%"


def n0(x):
    return f"{x:,.0f}"


WITHDRAWN = """> **Ditarik pada 17 Desember 2026.** Angka gabah, rupiah, air, solar dan CO2 di berkas ini tidak lagi kami klaim. Hektare yang diperkirakan adalah lahan tanpa tanaman kemarau seperti biasanya, kebanyakan tidak terlihat ada tanaman, jadi bukan kehilangan panen. Disimpan sebagai catatan saja.
>
> **Withdrawn on 17 December 2026.** We no longer claim the rice, money, water, diesel and CO2 figures in this file. The expected hectares are land without its usual dry-season crop, mostly land where no crop was seen, so they are not harvest losses. Kept as a record only.
"""


def report(args, shares, rate, note, demo_note):
    L = ["# Dampak dan biaya TailGuard / TailGuard impact and cost\n",
         WITHDRAWN,
         f"Dibuat oleh / made by `analysis/impact.py`. Sumber angka tangkapan / catch numbers from: {note}\n"]
    if demo_note and args.source.startswith("field"):
        L.append(f"> **DEMO.** {demo_note}\n")
    if args.source.startswith("satellite"):
        L.append("> Memakai label satelit, belum bukti lapangan. / Uses satellite labels, not yet field evidence.\n")
    L.append(f"Tingkat gagal dipakai / failure rate used: {100 * rate:.1f}% ({args.rate_note}). "
             "Asumsi: tingkat ini berlaku untuk seluruh area (musim gadu kering seperti 2023). / "
             "ASSUMPTION: this rate holds for the whole area (a dry gadu like 2023).\n")
    tg, tail, tg_ci, tail_ci = shares[20]
    L += ["## 1. Hasil utama (anggaran 20%) / Headline (20% budget)\n",
          f"**ID:** Dengan mengunjungi 20% sawah, TailGuard menangkap {100 * tg:.0f}% sawah gagal, "
          f"\"ekor dulu\" menangkap {100 * tail:.0f}%. Tingkat gagal / failure rate = {100 * rate:.1f}%. "
          f"Hanya {100 * RESCUE_SUCCESS:.0f}% sawah yang ditemukan dianggap bisa diselamatkan (ASUMSI).\n",
          f"**EN:** Visiting 20% of fields, TailGuard catches {100 * tg:.0f}% of failed fields "
          f"(95% CI {pct_ci(tg_ci)}), tail-first catches {100 * tail:.0f}% (CI {pct_ci(tail_ci)}). We assume only "
          f"{100 * RESCUE_SUCCESS:.0f}% of the extra fields found are actually saved.\n",
          "| | Area studi / Study area | Daerah irigasi / Scheme |", "|---|---|---|"]
    a = impact(args.study_ha, rate, tg, tail)
    b = impact(args.scheme_ha, rate, tg, tail)
    rows = [("Luas / Area (ha)", n0(a["area_ha"]), n0(b["area_ha"])),
            ("Sawah gagal / Failed (ha)", n0(a["failed_ha"]), n0(b["failed_ha"])),
            ("Tambahan ditemukan / Extra found (ha)", n0(a["extra_found_ha"]), n0(b["extra_found_ha"])),
            ("Diselamatkan / Rescued (ha)", n0(a["rescued_ha"]), n0(b["rescued_ha"])),
            ("Gabah dilindungi / Gabah protected (t)", n0(a["tonnes_gabah"]), n0(b["tonnes_gabah"])),
            ("Nilai / Value (HPP)", rp(a["rupiah"]), rp(b["rupiah"])),
            ("Air diarahkan ulang / Water re-targeted (m3)", n0(a["water_m3_retargeted"]), n0(b["water_m3_retargeted"])),
            ("Solar diarahkan ulang / Diesel re-targeted (L)", n0(a["diesel_l_retargeted"]), n0(b["diesel_l_retargeted"])),
            ("CO2 dari solar itu / CO2 of that diesel (t)", f"{a['co2_t_retargeted']:,.1f}", f"{b['co2_t_retargeted']:,.1f}"),
            ("Nilai klaim AUTP yang bisa didukung / AUTP claim value supported", rp(a["autp_claim_value_rp"]), rp(b["autp_claim_value_rp"])),
            ("Premi AUTP bagian petani, semua sawah / AUTP farmer premium, all fields", rp(a["autp_premium_farmers_rp"]), rp(b["autp_premium_farmers_rp"]))]
    L += [f"| {r[0]} | {r[1]} | {r[2]} |" for r in rows]
    L += ["",
          "**ID:** \"Diarahkan ulang\" berarti air dan solar yang sama dipakai di sawah yang benar-benar butuh, "
          "bukan dihemat. Klaim AUTP hanya berlaku jika sawah diasuransikan dan rusak >= 75%.\n",
          "**EN:** \"Re-targeted\" means the same water and fuel go to fields that need it; it is not saved. "
          "AUTP claims only apply if the field was insured and damage was at least 75%.\n"]

    c = cost_per_desa()
    L += ["## 2. Biaya per desa per musim / Cost per desa per season\n",
          "| Komponen / Item | Rp |", "|---|---|",
          f"| Data satelit / Satellite data | {rp(c['data_rp'])} |",
          f"| Listrik laptop / Laptop electricity ({c['compute_minutes']} menit/min, ASUMSI) | {rp(c['electricity_rp'])} |",
          f"| Data HP / Phone data (ASUMSI) | {rp(c['phone_data_rp'])} |",
          f"| **Total** | **{rp(c['total_rp'])}** |",
          f"| Seluruh area studi ({args.desa_count} desa) / whole study box | {rp(c['total_rp'] * args.desa_count)} |",
          "",
          "Waktu kerja PPL tidak dihitung: PPL sudah berkunjung; TailGuard hanya mengubah urutan. / "
          "PPL time is not counted: PPLs already visit fields; TailGuard only changes the order.\n"]

    L += ["## 3. Sensitivitas: nilai dilindungi di daerah irigasi / Sensitivity: value protected in the scheme\n",
          "Baris = hasil panen (t/ha), kolom = anggaran kunjungan. / Rows = yield (t/ha), columns = visit budget.\n",
          "| Hasil / Yield | " + " | ".join(f"{k}% (TG {100 * v[0]:.0f}% vs ekor {100 * v[1]:.0f}%)"
                                            for k, v in sorted(shares.items())) + " |",
          "|---" * (1 + len(shares)) + "|"]
    for y in SENS_YIELDS:
        cells = [rp(impact(args.scheme_ha, rate, v[0], v[1], y)["rupiah"]) for _, v in sorted(shares.items())]
        L.append(f"| {y} t/ha | " + " | ".join(cells) + " |")
    L += ["", f"Keberhasilan penyelamatan / rescue success: semua angka di atas berbanding lurus. Jika "
          f"{100 * RESCUE_SUCCESS:.0f}% diganti 25%, bagi dua. / All values scale linearly with "
          f"RESCUE_SUCCESS: at 25% instead of {100 * RESCUE_SUCCESS:.0f}%, halve them.\n"]

    L += ["## 4. Asumsi / Assumptions\n", "| Konstanta / Constant | Nilai / Value |", "|---|---|"]
    for k in ["YIELD_T_PER_HA", "HPP_GKP_RP_PER_KG", "RESCUE_WATER_M3_PER_HA", "PUMP_M3_PER_HOUR",
              "PUMP_DIESEL_L_PER_HOUR", "DIESEL_L_PER_HA", "CO2_KG_PER_L_DIESEL", "RESCUE_SUCCESS",
              "AUTP_PREMIUM_FARMER_RP_PER_HA", "AUTP_PAYOUT_MAX_RP_PER_HA", "COMPUTE_MINUTES_PER_DESA",
              "LAPTOP_WATTS", "ELECTRICITY_RP_PER_KWH", "PHONE_DATA_MB_PER_DESA", "PHONE_DATA_RP_PER_MB"]:
        v = globals()[k]
        L.append(f"| `{k}` | {v:,.2f} |" if isinstance(v, float) else f"| `{k}` | {v:,} |")
    L.append(f"| study_ha / scheme_ha (args) | {args.study_ha:,} / {args.scheme_ha:,} |")
    L.append("\nSumber tiap angka ada di komentar `analysis/impact.py`. / Sources for each number are in the "
             "comments of `analysis/impact.py`.\n")
    return "\n".join(L) + "\n", {"study": a, "scheme": b, "cost_per_desa": c}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--results", help="results.json from validate.py")
    ap.add_argument("--source", default="field_truth_puso",
                    help="which comparison in results.json: field_truth_puso, "
                         "field_truth_puso_or_not_planted or satellite_all_modelled")
    ap.add_argument("--tg-share", type=float, help="share of failures TailGuard catches at 20%% (instead of --results)")
    ap.add_argument("--tail-share", type=float, help="share tail-first catches at 20%%")
    ap.add_argument("--failure-rate", type=float,
                    help="share of fields that failed. Needed with --tg-share; with --results it overrides "
                         "the rate in the file (use it when the checked sample was enriched with failures)")
    ap.add_argument("--study-ha", type=float, default=DEFAULT_STUDY_HA)
    ap.add_argument("--scheme-ha", type=float, default=DEFAULT_SCHEME_HA)
    ap.add_argument("--desa-count", type=int, default=DEFAULT_DESA_COUNT)
    ap.add_argument("--out", default=os.path.join("analysis", "out", "impact.md"))
    a = ap.parse_args()

    if a.results:
        shares, rate, note, demo = read_shares(a.results, a.source)
        a.rate_note = "dari / from " + a.source
        if a.failure_rate is not None:
            rate, a.rate_note = a.failure_rate, "--failure-rate"
    elif a.tg_share is not None and a.tail_share is not None and a.failure_rate is not None:
        shares = {20: (a.tg_share, a.tail_share, "-", "-")}
        rate, note, demo = a.failure_rate, "command-line numbers", None
        a.rate_note = "--failure-rate"
    else:
        ap.error("give --results, or all of --tg-share --tail-share --failure-rate")

    md, nums = report(a, shares, rate, note, demo)
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    with open(a.out, "w", encoding="utf-8") as f:
        f.write(md)
    with open(os.path.splitext(a.out)[0] + ".json", "w", encoding="utf-8") as f:
        json.dump({"source": note, "failure_rate": rate, **nums}, f, indent=1)
    s = nums["scheme"]
    print(f"Scheme {a.scheme_ha:,.0f} ha, 20% budget: extra found {s['extra_found_ha']:,.0f} ha, "
          f"gabah {s['tonnes_gabah']:,.0f} t, {rp(s['rupiah'])}, water {s['water_m3_retargeted']:,.0f} m3, "
          f"CO2 {s['co2_t_retargeted']:,.1f} t. Cost/desa {rp(nums['cost_per_desa']['total_rp'])}. Wrote {a.out}")


if __name__ == "__main__":
    main()
