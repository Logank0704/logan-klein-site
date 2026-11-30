// Checks the JS ripple model against the Python reference on 40 random cases.
import { readFileSync } from "node:fs";
import { teamRipple, opponentRipple } from "../src/injury-ripple/model.js";
import { loadRipple } from "./load.mjs";
const rp = loadRipple();
const cases = JSON.parse(readFileSync(new URL("./ripple_cases.json", import.meta.url)));
let checks = 0, worst = 0;
const close = (a, b, label) => { const d = Math.abs(a - b); worst = Math.max(worst, d); checks++; if (d > 1e-9) throw new Error(`${label}: ${a} vs ${b}`); };
for (const [i, c] of cases.entries()) {
  const own = teamRipple(rp, c.team, c.outs), opp = opponentRipple(rp, c.other, c.outs);
  if (own.size !== Object.keys(c.own).length) throw new Error(`case ${i}: own size ${own.size}`);
  for (const [id, d] of own) d.forEach((v, j) => close(v, c.own[id][j], `case ${i} own ${id}[${j}]`));
  for (const [id, d] of opp) d.forEach((v, j) => close(v, c.opp[id][j], `case ${i} opp ${id}[${j}]`));
}
// Invariants
const t = Object.keys(rp.roster)[0], star = rp.roster[t][0];
const r1 = teamRipple(rp, t, [star]);
if (r1.has(star)) throw new Error("absent player must not receive a delta");
let freed = 0; for (const d of r1.values()) freed += d[0];
if (!(freed > 0 && freed <= rp.base[String(star)][0][0] * 1.2)) throw new Error("minutes absorbed out of range: " + freed);
if (teamRipple(rp, t, []).size !== 0) throw new Error("no outs means no ripple");
console.log(`ripple parity ok: ${cases.length} cases, ${checks} numbers, max abs diff ${worst.toExponential(1)}`);
