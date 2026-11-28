/* /akte/ : dossier pages are AES-GCM encrypted (data.js). Key comes from the URL fragment (#k=...) and is kept in sessionStorage. */
(function (root) {
  "use strict";
  var Logic = {};

  /* "?akte=N" with N in 0..5 (strict) -> integer, otherwise null */
  Logic.parseNumber = function (search) {
    var m = /(?:^|[?&])akte=([^&#]*)/.exec(String(search || ""));
    if (!m || !/^[0-5]$/.test(m[1])) return null;
    return parseInt(m[1], 10);
  };

  /* "#k=<base64url, 16 bytes>" -> Uint8Array(16) or null */
  Logic.parseKey = function (hash) {
    var m = /(?:^#|&)k=([A-Za-z0-9_-]+)/.exec(String(hash || ""));
    if (!m) return null;
    try { var b = root.NP.b64u(m[1]); return b.length === 16 ? b : null; } catch (e) { return null; }
  };

  /* decrypt page n with key bytes; throws on wrong key / unknown page */
  Logic.loadPage = async function (n, keyBytes, data) {
    var p = data && data.pages && data.pages[String(n)];
    if (!p || !keyBytes) throw new Error("not found");
    return root.NP.aesDecrypt(keyBytes, p.iv, p.ct);
  };

  /* split a decrypted page into {title, blocks:[{type:'row',label,value}|{type:'p',text}]} */
  Logic.parseText = function (text) {
    var lines = String(text).replace(/\r/g, "").split("\n");
    var title = lines.shift() || "";
    var blocks = [], para = [];
    function flush() { if (para.length) { blocks.push({ type: "p", text: para.join(" ") }); para = []; } }
    lines.forEach(function (ln) {
      if (!ln.trim()) { flush(); return; }
      var m = /^([A-Za-zÄÖÜäöüß ]{2,24}):\s+(.+)$/.exec(ln);
      if (m && para.length === 0) { blocks.push({ type: "row", label: m[1], value: m[2] }); }
      else { para.push(ln.trim()); }
    });
    flush();
    return { title: title, blocks: blocks };
  };

  Logic.pickKey = function (hash, sessionValue) {
    var k = Logic.parseKey(hash);
    if (k) return { key: k, fromUrl: true };
    var s = sessionValue ? Logic.parseKey("#k=" + sessionValue) : null;
    return s ? { key: s, fromUrl: false } : null;
  };

  root.AkteLogic = Logic;
  if (typeof module !== "undefined" && module.exports) module.exports = Logic;

  /* ---------------- DOM part (browser only) ---------------- */
  if (typeof document === "undefined") return;
  function $(id) { return document.getElementById(id); }
  function show(id) { ["app", "note", "notfound"].forEach(function (x) { $(x).classList.toggle("hidden", x !== id); }); }

  function notFound(keyStr) {
    $("backlink").setAttribute("href", "?akte=1" + (keyStr ? "#k=" + keyStr : ""));
    show("notfound");
  }

  function renderDossier(n, text, keyStr) {
    var doc = Logic.parseText(text);
    $("count").textContent = "Akte " + n + " von 5";
    $("title").textContent = doc.title;
    var body = $("body"); body.textContent = "";
    var table = null;
    doc.blocks.forEach(function (b) {
      if (b.type === "row") {
        if (!table) { table = document.createElement("dl"); table.className = "rows"; body.appendChild(table); }
        var dt = document.createElement("dt"), dd = document.createElement("dd");
        dt.textContent = b.label; dd.textContent = b.value; table.appendChild(dt); table.appendChild(dd);
      } else {
        table = null;
        var p = document.createElement("p"); p.textContent = b.text; body.appendChild(p);
      }
    });
    if (n < 5) {
      $("nextlink").textContent = "Weiter zu Akte " + (n + 1);
      $("nextlink").setAttribute("href", "?akte=" + (n + 1) + "#k=" + keyStr);
      $("next").classList.remove("hidden");
    }
    show("app");
  }

  function renderNote(text) {
    var lines = String(text).replace(/\r/g, "").split("\n");
    $("note-title").textContent = lines.shift() || "";
    var body = $("note-body"); body.textContent = "";
    var para = [];
    function flush() { if (para.length) { var p = document.createElement("p"); p.textContent = para.join(" "); body.appendChild(p); para = []; } }
    lines.forEach(function (ln) {
      if (!ln.trim()) { flush(); return; }
      if (/^\s{4,}\S/.test(ln)) { flush(); var big = document.createElement("p"); big.className = "big"; big.textContent = ln.trim(); body.appendChild(big); return; }
      para.push(ln.trim());
    });
    flush();
    show("note");
  }

  async function main() {
    var n = Logic.parseNumber(location.search);
    var picked = Logic.pickKey(location.hash, root.NP.session.get("akte_k"));
    if (n === null || !picked) { notFound(picked ? root.NP.toB64(picked.key).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : ""); return; }
    var keyStr = root.NP.toB64(picked.key).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    try {
      var text = await Logic.loadPage(n, picked.key, root.AKTE);
      root.NP.session.set("akte_k", keyStr);
      if (n === 0) renderNote(text); else renderDossier(n, text, keyStr);
    } catch (e) { notFound(""); }
  }
  main();
})(typeof window !== "undefined" ? window : globalThis);
