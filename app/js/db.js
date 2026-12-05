// Speicher auf dem Gerät (IndexedDB): Stücke (Infos + Erkennung), die PDF-Dateien selbst
// und Aufnahmen (z. B. Sprachnachrichten der Chorleitung). Aufnahmen liegen im selben Speicher
// wie die PDFs, unter "audio:<id>" – so braucht die Datenbank kein Update.

const DB_NAME = 'chornoten';
const DB_VERSION = 1;
let dbPromise = null;

function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('pieces')) db.createObjectStore('pieces', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); dbPromise = null; }; // spätere Versionen nicht blockieren
        resolve(db);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Die Datenbank ist gerade blockiert.'));
    });
  }
  return dbPromise;
}

async function run(stores, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Speichern abgebrochen'));
    const req = fn(tx);
    if (req && 'onsuccess' in req) req.onsuccess = () => { result = req.result; };
  });
}

const audioKey = (id) => 'audio:' + id;

export const getAllPieces = () => run(['pieces'], 'readonly', (tx) => tx.objectStore('pieces').getAll());
export const getPiece = (id) => run(['pieces'], 'readonly', (tx) => tx.objectStore('pieces').get(id));
export const putPiece = (piece) => run(['pieces'], 'readwrite', (tx) => tx.objectStore('pieces').put(piece));
export const getFile = (id) => run(['files'], 'readonly', (tx) => tx.objectStore('files').get(id));
export const putFile = (id, data) => run(['files'], 'readwrite', (tx) => tx.objectStore('files').put({ id, data }));

// Aufnahme speichern und das Stück (mit der ergänzten Liste piece.recordings) in einem Schritt sichern
export const putRecording = (piece, id, data, type) =>
  run(['pieces', 'files'], 'readwrite', (tx) => {
    tx.objectStore('files').put({ id: audioKey(id), data, type });
    tx.objectStore('pieces').put(piece);
  });
export const getRecording = (id) => run(['files'], 'readonly', (tx) => tx.objectStore('files').get(audioKey(id)));
export const deleteRecording = (piece, id) =>
  run(['pieces', 'files'], 'readwrite', (tx) => {
    tx.objectStore('files').delete(audioKey(id));
    tx.objectStore('pieces').put(piece);
  });

export const deletePiece = (id, recordingIds = []) =>
  run(['pieces', 'files'], 'readwrite', (tx) => {
    tx.objectStore('pieces').delete(id);
    tx.objectStore('files').delete(id);
    for (const r of recordingIds) tx.objectStore('files').delete(audioKey(r));
  });
