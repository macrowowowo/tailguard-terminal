#!/usr/bin/env python3
"""Live data for TailGuard Desa: BMKG desa forecast + NOAA ONI (El Nino).

Standard library only, so it runs with the Mac's system python3, no venv:

  cd ~/Desktop/tailguard-terminal-site
  python3 tools/mac/fetch_live.py --dry-run      # show what it would do, no network
  python3 tools/mac/fetch_live.py                # fetch and write

What it writes (formats fixed in docs/DATA-CONTRACTS.md)
  desa/data/live/bmkg/<kode>.json   {fetched_utc, kode, source: "BMKG", response: <raw BMKG JSON>}
  desa/data/live/oni.json           {fetched_utc, source: "NOAA CPC ONI", latest: {season, year, anom},
                                     series: [{season, year, anom}]}   (last 36 values)
  desa/data/live/status.json        what was fetched, skipped and failed, and when

BMKG
  Endpoint  https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=<kode>
  BMKG allows 60 requests per minute per IP. This script stays at 50 per
  minute (one request every 1.2 s) and skips a desa whose cached file is
  younger than 6 hours, so re-running it is cheap and polite.
  ATTRIBUTION IS REQUIRED: BMKG's terms say the source must be credited. Every
  screen that shows these numbers must say "Sumber: BMKG" (the file keeps
  source: "BMKG" so the app can print it). See https://data.bmkg.go.id/ and
  https://www.bmkg.go.id/data/prakiraan-cuaca .
  One desa failing (404, timeout, bad JSON, unknown code) never stops the run;
  it is recorded in status.json and the previous cached file, if any, is kept.

ONI
  https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt  (public domain, NOAA)
  Columns: SEAS YR TOTAL ANOM. The last 36 three-month seasons are kept.
  --oni-file lets you test the parser on a saved copy without network.

Which desa
  Every entry of desa/data/wilayah.json with n > 0 (desa that hold study
  fields), or the codes given with --kode, or every desa in --kab (e.g.
  --kab 32.06 for Kabupaten Tasikmalaya; careful, that is ~350 requests,
  about 7 minutes at 50/min).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BMKG_URL = "https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4={kode}"
ONI_URL = "https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt"
USER_AGENT = "TailGuardDesa/1.0 student project"
MAX_PER_MINUTE = 50              # BMKG limit is 60/min/IP; stay well under it
FRESH_HOURS = 6.0                # skip a desa whose cache is younger than this
ONI_KEEP = 36
TIMEOUT_S = 30
RETRIES = 2                      # per desa, on timeouts / 5xx / 429

SEASONS = ("DJF", "JFM", "FMA", "MAM", "AMJ", "MJJ",
           "JJA", "JAS", "ASO", "SON", "OND", "NDJ")


def now_utc() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def iso(t: dt.datetime) -> str:
    return t.isoformat(timespec="seconds")


def default_repo() -> Path:
    # tools/mac/fetch_live.py -> repo root
    return Path(__file__).resolve().parents[2]


def write_json(path: Path, obj, compact: bool = False) -> None:
    """Write atomically, so a crash never leaves a half-written file for the app."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    if compact:
        tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    else:
        tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)


def http_get(url: str) -> tuple[int, bytes]:
    """GET with retries on 429/5xx/timeouts. Returns (status, body); raises on final failure."""
    last = None
    for attempt in range(RETRIES + 1):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT,
                                                   "Accept": "application/json, text/plain, */*"})
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code == 429 or 500 <= e.code < 600:
                wait = 30 if e.code == 429 else 5 * (attempt + 1)
                ra = e.headers.get("Retry-After") if e.headers else None
                if ra and ra.isdigit():
                    wait = max(wait, int(ra))
                if attempt < RETRIES:
                    print(f"    HTTP {e.code}, waiting {wait} s then retrying", flush=True)
                    time.sleep(wait)
                    continue
            raise
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            last = e
            if attempt < RETRIES:
                time.sleep(5 * (attempt + 1))
                continue
            raise
    raise RuntimeError(f"unreachable: {last!r}")


# --------------------------------------------------------------------------
# BMKG
# --------------------------------------------------------------------------
def pick_desa(repo: Path, kodes: list[str] | None, kabs: list[str] | None) -> list[dict]:
    wil = json.loads((repo / "desa" / "data" / "wilayah.json").read_text(encoding="utf-8"))
    by = {w["kode"]: w for w in wil}
    if kodes:
        out = []
        for k in kodes:
            out.append(by.get(k, {"kode": k, "nama": "?", "n": 0}))
        return out
    if kabs:
        return [w for w in wil if any(w["kode"].startswith(k + ".") for k in kabs)]
    return [w for w in wil if (w.get("n") or 0) > 0]


def cache_age_hours(path: Path) -> float | None:
    """Age of a cached BMKG file from its own fetched_utc (fallback: mtime)."""
    if not path.exists():
        return None
    try:
        t = dt.datetime.fromisoformat(json.loads(path.read_text(encoding="utf-8"))["fetched_utc"])
        if t.tzinfo is None:
            t = t.replace(tzinfo=dt.timezone.utc)
    except Exception:
        t = dt.datetime.fromtimestamp(path.stat().st_mtime, dt.timezone.utc)
    return (now_utc() - t).total_seconds() / 3600.0


def check_bmkg(resp) -> str | None:
    """Return a reason if the response does not look like a BMKG desa forecast."""
    if not isinstance(resp, dict):
        return "response is not a JSON object"
    data = resp.get("data")
    if not isinstance(data, list) or not data:
        return "no 'data' list in response (unknown adm4 code?)"
    cuaca = data[0].get("cuaca") if isinstance(data[0], dict) else None
    if not cuaca:
        return "no 'cuaca' forecast in response"
    return None


def fetch_bmkg(repo: Path, desa: list[dict], force: bool, dry: bool) -> dict:
    out_dir = repo / "desa" / "data" / "live" / "bmkg"
    gap = 60.0 / MAX_PER_MINUTE
    res = {"requested": len(desa), "ok": [], "skipped_fresh": [], "failed": {},
           "rate_limit_per_min": MAX_PER_MINUTE, "fresh_hours": FRESH_HOURS}
    last_req = 0.0
    for i, w in enumerate(desa, 1):
        kode = w["kode"]
        path = out_dir / f"{kode}.json"
        age = cache_age_hours(path)
        tag = f"[{i}/{len(desa)}] {kode} {w.get('nama', '')}"
        if not force and age is not None and age < FRESH_HOURS:
            print(f"  {tag}: cached {age:.1f} h ago, skip")
            res["skipped_fresh"].append(kode)
            continue
        url = BMKG_URL.format(kode=kode)
        if dry:
            print(f"  {tag}: would GET {url}")
            continue
        wait = gap - (time.monotonic() - last_req)
        if wait > 0:
            time.sleep(wait)
        last_req = time.monotonic()
        try:
            status, body = http_get(url)
            resp = json.loads(body.decode("utf-8"))
            bad = check_bmkg(resp)
            if bad:
                raise ValueError(bad)
            write_json(path, {"fetched_utc": iso(now_utc()), "kode": kode,
                              "source": "BMKG", "response": resp}, compact=True)
            res["ok"].append(kode)
            n = len(resp["data"][0].get("cuaca") or [])
            print(f"  {tag}: ok ({n} forecast days)", flush=True)
        except urllib.error.HTTPError as e:
            res["failed"][kode] = f"HTTP {e.code}"
            print(f"  {tag}: FAILED HTTP {e.code}" + (" (kept old file)" if path.exists() else ""))
        except Exception as e:  # noqa: BLE001 - one desa must never stop the run
            res["failed"][kode] = repr(e)[:160]
            print(f"  {tag}: FAILED {repr(e)[:120]}" + (" (kept old file)" if path.exists() else ""))
    return res


# --------------------------------------------------------------------------
# ONI
# --------------------------------------------------------------------------
def parse_oni(text: str) -> list[dict]:
    rows = []
    for line in text.splitlines():
        p = line.split()
        if len(p) < 4 or p[0] not in SEASONS:
            continue
        try:
            rows.append({"season": p[0], "year": int(p[1]), "anom": round(float(p[3]), 2)})
        except ValueError:
            continue
    return rows


def oni_phase(anom: float) -> str:
    """NOAA's +/-0.5 C threshold, for the status file only (the app decides wording)."""
    if anom >= 0.5:
        return "el_nino"
    if anom <= -0.5:
        return "la_nina"
    return "netral"


def fetch_oni(repo: Path, dry: bool, oni_file: str | None) -> dict:
    out = repo / "desa" / "data" / "live" / "oni.json"
    if dry and not oni_file:
        print(f"  would GET {ONI_URL}")
        return {"status": "dry-run"}
    try:
        if oni_file:
            text = Path(oni_file).read_text(encoding="utf-8", errors="replace")
        else:
            _, body = http_get(ONI_URL)
            text = body.decode("utf-8", errors="replace")
        rows = parse_oni(text)
        if len(rows) < 12:
            raise ValueError(f"only {len(rows)} ONI rows parsed - format changed?")
        series = rows[-ONI_KEEP:]
        doc = {"fetched_utc": iso(now_utc()), "source": "NOAA CPC ONI",
               "latest": series[-1], "series": series}
        if dry:
            print(f"  parsed {len(rows)} rows; latest {series[-1]} (dry-run, not written)")
        else:
            write_json(out, doc)
            print(f"  wrote {out}  latest {series[-1]}")
        return {"status": "ok", "latest": series[-1], "phase": oni_phase(series[-1]["anom"]),
                "n_rows": len(rows)}
    except Exception as e:  # noqa: BLE001
        print(f"  ONI FAILED {repr(e)[:160]}" + (" (kept old file)" if out.exists() else ""))
        return {"status": "failed", "error": repr(e)[:200]}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1],
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--repo", default=str(default_repo()), help="site repo root (default: this clone)")
    ap.add_argument("--kode", nargs="*", help="only these adm4 codes, e.g. 32.12.30.2007")
    ap.add_argument("--kab", nargs="*", help="every desa in these kabupaten codes, e.g. 32.06")
    ap.add_argument("--force", action="store_true", help="ignore the 6 h cache")
    ap.add_argument("--skip-bmkg", action="store_true")
    ap.add_argument("--skip-oni", action="store_true")
    ap.add_argument("--oni-file", help="parse this saved oni.ascii.txt instead of downloading")
    ap.add_argument("--dry-run", action="store_true", help="no network, no writes; print the plan")
    a = ap.parse_args()

    repo = Path(a.repo).expanduser().resolve()
    if not (repo / "desa" / "data" / "wilayah.json").exists():
        print(f"not a TailGuard site repo (no desa/data/wilayah.json): {repo}")
        return 2
    started = now_utc()
    status = {"generated_utc": None, "started_utc": iso(started), "dry_run": a.dry_run,
              "user_agent": USER_AGENT,
              "attribution": "Sumber: BMKG (prakiraan cuaca); NOAA CPC (ONI)"}

    if not a.skip_bmkg:
        desa = pick_desa(repo, a.kode, a.kab)
        eta = len(desa) * 60.0 / MAX_PER_MINUTE / 60.0
        print(f"BMKG - {len(desa)} desa, at most {MAX_PER_MINUTE}/min (worst case about {eta:.1f} min)")
        status["bmkg"] = fetch_bmkg(repo, desa, a.force, a.dry_run)
    if not a.skip_oni:
        print("NOAA ONI")
        status["oni"] = fetch_oni(repo, a.dry_run, a.oni_file)

    status["generated_utc"] = iso(now_utc())
    status["seconds"] = round((now_utc() - started).total_seconds(), 1)
    sp = repo / "desa" / "data" / "live" / "status.json"
    if a.dry_run:
        print("\n(dry-run: nothing written)")
    else:
        # Keep the last successful fetch time for each part, so the app can say
        # "prakiraan diperbarui ..." even when this particular run skipped it.
        prev = {}
        if sp.exists():
            try:
                prev = json.loads(sp.read_text(encoding="utf-8"))
            except Exception:
                prev = {}
        last = prev.get("last_success_utc", {}) if isinstance(prev, dict) else {}
        if status.get("bmkg", {}).get("ok"):
            last["bmkg"] = status["generated_utc"]
        if status.get("oni", {}).get("status") == "ok":
            last["oni"] = status["generated_utc"]
        status["last_success_utc"] = last
        write_json(sp, status)
        print(f"\nwrote {sp}")
    b = status.get("bmkg")
    if b:
        print(f"BMKG ok {len(b['ok'])}, fresh-skipped {len(b['skipped_fresh'])}, "
              f"failed {len(b['failed'])}")
        if b["failed"]:
            print("  failed:", ", ".join(f"{k} ({v})" for k, v in list(b["failed"].items())[:10]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
