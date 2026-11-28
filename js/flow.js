/* Shared flow logic for /l/, /firewall/, /sicherheit/, /frei/.
 * Pages using it must include, in this order:
 *   <script src="../js/common.js"></script>
 *   <script src="../js/flow-data.js"></script>
 *   <script src="../js/flow.js"></script>
 * Public contract (window.NPFlow):
 *   NPFlow.requireLogin(onOk)       – shows a sentence gate in <div id="np-gate"> if the session has no key, then calls onOk
 *   NPFlow.progress.get(name)/.set(name, true)  – localStorage "np_prog_<name>" (login, flappy, rain, questions)
 *   NPFlow.go(path)                 – navigation, path relative to the current page (e.g. "../sicherheit/")
 * No plaintext secret lives in this file: everything is checked by decrypting build-time ciphertext.
 */
(function (root) {
  "use strict";
  var NP = root.NP, D = root.NPFLOW_DATA;
  var F = {};
  var NQ = 5;

  F.progress = {
    get: function (n) { return NP.store.get("np_prog_" + n) === "1"; },
    set: function (n, v) { NP.store.set("np_prog_" + n, v === false ? "0" : "1"); }
  };

  F.go = function (p) { root.location.href = new URL(p, root.location.href).href; };

  /* --- step 1: sentence -> K0 (session) --- */
  F.login = async function (typed) {
    var n = NP.normalize(typed || "");
    if (!n) return false;
    try {
      var k = await NP.pbkdf2(n, D.login.salt, D.login.iter, 256);
      var t = await NP.aesDecrypt(k, D.login.iv, D.login.ct);
      if (t !== "np-ok") return false;
      NP.session.set("np_s", n);
      NP.session.set("np_k0", NP.toB64(k));
      F.progress.set("login", true);
      return true;
    } catch (e) { return false; }
  };
  F.hasLogin = function () { return !!(NP.session.get("np_k0") && NP.session.get("np_s")); };

  /* --- step 3: one answer -> canonical form (or null). Success is stored in the session. --- */
  F.checkAnswer = async function (i, typed) {
    var k0 = NP.session.get("np_k0");
    var n = NP.normalize(typed || "");
    if (!k0 || !n || !D.q[i]) return null;
    var q = D.q[i];
    var key = await NP.pbkdf2(n + "|" + k0, q.salt, q.iter, 256);
    for (var b = 0; b < q.blobs.length; b++) {
      try {
        var canon = await NP.aesDecrypt(key, q.blobs[b].iv, q.blobs[b].ct);
        NP.session.set("np_a" + i, canon);
        return canon;
      } catch (e) { /* try the next variant */ }
    }
    return null;
  };
  F.answersDone = function () {
    for (var i = 0; i < NQ; i++) if (!NP.session.get("np_a" + i)) return false;
    return true;
  };

  /* --- final payload --- */
  F.openFrei = async function () {
    var s = NP.session.get("np_s");
    if (!s || !F.answersDone()) return null;
    var parts = [s];
    for (var i = 0; i < NQ; i++) parts.push(NP.session.get("np_a" + i));
    try {
      var kf = await NP.pbkdf2(parts.join("|"), D.frei.salt, D.frei.iter, 256);
      return JSON.parse(await NP.aesDecrypt(kf, D.frei.iv, D.frei.ct));
    } catch (e) { return null; }
  };
  F.clearAnswers = function () { for (var i = 0; i < NQ; i++) NP.session.set("np_a" + i, ""); };

  /* --- DOM helpers (browser only) --- */
  var STYLE = ".np-gate{max-width:32rem;width:calc(100% - 2rem);box-sizing:border-box;margin:1.2rem auto;padding:1rem;background:#fff;border:1px solid #c5d9ea;border-radius:.6rem;color:#16212e;font-family:'Fira Sans',system-ui,sans-serif}" +
    ".np-gate textarea{width:100%;min-height:5.5rem;font:inherit;font-size:1.05rem;padding:.6rem;border:1px solid #c5d9ea;border-radius:.4rem}" +
    ".np-gate button{margin-top:.6rem;font:inherit;font-weight:700;padding:.65rem 1.1rem;border:0;border-radius:.4rem;background:#1f6fb2;color:#fff;cursor:pointer}" +
    ".np-gate .np-err{color:#b3261e;font-weight:700;min-height:1.3em;margin:.4rem 0 0}";
  function injectStyle() {
    if (root.document.getElementById("np-flow-style")) return;
    var s = root.document.createElement("style"); s.id = "np-flow-style"; s.textContent = STYLE; root.document.head.appendChild(s);
  }

  F.renderGate = function (host, onOk) {
    injectStyle();
    host.className = (host.className + " np-gate").trim();
    host.innerHTML = "";
    var p = root.document.createElement("p"); p.textContent = "Zur Sicherheit: Bitte gib den Generalschlüssel noch einmal ein."; host.appendChild(p);
    var ta = root.document.createElement("textarea"); ta.setAttribute("aria-label", "Generalschlüssel"); ta.setAttribute("autocomplete", "off"); ta.setAttribute("autocapitalize", "off"); ta.spellcheck = false; host.appendChild(ta);
    var err = root.document.createElement("p"); err.className = "np-err"; err.setAttribute("role", "alert"); host.appendChild(err);
    var btn = root.document.createElement("button"); btn.textContent = "Weiter"; host.appendChild(btn);
    btn.onclick = async function () {
      btn.disabled = true; err.textContent = "";
      var ok = await F.login(ta.value);
      btn.disabled = false;
      if (ok) { host.innerHTML = ""; host.className = host.className.replace("np-gate", "").trim(); onOk(); }
      else err.textContent = "Das ist nicht der Generalschlüssel.";
    };
  };

  F.requireLogin = function (onOk) {
    if (F.hasLogin()) { onOk(); return; }
    var host = root.document.getElementById("np-gate");
    if (!host) { host = root.document.createElement("div"); host.id = "np-gate"; root.document.body.insertBefore(host, root.document.body.firstChild); }
    F.renderGate(host, onOk);
  };

  /* five questions into a container; calls onDone() when all five are correct */
  F.renderQuestions = function (container, onDone) {
    injectStyle();
    container.innerHTML = "";
    var state = [];
    function refresh() { if (F.answersDone()) onDone(); }
    D.q.forEach(function (q, i) {
      var row = root.document.createElement("div"); row.className = "np-q";
      var lab = root.document.createElement("label"); lab.textContent = (i + 1) + ". " + q.text; lab.setAttribute("for", "np-q" + i);
      var inp = root.document.createElement("input"); inp.type = "text"; inp.id = "np-q" + i; inp.setAttribute("autocomplete", "off"); inp.setAttribute("autocapitalize", "off"); inp.spellcheck = false;
      var res = root.document.createElement("span"); res.className = "np-res"; res.setAttribute("aria-live", "polite");
      var btn = root.document.createElement("button"); btn.type = "button"; btn.textContent = "Prüfen";
      row.appendChild(lab); row.appendChild(inp); row.appendChild(btn); row.appendChild(res); container.appendChild(row);
      async function check() {
        btn.disabled = true; res.className = "np-res"; res.textContent = "…";
        var c = await F.checkAnswer(i, inp.value);
        btn.disabled = false;
        if (c) { res.textContent = "✔"; res.className = "np-res ok"; inp.disabled = true; btn.classList.add("hidden"); refresh(); }
        else { res.textContent = "Falsch. Ruprecht grinst."; res.className = "np-res bad"; }
      }
      btn.onclick = check;
      inp.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); check(); } };
      if (NP.session.get("np_a" + i)) { res.textContent = "✔"; res.className = "np-res ok"; inp.value = "••••"; inp.disabled = true; btn.classList.add("hidden"); }
    });
    refresh();
  };

  root.NPFlow = F;
  if (typeof module !== "undefined" && module.exports) module.exports = F;
})(typeof window !== "undefined" ? window : globalThis);
