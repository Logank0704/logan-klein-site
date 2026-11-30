"""Analyze lag between CVE publication and CISA KEV listing. Writes the data file the site loads (src/kev/data.json) and figures for the README.

Usage: python3 analyze_kev.py PROJECT_DIR
"""
import json, sys
import numpy as np
import pandas as pd
from scipy import stats

root = sys.argv[1]
out_path = sys.argv[2] if len(sys.argv) > 2 else f"{root}/web/data.json"
df = pd.read_csv(f"{root}/data/kev_joined.csv", parse_dates=["dateAdded"])
df["datePublished"] = pd.to_datetime(df["datePublished"], utc=True, errors="coerce").dt.tz_localize(None).dt.normalize()
df = df.dropna(subset=["datePublished"]).copy()
df["lag"] = (df["dateAdded"] - df["datePublished"]).dt.days
df["year_added"] = df["dateAdded"].dt.year
df["pub_year"] = df["datePublished"].dt.year
neg = int((df["lag"] < 0).sum())
df["lag0"] = df["lag"].clip(lower=0)  # listed before/at publication = 0 days

rng = np.random.default_rng(42)


def boot_ci(x, fn=np.median, n=5000):
    x = np.asarray(x)
    res = [fn(rng.choice(x, size=len(x), replace=True)) for _ in range(n)]
    return float(np.percentile(res, 2.5)), float(np.percentile(res, 97.5))


grid = np.unique(np.round(np.logspace(0, np.log10(7300), 140)).astype(int))
grid = np.concatenate([[0], grid])


def ecdf(x):
    x = np.sort(np.asarray(x))
    return [float(np.searchsorted(x, g, side="right") / len(x)) for g in grid]


out = {"meta": {}, "cohorts": [], "vendors": [], "headline": {}}
out["meta"] = {
    "n": int(len(df)),
    "catalog_note": "CISA KEV catalog joined with CVE publish dates (CVEProject/cvelistV5)",
    "grid": [int(g) for g in grid],
    "negative_lag_count": neg,
}

# Cohorts by year of KEV listing. 2021 is dominated by the launch-day backlog.
for y in sorted(df["year_added"].unique()):
    s = df[df["year_added"] == y]["lag0"]
    if len(s) < 20:
        continue
    lo, hi = boot_ci(s)
    out["cohorts"].append({
        "label": str(int(y)), "n": int(len(s)),
        "median": float(s.median()), "ci": [lo, hi],
        "p25": float(s.quantile(.25)), "p75": float(s.quantile(.75)),
        "within30": float((s <= 30).mean()), "within7": float((s <= 7).mean()),
        "ecdf": ecdf(s),
    })

# Vendors with >= 15 entries added since 2023
recent = df[df["year_added"] >= 2023]
for v, g in recent.groupby("vendor"):
    if len(g) < 15:
        continue
    s = g["lag0"]
    lo, hi = boot_ci(s)
    out["vendors"].append({"vendor": v, "n": int(len(s)), "median": float(s.median()), "ci": [lo, hi]})
out["vendors"].sort(key=lambda r: r["median"])

# Headline numbers
s = recent["lag0"]
lo, hi = boot_ci(s)
out["headline"] = {
    "since2023_n": int(len(s)), "since2023_median": float(s.median()), "since2023_ci": [lo, hi],
    "since2023_within30": float((s <= 30).mean()),
    "since2023_over_1yr": float((s > 365).mean()),
}

# Ransomware-linked vs not (since 2023): Mann-Whitney, effect size as probability of superiority
r = recent[recent["ransomware"] == "Known"]["lag0"]
n_ = recent[recent["ransomware"] != "Known"]["lag0"]
if len(r) > 10 and len(n_) > 10:
    u = stats.mannwhitneyu(r, n_, alternative="two-sided")
    out["headline"]["ransomware"] = {
        "n_known": int(len(r)), "n_other": int(len(n_)),
        "median_known": float(r.median()), "median_other": float(n_.median()),
        "p": float(u.pvalue), "prob_superiority": float(u.statistic / (len(r) * len(n_))),
    }

import os
os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
def r4(o):
    if isinstance(o, float): return round(o, 4)
    if isinstance(o, list): return [r4(x) for x in o]
    if isinstance(o, dict): return {k: r4(v) for k, v in o.items()}
    return o


json.dump(r4(out), open(out_path, "w"), separators=(",", ":"))
print(json.dumps(out["headline"], indent=1))
print("cohorts", [(c["label"], c["n"], c["median"], [round(x) for x in c["ci"]]) for c in out["cohorts"]])
print("vendors", len(out["vendors"]), out["vendors"][:3], out["vendors"][-3:])
print("neg lag", neg)
