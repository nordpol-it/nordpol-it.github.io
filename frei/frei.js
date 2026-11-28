(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function show(p) {
    $("answers").classList.add("hidden"); $("fail").classList.add("hidden");
    $("free").classList.remove("hidden");
    $("h1").textContent = p.head[0]; $("h2").textContent = p.head[1];
    $("intro").textContent = p.intro; $("oh").textContent = p.ruprecht; $("off").textContent = p.offline;
    var lines = p.letter.split("\n"), sig = "", body = lines;
    for (var i = lines.length - 1; i >= 0; i--) if (/^Dein\s/.test(lines[i].trim())) { sig = lines[i].trim(); body = lines.slice(0, i); break; }
    var el = $("letter"); el.textContent = body.join("\n").replace(/\s+$/, "");
    if (sig) { var s = document.createElement("span"); s.className = "sig"; s.textContent = sig; el.appendChild(s); }
    $("codelabel").textContent = p.codeword_label;
    $("codeword").textContent = p.codeword;
    $("handover").textContent = p.handover;
  }
  async function openFree() {
    var p = await NPFlow.openFrei();
    if (p) { show(p); return; }
    if (NPFlow.answersDone()) { NPFlow.clearAnswers(); $("fail").classList.remove("hidden"); }
    $("answers").classList.remove("hidden");
    NPFlow.renderQuestions($("questions"), openFree);
  }
  NPFlow.requireLogin(function () { $("app").classList.remove("hidden"); openFree(); });
})();
