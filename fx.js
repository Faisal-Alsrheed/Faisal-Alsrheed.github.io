// Visual effects only. All content is in the static HTML, so the page reads
// the same with JavaScript off (and to crawlers and AI assistants).
(function () {
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.documentElement.classList.add("js");

  // Reveal sections as they scroll into view.
  var items = document.querySelectorAll("section, .role");
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add("in"); });
  }

  // Spotlight that follows the pointer on cards.
  document.addEventListener("pointermove", function (ev) {
    var t = ev.target.closest && ev.target.closest(".role, .stats li");
    if (!t) return;
    var r = t.getBoundingClientRect();
    t.style.setProperty("--mx", (ev.clientX - r.left) + "px");
    t.style.setProperty("--my", (ev.clientY - r.top) + "px");
  });

  // Neural-network constellation in the background.
  var c = document.getElementById("net");
  if (!c || reduce || !c.getContext) return;
  var ctx = c.getContext("2d"), dpr = Math.min(window.devicePixelRatio || 1, 2);
  var W, H, nodes = [], run = true, mouse = { x: -1e4, y: -1e4 }, trail = [], rings = [];
  var R = 230; // reach of the pointer
  var orb = document.createElement("div"); orb.className = "orb"; orb.setAttribute("aria-hidden", "true");
  document.body.appendChild(orb);
  function size() {
    W = c.clientWidth; H = c.clientHeight;
    c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = Math.round(Math.min(90, Math.max(28, W * H / 16000)));
    nodes = [];
    for (var i = 0; i < n; i++) {
      nodes.push({ x: Math.random() * W, y: Math.random() * H,
                   vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25,
                   v: Math.random() < 0.2 });
    }
  }
  function frame() {
    if (!run) return;
    ctx.clearRect(0, 0, W, H);
    var L = 130;
    for (var i = 0; i < nodes.length; i++) {
      var a = nodes[i];
      var mdx = mouse.x - a.x, mdy = mouse.y - a.y, m2 = Math.sqrt(mdx * mdx + mdy * mdy);
      if (m2 < R && m2 > 70) { a.x += mdx / m2 * 0.6 * (1 - m2 / R); a.y += mdy / m2 * 0.6 * (1 - m2 / R); }
      for (var k = 0; k < rings.length; k++) {
        var g = rings[k], gx = a.x - g.x, gy = a.y - g.y, gd = Math.sqrt(gx * gx + gy * gy) || 1;
        if (Math.abs(gd - g.r) < 30) { a.x += gx / gd * 3; a.y += gy / gd * 3; }
      }
      a.x += a.vx; a.y += a.vy;
      if (a.x < 0 || a.x > W) a.vx *= -1;
      if (a.y < 0 || a.y > H) a.vy *= -1;
      for (var j = i + 1; j < nodes.length; j++) {
        var b = nodes[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d < L) {
          ctx.strokeStyle = "rgba(94,231,255," + (0.16 * (1 - d / L)).toFixed(3) + ")";
          ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      var md = Math.hypot(a.x - mouse.x, a.y - mouse.y), near = md < R, f = near ? 1 - md / R : 0;
      if (near) {
        var gr = ctx.createLinearGradient(a.x, a.y, mouse.x, mouse.y);
        gr.addColorStop(0, "rgba(94,231,255," + (0.7 * f).toFixed(3) + ")");
        gr.addColorStop(1, "rgba(167,139,250," + (0.9 * f).toFixed(3) + ")");
        ctx.strokeStyle = gr; ctx.lineWidth = 1 + f * 1.4;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
      }
      ctx.shadowBlur = near ? 14 * f : 0; ctx.shadowColor = "rgba(94,231,255,0.9)";
      ctx.fillStyle = a.v ? "rgba(167,139,250,0.9)" : "rgba(94,231,255,0.85)";
      ctx.beginPath(); ctx.arc(a.x, a.y, 1.4 + f * 2.6, 0, 6.283); ctx.fill();
      ctx.shadowBlur = 0;
    }
    // pointer trail
    for (var t = trail.length - 1; t >= 0; t--) {
      var q = trail[t]; q.life -= 0.035; q.x += q.vx; q.y += q.vy;
      if (q.life <= 0) { trail.splice(t, 1); continue; }
      ctx.fillStyle = "rgba(" + (q.v ? "167,139,250" : "94,231,255") + "," + (q.life * 0.8).toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(q.x, q.y, 1 + q.life * 2, 0, 6.283); ctx.fill();
    }
    // click ripples
    for (var g2 = rings.length - 1; g2 >= 0; g2--) {
      var rg = rings[g2]; rg.r += 6; rg.a -= 0.018;
      if (rg.a <= 0) { rings.splice(g2, 1); continue; }
      ctx.strokeStyle = "rgba(94,231,255," + rg.a.toFixed(3) + ")"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r, 0, 6.283); ctx.stroke();
      ctx.strokeStyle = "rgba(167,139,250," + (rg.a * 0.6).toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r * 0.7, 0, 6.283); ctx.stroke();
    }
    requestAnimationFrame(frame);
  }
  window.addEventListener("resize", size);
  window.addEventListener("pointerdown", function (e) {
    rings.push({ x: e.clientX, y: e.clientY, r: 4, a: 0.9 });
  });
  document.documentElement.addEventListener("mouseleave", function () { mouse.x = mouse.y = -1e4; orb.style.opacity = 0; });
  window.addEventListener("pointermove", function (e) {
    mouse.x = e.clientX; mouse.y = e.clientY;
    orb.style.opacity = 1;
    orb.style.transform = "translate(" + (e.clientX - 200) + "px," + (e.clientY - 200) + "px)";
    if (trail.length < 80) {
      for (var i = 0; i < 2; i++) trail.push({ x: e.clientX, y: e.clientY, vx: (Math.random() - 0.5) * 1.2,
        vy: (Math.random() - 0.5) * 1.2, life: 1, v: Math.random() < 0.4 });
    }
  });
  document.addEventListener("visibilitychange", function () {
    run = !document.hidden; if (run) requestAnimationFrame(frame);
  });
  size(); requestAnimationFrame(frame);
})();
