// PDF-Seiten als Bild berechnen (mit PDF.js von Mozilla, liegt offline in vendor/pdfjs).
import * as pdfjsLib from '../vendor/pdfjs/pdf.min.mjs';

const BASE = new URL('../vendor/pdfjs/', import.meta.url).href;
pdfjsLib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';

const MAX_PIXELS = 16_000_000; // Grenze für Canvas-Größe (v. a. iPad)

export async function openPdf(data) {
  // Kopie übergeben: PDF.js gibt den Speicher an seinen Worker weiter
  const bytes = new Uint8Array(data.slice(0));
  return pdfjsLib.getDocument({
    data: bytes,
    wasmUrl: BASE + 'wasm/',
    standardFontDataUrl: BASE + 'standard_fonts/',
    iccUrl: BASE + 'iccs/',
    isEvalSupported: false,
    enableXfa: false,
  }).promise;
}

export async function renderPage(pdf, pageNumber, targetWidth) {
  const page = await pdf.getPage(pageNumber);
  try {
    const base = page.getViewport({ scale: 1 });
    let scale = targetWidth / base.width;
    if (base.width * scale * base.height * scale > MAX_PIXELS) {
      scale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
    }
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    // intent "print": zeichnet ohne requestAnimationFrame – läuft auch weiter, wenn die App kurz im Hintergrund ist
    await page.render({ canvas, viewport, intent: 'print' }).promise;
    return canvas;
  } finally {
    page.cleanup();
  }
}

export function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.9) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Bild konnte nicht erzeugt werden'))), type, quality);
  });
}

export function closePdf(pdf) {
  try { pdf?.loadingTask?.destroy(); } catch { /* egal */ }
}

export function releaseCanvas(c) {
  if (c) { c.width = 0; c.height = 0; }
}
