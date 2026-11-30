import { loadLab, PRESETS, sgn, el, LABEL } from "../lab/lab.js";
import { parseDraft, analyze, demoDraft } from "./autopsy.js";

const $ = (s, r = document) => r.querySelector(s);
const PALETTE = ["#0072b2", "#d55e00", "#009e73", "#cc79a7", "#e69f00", "#56b4e9", "#8a6d00", "#7a3db8", "#c0392b", "#2f4f4f", "#6b8e23", "#a0522d", "#4682b4", "#b8860b"];
const st = { season: "2026-27", mode: "points", preset: "standard", w: { ...PRESETS.standard.w }, picks: [], res: null, team: null, hi: null };
let lab;

const last = (n) => n.replace(/ (Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").slice(-1)[0];
const fmt = (v) => (st.mode === "points" ? Math.round(v).toLocaleString() : v.toFixed(1));
const sg = (v) => (st.mode === "points" ? (Math.round(v) === 0 ? "0" : (v > 0 ? "+" : "−") + Math.abs(Math.round(v)).toLocaleString()) : sgn(v, 1));
const colour = (team) => PALETTE[st.res.teams.map((t) => t.team).sort().indexOf(team) % PALETTE.length];

function run() {
  const res = analyze(st.picks, lab, { season: st.season, mode: st.mode, w: st.w });
  st.res = res;
  if (!st.team || !res.teams.find((t) => t.team === st.team)) st.team = res.teams[0] && res.teams[0].team;
  render();
  try { localStorage.setItem("fhl-league", JSON.stringify(st.picks)); } catch {}
}

function render() {
  const r = st.res; if (!r) return;
  $("#warn").innerHTML = r.unmatched.length ? `<div class="warn"><b>${r.unmatched.length} name${r.unmatched.length > 1 ? "s" : ""} not matched</b> and left out: ${r.unmatched.slice(0, 8).map((u) => u.player).join(", ")}${r.unmatched.length > 8 ? "…" : ""}. Players who have not appeared in a 2025-26 or 2026-27 box score are not in the data.</div>` : "";
  if (!r.picks.length) { $("#stats").innerHTML = ""; return; }
  stats(r); scatter(r); teams(r); heat(r); lists(r); detail(r);
}

function stats(r) {
  const steal = r.picks.reduce((a, b) => (b.voe > a.voe ? b : a)), bust = r.picks.reduce((a, b) => (b.voe < a.voe ? b : a)), top = r.teams[0];
  const c = (b, l) => `<div class="stat"><b>${b}</b><span>${l}</span></div>`;
  $("#stats").innerHTML = c(r.picks.length, `picks across ${r.nTeams} teams`) + c(last(steal.name), `biggest steal, pick ${steal.pick} finished #${steal.finish}`) + c(last(bust.name), `biggest bust, pick ${bust.pick} finished #${bust.finish}`) + c(top.grade, `best draft: ${top.team}`);
}

function scatter(r) {
  const root = $("#scatter"); root.innerHTML = "";
  const W = 760, H = 460, m = { l: 48, r: 14, t: 12, b: 44 }, N = r.picks.length;
  const X = (v) => m.l + (v - 0.5) / N * (W - m.l - m.r), Y = (v) => m.t + (v - 0.5) / N * (H - m.t - m.b);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Draft pick versus finish rank" }, root);
  for (let v = 0; v <= N; v += Math.ceil(N / 6 / 10) * 10) {
    if (v === 0) continue;
    el("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: "var(--rule)", "stroke-dasharray": "2 3" }, svg);
    el("text", { x: m.l - 6, y: Y(v) + 4, "text-anchor": "end", "font-size": 11, style: "fill:var(--muted)" }, svg).textContent = v;
    el("text", { x: X(v), y: H - m.b + 16, "text-anchor": "middle", "font-size": 11, style: "fill:var(--muted)" }, svg).textContent = v;
  }
  el("line", { x1: X(0.5), y1: Y(0.5), x2: X(N + 0.5), y2: Y(N + 0.5), stroke: "var(--ink)", "stroke-width": 1.5 }, svg);
  el("text", { x: W - m.r - 4, y: m.t + 14, "text-anchor": "end", "font-size": 12, "font-weight": 700, style: "fill:var(--blue)" }, svg).textContent = "";
  el("text", { x: X(N * 0.08), y: Y(N * 0.62), "font-size": 13, "font-weight": 700, style: "fill:var(--muted)" }, svg).textContent = "BUSTS → (lower left)";
  const lab1 = el("text", { x: X(N * 0.62), y: Y(N * 0.12), "font-size": 13, "font-weight": 700, style: "fill:var(--marker)" }, svg); lab1.textContent = "STEALS → (upper right)";
  el("text", { x: (W + m.l) / 2, y: H - 6, "text-anchor": "middle", "font-size": 12 }, svg).textContent = "Pick number";
  el("text", { x: 12, y: H / 2, "text-anchor": "middle", "font-size": 12, transform: `rotate(-90 12 ${H / 2})` }, svg).textContent = "Finish rank (1 = best)";
  const tip = $("#tip");
  for (const p of r.picks) {
    const on = !st.hi || st.hi === p.team;
    const c = el("circle", { cx: X(p.slot), cy: Y(p.finish), r: on ? 5 : 3.2, fill: colour(p.team), "fill-opacity": on ? 0.9 : 0.25, stroke: "var(--paper)", "stroke-width": 1 }, svg);
    c.addEventListener("mousemove", (e) => { tip.style.display = "block"; tip.style.left = e.pageX + 12 + "px"; tip.style.top = e.pageY + 12 + "px"; tip.textContent = `${p.name} · ${p.team} · pick ${p.pick}, finished #${p.finish} (${sg(p.voe)} ${r.unit})`; });
    c.addEventListener("mouseleave", () => (tip.style.display = "none"));
  }
}

function teams(r) {
  const maxV = Math.max(...r.teams.map((t) => Math.abs(t.voe))) || 1, maxL = Math.max(...r.teams.map((t) => t.left)) || 1;
  const t = $("#teams");
  t.innerHTML = `<thead><tr><th>Team</th><th class="n">Grade</th><th class="n">Value over expected (${r.unit})</th><th></th><th class="n">Best pick</th><th class="n">Worst pick</th><th class="n">Left on the table</th></tr></thead>`;
  const tb = document.createElement("tbody");
  for (const x of r.teams) {
    const tr = document.createElement("tr"); tr.dataset.team = x.team; if (st.hi === x.team) tr.className = "sel";
    const w = Math.abs(x.voe) / maxV * 50;
    tr.innerHTML = `<td class="nm"><span class="dot" style="background:${colour(x.team)}"></span>${x.team}</td><td class="n grade">${x.grade}</td><td class="n ${x.voe >= 0 ? "pos" : "neg"}">${sg(x.voe)}</td>
      <td style="width:16%"><div class="bar"><span style="position:absolute;left:50%;top:-2px;bottom:-2px;border-left:1px solid var(--ink)"></span><i style="position:absolute;${x.voe >= 0 ? "left:50%" : "right:50%"};width:${w}%;background:${x.voe >= 0 ? "var(--blue)" : "var(--marker)"}"></i></div></td>
      <td class="n">${last(x.bestPick.name)} <small class="pos">${sg(x.bestPick.voe)}</small></td><td class="n">${last(x.worstPick.name)} <small class="neg">${sg(x.worstPick.voe)}</small></td><td class="n">${fmt(x.left)}</td>`;
    tr.onclick = () => { st.hi = st.hi === x.team ? null : x.team; st.team = x.team; $("#teamSel").value = x.team; scatter(r); teams(r); detail(r); };
    tb.appendChild(tr);
  }
  t.appendChild(tb);
  $("#teamSel").innerHTML = r.teams.map((x) => `<option ${x.team === st.team ? "selected" : ""}>${x.team}</option>`).join("");
}

function heat(r) {
  const spread = Math.max(1e-9, ...r.picks.map((p) => Math.abs(p.voe))) * 0.6;
  const col = (v) => { const a = Math.min(1, Math.abs(v) / spread); return v >= 0 ? `color-mix(in srgb, var(--blue) ${Math.round(a * 85)}%, var(--paper))` : `color-mix(in srgb, var(--marker) ${Math.round(a * 85)}%, var(--paper))`; };
  let h = `<table class="heat"><thead><tr><th class="t">Team</th>${Array.from({ length: r.rounds }, (_, i) => `<th>R${i + 1}</th>`).join("")}</tr></thead><tbody>`;
  for (const t of r.teams) {
    h += `<tr><th class="t"><span class="dot" style="background:${colour(t.team)}"></span>${t.team}</th>`;
    for (let i = 1; i <= r.rounds; i++) {
      const p = t.picks.find((x) => r.roundOf(x.slot) === i);
      h += p ? `<td><div style="background:${col(p.voe)}" title="${p.name}: pick ${p.pick}, finished #${p.finish}, ${sg(p.voe)} ${r.unit}">${Math.abs(p.delta) >= 1 ? (p.delta > 0 ? "+" : "−") + Math.abs(p.delta) : "0"}</div></td>` : `<td></td>`;
    }
    h += "</tr>";
  }
  $("#heat").innerHTML = h + `</tbody></table><p class="muted" style="font-size:.88rem;margin:.4rem 0 0">Numbers are finish rank gained (+) or lost (−) versus pick number. Hover for the player.</p>`;
}

function lists(r) {
  const row = (p, good) => `<tr><td class="nm">${p.name}<small>${p.team}</small></td><td class="n">#${p.pick}</td><td class="n">#${p.finish}</td><td class="n ${good ? "pos" : "neg"}">${sg(p.voe)}</td></tr>`;
  const mk = (title, arr, good) => `<h3 style="margin:.2rem 0;font-family:var(--display)">${title}</h3><table class="rows"><thead><tr><th>Player (fantasy team)</th><th class="n">Pick</th><th class="n">Finish</th><th class="n">${r.unit}</th></tr></thead><tbody>${arr.map((p) => row(p, good)).join("")}</tbody></table>`;
  const s = [...r.picks].sort((a, b) => b.voe - a.voe).slice(0, 8), b = [...r.picks].sort((a, b) => a.voe - b.voe).slice(0, 8);
  $("#steals").innerHTML = mk("Steals", s, true); $("#busts").innerHTML = mk("Busts", b, false);
}

function detail(r) {
  const t = r.teams.find((x) => x.team === st.team); if (!t) return;
  $("#detail").innerHTML = `<thead><tr><th>Rd</th><th>Player</th><th class="n">Pick</th><th class="n">Finish</th><th class="n">GP</th><th class="n">Value</th><th class="n">vs. expected</th><th>Best player taken later by another team</th></tr></thead><tbody>` +
    t.picks.map((p) => `<tr><td>${r.roundOf(p.slot)}</td><td class="nm">${p.name}<small>${p.pos} · ${p.nba}</small></td><td class="n">#${p.pick}</td><td class="n">#${p.finish}</td><td class="n">${p.gp}</td><td class="n">${fmt(p.value)}</td><td class="n ${p.voe >= 0 ? "pos" : "neg"}">${sg(p.voe)}</td><td>${p.passed ? `${p.passed.name} <small class="muted">pick ${p.passed.pick}, ${sg(p.passed.value - p.value)}</small>` : "<span class='muted'>—</span>"}</td></tr>`).join("") + "</tbody>";
}

function controls() {
  $("#settings").innerHTML = `<label>Season <select id="season"><option value="2026-27">2026-27 so far</option><option value="2025-26">2025-26 full</option></select></label>
    <label>Format <select id="mode"><option value="points">Points league</option><option value="cat">9-category</option></select></label>`;
  $("#season").value = st.season; $("#mode").value = st.mode;
  $("#season").onchange = (e) => { st.season = e.target.value; run(); };
  $("#mode").onchange = (e) => { st.mode = e.target.value; weights(); run(); };
  weights();
}
function weights() {
  const root = $("#weights");
  if (st.mode !== "points") { root.innerHTML = ""; return; }
  root.innerHTML = `<label>Scoring <select id="preset">${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}" ${k === st.preset ? "selected" : ""}>${v.name}</option>`).join("")}<option value="custom" ${st.preset === "custom" ? "selected" : ""}>Custom</option></select></label>` +
    ["pts", "reb", "ast", "stl", "blk", "tov", "tpm"].map((k) => `<label>${LABEL[k]}<input type="number" step="0.5" data-k="${k}" value="${st.w[k] ?? 0}"></label>`).join("");
  $("#preset").onchange = (e) => { if (e.target.value !== "custom") { st.preset = e.target.value; st.w = { ...PRESETS[st.preset].w }; } weights(); run(); };
  root.querySelectorAll("input").forEach((i) => (i.oninput = () => { st.w[i.dataset.k] = parseFloat(i.value) || 0; st.preset = "custom"; $("#preset").value = "custom"; run(); }));
}

function load(text, label) {
  const p = parseDraft(text);
  if (p.errors.length && !p.picks.length) { $("#warn").innerHTML = `<div class="warn">${p.errors[0]}</div>`; return; }
  st.picks = p.picks; st.team = null; st.hi = null; run();
  if (p.errors.length) $("#warn").insertAdjacentHTML("beforeend", `<div class="warn">${p.errors.length} line(s) skipped. ${p.errors[0]}</div>`);
}

(async function init() {
  lab = await loadLab(); $("#asof").textContent = lab.asof; controls();
  $("#run").onclick = () => load($("#csv").value);
  $("#demo").onclick = () => { const d = demoDraft(lab); $("#csv").value = "pick,team,player\n" + d.map((x) => `${x.pick},${x.team},${x.player}`).join("\n"); load($("#csv").value); };
  $("#file").onchange = async (e) => { const f = e.target.files[0]; if (f) { const t = await f.text(); $("#csv").value = t; load(t); } };
  $("#teamSel").onchange = (e) => { st.team = e.target.value; detail(st.res); };
  $("#demo").click();
})();
