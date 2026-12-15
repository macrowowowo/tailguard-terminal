"""Shared helpers for the tools/mac scripts that run inside the original project.

The original TailGuard pipeline lives on the Mac at ~/Desktop/claudeproject,
with its own .venv and its modules in src/ (config.py, make_labels.py,
fetch_region.py ...). These scripts do not copy that code; they put src/ on
sys.path and import it, so thresholds and processing rules have exactly one
definition.

Nothing here is imported at module level from the project, so a script can
still print --help or run --dry-run checks before the venv is right.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import time
from pathlib import Path

SITE_REPO_DEFAULT = Path(__file__).resolve().parents[2]


def use_project(project: str | os.PathLike | None) -> Path:
    """Put <project>/src on sys.path and return the project root."""
    root = Path(project or os.getcwd()).expanduser().resolve()
    src = root / "src"
    if not (src / "config.py").exists():
        raise SystemExit(
            f"{root} does not look like the TailGuard project (no src/config.py).\n"
            "Run from it:  cd ~/Desktop/claudeproject && .venv/bin/python <repo>/tools/mac/<script>.py ...\n"
            "or pass --project ~/Desktop/claudeproject")
    if str(src) not in sys.path:
        sys.path.insert(0, str(src))
    return root


def need_modules(root: Path, names: list[str]) -> None:
    """Stop early, with a clear message, if a project module is missing."""
    missing = [n for n in names if not (root / "src" / f"{n}.py").exists()]
    if missing:
        raise SystemExit(f"missing project modules in {root/'src'}: {', '.join(missing)}")


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def write_json(path: Path, obj, compact: bool = False) -> None:
    """Atomic JSON write (a crash never leaves a half file for the web app)."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    if compact:
        tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    else:
        tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)


def is_rate_limited(exc: BaseException) -> bool:
    s = repr(exc)
    return "429" in s or "Too Many Requests" in s or "rate limit" in s.lower()


def with_backoff(fn, what: str, tries: int = 6, base: float = 10.0):
    """Call fn(); on failure wait and retry. 429s wait longer (Planetary Computer
    rate-limits anonymous users: 10 s, 20 s, 40 s ... up to ~5 min)."""
    for k in range(tries):
        try:
            return fn()
        except (NameError, TypeError, AttributeError, KeyError):
            raise                                   # a bug, not the network
        except Exception as exc:                    # noqa: BLE001
            if k == tries - 1:
                raise
            wait = min(base * (2 ** k), 300.0) if is_rate_limited(exc) else min(3.0 * (k + 1), 20.0)
            print(f"      {what}: {repr(exc)[:110]} - retry {k + 1}/{tries - 1} in {wait:.0f} s",
                  flush=True)
            time.sleep(wait)


def stac_items(cat, what: str, **search_kw) -> list:
    """STAC search with backoff (search is the call Planetary Computer rate-limits)."""
    return with_backoff(lambda: list(cat.search(**search_kw).items()), f"STAC search {what}")


def solar_date(item) -> str:
    """Local solar date of an acquisition, like odc-stac groupby='solar_day'.

    Sentinel-1 passes Java at about 22:30 UTC, which is already the next day
    locally; the original fetch_radar.py / fetch_optical.py dates come from
    odc's solar_day grouping, so the same convention is used here.
    """
    t = dt.datetime.fromisoformat(item.properties["datetime"].replace("Z", "+00:00"))
    lon = None
    try:
        b = item.bbox
        lon = (b[0] + b[2]) / 2.0
    except Exception:  # noqa: BLE001
        pass
    if lon is None:
        lon = 108.0
    return (t + dt.timedelta(hours=lon / 15.0)).date().isoformat()


def signature_seconds_left(items) -> float | None:
    """Seconds before the earliest SAS signature on these items expires."""
    from urllib.parse import parse_qs, urlparse

    best = None
    for it in items:
        for asset in it.assets.values():
            se = parse_qs(urlparse(asset.href).query).get("se")
            if not se:
                continue
            try:
                t = dt.datetime.fromisoformat(se[0].replace("Z", "+00:00"))
            except ValueError:
                continue
            best = t if best is None or t < best else best
    if best is None:
        return None
    return (best - dt.datetime.now(dt.timezone.utc)).total_seconds()


# Planetary Computer signatures last 45 minutes (measured in region_config.py).
# Re-search a day's items when less than this is left, as fetch_region.py does.
TOKEN_SAFETY_SECONDS = 420


def utm_epsg(lon: float, lat: float) -> str:
    zone = int((lon + 180.0) // 6.0) + 1
    return f"EPSG:{(32700 if lat < 0 else 32600) + zone}"
