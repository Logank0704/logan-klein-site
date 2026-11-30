"""Backtest the rest-of-season projection used by the Trade Lab.

For players with a 2025-26 history and enough 2026-27 games, predict the rate over their games after the first 10
of 2026-27 from a blend of (first 10 games, 2025-26 rate). Choose the blend weight that minimises error, and measure
the leftover relative error, which the Trade Lab uses as its uncertainty.
"""
import json
import numpy as np
from core import ROOT, load_box

W = dict(pts=1, reb=1.2, ast=1.5, stl=3, blk=3, tov=-1)
EARLY = 10

raw, played = load_box()
def fp(d): return sum(W[k] * d[k] for k in W)
played = played.assign(fp=fp(played))
p26 = played[played.season == 2026].groupby("athlete_id").agg(gp=("fp", "size"), rate=("fp", "mean"), mpg=("min", "mean"))
rows = []
for aid, g in played[played.season == 2027].sort_values("date").groupby("athlete_id"):
    if aid not in p26.index or p26.loc[aid, "gp"] < 30 or len(g) < EARLY + 8: continue
    e, l = g.fp.values[:EARLY], g.fp.values[EARLY:]
    rows.append((e.mean(), p26.loc[aid, "rate"], l.mean(), len(l)))
e, pr, y, n = map(np.array, zip(*rows))
def mse(k): pred = (EARLY * e + k * pr) / (EARLY + k); return float(np.average((pred - y) ** 2, weights=n))
ks = np.arange(0, 61, 1.0); errs = [mse(k) for k in ks]; k = float(ks[int(np.argmin(errs))])
pred = (EARLY * e + k * pr) / (EARLY + k)
rel = float(np.sqrt(np.average((pred - y) ** 2, weights=n)) / np.average(y, weights=n))
out = dict(k=k, sd_rel=round(rel, 3), n_players=len(rows), early=EARLY,
           mse=dict(blend=round(mse(k), 2), early_only=round(mse(0), 2), prior_only=round(mse(1e9), 2)),
           note="k is prior weight in games; sd_rel is the RMS error of the blend as a fraction of the mean rate")
json.dump(out, open(ROOT / "src" / "lab" / "proj.json", "w"))
print(out)
