// Homepage behaviour: sticky-nav state, section highlight, scroll reveal, chart draw-in, and inline live previews.
// Everything degrades to the plain page: with no JavaScript, or with reduced motion on, nothing is hidden or animated.
(() => {
  "use strict";
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ease = "cubic-bezier(.2,.7,.2,1)";

  /* Nav: hairline once scrolled, current section underlined. */
  const nav = document.querySelector("nav.top");
  if (nav) {
    const onScroll = () => nav.classList.toggle("stuck", scrollY > 8);
    addEventListener("scroll", onScroll, { passive: true }); onScroll();
    const links = new Map($$("a[href^='#']", nav).map((a) => [a.getAttribute("href").slice(1), a]));
    links.delete("top");
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => es.forEach((e) => {
        const a = links.get(e.target.id); if (!a || !e.isIntersecting) return;
        links.forEach((l) => l.removeAttribute("aria-current")); a.setAttribute("aria-current", "true");
      }), { rootMargin: "-30% 0px -60% 0px" });
      $$("main section[id]").forEach((s) => io.observe(s));
    }
  }

  const pieces = $$(".piece");

  /* Scroll reveal. */
  if (!calm && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.15 });
    pieces.forEach((p) => io.observe(p));
    setTimeout(() => pieces.forEach((p) => p.classList.add("in")), 3000); // safety net
  } else pieces.forEach((p) => p.classList.add("in"));

  /* Chart draw-in: lines draw, bars grow from their axis, dots pop, labels fade. Replays on hover. */
  const play = (svg) => {
    svg.classList.add("go");
    (svg._anims || []).forEach((a) => a.cancel());
    const A = [], opt = (delay, duration = 650) => ({ duration, delay, easing: ease, fill: "backwards" });
    const axis = $$("line", svg).find((l) => l.getAttribute("x1") === l.getAttribute("x2"));
    const axisX = axis ? parseFloat(axis.getAttribute("x1")) : null;
    let t = 0;
    $$("polyline", svg).forEach((p) => {
      const L = p.getTotalLength ? p.getTotalLength() : 0; if (!L) return;
      A.push(p.animate([{ strokeDasharray: L, strokeDashoffset: L, opacity: 1 }, { strokeDasharray: L, strokeDashoffset: 0, opacity: 1 }], opt(t, 900))); t += 120;
    });
    $$("rect", svg).forEach((r, i) => {
      const w = parseFloat(r.getAttribute("width")) || 0, x = parseFloat(r.getAttribute("x")) || 0; if (w < 2) return;
      r.style.transformBox = "fill-box"; r.style.transformOrigin = axisX !== null && Math.abs(x + w - axisX) < 1.5 ? "right center" : "left center";
      A.push(r.animate([{ transform: "scaleX(0)", opacity: 1 }, { transform: "scaleX(1)", opacity: 1 }], opt(t + i * 70)));
    });
    const dots = $$("circle", svg), step = Math.min(8, 900 / Math.max(1, dots.length));
    dots.forEach((c, i) => {
      c.style.transformBox = "fill-box"; c.style.transformOrigin = "center";
      A.push(c.animate([{ transform: "scale(0)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], opt(i * step, 420)));
    });
    $$("text", svg).forEach((x) => A.push(x.animate([{ opacity: 0 }, { opacity: 1 }], opt(t + 250, 500))));
    svg._anims = A; svg._at = performance.now();
  };
  if (!calm && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { play(e.target); io.unobserve(e.target); } }), { threshold: 0.5 });
    $$(".shot svg").forEach((svg) => {
      io.observe(svg);
      svg.closest(".shot").addEventListener("mouseenter", () => { if (svg.classList.contains("go") && performance.now() - (svg._at || 0) > 1400) play(svg); });
    });
  } else $$(".shot svg").forEach((svg) => svg.classList.add("go"));

  /* Inline live preview: runs the real tool inside the card. */
  pieces.forEach((p) => {
    const shot = p.querySelector("a.shot"), cta = p.querySelector(".cta"); if (!shot || !cta) return;
    const href = shot.getAttribute("href"), name = (p.querySelector("h3") || {}).textContent || "project";
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "runit"; btn.textContent = "Preview here"; btn.setAttribute("aria-expanded", "false");
    let box = null;
    btn.addEventListener("click", () => {
      if (box) { box.replaceWith(shot); box = null; p.classList.remove("open"); btn.textContent = "Preview here"; btn.setAttribute("aria-expanded", "false"); return; }
      box = document.createElement("div"); box.className = "shot live";
      const f = document.createElement("iframe"); f.src = href; f.title = "Live preview of " + name; f.loading = "lazy";
      f.addEventListener("load", () => { try { f.contentDocument.head.insertAdjacentHTML("beforeend", '<base target="_top"><style>.topbar,footer{display:none!important}</style>'); } catch (e) { /* cross-origin: leave as is */ } });
      box.appendChild(f); shot.replaceWith(box); p.classList.add("open"); btn.textContent = "Close preview"; btn.setAttribute("aria-expanded", "true");
    });
    cta.appendChild(btn);
  });
})();
