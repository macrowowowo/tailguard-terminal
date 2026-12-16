# Nilai Chip: Plan B blinded rater check

Three people each label the same ~300 Sentinel-2 chips, without seeing our labels, as
**gagal** (planted, then failed), **bera** (not planted), **sehat** (healthy) or
**tidak bisa dinilai** (can't tell). We then report how well the raters agree with each other
(Cohen's / Fleiss' kappa) and with the automatic 2023 labels. This is the Indramayu
ground-truth check in WINNING-PLAN.md, Workstream 1, Plan B.

## 1. Make the chips (on the Mac, once)

Run inside the original project folder so the script can use `src/` (Planetary Computer client,
`prov.py`) exactly like `labelcheck_chips.py`:

```bash
cd ~/Desktop/claudeproject
# check the selection first (no download, nothing written)
.venv/bin/python ~/path/to/tailguard-terminal/tools/mac/make_rater_chips.py --dry-run
# then make the chips (about 15 Sentinel-2 dates are downloaded and cached once)
.venv/bin/python ~/path/to/tailguard-terminal/tools/mac/make_rater_chips.py \
    --n 300 --out ~/path/to/tailguard-terminal/desa/nilai/chips
```

What it does:
- Takes **all** failed and never_planted fields (81) plus healthy fields balanced across
  head / middle / tail and low / middle / high height above the canal, fixed seed `20261129`.
- Each chip is 3 panels of the same 400 m square, true colour: gadu 2022 peak (Aug–Oct 2022),
  July 2023, September–October 2023. For each field and window it picks, from the 5 clearest
  dates, the one with the least cloud and shadow over that field (SCL band). The −1000 DN
  offset of processing baseline ≥ 04.00 is applied, and all chips share one colour stretch.
- A yellow crosshair marks the field. No id, date, label or risk is drawn on the image.
- Writes `chips/C001.png …` (shuffled ids), `chips/index.json` (chip ids and panel dates only)
  and `chips/key.json` (chip → point). A log with our labels goes to the project's
  `data/rater_chips_selection.csv`, never into this folder.
- It refuses to overwrite existing chips unless you pass `--force`. Don't re-make chips once
  rating has started.

> **WARNING: raters must not open `chips/key.json`.** It says which field each chip is, so with
> `desa/data/fields.json` it gives away our label. Best practice: **don't commit or push
> `key.json` until all three raters have exported.** Keep it on the Mac, and add it to the repo
> only for the analysis.

Until the chips exist, the page opens in **demo mode** with the 60 old Label Check chips
(2 panels, IDs `D001…`). Use demo mode for practice only. Demo CSVs say `(demo)` in the rater
column and are not used in the analysis.

## 2. Run a 3-rater session

Raters: the two students and 1–2 classmates. The best rater is someone who did **not** build the
labels. If Akmal or Muba rate, say so in the paper.

1. Open `https://<site>/desa/nilai/` (or serve the repo locally with
   `python3 -m http.server` and open `http://localhost:8000/desa/nilai/`). It works offline once
   loaded, and on a phone, though a laptop screen is better for judging colour.
2. Each rater uses **their own device or browser profile**. Answers are saved in that browser
   (localStorage) and survive a reload. Typing the same name later continues the session.
3. Each rater types a name or initials and does the **training page** first (about 3 minutes).
4. Rate. Keys: `1` gagal · `2` bera · `3` sehat · `4` tidak bisa dinilai · `←`/Backspace
   previous · `→` next · `Z` undo. 300 chips take about 45–75 minutes. Breaks are fine, because
   the per-chip timer pauses when the tab is hidden.
5. **Ekspor / selesai → Unduh CSV**. If the download is blocked (for example in an in-app
   browser), use **Salin ke clipboard** or copy the text box, then send it by WhatsApp or email.
   Save each file as `analysis/raters/nilai_<name>.csv`.

### Rules for blinding (read them aloud before you start)
- Raters work **alone and at the same time**, and don't talk about chips until all three have
  exported.
- Nobody shows a rater our map, the risk list, `fields.json`, `key.json` or the Label Check
  results. The person who made the chips doesn't sit next to a rater.
- Each rater gets the chips in a **different random order** (seeded from their name), so they
  can't copy each other and order effects average out.
- Judge only the field at the crosshair. If unsure, choose "tidak bisa dinilai" rather than guess.
- Don't change answers after you export. If you must, write down why (decision log).
- Write in the decision log: who rated, when, which device, and anything unusual.

## 3. Output format (docs/DATA-CONTRACTS.md)

```
rater,chip_id,point_id,label,seconds,waktu_iso
Rina,C137,,sehat,8.4,2027-01-03T09:14:22.101Z
```
- `label` ∈ `gagal`, `bera`, `sehat`, `tidak_bisa`.
- `point_id` is **empty on purpose**. The page never loads `key.json`, so it cannot know the
  field. `analysis/validate.py` fills it in from `key.json`. (In demo mode it is filled from
  the old Label Check file names.)
- `seconds` is the total time the chip was on screen before the answer, and `waktu_iso` is when
  the answer was given (UTC). Rows are in answer order.

## 4. How analysis/validate.py uses it

1. Reads every `analysis/raters/*.csv` and drops demo rows (rater ending in `(demo)` or chip id
   starting with `D`). If a rater answered a chip more than once, it keeps the last answer.
2. Joins `chip_id → point_id` through `desa/nilai/chips/key.json`, then joins `out23` from
   `desa/data/fields.json` (failed / never_planted / healthy).
3. **Agreement between raters:** pairwise Cohen's kappa and Fleiss' kappa over the 3 classes,
   leaving out `tidak_bisa`, with bootstrap 95% CIs. It also reports the share of chips each
   rater marked `tidak_bisa`.
4. **Agreement with our labels:** a majority vote of the 3 raters (ties count as unresolved),
   then a 3×3 confusion matrix against `out23` (gagal↔failed, bera↔never_planted,
   sehat↔healthy). This gives precision and recall for "failed" with 95% CIs. Because failed
   and never_planted fields were all included but healthy fields were sampled, the per-class
   numbers are reported as they are, and the overall accuracy is reweighted by stratum.
5. **H1 (pre-registered):** satellite failure labels match the raters at least 75% of the time.
   It also reports the label error rate between failed and fallow ("planned fallow mistaken
   for failure"), which is the 3-class story if H1 fails.
6. Optionally checks for speed problems: answers under 2 s, and kappa by rater.
