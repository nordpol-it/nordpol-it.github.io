/* Firewall page controller. Needs window.NPFlow (flow.js) from the login step:
   NPFlow.requireLogin(cb), NPFlow.progress.get/set(name), NPFlow.go(path). */
(function () {
  "use strict";
  var GAMES = {
    flappy: { title: "Flappy Kipferl", win: "24 Türchen. Na gut. Weiter.", crash: "Kohle! Hahaha." },
    rain:   { title: "Geschenkeregen", win: "50 Geschenke. Das gehört sich nicht. Weiter.", crash: "Kohle! Wieder Kohle!" }
  };
  var current = null, game = null;

  function $(id) { return document.getElementById(id); }
  function done(name) { try { return !!window.NPFlow.progress.get(name); } catch (e) { return false; } }

  function refresh() {
    var all = true;
    Object.keys(GAMES).forEach(function (n) {
      var ok = done(n);
      $("badge-" + n).textContent = ok ? "✓" : "";
      $("card-" + n).classList.toggle("done", ok);
      $("line-" + n).textContent = ok ? GAMES[n].win : "";
      document.querySelector('[data-play="' + n + '"]').textContent = ok ? "Nochmal spielen" : "Spielen";
      if (!ok) all = false;
    });
    $("fw-next").classList.toggle("hidden", !all);
  }

  function leaveGame() {
    if (game) { game.stop(); game = null; }
    current = null;
    document.body.classList.remove("playing");
    $("view-game").classList.add("hidden");
    $("view-menu").classList.remove("hidden");
    $("game-msg").textContent = "";
    refresh();
  }

  function play(name) {
    current = name;
    $("view-menu").classList.add("hidden");
    $("view-game").classList.remove("hidden");
    document.body.classList.add("playing");
    $("game-title").textContent = GAMES[name].title;
    $("game-msg").textContent = "";
    var canvas = $("game-canvas");
    var hooks = {
      onCrash: function () { $("game-msg").textContent = GAMES[name].crash; },
      onWin: function () {
        try { window.NPFlow.progress.set(name, true); } catch (e) {}
        $("game-msg").textContent = GAMES[name].win;
        setTimeout(leaveGame, 2200);
      }
    };
    game = name === "flappy" ? window.createFlappy(canvas, hooks) : window.createRain(canvas, hooks);
    game.start();
    window.scrollTo(0, 0);
  }

  function init() {
    $("fw-loading").classList.add("hidden");
    $("fw-app").classList.remove("hidden");
    refresh();
    Array.prototype.forEach.call(document.querySelectorAll("[data-play]"), function (b) {
      b.addEventListener("click", function () { play(b.getAttribute("data-play")); });
    });
    $("btn-back").addEventListener("click", leaveGame);
    $("btn-next").addEventListener("click", function () { window.NPFlow.go("../sicherheit/"); });
  }

  function boot() {
    var tries = 0, t = setInterval(function () {
      if (window.NPFlow && window.NPFlow.requireLogin) {
        clearInterval(t);
        window.NPFlow.requireLogin(init);
      } else if (++tries > 100) {
        clearInterval(t);
        $("fw-loading").textContent = "Der Zugang konnte nicht geladen werden. Bitte die Seite neu laden.";
      }
    }, 50);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();

  // double-tap zoom guard for the game area (iOS/Android)
  var lastTouch = 0;
  document.addEventListener("touchend", function (e) {
    var now = Date.now();
    if (document.body.classList.contains("playing") && now - lastTouch < 350) e.preventDefault();
    lastTouch = now;
  }, { passive: false });
})();
