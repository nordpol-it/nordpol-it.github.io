/* Nordpol-Labor: client-side spectrogram viewer. Nothing is uploaded. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var MAXHZ = 10000, ASPECT = 4.2, MAX_SECONDS = 120;   // height in px = px per second * 4.2 (keeps letters in natural proportion)
  var state = { p: null, range: null, img: null, mode: "read", pxs: 0 };

  function setStatus(t, err) { var s = $("status"); s.textContent = t; s.className = "status" + (err ? " msg-error" : ""); }
  function progress(x) { var b = $("bar"); b.classList.remove("hidden"); $("barfill").style.width = Math.round(x * 100) + "%"; if (x >= 1) setTimeout(function () { b.classList.add("hidden"); }, 400); }

  function decode(arrayBuffer) {
    var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) return Promise.reject(new Error("no-audio"));
    var ctx = new Ctx(1, 1, 44100);
    return new Promise(function (resolve, reject) {
      var done = ctx.decodeAudioData(arrayBuffer, resolve, reject);
      if (done && done.then) done.then(resolve, reject);
    });
  }

  function mono(buf) {
    var n = buf.length, ch = buf.numberOfChannels, out = new Float32Array(n);
    for (var c = 0; c < ch; c++) { var d = buf.getChannelData(c); for (var i = 0; i < n; i++) out[i] += d[i] / ch; }
    return out;
  }

  function render() {
    var p = state.p; if (!p) return;
    var c = $("canvas"), span = parseInt($("contrast").value, 10);
    var hi = state.range.hi, lo = hi - span;
    var img = NPSpectro.colorize(p, lo, hi);
    c.width = p.frames; c.height = p.bins;
    c.getContext("2d").putImageData(new ImageData(img, p.frames, p.bins), 0, 0);
    layout();
  }

  function defaultZoom() {
    var w = $("scroller").clientWidth || 320;
    return Math.max(20, Math.min(100, Math.floor(w / 16)));   // about 16 s visible: the whole word fits the screen
  }

  function layout() {
    var p = state.p; if (!p) return;
    var c = $("canvas"), inner = $("inner"), scroller = $("scroller");
    var secs = p.frames * p.hop / p.sr;
    if (!state.pxs) state.pxs = defaultZoom();
    var pxs = state.mode === "fit" ? Math.max(4, scroller.clientWidth / secs) : state.pxs;
    var w = Math.round(secs * pxs), h = Math.round(pxs * ASPECT);
    c.style.width = w + "px"; c.style.height = h + "px"; inner.style.width = w + "px";
    // time axis
    var x = $("xaxis"); x.innerHTML = "";
    var stepS = pxs >= 60 ? 2 : pxs >= 25 ? 5 : 10;
    for (var t = 0; t <= secs; t += stepS) { var s = document.createElement("span"); s.textContent = t + " s"; s.style.left = (t / secs * w) + "px"; x.appendChild(s); }
    // frequency axis: 10 kHz at the top of the canvas
    var y = $("yaxis"); y.innerHTML = "";
    y.style.height = (h + 22) + "px";
    var topHz = (p.bins - 1) * p.binHz;
    var kstep = h < 160 ? 5 : 2;
    for (var k = 0; k <= 10; k += kstep) { var l = document.createElement("span"); l.textContent = k + " kHz"; l.style.top = Math.max(8, (1 - (k * 1000) / topHz) * h) + "px"; y.appendChild(l); }
    $("zoom-read").className = state.mode === "read" ? "on" : "";
    $("zoom-fit").className = state.mode === "fit" ? "on" : "";
  }

  function zoom(factor) {
    if (!state.p) return;
    state.mode = "read"; state.pxs = Math.max(8, Math.min(200, Math.round((state.pxs || defaultZoom()) * factor))); layout();
  }

  function onFile(file) {
    if (!file) return;
    setStatus("Datei wird gelesen …");
    $("viewer").classList.add("hidden");
    var fr = new FileReader();
    fr.onerror = function () { setStatus("Die Datei konnte nicht gelesen werden.", true); };
    fr.onload = function () {
      setStatus("Ton wird entschlüsselt …");
      decode(fr.result).then(function (buf) {
        var x = mono(buf), sr = buf.sampleRate;
        if (x.length / sr > MAX_SECONDS) x = x.subarray(0, MAX_SECONDS * sr);
        setStatus("Spektrogramm wird berechnet …");
        return NPSpectro.computeAsync(x, sr, { nfft: 2048, hopSec: 0.01, maxHz: MAXHZ }, progress);
      }).then(function (p) {
        state.p = p; state.range = NPSpectro.autoRange(p, 60);
        $("viewer").classList.remove("hidden");
        render();
        $("viewer").setAttribute("data-ready", "1");
        setStatus("Fertig: " + file.name + " (" + (p.frames * p.hop / p.sr).toFixed(1) + " Sekunden). Scrolle nach rechts (mit dem Finger nach links wischen) und suche in der oberen Hälfte nach hellen Schriftzügen.");
      }).catch(function (e) {
        setStatus("Diese Datei kann der Browser nicht lesen. Speichere den Anhang als MP3 oder WAV und wähle ihn noch einmal.", true);
      });
    };
    fr.readAsArrayBuffer(file);
  }

  $("file").addEventListener("change", function (e) { onFile(e.target.files && e.target.files[0]); });
  $("zoom-read").addEventListener("click", function () { state.mode = "read"; state.pxs = 0; layout(); });
  $("zoom-in").addEventListener("click", function () { zoom(1.4); });
  $("zoom-out").addEventListener("click", function () { zoom(1 / 1.4); });
  $("zoom-fit").addEventListener("click", function () { state.mode = "fit"; layout(); });
  $("contrast").addEventListener("input", function () { if (state.p) render(); });
  window.addEventListener("resize", function () { if (state.p && state.mode === "fit") layout(); });
  document.addEventListener("dragover", function (e) { e.preventDefault(); });
  document.addEventListener("drop", function (e) { e.preventDefault(); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); });
})();
