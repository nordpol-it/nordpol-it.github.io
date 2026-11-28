/* Geschenkeregen: pure game logic (RainLogic) + canvas wrapper (createRain). Deterministic, Node-testable. */
(function (root) {
  "use strict";

  var C = {
    W: 360, H: 600,
    GOAL: 50, LIVES: 3,
    SLEIGH_W: 78, SLEIGH_Y: 548, CATCH_TOP: 520, CATCH_BOTTOM: 560,
    SLEIGH_SPEED: 400,      // keyboard speed, px/s
    FOLLOW_SPEED: 900,      // when dragging towards a target x
    FALL_MIN: 105, FALL_MAX: 165,
    SPAWN_MIN: 0.45, SPAWN_MAX: 0.8,
    COAL_P: 0.26, WARMUP: 3,    // the first presents are always presents
    SIZE: 24
  };

  function rnd(s) {
    s.seed = (s.seed + 0x6D2B79F5) | 0;
    var t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function newState(seed, opts) {
    opts = opts || {};
    return { status: "ready", t: 0, x: C.W / 2, items: [], caught: 0, lives: C.LIVES, spawnIn: 0.5, spawned: 0,
             seed: seed | 0, speedScale: opts.speedScale || 1, event: null, eventAt: 0, coalRun: 0 };
  }

  function spawn(s) {
    var coal = s.spawned >= C.WARMUP && rnd(s) < C.COAL_P && s.coalRun < 2;
    s.coalRun = coal ? s.coalRun + 1 : 0;
    var speedUp = 1 + Math.min(s.caught, 40) * 0.006;
    s.items.push({
      type: coal ? "coal" : "present",
      x: C.SIZE / 2 + 6 + rnd(s) * (C.W - C.SIZE - 12),
      y: -C.SIZE,
      vy: (C.FALL_MIN + rnd(s) * (C.FALL_MAX - C.FALL_MIN)) * speedUp,
      hue: Math.floor(rnd(s) * 4)
    });
    s.spawned++;
    s.spawnIn = C.SPAWN_MIN + rnd(s) * (C.SPAWN_MAX - C.SPAWN_MIN);
  }

  /* input = {targetX: number|null (drag/mouse), dir: -1|0|1 (keys), start: bool}. Mutates and returns the state. */
  function step(s, input, dt) {
    s.t += dt;
    input = input || {};
    if (s.status === "ready") { if (input.start) s.status = "play"; else return s; }
    if (s.status !== "play") return s;
    var half = C.SLEIGH_W / 2;
    if (input.targetX != null) {
      var d = input.targetX - s.x, m = C.FOLLOW_SPEED * s.speedScale * dt;
      s.x += Math.abs(d) <= m ? d : Math.sign(d) * m;
    } else if (input.dir) {
      s.x += input.dir * C.SLEIGH_SPEED * s.speedScale * dt;
    }
    s.x = Math.max(half, Math.min(C.W - half, s.x));
    s.spawnIn -= dt;
    while (s.spawnIn <= 0) spawn(s);
    for (var i = s.items.length - 1; i >= 0; i--) {
      var it = s.items[i];
      it.y += it.vy * s.speedScale * dt;
      var inX = Math.abs(it.x - s.x) < half + C.SIZE / 2 - 4;
      var inY = it.y + C.SIZE / 2 > C.CATCH_TOP && it.y - C.SIZE / 2 < C.CATCH_BOTTOM;
      if (inX && inY) {
        s.items.splice(i, 1);
        if (it.type === "present") {
          s.caught++; s.event = "present"; s.eventAt = s.t;
          if (s.caught >= C.GOAL) { s.status = "won"; return s; }
        } else {
          s.lives--; s.event = "coal"; s.eventAt = s.t;
          if (s.lives <= 0) { s.status = "over"; return s; }
        }
      } else if (it.y > C.H + C.SIZE) {
        s.items.splice(i, 1);
      }
    }
    return s;
  }

  /* scripted player for the tests: tries the three moves (left, stay, right) on a copy of the state, looks 1 second ahead
     (only at items that already exist) and picks the one that catches most presents and no coal. */
  function botInput(s) {
    var best = 0, bestScore = -1e9, dirs = [0, -1, 1];
    for (var d = 0; d < 3; d++) {
      var c = JSON.parse(JSON.stringify(s)); c.spawnIn = 1e9;
      var l0 = c.lives, c0 = c.caught, dist = 0;
      for (var k = 0; k < 66 && c.status === "play"; k++) step(c, { dir: dirs[d], start: true }, 1 / 60);
      var score = (c.caught - c0) * 10 - (l0 - c.lives) * 100 - (c.status === "over" ? 1000 : 0);
      // tie-break: prefer standing still, then being under the lowest present
      var low = null;
      for (var i = 0; i < c.items.length; i++) if (c.items[i].type === "present" && (!low || c.items[i].y > low.y)) low = c.items[i];
      if (low) score -= Math.abs(low.x - c.x) * 0.01;
      if (d === 0) score += 0.001;
      if (score > bestScore) { bestScore = score; best = dirs[d]; }
    }
    return { dir: best, start: true };
  }

  var Logic = { C: C, rnd: rnd, newState: newState, step: step, botInput: botInput, spawn: spawn };
  root.RainLogic = Logic;
  if (typeof module !== "undefined" && module.exports) module.exports = Logic;

  /* ---------------- canvas wrapper (browser only) ---------------- */
  if (typeof document === "undefined") return;
  var STEP = 1 / 60;
  var COLORS = ["#d93a3a", "#2f8f5b", "#e0b030", "#3a74d9"];

  function createRain(canvas, hooks) {
    hooks = hooks || {};
    var ctx = canvas.getContext("2d");
    var reduced = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var mk = function () { return newState((Date.now() & 0xffff) | 1, { speedScale: reduced ? 0.8 : 1 }); };
    var state = mk();
    var raf = 0, last = 0, acc = 0, paused = false, running = false, overAt = 0, reported = false;
    var targetX = null, keys = { left: false, right: false }, pointerDown = false, startReq = false;

    function fit() {
      var dpr = root.devicePixelRatio || 1, w = canvas.clientWidth || C.W;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(w * dpr * C.H / C.W);
      ctx.setTransform(canvas.width / C.W, 0, 0, canvas.width / C.W, 0, 0);
    }
    function toWorld(e) { var r = canvas.getBoundingClientRect(); return (e.clientX - r.left) * C.W / r.width; }

    function present(x, y, hue) {
      var s = C.SIZE; ctx.fillStyle = COLORS[hue]; ctx.fillRect(x - s / 2, y - s / 2, s, s);
      ctx.fillStyle = "#f5f0e0"; ctx.fillRect(x - 2, y - s / 2, 4, s); ctx.fillRect(x - s / 2, y - 2, s, 4);
      ctx.beginPath(); ctx.arc(x - 4, y - s / 2 - 2, 4, 0, 7); ctx.arc(x + 4, y - s / 2 - 2, 4, 0, 7); ctx.fill();
    }
    function coal(x, y) {
      ctx.fillStyle = "#1a1a1a"; ctx.strokeStyle = "#8a8a8a"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x - 12, y - 4); ctx.lineTo(x - 5, y - 13); ctx.lineTo(x + 7, y - 11); ctx.lineTo(x + 13, y + 1); ctx.lineTo(x + 5, y + 12); ctx.lineTo(x - 9, y + 10); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#e25822"; ctx.fillRect(x - 2, y - 2, 3, 3);
    }
    function sleigh(x) {
      var y = C.SLEIGH_Y;
      ctx.strokeStyle = "#c9a35c"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - 40, y + 14); ctx.lineTo(x + 38, y + 14); ctx.quadraticCurveTo(x + 50, y + 14, x + 44, y + 2); ctx.stroke();
      ctx.fillStyle = "#b32626"; ctx.beginPath(); ctx.moveTo(x - 36, y - 18); ctx.lineTo(x + 36, y - 18); ctx.lineTo(x + 30, y + 10); ctx.lineTo(x - 30, y + 10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#e8c15a"; ctx.fillRect(x - 36, y - 20, 72, 4);
    }

    function draw() {
      var g = ctx.createLinearGradient(0, 0, 0, C.H); g.addColorStop(0, "#0b1628"); g.addColorStop(1, "#22406a");
      ctx.fillStyle = g; ctx.fillRect(0, 0, C.W, C.H);
      ctx.fillStyle = "#e8eef5"; ctx.fillRect(0, C.SLEIGH_Y + 22, C.W, C.H);
      for (var i = 0; i < state.items.length; i++) { var it = state.items[i]; it.type === "coal" ? coal(it.x, it.y) : present(it.x, it.y, it.hue); }
      sleigh(state.x);
      ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = "26px 'Permanent Marker', cursive";
      ctx.fillText(state.caught + " / " + C.GOAL, 14, 40);
      ctx.textAlign = "right"; ctx.fillText(new Array(Math.max(0, state.lives) + 1).join("♥ ").trim(), C.W - 14, 40);
      ctx.textAlign = "center"; ctx.font = "16px 'Special Elite', monospace";
      if (state.status === "ready") ctx.fillText(paused ? "Pause – tippen" : "Mit dem Finger ziehen oder Pfeiltasten", C.W / 2, C.H / 2);
      if (state.status === "play" && state.event === "coal" && state.t - state.eventAt < 1.1) { ctx.fillStyle = "#e25822"; ctx.font = "24px 'Permanent Marker', cursive"; ctx.fillText("Kohle! Wieder Kohle!", C.W / 2, C.H / 2); }
      if (state.status === "over") { ctx.fillStyle = "#e25822"; ctx.font = "24px 'Permanent Marker', cursive"; ctx.fillText("Kohle! Wieder Kohle!", C.W / 2, C.H / 2 - 10); ctx.font = "15px 'Special Elite', monospace"; ctx.fillStyle = "#fff"; ctx.fillText("Tippen: nochmal", C.W / 2, C.H / 2 + 20); }
      if (paused && state.status === "play") { ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(0, 0, C.W, C.H); ctx.fillStyle = "#fff"; ctx.font = "16px 'Special Elite', monospace"; ctx.fillText("Pause – tippen", C.W / 2, C.H / 2); }
    }

    function frame(now) {
      raf = root.requestAnimationFrame(frame);
      if (!last) last = now;
      var dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (!paused) {
        acc += dt;
        var dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        while (acc >= STEP) { step(state, { targetX: targetX, dir: dir, start: startReq }, STEP); acc -= STEP; }
        startReq = false;
        if (state.status === "over" && !overAt) { overAt = Date.now(); if (hooks.onCrash) hooks.onCrash(state.caught); }
        if (state.status === "won" && !reported) { reported = true; if (hooks.onWin) hooks.onWin(); }
      }
      draw();
    }

    function onDown(e) {
      e.preventDefault();
      if (paused) { paused = false; last = 0; return; }
      if (state.status === "over") { if (Date.now() - overAt < 500) return; state = mk(); overAt = 0; return; }
      pointerDown = true; targetX = toWorld(e); startReq = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
    }
    function onMove(e) {
      if (e.pointerType === "mouse") targetX = toWorld(e);          // mouse follows without a click
      else if (pointerDown) targetX = toWorld(e);
    }
    function onUp(e) { pointerDown = false; if (e.pointerType !== "mouse") targetX = null; }
    function onKey(e) {
      var down = e.type === "keydown";
      if (e.code === "ArrowLeft" || e.code === "KeyA") { keys.left = down; e.preventDefault(); if (down) targetX = null; }
      if (e.code === "ArrowRight" || e.code === "KeyD") { keys.right = down; e.preventDefault(); if (down) targetX = null; }
      if (down && (e.code === "ArrowLeft" || e.code === "ArrowRight" || e.code === "KeyA" || e.code === "KeyD")) startReq = true;
      if (down && state.status === "over" && Date.now() - overAt > 500) { state = mk(); overAt = 0; }
      if (down && paused) { paused = false; last = 0; }
    }
    function onVis() { if (document.hidden && running) paused = true; }

    return {
      start: function () {
        if (running) return; running = true; fit(); last = 0; acc = 0;
        canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove);
        canvas.addEventListener("pointerup", onUp); canvas.addEventListener("pointercancel", onUp);
        root.addEventListener("keydown", onKey); root.addEventListener("keyup", onKey); root.addEventListener("resize", fit);
        document.addEventListener("visibilitychange", onVis);
        raf = root.requestAnimationFrame(frame);
      },
      stop: function () {
        running = false; root.cancelAnimationFrame(raf);
        canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp);
        root.removeEventListener("keydown", onKey); root.removeEventListener("keyup", onKey); root.removeEventListener("resize", fit);
        document.removeEventListener("visibilitychange", onVis);
        keys.left = keys.right = false; targetX = null;
      },
      reset: function () { state = mk(); overAt = 0; reported = false; paused = false; },
      state: function () { return state; }
    };
  }
  root.createRain = createRain;
})(typeof window !== "undefined" ? window : globalThis);
