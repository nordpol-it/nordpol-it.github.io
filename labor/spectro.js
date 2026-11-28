/* Spectrogram maths for the Nordpol-Labor. Pure functions, usable in browsers and in Node (tests). */
(function (root) {
  "use strict";
  var S = {};

  S.hann = function (n) {
    var w = new Float64Array(n);
    for (var i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
    return w;
  };

  /* iterative radix-2 FFT with precomputed tables */
  S.makeFFT = function (n) {
    var levels = Math.round(Math.log(n) / Math.LN2);
    if ((1 << levels) !== n) throw new Error("FFT size must be a power of two");
    var cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n);
    for (var i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    for (i = 0; i < n; i++) { var x = i, r = 0; for (var j = 0; j < levels; j++) { r = (r << 1) | (x & 1); x >>>= 1; } rev[i] = r; }
    return function (re, im) {
      var k, t, a, b, tre, tim;
      for (k = 0; k < n; k++) { var rk = rev[k]; if (rk > k) { t = re[k]; re[k] = re[rk]; re[rk] = t; t = im[k]; im[k] = im[rk]; im[rk] = t; } }
      for (var size = 2; size <= n; size <<= 1) {
        var half = size >>> 1, step = n / size;
        for (var i0 = 0; i0 < n; i0 += size) {
          for (var j0 = i0, kk = 0; j0 < i0 + half; j0++, kk += step) {
            a = j0; b = j0 + half;
            tre = re[b] * cos[kk] + im[b] * sin[kk];
            tim = -re[b] * sin[kk] + im[b] * cos[kk];
            re[b] = re[a] - tre; im[b] = im[a] - tim;
            re[a] += tre; im[a] += tim;
          }
        }
      }
    };
  };

  /* opts: nfft (2048), hopSec (0.01), maxHz (10000). Returns dB matrix, frame-major, bin 0 = 0 Hz. */
  S.prepare = function (n, sr, opts) {
    opts = opts || {};
    var nfft = opts.nfft || 2048, hop = Math.max(1, Math.round((opts.hopSec || 0.01) * sr)), maxHz = opts.maxHz || 10000;
    var bins = Math.min(nfft / 2, Math.floor(maxHz / (sr / nfft)) + 1);
    var frames = Math.max(0, Math.floor((n - nfft) / hop) + 1);
    return { nfft: nfft, hop: hop, bins: bins, frames: frames, sr: sr, binHz: sr / nfft };
  };

  S.computeRange = function (samples, p, out, f0, f1, ctx) {
    var re = ctx.re, im = ctx.im, w = ctx.w, fft = ctx.fft, nfft = p.nfft, bins = p.bins, scale = 2 / nfft;
    for (var f = f0; f < f1; f++) {
      var off = f * p.hop;
      for (var i = 0; i < nfft; i++) { re[i] = samples[off + i] * w[i]; im[i] = 0; }
      fft(re, im);
      var base = f * bins;
      for (var k = 0; k < bins; k++) out[base + k] = 20 * Math.log(Math.sqrt(re[k] * re[k] + im[k] * im[k]) * scale + 1e-9) / Math.LN10;
    }
  };

  S.compute = function (samples, sr, opts) {
    var p = S.prepare(samples.length, sr, opts);
    var ctx = { re: new Float64Array(p.nfft), im: new Float64Array(p.nfft), w: S.hann(p.nfft), fft: S.makeFFT(p.nfft) };
    var data = new Float32Array(p.frames * p.bins);
    S.computeRange(samples, p, data, 0, p.frames, ctx);
    p.data = data; return p;
  };

  S.computeAsync = function (samples, sr, opts, onProgress) {
    var p = S.prepare(samples.length, sr, opts);
    var ctx = { re: new Float64Array(p.nfft), im: new Float64Array(p.nfft), w: S.hann(p.nfft), fft: S.makeFFT(p.nfft) };
    var data = new Float32Array(p.frames * p.bins), f = 0, chunk = 150;
    return new Promise(function (resolve) {
      (function step() {
        var end = Math.min(p.frames, f + chunk);
        S.computeRange(samples, p, data, f, end, ctx); f = end;
        if (onProgress) onProgress(p.frames ? f / p.frames : 1);
        if (f < p.frames) setTimeout(step, 0); else { p.data = data; resolve(p); }
      })();
    });
  };

  /* dB range for colouring: hi = 99.95th percentile, lo = hi - span */
  S.autoRange = function (p, span) {
    var d = p.data, step = Math.max(1, Math.floor(d.length / 200000)), s = [];
    for (var i = 0; i < d.length; i += step) s.push(d[i]);
    s.sort(function (a, b) { return a - b; });
    var hi = s[Math.floor(s.length * 0.9995)] || 0;
    return { hi: hi, lo: hi - (span || 60) };
  };

  /* magma-like palette */
  var STOPS = [[0, 0, 4], [28, 16, 68], [79, 18, 123], [129, 37, 129], [181, 54, 122], [229, 80, 100], [251, 135, 97], [254, 194, 135], [252, 253, 191]];
  S.lut = (function () {
    var l = new Uint8Array(256 * 3);
    for (var i = 0; i < 256; i++) {
      var x = i / 255 * (STOPS.length - 1), a = Math.min(STOPS.length - 2, Math.floor(x)), t = x - a;
      for (var c = 0; c < 3; c++) l[i * 3 + c] = Math.round(STOPS[a][c] * (1 - t) + STOPS[a + 1][c] * t);
    }
    return l;
  })();

  /* RGBA image, width = frames, height = bins, row 0 = highest frequency */
  S.colorize = function (p, lo, hi) {
    var W = p.frames, H = p.bins, img = new Uint8ClampedArray(W * H * 4), d = p.data, lut = S.lut, span = hi - lo || 1;
    for (var f = 0; f < W; f++) {
      for (var k = 0; k < H; k++) {
        var v = (d[f * H + k] - lo) / span; v = v < 0 ? 0 : v > 1 ? 1 : v;
        var c = Math.round(v * 255) * 3, o = ((H - 1 - k) * W + f) * 4;
        img[o] = lut[c]; img[o + 1] = lut[c + 1]; img[o + 2] = lut[c + 2]; img[o + 3] = 255;
      }
    }
    return img;
  };

  root.NPSpectro = S;
  if (typeof module !== "undefined" && module.exports) module.exports = S;
})(typeof window !== "undefined" ? window : globalThis);
