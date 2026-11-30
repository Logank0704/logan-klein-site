// Draft autopsy maths. Pure functions, no DOM. Used by the page and by tests/autopsy.test.mjs.
import { PRESETS, normName } from "../lab/lab.js";

export const CATS = ["pts", "reb", "ast", "tpm", "stl", "blk", "tov", "fg", "ft"];
export const CAT_LABEL = { pts: "PTS", reb: "REB", ast: "AST", tpm: "3PM", stl: "STL", blk: "BLK", tov: "TO", fg: "FG%", ft: "FT%" };
export const TOP_N = 10; // a team's score is its best 10 players, a rough starting lineup

/* ---------- CSV import ---------- */
export function splitCsvLine(line) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === "," || c === "\t") { out.push(cur.trim()); cur = ""; } else cur += c;
  }
  out.push(cur.trim()); return out;
}

/** Accepts: header with pick/team/player columns (any order, extra columns ignored); or rows `pick,team,player`; or `team,player` in draft order. */
export function parseDraft(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { picks: [], errors: ["Nothing to read."] };
  const rows = lines.map(splitCsvLine), errors = [];
  let col = null, start = 0;
  const head = rows[0].map((h) => h.toLowerCase());
  if (head.filter((h) => /^(pick|overall|overall pick|#|no\.?|round|rd|team|team name|owner|manager|franchise|player|player name|name)$/.test(h)).length >= 2) {
    col = {
      pick: head.findIndex((h) => /^(overall|pick|#|no)/.test(h) && !/round/.test(h)),
      team: head.findIndex((h) => /(team|owner|manager|franchise)/.test(h)),
      player: head.findIndex((h) => /(player|name)/.test(h)),
    };
    start = 1;
    if (col.player < 0 || col.team < 0) return { picks: [], errors: ["Header needs a team column and a player column."] };
  } else {
    const n = rows[0].length;
    col = /^\d+$/.test(rows[0][0]) ? (n >= 4 ? { pick: 1 - 1, team: 2, player: 3 } : { pick: 0, team: 1, player: 2 }) : { pick: -1, team: 0, player: 1 };
    // `round,pick,team,player` rows: use the second numeric column as the overall pick
    if (n >= 4 && /^\d+$/.test(rows[0][1])) col = { pick: 1, team: 2, player: 3 };
  }
  const picks = [];
  for (let i = start; i < rows.length; i++) {
    const r = rows[i], player = r[col.player], team = r[col.team];
    if (!player || !team) { errors.push(`Line ${i + 1}: needs a team and a player.`); continue; }
    let pick = col.pick >= 0 ? parseInt(r[col.pick], 10) : picks.length + 1;
    if (!Number.isFinite(pick)) pick = picks.length + 1;
    picks.push({ pick, team, player });
  }
  picks.sort((a, b) => a.pick - b.pick);
  return { picks, errors };
}

/* ---------- player values ---------- */
export function seasonLine(p, season) { return season === "2025-26" ? p.s26 : p.s27; }

const perGame = (l, k) => (l.gp ? l[k] : 0);

/** 9-category z-scores per game, relative to the usual fantasy pool (20+ mpg, enough games). */
export function catZ(players, season) {
  const pool = players.filter((p) => { const l = seasonLine(p, season); return l.gp >= 8 && l.min >= 20; });
  const fgp = pool.reduce((a, p) => a + seasonLine(p, season).fgm, 0) / Math.max(1e-9, pool.reduce((a, p) => a + seasonLine(p, season).fga, 0));
  const ftp = pool.reduce((a, p) => a + seasonLine(p, season).ftm, 0) / Math.max(1e-9, pool.reduce((a, p) => a + seasonLine(p, season).fta, 0));
  const raw = (l) => ({ pts: l.pts, reb: l.reb, ast: l.ast, tpm: l.tpm, stl: l.stl, blk: l.blk, tov: -l.tov, fg: l.fgm - fgp * l.fga, ft: l.ftm - ftp * l.fta });
  const stats = {};
  for (const k of CATS) {
    const xs = pool.map((p) => raw(seasonLine(p, season))[k]);
    const m = xs.reduce((a, b) => a + b, 0) / xs.length, sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) || 1;
    stats[k] = { m, sd };
  }
  const z = new Map();
  for (const p of players) {
    const l = seasonLine(p, season), r = raw(l), o = {};
    for (const k of CATS) o[k] = l.gp ? (r[k] - stats[k].m) / stats[k].sd : 0;
    z.set(p.id, o);
  }
  return z;
}

/** value(p) -> number. Points mode: total fantasy points over the games played. 9-cat: summed z per game times share of games played. */
export function valuer(players, season, mode, w) {
  if (mode === "points") {
    return (p) => { const l = seasonLine(p, season); return l.gp * (w.pts * l.pts + w.reb * l.reb + w.ast * l.ast + w.stl * l.stl + w.blk * l.blk + w.tov * l.tov + (w.tpm || 0) * l.tpm); };
  }
  const z = catZ(players, season), maxGp = Math.max(1, ...players.map((p) => seasonLine(p, season).gp));
  return (p) => { const l = seasonLine(p, season); if (!l.gp) return 0; const o = z.get(p.id); return CATS.reduce((a, k) => a + o[k], 0) * (l.gp / maxGp); };
}

/* ---------- the autopsy ---------- */
export function analyze(picksIn, lab, { season = "2026-27", mode = "points", w = PRESETS.standard.w } = {}) {
  const val = valuer(lab.players, season, mode, w), matched = [], unmatched = [];
  for (const p of picksIn) {
    const pl = lab.byKey.get(normName(p.player));
    if (pl) matched.push({ ...p, id: pl.id, name: pl.name, nba: pl.team, pos: pl.pos, value: val(pl), gp: seasonLine(pl, season).gp }); else unmatched.push(p);
  }
  // re-number picks contiguously so the "expected value at slot" logic holds when some picks failed to match
  matched.sort((a, b) => a.pick - b.pick).forEach((m, i) => { m.slot = i + 1; });
  const byValue = [...matched].sort((a, b) => b.value - a.value);
  byValue.forEach((m, i) => { m.finish = i + 1; });
  matched.forEach((m) => { m.expected = byValue[m.slot - 1].value; m.voe = m.value - m.expected; m.delta = m.slot - m.finish; });
  matched.forEach((m) => {
    const later = matched.filter((o) => o.slot > m.slot && o.team !== m.team);
    m.passed = later.length ? later.reduce((a, b) => (b.value > a.value ? b : a)) : null;
    if (m.passed && m.passed.value <= m.value) m.passed = null;
  });

  const teams = new Map();
  for (const m of matched) { if (!teams.has(m.team)) teams.set(m.team, []); teams.get(m.team).push(m); }
  const score = (arr) => [...arr].map((x) => x.value).sort((a, b) => b - a).slice(0, TOP_N).reduce((a, b) => a + b, 0);

  // Hindsight redraft: at each of a team's slots, take the best player who was still on the board then (taken at or after that slot in the real draft).
  const hindFor = (arr) => { const mine = new Set(), out = []; for (const m of arr) { const c = matched.filter((o) => o.slot >= m.slot && !mine.has(o.id)).reduce((x, y) => (y.value > x.value ? y : x)); mine.add(c.id); out.push(c); } return out; };
  const hind = new Map([...teams].map(([t, arr]) => [t, hindFor(arr)]));
  const rows = [...teams].map(([team, arr]) => {
    const total = score(arr), best = Math.max(total, score(hind.get(team)));
    return { team, picks: arr, total, hindsight: best, left: best - total, voe: arr.reduce((a, b) => a + b.voe, 0), bestPick: arr.reduce((a, b) => (b.voe > a.voe ? b : a)), worstPick: arr.reduce((a, b) => (b.voe < a.voe ? b : a)) };
  }).sort((a, b) => b.voe - a.voe);
  // Grades from each team's total value over expected, as a z-score across the league.
  const m = rows.reduce((a, r) => a + r.voe, 0) / rows.length, sd = Math.sqrt(rows.reduce((a, r) => a + (r.voe - m) ** 2, 0) / rows.length) || 1;
  const grade = (z) => (z > 1.3 ? "A" : z > 0.6 ? "A−" : z > 0.2 ? "B+" : z > -0.2 ? "B" : z > -0.6 ? "B−" : z > -1.2 ? "C" : "D");
  rows.forEach((r) => { r.z = (r.voe - m) / sd; r.grade = grade(r.z); });

  const nTeams = rows.length, rounds = Math.max(...[...teams.values()].map((a) => a.length));
  const roundOf = (slot) => Math.ceil(slot / nTeams);
  return { picks: matched, unmatched, teams: rows, byValue, nTeams, rounds, roundOf, mode, season, unit: mode === "points" ? "fantasy pts" : "z" };
}

/* ---------- demo league ---------- */
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const DEMO_TEAMS = ["Pick and Roll Call", "Zone Defenders", "Triple Threat", "Fast Break Bandits", "Glass Cleaners", "Backdoor Cuts", "Hot Hands", "Pace and Space", "Dime Droppers", "Late Clock"];

/** Synthetic snake draft. Order is last season's per-game production plus noise, so it is a plausible but invented draft. */
export function demoDraft(lab, seed = 11, nTeams = 10, rounds = 13) {
  const r = rng(seed), val = valuer(lab.players, "2025-26", "points", PRESETS.standard.w);
  const pool = lab.players.filter((p) => p.s26.gp >= 20).map((p) => ({ p, adp: -val(p) / Math.max(1, p.s26.gp) + (r() + r() + r() - 1.5) * 5.5 }));
  pool.sort((a, b) => a.adp - b.adp);
  const picks = [];
  for (let i = 0; i < nTeams * rounds && i < pool.length; i++) {
    const rd = Math.floor(i / nTeams), idx = i % nTeams, t = rd % 2 ? nTeams - 1 - idx : idx;
    picks.push({ pick: i + 1, team: DEMO_TEAMS[t % DEMO_TEAMS.length], player: pool[i].p.name });
  }
  return picks;
}
