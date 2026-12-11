/* fx.js: the "Agent Field" (visual effects only, no libraries).
 * All text is in the static HTML, so the page reads the same with JavaScript
 * off, to search engines and to AI assistants.
 *  1. Lens (WebGL): a gravitational lens follows the pointer and bends a star
 *     field, a nebula and a faint grid; a click sends a shock wave.
 *  2. Swarm (2D canvas): AI "agents" stream in and spell the name, then work as
 *     a team: the pointer is the director, a ring of lead agents follows it,
 *     every worker reports to its nearest lead, and messages run director ->
 *     lead -> workers. A click gives an order: nearby agents spell the task.
 *  3. Interface: 3D tilt, magnetic buttons, decoding headings, a reticle and
 *     a live telemetry panel.
 * Motion is off under prefers-reduced-motion and with Data Saver on; quality adapts to the device
 * (phones: fewer agents, fewer pixels, about 30 frames a second).
 * ?fxforce (for testing) keeps full quality, even on software rendering. */
(function () {
  "use strict";
  var W = window, D = document, root = D.documentElement;
  function mq(q) { return !!(W.matchMedia && W.matchMedia(q).matches); }
  var reduce = mq("(prefers-reduced-motion: reduce)");
  // Data Saver / "reduce data" on: the plain page, as with reduced motion (the field is decoration only)
  var save = !!((W.navigator.connection && W.navigator.connection.saveData) || mq("(prefers-reduced-data: reduce)"));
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
  function revealAll() { for (var k = 0; k < items.length; k++) items[k].classList.add("in"); }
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
  } else revealAll();
  W.addEventListener("beforeprint", revealAll);

  /* the agent team: pulses run only while the diagram is on screen; when it scrolls
     into view the Agent Field's particles gather around its nodes (set up below) */
  var team = D.querySelector(".team"), gather = null, gatherAt = -1e9;
  function whenStill(fn) {                      // calls fn once the diagram has not moved for 3 frames (max ~2 s)
    var last = null, same = 0, n = 0;
    (function chk() {
      var y = team.getBoundingClientRect().top;
      same = last !== null && Math.abs(y - last) < 0.5 ? same + 1 : 0;
      last = y;
      if (same >= 3) { fn(); return; }
      if (++n < 120) W.requestAnimationFrame(chk);
    })();
  }
  /* print every role sentence: the cards share name="team" (one open at a time), so lift it while printing */
  var cards = team ? team.querySelectorAll("details") : [], wasOpen = [];
  W.addEventListener("beforeprint", function () {
    for (var c = 0; c < cards.length; c++) { wasOpen[c] = cards[c].open; cards[c].removeAttribute("name"); cards[c].open = true; }
  });
  W.addEventListener("afterprint", function () {
    for (var c = 0; c < cards.length; c++) { cards[c].open = !!wasOpen[c]; cards[c].setAttribute("name", "team"); }
  });
  if (team && "IntersectionObserver" in W) {
    new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        team.classList.toggle("live", e.isIntersecting);
        if (e.isIntersecting && e.intersectionRatio >= 0.5 && gather && !D.hidden && now() - gatherAt > 15000) {
          gatherAt = now();
          whenStill(function () {               // gather only once scrolling has stopped, so the ring lands on the cards
            var r = team.getBoundingClientRect();
            if (D.hidden || r.bottom < 0 || r.top > W.innerHeight) return;
            try { gather(); } catch (er) { warn(er); }
          });
        }
      });
    }, { threshold: [0, 0.5] }).observe(team);
  } else if (team) team.classList.add("live");
  if (reduce || save) { nameIn(); return; }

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
  // magnetic buttons: only the nearest one, with a smooth fall-off, so neighbours never slide into each other
  function magnet(cx, cy) {
    var best = null, bd = 1e9, bdx = 0, bdy = 0, i;
    for (i = 0; i < btns.length; i++) {
      var b = btns[i], par = b.parentNode, pr = par.getBoundingClientRect();
      if (pr.bottom < -50 || pr.top > W.innerHeight + 50) continue;
      var bx = pr.left + (b.offsetLeft - par.offsetLeft) + b.offsetWidth / 2;
      var by = pr.top + (b.offsetTop - par.offsetTop) + b.offsetHeight / 2;
      var dx = cx - bx, dy = cy - by, d = Math.sqrt(dx * dx + dy * dy);
      if (d < bd) { bd = d; best = b; bdx = dx; bdy = dy; }
    }
    for (i = 0; i < btns.length; i++) {
      var bb = btns[i], k = bb === best && bd < 80 ? 0.32 * (1 - bd / 80) : 0;
      var nx = Math.round(Math.max(-8, Math.min(8, bdx * k)) * 10) / 10, ny = Math.round(Math.max(-6, Math.min(6, bdy * k)) * 10) / 10;
      if (bb !== best) nx = ny = 0;
      if (nx !== (bb._mx || 0) || ny !== (bb._my || 0)) {
        bb._mx = nx; bb._my = ny;
        bb.style.translate = (nx || ny) ? nx + "px " + ny + "px" : "";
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
    // small-number hash (no overflow under mediump)
    "float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}",
    "float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);",
    " return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y);}",
    "float fbm(vec2 p){float v=0.0,a=0.5;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(17.1,9.2);a*=0.5;}return v;}",
    "float g2(float x){return exp(-x*x);}",
    // source-plane position seen at screen pixel p: point-mass lens plus click shock waves
    "vec2 warp(vec2 p,float k){vec2 d=p-uM;float r2=dot(d,d)+900.0*uScale*uScale;",
    " vec2 s=p-d*(uRE*uRE*k*uMass)/r2;",
    " for(int i=0;i<4;i++){vec4 R=uRip[i];if(R.w>0.5){vec2 e=p-R.xy;float r=length(e)+0.001;",
    "  float x=(r-R.z*900.0*uScale)/(60.0*uScale);",
    "  s+=e/r*(28.0*uScale)*sin(x*3.0)*g2(x)*exp(-R.z*1.4);}}",
    " return s;}",
    // a faint grid and two star layers (each with its own scroll parallax)
    "vec3 field(vec2 s,float aa){vec2 q0=s/uScale;vec2 q=q0;q.y-=uScroll*0.35;",
    " vec2 g=abs(fract(q/48.0-0.5)-0.5)*48.0;float line=1.0-smoothstep(0.0,aa,min(g.x,g.y));",
    " vec3 col=vec3(0.23,0.36,0.62)*line*0.10;",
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
    " vec3 col=vec3(0.020,0.027,0.051)+vec3(0.06,0.42,0.62)*pow(n2,3.2)*0.7+vec3(0.40,0.25,0.80)*pow(n1,3.6)*0.6;",
    // chromatic aberration: each colour channel is bent by a slightly different mass
    " col.r+=field(warp(p,1.07),aa).r;col.g+=field(s,aa).g;col.b+=field(warp(p,0.93),aa).b;",
    " vec2 d=(p-uM)/uScale;float r=length(d);float RE=uRE/uScale;float ang=atan(d.y,d.x);",
    " float swirl=0.5+0.5*sin(ang*3.0-uTime*2.4+r*0.06);",
    " float ring=g2((r-RE*0.98)/3.2);float halo=g2((r-RE*1.25)/14.0);",
    " col+=(vec3(0.37,0.91,1.0)*ring*(0.35+0.65*swirl)*0.75+vec3(0.62,0.52,1.0)*halo*0.16)*uMass;",
    " col*=1.0-(1.0-smoothstep(RE*0.25,RE*0.62,r))*0.92*uMass;",
    " for(int i=0;i<4;i++){vec4 R=uRip[i];if(R.w>0.5){float rr=length((p-R.xy)/uScale);float fr=R.z*900.0;",
    "  col+=vec3(0.45,0.85,1.0)*g2((rr-fr)/6.0)*exp(-R.z*2.2)*0.8;",
    "  col+=vec3(0.62,0.50,1.0)*g2((rr-fr*0.82)/10.0)*exp(-R.z*2.6)*0.35;}}",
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
      scale: function () { return scale; },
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

  /* --------------------- 2. the team of agents (2D) ----------------------- */
  var waves = [], wid = 0, spin = 1, pulse = 0;
  var DIRECTOR = -1000;                         // packet end codes: agent >= 0, lead k = -(k+1), director

  function makeSwarm() {
    var c = canvas("fx-swarm"), ctx = c.getContext("2d");
    if (!ctx) { c.parentNode.removeChild(c); return null; }
    var CAP = touch ? 560 : 1700, LEADS = touch ? 5 : 8, PER = 96;
    var x = new Float32Array(CAP), y = new Float32Array(CAP), vx = new Float32Array(CAP), vy = new Float32Array(CAP);
    var z = new Float32Array(CAP), zt = new Float32Array(CAP), hx = new Float32Array(CAP), hy = new Float32Array(CAP);
    var fl = new Float32Array(CAP), dl = new Float32Array(CAP);
    var col = new Uint8Array(CAP), fm = new Uint8Array(CAP), hm = new Uint8Array(CAP), ld = new Int16Array(CAP);
    var lx = new Float32Array(LEADS), ly = new Float32Array(LEADS), lvx = new Float32Array(LEADS), lvy = new Float32Array(LEADS);
    var lfl = new Float32Array(LEADS), lw = new Int32Array(LEADS * PER), lwn = new Uint8Array(LEADS), leadRot = 0;
    var segs = new Float32Array(CAP * 5), nseg = 0;
    var N = 0, limit = CAP, Wd = 0, Ht = 0, dpr = 1, assignAcc = 1;
    var formOn = false, formT0 = -1, relT = -1, formCx = 0, formLeft = 0, formW = 1;
    var taskT0 = -1, taskUntil = -1;
    var PK = touch ? 90 : 220;
    var pa = new Int32Array(PK), pb = new Int32Array(PK), pt = new Float32Array(PK), ph = new Uint8Array(PK), np = 0;
    var spawnAcc = 0, stats = { links: 0, follow: 0, arrivals: 0, leads: LEADS };
    var ALPHA = [0.03, 0.07, 0.11, 0.16, 0.23, 0.32];
    var rects = [];                             // text on screen: agents and links there are drawn dim
    var PX = 0, PY = 0;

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
      fl[i] = 0; fm[i] = 0; hm[i] = 0; ld[i] = -1;
    }
    function anchor() { return touch ? [Wd * 0.72, Ht * 0.88] : [Wd * 0.74, Ht * 0.36]; }
    function resize() {
      var ow = Wd, oh = Ht;
      dpr = Math.min(W.devicePixelRatio || 1, touch ? 1.5 : 2);   // phones: soft glows need no more pixels, and each one costs fill
      Wd = W.innerWidth; Ht = W.innerHeight;
      c.width = Math.round(Wd * dpr); c.height = Math.round(Ht * dpr);
      if (ow && oh && (ow !== Wd || oh !== Ht)) {
        for (var i = 0; i < N; i++) { x[i] *= Wd / ow; y[i] *= Ht / oh; hx[i] *= Wd / ow; hy[i] *= Ht / oh; }
      }
      var want = Math.round(Math.max(touch ? 260 : 520, Math.min(CAP, Wd * Ht / (touch ? 900 : 700))));
      want = Math.min(want, limit);
      for (var j = N; j < want; j++) seed(j);
      N = want;
      if (!ow) {
        var a = anchor();
        for (var k = 0; k < LEADS; k++) { lx[k] = a[0] + (rnd() - 0.5) * 200; ly[k] = a[1] + (rnd() - 0.5) * 120; }
      }
    }
    resize();

    function inText(px, py) {
      for (var r = 0; r < rects.length; r++) {
        var q = rects[r];
        if (px > q[0] && px < q[2] && py > q[1] && py < q[3]) return true;
      }
      return false;
    }
    // the name: agents fly in from outside the screen, left letters first
    function formation(pts, r) {
      var count = pts.length / 2, M = Math.min(count, Math.floor(N * 0.66)), i;
      var idx = new Int32Array(count);
      for (i = 0; i < count; i++) idx[i] = i;
      for (i = 0; i < M; i++) {
        var j = i + ((rnd() * (count - i)) | 0), t = idx[i]; idx[i] = idx[j]; idx[j] = t;
      }
      formCx = r.left + r.width / 2; formLeft = r.left; formW = Math.max(1, r.width);
      var cy = r.top + r.height / 2, R0 = Math.sqrt(Wd * Wd + Ht * Ht) * 0.6;
      for (i = 0; i < M; i++) {
        var k = idx[i];
        hx[i] = pts[k * 2]; hy[i] = pts[k * 2 + 1];
        var f = (hx[i] - r.left) / r.width;
        col[i] = f < 0.3 ? 0 : f < 0.55 ? 1 : f < 0.85 ? 2 : 3;
        z[i] = 0.85 + 0.15 * rnd(); fm[i] = 1;
        dl[i] = 0.05 + f * 0.55 + rnd() * 0.1;
        var a = rnd() * 6.2832, rr = R0 * (0.75 + 0.5 * rnd());
        x[i] = formCx + Math.cos(a) * rr; y[i] = cy + Math.sin(a) * rr * 0.75; vx[i] = vy[i] = 0;
      }
      formOn = true; formT0 = -1;
      return M;
    }
    // the hand-off: agents lift off the name left to right, just behind the text's own wipe
    function release(T, now_) {
      relT = T;
      for (var i = 0; i < N; i++) {
        if (fm[i] !== 1) continue;
        if (now_) { free(i, 40 + 120 * rnd()); continue; }
        fm[i] = 3; dl[i] = Math.max(0, Math.min(1, (hx[i] - formLeft) / formW)) * 0.5;
      }
      formOn = false;
    }
    function free(i, s) {
      fm[i] = 0;
      var a = rnd() * 6.2832;
      vx[i] = Math.cos(a) * s * 0.5 - 20; vy[i] = -30 - 40 * rnd() + Math.sin(a) * s * 0.3;
      fl[i] = 0.6;
    }
    // an order: the agents nearest the click spell the task, then go back to work
    function task(pts, mx, my) {
      var count = pts.length / 2;
      if (!count) return 0;
      var cand = [], i;
      for (i = 0; i < N; i++) if (!fm[i]) cand.push(i);
      var d2 = new Float32Array(N);
      for (var q = 0; q < cand.length; q++) { var a = cand[q], ex = x[a] - mx, ey = y[a] - my; d2[a] = ex * ex + ey * ey; }
      cand.sort(function (a1, b1) { return d2[a1] - d2[b1]; });
      var K = Math.min(cand.length, count, touch ? 130 : 260);
      var idx = new Int32Array(count);
      for (i = 0; i < count; i++) idx[i] = i;
      for (i = 0; i < K; i++) {
        var j = i + ((rnd() * (count - i)) | 0), t = idx[i]; idx[i] = idx[j]; idx[j] = t;
      }
      for (i = 0; i < K; i++) {
        var ag = cand[i], pk = idx[i];
        hx[ag] = pts[pk * 2]; hy[ag] = pts[pk * 2 + 1];
        fm[ag] = 2; dl[ag] = Math.sqrt(d2[ag]) / 1600; col[ag] = rnd() < 0.5 ? 0 : 1;
      }
      taskT0 = -2;                              // set on the next step
      return K;
    }
    function packet(a, b) {
      if (np >= PK) return;
      pa[np] = a; pb[np] = b; pt[np] = 0; ph[np] = 0; np++;
    }
    function pos(code) {
      if (code >= 0) { PX = x[code]; PY = y[code]; }
      else if (code === DIRECTOR) { var an = anchor(); PX = P.on ? P.rx : an[0]; PY = P.on ? P.ry : an[1]; }
      else { PX = lx[-code - 1]; PY = ly[-code - 1]; }
    }
    function newWave(w) {
      var bit = 1 << (w.id % 8);
      for (var i = 0; i < N; i++) hm[i] &= ~bit;
    }

    function step(dt, T, sd) {
      if (formOn && formT0 < 0) formT0 = T;
      if (taskT0 === -2) { taskT0 = T; taskUntil = T + 1.7; }
      var act = P.on, mx = P.rx, my = P.ry, R = touch ? 240 : 320, R2 = R * R;
      var mvx = P.vx, mvy = P.vy, follow = 0, i, w, k;
      var damp = Math.exp(-1.2 * dt), fdec = Math.exp(-2.6 * dt), zr = Math.min(1, dt * 0.5);
      // the leads: a slowly turning ring around the director (or a resting point when the pointer is away)
      var an = anchor(), ax = act ? mx : an[0], ay = act ? my : an[1];
      var LR = touch ? 110 : (act && P.over ? 240 : 190);
      leadRot += dt * 0.25 * spin;
      for (k = 0; k < LEADS; k++) {
        var ta = leadRot + 6.2832 * k / LEADS;
        var tx = ax + Math.cos(ta) * LR, ty = ay + Math.sin(ta) * LR * 0.62;
        lvx[k] += ((tx - lx[k]) * 6 - lvx[k] * 4.2) * dt; lvy[k] += ((ty - ly[k]) * 6 - lvy[k] * 4.2) * dt;
        lx[k] += lvx[k] * dt; ly[k] += lvy[k] * dt;
        lfl[k] *= fdec;
      }
      for (i = 0; i < N; i++) {
        var X = x[i], Y = y[i], VX = vx[i], VY = vy[i], F = fm[i];
        if (F) {                                // 1 name, 3 lifting off, 2 a task: held on a point
          hy[i] -= sd; Y -= sd;
          var t0 = F === 2 ? taskT0 : F === 3 ? relT : formT0;
          if (F === 3 && T - relT > dl[i]) { free(i, 60 + 80 * rnd()); }
          else if (F === 2 && T > taskUntil) { free(i, 90 + 120 * rnd()); }
          else if (F === 3 || T - t0 > dl[i]) {
            var kk = F === 2 ? 60 : 34, cc = F === 2 ? 12 : 8.8;
            VX += ((hx[i] - X) * kk - VX * cc) * dt;
            VY += ((hy[i] - Y) * kk - VY * cc) * dt;
            X += VX * dt; Y += VY * dt;
            x[i] = X; y[i] = Y; vx[i] = VX; vy[i] = VY; fl[i] *= fdec;
            continue;
          } else { x[i] = X; y[i] = Y; continue; }
          VX = vx[i]; VY = vy[i];
        }
        if (z[i] !== zt[i]) z[i] += (zt[i] - z[i]) * zr;
        var Z = z[i];
        // drift along a slowly changing flow field
        var a = Math.sin(X * 0.0021 + T * 0.07) * 1.7 + Math.cos(Y * 0.0026 - T * 0.05) * 1.7 + Math.sin((X - Y) * 0.0013 + T * 0.04) * 1.1;
        var sp = 16 + 22 * Z, fx = Math.cos(a) * sp, fy = Math.sin(a) * sp;
        VX = fx + (VX - fx) * damp; VY = fy + (VY - fy) * damp;
        // follow the director: most agents orbit a ring around the pointer and move with it; over text the
        // ring is wider and looser, so the words stay readable
        if (act && (i % 3 !== 0 || Z > 0.8)) {
          var dx = mx - X, dy = my - Y, d2 = dx * dx + dy * dy;
          if (d2 < R2) {
            var d = Math.sqrt(d2) + 0.01, f = (1 - d / R) * (0.45 + 0.55 * Z);
            var ux = dx / d, uy = dy / d, r0 = (P.over ? 130 : 70) + 110 * (1 - Z);
            var rad = (d - r0) * 2.4, orb = (170 + 150 * Z) * spin;
            var g = Math.min(1, f * 9 * dt * (P.over ? 0.45 : 1));
            VX += (ux * rad - uy * orb + mvx * 0.55 - VX) * g;
            VY += (uy * rad + ux * orb + mvy * 0.55 - VY) * g;
            if (d < r0 * 1.8) follow++;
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

      // every front worker reports to its nearest lead (re-assigned twice a second)
      assignAcc += dt;
      if (assignAcc >= 0.5) {
        assignAcc = 0;
        for (k = 0; k < LEADS; k++) lwn[k] = 0;
        for (i = 0; i < N; i++) {
          ld[i] = -1;
          if (z[i] < 0.55 || fm[i]) continue;
          var best = -1, bd = 1e18;
          for (k = 0; k < LEADS; k++) {
            var qx = x[i] - lx[k], qy = y[i] - ly[k], q2 = qx * qx + qy * qy;
            if (q2 < bd) { bd = q2; best = k; }
          }
          ld[i] = best;
          if (lwn[best] < PER) lw[best * PER + lwn[best]++] = i;
        }
      }
      var LINK = touch ? 200 : 280, links = 0;
      nseg = 0;
      for (i = 0; i < N; i++) {
        k = ld[i];
        if (k < 0 || fm[i] || z[i] < 0.55) continue;
        var lx1 = lx[k] - x[i], ly1 = ly[k] - y[i], l2 = lx1 * lx1 + ly1 * ly1;
        if (l2 > LINK * LINK) continue;
        var midx = x[i] + lx1 * 0.5, midy = y[i] + ly1 * 0.5;
        if (inText(midx, midy)) continue;
        var fmz = 0;
        if (act) {
          var mdx = x[i] - mx, mdy = y[i] - my;
          fmz = 1 - Math.sqrt(mdx * mdx + mdy * mdy) / R;
          if (fmz < 0) fmz = 0;
        }
        var al = (1 - Math.sqrt(l2) / LINK) * (0.07 + 0.3 * fmz);
        var lv = (al / 0.06) | 0;
        if (lv > 5) lv = 5;
        var o5 = nseg * 5;
        segs[o5] = x[i]; segs[o5 + 1] = y[i]; segs[o5 + 2] = lx[k]; segs[o5 + 3] = ly[k];
        segs[o5 + 4] = (fmz > 0.3 ? 6 : 0) + lv;
        nseg++; links++;
      }
      stats.links = links;

      // messages: director -> lead along the beam, then lead -> a few of its workers
      spawnAcc += dt * (act ? 5 : 1.6);
      while (spawnAcc >= 1) { spawnAcc -= 1; packet(DIRECTOR, -((rnd() * LEADS) | 0) - 1); }
      for (var p = 0; p < np; p++) {
        var to = pb[p];
        if (to >= N || pa[p] >= N) { np--; pa[p] = pa[np]; pb[p] = pb[np]; pt[p] = pt[np]; ph[p] = ph[np]; p--; continue; }
        pt[p] += dt * (pa[p] === DIRECTOR ? 1.6 : 2.6);
        if (pt[p] < 1) continue;
        if (to >= 0) { if (fl[to] < 0.85) fl[to] = 0.85; stats.arrivals++; }
        else if (to !== DIRECTOR) {
          var lk = -to - 1, nw = lwn[lk];
          lfl[lk] = 1; stats.arrivals++;
          for (var r3 = 0; r3 < 3 && nw > 0; r3++) packet(to, lw[lk * PER + ((rnd() * nw) | 0)]);
        }
        np--; pa[p] = pa[np]; pb[p] = pb[np]; pt[p] = pt[np]; ph[p] = ph[np]; p--;
      }
    }

    function beamPoint(t, x0, y0, x1, y1) {   // a point on the curved beam (quadratic, bent 40 px to one side)
      var mx2 = (x0 + x1) / 2, my2 = (y0 + y1) / 2, nx = y0 - y1, ny = x1 - x0, nl = Math.sqrt(nx * nx + ny * ny) || 1;
      var cx = mx2 + nx / nl * 40, cy = my2 + ny / nl * 40, u = 1 - t;
      PX = u * u * x0 + 2 * u * t * cx + t * t * x1; PY = u * u * y0 + 2 * u * t * cy + t * t * y1;
    }
    function draw() {
      var i, q, k;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, Wd, Ht);
      ctx.globalCompositeOperation = "lighter";
      // beams: director -> each lead
      pos(DIRECTOR);
      var dxp = PX, dyp = PY;
      ctx.lineWidth = 1.1; ctx.strokeStyle = "rgb(180,160,255)"; ctx.globalAlpha = P.on ? 0.42 : 0.14;
      ctx.beginPath();
      for (k = 0; k < LEADS; k++) {
        var mx2 = (dxp + lx[k]) / 2, my2 = (dyp + ly[k]) / 2, nx = dyp - ly[k], ny = lx[k] - dxp, nl = Math.sqrt(nx * nx + ny * ny) || 1;
        ctx.moveTo(dxp, dyp); ctx.quadraticCurveTo(mx2 + nx / nl * 40, my2 + ny / nl * 40, lx[k], ly[k]);
      }
      ctx.stroke();
      // links: worker -> its lead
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
        ctx.globalAlpha = ALPHA[code % 6] * (code >= 6 ? 1.5 : 1);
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
      // the agents (small and bright while they spell a word; dim where text is)
      for (i = 0; i < N; i++) {
        var Z = z[i], F = fl[i], sz, al;
        if (fm[i]) { sz = touch ? 3 + 4 * Z : 4 + 7 * Z; al = 0.95; }
        else {
          sz = (3.5 + 11 * Z) * (1 + F * 0.9);
          al = 0.16 + 0.6 * Z * Z + F * 0.45;
          if (rects.length && inText(x[i], y[i])) al *= 0.35;
        }
        ctx.globalAlpha = al > 1 ? 1 : al;
        ctx.drawImage(SPR[F > 0.55 && !fm[i] ? 0 : col[i]], x[i] - sz * 0.5, y[i] - sz * 0.5, sz, sz);
      }
      // the leads: a larger light in a turning hexagon
      for (k = 0; k < LEADS; k++) {
        var lz = 20 + 10 * lfl[k], dim = rects.length && inText(lx[k], ly[k]) ? 0.35 : 1;
        ctx.globalAlpha = 0.95 * dim;
        ctx.drawImage(SPR[2], lx[k] - lz / 2, ly[k] - lz / 2, lz, lz);
        ctx.globalAlpha = (0.55 + 0.4 * lfl[k]) * dim; ctx.strokeStyle = "rgb(94,231,255)"; ctx.lineWidth = 1;
        ctx.beginPath();
        for (var v = 0; v <= 6; v++) {
          var aa = leadRot * 2 + v * 1.0472, rr = 9 + 3 * lfl[k];
          if (v === 0) ctx.moveTo(lx[k] + Math.cos(aa) * rr, ly[k] + Math.sin(aa) * rr);
          else ctx.lineTo(lx[k] + Math.cos(aa) * rr, ly[k] + Math.sin(aa) * rr);
        }
        ctx.stroke();
      }
      // messages in flight
      ctx.globalAlpha = 0.95;
      for (q = 0; q < np; q++) {
        var A = pa[q], B = pb[q], t1 = pt[q];
        pos(A); var ax0 = PX, ay0 = PY; pos(B); var bx0 = PX, by0 = PY;
        if (A !== DIRECTOR && (Math.abs(bx0 - ax0) > 400 || Math.abs(by0 - ay0) > 400)) continue;
        if (A === DIRECTOR) beamPoint(t1, ax0, ay0, bx0, by0);
        else { PX = ax0 + (bx0 - ax0) * t1; PY = ay0 + (by0 - ay0) * t1; }
        var hz = A === DIRECTOR ? 9 : 6;
        ctx.drawImage(SPR[A === DIRECTOR ? 3 : 0], PX - hz / 2, PY - hz / 2, hz, hz);
      }
      ctx.globalCompositeOperation = "source-over";
    }

    return {
      el: c, stats: stats, step: step, draw: draw, resize: resize,
      formation: formation, release: release, task: task, newWave: newWave,
      setRects: function (r) { rects = r; },
      count: function () { return N; },
      thin: function (q) { limit = Math.max(200, Math.floor(N * q)); N = Math.min(N, limit); }
    };
  }

  /* --------------------- text as points (name and tasks) ------------------- */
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
    return pixels(o, cw, ch, Math.max(2, Math.round(fsz / 18)), r.left - pad, r.top - pad);
  }
  function sampleText(word, px, cx, cy) {
    var oc = D.createElement("canvas"), o = oc.getContext("2d"), font = "700 " + px + "px 'Space Grotesk', system-ui, sans-serif";
    o.font = font;
    var w = Math.ceil(o.measureText(word).width) + 8, h = Math.ceil(px * 1.35);
    oc.width = w; oc.height = h;
    o.font = font; o.fillStyle = "#fff"; o.textBaseline = "alphabetic";
    o.fillText(word, 4, Math.round(px * 1.02));
    var left = Math.max(8, Math.min(W.innerWidth - w - 8, cx - w / 2));
    var top = Math.max(56, cy - h - 34);
    return pixels(o, w, h, Math.max(2, Math.round(px / 14)), left, top);
  }
  function pixels(o, cw, ch, st, ox, oy) {
    var data = o.getImageData(0, 0, cw, ch).data, pts = [];
    for (var yy = 0; yy < ch; yy += st) {
      for (var xx = 0; xx < cw; xx += st) {
        if (data[(yy * cw + xx) * 4 + 3] > 140) pts.push(ox + xx + (rnd() - 0.5) * st * 0.6, oy + yy + (rnd() - 0.5) * st * 0.6);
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
    hint = D.createElement("p");                // its words live in an attribute, shown by CSS: not page text
    hint.className = "fx-hint"; hint.setAttribute("aria-hidden", "true");
    heroLinks.parentNode.insertBefore(hint, heroLinks.nextSibling);
  }
  var HINT = touch ? "touch and drag: you lead the agents · tap to give an order"
                   : "move your cursor: you lead the agents · click to give an order";
  if (hint) hint.setAttribute("data-t", HINT);
  if (!touch) {
    hud = el("div", "fx-hud",
      '<div class="t">AGENT FIELD <span class="live">● live</span></div>' +
      "<div>agents<b data-k=n>0</b></div><div>leads<b data-k=l>0</b></div>" +
      "<div>following you<b data-k=f>0</b></div><div>messages / s<b data-k=m>0</b></div>" +
      "<div>last order<b data-k=o>—</b></div><div>director<b data-k=d>—</b></div>");
    ["n", "f", "l", "m", "o", "d"].forEach(function (k) { hv[k] = hud.querySelector('[data-k="' + k + '"]'); });
    ret = el("div", "fx-reticle", "<i></i>");
    var nav = D.querySelector("nav.top");
    if (nav) { tele = D.createElement("span"); tele.className = "fx-tele"; tele.setAttribute("aria-hidden", "true"); nav.appendChild(tele); }
  }

  // the team diagram scrolled into view: nearby agents form a ring around each node, then go back to work
  gather = function () {
    var cards = D.querySelectorAll(".team .node"), pts = [], cx = 0, cy = 0, n = 0, GAP = 10, STEP = 16;
    for (var i = 0; i < cards.length; i++) {
      var r = cards[i].getBoundingClientRect();
      if (r.bottom < 0 || r.top > W.innerHeight || !r.width) continue;
      var L = r.left - GAP, T0 = r.top - GAP, Wc = r.width + GAP * 2, Hc = r.height + GAP * 2;
      cx += L + Wc / 2; cy += T0 + Hc / 2; n++;
      for (var u = 0; u < Wc; u += STEP) { pts.push(L + u, T0, L + Wc - u, T0 + Hc); }
      for (var v = 0; v < Hc; v += STEP) { pts.push(L, T0 + Hc - v, L + Wc, T0 + v); }
    }
    if (n) swarm.task(pts, cx / n, cy / n);
  };

  var VERBS = ["TRAIN", "REVIEW", "SHIP", "EVAL", "DEPLOY", "SCALE", "TEST", "BUILD"], vi = 0, lastOrder = "—";
  function directive(cx, cy) {
    var w = { x: cx, y: cy, age: 0, id: ++wid, n: 0, label: null };
    var word = null, k = 0;
    if (!P.hot && !P.over) {                    // on a link, a button or text, a click only sends the wave
      word = VERBS[vi++ % VERBS.length];
      try { k = swarm.task(sampleText(word, touch ? 30 : 46, cx, cy), cx, cy); } catch (e) { warn(e); k = 0; }
      if (k) lastOrder = word;
    }
    swarm.newWave(w);
    waves.push(w);
    if (waves.length > 4) { var old = waves.shift(); if (old.label && old.label.parentNode) old.label.parentNode.removeChild(old.label); }
    spin = -spin; pulse = 1;
    w.label = el("div", "fx-directive");
    w.label.style.left = cx + "px"; w.label.style.top = cy + "px";
    w.word = word && k ? word : null; w.k = k;
    w.label.textContent = w.word ? "ORDER ▸ " + w.word + " · " + fmt(k) + " AGENTS" : "DIRECTIVE ▸ 0 AGENTS";
  }
  D.addEventListener(touch ? "click" : "pointerdown", function (e) {
    if (e.button) return;
    if (e.target && e.target.closest && e.target.closest(".team")) return;   // the role cards (and their text) are not an order
    if (touch) setPointer(e.clientX, e.clientY, e.target);
    directive(e.clientX, e.clientY);
  });

  // the intro: agents stream in and spell the name over the real text (always visible), which glows as they lift off
  var T = 0, nameAt = -1, relAt = -1, started = false;
  function startIntro() {
    if (started) return;
    started = true;
    try {
      var h1 = D.querySelector(".hero h1"), r = h1 && h1.getBoundingClientRect();
      if (!r || now() > 3300 || r.bottom < 0 || r.top > W.innerHeight || r.width < 10 || (W.scrollY || 0) > 40) { nameIn(); return; }
      var cs = W.getComputedStyle(h1);
      if (D.fonts && D.fonts.check && !D.fonts.check(cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily)) { nameIn(); return; }
      var pts = sampleName(h1, r);
      if (pts.length < 80) { nameIn(); return; }
      swarm.formation(pts, r);
      nameAt = T + 1.35; relAt = T + 1.5;
    } catch (e) { warn(e); nameIn(); }
  }
  function abortIntro() {                       // a jump (restored scroll, #link) or a resize: show the name at once
    if (nameAt < 0 && relAt < 0) return;
    nameIn(); nameAt = -1;
    if (relAt > 0) { swarm.release(T, true); relAt = -1; }
  }
  if (D.fonts && D.fonts.ready) {
    D.fonts.ready.then(startIntro, startIntro);
    W.setTimeout(startIntro, 1300);
  } else startIntro();

  var resizeTimer = 0;
  W.addEventListener("resize", function () {
    abortIntro();
    W.clearTimeout(resizeTimer);
    resizeTimer = W.setTimeout(function () { swarm.resize(); if (lens) lens.resize(); }, 120);
  });

  // text boxes on screen, read twice a second (agents and links there are dimmed so the words stay readable)
  var TEXT_SEL = ".hero h1, .hero .ar, .hero .headline, .hero .tagline, .hero .summary, .hero .kicker, .stats li, .role, " +
                 "section h2, .list li, section > p, footer";
  function readRects() {
    var out = [], els = D.querySelectorAll(TEXT_SEL), vh = W.innerHeight;
    for (var i = 0; i < els.length && out.length < 40; i++) {
      var r = els[i].getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh || !r.width) continue;
      out.push([r.left - 6, r.top - 4, r.right + 6, r.bottom + 4]);
    }
    swarm.setRects(out);
  }

  var running = true, rafId = 0, last = 0, scrollPrev = W.scrollY || 0, ema = 16.7, work = 4, slow = 0, level = 0;
  var mass = 0, re = 58, uiAcc = 0, rectAcc = 1, arrivalsPrev = 0, rate = 0;
  function adapt(dt) {
    if (force || T < 2.5) return;
    // slow = this script's own work per frame is high, or frames are very far apart (a 30 Hz cap is not slow)
    if (work > 11 || ema > 45) slow += dt; else slow = Math.max(0, slow - dt * 0.5);
    if (slow < 2 || level >= 3) return;
    level++; slow = 0;
    if (level === 1 && lens && lens.scale() > 0.5) lens.setScale(0.5);
    else if (level <= 2 && lens) { lens.el.parentNode.removeChild(lens.el); lens = null; root.classList.remove("fx-lens"); level = 2; }
    else swarm.thin(0.6);
  }
  function frame(ts) {
    rafId = 0;
    if (!running) return;
    // phones: about 30 frames a second is smooth for drifting lights and halves the battery and main-thread cost
    if (touch && !force && last && ts - last < 30) { rafId = W.requestAnimationFrame(frame); return; }
    var w0 = now();
    var dt = last ? Math.min(0.05, Math.max(0.001, (ts - last) / 1000)) : 1 / 60;
    if (last) ema = ema * 0.94 + (ts - last) * 0.06;
    last = ts; T += dt;
    adapt(dt);
    var sy = W.scrollY || W.pageYOffset || 0, sd = sy - scrollPrev;
    scrollPrev = sy;
    if (sd > 400 || sd < -400) { sd = 0; abortIntro(); }
    var kf = 1 - Math.exp(-dt * 28), ks = 1 - Math.exp(-dt * 7);
    P.rx += (P.x - P.rx) * kf; P.ry += (P.y - P.ry) * kf;
    P.sx += (P.x - P.sx) * ks; P.sy += (P.y - P.sy) * ks;
    var vd = Math.exp(-dt * 6); P.vx *= vd; P.vy *= vd;
    if (nameAt > 0 && T >= nameAt) { nameIn(); nameAt = -1; }
    if (relAt > 0 && T >= relAt) { swarm.release(T, false); relAt = -1; }
    for (var w = waves.length - 1; w >= 0; w--) {
      var wv = waves[w];
      wv.age += dt;
      if (wv.label && !wv.word) wv.label.textContent = "DIRECTIVE ▸ " + fmt(wv.n) + " AGENTS";
      if (wv.age > 1.9) { if (wv.label && wv.label.parentNode) wv.label.parentNode.removeChild(wv.label); waves.splice(w, 1); }
    }
    rectAcc += dt;
    if (rectAcc >= 0.5 || sd) { rectAcc = 0; readRects(); }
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
        hv.l.textContent = st.leads + " · " + fmt(st.links) + " workers";
        hv.f.textContent = P.on ? fmt(st.follow) : "0";
        hv.m.textContent = fmt(Math.round(rate));
        hv.o.textContent = lastOrder;
        hv.d.textContent = P.on ? ("0000" + Math.round(P.x)).slice(-4) + " · " + ("0000" + Math.round(P.y)).slice(-4) : "—";
      }
      if (tele) tele.innerHTML = "<i></i>" + fmt(swarm.count()) + " agents · " + st.leads + " leads · " + fmt(Math.round(rate)) + " msg/s";
      if (hint) hint.setAttribute("data-t", P.on && st.follow > 3
        ? fmt(st.follow) + " agents follow you · " + (touch ? "tap" : "click") + " to give an order" : HINT);
    }
    work = work * 0.94 + (now() - w0) * 0.06;
    rafId = W.requestAnimationFrame(frame);
  }
  D.addEventListener("visibilitychange", function () {
    running = !D.hidden;
    if (running) {                              // exactly one loop: the one held while hidden is cancelled
      if (rafId) W.cancelAnimationFrame(rafId);
      last = 0;
      rafId = W.requestAnimationFrame(frame);
    }
  });
  rafId = W.requestAnimationFrame(frame);
})();
