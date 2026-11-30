import { SCENARIOS, CONTROLS, makeDraws, simulate, mean, quantile, exceed, costOf, netBenefit, bestBundle } from "./sim.js";

const $ = (id) => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const el = (n, a = {}, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
const money = (v) => (v < 0 ? "−" : "") + (Math.abs(v) >= 1e6 ? "$" + (Math.abs(v) / 1e6).toFixed(2) + "M" : "$" + Math.round(Math.abs(v) / 1e3) + "k");

const SHORT = { mfa: "Multi-factor auth", train: "Phishing training", patch: "30-day patching", edr: "EDR monitoring", backup: "Backups + IR plan" };
const draws = makeDraws(2026, 10000);
const scen = SCENARIOS.map((s) => ({ ...s }));
const active = new Set(["mfa"]);
let base;

// Controls
CONTROLS.forEach((c) => {
  const b = document.createElement("button");
  b.setAttribute("aria-pressed", active.has(c.id));
  b.innerHTML = `<span class="c">${money(c.cost)}/yr</span><b>${c.name}</b><small>${c.effect}</small>`;
  b.addEventListener("click", () => { active.has(c.id) ? active.delete(c.id) : active.add(c.id); b.setAttribute("aria-pressed", active.has(c.id)); render(); });
  b.dataset.id = c.id; $("ctl").appendChild(b);
});
const sync = () => document.querySelectorAll("#ctl button").forEach((b) => b.setAttribute("aria-pressed", active.has(b.dataset.id)));
$("clear").addEventListener("click", () => { active.clear(); sync(); render(); });
$("best").addEventListener("click", () => { const r = bestBundle(draws, scen); active.clear(); r.set.forEach((x) => active.add(x)); sync(); render(); });

// Assumptions
scen.forEach((s) => {
  const tr = document.createElement("tr");
  tr.innerHTML = `<td>${s.name}</td><td><input type="number" step="0.05" min="0" max="5" value="${s.freq}" aria-label="${s.name} events per year"></td><td><input type="number" step="5000" min="1000" value="${s.median}" aria-label="${s.name} cost per event"></td>`;
  const [f, m] = tr.querySelectorAll("input");
  f.addEventListener("change", () => { s.freq = Math.max(0, +f.value || 0); render(); });
  m.addEventListener("change", () => { s.median = Math.max(1000, +m.value || 1000); render(); });
  $("assume").appendChild(tr);
});

function render() {
  base = simulate(draws, new Set(), scen);
  const cur = simulate(draws, active, scen);
  const eb = mean(base), ec = mean(cur), cost = costOf(active), net = netBenefit(eb, ec, active);
  const q = (a) => quantile(a, 0.95);
  const roi = cost ? net / cost : 0;
  $("stats").innerHTML =
    `<div class="stat"><b>${money(eb)} <span class="arrow">→ ${money(ec)}</span></b><span>expected loss per year, before → after</span></div>` +
    `<div class="stat"><b>${money(q(base))} <span class="arrow">→ ${money(q(cur))}</span></b><span>a 1-in-20 bad year, before → after</span></div>` +
    `<div class="stat"><b>${money(cost)}</b><span>yearly spend on the selected controls</span></div>` +
    `<div class="stat"><b style="color:${net < 0 ? "var(--marker)" : "inherit"}">${money(net)}</b><span>net benefit per year${cost ? ` (${roi >= 0 ? "+" : "−"}${Math.abs(roi * 100).toFixed(0)}% return on spend)` : ""}</span></div>`;
  drawExceed(base, cur);
  drawBars(eb);
}

function drawExceed(base, cur) {
  const box = $("chart"); box.innerHTML = "";
  const W = 640, H = 380, m = { l: 46, r: 16, t: 12, b: 44 }, lo = Math.log10(10000), hi = Math.log10(2e7);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Probability that annual cyber losses exceed each dollar amount, with and without the selected controls" }); box.appendChild(svg);
  const X = (v) => m.l + (Math.log10(v) - lo) / (hi - lo) * (W - m.l - m.r), Y = (p) => m.t + (1 - p) * (H - m.t - m.b);
  const g = el("g", { class: "grid" }, svg), ax = el("g", { class: "axis" }, svg);
  [0, .25, .5, .75, 1].forEach((p) => { el("line", { x1: m.l, x2: W - m.r, y1: Y(p), y2: Y(p) }, g); el("text", { x: m.l - 8, y: Y(p) + 4, "text-anchor": "end" }, ax).textContent = Math.round(p * 100) + "%"; });
  [1e4, 1e5, 1e6, 1e7].forEach((v) => { el("line", { x1: X(v), x2: X(v), y1: m.t, y2: H - m.b }, g); el("text", { x: X(v), y: H - m.b + 18, "text-anchor": "middle" }, ax).textContent = money(v); });
  el("text", { x: (W + m.l) / 2, y: H - 6, "text-anchor": "middle", style: "font-size:12px;fill:var(--muted)" }, svg).textContent = "Total losses in one year (log scale)";
  el("line", { x1: m.l, x2: W - m.r, y1: Y(.05), y2: Y(.05), stroke: "var(--ink)", "stroke-dasharray": "4 4", opacity: .55 }, svg);
  el("text", { x: W - m.r - 4, y: Y(.05) - 5, "text-anchor": "end", style: "font-size:11px;fill:var(--muted)" }, svg).textContent = "1-in-20 year";
  const pts = []; for (let i = 0; i <= 120; i++) pts.push(Math.pow(10, lo + (hi - lo) * i / 120));
  const line = (arr, stroke, w, dash) => el("polyline", { points: pts.map((v) => `${X(v).toFixed(1)},${Y(exceed(arr, v)).toFixed(1)}`).join(" "), fill: "none", stroke, "stroke-width": w, "stroke-dasharray": dash, "stroke-linejoin": "round" }, svg);
  line(base, "var(--grey)", 2, "6 4"); if (active.size) line(cur, "var(--marker)", 3, "");
  const lx = m.l + 12; let ly = m.t + 16;
  el("line", { x1: lx, x2: lx + 26, y1: ly - 4, y2: ly - 4, stroke: "var(--grey)", "stroke-width": 2, "stroke-dasharray": "6 4" }, svg); el("text", { x: lx + 32, y: ly, style: "font-size:12px" }, svg).textContent = "No new controls";
  if (active.size) { ly += 18; el("line", { x1: lx, x2: lx + 26, y1: ly - 4, y2: ly - 4, stroke: "var(--marker)", "stroke-width": 3 }, svg); el("text", { x: lx + 32, y: ly, style: "font-size:12px" }, svg).textContent = "With selected controls"; }
}

function drawBars(eb) {
  const box = $("bars"); box.innerHTML = "";
  const rows = CONTROLS.map((c) => { const s = new Set([c.id]); return { c, net: netBenefit(eb, mean(simulate(draws, s, scen)), s) }; }).sort((a, b) => b.net - a.net);
  const W = 460, rowH = 54, H = rowH * rows.length + 30, mid = 140, max = Math.max(...rows.map((r) => Math.abs(r.net)), 1);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Net yearly benefit of each control on its own" }); box.appendChild(svg);
  const S = (v) => v / max * (W - mid - 70);
  el("line", { x1: mid, x2: mid, y1: 4, y2: H - 20, stroke: "var(--ink)" }, svg);
  rows.forEach((r, i) => {
    const y = 8 + i * rowH, w = S(r.net);
    el("text", { x: mid - 8, y: y + 17, "text-anchor": "end", style: "font-size:12px;font-weight:600" }, svg).textContent = SHORT[r.c.id];
    el("rect", { x: w >= 0 ? mid : mid + w, y: y + 4, width: Math.max(1, Math.abs(w)), height: 20, fill: r.net >= 0 ? "var(--ink)" : "var(--marker)" }, svg);
    el("text", { x: w >= 0 ? mid + w + 6 : mid + w - 6, y: y + 19, "text-anchor": w >= 0 ? "start" : "end", style: "font-size:12px" }, svg).textContent = money(r.net);
  });
  el("text", { x: mid, y: H - 4, "text-anchor": "middle", style: "font-size:10px;fill:var(--muted)" }, svg).textContent = "red = costs more than it saves";
  const best = bestBundle(draws, scen);
  $("bestNote").textContent = `Best bundle: ${[...best.set].map((id) => SHORT[id]).join(", ") || "none"} (${money(best.net)}/yr).`;
}
render();
