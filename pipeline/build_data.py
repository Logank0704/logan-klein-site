"""Build the compact JSON files the web tools load.

Outputs (all under src/):
  lab/players.json    - teams, schedule, every relevant player with 2025-26 and 2026-27 per-game lines (shared by all tools)
  injury-ripple/ripple.json - injury ripple model: baselines, with/without pairs, fitted parameters, opponent effects, validation
Run:  python3 pipeline/fetch_data.py && python3 pipeline/build_data.py
"""
import json
import numpy as np
import pandas as pd
from core import ROOT, RAW, STATS, ALL, load_box, build_team_seasons, missing_vectors
import fit
from reference import K_DIRECT, DIRECT_STATS

LINE_COLS = ["min", "pts", "reb", "ast", "tpm", "stl", "blk", "tov", "fgm", "fga", "ftm", "fta"]
POS_NAMES = ["G", "F", "C"]
CUR, PREV = 2027, 2026


def r(x, d=2):
    v = round(float(x), d)
    return int(v) if v == int(v) else v


def season_lines(played, season):
    d = played[played.season == season].groupby("athlete_id")
    gp = d.size()
    means = d[LINE_COLS].mean()
    return {aid: [int(gp[aid])] + [r(v, 2 if c in ("tpm", "stl", "blk") else 1) for c, v in zip(LINE_COLS, means.loc[aid].values)] for aid in gp.index}


def current_baselines(tss, cur_team):
    """Healthy-roster per-game baseline on the current team, weighting this season 3 : 1 over last season."""
    out = {}
    for (season, team), ts in tss.items():
        mv, _, _ = missing_vectors(ts)
        healthy = mv.sum(1) < fit.HEALTHY_M
        w = 3.0 if season == CUR else 1.0
        for a, p in ts.players.items():
            if cur_team.get(a) != team:
                continue
            d = out.setdefault(a, dict(h=[], all=[]))
            for i in np.nonzero(p["played"])[0]:
                row = (w, p["st"][i][:len(STATS)])
                d["all"].append(row)
                if healthy[i]:
                    d["h"].append(row)
    base = {}
    for a, d in out.items():
        rows, ok = (d["h"], True) if len(d["h"]) >= 5 else (d["all"], False)
        if not rows:
            continue
        w = np.array([x[0] for x in rows]); v = np.array([x[1] for x in rows])
        base[a] = (np.average(v, axis=0, weights=w), ok)
    return base


def main():
    raw, played = load_box()
    tss, tg = build_team_seasons(raw, played)
    asof = str(played.date.max().date())

    # ---------------- teams and current rosters
    latest = raw[raw.season == CUR].sort_values("date").groupby("athlete_id").tail(1)
    cur_team = {int(a): int(t) for a, t in zip(latest.athlete_id, latest.team_id)}
    tinfo = raw.drop_duplicates("team_id").set_index("team_id")
    teams = {tinfo.loc[t, "team_abbreviation"]: [int(t), tinfo.loc[t, "team_display_name"], "#" + str(tinfo.loc[t, "team_color"])]
             for t in tinfo.index}
    abbr_of = {v[0]: k for k, v in teams.items()}

    # ---------------- model fit: validation (train 2025-26, test 2026-27) then final (both seasons)
    ev_prev, ev_cur = fit.build_events(tss, {PREV}), fit.build_events(tss, {CUR})
    th_v = fit.fit_minutes(ev_prev); l0_v = fit.fit_lam0(ev_prev, th_v); sp_v = fit.fit_stat_shares(ev_prev)
    val = fit.evaluate(th_v, l0_v, sp_v, ev_cur)
    ev_all = ev_prev + ev_cur
    theta = fit.fit_minutes(ev_all); lam0 = fit.fit_lam0(ev_all, theta); sp = fit.fit_stat_shares(ev_all)
    print("theta", theta.round(3), "lam0", round(lam0, 3)); print(sp.round(2))

    # ---------------- opponent effects (shrunk toward 0 by t statistic)
    opp = fit.fit_opponent(tss, {PREV, CUR})
    opp_beta = [[[0.0] * 3 for _ in STATS] for _ in range(3)]
    opp_t = [[[0.0] * 3 for _ in STATS] for _ in range(3)]
    for pos in range(3):
        for j in range(len(STATS)):
            for k in range(3):
                b, se = opp[pos]["beta"][j, k], opp[pos]["se"][j, k]
                t = b / se if se else 0.0
                opp_beta[pos][j][k] = r(b * max(0.0, 1 - 1 / t ** 2) if abs(t) > 1 else 0.0, 4)
                opp_t[pos][j][k] = r(t, 1)

    # ---------------- baselines for the current roster
    base = current_baselines(tss, cur_team)
    # positions and stats
    pos_cur = {}
    for (season, team), ts in tss.items():
        if season == CUR:
            for a, p in ts.players.items():
                pos_cur[a] = p["pos"]
    gp27 = {a: sum(int(ts.players[a]["gp"]) for (s, t), ts in tss.items() if s == CUR and a in ts.players) for a in base}
    roster = {}
    for a, (b, ok) in base.items():
        if b[0] < 5 or gp27.get(a, 0) < 1:
            continue
        roster.setdefault(abbr_of[cur_team[a]], []).append(a)
    ripple_players = {}
    for team, ids in roster.items():
        ids.sort(key=lambda a: -base[a][0][0])
        for rank, a in enumerate(ids):
            b, ok = base[a]
            ripple_players[a] = [[r(x, 2 if STATS[i] in ("tpm", "stl", "blk", "tov") else 1) for i, x in enumerate(b)], int(ok), int(rank < 5), pos_cur.get(a, 1)]
    names = pd.concat([played.drop_duplicates("athlete_id")[["athlete_id", "athlete_display_name"]]]).set_index("athlete_id").athlete_display_name

    # ---------------- direct pairs and with/without records (current teammates only)
    pairs = {}
    for (a, b), d in fit.pair_deltas(tss).items():
        if a in ripple_players and b in ripple_players and cur_team[a] == cur_team[b] and d["n_out"] >= 10 and ripple_players[b][0][0] >= 8 and ripple_players[a][0][0] >= 24:
            delta = d["sum_out"] / d["n_out"] - d["sum_in"] / d["n_in"]
            pairs.setdefault(int(a), []).append([int(b), d["n_out"]] + [r(delta[j], 1) for j in range(DIRECT_STATS)])
    wwo = {}
    for (a, team), d in fit.team_with_without(tss).items():
        if a in ripple_players and cur_team[a] == team:
            wwo[int(a)] = [d["n_out"], d["w_out"], r(d["s_out"] / d["n_out"], 1), d["n_in"], d["w_in"], r(d["s_in"] / d["n_in"], 1)]

    # ---------------- schedule (ET) and remaining games
    sch = pd.read_parquet(RAW / "schedule_2027.parquet")
    sch = sch[sch.status_type_name == "STATUS_SCHEDULED"].copy()
    sch["et"] = pd.to_datetime(sch["date"], utc=True).dt.tz_convert("America/New_York")
    sch = sch.sort_values("et")
    remaining = {a: int(((sch.home_abbreviation == a) | (sch.away_abbreviation == a)).sum()) for a in teams}
    played_27 = {abbr_of[t]: int(g) for t, g in tg[tg.season == CUR].groupby("team_id").size().items()}
    horizon = sch.et.min() + pd.Timedelta(days=30)
    games = [[int(x.strftime("%Y%m%d%H%M")), h, a] for x, h, a in zip(sch.et, sch.home_abbreviation, sch.away_abbreviation) if x <= horizon]

    # ---------------- shared players file (two seasons of per-game lines)
    l26, l27 = season_lines(played, PREV), season_lines(played, CUR)
    last_team = played.sort_values("date").groupby("athlete_id").tail(1).set_index("athlete_id")
    keep = set(ripple_players)
    for a, line in l26.items():
        if line[0] >= 25 and line[1] >= 12:
            keep.add(a)
    for a, line in l27.items():
        if line[0] >= 5 and line[1] >= 10:
            keep.add(a)
    zero = [0] * 13
    players = []
    for a in sorted(keep):
        lt = last_team.loc[a]
        pos = POS_NAMES[ripple_players[a][3]] if a in ripple_players else lt.athlete_position_abbreviation
        team = abbr_of[cur_team[a]] if a in cur_team and a in ripple_players else lt.team_abbreviation
        players.append([int(a), names[a], team, pos, l26.get(a, zero), l27.get(a, zero), int(a in ripple_players)])
    shared = dict(asof=asof, season="2026-27", prev="2025-26", cols=["gp"] + LINE_COLS, teams=teams, remaining=remaining,
                  team_games=played_27, players=players)
    BUILD = ROOT / "data" / "build"; BUILD.mkdir(parents=True, exist_ok=True)
    (BUILD / "players.json").write_text(json.dumps(shared, separators=(",", ":"), ensure_ascii=False))

    # ---------------- ripple file
    ripple = dict(
        asof=asof, stats=STATS, direct_stats=STATS[:DIRECT_STATS], k_direct=K_DIRECT,
        theta=[r(x, 3) for x in theta], lam0=r(lam0, 3), sp=[[r(x, 3) for x in row] for row in sp],
        opp_beta=opp_beta,
        roster={t: ids for t, ids in roster.items()},
        base={str(a): v for a, v in ripple_players.items()},
        pairs={str(a): v for a, v in pairs.items()}, wwo={str(a): v for a, v in wwo.items()},
        games=games,
        validation=dict(
            train="2025-26", test="2026-27", n_games=val["n_games"], n_rows=val["n_rows"],
            within_game_minutes_corr=r(val["within_game_minutes_corr"], 3),
            mse_gain={s: r(val["stats"][s]["mse_gain"], 3) for s in STATS},
            bins={s: [[r(p, 2), r(a, 2)] for p, a in v] for s, v in val["bins"].items()},
        ),
        training=dict(events=len(ev_all)),
    )
    (BUILD / "ripple.json").write_text(json.dumps(ripple, separators=(",", ":")))
    for f in (BUILD / "players.json", BUILD / "ripple.json"):
        print(f.relative_to(ROOT), f"{f.stat().st_size / 1024:.0f} KB")
    print("players", len(players), "ripple players", len(ripple_players), "pairs", sum(len(v) for v in pairs.values()), "games", len(games), "asof", asof)


if __name__ == "__main__":
    main()
