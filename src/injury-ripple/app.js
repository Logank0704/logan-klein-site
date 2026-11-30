import { loadLab, PRESETS, fantasyArr, sgn, onColour, el, LABEL } from "../lab/lab.js";
import { teamRipple, opponentRipple, mergeRipple } from "./model.js";

const $ = (s, r = document) => r.querySelector(s);
const POS = ["G", "F", "C"];
const state = { game: 0, outs: { home: new Set(), away: new Set() }, preset: "standard", w: { ...PRESETS.standard.w }, all: { home: false, away: false }, cal: "min" };
let lab, rp, teams;

const nameOf = (id) => (lab.byId.get(id) || {}).name || "Player " + id;
const baseMin = (id) => rp.base[String(id)][0][0];
const fmtGame = (dt) => {
  const s = String(dt), d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
  let h = +s.slice(8, 10); const m = s.slice(10, 12), ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12;
  return { day: d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }), time: `${h}:${m} ${ap} ET` };
};
const color = (t) => teams[t][2];
const full = (t) => teams[t][1];

function sorted(team) { return [...rp.roster[team]].sort((a, b) => baseMin(b) - baseMin(a)); }

/* ---------- state in URL ---------- */
function writeHash() {
  const g = rp.games[state.game];
  const h = new URLSearchParams({ g: `${g[0]}_${g[1]}_${g[2]}`, h: [...state.outs.home].join(","), a: [...state.outs.away].join(",") });
  history.replaceState(null, "", "#" + h.toString().replace(/%2C/g, ","));
}
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1)); const g = p.get("g");
  if (!g) return false;
  const i = rp.games.findIndex((x) => `${x[0]}_${x[1]}_${x[2]}` === g);
  if (i < 0) return false;
  state.game = i;
  const [, home, away] = rp.games[i];
  for (const [side, key, team] of [["home", "h", home], ["away", "a", away]]) {
    (p.get(key) || "").split(",").filter(Boolean).map(Number).forEach((id) => { if (rp.roster[team].includes(id)) state.outs[side].add(id); });
  }
  return true;
}

/* ---------- compute ---------- */
function compute() {
  const [dt, home, away] = rp.games[state.game];
  const sides = [["home", home, away], ["away", away, home]];
  const out = {};
  for (const [side, team, other] of sides) {
    const ownOuts = [...state.outs[side]], oppOuts = [...state.outs[side === "home" ? "away" : "home"]];
    const own = teamRipple(rp, team, ownOuts), opp = opponentRipple(rp, team, oppOuts);
    const rows = [];
    for (const id of rp.roster[team]) {
      if (state.outs[side].has(id) || baseMin(id) < 3) continue;
      const a = own.get(id) || new Array(rp.stats.length).fill(0), b = opp.get(id) || new Array(rp.stats.length).fill(0);
      const tot = a.map((v, j) => v + b[j]);
      const base = rp.base[String(id)];
      rows.push({ id, name: nameOf(id), pos: POS[base[3]], base: base[0], own: a, opp: b, tot, fOwn: fantasyArr(a, state.w), fOpp: fantasyArr(b, state.w), f: fantasyArr(tot, state.w), direct: own.direct && own.direct.get(id) });
    }
    rows.sort((x, y) => Math.abs(y.f) - Math.abs(x.f));
    const freed = ownOuts.reduce((s, id) => s + baseMin(id), 0);
    out[side] = { team, other, side, rows, freed, ownOuts, fOut: ownOuts.reduce((s, id) => s + fantasyArr(rp.base[String(id)][0], state.w), 0) };
  }
  return out;
}

/* ---------- pickers ---------- */
function renderPickers() {
  const [, home, away] = rp.games[state.game], root = $("#pickers");
  root.innerHTML = "";
  for (const [side, team] of [["home", home], ["away", away]]) {
    const box = document.createElement("div"); box.className = "team";
    const ids = sorted(team), top = ids.slice(0, 9);
    const shown = [...new Set([...top, ...state.outs[side]])].sort((a, b) => baseMin(b) - baseMin(a));
    box.innerHTML = `<h2><span class="chip-team" style="background:${color(team)}"></span>${full(team)} <span class="muted" style="font-weight:500;font-size:1rem">${side === "home" ? "home" : "away"}</span></h2><div class="muted" style="font-size:.95rem">Who is out?</div><div class="chips"></div>`;
    const chips = $(".chips", box);
    shown.forEach((id) => {
      const b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-pressed", state.outs[side].has(id));
      b.innerHTML = `${nameOf(id)}<small>${baseMin(id).toFixed(0)} min</small>`;
      b.onclick = () => { state.outs[side].has(id) ? state.outs[side].delete(id) : state.outs[side].add(id); update(); };
      chips.appendChild(b);
    });
    const rest = ids.filter((id) => !shown.includes(id));
    if (rest.length) {
      const sel = document.createElement("select"); sel.setAttribute("aria-label", "Add another player to " + team);
      sel.innerHTML = `<option value="">More players…</option>` + rest.map((id) => `<option value="${id}">${nameOf(id)} (${baseMin(id).toFixed(0)} min)</option>`).join("");
      sel.onchange = () => { if (sel.value) { state.outs[side].add(+sel.value); update(); } };
      box.appendChild(sel);
    }
    root.appendChild(box);
  }
}

/* ---------- stats strip ---------- */
function renderStats(res) {
  let best = null, n = 0;
  for (const s of ["home", "away"]) for (const r of res[s].rows) { if (Math.abs(r.f) >= 1) n++; if (!best || r.f > best.f) best = { ...r, team: res[s].team }; }
  const any = res.home.ownOuts.length + res.away.ownOuts.length > 0;
  const cell = (b, l) => `<div class="stat"><b>${b}</b><span>${l}</span></div>`;
  $("#stats").innerHTML =
    cell(res.home.freed.toFixed(0), `minutes freed, ${res.home.team}`) +
    cell(res.away.freed.toFixed(0), `minutes freed, ${res.away.team}`) +
    cell(any ? n : "—", "players moved by 1+ fantasy point") +
    cell(any && best ? best.name.split(" ").slice(-1)[0] : "—", any && best ? `biggest winner (${sgn(best.f)} fpts)` : "biggest winner");
}

/* ---------- sankey ---------- */
function renderSankey(res) {
  const root = $("#sankeys"); root.innerHTML = "";
  for (const s of ["home", "away"]) {
    const R = res[s], box = document.createElement("div"); box.className = "sankey chart"; root.appendChild(box);
    const recv = R.rows.filter((r) => r.tot[0] > 0.05).sort((a, b) => b.tot[0] - a.tot[0]);
    const outs = R.ownOuts.map((id) => ({ id, m: baseMin(id) })).sort((a, b) => b.m - a.m);
    box.insertAdjacentHTML("beforeend", `<h3 style="margin:.2rem 0;font-family:var(--display)">${full(R.team)}</h3>`);
    if (!outs.length || !recv.length) { box.insertAdjacentHTML("beforeend", `<div class="empty">Mark a ${R.team} player as out to see where his minutes go.</div>`); continue; }
    const top = recv.slice(0, 7), others = recv.slice(7), oth = others.reduce((a, r) => a + r.tot[0], 0);
    const rn = top.map((r) => ({ label: r.name, v: r.tot[0] })); if (oth > 0.05) rn.push({ label: `${others.length} others`, v: oth });
    const total = rn.reduce((a, r) => a + r.v, 0), M = outs.reduce((a, o) => a + o.m, 0);
    const W = 600, H = 60 + rn.length * 34, gap = 8, avail = H - 20 - gap * (rn.length - 1), sc = avail / total;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Minutes flowing from absent ${R.team} players to teammates` }, box);
    const col = color(R.team);
    // right nodes
    let y = 10; const rpos = rn.map((r) => { const h = Math.max(r.v * sc, 3); const o = { y, h }; y += h + gap; return o; });
    // left nodes stacked, scaled to same total
    const lgap = 8, lsc = (H - 20 - lgap * (outs.length - 1)) / M;
    let ly = 10; const lpos = outs.map((o) => { const h = o.m * lsc; const p = { y: ly, h }; ly += h + lgap; return p; });
    const lo = lpos.map((p) => p.y), ro = rpos.map((p) => p.y);
    outs.forEach((o, i) => {
      rn.forEach((r, j) => {
        const f = r.v * (o.m / M); if (f < 0.01) return;
        const hr = r.v * sc * (o.m / M);
        const x0 = 160, x1 = 440, y0 = lo[i] + hr / 2, y1 = ro[j] + hr / 2;
        const p = el("path", { d: `M${x0},${y0} C${(x0 + x1) / 2},${y0} ${(x0 + x1) / 2},${y1} ${x1},${y1}`, fill: "none", stroke: col, "stroke-opacity": 0.38, "stroke-width": Math.max(hr, 1) }, svg);
        el("title", {}, p).textContent = `${nameOf(o.id)} → ${r.label}: ${f.toFixed(1)} min`;
        lo[i] += hr; ro[j] += hr;
      });
    });
    outs.forEach((o, i) => {
      el("rect", { x: 150, y: lpos[i].y, width: 10, height: lpos[i].h, fill: col }, svg);
      const t = el("text", { x: 142, y: lpos[i].y + lpos[i].h / 2 + 4, "text-anchor": "end", "font-weight": 700 }, svg); t.textContent = nameOf(o.id);
    });
    rn.forEach((r, j) => {
      el("rect", { x: 440, y: rpos[j].y, width: 10, height: rpos[j].h, fill: col }, svg);
      const t = el("text", { x: 458, y: rpos[j].y + rpos[j].h / 2 + 4 }, svg); t.textContent = `${r.label}  +${r.v.toFixed(1)}`;
    });
  }
}

/* ---------- fantasy tables ---------- */
function renderTables(res) {
  const root = $("#tables"); root.innerHTML = "";
  const maxAbs = Math.max(1, ...["home", "away"].flatMap((s) => res[s].rows.map((r) => Math.abs(r.fOwn) + Math.abs(r.fOpp))));
  for (const s of ["home", "away"]) {
    const R = res[s], box = document.createElement("div"); root.appendChild(box);
    box.insertAdjacentHTML("beforeend", `<h3 style="margin:.2rem 0;font-family:var(--display)"><span class="chip-team" style="background:${color(R.team)}"></span> ${full(R.team)}</h3>`);
    const anyEffect = R.rows.some((r) => Math.abs(r.f) > 0.005);
    if (!anyEffect) { box.insertAdjacentHTML("beforeend", `<div class="empty">No change yet. Pick who is out.</div>`); continue; }
    const rows = state.all[s] ? R.rows : R.rows.slice(0, 9);
    const t = document.createElement("table"); t.className = "rows";
    t.innerHTML = `<thead><tr><th>Player</th><th class="n">Min</th><th class="barcell">Fantasy pts</th><th class="n">Pts</th><th class="n">Reb</th><th class="n">Ast</th></tr></thead>`;
    const tb = document.createElement("tbody");
    for (const r of rows) {
      const half = 50, o = (v) => Math.abs(v) / maxAbs * half;
      const seg = (v, c, left) => `<i style="position:absolute;${left}height:100%;width:${o(v)}%;background:${c}"></i>`;
      // own then opp, stacked outward from zero in the direction of each value
      let pos = 0, neg = 0, bars = "";
      for (const [v, c] of [[r.fOwn, "var(--blue)"], [r.fOpp, "var(--grey)"]]) {
        if (v >= 0) { bars += seg(v, c, `left:${50 + pos}%;`); pos += o(v); } else { bars += seg(v, c, `right:${50 + neg}%;`); neg += o(v); }
      }
      const tr = document.createElement("tr");
      tr.innerHTML = `<td class="nm">${r.name}<small>${r.pos}</small></td><td class="n ${r.tot[0] >= 0 ? "" : "neg"}">${sgn(r.tot[0])}</td>
        <td class="barcell"><div class="bar"><span class="zero"></span>${bars}</div></td>
        <td class="n">${sgn(r.tot[1])}</td><td class="n">${sgn(r.tot[2])}</td><td class="n">${sgn(r.tot[3])}</td>`;
      tr.title = `${r.name}: baseline ${r.base[0].toFixed(1)} min, ${r.base[1].toFixed(1)} pts. Fantasy ${sgn(r.f, 2)} (${sgn(r.fOwn, 2)} own team, ${sgn(r.fOpp, 2)} opponent)` + (r.direct ? `. Blends ${r.direct} games without the absent player.` : "");
      tb.appendChild(tr);
    }
    t.appendChild(tb); box.appendChild(t);
    if (R.rows.length > 9) { const b = document.createElement("button"); b.className = "ghost"; b.style.marginTop = ".6rem"; b.textContent = state.all[s] ? "Show fewer" : `Show all ${R.rows.length}`; b.onclick = () => { state.all[s] = !state.all[s]; renderTables(res); }; box.appendChild(b); }
  }
}

function renderWeights() {
  const root = $("#weights");
  root.innerHTML = `<label>Scoring <select id="preset">${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}" ${k === state.preset ? "selected" : ""}>${v.name}</option>`).join("")}<option value="custom" ${state.preset === "custom" ? "selected" : ""}>Custom</option></select></label>` +
    ["pts", "reb", "ast", "stl", "blk", "tov", "tpm"].map((k) => `<label>${LABEL[k]}<input type="number" step="0.5" data-k="${k}" value="${state.w[k] ?? 0}"></label>`).join("");
  $("#preset").onchange = (e) => { if (e.target.value !== "custom") { state.preset = e.target.value; state.w = { ...PRESETS[state.preset].w }; } renderWeights(); update(true); };
  root.querySelectorAll("input").forEach((i) => i.oninput = () => { state.w[i.dataset.k] = parseFloat(i.value) || 0; state.preset = "custom"; $("#preset").value = "custom"; update(true); });
}

/* ---------- with / without ---------- */
function renderWwo(res) {
  const root = $("#wwo"); root.innerHTML = "";
  for (const s of ["home", "away"]) {
    const R = res[s], box = document.createElement("div"); root.appendChild(box);
    box.insertAdjacentHTML("beforeend", `<h3 style="margin:.2rem 0;font-family:var(--display)"><span class="chip-team" style="background:${color(R.team)}"></span> ${full(R.team)}</h3>`);
    if (!R.ownOuts.length) { box.insertAdjacentHTML("beforeend", `<div class="empty">Pick an absent player.</div>`); continue; }
    const wrap = document.createElement("div"); wrap.className = "wwo";
    for (const id of R.ownOuts) {
      const w = rp.wwo[String(id)];
      const d = w ? `<b>${nameOf(id)}</b><br>Without him: <b>${w[1]}–${w[0] - w[1]}</b> (avg margin ${sgn(w[2])}), ${w[0]} games<br>With him: <b>${w[4]}–${w[3] - w[4]}</b> (avg margin ${sgn(w[5])}), ${w[3]} games`
        : `<b>${nameOf(id)}</b><br><span class="muted">Not enough missed games this season.</span>`;
      wrap.insertAdjacentHTML("beforeend", `<div>${d}</div>`);
    }
    box.appendChild(wrap);
  }
}

/* ---------- validation ---------- */
function renderCal() {
  const v = rp.validation, st = state.cal;
  const tabs = $("#caltabs"); tabs.innerHTML = "";
  ["min", "pts", "reb", "ast"].forEach((k) => { const b = document.createElement("button"); b.type = "button"; b.textContent = LABEL[k]; b.setAttribute("aria-pressed", k === st); b.onclick = () => { state.cal = k; renderCal(); }; tabs.appendChild(b); });
  const bins = v.bins[st], W = 420, H = 340, m = { l: 46, r: 14, t: 12, b: 42 };
  const hi = Math.max(...bins.flat()) * 1.1, lo = Math.min(0, ...bins.flat());
  const X = (x) => m.l + (x - lo) / (hi - lo) * (W - m.l - m.r), Y = (y) => H - m.b - (y - lo) / (hi - lo) * (H - m.t - m.b);
  const box = $("#cal"); box.innerHTML = "";
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Predicted versus actual change in ${LABEL[st]} on held-out games` }, box);
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const t = lo + (hi - lo) * i / ticks;
    el("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), stroke: "var(--rule)", "stroke-dasharray": "2 3" }, svg);
    el("text", { x: m.l - 6, y: Y(t) + 4, "text-anchor": "end", "font-size": 11, fill: "var(--muted)", style: "fill:var(--muted)" }, svg).textContent = t.toFixed(1);
    el("text", { x: X(t), y: H - m.b + 16, "text-anchor": "middle", "font-size": 11, style: "fill:var(--muted)" }, svg).textContent = t.toFixed(1);
  }
  el("line", { x1: X(lo), y1: Y(lo), x2: X(hi), y2: Y(hi), stroke: "var(--ink)", "stroke-width": 1.5 }, svg);
  el("path", { d: bins.map((b, i) => `${i ? "L" : "M"}${X(b[0])},${Y(b[1])}`).join(""), fill: "none", stroke: "var(--marker)", "stroke-width": 2 }, svg);
  bins.forEach((b) => { const c = el("circle", { cx: X(b[0]), cy: Y(b[1]), r: 5.5, fill: "var(--marker)" }, svg); el("title", {}, c).textContent = `Predicted ${b[0].toFixed(2)}, actual ${b[1].toFixed(2)}`; });
  el("text", { x: (W + m.l) / 2, y: H - 6, "text-anchor": "middle", "font-size": 12 }, svg).textContent = `Predicted change in ${LABEL[st]} (bin average)`;
  const yl = el("text", { x: 12, y: H / 2, "text-anchor": "middle", "font-size": 12, transform: `rotate(-90 12 ${H / 2})` }, svg); yl.textContent = "Actual change";
  const g = v.mse_gain, mx = Math.max(...Object.values(g));
  $("#gains").innerHTML = `<h3 style="margin:.2rem 0 .6rem;font-family:var(--display)">Error reduced vs. no adjustment</h3>` +
    Object.entries(g).map(([k, x]) => `<div style="display:grid;grid-template-columns:3rem 1fr 3.4rem;gap:.5rem;align-items:center;font-family:var(--display);font-size:.9rem;margin:.25rem 0"><span>${LABEL[k]}</span><span style="background:var(--surface);height:.9rem"><i style="display:block;height:100%;width:${x / mx * 100}%;background:var(--blue)"></i></span><span style="text-align:right">${(x * 100).toFixed(1)}%</span></div>`).join("") +
    `<p class="muted" style="font-size:.92rem;margin-top:.8rem">${v.n_games} held-out games, ${v.n_rows.toLocaleString()} player-games. Minutes improve most; counting stats improve less because single games are noisy. Within a game, predicted and actual minute shifts correlate at r = ${v.within_game_minutes_corr}.</p>`;
}

/* ---------- main ---------- */
function update(weightsOnly = false) {
  const res = compute();
  if (!weightsOnly) renderPickers();
  renderStats(res); renderSankey(res); renderTables(res); renderWwo(res); writeHash();
}

function fillGames() {
  const sel = $("#game"); let last = "", grp;
  rp.games.forEach((g, i) => {
    const f = fmtGame(g[0]);
    if (f.day !== last) { grp = document.createElement("optgroup"); grp.label = f.day; sel.appendChild(grp); last = f.day; }
    const o = document.createElement("option"); o.value = i; o.textContent = `${g[2]} at ${g[1]} · ${f.time}`; grp.appendChild(o);
  });
  sel.value = state.game;
  sel.onchange = () => { state.game = +sel.value; state.outs.home.clear(); state.outs.away.clear(); state.all = { home: false, away: false }; update(); };
}

(async function init() {
  const j = (f) => fetch(f).then((r) => r.json());
  const [labData, core, base, pairs] = await Promise.all([loadLab(), j("core.json"), j("base.json"), j("pairs.json")]);
  lab = labData; rp = mergeRipple(core, base, pairs);
  teams = lab.teams;
  $("#asof").textContent = rp.asof;
  if (!readHash()) {
    // Start on a game with a star out so the page shows something immediately.
    const [, home] = rp.games[0]; state.outs.home.add(sorted(home)[0]);
  }
  fillGames(); renderWeights(); renderCal(); update();
  $("#reset").onclick = () => { state.outs.home.clear(); state.outs.away.clear(); update(); };
  $("#share").onclick = async (e) => { try { await navigator.clipboard.writeText(location.href); e.target.textContent = "Copied"; setTimeout(() => (e.target.textContent = "Copy link"), 1400); } catch { e.target.textContent = "Copy from address bar"; } };
})();
