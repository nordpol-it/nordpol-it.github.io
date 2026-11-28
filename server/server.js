/* Ruprechts Server – the interesting part happens in the developer console. */
(function (root) {
  "use strict";
  var P = root.__R || [];                    // base64 parts, filled by payload.js

  function b64(s) {                          // base64 -> UTF-8 string (browser and Node)
    var bin = atob(s), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(bytes);
  }
  function decodeMsg(parts) {                // -> { title, lines: [...] }
    var all = parts.map(b64);
    return { title: all[0], lines: all.slice(1) };
  }

  var S1 = "background:#111;color:#eee;font-size:16px;padding:4px";
  var S2 = "color:#e33;font-size:13px";
  var last = 0;

  function say() {
    var m = decodeMsg(P);
    console.info("[srv] Kohlevorrat: ok");
    console.info("[srv] Elfen ausgesperrt: 12/12");
    console.log("%c" + m.title, S1);
    console.log("%c" + m.lines.join("\n"), S2);
  }
  function sayThrottled() {
    var now = Date.now();
    if (now - last < 1000) return;           // clicks should not flood the console
    last = now; say();
  }

  if (typeof document !== "undefined") {
    say();
    setInterval(say, 10000);
    document.addEventListener("click", sayThrottled);
    document.addEventListener("touchstart", sayThrottled, { passive: true });
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { decodeMsg: decodeMsg, b64: b64 };
})(typeof window !== "undefined" ? window : globalThis);
