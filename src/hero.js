// Live hero demo: runs the real Patch Budget Explorer model against the same synthetic fleet the tool opens with.
// If anything fails, the static numbers already in the HTML (60 hours: 19% vs 38%) stay in place.
import { makeFindings, toItems, curves, sum } from "/patch-explorer/model.js";
try {
  const kev = await (await fetch("/patch-explorer/data/kev_sample.json")).json();
  const items = toItems(makeFindings(2026, kev), 3), total = sum(items, "cost"), cv = curves(items, total);
  const $ = (id) => document.getElementById(id), slider = $("demo-budget");
  slider.max = total;
  const pct = (x) => Math.round(x * 100) + "%";
  const draw = () => {
    const b = Math.min(total, +slider.value);
    $("demo-out").textContent = b + " engineer-hours";
    $("demo-sev").textContent = pct(cv.sev[b]); $("demo-opt").textContent = pct(cv.opt[b]);
    $("demo-sevbar").style.width = cv.sev[b] * 100 + "%"; $("demo-optbar").style.width = cv.opt[b] * 100 + "%";
  };
  slider.addEventListener("input", draw); draw();
} catch (e) { /* keep the static numbers */ }
