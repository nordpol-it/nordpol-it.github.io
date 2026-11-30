/* Shared helpers for all Nordpol pages. No external requests. Works in browsers and in Node (tests). */
(function (root) {
  "use strict";
  var NP = {};
  var subtle = (root.crypto && root.crypto.subtle) ? root.crypto.subtle : null;
  var enc = new TextEncoder(), dec = new TextDecoder();

  NP.b64u = function (s) {                       // base64 / base64url -> Uint8Array
    s = String(s).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  NP.toB64 = function (bytes) { var s = ""; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); };

  /* normalise a typed answer: trim, lowercase, umlauts -> ae/oe/ue, sz -> ss, strip everything but a-z0-9 */
  NP.normalize = function (s) {
    return String(s).normalize("NFC").trim().toLowerCase()
      .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
      .replace(/[^a-z0-9]/g, "");
  };

  NP.pbkdf2 = async function (password, saltB64, iterations, bits) {   // -> Uint8Array
    var key = await subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
    var bitsOut = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: NP.b64u(saltB64), iterations: iterations }, key, bits || 256);
    return new Uint8Array(bitsOut);
  };

  /* AES-GCM decrypt. keyBytes: Uint8Array (16/32 bytes). Returns string or throws. */
  NP.aesDecrypt = async function (keyBytes, ivB64, ctB64) {
    var k = await subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
    var pt = await subtle.decrypt({ name: "AES-GCM", iv: NP.b64u(ivB64) }, k, NP.b64u(ctB64));
    return dec.decode(pt);
  };

  /* storage with graceful fallback (private windows, blocked storage) */
  var mem = {};
  NP.store = {
    get: function (k) { try { var v = root.localStorage.getItem(k); return v === null ? (mem[k] === undefined ? null : mem[k]) : v; } catch (e) { return mem[k] === undefined ? null : mem[k]; } },
    set: function (k, v) { mem[k] = String(v); try { root.localStorage.setItem(k, String(v)); } catch (e) {} },
    del: function (k) { delete mem[k]; try { root.localStorage.removeItem(k); } catch (e) {} }
  };
  NP.session = {
    get: function (k) { try { return root.sessionStorage.getItem(k); } catch (e) { return mem["s:" + k] || null; } },
    set: function (k, v) { mem["s:" + k] = String(v); try { root.sessionStorage.setItem(k, String(v)); } catch (e) {} }
  };

  /* lockout: after `max` wrong tries the page locks for `seconds`. Returns {allowed, wait} */
  NP.lockout = {
    status: function (name, now) { var until = parseInt(NP.store.get("lock:" + name) || "0", 10); now = now || Date.now(); return until > now ? { allowed: false, wait: Math.ceil((until - now) / 1000) } : { allowed: true, wait: 0 }; },
    fail: function (name, max, seconds, now) {
      now = now || Date.now();
      var n = parseInt(NP.store.get("fails:" + name) || "0", 10) + 1;
      if (n >= max) { NP.store.set("lock:" + name, now + seconds * 1000); NP.store.set("fails:" + name, 0); return { locked: true, wait: seconds }; }
      NP.store.set("fails:" + name, n); return { locked: false, left: max - n };
    },
    ok: function (name) { NP.store.set("fails:" + name, 0); }
  };

  root.NP = NP;
  if (typeof module !== "undefined" && module.exports) module.exports = NP;
})(typeof window !== "undefined" ? window : globalThis);
