/* Nordpol-Express tracking page. The timeline is AES-GCM encrypted; the key comes from the 12 digits of the number. */
(function (root) {
  "use strict";
  var NP = root.NP || (typeof require !== "undefined" ? require("../js/common.js") : null);
  var S = {};
  var MAX = 3, LOCK_SECONDS = 300, LOCK_NAME = "sendung";

  S.digits = function (input) { return String(input).replace(/\D/g, ""); };

  S.unlock = async function (input, data) {
    var d = S.digits(input);
    if (d.length !== 12) return null;
    try {
      var key = await NP.pbkdf2(d, data.salt, data.iter, 256);
      return JSON.parse(await NP.aesDecrypt(key, data.iv, data.ct));
    } catch (e) { return null; }
  };

  S.MAX = MAX; S.LOCK_SECONDS = LOCK_SECONDS; S.LOCK_NAME = LOCK_NAME;
  root.Sendung = S;
  if (typeof module !== "undefined" && module.exports) module.exports = S;
  if (typeof document === "undefined") return;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function mmss(s) { var m = Math.floor(s / 60), r = s % 60; return (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r; }

  var form = document.getElementById("form"), input = document.getElementById("nr"), go = document.getElementById("go");
  var msg = document.getElementById("msg"), result = document.getElementById("result");
  var timer = null, busy = false;

  function showLock() {
    var st = NP.lockout.status(LOCK_NAME);
    if (st.allowed) { go.disabled = false; input.disabled = false; msg.textContent = ""; if (timer) { clearInterval(timer); timer = null; } return false; }
    go.disabled = true; input.disabled = true;
    msg.innerHTML = "";
    msg.appendChild(el("span", null, "Zu viele Fehlversuche. "));
    msg.appendChild(document.createElement("br"));
    msg.appendChild(el("span", null, "Aus Sicherheitsgründen (Ruprecht ist in der Nähe) ist die Suche für 5 Minuten gesperrt."));
    msg.appendChild(document.createElement("br"));
    var left = el("strong", "mono", "Noch " + mmss(st.wait) + "."); msg.appendChild(left);
    if (!timer) timer = setInterval(function () {
      var s = NP.lockout.status(LOCK_NAME);
      if (s.allowed) { showLock(); } else { left.textContent = "Noch " + mmss(s.wait) + "."; }
    }, 1000);
    return true;
  }

  function render(t) {
    result.innerHTML = "";
    var card = el("div", "card");
    var head = el("div", "found");
    head.appendChild(el("h2", null, "SENDUNG GEFUNDEN"));
    head.appendChild(el("span", "status", "Status: " + t.status));
    card.appendChild(head);
    card.appendChild(el("h3", null, "Sendungsverlauf"));
    var ol = el("ol", "timeline");
    t.stations.forEach(function (s) {
      var li = el("li", s.warn ? "warn" : "");
      li.appendChild(el("span", "dot", String(s.n)));
      var box = el("div", "box");
      box.appendChild(el("h3", null, s.name));
      box.appendChild(el("time", null, s.time));
      s.lines.forEach(function (l) { box.appendChild(el("p", null, l)); });
      li.appendChild(box); ol.appendChild(li);
    });
    card.appendChild(ol);
    var dv = el("div", "delivery");
    dv.appendChild(el("h3", null, t.delivery.title));
    dv.appendChild(el("time", "mono", t.delivery.time));
    dv.appendChild(el("p", null, t.delivery.text));
    card.appendChild(dv);
    var note = el("div", "note");
    note.appendChild(el("strong", null, "Hinweis der Nordpol-IT:"));
    note.appendChild(el("p", null, t.note));
    if (t.sig) note.appendChild(el("p", "sig", t.sig));
    card.appendChild(note);
    result.appendChild(card); result.classList.remove("hidden");
    document.getElementById("search").classList.add("hidden");
    window.scrollTo(0, 0);
  }

  form.addEventListener("submit", async function (ev) {
    ev.preventDefault();
    if (busy || showLock()) return;
    busy = true; go.disabled = true; msg.textContent = "Suche …";
    var t = await S.unlock(input.value, root.SENDUNG);
    busy = false; go.disabled = false;
    if (t) { NP.lockout.ok(LOCK_NAME); msg.textContent = ""; render(t); return; }
    var r = NP.lockout.fail(LOCK_NAME, MAX, LOCK_SECONDS);
    if (r.locked) { showLock(); return; }
    var n = MAX - r.left;
    msg.innerHTML = "";
    msg.appendChild(el("span", null, "Zu dieser Nummer wurde keine Sendung gefunden. Bitte prüfen Sie die Nummer auf dem Aufkleber. Fehlversuch " + n + " von " + MAX + "."));
  });

  showLock();
})(typeof window !== "undefined" ? window : globalThis);
