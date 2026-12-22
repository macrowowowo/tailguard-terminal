# analysis/ - checking TailGuard against the real world

> **Withdrawn on 17 December 2026.** We no longer claim the rice, money, water, diesel and CO2 figures that `impact.py` makes (the `impact.py` row, step 3 and the Impact line under Demo results below, and the two `impact_*.md` files). The expected hectares are land without its usual dry-season crop, mostly land where no crop was seen, so they are not harvest losses. Kept as a record only.

Two scripts. Python 3 with numpy and pandas only. Every statistic is written out
by hand in the code (no scipy or sklearn), so you can explain each line to a judge.

| File | What it does |
|---|---|
| `validate.py` | Compares our satellite labels with field checks, runs the same-budget comparison, the water-source tests (H2, H3) and the Plan B rater agreement. |
| `impact.py` | Turns "TailGuard catches more failures at a 20% budget" into tonnes of gabah, rupiah, water, diesel and CO2, plus cost per desa. |
| `out/demo/` | Output of a demo run on data we already have (see below). |

## How to run

```bash
# 1. Today: demo on the team's own 60-chip visual check (labelcheck/)
python3 analysis/validate.py --demo-from-labelcheck --out analysis/out/demo/

# 2. After field work: the app's field-check export (docs/DATA-CONTRACTS.md)
python3 analysis/validate.py --checks field_checks.csv --out analysis/out/

#    ...plus Plan B raters and the PPL blind ranking, if you have them
python3 analysis/validate.py --checks field_checks.csv \
    --raters ratings/ --key desa/nilai/chips/key.json \
    --ppl-rank ppl_rank.csv --out analysis/out/

# 3. Impact, using the numbers validate.py just wrote
python3 analysis/impact.py --results analysis/out/results.json \
    --source field_truth_puso --failure-rate 0.036 --out analysis/out/impact.md

# 4. Check the maths on known textbook answers + a synthetic end-to-end run
python3 analysis/validate.py --selftest
```

Input formats:
- `--checks`: the field-check CSV in `docs/DATA-CONTRACTS.md`. The script refuses values that are not allowed.
- `--raters`: a folder of CSVs `rater, chip_id, point_id, label, seconds, waktu_iso` (labels `gagal`, `bera`, `sehat`, `tidak_bisa`).
- `--key`: JSON that maps `chip_id` to `point_id`, either `{"c001": "P0011", ...}` or a list of `{chip_id, point_id}`.
- `--ppl-rank`: CSV `point_id,rank`, where rank 1 = "I would visit this field first". The PPL makes it **before** seeing our map.

Each run writes `results.json` (all numbers) and `report.md` (Bahasa Indonesia and English).
A run takes about 5 seconds.

## What each number means, in plain words

**Field truth.** The farmer's answer for gadu 2023: `puso` = failed, `tidak_tanam` = not planted
(fallow), `panen_normal` = healthy. `palawija` (a dry-season crop on purpose) is reported on its own.
`tidak_tahu` (doesn't know) is left out. If one field was checked twice we keep the most confident answer.

**A. Satellite vs field.**
- *Accuracy*: out of 100 fields, how many the satellite and the farmer agree on.
- *Precision*: when the satellite says "problem", how often it is right.
- *Recall*: of the fields that really had a problem, how many the satellite found.
- *Cohen's kappa*: agreement after removing the part you would get by luck. 0 = no better than guessing,
  0.4 = moderate, 0.6 = good, 1 = perfect. We need it because if 95% of fields are healthy, saying
  "healthy" for everything already gives 95% accuracy, but kappa 0.
- *3-class view*: failed / not planted / healthy. "Fallow called failed" counts how often the satellite
  mistook a planned fallow field for a failure (our biggest worry).
- *95% CI (bootstrap)*: we redraw the sample 2,000 times with replacement and recompute. The middle 95%
  of the results is the range we can honestly claim. Wide range = small sample.
- Split by `keyakinan` (farmer's confidence) and by `cara` (visited, group map, phone).

**B. Same-budget comparison (the headline).** A PPL can only visit some fields. For the top 10%, 20%
and 30%, we count how many failed fields each ordering catches:
- *Tail first*: fields furthest from the canal head first (today's belief).
- *TailGuard risk*: our model's out-of-fold risk.
- *Height above canal first* and *elevation first*: simple "high ground first" rules. They are here
  because they are strong (elevation alone has AUC 0.925); we must show where we are not better.
- *Random*: what you catch on average by luck (= the budget share).
- *PPL rank*: the PPL's blind ranking, if given.
- *TailGuard minus tail first*: extra failures caught. If its CI does not include 0, the gain is real.
All orderings are compared on exactly the same fields (fields missing any score are dropped and counted).
B3 repeats it with satellite labels on all 925 modelled fields.

**C. Water source.** Failure rate per `sumber_air` with a 95% Wilson interval, for all fields and for
high-ground fields (`hac` > 0 m above the nearest canal).
- *H2*: high ground near the head (`hac` > 0 and `pos` <= 0.33) vs tail (`pos` >= 0.67). Pass if the
  difference is above 0 and its bootstrap CI does not include 0. Fisher's exact p is also given.
  A satellite-label reference on all fields is printed next to it.
- *H3*: on high ground, fields without gravity irrigation (pompa, sumur, tadah hujan, campuran) vs
  `irigasi`. Pass if non-gravity fields fail more and Fisher's p < 0.05.

**Verdicts.** Each hypothesis gets a pre-registered verdict (thresholds in
`docs/field-kit/PRAREGISTRASI.md`): PASS, FAIL, or INCONCLUSIVE when the sample is below the
pre-registered minimum (H1: < 30 fields or < 10 problem fields; H2: < 15 per group; H3: < 10 per group).

**D. Raters (Plan B).** Fleiss' kappa = agreement of all raters together (same scale as Cohen's kappa).
Also each pair of raters, and each rater plus the majority vote against the satellite label.

**E. Small samples.** Any group with n < 30 is marked `(!)` and gets a warning. Don't put a number
with a warning on a slide without saying how small the sample is.

## Demo results (analysis/out/demo/)

**This is not field data.** `labelcheck/labels_checked.csv` is the team's own visual check of
59 Sentinel-2 chips, picked to include many failures. It only proves the pipeline runs.

- Satellite vs chip check (n = 55, 4 unsure left out): accuracy 0.67 (95% CI 0.55-0.80), precision 0.62,
  recall 0.67, kappa 0.34 (0.08-0.57). H1 (>= 75%) would FAIL on this check (n is big enough for a verdict).
  3-class: 6 of 24 "failed" chips were labelled `never_planted` by the satellite.
- Same budget, chip check: only 25 checked fields have every score (4 failures), so this is far too small.
- Same budget, satellite labels on 925 modelled fields (33 failures), top 20% = 185 fields:
  TailGuard 31 (94%, CI 81-100%), elevation first 28 (85%), height above canal first 24 (73%),
  random 6.6 (20%), **tail first 0**. TailGuard minus tail first: +31 (CI +21 to +41).
- H2 on satellite labels: high-ground head 8/27 failed vs tail 0/417 (Fisher p = 6e-11).
- Impact (`impact_satellite.md`), 87,000 ha scheme, 20% budget, 50% rescue success, 5.5 t/ha:
  about 2,900 ha extra failing fields found, 8,000 t gabah, Rp 52 miliar, 2.9 million m3 water and
  105,000 L diesel (282 t CO2) re-targeted. Cost per desa per season: about Rp 41 (data Rp 0).
  These are upper-end numbers built on assumptions; read section 4 of the impact report first.

## Honest limits
- Fields are sample points, not parcels, so results are in "fields", not hectares. `impact.py` converts
  with the area and failure rate you give it.
- B3 scores TailGuard against the same satellite labels it was trained on (out-of-fold, but still the
  same kind of label). Only field truth (B1/B2) is real evidence.
- `pos` exists only for fields along the mapped canal network; fields without it are dropped from B.
- Ties in a ranking are broken by field id, so a re-run always gives the same answer.
