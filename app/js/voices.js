// Stimmen, Systeme (zusammengehörende Notenzeilen) und die Frage: welche Zeile ist "meine"?

export const VOICES = [
  { id: 'S', name: 'Sopran', color: '#d64561' },
  { id: 'A', name: 'Alt', color: '#d9791a' },
  { id: 'T', name: 'Tenor', color: '#2e9a57' },
  { id: 'B', name: 'Bass', color: '#2f6fd6' },
];

export const voiceById = (id) => VOICES.find((v) => v.id === id) || VOICES[3];

/** Teilt die Notenzeilen einer Seite in Systeme auf. Rückgabe: [[staffIndex, ...], ...] */
export function buildSystems(an, forceSize = 0) {
  const n = an.staves.length;
  if (!n) return [];
  const systems = [];
  if (forceSize > 0) {
    for (let i = 0; i < n; i += forceSize) systems.push(range(i, Math.min(n, i + forceSize)));
    return systems;
  }
  const pairs = an.pairs;
  // gleiches System: am Zeilenanfang verbunden ODER Taktstriche gehen durch (Klavier-Akkolade)
  const joined = (p) => p.left || p.bars >= 1;
  const anyLeft = pairs.some(joined);
  const split = anyLeft || n < 3 ? pairs.map((p) => !joined(p)) : gapSplit(pairs);
  let cur = [0];
  for (let i = 0; i < n - 1; i++) {
    if (split[i]) { systems.push(cur); cur = [i + 1]; } else cur.push(i + 1);
  }
  systems.push(cur);
  return systems;
}

// Ersatz, wenn keine Systemstriche erkannt wurden: an den deutlich größeren Abständen trennen
function gapSplit(pairs) {
  const gaps = pairs.map((p) => p.gap);
  const sorted = [...gaps].sort((a, b) => a - b);
  let bestRatio = 1, thr = Infinity;
  for (let i = 0; i + 1 < sorted.length; i++) {
    const r = sorted[i + 1] / Math.max(0.5, sorted[i]);
    if (r > bestRatio) { bestRatio = r; thr = (sorted[i] + sorted[i + 1]) / 2; }
  }
  if (bestRatio < 1.35) return gaps.map(() => true);
  return gaps.map((g) => g > thr);
}

/** Welche Zeilen eines Systems sind Chor (nicht Klavier)? Rückgabe: Indizes innerhalb des Systems */
export function choirIndices(an, sys) {
  const n = sys.length;
  if (n <= 1) return n ? [0] : [];
  const groups = [];
  let g = [0];
  for (let i = 0; i < n - 1; i++) {
    const pr = an.pairs[sys[i]];
    if (pr && pr.bars >= 1) g.push(i + 1);
    else { groups.push(g); g = [i + 1]; }
  }
  groups.push(g);
  const choir = [];
  for (const grp of groups) {
    if (grp.length === 1) { choir.push(grp[0]); continue; }
    // durchgehende Taktstriche: Klavier – außer es steht Liedtext zwischen den Zeilen
    // (Choral im 2-Zeilen-Satz). Text unter der letzten Zeile zählt nicht (oft Fußzeile/Copyright).
    if (grp.slice(0, -1).some((i) => an.staves[sys[i]].lyr)) choir.push(...grp);
  }
  if (!choir.length && groups.length > 1) {
    for (const grp of groups.slice(0, -1)) choir.push(...grp); // Klavier steht immer unten
  }
  return choir.sort((a, b) => a - b);
}

/**
 * Korrektur über das ganze Stück: Stehen unter den untersten Zeilen (fast) nie Liedtexte, unter
 * allen anderen aber oft, sind das keine Singstimmen (z. B. "Slap/Stomp", Percussion, Klavier).
 * Ändert choir[p][si] direkt.
 */
export function refineChoir(pages, systems, choir) {
  const bySize = new Map();
  systems.forEach((pg, p) => pg.forEach((sys, si) => {
    if (sys.length < 4 || choir[p][si].length !== sys.length) return;
    if (!bySize.has(sys.length)) bySize.set(sys.length, []);
    bySize.get(sys.length).push([p, si]);
  }));
  for (const [n, list] of bySize) {
    const freq = new Array(n).fill(0);
    for (const [p, si] of list) systems[p][si].forEach((staff, i) => { if (pages[p].staves[staff].lyr) freq[i] += 1 / list.length; });
    let drop = 0;
    for (let m = 1; m <= n - 3; m++) {
      if (freq.slice(n - m).every((f) => f <= 0.12) && freq.slice(0, n - m).every((f) => f >= 0.3)) drop = m;
    }
    if (drop) for (const [p, si] of list) choir[p][si] = choir[p][si].filter((i) => i < n - drop);
  }
}

/** Vermutung ohne Nutzereingabe: wo singt diese Stimme? */
export function defaultIndex(voice, choir) {
  const k = choir.length;
  if (!k) return { idx: -1 };
  if (k === 1) return { idx: choir[0] };
  if (k === 2) {
    // geschlossener Satz: oben Sopran+Alt, unten Tenor+Bass
    const upperStaff = voice === 'S' || voice === 'A';
    const upperVoice = voice === 'S' || voice === 'T';
    return { idx: upperStaff ? choir[0] : choir[1], pos: upperVoice ? 'up' : 'down' };
  }
  if (k === 3) return { idx: voice === 'S' ? choir[0] : voice === 'A' ? choir[1] : choir[2] };
  return { idx: voice === 'S' ? choir[0] : voice === 'A' ? choir[1] : voice === 'T' ? choir[k - 2] : choir[k - 1] };
}

/**
 * Endgültige Zuordnung für ein System.
 * Reihenfolge: eigene Einstellung für genau dieses System > Einstellung für alle Systeme
 * mit gleich vielen Zeilen > automatische Vermutung.
 */
export function resolveVoice(piece, p, si, sys, choir, voice, part = 0) {
  // eigene Zuordnung für z. B. "B1" geht vor "B"
  const keys = part ? [voice + part, voice] : [voice];
  for (const k of keys) {
    const so = piece.sysOverrides?.[k]?.[p + ':' + si];
    if (so !== undefined && so !== null) return { idx: so < sys.length ? so : -1, source: 'system' };
  }
  for (const k of keys) {
    const po = piece.overrides?.[k]?.[sys.length];
    if (po !== undefined && po !== null) return { idx: po < sys.length ? po : -1, source: 'piece' };
  }
  return { ...defaultIndex(voice, choir), source: 'auto' };
}

/** z. B. "Bass", "Bass 1", "Bass 2" */
export const voiceName = (voice, part) => voiceById(voice).name + (part ? ' ' + part : '');

/** Bildausschnitt für eine Notenzeile inkl. Platz für Hilfslinien und Liedtext (entzerrte Koordinaten) */
export function staffRegion(an, i, sys) {
  const st = an.staves[i], prev = an.staves[i - 1], next = an.staves[i + 1];
  const s = st.s;
  const gapA = prev ? st.top - prev.bottom : 9 * s;
  const gapB = next ? next.top - st.bottom : 9 * s;
  let top = st.top - Math.min(4 * s, 0.45 * gapA);
  // kein eigener Liedtext, aber die Zeile darüber hat welchen: Text steht dazwischen -> mitnehmen
  if (prev && sys && sys.includes(i - 1) && !st.lyr && prev.lyr) top = Math.min(top, prev.bottom + 1.2 * s);
  const bottom = st.bottom + Math.min(8 * s, 0.75 * gapB);
  return {
    top: Math.max(0, top),
    bottom: Math.min(an.h, bottom),
    left: Math.max(0, st.x0 - 1.5 * s),
    right: Math.min(an.w, st.x1 + 1.0 * s),
  };
}

function range(a, b) {
  const r = [];
  for (let i = a; i < b; i++) r.push(i);
  return r;
}
