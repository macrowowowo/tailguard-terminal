# Sealed forecast for the 2027 dry season (protocol fixed 17 Dec 2026)

## What is sealed
The code and rules below are frozen today. Their SHA-256 hashes are listed in `SEAL.txt`, and the hash of
`SEAL.txt` itself is the one number that gets published (GitHub release and paper) once the team approves.
Anyone can later check that the files used in June 2027 are byte-identical to the ones sealed today.

| file | what it is |
|---|---|
| run_java.py | features, labels, LightGBM settings (PRESPEC section 7), fold logic |
| fetch_s2.py | Sentinel-2 download (public AWS bucket sentinel-cogs), ten tested tiles |
| fetch_s2_javawide.py | the same download with the tile list for the 18 extra Java tiles |
| score_all.py | scoring of extra tiles with the same rules |
| PRESPEC.md | the fixed test rules used for the Java result |
| calibrate.py, CHANCE_RULES.md | how a score becomes "X in 100" |
| PROTOCOL.md | this file |

## The forecast
- Model: the 1 June version (cutoff 1 June), trained once on all 10 tested tiles and all three labelled
  seasons (2019, 2023, 2026), with exactly the PRESPEC settings. No tuning.
- Area: all 28 Java tiles on the live map, same cell selection as the map.
- Input: Sentinel-2 scenes dated on or before 1 June 2027. Download starts 2 June 2027.
- Output: for every scored cell, the chance band (calibrated with calibrate.py on 2019/2023/2026) and the rank
  fifth within its tile. Published as a CSV with its own SHA-256 on or before 10 June 2027, before any of the
  July to November 2027 outcome exists.

## Rebuilding
No trained model or feature cache is sealed. In June 2027 everything (features, the 1 June training set, the
model and the calibration) is rebuilt from the sealed code and the public Sentinel-2 archive, so anyone can repeat it.

## How it is scored (fixed now)
- Outcome: the same label (L0, PRESPEC section 4), computed from Sentinel-2 after 30 November 2027.
- Primary metric: AUC per tile, then the mean over tiles, against the best single rule chosen on 2019/2023/2026
  (PRESPEC section 9). Secondary: whether stated chance bands match the shortfall seen (pooled).
- PASS if the mean AUC over the 10 tested tiles is above the rule's and above 0.60. Reported in full whatever
  happens, including tiles where it fails.

## Honest limits
- 2027 may be a normal (non El Niño) year, with little shortfall. Then AUC can be unstable, and the report says so.
- The label is satellite-made. A field check, if done, is reported separately.
