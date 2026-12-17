"""Small stand-in for the pipeline's config.py, so fetch_context.py runs inside
this site repo (and in the scheduled GitHub Action) without the full pipeline."""
from pathlib import Path
import tempfile

ROOT = Path(__file__).resolve().parents[2]
WEB_DATA = ROOT / "data"                       # the site's data folder
RESULTS = Path(tempfile.gettempdir()) / "tailguard-results"
RESULTS.mkdir(parents=True, exist_ok=True)
USER_AGENT = "TailGuard-GENIUS-2027 pilot (student research; contact via GitHub repo)"


def aoi_bbox():
    """The Indramayu study box (west, south, east, north), as in the pipeline."""
    return (108.22, -6.60, 108.32, -6.50)
