/* fx.js: the "Agent Field" (visual effects only, no libraries).
 * All text is in the static HTML, so the page reads the same with JavaScript
 * off, to search engines and to AI assistants.
 *  1. Lens (WebGL): a gravitational lens follows the pointer and bends a star
 *     field, a nebula and the grid; a click sends a shock wave.
 *  2. Swarm (2D canvas): AI "agents" stream in and assemble the name, then
 *     follow the pointer (the director), orbit it and pass messages along
 *     their links; a click sends a directive that ripples through the swarm.
 *  3. Interface: 3D tilt, magnetic buttons, decoding headings, a reticle and
 *     a live telemetry panel.
 * Motion is off under prefers-reduced-motion; quality adapts to the device.
 * ?fxforce (for testing) keeps full quality, even on software rendering. */
(function () {
  "use strict";
  var W = window, D = document, root = D.documentElement;
  function mq(q) { return !!(W.matchMedia && W.matchMedia(q).matches); }
  var reduce = mq("(prefers-reduced-motion: reduce)");
  var touch = mq("(hover: none), (pointer: coarse)");
  var force = /[?&]fxforce\b/.test(W.location.search);
  root.classList.add("js");
  function nameIn() { root.classList.add("fx-name"); }
  function rnd() { return Math.random(); }
  function warn(e) { if (W.console && console.warn) console.warn("fx:", e && e.message ? e.message : e); }
  function now() { return W.performance && performance.now ? performance.now() : Date.now(); }

  /* ------------------ reveal on scroll, decoding headings ------------------ */
  var GLYPHS = "01<>/[]{}=+*#%&$ΣΔΛΞΨ";
  function decode(h) {
    var node = h.lastChild;
    if (!node || node.nodeType !== 3 || h.getAttribute("data-dec")) return;
    h.setAttribute("data-dec", "1");
    var text = node.nodeValue, t0 = -1, dur = 650;
    h.setAttribute("aria-label", text.replace(/^\s+|\s+$/g, ""));
    function step(ts) {
      if (t0 < 0) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur), out = "";
      for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i);
        out += (ch === " " || i < p * text.length) ? ch : GLYPHS.charAt((rnd() * GLYPHS.length) | 0);
      }
      node.nodeValue = p < 1 ? out : text;
      if (p < 1) W.requestAnimationFrame(step);
    }
    W.requestAnimationFrame(step);
  }
  var items = D.querySelectorAll("section, .role"), i0;
  if ("IntersectionObserver" in W && !reduce) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add("in");
        io.unobserve(e.target);
        var h = e.target.tagName === "SECTION" ? e.target.querySelector("h2") : null;
        if (h) decode(h);
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    for (i0 = 0; i0 < items.length; i0++) io.observe(items[i0]);
  } else {
    for (i0 = 0; i0 < items.length; i0++) items[i0].classList.add("in");
  }
  if (reduce) { nameIn(); return; }

  /* ------------------------- the pointer: director ------------------------- */
  var P = { x: 0, y: 0, sx: 0, sy: 0, rx: 0, ry: 0, vx: 0, vy: 0, on: false, seen: false, over: false, hot: false, t: 0 };
  function setPointer(cx, cy, target) {
    var t = now();
    if (P.on) {
      var dtm = Math.max(8, t - P.t);
      P.vx = P.vx * 0.5 + ((cx - P.x) / dtm) * 500;
      P.vy = P.vy * 0.5 + ((cy - P.y) / dtm) * 500;
    } else if (!P.seen) { P.sx = P.rx = cx; P.sy = P.ry = cy; }
    P.x = cx; P.y = cy; P.t = t; P.on = true; P.seen = true;
    var el = target && target.closest ? target : null;
    P.over = !!(el && el.closest("p, li, h1, h2, h3, summary, .role, .stats"));
    P.hot = !!(el && el.closest("a, .btn, summary, button"));
  }

  var tilted = null, btns = [].slice.call(D.querySelectorAll(".btn"));
  function clearTilt() { if (tilted) { tilted.style.rotate = ""; tilted = null; } }
  function magnet(cx, cy) {
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i], par = b.parentNode, pr = par.getBoundingClientRect();
      var bx = pr.left + (b.offsetLeft - par.offsetLeft) + b.offsetWidth / 2;
      var by = pr.top + (b.offsetTop - par.offsetTop) + b.offsetHeight / 2;
      var dx = cx - bx, dy = cy - by, d = Math.sqrt(dx * dx + dy * dy);
      var nx = d < 95 ? Math.round(dx * 3) / 10 : 0, ny = d < 95 ? Math.round(dy * 3) / 10 : 0;
      if (nx !== (b._mx || 0) || ny !== (b._my || 0)) {
        b._mx = nx; b._my = ny;
        b.style.translate = (nx || ny) ? nx + "px " + ny + "px" : "";
      }
    }
  }
  D.addEventListener("pointermove", function (ev) {
    setPointer(ev.clientX, ev.clientY, ev.target);
    var card = ev.target && ev.target.closest ? ev.target.closest(".role, .stats li") : null;
    if (card) {
      var r = card.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
      card.style.setProperty("--mx", Math.round(px) + "px");
      card.style.setProperty("--my", Math.round(py) + "px");
      if (!touch && ev.pointerType !== "touch") {
        var amp = card.classList.contains("role") ? 2.6 : 11;
        var ax = 0.5 - py / r.height, ay = px / r.width - 0.5, ang = Math.sqrt(ax * ax + ay * ay) * amp;
        if (tilted && tilted !== card) tilted.style.rotate = "";
        card.style.rotate = ang < 0.02 ? "" : ax.toFixed(3) + " " + ay.toFixed(3) + " 0 " + ang.toFixed(2) + "deg";
        tilted = card;
      }
    } else clearTilt();
    if (!touch && ev.pointerType === "mouse") magnet(ev.clientX, ev.clientY);
  }, { passive: true });
  D.addEventListener("mouseout", function (e) {
    if (!e.relatedTarget) { P.on = false; clearTilt(); magnet(-1e5, -1e5); }
  });
  W.addEventListener("blur", function () { P.on = false; });
  function onTouch(e) { var t = e.touches && e.touches[0]; if (t) setPointer(t.clientX, t.clientY, e.target); }
  function offTouch() { P.on = false; }
  D.addEventListener("touchstart", onTouch, { passive: true });
  D.addEventListener("touchmove", onTouch, { passive: true });
  D.addEventListener("touchend", offTouch, { passive: true });
  D.addEventListener("touchcancel", offTouch, { passive: true });

  /* -------------------------------- helpers -------------------------------- */
  function canvas(id) {
    var c = D.createElement("canvas");
    c.id = id; c.className = "fx-canvas"; c.setAttribute("aria-hidden", "true");
    D.body.insertBefore(c, D.body.firstChild);
    return c;
  }
  function el(tag, cls, html) {
    var e = D.createElement(tag);
    e.className = cls; e.setAttribute("aria-hidden", "true");
    if (html) e.innerHTML = html;
    D.body.appendChild(e);
    return e;
  }
  function fmt(n) { return n.toLocaleString ? n.toLocaleString("en-US") : String(n); }

  /* ------------------------- 1. the lens (WebGL) --------------------------- */
  var FS = [
    "uniform vec2 uRes; uniform float uScale; uniform vec2 uM; uniform float uMass;",
    "uniform float uTime; uniform float uScroll; uniform float uRE; uniform vec4 uRip[4];",
    "float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",
    "float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);",
    " return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y);}",
    "float fbm(vec2 p){float v=0.0,a=0.5;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(17.1,9.2);a*=0.5;}return v;}",
    // source-plane position seen at screen pixel p: point-mass lens plus click shock waves
    "vec2 warp(vec2 p,float k){vec2 d=p-uM;float r2=dot(d,d)+900.0*uScale*uScale;",
    " vec2 s=p-d*(uRE*uRE*k*uMass)/r2;",
    " for(int i=0;i<4;i++){vec4 R=uRip[i];if(R.w>0.5){vec2 e=p-R.xy;float r=length(e)+0.001;",
    "  float x=(r-R.z*900.0*uScale)/(60.0*uScale);",
    "  s+=e/r*(28.0*uScale)*sin(x*3.0)*exp(-x*x)*exp(-R.z*1.4);}}",
    " return s;}",
    // grid and two star layers (each with its own scroll parallax)
    "vec3 field(vec2 s,float aa){vec2 q0=s/uScale;vec2 q=q0;q.y-=uScroll*0.35;",
    " vec2 g=abs(fract(q/48.0-0.5)-0.5)*48.0;float line=1.0-smoothstep(0.0,aa,min(g.x,g.y));",
    " vec3 col=vec3(0.23,0.36,0.62)*line*0.20;",
    " for(int k=0;k<2;k++){float sz=k==0?83.0:31.0;vec2 qq=q0+vec2(13.7,29.1)*float(k);",
    "  qq.y-=uScroll*(k==0?0.12:0.28);",
    "  vec2 cid=floor(qq/sz),f=fract(qq/sz);float h=hash(cid+float(k)*7.3);",
    "  vec2 sp=vec2(hash(cid+3.1),hash(cid+5.7))*0.8+0.1;float d=length(f-sp)*sz;",
    "  float tw=0.55+0.45*sin(uTime*(0.8+h*2.4)+h*40.0);float on=step(k==0?0.45:0.82,h);",
    "  col+=on*tw*((1.0-smoothstep(0.0,1.7,d))+0.25*(1.0-smoothstep(0.0,5.0,d)))*mix(vec3(0.75,0.96,1.0),vec3(0.85,0.75,1.0),h);}",
    " return col;}",
    "void main(){vec2 p=gl_FragCoord.xy;vec2 s=warp(p,1.0);vec2 sx=warp(p+vec2(1.0,0.0),1.0);",
    " float aa=clamp(1.25*length(sx-s)/uScale,0.8,8.0);",
    " vec2 q=s/uScale;q.y-=uScroll*0.2;",
    " float n1=fbm(q*0.0016+vec2(uTime*0.012,-uTime*0.007));",
    " float n2=fbm(q*0.0031+vec2(-uTime*0.009,uTime*0.004)+n1*1.7);",
    " vec3 col=vec3(0.020,0.027,0.051)+vec3(0.06,0.42,0.62)*pow(n2,3.2)*0.85+vec3(0.40,0.25,0.80)*pow(n1,3.6)*0.75;",
    // chromatic aberration: each colour channel is bent by a slightly different mass
    " col.r+=field(warp(p,1.07),aa).r;col.g+=field(s,aa).g;col.b+=field(warp(p,0.93),aa).b;",
    " vec2 d=(p-uM)/uScale;float r=length(d);float RE=uRE/uScale;float ang=atan(d.y,d.x);",
    " float swirl=0.5+0.5*sin(ang*3.0-uTime*2.4+r*0.06);",
    " float ring=exp(-pow((r-RE*0.98)/3.2,2.0));float halo=exp(-pow((r-RE*1.25)/14.0,2.0));",
    " col+=(vec3(0.37,0.91,1.0)*ring*(0.35+0.65*swirl)*0.75+vec3(0.62,0.52,1.0)*halo*0.16)*uMass;",
    " col*=1.0-(1.0-smoothstep(RE*0.25,RE*0.62,r))*0.92*uMass;",
    " for(int i=0;i<4;i++){vec4 R=uRip[i];if(R.w>0.5){float rr=length((p-R.xy)/uScale);float fr=R.z*900.0;",
    "  col+=vec3(0.45,0.85,1.0)*exp(-pow((rr-fr)/6.0,2.0))*exp(-R.z*2.2)*0.8;",
    "  col+=vec3(0.62,0.50,1.0)*exp(-pow((rr-fr*0.82)/10.0,2.0))*exp(-R.z*2.6)*0.35;}}",
    " vec2 uv=p/uRes;",
    " col+=vec3(0.40,0.30,0.80)*0.10*(1.0-smoothstep(0.0,0.9,length((uv-vec2(0.85,1.05))*vec2(1.0,1.4))));",
    " col+=vec3(0.10,0.55,0.75)*0.06*(1.0-smoothstep(0.0,0.8,length((uv-vec2(-0.05,0.7))*vec2(1.0,1.3))));",
    " col*=0.82+0.18*(1.0-smoothstep(0.3,1.1,length(uv-vec2(0.5,0.6))));",
    " col+=(hash(p+fract(uTime))-0.5)/255.0;",
    " gl_FragColor=vec4(col,1.0);}"
  ].join("\n");

  function makeLens() {
    var c = canvas("fx-lens"), gl = null, lost = false;
    try {
      gl = c.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false,
        powerPreference: "low-power", failIfMajorPerformanceCaveat: !force });
    } catch (e) { gl = null; }
    if (!gl) { c.parentNode.removeChild(c); return null; }
    var hp = gl.getShaderPrecisionFormat ? gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT) : null;
    var prec = hp && hp.precision > 0 ? "highp" : "mediump";
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
      return s;
    }
    var pr = gl.createProgram();
    try {
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}"));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, "precision " + prec + " float;\n" + FS));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) || "link");
    } catch (e) { warn(e); c.parentNode.removeChild(c); return null; }
    gl.useProgram(pr);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var U = {};
    ["uRes", "uScale", "uM", "uMass", "uTime", "uScroll", "uRE", "uRip"].forEach(function (n) {
      U[n] = gl.getUniformLocation(pr, n);
    });
    c.addEventListener("webglcontextlost", function (e) { e.preventDefault(); lost = true; }, false);
    var scale = touch ? 0.5 : 0.75, w = 1, h = 1, k = 1, rip = new Float32Array(16);
    function resize() {
      var dpr = Math.min(W.devicePixelRatio || 1, 2);
      w = Math.max(1, Math.round(W.innerWidth * dpr * scale));
      h = Math.max(1, Math.round(W.innerHeight * dpr * scale));
      c.width = w; c.height = h;
      gl.viewport(0, 0, w, h);
      k = w / Math.max(1, W.innerWidth);
    }
    resize();
    return {
      el: c,
      lost: function () { return lost; },
      resize: resize,
      setScale: function (s) { scale = s; resize(); },
      draw: function (S) {
        if (lost) return;
        gl.uniform2f(U.uRes, w, h);
        gl.uniform1f(U.uScale, k);
        gl.uniform2f(U.uM, S.mx * k, h - S.my * k);
        gl.uniform1f(U.uMass, S.mass);
        gl.uniform1f(U.uTime, S.t);
        gl.uniform1f(U.uScroll, S.scroll);
        gl.uniform1f(U.uRE, S.re * k);
        for (var i = 0; i < 4; i++) {
          var wv = S.waves[S.waves.length - 1 - i];
          if (wv) {
            rip[i * 4] = wv.x * k; rip[i * 4 + 1] = h - wv.y * k; rip[i * 4 + 2] = wv.age; rip[i * 4 + 3] = 1;
          } else rip[i * 4 + 3] = 0;
        }
        gl.uniform4fv(U.uRip, rip);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  }

  /* --------------------- 2. the swarm of agents (2D) ---------------------- */
  var waves = [], wid = 0, spin = 1, pulse = 0;

  function makeSwarm() {
    var c = canvas("fx-swarm"), ctx = c.getContext("2d");
    if (!ctx) { c.parentNode.removeChild(c); return null; }
    var CAP = touch ? 560 : 1700;
    var x = new Float32Array(CAP), y = new Float32Array(CAP), vx = new Float32Array(CAP), vy = new Float32Array(CAP);
    var z = new Float32Array(CAP), zt = new Float32Array(CAP), hx = new Float32Array(CAP), hy = new Float32Array(CAP);
    var fl = new Float32Array(CAP), dl = new Float32Array(CAP);
    var col = new Uint8Array(CAP), fm = new Uint8Array(CAP), hm = new Uint8Array(CAP);
    var nb = new Int32Array(CAP * 4), nbn = new Uint8Array(CAP), nxt = new Int32Array(CAP);
    var segs = new Float32Array(CAP * 2 * 5), nseg = 0;
    var near = new Int32Array(256), nearN = 0;
    var N = 0, limit = CAP, Wd = 0, Ht = 0, dpr = 1, cell = 74, gw = 1, gh = 1, head = new Int32Array(1);
    var formOn = false, formT0 = -1, formCx = 0, formCy = 0;
    var PK = touch ? 90 : 260;
    var pa = new Int32Array(PK), pb = new Int32Array(PK), pt = new Float32Array(PK), ph = new Uint8Array(PK), np = 0;
    var spawnAcc = 0, stats = { links: 0, follow: 0, arrivals: 0 };
    var OFX = [0, 1, -1, 0, 1], OFY = [0, 0, 1, 1, 1];
    var ALPHA = [0.03, 0.07, 0.11, 0.16, 0.23, 0.32];

    function sprite(rgb) {
      var s = D.createElement("canvas"); s.width = s.height = 32;
      var o = s.getContext("2d"), g = o.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.16, "rgba(" + rgb + ",0.95)");
      g.addColorStop(0.42, "rgba(" + rgb + ",0.26)");
      g.addColorStop(1, "rgba(" + rgb + ",0)");
      o.fillStyle = g; o.fillRect(0, 0, 32, 32);
      return s;
    }
    var SPR = [sprite("255,255,255"), sprite("201,246,255"), sprite("94,231,255"), sprite("167,139,250")];

    function seed(i) {
      x[i] = rnd() * Wd; y[i] = rnd() * Ht; vx[i] = vy[i] = 0;
      z[i] = zt[i] = 0.22 + 0.78 * Math.pow(rnd(), 1.35);
      var q = rnd();
      col[i] = q < 0.07 ? 1 : q < 0.3 ? 3 : 2;
      fl[i] = 0; fm[i] = 0; hm[i] = 0; nbn[i] = 0;
    }
    function resize() {
      var ow = Wd, oh = Ht;
      dpr = Math.min(W.devicePixelRatio || 1, 2);
      Wd = W.innerWidth; Ht = W.innerHeight;
      c.width = Math.round(Wd * dpr); c.height = Math.round(Ht * dpr);
      if (ow && oh && (ow !== Wd || oh !== Ht)) {
        for (var i = 0; i < N; i++) { x[i] *= Wd / ow; y[i] *= Ht / oh; hx[i] *= Wd / ow; hy[i] *= Ht / oh; }
      }
      var want = Math.round(Math.max(touch ? 260 : 520, Math.min(CAP, Wd * Ht / 700)));
      want = Math.min(want, limit);
      for (var j = N; j < want; j++) seed(j);
      N = want;
      gw = Math.ceil(Wd / cell) + 2; gh = Math.ceil(Ht / cell) + 2;
      head = new Int32Array(gw * gh);
    }
    resize();

    function formation(pts, r) {
      var count = pts.length / 2, M = Math.min(count, Math.floor(N * 0.66)), i;
      var idx = new Int32Array(count);
      for (i = 0; i < count; i++) idx[i] = i;
      for (i = 0; i < M; i++) {
        var j = i + ((rnd() * (count - i)) | 0), t = idx[i]; idx[i] = idx[j]; idx[j] = t;
      }
      formCx = r.left + r.width / 2; formCy = r.top + r.height / 2;
      var R0 = Math.sqrt(Wd * Wd + Ht * Ht) * 0.6;
      for (i = 0; i < M; i++) {
        var k = idx[i];
        hx[i] = pts[k * 2]; hy[i] = pts[k * 2 + 1];
        var f = (hx[i] - r.left) / r.width;
        col[i] = f < 0.3 ? 0 : f < 0.55 ? 1 : f < 0.85 ? 2 : 3;
        z[i] = 0.85 + 0.15 * rnd(); fm[i] = 1;
        dl[i] = 0.05 + f * 0.55 + rnd() * 0.1;
        var a = rnd() * 6.2832, rr = R0 * (0.75 + 0.5 * rnd());
        x[i] = formCx + Math.cos(a) * rr; y[i] = formCy + Math.sin(a) * rr * 0.75; vx[i] = vy[i] = 0;
      }
      formOn = true; formT0 = -1;
      return M;
    }
    function release() {
      for (var i = 0; i < N; i++) {
        if (!fm[i]) continue;
        fm[i] = 0;
        var a = rnd() * 6.2832, s = 40 + 160 * rnd();
        vx[i] = Math.cos(a) * s + (x[i] - formCx) * 0.35;
        vy[i] = Math.sin(a) * s - 25;
        fl[i] = 0.6;
      }
      formOn = false;
    }
    function packet(i) {
      if (np >= PK || nbn[i] === 0) return;
      pa[np] = i; pb[np] = nb[i * 4 + ((rnd() * nbn[i]) | 0)]; pt[np] = 0; ph[np] = 0; np++;
    }
    function pickFront() {
      for (var tries = 0; tries < 8; tries++) {
        var i = (rnd() * N) | 0;
        if (z[i] > 0.55 && nbn[i] > 0) return i;
      }
      return -1;
    }
    function newWave(w) {
      var bit = 1 << (w.id % 8);
      for (var i = 0; i < N; i++) hm[i] &= ~bit;
    }

    function step(dt, T, sd) {
      if (formOn && formT0 < 0) formT0 = T;
      var act = P.on, mx = P.rx, my = P.ry, R = touch ? 240 : 320, R2 = R * R;
      var mvx = P.vx, mvy = P.vy, follow = 0, i, w;
      var damp = Math.exp(-1.2 * dt), fdec = Math.exp(-2.6 * dt), zr = Math.min(1, dt * 0.5);
      nearN = 0;
      for (i = 0; i < N; i++) {
        var X = x[i], Y = y[i], VX = vx[i], VY = vy[i];
        if (fm[i]) {                                   // flying in to build the name
          hy[i] -= sd; Y -= sd;
          if (T - formT0 > dl[i]) {
            VX += ((hx[i] - X) * 34 - VX * 8.8) * dt;
            VY += ((hy[i] - Y) * 34 - VY * 8.8) * dt;
            X += VX * dt; Y += VY * dt;
          }
          x[i] = X; y[i] = Y; vx[i] = VX; vy[i] = VY; fl[i] *= fdec;
          continue;
        }
        if (z[i] !== zt[i]) z[i] += (zt[i] - z[i]) * zr;
        var Z = z[i];
        // drift along a slowly changing flow field
        var a = Math.sin(X * 0.0021 + T * 0.07) * 1.7 + Math.cos(Y * 0.0026 - T * 0.05) * 1.7 + Math.sin((X - Y) * 0.0013 + T * 0.04) * 1.1;
        var sp = 16 + 22 * Z, fx = Math.cos(a) * sp, fy = Math.sin(a) * sp;
        VX = fx + (VX - fx) * damp; VY = fy + (VY - fy) * damp;
        // follow the director: orbit a ring around the pointer and move with it
        if (act) {
          var dx = mx - X, dy = my - Y, d2 = dx * dx + dy * dy;
          if (d2 < R2) {
            var d = Math.sqrt(d2) + 0.01, f = (1 - d / R) * (0.45 + 0.55 * Z);
            var ux = dx / d, uy = dy / d, r0 = 70 + 110 * (1 - Z);
            var rad = (d - r0) * 2.4, orb = (170 + 150 * Z) * spin;
            var g = Math.min(1, f * 9 * dt);
            VX += (ux * rad - uy * orb + mvx * 0.55 - VX) * g;
            VY += (uy * rad + ux * orb + mvy * 0.55 - VY) * g;
            if (d < r0 * 1.8) follow++;
            if (Z > 0.55 && d < 220 && nearN < 256) near[nearN++] = i;
          }
        }
        // directives: a shock wave pushes agents outward and lights them up
        for (w = 0; w < waves.length; w++) {
          var wv = waves[w], bit = 1 << (wv.id % 8);
          if (hm[i] & bit) continue;
          var ex = X - wv.x, ey = Y - wv.y, e2 = ex * ex + ey * ey, front = wv.age * 900;
          if (e2 < front * front) {
            var ed = Math.sqrt(e2) + 0.01, imp = 620 * Math.exp(-ed / 520) * (0.4 + 0.6 * Z);
            VX += ex / ed * imp; VY += ey / ed * imp;
            hm[i] |= bit; fl[i] = 1; wv.n++;
            if (Z > 0.55 && rnd() < 0.06) packet(i);
          }
        }
        var s2 = VX * VX + VY * VY;
        if (s2 > 1e6) { var sc = 1000 / Math.sqrt(s2); VX *= sc; VY *= sc; }
        X += VX * dt; Y += VY * dt - sd * (0.15 + 0.6 * Z);   // deeper agents scroll slower
        if (X < -30) X += Wd + 60; else if (X > Wd + 30) X -= Wd + 60;
        if (Y < -30) Y += Ht + 60; else if (Y > Ht + 30) Y -= Ht + 60;
        x[i] = X; y[i] = Y; vx[i] = VX; vy[i] = VY; fl[i] *= fdec;
      }
      stats.follow = follow;

      // links between nearby front agents (spatial hash, each pair once)
      head.fill(-1);
      for (i = 0; i < N; i++) {
        nbn[i] = 0;
        if (z[i] < 0.55 || fm[i]) continue;
        var gx = ((x[i] + 30) / cell) | 0, gy = ((y[i] + 30) / cell) | 0;
        if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
        var hc = gy * gw + gx;
        nxt[i] = head[hc]; head[hc] = i;
      }
      var L = touch ? 64 : 74, L2 = L * L, links = 0;
      nseg = 0;
      for (var cy = 0; cy < gh; cy++) {
        for (var cx = 0; cx < gw; cx++) {
          for (var a1 = head[cy * gw + cx]; a1 !== -1; a1 = nxt[a1]) {
            for (var nc = 0; nc < 5; nc++) {
              var ox = cx + OFX[nc], oy = cy + OFY[nc];
              if (ox < 0 || ox >= gw || oy >= gh) continue;
              for (var b1 = nc === 0 ? nxt[a1] : head[oy * gw + ox]; b1 !== -1; b1 = nxt[b1]) {
                if (nbn[a1] >= 4) break;
                if (nbn[b1] >= 4) continue;
                var lx = x[b1] - x[a1], ly = y[b1] - y[a1], l2 = lx * lx + ly * ly;
                if (l2 > L2) continue;
                var fmz = 0;
                if (act) {
                  var mdx = x[a1] + lx * 0.5 - mx, mdy = y[a1] + ly * 0.5 - my;
                  fmz = 1 - Math.sqrt(mdx * mdx + mdy * mdy) / R;
                  if (fmz < 0) fmz = 0;
                }
                var al = (1 - Math.sqrt(l2) / L) * (0.1 + 0.36 * fmz);
                var lv = (al / 0.075) | 0;
                if (lv > 5) lv = 5;
                var o5 = nseg * 5;
                segs[o5] = x[a1]; segs[o5 + 1] = y[a1]; segs[o5 + 2] = x[b1]; segs[o5 + 3] = y[b1];
                segs[o5 + 4] = (fmz > 0.3 ? 6 : 0) + lv;
                nseg++;
                nb[a1 * 4 + nbn[a1]++] = b1; nb[b1 * 4 + nbn[b1]++] = a1; links++;
              }
            }
          }
        }
      }
      stats.links = links;

      // messages hop from agent to agent along the links
      spawnAcc += dt * (touch ? 5 : 9) + dt * Math.min(36, nearN * 0.45);
      while (spawnAcc >= 1) {
        spawnAcc -= 1;
        var src = nearN && rnd() < 0.6 ? near[(rnd() * nearN) | 0] : pickFront();
        if (src >= 0) packet(src);
      }
      for (var q = 0; q < np; q++) {
        pt[q] += dt * 2.6;
        if (pt[q] < 1) continue;
        var to = pb[q];
        if (fl[to] < 0.85) fl[to] = 0.85;
        stats.arrivals++;
        if (ph[q] < 5 && rnd() < 0.6 && nbn[to] > 0) {
          var nx2 = nb[to * 4 + ((rnd() * nbn[to]) | 0)];
          if (nx2 === pa[q] && nbn[to] > 1) nx2 = nb[to * 4 + ((rnd() * nbn[to]) | 0)];
          pa[q] = to; pb[q] = nx2; pt[q] = 0; ph[q]++;
        } else {
          np--; pa[q] = pa[np]; pb[q] = pb[np]; pt[q] = pt[np]; ph[q] = ph[np]; q--;
        }
      }
    }

    function draw() {
      var i, q;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, Wd, Ht);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineWidth = 1;
      for (var code = 0; code < 12; code++) {
        var started = false;
        for (var s = 0; s < nseg; s++) {
          var o5 = s * 5;
          if (segs[o5 + 4] !== code) continue;
          if (!started) { ctx.beginPath(); started = true; }
          ctx.moveTo(segs[o5], segs[o5 + 1]); ctx.lineTo(segs[o5 + 2], segs[o5 + 3]);
        }
        if (!started) continue;
        ctx.globalAlpha = ALPHA[code % 6] * (code >= 6 ? 1.6 : 1);
        ctx.strokeStyle = code >= 6 ? "rgb(185,165,255)" : "rgb(94,231,255)";
        ctx.stroke();
      }
      // light streaks behind fast agents
      ctx.beginPath();
      var streak = false;
      for (i = 0; i < N; i++) {
        var s2 = vx[i] * vx[i] + vy[i] * vy[i];
        if (s2 < 360000) continue;
        ctx.moveTo(x[i] - vx[i] * 0.035, y[i] - vy[i] * 0.035); ctx.lineTo(x[i], y[i]);
        streak = true;
      }
      if (streak) { ctx.globalAlpha = 0.45; ctx.strokeStyle = "rgb(150,235,255)"; ctx.lineWidth = 1.2; ctx.stroke(); }
      // the agents
      for (i = 0; i < N; i++) {
        var Z = z[i], F = fl[i], sz = (3.5 + 11 * Z) * (1 + F * 0.9);
        var al = fm[i] ? 0.95 : 0.16 + 0.6 * Z * Z + F * 0.45;
        ctx.globalAlpha = al > 1 ? 1 : al;
        ctx.drawImage(SPR[F > 0.55 ? 0 : col[i]], x[i] - sz * 0.5, y[i] - sz * 0.5, sz, sz);
      }
      // messages in flight
      ctx.beginPath();
      var any = false;
      for (q = 0; q < np; q++) {
        var A = pa[q], B = pb[q], t1 = pt[q], t0 = t1 > 0.45 ? t1 - 0.45 : 0;
        var bx = x[B] - x[A], by = y[B] - y[A];
        if (bx > 200 || bx < -200 || by > 200 || by < -200) continue;
        ctx.moveTo(x[A] + bx * t0, y[A] + by * t0); ctx.lineTo(x[A] + bx * t1, y[A] + by * t1);
        any = true;
      }
      if (any) { ctx.globalAlpha = 0.8; ctx.lineWidth = 1.2; ctx.strokeStyle = "rgb(205,245,255)"; ctx.stroke(); }
      ctx.globalAlpha = 1;
      for (q = 0; q < np; q++) {
        var A2 = pa[q], B2 = pb[q], tt = pt[q];
        var hx2 = x[A2] + (x[B2] - x[A2]) * tt, hy2 = y[A2] + (y[B2] - y[A2]) * tt;
        ctx.drawImage(SPR[0], hx2 - 3, hy2 - 3, 6, 6);
      }
      ctx.globalCompositeOperation = "source-over";
    }

    return {
      el: c, stats: stats, step: step, draw: draw, resize: resize,
      formation: formation, release: release, newWave: newWave,
      count: function () { return N; },
      thin: function (q) { limit = Math.max(200, Math.floor(N * q)); N = Math.min(N, limit); }
    };
  }

  /* ------------------------- the name, as points --------------------------- */
  function sampleName(h1, r) {
    var cs = W.getComputedStyle(h1), fsz = parseFloat(cs.fontSize) || 48, pad = 4;
    var cw = Math.ceil(r.width) + pad * 2, ch = Math.ceil(r.height) + pad * 2;
    var oc = D.createElement("canvas"); oc.width = cw; oc.height = ch;
    var o = oc.getContext("2d");
    o.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
    o.fillStyle = "#fff"; o.textBaseline = "alphabetic";
    var tn = null, n = h1.firstChild;
    while (n && !tn) { if (n.nodeType === 3 && n.nodeValue.replace(/\s/g, "")) tn = n; n = n.nextSibling; }
    if (!tn) return [];
    var txt = tn.nodeValue, rg = D.createRange(), m = o.measureText("Hg"), asc = m.fontBoundingBoxAscent;
    for (var i = 0; i < txt.length; i++) {
      var chr = txt.charAt(i);
      if (!chr.replace(/\s/g, "")) continue;
      rg.setStart(tn, i); rg.setEnd(tn, i + 1);
      var b = rg.getBoundingClientRect();
      if (!b.width) continue;
      var base = asc ? b.top + asc : b.top + b.height * 0.78;
      o.fillText(chr, b.left - r.left + pad, base - r.top + pad);
    }
    var data = o.getImageData(0, 0, cw, ch).data, st = Math.max(2, Math.round(fsz / 18)), pts = [];
    for (var yy = 0; yy < ch; yy += st) {
      for (var xx = 0; xx < cw; xx += st) {
        if (data[(yy * cw + xx) * 4 + 3] > 140) {
          pts.push(r.left - pad + xx + (rnd() - 0.5) * st * 0.6, r.top - pad + yy + (rnd() - 0.5) * st * 0.6);
        }
      }
    }
    return pts;
  }

  /* ------------------------------ 3. start -------------------------------- */
  var swarm = null, lens = null;
  try { swarm = makeSwarm(); if (swarm) lens = makeLens(); } catch (e) { warn(e); }
  if (!swarm) { nameIn(); return; }
  if (lens) root.classList.add("fx-lens");

  var hint = null, hud = null, ret = null, tele = null, hv = {};
  var heroLinks = D.querySelector(".hero .links");
  if (heroLinks) {
    hint = D.createElement("p");
    hint.className = "fx-hint"; hint.setAttribute("aria-hidden", "true");
    heroLinks.parentNode.insertBefore(hint, heroLinks.nextSibling);
  }
  var HINT = touch ? "touch and drag: the agents follow you · tap to send a directive"
                   : "move your cursor: the agents follow you · click to send a directive";
  if (hint) hint.innerHTML = "<span>›</span> " + HINT;
  if (!touch) {
    hud = el("div", "fx-hud",
      '<div class="t">AGENT FIELD <span class="live">● live</span></div>' +
      "<div>agents<b data-k=n>0</b></div><div>following you<b data-k=f>0</b></div>" +
      "<div>links<b data-k=l>0</b></div><div>messages / s<b data-k=m>0</b></div>" +
      "<div>director<b data-k=d>—</b></div>");
    ["n", "f", "l", "m", "d"].forEach(function (k) { hv[k] = hud.querySelector('[data-k="' + k + '"]'); });
    ret = el("div", "fx-reticle", "<i></i>");
    var nav = D.querySelector("nav.top");
    if (nav) { tele = D.createElement("span"); tele.className = "fx-tele"; tele.setAttribute("aria-hidden", "true"); nav.appendChild(tele); }
  }

  function directive(cx, cy) {
    var w = { x: cx, y: cy, age: 0, id: ++wid, n: 0, label: null };
    swarm.newWave(w);
    waves.push(w);
    if (waves.length > 4) { var old = waves.shift(); if (old.label && old.label.parentNode) old.label.parentNode.removeChild(old.label); }
    spin = -spin; pulse = 1;
    w.label = el("div", "fx-directive");
    w.label.style.left = cx + "px"; w.label.style.top = cy + "px";
    w.label.textContent = "DIRECTIVE ▸ 0 AGENTS";
  }
  D.addEventListener(touch ? "click" : "pointerdown", function (e) {
    if (e.button) return;
    directive(e.clientX, e.clientY);
  });

  // the intro: agents stream in and spell the name, then the real text appears
  var T = 0, nameAt = -1, relAt = -1, started = false;
  function startIntro() {
    if (started) return;
    started = true;
    try {
      var h1 = D.querySelector(".hero h1"), r = h1 && h1.getBoundingClientRect();
      if (!r || now() > 3300 || r.bottom < 0 || r.top > W.innerHeight || r.width < 10) { nameIn(); return; }
      var pts = sampleName(h1, r);
      if (pts.length < 80) { nameIn(); return; }
      swarm.formation(pts, r);
      nameAt = T + 1.45; relAt = T + 1.9;
    } catch (e) { warn(e); nameIn(); }
  }
  if (D.fonts && D.fonts.ready) {
    D.fonts.ready.then(startIntro, startIntro);
    W.setTimeout(startIntro, 1300);
  } else startIntro();

  var resizeTimer = 0;
  W.addEventListener("resize", function () {
    W.clearTimeout(resizeTimer);
    resizeTimer = W.setTimeout(function () { swarm.resize(); if (lens) lens.resize(); }, 120);
  });

  var running = true, last = 0, scrollPrev = W.scrollY || 0, ema = 16.7, slow = 0, level = 0;
  var mass = 0, re = 58, uiAcc = 0, arrivalsPrev = 0, rate = 0;
  function adapt(dt) {
    if (force || T < 2.5) return;
    if (ema > 26) slow += dt; else slow = Math.max(0, slow - dt * 0.5);
    if (slow < 2 || level >= 3) return;
    level++; slow = 0;
    if (level === 1 && lens) lens.setScale(0.5);
    else if (level === 2 && lens) { lens.el.parentNode.removeChild(lens.el); lens = null; root.classList.remove("fx-lens"); }
    else swarm.thin(0.6);
  }
  function frame(ts) {
    if (!running) return;
    var dt = last ? Math.min(0.05, Math.max(0.001, (ts - last) / 1000)) : 1 / 60;
    if (last) ema = ema * 0.94 + (ts - last) * 0.06;
    last = ts; T += dt;
    adapt(dt);
    var sy = W.scrollY || W.pageYOffset || 0, sd = sy - scrollPrev;
    scrollPrev = sy;
    if (sd > 400 || sd < -400) sd = 0;
    var kf = 1 - Math.exp(-dt * 28), ks = 1 - Math.exp(-dt * 7);
    P.rx += (P.x - P.rx) * kf; P.ry += (P.y - P.ry) * kf;
    P.sx += (P.x - P.sx) * ks; P.sy += (P.y - P.sy) * ks;
    var vd = Math.exp(-dt * 6); P.vx *= vd; P.vy *= vd;
    if (nameAt > 0 && T >= nameAt) { nameIn(); nameAt = -1; }
    if (relAt > 0 && T >= relAt) { swarm.release(); relAt = -1; }
    for (var w = waves.length - 1; w >= 0; w--) {
      var wv = waves[w];
      wv.age += dt;
      if (wv.label) wv.label.textContent = "DIRECTIVE ▸ " + fmt(wv.n) + " AGENTS";
      if (wv.age > 1.9) { if (wv.label && wv.label.parentNode) wv.label.parentNode.removeChild(wv.label); waves.splice(w, 1); }
    }
    swarm.step(dt, T, sd);
    swarm.draw();
    if (lens) {
      if (lens.lost()) { if (lens.el.parentNode) lens.el.parentNode.removeChild(lens.el); lens = null; root.classList.remove("fx-lens"); }
      else {
        mass += ((P.on ? (P.over ? 0.55 : 1) : 0) - mass) * (1 - Math.exp(-dt * 3));
        var speed = Math.sqrt(P.vx * P.vx + P.vy * P.vy);
        re += (58 + Math.min(34, speed * 0.02) + pulse * 26 - re) * (1 - Math.exp(-dt * 5));
        lens.draw({ t: T, mx: P.sx, my: P.sy, mass: mass, re: re, scroll: sy, waves: waves });
      }
    }
    pulse *= Math.exp(-dt * 3);
    if (ret) {
      ret.style.transform = "translate3d(" + P.rx.toFixed(1) + "px," + P.ry.toFixed(1) + "px,0)";
      ret.className = "fx-reticle" + (P.on ? " on" : "") + (P.hot ? " hot" : "");
    }
    uiAcc += dt;
    if (uiAcc >= 0.25) {
      var st = swarm.stats;
      rate = rate * 0.5 + ((st.arrivals - arrivalsPrev) / uiAcc) * 0.5;
      arrivalsPrev = st.arrivals; uiAcc = 0;
      if (hud) {
        hv.n.textContent = fmt(swarm.count());
        hv.f.textContent = P.on ? fmt(st.follow) : "0";
        hv.l.textContent = fmt(st.links);
        hv.m.textContent = fmt(Math.round(rate));
        hv.d.textContent = P.on ? ("0000" + Math.round(P.x)).slice(-4) + " · " + ("0000" + Math.round(P.y)).slice(-4) : "—";
      }
      if (tele) tele.innerHTML = "<i></i>" + fmt(swarm.count()) + " agents \u00B7 " + fmt(Math.round(rate)) + " msg/s" +
        (P.on && st.follow > 3 ? " \u00B7 " + fmt(st.follow) + " following" : "");
      if (hint) {
        hint.innerHTML = "<span>›</span> " + (P.on && st.follow > 3
          ? "<b>" + fmt(st.follow) + "</b> agents are following you · " + (touch ? "tap" : "click") + " to send a directive"
          : HINT);
      }
    }
    W.requestAnimationFrame(frame);
  }
  D.addEventListener("visibilitychange", function () {
    running = !D.hidden;
    if (running) { last = 0; W.requestAnimationFrame(frame); }
  });
  W.requestAnimationFrame(frame);
})();
