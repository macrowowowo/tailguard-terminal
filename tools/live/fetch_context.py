"""Operational context for the study area.

Everything a scheme operator would want on the screen next to the risk map, from
sources that are free and need no API key.

  weather and water demand  Open-Meteo forecast API (ECMWF/GFS blend)
  air quality and smoke     Open-Meteo air quality API (Copernicus CAMS)
  active fires              NASA FIRMS, VIIRS near-real-time detections
  earthquakes               USGS FDSN event catalogue
  river flood               Open-Meteo flood API (GloFAS forecast and reanalysis)
  volcanoes                 Smithsonian / USGS Weekly Volcanic Activity Report
  drought                   Open-Meteo archive API (ERA5), rainfall deficit
  reported disasters        GDACS RSS feed (EC Joint Research Centre)
  rain, heat and wind       Open-Meteo forecast API, against cited thresholds

An important boundary. None of this feeds the failure model, which uses only the
features listed in config.FEATURES. This is situational awareness around the
prediction, and the interface labels it that way. Where a number is a simple
transparent indicator rather than a model output, it says so.

Smoke in particular is NOT modelled here. Estimating how much of a fire's plume
reaches a point is a dispersion problem, and inventing an attenuation curve
would be fabrication. Instead the particulate concentrations come from the
Copernicus atmospheric model, which already assimilates fire emissions and
transports them, and the fire detections are shown alongside with their true
distance and bearing so a reader can see what the model is responding to.

The `hazards` key is a single flat list in one shape, so the interface can draw
one unified disasters box instead of scattering hazards across panels. Every
record carries the severity rule that produced it, by name, and every rule is
written out in full under `hazards.severity_rules`. No severity is a guess.
"""
from __future__ import annotations

import csv
import datetime as dt
import email.utils
import io
import json
import math
import re
import statistics
import urllib.error
import urllib.parse
import urllib.request

from config import USER_AGENT, WEB_DATA, RESULTS, aoi_bbox
import prov

TIMEOUT = 45
FIRE_RADIUS_KM = 1500      # fires farther away than this are not listed
QUAKE_RADIUS_KM = 800
QUAKE_MIN_MAG = 4.0
QUAKE_DAYS = 90

# World Health Organization 2021 guideline, 24-hour mean, micrograms per cubic metre.
WHO_PM25_24H = 15.0
WHO_PM10_24H = 45.0

# ==========================================================================
# Hazard thresholds. Every number below is either a published threshold with
# the citation next to it, or a search radius we chose and state openly.
# ==========================================================================

# Severity has four levels and nothing else. The rank is what the interface
# sorts on, so the order is a property of the data and not of the renderer.
SEVERITY_RANK = {"extreme": 4, "high": 3, "moderate": 2, "low": 1}

# ---- earthquakes
QUAKE_HAZARD_DAYS = 30     # the hazard list is "what is happening now"
QUAKE_NEAR_KM = 100        # chosen, stated, not a published figure
QUAKE_REGIONAL_KM = 300

# ---- volcanoes
VOLCANO_RADIUS_KM = 1500   # chosen to cover Java and the nearer arc
VOLCANO_NEAR_KM = 100
VOLCANO_REGIONAL_KM = 300
VOLCANO_THERMAL_KM = 10    # FIRMS cross-check radius around a volcano summit

# ---- fires
FIRE_AT_FIELD_KM = 5
FIRE_CLOSE_KM = 25
FIRE_REGIONAL_KM = 100

# ---- river flood, GloFAS return periods
# GloFAS and GDACS raise flood alerts when forecast discharge passes the 2, 5
# and 20 year return levels of the local reanalysis series, with the return
# levels taken from a Gumbel extreme value distribution fitted to the annual
# maxima by the method of L-moments. We reproduce that method exactly, on the
# GloFAS reanalysis that Open-Meteo serves for this river cell.
#   Zsoter et al. 2020, Journal of Flood Risk Management 13, e12658
#   https://onlinelibrary.wiley.com/doi/full/10.1111/jfr3.12658
#   Harrigan et al. 2020, Earth System Science Data 12, 2043-2060
#   https://essd.copernicus.org/articles/12/2043/2020/
FLOOD_RETURN_PERIODS = (2, 5, 20)
FLOOD_REF_START = "1997-01-01"   # first year the GloFAS reanalysis returns here
FLOOD_REF_END = "2021-12-31"
FLOOD_FORECAST_DAYS = 30
EULER_GAMMA = 0.5772156649015329  # Euler-Mascheroni, for the Gumbel location

# ---- drought
# Rainfall deficit against the 1991-2020 WMO climate normal period, over the
# same 90 calendar days. Severity uses the class boundaries of the WMO
# Standardized Precipitation Index User Guide (WMO-No. 1090, 2012, Table 1):
# moderately dry -1.0, severely dry -1.5, extremely dry -2.0.
#   https://www.droughtmanagement.info/literature/WMO_standardized_precipitation_index_user_guide_en_2012.pdf
# Our index is a Gaussian standardised anomaly of the 90-day rainfall total,
# not a gamma-fitted SPI. It is in the same units, standard deviations from the
# mean, which is why the same boundaries apply, but it is NOT called SPI.
DROUGHT_WINDOW_DAYS = 90
DROUGHT_REF_FIRST_YEAR = 1991
DROUGHT_REF_LAST_YEAR = 2020
DROUGHT_Z_MODERATE = -1.0
DROUGHT_Z_SEVERE = -1.5
DROUGHT_Z_EXTREME = -2.0
DROUGHT_Z_WATCH = -0.5   # below this we say nothing, it is inside "near normal"

# ---- heavy rain, BMKG daily rainfall intensity classes, millimetres per day
# hujan lebat (heavy) 50-100, hujan sangat lebat (very heavy) 100-150,
# hujan ekstrem (extreme) above 150.
# Directly verified wording for the top class, from BMKG itself: "secara
# klimatologis, hujan di atas 150 mm/hari sudah dikategorikan ekstrem".
#   https://www.bmkg.go.id/siaran-pers/cuaca-ekstrem-masih-mengintai-bmkg-ingatkan-kesiapsiagaan-nasional
# The 50 and 100 mm boundaries are BMKG's published classes as reproduced in
# its station climate bulletins. We could not open a machine-readable BMKG page
# that prints the whole table, so that limitation is recorded in the output.
RAIN_HEAVY_MM = 50.0
RAIN_VERY_HEAVY_MM = 100.0
RAIN_EXTREME_MM = 150.0

# ---- extreme heat, rice anthesis sterility
# Rice spikelets open at anthesis and are sterile if held above 35 C; about
# five days of that during flowering sterilises the panicle outright.
#   Satake and Yoshida 1978, Japanese Journal of Crop Science 47, 6-17,
#   as quoted by Jagadish, Craufurd and Wheeler 2007, Journal of Experimental
#   Botany 58(7), 1627-1635: "spikelets at anthesis that are exposed to
#   temperatures >35 C for about 5 d during the flowering period are sterile".
#   https://academic.oup.com/jxb/article/58/7/1627/512931
HEAT_STERILITY_C = 35.0
HEAT_STERILITY_DAYS = 5

# ---- strong wind, Beaufort wind force scale
# Force 6 strong breeze from 22 knots, force 8 gale from 34 knots, force 10
# storm from 48 knots. Converted at 1 knot = 1.852 km/h and rounded down to the
# nearest whole km/h, so the trigger is never stricter than the scale.
#   https://www.weather.gov/mfl/beaufort
WIND_F6_KMH = 40.0
WIND_F8_KMH = 62.0
WIND_F10_KMH = 88.0

# ---- GDACS
# GDACS publishes thousands of green notices a year worldwide. A green notice
# on another continent is not a hazard to this farm, so we keep every orange
# and red notice inside the radius and keep green ones only when they are close.
GDACS_RADIUS_KM = 2000
GDACS_GREEN_KM = 500
# Earthquake and wildfire notices are dropped because USGS and NASA FIRMS give
# us the same events from the primary catalogues, at better resolution.
GDACS_TYPE_MAP = {"TC": "storm", "FL": "flood", "DR": "drought", "VO": "volcano"}

# ---- hazards with no free keyless source
# Declared, not invented. The interface shows these as not monitored.
HAZARDS_NOT_MONITORED = [
    {"type": "pest",
     "reason": ("No free keyless feed publishes brown planthopper or rat outbreak "
                "reports for Kabupaten Indramayu. Deriving pest pressure from the "
                "weather would be a model we have not built or tested, so nothing "
                "is shown."),
     "would_need": "A machine readable feed from the plant protection service, BPTPH."},
    {"type": "tsunami",
     "reason": ("BMKG issues the tsunami warnings for this coast and publishes no "
                "free keyless feed. We will not guess a tsunami from an earthquake "
                "magnitude."),
     "would_need": "The BMKG InaTEWS warning feed."},
]

# How many records of each type reach the panel, so one busy fire day cannot
# bury every other hazard. The total count per type is kept as `type_count` on
# each record, so the panel can say "183 fires, nearest three shown".
HAZARD_CAPS = {"fire": 3, "earthquake": 3, "volcano": 5, "flood": 2,
               "drought": 1, "rain": 1, "heat": 1, "storm": 3}
# A separate, tighter cap for the lowest severity. On a quiet week the
# catalogues fill up with small distant events, and a list of nine of them
# hides the two that matter.
HAZARD_LOW_CAP = 2

_FIRMS_CACHE: dict[str, list[dict]] = {}


def _get(url: str, parse_json: bool = True):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        body = r.read()
    return json.loads(body) if parse_json else body.decode("utf-8", "ignore")


def iso_utc(stamp):
    """An RFC 2822 date, as the RSS feeds publish it, turned into plain ISO UTC.

    Two feeds here are RSS, which dates items like "Thu, 19 Nov 2026 03:26:11
    -0400". The rest of the file is ISO, so the whole hazard list should be ISO
    too and the browser should never have to guess a format. If the string will
    not parse it is returned untouched rather than dropped.
    """
    if not stamp:
        return None
    try:
        return (email.utils.parsedate_to_datetime(stamp)
                .astimezone(dt.timezone.utc).isoformat(timespec="minutes"))
    except (TypeError, ValueError):
        return stamp


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def bearing_deg(lat1, lon1, lat2, lon2):
    """Compass bearing from point 1 to point 2, degrees clockwise from north."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def compass(deg):
    names = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
             "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
    return names[int((deg % 360) / 22.5 + 0.5) % 16]


def angular_gap(a, b):
    """Smallest angle between two bearings, in degrees."""
    return abs((a - b + 180) % 360 - 180)


# ----------------------------------------------------------------- weather
def weather(lat, lon):
    q = urllib.parse.urlencode({
        "latitude": round(lat, 4), "longitude": round(lon, 4),
        "hourly": "temperature_2m,relative_humidity_2m,precipitation,"
                  "wind_speed_10m,wind_direction_10m",
        "daily": "precipitation_sum,et0_fao_evapotranspiration,temperature_2m_max,"
                 "wind_speed_10m_max,wind_direction_10m_dominant,wind_gusts_10m_max",
        "past_days": 14, "forecast_days": 7, "timezone": "Asia/Jakarta",
    })
    j = _get("https://api.open-meteo.com/v1/forecast?" + q)
    daily = j["daily"]
    today = dt.date.today().isoformat()
    idx = daily["time"].index(today) if today in daily["time"] else len(daily["time"]) // 2

    # Water balance over the past fortnight. Rain minus reference crop water
    # demand is the simplest honest statement of whether the field has been
    # gaining or losing water, and both terms come straight from the API.
    rain14 = sum(v for v in daily["precipitation_sum"][:idx + 1] if v is not None)
    et14 = sum(v for v in daily["et0_fao_evapotranspiration"][:idx + 1] if v is not None)

    return {
        "source": "Open-Meteo forecast API",
        "units": {k: v for k, v in j.get("daily_units", {}).items()},
        "today_index": idx,
        "dates": daily["time"],
        "precipitation_mm": daily["precipitation_sum"],
        "et0_mm": daily["et0_fao_evapotranspiration"],
        "temp_max_c": daily["temperature_2m_max"],
        "wind_max_kmh": daily["wind_speed_10m_max"],
        "wind_gust_max_kmh": daily.get("wind_gusts_10m_max"),
        "wind_dir_deg": daily["wind_direction_10m_dominant"],
        "wind_dir_compass": [compass(d) if d is not None else None
                             for d in daily["wind_direction_10m_dominant"]],
        "past14_rain_mm": round(rain14, 1),
        "past14_et0_mm": round(et14, 1),
        "past14_balance_mm": round(rain14 - et14, 1),
        "balance_note": ("Rainfall minus reference crop water demand over the past 14 days. "
                         "A negative balance is water the irrigation system has to supply."),
    }


# ------------------------------------------------------------- air quality
def air_quality(lat, lon):
    q = urllib.parse.urlencode({
        "latitude": round(lat, 4), "longitude": round(lon, 4),
        "hourly": "pm2_5,pm10,dust,aerosol_optical_depth,carbon_monoxide",
        "past_days": 7, "forecast_days": 3, "timezone": "Asia/Jakarta",
    })
    j = _get("https://air-quality-api.open-meteo.com/v1/air-quality?" + q)
    h = j["hourly"]
    now = dt.datetime.now().strftime("%Y-%m-%dT%H:00")
    idx = h["time"].index(now) if now in h["time"] else len(h["time"]) // 2

    def latest(name):
        vals = [v for v in h.get(name, [])[:idx + 1] if v is not None]
        return round(vals[-1], 1) if vals else None

    def peak_ahead(name):
        vals = [v for v in h.get(name, [])[idx:] if v is not None]
        return round(max(vals), 1) if vals else None

    pm25 = latest("pm2_5")
    return {
        "source": "Open-Meteo air quality API, Copernicus CAMS global model",
        "times": h["time"], "index_now": idx,
        "pm2_5": h["pm2_5"], "pm10": h["pm10"], "dust": h.get("dust"),
        "aerosol_optical_depth": h.get("aerosol_optical_depth"),
        "carbon_monoxide": h.get("carbon_monoxide"),
        "pm2_5_now": pm25, "pm10_now": latest("pm10"), "dust_now": latest("dust"),
        "pm2_5_peak_forecast": peak_ahead("pm2_5"),
        "who_pm2_5_guideline": WHO_PM25_24H, "who_pm10_guideline": WHO_PM10_24H,
        "pm2_5_vs_who": None if pm25 is None else round(pm25 / WHO_PM25_24H, 2),
        "note": ("Particulate concentrations are modelled by Copernicus CAMS, which already "
                 "includes emissions from active fires and their transport. They are not "
                 "derived from the fire list below."),
    }


# ------------------------------------------------------------------ fires
FIRMS_URL = ("https://firms.modaps.eosdis.nasa.gov/data/active_fire/"
             "noaa-20-viirs-c2/csv/J1_VIIRS_C2_SouthEast_Asia_24h.csv")


def firms_rows():
    """The FIRMS 24-hour South East Asia file, fetched once per run.

    Both the fire panel and the volcano thermal cross-check read it, and
    downloading a 360 kB file twice would be rude to a public service.
    """
    if "rows" not in _FIRMS_CACHE:
        text = _get(FIRMS_URL, parse_json=False)
        _FIRMS_CACHE["rows"] = list(csv.DictReader(io.StringIO(text)))
    return _FIRMS_CACHE["rows"]


def fires(lat, lon, wind_from_deg):
    """Active fire detections, with true distance and bearing from the study area.

    Whether a fire is upwind is a real geometric test against the reported wind
    direction, not an estimate of how much smoke arrives.
    """
    rows = firms_rows()

    out, regions = [], {}
    for r in rows:
        try:
            flat, flon = float(r["latitude"]), float(r["longitude"])
            frp = float(r.get("frp") or 0)
        except (TypeError, ValueError):
            continue
        d = haversine_km(lat, lon, flat, flon)
        if d > FIRE_RADIUS_KM:
            continue
        b = bearing_deg(lat, lon, flat, flon)
        # Wind direction is reported as the direction the wind comes FROM, so a
        # fire lying in that direction is upwind of us.
        upwind = wind_from_deg is not None and angular_gap(b, wind_from_deg) <= 45
        out.append({"lat": round(flat, 4), "lon": round(flon, 4),
                    "distance_km": round(d, 1), "bearing_deg": round(b, 1),
                    "bearing": compass(b), "frp_mw": round(frp, 1),
                    "confidence": r.get("confidence"), "upwind": upwind,
                    "acq_date": r.get("acq_date"), "acq_time": r.get("acq_time")})
        key = compass(b)
        regions[key] = regions.get(key, 0) + 1

    out.sort(key=lambda f: f["distance_km"])
    upwind_n = sum(1 for f in out if f["upwind"])
    return {
        "source": "NASA FIRMS, VIIRS NOAA-20 near real time, past 24 hours",
        "search_radius_km": FIRE_RADIUS_KM,
        "detections_in_radius": len(out),
        "upwind_detections": upwind_n,
        "nearest_km": out[0]["distance_km"] if out else None,
        "total_frp_mw": round(sum(f["frp_mw"] for f in out), 1),
        "upwind_frp_mw": round(sum(f["frp_mw"] for f in out if f["upwind"]), 1),
        "by_bearing": dict(sorted(regions.items(), key=lambda kv: -kv[1])),
        "nearest": out[:400],
        "note": ("Upwind means the fire lies within 45 degrees of the direction the wind is "
                 "coming from. That is a geometric fact about where the fire is, not an "
                 "estimate of how much of its smoke arrives here."),
    }


# ------------------------------------------------------------ earthquakes
def earthquakes(lat, lon):
    start = (dt.date.today() - dt.timedelta(days=QUAKE_DAYS)).isoformat()
    q = urllib.parse.urlencode({
        "format": "geojson", "latitude": round(lat, 4), "longitude": round(lon, 4),
        "maxradiuskm": QUAKE_RADIUS_KM, "minmagnitude": QUAKE_MIN_MAG,
        "starttime": start, "orderby": "magnitude", "limit": 200,
    })
    j = _get("https://earthquake.usgs.gov/fdsnws/event/1/query?" + q)
    evs = []
    for f in j.get("features", []):
        p, c = f["properties"], f["geometry"]["coordinates"]
        d = haversine_km(lat, lon, c[1], c[0])
        evs.append({
            "magnitude": p.get("mag"), "place": p.get("place"),
            "time_utc": dt.datetime.fromtimestamp(p["time"] / 1000, dt.timezone.utc)
                          .isoformat(timespec="minutes") if p.get("time") else None,
            "depth_km": round(c[2], 1) if len(c) > 2 and c[2] is not None else None,
            # Epicentre kept so the unified hazard list can plot the event.
            "lat": round(c[1], 4), "lon": round(c[0], 4),
            "distance_km": round(d, 1), "bearing": compass(bearing_deg(lat, lon, c[1], c[0])),
            # Shaking intensity only where USGS publishes it. We do not estimate it.
            "usgs_mmi": p.get("mmi"), "usgs_alert": p.get("alert"),
            "url": p.get("url"),
        })
    evs.sort(key=lambda e: e["distance_km"])
    felt = [e for e in evs if e["usgs_mmi"] is not None]
    return {
        "source": "USGS FDSN event catalogue",
        "window_days": QUAKE_DAYS, "radius_km": QUAKE_RADIUS_KM,
        "min_magnitude": QUAKE_MIN_MAG,
        "count": len(evs),
        "largest_magnitude": max((e["magnitude"] for e in evs if e["magnitude"]), default=None),
        "nearest_km": evs[0]["distance_km"] if evs else None,
        "events": evs[:40],
        "note": ("Shaking intensity is shown only where USGS publishes a ShakeMap value for "
                 "the study area. We do not estimate intensity from magnitude and distance."),
    }


# =========================================================================
#                          UNIFIED HAZARD RECORDS
#
# One shape for every hazard, so one panel can draw them all:
#   type, severity, title, distance_km, bearing, when, value, unit,
#   source, url, lat, lon
# plus severity_rank for sorting and severity_rule naming the rule that set
# the severity. Extra per-type detail goes in `detail`.
# =========================================================================
def _rec(kind, severity, rule, title, when, value, unit, source, url,
         lat, lon, farm_lat, farm_lon, detail=None):
    """Assemble one hazard record. Distance and bearing are computed, never typed."""
    if lat is None or lon is None:
        d, brg, brg_deg = None, None, None
    else:
        d = round(haversine_km(farm_lat, farm_lon, lat, lon), 1)
        if d == 0.0:
            # A hazard measured at the farm itself has no direction. atan2(0, 0)
            # would quietly return north, which would be a made up fact.
            brg, brg_deg = None, None
        else:
            brg_deg = bearing_deg(farm_lat, farm_lon, lat, lon)
            brg = compass(brg_deg)
            brg_deg = round(brg_deg, 1)
    return {
        "type": kind,
        "severity": severity,
        "severity_rank": SEVERITY_RANK[severity],
        "severity_rule": rule,
        "title": title,
        "distance_km": d,
        "bearing": brg,
        "bearing_deg": brg_deg,
        "when": when,
        "value": value,
        "unit": unit,
        "source": source,
        "url": url,
        "lat": None if lat is None else round(lat, 4),
        "lon": None if lon is None else round(lon, 4),
        "detail": detail or {},
    }


# ---------------------------------------------------------- river flooding
def _gumbel_return_levels(annual_maxima, periods):
    """Gumbel return levels fitted by the method of L-moments.

    This is the method GloFAS uses for its 2, 5 and 20 year flood thresholds.
    For a sample sorted ascending, the first two L-moments are

        l1 = mean(x)
        l2 = 2 * (1/n) * sum_i ((i-1)/(n-1)) * x_i   -   l1

    and the Gumbel parameters follow as

        scale    a = l2 / ln(2)
        location u = l1 - gamma * a           (gamma = 0.5772..., Euler-Mascheroni)

    so the level exceeded once every T years is

        q(T) = u - a * ln(-ln(1 - 1/T))
    """
    x = sorted(float(v) for v in annual_maxima)
    n = len(x)
    if n < 10:
        return None
    l1 = sum(x) / n
    b1 = sum(((i) / (n - 1)) * v for i, v in enumerate(x)) / n
    l2 = 2 * b1 - l1
    if l2 <= 0:
        return None
    a = l2 / math.log(2.0)
    u = l1 - EULER_GAMMA * a
    return {int(T): u - a * math.log(-math.log(1 - 1.0 / T)) for T in periods}


def floods(lat, lon):
    """River discharge forecast against locally fitted GloFAS return levels.

    Severity rule `flood.return_period`
      extreme   peak forecast discharge at or above the 20 year return level
      high      at or above the 5 year return level
      moderate  at or above the 2 year return level
      (nothing emitted below the 2 year level, that is an ordinary river)
    """
    q = urllib.parse.urlencode({
        "latitude": round(lat, 4), "longitude": round(lon, 4),
        "daily": "river_discharge", "past_days": 7,
        "forecast_days": FLOOD_FORECAST_DAYS,
    })
    fc = _get("https://flood-api.open-meteo.com/v1/flood?" + q)

    qh = urllib.parse.urlencode({
        "latitude": round(lat, 4), "longitude": round(lon, 4),
        "daily": "river_discharge",
        "start_date": FLOOD_REF_START, "end_date": FLOOD_REF_END,
    })
    hist = _get("https://flood-api.open-meteo.com/v1/flood?" + qh)

    # Annual maxima of the reanalysis. Only years with a full record count.
    by_year: dict[str, list[float]] = {}
    for d, v in zip(hist["daily"]["time"], hist["daily"]["river_discharge"]):
        if v is not None:
            by_year.setdefault(d[:4], []).append(v)
    maxima = {y: max(vs) for y, vs in by_year.items() if len(vs) >= 360}
    levels = _gumbel_return_levels(maxima.values(), FLOOD_RETURN_PERIODS)

    times = fc["daily"]["time"]
    disch = fc["daily"]["river_discharge"]
    today = dt.date.today().isoformat()
    ahead = [(d, v) for d, v in zip(times, disch) if v is not None and d >= today]
    now = next((v for d, v in zip(times, disch) if d == today and v is not None), None)
    peak_date, peak = (max(ahead, key=lambda p: p[1]) if ahead else (None, None))

    # The API labels discharge "m3/s" using a superscript three. Everything else
    # in this project sticks to plain keyboard characters, so it is normalised
    # here rather than left for the browser to deal with.
    unit = (fc.get("daily_units", {}).get("river_discharge") or "m3/s")
    unit = unit.replace("\u00b3", "3")   # the superscript three, as an escape

    out = {
        "source": "Open-Meteo flood API, GloFAS forecast and reanalysis",
        "url": "https://open-meteo.com/en/docs/flood-api",
        "unit": unit,
        "dates": times, "river_discharge": disch,
        "discharge_now_m3s": None if now is None else round(now, 1),
        "peak_forecast_m3s": None if peak is None else round(peak, 1),
        "peak_forecast_date": peak_date,
        "reference_period": f"{FLOOD_REF_START[:4]} to {FLOOD_REF_END[:4]}",
        "reference_years_used": len(maxima),
        "return_levels_m3s": None if levels is None else
            {str(k): round(v, 1) for k, v in levels.items()},
        "method": ("Return levels come from a Gumbel distribution fitted to the annual "
                   "maximum discharge of the GloFAS reanalysis for this river cell by "
                   "the method of L-moments, which is the method GloFAS itself uses for "
                   "its 2, 5 and 20 year flood thresholds."),
        "hazards": [],
    }
    if levels is None or peak is None:
        out["note"] = ("Not enough complete reanalysis years to fit return levels, so no "
                       "flood severity is reported.")
        return out

    if peak >= levels[20]:
        sev, band = "extreme", "20 year"
    elif peak >= levels[5]:
        sev, band = "high", "5 year"
    elif peak >= levels[2]:
        sev, band = "moderate", "2 year"
    else:
        out["note"] = (f"Peak forecast discharge {round(peak, 1)} m3/s is below the 2 year "
                       f"return level {round(levels[2], 1)} m3/s, so no flood is listed.")
        return out

    out["hazards"].append(_rec(
        "flood", sev, "flood.return_period",
        f"River discharge reaching the {band} flood level",
        peak_date, round(peak, 1), out["unit"],
        out["source"], out["url"], lat, lon, lat, lon,
        detail={"return_level_band": band,
                "return_levels_m3s": out["return_levels_m3s"],
                "discharge_now_m3s": out["discharge_now_m3s"]}))
    return out


# ----------------------------------------------------------------- drought
def drought(lat, lon):
    """Rainfall deficit against the 1991-2020 normal for the same calendar days.

    The formula, in full. Let W be the DROUGHT_WINDOW_DAYS calendar days ending
    on the last day the ERA5 archive reports for this point. For each reference
    year y in 1991-2020 take the same month-and-day window and total its daily
    rainfall, giving R_y. Then

        mean m   = mean(R_y)
        stdev s  = sample standard deviation of R_y
        observed R
        anomaly  z = (R - m) / s
        percent of normal = 100 * R / m

    Severity rule `drought.wmo_spi_class`, using the class boundaries of the
    WMO Standardized Precipitation Index User Guide (WMO-No. 1090, Table 1):
      extreme   z <= -2.0
      high      -2.0 < z <= -1.5
      moderate  -1.5 < z <= -1.0
      low       -1.0 < z <= -0.5
      (nothing emitted above -0.5, which is inside WMO's "near normal" band)

    z is a Gaussian standardised anomaly, not a gamma-fitted SPI. It is in the
    same units, standard deviations, which is why the same boundaries apply.
    """
    today = dt.date.today()
    q = urllib.parse.urlencode({
        "latitude": round(lat, 4), "longitude": round(lon, 4),
        "daily": "precipitation_sum", "timezone": "Asia/Jakarta",
        "start_date": (today - dt.timedelta(days=DROUGHT_WINDOW_DAYS + 10)).isoformat(),
        "end_date": today.isoformat(),
    })
    recent = _get("https://archive-api.open-meteo.com/v1/archive?" + q)
    pairs = [(d, v) for d, v in zip(recent["daily"]["time"],
                                    recent["daily"]["precipitation_sum"]) if v is not None]
    if len(pairs) < DROUGHT_WINDOW_DAYS:
        return {"source": "Open-Meteo archive API, ERA5",
                "note": "The archive returned fewer days than the window needs.",
                "hazards": []}
    window = pairs[-DROUGHT_WINDOW_DAYS:]
    observed = sum(v for _, v in window)
    end = dt.date.fromisoformat(window[-1][0])
    start = dt.date.fromisoformat(window[0][0])

    qc = urllib.parse.urlencode({
        "latitude": round(lat, 4), "longitude": round(lon, 4),
        "daily": "precipitation_sum", "timezone": "Asia/Jakarta",
        "start_date": f"{DROUGHT_REF_FIRST_YEAR - 1}-01-01",
        "end_date": f"{DROUGHT_REF_LAST_YEAR}-12-31",
    })
    clim = _get("https://archive-api.open-meteo.com/v1/archive?" + qc)
    by_day = dict(zip(clim["daily"]["time"], clim["daily"]["precipitation_sum"]))

    totals = {}
    for y in range(DROUGHT_REF_FIRST_YEAR, DROUGHT_REF_LAST_YEAR + 1):
        try:
            y_end = end.replace(year=y)
        except ValueError:          # 29 February in a non-leap reference year
            y_end = end.replace(year=y, day=28)
        days = [by_day.get((y_end - dt.timedelta(days=k)).isoformat())
                for k in range(DROUGHT_WINDOW_DAYS)]
        if all(v is not None for v in days):
            totals[y] = round(sum(days), 1)

    out = {
        "source": "Open-Meteo archive API, ERA5 reanalysis",
        "url": "https://open-meteo.com/en/docs/historical-weather-api",
        "window_days": DROUGHT_WINDOW_DAYS,
        "window_start": start.isoformat(), "window_end": end.isoformat(),
        "observed_rain_mm": round(observed, 1),
        "reference_period": f"{DROUGHT_REF_FIRST_YEAR}-{DROUGHT_REF_LAST_YEAR}",
        "reference_years_used": len(totals),
        "reference_totals_mm": totals,
        "formula": ("z = (observed 90 day rainfall - mean of the same 90 calendar days "
                    "over 1991-2020) / standard deviation of those 30 yearly totals. "
                    "Percent of normal = 100 * observed / mean."),
        "severity_boundaries": {"moderate": DROUGHT_Z_MODERATE,
                                "high": DROUGHT_Z_SEVERE,
                                "extreme": DROUGHT_Z_EXTREME,
                                "watch": DROUGHT_Z_WATCH},
        "hazards": [],
    }
    if len(totals) < 20:
        out["note"] = "Fewer than 20 complete reference years, so no drought index is reported."
        return out

    vals = list(totals.values())
    mean = statistics.mean(vals)
    sd = statistics.stdev(vals)
    out["normal_rain_mm"] = round(mean, 1)
    out["reference_stdev_mm"] = round(sd, 1)
    out["percent_of_normal"] = None if mean == 0 else round(100 * observed / mean, 1)
    out["anomaly_z"] = None if sd == 0 else round((observed - mean) / sd, 2)
    out["deficit_mm"] = round(observed - mean, 1)

    z = out["anomaly_z"]
    if z is None:
        out["note"] = "The reference totals have no spread, so no anomaly can be formed."
        return out
    if z <= DROUGHT_Z_EXTREME:
        sev = "extreme"
    elif z <= DROUGHT_Z_SEVERE:
        sev = "high"
    elif z <= DROUGHT_Z_MODERATE:
        sev = "moderate"
    elif z <= DROUGHT_Z_WATCH:
        sev = "low"
    else:
        out["note"] = (f"Rainfall anomaly z = {z}, inside the WMO near normal band, "
                       "so no drought is listed.")
        return out

    out["hazards"].append(_rec(
        "drought", sev, "drought.wmo_spi_class",
        f"Rainfall over the past {DROUGHT_WINDOW_DAYS} days is "
        f"{out['percent_of_normal']} percent of normal",
        end.isoformat(), out["percent_of_normal"], "percent of normal",
        out["source"], out["url"], lat, lon, lat, lon,
        detail={"observed_rain_mm": out["observed_rain_mm"],
                "normal_rain_mm": out["normal_rain_mm"],
                "deficit_mm": out["deficit_mm"],
                "anomaly_z": z,
                "window": f"{start.isoformat()} to {end.isoformat()}",
                "reference_period": out["reference_period"]}))
    return out


# ---------------------------------------------------------------- volcanoes
def volcanoes(lat, lon):
    """The Smithsonian and USGS Weekly Volcanic Activity Report.

    Each report line already carries the Global Volcanism Program's own status
    phrase, and we use that phrase rather than reading the prose. The phrases
    the feed uses are New Eruptive Activity, New Unrest, Continuing Eruptive
    Activity, Ongoing Activity and Other Observations.

    Severity rule `volcano.gvp_status_distance`
      extreme   new eruptive activity within 100 km
      high      any eruptive activity within 300 km, or new eruptive activity
                within the whole search radius
      moderate  any eruptive activity within the search radius, or new unrest
                within 300 km
      low       anything else the report lists inside the search radius

    `value` is an independent cross-check, not a GVP number. It counts NASA
    FIRMS VIIRS thermal detections of the past 24 hours within 10 km of the
    summit. It is None, and shown as a dash, for volcanoes outside the area
    the FIRMS file we download covers.
    """
    xml = _get("https://volcano.si.edu/news/WeeklyVolcanoRSS.xml", parse_json=False)
    items = re.findall(r"<item>(.*?)</item>", xml, re.S)

    try:
        pts = [(float(r["latitude"]), float(r["longitude"]))
               for r in firms_rows()
               if r.get("latitude") and r.get("longitude")]
    except Exception:
        pts = None

    recs, listed = [], []
    for it in items:
        mt = re.search(r"<title>(.*?)</title>", it, re.S)
        mp = re.search(r"<georss:point>\s*([-\d.]+)\s+([-\d.]+)\s*</georss:point>", it)
        if not mt or not mp:
            continue
        title = re.sub(r"\s+", " ", mt.group(1)).strip()
        vlat, vlon = float(mp.group(1)), float(mp.group(2))
        d = haversine_km(lat, lon, vlat, vlon)
        name = title.split("(")[0].strip()
        country = (re.search(r"\((.*?)\)", title) or [None, ""])[1]
        status = title.split(" - ")[-1].strip() if " - " in title else ""
        low = status.lower()
        erupting = "eruptive activity" in low or "ongoing activity" in low
        new_erupt = "new eruptive activity" in low
        unrest = "unrest" in low
        link = (re.search(r"<link>(.*?)</link>", it) or [None, ""])[1].strip()
        pub = (re.search(r"<pubDate>(.*?)</pubDate>", it) or [None, ""])[1].strip()

        listed.append({"name": name, "country": country, "status": status,
                       "lat": round(vlat, 4), "lon": round(vlon, 4),
                       "distance_km": round(d, 1),
                       "bearing": compass(bearing_deg(lat, lon, vlat, vlon))})
        if d > VOLCANO_RADIUS_KM:
            continue

        hot = None
        if pts is not None and d <= FIRE_RADIUS_KM:
            hot = sum(1 for (a, b) in pts
                      if haversine_km(vlat, vlon, a, b) <= VOLCANO_THERMAL_KM)

        if new_erupt and d <= VOLCANO_NEAR_KM:
            sev = "extreme"
        elif (erupting and d <= VOLCANO_REGIONAL_KM) or new_erupt:
            sev = "high"
        elif erupting or (unrest and d <= VOLCANO_REGIONAL_KM):
            sev = "moderate"
        else:
            sev = "low"

        recs.append(_rec(
            "volcano", sev, "volcano.gvp_status_distance",
            f"{name} volcano, {status}" if status else f"{name} volcano",
            iso_utc(pub), hot,
            None if hot is None else "VIIRS hot spots within 10 km of the summit",
            "Smithsonian / USGS Weekly Volcanic Activity Report",
            link or "https://volcano.si.edu/reports_weekly.cfm",
            vlat, vlon, lat, lon,
            detail={"volcano": name, "country": country, "gvp_status": status,
                    "thermal_check": ("NASA FIRMS VIIRS, past 24 hours, within "
                                      f"{VOLCANO_THERMAL_KM} km"
                                      if hot is not None else
                                      "outside the area of the FIRMS file we download")}))

    listed.sort(key=lambda v: v["distance_km"])
    recs.sort(key=lambda r: (-r["severity_rank"], r["distance_km"]))
    return {
        "source": "Smithsonian / USGS Weekly Volcanic Activity Report, RSS",
        "url": "https://volcano.si.edu/reports_weekly.cfm",
        "search_radius_km": VOLCANO_RADIUS_KM,
        "reported_worldwide": len(listed),
        "in_radius": len(recs),
        "nearest_km": listed[0]["distance_km"] if listed else None,
        "nearest_name": listed[0]["name"] if listed else None,
        "reported": listed[:30],
        "note": ("Status comes from the report's own wording, not from our reading of the "
                 "prose. The hot spot count is an independent NASA FIRMS cross-check and "
                 "is blank where the FIRMS file we download does not reach the volcano."),
        "hazards": recs,
    }


# --------------------------------------------------- GDACS reported events
def gdacs(lat, lon):
    """GDACS, the EC Joint Research Centre global disaster alert feed.

    The JSON endpoint at /gdacsapi/api/events/geteventlist/MAP answers HTTP 400
    without an `eventtype` parameter, and with one it serves a single type per
    request and often times out for DR and WF. The RSS feed at /xml/rss.xml
    returns every current event in one request, so we use that.

    Severity rule `gdacs.alert_level`
      extreme   GDACS alert level Red
      high      GDACS alert level Orange
      moderate  GDACS alert level Green within 500 km of the farm
      (green notices farther away are not listed at all)

    Earthquake and wildfire notices are dropped because USGS and NASA FIRMS
    give us the same events from the primary catalogues.
    """
    xml = _get("https://www.gdacs.org/xml/rss.xml", parse_json=False)
    items = re.findall(r"<item>(.*?)</item>", xml, re.S)

    def tag(block, name):
        m = re.search(r"<" + name + r"[^>]*>(.*?)</" + name + r">", block, re.S)
        return re.sub(r"\s+", " ", m.group(1)).strip() if m else None

    recs, seen = [], []
    for it in items:
        etype = tag(it, "gdacs:eventtype")
        alert = (tag(it, "gdacs:alertlevel") or "").strip()
        mp = re.search(r"<georss:point>\s*([-\d.]+)\s+([-\d.]+)\s*</georss:point>", it)
        if not etype or not mp:
            continue
        elat, elon = float(mp.group(1)), float(mp.group(2))
        d = haversine_km(lat, lon, elat, elon)
        seen.append({"eventtype": etype, "alert": alert,
                     "country": tag(it, "gdacs:country"),
                     "distance_km": round(d, 1)})
        kind = GDACS_TYPE_MAP.get(etype)
        if kind is None or d > GDACS_RADIUS_KM:
            continue
        if alert == "Red":
            sev = "extreme"
        elif alert == "Orange":
            sev = "high"
        elif alert == "Green" and d <= GDACS_GREEN_KM:
            sev = "moderate"
        else:
            continue

        sm = re.search(r'<gdacs:severity unit="([^"]*)" value="([^"]*)">(.*?)</gdacs:severity>',
                       it, re.S)
        unit = sm.group(1) if sm else None
        try:
            value = float(sm.group(2)) if sm and sm.group(2) not in ("", None) else None
        except ValueError:
            value = None
        recs.append(_rec(
            kind, sev, "gdacs.alert_level",
            tag(it, "title") or f"GDACS {etype} event",
            iso_utc(tag(it, "gdacs:fromdate") or tag(it, "pubDate")),
            value, unit or None,
            "GDACS, EC Joint Research Centre",
            tag(it, "link") or "https://www.gdacs.org/",
            elat, elon, lat, lon,
            detail={"gdacs_event_type": etype, "gdacs_alert_level": alert,
                    "country": tag(it, "gdacs:country"),
                    "people_affected": tag(it, "gdacs:population"),
                    "severity_text": sm.group(3).strip() if sm else None}))

    recs.sort(key=lambda r: (-r["severity_rank"], r["distance_km"]))
    by_type: dict[str, int] = {}
    for s in seen:
        by_type[s["eventtype"]] = by_type.get(s["eventtype"], 0) + 1
    return {
        "source": "GDACS RSS feed, EC Joint Research Centre",
        "url": "https://www.gdacs.org/xml/rss.xml",
        "licence": "European Union, CC BY 4.0, credit to GDACS",
        "events_worldwide": len(seen),
        "by_event_type": dict(sorted(by_type.items())),
        "radius_km": GDACS_RADIUS_KM, "green_radius_km": GDACS_GREEN_KM,
        "in_radius": len(recs),
        "dropped_types": ["EQ", "WF"],
        "note": ("The GDACS JSON endpoint needs one request per event type and times out "
                 "for drought and wildfire, so the RSS feed is used instead. Earthquake "
                 "and wildfire notices are dropped because USGS and NASA FIRMS already "
                 "give us those events from the primary catalogues."),
        "hazards": recs,
    }


# --------------------------------- heavy rain, extreme heat, strong wind
def weather_hazards(w, lat, lon):
    """Rain, heat and wind warnings read off the Open-Meteo forecast.

    Only the days from today onward are considered, because a warning about
    last week is not a warning.

    Severity rule `rain.bmkg_daily_class`, millimetres in one day
      extreme   a forecast day at or above 150 mm, BMKG hujan ekstrem
      high      at or above 100 mm, BMKG hujan sangat lebat
      moderate  at or above 50 mm, BMKG hujan lebat
      (nothing emitted below 50 mm)

    Severity rule `heat.rice_sterility_35c`, days at or above 35 C
      extreme   5 or more forecast days, the duration Satake and Yoshida give
                for outright sterility
      high      2 to 4 forecast days
      moderate  1 forecast day
      (nothing emitted if no day reaches 35 C)

    Severity rule `wind.beaufort`, strongest forecast gust
      extreme   at or above 88 km/h, Beaufort force 10, storm
      high      at or above 62 km/h, Beaufort force 8, gale
      moderate  at or above 40 km/h, Beaufort force 6, strong breeze
      (nothing emitted below force 6)
    """
    src = "Open-Meteo forecast API"
    url = "https://open-meteo.com/en/docs"
    today = dt.date.today().isoformat()
    dates = w.get("dates") or []
    ahead = [i for i, d in enumerate(dates) if d >= today]
    out = {"source": src, "url": url, "from_date": today, "hazards": [],
           "thresholds": {
               "rain_mm_day": {"moderate": RAIN_HEAVY_MM, "high": RAIN_VERY_HEAVY_MM,
                               "extreme": RAIN_EXTREME_MM},
               "heat_c": HEAT_STERILITY_C, "heat_extreme_days": HEAT_STERILITY_DAYS,
               "gust_kmh": {"moderate": WIND_F6_KMH, "high": WIND_F8_KMH,
                            "extreme": WIND_F10_KMH}}}
    if not ahead:
        out["note"] = "The forecast holds no days from today onward."
        return out

    def pick(name):
        series = w.get(name) or []
        vals = [(dates[i], series[i]) for i in ahead
                if i < len(series) and series[i] is not None]
        return max(vals, key=lambda p: p[1]) if vals else (None, None)

    # ---- heavy rain
    rd, rv = pick("precipitation_mm")
    if rv is not None and rv >= RAIN_HEAVY_MM:
        if rv >= RAIN_EXTREME_MM:
            sev, band = "extreme", "hujan ekstrem, extreme rain"
        elif rv >= RAIN_VERY_HEAVY_MM:
            sev, band = "high", "hujan sangat lebat, very heavy rain"
        else:
            sev, band = "moderate", "hujan lebat, heavy rain"
        out["hazards"].append(_rec(
            "rain", sev, "rain.bmkg_daily_class",
            f"Heavy rain forecast, {round(rv, 1)} mm in one day",
            rd, round(rv, 1), "mm in one day", src, url, lat, lon, lat, lon,
            detail={"bmkg_class": band, "date": rd,
                    "class_boundaries_mm": out["thresholds"]["rain_mm_day"]}))

    # ---- extreme heat
    temps = w.get("temp_max_c") or []
    hot = [(dates[i], temps[i]) for i in ahead
           if i < len(temps) and temps[i] is not None and temps[i] >= HEAT_STERILITY_C]
    if hot:
        n = len(hot)
        sev = ("extreme" if n >= HEAT_STERILITY_DAYS else "high" if n >= 2 else "moderate")
        hd, hv = max(hot, key=lambda p: p[1])
        out["hazards"].append(_rec(
            "heat", sev, "heat.rice_sterility_35c",
            f"{n} day{'s' if n > 1 else ''} at or above {HEAT_STERILITY_C} C, "
            f"peak {round(hv, 1)} C",
            hd, round(hv, 1), "C", src, url, lat, lon, lat, lon,
            detail={"days_at_or_above_35c": n, "peak_date": hd,
                    "dates": [d for d, _ in hot],
                    "threshold_c": HEAT_STERILITY_C,
                    "basis": ("Satake and Yoshida 1978, quoted by Jagadish, Craufurd and "
                              "Wheeler 2007, Journal of Experimental Botany 58(7) 1627")}))

    # ---- strong wind, gusts if the API gave them, otherwise mean wind
    gd, gv = pick("wind_gust_max_kmh")
    measure = "gust"
    if gv is None:
        gd, gv = pick("wind_max_kmh")
        measure = "mean wind"
    if gv is not None and gv >= WIND_F6_KMH:
        if gv >= WIND_F10_KMH:
            sev, force = "extreme", "Beaufort force 10, storm"
        elif gv >= WIND_F8_KMH:
            sev, force = "high", "Beaufort force 8, gale"
        else:
            sev, force = "moderate", "Beaufort force 6, strong breeze"
        out["hazards"].append(_rec(
            "storm", sev, "wind.beaufort",
            f"Strong wind forecast, {round(gv, 1)} km/h {measure}",
            gd, round(gv, 1), "km/h", src, url, lat, lon, lat, lon,
            detail={"beaufort": force, "measure": measure, "date": gd,
                    "force_boundaries_kmh": out["thresholds"]["gust_kmh"]}))
    return out


# --------------------------------------------- fire and earthquake records
def fire_hazards(fr, lat, lon):
    """Fire records for the unified list, built from the fire panel's own data.

    Severity rule `fire.proximity_upwind`
      extreme   a detection within 5 km, a fire at the edge of the field
      high      within 25 km and upwind
      moderate  within 25 km, or within 100 km and upwind
      low       any other detection inside the search radius

    This is a geometric proximity rule and nothing more. How much of a fire's
    smoke reaches this field is a dispersion problem we do not model, which is
    why the air quality panel reads particulate concentrations from Copernicus
    instead of estimating them from these distances.
    """
    recs = []
    for f in (fr.get("nearest") or []):
        d, up = f["distance_km"], bool(f.get("upwind"))
        if d <= FIRE_AT_FIELD_KM:
            sev = "extreme"
        elif d <= FIRE_CLOSE_KM and up:
            sev = "high"
        elif d <= FIRE_CLOSE_KM or (d <= FIRE_REGIONAL_KM and up):
            sev = "moderate"
        else:
            sev = "low"
        when = None
        if f.get("acq_date"):
            tm = str(f.get("acq_time") or "").zfill(4)
            when = f"{f['acq_date']}T{tm[:2]}:{tm[2:]}Z"
        recs.append(_rec(
            "fire", sev, "fire.proximity_upwind",
            "Fire burning upwind" if up else "Fire burning",
            when, f.get("frp_mw"), "MW of radiated heat",
            fr.get("source", "NASA FIRMS"),
            "https://firms.modaps.eosdis.nasa.gov/active_fire/",
            f["lat"], f["lon"], lat, lon,
            detail={"upwind": up, "confidence": f.get("confidence"),
                    "detections_in_radius": fr.get("detections_in_radius"),
                    "upwind_detections": fr.get("upwind_detections")}))
    recs.sort(key=lambda r: (-r["severity_rank"], r["distance_km"]))
    return recs


def quake_hazards(q, lat, lon):
    """Earthquake records for the unified list.

    Severity rule `earthquake.magnitude_distance`
      extreme   magnitude 6.0 or more within 100 km
      high      magnitude 6.0 or more within 300 km, or magnitude 5.0 or more
                within 100 km
      moderate  magnitude 5.0 or more within 300 km, or magnitude 6.0 or more
                beyond 300 km
      low       any other catalogued event

    This ranks events by how big and how close they were. It is NOT an estimate
    of how hard the ground shook at this field. Turning magnitude and distance
    into a shaking intensity needs a ground motion attenuation model, which we
    have not fitted, so where USGS publishes its own ShakeMap intensity we pass
    that value through untouched and where it does not we leave it blank.
    """
    cutoff = (dt.datetime.now(dt.timezone.utc)
              - dt.timedelta(days=QUAKE_HAZARD_DAYS)).isoformat(timespec="minutes")
    recs = []
    for e in (q.get("events") or []):
        if e.get("time_utc") and e["time_utc"] < cutoff:
            continue
        m, d = e.get("magnitude"), e.get("distance_km")
        if m is None or d is None:
            continue
        if m >= 6.0 and d <= QUAKE_NEAR_KM:
            sev = "extreme"
        elif (m >= 6.0 and d <= QUAKE_REGIONAL_KM) or (m >= 5.0 and d <= QUAKE_NEAR_KM):
            sev = "high"
        elif (m >= 5.0 and d <= QUAKE_REGIONAL_KM) or m >= 6.0:
            sev = "moderate"
        else:
            sev = "low"
        recs.append(_rec(
            "earthquake", sev, "earthquake.magnitude_distance",
            f"Earthquake, strength {m}", e.get("time_utc"), m, "magnitude",
            q.get("source", "USGS"),
            e.get("url") or "https://earthquake.usgs.gov/earthquakes/map/",
            e.get("lat"), e.get("lon"), lat, lon,
            detail={"place": e.get("place"), "depth_km": e.get("depth_km"),
                    "usgs_mmi": e.get("usgs_mmi"),
                    "usgs_alert": e.get("usgs_alert"),
                    "shaking_note": ("Shaking intensity is only shown where USGS "
                                     "publishes a ShakeMap value. We do not "
                                     "estimate it from magnitude and distance.")}))
    recs.sort(key=lambda r: (-r["severity_rank"], r["distance_km"]))
    return recs


# ------------------------------------------------- the unified hazard list
SEVERITY_RULES = {
    "fire.proximity_upwind": {
        "hazard": "fire",
        "rule": ("extreme if a detection is within 5 km; high if within 25 km and "
                 "upwind; moderate if within 25 km, or within 100 km and upwind; "
                 "low for any other detection inside the 1500 km search radius."),
        "basis": ("A geometric proximity rule we define and state. Upwind means the "
                  "fire lies within 45 degrees of the direction the wind comes from. "
                  "Smoke dispersion is not modelled."),
        "source": "NASA FIRMS VIIRS NOAA-20, past 24 hours",
    },
    "earthquake.magnitude_distance": {
        "hazard": "earthquake",
        "rule": ("extreme if magnitude 6.0 or more within 100 km; high if magnitude "
                 "6.0 or more within 300 km or magnitude 5.0 or more within 100 km; "
                 "moderate if magnitude 5.0 or more within 300 km or magnitude 6.0 "
                 "or more at any distance; low otherwise."),
        "basis": ("A magnitude and distance grid we define and state. It ranks events "
                  "by size and closeness and is not an estimate of shaking at the "
                  "field, which would need a ground motion model we have not fitted."),
        "source": "USGS FDSN event catalogue",
    },
    "flood.return_period": {
        "hazard": "flood",
        "rule": ("extreme if the peak 30 day forecast discharge reaches the 20 year "
                 "return level; high at the 5 year level; moderate at the 2 year "
                 "level; nothing listed below the 2 year level."),
        "basis": ("The 2, 5 and 20 year return levels GloFAS and GDACS use, refitted "
                  "here from the GloFAS reanalysis for this river cell with a Gumbel "
                  "distribution and the method of L-moments. Zsoter et al. 2020, "
                  "Journal of Flood Risk Management 13 e12658."),
        "source": "Open-Meteo flood API, GloFAS",
    },
    "volcano.gvp_status_distance": {
        "hazard": "volcano",
        "rule": ("extreme for new eruptive activity within 100 km; high for any "
                 "eruptive activity within 300 km or new eruptive activity anywhere "
                 "in the 1500 km radius; moderate for any eruptive activity in the "
                 "radius or new unrest within 300 km; low for anything else listed."),
        "basis": ("The Global Volcanism Program's own status phrase for the week, "
                  "combined with true great circle distance. We do not read the prose "
                  "and we do not model ashfall."),
        "source": "Smithsonian / USGS Weekly Volcanic Activity Report",
    },
    "drought.wmo_spi_class": {
        "hazard": "drought",
        "rule": ("extreme if the standardised 90 day rainfall anomaly z is -2.0 or "
                 "lower; high from -2.0 to -1.5; moderate from -1.5 to -1.0; low from "
                 "-1.0 to -0.5; nothing listed above -0.5."),
        "basis": ("Class boundaries from the WMO Standardized Precipitation Index User "
                  "Guide, WMO-No. 1090 (2012), Table 1. z = (observed 90 day rainfall "
                  "minus the 1991-2020 mean for the same 90 calendar days) divided by "
                  "the standard deviation of those 30 yearly totals. z is a Gaussian "
                  "standardised anomaly, not a gamma-fitted SPI."),
        "source": "Open-Meteo archive API, ERA5 reanalysis",
    },
    "rain.bmkg_daily_class": {
        "hazard": "rain",
        "rule": ("extreme at 150 mm or more in one forecast day; high at 100 mm or "
                 "more; moderate at 50 mm or more; nothing listed below 50 mm."),
        "basis": ("BMKG daily rainfall intensity classes. BMKG states directly that "
                  "rain above 150 mm per day is extreme (siaran pers, cuaca ekstrem "
                  "masih mengintai). The 50 and 100 mm boundaries are BMKG's published "
                  "classes as reproduced in its station climate bulletins; we could "
                  "not open a machine-readable BMKG page printing the whole table."),
        "source": "Open-Meteo forecast API against BMKG classes",
    },
    "heat.rice_sterility_35c": {
        "hazard": "heat",
        "rule": ("extreme if 5 or more forecast days reach 35 C; high if 2 to 4 days; "
                 "moderate if 1 day; nothing listed if no day reaches 35 C."),
        "basis": ("Rice spikelets held above 35 C at flowering set no seed, and about "
                  "five days of it sterilises the panicle. Satake and Yoshida 1978, "
                  "Japanese Journal of Crop Science 47 6-17, quoted by Jagadish, "
                  "Craufurd and Wheeler 2007, Journal of Experimental Botany 58(7) "
                  "1627-1635."),
        "source": "Open-Meteo forecast API",
    },
    "wind.beaufort": {
        "hazard": "storm",
        "rule": ("extreme at a forecast gust of 88 km/h or more, Beaufort force 10; "
                 "high at 62 km/h, force 8; moderate at 40 km/h, force 6; nothing "
                 "listed below force 6."),
        "basis": ("Beaufort wind force scale, force 6 from 22 knots, force 8 from 34 "
                  "knots, force 10 from 48 knots, converted at 1.852 km/h per knot and "
                  "rounded down. https://www.weather.gov/mfl/beaufort"),
        "source": "Open-Meteo forecast API",
    },
    "gdacs.alert_level": {
        "hazard": "flood, storm, drought, volcano",
        "rule": ("extreme for a GDACS red alert; high for orange; moderate for green "
                 "within 500 km; green alerts farther away are not listed."),
        "basis": ("GDACS publishes its own alert level for every event. We pass it "
                  "through and add only the distance filter."),
        "source": "GDACS RSS feed, EC Joint Research Centre",
    },
}


def build_hazards(out, lat, lon):
    """Merge every source into one severity ordered list in one shape."""
    groups: dict[str, list[dict]] = {}

    def add(recs):
        for r in recs:
            groups.setdefault(r["type"], []).append(r)

    if out.get("fires"):
        add(fire_hazards(out["fires"], lat, lon))
    if out.get("earthquakes"):
        add(quake_hazards(out["earthquakes"], lat, lon))
    for key in ("floods", "drought", "volcanoes", "gdacs", "weather_warnings"):
        block = out.get(key)
        if isinstance(block, dict):
            add(block.get("hazards") or [])

    counts = {k: len(v) for k, v in groups.items()}
    items = []
    for kind, recs in groups.items():
        recs.sort(key=lambda r: (-r["severity_rank"],
                                 r["distance_km"] if r["distance_km"] is not None else 1e9))
        cap = HAZARD_CAPS.get(kind, 3)
        kept, low_kept = [], 0
        for r in recs:
            if r["severity"] == "low":
                if low_kept >= HAZARD_LOW_CAP:
                    continue
                low_kept += 1
            kept.append(r)
            if len(kept) >= cap:
                break
        for r in kept:
            r["type_count"] = counts[kind]
            items.append(r)
    items.sort(key=lambda r: (-r["severity_rank"],
                              r["distance_km"] if r["distance_km"] is not None else 1e9))

    worst = items[0]["severity"] if items else None
    by_sev: dict[str, int] = {}
    for r in items:
        by_sev[r["severity"]] = by_sev.get(r["severity"], 0) + 1
    return {
        "generated_utc": out["generated_utc"],
        "centre": out["centre"],
        "count": len(items),
        "worst_severity": worst,
        "by_severity": by_sev,
        "by_type_total": counts,
        "caps_per_type": HAZARD_CAPS,
        "cap_per_type_low_severity": HAZARD_LOW_CAP,
        "severity_order": ["extreme", "high", "moderate", "low"],
        "record_shape": ["type", "severity", "title", "distance_km", "bearing",
                         "when", "value", "unit", "source", "url", "lat", "lon"],
        "severity_rules": SEVERITY_RULES,
        "not_monitored": HAZARDS_NOT_MONITORED,
        "note": ("One list for every hazard that could reach this farm. Each record says "
                 "which rule set its severity, and every rule is written out above. "
                 "Distance and bearing are great circle values from the centre of the "
                 "study area. Nothing here is a guess, and a hazard with no free source "
                 "is listed under not_monitored rather than invented."),
        "items": items,
    }


# --------------------------------------------------------------------- main
def main():
    w, s, e, n = aoi_bbox()
    lat, lon = (s + n) / 2, (w + e) / 2
    out = {
        "generated_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "centre": {"lat": round(lat, 4), "lon": round(lon, 4)},
        "scope_note": ("Operational context only. None of this feeds the failure model, "
                       "which uses satellite and terrain features alone."),
        "available": {},
    }
    wind_dir = None

    # Order matters in two places only. Weather runs first because the fire
    # upwind test needs the wind direction, and the derived rain, heat and wind
    # warnings read the forecast arrays weather() already fetched.
    for key, fn in (("weather", lambda: weather(lat, lon)),
                    ("air_quality", lambda: air_quality(lat, lon)),
                    ("fires", lambda: fires(lat, lon, wind_dir)),
                    ("earthquakes", lambda: earthquakes(lat, lon)),
                    ("floods", lambda: floods(lat, lon)),
                    ("drought", lambda: drought(lat, lon)),
                    ("volcanoes", lambda: volcanoes(lat, lon)),
                    ("gdacs", lambda: gdacs(lat, lon)),
                    ("weather_warnings",
                     lambda: weather_hazards(out.get("weather") or {}, lat, lon))):
        if key == "weather_warnings" and not out.get("weather"):
            out[key] = None
            out["available"][key] = "needs the weather forecast, which was unavailable"
            continue
        try:
            out[key] = fn()
            out["available"][key] = True
            if key == "weather":
                i = out["weather"]["today_index"]
                wind_dir = out["weather"]["wind_dir_deg"][i]
        except Exception as ex:
            out[key] = None
            out["available"][key] = f"{type(ex).__name__} while fetching, shown as unavailable"
            print(f"  {key} unavailable - {type(ex).__name__} {str(ex)[:80]}")

    # The unified hazard list. Built last, from whatever came back, so one dead
    # endpoint costs that one hazard type and nothing else.
    try:
        out["hazards"] = build_hazards(out, lat, lon)
        out["available"]["hazards"] = True
    except Exception as ex:
        out["hazards"] = None
        out["available"]["hazards"] = f"{type(ex).__name__} while building"
        print(f"  hazards unavailable - {type(ex).__name__} {str(ex)[:80]}")

    SOURCE_KEYS = ("weather", "air_quality", "fires", "earthquakes", "floods",
                   "drought", "volcanoes", "gdacs", "weather_warnings")
    (WEB_DATA / "context.json").write_text(json.dumps(out))
    (RESULTS / "context.json").write_text(json.dumps(out, indent=2))
    prov.log("context", sources={k: (out[k] or {}).get("source") for k in SOURCE_KEYS},
             note="operational context, not model input")

    if out.get("weather"):
        wv = out["weather"]
        i = wv["today_index"]
        print(f"weather      rain 14d {wv['past14_rain_mm']} mm, ET0 {wv['past14_et0_mm']} mm, "
              f"balance {wv['past14_balance_mm']:+} mm, wind {wv['wind_dir_compass'][i]}")
    if out.get("air_quality"):
        a = out["air_quality"]
        print(f"air quality  PM2.5 {a['pm2_5_now']} ug/m3 "
              f"({a['pm2_5_vs_who']}x the WHO 24h guideline), dust {a['dust_now']}")
    if out.get("fires"):
        f = out["fires"]
        print(f"fires        {f['detections_in_radius']} within {FIRE_RADIUS_KM} km, "
              f"{f['upwind_detections']} upwind, nearest {f['nearest_km']} km")
    if out.get("earthquakes"):
        q = out["earthquakes"]
        print(f"earthquakes  {q['count']} M{QUAKE_MIN_MAG}+ in {QUAKE_DAYS} days, "
              f"largest M{q['largest_magnitude']}, nearest {q['nearest_km']} km")
    if out.get("floods"):
        fl = out["floods"]
        print(f"flood        now {fl.get('discharge_now_m3s')} m3/s, 30 day peak "
              f"{fl.get('peak_forecast_m3s')} m3/s, return levels "
              f"{fl.get('return_levels_m3s')} from {fl.get('reference_years_used')} years")
    if out.get("drought"):
        d = out["drought"]
        print(f"drought      {d.get('observed_rain_mm')} mm in {d.get('window_days')} days "
              f"vs normal {d.get('normal_rain_mm')} mm, "
              f"{d.get('percent_of_normal')} percent of normal, z {d.get('anomaly_z')}")
    if out.get("volcanoes"):
        v = out["volcanoes"]
        print(f"volcanoes    {v['reported_worldwide']} reported this week, {v['in_radius']} "
              f"within {VOLCANO_RADIUS_KM} km, nearest {v['nearest_name']} "
              f"{v['nearest_km']} km")
    if out.get("gdacs"):
        g = out["gdacs"]
        print(f"gdacs        {g['events_worldwide']} current events, {g['in_radius']} "
              f"relevant here, types {g['by_event_type']}")
    if out.get("weather_warnings"):
        ww = out["weather_warnings"]["hazards"]
        print("warnings     " + (", ".join(f"{h['type']} {h['severity']} "
                                           f"{h['value']} {h['unit']}" for h in ww)
                                 if ww else "no rain, heat or wind threshold reached"))
    if out.get("hazards"):
        h = out["hazards"]
        print(f"hazards      {h['count']} listed, worst {h['worst_severity']}, "
              f"by severity {h['by_severity']}, totals {h['by_type_total']}")
        for r in h["items"]:
            d = "-" if r["distance_km"] is None else f"{r['distance_km']:>7.1f} km"
            print(f"  {r['severity']:<8} {r['type']:<10} {d} {r['bearing'] or '-':<4} "
                  f"{r['title'][:58]}")
    print(f"wrote {WEB_DATA / 'context.json'}")


if __name__ == "__main__":
    main()
