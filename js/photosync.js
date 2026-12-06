'use strict';
// ── FOTO-SYNC: Geräte, Übertragungen über den 24-h-Zwischenspeicher, Fenster „Fotos & Geräte“ ──
// Fotos liegen NUR auf den Geräten (window.PhotoStore, js/photostore.js). Zwischen Geräten / an andere
// Benutzer / in Clans werden sie über den privaten Supabase-Bucket `relay` übertragen (24 h gültig).
//
// Ablauf (Geräte-Sync):
//   • Beim Login meldet sich das Gerät an (photo_register_device). Geräte-ID: localStorage['lp-device-id'].
//   • Gerät unentschieden + andere freigegebene Geräte vorhanden → Inbox fragt „Fotos auch auf dieses Gerät holen?“
//     (js/inbox.js liest PhotoSync.devicePrompt und ruft PhotoSync.answerPrompt(true|false)).
//   • Noch kein freigegebenes Gerät → das erste Gerät, auf dem Fotos importiert werden, wird automatisch freigegeben.
//   • Freigegebene Geräte fordern fehlende Fotos ihrer Orte an (photo_request) und holen Übertragungen ab
//     (download → PhotoStore.putBlob → photo_mark_done).
//   • JEDES angemeldete Gerät erfüllt Anfragen anderer Geräte, wenn es das Foto hat (hochladen → photo_mark_uploaded),
//     und schickt neue Fotos sofort an die freigegebenen Geräte (afterPhotosAdded). Ist eine Übertragung abgelaufen,
//     bleibt die Anfrage offen und wird beim nächsten Abgleich erneut erfüllt („Abmilderung“).
//   • Abgleich: beim Login, alle 30 s solange sichtbar, bei lp:places-loaded / lp:place-saved / lp:photos-changed,
//     sofort nach einem Anstoß eines anderen eigenen Geräts (Supabase Realtime Broadcast, Kanal pro Benutzer).
//
// DM-Bilder auf allen eigenen Geräten (Erweiterung b):
//   • Das Gerät, das ein DM-Bild als Empfänger holt, leitet es sofort als Geräte-Übertragung an die anderen
//     freigegebenen Geräte weiter (forwardToDevices; gilt auch für ohne Autosave gespeicherte Clan-Bilder).
//     Geräte-Übertragungen tragen owner_kind/owner_ref (Art des Fotos beim Absender-Gerät) → das Zielgerät legt
//     sie wieder als 'dm'/'clan' ab, das Aufräumen verwaister EIGENER Fotos (cleanupOrphans) lässt sie in Ruhe.
//   • Fehlt einem Gerät ein Bild, dessen Übertragung schon abgeholt/abgelaufen ist: locate() fragt den Server
//     (photo_have_elsewhere), ob ein anderes eigenes Gerät es hat, und fordert es per photo_request an.
//
// iOS Live Photos: lassen sich im Browser nicht als solche erkennen (es kommt nur das Standbild an) – nichts gebaut.
//
// Schnittstelle: window.PhotoSync (siehe Briefing Update 5) + Extras: devicePrompt, answerPrompt, sendToUserRefs,
// showPhoto, syncNow, state(). Event: window 'lp:photosync' {detail: state()} bei jeder Zustandsänderung.

(function () {
  const BUCKET = 'relay';
  const MAX_BYTES = 15 * 1024 * 1024;
  const OK_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
  const TICK_MS = 30000;
  const TIP = 'Tipp: Schau, dass dein anderes Gerät angemeldet ist – dann wird sofort übertragen.';
  const SENT_TTL = 10 * 60 * 1000;         // kurzer Merker gegen Doppel-Sendungen (der Server filtert laufende Übertragungen selbst)
  const LIMIT_PAUSE = 15 * 60 * 1000;      // nach „Tagesgrenze erreicht“ so lange keine Geräte-Übertragungen versuchen
  const isLimitErr = t => /zu viele Fotos übertragen|Zwischenspeicher ist gerade voll|gleichzeitig unterwegs/i.test(String(t || ''));
  const REQ_REFRESH = 10 * 60 * 1000;      // offene Anfragen spätestens alle 10 min erneut melden

  /* ═════════ HELFER ═════════ */
  function esc(s) {
    s = s == null ? '' : String(s);
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function uuid() {
    if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const b = new Uint8Array(16); crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  const isUuid = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ''));
  // Prüfsumme (SHA-256, hex) eines Fotos: der Absender meldet sie, der Empfänger vergleicht nach dem Download.
  // So kann niemand unter einer fremden Foto-ID ein anderes Bild unterschieben.
  async function sha256Hex(blob) {
    const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  const isSha = s => /^[0-9a-f]{64}$/.test(String(s || ''));
  function hint(msg) { if (typeof showHint === 'function') { try { showHint(msg); } catch (e) { /* egal */ } } }
  const isPreview = () => typeof previewMode !== 'undefined' && !!previewMode;
  const store = () => (window.PhotoStore && typeof window.PhotoStore.getBlob === 'function') ? window.PhotoStore : null;
  const sb = () => window._sb || null;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function normMime(m, name) {
    m = String(m || '').toLowerCase();
    if (m === 'image/jpg' || m === 'image/pjpeg') m = 'image/jpeg';
    if (!m && name) {
      const ext = String(name).toLowerCase().split('.').pop();
      m = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' }[ext] || '';
    }
    return m || 'image/jpeg';
  }
  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1048576).toFixed(n < 10 * 1048576 ? 1 : 0).replace('.', ',') + ' MB';
    return (n / 1073741824).toFixed(1).replace('.', ',') + ' GB';
  }
  function fmtSeen(ts) {
    const d = new Date(ts); if (!ts || isNaN(d)) return 'unbekannt';
    const diff = Date.now() - d.getTime();
    if (diff < 2 * 60 * 1000) return 'gerade eben';
    if (diff < 60 * 60 * 1000) return 'vor ' + Math.round(diff / 60000) + ' min';
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return 'heute, ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'gestern, ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function errText(e) {
    const m = (e && (e.message || e.error_description || e.error)) || String(e || 'Unbekannter Fehler');
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Keine Verbindung zum Server.';
    if ((e && e.code === 'PGRST202') || /Could not find the function/i.test(m)) return 'Foto-Übertragung ist auf dem Server nicht eingerichtet.';
    if (/JWT|not authenticated/i.test(m)) return 'Bitte melde dich erneut an.';
    if (/payload too large|413|exceeded the maximum allowed size/i.test(m)) return 'Das Foto ist zu groß (max. 15 MB).';
    if (/mime type|not supported/i.test(m)) return 'Dieses Bildformat wird nicht unterstützt.';
    return m;
  }

  async function rpc(fn, args) {
    if (!sb()) throw new Error('Keine Verbindung zum Server.');
    const { data, error } = await sb().rpc(fn, args || {});
    if (error) throw error;
    return data;
  }

  /* ═════════ GERÄT ═════════ */
  function getDeviceId() {
    let id = null;
    try { id = localStorage.getItem('lp-device-id'); } catch (e) { /* privat-Modus */ }
    if (!isUuid(id)) {
      id = uuid();
      try { localStorage.setItem('lp-device-id', id); } catch (e) { /* egal */ }
    }
    return id;
  }
  function autoDeviceName() {
    const ua = navigator.userAgent || '';
    const touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
    const os = /iPhone/.test(ua) ? 'iPhone' : (/iPad/.test(ua) || touchMac) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android-Handy' : 'Android-Tablet')
      : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Gerät';
    const br = /EdgA?\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
      : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    return os + ' · ' + br;
  }
  const DEVICE_ID = getDeviceId();

  /* ═════════ ZUSTAND ═════════ */
  const S = {
    uid: null, registered: false, enabled: false, decided: false, otherEnabled: 0,
    deviceName: autoDeviceName(),
    devices: null, settings: null,
    missing: 0, missingIds: [], lastReqKey: '', lastReqAt: 0,
    incoming: 0, outgoing: 0, lastSync: 0, lastError: '', needsFolder: false,
    running: false, again: false, timer: null, soonT: null, channel: null, lastRegister: 0,
    limitUntil: 0, limitMsg: "", placesLoadedAt: 0, placesUid: null,
    infos: new Map(),        // transferId → normalisierte Übertragung (Pfad, Mime, …)
    statusCache: new Map(),  // transferId → { st, at }
    fetching: new Map(),     // transferId → Promise
    failed: new Map(),       // transferId → Zeitpunkt, bis zu dem nicht erneut automatisch geladen wird
  };

  function state() {
    return {
      deviceId: DEVICE_ID, deviceName: S.deviceName, loggedIn: !!S.uid, registered: S.registered,
      enabled: S.enabled, decided: S.decided, otherEnabled: S.otherEnabled,
      devicePrompt: devicePrompt(), missing: S.missing, incoming: S.incoming, outgoing: S.outgoing,
      lastSync: S.lastSync, lastError: S.lastError, needsFolder: S.needsFolder, limited: limitActive(),
    };
  }
  function devicePrompt() { return !!(S.uid && S.registered && !S.decided && S.otherEnabled > 0); }
  function limitActive() { return S.limitUntil > Date.now(); }
  let emitT = null;
  function emit() {
    clearTimeout(emitT);
    emitT = setTimeout(() => {
      try { window.dispatchEvent(new CustomEvent('lp:photosync', { detail: state() })); } catch (e) { /* egal */ }
      if (settingsOpen()) renderSettings();
    }, 30);
  }

  /* ═════════ „SCHON GESCHICKT“-MERKER (gegen doppelte Übertragungen) ═════════ */
  function sentKey() { return 'lp-ps-sent-' + (S.uid || ''); }
  function loadSent() {
    try {
      const o = JSON.parse(localStorage.getItem(sentKey()) || '{}'), now = Date.now(), r = {};
      Object.keys(o).forEach(k => { if (now - o[k] < SENT_TTL) r[k] = o[k]; });
      return r;
    } catch (e) { return {}; }
  }
  function wasSent(dev, photo) { const t = loadSent()[dev + ':' + photo]; return !!t; }
  function markSent(dev, photo) {
    const o = loadSent(); o[dev + ':' + photo] = Date.now();
    try { localStorage.setItem(sentKey(), JSON.stringify(o)); } catch (e) { /* egal */ }
  }

  /* ═════════ SERVER-ANTWORTEN VEREINHEITLICHEN ═════════ */
  function normTransfer(t) {
    if (!t || typeof t !== 'object') return null;
    const id = t.transfer_id || t.transferId || t.id;
    if (!id) return null;
    // photo_pending_for_device: sender = Benutzername, sender_id = uuid; Tabelle photo_transfers: sender = uuid
    const sender = t.sender_id || (isUuid(t.sender) ? t.sender : null);
    const prev = S.infos.get(String(id)) || {};
    const n = {
      id: String(id), kind: t.kind || prev.kind || null, status: t.status || prev.status || null,
      photoId: t.photo_id || t.photoId || null,
      mime: t.mime || null, size: Number(t.size_bytes != null ? t.size_bytes : t.size) || 0,
      sender, senderName: (!isUuid(t.sender) && t.sender) || t.sender_name || null, senderDevice: t.sender_device || null,
      toDevice: t.to_device || null, clanId: t.clan_id || null,
      dmMessageId: t.dm_message_id != null ? t.dm_message_id : null,
      clanMessageId: t.clan_message_id != null ? t.clan_message_id : null,
      clanPlaceId: t.clan_place_id || null,
      // nur bei Geräte-Übertragungen: wie das Foto beim Absender-Gerät abgelegt ist ('own'|'dm'|'clan') + Verweis
      ownerKind: ['own', 'dm', 'clan'].includes(t.owner_kind) ? t.owner_kind : null,
      ownerRef: t.owner_ref != null ? String(t.owner_ref) : null,
      sha256: isSha(t.sha256) ? t.sha256 : null,
      createdAt: t.created_at || null, expiresAt: t.expires_at || null,
      path: t.path || (sender ? sender + '/' + id : null),
    };
    // Leere Felder nicht über bekannte Werte schreiben
    Object.keys(n).forEach(k => { if (n[k] == null && prev[k] != null) n[k] = prev[k]; });
    S.infos.set(n.id, n);
    return n;
  }
  // Server-Antwort zu einem Gerät übernehmen (photo_register_device / photo_set_device / pending.device)
  function applyDevice(o) {
    if (!o || typeof o !== 'object') return;
    if (o.name) S.deviceName = o.name;
    if (o.photos_enabled != null) S.enabled = !!o.photos_enabled;
    if (o.decided != null) S.decided = !!o.decided;
    if (o.other_enabled_devices != null) S.otherEnabled = Number(o.other_enabled_devices) || 0;
  }
  function splitPending(r) {
    let transfers = [], requests = [];
    if (Array.isArray(r)) {
      r.forEach(x => {
        if (!x) return;
        if (x.type === 'request' || (x.device_id && !x.kind)) requests.push(x); else transfers.push(x);
      });
    } else if (r && typeof r === 'object') {
      transfers = Array.isArray(r.transfers) ? r.transfers : [];
      requests = Array.isArray(r.requests) ? r.requests : [];
    }
    return {
      transfers: transfers.map(normTransfer).filter(Boolean),
      requests: requests.map(q => ({ deviceId: q.device_id || q.deviceId, photoId: q.photo_id || q.photoId }))
        .filter(q => q.deviceId && q.photoId && q.deviceId !== DEVICE_ID),
    };
  }

  /* ═════════ ANMELDEN / FREIGEBEN ═════════ */
  async function register() {
    if (!S.uid) return;
    const r = await rpc('photo_register_device', { p_device: DEVICE_ID, p_name: S.deviceName });
    if (!S.uid) return;
    // Server: erstes Gerät eines Accounts wird automatisch freigegeben (photos_enabled + decided)
    applyDevice(Array.isArray(r) ? r[0] : r);
    S.registered = true; S.lastRegister = Date.now();
    emit();
  }

  // enabled: true/false, oder null = unverändert (nur umbenennen)
  async function setDevice(id, enabled, name) {
    const args = { p_device: id, p_enabled: enabled == null ? null : !!enabled };
    if (name != null) args.p_name = name;
    const r = await rpc('photo_set_device', args);
    if (id === DEVICE_ID) {
      const o = Array.isArray(r) ? r[0] : r;
      if (o && typeof o === 'object') applyDevice(o);
      else {
        if (enabled != null) { S.enabled = !!enabled; S.decided = true; }
        if (name != null) S.deviceName = name;
      }
      if (!S.enabled) { S.missing = 0; S.missingIds = []; S.lastReqKey = ''; }
    }
    S.devices = null;
    emit();
  }

  // Erstes Gerät mit Fotos automatisch freigeben (wenn es noch kein freigegebenes Gerät gibt)
  async function maybeAutoEnable(force) {
    if (!S.uid || !S.registered || S.decided || S.enabled) return false;
    if (S.otherEnabled > 0) return false;
    if (!force) {
      const ps = store();
      if (!ps) return false;
      let ids = [];
      try { await ps.ready; ids = await ps.listIds({ owner: 'own' }); } catch (e) { ids = []; }
      if (!ids || !ids.length) return false;
    }
    // Kurz vorher nachsehen, ob inzwischen ein anderes Gerät freigegeben wurde
    try { await register(); } catch (e) { /* weiter */ }
    if (S.decided || S.otherEnabled > 0) return false;
    try { await setDevice(DEVICE_ID, true); return true; }
    catch (e) { console.warn('Gerät konnte nicht freigegeben werden:', e); return false; }
  }

  async function answerPrompt(yes) {
    if (!S.uid) return false;
    try {
      await setDevice(DEVICE_ID, !!yes);
      hint(yes ? 'Fotos werden auf dieses Gerät geholt' : 'Dieses Gerät bekommt keine Fotos – änderbar unter „Fotos & Geräte“');
      if (yes) { S.lastReqKey = ''; syncSoon(200); }
      return true;
    } catch (e) { hint(errText(e)); return false; }
  }

  async function listDevices() {
    const r = await rpc('photo_list_devices');
    const arr = Array.isArray(r) ? r : (r && Array.isArray(r.devices) ? r.devices : []);
    S.devices = arr.map(d => ({
      id: d.device || d.id || d.device_id, name: d.name || 'Gerät', enabled: !!d.photos_enabled, decided: !!d.decided,
      lastSeen: d.last_seen || null, createdAt: d.created_at || null,
      // Fotos, die auf dieses Gerät warten (Übertragung unterwegs + angefragt, aber noch von niemandem geschickt)
      waiting: (Number(d.waiting_transfers) || 0) + (Number(d.waiting_requests) || 0),
    })).filter(d => d.id);
    S.devicesAt = Date.now();
    const me = S.devices.find(d => d.id === DEVICE_ID);
    if (me) { S.enabled = me.enabled; S.decided = me.decided; S.deviceName = me.name; }
    S.otherEnabled = S.devices.filter(d => d.id !== DEVICE_ID && d.enabled).length;
    return S.devices;
  }

  /* ═════════ HOCHLADEN ═════════ */
  // Ein Foto (aus PhotoStore) als Übertragung hochladen. target: { kind, user?, device?, clan? }
  async function sendOne(photoId, target) {
    const ps = store();
    if (!ps || !sb()) throw new Error('Foto-Speicher nicht bereit.');
    await ps.ready;
    const blob = await ps.getBlob(photoId);
    if (!blob) return null;                       // Foto ist auf diesem Gerät nicht vorhanden
    const mime = normMime(blob.type);
    if (!OK_MIME.includes(mime)) throw new Error('Dieses Bildformat kann nicht übertragen werden.');
    if (blob.size > MAX_BYTES) throw new Error('Das Foto ist zu groß (max. 15 MB).');
    // Geräte-Übertragung: Art des Fotos (own/dm/clan) + Verweis mitschicken, damit das Zielgerät es genauso
    // ablegt (sonst hielte es ein DM-/Clan-Bild für ein verwaistes eigenes Foto und würde es aufräumen).
    let owner = null, ownerRef = null;
    if (target.kind === 'device' && typeof ps.getMeta === 'function') {
      let m = null;
      try { m = await ps.getMeta(photoId); } catch (e) { m = null; }
      owner = m && ['own', 'dm', 'clan'].includes(m.owner) ? m.owner : 'own';
      ownerRef = m && m.ref != null ? String(m.ref).slice(0, 80) : null;
    }
    const sha = await sha256Hex(blob);
    let r;
    try {
      r = await rpc('photo_begin_transfer', {
        p_kind: target.kind, p_photo: photoId, p_mime: mime, p_size: blob.size,
        p_to_user: target.user || null, p_to_device: target.device || null, p_clan: target.clan || null,
        p_sender_device: DEVICE_ID, p_owner: owner, p_owner_ref: ownerRef, p_sha256: sha,
      });
    } catch (e) {
      const t = errText(e);
      if (isLimitErr(t)) { S.limitUntil = Date.now() + LIMIT_PAUSE; S.limitMsg = t; emit(); }
      throw e;
    }
    const o = Array.isArray(r) ? r[0] : r;
    const tid = o && (o.transfer_id || o.id);
    const path = (o && o.path) || (S.uid + '/' + tid);
    if (!tid) throw new Error('Übertragung konnte nicht gestartet werden.');
    S.limitUntil = 0;
    // already (nur device): dasselbe Foto wartet schon hochgeladen auf dieses Zielgerät → nicht nochmal hochladen
    if (o.already) return { transferId: String(tid), photoId, mime, size: blob.size, already: true };
    S.outgoing++; emit();
    try {
      const up = await sb().storage.from(BUCKET).upload(path, blob, { contentType: mime, upsert: false, cacheControl: '60' });
      if (up.error) throw up.error;
      await rpc('photo_mark_uploaded', { p_transfer: tid });
    } finally { S.outgoing = Math.max(0, S.outgoing - 1); emit(); }
    const ref = { transferId: String(tid), photoId, mime, size: blob.size };
    S.infos.set(ref.transferId, { id: ref.transferId, photoId, mime, size: blob.size, path, status: 'uploaded', sender: S.uid, senderDevice: DEVICE_ID, toDevice: target.device || null, kind: target.kind, expiresAt: o.expires_at || null });
    S.statusCache.set(ref.transferId, { st: 'ok', at: Date.now() });
    return ref;
  }

  async function sendMany(photoIds, target, opts) {
    opts = opts || {};
    const ids = [...new Set((Array.isArray(photoIds) ? photoIds : []).filter(isUuid))];
    const refs = [];
    let firstErr = null, skipped = 0;
    for (let i = 0; i < ids.length; i++) {
      if (typeof opts.onProgress === 'function') { try { opts.onProgress(i, ids.length); } catch (e) { /* egal */ } }
      try {
        const ref = await sendOne(ids[i], target);
        if (ref) refs.push(ref); else skipped++;
      } catch (e) {
        firstErr = firstErr || e;
        console.warn('Foto konnte nicht übertragen werden:', e);
        if (isLimitErr(errText(e))) break;   // Tagesgrenze / Zwischenspeicher voll → nicht weiter versuchen
      }
    }
    if (typeof opts.onProgress === 'function') { try { opts.onProgress(ids.length, ids.length); } catch (e) { /* egal */ } }
    if (!refs.length && firstErr) throw firstErr;
    refs.skipped = skipped;
    refs.failed = firstErr ? errText(firstErr) : '';
    return refs;
  }

  // An einen Benutzer (Inbox). Rückgabe laut Schnittstelle: transferIds[]
  async function sendToUser(username, photoIds, opts) {
    const refs = await sendToUserRefs(username, photoIds, opts);
    const ids = refs.map(r => r.transferId);
    ids.refs = refs;
    return ids;
  }
  async function sendToUserRefs(username, photoIds, opts) {
    if (!S.uid) throw new Error('Bitte melde dich an.');
    const u = String(username || '').trim().toLowerCase().replace(/\s+/g, '_');
    if (!u) throw new Error('Kein Empfänger angegeben.');
    return sendMany(photoIds, { kind: 'dm', user: u }, opts);
  }
  // In einen Clan (Chat-Bild / Clan-Ort). opts {clanPlaceId?, messageId?} werden derzeit nur durchgereicht
  // (die Verknüpfung macht die Clan-RPC, z. B. clan_send_image).
  async function sendToClan(clanId, photoIds, opts) {
    if (!S.uid) throw new Error('Bitte melde dich an.');
    if (!clanId) throw new Error('Kein Clan angegeben.');
    return sendMany(photoIds, { kind: 'clan', clan: clanId }, opts);
  }

  // Neue eigene Fotos sofort an alle anderen freigegebenen Geräte schicken
  async function afterPhotosAdded(ids) {
    ids = (Array.isArray(ids) ? ids : [ids]).filter(isUuid);
    if (!ids.length || !S.uid || isPreview()) return;
    try {
      if (!S.registered) await register();
      if (!S.decided && !S.enabled) await maybeAutoEnable(true);
      const devs = await listDevices();
      const targets = devs.filter(d => d.id !== DEVICE_ID && d.enabled);
      // Greift die Tagesgrenze, hier aufhören: die anderen Geräte fragen fehlende Fotos selbst an (photo_request)
      // und bekommen sie später beim Abgleich.
      outer: for (const d of targets) {
        for (const id of ids) {
          if (limitActive()) break outer;
          if (wasSent(d.id, id)) continue;
          try { const ref = await sendOne(id, { kind: 'device', device: d.id }); if (ref) markSent(d.id, id); }
          catch (e) { S.lastError = errText(e); console.warn('Sync an Gerät fehlgeschlagen:', e); }
        }
      }
      if (targets.length) poke();
      emit();
    } catch (e) { console.warn('afterPhotosAdded:', e); }
  }

  /* ═════════ HERUNTERLADEN ═════════ */
  async function transferInfo(transferId) {
    let info = S.infos.get(String(transferId));
    if (info && info.path && info.photoId && info.sha256) return info;
    // Tabelle photo_transfers ist per RLS für Sender, Empfänger und Clan-Mitglieder lesbar (liefert Pfad + Foto-ID + Prüfsumme)
    const { data, error } = await sb().from('photo_transfers')
      .select('id,sender,sender_device,photo_id,kind,to_device,clan_id,dm_message_id,clan_message_id,clan_place_id,mime,size_bytes,status,created_at,expires_at,path,owner_kind,owner_ref,sha256')
      .eq('id', transferId).maybeSingle();
    if (error) throw error;
    if (data) normTransfer(data);
    return S.infos.get(String(transferId)) || null;
  }

  function stFrom(info) {
    if (!info) return 'missing';
    const exp = info.expiresAt ? new Date(info.expiresAt).getTime() : 0;
    if (info.status === 'expired' || (exp && exp < Date.now())) return 'expired';
    if (info.status === 'uploaded') return 'ok';
    if (info.status === 'done') return info.kind === 'clan' ? 'ok' : 'expired';
    return 'missing';   // 'pending' = noch nicht hochgeladen, oder unbekannt
  }

  async function status(transferId) {
    if (!transferId) return 'missing';
    const c = S.statusCache.get(String(transferId));
    if (c && (c.st === 'expired' || Date.now() - c.at < 60000)) return c.st;
    try {
      // Server: { "<transferId>": "ok" | "expired" | "missing" }
      const r = await rpc('photo_transfer_status', { p_ids: [transferId] });
      let st = r && typeof r === 'object' ? r[transferId] : null;
      if (st !== 'ok' && st !== 'expired') st = 'missing';
      S.statusCache.set(String(transferId), { st, at: Date.now() });
      return st;
    } catch (e) {
      console.warn('Übertragungs-Status:', e);
      return c ? c.st : 'missing';
    }
  }

  // Übertragung herunterladen und lokal speichern. opts: { owner, ref, newId (true → neue id), photoId (bekannte),
  //   keep (true → NICHT als abgeholt melden, z. B. Vorschlags-Fotos: das erledigt inbox_respond_suggestion) }
  // Ohne opts.owner gilt: Geräte-Übertragung → owner/ref wie beim Absender-Gerät (owner_kind/owner_ref), sonst die Art.
  function fetchTransfer(transferId, opts) {
    const key = String(transferId) + (opts && opts.newId ? ':new' : '');
    if (S.fetching.has(key)) return S.fetching.get(key);
    const p = doFetch(String(transferId), opts || {}).finally(() => S.fetching.delete(key));
    S.fetching.set(key, p);
    return p;
  }
  async function doFetch(transferId, opts) {
    const ps = store();
    if (!ps || !sb() || !S.uid) return null;
    await ps.ready;
    let info = null;
    try { info = await transferInfo(transferId); } catch (e) { console.warn('Übertragung nicht gefunden:', e); }
    const photoId = (info && info.photoId) || opts.photoId || null;
    const isDev = !!info && info.kind === 'device';
    const owner = opts.owner || (isDev ? (info.ownerKind || 'own') : info && info.kind) || 'own';
    const ref = opts.ref != null ? opts.ref : (isDev && !opts.owner ? info.ownerRef : null);
    const meta = { mime: (info && info.mime) || undefined, owner, ref: ref != null ? ref : null, createdAt: new Date().toISOString() };
    // Schon da? (z. B. für die Anzeige im Chat geladen) → nicht nochmal herunterladen
    if (photoId && await ps.has(photoId).catch(() => false)) {
      if (!opts.newId) { if (isReceiver(info) && !opts.keep) markDone(transferId); return photoId; }
      const blob = await ps.getBlob(photoId);
      if (blob) {
        const nid = uuid();
        await ps.putBlob(nid, blob, Object.assign(meta, { mime: normMime(blob.type || meta.mime) }));
        return nid;
      }
    }
    if (!info || !info.path) return null;
    if (stFrom(info) === 'expired') { S.statusCache.set(transferId, { st: 'expired', at: Date.now() }); return null; }
    const { data, error } = await sb().storage.from(BUCKET).download(info.path);
    if (error || !data) {
      console.warn('Download fehlgeschlagen:', error);
      // Objekt weg → als abgelaufen merken (nur wenn der Server es auch so sieht)
      S.statusCache.delete(transferId);
      return null;
    }
    const mime = normMime(info.mime || data.type);
    if (!OK_MIME.includes(mime) || data.size > MAX_BYTES) { console.warn('Übertragung abgelehnt (Format/Größe).'); return null; }
    // Prüfsumme vergleichen: passt das Bild nicht zur gemeldeten Prüfsumme, wird es verworfen
    let hash = null;
    try { hash = await sha256Hex(data); } catch (e) { hash = null; }
    if (!isSha(info.sha256) || hash !== info.sha256) { console.warn('Übertragung abgelehnt (Prüfsumme passt nicht).'); return null; }
    const blob = data.type === mime ? data : new Blob([data], { type: mime });
    // Fremde Übertragung (dm/clan) mit der ID eines EIGENEN Ortsfotos, das hier fehlt: nicht unter dieser ID
    // speichern – sonst könnte ein anderer Benutzer ein fremdes Bild in den eigenen Ort „unterschieben“.
    const foreignOwnId = !!photoId && !!info && info.kind !== 'device' && info.sender !== S.uid
      && ownPhotoIds().includes(String(photoId).toLowerCase());
    const id = opts.newId || !photoId || foreignOwnId ? uuid() : photoId;
    await ps.putBlob(id, blob, Object.assign(meta, { mime }));
    if (isReceiver(info) && !opts.keep) markDone(transferId);
    // DM-Bild (bzw. ohne Clan-Autosave gespeichertes Clan-Bild) gerade als Empfänger geholt → an die anderen
    // freigegebenen eigenen Geräte weiterleiten (gleiche Foto-ID, owner/ref gehen mit). Bei Clan-Autosave holt
    // jedes eigene Gerät das Bild selbst aus dem Clan – dort nicht doppelt übertragen.
    if (!opts.newId && id === photoId && isReceiver(info)
        && (info.kind === 'dm' || (info.kind === 'clan' && !(S.settings && S.settings.clan_autosave)))) {
      queueForward(id);
    }
    return id;
  }

  /* ═════════ DM-/CLAN-BILDER AN DIE EIGENEN GERÄTE WEITERLEITEN ═════════ */
  const FWD = { ids: new Set(), timer: null, running: false };
  function queueForward(id) {
    if (!isUuid(id) || !S.uid || isPreview()) return;
    FWD.ids.add(id);
    clearTimeout(FWD.timer);
    FWD.timer = setTimeout(flushForward, 1500);
  }
  async function flushForward() {
    if (FWD.running) { FWD.timer = setTimeout(flushForward, 2000); return; }
    const ids = [...FWD.ids]; FWD.ids.clear();
    if (!ids.length) return;
    FWD.running = true;
    try { await forwardToDevices(ids); } finally { FWD.running = false; }
  }
  // Fotos, die dieses Gerät hat, an alle anderen freigegebenen eigenen Geräte schicken (owner/ref aus PhotoStore).
  // Anders als afterPhotosAdded wird dieses Gerät dabei NICHT automatisch freigegeben. Rückgabe: Anzahl gesendet.
  async function forwardToDevices(ids) {
    ids = [...new Set((Array.isArray(ids) ? ids : [ids]).filter(isUuid))];
    if (!ids.length || !S.uid || isPreview()) return 0;
    let n = 0;
    try {
      if (!S.registered) await register();
      const targets = (await otherDevices(true)).filter(d => d.enabled);
      outer: for (const d of targets) {
        for (const id of ids) {
          if (limitActive()) break outer;
          if (wasSent(d.id, id)) continue;
          try { const r = await sendOne(id, { kind: 'device', device: d.id }); if (r) { markSent(d.id, id); if (!r.already) n++; } }
          catch (e) { if (!isLimitErr(errText(e))) S.lastError = errText(e); console.warn('Weiterleiten an Gerät fehlgeschlagen:', e); }
        }
      }
      if (n) poke();
      emit();
    } catch (e) { console.warn('forwardToDevices:', e); }
    return n;
  }
  // Andere eigene Geräte (gecacht, max. 2 min alt; fresh → neu laden)
  async function otherDevices(fresh) {
    if (fresh || !S.devices || Date.now() - (S.devicesAt || 0) > 2 * 60 * 1000) await listDevices();
    return (S.devices || []).filter(d => d.id !== DEVICE_ID);
  }

  /* ═════════ FEHLENDES BILD: HAT ES EIN ANDERES EIGENES GERÄT? ═════════ */
  // Für Bilder, deren Übertragung schon abgeholt/abgelaufen ist (DM-Bilder, gespeicherte Clan-Bilder).
  // Rückgabe je Foto-ID:
  //   'here'     = liegt auf diesem Gerät
  //   'waiting'  = ein anderes eigenes Gerät hat es sicher → angefordert (photo_request), kommt, sobald es online ist
  //   'maybe'    = keine Aufzeichnung (z. B. > 30 Tage), es gibt aber andere eigene Geräte → trotzdem angefordert
  //   'disabled' = ein anderes Gerät hat es (evtl.), dieses Gerät ist aber nicht für Fotos freigegeben
  //   'gone'     = kein eigenes Gerät hat es
  const LOC = new Map();   // photoId → { st, at }
  async function locate(photoIds) {
    const ids = [...new Set((Array.isArray(photoIds) ? photoIds : [photoIds]).filter(isUuid).map(s => String(s).toLowerCase()))];
    const out = {};
    if (!ids.length) return out;
    const ps = store();
    if (!S.uid || isPreview() || !sb()) { ids.forEach(i => { out[i] = 'gone'; }); return out; }
    const todo = [];
    for (const id of ids) {
      if (ps && await ps.has(id).catch(() => false)) { out[id] = 'here'; LOC.delete(id); continue; }
      const c = LOC.get(id);
      if (c && Date.now() - c.at < 60000) out[id] = c.st; else todo.push(id);
    }
    if (!todo.length) return out;
    try { if (!S.registered) await register(); } catch (e) { /* weiter */ }
    let have = {};
    try {
      for (let i = 0; i < todo.length; i += 300) {
        const r = await rpc('photo_have_elsewhere', { p_device: DEVICE_ID, p_photo_ids: todo.slice(i, i + 300) });
        if (r && typeof r === 'object') Object.assign(have, r);
      }
    } catch (e) { console.warn('photo_have_elsewhere:', e); have = {}; }
    let others = [];
    try { others = await otherDevices(false); } catch (e) { others = []; }
    const ask = [];
    for (const id of todo) {
      const h = have[id] || 'unknown';
      let st = h === 'held' ? 'waiting' : (h === 'unknown' && others.length) ? 'maybe' : 'gone';
      if (st !== 'gone') { ask.push(id); if (!S.enabled) st = 'disabled'; }
      out[id] = st;
      LOC.set(id, { st, at: Date.now() });
    }
    // Anfordern: nur freigegebene Geräte (Server-Regel). Ein anderes eigenes Gerät, das das Foto hat,
    // schickt es beim nächsten Abgleich (Abmilderung). Die Anfrage bleibt bis zu 30 Tage offen.
    if (ask.length && S.enabled) {
      try {
        for (let i = 0; i < ask.length; i += 500) await rpc('photo_request', { p_device: DEVICE_ID, p_photo_ids: ask.slice(i, i + 500) });
        poke();
      } catch (e) { console.warn('photo_request:', e); }
    }
    return out;
  }
  // Bin ich (dieses Gerät) der Empfänger? Geräte-Übertragungen kommen vom selben Benutzer (anderes Gerät).
  function isReceiver(info) {
    if (!info) return false;
    if (info.kind === 'device') return info.senderDevice !== DEVICE_ID && (!info.toDevice || info.toDevice === DEVICE_ID);
    return !!info.sender && info.sender !== S.uid;
  }
  function markDone(transferId) {
    rpc('photo_mark_done', { p_transfer: transferId, p_device: DEVICE_ID }).catch(e => console.warn('photo_mark_done:', e));
  }

  /* ═════════ ABGLEICH ═════════ */
  function ownPhotoIds() {
    let list = [];
    try { list = typeof window.getPlaces === 'function' ? (window.getPlaces() || []) : []; } catch (e) { list = []; }
    const ids = new Set();
    (Array.isArray(list) ? list : []).forEach(p => {
      if (p && Array.isArray(p.photoIds)) p.photoIds.forEach(id => { if (isUuid(id)) ids.add(String(id).toLowerCase()); });
    });
    return [...ids];
  }

  // Gelöschte Orte: eigene Fotos (owner 'own'), die in keinem eigenen Ort mehr vorkommen, auch hier entfernen.
  // Nur nach einer erfolgreichen, nicht leeren Ladung der Orte (lp:places-loaded) und nur für Fotos, die
  // deutlich VOR dieser Ladung gespeichert wurden und älter als 30 min sind – so bleiben gerade empfangene
  // Fotos (Ortsliste noch alt) und Fotos im offenen, noch nicht gespeicherten Formular unangetastet.
  const ORPHAN_MIN_AGE = 30 * 60 * 1000, ORPHAN_LOAD_GAP = 5 * 60 * 1000;
  async function cleanupOrphans(ps) {
    if (!S.placesLoadedAt || S.placesUid !== S.uid || typeof ps.remove !== 'function' || typeof ps.getMeta !== 'function') return;
    let list = [];
    try { list = typeof window.getPlaces === 'function' ? (window.getPlaces() || []) : []; } catch (e) { return; }
    if (!Array.isArray(list) || !list.length) return;
    if (typeof previewMode !== 'undefined' && previewMode) return;
    const keep = new Set(ownPhotoIds());
    let ids = [];
    try { ids = await ps.listIds({ owner: 'own' }); } catch (e) { return; }
    const now = Date.now();
    let removed = 0;
    for (const id of ids) {
      if (keep.has(String(id).toLowerCase())) continue;
      let m = null;
      try { m = await ps.getMeta(id); } catch (e) { m = null; }
      const t = m ? new Date(m.importedAt || m.createdAt || 0).getTime() : 0;
      if (!t || now - t < ORPHAN_MIN_AGE || t > S.placesLoadedAt - ORPHAN_LOAD_GAP) continue;
      try { await ps.remove(id); removed++; } catch (e) { /* egal */ }
    }
    if (removed) console.info('Foto-Sync: ' + removed + ' Foto(s) gelöschter Orte entfernt.');
  }

  async function folderBlocked(ps) {
    try {
      if (ps.folder && ps.folder.supported && typeof ps.folder.needsPermission === 'function') return !!(await ps.folder.needsPermission());
    } catch (e) { /* egal */ }
    return false;
  }

  async function syncOnce() {
    const ps = store();
    if (!S.uid || isPreview() || !sb() || !ps) return;
    await ps.ready;
    // Anmeldung auffrischen (zuletzt-gesehen, Frage für unentschiedene Geräte)
    if (!S.registered || Date.now() - S.lastRegister > (S.decided ? 5 * 60 * 1000 : 60 * 1000)) await register();
    if (!S.uid) return;
    if (!S.decided) await maybeAutoEnable(false);

    S.needsFolder = await folderBlocked(ps);
    if (S.needsFolder) { S.lastSync = Date.now(); emit(); return; }   // ohne Ordner-Zugriff nichts lesen/schreiben

    // 1) Fehlende Fotos der eigenen Orte anfordern (nur freigegebene Geräte)
    if (S.enabled) {
      const all = ownPhotoIds();
      const missing = [];
      for (const id of all) { if (!(await ps.has(id).catch(() => false))) missing.push(id); }
      S.missing = missing.length; S.missingIds = missing;
      const key = missing.slice().sort().join(',');
      if (missing.length && (key !== S.lastReqKey || Date.now() - S.lastReqAt > REQ_REFRESH)) {
        for (let i = 0; i < missing.length; i += 500) {
          await rpc('photo_request', { p_device: DEVICE_ID, p_photo_ids: missing.slice(i, i + 500) });
        }
        S.lastReqKey = key; S.lastReqAt = Date.now();
        poke();
      } else if (!missing.length) S.lastReqKey = '';
    } else { S.missing = 0; S.missingIds = []; }

    // 2) Abholen + Anfragen anderer Geräte erfüllen
    const raw = await rpc('photo_pending_for_device', { p_device: DEVICE_ID });
    if (!S.uid) return;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      if (raw.device && typeof raw.device === 'object') applyDevice(raw.device);
      if (raw.clan_autosave != null) S.settings = Object.assign({}, S.settings, { clan_autosave: !!raw.clan_autosave });
    }
    const r = splitPending(raw);
    let got = 0, sent = 0;
    const settings = S.settings || {};
    // Server liefert nur hochgeladene, nicht abgelaufene Übertragungen (device an dieses Gerät, dm an mich,
    // clan nur bei Autosave). dm holen nur freigegebene Geräte automatisch (wer zuerst abholt, „verbraucht“ es) –
    // andere Geräte laden DM-Bilder erst beim Ansehen der Unterhaltung.
    const incoming = r.transfers
      .filter(t => t.kind === 'device' ? (t.toDevice == null || t.toDevice === DEVICE_ID)
        // dm erst holen, wenn die Nachricht existiert (dm_message_id gesetzt) – sonst „verbraucht“ photo_mark_done
        // die Übertragung, bevor der Absender inbox_send aufruft, und das Senden schlägt fehl.
        : t.kind === 'dm' ? S.enabled && t.dmMessageId != null
        : t.kind === 'clan' ? !!settings.clan_autosave && t.sender !== S.uid : false)
      .filter(t => t.status !== 'pending' && t.status !== 'expired')
      .filter(t => !((S.failed.get(t.id) || 0) > Date.now()));   // fehlgeschlagene nicht alle 30 s neu laden
    S.incoming = incoming.length; emit();
    for (const t of incoming) {
      try {
        // Geräte-Übertragung: so ablegen wie auf dem Absender-Gerät (DM-/Clan-Bilder bleiben 'dm'/'clan' und
        // werden damit nicht vom Aufräumen verwaister eigener Fotos erfasst)
        const owner = t.kind === 'device' ? (t.ownerKind || 'own') : t.kind;
        const ref = t.kind === 'device' ? t.ownerRef : t.kind === 'dm' ? t.dmMessageId : t.kind === 'clan' ? t.clanId : null;
        const id = await fetchTransfer(t.id, { owner, ref, photoId: t.photoId });
        if (id) got++; else S.failed.set(t.id, Date.now() + 30 * 60 * 1000);
      } catch (e) { S.failed.set(t.id, Date.now() + 30 * 60 * 1000); console.warn('Abholen fehlgeschlagen:', e); }
      S.incoming = Math.max(0, S.incoming - 1); emit();
    }
    // Anfragen erfüllen (auch abgelaufene Übertragungen: der Server liefert die Anfrage dann erneut → „Abmilderung“).
    // Bei Tagesgrenze / vollem Zwischenspeicher eine Weile pausieren – die Anfragen bleiben offen.
    for (const q of r.requests) {
      if (limitActive()) break;
      if (wasSent(q.deviceId, q.photoId)) continue;
      if (!(await ps.has(q.photoId).catch(() => false))) continue;
      try {
        const ref = await sendOne(q.photoId, { kind: 'device', device: q.deviceId });
        if (ref) { markSent(q.deviceId, q.photoId); if (!ref.already) sent++; }
      } catch (e) {
        if (!isLimitErr(errText(e))) S.lastError = errText(e);
        console.warn('Anfrage konnte nicht erfüllt werden:', e);
      }
    }
    if (sent) poke();
    await cleanupOrphans(ps);
    if (settingsOpen()) await listDevices().catch(() => {});
    if (got && S.enabled) {
      // Fehlende neu zählen
      let n = 0; for (const id of S.missingIds) { if (!(await ps.has(id).catch(() => false))) n++; }
      S.missing = n;
    }
    if (got || sent || !S.lastError || /Verbindung/.test(S.lastError)) S.lastError = got || sent ? '' : S.lastError;
    S.lastSync = Date.now();
    emit();
  }

  async function sync() {
    if (S.running) { S.again = true; return; }
    S.running = true;
    try {
      do { S.again = false; await syncOnce(); } while (S.again && S.uid);
    } catch (e) {
      S.lastError = errText(e);
      console.warn('Foto-Abgleich fehlgeschlagen:', e);
      emit();
    } finally { S.running = false; }
  }
  function syncSoon(ms) {
    if (!S.uid) return;
    clearTimeout(S.soonT);
    S.soonT = setTimeout(sync, ms == null ? 800 : ms);
  }

  /* ═════════ ANSTOSS ZWISCHEN EIGENEN GERÄTEN (Realtime Broadcast) ═════════ */
  function subscribe() {
    unsubscribe();
    if (!S.uid || !sb() || typeof sb().channel !== 'function') return;
    try {
      const ch = sb().channel('lp-photos-' + S.uid, { config: { broadcast: { self: false } } });
      ch.on('broadcast', { event: 'sync' }, msg => {
        const p = (msg && msg.payload) || {};
        if (p.from && p.from === DEVICE_ID) return;
        syncSoon(400 + Math.random() * 800);
      });
      // Datenbank-Änderungen (Tabellen sind in der Realtime-Publikation, RLS: nur eigene Zeilen):
      // neue/hochgeladene Übertragungen an mich, neue Anfragen meiner anderen Geräte
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'photo_transfers', filter: 'to_user=eq.' + S.uid }, p => {
        const row = (p && p.new) || {};
        if (row.status && row.status !== 'uploaded') return;
        if (row.kind === 'device' && row.to_device && row.to_device !== DEVICE_ID) return;
        syncSoon(300);
      });
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'photo_requests', filter: 'user_id=eq.' + S.uid }, p => {
        const row = (p && p.new) || {};
        if (row.device_id === DEVICE_ID) return;
        syncSoon(1500 + Math.random() * 1500);
      });
      ch.subscribe();
      S.channel = ch;
    } catch (e) { console.warn('Foto-Echtzeit nicht verfügbar:', e); }
  }
  function unsubscribe() {
    if (S.channel && sb()) { try { sb().removeChannel(S.channel); } catch (e) { /* egal */ } }
    S.channel = null;
  }
  function poke() {
    if (!S.channel) return;
    try { S.channel.send({ type: 'broadcast', event: 'sync', payload: { from: DEVICE_ID } }); } catch (e) { /* egal */ }
  }

  /* ═════════ EINSTELLUNGEN (Server) ═════════ */
  async function loadSettings() {
    const r = await rpc('photo_get_settings');
    const o = Array.isArray(r) ? r[0] : r;
    S.settings = { clan_autosave: !!(o && o.clan_autosave) };
    return S.settings;
  }
  async function setClanAutosave(on) {
    await rpc('photo_set_settings', { p_clan_autosave: !!on });
    S.settings = Object.assign({}, S.settings, { clan_autosave: !!on });
    emit();
  }

  /* ═════════ LOGIN / LOGOUT ═════════ */
  function start(user) {
    if (!user || !user.uid || isPreview()) return;
    if (S.uid === user.uid) return;
    stop();
    S.uid = user.uid;
    subscribe();
    S.timer = setInterval(() => { if (S.uid && !document.hidden) sync(); }, TICK_MS);
    (async () => {
      try { await register(); } catch (e) { S.lastError = errText(e); console.warn('Gerät konnte nicht angemeldet werden:', e); emit(); }
      loadSettings().catch(() => {});
      syncSoon(1500);
    })();
  }
  function stop() {
    unsubscribe();
    clearInterval(S.timer); clearTimeout(S.soonT);
    Object.assign(S, {
      uid: null, registered: false, enabled: false, decided: false, otherEnabled: 0,
      devices: null, settings: null, missing: 0, missingIds: [], lastReqKey: '', lastReqAt: 0,
      incoming: 0, outgoing: 0, lastSync: 0, lastError: '', needsFolder: false, timer: null, soonT: null, lastRegister: 0, limitUntil: 0, limitMsg: '', placesLoadedAt: 0, placesUid: null,
    });
    S.infos.clear(); S.statusCache.clear(); S.failed.clear();
    S.devicesAt = 0; LOC.clear(); FWD.ids.clear(); clearTimeout(FWD.timer);
    closeSettings(); closeViewer();
    emit();
  }

  window.addEventListener('lp:auth', e => { const u = e.detail && e.detail.user; if (u && u.uid) start(u); else stop(); });
  window.addEventListener('lp:places-loaded', () => {
    // data.js meldet das nur nach erfolgreichem Laden; für das Aufräumen merken, wann und für wen
    if (S.uid && window._currentUser && window._currentUser.uid === S.uid) { S.placesLoadedAt = Date.now(); S.placesUid = S.uid; }
    syncSoon(1200);
  });
  window.addEventListener('lp:place-saved', () => syncSoon(2500));
  window.addEventListener('lp:photos-changed', () => { if (S.uid && !S.decided) maybeAutoEnable(false); syncSoon(1500); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.uid) syncSoon(500); });
  window.addEventListener('online', () => syncSoon(1000));

  /* ═════════ FENSTER „FOTOS & GERÄTE“ ═════════ */
  const IC = {
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    photos: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-8 8"/>',
    device: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L3 9"/><path d="M3 4v5h5"/><path d="M4 13a8 8 0 0 0 14.6 4.5L21 15"/><path d="M21 20v-5h-5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    save: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
    disk: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  };
  const ic = (n, cls) => `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${IC[n] || ''}</svg>`;
  const isMobileName = n => /iPhone|Android-Handy|iPad|Tablet/.test(n || '');

  const V = { overlay: null, panel: null, lastFocus: null, storage: null, localCount: null, editName: false, busy: false, error: '' };
  function settingsOpen() { return !!(V.overlay && !V.overlay.hidden); }

  function ensureSettings() {
    if (V.overlay) return;
    V.overlay = document.createElement('div');
    V.overlay.className = 'ps-overlay';
    V.overlay.hidden = true;
    V.overlay.innerHTML = `<div class="ps-panel" role="dialog" aria-modal="true" aria-labelledby="psTitle">
      <div class="ps-head">
        <span class="ps-head-ic" aria-hidden="true">${ic('photos')}</span>
        <div class="ps-head-text"><div class="ps-eyebrow">Einstellungen</div><h2 class="ps-title" id="psTitle">Fotos &amp; Geräte</h2></div>
        <button class="ps-icon-btn ps-close" data-ps="close" aria-label="Schließen" title="Schließen (Esc)">${ic('x')}</button>
      </div>
      <div class="ps-body"></div></div>`;
    document.body.appendChild(V.overlay);
    V.panel = V.overlay.querySelector('.ps-panel');
    V.overlay.addEventListener('mousedown', e => { V.overlay._down = e.target === V.overlay; });
    V.overlay.addEventListener('click', e => { if (e.target === V.overlay && V.overlay._down) closeSettings(); V.overlay._down = false; });
    V.panel.addEventListener('click', onSettingsClick);
    V.panel.addEventListener('change', onSettingsChange);
    V.panel.addEventListener('keydown', e => {
      if (e.target.id === 'psName' && e.key === 'Enter') { e.preventDefault(); saveName(); }
      if (e.target.id === 'psName' && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); V.editName = false; renderSettings(); }
    });
  }

  function openSettings() {
    if (isPreview() || !window._currentUser) {
      if (typeof requireLogin === 'function') requireLogin('Melde dich an, um Fotos und Geräte zu verwalten.');
      return false;
    }
    if (!S.uid) start(window._currentUser);
    ensureSettings();
    V.lastFocus = document.activeElement;
    V.overlay.hidden = false; V.error = ''; V.editName = false;
    document.body.classList.add('ps-open');
    renderSettings();
    refreshSettingsData();
    setTimeout(() => { const f = V.panel.querySelector('.ps-close'); if (f) f.focus(); }, 30);
    return true;
  }
  function closeSettings() {
    if (!settingsOpen()) return;
    V.overlay.hidden = true;
    document.body.classList.remove('ps-open');
    if (V.lastFocus && document.contains(V.lastFocus)) { try { V.lastFocus.focus(); } catch (e) { /* egal */ } }
  }

  async function refreshSettingsData() {
    const jobs = [];
    jobs.push((async () => { try { if (!S.registered) await register(); await listDevices(); } catch (e) { V.error = errText(e); } })());
    jobs.push(loadSettings().catch(() => {}));
    jobs.push((async () => {
      try { V.storage = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { V.storage = null; }
      const ps = store();
      try { V.localCount = ps ? (await ps.listIds({ owner: 'own' })).length : null; } catch (e) { V.localCount = null; }
    })());
    await Promise.all(jobs);
    if (settingsOpen()) renderSettings();
  }

  function deviceRow(d) {
    const me = d.id === DEVICE_ID;
    return `<li class="ps-dev${me ? ' is-me' : ''}">
      <span class="ps-dev-ic" aria-hidden="true">${ic(isMobileName(d.name) ? 'phone' : 'device')}</span>
      <span class="ps-dev-main">
        <b>${esc(d.name)}${me ? ' <span class="ps-tag">dieses Gerät</span>' : ''}</b>
        <small>${me ? 'Jetzt angemeldet' : 'Zuletzt gesehen: ' + esc(fmtSeen(d.lastSeen))}${!d.decided && !me ? ' · noch nicht entschieden' : ''}</small>
        ${!me && d.enabled && d.waiting > 0 ? `<small class="ps-dev-wait">${d.waiting === 1 ? '1 Foto wartet' : d.waiting + ' Fotos warten'} auf dieses Gerät</small>` : ''}
      </span>
      ${me ? '' : `<label class="ps-switch" title="Fotos auf dieses Gerät übertragen">
        <input type="checkbox" data-ps="dev-toggle" data-id="${esc(d.id)}" ${d.enabled ? 'checked' : ''} aria-label="Fotos für ${esc(d.name)}"/><span aria-hidden="true"></span></label>
        <button class="ps-icon-btn ps-icon-sm" data-ps="dev-remove" data-id="${esc(d.id)}" data-name="${esc(d.name)}" title="Gerät entfernen" aria-label="${esc(d.name)} entfernen">${ic('trash')}</button>`}
    </li>`;
  }

  function renderSettings() {
    if (!V.panel) return;
    const body = V.panel.querySelector('.ps-body');
    const ps = store();
    const folder = ps && ps.folder;
    let html = '';
    if (V.error) html += `<div class="ps-error" role="alert">${esc(V.error)}</div>`;

    // ── Dieses Gerät ──
    html += `<section class="ps-sec"><h3 class="ps-sec-title">Dieses Gerät</h3>
      <div class="ps-card">
        <div class="ps-row">
          <span class="ps-dev-ic" aria-hidden="true">${ic(isMobileName(S.deviceName) ? 'phone' : 'device')}</span>
          ${V.editName
            ? `<input id="psName" class="ps-input" type="text" maxlength="60" value="${esc(S.deviceName)}" aria-label="Gerätename"/>
               <button class="btn btn-primary btn-sm" data-ps="name-save">Speichern</button>`
            : `<span class="ps-dev-main"><b>${esc(S.deviceName)}</b><small>Name, unter dem deine anderen Geräte dieses sehen</small></span>
               <button class="ps-icon-btn ps-icon-sm" data-ps="name-edit" title="Namen ändern" aria-label="Gerätenamen ändern">${ic('pen')}</button>`}
        </div>
        ${devicePrompt() ? `<div class="ps-ask">
            <b>Fotos auch auf dieses Gerät holen?</b>
            <span>Auf deinen anderen Geräten sind Fotos gespeichert. Mit „Ja“ bekommt dieses Gerät alle deine Fotos und künftig jedes neue Foto automatisch.</span>
            <div class="ps-actions"><button class="btn btn-primary btn-sm" data-ps="prompt-yes">Ja, Fotos holen</button>
              <button class="btn btn-ghost btn-sm" data-ps="prompt-no">Nein</button></div>
          </div>`
          : `<label class="ps-toggle-row">
            <span><b>Fotos auf diesem Gerät synchronisieren</b>
              <small>${S.enabled ? 'Dieses Gerät bekommt alle deine Fotos und jedes neue Foto automatisch.'
                : S.decided ? 'Aus: Dieses Gerät bekommt keine Fotos von deinen anderen Geräten. Eigene neue Fotos schickt es trotzdem weiter.'
                : 'Wird automatisch eingeschaltet, sobald du hier das erste Foto speicherst.'}</small></span>
            <span class="ps-switch"><input type="checkbox" data-ps="me-toggle" ${S.enabled ? 'checked' : ''} ${S.uid ? '' : 'disabled'}/><span aria-hidden="true"></span></span>
          </label>`}
      </div></section>`;

    // ── Sync-Status ──
    const lines = [];
    if (S.needsFolder) lines.push(`<div class="ps-warn">${ic('folder')}<span>Für den Abgleich braucht die Seite wieder Zugriff auf deinen Fotos-Ordner.</span>
      <button class="btn btn-secondary btn-sm" data-ps="folder-perm">Ordner-Zugriff erlauben</button></div>`);
    // Fotos, die auf ANDERE eigene Geräte warten (photo_list_devices: waiting_transfers + waiting_requests)
    const waitOut = (S.devices || []).filter(d => d.id !== DEVICE_ID && d.enabled).reduce((a, d) => a + (d.waiting || 0), 0);
    if (waitOut > 0) {
      lines.push(`<div class="ps-status-line"><span class="ps-dot is-wait" aria-hidden="true"></span><span>${waitOut === 1 ? '1 Foto wartet' : waitOut + ' Fotos warten'} auf dein anderes Gerät.</span></div>`);
    }
    // Fotos, die DIESEM Gerät fehlen (kommen von einem anderen Gerät, das sie hat)
    if (S.enabled && S.missing > 0) {
      lines.push(`<div class="ps-status-line"><span class="ps-dot is-wait" aria-hidden="true"></span><span>${S.missing === 1 ? '1 Foto fehlt' : S.missing + ' Fotos fehlen'} hier noch – ${S.missing === 1 ? 'es kommt' : 'sie kommen'} von deinem anderen Gerät, sobald es online ist.</span></div>`);
    }
    if (limitActive()) {
      lines.push(`<div class="ps-warn">${ic('info')}<span><b>Übertragungs-Grenze erreicht.</b> Pro 24 Stunden lassen sich höchstens 300 Fotos bzw. 300 MB übertragen (der Zwischenspeicher ist begrenzt). Die restlichen Fotos werden automatisch später geschickt – du musst nichts tun.</span></div>`);
    }
    if (S.incoming > 0) lines.push(`<div class="ps-status-line"><span class="ps-dot is-busy" aria-hidden="true"></span><span>${S.incoming === 1 ? '1 Foto wird' : S.incoming + ' Fotos werden'} gerade geholt …</span></div>`);
    if (S.outgoing > 0) lines.push(`<div class="ps-status-line"><span class="ps-dot is-busy" aria-hidden="true"></span><span>${S.outgoing === 1 ? '1 Foto wird' : S.outgoing + ' Fotos werden'} gerade hochgeladen …</span></div>`);
    if (!lines.length && S.lastSync) {
      lines.push(`<div class="ps-status-line"><span class="ps-dot is-ok" aria-hidden="true"></span><span>${S.enabled ? 'Alle Fotos deiner Orte sind auf diesem Gerät.' : 'Nichts zu tun.'}</span></div>`);
    }
    if (S.lastError) lines.push(`<div class="ps-status-line ps-status-err"><span class="ps-dot is-err" aria-hidden="true"></span><span>${esc(S.lastError)}</span></div>`);
    const showTip = (S.enabled && S.missing > 0) || waitOut > 0 || devicePrompt();
    html += `<section class="ps-sec"><h3 class="ps-sec-title">Abgleich</h3>
      <div class="ps-card">
        ${lines.join('') || '<div class="ps-status-line"><span class="ps-dot" aria-hidden="true"></span><span>Noch nicht abgeglichen.</span></div>'}
        ${showTip ? `<p class="ps-tip">${ic('info')}<span>${esc(TIP)}</span></p>` : ''}
        <div class="ps-actions">
          <button class="btn btn-ghost btn-sm" data-ps="sync-now" ${S.running ? 'disabled' : ''}>${ic('refresh')}Jetzt abgleichen</button>
          ${S.lastSync ? `<small class="ps-muted">Zuletzt: ${esc(new Date(S.lastSync).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }))}</small>` : ''}
        </div>
        <p class="ps-note">Fotos werden nur auf deinen Geräten gespeichert. Zum Übertragen liegen sie höchstens 24 Stunden in einem privaten Zwischenspeicher und werden danach automatisch gelöscht.</p>
      </div></section>`;

    // ── Geräte ──
    const devs = S.devices;
    html += `<section class="ps-sec"><h3 class="ps-sec-title">Deine Geräte</h3>
      ${devs == null ? '<div class="ps-card ps-loading"><span class="ps-spinner" aria-hidden="true"></span>Lädt …</div>'
        : `<ul class="ps-devs">${devs.slice().sort((a, b) => (b.id === DEVICE_ID) - (a.id === DEVICE_ID)).map(deviceRow).join('')}</ul>
           ${devs.filter(d => d.id !== DEVICE_ID).length ? '<p class="ps-note">Schalter an = dieses Gerät bekommt alle deine Fotos. „Entfernen“ meldet das Gerät nur hier ab – Fotos darauf bleiben erhalten.</p>'
             : '<p class="ps-note">Noch keine anderen Geräte. Melde dich auf deinem Handy oder PC mit diesem Account an – dann taucht es hier auf.</p>'}`}
      </section>`;

    // ── Speicherort ──
    if (folder && folder.supported) {
      let fname = null; try { fname = folder.name(); } catch (e) { fname = null; }
      html += `<section class="ps-sec"><h3 class="ps-sec-title">Speicherort</h3>
        <div class="ps-card">
          <div class="ps-row"><span class="ps-dev-ic" aria-hidden="true">${ic('folder')}</span>
            <span class="ps-dev-main"><b>${fname ? esc(fname) : 'Browser-Speicher'}</b>
              <small>${fname ? 'Fotos liegen als normale Bilddateien in diesem Ordner.' : 'Wähle einen Ordner, damit deine Fotos als normale Bilddateien auf dem PC liegen (z. B. D:\\Lostplaces-Fotos).'}</small></span></div>
          <div class="ps-actions">
            <button class="btn btn-secondary btn-sm" data-ps="folder-pick">${ic('folder')}${fname ? 'Anderen Ordner wählen' : 'Fotos-Ordner wählen'}</button>
            ${fname ? '<button class="btn btn-ghost btn-sm" data-ps="folder-forget">Ordner vergessen</button>' : ''}
            ${S.needsFolder ? '<button class="btn btn-primary btn-sm" data-ps="folder-perm">Ordner-Zugriff erlauben</button>' : ''}
          </div>
        </div></section>`;
    }

    // ── Clans ──
    const auto = !!(S.settings && S.settings.clan_autosave);
    html += `<section class="ps-sec"><h3 class="ps-sec-title">Clans</h3>
      <div class="ps-card"><label class="ps-toggle-row">
        <span><b>Clan-Fotos automatisch speichern</b>
          <small>Fotos aus deinen Clans (Chat und Clan-Orte) landen automatisch auf deinen Geräten. Sonst speicherst du sie einzeln mit „Speichern“ – nach 24 Stunden sind sie nicht mehr abrufbar.</small></span>
        <span class="ps-switch"><input type="checkbox" data-ps="clan-auto" ${auto ? 'checked' : ''} ${S.settings ? '' : 'disabled'}/><span aria-hidden="true"></span></span>
      </label></div></section>`;

    // ── Speicherbelegung ──
    const st = V.storage;
    const pct = st && st.quota ? Math.min(100, (st.usage / st.quota) * 100) : 0;
    html += `<section class="ps-sec"><h3 class="ps-sec-title">Speicher auf diesem Gerät</h3>
      <div class="ps-card">
        ${st ? `<div class="ps-meter" role="img" aria-label="${esc(fmtBytes(st.usage))} von ${esc(fmtBytes(st.quota))} belegt"><span style="width:${pct.toFixed(1)}%"></span></div>
          <div class="ps-row ps-row-sm"><span>${esc(fmtBytes(st.usage))} belegt</span><span class="ps-muted">von ca. ${esc(fmtBytes(st.quota))} für diese Seite</span></div>`
          : '<div class="ps-muted">Der Browser verrät die Speicherbelegung nicht.</div>'}
        ${V.localCount != null ? `<div class="ps-row ps-row-sm"><span>${ic('disk')} ${V.localCount === 1 ? '1 eigenes Foto' : V.localCount + ' eigene Fotos'} auf diesem Gerät</span></div>` : ''}
        ${folder && folder.supported && safeName(folder) ? '<p class="ps-note">Fotos im gewählten Ordner zählen hier nicht mit (nur die kleinen Vorschaubilder).</p>' : ''}
      </div></section>`;

    body.innerHTML = html;
  }
  function safeName(folder) { try { return folder.name(); } catch (e) { return null; } }

  async function saveName() {
    const inp = V.panel && V.panel.querySelector('#psName');
    if (!inp) return;
    const name = inp.value.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) { inp.focus(); return; }
    try {
      // p_enabled = null → nur umbenennen, „entschieden“ bleibt unverändert
      await setDevice(DEVICE_ID, null, name);
      V.editName = false;
      await listDevices().catch(() => {});
    } catch (e) { V.error = errText(e); }
    renderSettings();
  }

  async function onSettingsClick(e) {
    const el = e.target.closest('[data-ps]');
    if (!el || el.tagName === 'INPUT') return;
    const act = el.dataset.ps;
    const ps = store();
    const run = async fn => {
      if (el.disabled) return;
      el.disabled = true;
      try { V.error = ''; await fn(); } catch (err) { V.error = errText(err); }
      finally { el.disabled = false; renderSettings(); }
    };
    switch (act) {
      case 'close': closeSettings(); break;
      case 'name-edit': V.editName = true; renderSettings(); setTimeout(() => { const i = V.panel.querySelector('#psName'); if (i) { i.focus(); i.select(); } }, 20); break;
      case 'name-save': saveName(); break;
      case 'prompt-yes': run(async () => { await answerPrompt(true); await listDevices(); }); break;
      case 'prompt-no': run(async () => { await answerPrompt(false); await listDevices(); }); break;
      case 'sync-now': run(async () => { await register().catch(() => {}); S.lastReqKey = ''; await sync(); await listDevices().catch(() => {}); }); break;
      case 'dev-remove':
        if (!confirm(`„${el.dataset.name}“ aus deinen Geräten entfernen?\nDie Fotos auf dem Gerät bleiben erhalten. Meldest du dich dort wieder an, taucht es erneut auf.`)) return;
        run(async () => { await rpc('photo_remove_device', { p_device: el.dataset.id }); await listDevices(); });
        break;
      case 'folder-pick':
        if (!ps || !ps.folder) return;
        run(async () => { const ok = await ps.folder.pick(); if (ok) { hint('Fotos-Ordner gewählt ✓'); S.needsFolder = false; syncSoon(500); } });
        break;
      case 'folder-forget':
        if (!ps || !ps.folder) return;
        if (!confirm('Ordner vergessen? Die Bilddateien im Ordner bleiben erhalten, die Seite nutzt dann wieder den Browser-Speicher.')) return;
        run(async () => { await ps.folder.forget(); S.needsFolder = false; });
        break;
      case 'folder-perm':
        if (!ps || !ps.folder) return;
        run(async () => { const ok = await ps.folder.requestPermission(); if (ok) { S.needsFolder = false; syncSoon(300); } });
        break;
    }
  }

  async function onSettingsChange(e) {
    const el = e.target;
    const act = el.dataset && el.dataset.ps;
    if (!act) return;
    el.disabled = true;
    try {
      V.error = '';
      if (act === 'me-toggle') {
        if (!el.checked && !confirm('Dieses Gerät bekommt dann keine Fotos mehr von deinen anderen Geräten. Fotos, die schon hier sind, bleiben. Ausschalten?')) { el.checked = true; return; }
        await setDevice(DEVICE_ID, el.checked);
        if (el.checked) { S.lastReqKey = ''; syncSoon(200); }
        await listDevices().catch(() => {});
      } else if (act === 'dev-toggle') {
        await setDevice(el.dataset.id, el.checked);
        await listDevices().catch(() => {});
        poke();
      } else if (act === 'clan-auto') {
        await setClanAutosave(el.checked);
        if (el.checked) syncSoon(300);
      }
    } catch (err) {
      V.error = errText(err);
      el.checked = !el.checked;
    } finally { el.disabled = false; renderSettings(); }
  }

  /* ═════════ FOTO GROSS ANZEIGEN (für Inbox-Bilder) ═════════ */
  const W = { el: null, lastFocus: null, id: null };
  function showPhoto(photoId, opts) {
    const ps = store();
    if (!ps || !isUuid(photoId)) return;
    if (!W.el) {
      W.el = document.createElement('div');
      W.el.className = 'ps-viewer'; W.el.hidden = true;
      W.el.setAttribute('role', 'dialog'); W.el.setAttribute('aria-modal', 'true'); W.el.setAttribute('aria-label', 'Foto');
      W.el.innerHTML = `<div class="ps-viewer-bar">
          <span class="ps-viewer-title"></span>
          <button class="btn btn-secondary btn-sm" data-pv="save">${ic('save')}In Fotos sichern</button>
          <button class="ps-icon-btn" data-pv="close" aria-label="Schließen" title="Schließen (Esc)">${ic('x')}</button>
        </div>
        <div class="ps-viewer-img"></div>`;
      document.body.appendChild(W.el);
      W.el.addEventListener('click', e => {
        const b = e.target.closest('[data-pv]');
        if (b && b.dataset.pv === 'close') closeViewer();
        else if (b && b.dataset.pv === 'save') { try { ps.saveToDevice(W.id); } catch (err) { hint('Speichern nicht möglich.'); } }
        else if (e.target.classList.contains('ps-viewer-img')) closeViewer();
      });
    }
    W.id = photoId;
    W.lastFocus = document.activeElement;
    W.el.querySelector('.ps-viewer-title').textContent = (opts && opts.title) || '';
    W.el.querySelector('.ps-viewer-img').innerHTML = `<img alt="${esc((opts && opts.title) || 'Foto')}" data-photo-id="${esc(photoId)}" data-photo-size="full"/>`;
    W.el.hidden = false;
    try { ps.hydrate(W.el); } catch (e) { /* egal */ }
    setTimeout(() => { const c = W.el.querySelector('[data-pv="close"]'); if (c) c.focus(); }, 30);
  }
  function closeViewer() {
    if (!W.el || W.el.hidden) return;
    W.el.hidden = true;
    W.el.querySelector('.ps-viewer-img').innerHTML = '';
    if (W.lastFocus && document.contains(W.lastFocus)) { try { W.lastFocus.focus(); } catch (e) { /* egal */ } }
  }

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (W.el && !W.el.hidden) { e.preventDefault(); e.stopPropagation(); closeViewer(); return; }
    if (settingsOpen() && !e.defaultPrevented) { e.preventDefault(); closeSettings(); }
  }, true);
  window.addEventListener('lp:view', e => { if (isPreview() || (e.detail && e.detail.view !== 'app')) { closeSettings(); closeViewer(); } });

  /* ═════════ START ═════════ */
  if (window._currentUser && window._currentUser.uid && !isPreview()) start(window._currentUser);

  window.PhotoSync = {
    get deviceId() { return DEVICE_ID; },
    get enabled() { return !!S.enabled; },
    get devicePrompt() { return devicePrompt(); },
    get tipText() { return TIP; },
    state,
    afterPhotosAdded,
    sendToUser,
    sendToUserRefs,
    sendToClan,
    fetch: (transferId, opts) => fetchTransfer(transferId, opts),
    status,
    openSettings,
    answerPrompt,
    showPhoto,
    syncNow: () => sync(),
    forwardToDevices,      // Fotos dieses Geräts (z. B. gesendete DM-Bilder) an die anderen freigegebenen eigenen Geräte
    locate,                // fehlende Bilder: hat sie ein anderes eigenes Gerät? (fordert sie dann an)
  };
})();
