// Injury Ripple prediction. Pure functions, mirrors pipeline/reference.py exactly (see tests/ripple_parity.test.mjs).
// theta/lam0/sp are fitted in Python (pipeline/fit.py) on 2025-26 and 2026-27 box scores.

/** core.json + base.json + pairs.json -> the single object the model functions expect. */
export const mergeRipple = (core, base, pairs) => ({ ...core, base, pairs });

const LOW_MIN = 10, MIN_CAND = 3, DIRECT_STATS = 4;

function softmax(zs) {
  const m = Math.max(...zs);
  const es = zs.map((z) => Math.exp(z - m));
  const s = es.reduce((a, b) => a + b, 0);
  return es.map((e) => e / s);
}

/** Missing minutes by position group [G, F, C] and missing production per stat for a set of outs. */
export function missing(rp, outs) {
  const mvec = [0, 0, 0], prod = new Array(rp.stats.length).fill(0);
  for (const a of outs) {
    const b = rp.base[String(a)];
    mvec[b[3]] += b[0][0];
    for (let j = 0; j < prod.length; j++) prod[j] += b[0][j];
  }
  return { mvec, prod, M: mvec[0] + mvec[1] + mvec[2] };
}

/** Effect of the team's own absences on every available teammate. Returns Map(playerId -> deltas in rp.stats order). */
export function teamRipple(rp, team, outs) {
  const nS = rp.stats.length, outSet = new Set(outs), out = new Map();
  const { mvec, prod, M } = missing(rp, outs);
  const cands = (rp.roster[team] || []).filter((a) => !outSet.has(a) && rp.base[String(a)][0][0] >= MIN_CAND);
  if (M <= 0 || !cands.length) return out;
  const rows = cands.map((a) => rp.base[String(a)]);
  const same = rows.map((b) => mvec[b[3]] / M);
  const [t0, t1, t2, t3] = rp.theta;
  const sh = softmax(rows.map((b, i) => t0 * b[0][0] / 10 + t1 * b[2] + t2 * same[i] + t3 * (b[0][0] < LOW_MIN ? 1 : 0)));
  cands.forEach((a, i) => { const d = new Array(nS).fill(0); d[0] = rp.lam0 * M * sh[i]; out.set(a, d); });
  for (let j = 1; j < nS; j++) {
    const p = rp.sp[j - 1];
    const w = softmax(rows.map((b, i) => p[0] * Math.log(b[0][j] + 0.1) + p[1] * b[0][0] / 10 + p[2] * b[2] + p[3] * same[i]));
    cands.forEach((a, i) => { out.get(a)[j] = p[4] * prod[j] * w[i]; });
  }
  const direct = new Map();
  if (outs.length === 1) {
    for (const rec of rp.pairs[String(outs[0])] || []) {
      if (!out.has(rec[0])) continue;
      const w = rec[1] / (rec[1] + rp.k_direct), d = out.get(rec[0]);
      for (let j = 0; j < DIRECT_STATS; j++) d[j] = w * rec[2 + j] + (1 - w) * d[j];
      direct.set(rec[0], rec[1]);
    }
  }
  out.direct = direct; // Map(playerId -> games without the absent player behind the direct estimate)
  return out;
}

/** Effect on `team` of the OTHER team's absences (oppOuts are ids on the other team). */
export function opponentRipple(rp, team, oppOuts) {
  const { mvec } = missing(rp, oppOuts), out = new Map();
  for (const a of rp.roster[team] || []) {
    const b = rp.base[String(a)];
    if (b[0][0] < MIN_CAND) continue;
    const beta = rp.opp_beta[b[3]];
    out.set(a, rp.stats.map((_, j) => beta[j][0] * mvec[0] / 10 + beta[j][1] * mvec[1] / 10 + beta[j][2] * mvec[2] / 10));
  }
  return out;
}
