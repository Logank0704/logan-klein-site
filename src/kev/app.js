(async function () {
  const D = await (await fetch("data.json")).json();
  const NS = "http://www.w3.org/2000/svg";
  const el = (n, a = {}, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const pct = x => Math.round(x * 100) + "%";
  const xs = d => Math.log10(d + 1);

  document.getElementById("n").textContent = D.meta.n.toLocaleString();
  const h = D.headline;
  document.getElementById("stats").innerHTML =
    `<div class="stat"><b>${h.since2023_median} days</b><span>median lag since 2023 (95% CI ${h.since2023_ci[0].toFixed(0)}–${h.since2023_ci[1].toFixed(0)})</span></div>` +
    `<div class="stat"><b>${pct(h.since2023_within30)}</b><span>listed within 30 days of publication</span></div>` +
    `<div class="stat"><b>${pct(h.since2023_over_1yr)}</b><span>listed more than a year after publication</span></div>`;
  document.getElementById("neg").textContent = D.meta.negative_lag_count;
  if (h.ransomware) {
    const r = h.ransomware;
    document.getElementById("rw").textContent = `Since 2023, median ${r.median_known} days for ransomware-linked CVEs (n=${r.n_known}) versus ${r.median_other} for the rest (n=${r.n_other}); Mann-Whitney p = ${r.p.toFixed(2)}.`;
  }

  // ---- Chart 1: ECDF by cohort
  const styles = {
    "2021": ["#b0b0b0", "2 3"], "2022": ["#7a7a7a", "6 3"], "2023": ["var(--blue)", ""],
    "2024": ["var(--ink)", ""], "2025": ["var(--marker)", ""], "2026": ["var(--blue)", "6 3"]
  };
  const on = {}; D.cohorts.forEach(c => on[c.label] = +c.label >= 2023);
  const legend = document.getElementById("legend");
  D.cohorts.forEach(c => {
    const l = document.createElement("label");
    l.innerHTML = `<input type="checkbox" ${on[c.label] ? "checked" : ""}><span class="sw" style="border-top-color:${styles[c.label][0]};border-top-style:${styles[c.label][1] ? "dashed" : "solid"}"></span>${c.label} <span class="muted">(n=${c.n}, median ${c.median}d)</span>`;
    l.querySelector("input").addEventListener("change", e => { on[c.label] = e.target.checked; draw1(); });
    legend.appendChild(l);
  });

  const box = document.getElementById("c1"), tip = document.getElementById("tip1");
  function draw1() {
    box.querySelector("svg")?.remove();
    const W = 900, H = 420, m = { l: 52, r: 16, t: 14, b: 44 };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Cumulative share of KEV listings by days since CVE publication, by year added" });
    box.insertBefore(svg, tip);
    const X = d => m.l + xs(d) / xs(3650) * (W - m.l - m.r), Y = p => m.t + (1 - p) * (H - m.t - m.b);
    const g = el("g", { class: "grid" }, svg), ax = el("g", { class: "axis" }, svg);
    [0, .25, .5, .75, 1].forEach(p => { el("line", { x1: m.l, x2: W - m.r, y1: Y(p), y2: Y(p) }, g); el("text", { x: m.l - 8, y: Y(p) + 4, "text-anchor": "end" }, ax).textContent = pct(p); });
    [[0, "same day"], [7, "1 wk"], [30, "30 d"], [90, "90 d"], [365, "1 yr"], [1000, "1000 d"], [3650, "10 yr"]].forEach(([d, t]) => {
      el("line", { x1: X(d), x2: X(d), y1: m.t, y2: H - m.b }, g); el("text", { x: X(d), y: H - m.b + 18, "text-anchor": "middle" }, ax).textContent = t;
    });
    el("text", { x: (W + m.l) / 2, y: H - 6, "text-anchor": "middle", style: "font-size:12px;fill:var(--muted)" }, svg).textContent = "Days from CVE publication to KEV listing (log scale)";
    D.cohorts.filter(c => on[c.label]).forEach(c => {
      const pts = D.meta.grid.map((d, i) => [d, i]).filter(([d]) => d <= 3650).map(([d, i]) => `${X(d).toFixed(1)},${Y(c.ecdf[i]).toFixed(1)}`).join(" ");
      el("polyline", { points: pts, fill: "none", stroke: styles[c.label][0], "stroke-width": 2.4, "stroke-dasharray": styles[c.label][1], "stroke-linejoin": "round" }, svg);
    });
    const cross = el("line", { y1: m.t, y2: H - m.b, stroke: css("--ink"), "stroke-width": 1, opacity: 0 }, svg);
    const hit = el("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" }, svg);
    const move = ev => {
      const r = svg.getBoundingClientRect(), px = ((ev.clientX ?? ev.touches[0].clientX) - r.left) / r.width * W;
      const f = Math.min(1, Math.max(0, (px - m.l) / (W - m.l - m.r))), d = Math.round(Math.pow(10, f * xs(3650)) - 1);
      cross.setAttribute("x1", X(d)); cross.setAttribute("x2", X(d)); cross.setAttribute("opacity", .5);
      const i = D.meta.grid.findIndex(g => g >= d), idx = i < 0 ? D.meta.grid.length - 1 : i;
      tip.innerHTML = `<b>by day ${D.meta.grid[idx]}</b><br>` + D.cohorts.filter(c => on[c.label]).map(c => `${c.label}: ${pct(c.ecdf[idx])}`).join("<br>");
      tip.style.display = "block";
      const bx = box.getBoundingClientRect(), tx = (ev.clientX ?? ev.touches[0].clientX) - bx.left;
      tip.style.left = Math.min(tx + 14, bx.width - 140) + "px"; tip.style.top = "20px";
    };
    hit.addEventListener("mousemove", move); hit.addEventListener("touchmove", move, { passive: true });
    hit.addEventListener("mouseleave", () => { tip.style.display = "none"; cross.setAttribute("opacity", 0); });
  }
  draw1();

  // ---- Chart 2: vendor dot plot
  const box2 = document.getElementById("c2"), tip2 = document.getElementById("tip2");
  (function () {
    const V = D.vendors, rowH = 34, W = 900, m = { l: 150, r: 20, t: 10, b: 40 }, H = m.t + m.b + V.length * rowH;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Median days to KEV listing by vendor with 95% confidence interval" });
    box2.insertBefore(svg, tip2);
    const X = d => m.l + xs(Math.max(0, d)) / xs(3650) * (W - m.l - m.r);
    const g = el("g", { class: "grid" }, svg), ax = el("g", { class: "axis" }, svg);
    [[0, "same day"], [7, "1 wk"], [30, "30 d"], [90, "90 d"], [365, "1 yr"], [1000, "1000 d"], [3650, "10 yr"]].forEach(([d, t]) => {
      el("line", { x1: X(d), x2: X(d), y1: m.t, y2: H - m.b }, g); el("text", { x: X(d), y: H - m.b + 18, "text-anchor": "middle" }, ax).textContent = t;
    });
    V.forEach((v, i) => {
      const y = m.t + i * rowH + rowH / 2;
      el("text", { x: m.l - 10, y: y + 4, "text-anchor": "end", style: "font-size:13px;font-weight:600" }, svg).textContent = v.vendor;
      el("text", { x: m.l - 10, y: y + 17, "text-anchor": "end", style: "font-size:10px;fill:var(--muted)" }, svg).textContent = "n=" + v.n;
      el("line", { x1: X(v.ci[0]), x2: X(v.ci[1]), y1: y, y2: y, stroke: css("--ink"), "stroke-width": 2 }, svg);
      const dot = el("circle", { cx: X(v.median), cy: y, r: 6, fill: css("--marker"), tabindex: 0 }, svg);
      const show = () => { tip2.innerHTML = `<b>${v.vendor}</b><br>median ${v.median} d<br>95% CI ${v.ci[0].toFixed(0)}–${v.ci[1].toFixed(0)} d`; tip2.style.display = "block"; const b = box2.getBoundingClientRect(), r = dot.getBoundingClientRect(); tip2.style.left = Math.min(r.left - b.left + 14, b.width - 150) + "px"; tip2.style.top = (r.top - b.top - 8) + "px"; };
      dot.addEventListener("mouseenter", show); dot.addEventListener("focus", show);
      dot.addEventListener("mouseleave", () => tip2.style.display = "none"); dot.addEventListener("blur", () => tip2.style.display = "none");
    });
  })();
})();
