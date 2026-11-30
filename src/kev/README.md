# KEV Time-to-Listing

How long does it take for a vulnerability to be added to CISA's Known Exploited Vulnerabilities (KEV) catalog after its CVE is published? An interactive page backed by a small Python analysis.


## What it shows
- Cumulative share of KEV listings by days since CVE publication, for each year the CVE was added to the catalog.
- Median lag by vendor since 2023, with 95% bootstrap confidence intervals.
- Headline numbers: median lag, share listed within 30 days, share listed more than a year after publication.
- A test of whether ransomware-linked CVEs are listed faster (Mann-Whitney U). On this data they are not (p = 0.42).

## Method
1. `analysis/kev/scripts/fetch_kev.py` downloads the KEV catalog (`cisagov/kev-data`) and the publish date of every CVE (`CVEProject/cvelistV5`).
2. `analysis/kev/scripts/analyze_kev.py` computes lag = date added − date published, with negative lags set to 0 (63 entries were listed before their recorded publish date), then writes `src/kev/data.json`.
3. `src/kev/` is a static page (plain JavaScript and SVG, no build step) that renders `data.json`.

Confidence intervals are percentile bootstrap intervals from 5,000 resamples with a fixed seed.

## Limits
- The data only contains CVEs that were listed. This is time-to-listing among listed CVEs, not the probability that a CVE is ever exploited, and not Kaplan-Meier survival (there is no censoring to model).
- The catalog records when CISA listed a CVE, not when exploitation began.
- 2021 and 2022 include the catalog's launch-day backlog of older CVEs, which inflates their lags.

## Run it
```bash
pip install -r analysis/kev/requirements.txt
python3 analysis/kev/scripts/fetch_kev.py analysis/kev/data
python3 analysis/kev/scripts/analyze_kev.py analysis/kev src/kev/data.json
npm start   # then open http://localhost:8000/kev/
```

Data: CISA KEV catalog, CVE Program CVE List V5. Built by Logan Klein.

## How it was built
Built with Claude Code. The model, tests and (for KEV) the Python analysis are in this repository so you can read and run every step.
