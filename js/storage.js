// Saves the map, characters and own sounds in this browser, on this computer. Nothing is uploaded.
const DB = 'dnd-tabletop', STORE = 'table';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function load(key) {
  try { return await run('readonly', s => s.get(key)); } catch { return undefined; }
}
export async function save(key, value) {
  try { await run('readwrite', s => s.put(value, key)); return true; } catch { return false; }
}

export async function loadAll(prefix) {
  try { return await run('readonly', s => s.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'))); } catch { return []; }
}
export async function remove(key) {
  try { await run('readwrite', s => s.delete(key)); } catch { /* nothing was stored */ }
}

// Shrinks a picked picture so that it stays fast and small enough to keep.
export async function readMapImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 3072 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.88);
}
