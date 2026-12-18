#!/usr/bin/env python3
"""Official rice and unhusked rice (gabah) prices for the six provinces of Java.

Writes data/live/prices.json for the Market section of the area report
(js/report.js). Only official sources, each price with its date:

  1. Panel Harga Pangan, Badan Pangan Nasional (panelharga.badanpangan.go.id),
     through the API its own pages call, api-panelhargav2.badanpangan.go.id:
       /api/front/harga-pangan-informasi?province_id=<id>&city_id=&level_harga_id=<1|3>
       level 1 = producer (gabah GKP and GKG, rice at the mill), 3 = consumer (rice).
     The answer has today's and yesterday's price per commodity (0 = no data).
  2. PIHPS Nasional, Bank Indonesia (www.bi.go.id/hargapangan), the grid the
     site's own price table calls:
       /WebSite/TabelHarga/GetGridDataDaerah?price_type_id=<t>&comcat_id=<ids>
         &province_id=<id>&regency_id=&market_id=&tipe_laporan=1&start_date=..&end_date=..
     Prices per day as text with thousands separators, "-" for none.

Province ids of both services are matched by name from their own province
lists; a province that cannot be matched by name is left out, never guessed.
Each run adds today's prices to a rolling history (120 days) kept in the
file, which gives the 7- and 30-day change on the page.

Fails safe: when nothing could be fetched the old file stays as it is. The
page leaves the Market section out when the file is missing or older than
14 days, so a stale or empty file never shows as a price.

  python3 tools/live/prices.py [--out data/live/prices.json] [--verbose]

Standard library only, no keys.
"""
import argparse
import datetime as dt
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "live" / "prices.json"
UA = "TailGuard-GENIUS-2027 pilot (student research; contact via GitHub repo)"
TIMEOUT = 40
KEEP_DAYS = 120
WIB = dt.timezone(dt.timedelta(hours=7))

# BPS province codes of Java and the words used to match them by name.
JAVA = {
    "31": ("DKI Jakarta", ("jakarta",)),
    "32": ("Jawa Barat", ("jawa barat", "west java", "jabar")),
    "33": ("Jawa Tengah", ("jawa tengah", "central java", "jateng")),
    "34": ("DI Yogyakarta", ("yogyakarta", "jogja", "diy")),
    "35": ("Jawa Timur", ("jawa timur", "east java", "jatim")),
    "36": ("Banten", ("banten",)),
}

# Item keys the page knows (js/report-i18n.js, mk.k), matched on official names.
ITEMS = [
    ("gkp", re.compile(r"gabah\s+kering\s+panen|\bgkp\b", re.I)),
    ("gkg", re.compile(r"gabah\s+kering\s+giling|\bgkg\b", re.I)),
    ("beras_mill", re.compile(r"beras.*penggilingan", re.I)),
    ("beras_premium", re.compile(r"beras\s+premium", re.I)),
    ("beras_medium", re.compile(r"beras\s+(kualitas\s+)?medium", re.I)),
]
SKIP = re.compile(r"sphp|bansos|impor|ketan|merah|hitam", re.I)   # programme stock, special rice

LOG = []


def log(*a):
    LOG.append(" ".join(str(x) for x in a))
    print(*a, flush=True)


def get(url, headers=None, tries=2):
    h = {"User-Agent": UA, "Accept": "application/json, text/plain, */*"}
    h.update(headers or {})
    last = None
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
                body = r.read()
            return json.loads(body.decode("utf-8", "replace"))
        except urllib.error.HTTPError as e:
            last = "HTTP %s" % e.code
            if e.code in (400, 401, 403, 404):
                break
        except Exception as e:  # network, timeout, bad JSON
            last = type(e).__name__ + " " + str(e)[:120]
        time.sleep(2 + 3 * k)
    raise RuntimeError(last or "failed")


def norm(s):
    s = re.sub(r"[^a-z ]", " ", str(s or "").lower())
    s = re.sub(r"\b(provinsi|prov|daerah istimewa|d i|dki)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def match_province(name):
    n = norm(name)
    for code, (_, words) in JAVA.items():
        if any(w in n for w in words):
            # "jawa barat" must not catch "nusa tenggara barat" etc: words are specific enough
            return code
    return None


def item_key(name):
    if not name or SKIP.search(name):
        return None
    for key, rx in ITEMS:
        if rx.search(name):
            return key
    return None


def to_price(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v) if v > 0 else None
    s = str(v).strip()
    if not s or s == "-":
        return None
    s = re.sub(r"[^\d,.]", "", s)
    # Indonesian and English thousands separators: digits only when the
    # separators fall every three digits.
    if re.fullmatch(r"\d{1,3}([.,]\d{3})+", s):
        s = re.sub(r"[.,]", "", s)
    else:
        s = s.replace(",", ".")
    try:
        x = float(s)
    except ValueError:
        return None
    return x if x > 0 else None


def parse_date(s):
    s = str(s or "").strip()
    for fmt in ("%d-%m-%Y", "%d/%m/%Y", "%Y-%m-%d", "%d %m %Y"):
        try:
            return dt.datetime.strptime(s[:10], fmt).date()
        except ValueError:
            pass
    return None


# ------------------------------------------------------------ Badan Pangan
BAPANAS = "https://api-panelhargav2.badanpangan.go.id/api"
BAPANAS_HEAD = {"Origin": "https://panelharga.badanpangan.go.id", "Referer": "https://panelharga.badanpangan.go.id/"}
BAPANAS_LEVELS = {1: "produsen", 3: "konsumen"}


def rows_of(doc):
    if isinstance(doc, list):
        return doc
    if isinstance(doc, dict):
        for k in ("data", "result", "results", "items"):
            if isinstance(doc.get(k), list):
                return doc[k]
            if isinstance(doc.get(k), dict):
                inner = rows_of(doc[k])
                if inner:
                    return inner
    return []


def bapanas_provinces():
    """Province id by BPS code, from the service's own list, matched by name."""
    for path in ("/provinces", "/province", "/front/provinces", "/front/province"):
        try:
            rows = rows_of(get(BAPANAS + path, BAPANAS_HEAD, tries=1))
        except Exception as e:
            log("bapanas", path, "no list:", e)
            continue
        out = {}
        for r in rows:
            if not isinstance(r, dict):
                continue
            pid = r.get("id", r.get("province_id", r.get("kode")))
            name = r.get("nama") or r.get("name") or r.get("province_name") or r.get("provinsi")
            code = match_province(name)
            if pid is not None and code and code not in out:
                out[code] = (pid, str(name))
        if out:
            log("bapanas provinces from", path, {k: v[1] for k, v in out.items()})
            return out
    return {}


def bapanas(today):
    got = {}
    provs = bapanas_provinces()
    if not provs:
        log("bapanas: no province list matched by name, left out")
        return got, "no province list"
    for code, (pid, pname) in sorted(provs.items()):
        for lvl, lvlname in BAPANAS_LEVELS.items():
            q = urllib.parse.urlencode({"province_id": pid, "city_id": "", "level_harga_id": lvl})
            try:
                doc = get(BAPANAS + "/front/harga-pangan-informasi?" + q, BAPANAS_HEAD)
            except Exception as e:
                log("bapanas", code, lvl, "failed:", e)
                continue
            finally:
                time.sleep(1.2)   # the API allows 60 calls a minute
            rows = rows_of(doc)
            n = 0
            for r in rows:
                if not isinstance(r, dict):
                    continue
                name = r.get("name") or r.get("nama") or r.get("komoditas")
                key = item_key(name)
                price = to_price(r.get("today"))
                d = parse_date(r.get("today_date") or r.get("date") or r.get("tanggal")) or today
                prev = to_price(r.get("yesterday"))
                pd = parse_date(r.get("yesterday_date"))
                if price is None and prev is not None and pd is not None:
                    # no price yet today: the last published one, with its own date
                    price, d, prev, pd = prev, pd, None, None
                if not key or price is None:
                    continue
                unit = (r.get("satuan") or "Rp/kg").replace("Rp.", "Rp")
                if not re.search(r"kg", unit, re.I):
                    continue
                got.setdefault(code, []).append({
                    "key": key, "level": lvlname, "source": "bapanas", "official": str(name).strip(),
                    "unit": "Rp/kg", "date": d.isoformat(), "price": round(price),
                    "prev": round(prev) if prev else None, "prev_date": pd.isoformat() if pd else None,
                })
                n += 1
            log("bapanas", code, pname, lvlname, n, "items")
    return got, None


# ------------------------------------------------------------------ PIHPS
PIHPS = "https://www.bi.go.id/hargapangan/WebSite/TabelHarga"
PIHPS_HEAD = {"X-Requested-With": "XMLHttpRequest", "Referer": "https://www.bi.go.id/hargapangan/TabelHarga/PasarTradisionalDaerah"}


def pihps_price_types():
    """Price type id by level name, from the service's own list."""
    out = {}
    try:
        rows = rows_of(get(PIHPS + "/GetRefPriceType", PIHPS_HEAD, tries=1))
    except Exception as e:
        log("pihps price types failed:", e)
        return {}
    for r in rows:
        if not isinstance(r, dict):
            continue
        pid = r.get("price_type_id", r.get("id"))
        name = str(r.get("price_type_name") or r.get("name") or "").lower()
        if pid is None:
            continue
        if "tradisional" in name:
            out["pasar"] = pid
        elif "besar" in name or "grosir" in name:
            out["grosir"] = pid
        elif "produsen" in name:
            out["produsen"] = pid
    log("pihps price types", out)
    return out


def pihps_provinces():
    try:
        rows = rows_of(get(PIHPS + "/GetRefProvince", PIHPS_HEAD, tries=1))
    except Exception as e:
        log("pihps provinces failed:", e)
        return {}
    out = {}
    for r in rows:
        if not isinstance(r, dict):
            continue
        pid = r.get("province_id", r.get("id"))
        code = match_province(r.get("province_name") or r.get("name"))
        if pid is not None and code and code not in out:
            out[code] = (pid, r.get("province_name") or r.get("name"))
    log("pihps provinces", {k: v[1] for k, v in out.items()})
    return out


def pihps_commodities(ptype):
    """comcat ids (cat_N, com_N) of rice and gabah items for a price type."""
    try:
        rows = rows_of(get(PIHPS + "/GetRefCommodityAndCategory?price_type_id=%s" % ptype, PIHPS_HEAD, tries=1))
    except Exception as e:
        log("pihps commodities failed:", e)
        return []
    ids = []
    for r in rows:
        if not isinstance(r, dict):
            continue
        cid = r.get("id") or r.get("comcat_id")
        name = re.sub(r"<[^>]+>|&nbsp;", " ", str(r.get("name") or "")).strip()
        if cid and re.search(r"\b(beras|gabah)\b", name, re.I):
            ids.append(str(cid))
    return ids


def pihps(today):
    got = {}
    types = pihps_price_types()
    provs = pihps_provinces()
    if not types or not provs:
        return got, "no price type or province list"
    start = (today - dt.timedelta(days=45)).isoformat()
    for lvl in ("produsen", "pasar"):
        if lvl not in types:
            continue
        ids = pihps_commodities(types[lvl])
        if not ids:
            continue
        for code, (pid, pname) in sorted(provs.items()):
            q = urllib.parse.urlencode({"price_type_id": types[lvl], "comcat_id": ",".join(ids), "province_id": pid, "regency_id": "",
                                        "market_id": "", "tipe_laporan": 1, "start_date": start, "end_date": today.isoformat()})
            try:
                rows = rows_of(get(PIHPS + "/GetGridDataDaerah?" + q, PIHPS_HEAD))
            except Exception as e:
                log("pihps", code, lvl, "failed:", e)
                continue
            finally:
                time.sleep(1.0)
            n = 0
            for r in rows:
                if not isinstance(r, dict):
                    continue
                name = re.sub(r"<[^>]+>|&nbsp;", " ", str(r.get("name") or "")).strip()
                key = item_key(name)
                if not key and re.fullmatch(r"beras", name, re.I):
                    key = "beras"
                if not key:
                    continue
                series = []
                for k, v in r.items():
                    d = parse_date(k) if re.fullmatch(r"\d{2}/\d{2}/\d{4}", str(k)) else None
                    p = to_price(v) if d else None
                    if d and p:
                        series.append([d.isoformat(), round(p)])
                series.sort()
                if not series:
                    continue
                last, prev = series[-1], series[-2] if len(series) > 1 else None
                got.setdefault(code, []).append({
                    "key": key, "level": lvl, "source": "pihps", "official": name, "unit": "Rp/kg",
                    "date": last[0], "price": last[1], "prev": prev[1] if prev else None, "prev_date": prev[0] if prev else None,
                    "series": series,
                })
                n += 1
            log("pihps", code, pname, lvl, n, "items")
    return got, None


# ------------------------------------------------------------------ merge
def merge(old, new, today):
    """New items replace old ones of the same source, level and key. The
    rolling history adds each day's price once and keeps KEEP_DAYS."""
    cut = (today - dt.timedelta(days=KEEP_DAYS)).isoformat()
    provinces = {}
    for code, (pname, _) in JAVA.items():
        old_items = {(i["source"], i["level"], i["key"]): i for i in (old.get("provinces", {}).get(code, {}).get("items") or [])}
        items = dict(old_items)
        for it in new.get(code, []):
            k = (it["source"], it["level"], it["key"])
            hist = {d: p for d, p in (old_items.get(k, {}).get("series") or [])}
            for d, p in it.get("series") or []:
                hist[d] = p
            if it.get("prev") and it.get("prev_date"):
                hist.setdefault(it["prev_date"], it["prev"])
            hist[it["date"]] = it["price"]
            it = dict(it)
            it["series"] = sorted([d, p] for d, p in hist.items() if d >= cut)
            items[k] = it
        if items:
            provinces[code] = {"name": pname, "items": sorted(items.values(), key=lambda i: (i["source"], i["level"], i["key"]))}
    return provinces


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(OUT))
    a = ap.parse_args()
    out = Path(a.out)
    today = dt.datetime.now(WIB).date()
    try:
        old = json.loads(out.read_text())
    except Exception:
        old = {}

    new, notes = {}, {}
    for name, fn in (("bapanas", bapanas), ("pihps", pihps)):
        try:
            got, why = fn(today)
        except Exception as e:  # never let one source stop the other
            got, why = {}, type(e).__name__ + " " + str(e)[:160]
        n = sum(len(v) for v in got.values())
        notes[name] = {"ok": n > 0, "items": n, "note": why or ""}
        for code, items in got.items():
            new.setdefault(code, []).extend(items)

    if not any(new.values()):
        log("no official price fetched; keeping", out, "as it is")
        return 0

    doc = {
        "generated_utc": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "made_by": "tools/live/prices.py",
        "sources": {
            "bapanas": {"name": "Panel Harga Pangan, Badan Pangan Nasional", "url": "https://panelharga.badanpangan.go.id/", **notes["bapanas"]},
            "pihps": {"name": "PIHPS Nasional, Bank Indonesia", "url": "https://www.bi.go.id/hargapangan", **notes["pihps"]},
        },
        "unit": "Rp per kg",
        "levels": {"produsen": "producer level", "konsumen": "consumer level", "pasar": "traditional markets", "grosir": "wholesale"},
        "provinces": merge(old, new, today),
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    tmp.replace(out)
    log("wrote", out, sum(len(v["items"]) for v in doc["provinces"].values()), "items")
    return 0


if __name__ == "__main__":
    sys.exit(main())
