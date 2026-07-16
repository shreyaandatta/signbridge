/**
 * Personal sign library (DESIGN §14). IndexedDB, explicit schema version, never leaves the
 * device. Each sign stores its taught exemplar feature vectors so the KNN classifier can
 * recognize it immediately. Export/import as a local JSON file is the user-owned backup
 * and the answer to "I cleared my browser data".
 */
const DB_NAME = 'signbridge';
const DB_VERSION = 1;
const STORE = 'personalSigns';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'name' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const result = fn(store);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export class SignLibrary {
  async list() {
    const db = await openDb();
    const out = await new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** @param {string} name @param {number[][]} exemplars feature vectors */
  async save(name, exemplars) {
    const clean = name.trim();
    if (!clean) throw new Error('A sign needs a name.');
    const db = await openDb();
    const record = {
      name: clean,
      exemplars: exemplars.map((v) => Array.from(v)),
      createdAt: Date.now(),
    };
    await tx(db, 'readwrite', (store) => store.put(record));
    db.close();
    return record;
  }

  async delete(name) {
    const db = await openDb();
    await tx(db, 'readwrite', (store) => store.delete(name));
    db.close();
  }

  async export() {
    const signs = await this.list();
    return JSON.stringify({ schema: DB_VERSION, exportedAt: Date.now(), signs }, null, 2);
  }

  async import(json) {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    if (!Array.isArray(data.signs)) throw new Error('That file isn’t a Signbridge sign library.');
    const db = await openDb();
    await tx(db, 'readwrite', (store) => {
      for (const s of data.signs) {
        if (s.name && Array.isArray(s.exemplars)) store.put(s);
      }
    });
    db.close();
    return data.signs.length;
  }
}
