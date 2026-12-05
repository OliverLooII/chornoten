// Chornoten – Hauptprogramm: Übersicht, Import, Notenansicht, Stimme zuordnen.
import * as db from './db.js';
import { openPdf, closePdf, renderPage, canvasToBlob, releaseCanvas } from './pdfview.js';
import { analyzeCanvas, lineOffset, ANALYSIS_VERSION, ANALYSIS_WIDTH, KNOT } from './analyze.js';
import { VOICES, voiceById, voiceName, buildSystems, choirIndices, refineChoir, resolveVoice, staffRegion } from './voices.js';

const APP_VERSION = '1.6';
const SVGNS = 'http://www.w3.org/2000/svg';
const ZOOMS = [1, 1.25, 1.5, 2, 2.5];

/* ============================== Helfer ============================== */

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const f1 = (x) => String(Math.round(x * 10) / 10);

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid);
  return e;
}

const ICON = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2.1"/><circle cx="12" cy="12" r="2.1"/><circle cx="19" cy="12" r="2.1"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.9.8c0 1.8-2.5 2.2-2.5 3.9"/><circle cx="12" cy="17.3" r=".7" fill="currentColor"/></svg>',
  page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 11h6M9 14.5h6M9 18h4"/></svg>',
  focus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 5h18M3 19h18" opacity=".45"/><rect x="2" y="9" width="20" height="6" rx="1.6" fill="currentColor" stroke="none"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  score: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 17.6a3 3 0 1 1-2-2.83V5.2L19 3v11.6a3 3 0 1 1-2-2.83V7.5L9 9z"/></svg>',
  listen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15v-2.5a8 8 0 0 1 16 0V15"/><rect x="3" y="14" width="5" height="7" rx="2" fill="currentColor"/><rect x="16" y="14" width="5" height="7" rx="2" fill="currentColor"/></svg>',
};

const store = {
  get(k, d) { try { const v = localStorage.getItem('cn.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('cn.' + k, JSON.stringify(v)); } catch { /* voll/privat */ } },
  del(k) { try { localStorage.removeItem('cn.' + k); } catch { /* egal */ } },
};

const settings = {
  voice: store.get('voice', 'B'),
  mode: store.get('mode', 'page'),
  dim: store.get('dim', true),
  zoom: store.get('zoom', 1),
  part: store.get('part', 0), // geteilte Stimme: 0 = ganze Stimme, 1 = obere (z. B. Bass 1), 2 = untere
};
if (!ZOOMS.includes(settings.zoom)) settings.zoom = 1;
if (![0, 1, 2].includes(settings.part)) settings.part = 0;
const voiceKey = () => settings.voice + (settings.part || '');
const curVoiceName = () => voiceName(settings.voice, settings.part);
function setSetting(k, v) { settings[k] = v; store.set(k, v); }

let toastTimer = 0;
function toast(msg, ms = 2800) {
  let t = $('.toast');
  if (!t) { t = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

function progressModal(title) {
  const fill = el('div', { class: 'progress-fill' });
  const text = el('div', { class: 'progress-text', text: '…' });
  const back = el('div', { class: 'modal-back' },
    el('div', { class: 'modal progress', role: 'dialog', 'aria-label': title },
      el('h2', { text: title }), text, el('div', { class: 'progress-bar' }, fill)));
  document.body.append(back);
  return {
    update(msg, frac) { text.textContent = msg; fill.style.width = Math.round(Math.max(0, Math.min(1, frac || 0)) * 100) + '%'; },
    close() { back.remove(); },
  };
}

function closePopover() { document.querySelectorAll('.pop, .pop-back').forEach((e) => e.remove()); }
function popover(anchor, items) {
  closePopover();
  const back = el('div', { class: 'pop-back', onclick: closePopover });
  const menu = el('div', { class: 'pop', role: 'menu' });
  for (const it of items) {
    if (it === '-') { menu.append(el('div', { class: 'pop-sep' })); continue; }
    menu.append(el('button', {
      class: 'pop-item' + (it.danger ? ' danger' : ''), role: 'menuitem', type: 'button',
      onclick: () => { closePopover(); it.action(); },
    }, it.check != null ? el('span', { class: 'pop-check', text: it.check ? '✓' : '' }) : null, el('span', { text: it.label })));
  }
  document.body.append(back, menu);
  const r = anchor.getBoundingClientRect();
  const left = Math.min(window.innerWidth - menu.offsetWidth - 8, Math.max(8, r.right - menu.offsetWidth));
  let top = r.bottom + 6;
  if (top + menu.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - menu.offsetHeight - 6);
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
}

// Seiten werden nacheinander berechnet (schont den Speicher auf dem Tablet)
let chain = Promise.resolve();
function enqueue(fn) { const r = chain.then(fn); chain = r.catch(() => {}); return r; }

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/* ============================== Start ============================== */

const app = document.getElementById('app');
let deferredPrompt = null;
let V = null; // aktuell geöffnetes Stück
let routing = Promise.resolve();
let openRecordingNext = null; // { pieceId, recId }: nach dem Zuordnen einer geteilten Aufnahme gleich abspielbereit öffnen

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; refreshInstallCard(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; refreshInstallCard(); toast('Chornoten ist jetzt als App installiert.'); });
window.addEventListener('hashchange', route);
window.addEventListener('keydown', onKey);
window.addEventListener('resize', onResize);
route();
registerServiceWorker();
receiveSharedFiles();

// Dateien, die über "Teilen → Chornoten" (WhatsApp, OneDrive, Dateien …) kamen, liegen im Eingangskorb
// des Service Workers. Beim Start abholen: PDFs wie über "Noten hinzufügen" importieren,
// Aufnahmen (z. B. Sprachnachrichten der Chorleitung) einem Stück zuordnen.
async function receiveSharedFiles() {
  const params = new URLSearchParams(location.search);
  if (!params.has('shared')) return;
  const flag = params.get('shared');
  history.replaceState(null, '', location.pathname + location.hash); // ?shared aus der Adresse entfernen
  await routing;
  if (flag === 'error') { toast('Die geteilte Datei konnte nicht übernommen werden.', 5000); return; }
  try {
    const inbox = await caches.open('chornoten-inbox');
    const pdfs = [], recordings = [];
    let other = 0;
    for (const req of await inbox.keys()) {
      const res = await inbox.match(req);
      if (res) {
        const blob = await res.blob();
        const name = decodeURIComponent(res.headers.get('X-Name') || '');
        const type = (res.headers.get('Content-Type') || blob.type || '').toLowerCase();
        const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
        if (String.fromCharCode(...head) === '%PDF-' || type === 'application/pdf' || /\.pdf$/i.test(name)) {
          pdfs.push(new File([blob], /\.pdf$/i.test(name) ? name : (name || 'Noten') + '.pdf', { type: 'application/pdf' }));
        } else if (isAudio(type, name)) {
          recordings.push(new File([blob], name || 'Aufnahme', { type: type || audioTypeOf(name) }));
        } else other++;
      }
      await inbox.delete(req);
    }
    if (!pdfs.length && !recordings.length) {
      toast(other ? 'Chornoten kann nur PDF-Noten und Aufnahmen übernehmen.' : 'Es wurde keine Datei geteilt.', 4000);
      return;
    }
    if (V) location.hash = '#/';
    await routing;
    if (pdfs.length && await importFiles(pdfs)) await showLibrary();
    if (recordings.length) await assignSharedRecordings(recordings);
  } catch (err) {
    console.error(err);
    toast('Die geteilte Datei konnte nicht übernommen werden.', 5000);
  }
}

function route() { routing = routing.then(doRoute, doRoute); return routing; }
async function doRoute() {
  closePopover();
  const m = location.hash.match(/^#\/stueck\/(.+)$/);
  try {
    if (m) await openViewer(decodeURIComponent(m[1]));
    else await showLibrary();
  } catch (err) {
    console.error(err);
    toast('Fehler: ' + (err && err.message ? err.message : err), 6000);
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (new URLSearchParams(location.search).has('dev')) {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
    return;
  }
  // Neue Version: Der Service Worker lädt sie im Hintergrund und übernimmt dann ("controllerchange").
  // Beim ersten Einrichten gibt es noch keinen alten Stand – dann kein Hinweis.
  let lastController = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (lastController) showUpdateBanner();
    lastController = navigator.serviceWorker.controller;
  });
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    // auch nachschauen, wenn die App lange offen war und wieder in den Vordergrund kommt
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((err) => console.warn('Offline-Modus nicht verfügbar:', err));
}

function showUpdateBanner() {
  if ($('.update-banner')) return;
  const bar = el('div', { class: 'update-banner', role: 'status' },
    el('span', { class: 'update-text', text: 'Eine neue Version von Chornoten ist da.' }),
    el('button', { class: 'btn primary', type: 'button', text: 'Jetzt aktualisieren', onclick: () => location.reload() }),
    el('button', { class: 'icon-btn plain', type: 'button', title: 'Später', 'aria-label': 'Später', html: ICON.close, onclick: () => bar.remove() }));
  document.body.append(bar);
}

/* ============================== Übersicht ============================== */

async function showLibrary() {
  closeViewer();
  document.title = 'Chornoten';
  let pieces = [];
  try { pieces = await db.getAllPieces(); } catch (err) { console.error(err); toast('Speicher konnte nicht gelesen werden.'); }
  pieces.sort((a, b) => a.title.localeCompare(b.title, 'de', { sensitivity: 'base' }));

  const fileInput = el('input', { type: 'file', accept: 'application/pdf,.pdf', multiple: true, class: 'hidden-input', 'aria-hidden': 'true', tabindex: '-1' });
  fileInput.addEventListener('change', async () => {
    const files = [...fileInput.files];
    fileInput.value = '';
    if (await importFiles(files)) showLibrary();
  });

  const header = el('header', { class: 'topbar' },
    el('div', { class: 'brand' }, el('span', { class: 'brand-icon', html: ICON.score }), el('h1', { text: 'Chornoten' })),
    el('div', { class: 'spacer' }),
    el('div', { class: 'voice-wrap' }, el('span', { class: 'voice-label', text: 'Meine Stimme' }), voiceSeg({ long: true })),
    el('button', { class: 'icon-btn', type: 'button', title: 'Hilfe', 'aria-label': 'Hilfe', html: ICON.help, onclick: showHelp }));

  const main = el('main', { class: 'lib' });
  const inner = el('div', { class: 'lib-inner' });
  main.append(inner);
  inner.append(el('div', { class: 'lib-actions' },
    el('button', { class: 'btn primary big', type: 'button', onclick: () => fileInput.click() },
      el('span', { class: 'btn-ico', html: ICON.plus }), el('span', { text: 'Noten hinzufügen (PDF)' })),
    fileInput));

  if (!pieces.length) {
    inner.append(el('div', { class: 'card empty-lib', html:
      `<h2>Noch keine Noten</h2>
       <p>Tippe auf <b>Noten hinzufügen</b> und wähle eine oder mehrere PDF-Dateien aus – zum Beispiel aus OneDrive.</p>
       <p>Die App sucht dann auf jeder Seite die Notenzeilen und markiert deine Stimme (gerade eingestellt: <b>${esc(voiceById(settings.voice).name)}</b>).</p>` }));
  } else {
    const list = el('div', { class: 'piece-list' }, ...pieces.map(pieceCard));
    if (pieces.length > 8) {
      const search = el('input', { type: 'search', class: 'search', placeholder: 'Stück suchen …', 'aria-label': 'Stück suchen' });
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        list.querySelectorAll('.piece').forEach((c) => { c.hidden = !!q && !c.dataset.title.includes(q); });
      });
      inner.append(search);
    }
    inner.append(list);
  }
  inner.append(el('div', { class: 'install-slot' }, installCard() || ''));
  inner.append(el('p', { class: 'lib-foot', text: `Chornoten ${APP_VERSION} · Deine Noten bleiben nur auf diesem Gerät gespeichert.` }));

  main.addEventListener('dragover', (e) => { e.preventDefault(); main.classList.add('drop'); });
  main.addEventListener('dragleave', (e) => { if (e.target === main) main.classList.remove('drop'); });
  main.addEventListener('drop', async (e) => {
    e.preventDefault();
    main.classList.remove('drop');
    if (await importFiles([...e.dataTransfer.files])) showLibrary();
  });

  app.replaceChildren(header, main);
}

function pieceCard(p) {
  const found = p.analysis ? p.analysis.pages.reduce((a, pg) => a + pg.staves.length, 0) : null;
  const meta = [`${p.pageCount} ${p.pageCount === 1 ? 'Seite' : 'Seiten'}`];
  const recs = p.recordings?.length || 0;
  if (recs) meta.push(`${recs} ${recs === 1 ? 'Aufnahme' : 'Aufnahmen'}`);
  if (found === 0) meta.push('keine Notenzeilen erkannt');
  const more = el('button', { class: 'icon-btn plain', type: 'button', 'aria-label': `Mehr zu ${p.title}`, html: ICON.more });
  more.addEventListener('click', () => popover(more, [
    { label: 'Umbenennen …', action: async () => { if (await renamePiece(p)) showLibrary(); } },
    { label: 'Löschen …', danger: true, action: () => deletePieceUI(p) },
  ]));
  return el('div', { class: 'card piece', 'data-title': p.title.toLowerCase() },
    el('button', { class: 'piece-open', type: 'button', onclick: () => { location.hash = '#/stueck/' + encodeURIComponent(p.id); } },
      el('span', { class: 'piece-icon', html: ICON.score }),
      el('span', { class: 'piece-text' },
        el('span', { class: 'piece-title', text: p.title }),
        el('span', { class: 'piece-meta', text: meta.join(' · ') }))),
    more);
}

async function renamePiece(p) {
  const name = prompt('Neuer Name für das Stück:', p.title);
  if (name == null || !name.trim()) return false;
  p.title = name.trim();
  await db.putPiece(p);
  return true;
}

async function deletePieceUI(p) {
  const recs = p.recordings?.length || 0;
  const withRecs = recs ? `\n\nAuch ${recs === 1 ? 'die Aufnahme' : `die ${recs} Aufnahmen`} zu diesem Stück ${recs === 1 ? 'wird' : 'werden'} gelöscht.` : '';
  if (!confirm(`„${p.title}“ von diesem Gerät löschen?${withRecs}\n\nDie Original-PDF-Datei (z. B. in OneDrive) bleibt erhalten.`)) return;
  await db.deletePiece(p.id, (p.recordings || []).map((r) => r.id));
  store.del('pos.' + p.id);
  toast('Gelöscht.');
  showLibrary();
}

function installCard() {
  if (isStandalone()) return null;
  if (deferredPrompt) {
    return el('div', { class: 'card install' },
      el('div', { html: '<b>Als App installieren</b><br>Dann startet Chornoten wie eine normale App – auch ohne Internet.' }),
      el('button', { class: 'btn primary', type: 'button', text: 'Installieren', onclick: async () => {
        const p = deferredPrompt;
        deferredPrompt = null;
        p.prompt();
        try { await p.userChoice; } catch { /* egal */ }
        refreshInstallCard();
      } }));
  }
  if (isIOS()) {
    return el('div', { class: 'card install', html: '<div><b>Auf dem iPad als App installieren:</b> In Safari oben auf <b>Teilen</b> (Quadrat mit Pfeil) tippen und <b>„Zum Home-Bildschirm“</b> wählen.</div>' });
  }
  return el('div', { class: 'card install', html: '<div><b>Als App installieren:</b> Im Browser-Menü <b>⋮</b> den Punkt <b>„App installieren“</b> bzw. <b>„Zum Startbildschirm hinzufügen“</b> wählen.</div>' });
}

function refreshInstallCard() {
  const slot = $('.install-slot');
  if (slot) slot.replaceChildren(installCard() || '');
}

function voiceSeg({ long = false, onChange } = {}) {
  const seg = el('div', { class: 'seg voice-seg' + (long ? ' long-names' : ''), role: 'group', 'aria-label': 'Meine Stimme' });
  for (const v of VOICES) {
    const b = el('button', { type: 'button', title: v.name, 'aria-label': v.name, 'aria-pressed': String(settings.voice === v.id) },
      el('span', { class: 'dot', style: { background: v.color } }),
      el('span', { text: v.id }),
      el('span', { class: 'rest', text: v.name.slice(1) }));
    b.addEventListener('click', () => {
      if (settings.voice === v.id) return;
      setSetting('voice', v.id);
      seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      onChange?.('voice');
    });
    seg.append(b);
  }
  // geteilte Stimme (z. B. Bass 1 / Bass 2): antippen = wählen, nochmal antippen = ganze Stimme
  const partSeg = el('div', { class: 'seg part-seg', role: 'group', 'aria-label': 'Geteilte Stimme' });
  for (const n of [1, 2]) {
    const b = el('button', {
      type: 'button', 'aria-pressed': String(settings.part === n),
      title: n === 1 ? 'Stimme 1 – obere Noten (nochmal tippen = ganze Stimme)' : 'Stimme 2 – untere Noten (nochmal tippen = ganze Stimme)',
      'aria-label': n === 1 ? 'Stimme 1 (obere Noten)' : 'Stimme 2 (untere Noten)',
    }, el('span', { text: String(n) }));
    b.addEventListener('click', () => {
      setSetting('part', settings.part === n ? 0 : n);
      partSeg.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', String(settings.part === i + 1)));
      onChange?.('part');
    });
    partSeg.append(b);
  }
  return el('div', { class: 'voice-pick' }, seg, partSeg);
}

/* ============================== Import & Erkennung ============================== */

function cleanTitle(name) {
  return name.replace(/\.pdf$/i, '').replace(/_+/g, ' ').replace(/\s{2,}/g, ' ').replace(/[\s-]+$/, '').trim() || 'Ohne Titel';
}

async function sha256(buf) {
  if (!crypto.subtle) return 'len' + buf.byteLength;
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

async function analyzePdf(pdf, onProgress) {
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.(i, pdf.numPages);
    let canvas = null;
    try {
      canvas = await renderPage(pdf, i, ANALYSIS_WIDTH);
      pages.push(analyzeCanvas(canvas));
    } catch (err) {
      console.error('Erkennung Seite', i, err);
      const w = canvas?.width || ANALYSIS_WIDTH, h = canvas?.height || Math.round(ANALYSIS_WIDTH * 1.414);
      pages.push({ w, h, t: 0, staves: [], pairs: [], failed: true });
    } finally {
      releaseCanvas(canvas);
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  return { version: ANALYSIS_VERSION, pages };
}

async function importFiles(fileList) {
  const files = [...fileList].filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  if (!files.length) { toast('Bitte PDF-Dateien auswählen.'); return 0; }
  const existing = await db.getAllPieces();
  const pm = progressModal(files.length > 1 ? `${files.length} Stücke werden hinzugefügt` : 'Stück wird hinzugefügt');
  let added = 0;
  try {
    for (let f = 0; f < files.length; f++) {
      const file = files[f];
      const pre = files.length > 1 ? `(${f + 1}/${files.length}) ` : '';
      const title = cleanTitle(file.name);
      pm.update(`${pre}${title} wird gelesen …`, 0);
      const buf = await file.arrayBuffer();
      const hash = await sha256(buf);
      if (existing.some((p) => p.hash === hash)) { toast(`„${title}“ ist schon vorhanden.`); continue; }
      let pdf;
      try { pdf = await openPdf(buf); } catch (err) {
        console.error(err);
        alert(`„${file.name}“ konnte nicht geöffnet werden. Ist es wirklich eine PDF-Datei?`);
        continue;
      }
      const piece = {
        id: newId(), title, fileName: file.name, hash, addedAt: Date.now(), pageCount: pdf.numPages,
        analysis: null, overrides: {}, sysOverrides: {}, forceSize: 0,
      };
      try {
        await db.putFile(piece.id, buf);
        await db.putPiece(piece);
        piece.analysis = await analyzePdf(pdf, (i, n) => pm.update(`${pre}${title}: Notenzeilen werden gesucht – Seite ${i} von ${n}`, (i - 1) / n));
        await db.putPiece(piece);
      } finally {
        closePdf(pdf);
      }
      existing.push(piece);
      added++;
    }
  } catch (err) {
    console.error(err);
    alert('Beim Hinzufügen ist ein Fehler aufgetreten: ' + (err.message || err) + '\n\nIst vielleicht der Speicher voll?');
  } finally {
    pm.close();
  }
  if (added) {
    navigator.storage?.persist?.().catch(() => {});
    toast(added === 1 ? 'Stück hinzugefügt.' : `${added} Stücke hinzugefügt.`);
  }
  return added;
}

/* ============================== Notenansicht ============================== */

// Bildschirm anlassen, solange ein Stück offen ist (sonst wird das Tablet in der Probe dunkel)
let wakeLock = null;
async function keepScreenOn(on) {
  try {
    if (on) {
      if (wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (wakeLock) {
      const wl = wakeLock;
      wakeLock = null;
      await wl.release();
    }
  } catch {
    wakeLock = null; // z. B. Energiesparmodus: dann eben nicht
  }
}
// Android/iPad geben die Sperre frei, wenn die App in den Hintergrund geht – beim Zurückkommen neu holen
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && V) keepScreenOn(true); });

function closeViewer() {
  if (!V) return;
  const view = V;
  V = null;
  view.closed = true;
  keepScreenOn(false);
  stopAudio(view);
  clearPrint();
  closePdf(view.pdf);
  setTimeout(() => view.urls.forEach((u) => URL.revokeObjectURL(u)), 1000);
}

async function openViewer(id) {
  closeViewer();
  const piece = await db.getPiece(id);
  if (!piece) { location.replace('#/'); return; }
  const view = { piece, pdf: null, urls: [], pageImgs: new Map(), closed: false, editing: false, onlyThis: false, renderToken: {} };
  V = view;
  document.title = piece.title + ' – Chornoten';
  buildViewerChrome(view);
  keepScreenOn(true);
  view.stage.append(el('div', { class: 'loading', text: 'Noten werden geladen …' }));

  const file = await db.getFile(id);
  if (view.closed) return;
  if (!file) {
    view.stage.replaceChildren(el('div', { class: 'card empty', text: 'Die PDF-Datei fehlt. Bitte das Stück löschen und neu hinzufügen.' }));
    return;
  }
  const pdf = await openPdf(file.data);
  if (view.closed) { closePdf(pdf); return; }
  view.pdf = pdf;

  const an = piece.analysis;
  if (!an || an.version !== ANALYSIS_VERSION || an.pages.length !== pdf.numPages) {
    await runAnalysis(view, 'Noten werden vorbereitet');
    if (view.closed) return;
  }
  computeStructure(view);
  const pos = store.get('pos.' + piece.id, null);
  relayout(view, pos && pos.page > 0 ? pos.page : 0); // dort weitermachen, wo zuletzt aufgehört
  if (openRecordingNext && openRecordingNext.pieceId === piece.id) {
    // gerade über "Teilen" zugeordnete Aufnahme: Abspiel-Leiste gleich öffnen
    const recId = openRecordingNext.recId;
    openRecordingNext = null;
    openAudioBar(view, recId, false);
    return;
  }
  if (!piece.hintShown) {
    piece.hintShown = true;
    db.putPiece(piece).catch(console.error);
    toast(`${curVoiceName()} ist gelb markiert. Falsche Zeile? Oben auf ⋯ → „Stimme zuordnen“.`, 7000);
  } else if (!store.get('turnHint', false)) {
    store.set('turnHint', true);
    toast(matchMedia('(pointer: coarse)').matches ? 'Blättern: nach links oder rechts wischen.' : 'Blättern: Pfeiltasten ← → oder die Knöpfe unten.', 5000);
  }
}

async function runAnalysis(view, title) {
  const pm = progressModal(title);
  try {
    view.piece.analysis = await analyzePdf(view.pdf, (i, n) => pm.update(`Notenzeilen werden gesucht – Seite ${i} von ${n}`, (i - 1) / n));
    view.piece.sysOverrides = {};
    await db.putPiece(view.piece);
  } finally {
    pm.close();
  }
}

function buildViewerChrome(view) {
  const modeSeg = el('div', { class: 'seg mode-seg', role: 'group', 'aria-label': 'Ansicht' },
    el('button', { type: 'button', 'data-mode': 'page', title: 'Ganze Seite', 'aria-label': 'Ganze Seite', onclick: () => setMode('page') },
      el('span', { class: 'ico', html: ICON.page }), el('span', { class: 'lbl', text: 'Ganze Seite' })),
    el('button', { type: 'button', 'data-mode': 'focus', title: 'Nur meine Stimme', 'aria-label': 'Nur meine Stimme', onclick: () => setMode('focus') },
      el('span', { class: 'ico', html: ICON.focus }), el('span', { class: 'lbl', text: 'Nur meine Stimme' })));
  const moreBtn = el('button', { class: 'icon-btn', type: 'button', title: 'Mehr', 'aria-label': 'Mehr', html: ICON.more });
  moreBtn.addEventListener('click', () => viewerMenu(moreBtn));
  const header = el('header', { class: 'topbar' },
    el('button', { class: 'icon-btn', type: 'button', title: 'Übersicht', 'aria-label': 'Zurück zur Übersicht', html: ICON.back, onclick: () => { location.hash = '#/'; } }),
    el('div', { class: 'title', text: view.piece.title }),
    voiceSeg({ onChange: onVoiceChange }),
    modeSeg,
    moreBtn);
  // Bühne: zeigt immer genau eine Bildschirmseite – kein Scrollen, sondern Blättern
  const stage = el('main', { class: 'stage', tabindex: '-1' });
  const zoomLabel = el('span', { class: 'zoom-label' });
  const zoom = el('div', { class: 'zoom-group', role: 'group', 'aria-label': 'Größe' },
    el('button', { class: 'zbtn', type: 'button', title: 'Kleiner', 'aria-label': 'Kleiner', html: ICON.minus, onclick: () => changeZoom(-1) }),
    zoomLabel,
    el('button', { class: 'zbtn', type: 'button', title: 'Größer', 'aria-label': 'Größer', html: ICON.plus, onclick: () => changeZoom(1) }));
  const pageLabel = el('span', { class: 'page-label', 'aria-live': 'polite' });
  const prevBtn = el('button', { class: 'nav-btn', type: 'button', title: 'Zurückblättern (Pfeiltaste ←)', 'aria-label': 'Zurückblättern', html: ICON.left, onclick: () => turn(-1) });
  const nextBtn = el('button', { class: 'nav-btn', type: 'button', title: 'Weiterblättern (Pfeiltaste →)', 'aria-label': 'Weiterblättern', html: ICON.right, onclick: () => turn(1) });
  // "Anhören" gibt es nur bei Stücken mit Aufnahme (z. B. Sprachnachricht der Chorleitung)
  const listenBtn = el('button', { class: 'listen-btn', type: 'button', title: 'Aufnahme anhören', 'aria-label': 'Aufnahme anhören', onclick: () => toggleAudioBar(view) },
    el('span', { class: 'ico', html: ICON.listen }), el('span', { class: 'lbl', text: 'Anhören' }));
  const navbar = el('div', { class: 'navbar' },
    el('div', { class: 'nav-side' }, zoom),
    el('div', { class: 'nav-mid' }, prevBtn, pageLabel, nextBtn),
    el('div', { class: 'nav-side' }, listenBtn));
  const root = el('div', { class: 'viewer' }, header, stage, navbar);
  Object.assign(view, { root, stage, navbar, listenBtn, modeSeg, zoom, zoomLabel, pageLabel, prevBtn, nextBtn, frames: [], idx: 0, sheet: null, lastSize: '' });
  updateListenBtn(view);
  stage.addEventListener('click', onStageClick);
  attachGestures(view);
  app.replaceChildren(root);
  updateChrome();
}

function updateChrome() {
  if (!V) return;
  const mode = V.editing ? 'page' : settings.mode;
  V.modeSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  V.zoom.hidden = mode !== 'focus';
  V.zoomLabel.textContent = Math.round(settings.zoom * 100) + ' %';
  V.root.classList.toggle('editing', V.editing);
}

// Seitenanzeige unten ("Seite 3 / 7") und Blätterknöpfe
function updateNav(view) {
  const n = view.frames.length, fr = view.frames[view.idx];
  view.prevBtn.disabled = view.idx <= 0;
  view.nextBtn.disabled = view.idx >= n - 1;
  const total = view.piece.analysis.pages.length;
  if (!fr) view.pageLabel.textContent = '';
  else if (fr.kind === 'pages') {
    const a = fr.pages[0] + 1, b = fr.pages[fr.pages.length - 1] + 1;
    view.pageLabel.textContent = `Seite ${a === b ? a : a + '–' + b} / ${total}`;
  } else if (fr.kind === 'focus') {
    const a = fr.firstPage + 1, b = fr.lastPage + 1;
    view.pageLabel.textContent = `${view.idx + 1} / ${n} · S. ${a === b ? a : a + '–' + b}`;
  } else view.pageLabel.textContent = '';
}

// Wischen auf dem Tablet (links = weiter, rechts = zurück) und Mausrad am PC
function attachGestures(view) {
  const stage = view.stage;
  let sx = 0, sy = 0, t0 = 0, dx = 0, active = false, dragging = false;
  const snapBack = () => {
    const sh = view.sheet;
    if (!sh) return;
    sh.classList.add('anim');
    sh.style.transform = '';
    setTimeout(() => sh.classList.remove('anim'), 300);
  };
  stage.addEventListener('touchstart', (e) => {
    active = e.touches.length === 1 && !(window.visualViewport && visualViewport.scale > 1.05);
    if (!active) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; t0 = Date.now(); dx = 0; dragging = false;
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (!active) return;
    if (e.touches.length !== 1) { active = false; if (dragging) snapBack(); return; }
    dx = e.touches[0].clientX - sx;
    const dy = e.touches[0].clientY - sy;
    if (!dragging) {
      if (Math.abs(dx) > 12 && Math.abs(dx) > 1.3 * Math.abs(dy)) dragging = true;
      else if (Math.abs(dy) > 16) { active = false; return; }
    }
    if (dragging && view.sheet) {
      const atEnd = (dx > 0 && view.idx <= 0) || (dx < 0 && view.idx >= view.frames.length - 1);
      view.sheet.classList.remove('anim');
      view.sheet.style.transform = `translateX(${atEnd ? dx * 0.25 : dx}px)`;
    }
  }, { passive: true });
  const end = () => {
    if (!active) return;
    active = false;
    if (!dragging) return;
    const fast = Date.now() - t0 < 300 && Math.abs(dx) > 40;
    if (Math.abs(dx) > stage.clientWidth * 0.15 || fast) {
      const dir = dx < 0 ? 1 : -1, j = view.idx + dir;
      if (j >= 0 && j < view.frames.length) { showFrame(view, j, dir); return; }
    }
    snapBack();
  };
  stage.addEventListener('touchend', end);
  stage.addEventListener('touchcancel', () => { if (dragging) snapBack(); active = false; });
  stage.addEventListener('wheel', (e) => {
    if (e.ctrlKey) return; // Zoomen mit dem Touchpad
    e.preventDefault();
    const now = Date.now();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    const d = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * unit;
    view.wheelAcc = (now - (view.wheelT || 0) > 250 ? 0 : view.wheelAcc || 0) + d;
    view.wheelT = now;
    if (now < (view.wheelLock || 0)) return;
    if (Math.abs(view.wheelAcc) >= 60) { turn(view.wheelAcc > 0 ? 1 : -1); view.wheelAcc = 0; view.wheelLock = now + 450; }
  }, { passive: false });
}

function computeStructure(view) {
  const pages = view.piece.analysis.pages;
  view.systems = pages.map((an) => buildSystems(an, view.piece.forceSize || 0));
  view.choir = pages.map((an, p) => view.systems[p].map((sys) => choirIndices(an, sys)));
  refineChoir(pages, view.systems, view.choir);
  if (!view.choir.some((pg) => pg.some((c) => c.length))) {
    view.choir = view.systems.map((pg) => pg.map((sys) => sys.map((_, i) => i)));
  }
}

const resolved = (view, p, si) => resolveVoice(view.piece, p, si, view.systems[p][si], view.choir[p][si], settings.voice, settings.part);
// Welche Notenköpfe werden umkreist? Bei 2 Stimmen in einer Zeile (Choral) automatisch die eigene,
// sonst die gewählte geteilte Stimme (1 = obere, 2 = untere). 0 = keine Markierung.
const markPartOf = (r) => (r.pos ? (r.pos === 'up' ? 1 : 2) : settings.part || 0);
const countDivisi = (view) => {
  let n = 0;
  view.piece.analysis.pages.forEach((an, p) => view.systems[p].forEach((sys, si) => {
    const r = resolved(view, p, si);
    if (r.idx >= 0 && (an.staves[sys[r.idx]].notes || []).length) n++;
  }));
  return n;
};
const countSystemsOfSize = (view, n) => view.systems.reduce((a, pg) => a + pg.filter((s) => s.length === n).length, 0);

/* ---------- Blätter-Ansicht: Bildschirmseiten ("frames") ---------- */
// Ganze Seite: frame = 1 Notenseite (oder 2 nebeneinander, wenn der Bildschirm breit genug ist)
// Nur meine Stimme: frame = so viele eigene Zeilen, wie auf den Bildschirm passen

function stageSize(view) {
  const r = view.stage.getBoundingClientRect();
  let h = r.height;
  if (view.editing && view.editBar) h -= view.editBar.getBoundingClientRect().height;
  return { w: Math.max(200, r.width), h: Math.max(200, h) };
}

function relayout(view = V, keepPage = null) {
  if (!view || view.closed || !view.systems) return;
  let page = keepPage;
  if (page == null) page = view.frames.length ? currentPage() : store.get('pos.' + view.piece.id, null)?.page || 0;
  view.renderToken = {};
  view.stage.replaceChildren();
  view.sheet = null;
  const sz = stageSize(view);
  view.lastSize = Math.round(sz.w) + 'x' + Math.round(sz.h);
  if (settings.mode === 'focus' && !view.editing) layoutFocus(view, sz);
  else layoutPages(view, sz);
  showFrame(view, frameForPage(view, page), 0);
  updateChrome();
}

// erste Bildschirmseite, auf der Notenseite p vorkommt
function frameForPage(view, p) {
  const i = view.frames.findIndex((f) => (f.lastPage ?? f.firstPage) >= p);
  return i < 0 ? Math.max(0, view.frames.length - 1) : i;
}

function showFrame(view, i, dir = 0) {
  const n = view.frames.length;
  if (!n) return;
  i = Math.max(0, Math.min(n - 1, i));
  const old = view.sheet;
  const sheet = buildFrame(view, i);
  // beim Zuordnen liegt unten eine Leiste über der Bühne: nur im sichtbaren Bereich zentrieren
  if (view.editing && view.editBar) sheet.style.bottom = Math.ceil(view.editBar.getBoundingClientRect().height) + 'px';
  view.stage.append(sheet);
  view.sheet = sheet;
  view.idx = i;
  if (old) {
    if (dir && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      sheet.style.transform = `translateX(${dir * 35}%)`;
      sheet.style.opacity = '0';
      void sheet.offsetWidth;
      sheet.classList.add('anim');
      old.classList.add('anim');
      sheet.style.transform = '';
      sheet.style.opacity = '';
      old.style.transform = `translateX(${-dir * 35}%)`;
      old.style.opacity = '0';
      setTimeout(() => { old.remove(); sheet.classList.remove('anim'); }, 300);
    } else old.remove();
  }
  updateNav(view);
  store.set('pos.' + view.piece.id, { page: view.frames[i].mainPage ?? view.frames[i].firstPage });
  preloadAround(view, i);
  if (view.stripPending?.size) kickStripRendering(view);
}

function buildFrame(view, i) {
  const fr = view.frames[i];
  if (fr.kind === 'pages') {
    const sheet = el('div', { class: 'sheet' });
    const sizes = pageSizes(view, fr);
    fr.pages.forEach((p, k) => sheet.append(makePageEl(view, p, sizes[k].w, sizes[k].h)));
    return sheet;
  }
  if (fr.kind === 'focus') return buildFocusFrame(view, fr);
  return el('div', { class: 'sheet' }, el('div', { class: 'card empty', html: fr.html }));
}

/* ---------- Ansicht "Ganze Seite" ---------- */

function layoutPages(view, sz) {
  const pages = view.piece.analysis.pages;
  const pad = 10, gap = 14;
  const availW = sz.w - 2 * pad, availH = sz.h - 2 * pad;
  const a = pages[0] ? pages[0].w / pages[0].h : 0.7;
  // zwei Seiten nebeneinander, wenn zwei hochkante Seiten in voller Höhe nebeneinander passen
  const twoUp = pages.length > 1 && a < 1 && 2 * availH * a + gap <= availW;
  view.fit = { availW, availH, gap };
  view.frames = [];
  for (let p = 0; p < pages.length; p += twoUp ? 2 : 1) {
    const ps = twoUp && p + 1 < pages.length ? [p, p + 1] : [p];
    view.frames.push({ kind: 'pages', pages: ps, firstPage: p, lastPage: ps[ps.length - 1], mainPage: p });
  }
}

function pageSizes(view, fr) {
  const { availW, availH, gap } = view.fit;
  const ans = fr.pages.map((p) => view.piece.analysis.pages[p]);
  let ws = ans.map((an) => (availH * an.w) / an.h);
  let hs = ans.map(() => availH);
  const gaps = gap * (ws.length - 1);
  const total = ws.reduce((x, y) => x + y, 0) + gaps;
  if (total > availW) {
    const k = (availW - gaps) / (total - gaps);
    ws = ws.map((x) => x * k);
    hs = hs.map((x) => x * k);
  }
  return ws.map((w, k) => ({ w: Math.floor(w), h: Math.floor(hs[k]) }));
}

function makePageEl(view, p, w, h) {
  const an = view.piece.analysis.pages[p];
  const img = el('img', { class: 'page-img', alt: `Seite ${p + 1}`, draggable: 'false' });
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'overlay');
  svg.setAttribute('viewBox', `0 0 ${an.w} ${an.h}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  const div = el('div', { class: 'page', 'data-page': String(p) }, img, svg);
  div.style.width = w + 'px';
  div.style.height = h + 'px';
  div._svg = svg;
  drawOverlay(view, p, svg);
  requestPageImage(view, p, w).then((url) => { if (url && !view.closed) img.src = url; }).catch(() => {});
  return div;
}

function pageRenderWidth(cssW) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  return Math.min(2600, Math.max(600, Math.ceil((cssW * dpr * 1.25) / 100) * 100));
}

// Seite als Bild berechnen (einmal je Größe, danach aus dem Zwischenspeicher)
function requestPageImage(view, p, cssW) {
  const wr = pageRenderWidth(cssW);
  const key = p + '@' + wr;
  let urlP = view.pageImgs.get(key);
  if (!urlP) {
    urlP = enqueue(async () => {
      if (view.closed) return null;
      const c = await renderPage(view.pdf, p + 1, wr);
      try {
        const blob = await canvasToBlob(c, 'image/jpeg', 0.9);
        const url = URL.createObjectURL(blob);
        view.urls.push(url);
        return url;
      } finally {
        releaseCanvas(c);
      }
    });
    urlP.catch((err) => { console.error('Seite', p + 1, err); view.pageImgs.delete(key); });
    view.pageImgs.set(key, urlP);
  }
  return urlP;
}

// Nachbarseiten schon vorbereiten, damit das Blättern sofort geht
function preloadAround(view, i) {
  for (const j of [i + 1, i - 1, i + 2]) {
    const fr = view.frames[j];
    if (!fr || fr.kind !== 'pages') continue;
    const sizes = pageSizes(view, fr);
    fr.pages.forEach((p, k) => requestPageImage(view, p, sizes[k].w).catch(() => {}));
  }
}

// Bildposition (y) eines Punktes einer Notenzeile: entzerrte Höhe v an Stelle x
const yOf = (an, st, x, v) => v + x * an.t + lineOffset(st, x, an.kn || KNOT);

// Fläche entlang einer Notenzeile – folgt Schräglage und Wölbung der Seite
function bandPath(an, st, r) {
  const kn = an.kn || KNOT;
  const xs = [r.left];
  for (let x = Math.ceil(r.left / kn) * kn; x < r.right; x += kn) if (x > r.left) xs.push(x);
  xs.push(r.right);
  const pts = xs.map((x) => [x, yOf(an, st, x, r.top)])
    .concat(xs.slice().reverse().map((x) => [x, yOf(an, st, x, r.bottom)]));
  return 'M' + pts.map(([x, y]) => f1(x) + ' ' + f1(y)).join('L') + 'Z';
}

// print: für den Druck – nie im Zuordnen-Modus und ohne "andere Stimmen blasser" (auf Papier soll alles gut lesbar bleiben)
function drawOverlay(view, p, svg, { print = false } = {}) {
  const an = view.piece.analysis.pages[p];
  const voice = voiceById(settings.voice);
  const editing = view.editing && !print;
  let holes = '', hl = '', ed = '';
  view.systems[p].forEach((sys, si) => {
    const r = resolved(view, p, si);
    if (editing) { ed += editShapes(an, p, si, sys, r, voice); return; }
    if (r.idx < 0) return;
    const i = sys[r.idx], st = an.staves[i], s = st.s;
    holes += bandPath(an, st, staffRegion(an, i, sys));
    hl += `<path class="hl" d="${bandPath(an, st, { left: st.x0 - 0.5 * s, right: st.x1 + 0.5 * s, top: st.top - 0.8 * s, bottom: st.bottom + 0.8 * s })}"/>`;
    const bx1 = Math.max(0.8 * s, st.x0 - 1.1 * s), bx0 = Math.max(0, bx1 - 0.55 * s);
    hl += `<path class="mark" fill="${voice.color}" d="${bandPath(an, st, { left: bx0, right: bx1, top: st.top - 0.5 * s, bottom: st.bottom + 0.5 * s })}"/>`;
    const label = voice.id + (settings.part && !r.pos ? settings.part : '') + (r.pos === 'down' ? '↓' : r.pos === 'up' ? '↑' : '');
    const fs = 2.4 * s, lx = bx0 - 0.35 * s;
    if (lx > label.length * 0.7 * fs) {
      hl += `<text class="vlabel" x="${f1(lx)}" y="${f1(yOf(an, st, lx, (st.top + st.bottom) / 2))}" font-size="${f1(fs)}" fill="${voice.color}" stroke-width="${f1(0.16 * fs)}" text-anchor="end" dominant-baseline="central">${label}</text>`;
    }
    // geteilte Stimme: eigene Notenköpfe umkreisen (nur dort, wo sich die Stimme teilt)
    const mp = markPartOf(r);
    if (mp) {
      for (const [x, v, pp] of st.notes || []) {
        if (pp !== mp && pp !== 0) continue;
        hl += `<circle class="nmark" cx="${f1(x)}" cy="${f1(yOf(an, st, x, v))}" r="${f1(0.85 * s)}" stroke="${voice.color}" fill="${voice.color}" stroke-width="${f1(0.27 * s)}"/>`;
      }
    }
  });
  const dim = !editing && !print && settings.dim && holes ? `<path class="dim" fill-rule="evenodd" d="M0 0H${an.w}V${an.h}H0Z${holes}"/>` : '';
  svg.innerHTML = dim + hl + ed;
}

function editShapes(an, p, si, sys, r, voice) {
  let out = '';
  sys.forEach((i, idx) => {
    const st = an.staves[i], s = st.s, prev = an.staves[i - 1], next = an.staves[i + 1];
    const top = prev ? (prev.bottom + st.top) / 2 : Math.max(0, st.top - 3.5 * s);
    const bottom = next ? (st.bottom + next.top) / 2 : Math.min(an.h, st.bottom + 5 * s);
    const on = r.idx === idx;
    const tx = st.x1 - 0.3 * s, ty = yOf(an, st, tx, st.top - 1.25 * s);
    out += `<g class="ed${on ? ' on' : ''}" data-p="${p}" data-si="${si}" data-idx="${idx}">`
      + `<path class="ed-hit" d="${bandPath(an, st, { left: 0, right: an.w, top, bottom })}"/>`
      + `<path class="ed-box" d="${bandPath(an, st, { left: st.x0 - 0.3 * s, right: st.x1 + 0.3 * s, top: st.top - 0.9 * s, bottom: st.bottom + 0.9 * s })}"/>`
      + (on ? `<text class="ed-tag" x="${f1(tx)}" y="${f1(ty)}" font-size="${f1(1.9 * s)}" stroke-width="${f1(0.3 * s)}" text-anchor="end">${esc(curVoiceName())}</text>` : '')
      + '</g>';
  });
  const a = an.staves[sys[0]], b = an.staves[sys[sys.length - 1]];
  const x = Math.max(0.6 * a.s, Math.min(a.x0, b.x0) - 1.9 * a.s), tick = 0.7 * a.s;
  out += `<path class="ed-sys" d="M${f1(x + tick)} ${f1(yOf(an, a, x, a.top - 0.9 * a.s))}H${f1(x)}V${f1(yOf(an, b, x, b.bottom + 0.9 * a.s))}H${f1(x + tick)}"/>`;
  return out;
}

function redrawOverlays(view = V) {
  if (!view || view.closed) return;
  if (settings.mode === 'focus' && !view.editing) { relayout(view); return; }
  view.stage.querySelectorAll('.page').forEach((d) => drawOverlay(view, Number(d.dataset.page), d._svg));
}

function rerenderKeepPage() { relayout(V); }
function renderBody() { relayout(V); }

/* ---------- Ansicht "Nur meine Stimme" ---------- */

function splitStrip(s, maxSegW) {
  const { left, right } = s.reg;
  if (right - left <= maxSegW * 1.03) return [{ left, right }];
  const sp = s.st.s, pad = 0.4 * sp;
  const bars = (s.st.bars || []).filter((x) => x > left + 3 * sp && x < right - 2 * sp);
  const segs = [];
  let L = left, guard = 0;
  while (right - L > maxSegW * 1.03 && guard++ < 60) {
    // möglichst gleich lange Teile: Taktstrich nahe der idealen Teilungsstelle wählen
    const rest = Math.ceil((right - L) / maxSegW);
    const ideal = L + (right - L) / rest;
    let cut = -1, bestD = Infinity;
    for (const b of bars) {
      if (b - L < 0.3 * maxSegW || b + pad - L > maxSegW) continue;
      if (right - (b - pad) > maxSegW * (rest - 1) * 1.03) continue; // der Rest muss noch passen
      const dd = Math.abs(b - ideal);
      if (dd < bestD) { bestD = dd; cut = b; }
    }
    if (cut < 0) for (const b of bars) if (b - L >= 0.3 * maxSegW && b + pad - L <= maxSegW) cut = b;
    if (cut > 0) { segs.push({ left: L, right: cut + pad }); L = cut - pad; }
    else {
      const c = L + Math.min(maxSegW, (right - L) / rest + 0.04 * maxSegW);
      segs.push({ left: L, right: c });
      L = c - 0.06 * maxSegW;
    }
  }
  segs.push({ left: L, right });
  return segs;
}

// Maße der Elemente in "Nur meine Stimme" (müssen zum CSS passen)
const FOCUS_PAD = 12, LABEL_H = 30, HINT_H = 48, SEG_GAP = 6, SYS_GAP = 14;

function layoutFocus(view, sz) {
  const pages = view.piece.analysis.pages;
  const voice = voiceById(settings.voice);
  const z = settings.zoom;
  const contW = Math.max(240, Math.min(sz.w - 2 * FOCUS_PAD, 1500));
  const availH = sz.h - 2 * FOCUS_PAD - 4;

  const strips = [], noStaff = [];
  pages.forEach((an, p) => {
    if (!an.staves.length) { noStaff.push(p + 1); return; }
    view.systems[p].forEach((sys, si) => {
      const r = resolved(view, p, si);
      if (r.idx < 0) return;
      const i = sys[r.idx];
      strips.push({ p, an, st: an.staves[i], reg: staffRegion(an, i, sys), pos: r.pos, mp: markPartOf(r) });
    });
  });
  view.stripPending = new Set();
  view.stripsByPage = new Map();
  if (!strips.length) {
    view.frames = [{ kind: 'empty', firstPage: 0, lastPage: 0, html: `Für <b>${esc(curVoiceName())}</b> wurde in diesem Stück keine Notenzeile gefunden.<br><br>Tippe oben auf <b>⋯</b> und dann auf <b>Stimme zuordnen</b>.` }];
    return;
  }

  const maxW = Math.max(...strips.map((s) => (s.reg.right - s.reg.left) / s.an.w));
  const maxH = Math.max(...strips.map((s) => (s.reg.bottom - s.reg.top) / s.an.w));
  // CSS-Pixel pro Seitenbreite; nie so groß, dass eine Zeile nicht mehr auf den Bildschirm passt
  const pxPerUnit = Math.min((contW * z) / maxW, (availH - LABEL_H - SEG_GAP - 4) / maxH);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  view.stripWr = Math.min(3000, Math.ceil(pxPerUnit * dpr));
  const maxSegW = (contW / pxPerUnit); // in Seitenbreiten

  let hint = '';
  const anyPos = strips.find((q) => q.pos);
  const withNotes = strips.some((q) => q.mp && (q.st.notes || []).some((n) => n[2] === q.mp || n[2] === 0));
  if (settings.part && !anyPos) {
    hint = withNotes
      ? `${curVoiceName()}: Wo sich die Stimme teilt, sind deine Noten farbig umkreist.`
      : `${curVoiceName()}: Keine geteilte Stelle erkannt – die ganze Zeile ist deine.`;
  } else if (anyPos) {
    hint = anyPos.pos === 'down' ? `${voice.name}: die unteren Noten (Hälse meist nach unten)` : `${voice.name}: die oberen Noten (Hälse meist nach oben)`;
  }

  // Zeilen in Bildschirmseiten packen (eine Zeile wird nie mittendrin abgeschnitten)
  const frames = [];
  let cur = null;
  const newFrame = () => { cur = { kind: 'focus', items: [], h: 0, firstPage: null, lastPage: null, contW }; frames.push(cur); };
  const add = (it) => {
    cur.items.push(it);
    cur.h += it.h;
    if (it.p != null) { if (cur.firstPage == null) cur.firstPage = it.p; cur.lastPage = it.p; }
  };
  const hasSeg = () => cur.items.some((it) => it.type === 'seg');
  newFrame();
  if (hint) add({ type: 'hint', text: hint, h: HINT_H });
  let lastP = -1;
  for (const s of strips) {
    const segs = splitStrip(s, maxSegW * s.an.w);
    const hCss = ((s.reg.bottom - s.reg.top) / s.an.w) * pxPerUnit;
    s.segs = segs.map((seg, k) => ({ seg, k, w: ((seg.right - seg.left) / s.an.w) * pxPerUnit, h: hCss, url: null, img: null }));
    if (!view.stripsByPage.has(s.p)) view.stripsByPage.set(s.p, []);
    view.stripsByPage.get(s.p).push(s);
    view.stripPending.add(s.p);
    const blockH = (s.p !== lastP ? LABEL_H : 0) + s.segs.reduce((a, sg) => a + sg.h + SEG_GAP, 0) + SYS_GAP;
    if (hasSeg() && cur.h + blockH > availH && blockH <= availH) newFrame();
    if (s.p !== lastP || !cur.items.some((it) => it.type === 'seg' || it.type === 'label')) {
      add({ type: 'label', p: s.p, cont: s.p === lastP, h: LABEL_H });
    }
    lastP = s.p;
    for (const sg of s.segs) {
      if (hasSeg() && cur.h + sg.h + SEG_GAP > availH) {
        newFrame();
        add({ type: 'label', p: s.p, cont: true, h: LABEL_H });
      }
      add({ type: 'seg', p: s.p, s, sg, h: sg.h + SEG_GAP });
    }
    add({ type: 'gap', h: SYS_GAP });
  }
  if (noStaff.length) {
    if (cur.h + 30 > availH) newFrame();
    add({ type: 'note', text: `Ohne erkannte Notenzeilen: Seite ${noStaff.join(', ')} – siehe „Ganze Seite“.`, h: 30 });
  }
  for (const f of frames) {
    if (f.firstPage == null) { f.firstPage = lastP; f.lastPage = lastP; }
    // "Hauptseite" = die Seite, die auf diesem Bildschirm neu beginnt (für Positions-Merken/Ansichtswechsel)
    const start = f.items.find((it) => it.type === 'label' && !it.cont);
    f.mainPage = start ? start.p : f.firstPage;
  }
  view.frames = frames;
  kickStripRendering(view);
}

function buildFocusFrame(view, fr) {
  const voice = voiceById(settings.voice);
  const screen = el('div', { class: 'screen' });
  screen.style.width = fr.contW + 'px';
  for (const it of fr.items) {
    if (it.type === 'hint') {
      screen.append(el('div', { class: 'strip-hint top', title: it.text },
        el('span', { class: 'dot', style: { background: voice.color } }), el('span', { class: 'hint-text', text: it.text })));
    } else if (it.type === 'label') {
      screen.append(el('div', { class: 'strip-page', text: it.cont ? `Seite ${it.p + 1} (Fortsetzung)` : `Seite ${it.p + 1}` }));
    } else if (it.type === 'seg') {
      const img = el('img', { class: 'strip-img', alt: '', draggable: 'false' });
      if (it.sg.url) img.src = it.sg.url;
      it.sg.img = img;
      const box = el('div', { class: 'strip' + (it.sg.k > 0 ? ' cont' : '') }, img);
      box.style.width = it.sg.w + 'px';
      box.style.height = it.sg.h + 'px';
      screen.append(box);
    } else if (it.type === 'gap') {
      screen.append(el('div', { class: 'strip-gap' }));
    } else if (it.type === 'note') {
      screen.append(el('p', { class: 'strip-note', text: it.text }));
    }
  }
  return el('div', { class: 'sheet focus' }, screen);
}

// Die Ausschnitte werden Seite für Seite im Hintergrund berechnet – zuerst die gerade sichtbare
function kickStripRendering(view) {
  if (view.stripLoop || view.closed) return;
  const token = view.renderToken;
  view.stripLoop = (async () => {
    try {
      while (!view.closed && view.renderToken === token && view.stripPending.size) {
        const first = view.frames[view.idx]?.firstPage ?? 0;
        let best = null, bestScore = Infinity;
        for (const p of view.stripPending) {
          const sc = p >= first ? p - first : 1000 + first - p;
          if (sc < bestScore) { bestScore = sc; best = p; }
        }
        view.stripPending.delete(best);
        await renderStripsOfPage(view, best, token);
      }
    } finally {
      view.stripLoop = null;
      if (!view.closed && view.renderToken !== token && view.stripPending?.size) kickStripRendering(view);
    }
  })();
}

async function renderStripsOfPage(view, p, token) {
  const live = () => !view.closed && view.renderToken === token;
  const list = view.stripsByPage.get(p) || [];
  if (!list.length) return;
  const voice = voiceById(settings.voice);
  let canvas = null;
  try {
    canvas = await enqueue(() => (live() ? renderPage(view.pdf, p + 1, view.stripWr) : null));
    if (!canvas || !live()) return;
    const an = list[0].an, g = canvas.width / an.w;
    for (const s of list) {
      for (const sg of s.segs) {
        const seg = sg.seg;
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round((seg.right - seg.left) * g));
        c.height = Math.max(1, Math.round((s.reg.bottom - s.reg.top) * g));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        // in schmalen senkrechten Streifen ausschneiden: rückt schräge/gewölbte Zeilen gerade
        const SW = 8;
        for (let dx = 0; dx < c.width; dx += SW) {
          const sw = Math.min(SW, c.width - dx);
          const sx = seg.left * g + dx;
          const sy = yOf(an, s.st, (sx + sw / 2) / g, s.reg.top) * g;
          const y0 = Math.max(0, sy), y1 = Math.min(canvas.height, sy + c.height); // im Bild bleiben (Safari)
          if (y1 > y0 && sx + sw <= canvas.width) ctx.drawImage(canvas, sx, y0, sw, y1 - y0, dx, y0 - sy, sw, y1 - y0);
        }
        if (s.mp) { // eigene Notenköpfe umkreisen (geteilte Stimme)
          const rr = 0.85 * s.st.s * g;
          ctx.lineWidth = 0.27 * s.st.s * g;
          ctx.strokeStyle = voice.color;
          for (const [x, v, pp] of s.st.notes || []) {
            if ((pp !== s.mp && pp !== 0) || x < seg.left || x > seg.right) continue;
            ctx.beginPath();
            ctx.arc((x - seg.left) * g, (v - s.reg.top) * g, rr, 0, Math.PI * 2);
            ctx.globalAlpha = 0.22; ctx.fillStyle = voice.color; ctx.fill();
            ctx.globalAlpha = 1; ctx.stroke();
          }
        }
        const blob = await canvasToBlob(c, 'image/jpeg', 0.92);
        releaseCanvas(c);
        if (!live()) return;
        const url = URL.createObjectURL(blob);
        view.urls.push(url);
        sg.url = url;
        if (sg.img) sg.img.src = url;
      }
    }
  } catch (err) {
    console.error('Stimme Seite', p + 1, err);
  } finally {
    releaseCanvas(canvas);
  }
}

/* ---------- Bedienung ---------- */

function currentPage() {
  if (!V || !V.frames.length) return 0;
  const f = V.frames[V.idx];
  return f ? f.mainPage ?? f.firstPage : 0;
}

function scrollToPage(p) {
  if (!V || !V.frames.length) return;
  showFrame(V, frameForPage(V, p), 0);
}

// Blättern: dir = +1 weiter, -1 zurück
function turn(dir) {
  const view = V;
  if (!view || !view.frames.length) return;
  const j = view.idx + dir;
  if (j < 0 || j >= view.frames.length) {
    const sh = view.sheet; // am Anfang/Ende: kurz "anstoßen"
    if (sh) { sh.classList.remove('bounce-l', 'bounce-r'); void sh.offsetWidth; sh.classList.add(dir > 0 ? 'bounce-r' : 'bounce-l'); }
    if (dir > 0) toast('Das ist die letzte Seite.', 1500);
    return;
  }
  showFrame(view, j, dir);
}

function setMode(mode) {
  if (!V || !V.systems) return;
  if (settings.mode === mode && !V.editing) return;
  const p = currentPage();
  if (V.editing) { V.editing = false; V.editBar?.remove(); V.editBar = null; }
  setSetting('mode', mode);
  relayout(V, p);
}

function changeZoom(dir) {
  const i = Math.max(0, ZOOMS.indexOf(settings.zoom));
  const j = Math.max(0, Math.min(ZOOMS.length - 1, i + dir));
  if (i === j) return;
  setSetting('zoom', ZOOMS[j]);
  relayout(V, currentPage());
}

function onVoiceChange(kind) {
  if (!V || !V.systems) return;
  if (V.editing) showEditBar();
  redrawOverlays(V);
  if (kind === 'part' || (kind === 'voice' && settings.part)) {
    if (!settings.part) { toast(`${curVoiceName()}: ganze Stimme.`); return; }
    const n = countDivisi(V);
    toast(n
      ? `${curVoiceName()}: In ${n} ${n === 1 ? 'System' : 'Systemen'} teilt sich die Stimme – deine Noten sind dort farbig umkreist.`
      : `${curVoiceName()}: In diesem Stück wurde keine geteilte Stelle erkannt.`, 5000);
  }
}

function onKey(e) {
  if (!V || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target.closest && e.target.closest('input, select, textarea')) return;
  if ($('.modal-back') || $('.pop')) return;
  const k = e.key;
  // Pfeiltasten, Bild auf/ab, Leertaste – so senden auch Bluetooth-Blätterpedale
  if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); turn(1); }
  else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); turn(-1); }
  else if (k === 'Home') { e.preventDefault(); if (V.frames.length) showFrame(V, 0, -1); }
  else if (k === 'End') { e.preventDefault(); if (V.frames.length) showFrame(V, V.frames.length - 1, 1); }
  else if (k === 'Escape' && V.editing) setEditing(false);
}

function onResize() {
  if (!V || !V.systems) return;
  clearTimeout(V.resizeTimer);
  const view = V;
  view.resizeTimer = setTimeout(() => {
    if (view !== V || view.closed) return;
    const sz = stageSize(view);
    if (Math.round(sz.w) + 'x' + Math.round(sz.h) !== view.lastSize) relayout(view);
  }, 250);
}

function viewerMenu(anchor) {
  popover(anchor, [
    { label: 'Drucken …', action: printPiece },
    { label: 'Aufnahme hinzufügen …', action: () => pickRecordingFiles(V) },
    '-',
    { label: 'Stimme zuordnen …', action: () => setEditing(true) },
    { label: 'Andere Stimmen blasser zeigen', check: settings.dim, action: () => { setSetting('dim', !settings.dim); redrawOverlays(V); } },
    '-',
    { label: 'Notenzeilen neu erkennen', action: reanalyze },
    { label: 'Umbenennen …', action: async () => {
      if (V && await renamePiece(V.piece)) { $('.viewer .title').textContent = V.piece.title; document.title = V.piece.title + ' – Chornoten'; }
    } },
    '-',
    { label: 'Hilfe', action: showHelp },
  ]);
}

async function reanalyze() {
  const view = V;
  if (!view || !view.pdf) return;
  const p = currentPage();
  await runAnalysis(view, 'Notenzeilen werden neu erkannt');
  if (view.closed) return;
  computeStructure(view);
  relayout(view, p);
}

/* ---------- Stimme zuordnen ---------- */

function setEditing(on) {
  const view = V;
  if (!view || !view.systems) return;
  const p = currentPage();
  view.editing = on;
  view.onlyThis = false;
  view.editBar?.remove();
  view.editBar = null;
  if (on) showEditBar();
  // Platz für die Leiste unten berücksichtigen: Seite neu einpassen
  relayout(view, p);
}

function showEditBar() {
  const view = V;
  if (!view) return;
  view.editBar?.remove();
  const voice = voiceById(settings.voice);
  const sel = el('select', { 'aria-label': 'Notenzeilen pro System' },
    el('option', { value: '0', text: 'automatisch' }),
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => el('option', { value: String(n), text: String(n) })));
  sel.value = String(view.piece.forceSize || 0);
  sel.addEventListener('change', () => {
    view.piece.forceSize = Number(sel.value);
    view.piece.sysOverrides = {};
    db.putPiece(view.piece).catch(console.error);
    computeStructure(view);
    redrawOverlays(view);
  });
  const only = el('input', { type: 'checkbox' });
  only.checked = view.onlyThis;
  only.addEventListener('change', () => { view.onlyThis = only.checked; });
  const bar = el('div', { class: 'edit-bar', role: 'region', 'aria-label': 'Stimme zuordnen' },
    el('div', { class: 'edit-text', html:
      `<b>Stimme zuordnen: <span style="color:${voice.color}">${esc(curVoiceName())}</span></b> – tippe auf die Notenzeile, in der ${esc(curVoiceName())} singt. Das gilt dann für alle Systeme mit gleich vielen Notenzeilen.` }),
    el('div', { class: 'edit-row' },
      el('label', { class: 'chk' }, only, el('span', { text: 'Nur dieses eine System ändern' })),
      el('label', { class: 'sel' }, el('span', { text: 'Zeilen pro System:' }), sel),
      el('div', { class: 'edit-btns' },
        el('button', { class: 'btn ghost', type: 'button', text: 'Automatik', title: 'Eigene Zuordnung für diese Stimme löschen', onclick: resetVoice }),
        el('button', { class: 'btn primary', type: 'button', text: 'Fertig', onclick: () => setEditing(false) }))));
  view.root.append(bar);
  view.editBar = bar;
}

function onStageClick(e) {
  if (!V || !V.editing) return;
  const g = e.target.closest && e.target.closest('g.ed');
  if (!g) return;
  assignVoice(V, Number(g.dataset.p), Number(g.dataset.si), Number(g.dataset.idx));
}

function assignVoice(view, p, si, idx) {
  const piece = view.piece, voice = voiceKey(), sys = view.systems[p][si];
  const name = curVoiceName();
  if (view.onlyThis) {
    piece.sysOverrides ||= {};
    const m = (piece.sysOverrides[voice] ||= {});
    const cur = resolved(view, p, si).idx;
    m[p + ':' + si] = cur === idx ? -1 : idx;
    toast(cur === idx ? `${name}: in diesem System keine Zeile.` : `${name}: nur dieses System geändert.`);
  } else {
    piece.overrides ||= {};
    (piece.overrides[voice] ||= {})[sys.length] = idx;
    const n = countSystemsOfSize(view, sys.length);
    toast(`${name} = ${idx + 1}. von ${sys.length} Zeilen – übernommen für ${n} ${n === 1 ? 'System' : 'Systeme'}.`);
  }
  db.putPiece(piece).catch(console.error);
  redrawOverlays(view);
}

function resetVoice() {
  const view = V;
  if (!view) return;
  const v = voiceKey();
  if (view.piece.overrides) delete view.piece.overrides[v];
  if (view.piece.sysOverrides) delete view.piece.sysOverrides[v];
  db.putPiece(view.piece).catch(console.error);
  redrawOverlays(view);
  toast('Automatische Erkennung wiederhergestellt.');
}

/* ============================== Aufnahmen ============================== */
// Z. B. Sprachnachrichten der Chorleitung, die eine Stimme eingesungen hat. Sie gehören zu einem Stück
// (piece.recordings = [{ id, name, type, size, addedAt }]); die Tondaten liegen in db unter "audio:<id>".

const AUDIO_EXT = /\.(opus|ogg|oga|m4a|mp3|aac|wav|amr|3gp|flac|webm)$/i;
const AUDIO_ACCEPT = 'audio/*,.opus,.ogg,.oga,.m4a,.mp3,.aac,.wav,.amr';
const isAudio = (type, name) => /^audio\//.test(type || '') || type === 'application/ogg' || AUDIO_EXT.test(name || '');

function audioTypeOf(name) {
  const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase();
  return { opus: 'audio/ogg', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', mp3: 'audio/mpeg', aac: 'audio/aac', wav: 'audio/wav',
    amr: 'audio/amr', '3gp': 'audio/3gpp', flac: 'audio/flac', webm: 'audio/webm' }[ext] || 'audio/ogg';
}

// WhatsApp nennt Sprachnachrichten z. B. "PTT-20261205-WA0003.opus" – daraus wird "Sprachnachricht vom 5.12.2026"
function recordingName(file) {
  const n = file.name || '';
  const m = n.match(/^(?:PTT|AUD)-(\d{4})(\d{2})(\d{2})-WA\d+/i);
  if (m) return `${/^PTT/i.test(n) ? 'Sprachnachricht' : 'Aufnahme'} vom ${Number(m[3])}.${Number(m[2])}.${m[1]}`;
  const base = n.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return base && base !== 'Aufnahme' ? base : `Aufnahme vom ${new Date().toLocaleDateString('de-DE')}`;
}

// Aufnahmen speichern; gibt die neuen IDs zurück
async function addRecordings(piece, files) {
  const ids = [];
  for (const f of files) {
    const rec = { id: newId(), name: recordingName(f), type: f.type || audioTypeOf(f.name || ''), size: f.size, addedAt: Date.now() };
    const before = piece.recordings || [];
    try {
      const data = await f.arrayBuffer();
      piece.recordings = [...before, rec];
      await db.putRecording(piece, rec.id, data, rec.type);
      ids.push(rec.id);
    } catch (err) {
      console.error(err);
      piece.recordings = before;
      alert(`„${rec.name}“ konnte nicht gespeichert werden: ${err.message || err}\n\nIst vielleicht der Speicher voll?`);
    }
  }
  if (ids.length) navigator.storage?.persist?.().catch(() => {});
  return ids;
}

// Über "Teilen" angekommene Aufnahmen: fragen, zu welchem Stück sie gehören, dann dort öffnen
async function assignSharedRecordings(files) {
  const pieces = await db.getAllPieces();
  if (!pieces.length) {
    toast('Füge zuerst die Noten des Stücks hinzu. Danach die Aufnahme noch einmal an Chornoten schicken.', 7000);
    return;
  }
  pieces.sort((a, b) => a.title.localeCompare(b.title, 'de', { sensitivity: 'base' }));
  const what = files.length === 1 ? `„${recordingName(files[0])}“` : `Die ${files.length} Aufnahmen`;
  const piece = await pickPiece(`${what} – zu welchem Stück ${files.length === 1 ? 'gehört sie' : 'gehören sie'}?`, pieces);
  if (!piece) { toast('Die Aufnahme wurde nicht gespeichert.'); return; }
  const target = V && V.piece.id === piece.id ? V.piece : piece; // offenes Stück: dessen Daten ergänzen
  const ids = await addRecordings(target, files);
  if (!ids.length) return;
  toast(`${ids.length === 1 ? 'Aufnahme' : ids.length + ' Aufnahmen'} bei „${piece.title}“ gespeichert.`, 4000);
  if (V && V.piece.id === piece.id) { updateListenBtn(V); openAudioBar(V, ids[0], false); return; }
  openRecordingNext = { pieceId: piece.id, recId: ids[0] };
  location.hash = '#/stueck/' + encodeURIComponent(piece.id);
}

// Auswahl-Dialog: Liste der Stücke (ab 9 Stücken mit Suche). Liefert das Stück oder null.
function pickPiece(text, pieces) {
  return new Promise((resolve) => {
    const back = el('div', { class: 'modal-back' });
    const done = (p) => { back.remove(); resolve(p); };
    back.addEventListener('click', (e) => { if (e.target === back) done(null); });
    const list = el('div', { class: 'pick-list' }, ...pieces.map((p) =>
      el('button', { class: 'pick-item', type: 'button', 'data-title': p.title.toLowerCase(), onclick: () => done(p) },
        el('span', { class: 'piece-icon', html: ICON.score }), el('span', { class: 'pick-title', text: p.title }))));
    let search = null;
    if (pieces.length > 8) {
      search = el('input', { type: 'search', class: 'search', placeholder: 'Stück suchen …', 'aria-label': 'Stück suchen' });
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        list.querySelectorAll('.pick-item').forEach((b) => { b.hidden = !!q && !b.dataset.title.includes(q); });
      });
    }
    back.append(el('div', { class: 'modal pick', role: 'dialog', 'aria-label': 'Aufnahme zuordnen' },
      el('h2', { text: 'Aufnahme zuordnen' }),
      el('p', { text }),
      search, list,
      el('div', { class: 'modal-btns' }, el('button', { class: 'btn ghost', type: 'button', text: 'Abbrechen', onclick: () => done(null) }))));
    document.body.append(back);
  });
}

// "⋯ → Aufnahme hinzufügen": Audiodatei vom Gerät wählen (geht überall, auch auf iPad und PC)
function pickRecordingFiles(view) {
  if (!view || view.closed) return;
  view.recInput?.remove();
  const input = el('input', { type: 'file', accept: AUDIO_ACCEPT, multiple: true, class: 'hidden-input', 'aria-hidden': 'true', tabindex: '-1' });
  input.addEventListener('change', async () => {
    const files = [...input.files].filter((f) => isAudio(f.type, f.name));
    input.remove();
    if (!files.length) { toast('Bitte eine Aufnahme (Audiodatei) auswählen.'); return; }
    const ids = await addRecordings(view.piece, files);
    if (!ids.length || view.closed) return;
    toast(ids.length === 1 ? 'Aufnahme hinzugefügt.' : `${ids.length} Aufnahmen hinzugefügt.`);
    updateListenBtn(view);
    openAudioBar(view, ids[0], false);
  });
  view.recInput = input;
  view.root.append(input);
  input.click();
}

function updateListenBtn(view) {
  const n = view.piece.recordings?.length || 0;
  view.listenBtn.hidden = !n;
  view.listenBtn.querySelector('.lbl').textContent = n > 1 ? `Anhören (${n})` : 'Anhören';
  view.listenBtn.setAttribute('aria-pressed', String(!!view.audioBar));
}

function toggleAudioBar(view) {
  if (view.audioBar) closeAudioBar(view);
  else openAudioBar(view, view.recId, true);
}

// Abspiel-Leiste über der Blätter-Leiste. Die Aufnahme läuft weiter, während man blättert.
async function openAudioBar(view, recId = null, autoplay = false) {
  const recs = view.piece.recordings || [];
  if (!recs.length || view.closed) return;
  const rec = recs.find((r) => r.id === recId) || recs[recs.length - 1]; // sonst die neueste
  if (!view.audioBar) {
    const audio = el('audio', { class: 'rec-audio', controls: true, preload: 'metadata' });
    audio.addEventListener('error', () => {
      if (audio.getAttribute('src')) toast('Diese Aufnahme kann das Gerät leider nicht abspielen.', 5000);
    });
    const sel = el('select', { class: 'rec-select', 'aria-label': 'Aufnahme wählen' });
    sel.addEventListener('change', () => openAudioBar(view, sel.value, true));
    const name = el('span', { class: 'rec-name' });
    const more = el('button', { class: 'icon-btn plain', type: 'button', title: 'Aufnahme umbenennen oder löschen', 'aria-label': 'Aufnahme umbenennen oder löschen', html: ICON.more });
    more.addEventListener('click', () => popover(more, [
      { label: 'Umbenennen …', action: () => renameRecording(view) },
      { label: 'Löschen …', danger: true, action: () => deleteRecordingUI(view) },
    ]));
    const close = el('button', { class: 'icon-btn plain', type: 'button', title: 'Schließen', 'aria-label': 'Abspiel-Leiste schließen', html: ICON.close, onclick: () => closeAudioBar(view) });
    const bar = el('div', { class: 'audio-bar', role: 'region', 'aria-label': 'Aufnahme anhören' },
      el('span', { class: 'rec-ico', html: ICON.listen }), el('div', { class: 'rec-pick' }, name, sel), audio, more, close);
    view.root.insertBefore(bar, view.navbar);
    Object.assign(view, { audioBar: bar, audio, recSelect: sel, recName: name, recId: null });
    updateListenBtn(view);
    relayout(view, currentPage()); // die Noten rücken etwas zusammen
  }
  view.recSelect.replaceChildren(...recs.map((r) => el('option', { value: r.id, text: r.name })));
  view.recSelect.value = rec.id;
  view.recSelect.hidden = recs.length < 2;
  view.recName.textContent = rec.name;
  view.recName.hidden = recs.length > 1;
  if (view.recId !== rec.id) {
    view.recId = rec.id;
    const f = await db.getRecording(rec.id);
    if (view.closed || !view.audio || view.recId !== rec.id) return;
    if (!f) { toast('Die Aufnahme fehlt. Bitte löschen und neu hinzufügen.', 5000); return; }
    if (view.audioUrl) URL.revokeObjectURL(view.audioUrl);
    view.audioUrl = URL.createObjectURL(new Blob([f.data], { type: f.type || rec.type || 'audio/ogg' }));
    view.audio.src = view.audioUrl;
  }
  if (autoplay) view.audio.play().catch(() => { /* Gerät erlaubt kein automatisches Abspielen: dann ▶ antippen */ });
}

function stopAudio(view) {
  if (view.audio) { view.audio.pause(); view.audio.removeAttribute('src'); view.audio.load(); }
  if (view.audioUrl) { URL.revokeObjectURL(view.audioUrl); view.audioUrl = null; }
}

function closeAudioBar(view) {
  if (!view.audioBar) return;
  stopAudio(view);
  view.audioBar.remove();
  Object.assign(view, { audioBar: null, audio: null, recSelect: null, recName: null });
  updateListenBtn(view);
  if (!view.closed) relayout(view, currentPage());
}

async function renameRecording(view) {
  const rec = (view.piece.recordings || []).find((r) => r.id === view.recId);
  if (!rec) return;
  const name = prompt('Neuer Name für die Aufnahme:', rec.name);
  if (name == null || !name.trim()) return;
  rec.name = name.trim();
  await db.putPiece(view.piece);
  openAudioBar(view, rec.id, false);
}

async function deleteRecordingUI(view) {
  const rec = (view.piece.recordings || []).find((r) => r.id === view.recId);
  if (!rec || !confirm(`Aufnahme „${rec.name}“ löschen?`)) return;
  view.piece.recordings = view.piece.recordings.filter((r) => r.id !== rec.id);
  await db.deleteRecording(view.piece, rec.id);
  toast('Aufnahme gelöscht.');
  updateListenBtn(view);
  if (view.piece.recordings.length) { view.recId = null; openAudioBar(view, null, false); } else closeAudioBar(view);
}

/* ============================== Drucken ============================== */
// Alle Seiten mit markierter Stimme drucken (oder im Druckdialog als PDF speichern). Die Seiten kommen
// als Bilder mit der Markierung darüber in einen eigenen Druckbereich; beim Drucken ist nur dieser sichtbar.

const PRINT_PX = 2000;               // Bildbreite je Seite: reicht für etwa 250 dpi auf A4
const PRINT_MM = { w: 198, h: 284 }; // Fläche je Blatt: A4 mit 6 mm Rand (siehe @page in app.css)
let printJob = null;                 // bleibt bis zum nächsten Druck oder bis das Stück geschlossen wird
                                     // (Android baut die Vorschau erst nach window.print() auf)

function clearPrint() {
  if (!printJob) return;
  printJob.root.remove();
  printJob.urls.forEach((u) => URL.revokeObjectURL(u));
  document.documentElement.classList.remove('printing');
  printJob = null;
}

function printPageEl(view, p, url) {
  const an = view.piece.analysis.pages[p];
  const ratio = an.w / an.h;
  let w = PRINT_MM.w, h = w / ratio;
  if (h > PRINT_MM.h) { h = PRINT_MM.h; w = h * ratio; }
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'overlay');
  svg.setAttribute('viewBox', `0 0 ${an.w} ${an.h}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  drawOverlay(view, p, svg, { print: true });
  const sheet = el('div', { class: 'print-sheet', style: { width: w.toFixed(1) + 'mm', height: h.toFixed(1) + 'mm' } },
    el('img', { class: 'print-img', alt: `Seite ${p + 1}`, src: url }), svg);
  return el('div', { class: 'print-page' }, sheet);
}

async function printPiece() {
  const view = V;
  if (!view || !view.pdf || !view.systems) return;
  if (view.editing) setEditing(false);
  clearPrint();
  const pages = view.piece.analysis.pages;
  const job = { root: el('div', { class: 'print-root' }), urls: [] };
  const pm = progressModal('Druck wird vorbereitet');
  try {
    for (let p = 0; p < pages.length; p++) {
      pm.update(`Seite ${p + 1} von ${pages.length} …`, p / pages.length);
      const url = await enqueue(async () => {
        const c = await renderPage(view.pdf, p + 1, PRINT_PX);
        try { return URL.createObjectURL(await canvasToBlob(c, 'image/jpeg', 0.92)); } finally { releaseCanvas(c); }
      });
      job.urls.push(url);
      if (view.closed) throw new Error('Stück wurde geschlossen');
      job.root.append(printPageEl(view, p, url));
    }
    pm.update('Druckvorschau wird geöffnet …', 1);
    await Promise.all([...job.root.querySelectorAll('img')].map((im) => im.decode().catch(() => {})));
  } catch (err) {
    job.urls.forEach((u) => URL.revokeObjectURL(u));
    pm.close();
    if (!view.closed) { console.error(err); toast('Der Druck konnte nicht vorbereitet werden.', 5000); }
    return;
  }
  pm.close();
  if (view.closed || V !== view) { job.urls.forEach((u) => URL.revokeObjectURL(u)); return; }
  printJob = job;
  document.body.append(job.root);
  document.documentElement.classList.add('printing');
  document.title = `${view.piece.title} – ${curVoiceName()}`; // Vorschlag für den Dateinamen beim Speichern als PDF
  window.addEventListener('afterprint', () => { if (V === view) document.title = view.piece.title + ' – Chornoten'; }, { once: true });
  window.print();
}

/* ============================== Hilfe ============================== */

function showHelp() {
  closePopover();
  const back = el('div', { class: 'modal-back' });
  const close = () => back.remove();
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  back.append(el('div', { class: 'modal help', role: 'dialog', 'aria-label': 'Hilfe' },
    el('button', { class: 'icon-btn plain modal-x', type: 'button', 'aria-label': 'Schließen', html: ICON.close, onclick: close }),
    el('div', { html: `
      <h2>So funktioniert Chornoten</h2>
      <ol>
        <li><b>Noten hinzufügen:</b> In der Übersicht auf <b>Noten hinzufügen</b> tippen und PDF-Dateien auswählen (z. B. aus OneDrive). Oder in WhatsApp, OneDrive &amp; Co. ein PDF über <b>Teilen → Chornoten</b> schicken (Android; in WhatsApp das PDF lange antippen → <b>⋮</b> → <b>Teilen</b>). Die App sucht dabei auf jeder Seite die Notenzeilen.</li>
        <li><b>Stimme wählen:</b> Oben <b>S / A / T / B</b> antippen. Die Wahl gilt für alle Stücke.</li>
        <li><b>Ganze Seite:</b> Deine Notenzeile ist gelb markiert, die anderen Stimmen sind etwas blasser.</li>
        <li><b>Nur meine Stimme:</b> Zeigt nur deine Zeilen untereinander. Mit <b>−</b> und <b>+</b> (unten links) vergrößern – lange Zeilen werden dann an Taktstrichen geteilt.</li>
      </ol>
      <h3>Geteilte Stimme (z. B. Bass 1 / Bass 2)</h3>
      <p>Neben S / A / T / B auf <b>1</b> oder <b>2</b> tippen. Wo sich deine Stimme in einer Notenzeile teilt, werden deine Notenköpfe farbig umkreist: <b>1</b> = obere Noten (Hals nach oben bzw. oberer Ton im Akkord), <b>2</b> = untere Noten. Stellen, an denen beide dasselbe singen, werden mit umkreist. Nochmal auf die Zahl tippen = wieder ganze Stimme.</p>
      <p>Das klappt am besten bei sauberen Scans. Bei unscharfen Fotos wird eventuell nichts umkreist – dann hilft die Markierung am Rand (z. B. „B1“).</p>
      <h3>Drucken</h3>
      <p>Im Stück oben auf <b>⋯</b> → <b>Drucken</b>. Gedruckt werden alle Seiten, deine Stimme ist gelb markiert wie mit einem Textmarker. Im Druckdialog kannst du statt eines Druckers auch <b>„Als PDF speichern“</b> wählen.</p>
      <h3>Aufnahmen, z. B. von der Chorleitung</h3>
      <p><b>Android:</b> Die Sprachnachricht in WhatsApp lange antippen → oben <b>⋮</b> → <b>Teilen</b> → <b>Chornoten</b>, dann das Stück antippen.<br>
         <b>Alle Geräte:</b> Im Stück oben auf <b>⋯</b> → <b>Aufnahme hinzufügen</b> und die Audiodatei auswählen.<br>
         Hat ein Stück eine Aufnahme, steht unten rechts <b>Anhören</b>. Die Aufnahme läuft weiter, während du blätterst.</p>
      <h3>Falsche Zeile markiert?</h3>
      <p>Oben auf <b>⋯</b> → <b>Stimme zuordnen</b> und die richtige Notenzeile antippen. Das gilt automatisch für alle Systeme mit gleich vielen Notenzeilen. Für Ausnahmen vorher <b>„Nur dieses eine System ändern“</b> ankreuzen.</p>
      <p>Sind Systeme falsch zusammengefasst, stelle bei <b>„Zeilen pro System“</b> die richtige Anzahl ein (z. B. 4 bei Sopran, Alt, Tenor, Bass untereinander).</p>
      <h3>Blättern</h3>
      <p>Die Noten werden seitenweise angezeigt – ohne Scrollen. Auf breiten Bildschirmen stehen zwei Seiten nebeneinander. Solange ein Stück offen ist, bleibt der Bildschirm an.</p>
      <p><b>Tablet:</b> nach links wischen = weiter, nach rechts wischen = zurück.<br>
         <b>PC:</b> Pfeiltaste → = weiter, ← = zurück (auch ↓/↑, Bild auf/ab, Leertaste, Mausrad).<br>
         Außerdem gibt es die Knöpfe ◀ ▶ unten, und Bluetooth-Blätterpedale funktionieren auch.</p>
      <h3>Als App installieren</h3>
      <p><b>iPad:</b> In Safari auf <b>Teilen</b> → <b>Zum Home-Bildschirm</b>.<br>
         <b>Android-Tablet:</b> In Chrome Menü <b>⋮</b> → <b>App installieren</b>.<br>
         <b>PC:</b> In Edge oder Chrome rechts in der Adresszeile auf das Installieren-Symbol klicken.</p>
      <h3>Wo sind meine Noten?</h3>
      <p>Nur auf diesem Gerät, innerhalb der App. Es wird nichts ins Internet hochgeladen. Behalte die Original-PDFs (z. B. in OneDrive) als Sicherung.</p>
      <p class="muted">Chornoten ${APP_VERSION}</p>` })));
  document.body.append(back);
}

/* ============================== Test-Hilfe (Entwicklung) ============================== */

window.chornoten = {
  async importUrls(urls) {
    const files = [];
    for (const u of urls) {
      const r = await fetch(u);
      if (!r.ok) throw new Error(u + ': ' + r.status);
      files.push(new File([await r.blob()], decodeURIComponent(u.split('/').pop()), { type: 'application/pdf' }));
    }
    const n = await importFiles(files);
    if (!V) await showLibrary();
    return n;
  },
  db,
  get view() { return V; },
};
