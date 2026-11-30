import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { hydrate, normName, PRESETS } from "../src/lab/lab.js";
import { demoDraft } from "../src/draft-autopsy/autopsy.js";
import { buildValues, rosters, evaluate, project } from "../src/trade-lab/trade.js";
import { loadLabSync, loadProj } from "./load.mjs";
const lab = loadLabSync();
const proj = loadProj();
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const { rosters: R, unmatched } = rosters(demoDraft(lab), lab, normName);
ok(unmatched.length === 0 && R.size === 10, "demo rosters");

for (const mode of ["points", "cat"]) {
  const { vals, zt } = buildValues(lab, proj, mode, PRESETS.standard.w);
  const [A, B] = [...R.keys()];
  const a = R.get(A)[0], b = R.get(B)[0];
  // swapping one player each way
  const e = evaluate(R, vals, zt, mode, A, B, [a], [b]);
  ok(Math.abs(e.market.diff + (vals.get(a).value - vals.get(b).value) * 0 - (vals.get(b).value - vals.get(a).value)) < 1e-9, `${mode}: diff is gets minus gives`);
  ok(e.market.pA >= 0 && e.market.pA <= 1, "probability in range");
  // mirrored trade flips the sign and the probabilities sum to one
  const m = evaluate(R, vals, zt, mode, B, A, [b], [a]);
  ok(Math.abs(m.market.diff + e.market.diff) < 1e-9 && Math.abs(m.market.pA + e.market.pA - 1) < 1e-9, `${mode}: mirror symmetry`);
  ok(Math.abs(e.A.gain - m.B.gain) < 1e-9 && Math.abs(e.B.gain - m.A.gain) < 1e-9, "team gains mirror");
  // a trade of nothing changes nothing
  const z = evaluate(R, vals, zt, mode, A, B, [], []);
  ok(Math.abs(z.A.gain) < 1e-12 && z.A.rankBefore === z.A.rankAfter && z.market.diff === 0, "empty trade is neutral");
  // 2-for-1: the side getting the best player must gain at least as much lineup value as pure market value would suggest is impossible to verify exactly, so test conservation
  const give = R.get(A).slice(0, 2), get = R.get(B).slice(0, 1);
  const t = evaluate(R, vals, zt, mode, A, B, give, get);
  ok(t.after.get(A).length === R.get(A).length - 1 && t.after.get(B).length === R.get(B).length + 1, "roster sizes after 2-for-1");
  ok(new Set([...t.after.values()].flat()).size === [...R.values()].flat().length, "no player duplicated or lost");
  if (mode === "cat") ok(t.A.cats.length === 9 && t.A.cats.every((c) => c.rankBefore >= 1 && c.rankAfter <= 10), "category ranks");
}
// projections: shrink toward last season for tiny samples, and ignore it with none
const p = lab.players.find((x) => x.s27.gp > 20 && x.s26.gp >= 40);
const pr = project(p, lab, proj); ok(pr.avail > 0 && pr.avail <= 1.1 && pr.games >= 0, "availability sane");
const fake = { ...p, s27: { ...p.s27, gp: 0, pts: 0 } }; ok(Math.abs(project(fake, lab, proj).rate.pts - p.s26.pts) < 1e-9, "no games this year uses last year");
console.log(`trade tests ok: ${n} checks`);
