/* /l/ – countdown to the end of 24 Dec 2026 (local time) and the sentence login. */
(function (root) {
  "use strict";
  var TARGET = [2026, 11, 25, 0, 0, 0];           // 2026-12-25 00:00 local
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function format(ms) {
    if (ms < 0) ms = 0;
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    return pad(d) + " Tage · " + pad(h) + " Std · " + pad(m) + " Min · " + pad(s) + " Sek";
  }
  function target() { return new Date(TARGET[0], TARGET[1], TARGET[2], TARGET[3], TARGET[4], TARGET[5]).getTime(); }
  var L = { format: format, target: target };
  root.NPCountdown = L;
  if (typeof module !== "undefined" && module.exports) module.exports = L;
  if (typeof document === "undefined") return;

  var cd = document.getElementById("countdown");
  function tick() { cd.textContent = format(target() - Date.now()); }
  tick(); setInterval(tick, 1000);

  var form = document.getElementById("keyform"), key = document.getElementById("key"), err = document.getElementById("err"), go = document.getElementById("go");
  var ok = document.getElementById("ok"), next = document.getElementById("next");
  function success() { form.classList.add("hidden"); ok.classList.remove("hidden"); next.focus(); }
  form.addEventListener("submit", async function (e) {
    e.preventDefault(); err.textContent = ""; go.disabled = true; go.textContent = "Prüfe …";
    var good = await NPFlow.login(key.value);
    go.disabled = false; go.textContent = "Entsperren";
    if (good) success(); else err.textContent = "Das ist nicht der Generalschlüssel.";
  });
  next.addEventListener("click", function () { NPFlow.go("../firewall/"); });
  if (NPFlow.hasLogin()) success();
})(typeof window !== "undefined" ? window : globalThis);
