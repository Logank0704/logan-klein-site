"""Fitting code for the Injury Ripple model.

Three pieces:
  1. Pair deltas   - direct with/without numbers for each teammate pair (A out vs A in).
  2. Pooled model  - when A is out, A's minutes are shared among teammates by a softmax over simple features
                     (baseline minutes, starter, same position, deep bench); each teammate's per-minute
                     production also gets a usage boost proportional to the share of team usage that is missing.
  3. Opponent model - how an opposing player's line shifts when the other team is missing minutes at G/F/C.
"""
import numpy as np
from scipy.optimize import minimize
from core import STATS, ALL, missing_vectors

RATE_STATS = STATS[1:]  # everything except minutes
LOW_MIN = 10.0


def _features(m, starter, pos, missing_pos):
    """Feature matrix for candidate absorbers. m, starter, pos are arrays over candidates; missing_pos is [G,F,C] minutes."""
    tot = missing_pos.sum() or 1.0
    same = missing_pos[pos] / tot
    return np.column_stack([m / 10.0, starter.astype(float), same, (m < LOW_MIN).astype(float)])


def shares(theta, X):
    z = X @ theta
    z -= z.max()
    e = np.exp(z)
    return e / e.sum()


def loo_mean(total, x, n):
    return (total - x) / (n - 1)


HEALTHY_M = 10.0  # a game counts as "healthy roster" if fewer than this many rotation minutes were missing
EVENT_M = 12.0    # a game counts as an absence event for training if at least this many were missing


def healthy_baselines(ts, mv):
    """Per-player average line in games where the roster was healthy. Falls back to the season mean (flag False)."""
    healthy = mv.sum(1) < HEALTHY_M
    out = {}
    for a, p in ts.players.items():
        h = p["played"] & healthy
        if h.sum() >= 5:
            out[a] = (np.nanmean(p["st"][h][:, :len(STATS)], axis=0), True)
        else:
            out[a] = (np.nanmean(p["st"][p["played"]][:, :len(STATS)], axis=0), False)
    return out


def build_events(tss, seasons):
    """One record per team-game with missing rotation minutes, with one row per teammate who played.
    Baseline = that teammate's healthy-roster average (so absence effects are not already baked into it)."""
    events = []
    for (season, team), ts in tss.items():
        if season not in seasons:
            continue
        mv, U, absent = missing_vectors(ts)
        hb = healthy_baselines(ts, mv)
        for i in range(ts.n):
            M = mv[i].sum()
            if M < EVENT_M:
                continue
            P = sum(hb[a][0] for a in absent[i])
            rows = []
            for a, p in ts.players.items():
                if not p["played"][i] or p["gp"] < 6 or not hb[a][1] or a in absent[i]:
                    continue
                base = hb[a][0]
                if base[0] < 3:
                    continue
                rows.append((p["pos"], p["starter"], base, p["st"][i][:len(STATS)]))
            if len(rows) < 6:
                continue
            events.append(dict(
                season=season, M=M, P=P, U=U[i], mv=mv[i],
                pos=np.array([r[0] for r in rows]), starter=np.array([r[1] for r in rows]),
                base=np.array([r[2] for r in rows]), act=np.array([r[3] for r in rows]),
            ))
    return events


def fit_minutes(events, l2=1e-3):
    ev = events
    Xs = [_features(e["base"][:, 0], e["starter"], e["pos"], e["mv"]) for e in ev]

    def loss(theta):
        tot = 0.0
        for e, X in zip(ev, Xs):
            gain = e["act"][:, 0] - e["base"][:, 0]
            tot += np.sum((gain - e["M"] * shares(theta, X)) ** 2)
        return tot / len(ev) + l2 * np.sum(theta ** 2)

    res = minimize(loss, np.array([1.0, 0.5, 1.0, -0.5]), method="L-BFGS-B", options=dict(maxiter=200))
    return res.x


def _stat_feats(e, j):
    b = e["base"]
    return np.column_stack([np.log(b[:, j] + 0.1), b[:, 0] / 10.0, e["starter"].astype(float),
                            e["mv"][e["pos"]] / e["M"]])


def stat_share(par, e, j):
    z = _stat_feats(e, j) @ par[:4]
    z -= z.max()
    w = np.exp(z)
    return par[4] * e["P"][j] * w / w.sum()


def predict_event(theta, lam0, sp, e):
    """Predicted stat deltas for every teammate row of an event: shape (rows, len(STATS)).
    Minutes: lam0 * missing minutes * softmax share (baseline minutes, starter, same position, deep bench).
    Every other stat: kappa * missing production of that stat * softmax share (own level of the stat, minutes, starter, same position)."""
    X = _features(e["base"][:, 0], e["starter"], e["pos"], e["mv"])
    out = np.zeros((len(X), len(STATS)))
    out[:, 0] = lam0 * e["M"] * shares(theta, X)
    for j in range(1, len(STATS)):
        out[:, j] = stat_share(sp[j - 1], e, j)
    return out


def fit_lam0(events, theta):
    raw = np.concatenate([e["M"] * shares(theta, _features(e["base"][:, 0], e["starter"], e["pos"], e["mv"])) for e in events])
    act = np.concatenate([e["act"][:, 0] - e["base"][:, 0] for e in events])
    return float(np.clip((raw @ act) / (raw @ raw), 0, 1.2))


def fit_stat_shares(events, l2=1e-3):
    """Per stat: 5 parameters (4 softmax weights + kappa), fit by least squares on held-in events."""
    sp = []
    for j in range(1, len(STATS)):
        def loss(par):
            return np.mean(np.concatenate([(e["act"][:, j] - e["base"][:, j] - stat_share(par, e, j)) ** 2 for e in events])) + l2 * np.sum(par[:4] ** 2)
        res = minimize(loss, np.array([0, 0, 0, 0, 0.5]), method="L-BFGS-B", bounds=[(-3, 3)] * 4 + [(0, 1.5)])
        sp.append(res.x)
    return np.array(sp)


def evaluate(theta, lam0, sp, events):
    """Held-out skill. Per stat: reduction in mean squared error from using 'baseline + predicted delta' instead of
    'baseline alone' on games with >= 15 missing rotation minutes, plus calibration bins (predicted vs actual by quintile)."""
    big = [e for e in events if e["M"] >= 15]
    pred = np.vstack([predict_event(theta, lam0, sp, e) for e in big])
    act = np.vstack([e["act"] - e["base"] for e in big])
    res = {"n_rows": int(len(act)), "n_games": len(big), "stats": {}, "bins": {}}
    for j, s in enumerate(STATS):
        mse0 = float(np.mean(act[:, j] ** 2)); mse1 = float(np.mean((act[:, j] - pred[:, j]) ** 2))
        res["stats"][s] = dict(mse_gain=1 - mse1 / mse0, corr=float(np.corrcoef(pred[:, j], act[:, j])[0, 1]))
    for s in ("min", "pts", "reb", "ast"):
        j = STATS.index(s)
        order = np.argsort(pred[:, j])
        res["bins"][s] = [[float(pred[ix, j].mean()), float(act[ix, j].mean())] for ix in np.array_split(order, 5)]
    corr = []
    for e in big:
        if len(e["act"]) >= 6:
            p = predict_event(theta, lam0, sp, e)[:, 0]
            a = e["act"][:, 0] - e["base"][:, 0]
            if np.std(p) > 0 and np.std(a) > 0:
                corr.append(np.corrcoef(p, a)[0, 1])
    res["within_game_minutes_corr"] = float(np.mean(corr))
    return res


# ---------------------------------------------------------------- pair deltas

def pair_deltas(tss):
    """Pooled (A, B) with/without sums across seasons. Returns {(A,B): dict(n_out, n_in, sum_out, sum_in)}."""
    acc = {}
    for (season, team), ts in tss.items():
        for a, pa in ts.players.items():
            if not pa["rot"]:
                continue
            out_a = pa["out"]
            in_a = pa["played"]
            if out_a.sum() < 3 or in_a.sum() < 5:
                continue
            for b, pb in ts.players.items():
                if b == a or pb["gp"] < 8 or pb["mpg"] < 8:
                    continue
                po = pb["played"] & out_a
                pi = pb["played"] & in_a
                if po.sum() < 3 or pi.sum() < 5:
                    continue
                k = (a, b)
                d = acc.setdefault(k, dict(n_out=0, n_in=0, sum_out=np.zeros(len(STATS)), sum_in=np.zeros(len(STATS))))
                d["n_out"] += int(po.sum()); d["n_in"] += int(pi.sum())
                d["sum_out"] += np.nansum(pb["st"][po][:, :len(STATS)], axis=0)
                d["sum_in"] += np.nansum(pb["st"][pi][:, :len(STATS)], axis=0)
    return acc


def team_with_without(tss):
    """{(A, team_id): dict(w_out, l_out, w_in, l_in, m_out, m_in, n_out, n_in)} pooled over seasons for the same team."""
    acc = {}
    for (season, team), ts in tss.items():
        win = ts.margin > 0
        for a, p in ts.players.items():
            if not p["rot"] or p["out"].sum() < 3 or p["played"].sum() < 5:
                continue
            d = acc.setdefault((a, team), dict(w_out=0, n_out=0, w_in=0, n_in=0, s_out=0.0, s_in=0.0))
            o, i = p["out"], p["played"]
            d["w_out"] += int(win[o].sum()); d["n_out"] += int(o.sum()); d["s_out"] += float(ts.margin[o].sum())
            d["w_in"] += int(win[i].sum()); d["n_in"] += int(i.sum()); d["s_in"] += float(ts.margin[i].sum())
    return acc


# ---------------------------------------------------------------- opponent model

def fit_opponent(tss, seasons, min_mpg=10.0):
    """For each position group of the player (G,F,C) and stat, regress (actual - baseline) on the opposing team's
    missing rotation minutes at G, F, C (in units of 10 minutes), controlling for the player's own team's missing minutes."""
    mv = {}
    for (season, team), ts in tss.items():
        m, _, _ = missing_vectors(ts)
        for i, g in enumerate(ts.gids):
            mv[(season, g, team)] = m[i]
    rows = {p: [] for p in range(3)}
    for (season, team), ts in tss.items():
        if season not in seasons:
            continue
        for a, p in ts.players.items():
            if p["gp"] < 8 or p["mpg"] < min_mpg:
                continue
            tot = np.nansum(p["st"], axis=0)
            n = p["gp"]
            for i in np.nonzero(p["played"])[0]:
                st = p["st"][i]
                base = (tot - np.nan_to_num(st)) / (n - 1)
                opp = mv.get((season, ts.gids[i], ts.opp[i]))
                own = mv.get((season, ts.gids[i], team))
                if opp is None or own is None:
                    continue
                rows[p["pos"]].append(np.concatenate([[1.0, own.sum() / 10], opp / 10, (st - base)[:len(STATS)]]))
    out = {}
    for pos, r in rows.items():
        r = np.array(r)
        X, Y = r[:, :5], r[:, 5:]
        coef, *_ = np.linalg.lstsq(X, Y, rcond=None)
        resid = Y - X @ coef
        dof = len(X) - X.shape[1]
        cov = np.linalg.inv(X.T @ X)
        se = np.sqrt(np.outer(np.diag(cov), (resid ** 2).sum(axis=0) / dof))
        out[pos] = dict(beta=coef[2:5].T, se=se[2:5].T, n=len(X))  # (stats, 3 opposing positions)
    return out
