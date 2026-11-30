import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeFindings, toItems, bySeverity, greedy, optimal, sum, curves } from "../../src/patch-explorer/model.js";

const pool = JSON.parse(readFileSync(new URL("../../src/patch-explorer/data/kev_sample.json", import.meta.url)));
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

for (const seed of [1, 7, 42, 2026]) {
  const items = toItems(makeFindings(seed, pool), 3);
  const total = sum(items, "cost");
  for (const budget of [0, 1, 10, 40, 80, 160, total, total + 50]) {
    const s = bySeverity(items, budget), g = greedy(items, budget), o = optimal(items, budget);
    for (const [name, set] of [["severity", s], ["greedy", g], ["optimal", o]])
      ok(sum(set, "cost") <= budget, `${name} stays within budget (seed ${seed}, budget ${budget})`);
    ok(sum(o, "risk") + 1e-9 >= sum(g, "risk"), `optimal >= greedy (seed ${seed}, budget ${budget})`);
    ok(sum(o, "risk") + 1e-9 >= sum(s, "risk"), `optimal >= severity-only (seed ${seed}, budget ${budget})`);
  }
  const all = optimal(items, total);
  ok(all.length === items.length, "unlimited budget patches everything");
  const c = curves(items, 120);
  for (const b of [0, 15, 60, 120]) ok(Math.abs(c.opt[b] - sum(optimal(items, b), "risk") / sum(items, "risk")) < 1e-9, "curve matches optimal()");
  for (let b = 1; b <= 120; b++) ok(c.opt[b] + 1e-12 >= c.opt[b - 1], "optimal curve is non-decreasing");
}
const a = makeFindings(5, pool), b = makeFindings(5, pool);
ok(JSON.stringify(a) === JSON.stringify(b), "same seed gives same findings");
console.log(`all ${checks} checks passed`);
