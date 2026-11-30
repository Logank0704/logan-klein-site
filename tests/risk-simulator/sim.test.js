import assert from "node:assert/strict";
import { SCENARIOS, CONTROLS, makeDraws, simulate, mean, quantile, exceed, costOf, bestBundle } from "../../src/risk-simulator/sim.js";

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const draws = makeDraws(2026, 20000);

// 1. Baseline mean matches the analytic expectation sum(freq * median * exp(sigma^2/2)).
const base = simulate(draws), analytic = SCENARIOS.reduce((s, x) => s + x.freq * x.median * Math.exp((x.sigma ** 2) / 2), 0);
ok(Math.abs(mean(base) - analytic) / analytic < 0.06, `baseline EAL ${mean(base).toFixed(0)} within 6% of analytic ${analytic.toFixed(0)}`);

// 2. Sorted output, quantiles ordered, exceedance behaves.
ok(base.every((v, i) => i === 0 || v >= base[i - 1]), "output sorted");
ok(quantile(base, 0.5) <= quantile(base, 0.95) && quantile(base, 0.95) <= quantile(base, 0.99), "quantiles ordered");
ok(exceed(base, -1) === 1 && exceed(base, 1e12) === 0, "exceedance bounds");

// 3. With common random numbers, every single control lowers (or keeps) expected loss and the 1-in-20 loss.
for (const c of CONTROLS) {
  const r = simulate(draws, new Set([c.id]));
  ok(mean(r) <= mean(base) + 1e-6, `${c.id} does not raise expected loss`);
  ok(quantile(r, 0.95) <= quantile(base, 0.95) + 1e-6, `${c.id} does not raise 1-in-20 loss`);
}
// 4. All controls together beat any single one.
const all = simulate(draws, new Set(CONTROLS.map((c) => c.id)));
ok(CONTROLS.every((c) => mean(all) <= mean(simulate(draws, new Set([c.id]))) + 1e-6), "all controls >= any single");

// 5. Deterministic for a given seed.
ok(mean(simulate(makeDraws(2026, 20000))) === mean(base), "deterministic");

// 6. Best bundle really is the best of all 32 combinations.
const best = bestBundle(draws), bEAL = mean(base);
for (let m = 0; m < 1 << CONTROLS.length; m++) {
  const set = new Set(CONTROLS.filter((_, i) => m & (1 << i)).map((c) => c.id));
  ok(bEAL - mean(simulate(draws, set)) - costOf(set) <= best.net + 1e-6, "no bundle beats bestBundle");
}
console.log(`all ${checks} checks passed; best bundle: ${[...best.set].join(", ")} (net ${Math.round(best.net)})`);
