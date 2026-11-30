// Trade Lab maths. Pure functions, used by the page and by tests/trade.test.mjs.
import { PRESETS } from "../lab/lab.js";
import { CATS } from "../draft-autopsy/autopsy.js";

export const TOP_N = 10;
const AVAIL_PRIOR = 0.85, AVAIL_GAMES = 8;
const RATE = ["pts", "reb", "ast", "tpm", "stl", "blk", "tov", "fgm", "fga", "ftm", "fta"];

/** Per-game rate blend: this season's rate weighted by games played, last season's rate weighted by proj.k games. */
export function project(p, lab, proj) {
  const a = p.s27, b = p.s26, usePrior = b.gp >= 10;
  const wa = a.gp, wb = usePrior ? proj.k : 0, rate = {};
  for (const k of RATE) rate[k] = wa + wb > 0 ? (wa * a[k] + wb * (usePrior ? b[k] : 0)) / (wa + wb) : 0;
  const tg = lab.team_games[p.team] || 0, left = lab.remaining[p.team] || 0;
  const avail = (a.gp + AVAIL_PRIOR * AVAIL_GAMES) / (tg + AVAIL_GAMES);
  return { rate, left, avail, games: left * avail, min: a.gp ? a.min : b.min };
}

function zTable(projs, players) {
  const pool = players.filter((p) => projs.get(p.id).min >= 20 && projs.get(p.id).games > 0);
  const sum = (f) => pool.reduce((s, p) => s + f(projs.get(p.id).rate), 0);
  const fgp = sum((r) => r.fgm) / Math.max(1e-9, sum((r) => r.fga)), ftp = sum((r) => r.ftm) / Math.max(1e-9, sum((r) => r.fta));
  const raw = (r) => ({ pts: r.pts, reb: r.reb, ast: r.ast, tpm: r.tpm, stl: r.stl, blk: r.blk, tov: -r.tov, fg: r.fgm - fgp * r.fga, ft: r.ftm - ftp * r.fta });
  const st = {};
  for (const k of CATS) { const xs = pool.map((p) => raw(projs.get(p.id).rate)[k]), m = xs.reduce((a, b) => a + b, 0) / xs.length; st[k] = { m, sd: Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) || 1 }; }
  return { raw, st, fgp, ftp };
}

/** Everything the page needs for each player: ROS value, per-game value, uncertainty. */
export function buildValues(lab, proj, mode = "points", w = PRESETS.standard.w) {
  const projs = new Map(lab.players.map((p) => [p.id, project(p, lab, proj)]));
  const maxG = Math.max(1, ...[...projs.values()].map((x) => x.games));
  const zt = mode === "cat" ? zTable(projs, lab.players) : null;
  const out = new Map();
  for (const p of lab.players) {
    const pr = projs.get(p.id), r = pr.rate;
    let perGame;
    if (mode === "points") perGame = w.pts * r.pts + w.reb * r.reb + w.ast * r.ast + w.stl * r.stl + w.blk * r.blk + w.tov * r.tov + (w.tpm || 0) * r.tpm;
    else { const q = zt.raw(r); perGame = CATS.reduce((s, k) => s + (q[k] - zt.st[k].m) / zt.st[k].sd, 0); }
    const share = mode === "points" ? pr.games : pr.games / maxG;
    const value = pr.games > 0 ? perGame * share : 0;
    // uncertainty: the backtested relative error on the rate. In 9-cat a floor of 1 z keeps average players from looking certain.
    const sd = proj.sd_rel * (mode === "points" ? Math.abs(perGame) : Math.abs(perGame) + 1) * share;
    out.set(p.id, { id: p.id, name: p.name, team: p.team, pos: p.pos, perGame, value, sd, games: pr.games, rate: r, min: pr.min });
  }
  return { vals: out, zt };
}

/* ---------- future draft picks ---------- */
// A pick is priced like the rest-of-season value of the player ranked `rank` today (by round) ABOVE a replacement-level player
// (rank REPL_RANK), cut by `disc` for each season before the draftee could play, floored at 0. Uncertainty is wide. Picks add to market value only:
// they cannot play, so they never enter a lineup. These numbers are assumptions, not fitted to any league.
export const SEASON_START = 2026; // the 2026-27 season; a 2027 pick plays in 2027-28, one season out
export const REPL_RANK = 150; // roughly the last rostered player in a 10-team, 15-man league
export const PICK_DEFAULTS = { rank: { 1: 60, 2: 110, 3: 150, 4: 190 }, disc: 0.85, sdRel: 0.75 };
export const pickName = (p) => `${p.year} round ${p.round} pick`;

/** entries: [{id, team, year, round}] -> Map id -> value record shaped like a player's, flagged pick:true. */
export function pickValues(entries, vals, pp) {
  const curve = [...vals.values()].filter((x) => !x.pick).map((x) => x.value).sort((a, b) => b - a);
  const at = (r) => (curve.length ? curve[Math.min(curve.length, Math.max(1, Math.round(r))) - 1] : 0);
  const scale = Math.max(at(30) - at(REPL_RANK), 1e-9) * 0.35;
  const out = new Map();
  for (const e of entries) {
    const rank = pp.rank[e.round] ?? pp.rank[4], away = Math.max(1, e.year - SEASON_START);
    const value = Math.max(0, at(rank) - at(REPL_RANK)) * Math.pow(pp.disc, away);
    out.set(e.id, { id: e.id, name: pickName(e), team: e.team, pos: "Pick", pick: true, rank, away, year: e.year, round: e.round, perGame: 0, value, sd: pp.sdRel * Math.max(Math.abs(value), scale), games: 0, rate: {}, min: 0 });
  }
  return out;
}

export function rosters(picks, lab, normName) {
  const R = new Map(), unmatched = [];
  for (const k of picks) {
    const p = lab.byKey.get(normName(k.player));
    if (!p) { unmatched.push(k); continue; }
    if (!R.has(k.team)) R.set(k.team, []);
    if (!R.get(k.team).includes(p.id)) R.get(k.team).push(p.id);
  }
  return { rosters: R, unmatched };
}

const lineup = (ids, vals) => ids.map((i) => vals.get(i)).filter((x) => x && !x.pick).sort((a, b) => b.value - a.value).slice(0, TOP_N);

/** Team strength: lineup value (best 10 players' rest-of-season value) and, for 9-cat, per-game category totals of that lineup. */
export function teamProfile(ids, vals, mode, zt) {
  const L = lineup(ids, vals), value = L.reduce((s, x) => s + x.value, 0);
  if (mode !== "cat") return { value, cats: null };
  const t = { pts: 0, reb: 0, ast: 0, tpm: 0, stl: 0, blk: 0, tov: 0, fgm: 0, fga: 0, ftm: 0, fta: 0 };
  for (const x of L) for (const k in t) t[k] += x.rate[k];
  const cats = { pts: t.pts, reb: t.reb, ast: t.ast, tpm: t.tpm, stl: t.stl, blk: t.blk, tov: -t.tov, fg: t.fgm / Math.max(1e-9, t.fga), ft: t.ftm / Math.max(1e-9, t.fta) };
  return { value, cats };
}

/** Rank of `v` among `all` (1 = best, higher is better). */
const rankOf = (v, all) => 1 + all.filter((x) => x > v + 1e-12).length;

/** Evaluate a trade between teams A and B. give = ids A sends, get = ids A receives. */
export function evaluate(R, vals, zt, mode, A, B, give, get) {
  const after = new Map([...R].map(([t, ids]) => [t, ids.slice()]));
  after.set(A, R.get(A).filter((i) => !give.includes(i)).concat(get));
  after.set(B, R.get(B).filter((i) => !get.includes(i)).concat(give));
  const before = new Map([...R].map(([t, ids]) => [t, teamProfile(ids, vals, mode, zt)]));
  const post = new Map([...after].map(([t, ids]) => [t, teamProfile(ids, vals, mode, zt)]));
  const teams = [...R.keys()];
  const side = (T) => {
    const b = before.get(T), a = post.get(T);
    const o = { team: T, lineupBefore: b.value, lineupAfter: a.value, gain: a.value - b.value, rankBefore: rankOf(b.value, teams.map((t) => before.get(t).value)), rankAfter: rankOf(a.value, teams.map((t) => post.get(t).value)) };
    // rank after must compare against the OTHER team's post-trade profile too
    if (mode === "cat") {
      o.cats = CATS.map((k) => ({ k, before: b.cats[k], after: a.cats[k], rankBefore: rankOf(b.cats[k], teams.map((t) => before.get(t).cats[k])), rankAfter: rankOf(a.cats[k], teams.map((t) => post.get(t).cats[k])) }));
    }
    return o;
  };
  const sum = (ids, f) => ids.reduce((s, i) => s + f(vals.get(i)), 0);
  const aGets = sum(get, (x) => x.value), aGives = sum(give, (x) => x.value);
  const diff = aGets - aGives, sd = Math.sqrt(sum(get, (x) => x.sd ** 2) + sum(give, (x) => x.sd ** 2)) || 1e-9;
  const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
  const pA = 0.5 * (1 + erf(diff / sd / Math.SQRT2)); // chance A's side really ends up worth more
  return { A: side(A), B: side(B), market: { aGets, aGives, diff, sd, pA }, after };
}
