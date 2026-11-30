// Build step: draws the three homepage thumbnails from the freshly built data and inserts the "Fun projects" section.
import { readFileSync, writeFileSync } from "node:fs";
import { hydrate, mergeLab, normName, PRESETS } from "../src/lab/lab.js";
import { analyze, demoDraft } from "../src/draft-autopsy/autopsy.js";
import { buildValues, rosters, evaluate } from "../src/trade-lab/trade.js";
import { teamRipple, mergeRipple } from "../src/injury-ripple/model.js";
const rd = (p) => JSON.parse(readFileSync(new URL("../src/" + p, import.meta.url)));
const meta = rd("lab/meta.json"), lab = hydrate(mergeLab(meta, Array.from({ length: meta.parts }, (_, i) => rd(`lab/p${i + 1}.json`))));
const rp = mergeRipple(rd("injury-ripple/core.json"), rd("injury-ripple/base.json"), rd("injury-ripple/pairs.json")), proj = rd("lab/proj.json");

const T = (x, y, s, extra = "") => `<text x="${x}" y="${y}" style="font-size:11px;${extra}">${s}</text>`;
const title = (s) => `<text x="34" y="14" style="font-size:11px;font-weight:600;fill:var(--muted)">${s}</text>`;
const wrap = (label, body) => `<svg viewBox="0 0 400 240" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const esc = (s) => s.replace(/&/g, "&amp;");

// 1. Injury Ripple: minutes picked up by teammates when the league's top scorer sits
const star = [...lab.players].filter((p) => rp.roster[p.team] && rp.base[p.id]).sort((a, b) => rp.base[b.id][0][1] - rp.base[a.id][0][1])[0];
const r = teamRipple(rp, star.team, [star.id]);
const gains = [...r].map(([id, d]) => ({ n: lab.byId.get(id).name, m: d[0] })).sort((a, b) => b.m - a.m).slice(0, 6);
let b1 = title(`Minutes gained when ${star.name} sits`);
gains.forEach((g, i) => { const y = 34 + i * 31, w = g.m / gains[0].m * 190; b1 += `<rect x="130" y="${y}" width="${w.toFixed(1)}" height="20" fill="var(--marker)"/>` + T(124, y + 14, esc(g.n.split(" ").slice(-1)[0]), "text-anchor:end;fill:var(--ink);font-weight:600") + T(136 + w, y + 14, "+" + g.m.toFixed(1), "fill:var(--ink)"); });
b1 += T(34, 230, "Modelled from 2026-27 box scores", "fill:var(--muted)");

// 2. Draft Autopsy: pick vs finish for the demo league
const a = analyze(demoDraft(lab), lab, { season: "2026-27", mode: "points" }), N = a.picks.length, X = (v) => 34 + v / N * 340, Y = (v) => 26 + v / N * 176;
let b2 = title("Pick vs. where the player finished") + `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(N)}" y2="${Y(N)}" stroke="var(--ink)" stroke-width="1.2"/>`;
a.picks.forEach((p) => { b2 += `<circle cx="${X(p.slot).toFixed(1)}" cy="${Y(p.finish).toFixed(1)}" r="2.6" fill="${p.voe > 0 ? "var(--blue)" : "var(--marker)"}" fill-opacity=".8"/>`; });
b2 += T(34, 222, "Pick number →", "fill:var(--muted)") + T(374, 222, "above the line = steal", "fill:var(--muted);text-anchor:end");

// 3. Trade Lab: market value vs lineup change for one sample trade in the demo league
const { vals, zt } = buildValues(lab, proj, "points", PRESETS.standard.w), { rosters: R } = rosters(demoDraft(lab), lab, normName);
const [A, B] = [...R.keys()], srt = (t) => [...R.get(t)].sort((x, y) => vals.get(y).value - vals.get(x).value);
const e = evaluate(R, vals, zt, "points", A, B, [srt(A)[1]], [srt(B)[2], srt(B)[7]]);
const rows = [["Market value", e.market.diff], [`${A.split(" ")[0]} lineup`, e.A.gain], [`${B.split(" ")[0]} lineup`, e.B.gain]], m3 = Math.max(...rows.map((x) => Math.abs(x[1])));
let b3 = title("One sample 2-for-1 trade, fantasy points") + `<line x1="215" x2="215" y1="30" y2="190" stroke="var(--ink)"/>`;
rows.forEach(([l, v], i) => { const y = 44 + i * 50, w = Math.abs(v) / m3 * 140; b3 += `<rect x="${v >= 0 ? 215 : 215 - w}" y="${y}" width="${w.toFixed(1)}" height="26" fill="${v >= 0 ? "var(--blue)" : "var(--marker)"}"/>` + T(34, y + 18, l, "fill:var(--ink);font-weight:600") + T(v >= 0 ? 221 + w : 209 - w, y + 18, (v > 0 ? "+" : "−") + Math.abs(Math.round(v)), `fill:var(--ink);${v >= 0 ? "" : "text-anchor:end"}`); });
b3 += T(34, 222, `Wins on market value, ${e.A.gain < 0 ? "loses" : "gains"} on lineup`, "fill:var(--muted)");

const val = rd("injury-ripple/core.json").validation, gain = Math.round((1 - proj.mse.blend / proj.mse.prior_only) * 100);
const piece = (href, label, svg, h3, p, stack, cta, big, cap) => `
        <article class="piece">
          <p class="fig"><b>${big}</b><span>${cap}</span></p>
          <div class="txt">
            <h3>${h3}</h3>
            <p>${p}</p>
            <p class="stack">NBA analytics \u00b7 ${stack}</p>
            <p class="cta"><a href="${href}">${cta}</a><a href="https://github.com/Logank0704/logan-klein-site/tree/main/src${href.replace(/\/$/, "")}">Code</a></p>
          </div>
          <a class="shot" href="${href}" aria-label="${label}">${svg}</a>
        </article>
`;
const section = `    <section class="s" id="fun" aria-labelledby="fun-t">
      <h2 class="sec" id="fun-t">Fun projects</h2>
      <p class="lede">Built for my fantasy basketball league, on real ${meta.season} NBA box scores. Same rule as above: each page says how far to trust it.</p>
      <div class="work">
${piece("/injury-ripple/", "Open Injury Ripple", wrap("Minutes gained by teammates", b1), "Injury Ripple", `Pick any upcoming NBA game and who is sitting. See which teammates and opponents are affected, and what it is worth in fantasy points. Minute shifts were tested on ${val.n_games} games the model never saw.`, "Python, JavaScript, SVG, parity-tested model", "Try it live", `${Math.round(val.mse_gain.min * 100)}%`, `less squared error on minutes than assuming nobody is out, on ${val.n_games} games the model never saw`)}${piece("/draft-autopsy/", "Open Draft Autopsy", wrap("Draft pick versus finish", b2), "Draft Autopsy", "Paste a fantasy league's draft and every pick is graded against what its slot should have returned. Steals, busts, team grades and a round-by-round map.", "JavaScript, CSV import, unit-tested", "Grade a draft", `${a.picks.length}`, "picks graded against what each draft slot should return, in the demo league")}${piece("/trade-lab/", "Open Trade Lab", wrap("Trade value versus lineup change", b3), "Trade Lab", `Build a trade and see rest-of-season value, category rank changes and the odds each side comes out ahead. In a backtest the projection cut error by ${gain}% versus last season's stats alone.`, "Python backtest, JavaScript, unit-tested", "Build a trade", `${gain}%`, "less projection error than last season's stats alone, in a backtest")}      </div>
    </section>

`;
const f = new URL("../src/index.html", import.meta.url);
let html = readFileSync(f, "utf8");
if (!html.includes('id="fun"')) {
  const marker = '    <section class="s" aria-labelledby="more-t">';
  if (!html.includes(marker)) throw new Error("homepage marker not found");
  html = html.replace(marker, () => section + marker).replace('<li><a href="#work">Work</a></li>', '<li><a href="#work">Work</a></li><li><a href="#fun">Fun</a></li>');
  writeFileSync(f, html);
}
console.log("homepage updated; star", star.name, "gain%", gain, "games", val.n_games);
