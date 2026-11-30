// Builds the three homepage thumbnails from real model output (not mock-ups).
import { readFileSync, writeFileSync } from "node:fs";
import { hydrate, normName, PRESETS } from "../src/lab/lab.js";
import { analyze, demoDraft } from "../src/draft-autopsy/autopsy.js";
import { buildValues, rosters, evaluate } from "../src/trade-lab/trade.js";
import { teamRipple } from "../src/injury-ripple/model.js";
const rd = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
import { loadLabSync, loadRipple, loadProj } from "./load.mjs";
const lab = loadLabSync(), rp = loadRipple(), proj = loadProj();
const T = (x, y, s, extra = "") => `<text x="${x}" y="${y}" style="font-size:11px;${extra}">${s}</text>`;
const title = (s) => `<text x="34" y="14" style="font-size:11px;font-weight:600;fill:var(--muted)">${s}</text>`;
const wrap = (label, body) => `<svg viewBox="0 0 400 240" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const esc = (s) => s.replace(/&/g, "&amp;");

// 1. Ripple: minutes picked up by teammates when Cade Cunningham sits (DET)
const cade = lab.players.find((p) => p.name === "Cade Cunningham");
const r = teamRipple(rp, cade.team, [cade.id]);
const gains = [...r].map(([id, d]) => ({ n: lab.byId.get(id).name, m: d[0] })).sort((a, b) => b.m - a.m).slice(0, 6);
const mx = gains[0].m; let b1 = title(`Minutes gained when ${cade.name} sits`);
gains.forEach((g, i) => { const y = 34 + i * 31, w = g.m / mx * 190; b1 += `<rect x="130" y="${y}" width="${w.toFixed(1)}" height="20" fill="var(--marker)"/>` + T(124, y + 14, esc(g.n.split(" ").slice(-1)[0]), "text-anchor:end;fill:var(--ink);font-weight:600") + T(136 + w, y + 14, "+" + g.m.toFixed(1), "fill:var(--ink)"); });
b1 += T(34, 230, "Modelled from 2026-27 box scores", "fill:var(--muted)");

// 2. Draft: pick vs finish scatter for the demo league
const a = analyze(demoDraft(lab), lab, { season: "2026-27", mode: "points" });
const N = a.picks.length, X = (v) => 34 + v / N * 340, Y = (v) => 26 + v / N * 176;
let b2 = title("Pick vs. where the player finished") + `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(N)}" y2="${Y(N)}" stroke="var(--ink)" stroke-width="1.2"/>`;
a.picks.forEach((p) => { const c = p.voe > 0 ? "var(--blue)" : "var(--marker)"; b2 += `<circle cx="${X(p.slot).toFixed(1)}" cy="${Y(p.finish).toFixed(1)}" r="2.6" fill="${c}" fill-opacity=".8"/>`; });
b2 += T(34, 222, "Pick number →", "fill:var(--muted)") + T(374, 222, "above the line = steal", "fill:var(--muted);text-anchor:end");

// 3. Trade: market value vs lineup change for a sample trade
const { vals, zt } = buildValues(lab, proj, "points", PRESETS.standard.w), { rosters: R } = rosters(demoDraft(lab), lab, normName);
const [A, B] = [...R.keys()], srt = (t) => [...R.get(t)].sort((x, y) => vals.get(y).value - vals.get(x).value);
const e = evaluate(R, vals, zt, "points", A, B, [srt(A)[1]], [srt(B)[2], srt(B)[7]]);
const rows = [["Market value", e.market.diff], [`${A.split(" ")[0]} lineup`, e.A.gain], [`${B.split(" ")[0]} lineup`, e.B.gain]];
const m3 = Math.max(...rows.map((x) => Math.abs(x[1]))); let b3 = title("One sample 2-for-1 trade, fantasy points") + `<line x1="215" x2="215" y1="30" y2="190" stroke="var(--ink)"/>`;
rows.forEach(([l, v], i) => { const y = 44 + i * 50, w = Math.abs(v) / m3 * 140; b3 += `<rect x="${v >= 0 ? 215 : 215 - w}" y="${y}" width="${w.toFixed(1)}" height="26" fill="${v >= 0 ? "var(--blue)" : "var(--marker)"}"/>` + T(34, y + 18, l, "fill:var(--ink);font-weight:600") + T(v >= 0 ? 221 + w : 209 - w, y + 18, (v > 0 ? "+" : "−") + Math.abs(Math.round(v)), `fill:var(--ink);${v >= 0 ? "" : "text-anchor:end"}`); });
b3 += T(34, 222, "Wins on market value, loses on lineup", "fill:var(--muted)");
const out = { rip: wrap("Minutes gained by teammates", b1), draft: wrap("Draft pick versus finish", b2), trade: wrap("Trade value versus lineup change", b3), facts: { cade: cade.name, top: gains[0], N, steal: a.picks.reduce((x, y) => (y.voe > x.voe ? y : x)).name, market: e.market.diff, gA: e.A.gain, gB: e.B.gain } };
writeFileSync("/tmp/fun_thumbs.json", JSON.stringify(out)); console.log(out.facts);
