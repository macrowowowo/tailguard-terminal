#!/usr/bin/env python3
"""
TailGuard Desa - validation script (validate.py)
=================================================

What this script answers, in plain words:

  (a) Do our SATELLITE labels for gadu (dry season) 2023 agree with what
      farmers / field checks say really happened?
  (b) SAME-BUDGET COMPARISON (our headline): if a PPL can only visit the
      top 10%, 20% or 30% of fields, how many real failures does each way
      of choosing fields catch?  "Tail first" (today's belief), TailGuard
      risk, "highest ground first", random, and the PPL's own ranking.
  (c) Water source: is failure more common for some water sources,
      especially on high ground (fields above the canal)?
  (d) Plan B raters: do three blinded people agree with each other
      (Fleiss' kappa) and with the satellite label?
  (e) Sample sizes everywhere, with a warning when n < 30.

Only Python standard library + numpy + pandas. No scipy / sklearn: every
statistic is written out below so a student can explain it line by line.

Usage
-----
  python3 analysis/validate.py --checks field_checks.csv --out analysis/out/
  python3 analysis/validate.py --checks field_checks.csv \
      --raters ratings_dir/ --key desa/nilai/chips/key.json \
      --ppl-rank ppl_rank.csv --out analysis/out/

  # Demo on data we already have (the team's own 60-chip visual check):
  python3 analysis/validate.py --demo-from-labelcheck --out analysis/out/demo/

  # Check the maths on made-up data where we know the right answer:
  python3 analysis/validate.py --selftest
"""

import argparse
import csv
import glob
import json
import math
import os
import sys
import tempfile

import numpy as np
import pandas as pd

# ----------------------------------------------------------------------------
# Settings
# ----------------------------------------------------------------------------

# Folder layout: this file lives in <repo>/analysis/, data in <repo>/desa/data/
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIELDS_JSON = os.path.join(REPO, "desa", "data", "fields.json")
LABELCHECK_CSV = os.path.join(REPO, "labelcheck", "labels_checked.csv")

N_BOOT = 2000          # number of bootstrap resamples for 95% intervals
SEED = 2027            # fixed random seed, so every run gives the same numbers
SMALL_N = 30           # below this sample size we print a warning
BUDGETS = [0.10, 0.20, 0.30]   # share of fields a PPL can visit

# Allowed values, copied from docs/DATA-CONTRACTS.md (field-check export).
ALLOWED = {
    "kondisi_sekarang": {"tanam", "belum_tanam", "bera", "palawija", "lainnya", ""},
    "gadu_2023": {"panen_normal", "puso", "tidak_tanam", "palawija", "tidak_tahu"},
    "sumber_air": {"irigasi", "pompa", "sumur", "tadah_hujan", "campuran", "tidak_tahu", ""},
    "keyakinan": {"tinggi", "sedang", "rendah"},
    # visual_check is NOT in the contract: it is only used by the demo mode,
    # which converts the team's own chip check into this format.
    "cara": {"dikunjungi", "peta_kelompok", "telepon", "visual_check"},
}
CHECK_COLUMNS = ["record_id", "point_id", "desa", "lat", "lon", "gps_lat", "gps_lon",
                 "gps_acc_m", "kondisi_sekarang", "gadu_2023", "sumber_air", "golongan",
                 "keyakinan", "cara", "catatan", "ada_foto", "waktu_iso", "pengamat"]

# Field truth (gadu_2023) -> 3 classes used everywhere in this script.
#   palawija   = farmer chose a dry-season crop: kept SEPARATE (not failure, not rice)
#   tidak_tahu = farmer does not know: EXCLUDED
TRUTH_3 = {"puso": "failed", "tidak_tanam": "not_planted", "panen_normal": "healthy"}
# Satellite out23 -> the same 3 classes.
SAT_3 = {"failed": "failed", "never_planted": "not_planted", "healthy": "healthy"}
CLASSES_3 = ["failed", "not_planted", "healthy"]

# Plan B rater labels -> the same 3 classes (tidak_bisa = "cannot tell", excluded).
RATER_3 = {"gagal": "failed", "bera": "not_planted", "sehat": "healthy"}


def status(passed, too_small):
    """Pre-registered verdict (docs/field-kit/PRAREGISTRASI.md, section 3)."""
    if too_small:
        return "TIDAK DAPAT DISIMPULKAN / INCONCLUSIVE (sampel terlalu kecil / sample too small)"
    return "LULUS / PASS" if passed else "GAGAL / FAIL"


def warn_small(n):
    """Return a warning string when a sample is too small to trust."""
    if n < SMALL_N:
        return f"PERINGATAN/WARNING: n={n} < {SMALL_N}, hasil sangat tidak pasti / very uncertain"
    return ""


# ----------------------------------------------------------------------------
# Basic statistics, written out by hand
# ----------------------------------------------------------------------------

def confusion(truth, pred, classes):
    """Confusion matrix as nested dict: m[truth_class][pred_class] = count."""
    m = {t: {p: 0 for p in classes} for t in classes}
    for t, p in zip(truth, pred):
        m[t][p] += 1
    return m


def cohen_kappa(truth, pred, classes):
    """Cohen's kappa: agreement corrected for the agreement expected by luck.

    p_o = observed agreement (share of rows where both say the same).
    p_e = agreement we would get by chance if both labelled at random with
          their own class frequencies = sum over classes of p_truth * p_pred.
    kappa = (p_o - p_e) / (1 - p_e).  1 = perfect, 0 = no better than chance.
    """
    n = len(truth)
    if n == 0:
        return float("nan")
    truth = list(truth)
    pred = list(pred)
    p_o = sum(1 for t, p in zip(truth, pred) if t == p) / n
    p_e = 0.0
    for c in classes:
        p_e += (truth.count(c) / n) * (pred.count(c) / n)
    if p_e >= 1.0:
        return float("nan")    # everyone used one class: kappa is undefined
    return (p_o - p_e) / (1 - p_e)


def binary_metrics(truth, pred):
    """truth/pred are lists of True (= problem field) / False (= healthy)."""
    tp = sum(1 for t, p in zip(truth, pred) if t and p)
    fp = sum(1 for t, p in zip(truth, pred) if (not t) and p)
    fn = sum(1 for t, p in zip(truth, pred) if t and not p)
    tn = sum(1 for t, p in zip(truth, pred) if (not t) and (not p))
    n = tp + fp + fn + tn

    def div(a, b):
        return a / b if b else float("nan")

    return {
        "n": n, "tp": tp, "fp": fp, "fn": fn, "tn": tn,
        "accuracy": div(tp + tn, n),
        # precision: of the fields the satellite called "problem", how many were?
        "precision": div(tp, tp + fp),
        # recall: of the real problem fields, how many did the satellite find?
        "recall": div(tp, tp + fn),
        "specificity": div(tn, tn + fp),
        "kappa": cohen_kappa(truth, pred, [True, False]),
    }


def bootstrap_ci(rows, stat_fn, n_boot=N_BOOT, seed=SEED):
    """95% percentile bootstrap interval.

    We draw n rows WITH replacement many times, recompute the statistic each
    time, and take the 2.5th and 97.5th percentile of those values.
    `rows` is a pandas DataFrame, `stat_fn` takes a DataFrame and returns a number.
    """
    if len(rows) == 0:
        return [float("nan"), float("nan")]
    rng = np.random.default_rng(seed)
    vals = []
    n = len(rows)
    for _ in range(n_boot):
        idx = rng.integers(0, n, n)
        v = stat_fn(rows.iloc[idx])
        if v is not None and not (isinstance(v, float) and math.isnan(v)):
            vals.append(v)
    if len(vals) < n_boot * 0.5:      # statistic undefined in most resamples
        return [float("nan"), float("nan")]
    return [float(np.percentile(vals, 2.5)), float(np.percentile(vals, 97.5))]


def wilson_ci(k, n, z=1.96):
    """95% Wilson interval for a proportion k/n (better than +-1.96*SE for small n)."""
    if n == 0:
        return [float("nan"), float("nan")]
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return [max(0.0, centre - half), min(1.0, centre + half)]


def fisher_exact_two_sided(a, b, c, d):
    """Fisher's exact test for a 2x2 table [[a, b], [c, d]].

    Keep the row and column totals fixed; list every table that could happen,
    with its hypergeometric probability. The p-value is the total probability
    of all tables that are as unlikely as (or less likely than) ours.
    """
    r1, r2, c1 = a + b, c + d, a + c
    n = r1 + r2

    def prob(x):   # probability that the top-left cell equals x
        return math.comb(r1, x) * math.comb(r2, c1 - x) / math.comb(n, c1)

    p_obs = prob(a)
    lo, hi = max(0, c1 - r2), min(r1, c1)
    return min(1.0, sum(prob(x) for x in range(lo, hi + 1) if prob(x) <= p_obs * (1 + 1e-9)))


def fleiss_kappa(table):
    """Fleiss' kappa for many raters.

    `table` is a list of rows, one row per item (chip), each row = how many
    raters put the item in each category. Every row must have the same total
    (same number of raters).
      P_i  = how much raters agree on item i
      P_bar = average of P_i
      p_j  = share of all ratings that went to category j
      P_e  = sum of p_j^2 = agreement expected by chance
      kappa = (P_bar - P_e) / (1 - P_e)
    """
    t = np.array(table, dtype=float)
    if t.size == 0:
        return float("nan")
    n_items = t.shape[0]
    n_raters = t[0].sum()
    if n_raters < 2:
        return float("nan")
    p_j = t.sum(axis=0) / (n_items * n_raters)
    P_i = (np.sum(t * t, axis=1) - n_raters) / (n_raters * (n_raters - 1))
    P_bar = P_i.mean()
    P_e = np.sum(p_j * p_j)
    if P_e >= 1:
        return float("nan")
    return float((P_bar - P_e) / (1 - P_e))


def r3(x):
    """Round for printing/JSON; keep NaN as None so JSON stays valid."""
    if x is None:
        return None
    if isinstance(x, (float, np.floating)):
        if math.isnan(x):
            return None
        return round(float(x), 3)
    return x


def fmt(x, pct=False):
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return "-"
    return f"{100 * x:.1f}%" if pct else f"{x:.3f}"


def fmt_ci(ci, pct=False):
    return f"[{fmt(ci[0], pct)}, {fmt(ci[1], pct)}]"


# ----------------------------------------------------------------------------
# Loading data
# ----------------------------------------------------------------------------

def load_fields(path=FIELDS_JSON):
    with open(path, encoding="utf-8") as f:
        return pd.DataFrame(json.load(f))


def load_checks(path):
    """Read the field-check CSV and check every value against the contract."""
    df = pd.read_csv(path, dtype=str, keep_default_na=False)
    missing = [c for c in ["point_id", "gadu_2023", "keyakinan", "cara"] if c not in df.columns]
    if missing:
        sys.exit(f"ERROR: checks file is missing columns {missing}")
    for col in CHECK_COLUMNS:          # optional columns may be absent: add them empty
        if col not in df.columns:
            df[col] = ""
    problems = []
    for col, ok in ALLOWED.items():
        bad = sorted(set(df[col]) - ok)
        if bad:
            problems.append(f"{col}: {bad}")
    if problems:
        sys.exit("ERROR: values not allowed by docs/DATA-CONTRACTS.md -> " + "; ".join(problems))
    return df


def demo_checks_from_labelcheck(labelcheck_csv, out_csv):
    """Convert labelcheck/labels_checked.csv (point_id, verdict) into the
    field-check format so the whole pipeline can be run today.

    verdict failed  -> gadu_2023 = puso,         keyakinan = sedang
    verdict healthy -> gadu_2023 = panen_normal, keyakinan = sedang
    verdict unsure  -> gadu_2023 = tidak_tahu,   keyakinan = rendah
    cara = visual_check (the team looked at Sentinel-2 chips; NOT a farmer).
    """
    src = pd.read_csv(labelcheck_csv, dtype=str)
    mapping = {"failed": ("puso", "sedang"), "healthy": ("panen_normal", "sedang"),
               "unsure": ("tidak_tahu", "rendah")}
    rows = []
    for i, r in enumerate(src.itertuples(index=False), start=1):
        gadu, conf = mapping[r.verdict]
        row = {c: "" for c in CHECK_COLUMNS}
        row.update({"record_id": f"DEMO-{i:03d}", "point_id": r.point_id,
                    "gadu_2023": gadu, "sumber_air": "", "keyakinan": conf,
                    "cara": "visual_check", "catatan": "demo dari labelcheck",
                    "pengamat": "tim"})
        rows.append(row)
    os.makedirs(os.path.dirname(out_csv) or ".", exist_ok=True)
    pd.DataFrame(rows, columns=CHECK_COLUMNS).to_csv(out_csv, index=False)
    return out_csv


def join_checks(checks, fields):
    """Attach the satellite record of each field to its check(s).

    BARU-n points (fields not in our sample) cannot be compared and are counted
    separately. If one field was checked twice we keep the record with the
    highest keyakinan (tinggi > sedang > rendah), then the latest one.
    """
    is_new = checks["point_id"].str.startswith("BARU-")
    unknown = checks[~is_new & ~checks["point_id"].isin(fields["id"])]
    c = checks[~is_new & checks["point_id"].isin(fields["id"])].copy()
    order = {"tinggi": 0, "sedang": 1, "rendah": 2}
    c["_conf_order"] = c["keyakinan"].map(order)
    c = c.sort_values(["point_id", "_conf_order", "waktu_iso"], ascending=[True, True, False])
    n_dupes = int(c.duplicated("point_id").sum())
    c = c.drop_duplicates("point_id").drop(columns="_conf_order")
    j = c.merge(fields, left_on="point_id", right_on="id", how="left")
    j["truth3"] = j["gadu_2023"].map(TRUTH_3)          # NaN for palawija / tidak_tahu
    j["sat3"] = j["out23"].map(SAT_3)                   # NaN when satellite had no label
    info = {"rows_in_file": int(len(checks)), "baru_points": int(is_new.sum()),
            "unknown_point_ids": sorted(unknown["point_id"].tolist()),
            "duplicate_checks_dropped": n_dupes, "fields_checked": int(len(j))}
    return j, info


# ----------------------------------------------------------------------------
# (a) Satellite label vs field truth
# ----------------------------------------------------------------------------

def agreement_block(df):
    """Binary + 3-class agreement for rows that have both truth3 and sat3."""
    d = df.dropna(subset=["truth3", "sat3"])
    out = {"n": int(len(d)), "warning": warn_small(len(d))}
    if len(d) == 0:
        return out
    # Binary: "problem" = failed OR not planted, vs healthy.
    t_bin = (d["truth3"] != "healthy").tolist()
    p_bin = (d["sat3"] != "healthy").tolist()
    b = binary_metrics(t_bin, p_bin)
    tb, pb = np.array(t_bin), np.array(p_bin)

    def stat(name):     # recompute one metric on a bootstrap resample of rows
        return lambda idx: binary_metrics(tb[idx].tolist(), pb[idx].tolist())[name]

    out["binary"] = {k: r3(v) for k, v in b.items()}
    out["binary_ci95"] = {k: [r3(x) for x in boot_ci_arrays(len(tb), stat(k))]
                          for k in ["accuracy", "precision", "recall", "kappa"]}
    # 3-class: failed / not planted / healthy.
    tr, sa = d["truth3"].to_numpy(), d["sat3"].to_numpy()
    cm = confusion(tr, sa, CLASSES_3)
    acc3 = float(np.mean(d["truth3"].values == d["sat3"].values))
    k3 = cohen_kappa(d["truth3"].tolist(), d["sat3"].tolist(), CLASSES_3)
    out["three_class"] = {
        "confusion_truth_rows_sat_cols": cm,
        "accuracy": r3(acc3), "kappa": r3(k3),
        "accuracy_ci95": [r3(x) for x in boot_ci_arrays(len(tr), lambda idx: float(np.mean(tr[idx] == sa[idx])))],
        "kappa_ci95": [r3(x) for x in boot_ci_arrays(
            len(tr), lambda idx: cohen_kappa(tr[idx].tolist(), sa[idx].tolist(), CLASSES_3))],
        # Label error rate in plain words: how often the satellite was wrong.
        "label_error_rate": r3(1 - acc3),
        # How often did the satellite call a planned fallow field "failed"?
        "fallow_called_failed": int(cm["not_planted"]["failed"]),
    }
    return out


def section_a(j):
    res = {"all": agreement_block(j)}
    res["by_keyakinan"] = {k: agreement_block(g) for k, g in j.groupby("keyakinan")}
    res["by_cara"] = {k: agreement_block(g) for k, g in j.groupby("cara")}
    # Palawija fields are a separate group: what did the satellite call them?
    pal = j[j["gadu_2023"] == "palawija"]
    res["palawija_sat_labels"] = {str(k): int(v) for k, v in
                                  pal["out23"].fillna("no_label").value_counts().items()}
    res["excluded"] = {
        "tidak_tahu": int((j["gadu_2023"] == "tidak_tahu").sum()),
        "palawija": int(len(pal)),
        "no_satellite_label": int(j["sat3"].isna().sum()),
    }
    # H1 (pre-registered): agreement >= 75% (binary). Secondary: kappa >= 0.40.
    a = res["all"]
    if a.get("n", 0) > 0:
        acc = a["binary"]["accuracy"]
        lo = a["binary_ci95"]["accuracy"][0]
        res["H1"] = {
            "threshold": 0.75, "accuracy": acc, "ci95_low": lo,
            "pass": bool(acc is not None and acc >= 0.75),
            "strong_pass": bool(lo is not None and lo >= 0.75),
            "kappa_ge_0_40": bool(a["binary"]["kappa"] is not None and a["binary"]["kappa"] >= 0.40),
        }
        n_problem = a["binary"]["tp"] + a["binary"]["fn"]
        res["H1"]["status"] = status(res["H1"]["pass"], a["n"] < 30 or n_problem < 10)
    return res


# ----------------------------------------------------------------------------
# (b) Same-budget comparison
# ----------------------------------------------------------------------------

# Each ranking: (name, column to sort by, True if HIGHER value = visit first)
def rankings(include_ppl):
    r = [("tail_first", "pos", True),          # today's belief: tail (pos=1) first
         ("tailguard_risk", "risk", True),     # our model
         ("height_above_canal_first", "hac", True),
         ("elevation_first", "elev", True)]
    if include_ppl:
        r.append(("ppl_rank", "ppl_rank", False))  # rank 1 = PPL visits first
    return r


def visit_order(df, col, high_first):
    """Return each field's place in the visiting queue (0 = visited first).

    Ties are broken by field id so the result never depends on luck.
    """
    s = df.sort_values([col, "point_id"], ascending=[not high_first, True])
    place = pd.Series(np.arange(len(s)), index=s.index)
    return place.reindex(df.index).to_numpy()


def caught(order, target, budget):
    """Visit the first ceil(budget * n) fields in `order`; count targets caught.

    `order` and `target` are numpy arrays (one value per field). This works on
    bootstrap resamples too, where the same field can appear twice.
    """
    k = int(math.ceil(budget * len(order)))
    first_k = np.argsort(order, kind="stable")[:k]
    return int(target[first_k].sum()), k


def boot_ci_arrays(n, stat_fn, n_boot=N_BOOT, seed=SEED):
    """Same idea as bootstrap_ci, but stat_fn gets an array of row numbers.
    Much faster than building a new DataFrame for every resample."""
    rng = np.random.default_rng(seed)
    vals = [stat_fn(rng.integers(0, n, n)) for _ in range(n_boot)]
    vals = [v for v in vals if not math.isnan(v)]
    if len(vals) < n_boot * 0.5:
        return [float("nan"), float("nan")]
    return [float(np.percentile(vals, 2.5)), float(np.percentile(vals, 97.5))]


def same_budget(df, target_col, include_ppl, label):
    """Compare all rankings on the SAME set of fields (all scores present)."""
    rk = rankings(include_ppl)
    cols = [c for _, c, _ in rk]
    d = df.dropna(subset=cols + [target_col]).copy()
    target = d[target_col].astype(bool).to_numpy().astype(int)
    n, f = len(d), int(target.sum())
    out = {"label_source": label, "n_fields": n, "n_failures": f,
           "dropped_missing_score": int(len(df) - len(d)), "warning": warn_small(n),
           "budgets": {}}
    if n == 0 or f == 0:
        out["note"] = "tidak ada kegagalan / no failures in this set"
        return out
    orders = {name: visit_order(d, col, hi) for name, col, hi in rk}

    def share(idx, order, b):
        """Share of failures caught inside one bootstrap resample."""
        t = target[idx]
        return caught(order[idx], t, b)[0] / t.sum() if t.sum() else float("nan")

    for b in BUDGETS:
        row = {}
        for name, _, _ in rk:
            c, k = caught(orders[name], target, b)
            ci = boot_ci_arrays(n, lambda idx, o=orders[name]: share(idx, o, b))
            row[name] = {"caught": c, "share_of_failures": r3(c / f),
                         "share_ci95": [r3(x) for x in ci]}
        # Random visiting: on average you catch budget * failures.
        k = int(math.ceil(b * n))
        row["random_expected"] = {"caught": r3(k * f / n), "share_of_failures": r3(k / n)}
        # Headline difference: TailGuard minus tail-first, with a bootstrap CI.
        o_tg, o_tail = orders["tailguard_risk"], orders["tail_first"]
        diff = boot_ci_arrays(n, lambda idx: caught(o_tg[idx], target[idx], b)[0]
                              - caught(o_tail[idx], target[idx], b)[0])
        row["tailguard_minus_tail_first"] = {
            "caught": row["tailguard_risk"]["caught"] - row["tail_first"]["caught"],
            "ci95": [r3(x) for x in diff]}
        out["budgets"][f"{int(b * 100)}"] = {"fields_visited": k, **row}
    return out


def section_b(j, fields, ppl):
    res = {}
    jj = j.copy()
    if ppl is not None:
        jj = jj.merge(ppl, on="point_id", how="left")
    jj["is_puso"] = jj["truth3"].map({"failed": True, "not_planted": False, "healthy": False})
    jj["is_no_harvest"] = jj["truth3"].map({"failed": True, "not_planted": True, "healthy": False})
    res["field_truth_puso"] = same_budget(jj, "is_puso", ppl is not None, "field: puso")
    res["field_truth_puso_or_not_planted"] = same_budget(
        jj, "is_no_harvest", ppl is not None, "field: puso + tidak_tanam")
    # Same comparison with SATELLITE labels on all modelled fields (risk present).
    m = fields[fields["risk"].notna() & fields["out23"].notna()].copy()
    m = m.rename(columns={"id": "point_id"})
    m["is_failed_sat"] = m["out23"] == "failed"
    res["satellite_all_modelled"] = same_budget(m, "is_failed_sat", False,
                                                "satellite out23 (all modelled fields)")
    return res


# ----------------------------------------------------------------------------
# (c) Water source, H2 and H3
# ----------------------------------------------------------------------------

def rate_table(df, group_col):
    rows = {}
    for k, g in df.groupby(group_col):
        n, f = len(g), int(g["is_puso"].sum())
        rows[str(k)] = {"n": n, "failed": f, "rate": r3(f / n),
                        "ci95": [r3(x) for x in wilson_ci(f, n)], "warning": warn_small(n)}
    return rows


def h2_test(d):
    """H2: high ground near the head (hac > 0 and pos <= 0.33) failed more
    often than tail fields (pos >= 0.67)? `d` needs columns is_puso, hac, pos."""
    head_hi = d[(d["hac"] > 0) & (d["pos"] <= 0.33)]
    tail = d[d["pos"] >= 0.67]
    a, n1 = int(head_hi["is_puso"].sum()), len(head_hi)
    c, n2 = int(tail["is_puso"].sum()), len(tail)
    h2 = {"high_ground_head": {"n": n1, "failed": a, "rate": r3(a / n1) if n1 else None},
          "tail": {"n": n2, "failed": c, "rate": r3(c / n2) if n2 else None},
          "warning": warn_small(min(n1, n2))}
    if n1 and n2:
        # Bootstrap the difference in failure rates (head group minus tail group).
        x = np.concatenate([head_hi["is_puso"].to_numpy(bool), tail["is_puso"].to_numpy(bool)])
        g = np.array([1] * n1 + [0] * n2)

        def diff(idx):
            xs, gs = x[idx], g[idx]
            if gs.sum() == 0 or gs.sum() == len(gs):
                return float("nan")
            return xs[gs == 1].mean() - xs[gs == 0].mean()

        h2["difference"] = r3(a / n1 - c / n2)
        h2["difference_ci95"] = [r3(v) for v in boot_ci_arrays(len(x), diff)]
        h2["fisher_p"] = float(f"{fisher_exact_two_sided(a, n1 - a, c, n2 - c):.3g}")
        lo = h2["difference_ci95"][0]
        h2["pass"] = bool(h2["difference"] > 0 and lo is not None and lo > 0)
        h2["strong_pass"] = bool(h2["pass"] and h2["fisher_p"] < 0.01)
    h2["status"] = status(h2.get("pass", False), min(n1, n2) < 15)
    return h2


def section_c(j, fields):
    d = j.dropna(subset=["truth3"]).copy()
    d["is_puso"] = d["truth3"] == "failed"
    d["sumber_air"] = d["sumber_air"].replace("", "tidak_diisi")
    res = {"n": int(len(d)), "warning": warn_small(len(d)),
           "by_sumber_air_all": rate_table(d, "sumber_air"),
           "by_sumber_air_high_ground_hac_gt_0": rate_table(d[d["hac"] > 0], "sumber_air")}

    # H2 with field truth, and (for reference) with satellite labels on all fields.
    res["H2"] = h2_test(d)
    sat = fields[fields["out23"].notna()].copy()
    sat["is_puso"] = sat["out23"] == "failed"
    res["H2_satellite_reference"] = h2_test(sat)

    # H3: among high-ground fields, do fields WITHOUT gravity irrigation fail more?
    hg = d[(d["hac"] > 0) & ~d["sumber_air"].isin(["tidak_tahu", "tidak_diisi"])]
    grav = hg[hg["sumber_air"] == "irigasi"]
    other = hg[hg["sumber_air"] != "irigasi"]
    a, n1 = int(other["is_puso"].sum()), len(other)
    c, n2 = int(grav["is_puso"].sum()), len(grav)
    h3 = {"non_gravity": {"n": n1, "failed": a, "rate": r3(a / n1) if n1 else None},
          "gravity_irigasi": {"n": n2, "failed": c, "rate": r3(c / n2) if n2 else None},
          "warning": warn_small(min(n1, n2))}
    if n1 and n2:
        h3["difference"] = r3(a / n1 - c / n2)
        h3["fisher_p"] = float(f"{fisher_exact_two_sided(a, n1 - a, c, n2 - c):.3g}")
        h3["pass"] = bool(h3["difference"] > 0 and h3["fisher_p"] < 0.05)
    else:
        h3["note"] = "belum ada data sumber air / no water-source data yet"
    h3["status"] = status(h3.get("pass", False), min(n1, n2) < 10)
    res["H3"] = h3
    return res


# ----------------------------------------------------------------------------
# (d) Plan B raters
# ----------------------------------------------------------------------------

def load_key(path):
    """key.json maps anonymous chip_id -> point_id. Accept a dict or a list."""
    with open(path, encoding="utf-8") as f:
        k = json.load(f)
    if isinstance(k, dict) and "chips" in k:
        k = k["chips"]
    if isinstance(k, list):
        return {str(x["chip_id"]): str(x["point_id"]) for x in k}
    return {str(a): str(b) for a, b in k.items()}


def section_d(rater_dir, key_path, fields):
    files = sorted(glob.glob(os.path.join(rater_dir, "*.csv")))
    if not files:
        return {"note": f"no rater CSVs in {rater_dir}"}
    r = pd.concat([pd.read_csv(f, dtype=str, keep_default_na=False) for f in files])
    key = load_key(key_path)
    r["point_id"] = r["chip_id"].map(key)       # un-blind using the key
    r["lab3"] = r["label"].map(RATER_3)         # tidak_bisa -> NaN
    raters = sorted(r["rater"].unique())
    res = {"raters": raters, "n_ratings": int(len(r)),
           "tidak_bisa": int((r["label"] == "tidak_bisa").sum()),
           "chips_not_in_key": int(r["point_id"].isna().sum())}

    # Wide table: one row per chip, one column per rater.
    wide = r.pivot_table(index="chip_id", columns="rater", values="lab3", aggfunc="first")
    full = wide.dropna()                         # chips every rater could label
    table = [[int((row == c).sum()) for c in CLASSES_3] for _, row in full.iterrows()]
    res["fleiss"] = {"n_chips_all_raters": int(len(full)), "kappa_3class": r3(fleiss_kappa(table)),
                     "warning": warn_small(len(full))}
    if len(full):
        tab = np.array(table)
        res["fleiss"]["kappa_ci95"] = [r3(x) for x in boot_ci_arrays(
            len(tab), lambda idx: fleiss_kappa(tab[idx]))]

    # Each pair of raters (Cohen's kappa).
    pairs = {}
    for i in range(len(raters)):
        for k in range(i + 1, len(raters)):
            a, b = raters[i], raters[k]
            x = wide[[a, b]].dropna()
            pairs[f"{a}~{b}"] = {"n": int(len(x)),
                                 "kappa": r3(cohen_kappa(x[a].tolist(), x[b].tolist(), CLASSES_3))}
    res["pairwise_cohen"] = pairs

    # Each rater (and the majority vote) vs the satellite label.
    sat = fields.set_index("id")["out23"].map(SAT_3)
    chip_point = r.drop_duplicates("chip_id").set_index("chip_id")["point_id"]
    vs = {}
    for name in raters + ["majority"]:
        if name == "majority":
            # Majority = the class most raters chose (ties -> no majority).
            def maj(row):
                v = row.dropna().value_counts()
                return v.index[0] if len(v) and (len(v) == 1 or v.iloc[0] > v.iloc[1]) else np.nan
            lab = wide.apply(maj, axis=1)
        else:
            lab = wide[name]
        d = pd.DataFrame({"truth3": lab, "sat3": chip_point.reindex(lab.index).map(sat)}).dropna()
        blk = agreement_block(d)
        vs[name] = {"n": blk["n"], "warning": blk["warning"],
                    "binary_accuracy": blk.get("binary", {}).get("accuracy"),
                    "binary_kappa": blk.get("binary", {}).get("kappa"),
                    "three_class_accuracy": blk.get("three_class", {}).get("accuracy"),
                    "three_class_kappa": blk.get("three_class", {}).get("kappa")}
    res["rater_vs_satellite"] = vs
    return res


# ----------------------------------------------------------------------------
# Markdown report (Bahasa Indonesia first, English after)
# ----------------------------------------------------------------------------

NAMES = {"tail_first": "Ekor dulu / Tail first",
         "tailguard_risk": "Risiko TailGuard / TailGuard risk",
         "height_above_canal_first": "Tinggi di atas saluran dulu / Height above canal first",
         "elevation_first": "Elevasi dulu / Elevation first",
         "ppl_rank": "Ranking PPL (buta) / PPL blind rank",
         "random_expected": "Acak (harapan) / Random (expected)"}


def md_agreement(a, title):
    lines = [f"**{title}** - n = {a['n']}" + (f"  \n> {a['warning']}" if a.get("warning") else "")]
    if a["n"] == 0:
        return "\n".join(lines) + "\n"
    b, ci = a["binary"], a["binary_ci95"]
    lines += ["",
              "| | Lapangan: masalah / Field: problem | Lapangan: sehat / Field: healthy |",
              "|---|---|---|",
              f"| Satelit: masalah / Satellite: problem | {b['tp']} (TP) | {b['fp']} (FP) |",
              f"| Satelit: sehat / Satellite: healthy | {b['fn']} (FN) | {b['tn']} (TN) |",
              "",
              "| Ukuran / Metric | Nilai / Value | 95% CI |", "|---|---|---|"]
    for k in ["accuracy", "precision", "recall", "kappa"]:
        lines.append(f"| {k} | {fmt(b[k])} | {fmt_ci(ci[k])} |")
    t = a["three_class"]
    cm = t["confusion_truth_rows_sat_cols"]
    lines += ["", "3 kelas / 3 classes (baris = lapangan, kolom = satelit / rows = field, columns = satellite):", "",
              "| | " + " | ".join(CLASSES_3) + " |", "|---" * 4 + "|"]
    for tr in CLASSES_3:
        lines.append(f"| {tr} | " + " | ".join(str(cm[tr][p]) for p in CLASSES_3) + " |")
    lines += ["", f"Akurasi 3 kelas / 3-class accuracy: {fmt(t['accuracy'])} {fmt_ci(t['accuracy_ci95'])}; "
              f"kappa {fmt(t['kappa'])} {fmt_ci(t['kappa_ci95'])}; "
              f"tingkat salah label / label error rate {fmt(t['label_error_rate'], True)}; "
              f"bera disebut gagal / fallow called failed: {t['fallow_called_failed']}", ""]
    return "\n".join(lines)


def md_same_budget(sb):
    lines = [f"Sumber label / label source: **{sb['label_source']}** - n = {sb['n_fields']} sawah/fields, "
             f"{sb['n_failures']} gagal/failures (dibuang karena skor kosong / dropped for missing score: "
             f"{sb['dropped_missing_score']})"]
    if sb.get("warning"):
        lines.append(f"\n> {sb['warning']}")
    if not sb["budgets"]:
        return "\n".join(lines + ["", sb.get("note", ""), ""])
    keys = [k for k in NAMES if k in next(iter(sb["budgets"].values()))]
    lines += ["", "| Cara memilih / Ranking | " + " | ".join(
        f"Top {b}% ({v['fields_visited']} sawah)" for b, v in sb["budgets"].items()) + " |",
              "|---" * (1 + len(sb["budgets"])) + "|"]
    for k in keys:
        cells = []
        for v in sb["budgets"].values():
            x = v[k]
            if k == "random_expected":
                cells.append(f"{x['caught']} ({fmt(x['share_of_failures'], True)})")
            else:
                cells.append(f"{x['caught']} ({fmt(x['share_of_failures'], True)}, CI {fmt_ci(x['share_ci95'], True)})")
        lines.append(f"| {NAMES[k]} | " + " | ".join(cells) + " |")
    cells = [f"{v['tailguard_minus_tail_first']['caught']:+d} [{v['tailguard_minus_tail_first']['ci95'][0]:+.0f}, "
             f"{v['tailguard_minus_tail_first']['ci95'][1]:+.0f}]"
             for v in sb["budgets"].values()]
    lines.append("| **TailGuard - ekor dulu / minus tail first** | " + " | ".join(cells) + " |")
    return "\n".join(lines) + "\n"


def md_rates(rt):
    if not rt:
        return "_(tidak ada data / no data)_\n"
    lines = ["| sumber_air | n | gagal / failed | rate | 95% CI (Wilson) |", "|---|---|---|---|---|"]
    for k, v in rt.items():
        lines.append(f"| {k} | {v['n']}{' (!)' if v['warning'] else ''} | {v['failed']} | "
                     f"{fmt(v['rate'], True)} | {fmt_ci(v['ci95'], True)} |")
    return "\n".join(lines) + "\n"


def write_report(res, path):
    L = []
    L.append("# Laporan validasi TailGuard / TailGuard validation report\n")
    L.append(f"File cek / checks file: `{res['inputs']['checks']}`  ")
    L.append(f"Dibuat oleh / made by `analysis/validate.py`; bootstrap {N_BOOT}x, seed {SEED}. "
             f"(!) = n < {SMALL_N}.\n")
    if res.get("demo_note"):
        L.append(f"> **DEMO.** {res['demo_note']}\n")
    ji = res["join"]
    L.append("## 0. Data masuk / Input\n")
    L.append(f"- Baris di file / rows in file: {ji['rows_in_file']}; sawah dicek / fields checked: "
             f"{ji['fields_checked']}; titik BARU / new points: {ji['baru_points']}; "
             f"ID tidak dikenal / unknown ids: {len(ji['unknown_point_ids'])}; "
             f"cek ganda dibuang / duplicate checks dropped: {ji['duplicate_checks_dropped']}")
    ex = res["a"]["excluded"]
    L.append(f"- Dikeluarkan / excluded: tidak_tahu {ex['tidak_tahu']}, palawija {ex['palawija']} "
             f"(dilaporkan terpisah / reported separately), tanpa label satelit / no satellite label "
             f"{ex['no_satellite_label']}\n")

    L.append("## A. Label satelit vs kebenaran lapangan / Satellite label vs field truth\n")
    L.append("**ID:** \"Masalah\" = puso atau tidak tanam (lapangan) dan failed atau never_planted (satelit). "
             "Akurasi = seberapa sering keduanya sama. Presisi = dari sawah yang disebut bermasalah oleh "
             "satelit, berapa yang benar. Recall = dari sawah yang benar-benar bermasalah, berapa yang "
             "ditemukan satelit. Kappa = kesepakatan setelah dikurangi kebetulan (0 = seperti menebak, 1 = sempurna).\n")
    L.append("**EN:** \"Problem\" = puso or not planted (field) and failed or never_planted (satellite). "
             "Accuracy = how often they agree. Precision = of fields the satellite flagged, how many were "
             "real problems. Recall = of real problem fields, how many the satellite found. Kappa = "
             "agreement beyond chance (0 = guessing, 1 = perfect).\n")
    L.append(md_agreement(res["a"]["all"], "Semua / All"))
    for grp in ["by_keyakinan", "by_cara"]:
        L.append(f"### Per {grp.replace('by_', '')}\n")
        L.append("| grup / group | n | akurasi / accuracy | kappa | recall | precision |\n|---|---|---|---|---|---|")
        for k, a in res["a"][grp].items():
            b = a.get("binary", {})
            L.append(f"| {k} | {a['n']}{' (!)' if a['warning'] else ''} | {fmt(b.get('accuracy'))} | "
                     f"{fmt(b.get('kappa'))} | {fmt(b.get('recall'))} | {fmt(b.get('precision'))} |")
        L.append("")
    if res["a"]["palawija_sat_labels"]:
        L.append(f"Palawija (terpisah / separate), label satelit / satellite labels: {res['a']['palawija_sat_labels']}\n")
    if "H1" in res["a"]:
        h = res["a"]["H1"]
        L.append(f"**H1 (>= 75%):** akurasi / accuracy {fmt(h['accuracy'], True)}, batas bawah CI / CI low "
                 f"{fmt(h['ci95_low'], True)} -> {h['status']}"
                 f"{' (kuat / strong)' if h['strong_pass'] else ''}; kappa >= 0.40: "
                 f"{'ya / yes' if h['kappa_ge_0_40'] else 'tidak / no'}\n")

    L.append("## B. Perbandingan anggaran sama (hasil utama) / Same-budget comparison (headline)\n")
    L.append("**ID:** Jika PPL hanya bisa mengunjungi 10%, 20% atau 30% sawah, berapa sawah gagal yang "
             "tertangkap oleh tiap cara memilih? Angka = jumlah gagal yang tertangkap (persentase dari semua "
             "gagal, 95% CI bootstrap). Baris terakhir = selisih TailGuard dikurangi \"ekor dulu\"; jika CI "
             "tidak memuat 0, selisihnya nyata.\n")
    L.append("**EN:** If a PPL can only visit 10%, 20% or 30% of fields, how many failed fields does each way "
             "of choosing catch? Cell = failures caught (share of all failures, 95% bootstrap CI). Last row = "
             "TailGuard minus tail-first; if its CI excludes 0 the difference is real.\n")
    for k, title in [("field_truth_puso", "B1. Kebenaran lapangan: puso / Field truth: puso"),
                     ("field_truth_puso_or_not_planted", "B2. Lapangan: puso + tidak tanam / Field: puso + not planted"),
                     ("satellite_all_modelled", "B3. Label satelit, semua sawah termodel / Satellite labels, all modelled fields")]:
        L.append(f"### {title}\n")
        L.append(md_same_budget(res["b"][k]))
    L.append("Catatan / note: B3 memakai label satelit, jadi bukan bukti lapangan; risiko TailGuard adalah "
             "prediksi out-of-fold (tidak melihat sawah itu saat dilatih). / B3 uses satellite labels, so it is "
             "not field evidence; TailGuard risk is out-of-fold (the model never saw that field in training).\n")

    c = res["c"]
    L.append("## C. Sumber air, H2 dan H3 / Water source, H2 and H3\n")
    L.append(f"n = {c['n']}" + (f"  \n> {c['warning']}" if c["warning"] else "") + "\n")
    L.append("Tingkat puso per sumber air (semua) / Failure rate by water source (all):\n")
    L.append(md_rates(c["by_sumber_air_all"]))
    L.append("Hanya tanah tinggi (hac > 0) / High ground only (hac > 0):\n")
    L.append(md_rates(c["by_sumber_air_high_ground_hac_gt_0"]))
    for key, lbl in [("H2", "lapangan / field truth"),
                     ("H2_satellite_reference", "referensi label satelit, semua sawah / satellite-label reference, all fields")]:
        h2 = c[key]
        L.append(f"**H2 ({lbl}):** tanah tinggi dekat hulu (hac>0, pos<=0.33) / high ground near head: "
                 f"{h2['high_ground_head']['failed']}/{h2['high_ground_head']['n']}; ekor / tail (pos>=0.67): "
                 f"{h2['tail']['failed']}/{h2['tail']['n']}" +
                 (f"; selisih / difference {fmt(h2['difference'], True)} CI {fmt_ci(h2['difference_ci95'], True)}, "
                  f"Fisher p = {h2['fisher_p']}" if "difference" in h2 else "") + f" -> {h2['status']}" +
                 (f"  \n> {h2['warning']}" if h2["warning"] else "") + "\n")
    h3 = c["H3"]
    L.append(f"**H3:** tanah tinggi tanpa irigasi gravitasi / high ground without gravity irrigation: "
             f"{h3['non_gravity']['failed']}/{h3['non_gravity']['n']}; dengan irigasi / with irigasi: "
             f"{h3['gravity_irigasi']['failed']}/{h3['gravity_irigasi']['n']}" +
             (f"; Fisher p = {h3['fisher_p']}" if "fisher_p" in h3 else f" - {h3.get('note', '')}")
             + f" -> {h3['status']}\n")

    L.append("## D. Penilai Plan B / Plan B raters\n")
    d = res.get("d")
    if not d or "fleiss" not in d:
        L.append((d or {}).get("note", "Tidak dijalankan (tanpa --raters) / not run (no --raters).") + "\n")
    else:
        f = d["fleiss"]
        L.append(f"Penilai / raters: {', '.join(d['raters'])}; penilaian / ratings: {d['n_ratings']}; "
                 f"tidak_bisa: {d['tidak_bisa']}\n")
        L.append(f"**Fleiss' kappa (3 kelas / classes):** {fmt(f['kappa_3class'])} "
                 f"{fmt_ci(f.get('kappa_ci95', [None, None]))} on {f['n_chips_all_raters']} chips"
                 + (f"  \n> {f['warning']}" if f["warning"] else "") + "\n")
        L.append("| pasangan / pair | n | Cohen kappa |\n|---|---|---|")
        for k, v in d["pairwise_cohen"].items():
            L.append(f"| {k} | {v['n']} | {fmt(v['kappa'])} |")
        L.append("\n| penilai vs satelit / rater vs satellite | n | akurasi 2 kelas | kappa 2 kelas | akurasi 3 kelas | kappa 3 kelas |\n|---|---|---|---|---|---|")
        for k, v in d["rater_vs_satellite"].items():
            L.append(f"| {k} | {v['n']} | {fmt(v['binary_accuracy'])} | {fmt(v['binary_kappa'])} | "
                     f"{fmt(v['three_class_accuracy'])} | {fmt(v['three_class_kappa'])} |")
        L.append("")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(L) + "\n")


# ----------------------------------------------------------------------------
# Main
# ----------------------------------------------------------------------------

def run(checks_path, out_dir, raters=None, key=None, ppl_path=None, demo_note=None, fields=None):
    fields = load_fields() if fields is None else fields
    checks = load_checks(checks_path)
    j, info = join_checks(checks, fields)
    ppl = None
    if ppl_path:
        ppl = pd.read_csv(ppl_path, dtype={"point_id": str})
        ppl = ppl.rename(columns={"rank": "ppl_rank"})[["point_id", "ppl_rank"]]
    res = {"inputs": {"checks": os.path.relpath(checks_path, REPO) if checks_path.startswith(REPO) else checks_path,
                      "raters": raters, "key": key, "ppl_rank": ppl_path},
           "settings": {"n_boot": N_BOOT, "seed": SEED, "small_n": SMALL_N, "budgets": BUDGETS},
           "join": info,
           "a": section_a(j), "b": section_b(j, fields, ppl), "c": section_c(j, fields)}
    if demo_note:
        res["demo_note"] = demo_note
    if raters:
        if not key:
            sys.exit("ERROR: --raters needs --key")
        res["d"] = section_d(raters, key, fields)
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "results.json"), "w", encoding="utf-8") as fh:
        json.dump(res, fh, indent=1, ensure_ascii=False)
    write_report(res, os.path.join(out_dir, "report.md"))
    print_summary(res, out_dir)
    return res


def print_summary(res, out_dir):
    a = res["a"]["all"]
    print(f"Fields checked: {res['join']['fields_checked']}; compared with satellite: n={a['n']} {a['warning']}")
    if a["n"]:
        b, ci = a["binary"], a["binary_ci95"]
        print(f"  accuracy {fmt(b['accuracy'])} {fmt_ci(ci['accuracy'])}  precision {fmt(b['precision'])}"
              f"  recall {fmt(b['recall'])}  kappa {fmt(b['kappa'])} {fmt_ci(ci['kappa'])}")
    for k, sb in res["b"].items():
        if "20" in sb["budgets"]:
            v = sb["budgets"]["20"]
            print(f"  [{k}] top 20% ({v['fields_visited']} of {sb['n_fields']}, {sb['n_failures']} failures): "
                  f"TailGuard {v['tailguard_risk']['caught']}, tail-first {v['tail_first']['caught']}, "
                  f"hac-first {v['height_above_canal_first']['caught']}, random {v['random_expected']['caught']}"
                  f"  {sb['warning']}")
    if res.get("d") and "fleiss" in res["d"]:
        print(f"  Fleiss kappa {res['d']['fleiss']['kappa_3class']}")
    print(f"Wrote {os.path.join(out_dir, 'results.json')} and report.md")


def selftest():
    """Check the hand-written statistics against known answers."""
    # Fleiss' kappa: the worked example on Wikipedia (10 items, 14 raters) = 0.210
    wiki = [[0, 0, 0, 0, 14], [0, 2, 6, 4, 2], [0, 0, 3, 5, 6], [0, 3, 9, 2, 0], [2, 2, 8, 1, 1],
            [7, 7, 0, 0, 0], [3, 2, 6, 3, 0], [2, 5, 3, 2, 2], [6, 5, 2, 1, 0], [0, 2, 2, 3, 7]]
    fk = fleiss_kappa(wiki)
    assert abs(fk - 0.210) < 0.001, fk
    # Cohen's kappa: 50 items, 20 yes-yes, 15 no-no, 5 yes-no, 10 no-yes -> 0.4
    t = [1] * 20 + [1] * 5 + [0] * 10 + [0] * 15
    p = [1] * 20 + [0] * 5 + [1] * 10 + [0] * 15
    ck = cohen_kappa(t, p, [0, 1])
    assert abs(ck - 0.4) < 1e-9, ck
    # Fisher exact: lady tasting tea [[3,1],[1,3]] two-sided p = 0.486
    fp = fisher_exact_two_sided(3, 1, 1, 3)
    assert abs(fp - 0.4857) < 0.001, fp
    print(f"maths OK: Fleiss {fk:.3f} (expect 0.210), Cohen {ck:.3f} (0.400), Fisher {fp:.3f} (0.486)")

    # Whole pipeline on synthetic data, including raters and a PPL rank.
    fields = load_fields()
    rng = np.random.default_rng(1)
    m = fields[fields["risk"].notna()].sample(120, random_state=1)
    tmp = tempfile.mkdtemp()
    rows = []
    for i, r in enumerate(m.itertuples(), 1):
        truth = {"failed": "puso", "healthy": "panen_normal", "never_planted": "tidak_tanam"}[r.out23]
        if rng.random() < 0.1:                      # 10% disagreement on purpose
            truth = "panen_normal" if truth != "panen_normal" else "puso"
        rows.append({"record_id": i, "point_id": r.id, "gadu_2023": truth,
                     "sumber_air": rng.choice(["irigasi", "pompa", "tadah_hujan"]),
                     "keyakinan": rng.choice(["tinggi", "sedang"]), "cara": "peta_kelompok"})
    pd.DataFrame(rows).to_csv(os.path.join(tmp, "checks.csv"), index=False)
    pd.DataFrame({"point_id": m["id"], "rank": rng.permutation(len(m)) + 1}).to_csv(
        os.path.join(tmp, "ppl.csv"), index=False)
    os.makedirs(os.path.join(tmp, "raters"))
    key = {f"c{i:03d}": pid for i, pid in enumerate(m["id"])}
    inv = {"failed": "gagal", "healthy": "sehat", "never_planted": "bera"}
    for rater in ["A", "B", "C"]:
        rr = []
        for chip, pid in key.items():
            lab = inv[fields.set_index("id").loc[pid, "out23"]]
            if rng.random() < 0.15:
                lab = rng.choice(["gagal", "sehat", "bera", "tidak_bisa"])
            rr.append({"rater": rater, "chip_id": chip, "point_id": "", "label": lab,
                       "seconds": 10, "waktu_iso": ""})
        pd.DataFrame(rr).to_csv(os.path.join(tmp, "raters", f"{rater}.csv"), index=False)
    with open(os.path.join(tmp, "key.json"), "w") as fh:
        json.dump(key, fh)
    run(os.path.join(tmp, "checks.csv"), os.path.join(tmp, "out"), os.path.join(tmp, "raters"),
        os.path.join(tmp, "key.json"), os.path.join(tmp, "ppl.csv"),
        demo_note="SELFTEST: synthetic data", fields=fields)
    print(f"selftest pipeline OK (output in {tmp}/out)")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--checks", help="field-check CSV (docs/DATA-CONTRACTS.md)")
    ap.add_argument("--raters", help="folder with Plan B rater CSVs")
    ap.add_argument("--key", help="desa/nilai/chips/key.json (chip_id -> point_id)")
    ap.add_argument("--ppl-rank", help="CSV with point_id,rank from the PPL blind test")
    ap.add_argument("--out", default=os.path.join(REPO, "analysis", "out"))
    ap.add_argument("--demo-from-labelcheck", action="store_true",
                    help="convert labelcheck/labels_checked.csv into checks format and run")
    ap.add_argument("--selftest", action="store_true", help="check the maths on known answers")
    a = ap.parse_args()

    if a.selftest:
        selftest()
        return
    if a.demo_from_labelcheck:
        checks = demo_checks_from_labelcheck(LABELCHECK_CSV, os.path.join(a.out, "demo_checks.csv"))
        note = ("Ini BUKAN data lapangan: 'kebenaran' di sini adalah cek visual tim atas 60 chip Sentinel-2 "
                "(labelcheck), yang dipilih sengaja banyak gagal. Hanya untuk menguji pipeline. / This is NOT "
                "field data: 'truth' here is the team's own visual check of 60 Sentinel-2 chips (labelcheck), "
                "deliberately enriched with failures. It only exercises the pipeline.")
        run(checks, a.out, a.raters, a.key, a.ppl_rank, demo_note=note)
        return
    if not a.checks:
        ap.error("give --checks <file>, or --demo-from-labelcheck, or --selftest")
    run(a.checks, a.out, a.raters, a.key, a.ppl_rank)


if __name__ == "__main__":
    main()
