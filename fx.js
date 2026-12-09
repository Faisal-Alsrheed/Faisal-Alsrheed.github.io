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
  var W, H, nodes = [], run = true, mouse = { x: -1e4, y: -1e4 };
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
      var md = Math.hypot(a.x - mouse.x, a.y - mouse.y), near = md < 160;
      if (near) {
        ctx.strokeStyle = "rgba(167,139,250," + (0.35 * (1 - md / 160)).toFixed(3) + ")";
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
      }
      ctx.fillStyle = a.v ? "rgba(167,139,250,0.85)" : "rgba(94,231,255,0.75)";
      ctx.beginPath(); ctx.arc(a.x, a.y, near ? 2.2 : 1.4, 0, 6.283); ctx.fill();
    }
    requestAnimationFrame(frame);
  }
  window.addEventListener("resize", size);
  window.addEventListener("pointermove", function (e) { mouse.x = e.clientX; mouse.y = e.clientY; });
  document.addEventListener("visibilitychange", function () {
    run = !document.hidden; if (run) requestAnimationFrame(frame);
  });
  size(); requestAnimationFrame(frame);
})();
