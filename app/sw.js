// Offline-Modus: alle App-Dateien werden auf dem Gerät zwischengespeichert.
// Bei jeder neuen App-Version VERSION erhöhen, dann holt sich das Gerät die neuen Dateien.
const VERSION = 'v7';
const CACHE = 'chornoten-' + VERSION;
const INBOX = 'chornoten-inbox'; // hier landen PDFs und Aufnahmen, die über "Teilen" an die App geschickt werden
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/analyze.js',
  './js/db.js',
  './js/pdfview.js',
  './js/voices.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './vendor/pdfjs/pdf.min.mjs',
  './vendor/pdfjs/pdf.worker.min.mjs',
  './vendor/pdfjs/wasm/jbig2.wasm',
  './vendor/pdfjs/wasm/jbig2_nowasm_fallback.js',
  './vendor/pdfjs/wasm/openjpeg.wasm',
  './vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js',
  './vendor/pdfjs/wasm/qcms_bg.wasm',
  './vendor/pdfjs/iccs/CGATS001Compat-v2-micro.icc',
  './vendor/pdfjs/standard_fonts/FoxitDingbats.pfb',
  './vendor/pdfjs/standard_fonts/FoxitFixed.pfb',
  './vendor/pdfjs/standard_fonts/FoxitFixedBold.pfb',
  './vendor/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb',
  './vendor/pdfjs/standard_fonts/FoxitFixedItalic.pfb',
  './vendor/pdfjs/standard_fonts/FoxitSerif.pfb',
  './vendor/pdfjs/standard_fonts/FoxitSerifBold.pfb',
  './vendor/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb',
  './vendor/pdfjs/standard_fonts/FoxitSerifItalic.pfb',
  './vendor/pdfjs/standard_fonts/FoxitSymbol.pfb',
  './vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf',
  './vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf',
  './vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf',
  './vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => /^chornoten-v\d+$/.test(k) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// "Teilen → Chornoten" (z. B. aus WhatsApp oder OneDrive): Android schickt die Datei per POST an
// ./share-target – PDFs im Feld "pdf", Aufnahmen (Sprachnachrichten) im Feld "audio".
// Wir legen sie in den Eingangskorb und öffnen die App, die sie dann übernimmt.
async function receiveShare(req) {
  const back = (q) => Response.redirect(new URL('./?shared=' + q, self.location).href, 303);
  try {
    const form = await req.formData();
    const files = [...form.getAll('pdf'), ...form.getAll('audio')].filter((f) => f && typeof f === 'object' && 'size' in f && f.size > 0);
    const inbox = await caches.open(INBOX);
    const stamp = Date.now();
    await Promise.all(files.map((f, i) => inbox.put(
      new Request(new URL(`./__inbox/${stamp}-${i}`, self.location).href),
      new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name || '') } })
    )));
    return back(files.length);
  } catch (err) {
    return back('error');
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share-target')) {
    event.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
