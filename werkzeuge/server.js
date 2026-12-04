#!/usr/bin/env node
// Kleiner Webserver, um Chornoten am PC zu benutzen (nur auf diesem Rechner erreichbar).
//   node werkzeuge/server.js          -> http://localhost:8765/
//   node werkzeuge/server.js --open   -> öffnet zusätzlich den Browser
//   --test  stellt die PDFs aus dem Chor-Ordner unter /__testpdfs/ bereit (nur zum Testen)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const args = process.argv.slice(2);
const portArg = args.find((a) => a.startsWith('--port='));
const PORT = Number(process.env.PORT || (portArg ? portArg.split('=')[1] : 8765));
const ROOT = path.resolve(__dirname, '..', 'app');
const TEST_DIR = args.includes('--test') ? path.resolve(__dirname, '..', '..') : null;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.pfb': 'application/octet-stream',
  '.ttf': 'font/ttf',
  '.icc': 'application/vnd.iccprofile',
  '.txt': 'text/plain; charset=utf-8',
};

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { return send(res, 400, 'Ungültige Adresse'); }

  if (TEST_DIR && req.method === 'POST' && urlPath.startsWith('/__save/')) {
    const name = path.basename(urlPath.slice('/__save/'.length));
    const dir = (args.find((a) => a.startsWith('--save-dir=')) || '').slice('--save-dir='.length) || require('os').tmpdir();
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, name), Buffer.concat(chunks));
      send(res, 200, path.join(dir, name));
    });
    return;
  }

  if (TEST_DIR && urlPath.startsWith('/__testpdfs/')) {
    const name = urlPath.slice('/__testpdfs/'.length);
    if (!name) {
      const list = fs.readdirSync(TEST_DIR).filter((f) => /\.pdf$/i.test(f));
      return send(res, 200, JSON.stringify(list), TYPES['.json']);
    }
    if (name.includes('/') || name.includes('\\') || !/\.pdf$/i.test(name)) return send(res, 403, 'Nein');
    return fs.readFile(path.join(TEST_DIR, name), (err, data) => (err ? send(res, 404, 'Nicht gefunden') : send(res, 200, data, TYPES['.pdf'])));
  }

  let file = path.normalize(path.join(ROOT, urlPath));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return send(res, 403, 'Nein');
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (err2, data) => {
      if (err2) return send(res, 404, 'Nicht gefunden');
      send(res, 200, data, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
    });
  });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} ist schon belegt – läuft Chornoten vielleicht schon? Dann einfach http://localhost:${PORT}/ öffnen.`);
    if (args.includes('--open')) exec(`start "" "http://localhost:${PORT}/"`);
  } else {
    console.error(err);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}/`;
  console.log(`Chornoten läuft: ${url}`);
  console.log('Zum Beenden dieses Fenster schließen (oder Strg+C).');
  if (args.includes('--open')) exec(process.platform === 'win32' ? `start "" "${url}"` : `xdg-open "${url}"`);
});
