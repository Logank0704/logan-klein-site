// Pure functions for the Patch Budget Explorer: no DOM, so they can be unit tested in Node.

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

const ISSUES = ["Outdated TLS library", "Unpatched web framework", "Exposed admin interface", "Out-of-date kernel", "Weak SSH configuration",
  "Vulnerable PDF renderer", "Unsupported database version", "Misconfigured reverse proxy", "Old VPN client", "Vulnerable logging component",
  "Deserialization flaw in service", "Missing auth check in internal API"];
const HOSTS = ["web", "app", "db", "vpn", "files", "mail", "ci", "wiki"];

/** Build a synthetic findings list. Real KEV entries (from kevPool) are mixed in as the known-exploited findings. */
export function makeFindings(seed, kevPool, n = 70, kevCount = 14) {
  const rnd = mulberry32(seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const pool = [...kevPool].sort(() => rnd() - 0.5).slice(0, kevCount);
  const items = [];
  for (let i = 0; i < n; i++) {
    const kev = i < pool.length ? pool[i] : null;
    const host = `${pick(HOSTS)}-${String(1 + Math.floor(rnd() * 9)).padStart(2, "0")}`;
    const severity = kev ? 6 + Math.round(rnd() * 40) / 10 : Math.round((1 + rnd() * 9) * 10) / 10; // 0-10 scale
    items.push({
      id: kev ? kev.cve : `FND-${String(i + 1).padStart(3, "0")}`,
      title: kev ? `${kev.vendor} ${kev.product}` : pick(ISSUES),
      host,
      severity,
      exposure: rnd() < 0.35 ? 1 : 0.5,         // internet-facing vs internal
      crit: 1 + Math.floor(rnd() * 3),           // asset criticality 1-3
      kev: !!kev,
      cost: 1 + Math.floor(rnd() * 14) + (kev ? 1 : 0), // patch effort in hours
    });
  }
  return items.sort(() => rnd() - 0.5);
}

/** Risk of one finding. kevWeight multiplies findings known to be exploited. */
export const riskOf = (f, kevWeight) => (f.severity / 10) * f.exposure * f.crit * (f.kev ? kevWeight : 1);

export function toItems(findings, kevWeight) {
  return findings.map((f) => ({ ...f, risk: riskOf(f, kevWeight) }));
}

function fill(order, budget) {
  const chosen = [];
  let left = budget;
  for (const it of order) if (it.cost <= left) { chosen.push(it); left -= it.cost; }
  return chosen;
}

/** Baseline: patch the highest severity first (what a CVSS-only policy does). */
export const bySeverity = (items, budget) => fill([...items].sort((a, b) => b.severity - a.severity), budget);

/** Greedy: highest risk removed per hour of effort first. */
export const greedy = (items, budget) => fill([...items].sort((a, b) => b.risk / b.cost - a.risk / a.cost), budget);

/** Optimal 0/1 knapsack by dynamic programming. Returns the chosen set. */
export function optimal(items, budget) {
  const n = items.length, B = Math.max(0, Math.floor(budget));
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(B + 1));
  for (let i = 1; i <= n; i++) {
    const { cost, risk } = items[i - 1];
    for (let b = 0; b <= B; b++) {
      dp[i][b] = dp[i - 1][b];
      if (cost <= b && dp[i - 1][b - cost] + risk > dp[i][b]) dp[i][b] = dp[i - 1][b - cost] + risk;
    }
  }
  const chosen = [];
  let b = B;
  for (let i = n; i >= 1; i--) if (dp[i][b] !== dp[i - 1][b]) { chosen.push(items[i - 1]); b -= items[i - 1].cost; }
  return chosen.reverse();
}

export const sum = (set, k) => set.reduce((s, x) => s + x[k], 0);

/** Share of total risk removed by each strategy at every budget from 0..max. */
export function curves(items, max) {
  const total = sum(items, "risk");
  const out = { sev: [], greedy: [], opt: [] };
  for (let b = 0; b <= max; b++) {
    out.sev.push(sum(bySeverity(items, b), "risk") / total);
    out.greedy.push(sum(greedy(items, b), "risk") / total);
  }
  // one DP table gives the optimum for every budget
  const n = items.length, dp = new Float64Array(max + 1);
  for (let i = 0; i < n; i++) for (let b = max; b >= items[i].cost; b--) dp[b] = Math.max(dp[b], dp[b - items[i].cost] + items[i].risk);
  for (let b = 0; b <= max; b++) out.opt.push(dp[b] / total);
  return out;
}
