"""Build the data files for TailGuard Desa (desa/data/).

Reads the TailGuard pipeline outputs that the Scheme Terminal already serves
(data/fields.geojson, data/series.json, data/model.json, data/transfer_2026.json)
and the official desa boundaries, and writes small files the phone app can load:

  desa/data/wilayah.json          every desa in the covered kabupaten (code, name,
                                  kecamatan, kabupaten, centre, how many study fields)
  desa/data/desa_polys.geojson    boundaries of desa that contain study fields
  desa/data/fields.json           one compact record per study field, with its desa
  desa/data/series/<kode>.json    satellite curves for the fields of one desa,
                                  so the phone downloads one desa at a time
  desa/data/meta.json             dates, counts and sources shown in the app

Boundaries and codes: cahyadsn/wilayah_boundaries and cahyadsn/wilayah (MIT),
following Kepmendagri No 300.2.2-2430 Tahun 2025. The desa code is the same
"adm4" code the BMKG forecast API takes.

Run from the repository root:  python3 tools/build_desa_data.py
Standard library only, so it runs anywhere.
"""
from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REF = ROOT / "tools" / "ref"
SRC = ROOT / "data"
OUT = ROOT / "desa" / "data"

# Kabupaten whose desa are searchable in the app. Indramayu holds the study
# fields (the study box also reaches into Majalengka and Cirebon); Tasikmalaya
# (kabupaten and kota) is the second field-check site.
KAB = {"32.12": "kel_32.12.sql", "32.10": "kel_32.10.sql", "32.09": "kel_32.09.sql",
       "32.06": "kel_32.06.sql", "32.78": "kel_32.78.sql"}


def load_names() -> dict[str, str]:
    names = {}
    for line in (REF / "wilayah_32_names.tsv").read_text().splitlines()[1:]:
        k, v = line.split("\t")
        names[k] = v
    return names


ROW = re.compile(r"\('(\d{2}\.\d{2}\.\d{2}\.\d{4})','((?:[^'\\]|\\.|'')*)',(-?[\d.]+),(-?[\d.]+),'(\[.*?\])'\)", re.S)


def load_boundaries(fname: str) -> list[dict]:
    """Parse one cahyadsn boundary SQL file. Paths are stored as [lat, lng]."""
    text = (REF / fname).read_text()
    out = []
    for kode, nama, lat, lng, path in ROW.findall(text):
        rings = json.loads(path)
        # The file holds either a list of rings or a list of polygons of rings.
        if rings and isinstance(rings[0][0][0], (int, float)):
            polys = [rings]
        else:
            polys = rings
        polys_lnglat = [[[[p[1], p[0]] for p in ring] for ring in poly] for poly in polys]
        out.append({"kode": kode, "nama": nama.replace("''", "'"), "lat": float(lat), "lng": float(lng),
                    "polys": polys_lnglat})
    return out


def in_ring(x: float, y: float, ring: list) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-15) + xi:
            inside = not inside
        j = i
    return inside


def in_polys(x: float, y: float, polys: list) -> bool:
    for poly in polys:
        if poly and in_ring(x, y, poly[0]) and not any(in_ring(x, y, h) for h in poly[1:]):
            return True
    return False


def bbox(polys: list) -> list[float]:
    xs = [p[0] for poly in polys for ring in poly for p in ring]
    ys = [p[1] for poly in polys for ring in poly for p in ring]
    return [min(xs), min(ys), max(xs), max(ys)]


def r(v, d=4):
    return None if v is None else round(float(v), d)


def main() -> None:
    names = load_names()
    desa = []
    for kab, fname in KAB.items():
        for d in load_boundaries(fname):
            d["kab"] = kab
            d["bbox"] = bbox(d["polys"])
            desa.append(d)

    fields = json.loads((SRC / "fields.geojson").read_text())["features"]
    model = json.loads((SRC / "model.json").read_text())
    explanations = model.get("explanations", {})
    series = json.loads((SRC / "series.json").read_text())

    # Assign each study field to the desa that contains it.
    recs = []
    for f in fields:
        x, y = f["geometry"]["coordinates"]
        p = f["properties"]
        kode = None
        for d in desa:
            b = d["bbox"]
            if b[0] <= x <= b[2] and b[1] <= y <= b[3] and in_polys(x, y, d["polys"]):
                kode = d["kode"]
                break
        recs.append({
            "id": p["point_id"], "lon": round(x, 6), "lat": round(y, 6), "desa": kode,
            "risk": r(p.get("risk")), "rank": p.get("risk_rank"),
            "risk26": r(p.get("risk_2026")),
            "pos": r(p.get("head_tail_position"), 3), "hac": r(p.get("height_above_canal_m"), 2),
            "dcan": r(p.get("distance_to_canal_m"), 0), "elev": r(p.get("elevation_m"), 1),
            "main": p.get("on_main_network"),
            "plant23": p.get("planting_doy_2023"), "plant22": p.get("planting_doy_2022"),
            "plant26": p.get("planting_doy_2026"),
            "out23": p.get("outcome_2023"), "fail26": p.get("failed_2026"),
            "pk22": r(p.get("peak_ndvi_2022")), "pk23": r(p.get("peak_ndvi_2023")),
            "pk25": r(p.get("peak_ndvi_2025")), "pk26": r(p.get("peak_ndvi_2026")),
            "ratio": r(p.get("ndvi_ratio"), 3), "ratio26": r(p.get("ndvi_ratio_2026"), 3),
            "up": r(p.get("upstream_early_share"), 3),
            "why": explanations.get(p["point_id"], []),
        })

    by_desa: dict[str, list] = {}
    for rec in recs:
        if rec["desa"]:
            by_desa.setdefault(rec["desa"], []).append(rec)

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "series").mkdir(exist_ok=True)

    wil = []
    for d in desa:
        kec = d["kode"][:8]
        fl = by_desa.get(d["kode"], [])
        lab = [x for x in fl if x["out23"] in ("healthy", "failed", "never_planted")]
        wil.append({
            "kode": d["kode"], "nama": d["nama"], "kec": names.get(kec, kec),
            "kab": names.get(d["kab"], d["kab"]), "lat": round(d["lat"], 5), "lng": round(d["lng"], 5),
            "bbox": [round(v, 5) for v in d["bbox"]],
            "n": len(fl),
            "gagal23": sum(1 for x in lab if x["out23"] != "healthy"),
            "tanam26": sum(1 for x in fl if x["plant26"] is not None),
        })
    wil.sort(key=lambda w: (-w["n"], w["kab"], w["kec"], w["nama"]))
    (OUT / "wilayah.json").write_text(json.dumps(wil, ensure_ascii=False, separators=(",", ":")))

    feats = [{"type": "Feature", "properties": {"kode": d["kode"], "nama": d["nama"]},
              "geometry": {"type": "MultiPolygon",
                           "coordinates": [[[[round(a, 5), round(b, 5)] for a, b in ring] for ring in poly]
                                           for poly in d["polys"]]}}
             for d in desa if d["kode"] in by_desa]
    (OUT / "desa_polys.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                                       separators=(",", ":")))

    (OUT / "fields.json").write_text(json.dumps(recs, ensure_ascii=False, separators=(",", ":")))

    for kode, fl in by_desa.items():
        chunk = {x["id"]: series.get(x["id"], {}) for x in fl}
        (OUT / "series" / f"{kode}.json").write_text(json.dumps(chunk, separators=(",", ":")))

    manifest = json.loads((SRC / "manifest.json").read_text())
    transfer = json.loads((SRC / "transfer_2026.json").read_text())
    meta = {
        "built_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "n_fields": len(recs), "n_in_desa": sum(1 for x in recs if x["desa"]),
        "n_desa_with_fields": len(by_desa),
        "data_dates": manifest.get("data_dates", {}),
        "aoi_bbox": manifest.get("aoi_bbox_w_s_e_n"),
        "model": {"auc": model.get("best", {}).get("auc") if isinstance(model.get("best"), dict) else None,
                  "baseline_note": "Koordinat saja: AUC 0,931. Elevasi saja: 0,925. Model: 0,915.",
                  "validation_note": model.get("validation_note")},
        "transfer_2026": {"last_optical": transfer.get("last_optical_observation"),
                          "window_complete": transfer.get("window_complete"),
                          "transplanting_detected_2026": transfer.get("transplanting_detected_2026")},
        "sources": [
            "Sentinel-1 RTC dan Sentinel-2 L2A (ESA Copernicus, lewat Microsoft Planetary Computer)",
            "Copernicus DEM GLO-30 (ESA)", "Saluran: OpenStreetMap contributors (ODbL)",
            "Batas dan kode desa: cahyadsn/wilayah_boundaries (MIT), Kepmendagri 300.2.2-2430/2025",
        ],
    }
    (OUT / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    print(f"fields {len(recs)}, in a desa {meta['n_in_desa']}, desa with fields {len(by_desa)}, "
          f"searchable desa {len(wil)}")


if __name__ == "__main__":
    main()
