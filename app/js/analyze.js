// Erkennt auf einer Notenseite (auch Scans/Handyfotos) die Notenzeilen (5-Linien-Systeme).
// Ergebnis pro Seite: Lage jeder Notenzeile, Schräglage der Seite, ob darunter Text (Liedtext)
// steht, Taktstriche und wie benachbarte Notenzeilen miteinander verbunden sind.
// Alle Koordinaten sind "entzerrt": v = y - x * t - d(x)  (t = Steigung der Notenlinien,
// d(x) = zusätzliche Verschiebung je Notenzeile, z. B. bei gewölbt fotografierten Seiten).

export const ANALYSIS_VERSION = 7;
export const ANALYSIS_WIDTH = 1400;
export const KNOT = 50; // Abstand der Stützstellen für d(x) in Pixeln

/** Zusätzliche senkrechte Verschiebung einer Notenzeile an Stelle x (für gewölbte Seiten). */
export function lineOffset(st, x, kn = KNOT) {
  const d = st.d;
  if (!d || !d.length) return 0;
  const f = Math.max(0, Math.min(d.length - 1, x / kn));
  const j = Math.min(d.length - 2, Math.floor(f));
  if (j < 0) return d[0];
  return d[j] + (d[j + 1] - d[j]) * (f - j);
}

export function analyzeCanvas(canvas) {
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8Array(w * h);
  for (let i = 0, j = 0, n = w * h; i < n; i++, j += 4) {
    gray[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  }
  return analyzeGray(gray, w, h);
}

export function analyzeGray(gray, w, h) {
  const dark = binarize(gray, w, h);
  const hm = longRuns(dark, w, h, Math.max(20, Math.round(w * 0.016)));
  const t = estimateSkew(hm, w, h);
  const { prof, off } = profile(hm, w, h, t);
  const peaks = findPeaks(prof, off, w);
  let staves = filterStaves(findStaves(peaks, w));
  for (const st of staves) {
    st.d = trackStaff(st, hm, w, h, t);
    measureExtent(st, hm, dark, w, h, t);
  }
  // echte Notenzeilen sind breit (schließt z. B. Bedien-Symbole in Handy-Screenshots aus)
  staves = staves.filter((st) => st.x1 - st.x0 > Math.max(8 * st.s, 0.18 * w) && st.cov >= 0.5).sort((a, b) => a.top - b.top);
  // überlappende Treffer (doppelt erkannt) -> den breiteren behalten
  const kept = [];
  for (const st of staves) {
    const prev = kept[kept.length - 1];
    if (prev && st.top < prev.bottom + Math.min(prev.s, st.s)) {
      if (st.x1 - st.x0 > prev.x1 - prev.x0) kept[kept.length - 1] = st;
      continue;
    }
    kept.push(st);
  }
  staves = kept;
  for (let i = 0; i < staves.length; i++) {
    staves[i].lyr = detectLyrics(staves[i], staves[i + 1], dark, w, h, t);
    staves[i].bars = findBarlines(staves[i], dark, w, h, t);
  }
  for (let i = 0; i < staves.length; i++) {
    try {
      staves[i].notes = assignParts(staves[i], findHeads(staves[i], staves[i - 1], staves[i + 1], dark, w, h, t));
    } catch (err) {
      staves[i].notes = [];
    }
  }
  const pairs = [];
  for (let i = 0; i + 1 < staves.length; i++) pairs.push(pairInfo(staves[i], staves[i + 1], dark, w, h, t));

  const r1 = (x) => Math.round(x * 10) / 10;
  return {
    w, h, kn: KNOT,
    t: Math.round(t * 1e5) / 1e5,
    staves: staves.map((st) => ({
      top: r1(st.top), bottom: r1(st.bottom), s: r1(st.s),
      x0: Math.round(st.x0), x1: Math.round(st.x1),
      lyr: st.lyr, bars: st.bars.map((x) => Math.round(x)),
      d: st.d ? st.d.map(r1) : null,
      cov: Math.round(st.cov * 100) / 100,
      notes: st.notes || [],
    })),
    pairs: pairs.map((p) => ({ left: p.left, bars: p.bars, gap: r1(p.gap), lr: Math.round(p.lr * 100) / 100 })),
  };
}

/* ---------- Schwarz/Weiß mit örtlicher Papierhelligkeit (robust gegen Schatten) ---------- */
function binarize(gray, w, h) {
  const B = 32, bw = Math.ceil(w / B), bh = Math.ceil(h / B);
  const paper = new Float32Array(bw * bh);
  const hist = new Uint32Array(256);
  for (let by = 0; by < bh; by++) {
    const y0 = by * B, y1 = Math.min(h, y0 + B);
    for (let bx = 0; bx < bw; bx++) {
      const x0 = bx * B, x1 = Math.min(w, x0 + B);
      hist.fill(0);
      let cnt = 0;
      for (let y = y0; y < y1; y += 2) {
        let i = y * w + x0;
        for (let x = x0; x < x1; x += 2, i += 2) { hist[gray[i]]++; cnt++; }
      }
      const target = cnt * 0.9;
      let acc = 0, v = 0;
      for (; v < 255; v++) { acc += hist[v]; if (acc >= target) break; }
      paper[by * bw + bx] = v;
    }
  }
  // 3x3-Maximum: Blöcke voller Druckerschwärze bekommen die Papierhelligkeit der Nachbarn
  const pm = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = by + dy;
        if (yy < 0 || yy >= bh) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = bx + dx;
          if (xx < 0 || xx >= bw) continue;
          const v = paper[yy * bw + xx];
          if (v > m) m = v;
        }
      }
      pm[by * bw + bx] = m;
    }
  }
  const cx0 = new Int32Array(w), cx1 = new Int32Array(w), cwx = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const fx = (x + 0.5) / B - 0.5;
    let a = Math.floor(fx);
    const wx = Math.min(1, Math.max(0, fx - a));
    let b = a + 1;
    a = Math.min(bw - 1, Math.max(0, a));
    b = Math.min(bw - 1, Math.max(0, b));
    cx0[x] = a; cx1[x] = b; cwx[x] = wx;
  }
  const dark = new Uint8Array(w * h);
  const rowP = new Float32Array(bw);
  for (let y = 0; y < h; y++) {
    const fy = (y + 0.5) / B - 0.5;
    let a = Math.floor(fy);
    const wy = Math.min(1, Math.max(0, fy - a));
    let b = a + 1;
    a = Math.min(bh - 1, Math.max(0, a));
    b = Math.min(bh - 1, Math.max(0, b));
    for (let bx = 0; bx < bw; bx++) rowP[bx] = pm[a * bw + bx] * (1 - wy) + pm[b * bw + bx] * wy;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const p = rowP[cx0[x]] * (1 - cwx[x]) + rowP[cx1[x]] * cwx[x];
      const thr = Math.min(p * 0.72, 200);
      dark[row + x] = gray[row + x] < thr ? 1 : 0;
    }
  }
  return dark;
}

/* ---------- nur lange waagerechte Striche behalten (Notenlinien) ---------- */
function longRuns(dark, w, h, minLen) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let x = 0;
    while (x < w) {
      if (!dark[row + x]) { x++; continue; }
      let e = x + 1;
      while (e < w && (dark[row + e] || (e + 1 < w && dark[row + e + 1]))) e++;
      if (e - x >= minLen) out.fill(1, row + x, row + e);
      x = e;
    }
  }
  return out;
}

/* ---------- Schräglage schätzen: Winkel mit den schärfsten Linien-Spitzen ---------- */
function estimateSkew(hm, w, h) {
  let n = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x += 3) if (hm[row + x]) n++;
  }
  if (n < 200) return 0;
  const step = Math.max(1, Math.floor(n / 150000));
  const cap = Math.ceil(n / step) + 1;
  const xs = new Float32Array(cap), ys = new Float32Array(cap);
  let k = 0, c = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x += 3) {
      if (hm[row + x] && c++ % step === 0 && k < cap) { xs[k] = x; ys[k] = y; k++; }
    }
  }
  const maxShift = Math.ceil(w * Math.tan((5 * Math.PI) / 180)) + 2;
  const prof = new Float32Array(h + 2 * maxShift + 2);
  const score = (t) => {
    prof.fill(0);
    for (let i = 0; i < k; i++) prof[(ys[i] - xs[i] * t + maxShift + 0.5) | 0]++;
    let s = 0;
    for (let i = 0; i < prof.length; i++) s += prof[i] * prof[i];
    return s;
  };
  const rad = (a) => Math.tan((a * Math.PI) / 180);
  let bestA = 0, bestS = -1;
  for (let a = -4; a <= 4.0001; a += 0.25) {
    const s = score(rad(a));
    if (s > bestS) { bestS = s; bestA = a; }
  }
  let fineA = bestA;
  for (let a = bestA - 0.25; a <= bestA + 0.2501; a += 0.025) {
    const s = score(rad(a));
    if (s > bestS) { bestS = s; fineA = a; }
  }
  return rad(fineA);
}

function profile(hm, w, h, t) {
  const off = Math.ceil(w * Math.abs(t)) + 2;
  const prof = new Float32Array(h + 2 * off + 2);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) if (hm[row + x]) prof[(y - x * t + off + 0.5) | 0]++;
  }
  return { prof, off };
}

function findPeaks(prof, off, w) {
  const n = prof.length, S = new Float32Array(n);
  for (let i = 1; i < n - 1; i++) S[i] = prof[i - 1] + prof[i] + prof[i + 1];
  const minStr = 0.08 * w;
  const peaks = [];
  for (let i = 2; i < n - 2; i++) {
    const v = S[i];
    if (v < minStr) continue;
    if (v >= S[i - 1] && v >= S[i - 2] && v > S[i + 1] && v > S[i + 2]) {
      let sw = 0, sy = 0;
      for (let k = -2; k <= 2; k++) { sw += prof[i + k]; sy += prof[i + k] * (i + k); }
      peaks.push({ v: sy / sw - off, str: v });
    }
  }
  return peaks;
}

/* ---------- je 5 gleichmäßig verteilte Linien = eine Notenzeile ---------- */
// Zwei Durchgänge: erst nur eindeutige Notenzeilen (ergibt den typischen Linienabstand der Seite),
// dann alle – aber nur noch mit passendem Linienabstand. Verhindert "Zeilen" aus Linien verschiedener Systeme.
function findStaves(peaks, w) {
  const sMin = Math.max(4, 0.004 * w), sMax = 0.04 * w;
  const strict = groupStaves(peaks, sMin, sMax, 0.5);
  if (!strict.length) return groupStaves(peaks, sMin, sMax, 0.3);
  const ss = strict.map((s) => s.s).sort((a, b) => a - b);
  const med = ss[Math.floor(ss.length / 2)];
  return groupStaves(peaks, Math.max(4, 0.55 * med), 1.6 * med, 0.3);
}

function groupStaves(peaks, sMin, sMax, minRatio) {
  const used = new Uint8Array(peaks.length);
  const staves = [];
  for (let i = 0; i < peaks.length; i++) {
    if (used[i]) continue;
    let found = null;
    for (let j = i + 1; j < peaks.length && j <= i + 3 && !found; j++) {
      if (used[j]) continue;
      const s0 = peaks[j].v - peaks[i].v;
      if (s0 < sMin) continue;
      if (s0 > sMax) break;
      const idx = [i, j];
      let s = s0, ok = true;
      for (let k = 2; k <= 4; k++) {
        const target = peaks[idx[k - 1]].v + s;
        const tol = Math.max(1.5, 0.2 * s);
        let best = -1, bestD = tol;
        for (let m = idx[k - 1] + 1; m < peaks.length; m++) {
          const d = peaks[m].v - target;
          if (d > tol) break;
          if (!used[m] && Math.abs(d) <= bestD) { bestD = Math.abs(d); best = m; }
        }
        if (best < 0) { ok = false; break; }
        idx.push(best);
        s = (peaks[best].v - peaks[i].v) / k;
      }
      if (!ok) continue;
      const ys = idx.map((m) => peaks[m].v);
      const strs = idx.map((m) => peaks[m].str);
      const sf = (ys[4] - ys[0]) / 4;
      let maxRes = 0;
      for (let k = 0; k < 5; k++) maxRes = Math.max(maxRes, Math.abs(ys[k] - (ys[0] + k * sf)));
      if (maxRes > 0.22 * sf) continue;
      if (Math.min(...strs) < minRatio * Math.max(...strs)) continue;
      found = { idx, ys, s: sf };
    }
    if (found) {
      for (const m of found.idx) used[m] = 1;
      staves.push({ lines: found.ys, top: found.ys[0], bottom: found.ys[4], s: found.s });
    }
  }
  return staves;
}

function filterStaves(staves) {
  if (!staves.length) return staves;
  const ss = staves.map((s) => s.s).sort((a, b) => a - b);
  const med = ss[Math.floor(ss.length / 2)];
  return staves.filter((s) => s.s >= 0.55 * med && s.s <= 1.8 * med);
}

/* ---------- Notenzeile von links nach rechts verfolgen (gewölbte/verzogene Seiten) ---------- */
// Ergebnis: Verschiebung d an jeder Stützstelle (alle KNOT Pixel), relativ zur geraden Linie.
function trackStaff(st, hm, w, h, t) {
  const n = Math.ceil(w / KNOT) + 1;
  const s = st.s, step = Math.max(1, 0.25 * s), range = Math.max(4, 2.5 * s);
  const score = (j, d) => {
    const xa = Math.max(0, Math.round(j * KNOT - KNOT / 2)), xb = Math.min(w, Math.round(j * KNOT + KNOT / 2));
    if (xb <= xa) return 0;
    let sc = 0;
    for (let x = xa; x < xb; x++) {
      for (let k = 0; k < 5; k++) {
        const y = Math.round(st.lines[k] + x * t + d);
        if (y > 0 && y < h && hm[y * w + x]) sc++;
      }
    }
    return sc / ((xb - xa) * 5);
  };
  const best = (j, center, stp) => {
    const cand = [];
    for (let d = center - stp; d <= center + stp + 1e-6; d += 0.5) {
      if (Math.abs(d) <= range) cand.push([d, score(j, d)]);
    }
    if (!cand.length) return [center, 0];
    const mx = Math.max(...cand.map((c) => c[1]));
    const top = cand.filter((c) => c[1] >= 0.97 * mx); // Mitte eines Plateaus nehmen
    return [top.reduce((a, c) => a + c[0], 0) / top.length, mx];
  };
  let j0 = 0, s0 = -1;
  for (let j = 0; j < n; j++) { const sc = score(j, 0); if (sc > s0) { s0 = sc; j0 = j; } }
  if (s0 < 0.3) return null;
  const d = new Array(n).fill(0);
  d[j0] = best(j0, 0, step)[0];
  // vom besten Streifen aus nach links und rechts; wo die Linien verdeckt sind (Schlüssel,
  // Vorzeichen, dichte Noten), läuft die Linie in ihrer bisherigen Richtung weiter
  const walk = (from, to, dir) => {
    let weak = 0;
    for (let j = from; j !== to; j += dir) {
      const p1 = d[j - dir];
      const j2 = j - 2 * dir;
      const p2 = j2 >= 0 && j2 < n ? d[j2] : p1;
      const trend = Math.max(-step, Math.min(step, p1 - p2));
      const center = Math.max(-range, Math.min(range, p1 + trend));
      const [bd, bs] = best(j, center, Math.min(0.6 * s, step * (1 + 0.5 * weak)));
      if (bs >= 0.3) { d[j] = bd; weak = 0; } else { d[j] = center; weak++; }
    }
  };
  walk(j0 - 1, -1, -1);
  walk(j0 + 1, n, 1);
  if (d.every((v) => Math.abs(v) < 0.75)) return null; // praktisch gerade
  return d;
}

/* ---------- linker/rechter Rand einer Notenzeile ---------- */
function measureExtent(st, hm, dark, w, h, t) {
  // Lücken (z. B. Schlüssel + Vorzeichen + Taktart) werden überbrückt, solange dort etwas
  // auf den Linien steht; nur echte Leerräume (> 2 Linienabstände) trennen.
  const gapMax = Math.max(4, 2 * st.s), bridgeMax = 14 * st.s;
  let bestB = 0, bestE = -1, curB = -1, curE = -1, empty = 0, maxEmpty = 0;
  const strong4 = new Uint8Array(w);
  for (let x = 0; x < w; x++) {
    let c = 0, d = 0, light = 0;
    const o = x * t + lineOffset(st, x);
    for (let k = 0; k < 5; k++) {
      const y = Math.round(st.lines[k] + o);
      if (y < 1 || y >= h - 1) continue;
      const i = y * w + x;
      if (hm[i] || hm[i - w] || hm[i + w]) c++;
      if (dark[i] || dark[i - w] || dark[i + w]) d++;
      if (k < 4) {
        const ym = Math.round((st.lines[k] + st.lines[k + 1]) / 2 + o);
        if (ym > 0 && ym < h && !dark[ym * w + x]) light++;
      }
    }
    if (d >= 4 && light >= 2) strong4[x] = 1;
    // blass gedruckte Linien zerfallen in Stücke: dann zählt "fast alle 5 Linien dunkel" –
    // aber nicht bei durchgehend schwarzen Senkrechten (Klammer, Systemstrich)
    if (c >= 3 || (d >= 4 && light >= 2)) {
      if (curB >= 0 && x - curE <= bridgeMax && maxEmpty <= gapMax) curE = x;
      else { curB = x; curE = x; }
      if (curE - curB > bestE - bestB) { bestB = curB; bestE = curE; }
      empty = 0; maxEmpty = 0;
    } else {
      empty = d <= 1 ? empty + 1 : 0;
      if (empty > maxEmpty) maxEmpty = empty;
    }
  }
  st.x0 = bestB;
  st.x1 = Math.max(bestB, bestE);
  // Anteil der Spalten, in denen (fast) alle 5 Linien zu sehen sind: bei Notenzeilen hoch,
  // bei zufällig gleichmäßig verteilten Textzeilen niedrig
  let n4 = 0;
  for (let x = st.x0; x <= st.x1; x++) n4 += strong4[x];
  st.cov = n4 / Math.max(1, st.x1 - st.x0 + 1);
}

/* ---------- steht unter der Notenzeile Liedtext? (viele Hell/Dunkel-Wechsel pro Zeile) ---------- */
function detectLyrics(st, next, dark, w, h, t) {
  const s = st.s;
  const vStart = st.bottom + 1.0 * s;
  let vEnd = st.bottom + 7 * s;
  if (next) vEnd = Math.min(vEnd, next.top - 1.0 * s);
  const x0 = Math.max(0, Math.round(st.x0 + 2 * s)), x1 = Math.min(w - 1, Math.round(st.x1));
  const width = x1 - x0;
  if (width < 20 || vEnd - vStart < s) return false;
  const need = width / 30;
  const o = new Float32Array(x1 - x0 + 1);
  for (let x = x0; x <= x1; x++) o[x - x0] = x * t + lineOffset(st, x);
  let run = 0, miss = 0, bestRun = 0;
  for (let v = Math.round(vStart); v <= vEnd; v++) {
    let trans = 0, prev = 0, cnt = 0;
    for (let x = x0; x <= x1; x++) {
      const y = Math.round(v + o[x - x0]);
      if (y < 0 || y >= h) { prev = 0; continue; }
      const d = dark[y * w + x];
      if (d && !prev) trans++;
      prev = d;
      cnt += d;
    }
    // Textzeile: viele Wechsel – oder (fette/verschwommene Schrift) viel Schwarz und einige Wechsel
    const textLike = trans >= need || (cnt >= 0.3 * width && trans >= 0.5 * need);
    if (textLike) { run += 1 + miss; miss = 0; if (run > bestRun) bestRun = run; }
    else if (run > 0 && miss === 0) miss = 1;
    else { run = 0; miss = 0; }
  }
  return bestRun >= Math.max(3, 0.5 * s);
}

/* ---------- Taktstriche innerhalb einer Notenzeile (für das Aufteilen beim Vergrößern) ---------- */
function findBarlines(st, dark, w, h, t) {
  const s = st.s, out = [];
  const vA = st.top + 0.15 * s, vB = st.bottom - 0.15 * s;
  const xA = Math.max(1, Math.round(st.x0 + 1.5 * s)), xB = Math.min(w - 2, Math.round(st.x1 + 0.5 * s));
  let runB = -1;
  const flush = (end) => {
    if (runB < 0) return;
    const wd = end - runB + 1;
    if (wd <= 1.2 * s + 2) {
      const c = (runB + end) / 2;
      if (!out.length || c - out[out.length - 1] > 1.2 * s) out.push(c);
    }
    runB = -1;
  };
  const darkAt = (x, y) => y >= 0 && y < h && (dark[y * w + x] === 1 || dark[y * w + x - 1] === 1 || dark[y * w + x + 1] === 1);
  for (let x = xA; x <= xB; x++) {
    let rows = 0, hit = 0;
    const o = x * t + lineOffset(st, x);
    for (let v = vA; v <= vB; v += 1) {
      const y = Math.round(v + o);
      if (y < 0 || y >= h) continue;
      rows++;
      const i = y * w + x;
      if (dark[i] || dark[i - 1] || dark[i + 1]) hit++;
    }
    // Taktstriche enden an der Notenzeile; Notenhälse ragen meist darüber hinaus
    const beyond = darkAt(x, Math.round(st.top - 0.7 * s + o)) || darkAt(x, Math.round(st.bottom + 0.7 * s + o));
    if (rows > 0 && hit >= 0.94 * rows && !beyond) { if (runB < 0) runB = x; }
    else flush(x - 1);
  }
  flush(xB);
  return out;
}

/* ---------- Verbindung zwischen zwei benachbarten Notenzeilen ---------- */
// left: am Zeilenanfang durch Systemstrich/Klammer verbunden (=> gleiches System)
// bars: Anzahl Taktstriche, die durch die Lücke gehen (=> Klavier o.ä., Chorzeilen haben dort Liedtext)
function pairInfo(A, B, dark, w, h, t) {
  const s = (A.s + B.s) / 2;
  const gap = (B.top - A.bottom) / s;
  const vA = A.bottom + 0.4 * s, vB = B.top - 0.4 * s;
  if (vB <= vA) return { left: true, bars: 0, gap };
  const xs = Math.min(A.x0, B.x0);

  const xa = Math.max(1, Math.round(xs - 3 * s)), xb = Math.min(w - 2, Math.round(Math.max(A.x0, B.x0) + 1.5 * s));
  const xc = (xa + xb) / 2;
  const oc = (lineOffset(A, xc) + lineOffset(B, xc)) / 2;
  let rows = 0, hit = 0;
  for (let v = vA; v <= vB; v += 1) {
    rows++;
    for (let x = xa; x <= xb; x++) {
      const y = Math.round(v + x * t + oc);
      if (y >= 0 && y < h && dark[y * w + x]) { hit++; break; }
    }
  }
  const left = rows > 0 && hit >= 0.9 * rows;

  let bars = 0, inRun = false, runEnd = -1e9;
  const xEnd = Math.min(w - 2, Math.round(Math.min(A.x1, B.x1) - 1.0 * s));
  for (let x = Math.max(1, Math.round(xs + 3 * s)); x <= xEnd; x++) {
    let r = 0, k = 0;
    const ya = Math.round(vA + x * t + lineOffset(A, x)), yb = Math.round(vB + x * t + lineOffset(B, x));
    for (let y = ya; y <= yb; y++) {
      if (y < 0 || y >= h) continue;
      r++;
      const i = y * w + x;
      if (dark[i] || dark[i - 1] || dark[i + 1]) k++;
    }
    if (r > 0 && k >= 0.95 * r) {
      if (!inRun) { if (x - runEnd > 1.0 * s) bars++; inRun = true; }
      runEnd = x;
    } else inRun = false;
  }
  return { left, bars, gap, lr: rows ? hit / rows : 0 };
}

/* ---------- Notenköpfe finden (für geteilte Stimmen wie Bass 1 / Bass 2) ---------- */
// Vorgehen: Ausschnitt der Notenzeile gerade rücken, Notenlinien entfernen, Löcher füllen
// (halbe Noten), dann bleiben nach dem "Abtragen" der Ränder nur die dicken Flecken übrig:
// die Notenköpfe. Danach wird zu jedem Kopf der Hals gesucht (rechts nach oben / links nach unten).
function findHeads(st, prev, next, dark, w, h, t) {
  const s = st.s;
  const vA = Math.round(Math.max(prev ? (prev.bottom + st.top) / 2 : st.top - 5 * s, st.top - 4.5 * s));
  const vB = Math.round(Math.min(next ? (st.bottom + next.top) / 2 : st.bottom + 5 * s, st.bottom + 4.5 * s));
  const xA = Math.max(0, Math.round(st.x0 + 2.5 * s)), xB = Math.min(w - 1, Math.round(st.x1));
  const C = xB - xA + 1, R = vB - vA + 1, N = R * C;
  if (C < 10 || R < 10) return [];
  const off = new Float32Array(C);
  for (let c = 0; c < C; c++) off[c] = (xA + c) * t + lineOffset(st, xA + c);
  const orig = new Uint8Array(N);
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const y = Math.round(vA + r + off[c]);
      if (y >= 0 && y < h) orig[r * C + c] = dark[y * w + xA + c];
    }
  }
  // 1) Notenlinien entfernen, wo darüber und darunter hell ist
  const L = orig.slice();
  const lt = Math.max(1, Math.round(0.12 * s));
  for (let k = 0; k < 5; k++) {
    const lr = Math.round(st.top + k * s - vA);
    const up = lr - lt - 1, dn = lr + lt + 1;
    if (up < 0 || dn >= R) continue;
    for (let c = 0; c < C; c++) {
      if (!orig[up * C + c] && !orig[dn * C + c]) for (let r = lr - lt; r <= lr + lt; r++) L[r * C + c] = 0;
    }
  }
  // 2) Löcher füllen (offene Notenköpfe werden zu vollen)
  const outside = new Uint8Array(N);
  const stack = [];
  for (let c = 0; c < C; c++) stack.push(c, (R - 1) * C + c);
  for (let r = 0; r < R; r++) stack.push(r * C, r * C + C - 1);
  while (stack.length) {
    const p = stack.pop();
    if (outside[p] || L[p]) continue;
    outside[p] = 1;
    const c = p % C;
    if (p >= C) stack.push(p - C);
    if (p < N - C) stack.push(p + C);
    if (c > 0) stack.push(p - 1);
    if (c < C - 1) stack.push(p + 1);
  }
  // 3) Abstand jedes dunklen Punkts zum Rand (Chamfer-Abstandstransformation)
  const D = new Float32Array(N);
  for (let p = 0; p < N; p++) D[p] = L[p] || !outside[p] ? 1e9 : 0;
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const p = r * C + c;
      if (!D[p]) continue;
      let m = D[p];
      if (c > 0) m = Math.min(m, D[p - 1] + 1);
      if (r > 0) {
        m = Math.min(m, D[p - C] + 1);
        if (c > 0) m = Math.min(m, D[p - C - 1] + 1.414);
        if (c < C - 1) m = Math.min(m, D[p - C + 1] + 1.414);
      }
      D[p] = m;
    }
  }
  for (let r = R - 1; r >= 0; r--) {
    for (let c = C - 1; c >= 0; c--) {
      const p = r * C + c;
      if (!D[p]) continue;
      let m = D[p];
      if (c < C - 1) m = Math.min(m, D[p + 1] + 1);
      if (r < R - 1) {
        m = Math.min(m, D[p + C] + 1);
        if (c < C - 1) m = Math.min(m, D[p + C + 1] + 1.414);
        if (c > 0) m = Math.min(m, D[p + C - 1] + 1.414);
      }
      D[p] = m;
    }
  }
  // 4) zusammenhängende dicke Flecken = Kandidaten für Notenköpfe
  const rad = 0.3 * s;
  const lab = new Uint8Array(N);
  const heads = [];
  for (let p0 = 0; p0 < N; p0++) {
    if (D[p0] <= rad || lab[p0]) continue;
    let n = 0, sx = 0, sy = 0, x0 = C, x1 = 0, y0 = R, y1 = 0, mx = 0;
    stack.push(p0);
    lab[p0] = 1;
    while (stack.length) {
      const u = stack.pop();
      const r = (u / C) | 0, c = u - r * C;
      n++; sx += c; sy += r;
      if (c < x0) x0 = c; if (c > x1) x1 = c; if (r < y0) y0 = r; if (r > y1) y1 = r;
      if (D[u] > mx) mx = D[u];
      if (c > 0 && !lab[u - 1] && D[u - 1] > rad) { lab[u - 1] = 1; stack.push(u - 1); }
      if (c < C - 1 && !lab[u + 1] && D[u + 1] > rad) { lab[u + 1] = 1; stack.push(u + 1); }
      if (r > 0 && !lab[u - C] && D[u - C] > rad) { lab[u - C] = 1; stack.push(u - C); }
      if (r < R - 1 && !lab[u + C] && D[u + C] > rad) { lab[u + C] = 1; stack.push(u + C); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (mx < 0.42 * s || mx > 0.85 * s || bw < 0.45 * s || bw > 1.25 * s || bh < 0.3 * s || bh > 1.0 * s) continue;
    heads.push({ x: xA + sx / n, v: vA + sy / n });
  }
  // 5) Hals zu jedem Kopf: rechts nach oben (obere Stimme) oder links nach unten (untere Stimme)
  const O = (x, v) => {
    const c = Math.round(x) - xA, r = Math.round(v) - vA;
    return c >= 0 && c < C && r >= 0 && r < R && orig[r * C + c] === 1;
  };
  const runLen = (x, v, dir) => {
    let n = 0, miss = 0;
    for (let k = 0; k < 9 * s; k++) {
      if (O(x, v + dir * k)) { n = k; miss = 0; } else if (++miss > 1) break;
    }
    return n;
  };
  const out = [];
  for (const hd of heads) {
    let bu = 0, bux = 0, bd = 0, bdx = 0;
    for (let dx = 0.3 * s; dx <= 0.85 * s; dx += 1) {
      const lu = runLen(hd.x + dx, hd.v - 0.1 * s, -1);
      if (lu > bu) { bu = lu; bux = hd.x + dx; }
      const ld = runLen(hd.x - dx, hd.v + 0.1 * s, 1);
      if (ld > bd) { bd = ld; bdx = hd.x - dx; }
    }
    const minStem = 2.4 * s;
    if (bu >= minStem && bd >= minStem) out.push({ x: hd.x, v: hd.v, dir: 2, sx: hd.x }); // Kopf mit zwei Hälsen (beide Stimmen)
    else if (bu >= minStem) out.push({ x: hd.x, v: hd.v, dir: 1, sx: bux });
    else if (bd >= minStem) out.push({ x: hd.x, v: hd.v, dir: -1, sx: bdx });
  }
  return out;
}

// Teilt die Köpfe den Stimmen zu – nur in Takten, in denen sich die Stimme wirklich teilt.
// Ergebnis: [[x, v, teil], ...]  teil 1 = obere Stimme, 2 = untere Stimme, 0 = beide (unisono)
function assignParts(st, heads) {
  const s = st.s;
  const groups = [];
  for (const hd of heads.slice().sort((a, b) => a.sx - b.sx)) {
    const g = hd.dir === 2 ? null : groups.find((q) => q[0].dir === hd.dir && Math.abs(q[0].sx - hd.sx) <= 0.3 * s);
    if (g) g.push(hd); else groups.push([hd]);
  }
  const bounds = [st.x0, ...(st.bars || []), st.x1 + 1];
  const notes = [];
  for (let m = 0; m + 1 < bounds.length; m++) {
    const gs = groups.filter((g) => g[0].x >= bounds[m] && g[0].x < bounds[m + 1]);
    if (!gs.length) continue;
    const singles = gs.filter((g) => g.length === 1), chords = gs.filter((g) => g.length >= 2);
    const ups = singles.filter((g) => g[0].dir === 1), downs = singles.filter((g) => g[0].dir === -1);
    // zwei Stimmen mit eigenen Hälsen (oben/unten gleichzeitig) – oder Akkorde (geteilt an einem Hals)
    const twoVoice = singles.some((g) => g[0].dir === 2) || ups.some((u) => downs.some((d) => Math.abs(u[0].x - d[0].x) <= 1.0 * s));
    if (!twoVoice && !chords.length) continue;
    for (const g of chords) {
      g.sort((a, b) => a.v - b.v);
      notes.push([g[0].x, g[0].v, 1], [g[g.length - 1].x, g[g.length - 1].v, 2]);
      for (const hd of g.slice(1, -1)) notes.push([hd.x, hd.v, 0]);
    }
    for (const [hd] of singles) notes.push([hd.x, hd.v, !twoVoice || hd.dir === 2 ? 0 : hd.dir === 1 ? 1 : 2]);
  }
  return notes.map(([x, v, p]) => [Math.round(x), Math.round(v * 10) / 10, p]);
}

// nur für Tests/Fehlersuche
export const _debug = { binarize, longRuns, estimateSkew, profile, findPeaks, findStaves, groupStaves, filterStaves, trackStaff, findHeads, assignParts, measureExtent, detectLyrics, findBarlines, pairInfo };
