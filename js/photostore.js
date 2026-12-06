'use strict';
// ── FOTO-SPEICHER AUF DEM GERÄT (window.PhotoStore) ──
// Fotos werden NUR auf diesem Gerät gespeichert, in voller Qualität (Original wird nie verkleinert).
//  · Standard: IndexedDB "lp-photos" (Stores meta, blobs, thumbs, kv).
//  · PC mit Chrome/Edge: optional ein Ordner (File System Access API). Originale liegen dann als
//    normale Bilddateien <id>.<ext> im Ordner, die Vorschaubilder bleiben in IndexedDB.
// Fotos sind pro Benutzer getrennt (Schlüssel "<userId>/<fotoId>"), damit sich mehrere Accounts
// im selben Browser nicht mischen.
// Hinweis iOS Live Photos: Der Browser bekommt nur das Standbild (bzw. das Video getrennt) –
// erkennen lässt sich ein Live Photo im Browser nicht, daher gibt es dafür nichts Eigenes.
(function () {
  const DB_NAME = 'lp-photos';
  const DB_VERSION = 1;
  const MAX_BYTES = 15 * 1024 * 1024;
  const THUMB_EDGE = 480;
  const THUMB_QUALITY = 0.8;
  const HEIC_QUALITY = 0.92;
  const HEIC2ANY_URL = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
  const HEIC2ANY_SRI = 'sha384-OTofQ0MEeiSgh62havBcemCIK0gqj809wX6UA0uPISNMRnR6NZyCdGzX3SbLrgwL';
  const FULL_URL_CACHE = 8;    // große Bilder: nur wenige Object-URLs gleichzeitig
  const THUMB_URL_CACHE = 400; // Vorschaubilder
  const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const ALLOWED = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif'
  };
  const MIME_ALIASES = { 'image/jpg': 'image/jpeg', 'image/pjpeg': 'image/jpeg', 'image/heic-sequence': 'image/heic', 'image/heif-sequence': 'image/heif' };
  const EXT_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' };
  const BLOCKED_EXT = { gif: 'GIF', bmp: 'BMP', dib: 'BMP', tif: 'TIFF', tiff: 'TIFF', svg: 'SVG', svgz: 'SVG', ico: 'ICO', avif: 'AVIF', jxl: 'JPEG XL', raw: 'RAW', dng: 'RAW', cr2: 'RAW', nef: 'RAW', arw: 'RAW' };
  const VIDEO_EXT = new Set(['mp4', 'mov', 'm4v', 'avi', 'mkv', 'webm', 'wmv', 'flv', '3gp', '3g2', 'mpg', 'mpeg', 'mts', 'm2ts', 'ts', 'ogv', 'hevc', 'qt']);
  const ALLOWED_TEXT = 'Erlaubt sind JPG, PNG, HEIC und WEBP.';

  // ── Hilfen ──
  function uid() { return window._currentUser?.uid || null; }
  function keyOf(user, id) { return user + '/' + id; }
  function isValidId(id) { return typeof id === 'string' && ID_RE.test(id); }
  function newId() {
    if (window.crypto?.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  function extOf(name) { const m = /\.([a-z0-9]+)$/i.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; }
  function normMime(t) { t = String(t || '').toLowerCase().split(';')[0].trim(); return MIME_ALIASES[t] || t; }
  function mb(n) { return (n / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB'; }
  function shortName(n) { n = String(n || 'Datei'); return n.length > 40 ? n.slice(0, 37) + '…' : n; }
  function emit(ids) {
    try { window.dispatchEvent(new CustomEvent('lp:photos-changed', { detail: { ids: ids || [] } })); } catch (e) { /* egal */ }
  }
  function isMobileUA() { return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }

  // ── IndexedDB ──
  let dbPromise = null;
  let available = true;
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('IndexedDB fehlt')); return; }
      let req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('meta')) {
          const s = db.createObjectStore('meta', { keyPath: 'key' });
          s.createIndex('userId', 'userId', { unique: false });
          s.createIndex('id', 'id', { unique: false });
        }
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
        if (!db.objectStoreNames.contains('thumbs')) db.createObjectStore('thumbs');
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { try { db.close(); } catch (e) { /* egal */ } dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error('IndexedDB lässt sich nicht öffnen'));
      req.onblocked = () => console.warn('PhotoStore: IndexedDB blockiert (anderer Tab offen?)');
    });
    dbPromise.catch(() => { available = false; });
    return dbPromise;
  }
  function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function tx(stores, mode, fn) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      let out;
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Abgebrochen'));
      Promise.resolve(fn(t)).then(v => { out = v; }, e => { try { t.abort(); } catch (x) { /* egal */ } reject(e); });
    });
  }
  const dbGet = (store, key) => tx([store], 'readonly', t => reqP(t.objectStore(store).get(key)));
  const dbPut = (store, val, key) => tx([store], 'readwrite', t => { t.objectStore(store).put(val, key); });
  const dbDel = (store, key) => tx([store], 'readwrite', t => { t.objectStore(store).delete(key); });

  // Blobs werden als ArrayBuffer + Typ gespeichert (robuster auf iOS/Safari als Blob in IndexedDB)
  async function toStored(blob) { return { type: blob.type || 'application/octet-stream', buf: await blob.arrayBuffer() }; }
  function fromStored(s) { return s && s.buf ? new Blob([s.buf], { type: s.type }) : null; }

  async function getMeta(id, user) {
    user = user || uid();
    if (!user || !isValidId(id)) return null;
    try { return (await dbGet('meta', keyOf(user, id))) || null; } catch (e) { return null; }
  }

  // ── Format prüfen ──
  function validate(file) {
    if (!file || typeof file.size !== 'number') return { ok: false, error: 'Keine Datei ausgewählt.' };
    const name = shortName(file.name);
    const ext = extOf(file.name);
    const type = normMime(file.type);
    if (type.startsWith('video/') || VIDEO_EXT.has(ext)) {
      return { ok: false, error: `„${name}“ ist ein Video. Videos sind nicht erlaubt – bitte nur Fotos hochladen.` };
    }
    let mime = ALLOWED[type] ? type : '';
    if (!mime && (!type || type === 'application/octet-stream')) mime = EXT_MIME[ext] || '';
    if (!mime) {
      const blocked = BLOCKED_EXT[ext] || ({ 'image/gif': 'GIF', 'image/bmp': 'BMP', 'image/x-ms-bmp': 'BMP', 'image/tiff': 'TIFF', 'image/svg+xml': 'SVG', 'image/avif': 'AVIF' })[type];
      if (blocked) return { ok: false, error: `„${name}“: ${blocked}-Dateien werden nicht unterstützt. ${ALLOWED_TEXT}` };
      return { ok: false, error: `„${name}“ ist kein unterstütztes Foto. ${ALLOWED_TEXT}` };
    }
    if (file.size <= 0) return { ok: false, error: `„${name}“ ist leer.` };
    if (file.size > MAX_BYTES) return { ok: false, error: `„${name}“ ist zu groß (${mb(file.size)}). Maximal 15 MB pro Foto.` };
    return { ok: true, error: null, mime };
  }

  // Echten Dateityp an den ersten Bytes erkennen (z. B. umbenanntes GIF oder Video)
  async function sniff(blob) {
    let b;
    try { b = new Uint8Array(await blob.slice(0, 32).arrayBuffer()); } catch (e) { return null; }
    const s = (a, n) => String.fromCharCode(...b.slice(a, a + n));
    if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
    if (b[0] === 0x89 && s(1, 3) === 'PNG') return 'image/png';
    if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'image/webp';
    if (s(0, 4) === 'RIFF') return 'video';
    if (s(0, 4) === 'GIF8') return 'block:GIF';
    if (s(0, 2) === 'BM') return 'block:BMP';
    if ((s(0, 2) === 'II' && b[2] === 42 && b[3] === 0) || (s(0, 2) === 'MM' && b[2] === 0 && b[3] === 42)) return 'block:TIFF';
    if (s(4, 4) === 'ftyp') {
      const brand = s(8, 4).toLowerCase();
      if (['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx'].includes(brand)) return 'image/heic';
      if (['mif1', 'msf1', 'heif'].includes(brand)) return 'image/heif';
      if (['avif', 'avis'].includes(brand)) return 'block:AVIF';
      return 'video'; // mp4, qt, isom, 3gp …
    }
    if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return 'video'; // mkv/webm
    if (/^\s*</.test(s(0, 16))) return 'block:SVG';
    return null;
  }

  // ── Bild lesen, Vorschaubild, HEIC ──
  async function decode(blob) {
    if (window.createImageBitmap) {
      try {
        const bmp = await createImageBitmap(blob);
        return { src: bmp, w: bmp.width, h: bmp.height, close: () => { try { bmp.close(); } catch (e) { /* egal */ } } };
      } catch (e) { /* Fallback unten */ }
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => rej(new Error('Bild nicht lesbar'));
        im.src = url;
      });
      if (!img.naturalWidth) throw new Error('Bild nicht lesbar');
      return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => {} };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function canvasToBlob(canvas, type, q) {
    return new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('Vorschaubild fehlgeschlagen'))), type, q));
  }
  async function makeThumb(dec) {
    const scale = Math.min(1, THUMB_EDGE / Math.max(dec.w, dec.h));
    const w = Math.max(1, Math.round(dec.w * scale)), h = Math.max(1, Math.round(dec.h * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1a1a1d'; // Hintergrund für transparente PNGs
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(dec.src, 0, 0, w, h);
    return canvasToBlob(c, 'image/jpeg', THUMB_QUALITY);
  }

  let heicLoader = null;
  function loadHeic2any() {
    if (window.heic2any) return Promise.resolve(window.heic2any);
    if (heicLoader) return heicLoader;
    heicLoader = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = HEIC2ANY_URL;
      s.integrity = HEIC2ANY_SRI;          // Prüfsumme: verändert der CDN die Datei, lädt sie nicht
      s.crossOrigin = 'anonymous';
      s.async = true;
      s.onload = () => (window.heic2any ? res(window.heic2any) : rej(new Error('heic2any fehlt')));
      s.onerror = () => { heicLoader = null; rej(new Error('HEIC-Umwandler konnte nicht geladen werden')); };
      document.head.appendChild(s);
    });
    return heicLoader;
  }

  // Liefert {blob, mime, dec}: Original, wenn der Browser es anzeigen kann; HEIC sonst einmal → JPEG (volle Auflösung)
  async function normalize(blob, mime, label) {
    try {
      const dec = await decode(blob);
      return { blob, mime, dec };
    } catch (e) {
      if (mime !== 'image/heic' && mime !== 'image/heif') {
        throw new Error(`„${shortName(label)}“ ist beschädigt oder kann nicht gelesen werden.`);
      }
    }
    let conv;
    try {
      const heic2any = await loadHeic2any();
      conv = await heic2any({ blob, toType: 'image/jpeg', quality: HEIC_QUALITY });
      if (Array.isArray(conv)) conv = conv[0];
    } catch (e) {
      console.error('HEIC-Umwandlung fehlgeschlagen:', e);
      throw new Error(`„${shortName(label)}“ (HEIC) kann in diesem Browser nicht umgewandelt werden. Tipp: Auf dem iPhone unter Einstellungen → Kamera → Formate „Maximale Kompatibilität“ wählen.`);
    }
    conv = new Blob([conv], { type: 'image/jpeg' });
    if (conv.size > MAX_BYTES) throw new Error(`„${shortName(label)}“ ist nach der Umwandlung zu groß (${mb(conv.size)}). Maximal 15 MB pro Foto.`);
    const dec = await decode(conv);
    return { blob: conv, mime: 'image/jpeg', dec };
  }

  // ── Ordner (File System Access API, nur Chrome/Edge am PC) ──
  const folderSupported = typeof window.showDirectoryPicker === 'function' && window.isSecureContext && !isMobileUA();
  let folderHandle = null;   // Handle des aktuellen Benutzers (im Speicher, damit requestPermission sofort im Klick läuft)
  let folderUser = null;
  const folderKey = user => 'folder:' + user;

  async function loadFolder() {
    const user = uid();
    folderUser = user;
    folderHandle = null;
    if (!folderSupported || !user) return;
    try {
      const h = await dbGet('kv', folderKey(user));
      if (folderUser === user) folderHandle = h || null;
    } catch (e) { /* egal */ }
  }
  async function folderPerm(request) {
    if (!folderHandle) return 'none';
    try {
      const opts = { mode: 'readwrite' };
      let st = await folderHandle.queryPermission(opts);
      if (st !== 'granted' && request) st = await folderHandle.requestPermission(opts);
      return st;
    } catch (e) { return 'denied'; }
  }
  function fileNameFor(meta) { return meta.id + '.' + (ALLOWED[meta.mime] || 'jpg'); }
  async function writeFile(dir, name, blob) {
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    try { await w.write(blob); await w.close(); }
    catch (e) { try { await w.abort(); } catch (x) { /* egal */ } throw e; }
  }

  // Liegende Originale aus IndexedDB in den Ordner verschieben (nach Ordnerwahl / erteilter Berechtigung)
  let flushing = null;
  function flushToFolder() {
    if (flushing) return flushing;
    flushing = (async () => {
      const user = uid();
      if (!user || !folderHandle || (await folderPerm(false)) !== 'granted') return 0;
      const dir = folderHandle;
      let moved = 0;
      // Offene Löschungen (Fotos, die ohne Berechtigung gelöscht wurden) nachholen
      try {
        const pend = (await dbGet('kv', 'pendingDeletes:' + user)) || [];
        if (pend.length) {
          for (const n of pend) { try { await dir.removeEntry(n); } catch (e) { /* schon weg */ } }
          await dbDel('kv', 'pendingDeletes:' + user);
        }
      } catch (e) { /* egal */ }
      const metas = await listMetas(user);
      for (const m of metas) {
        if (m.where !== 'idb' || uid() !== user) continue;
        try {
          const blob = fromStored(await dbGet('blobs', m.key));
          if (!blob) continue;
          const name = fileNameFor(m);
          await writeFile(dir, name, blob);
          await tx(['meta', 'blobs'], 'readwrite', t => {
            t.objectStore('meta').put({ ...m, where: 'folder', file: name });
            t.objectStore('blobs').delete(m.key);
          });
          moved++;
        } catch (e) { console.warn('PhotoStore: Verschieben in Ordner fehlgeschlagen', m.id, e); }
      }
      return moved;
    })().finally(() => { flushing = null; });
    return flushing;
  }

  const folder = {
    supported: folderSupported,
    name() { return folderHandle ? folderHandle.name : null; },
    // Muss direkt aus einem Klick aufgerufen werden (showDirectoryPicker braucht die Nutzer-Aktion)
    async pick() {
      if (!folderSupported) return false;
      const user = uid();
      if (!user) return false;
      let h;
      try { h = await window.showDirectoryPicker({ id: 'lp-photos', mode: 'readwrite', startIn: 'pictures' }); }
      catch (e) { if (e && e.name !== 'AbortError') console.warn('Ordnerwahl:', e); return false; }
      try {
        if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted'
          && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') return false;
      } catch (e) { return false; }
      // Neuer Ordner: vorhandene Originale aus altem Ordner erst nach IndexedDB holen (soweit lesbar)
      if (folderHandle && !(await folderHandle.isSameEntry(h).catch(() => false))) await pullFromFolder(user);
      await dbPut('kv', h, folderKey(user));
      folderHandle = h; folderUser = user;
      await flushToFolder();
      fireFolder();
      return true;
    },
    // Ordner vergessen: Originale aus dem Ordner zurück nach IndexedDB kopieren (Dateien bleiben im Ordner liegen)
    async forget() {
      const user = uid();
      if (!user || !folderHandle) return;
      const st = await folderPerm(true);
      if (st === 'granted') await pullFromFolder(user);
      try { await dbDel('kv', folderKey(user)); await dbDel('kv', 'pendingDeletes:' + user); } catch (e) { /* egal */ }
      folderHandle = null;
      fireFolder();
      emit([]);
    },
    async needsPermission() { return !!folderHandle && (await folderPerm(false)) !== 'granted'; },
    // Nur nach einem Klick aufrufen
    async requestPermission() {
      if (!folderHandle) return false;
      const ok = (await folderPerm(true)) === 'granted';
      if (ok) {
        resetUrls();
        await flushToFolder();
        emit([]);
      }
      return ok;
    }
  };
  function fireFolder() {
    try { window.dispatchEvent(new CustomEvent('lp:photos-folder', { detail: { name: folder.name() } })); } catch (e) { /* egal */ }
  }
  async function pullFromFolder(user) {
    if (!folderHandle) return;
    const dir = folderHandle;
    const metas = await listMetas(user);
    for (const m of metas) {
      if (m.where !== 'folder') continue;
      try {
        const f = await (await dir.getFileHandle(m.file || fileNameFor(m))).getFile();
        const stored = await toStored(new Blob([f], { type: m.mime }));
        await tx(['meta', 'blobs'], 'readwrite', t => {
          t.objectStore('blobs').put(stored, m.key);
          const nm = { ...m, where: 'idb' }; delete nm.file;
          t.objectStore('meta').put(nm);
        });
      } catch (e) { console.warn('PhotoStore: Datei aus Ordner nicht lesbar', m.id, e); }
    }
  }

  // ── Original speichern (Ordner, falls gewählt und erlaubt – sonst IndexedDB) ──
  async function storeOriginal(meta, blob) {
    if (folderHandle && folderUser === meta.userId && (await folderPerm(false)) === 'granted') {
      try {
        const name = fileNameFor(meta);
        await writeFile(folderHandle, name, blob);
        return { where: 'folder', file: name, stored: null };
      } catch (e) { console.warn('PhotoStore: Schreiben in Ordner fehlgeschlagen, nehme IndexedDB', e); }
    }
    return { where: 'idb', stored: await toStored(blob) };
  }

  async function saveRecord(user, id, blob, mime, dec, info) {
    const thumb = await makeThumb(dec);
    const meta = {
      key: keyOf(user, id), id, userId: user, mime, size: blob.size, w: dec.w, h: dec.h,
      owner: info.owner || 'own', ref: info.ref == null ? null : String(info.ref),
      createdAt: info.createdAt || new Date().toISOString(), importedAt: new Date().toISOString()
    };
    const orig = await storeOriginal(meta, blob);
    meta.where = orig.where;
    if (orig.file) meta.file = orig.file;
    const thumbStored = await toStored(thumb);
    await tx(['meta', 'blobs', 'thumbs'], 'readwrite', t => {
      t.objectStore('meta').put(meta);
      if (orig.stored) t.objectStore('blobs').put(orig.stored, meta.key);
      t.objectStore('thumbs').put(thumbStored, meta.key);
    });
    return meta;
  }

  function requireReady() {
    if (!available) throw new Error('Fotos können in diesem Browser nicht gespeichert werden (privates Fenster?).');
    if (!uid()) throw new Error('Bitte melde dich an, um Fotos zu speichern.');
  }

  let persistAsked = false;
  function askPersist() {
    if (persistAsked) return;
    persistAsked = true;
    try {
      if (navigator.storage?.persist) {
        navigator.storage.persisted().then(p => (p ? true : navigator.storage.persist())).catch(() => {});
      }
    } catch (e) { /* egal */ }
  }

  async function importFile(file, opts) {
    await ready;
    requireReady();
    const v = validate(file);
    if (!v.ok) throw new Error(v.error);
    const sn = await sniff(file);
    const label = file.name;
    if (sn === 'video') throw new Error(`„${shortName(label)}“ ist ein Video. Videos sind nicht erlaubt – bitte nur Fotos hochladen.`);
    if (sn && sn.startsWith('block:')) throw new Error(`„${shortName(label)}“: ${sn.slice(6)}-Dateien werden nicht unterstützt. ${ALLOWED_TEXT}`);
    const mime0 = sn || v.mime;
    const user = uid();
    const { blob, mime, dec } = await normalize(new Blob([file], { type: mime0 }), mime0, label);
    try {
      const id = newId();
      const o = opts || {};
      let createdAt = null;
      if (file.lastModified) { try { createdAt = new Date(file.lastModified).toISOString(); } catch (e) { /* egal */ } }
      await saveRecord(user, id, blob, mime, dec, { owner: o.owner || 'own', ref: o.ref, createdAt });
      askPersist();
      emit([id]);
      return { id, mime, size: blob.size };
    } finally { dec.close(); }
  }

  async function putBlob(id, blob, meta) {
    await ready;
    requireReady();
    if (!isValidId(id)) throw new Error('Ungültige Foto-ID');
    if (!blob || !blob.size) throw new Error('Leeres Foto');
    if (blob.size > MAX_BYTES) throw new Error('Foto ist größer als 15 MB');
    const user = uid();
    if (await getMeta(id, user)) return { id, existed: true };
    const m = meta || {};
    let mime = normMime(m.mime || blob.type);
    const sn = await sniff(blob);
    if (sn && ALLOWED[sn]) mime = sn;
    if (!ALLOWED[mime]) throw new Error('Format nicht erlaubt');
    const n = await normalize(new Blob([blob], { type: mime }), mime, 'Foto');
    try {
      await saveRecord(user, id, n.blob, n.mime, n.dec, { owner: m.owner || 'own', ref: m.ref, createdAt: m.createdAt });
    } finally { n.dec.close(); }
    askPersist();
    emit([id]);
    return { id, existed: false };
  }

  async function has(id) {
    await ready;
    return !!(await getMeta(id));
  }

  // Original lesen. Liegt es im Ordner und fehlt die Berechtigung: null (folder.needsPermission() = true)
  async function readOriginal(meta) {
    if (!meta) return null;
    if (meta.where === 'folder') {
      if (!folderHandle || folderUser !== meta.userId) return null;
      if ((await folderPerm(false)) !== 'granted') return null;
      try {
        const f = await (await folderHandle.getFileHandle(meta.file || fileNameFor(meta))).getFile();
        return new Blob([f], { type: meta.mime });
      } catch (e) { return null; } // Datei wurde im Ordner gelöscht/umbenannt
    }
    try { return fromStored(await dbGet('blobs', meta.key)); } catch (e) { return null; }
  }
  async function getBlob(id) {
    await ready;
    const meta = await getMeta(id);
    return readOriginal(meta);
  }
  async function getThumbBlob(id) {
    await ready;
    const user = uid();
    if (!user || !isValidId(id)) return null;
    try { return fromStored(await dbGet('thumbs', keyOf(user, id))); } catch (e) { return null; }
  }

  // ── Object-URLs (gecacht, LRU) ──
  const thumbUrls = new Map();
  const fullUrls = new Map();   // key → {url, blob}
  function lruGet(map, k) { const v = map.get(k); if (v !== undefined) { map.delete(k); map.set(k, v); } return v; }
  function lruSet(map, k, v, max) {
    map.set(k, v);
    while (map.size > max) {
      const [ok, ov] = map.entries().next().value;
      map.delete(ok);
      // Etwas später freigeben, damit gerade ladende <img> nicht leer bleiben
      setTimeout(() => URL.revokeObjectURL(typeof ov === 'string' ? ov : ov.url), 4000);
    }
  }
  function release(id) {
    const user = uid();
    if (!user) return;
    const k = keyOf(user, id);
    const t = thumbUrls.get(k); if (t) { URL.revokeObjectURL(t); thumbUrls.delete(k); }
    const f = fullUrls.get(k); if (f) { URL.revokeObjectURL(f.url); fullUrls.delete(k); }
  }
  function resetUrls() {
    thumbUrls.forEach(u => URL.revokeObjectURL(u)); thumbUrls.clear();
    fullUrls.forEach(f => URL.revokeObjectURL(f.url)); fullUrls.clear();
  }
  async function getThumbUrl(id) {
    const user = uid();
    if (!user || !isValidId(id)) return null;
    const k = keyOf(user, id);
    const hit = lruGet(thumbUrls, k);
    if (hit) return hit;
    const b = await getThumbBlob(id);
    if (!b || uid() !== user) return null;
    const again = thumbUrls.get(k);
    if (again) return again;
    const url = URL.createObjectURL(b);
    lruSet(thumbUrls, k, url, THUMB_URL_CACHE);
    return url;
  }
  async function getUrl(id) {
    const user = uid();
    if (!user || !isValidId(id)) return null;
    const k = keyOf(user, id);
    const hit = lruGet(fullUrls, k);
    if (hit) return hit.url;
    await ready;
    const meta = await getMeta(id, user);
    const b = await readOriginal(meta);
    if (!b || uid() !== user) return null;
    const again = fullUrls.get(k);
    if (again) return again.url;
    const url = URL.createObjectURL(b);
    lruSet(fullUrls, k, { url, blob: b, meta }, FULL_URL_CACHE);
    return url;
  }

  async function remove(id) {
    await ready;
    const user = uid();
    if (!user || !isValidId(id)) return;
    const meta = await getMeta(id, user);
    release(id);
    if (!meta) return;
    if (meta.where === 'folder') {
      const name = meta.file || fileNameFor(meta);
      // Andere Accounts in diesem Browser mit derselben Datei? Dann Datei liegen lassen.
      let shared = false;
      try {
        const same = await tx(['meta'], 'readonly', t => reqP(t.objectStore('meta').index('id').getAll(id)));
        shared = (same || []).some(m => m.key !== meta.key && m.where === 'folder' && (m.file || fileNameFor(m)) === name);
      } catch (e) { /* egal */ }
      if (!shared && folderHandle) {
        if ((await folderPerm(false)) === 'granted') {
          try { await folderHandle.removeEntry(name); } catch (e) { /* schon weg */ }
        } else {
          try {
            const pend = (await dbGet('kv', 'pendingDeletes:' + user)) || [];
            if (!pend.includes(name)) { pend.push(name); await dbPut('kv', pend, 'pendingDeletes:' + user); }
          } catch (e) { /* egal */ }
        }
      }
    }
    await tx(['meta', 'blobs', 'thumbs'], 'readwrite', t => {
      t.objectStore('meta').delete(meta.key);
      t.objectStore('blobs').delete(meta.key);
      t.objectStore('thumbs').delete(meta.key);
    });
    emit([id]);
  }

  async function listMetas(user) {
    if (!user) return [];
    try { return await tx(['meta'], 'readonly', t => reqP(t.objectStore('meta').index('userId').getAll(user))); }
    catch (e) { return []; }
  }
  async function listIds(opts) {
    await ready;
    const owner = opts && opts.owner;
    const metas = await listMetas(uid());
    return metas.filter(m => !owner || m.owner === owner).map(m => m.id);
  }

  // Fotos als eigene übernehmen (z. B. nach "Ort übernehmen": owner → 'own', ref = Orts-ID). Zusatz zur Schnittstelle.
  async function adopt(ids, info) {
    await ready;
    const user = uid();
    if (!user || !Array.isArray(ids) || !ids.length) return;
    const i = info || {};
    try {
      await tx(['meta'], 'readwrite', async t => {
        const s = t.objectStore('meta');
        for (const id of ids) {
          if (!isValidId(id)) continue;
          const m = await reqP(s.get(keyOf(user, id)));
          if (!m) continue;
          if (i.owner) m.owner = i.owner;
          if (i.ref !== undefined) m.ref = i.ref == null ? null : String(i.ref);
          s.put(m);
        }
      });
    } catch (e) { console.warn('PhotoStore.adopt:', e); }
  }

  // ── <img data-photo-id="…" data-photo-size="thumb|full"> im Element füllen ──
  // Fehlt das Foto: Klasse .ph-missing am <img> + daneben Text „Foto nicht auf diesem Gerät“.
  // Großes Bild nicht lesbar (z. B. Ordner-Berechtigung fehlt): Vorschaubild (.ph-lowres);
  // in einem Element [data-photo-perm-slot] erscheint dann der Knopf „Ordner-Zugriff erlauben“.
  function missingEl() {
    const sp = document.createElement('span');
    sp.className = 'ph-missing-text';
    sp.setAttribute('role', 'img');
    sp.setAttribute('aria-label', 'Foto nicht auf diesem Gerät');
    sp.innerHTML = '<svg class="ph-missing-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><path d="M3 3l18 18"/></svg><span>Foto nicht auf diesem Gerät</span>';
    sp.title = 'Foto nicht auf diesem Gerät';
    return sp;
  }
  function setMissing(img, missing) {
    img.classList.toggle('ph-missing', missing);
    const next = img.nextElementSibling;
    const hasText = next && next.classList.contains('ph-missing-text');
    if (missing && !hasText) img.insertAdjacentElement('afterend', missingEl());
    if (!missing && hasText) next.remove();
    if (img.parentElement) img.parentElement.classList.toggle('ph-missing-wrap', missing);
  }
  async function hydrate(root) {
    if (!root || !root.querySelectorAll) return;
    try { await ready; } catch (e) { /* egal */ }
    const imgs = [...root.querySelectorAll('img[data-photo-id]')];
    if (root.matches && root.matches('img[data-photo-id]')) imgs.push(root);
    const user = uid();
    let needPerm = false;
    await Promise.all(imgs.map(async img => {
      const id = img.getAttribute('data-photo-id');
      const size = img.getAttribute('data-photo-size') === 'full' ? 'full' : 'thumb';
      const want = (user || '') + '|' + id + '|' + size;
      if (img.dataset.phLoaded === want && !img.classList.contains('ph-missing') && !img.classList.contains('ph-lowres')) return;
      img.dataset.phLoaded = want;
      img.classList.add('ph-loading');
      let url = null, lowres = false;
      if (isValidId(id) && user) {
        if (size === 'full') {
          url = await getUrl(id).catch(() => null);
          if (!url) {
            url = await getThumbUrl(id).catch(() => null);
            if (url) {
              lowres = true;
              const meta = await getMeta(id);
              if (meta && meta.where === 'folder' && folderHandle && (await folderPerm(false)) !== 'granted') needPerm = true;
            }
          }
        } else {
          url = await getThumbUrl(id).catch(() => null);
        }
      }
      if (img.dataset.phLoaded !== want) return; // inzwischen anderes Foto
      img.classList.remove('ph-loading');
      img.classList.toggle('ph-lowres', lowres);
      if (url) {
        if (img.getAttribute('src') !== url) img.src = url;
        setMissing(img, false);
      } else {
        img.removeAttribute('src');
        setMissing(img, true);
      }
    }));
    const slot = root.querySelector && root.querySelector('[data-photo-perm-slot]');
    if (slot) {
      if (needPerm) {
        if (!slot.querySelector('.ph-perm-btn')) {
          slot.innerHTML = '';
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'ph-perm-btn';
          b.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg><span>Ordner-Zugriff erlauben</span>';
          b.title = 'Die Originalfotos liegen in deinem Fotos-Ordner. Der Browser braucht wieder die Erlaubnis, ihn zu lesen.';
          b.addEventListener('click', async e => {
            e.stopPropagation(); e.preventDefault();
            if (await folder.requestPermission()) { slot.innerHTML = ''; hydrate(root); }
          });
          slot.appendChild(b);
        }
      } else {
        slot.innerHTML = '';
      }
    }
  }

  // ── „In Fotos sichern“ ──
  function saveName(meta, base) {
    const clean = String(base || 'Lostplaces').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Lostplaces';
    return `${clean}_${meta.id.slice(0, 8)}.${ALLOWED[meta.mime] || 'jpg'}`;
  }
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  // Auf Handys: Teilen-Menü (iPhone: „Bild sichern“). Am PC: Download.
  // Tipp: Vorher getUrl(id) aufrufen (z. B. beim Öffnen der Lightbox) – dann liegt das Foto schon bereit
  // und navigator.share läuft noch innerhalb des Klicks (Safari ist da streng).
  async function saveToDevice(id, opts) {
    const user = uid();
    if (!user || !isValidId(id)) return false;
    const base = opts && opts.name;
    const k = keyOf(user, id);
    const cached = fullUrls.get(k);
    let meta = cached ? cached.meta : null;
    let blob = cached ? cached.blob : null;
    if (!blob) {
      meta = await getMeta(id);
      blob = await readOriginal(meta);
    }
    if (!blob) return false;
    meta = meta || { id, mime: normMime(blob.type) };
    const name = saveName(meta, base);
    const file = new File([blob], name, { type: meta.mime || blob.type });
    const preferShare = isMobileUA() || window.matchMedia?.('(pointer: coarse)').matches;
    if (preferShare && navigator.canShare && navigator.share) {
      let can = false;
      try { can = navigator.canShare({ files: [file] }); } catch (e) { can = false; }
      if (can) {
        try { await navigator.share({ files: [file] }); return true; }
        catch (e) {
          if (e && e.name === 'AbortError') return false; // abgebrochen
          console.warn('Teilen fehlgeschlagen, lade herunter:', e);
        }
      }
    }
    download(file, name);
    return true;
  }

  // ── Start / Benutzerwechsel ──
  const ready = (async () => {
    try { await openDb(); } catch (e) { available = false; console.warn('PhotoStore: kein IndexedDB', e); }
    if (available) await loadFolder();
  })();

  let lastUser = undefined;
  async function onUserChange() {
    const u = uid();
    if (u === lastUser) return;
    lastUser = u;
    resetUrls();
    if (available) { await loadFolder(); fireFolder(); }
    if (u && available && folderHandle) flushToFolder().catch(() => {});
  }
  window.addEventListener('lp:auth', () => { onUserChange(); });
  window.addEventListener('lp:view', () => { onUserChange(); });

  window.PhotoStore = {
    ready,
    get available() { return available; },
    MAX_BYTES,
    ACCEPT: 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif',
    isValidId,
    validate,
    importFile,
    putBlob,
    has,
    getBlob,
    getMeta: id => ready.then(() => getMeta(id)),
    getThumbUrl,
    getUrl,
    release,
    remove,
    listIds,
    adopt,
    hydrate,
    saveToDevice,
    folder
  };
})();
