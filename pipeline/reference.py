"""Plain reference implementation of the Injury Ripple prediction, working only from the shipped JSON.

The JavaScript port in src/injury-ripple/model.js must match this exactly (tests/ripple_parity.test.mjs checks it).
"""
import math

K_DIRECT = 8.0       # direct with/without numbers get weight n / (n + K_DIRECT) against the pooled model
DIRECT_STATS = 4     # min, pts, reb, ast (the only stats where with/without numbers carried usable signal)
LOW_MIN = 10.0
MIN_CAND = 3.0


def _softmax(zs):
    m = max(zs)
    es = [math.exp(z - m) for z in zs]
    s = sum(es)
    return [e / s for e in es]


def team_ripple(rp, team, outs):
    """Own-team effects. rp = ripple.json, team = abbreviation, outs = list of player ids who are out.
    Returns {player_id: [delta per stat]} for every teammate who is not out and has a baseline >= MIN_CAND minutes."""
    theta, lam0, sp = rp["theta"], rp["lam0"], rp["sp"]
    n_stats = len(rp["stats"])
    ids = rp["roster"].get(team, [])
    outs = set(outs)
    mvec = [0.0, 0.0, 0.0]
    prod = [0.0] * n_stats
    for a in outs:
        b = rp["base"][str(a)]
        mvec[b[3]] += b[0][0]
        for j in range(n_stats):
            prod[j] += b[0][j]
    M = sum(mvec)
    cands = [a for a in ids if a not in outs and rp["base"][str(a)][0][0] >= MIN_CAND]
    if M <= 0 or not cands:
        return {}
    rows = [rp["base"][str(a)] for a in cands]
    same = [mvec[b[3]] / M for b in rows]
    # minutes
    zs = [theta[0] * b[0][0] / 10 + theta[1] * b[2] + theta[2] * sm + theta[3] * (1.0 if b[0][0] < LOW_MIN else 0.0)
          for b, sm in zip(rows, same)]
    sh = _softmax(zs)
    out = {a: [lam0 * M * s] + [0.0] * (n_stats - 1) for a, s in zip(cands, sh)}
    # every other stat: share of the missing production
    for j in range(1, n_stats):
        p = sp[j - 1]
        zs = [p[0] * math.log(b[0][j] + 0.1) + p[1] * b[0][0] / 10 + p[2] * b[2] + p[3] * sm for b, sm in zip(rows, same)]
        for a, w in zip(cands, _softmax(zs)):
            out[a][j] = p[4] * prod[j] * w
    # direct with/without blend, only when exactly one player is out and a direct estimate exists
    if len(outs) == 1:
        (a_out,) = tuple(outs)
        for rec in rp["pairs"].get(str(a_out), []):
            b_id, n = rec[0], rec[1]
            if b_id in out:
                w = n / (n + rp["k_direct"])
                for j in range(DIRECT_STATS):
                    out[b_id][j] = w * rec[2 + j] + (1 - w) * out[b_id][j]
    return out


def opponent_ripple(rp, team, opp_outs):
    """Effects on `team` from the other team's absences (opp_outs = ids out on the OTHER team)."""
    mvec = [0.0, 0.0, 0.0]
    for a in opp_outs:
        b = rp["base"][str(a)]
        mvec[b[3]] += b[0][0]
    out = {}
    for a in rp["roster"].get(team, []):
        b = rp["base"][str(a)]
        if b[0][0] < MIN_CAND:
            continue
        beta = rp["opp_beta"][b[3]]
        out[a] = [sum(beta[j][k] * mvec[k] / 10 for k in range(3)) for j in range(len(rp["stats"]))]
    return out
