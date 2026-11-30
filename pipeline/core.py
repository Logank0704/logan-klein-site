"""Shared loading and absence-inference code for the Fantasy Hoops Lab pipeline.

Key idea: ESPN box scores list only players who dressed. A rotation player who is missing from a team game
between his first and last appearance for that team that season is treated as OUT for that game.
"""
from pathlib import Path
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"

COLS = {
    "minutes": "min", "points": "pts", "rebounds": "reb", "assists": "ast",
    "three_point_field_goals_made": "tpm", "steals": "stl", "blocks": "blk", "turnovers": "tov",
    "field_goals_attempted": "fga", "free_throws_attempted": "fta",
    "field_goals_made": "fgm", "free_throws_made": "ftm",
}
STATS = ["min", "pts", "reb", "ast", "tpm", "stl", "blk", "tov", "fga", "fta"]  # used by the ripple model
ALL = STATS + ["fgm", "ftm"]
POS = {"G": 0, "F": 1, "C": 2}


def load_box(seasons=(2026, 2027)):
    frames = []
    for s in seasons:
        d = pd.read_parquet(RAW / f"player_box_{s}.parquet")
        frames.append(d[d.season_type == 2])
    raw = pd.concat(frames, ignore_index=True)
    raw = raw[raw.athlete_id.notna()].copy()
    raw["athlete_id"] = raw["athlete_id"].astype("int64")
    raw = raw.drop_duplicates(["game_id", "athlete_id"])
    raw = raw.rename(columns=COLS)
    raw["date"] = pd.to_datetime(raw["game_date"])
    played = raw[raw["min"].fillna(0) > 0].copy()
    return raw, played


def team_games(played):
    g = (played.groupby(["season", "team_id", "game_id"])
         .agg(date=("date", "first"), us=("team_score", "first"), them=("opponent_team_score", "first"),
              opp=("opponent_team_id", "first"), home=("home_away", "first")).reset_index())
    g["margin"] = g["us"] - g["them"]
    return g.sort_values(["season", "team_id", "date", "game_id"]).reset_index(drop=True)


class TeamSeason:
    """All games of one team in one season plus per-player played flags, stat arrays and inferred absences."""

    def __init__(self, season, team, games, rows, listed):
        """rows = played rows; listed = {athlete_id: (first, last)} dates of ANY box-score listing (played or DNP) for this team."""
        self.season, self.team = season, team
        self.gids = games.game_id.tolist()
        self.dates = games.date.values
        self.margin = games.margin.values.astype(float)
        self.opp = games.opp.values
        self.n = len(self.gids)
        gidx = {g: i for i, g in enumerate(self.gids)}
        self.players = {}
        for aid, r in rows.groupby("athlete_id"):
            played = np.zeros(self.n, bool)
            st = np.full((self.n, len(ALL)), np.nan)
            ix = r.game_id.map(gidx).values.astype(int)
            played[ix] = True
            st[ix] = r[ALL].values
            first, last = listed[aid]
            # Availability window: first to last listing for this team. Games outside it are not counted as absences,
            # which avoids calling call-ups, trades and waived players "out" for games they were never on the roster for.
            lo = int(np.searchsorted(self.dates, np.datetime64(first)))
            hi = int(np.searchsorted(self.dates, np.datetime64(last), side="right") - 1)
            pos = r.sort_values("date").athlete_position_abbreviation.iloc[-1]
            out = np.zeros(self.n, bool)
            out[lo:hi + 1] = ~played[lo:hi + 1]
            self.players[aid] = dict(
                played=played, st=st, out=out, pos=POS.get(pos, 1), name=r.athlete_display_name.iloc[0],
                gp=int(played.sum()), mpg=float(np.nanmean(st[played, 0])),
                usg=float(np.nanmean(st[played, 8] + 0.44 * st[played, 9] + st[played, 7])),
            )
        # rotation = regular contributors; only they count as meaningful absences
        for p in self.players.values():
            p["rot"] = p["gp"] >= 6 and p["mpg"] >= 15
        order = sorted(self.players, key=lambda a: -self.players[a]["mpg"])
        for rank, a in enumerate(order):
            self.players[a]["starter"] = rank < 5


def build_team_seasons(raw, played):
    tg = team_games(played)
    listed = {k: (r.date.min(), r.date.max()) for k, r in raw.groupby(["season", "team_id", "athlete_id"])}
    out = {}
    for (season, team), games in tg.groupby(["season", "team_id"]):
        rows = played[(played.season == season) & (played.team_id == team)]
        lst = {a: listed[(season, team, a)] for a in rows.athlete_id.unique()}
        out[(season, team)] = TeamSeason(season, team, games, rows, lst)
    return out, tg


def missing_vectors(ts):
    """Per game: missing rotation minutes by position (G, F, C), missing usage share, and absentee ids."""
    n = ts.n
    mv = np.zeros((n, 3))
    usg_out = np.zeros(n)
    absent = [[] for _ in range(n)]
    usg_total = sum(p["usg"] for p in ts.players.values() if p["mpg"] >= 8) or 1.0
    for aid, p in ts.players.items():
        if not p["rot"]:
            continue
        for i in np.nonzero(p["out"])[0]:
            mv[i, p["pos"]] += p["mpg"]
            usg_out[i] += p["usg"]
            absent[i].append(aid)
    return mv, usg_out / usg_total, absent
