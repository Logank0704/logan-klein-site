// Monte Carlo model of annual cyber losses. Pure functions: no DOM, so they run in Node tests.
// ALL NUMBERS BELOW ARE ILLUSTRATIVE ASSUMPTIONS for a fictional company, not measured data.

export const SCENARIOS = [
  { id: "phish", name: "Phishing account takeover", freq: 1.2, median: 40000, sigma: 1.0 },
  { id: "ransom", name: "Ransomware", freq: 0.15, median: 600000, sigma: 1.1 },
  { id: "vuln", name: "Breach via unpatched vulnerability", freq: 0.25, median: 250000, sigma: 1.2 },
  { id: "insider", name: "Insider or misdirected data", freq: 0.6, median: 30000, sigma: 0.9 },
];

// f = multiplier on how often the event happens, s = multiplier on how costly each event is.
export const CONTROLS = [
  { id: "mfa", name: "Multi-factor authentication", cost: 30000, fx: { phish: { f: 0.3 } }, effect: "Phishing takeovers happen 70% less often" },
  { id: "train", name: "Phishing training", cost: 15000, fx: { phish: { f: 0.75 }, insider: { f: 0.9 } }, effect: "Phishing 25% less often, insider 10% less" },
  { id: "patch", name: "30-day patch SLA on exploited CVEs", cost: 60000, fx: { vuln: { f: 0.35 }, ransom: { f: 0.85 } }, effect: "Vulnerability breaches 65% less often, ransomware 15% less" },
  { id: "edr", name: "Endpoint detection and response", cost: 90000, fx: { ransom: { f: 0.6, s: 0.8 }, vuln: { s: 0.8 } }, effect: "Ransomware 40% less often and 20% cheaper; vulnerability breaches 20% cheaper" },
  { id: "backup", name: "Tested backups and incident plan", cost: 40000, fx: { ransom: { s: 0.4 }, vuln: { s: 0.85 } }, effect: "Ransomware costs 60% less per event; vulnerability breaches 15% less" },
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(rnd) {
  let u = 0, v = 0;
  while (u === 0) u = rnd();
  v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Pre-draw all randomness once. Reusing it for every scenario of the "what if" gives common random numbers,
 *  so differences between runs reflect the controls, not sampling noise. */
export function makeDraws(seed = 1, years = 10000, nScen = SCENARIOS.length, maxEvents = 30) {
  const rnd = mulberry32(seed);
  const U = new Float64Array(years * nScen);
  const Z = new Float32Array(years * nScen * maxEvents);
  for (let i = 0; i < U.length; i++) U[i] = rnd();
  for (let i = 0; i < Z.length; i++) Z[i] = normal(rnd);
  return { U, Z, years, nScen, maxEvents };
}

function poissonInv(u, lam, cap) {
  let k = 0, p = Math.exp(-lam), c = p;
  while (u > c && k < cap) { k++; p *= lam / k; c += p; }
  return k;
}

export function effects(active, scen = SCENARIOS) {
  const eff = {};
  for (const s of scen) eff[s.id] = { f: 1, s: 1 };
  for (const c of CONTROLS) if (active.has(c.id)) for (const id in c.fx) { eff[id].f *= c.fx[id].f ?? 1; eff[id].s *= c.fx[id].s ?? 1; }
  return eff;
}

/** Simulate annual losses (sorted ascending) for a set of active control ids. */
export function simulate(draws, active = new Set(), scen = SCENARIOS) {
  const { U, Z, years, nScen, maxEvents } = draws, eff = effects(active, scen), out = new Float64Array(years);
  for (let y = 0; y < years; y++) {
    let total = 0;
    for (let s = 0; s < nScen; s++) {
      const sc = scen[s], e = eff[sc.id], n = poissonInv(U[y * nScen + s], sc.freq * e.f, maxEvents), base = (y * nScen + s) * maxEvents;
      for (let k = 0; k < n; k++) total += sc.median * e.s * Math.exp(sc.sigma * Z[base + k]);
    }
    out[y] = total;
  }
  return out.sort();
}

export const mean = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s / a.length; };
export const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
/** Probability that annual loss exceeds x. */
export function exceed(sorted, x) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] <= x) lo = m + 1; else hi = m; }
  return (sorted.length - lo) / sorted.length;
}
export const costOf = (active) => CONTROLS.filter((c) => active.has(c.id)).reduce((s, c) => s + c.cost, 0);

/** Expected annual loss avoided minus the control spend. */
export function netBenefit(baseEAL, eal, active) { return baseEAL - eal - costOf(active); }

/** Best bundle by net benefit, by checking all 2^n combinations. */
export function bestBundle(draws, scen = SCENARIOS) {
  const base = mean(simulate(draws, new Set(), scen)), ids = CONTROLS.map((c) => c.id);
  let best = { set: new Set(), net: 0 };
  for (let m = 1; m < 1 << ids.length; m++) {
    const set = new Set(ids.filter((_, i) => m & (1 << i)));
    const net = netBenefit(base, mean(simulate(draws, set, scen)), set);
    if (net > best.net) best = { set, net };
  }
  return best;
}
