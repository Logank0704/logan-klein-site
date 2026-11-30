import { makeFindings, toItems, bySeverity, greedy, optimal, sum, curves } from "./model.js";

const kevPool = await (await fetch("data/kev_sample.json")).json();
const $ = (id) => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const el = (n, a = {}, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
const pct = (x) => (x * 100).toFixed(0) + "%";

const state = { seed: 2026, strategy: "opt" };
const STRATS = {
  sev: { label: "Severity first", fn: bySeverity, color: "var(--grey)", dash: "5 4" },
  greedy: { label: "Best value per hour", fn: greedy, color: "var(--marker)", dash: "" },
  opt: { label: "Optimal", fn: optimal, color: "var(--ink)", dash: "" },
};
let items, total, cv;

function rebuild() {
  items = toItems(makeFindings(state.seed, kevPool), +$("kev").value);
  total = sum(items, "cost");
  const b = $("budget");
  b.max = total;
  if (+b.value > total) b.value = total;
  cv = curves(items, total);
  $("seedOut").textContent = "seed " + state.seed;
  render(true);
}

function render(full) {
  const budget = +$("budget").value;
  $("bOut").textContent = budget + " of " + total;
  $("kOut").textContent = $("kev").value;
  const totalRisk = sum(items, "risk"), kevTotal = items.filter((i) => i.kev).length;
  const picks = {};
  $("cmp").innerHTML = "";
  for (const k in STRATS) {
    picks[k] = STRATS[k].fn(items, budget);
    const d = document.createElement("div");
    d.setAttribute("role", "tab"); d.tabIndex = 0;
    d.setAttribute("aria-current", k === state.strategy);
    const kevFixed = picks[k].filter((i) => i.kev).length;
    d.innerHTML = `<span class="big">${pct(sum(picks[k], "risk") / totalRisk)}</span><small>${STRATS[k].label}<br>${kevFixed} of ${kevTotal} exploited fixed</small>`;
    const pick = () => { state.strategy = k; render(false); };
    d.addEventListener("click", pick); d.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    $("cmp").appendChild(d);
  }
  const r = (k) => sum(picks[k], "risk") / totalRisk;
  $("insight").textContent = `At ${budget} hours, ranking by severity alone removes ${pct(r("sev"))} of the risk. Ranking by risk per hour removes ${pct(r("greedy"))}, and the exact optimum removes ${pct(r("opt"))}.`;
  const chosen = new Set(picks[state.strategy].map((i) => i.id + i.host));
  $("listTitle").textContent = STRATS[state.strategy].label + ": what gets patched";
  $("listSub").textContent = `${picks[state.strategy].length} of ${items.length} findings, ${sum(picks[state.strategy], "cost")} of ${budget} hours.`;
  const sorted = [...items].sort((a, b) => (chosen.has(b.id + b.host) - chosen.has(a.id + a.host)) || b.risk / b.cost - a.risk / a.cost);
  $("rows").innerHTML = sorted.map((i) => `<tr class="${chosen.has(i.id + i.host) ? "in" : ""}"><td>${i.id}${i.kev ? '<span class="kev">KEV</span>' : ""}<br><span class="muted">${i.title} · ${i.host}</span></td><td class="n">${i.cost}</td><td class="n">${i.risk.toFixed(2)}</td></tr>`).join("");
  drawChart(budget);
}

function drawChart(budget) {
  const box = $("chart"); box.innerHTML = "";
  const W = 600, H = 400, m = { l: 46, r: 14, t: 12, b: 42 };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Share of total risk removed versus patching budget for three strategies" }); box.appendChild(svg);
  const X = (b) => m.l + (b / total) * (W - m.l - m.r), Y = (p) => m.t + (1 - p) * (H - m.t - m.b);
  const g = el("g", { class: "grid" }, svg), ax = el("g", { class: "axis" }, svg);
  [0, .25, .5, .75, 1].forEach((p) => { el("line", { x1: m.l, x2: W - m.r, y1: Y(p), y2: Y(p) }, g); el("text", { x: m.l - 8, y: Y(p) + 4, "text-anchor": "end" }, ax).textContent = pct(p); });
  const step = total > 300 ? 100 : 50;
  for (let b = 0; b <= total; b += step) el("text", { x: X(b), y: H - m.b + 18, "text-anchor": "middle" }, ax).textContent = b;
  el("text", { x: (W + m.l) / 2, y: H - 6, "text-anchor": "middle", style: "font-size:12px;fill:var(--muted)" }, svg).textContent = "Patching budget (engineer-hours)";
  for (const k of ["sev", "opt", "greedy"]) {
    const pts = cv[k].map((v, b) => `${X(b).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
    el("polyline", { points: pts, fill: "none", stroke: STRATS[k].color, "stroke-width": k === state.strategy ? 3.2 : 1.8, "stroke-dasharray": STRATS[k].dash, opacity: k === state.strategy ? 1 : .75 }, svg);
  }
  el("line", { x1: X(budget), x2: X(budget), y1: m.t, y2: H - m.b, stroke: "var(--ink)", "stroke-width": 1, opacity: .5 }, svg);
  for (const k of ["sev", "greedy", "opt"]) el("circle", { cx: X(budget), cy: Y(cv[k][budget]), r: 5, fill: STRATS[k].color, stroke: "var(--paper)", "stroke-width": 2 }, svg);
}

$("budget").addEventListener("input", () => render(false));
$("kev").addEventListener("input", rebuild);
$("reseed").addEventListener("click", () => { state.seed = 1 + Math.floor(Math.random() * 9999); rebuild(); });
$("budget").value = 60;
rebuild();
