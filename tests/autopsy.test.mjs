import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { hydrate } from "../src/lab/lab.js";
import { parseDraft, analyze, demoDraft, valuer, catZ } from "../src/draft-autopsy/autopsy.js";
import { PRESETS } from "../src/lab/lab.js";
import { loadLabSync } from "./load.mjs";
const lab = loadLabSync();
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// parsing
let p = parseDraft("pick,team,player\n1,A,Nikola Jokić\n2,B,\"Doncic, Luka\"\n");
ok(p.picks.length === 2 && p.picks[1].player === "Doncic, Luka", "quoted csv");
p = parseDraft("1,1,A,LeBron James\n2,2,B,Stephen Curry");
ok(p.picks[0].team === "A" && p.picks[1].pick === 2, "round,pick,team,player");
p = parseDraft("Team X,Jalen Brunson\nTeam Y,Tyrese Maxey");
ok(p.picks.map((x) => x.pick).join() === "1,2", "implicit order");
p = parseDraft("Round,Overall,Owner,Name\n1,1,Me,Jalen Brunson");
ok(p.picks[0].pick === 1 && p.picks[0].team === "Me", "header with round + overall");
ok(parseDraft("").picks.length === 0, "empty");

// analysis on the demo league, both modes and both seasons
for (const [season, mode] of [["2026-27", "points"], ["2026-27", "cat"], ["2025-26", "points"], ["2025-26", "cat"]]) {
  const a = analyze(demoDraft(lab), lab, { season, mode, w: PRESETS.standard.w });
  ok(a.picks.length === 130 && a.unmatched.length === 0, `${season}/${mode}: all demo picks matched`);
  const sumVoe = a.picks.reduce((s, x) => s + x.voe, 0);
  ok(Math.abs(sumVoe) < 1e-6, `${season}/${mode}: value over expected sums to zero (${sumVoe})`);
  ok(new Set(a.picks.map((x) => x.finish)).size === 130, "finish ranks are a permutation");
  ok(a.teams.length === 10 && a.teams.every((t) => t.left >= -1e-9), "ten teams, none with negative left-on-table");
  const tot = a.teams.reduce((s, t) => s + t.total, 0), hind = a.teams.reduce((s, t) => s + t.hindsight, 0);
  ok(hind >= tot - 1e-6 && a.teams.some((t) => t.left > 0), `${season}/${mode}: hindsight is better`);
  ok(a.teams.every((t) => t.picks.length === 13), "13 picks per team");
}
// z-scores centre near zero on the pool
const z = catZ(lab.players, "2026-27"); const anyZ = [...z.values()][0]; ok(Object.keys(anyZ).length === 9, "nine cats");
// unmatched names are reported, not guessed
const a2 = analyze([{ pick: 1, team: "A", player: "Nikola Jokic" }, { pick: 2, team: "B", player: "Not A Player" }], lab, {});
ok(a2.unmatched.length === 1 && a2.picks.length === 1, "unmatched reported");
ok(a2.picks[0].name.includes("Joki"), "accent-insensitive match");
// a perfect hindsight draft has no left-on-table
const best = lab.players.filter((x) => x.s27.gp > 5).sort((x, y) => valuer(lab.players, "2026-27", "points", PRESETS.standard.w)(y) - valuer(lab.players, "2026-27", "points", PRESETS.standard.w)(x)).slice(0, 20).map((x, i) => ({ pick: i + 1, team: "T" + (i % 2), player: x.name }));
const a3 = analyze(best, lab, {}); ok(a3.picks.every((x) => Math.abs(x.voe) < 1e-6), "chalk draft has zero voe");
console.log(`autopsy tests ok: ${n} checks`);
