/* Flappy Kipferl: pure game logic (FlappyLogic) + canvas wrapper (createFlappy).
   Logic is deterministic (seeded RNG, fixed time step) and runs in Node for the tests. */
(function (root) {
  "use strict";

  /* ---- tunable constants: this is a gift, not a torture ---- */
  var C = {
    W: 360, H: 600, GROUND: 30,
    GOAL: 24,
    GRAVITY: 820, FLAP: -290, MAXFALL: 420,
    SPEED: 82,            // pixels per second the sacks move left
    GAP: 200,             // opening between the sacks
    PIPE_W: 64,
    SPACING: 210,         // distance between two sacks
    FIRST_X: 430,
    R: 14,                // kipferl radius for collisions
    KX: 90,               // kipferl x position
    MAX_STEP: 120,        // max change of the gap centre between two sacks
    MARGIN: 44
  };

  function rnd(s) {                       // mulberry32 on s.seed, returns [0,1)
    s.seed = (s.seed + 0x6D2B79F5) | 0;
    var t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function newState(seed, opts) {
    opts = opts || {};
    return {
      status: "ready",                    // ready | play | dead | won
      t: 0, y: C.H / 2 - 30, vy: 0,
      pipes: [], score: 0, seed: seed | 0, lastGap: C.H / 2 - 30,
      speedScale: opts.speedScale || 1,
      reason: null
    };
  }

  function spawn(s) {
    var last = s.pipes.length ? s.pipes[s.pipes.length - 1].x : C.FIRST_X - C.SPACING;
    var lo = C.GAP / 2 + C.MARGIN, hi = C.H - C.GROUND - C.GAP / 2 - C.MARGIN;
    var c = s.lastGap + (rnd(s) * 2 - 1) * C.MAX_STEP;
    c = Math.max(lo, Math.min(hi, c));
    s.lastGap = c;
    s.pipes.push({ x: last + C.SPACING, gapY: c, passed: false });
  }

  function circleRect(cx, cy, r, rx, ry, rw, rh) {
    var nx = Math.max(rx, Math.min(cx, rx + rw)), ny = Math.max(ry, Math.min(cy, ry + rh));
    var dx = cx - nx, dy = cy - ny;
    return dx * dx + dy * dy < r * r;
  }

  function hitsPipe(s, p) {
    var top = p.gapY - C.GAP / 2, bottom = p.gapY + C.GAP / 2;
    return circleRect(C.KX, s.y, C.R, p.x, -1000, C.PIPE_W, top + 1000) ||
           circleRect(C.KX, s.y, C.R, p.x, bottom, C.PIPE_W, C.H);
  }

  /* one fixed step; input = {flap: bool}. Mutates and returns the state. */
  function step(s, input, dt) {
    s.t += dt;
    if (s.status === "ready") {
      s.y = C.H / 2 - 30 + Math.sin(s.t * 4) * 6;
      if (input && input.flap) { s.status = "play"; s.vy = C.FLAP; s.y = C.H / 2 - 30; }
      return s;
    }
    if (s.status === "dead") {               // keep falling to the ground
      s.vy = Math.min(C.MAXFALL, s.vy + C.GRAVITY * dt);
      s.y = Math.min(C.H - C.GROUND - C.R, s.y + s.vy * dt);
      return s;
    }
    if (s.status !== "play") return s;
    if (input && input.flap) s.vy = C.FLAP;
    s.vy = Math.min(C.MAXFALL, s.vy + C.GRAVITY * dt);
    s.y += s.vy * dt;
    if (s.y < C.R) { s.y = C.R; if (s.vy < 0) s.vy = 0; }        // ceiling is soft
    var dx = C.SPEED * s.speedScale * dt;
    for (var i = 0; i < s.pipes.length; i++) s.pipes[i].x -= dx;
    while (s.pipes.length === 0 || s.pipes[s.pipes.length - 1].x < C.W + C.SPACING) spawn(s);
    while (s.pipes.length && s.pipes[0].x + C.PIPE_W < -10) s.pipes.shift();
    for (var j = 0; j < s.pipes.length; j++) {
      var p = s.pipes[j];
      if (!p.passed && p.x + C.PIPE_W / 2 < C.KX) {
        p.passed = true; s.score++;
        if (s.score >= C.GOAL) { s.status = "won"; return s; }
      }
      if (hitsPipe(s, p)) { s.status = "dead"; s.reason = "coal"; return s; }
    }
    if (s.y + C.R >= C.H - C.GROUND) { s.y = C.H - C.GROUND - C.R; s.status = "dead"; s.reason = "ground"; }
    return s;
  }

  /* a simple scripted player used by the tests: aims for the centre of the next gap */
  function botInput(s) {
    var next = null;
    for (var i = 0; i < s.pipes.length; i++) if (s.pipes[i].x + C.PIPE_W > C.KX - C.R) { next = s.pipes[i]; break; }
    var target = next ? next.gapY + 18 : C.H / 2 - 30;
    return { flap: s.y + s.vy * 0.1 > target };
  }

  var Logic = { C: C, rnd: rnd, newState: newState, step: step, botInput: botInput, circleRect: circleRect, hitsPipe: hitsPipe };
  root.FlappyLogic = Logic;
  if (typeof module !== "undefined" && module.exports) module.exports = Logic;

  /* ---------------- canvas wrapper (browser only) ---------------- */
  if (typeof document === "undefined") return;

  var STEP = 1 / 60;
  var SNOW = (function () { var a = [], s = { seed: 99 }; for (var i = 0; i < 40; i++) a.push([rnd(s) * C.W, rnd(s) * (C.H - C.GROUND), 0.8 + rnd(s) * 1.6]); return a; })();

  function createFlappy(canvas, hooks) {
    hooks = hooks || {};
    var ctx = canvas.getContext("2d");
    var reduced = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var state = newState((Date.now() & 0xffff) | 1, { speedScale: reduced ? 0.8 : 1 });
    var raf = 0, last = 0, acc = 0, flapQueued = false, paused = false, running = false, deadAt = 0, reported = false;

    function fit() {
      var dpr = root.devicePixelRatio || 1, w = canvas.clientWidth || C.W;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(w * dpr * C.H / C.W);
      ctx.setTransform(canvas.width / C.W, 0, 0, canvas.width / C.W, 0, 0);
    }

    function sack(x, y, w, h, hanging) {          // a coal sack column; the tied neck faces the gap
      ctx.fillStyle = "#1c1c1c"; ctx.strokeStyle = "#777"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
      var ny = hanging ? y + h : y;               // neck position
      ctx.fillStyle = "#2c2c2c";
      ctx.beginPath(); ctx.ellipse(x + w / 2, ny, w / 2 + 4, 14, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#e25822"; ctx.font = "16px 'Permanent Marker', cursive"; ctx.textAlign = "center";
      ctx.fillText("R.", x + w / 2, hanging ? y + h - 28 : y + 36);
      ctx.fillStyle = "#333";                     // a few coal lumps in the sack
      for (var i = 0; i < 4; i++) ctx.fillRect(x + 8 + (i * 13) % (w - 16), (hanging ? y + 10 : y + h - 24) + (i % 2) * 10, 7, 6);
    }

    function kipferl(x, y, vy) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.max(-0.5, Math.min(0.9, vy / 450)));
      ctx.fillStyle = "#f3dfa8"; ctx.strokeStyle = "#b88a3a"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 4, 15, Math.PI * 1.05, Math.PI * 1.95); ctx.arc(0, 9, 8, Math.PI * 1.9, Math.PI * 1.1, true);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff";
      for (var i = 0; i < 7; i++) { ctx.fillRect(-12 + i * 4, -9 + Math.abs(3 - i) * 2, 1.6, 1.6); }
      ctx.fillStyle = "#222"; ctx.fillRect(5, -4, 3, 3);        // eye
      ctx.restore();
    }

    function draw() {
      var g = ctx.createLinearGradient(0, 0, 0, C.H);
      g.addColorStop(0, "#0b1628"); g.addColorStop(1, "#1d3350");
      ctx.fillStyle = g; ctx.fillRect(0, 0, C.W, C.H);
      ctx.fillStyle = "rgba(255,255,255,.7)";
      for (var i = 0; i < SNOW.length; i++) ctx.fillRect(SNOW[i][0], SNOW[i][1], SNOW[i][2], SNOW[i][2]);
      for (var j = 0; j < state.pipes.length; j++) {
        var p = state.pipes[j], top = p.gapY - C.GAP / 2, bot = p.gapY + C.GAP / 2;
        sack(p.x, -20, C.PIPE_W, top + 20, true);
        sack(p.x, bot, C.PIPE_W, C.H - C.GROUND - bot, false);
      }
      ctx.fillStyle = "#e8eef5"; ctx.fillRect(0, C.H - C.GROUND, C.W, C.GROUND);
      ctx.fillStyle = "#b9c8d8"; ctx.fillRect(0, C.H - C.GROUND, C.W, 3);
      kipferl(C.KX, state.y, state.vy);
      ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "34px 'Permanent Marker', cursive";
      ctx.fillText(state.score + " / " + C.GOAL, C.W / 2, 52);
      ctx.font = "16px 'Special Elite', monospace";
      if (state.status === "ready") ctx.fillText(paused ? "Pause – tippen" : "Tippen oder Leertaste: flattern", C.W / 2, C.H / 2 + 60);
      if (state.status === "dead") { ctx.fillStyle = "#e25822"; ctx.font = "24px 'Permanent Marker', cursive"; ctx.fillText("Kohle! Hahaha.", C.W / 2, C.H / 2); ctx.font = "15px 'Special Elite', monospace"; ctx.fillStyle = "#fff"; ctx.fillText("Tippen: nochmal", C.W / 2, C.H / 2 + 28); }
      if (paused && state.status === "play") { ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(0, 0, C.W, C.H); ctx.fillStyle = "#fff"; ctx.fillText("Pause – tippen", C.W / 2, C.H / 2); }
    }

    function frame(now) {
      raf = root.requestAnimationFrame(frame);
      if (!last) last = now;
      var dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (!paused) {
        acc += dt;
        while (acc >= STEP) {
          step(state, { flap: flapQueued }, STEP); flapQueued = false; acc -= STEP;
        }
        if (state.status === "dead" && !deadAt) { deadAt = Date.now(); if (hooks.onCrash) hooks.onCrash(state.score); }
        if (state.status === "won" && !reported) { reported = true; if (hooks.onWin) hooks.onWin(); }
      }
      draw();
    }

    function flap() {
      if (paused) { paused = false; last = 0; return; }
      if (state.status === "dead") {
        if (Date.now() - deadAt < 500) return;       // no accidental restart
        state = newState((Date.now() & 0xffff) | 1, { speedScale: reduced ? 0.8 : 1 }); deadAt = 0; return;
      }
      flapQueued = true;
    }
    function onKey(e) {
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") { e.preventDefault(); if (!e.repeat) flap(); }
    }
    function onPointer(e) { e.preventDefault(); flap(); }
    function onVis() { if (document.hidden && running) paused = true; }

    return {
      start: function () {
        if (running) return; running = true; fit(); last = 0; acc = 0;
        canvas.addEventListener("pointerdown", onPointer);
        root.addEventListener("keydown", onKey); root.addEventListener("resize", fit);
        document.addEventListener("visibilitychange", onVis);
        raf = root.requestAnimationFrame(frame);
      },
      stop: function () {
        running = false; root.cancelAnimationFrame(raf);
        canvas.removeEventListener("pointerdown", onPointer);
        root.removeEventListener("keydown", onKey); root.removeEventListener("resize", fit);
        document.removeEventListener("visibilitychange", onVis);
      },
      reset: function () { state = newState((Date.now() & 0xffff) | 1, { speedScale: reduced ? 0.8 : 1 }); deadAt = 0; reported = false; paused = false; },
      state: function () { return state; }
    };
  }
  root.createFlappy = createFlappy;
})(typeof window !== "undefined" ? window : globalThis);
