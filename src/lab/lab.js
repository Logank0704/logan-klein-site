// Shared helpers for the Fantasy Hoops Lab tools. Plain ES module, no dependencies, runs in browsers and Node.

export const STATS = ["min", "pts", "reb", "ast", "tpm", "stl", "blk", "tov", "fga", "fta"];
export const LABEL = { min: "MIN", pts: "PTS", reb: "REB", ast: "AST", tpm: "3PM", stl: "STL", blk: "BLK", tov: "TO", fga: "FGA", fta: "FTA" };

/** Points-league weights. Editable in the UI. */
export const PRESETS = {
  standard: { name: "Standard points", w: { pts: 1, reb: 1.2, ast: 1.5, stl: 3, blk: 3, tov: -1, tpm: 0 } },
  threes: { name: "Points + 3PM", w: { pts: 1, reb: 1.2, ast: 1.5, stl: 3, blk: 3, tov: -1, tpm: 1 } },
  espn: { name: "ESPN-style", w: { pts: 1, reb: 1, ast: 2, stl: 4, blk: 4, tov: -2, tpm: 1 } },
};

export function fantasy(stats, w) {
  let t = 0;
  for (const k in w) if (stats[k] !== undefined) t += w[k] * stats[k];
  return t;
}

/** Same thing for an array laid out in STATS order. */
export function fantasyArr(arr, w) {
  let t = 0;
  STATS.forEach((k, i) => { if (w[k]) t += w[k] * arr[i]; });
  return t;
}

export function normName(s) {
  return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[.'’]/g, "").replace(/-/g, " ").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, "").replace(/\s+/g, " ").trim();
}

export const sgn = (v, d = 1) => { const t = Math.abs(v).toFixed(d); return (+t === 0 ? "" : v > 0 ? "+" : "−") + t; };

const LINE = ["gp", "min", "pts", "reb", "ast", "tpm", "stl", "blk", "tov", "fgm", "fga", "ftm", "fta"];
export function lineObj(a) { const o = {}; LINE.forEach((k, i) => { o[k] = a[i]; }); return o; }

export function hydrate(raw) {
  const players = raw.players.map(([id, name, team, pos, s26, s27, cur]) => ({
    id, name, team, pos, s26: lineObj(s26), s27: lineObj(s27), current: !!cur, key: normName(name),
  }));
  const byId = new Map(players.map((p) => [p.id, p]));
  const byKey = new Map();
  players.forEach((p) => { if (!byKey.has(p.key)) byKey.set(p.key, p); });
  return { ...raw, players, byId, byKey };
}

/** meta.json plus p1..pN.json (player shards). Pure merge so Node tests can use it too. */
export function mergeLab(meta, parts) { return { ...meta, players: parts.flat() }; }

export async function loadLab(base = "../lab/") {
  const get = (f) => fetch(base + f).then((r) => { if (!r.ok) throw new Error("Could not load " + f); return r.json(); });
  const meta = await get("meta.json");
  const parts = await Promise.all(Array.from({ length: meta.parts }, (_, i) => get(`p${i + 1}.json`)));
  return hydrate(mergeLab(meta, parts));
}

export const el = (name, attrs = {}, parent) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};

/** Text colour that stays readable on a team colour. */
export function onColour(hex) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? "#000" : "#fff";
}
