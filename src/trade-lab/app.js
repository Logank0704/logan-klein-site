import { loadLab, PRESETS, normName, sgn, LABEL } from "../lab/lab.js";
import { parseDraft, demoDraft, CAT_LABEL } from "../draft-autopsy/autopsy.js";
import { buildValues, rosters, evaluate, pickValues, PICK_DEFAULTS, REPL_RANK } from "./trade.js";

const $ = (s, r = document) => r.querySelector(s);
const st = { mode: "points", preset: "standard", w: { ...PRESETS.standard.w }, A: null, B: null, give: new Set(), get: new Set(), R: null, picks: [], nextPick: 1, padd: { year: 2028, round: 2 }, pp: JSON.parse(JSON.stringify(PICK_DEFAULTS)) };
const YEARS = [2027, 2028, 2029, 2030, 2031], ROUNDS = [1, 2, 3, 4];
let lab, proj, V;

const unit = () => (st.mode === "points" ? "fantasy pts" : "z");
const f = (v) => (st.mode === "points" ? Math.round(v).toLocaleString() : v.toFixed(1));
const sg = (v) => (st.mode === "points" ? (Math.round(v) === 0 ? "0" : (v > 0 ? "+" : "−") + Math.abs(Math.round(v)).toLocaleString()) : sgn(v, 1));
const ord = (n) => "#" + n;

function recompute() {
  V = buildValues(lab, proj, st.mode, st.w);
  for (const [id, v] of pickValues(st.picks, V.vals, st.pp)) V.vals.set(id, v);
  try { localStorage.setItem("fhl-picks", JSON.stringify({ picks: st.picks, next: st.nextPick, pp: st.pp })); } catch {}
}
function addPick(team) {
  st.picks.push({ id: "pk" + st.nextPick++, team, year: st.padd.year, round: st.padd.round });
  recompute(); render();
}
function removePick(id) {
  st.picks = st.picks.filter((x) => x.id !== id); st.give.delete(id); st.get.delete(id);
  recompute(); render();
}

function setRosters(picks) {
  const { rosters: R, unmatched } = rosters(picks, lab, normName);
  st.R = R;
  const teams = [...R.keys()];
  $("#warn").innerHTML = unmatched.length ? `<div class="warn"><b>${unmatched.length} name(s) not matched</b> and skipped: ${unmatched.slice(0, 6).map((u) => u.player).join(", ")}${unmatched.length > 6 ? "…" : ""}</div>` : "";
  for (const id of ["A", "B"]) $("#team" + id).innerHTML = teams.map((t) => `<option>${t}</option>`).join("");
  st.A = teams[0]; st.B = teams[1] || teams[0]; $("#teamA").value = st.A; $("#teamB").value = st.B;
  st.give.clear(); st.get.clear();
  try { localStorage.setItem("fhl-league", JSON.stringify(picks)); } catch {}
  render();
}

function chips() {
  for (const [id, T, set] of [["A", st.A, st.give], ["B", st.B, st.get]]) {
    const root = $("#chips" + id); root.innerHTML = "";
    const ids = [...(st.R.get(T) || [])].sort((a, b) => V.vals.get(b).value - V.vals.get(a).value);
    ids.forEach((pid) => {
      const v = V.vals.get(pid), b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-pressed", set.has(pid));
      b.innerHTML = `${v.name}<small>${f(v.value)}</small>`;
      b.onclick = () => { set.has(pid) ? set.delete(pid) : set.add(pid); render(); };
      root.appendChild(b);
    });
    st.picks.filter((x) => x.team === T).sort((a, b) => a.year - b.year || a.round - b.round).forEach((pk) => {
      const v = V.vals.get(pk.id), w = document.createElement("span"); w.className = "pk";
      const b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-pressed", set.has(pk.id));
      b.innerHTML = `${pk.year} R${pk.round} pick<small>${f(v.value)}</small>`;
      b.onclick = () => { set.has(pk.id) ? set.delete(pk.id) : set.add(pk.id); render(); };
      const x = document.createElement("button"); x.type = "button"; x.textContent = "×"; x.title = "Remove this pick"; x.setAttribute("aria-label", `Remove ${v.name}`);
      x.onclick = () => removePick(pk.id);
      w.append(b, x); root.appendChild(w);
    });
    const form = document.createElement("div"); form.className = "pickadd";
    form.innerHTML = `<select aria-label="Pick year">${YEARS.map((y) => `<option ${y === st.padd.year ? "selected" : ""}>${y}</option>`).join("")}</select><select aria-label="Pick round">${ROUNDS.map((r) => `<option value="${r}" ${r === st.padd.round ? "selected" : ""}>Round ${r}</option>`).join("")}</select><button class="ghost" type="button">+ Add draft pick</button>`;
    const [ys, rs, ab] = form.children;
    ys.onchange = () => (st.padd.year = +ys.value); rs.onchange = () => (st.padd.round = +rs.value);
    ab.onclick = () => addPick(T);
    root.appendChild(form);
  }
}

function catTable(side, label) {
  const row = (c) => { const d = c.rankBefore - c.rankAfter; const pct = c.k === "fg" || c.k === "ft"; return `<tr><td class="nm">${CAT_LABEL[c.k]}</td><td class="n">${pct ? (c.before * 100).toFixed(1) + "%" : c.before.toFixed(1)}</td><td class="n">${pct ? (c.after * 100).toFixed(1) + "%" : c.after.toFixed(1)}</td><td class="n rk">${ord(c.rankBefore)} → ${ord(c.rankAfter)}</td><td class="n ${d > 0 ? "pos" : d < 0 ? "neg" : ""}">${d === 0 ? "—" : (d > 0 ? "▲ " : "▼ ") + Math.abs(d)}</td></tr>`; };
  return `<table class="rows"><thead><tr><th>${label}</th><th class="n">Now</th><th class="n">After</th><th class="n">Rank</th><th class="n"></th></tr></thead><tbody>${side.cats.map(row).join("")}</tbody></table>`;
}

function renderResult() {
  const root = $("#result");
  if (!st.give.size && !st.get.size) { root.innerHTML = `<div class="empty">Choose at least one player or pick on either side to evaluate a trade.</div>`; return; }
  if (st.A === st.B) { root.innerHTML = `<div class="empty">Pick two different teams.</div>`; return; }
  const give = [...st.give], get = [...st.get];
  const e = evaluate(st.R, V.vals, V.zt, st.mode, st.A, st.B, give, get), m = e.market;
  const side = (T, ids) => ids.map((i) => V.vals.get(i));
  const p = m.pA, off = Math.abs(p - 0.5), lean = p > 0.5 ? st.A : st.B;
  const verdict = off < 0.1 ? "About even" : off < 0.25 ? `Leans ${lean}` : `Favors ${lean}`;
  const pos = 6 + p * 88;
  // lineup fit
  const gA = e.A.gain, gB = e.B.gain, tiny = (g, base) => Math.abs(g) < 0.01 * Math.max(1, Math.abs(base));
  const fit = (tiny(gA, e.A.lineupBefore) && tiny(gB, e.B.lineupBefore) ? "Neither lineup changes much." : gA > 0 && gB > 0 ? "Win-win on lineup value: both teams' best ten improve." : gA <= 0 && gB <= 0 ? "Both lineups get weaker." : gA > gB ? `${st.A} gains lineup value, ${st.B} loses it.` : `${st.B} gains lineup value, ${st.A} loses it.`) + (give.concat(get).some((i) => V.vals.get(i).pick) ? " Draft picks add to market value only; they cannot play, so lineup fit ignores them." : "");
  const pl = (ids) => ids.length ? ids.map((i) => V.vals.get(i)) : [];
  const rowOf = (v) => v.pick ? `<tr><td class="nm">${v.name}<small>priced like the #${v.rank} player, ${v.away} season${v.away > 1 ? "s" : ""} out</small></td><td class="n muted">—</td><td class="n muted">—</td><td class="n">${f(v.value)}</td><td class="n muted">${f(v.sd)}</td></tr>` : `<tr><td class="nm">${v.name}<small>${v.pos} · ${v.team}</small></td><td class="n">${st.mode === "points" ? v.perGame.toFixed(1) : sgn(v.perGame, 1)}</td><td class="n">${v.games.toFixed(0)}</td><td class="n">${f(v.value)}</td><td class="n muted">${f(v.sd)}</td></tr>`;
  const table = (arr, title) => `<div><h3 style="margin:.2rem 0;font-family:var(--display)">${title}</h3>` + (arr.length ? `<table class="rows"><thead><tr><th>Player or pick</th><th class="n">Per game</th><th class="n">Games left</th><th class="n">Rest of season</th><th class="n">±</th></tr></thead><tbody>${arr.map(rowOf).join("")}</tbody></table>` : `<div class="empty">Nothing</div>`) + `</div>`;
  const fitBlock = (S, T) => `<h3 style="margin:.2rem 0;font-family:var(--display)">${T} after the trade</h3>
    <div class="stats" style="margin:.6rem 0"><div class="stat"><b class="${S.gain >= 0 ? "pos" : "neg"}">${sg(S.gain)}</b><span>change in lineup value (${unit()}, best 10 players)</span></div><div class="stat"><b>${ord(S.rankBefore)} → ${ord(S.rankAfter)}</b><span>lineup rank in the league</span></div></div>` +
    (S.cats ? catTable(S, "Category") : "");
  root.innerHTML = `
    <h2>Result</h2>
    <div class="verdict">${verdict}</div>
    <p class="lede" style="margin:.2rem 0 0;font-size:1.05rem">${st.A} receives <b>${f(m.aGets)}</b> ${unit()} of rest-of-season value and sends <b>${f(m.aGives)}</b>. Net for ${st.A}: <b class="${m.diff >= 0 ? "pos" : "neg"}">${sg(m.diff)}</b>, with an uncertainty of about ±${f(m.sd)}. There is a <b>${Math.round(p * 100)}%</b> chance ${st.A}'s side ends up worth more.</p>
    <div class="meter" role="img" aria-label="Fairness meter: ${verdict}"><i style="left:${pos}%"></i><span style="left:0">Favors ${st.B}</span><span style="left:50%;transform:translateX(-50%)">Even</span><span style="right:0">Favors ${st.A}</span></div>
    <div style="height:1.6rem"></div>
    <div class="panel"><b>Market vs. fit.</b> Market value adds up everything each side receives. Fit only counts each team's best ${10} players, because depth beyond that sits on the bench. ${fit}</div>
    <div class="two" style="margin-top:1.4rem">${table(pl(give), `${st.A} sends`)}${table(pl(get), `${st.B} sends`)}</div>
    <div class="two" style="margin-top:1.6rem"><div>${fitBlock(e.A, st.A)}</div><div>${fitBlock(e.B, st.B)}</div></div>`;
}

function how() {
  $("#how").innerHTML = `
    <li><b>Per-game rate</b> blends this season (weighted by games played) with last season (worth ${proj.k} games). In a backtest on 2026-27, this blend predicted held-out games with ${Math.round((1 - proj.mse.blend / proj.mse.prior_only) * 100)}% less squared error than last season alone and ${Math.round((1 - proj.mse.blend / proj.mse.early_only) * 100)}% less than this season's first ten games alone (${proj.n_players} players).</li>
    <li><b>Games left</b> come from the schedule. <b>Availability</b> is games played so far, shrunk toward 85% for players with few games. Injuries to specific players are not known.</li>
    <li><b>Uncertainty</b> is the backtest's typical error, about ${Math.round(proj.sd_rel * 100)}% of a player's rate, combined across the players in the deal. In 9-category the same percentage is applied to each player's |z| plus 1 so average players are not treated as certain. This is an approximation.</li>
    <li><b>Team fit</b> uses each team's best 10 players by projected value. Category ranks compare every team's lineup per-game totals, with FG% and FT% as team ratios. Positions, waivers and streaming are ignored.</li>
    <li><b>Future draft picks</b> are priced like the rest-of-season value of the player ranked #${st.pp.rank[1]}, #${st.pp.rank[2]}, #${st.pp.rank[3]} or #${st.pp.rank[4]} today for rounds 1 to 4, counted only above a replacement-level player (#${REPL_RANK}) because a pick that never gets used is worth nothing, then cut by ${Math.round((1 - st.pp.disc) * 100)}% for each season before the draftee could play, with wide uncertainty (${Math.round(st.pp.sdRel * 100)}% of the value). These ranks and the discount are assumptions, not fitted to your league, so change them above. Picks count in market value only, not in lineup fit.</li>
    <li><b>Rosters come from what you load.</b> The demo league is the invented draft from Draft Autopsy.</li>`;
}

function controls() {
  $("#settings").innerHTML = `<label>Format <select id="mode"><option value="points">Points league</option><option value="cat">9-category</option></select></label>`;
  $("#mode").value = st.mode; $("#mode").onchange = (e) => { st.mode = e.target.value; weights(); recompute(); render(); };
  weights();
}
function pickSettings() {
  const r = st.pp.rank;
  $("#pickset").innerHTML = `<b style="font-family:var(--display)">Draft pick value</b> <span class="muted">priced like the player ranked</span> ` +
    [1, 2, 3].map((k) => `<label>R${k} #<input type="number" min="1" max="400" step="5" data-r="${k}" value="${r[k]}"></label>`).join("") +
    `<label>lose <input type="number" min="0" max="60" step="5" data-d value="${Math.round((1 - st.pp.disc) * 100)}">% per season out</label>`;
  $("#pickset").querySelectorAll("input").forEach((i) => (i.oninput = () => {
    if (i.dataset.d !== undefined) st.pp.disc = 1 - Math.min(60, Math.max(0, parseFloat(i.value) || 0)) / 100;
    else st.pp.rank[i.dataset.r] = Math.max(1, parseInt(i.value, 10) || 1);
    st.pp.rank[4] = Math.max(st.pp.rank[3] + 40, st.pp.rank[4]);
    recompute(); how(); render();
  }));
}
function weights() {
  const root = $("#weights");
  if (st.mode !== "points") { root.innerHTML = ""; return; }
  root.innerHTML = `<label>Scoring <select id="preset">${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}" ${k === st.preset ? "selected" : ""}>${v.name}</option>`).join("")}<option value="custom" ${st.preset === "custom" ? "selected" : ""}>Custom</option></select></label>` +
    ["pts", "reb", "ast", "stl", "blk", "tov", "tpm"].map((k) => `<label>${LABEL[k]}<input type="number" step="0.5" data-k="${k}" value="${st.w[k] ?? 0}"></label>`).join("");
  $("#preset").onchange = (e) => { if (e.target.value !== "custom") { st.preset = e.target.value; st.w = { ...PRESETS[st.preset].w }; } weights(); recompute(); render(); };
  root.querySelectorAll("input").forEach((i) => (i.oninput = () => { st.w[i.dataset.k] = parseFloat(i.value) || 0; st.preset = "custom"; $("#preset").value = "custom"; recompute(); render(); }));
}

function render() { if (!st.R) return; chips(); renderResult(); }
const loadText = (t) => { const p = parseDraft(t); if (!p.picks.length) { $("#warn").innerHTML = `<div class="warn">${p.errors[0] || "No rows found."}</div>`; return; } setRosters(p.picks); };

(async function init() {
  [lab, proj] = await Promise.all([loadLab(), fetch("../lab/proj.json").then((r) => r.json())]);
  try { const sv = JSON.parse(localStorage.getItem("fhl-picks") || "null"); if (sv && Array.isArray(sv.picks)) { st.picks = sv.picks; st.nextPick = sv.next || st.picks.length + 1; if (sv.pp && sv.pp.rank && sv.pp.disc) st.pp = { ...st.pp, ...sv.pp }; } } catch {}
  controls(); pickSettings(); recompute(); how();
  $("#teamA").onchange = (e) => { st.A = e.target.value; st.give.clear(); render(); };
  $("#teamB").onchange = (e) => { st.B = e.target.value; st.get.clear(); render(); };
  $("#load").onclick = () => loadText($("#csv").value);
  $("#demo").onclick = () => { const d = demoDraft(lab); $("#csv").value = "team,player\n" + d.map((x) => `${x.team},${x.player}`).join("\n"); setRosters(d); };
  let saved = null; try { saved = JSON.parse(localStorage.getItem("fhl-league") || "null"); } catch {}
  if (saved && saved.length) { $("#fromDraft").hidden = false; $("#fromDraft").onclick = () => setRosters(saved); }
  $("#demo").click();
  // a sensible starting trade so the page shows a result
  const a = [...st.R.get(st.A)].sort((x, y) => V.vals.get(y).value - V.vals.get(x).value), b = [...st.R.get(st.B)].sort((x, y) => V.vals.get(y).value - V.vals.get(x).value);
  st.give.add(a[1]); st.get.add(b[2]); st.get.add(b[7]); render();
})();
