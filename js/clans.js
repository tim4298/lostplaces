'use strict';
// ── CLANS: Gruppen mit Chat, Umfragen und gemeinsamen Orten ──
// Wird nach js/auth.js geladen. Nutzt zur Laufzeit aus anderen Dateien:
//   window._sb (Supabase), window._currentUser, map, places, CATEGORY_ICONS,
//   escHtml, openDetail, showHint, openAuth, requireLogin, savePlaceToFirebase, addMarker, renderSidebar,
//   createPlaceSearch (js/search.js, optional).
// Schreiben läuft nur über Datenbank-Funktionen (RPC) mit Rechteprüfung, Lesen über RLS.
// Schnittstelle für andere Teile: window.LPClans (ganz unten).

(function () {
  /* ═════════ KLEINE HELFER ═════════ */
  const ICONS = {
    users:   '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
    x:       '<path d="M18 6 6 18M6 6l12 12"/>',
    back:    '<path d="M15 18l-6-6 6-6"/>',
    send:    '<path d="M4 12 20 4l-4 16-4-7-8-1z"/><path d="m12 13 8-9"/>',
    pin:     '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    poll:    '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    crown:   '<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>',
    shield:  '<path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z"/>',
    user:    '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    link:    '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    copy:    '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L3 9"/><path d="M3 4v5h5"/><path d="M4 13a8 8 0 0 0 14.6 4.5L21 15"/><path d="M21 20v-5h-5"/>',
    share:   '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
    trash:   '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
    check:   '<path d="M20 6 9 17l-5-5"/>',
    bookmark:'<path d="M6 3h12v18l-6-4-6 4z"/>',
    plus:    '<path d="M12 5v14M5 12h14"/>',
    leave:   '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    map:     '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
    thumbUp: '<path d="M7 11v9H4v-9z"/><path d="M7 11l4-7a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 17.3 20H7"/>',
    thumbDn: '<path d="M17 13V4h3v9z"/><path d="M17 13l-4 7a2 2 0 0 1-2-2v-4H5.5a2 2 0 0 1-2-2.3l1.2-6A2 2 0 0 1 6.7 4H17"/>',
    gear:    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    mail:    '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    download:'<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>',
    medal:   '<circle cx="12" cy="15" r="5"/><path d="M8.5 11 6 3h4l2 5 2-5h4l-2.5 8"/><path d="m12 13 .9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3z"/>',
    kick:    '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 12-4.9"/><path d="m17 14 5 5M22 14l-5 5"/>',
    filter:  '<path d="M4 5h16l-6 7.5V19l-4 1.5v-8L4 5z"/>',
    search:  '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    lock:    '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    image:   '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 9"/>',
  };
  function ic(name, cls) { return `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`; }
  // Text sicher ausgeben (escHtml aus app.js; Attribute immer in doppelten Anführungszeichen)
  function esc(s) {
    s = s == null ? '' : String(s);
    return typeof escHtml === 'function' ? escHtml(s)
      : s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  const ROLE_LABEL = { leader: 'Anführer', vice: 'Vize-Anführer', veteran: 'Veteran', member: 'Mitglied' };
  const ROLE_ICON = { leader: 'crown', vice: 'shield', veteran: 'medal', member: 'user' };
  // Rückfall, falls CATEGORY_ICONS (app.js) fehlt – gleiche 12 Kategorien
  const CAT_FALLBACK = {
    'Fabrik': '🏭', 'Krankenhaus': '🏥', 'Schloss': '🏰', 'Hotel': '🏨', 'Gasthaus': '🍺', 'Haus': '🏠',
    'Kirche': '⛪', 'Schule': '🏫', 'Militär': '🪖', 'Bahnhof': '🚉', 'Freizeitpark': '🎢', 'Sonstiges': '🏗️',
  };
  const catMap = () => (typeof CATEGORY_ICONS !== 'undefined' && CATEGORY_ICONS) || CAT_FALLBACK;
  const LIST_LABEL = { visited: 'Gemeinsam besucht', wishlist: 'Wollen wir hin' };
  // Persönliche Markierung pro Clan-Ort (privat: nur man selbst sieht sie – Tabelle clan_place_marks, RLS)
  const MARKS = {
    want:  { emo: '📍', label: 'Will ich hin', title: 'Will ich hin' },
    again: { emo: '🔁', label: 'Nochmal hin', title: 'Nochmal hin – wenn du schon dort warst' },
    no:    { emo: '🚫', label: 'Will ich nicht', title: 'Will ich nicht hin' },
  };
  const MARK_KEYS = ['want', 'again', 'no'];
  const SWATCHES = ['#c8a96e', '#e05c3a', '#5fa877', '#4f8bb8', '#9a7bd1', '#3fb5a8', '#e39a3b', '#d16a9c'];
  const DEFAULT_COLOR = '#c8a96e';
  const safeColor = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : DEFAULT_COLOR);
  const catIcon = cat => catMap()[cat] || CAT_FALLBACK[cat] || '🏗️';
  // Status eigener Orte (Funktionen aus app.js, sonst einfacher Rückfall)
  const ownVisited = p => (typeof window.isPlaceVisited === 'function' ? window.isPlaceVisited(p) : !!p && p.status !== 'wishlist');
  const ownWish = p => (typeof window.isPlaceWishlist === 'function' ? window.isPlaceWishlist(p)
    : !!p && (p.status === 'wishlist' || (p.status !== 'wishlist' && p.revisit === true)));
  const ownPlaces = () => (typeof places !== 'undefined' && Array.isArray(places) ? places : []);
  const hasMap = () => typeof map !== 'undefined' && map && typeof L !== 'undefined';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* egal */ } },
  };
  function hint(msg) { if (typeof showHint === 'function') showHint(msg); }

  function fmtTime(ts) {
    const d = new Date(ts);
    return isNaN(d) ? '' : d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }
  function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  function fmtDay(ts) {
    const d = new Date(ts), now = new Date();
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (dayKey(d) === dayKey(now)) return 'Heute';
    if (dayKey(d) === dayKey(y)) return 'Gestern';
    return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function fmtDate(ts) { const d = new Date(ts); return isNaN(d) ? '' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
  // Nachrichtentext: escapen, Zeilenumbrüche, http(s)-Links klickbar
  function fmtBody(text) {
    return esc(text)
      .replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer nofollow">${u}</a>`)
      .replace(/\n/g, '<br>');
  }

  async function rpc(fn, args) {
    if (!window._sb) throw new Error('Keine Verbindung zum Server.');
    const { data, error } = await window._sb.rpc(fn, args || {});
    if (error) throw error;
    return data;
  }
  function errText(e) {
    const m = (e && (e.message || e.error_description)) || String(e || 'Unbekannter Fehler');
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Keine Verbindung zum Server.';
    if ((e && e.code === 'PGRST202') || /Could not find the function/i.test(m)) return 'Clans sind auf dem Server nicht eingerichtet.';
    if (/JWT|not authenticated/i.test(m)) return 'Bitte melde dich erneut an.';
    return m;
  }
  /* ═════════ FOTOS (Update 5) ═════════
     Fotos liegen nur auf den Geräten. Im Clan laufen sie über einen 24-h-Zwischenspeicher:
     window.PhotoStore (lokal speichern/anzeigen, js/photostore.js) und window.PhotoSync
     (hoch-/herunterladen, js/photosync.js). Fehlt eines davon, gibt es im Clan keine Foto-Knöpfe. */
  const IMG_MAX_MSG = 10;                 // Bilder pro Nachricht / pro geteiltem Ort
  const IMG_OLD_MS = 48 * 3600 * 1000;    // so alt: sicher abgelaufen, keine Anfrage nötig
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const PS = () => window.PhotoStore || null;
  const PY = () => window.PhotoSync || null;
  const hasPhotos = () => !!(PS() && PY() && typeof PS().importFile === 'function' && typeof PY().sendToClan === 'function');
  const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';
  function fmtSize(n) {
    n = Number(n) || 0;
    return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : n ? Math.max(1, Math.round(n / 1024)) + ' KB' : '';
  }
  // Zuordnung Übertragung → lokale Foto-ID (falls beim Herunterladen eine neue ID entstand)
  function imgMapKey() { return 'lp-clan-imgmap:' + (S.uid || ''); }
  function imgMap() {
    if (!S.imgMap) { try { S.imgMap = JSON.parse(store.get(imgMapKey()) || '{}') || {}; } catch (e) { S.imgMap = {}; } }
    return S.imgMap;
  }
  function imgMapSet(tid, id) {
    const m = imgMap();
    m[tid] = id;
    const keys = Object.keys(m);
    if (keys.length > 800) keys.slice(0, keys.length - 800).forEach(k => { delete m[k]; });
    store.set(imgMapKey(), JSON.stringify(m));
  }
  // Übertragungen aus einer Nachricht / einem Ort: nur gültige Einträge
  function cleanTransfers(arr) {
    return (Array.isArray(arr) ? arr : []).filter(t => t && UUID_RE.test(String(t.transferId || '')) && UUID_RE.test(String(t.photoId || ''))).slice(0, 30);
  }
  // Höchstens 4 Statusabfragen gleichzeitig
  let imgActive = 0; const imgWait = [];
  async function limited(fn) {
    while (imgActive >= 4) await new Promise(r => imgWait.push(r));
    imgActive++;
    try { return await fn(); }
    finally { imgActive--; const w = imgWait.shift(); if (w) w(); }
  }
  async function loadSettings() {
    if (!S.uid) return;
    try {
      const r = await rpc('photo_get_settings');
      const o = Array.isArray(r) ? r[0] : r;
      S.autosave = !!(o && o.clan_autosave);
    } catch (e) { /* Einstellung bleibt aus */ }
  }

  const timers = {};
  function soon(key, fn, ms) { clearTimeout(timers[key]); timers[key] = setTimeout(fn, ms || 300); }

  /* ═════════ ZUSTAND ═════════ */
  const S = {
    uid: null, username: null,
    clans: [], invites: [], loaded: false,
    open: false, view: 'home', clanId: null, clan: null, tab: 'chat',
    messages: [], hasMore: false, loadingMsgs: false,
    channel: null, channelKey: '', rtStatus: '',
    mapOn: store.get('lp-clan-map') === '1', mapLayer: null, tempMarker: null,
    reg: {},            // Orte, die in der Oberfläche angezeigt werden (Schlüssel → { place, source, clanId })
    sheetState: null, sheetCtrl: null,
    slot: null, slotToken: 0,
    joinPrompted: false, pollTimer: null,
    homeForm: null,     // 'create' | 'join' | null – aufgeklapptes Formular in der Clan-Liste
    placeFilter: {},    // je Liste: { q, cat, by }
    clanMap: null,      // aktive Clan-Karte: { id, name, color, layer, count }
    // Fotos (Update 5): Zustand je Übertragung { state: new|local|avail|loading|expired|error|nostore, localId, url, size }
    img: {}, imgBusy: {}, imgMap: null, autosave: false, photoDraft: null, viewer: null,
  };
  let overlay, panel, elHead, elTabs, elBody, elComposer, elSheet, elToast;

  const isMgr = () => !!(S.clan && (S.clan.my_role === 'leader' || S.clan.my_role === 'vice'));
  const isLeader = () => !!(S.clan && S.clan.my_role === 'leader');
  const canInvite = () => !!(S.clan && (S.clan.can_invite != null ? S.clan.can_invite : S.clan.invite_code));

  /* ═════════ HEADER-KNOPF ═════════ */
  // Abzeichen = ungelesene Chat-Nachrichten. Clan-Einladungen zählen seit Update 4 NICHT mehr mit –
  // die zeigt die Inbox (js/inbox.js, #inboxBadge). js/header.js liest .btn-clans .clan-badge aus.
  function decorateButton() {
    document.querySelectorAll('.btn-clans').forEach(btn => {
      if (!btn.querySelector('.clan-btn-ic')) btn.insertAdjacentHTML('afterbegin', ic('users', 'clan-btn-ic'));
      if (!btn.querySelector('.clan-badge')) btn.insertAdjacentHTML('beforeend', '<span class="clan-badge" hidden></span>');
      btn.setAttribute('aria-label', 'Clans');
    });
  }
  function updateBadge() {
    let n = 0;
    S.clans.forEach(c => { if (!(S.open && S.view === 'clan' && S.clanId === c.id && S.tab === 'chat')) n += Number(c.unread) || 0; });
    document.querySelectorAll('.btn-clans .clan-badge').forEach(b => {
      b.hidden = !n;
      b.textContent = n ? (n > 99 ? '99+' : String(n)) : '';
    });
    document.querySelectorAll('.btn-clans').forEach(btn => {
      btn.title = n ? `Clans – ${n} neue Nachricht${n === 1 ? '' : 'en'}` : 'Clans';
    });
  }

  /* ═════════ FENSTER ═════════ */
  function buildDom() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'clan-overlay';
    overlay.id = 'clanOverlay';
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="clan-panel" role="dialog" aria-modal="true" aria-labelledby="clanTitle">
        <header class="clan-head" id="clanHead"></header>
        <nav class="clan-tabs" id="clanTabs" role="tablist" aria-label="Clan-Bereiche"></nav>
        <div class="clan-body" id="clanBody"></div>
        <div class="clan-composer" id="clanComposer" hidden></div>
        <div class="clan-sheet-wrap" id="clanSheet" hidden></div>
        <div class="clan-toast" id="clanToast" role="status" aria-live="polite"></div>
      </div>`;
    document.body.appendChild(overlay);
    panel = overlay.querySelector('.clan-panel');
    elHead = overlay.querySelector('#clanHead');
    elTabs = overlay.querySelector('#clanTabs');
    elBody = overlay.querySelector('#clanBody');
    elComposer = overlay.querySelector('#clanComposer');
    elSheet = overlay.querySelector('#clanSheet');
    elToast = overlay.querySelector('#clanToast');
    overlay.addEventListener('mousedown', e => { overlay._downOnBackdrop = e.target === overlay; });
    overlay.addEventListener('click', e => { if (e.target === overlay && overlay._downOnBackdrop) closePanel(); });
    panel.addEventListener('click', onClick);
    panel.addEventListener('change', onChange);
    panel.addEventListener('input', onInput);
    panel.addEventListener('keydown', onKey);
    elBody.addEventListener('scroll', () => {
      if (S.view === 'clan' && S.tab === 'chat' && S.hasMore && !S.loadingMsgs && elBody.scrollTop < 40) loadMessages(true);
    });
  }

  function openClans() {
    if (!window._currentUser) {
      if (typeof requireLogin === 'function') requireLogin('Melde dich an, um Clans zu nutzen.');
      return;
    }
    openPanel();
  }

  function openPanel() {
    buildDom();
    S.open = true;
    overlay.hidden = false;
    document.body.classList.add('clan-is-open');
    loadSettings();
    if (S.view === 'clan' && S.clanId) { renderClan(); reloadClan(true); if (S.tab === 'chat') { loadMessages(false); markRead(); } }
    else { S.view = 'home'; renderHome(); refreshOverview(); }
    clearInterval(S.pollTimer);
    // Alle 20 s: Clan-Liste neu laden. Das merkt auch, wenn man aus dem offenen Clan
    // entfernt wurde (dafür kommt keine Echtzeit-Nachricht mehr an).
    // Ohne Echtzeit-Verbindung zusätzlich den Chat neu laden.
    S.pollTimer = setInterval(() => {
      if (!S.open || document.hidden) return;
      refreshOverview();
      if (S.rtStatus !== 'SUBSCRIBED' && S.view === 'clan' && S.tab === 'chat') loadMessages(false);
    }, 20000);
    setTimeout(() => { const f = panel.querySelector('[data-autofocus]') || panel.querySelector('.clan-icon-btn'); if (f) f.focus(); }, 30);
    updateBadge();
  }

  function closePanel() {
    if (!overlay) return;
    closeViewer();
    closeSheet();
    S.open = false;
    overlay.hidden = true;
    document.body.classList.remove('clan-is-open');
    clearInterval(S.pollTimer);
    updateBadge();
  }

  function toast(msg, kind) {
    if (!elToast) { hint(msg); return; }
    elToast.textContent = msg;
    elToast.className = 'clan-toast show' + (kind === 'error' ? ' is-error' : '');
    soon('toast', () => { elToast.className = 'clan-toast'; }, kind === 'error' ? 4500 : 2600);
  }

  async function busy(btn, fn) {
    if (btn && btn.disabled) return;
    if (btn) btn.disabled = true;
    try { return await fn(); }
    catch (e) {
      // Inzwischen aus dem Clan entfernt? Dann zur Clan-Liste statt nur Fehlermeldung.
      if (/nicht in diesem Clan/i.test((e && e.message) || '') && S.clanId) reloadClan(false);
      else toast(errText(e), 'error');
    }
    finally { if (btn && btn.isConnected) btn.disabled = false; }
  }

  /* ═════════ ÜBERSICHT (Liste der Clans) ═════════ */
  async function refreshOverview() {
    if (!S.uid) return;
    try {
      const [clans, invites] = await Promise.all([rpc('get_my_clans'), rpc('get_my_invites')]);
      if (!S.uid) return;
      S.clans = Array.isArray(clans) ? clans : [];
      S.invites = Array.isArray(invites) ? invites : [];
      S.loaded = true;
      if (S.open && S.view === 'clan' && S.tab === 'chat') { const c = S.clans.find(x => x.id === S.clanId); if (c) c.unread = 0; }
      updateBadge();
      if (S.open && S.view === 'home') renderHome();
      // Offener Clan nicht mehr in der Liste (entfernt / aufgelöst)? Beim Server
      // nachfragen – reloadClan wechselt dann mit Hinweis zur Clan-Liste.
      if (S.view === 'clan' && S.clanId && !S.clans.some(c => c.id === S.clanId)) reloadClan(false);
      // Clan-Karte eines Clans, in dem man nicht mehr ist → beenden
      if (S.clanMap && !S.clans.some(c => c.id === S.clanMap.id)) { hint('Clan-Karte beendet – du bist nicht mehr in diesem Clan.'); stopClanMap(); }
      ensureSubscription();
      if (S.mapOn) soon('map', loadMapPlaces, 200);
    } catch (e) {
      console.warn('Clans konnten nicht geladen werden:', e);
      if (S.open && S.view === 'home') { S.loaded = true; renderHome(errText(e)); }
    }
  }

  function headHtml(opts) {
    return `
      ${opts.back ? `<button class="clan-icon-btn" data-act="home" aria-label="Zurück zur Clan-Liste" title="Zurück">${ic('back')}</button>` : ''}
      ${opts.color ? `<span class="clan-dot clan-dot-lg" style="--clan:${safeColor(opts.color)}" aria-hidden="true"></span>` : `<span class="clan-head-ic" aria-hidden="true">${ic('users')}</span>`}
      <div class="clan-head-text">
        <div class="clan-eyebrow">${esc(opts.eyebrow)}</div>
        <h2 class="clan-title" id="clanTitle">${esc(opts.title)}</h2>
      </div>
      ${opts.mapBtn ? `<button class="btn btn-secondary btn-sm clan-head-map" data-act="clan-map" title="Karte zeigt nur die Orte dieses Clans">${ic('map')}<span>Clan-Karte anzeigen</span></button>` : ''}
      <button class="clan-icon-btn" data-act="close" aria-label="Clan-Fenster schließen" title="Schließen">${ic('x')}</button>`;
  }

  function mapToggleHtml() {
    return `<label class="clan-switch">
        <input type="checkbox" data-act="map-toggle" ${S.mapOn ? 'checked' : ''} />
        <span class="clan-switch-track" aria-hidden="true"></span>
        <span>${ic('map')} Clan-Orte auf der Karte zeigen</span>
      </label>`;
  }

  function swatchesHtml(name, selected) {
    selected = safeColor(selected);
    return `<div class="clan-swatches" role="radiogroup" aria-label="Clan-Farbe">${SWATCHES.map(c => `
      <label class="clan-swatch" title="Farbe ${c}">
        <input type="radio" name="${name}" value="${c}" ${c.toLowerCase() === selected.toLowerCase() ? 'checked' : ''} />
        <span style="--clan:${c}"></span>
      </label>`).join('')}</div>`;
  }

  function renderHome(errorMsg) {
    if (!overlay) return;
    S.view = 'home';
    elHead.innerHTML = headHtml({ eyebrow: 'Gemeinsam unterwegs', title: 'Clans' });
    elTabs.hidden = true;
    elComposer.hidden = true;
    elComposer.innerHTML = '';

    // Offene Einladungen per Benutzername: nur ein Hinweis – annehmen/ablehnen geht in der Inbox
    const nInv = S.invites.length;
    const invHint = nInv ? `
      <button class="clan-inbox-hint" data-act="open-inbox">
        <span class="clan-inbox-hint-ic" aria-hidden="true">${ic('mail')}</span>
        <span class="clan-inbox-hint-text">Du hast <b>${nInv}</b> Clan-Einladung${nInv === 1 ? '' : 'en'} – <u>in der Inbox ansehen</u></span>
        <span class="clan-card-chev" aria-hidden="true">›</span>
      </button>` : '';

    const list = S.clans.map(c => `
      <button class="clan-card clan-card-btn" data-act="open-clan" data-id="${esc(c.id)}">
        <span class="clan-dot" style="--clan:${safeColor(c.color)}" aria-hidden="true"></span>
        <div class="clan-card-main">
          <div class="clan-card-title">${esc(c.name)}</div>
          <div class="clan-card-sub">
            <span class="clan-role clan-role-${esc(c.role)}">${ic(ROLE_ICON[c.role] || 'user')}${esc(ROLE_LABEL[c.role] || c.role)}</span>
            · ${Number(c.member_count) || 0} Mitglied${Number(c.member_count) === 1 ? '' : 'er'}
            ${Number(c.open_polls) ? ` · <span class="clan-chip-mini">${ic('poll')}${Number(c.open_polls)} offene Umfrage${Number(c.open_polls) === 1 ? '' : 'n'}</span>` : ''}
          </div>
        </div>
        ${Number(c.unread) ? `<span class="clan-unread" title="Neue Nachrichten">${Number(c.unread) > 99 ? '99+' : Number(c.unread)}</span>` : ''}
        <span class="clan-card-chev" aria-hidden="true">›</span>
      </button>`).join('');

    // Eingaben der aufgeklappten Formulare über das Neuzeichnen retten
    const keep = {};
    ['clanNewName', 'clanNewDesc', 'clanJoinCode'].forEach(id => { const el = elBody.querySelector('#' + id); if (el) keep[id] = el.value; });
    const keepColor = (elBody.querySelector('input[name="clanNewColor"]:checked') || {}).value;
    const focusId = document.activeElement && elBody.contains(document.activeElement) ? document.activeElement.id : '';
    const form = S.homeForm;

    elBody.innerHTML = `
      <div class="clan-home">
        ${errorMsg ? `<div class="clan-alert">${esc(errorMsg)}</div>` : ''}
        ${invHint}
        <section class="clan-section">
          <h3 class="clan-h3">${ic('users')}Meine Clans</h3>
          ${!S.loaded ? '<div class="clan-loading"><span class="clan-spinner"></span>Wird geladen…</div>'
            : S.clans.length ? `<div class="clan-list">${list}</div>`
            : `<div class="clan-empty">
                 <div class="clan-empty-ic">${ic('users')}</div>
                 <div class="clan-empty-title">Noch kein Clan</div>
                 <p>Gründe einen Clan für deine Crew – oder lass dich per Link oder Benutzername einladen.</p>
               </div>`}
          ${S.clans.length ? `<div class="clan-row-tools">${mapToggleHtml()}</div>` : ''}
        </section>
        <section class="clan-section clan-home-actions">
          <div class="clan-home-btns">
            <button class="btn ${form === 'create' ? 'btn-primary' : 'btn-secondary'} btn-sm" data-act="home-form" data-form="create" aria-expanded="${form === 'create'}">${ic('plus')}Clan gründen</button>
            <button class="btn ${form === 'join' ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="home-form" data-form="join" aria-expanded="${form === 'join'}">${ic('link')}Mit Einladungslink beitreten</button>
          </div>
          ${form === 'create' ? `
          <div class="clan-form clan-fold">
            <label class="clan-label" for="clanNewName">Name</label>
            <input class="clan-input" id="clanNewName" maxlength="40" placeholder="z.B. Ruhrpott-Crew" autocomplete="off" />
            <label class="clan-label" for="clanNewDesc">Beschreibung <span class="clan-opt">(optional)</span></label>
            <textarea class="clan-input clan-textarea" id="clanNewDesc" maxlength="300" rows="2" placeholder="Worum geht's in eurem Clan?"></textarea>
            <span class="clan-label">Farbe (für die Karte)</span>
            ${swatchesHtml('clanNewColor', keepColor || SWATCHES[(S.clans.length) % SWATCHES.length])}
            <div class="clan-fold-foot">
              <button class="btn btn-primary" data-act="create-clan">${ic('plus')}Clan gründen</button>
              <button class="btn btn-ghost" data-act="home-form" data-form="">Abbrechen</button>
            </div>
            <p class="clan-note">Du wirst Anführer. Du kannst später Vize-Anführer und Veteranen ernennen und die Führung übergeben.</p>
          </div>` : ''}
          ${form === 'join' ? `
          <div class="clan-fold">
            <div class="clan-inline">
              <input class="clan-input" id="clanJoinCode" maxlength="300" placeholder="Link oder Code einfügen" autocomplete="off" aria-label="Einladungslink oder Code" />
              <button class="btn btn-secondary" data-act="join-code">Beitreten</button>
            </div>
          </div>` : ''}
        </section>
      </div>`;
    Object.keys(keep).forEach(id => { const el = elBody.querySelector('#' + id); if (el) el.value = keep[id]; });
    if (focusId) { const el = elBody.querySelector('#' + focusId); if (el) el.focus(); }
  }

  /* ═════════ CLAN-ANSICHT ═════════ */
  async function openClan(id, tab) {
    buildDom();
    if (!S.open) openPanel();
    if (S.clanId !== id) { S.messages = []; S.hasMore = false; S.clan = null; }
    S.clanId = id;
    S.view = 'clan';
    S.tab = tab || 'chat';
    const c = S.clans.find(x => x.id === id);
    renderClanShell(c);
    elBody.innerHTML = '<div class="clan-loading"><span class="clan-spinner"></span>Wird geladen…</div>';
    await reloadClan(false);
    if (S.view !== 'clan' || S.clanId !== id) return;
    if (S.tab === 'chat') { await loadMessages(false); markRead(); }
  }

  function renderClanShell(c) {
    const cl = S.clan || c || {};
    elHead.innerHTML = headHtml({ back: true, mapBtn: true, color: cl.color, eyebrow: ROLE_LABEL[cl.my_role || cl.role] ? 'Du bist ' + ROLE_LABEL[cl.my_role || cl.role] : 'Clan', title: cl.name || 'Clan' });
    const pl = (S.clan && S.clan.places) || [];
    const nV = pl.filter(p => p.list === 'visited').length, nW = pl.filter(p => p.list === 'wishlist').length;
    const nM = S.clan ? S.clan.members.length : (c && c.member_count) || '';
    const tabs = [
      ['chat', 'Chat', ''],
      ['visited', 'Gemeinsam besucht', nV],
      ['wishlist', 'Wollen wir hin', nW],
      ['members', 'Mitglieder', nM],
    ];
    elTabs.hidden = false;
    elTabs.innerHTML = tabs.map(([k, label, n]) => `
      <button class="clan-tab ${S.tab === k ? 'active' : ''}" role="tab" aria-selected="${S.tab === k}" data-act="tab" data-tab="${k}">
        ${label}${n !== '' && n != null ? `<span class="clan-tab-count">${Number(n) || 0}</span>` : ''}
      </button>`).join('');
  }

  function renderClan() {
    if (!overlay || S.view !== 'clan') return;
    renderClanShell(S.clans.find(x => x.id === S.clanId));
    renderComposer();
    renderBody();
  }

  function renderBody() {
    if (!S.clan) return;
    // Nicht neu zeichnen, während jemand in einem Feld tippt (außer im Chat)
    const ae = document.activeElement;
    if (S.tab !== 'chat' && ae && elBody.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && elBody.dataset.tab === S.tab) {
      elBody.dataset.stale = '1';
      return;
    }
    elBody.dataset.tab = S.tab;
    elBody.dataset.stale = '';
    if (S.tab === 'chat') renderChat('bottom');
    else if (S.tab === 'members') renderMembers();
    else renderPlaces(S.tab);
  }

  async function reloadClan(silent) {
    const id = S.clanId;
    if (!id) return;
    try {
      const c = await rpc('get_clan', { p_clan: id });
      if (S.clanId !== id) return;
      S.clan = c;
      const o = S.clans.find(x => x.id === id);
      if (o) { o.name = c.name; o.color = c.color; o.role = c.my_role; o.member_count = c.members.length; }
      if (S.open && S.view === 'clan') {
        renderClanShell(o);
        renderComposer();
        if (S.tab !== 'chat') renderBody();
      }
    } catch (e) {
      if (/nicht in diesem Clan/i.test(e.message || '')) {
        S.clanId = null; S.clan = null; S.messages = [];
        if (S.open) { renderHome(); toast('Du bist nicht (mehr) in diesem Clan.', 'error'); }
        refreshOverview();
      } else if (!silent) {
        toast(errText(e), 'error');
        if (!S.clan && S.open && S.view === 'clan') elBody.innerHTML = `<div class="clan-alert">${esc(errText(e))}</div>`;
      }
    }
  }

  function setTab(tab) {
    if (S.tab === tab && elBody.dataset.stale !== '1') return;
    S.tab = tab;
    elBody.dataset.tab = '';
    renderClan();
    if (tab === 'chat') { loadMessages(false); markRead(); }
    else elBody.scrollTop = 0;
    const act = elTabs.querySelector('.clan-tab.active');
    if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    updateBadge();
  }

  /* ═════════ CHAT ═════════ */
  function renderComposer() {
    if (S.view !== 'clan' || S.tab !== 'chat' || !S.clan) { elComposer.hidden = true; return; }
    elComposer.hidden = false;
    if (elComposer.dataset.clan === S.clanId && elComposer.querySelector('#clanInput')) return;
    elComposer.dataset.clan = S.clanId;
    elComposer.innerHTML = `
      <div class="clan-compose-tools">
        ${hasPhotos() ? `<button class="clan-tool" data-act="pick-photo" title="Bilder in den Chat senden">${ic('image')}Foto</button>
        <input type="file" id="clanPhotoInput" accept="${PHOTO_ACCEPT}" multiple hidden />` : ''}
        <button class="clan-tool" data-act="sheet-share">${ic('pin')}Ort teilen</button>
        <button class="clan-tool" data-act="sheet-poll">${ic('poll')}Umfrage „Sollen wir dort hin?“</button>
      </div>
      <div class="clan-compose-row">
        <textarea class="clan-input clan-compose-input" id="clanInput" rows="1" maxlength="2000" placeholder="Nachricht schreiben…" aria-label="Nachricht" data-autofocus></textarea>
        <button class="btn btn-primary btn-icon clan-send" data-act="send" aria-label="Senden" title="Senden (Enter)">${ic('send')}</button>
      </div>`;
  }

  async function loadMessages(older) {
    const id = S.clanId;
    if (!id || S.loadingMsgs) return;
    S.loadingMsgs = true;
    try {
      const before = older && S.messages.length ? S.messages[0].id : null;
      const rows = await rpc('get_clan_messages', { p_clan: id, p_before: before, p_limit: 60, p_only: null });
      if (S.clanId !== id) return;
      const list = Array.isArray(rows) ? rows : [];
      if (older) { S.hasMore = list.length >= 60; S.messages = list.concat(S.messages); }
      else {
        // Neu laden: Ältere bereits geladene Nachrichten behalten
        const minNew = list.length ? list[0].id : Infinity;
        const keep = S.messages.filter(m => m.id < minNew);
        S.messages = keep.concat(list);
        if (!keep.length) S.hasMore = list.length >= 60;
      }
      if (S.view === 'clan' && S.tab === 'chat') renderChat(older ? 'keep' : 'auto');
    } catch (e) {
      if (/nicht in diesem Clan/i.test(e.message || '')) reloadClan(false);
      else toast(errText(e), 'error');
    } finally { S.loadingMsgs = false; }
  }

  async function fetchOne(msgId) {
    const id = S.clanId;
    try {
      const rows = await rpc('get_clan_messages', { p_clan: id, p_before: null, p_limit: 1, p_only: msgId });
      if (S.clanId !== id || !Array.isArray(rows) || !rows.length) return;
      const m = rows[0];
      const i = S.messages.findIndex(x => x.id === m.id);
      if (i >= 0) S.messages[i] = m;
      else { S.messages.push(m); S.messages.sort((a, b) => a.id - b.id); }
      if (S.open && S.view === 'clan' && S.tab === 'chat') renderChat('auto');
    } catch (e) { /* beim nächsten Laden */ }
  }

  function renderChat(mode) {
    if (!S.clan) return;
    const nearBottom = elBody.scrollHeight - elBody.scrollTop - elBody.clientHeight < 120;
    const oldH = elBody.scrollHeight, oldTop = elBody.scrollTop;
    let html = '';
    if (S.hasMore) html += `<div class="clan-more"><button class="btn btn-ghost btn-sm" data-act="more-msgs">Ältere Nachrichten laden</button></div>`;
    if (!S.messages.length) {
      html += `<div class="clan-empty clan-empty-chat">
          <div class="clan-empty-ic">${ic('send')}</div>
          <div class="clan-empty-title">Noch ruhig hier</div>
          <p>Schreib die erste Nachricht, teile einen Ort oder starte eine Umfrage.</p>
        </div>`;
    }
    S.messages.forEach((m, i) => { html += msgHtml(m, S.messages[i - 1]); });
    elBody.innerHTML = `<div class="clan-chat" id="clanChat">${html}</div>`;
    resolveImages(elBody);
    if (mode === 'keep') elBody.scrollTop = elBody.scrollHeight - oldH + oldTop;
    else if (mode === 'bottom' || nearBottom) elBody.scrollTop = elBody.scrollHeight;
    else elBody.scrollTop = oldTop;
  }

  function msgHtml(m, prev) {
    const mine = m.user_id && m.user_id === S.uid;
    const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
    const day = newDay ? `<div class="clan-day"><span>${esc(fmtDay(m.created_at))}</span></div>` : '';
    const time = esc(fmtTime(m.created_at));
    if (m.kind === 'system') return `${day}<div class="clan-sys">${esc(m.body)} <time>${time}</time></div>`;
    const gap = prev ? (new Date(m.created_at) - new Date(prev.created_at)) > 10 * 60000 : true;
    const showAuthor = !mine && (newDay || gap || !prev || prev.user_id !== m.user_id || prev.kind === 'system');
    let content;
    if (m.deleted) content = `<div class="clan-bubble is-deleted">Nachricht gelöscht</div>`;
    else if (m.kind === 'text') content = `<div class="clan-bubble">${fmtBody(m.body)}</div>`;
    else if (m.kind === 'place') {
      const p = m.payload || {};
      const key = reg('m' + m.id, p.place, p.source, S.clanId);
      content = `<div class="clan-bubble clan-bubble-card">
          <div class="clan-card-kicker">${ic('pin')}${p.list ? 'Ort geteilt · ' + esc(LIST_LABEL[p.list] || '') : 'Ort geteilt'}</div>
          ${placeCardHtml(p.place, key, { companions: p.companions, who: m.username, when: m.created_at, mine })}
          ${m.body ? `<div class="clan-card-comment">${fmtBody(m.body)}</div>` : ''}
        </div>`;
    } else if (m.kind === 'image') {
      const grp = hasPhotos() ? imgGroupHtml(m.payload && m.payload.transfers, m.username, m.created_at, S.clanId, mine, 'is-chat') : '';
      content = `<div class="clan-bubble clan-bubble-img">
          ${grp || `<div class="clan-img-gone">${ic('image', 'clan-img-ic')}<span>${hasPhotos() ? 'Bild' : 'Bilder lassen sich auf diesem Gerät gerade nicht anzeigen.'}</span></div>`}
          ${m.body ? `<div class="clan-img-caption">${fmtBody(m.body)}</div>` : ''}
        </div>`;
    } else if (m.kind === 'poll') content = pollHtml(m);
    else content = `<div class="clan-bubble">${fmtBody(m.body)}</div>`;
    const canDel = !m.deleted && (mine || isMgr());
    return `${day}<div class="clan-msg ${mine ? 'is-mine' : ''} ${showAuthor ? 'has-author' : ''}" data-id="${Number(m.id)}">
        ${showAuthor ? `<div class="clan-author">${esc(m.username)}</div>` : ''}
        ${content}
        <div class="clan-msg-meta"><time datetime="${esc(m.created_at)}">${time}</time>
          ${canDel ? `<button class="clan-msg-del" data-act="del-msg" data-id="${Number(m.id)}" aria-label="Nachricht löschen" title="Löschen">${ic('trash')}</button>` : ''}
        </div>
      </div>`;
  }

  function pollHtml(m) {
    const p = m.payload || {};
    const type = p.type || 'add';               // 'add' | 'remove' | 'kick'
    const v = m.votes || { yes: 0, no: 0, mine: null, voters: [] };
    const yes = Number(v.yes) || 0, no = Number(v.no) || 0, total = yes + no;
    const status = p.status || 'open';
    const open = status === 'open';
    const key = type === 'kick' ? '' : reg('m' + m.id, p.place, type === 'add' ? p.source : null, S.clanId);
    const yesNames = (v.voters || []).filter(x => x.vote).map(x => esc(x.username)).join(', ');
    const noNames = (v.voters || []).filter(x => !x.vote).map(x => esc(x.username)).join(', ');
    // Wer entscheidet? Rauswurf: nur Anführer. Sonst: Anführer oder Vize.
    const canDecide = type === 'kick' ? isLeader() : isMgr();
    const isTarget = type === 'kick' && p.target && p.target === S.uid;
    const canVote = open && !isTarget;
    const whoDecides = type === 'kick' ? 'der Anführer entscheidet' : 'Anführer oder Vize entscheiden';
    let foot;
    if (open && canDecide) {
      foot = `<div class="clan-poll-decide">
          <span>Du entscheidest:</span>
          <button class="btn btn-primary btn-sm" data-act="decide" data-id="${Number(m.id)}" data-v="1" data-type="${esc(type)}">${ic('check')}Annehmen</button>
          <button class="btn btn-danger btn-sm" data-act="decide" data-id="${Number(m.id)}" data-v="0" data-type="${esc(type)}">Ablehnen</button>
        </div>`;
    } else if (open) {
      foot = `<div class="clan-poll-note">${isTarget ? 'Bei einer Abstimmung über dich darfst du nicht abstimmen. ' : ''}Die Stimmen sind ein Meinungsbild – ${whoDecides}.</div>`;
    } else {
      const okText = type === 'kick' ? ' · ' + esc(p.target_name || 'Die Person') + ' wurde entfernt'
        : type === 'remove' ? ' · aus der Liste entfernt' : ' · steht auf „Wollen wir hin“';
      foot = `<div class="clan-poll-result is-${status === 'accepted' ? 'yes' : 'no'}">
          ${ic(status === 'accepted' ? 'check' : 'x')}${status === 'accepted' ? 'Angenommen' : 'Abgelehnt'}${p.decided_by ? ' von ' + esc(p.decided_by) : ''}
          ${status === 'accepted' ? okText : ''}
        </div>`;
    }
    let main;
    if (type === 'kick') {
      main = `<div class="clan-poll-kick">
          <span class="clan-avatar" aria-hidden="true">${esc(String(p.target_name || '?').charAt(0).toUpperCase())}</span>
          <span><b>${esc(p.target_name || 'Unbekannt')}</b>${p.reason ? `<span class="clan-poll-reason">Grund: ${esc(p.reason)}</span>` : ''}</span>
        </div>`;
    } else {
      main = (type === 'remove' ? `<div class="clan-card-kicker">${ic('trash')}Ort entfernen? · ${esc(LIST_LABEL[p.list] || '')}</div>` : '')
        + placeCardHtml(p.place, key, { who: m.username, when: m.created_at, mine: m.user_id === S.uid });
    }
    const qIcon = type === 'kick' ? 'kick' : type === 'remove' ? 'trash' : 'poll';
    return `<div class="clan-bubble clan-poll is-${esc(status)} is-type-${esc(type)}">
        <div class="clan-poll-q">${ic(qIcon)}${esc(m.body || 'Sollen wir dort hin?')}</div>
        ${main}
        <div class="clan-votes">
          <button class="clan-vote is-yes ${v.mine === true ? 'is-on' : ''}" data-act="vote" data-id="${Number(m.id)}" data-v="1" ${canVote ? '' : 'disabled'} aria-pressed="${v.mine === true}">
            ${ic('thumbUp')}Ja <b>${yes}</b></button>
          <button class="clan-vote is-no ${v.mine === false ? 'is-on' : ''}" data-act="vote" data-id="${Number(m.id)}" data-v="0" ${canVote ? '' : 'disabled'} aria-pressed="${v.mine === false}">
            ${ic('thumbDn')}Nein <b>${no}</b></button>
        </div>
        <div class="clan-vote-bar" aria-hidden="true"><i style="width:${total ? Math.round(yes / total * 100) : 0}%"></i></div>
        ${total ? `<div class="clan-voters">${yesNames ? `<span><b>Ja:</b> ${yesNames}</span>` : ''}${noNames ? `<span><b>Nein:</b> ${noNames}</span>` : ''}</div>` : ''}
        ${foot}
      </div>`;
  }

  // Ort merken, damit Klicks ihn finden (keine Nutzerdaten in onclick-Attributen)
  function reg(key, place, source, clanId, extra) {
    if (!place) return '';
    S.reg[key] = Object.assign({ place, source: source || null, clanId }, extra || {});
    return key;
  }

  function placeCardHtml(place, key, opts) {
    if (!place) return '<div class="clan-place is-missing">Ort nicht verfügbar</div>';
    const diff = Number(place.difficulty) || 0;
    const meta = [esc(place.category || 'Sonstiges')];
    if (diff) meta.push('Schwierigkeit ' + diff + '/5');
    if (place.condition) meta.push(esc(place.condition));
    const comps = Array.isArray(opts.companions) && opts.companions.length ? opts.companions : null;
    // Fotos am Ort (Verweise auf 24-h-Übertragungen), unter der Karte – nicht im Knopf (Knöpfe nicht verschachteln)
    const strip = hasPhotos() ? imgGroupHtml(place.photoRefs, opts.who, opts.when, S.clanId, opts.mine, 'is-strip') : '';
    const btn = `<button class="clan-place" data-act="show-place" data-key="${esc(key)}" title="Auf der Karte zeigen">
        <span class="clan-place-emoji" aria-hidden="true">${catIcon(place.category)}</span>
        <span class="clan-place-info">
          <span class="clan-place-name">${esc(place.name)}</span>
          <span class="clan-place-meta">${meta.join(' · ')}</span>
          ${comps ? `<span class="clan-place-meta">${ic('users')} mit ${comps.map(esc).join(', ')}</span>` : ''}
          ${place.danger ? `<span class="clan-place-danger">⚠ ${esc(place.danger)}</span>` : ''}
          ${place.note ? `<span class="clan-place-note">${esc(place.note)}</span>` : ''}
        </span>
        <span class="clan-place-go" aria-hidden="true">${ic('map')}</span>
      </button>`;
    return strip ? `<div class="clan-place-wrap">${btn}${strip}</div>` : btn;
  }

  /* ═════════ BILDER ANZEIGEN (Chat, Ortskarten) ═════════ */
  const GONE_NOTE = (who, when) => `${who || 'Jemand'} hat am ${fmtDate(when) || '??.??.????'} ein Bild gepostet, das nicht mehr verfügbar ist.`;

  function imgInnerHtml(tid, d) {
    const st = S.img[tid] || { state: 'new' };
    switch (st.state) {
      case 'local':
        return `<button type="button" class="clan-img-thumb" data-act="img-view" data-transfer="${esc(tid)}" title="Bild ansehen" aria-label="Bild ansehen"><img src="${esc(st.url)}" alt="Bild von ${esc(d.who || 'Clan-Mitglied')}" loading="lazy" decoding="async" /></button>`;
      case 'avail':
        return `<div class="clan-img-card">${ic('image', 'clan-img-ic')}<span class="clan-img-size">${esc(fmtSize(d.size || st.size)) || 'Bild'}</span>
          <button type="button" class="btn btn-secondary btn-sm" data-act="img-save" data-transfer="${esc(tid)}" title="Bild auf dieses Gerät laden">${ic('download')}Speichern</button></div>`;
      case 'loading':
      case 'new':
        return `<div class="clan-img-card"><span class="clan-spinner" aria-hidden="true"></span><span class="clan-img-size">${st.state === 'loading' ? 'Wird geladen…' : ''}</span></div>`;
      case 'expired':
        return `<div class="clan-img-gone">${ic('image', 'clan-img-ic')}<span>${esc(GONE_NOTE(d.who, d.when))}</span></div>`;
      case 'waiting': {   // Übertragung abgelaufen, aber ein anderes eigenes Gerät hat das Bild gespeichert → angefordert
        const tip = (PY() && PY().tipText) || 'Tipp: Schau, dass dein anderes Gerät angemeldet ist – dann wird sofort übertragen.';
        return `<div class="clan-img-gone clan-img-wait" title="${esc(tip)}"><span class="clan-spinner" aria-hidden="true"></span><span>Wird von deinem anderen Gerät geholt …</span></div>`;
      }
      case 'error':
        return `<div class="clan-img-card"><span class="clan-img-size">${esc(st.msg || 'Das Bild ließ sich nicht laden.')}</span>
          <button type="button" class="btn btn-ghost btn-sm" data-act="img-retry" data-transfer="${esc(tid)}">${ic('refresh')}Nochmal</button></div>`;
      default: // nostore
        return `<div class="clan-img-gone">${ic('image', 'clan-img-ic')}<span>Bilder lassen sich auf diesem Gerät gerade nicht anzeigen.</span></div>`;
    }
  }

  function imgSlotHtml(t, who, when, clanId, mine) {
    const tid = String(t.transferId);
    const st = S.img[tid] ? S.img[tid].state : 'new';
    const d = { who, when, size: t.size };
    return `<div class="clan-img is-${st}" data-transfer="${esc(tid)}" data-photo="${esc(t.photoId)}" data-size="${Number(t.size) || 0}" data-who="${esc(who || '')}" data-when="${esc(when || '')}" data-clan="${esc(clanId || '')}" data-mine="${mine ? '1' : ''}">${imgInnerHtml(tid, d)}</div>`;
  }

  // Mehrere Bilder als Raster (cls: 'is-chat' oder 'is-strip' für Ortskarten)
  function imgGroupHtml(list, who, when, clanId, mine, cls) {
    list = cleanTransfers(list).slice(0, IMG_MAX_MSG);
    if (!list.length) return '';
    const allGone = list.every(t => S.img[String(t.transferId)] && S.img[String(t.transferId)].state === 'expired');
    return `<div class="clan-imgs ${cls} n-${Math.min(list.length, 4)}${allGone ? ' all-expired' : ''}">${list.map(t => imgSlotHtml(t, who, when, clanId, mine)).join('')}</div>`;
  }

  function setImg(tid, st) {
    S.img[tid] = Object.assign({ at: Date.now() }, st);
    paintImg(tid);
  }

  function paintImg(tid) {
    if (!overlay) return;
    overlay.querySelectorAll('.clan-img').forEach(el => {
      if (el.dataset.transfer !== tid) return;
      const st = S.img[tid] || { state: 'new' };
      el.className = 'clan-img is-' + st.state;
      el.innerHTML = imgInnerHtml(tid, { who: el.dataset.who, when: el.dataset.when, size: el.dataset.size });
      const grp = el.closest('.clan-imgs');
      if (grp) {
        const all = [...grp.querySelectorAll('.clan-img')];
        grp.classList.toggle('all-expired', all.length > 0 && all.every(x => x.classList.contains('is-expired')));
      }
    });
  }

  // Zustand der Bilder im Element bestimmen (lokal vorhanden? noch abrufbar? abgelaufen?)
  function resolveImages(root) {
    if (!root) return;
    root.querySelectorAll('.clan-img').forEach(el => {
      const tid = el.dataset.transfer;
      if (!tid) return;
      const st = S.img[tid];
      if (st && st.state !== 'new' && !(st.state === 'avail' && Date.now() - st.at > 60000)) return;
      if (S.imgBusy[tid]) return;
      if (!st) S.img[tid] = { state: 'new', at: Date.now() };
      S.imgBusy[tid] = resolveOne(tid, el.dataset).catch(e => { console.warn('Clan-Bild:', e); setImg(tid, { state: 'error' }); })
        .then(() => { delete S.imgBusy[tid]; });
    });
  }

  async function resolveOne(tid, d) {
    const P = PS(), Y = PY();
    if (!P || !Y) { setImg(tid, { state: 'nostore' }); return; }
    // 1) Schon auf diesem Gerät?
    const ids = [imgMap()[tid], d.photo].filter(Boolean);
    for (const id of ids) {
      let has = false;
      try { has = await P.has(id); } catch (e) { has = false; }
      if (!has) continue;
      let url = null;
      try { url = (typeof P.getThumbUrl === 'function' && await P.getThumbUrl(id)) || (typeof P.getUrl === 'function' && await P.getUrl(id)); } catch (e) { url = null; }
      if (url) { setImg(tid, { state: 'local', localId: id, url }); return; }
    }
    // 2) Noch im Zwischenspeicher (24 h)?
    const age = Date.now() - new Date(d.when).getTime();
    if (isFinite(age) && age > IMG_OLD_MS) { await expiredOrWaiting(tid, d); return; }
    let status = null;
    try { status = await limited(() => Y.status(tid)); }
    catch (e) { setImg(tid, { state: 'error', msg: 'Keine Verbindung.' }); return; }
    if (status === 'expired' || status === 'missing') { await expiredOrWaiting(tid, d); return; }
    setImg(tid, { state: 'avail', size: Number(d.size) || 0 });
    // 3) Automatisch speichern (nur fremde Bilder)
    if (S.autosave && !d.mine) await fetchImg(tid, d, true);
  }

  // Abgelaufen: hat ein anderes eigenes Gerät das Bild gespeichert? Dann anfordern (PhotoSync.locate) und
  // „Wird von deinem anderen Gerät geholt …“ zeigen, sonst den Platzhaltertext. Kommt es an, prüft
  // lp:photos-changed die Bilder neu.
  async function expiredOrWaiting(tid, d) {
    const Y = PY();
    if (Y && typeof Y.locate === 'function' && d.photo) {
      try {
        const r = await limited(() => Y.locate([d.photo]));
        if (r && r[String(d.photo).toLowerCase()] === 'waiting') { setImg(tid, { state: 'waiting' }); return; }
      } catch (e) { /* egal → abgelaufen */ }
    }
    setImg(tid, { state: 'expired' });
  }

  async function fetchImg(tid, d, silent) {
    const P = PS(), Y = PY();
    if (!P || !Y || (S.img[tid] && S.img[tid].state === 'loading')) return;
    setImg(tid, { state: 'loading' });
    try {
      const id = await Y.fetch(tid, { owner: 'clan', ref: d.clan || S.clanId || null });
      if (!id) { setImg(tid, { state: 'expired' }); return; }
      imgMapSet(tid, id);
      const url = (typeof P.getThumbUrl === 'function' && await P.getThumbUrl(id)) || (typeof P.getUrl === 'function' && await P.getUrl(id));
      if (!url) throw new Error('Das Bild ließ sich nicht anzeigen.');
      setImg(tid, { state: 'local', localId: id, url });
      if (!silent) toast('Bild gespeichert ✓');
    } catch (e) {
      setImg(tid, { state: 'avail', size: Number(d.size) || 0 });
      if (!silent) toast(errText(e), 'error'); else console.warn('Clan-Bild automatisch speichern:', e);
    }
  }

  // Neue Bild-Nachricht per Echtzeit: bei „automatisch speichern“ gleich holen (auch bei geschlossenem Fenster)
  function autoSaveRow(row) {
    if (!S.autosave || !hasPhotos() || !row || row.user_id === S.uid) return;
    cleanTransfers(row.payload && row.payload.transfers).slice(0, IMG_MAX_MSG).forEach(t => {
      const tid = String(t.transferId);
      if (S.img[tid] || S.imgBusy[tid]) return;
      S.img[tid] = { state: 'new', at: Date.now() };
      S.imgBusy[tid] = resolveOne(tid, { photo: t.photoId, size: t.size, when: row.created_at, clan: row.clan_id, mine: '' })
        .catch(() => {}).then(() => { delete S.imgBusy[tid]; });
    });
  }

  // Foto-Ansicht (groß) im Clan-Fenster
  async function openViewer(tid) {
    const st = S.img[tid];
    const P = PS();
    if (!st || st.state !== 'local' || !P) return;
    let url = st.url;
    try { if (typeof P.getUrl === 'function') url = (await P.getUrl(st.localId)) || url; } catch (e) { /* Vorschau reicht */ }
    closeViewer();
    const v = document.createElement('div');
    v.className = 'clan-viewer';
    v.setAttribute('role', 'dialog');
    v.setAttribute('aria-modal', 'true');
    v.setAttribute('aria-label', 'Bild');
    v.dataset.act = 'viewer-close';
    v.innerHTML = `
      <img src="${esc(url)}" alt="Bild" data-act="noop" />
      <div class="clan-viewer-bar">
        <button class="btn btn-secondary btn-sm" data-act="viewer-save" data-id="${esc(st.localId)}">${ic('download')}In Fotos sichern</button>
        <button class="btn btn-ghost btn-sm" data-act="viewer-close">${ic('x')}Schließen</button>
      </div>`;
    panel.appendChild(v);
    S.viewer = v;
    const b = v.querySelector('button'); if (b) b.focus();
  }
  function closeViewer() {
    if (S.viewer) { S.viewer.remove(); S.viewer = null; }
  }

  /* ═════════ BILDER SENDEN (Chat) ═════════ */
  async function onPhotoFiles(input) {
    const files = [...(input.files || [])];
    input.value = '';
    if (!files.length) return;
    const P = PS();
    if (!hasPhotos()) { toast('Fotos sind gerade nicht verfügbar.', 'error'); return; }
    const have = S.photoDraft ? S.photoDraft.files : [];
    const ok = []; let firstErr = '';
    for (const f of files) {
      let v = null;
      try { v = await P.validate(f); } catch (e) { v = { ok: false, error: errText(e) }; }
      if (v && v.ok) ok.push(f); else if (!firstErr) firstErr = (v && v.error) || 'Dieses Bild kann nicht verwendet werden.';
    }
    if (firstErr) toast(firstErr, 'error');
    if (!ok.length) return;
    let all = have.concat(ok);
    if (all.length > IMG_MAX_MSG) { toast(`Höchstens ${IMG_MAX_MSG} Bilder pro Nachricht.`, 'error'); all = all.slice(0, IMG_MAX_MSG); }
    openPhotoSheet(all);
  }

  function revokeDraft() {
    if (S.photoDraft && S.photoDraft.urls) S.photoDraft.urls.forEach(u => { if (u) URL.revokeObjectURL(u); });
    S.photoDraft = null;
  }

  function openPhotoSheet(files) {
    if (!S.clan) return;
    const caption = (elSheet.querySelector('#clanPhotoCaption') || {}).value || '';
    closeSheet();
    const urls = files.map(f => (/^image\/(jpeg|png|webp)$/i.test(f.type) ? URL.createObjectURL(f) : null));
    S.photoDraft = { files, urls };
    S.sheetState = { mode: 'photos' };
    elSheet.innerHTML = `
      <div class="clan-sheet" role="dialog" aria-modal="true" aria-labelledby="clanSheetTitle">
        <div class="clan-sheet-head">
          <h3 class="clan-sheet-title" id="clanSheetTitle">Bilder im Chat senden</h3>
          <button class="clan-icon-btn" data-act="sheet-close" aria-label="Schließen">${ic('x')}</button>
        </div>
        <div class="clan-sheet-body">
          <div class="clan-draft">${files.map((f, i) => `
            <div class="clan-draft-item" title="${esc(f.name)}">
              ${urls[i] ? `<img src="${esc(urls[i])}" alt="" />` : `<span class="clan-draft-name">${ic('image')}<span>${esc(f.name)}</span></span>`}
              <button type="button" class="clan-draft-del" data-act="draft-del" data-i="${i}" aria-label="Bild entfernen">${ic('x')}</button>
            </div>`).join('')}
            ${files.length < IMG_MAX_MSG ? `<button type="button" class="clan-draft-add" data-act="pick-photo" aria-label="Weitere Bilder hinzufügen">${ic('plus')}</button>` : ''}
          </div>
          <label class="clan-label" for="clanPhotoCaption">Text zu den Bildern <span class="clan-opt">(optional)</span></label>
          <input class="clan-input" id="clanPhotoCaption" maxlength="500" placeholder="z.B. Eingang von hinten" autocomplete="off" data-autofocus />
          <p class="clan-note">Die Bilder bleiben in voller Qualität bei dir. Die anderen im Clan können sie <b>24 Stunden</b> lang abrufen – danach sind sie vom Server gelöscht.</p>
        </div>
        <div class="clan-sheet-foot">
          <button class="btn btn-ghost" data-act="sheet-close">Abbrechen</button>
          <button class="btn btn-primary" data-act="photos-submit" id="clanPhotoSubmit">${ic('send')}${files.length === 1 ? 'Bild senden' : files.length + ' Bilder senden'}</button>
        </div>
      </div>`;
    elSheet.hidden = false;
    const c = elSheet.querySelector('#clanPhotoCaption'); if (c) { c.value = caption; c.focus(); }
  }

  async function submitPhotos(btn) {
    const dr = S.photoDraft;
    const clanId = S.clanId;
    const P = PS(), Y = PY();
    if (!dr || !dr.files.length || !clanId || !P || !Y) return;
    const caption = ((elSheet.querySelector('#clanPhotoCaption') || {}).value || '').trim();
    const files = dr.files.slice();
    const label = t => { if (btn && btn.isConnected) btn.innerHTML = ic('send') + esc(t); };
    const ids = [];
    await busy(btn, async () => {
      try {
        for (let i = 0; i < files.length; i++) {
          label(files.length > 1 ? `Bild ${i + 1} von ${files.length} wird vorbereitet…` : 'Wird vorbereitet…');
          const meta = await P.importFile(files[i], { owner: 'clan', ref: clanId });
          ids.push(meta.id);
        }
        label('Wird hochgeladen…');
        const refs = cleanTransfers(await Y.sendToClan(clanId, ids, {}));
        if (!refs.length) throw new Error('Das Hochladen hat nicht geklappt.');
        const msgId = await rpc('clan_send_image', { p_clan: clanId, p_transfers: refs.map(r => r.transferId), p_body: caption || null });
        closeSheet();
        if (S.tab !== 'chat') setTab('chat');
        if (msgId) await fetchOne(msgId);
        elBody.scrollTop = elBody.scrollHeight;
        markRead();
      } catch (e) {
        // Aufräumen: lokale Kopien der nicht gesendeten Bilder wieder entfernen
        ids.forEach(id => { try { Promise.resolve(P.remove(id)).catch(() => {}); } catch (e2) { /* egal */ } });
        throw e;
      } finally {
        label(files.length === 1 ? 'Bild senden' : files.length + ' Bilder senden');
      }
    });
  }

  // Fotos eines eigenen Ortes für den Clan hochladen → Verweise für place.photoRefs
  async function uploadPlacePhotos(clanId, photoIds) {
    const P = PS(), Y = PY();
    if (!P || !Y) return [];
    const local = [];
    for (const id of (photoIds || []).slice(0, IMG_MAX_MSG)) {
      try { if (await P.has(id)) local.push(id); } catch (e) { /* überspringen */ }
    }
    if (!local.length) return [];
    const refs = cleanTransfers(await Y.sendToClan(clanId, local, {}));
    return refs.map(r => ({ transferId: r.transferId, photoId: r.photoId, mime: r.mime || '', size: Number(r.size) || 0 }));
  }
  async function localPhotoCount(photoIds) {
    const P = PS();
    if (!P || !hasPhotos()) return 0;
    let n = 0;
    for (const id of (photoIds || []).slice(0, IMG_MAX_MSG)) { try { if (await P.has(id)) n++; } catch (e) { /* egal */ } }
    return n;
  }

  async function sendMessage(btn) {
    const ta = panel.querySelector('#clanInput');
    if (!ta) return;
    const text = ta.value.trim();
    if (!text) { ta.focus(); return; }
    await busy(btn, async () => {
      const id = await rpc('send_clan_message', { p_clan: S.clanId, p_body: text });
      ta.value = '';
      autoGrow(ta);
      await fetchOne(id);
      elBody.scrollTop = elBody.scrollHeight;
      markRead();
    });
    ta.focus();
  }

  function autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight + 2, 140) + 'px';
    ta.style.overflowY = ta.scrollHeight > 140 ? 'auto' : 'hidden';
  }

  function markRead() {
    const id = S.clanId;
    if (!id) return;
    const c = S.clans.find(x => x.id === id);
    if (c) c.unread = 0;
    updateBadge();
    soon('read', () => { rpc('mark_clan_read', { p_clan: id }).catch(() => {}); }, 600);
  }

  /* ═════════ GEMEINSAME ORTE ═════════ */
  // Eigener Ort an derselben Stelle? → { place, visited, wish } oder null
  function ownNear(place) {
    if (!place) return null;
    const lat = Number(place.lat), lng = Number(place.lng);
    if (!isFinite(lat) || !isFinite(lng)) return null;
    let p = null;
    if (typeof window.findOwnPlaceNear === 'function') {
      try { p = window.findOwnPlaceNear(lat, lng, 60); } catch (e) { p = null; }
    } else if (typeof L !== 'undefined') {
      // Rückfall: selbst suchen (Luftlinie)
      let best = Infinity;
      ownPlaces().forEach(o => {
        if (!isFinite(o.lat) || !isFinite(o.lng)) return;
        const d = L.latLng(lat, lng).distanceTo([o.lat, o.lng]);
        if (d <= 60 && d < best) { best = d; p = o; }
      });
    }
    return p ? { place: p, visited: ownVisited(p), wish: ownWish(p) } : null;
  }
  function ownNearText(o) {
    if (!o) return '';
    return o.visited && o.wish ? 'Du warst schon dort und willst nochmal hin'
      : o.visited ? 'Du warst schon dort' : 'Steht auf deiner Merkliste';
  }

  function filterState(list) {
    if (!S.placeFilter[list]) S.placeFilter[list] = { q: '', cats: [], by: [], marks: [], open: false };
    return S.placeFilter[list];
  }
  function filterCount(f) { return f.cats.length + f.by.length + f.marks.length; }

  // Auswahl „Meine Markierung“ (privat). attrs: zusätzliche data-Attribute für die Knöpfe.
  function markHtml(current, attrs, act) {
    return `<div class="clan-mark" role="group" aria-label="Meine Markierung – nur für dich sichtbar">
        <span class="clan-mark-lbl" title="Nur du siehst deine Markierung">${ic('lock')}Für mich:</span>
        ${MARK_KEYS.map(k => `<button type="button" class="clan-mark-btn is-${k} ${current === k ? 'active' : ''}" ${act}="${k}" ${attrs}
            aria-pressed="${current === k}" title="${esc(MARKS[k].title)}${current === k ? ' (nochmal klicken: entfernen)' : ''}">
            <span aria-hidden="true">${MARKS[k].emo}</span>${esc(MARKS[k].label)}</button>`).join('')}
      </div>`;
  }

  // Markierung speichern (eine oder mehrere Zeilen desselben Ortes) und lokal übernehmen
  async function setMarks(ids, mark, clanId) {
    await Promise.all(ids.map(id => rpc('set_clan_place_mark', { p_clan_place: id, p_mark: mark })));
    if (S.clan && S.clan.id === clanId) (S.clan.places || []).forEach(cp => { if (ids.includes(cp.id)) cp.my_mark = mark; });
  }

  function renderPlaces(list) {
    const items = (S.clan.places || []).filter(p => p.list === list);
    const f = filterState(list);
    const intro = list === 'visited'
      ? 'Orte, die ihr zusammen besucht habt. Jeder im Clan kann einen besuchten Ort teilen. Entfernen dürfen nur Anführer und Vize – alle anderen können eine Umfrage starten.'
      : 'Orte, die ihr zusammen besuchen wollt. Vorschläge laufen über eine Umfrage im Chat – der Anführer (oder Vize) entscheidet.';
    const action = list === 'visited'
      ? `<button class="btn btn-secondary btn-sm" data-act="sheet-share" data-list="visited">${ic('plus')}Besuchten Ort teilen</button>`
      : `<button class="btn btn-secondary btn-sm" data-act="sheet-poll">${ic('poll')}Ort vorschlagen</button>`
        + (isMgr() ? `<button class="btn btn-ghost btn-sm" data-act="sheet-share" data-list="wishlist">${ic('plus')}Direkt hinzufügen</button>` : '');
    // Auswahl für den Filter: nur Kategorien/Personen, die in der Liste vorkommen
    const cats = [...new Set(items.map(cp => (cp.place && cp.place.category) || 'Sonstiges'))];
    const order = Object.keys(catMap());
    cats.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    const people = [...new Set(items.map(cp => cp.added_by || 'Unbekannt'))].sort((a, b) => a.localeCompare(b, 'de'));
    const n = filterCount(f);
    const chip = (kind, val, label, on) =>
      `<button class="clan-seg-btn ${on ? 'active' : ''}" data-act="cpf-toggle" data-kind="${kind}" data-val="${esc(val)}" aria-pressed="${on}">${label}</button>`;
    const panel = f.open ? `
      <div class="clan-fpanel" role="group" aria-label="Filter für diese Liste">
        <span class="clan-label">Kategorie</span>
        <div class="clan-seg">${cats.map(c => chip('cat', c, catIcon(c) + ' ' + esc(c), f.cats.includes(c))).join('') || '<span class="clan-muted">–</span>'}</div>
        <span class="clan-label">Von wem</span>
        <div class="clan-seg">${people.map(p => chip('by', p, ic('user') + esc(p), f.by.includes(p))).join('') || '<span class="clan-muted">–</span>'}</div>
        <span class="clan-label">Meine Markierung <span class="clan-opt">(nur für dich)</span></span>
        <div class="clan-seg">${MARK_KEYS.map(k => chip('mark', k, MARKS[k].emo + ' ' + esc(MARKS[k].label), f.marks.includes(k))).join('')}${chip('mark', 'none', 'Ohne Markierung', f.marks.includes('none'))}</div>
        ${n ? `<button class="clan-link-btn clan-fpanel-reset" data-act="cpf-reset">Filter zurücksetzen</button>` : ''}
      </div>` : '';
    elBody.innerHTML = `
      <div class="clan-places">
        <p class="clan-intro">${intro}</p>
        <div class="clan-row-tools">${action}<span class="clan-spacer"></span>${mapToggleHtml()}</div>
        ${items.length ? `
        <div class="clan-filter-row">
          <div class="clan-search">
            ${ic('search')}
            <input class="clan-input" id="clanCpSearch" data-list="${esc(list)}" placeholder="In dieser Liste suchen…" aria-label="In dieser Liste suchen" autocomplete="off" />
          </div>
          <button class="btn btn-ghost btn-sm clan-filter-btn ${f.open || n ? 'is-on' : ''}" data-act="cpf-open" aria-expanded="${f.open}">
            ${ic('filter')}Filter${n ? `<span class="clan-count-pill">${n}</span>` : ''}</button>
        </div>
        ${panel}
        <div id="clanCpList"></div>` : `
          <div class="clan-empty">
            <div class="clan-empty-ic">${ic(list === 'visited' ? 'check' : 'bookmark')}</div>
            <div class="clan-empty-title">${list === 'visited' ? 'Noch keine gemeinsamen Orte' : 'Noch nichts geplant'}</div>
            <p>${list === 'visited' ? 'Teile einen Ort, den ihr zusammen besucht habt.' : 'Schlag einen Ort vor – im Chat wird abgestimmt.'}</p>
          </div>`}
      </div>`;
    const inp = elBody.querySelector('#clanCpSearch');
    if (inp) inp.value = f.q;
    renderCpList(list);
  }

  function renderCpList(list) {
    const box = elBody.querySelector('#clanCpList');
    if (!box || !S.clan) return;
    const f = filterState(list);
    const q = f.q.trim().toLowerCase();
    const all = (S.clan.places || []).filter(p => p.list === list);
    const items = all.filter(cp => {
      const pl = cp.place || {};
      const cat = pl.category || 'Sonstiges';
      if (f.cats.length && !f.cats.includes(cat)) return false;
      if (f.by.length && !f.by.includes(cp.added_by || 'Unbekannt')) return false;
      if (f.marks.length && !f.marks.includes(cp.my_mark || 'none')) return false;
      if (q && !(String(pl.name || '').toLowerCase().includes(q) || cat.toLowerCase().includes(q)
        || String(cp.added_by || '').toLowerCase().includes(q))) return false;
      return true;
    });
    const own = new Set(ownPlaces().map(p => p.id));
    const mgr = isMgr();
    const cards = items.map(cp => {
      const key = reg('cp' + cp.id, cp.place, cp.source_place_id, S.clanId, { cpId: cp.id });
      const isOwn = cp.source_place_id && own.has(cp.source_place_id);
      const near = isOwn ? null : ownNear(cp.place);
      return `<div class="clan-cp">
          ${placeCardHtml(cp.place, key, { companions: cp.companions, who: cp.added_by, when: cp.created_at, mine: !!cp.source_place_id && own.has(cp.source_place_id) })}
          <div class="clan-cp-foot">
            <span class="clan-cp-by">von ${esc(cp.added_by)} · ${esc(fmtDate(cp.created_at))}${isOwn ? ' · <span class="clan-chip-mini">dein Ort</span>' : ''}${near ? ` · <span class="clan-chip-mini">${esc(ownNearText(near))}</span>` : ''}</span>
            <span class="clan-cp-actions">
              ${!isOwn && !near ? `<button class="btn btn-ghost btn-sm" data-act="cp-adopt" data-key="${esc(key)}" title="In meine eigenen Orte übernehmen">${ic('download')}Übernehmen</button>` : ''}
              ${mgr && list === 'wishlist' ? `<button class="btn btn-ghost btn-sm" data-act="cp-move" data-id="${esc(cp.id)}" data-list="visited" title="Als gemeinsam besucht markieren">${ic('check')}Waren wir da</button>` : ''}
              ${mgr && list === 'visited' ? `<button class="btn btn-ghost btn-sm" data-act="cp-move" data-id="${esc(cp.id)}" data-list="wishlist" title="Zurück auf „Wollen wir hin“">${ic('bookmark')}Nochmal hin</button>` : ''}
              ${mgr ? `<button class="btn btn-ghost btn-sm clan-danger-txt" data-act="cp-remove" data-id="${esc(cp.id)}" aria-label="Aus der Liste entfernen" title="Aus der Liste entfernen">${ic('trash')}</button>`
                : `<button class="btn btn-ghost btn-sm" data-act="cp-remove-poll" data-id="${esc(cp.id)}" title="Umfrage „Ort entfernen?“ starten – Anführer oder Vize entscheidet">${ic('trash')}Entfernen vorschlagen</button>`}
            </span>
          </div>
          ${markHtml(cp.my_mark || null, `data-act="cp-mark" data-id="${esc(cp.id)}"`, 'data-mark')}
        </div>`;
    }).join('');
    box.innerHTML = items.length ? `<div class="clan-cp-list">${cards}</div>`
      : `<div class="clan-empty clan-empty-small">Keine Treffer.${(f.q || filterCount(f)) ? ` <button class="clan-link-btn" data-act="cpf-reset">Suche und Filter zurücksetzen</button>` : ''}</div>`;
    resolveImages(box);
  }

  // Ort auf der Karte zeigen: eigener Ort → Detailansicht, sonst hinfliegen + Markierung
  function showPlace(key) {
    const r = S.reg[key];
    if (!r || !r.place) return;
    const own = r.source && ownPlaces().find(p => p.id === r.source);
    closePanel();
    if (own && typeof openDetail === 'function') { openDetail(own.id); return; }
    if (!hasMap()) return;
    const lat = Number(r.place.lat), lng = Number(r.place.lng);
    if (!isFinite(lat) || !isFinite(lng)) return;
    const clan = S.clans.find(c => c.id === r.clanId);
    if (S.tempMarker) { map.removeLayer(S.tempMarker); S.tempMarker = null; }
    S.tempMarker = L.marker([lat, lng], { icon: clanIcon(r.place, clan && clan.color, 'is-temp'), zIndexOffset: 1000 })
      .bindPopup(popupHtml(r.place, clan, null, null), { className: 'clan-popup' })
      .addTo(map);
    S.tempMarker.on('popupclose', () => { if (S.tempMarker) { map.removeLayer(S.tempMarker); S.tempMarker = null; } });
    map.flyTo([lat, lng], Math.max(map.getZoom(), 15), { duration: 0.8 });
    setTimeout(() => { if (S.tempMarker) S.tempMarker.openPopup(); }, 850);
  }

  // Clan-Ort in die eigenen Orte übernehmen (als Merkliste). Fotos (24 h abrufbar oder schon auf diesem Gerät)
  // kommen als eigene Fotos mit neuen IDs mit.
  async function adoptPlace(key, btn) {
    const r = S.reg[key];
    if (!r || !r.place || typeof savePlaceToFirebase !== 'function' || typeof places === 'undefined') return;
    const p = r.place;
    const refs = hasPhotos() ? cleanTransfers(p.photoRefs).slice(0, 30) : [];
    if (!confirm(`„${p.name}“ in deine eigenen Orte übernehmen (als Merkliste)?${refs.length ? '\nVerfügbare Fotos werden auf dieses Gerät geladen.' : ''}`)) return;
    await busy(btn, async () => {
      // Fotos zuerst holen (neue IDs, Besitzer „eigen“)
      const photoIds = [];
      let missing = 0;
      const placeId = typeof newPlaceId === 'function' ? newPlaceId() : 'p_' + crypto.randomUUID();
      for (const ref of refs) {
        const tid = String(ref.transferId);
        try {
          const mapped = imgMap()[tid];
          const known = [mapped, ref.photoId].find(Boolean);
          let newId = null;
          // Schon lokal (z. B. automatisch gespeichert)? → Kopie unter neuer ID
          for (const id of [mapped, ref.photoId].filter(Boolean)) {
            if (await PS().has(id)) { newId = await copyLocalPhoto(id, placeId); if (newId) break; }
          }
          if (!newId && known) {
            const st = await PY().status(tid);
            if (st === 'ok') newId = await PY().fetch(tid, { owner: 'own', ref: placeId, newId: true });
          }
          if (newId) photoIds.push(newId); else missing++;
        } catch (e) { console.warn('Foto übernehmen:', e); missing++; }
      }
      const place = {
        id: placeId, name: String(p.name || 'Ort'), category: p.category || 'Sonstiges', status: 'wishlist',
        lat: Number(p.lat), lng: Number(p.lng), note: p.note || '', fav: false,
        difficulty: Number(p.difficulty) || 1, danger: p.danger || '', date: '', condition: p.condition || 'Unbekannt',
      };
      if (photoIds.length) place.photoIds = photoIds;
      places.push(place);
      if (typeof addMarker === 'function') addMarker(place);
      await savePlaceToFirebase(place);
      if (typeof renderSidebar === 'function') renderSidebar();
      if (photoIds.length && PY() && typeof PY().afterPhotosAdded === 'function') { try { PY().afterPhotosAdded(photoIds); } catch (e) { /* egal */ } }
      toast('In deine Orte übernommen ✓' + (photoIds.length ? ` (${photoIds.length} Foto${photoIds.length === 1 ? '' : 's'})` : '')
        + (missing ? ` – ${missing} Foto${missing === 1 ? ' war' : 's waren'} nicht mehr abrufbar.` : ''));
    });
  }
  // Foto unter neuer ID als eigenes Foto kopieren (Original, ohne Neuberechnung)
  async function copyLocalPhoto(id, ref) {
    const P = PS();
    const blob = await P.getBlob(id);
    if (!blob) return null;
    const nid = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : null;
    if (!nid) return null;
    await P.putBlob(nid, blob, { mime: blob.type, owner: 'own', ref, createdAt: Date.now() });
    return nid;
  }

  /* ═════════ MITGLIEDER ═════════ */
  function renderMembers() {
    const c = S.clan;
    const me = c.my_role;
    const members = c.members.map(m => {
      const self = m.user_id === S.uid;
      let actions = '';
      const u = esc(m.user_id);
      const roleBtn = (role, label, icon) => `<button class="btn btn-ghost btn-sm" data-act="role" data-user="${u}" data-role="${role}">${icon ? ic(icon) : ''}${label}</button>`;
      if (!self && m.role !== 'leader') {
        // Veteran: Anführer und Vize dürfen ernennen/zurückstufen (Vize nur bei Mitgliedern/Veteranen)
        if ((me === 'leader' || me === 'vice') && m.role === 'member') actions += roleBtn('veteran', 'Zum Veteran', 'medal');
        if ((me === 'leader' || me === 'vice') && m.role === 'veteran') actions += roleBtn('member', 'Veteran entziehen');
        if (me === 'leader') {
          actions += m.role === 'vice' ? roleBtn('member', 'Vize entziehen') : roleBtn('vice', 'Zum Vize', 'shield');
          actions += roleBtn('leader', 'Führung übergeben', 'crown');
        }
        // Rauswurf-Abstimmung: Anführer gegen alle, Vize nicht gegen Vize
        if (me === 'leader' || (me === 'vice' && m.role !== 'vice')) {
          actions += `<button class="btn btn-ghost btn-sm" data-act="kick-poll" data-user="${u}" title="Abstimmung starten – der Anführer entscheidet">${ic('kick')}Rauswurf-Abstimmung</button>`;
        }
      }
      if (!self && m.role !== 'leader' && (me === 'leader' || (me === 'vice' && (m.role === 'member' || m.role === 'veteran')))) {
        actions += `<button class="btn btn-ghost btn-sm clan-danger-txt" data-act="remove-member" data-user="${u}">Entfernen</button>`;
      }
      return `<div class="clan-member">
          <span class="clan-avatar" style="--clan:${safeColor(c.color)}" aria-hidden="true">${esc((m.username || '?').charAt(0).toUpperCase())}</span>
          <div class="clan-member-main">
            <div class="clan-member-name">${esc(m.username)}${self ? ' <span class="clan-you">(du)</span>' : ''}</div>
            <span class="clan-role clan-role-${esc(m.role)}">${ic(ROLE_ICON[m.role] || 'user')}${esc(ROLE_LABEL[m.role] || m.role)}</span>
          </div>
          ${actions ? `<div class="clan-member-actions">${actions}</div>` : ''}
        </div>`;
    }).join('');

    const mayInvite = canInvite() && !!c.invite_code;
    const link = mayInvite ? inviteLink(c.invite_code) : '';
    const invites = (c.invites || []).map(i => `
      <div class="clan-pending">
        <span>${ic('mail')}<b>${esc(i.username)}</b> <span class="clan-muted">· eingeladen von ${esc(i.invited_by)}</span></span>
        ${isMgr() || i.invited_by_id === S.uid ? `<button class="btn btn-ghost btn-sm" data-act="cancel-invite" data-id="${esc(i.id)}">Zurückziehen</button>` : ''}
      </div>`).join('');

    elBody.innerHTML = `
      <div class="clan-members">
        ${c.description ? `<p class="clan-intro">${esc(c.description)}</p>` : ''}
        <section class="clan-section">
          <h3 class="clan-h3">${ic('users')}Mitglieder <span class="clan-muted">${c.members.length}</span></h3>
          <div class="clan-member-list">${members}</div>
        </section>
        ${mayInvite ? `
        <section class="clan-section">
          <h3 class="clan-h3">${ic('plus')}Einladen</h3>
          <label class="clan-label" for="clanInviteName">Per Benutzername</label>
          <div class="clan-inline clan-suggest-wrap">
            <input class="clan-input" id="clanInviteName" maxlength="40" placeholder="Benutzername eingeben…" autocomplete="off" spellcheck="false" />
            <button class="btn btn-primary" data-act="invite-user">Einladen</button>
            <div class="clan-suggest" id="clanSuggest" hidden></div>
          </div>
          <label class="clan-label" for="clanInviteLink">Per Einladungslink</label>
          <div class="clan-inline">
            <input class="clan-input clan-mono" id="clanInviteLink" value="${esc(link)}" readonly />
            <button class="btn btn-secondary btn-icon" data-act="copy-link" aria-label="Link kopieren" title="Link kopieren">${ic('copy')}</button>
            ${navigator.share ? `<button class="btn btn-secondary btn-icon" data-act="share-link" aria-label="Link teilen" title="Teilen">${ic('share')}</button>` : ''}
          </div>
          <p class="clan-note">Jeder Link gilt nur für <b>eine</b> Person: Sobald jemand damit beitritt, wird automatisch ein neuer erzeugt (steht dann hier). ${isMgr() ? `<button class="clan-link-btn" data-act="new-link">${ic('refresh')}Neuen Link erzeugen</button> – der alte funktioniert dann nicht mehr.` : ''}</p>
          ${invites ? `<label class="clan-label">Offene Einladungen</label><div class="clan-pending-list">${invites}</div>` : ''}
        </section>` : ''}
        ${me === 'leader' ? `
        <section class="clan-section">
          <h3 class="clan-h3">${ic('gear')}Einstellungen</h3>
          <div class="clan-form">
            <label class="clan-label" for="clanEditName">Name</label>
            <input class="clan-input" id="clanEditName" maxlength="40" value="${esc(c.name)}" />
            <label class="clan-label" for="clanEditDesc">Beschreibung</label>
            <textarea class="clan-input clan-textarea" id="clanEditDesc" maxlength="300" rows="2">${esc(c.description)}</textarea>
            <span class="clan-label">Farbe</span>
            ${swatchesHtml('clanEditColor', c.color)}
            <label class="clan-check"><input type="checkbox" id="clanEditInvite" ${c.members_can_invite ? 'checked' : ''} /> Mitglieder dürfen auch einladen</label>
            <p class="clan-note">Vize-Anführer und Veteranen dürfen immer einladen.</p>
            <button class="btn btn-secondary" data-act="save-settings">${ic('check')}Speichern</button>
          </div>
        </section>` : ''}
        <section class="clan-section clan-danger-zone">
          <button class="btn btn-danger btn-sm" data-act="leave">${ic('leave')}Clan verlassen</button>
          ${me === 'leader' ? `<button class="btn btn-danger btn-sm" data-act="dissolve">${ic('trash')}Clan auflösen</button>` : ''}
          ${me === 'leader' && c.members.length > 1 ? '<p class="clan-note">Als Anführer musst du vor dem Verlassen die Führung übergeben.</p>' : ''}
        </section>
      </div>`;
  }

  // Einladungslink immer auf die Basis-Adresse (nicht …/karte oder …/lobby). LP_BASE kommt aus js/auth.js.
  function basePath() {
    if (typeof LP_BASE === 'string' && LP_BASE) return LP_BASE;
    let p = location.pathname.replace(/index\.html$/i, '').replace(/(?:^|\/)(?:lobby|karte)\/?$/i, '/');
    if (!p.endsWith('/')) p = p.replace(/[^/]*$/, '');
    return p || '/';
  }
  function inviteLink(code) { return location.origin + basePath() + '?join=' + encodeURIComponent(code); }

  async function copyText(text, inputEl) {
    try { await navigator.clipboard.writeText(text); toast('Link kopiert ✓'); }
    catch (e) {
      if (inputEl) { inputEl.focus(); inputEl.select(); try { document.execCommand('copy'); toast('Link kopiert ✓'); return; } catch (e2) { /* egal */ } }
      toast('Kopieren ging nicht – bitte Link markieren und kopieren.', 'error');
    }
  }

  let suggestToken = 0;
  async function updateSuggest(input) {
    const box = panel.querySelector('#clanSuggest');
    if (!box) return;
    const q = input.value.trim();
    const my = ++suggestToken;
    if (q.length < 2) { box.hidden = true; return; }
    let names = [];
    try { names = await rpc('suggest_usernames', { p_query: q, p_clan: S.clanId }) || []; } catch (e) { names = []; }
    if (my !== suggestToken) return;
    if (!names.length) { box.hidden = true; return; }
    box.innerHTML = names.map(n => `<button class="clan-suggest-item" data-act="pick-user" data-name="${esc(n)}">${ic('user')}${esc(n)}</button>`).join('');
    box.hidden = false;
  }

  /* ═════════ SHEET: Ort teilen / Umfrage ═════════ */
  function openSheet(mode, list) {
    if (!S.clan) return;
    closeSheet();
    const mgr = isMgr();
    S.sheetState = { mode, list: list || (mode === 'share' ? 'chat' : null), pick: null, note: false, filter: '' };
    const listOpts = mode === 'share' ? `
      <span class="clan-label">Wohin?</span>
      <div class="clan-seg" role="radiogroup" aria-label="Liste">
        <button class="clan-seg-btn" data-act="sheet-list" data-list="chat" role="radio">Nur im Chat</button>
        <button class="clan-seg-btn" data-act="sheet-list" data-list="visited" role="radio">${ic('check')}Gemeinsam besucht</button>
        <button class="clan-seg-btn" data-act="sheet-list" data-list="wishlist" role="radio">${ic('bookmark')}Wollen wir hin</button>
      </div>
      <p class="clan-note" id="clanSheetListHint"></p>` : `
      <label class="clan-label" for="clanPollQ">Frage <span class="clan-opt">(optional)</span></label>
      <input class="clan-input" id="clanPollQ" maxlength="200" placeholder="Sollen wir dort hin?" />`;
    const searchBox = (mode === 'poll' && typeof createPlaceSearch === 'function') ? `
      <label class="clan-label" for="clanSheetGeo">…oder einen anderen Ort suchen</label>
      <input class="clan-input" id="clanSheetGeo" placeholder="Adresse, Stadt oder Koordinaten" />` : '';
    elSheet.innerHTML = `
      <div class="clan-sheet" role="dialog" aria-modal="true" aria-labelledby="clanSheetTitle">
        <div class="clan-sheet-head">
          <h3 class="clan-sheet-title" id="clanSheetTitle">${mode === 'share' ? 'Ort im Clan teilen' : 'Umfrage: Sollen wir dort hin?'}</h3>
          <button class="clan-icon-btn" data-act="sheet-close" aria-label="Schließen">${ic('x')}</button>
        </div>
        <div class="clan-sheet-body">
          <label class="clan-label" for="clanSheetFilter">${mode === 'share' ? 'Einen deiner Orte wählen' : 'Einen deiner Orte wählen'}</label>
          <input class="clan-input" id="clanSheetFilter" placeholder="Deine Orte durchsuchen…" autocomplete="off" data-autofocus />
          <div class="clan-pick-list" id="clanPickList"></div>
          ${searchBox}
          <div class="clan-picked" id="clanPicked" hidden></div>
          ${listOpts}
          ${mode === 'share' ? `
            <label class="clan-check"><input type="checkbox" id="clanSheetNote" /> Notiz mitschicken</label>
            <label class="clan-label" for="clanSheetComment">Kommentar <span class="clan-opt">(optional)</span></label>
            <input class="clan-input" id="clanSheetComment" maxlength="500" placeholder="z.B. War mega, nächstes Mal mit Stirnlampe" />
            <div id="clanSheetPhotoOpt" hidden>
              <label class="clan-check"><input type="checkbox" id="clanSheetPhotos" /> <span id="clanSheetPhotoLbl">Fotos mitschicken (24 Stunden abrufbar)</span></label>
              <p class="clan-note">Die Fotos bleiben bei dir. Der Clan kann sie 24 Stunden lang abrufen, danach sind sie vom Server gelöscht.</p>
            </div>` : ''}
          <p class="clan-note">${hasPhotos() && mode === 'share' ? 'Fotos werden nur mitgeschickt, wenn du es ankreuzt.' : 'Fotos werden nie mitgeschickt.'}${mode === 'poll' ? (mgr ? ' Als Anführer/Vize kannst du danach direkt annehmen.' : ' Der Anführer entscheidet, ob der Ort auf „Wollen wir hin“ kommt.') : ''}</p>
        </div>
        <div class="clan-sheet-foot">
          <button class="btn btn-ghost" data-act="sheet-close">Abbrechen</button>
          <button class="btn btn-primary" data-act="sheet-submit" id="clanSheetSubmit" disabled>${mode === 'share' ? ic('send') + 'Teilen' : ic('poll') + 'Umfrage starten'}</button>
        </div>
      </div>`;
    elSheet.hidden = false;
    renderPickList();
    updateSheetList();
    const geo = elSheet.querySelector('#clanSheetGeo');
    if (geo) {
      try {
        S.sheetCtrl = createPlaceSearch(geo, {
          includeOwnPlaces: false,
          onSelect(r) {
            if (!r) return;
            if (r.type === 'own' && r.placeId) { pickOwn(r.placeId); return; }
            setPick({ name: String(r.label || 'Ort').slice(0, 120), lat: r.lat, lng: r.lng, category: 'Sonstiges' }, null, r.sub || '');
          },
        });
      } catch (e) { console.warn('Ortssuche nicht verfügbar:', e); }
    }
    setTimeout(() => { const f = elSheet.querySelector('[data-autofocus]'); if (f) f.focus(); }, 30);
  }

  function closeSheet() {
    if (S.sheetCtrl && typeof S.sheetCtrl.destroy === 'function') { try { S.sheetCtrl.destroy(); } catch (e) { /* egal */ } }
    S.sheetCtrl = null;
    S.sheetState = null;
    revokeDraft();
    if (elSheet) { elSheet.hidden = true; elSheet.innerHTML = ''; }
  }

  function renderPickList() {
    const box = elSheet.querySelector('#clanPickList');
    if (!box || !S.sheetState) return;
    const q = S.sheetState.filter.toLowerCase();
    const all = ownPlaces();
    const list = all.filter(p => !q || String(p.name).toLowerCase().includes(q) || String(p.category).toLowerCase().includes(q)).slice(0, 50);
    if (!all.length) { box.innerHTML = '<div class="clan-muted clan-pad">Du hast noch keine eigenen Orte.</div>'; return; }
    if (!list.length) { box.innerHTML = '<div class="clan-muted clan-pad">Keine Treffer.</div>'; return; }
    box.innerHTML = list.map(p => `
      <button class="clan-pick ${S.sheetState.pick && S.sheetState.pick.source === p.id ? 'is-on' : ''}" data-act="sheet-pick" data-src="${esc(p.id)}">
        <span class="clan-place-emoji" aria-hidden="true">${catIcon(p.category)}</span>
        <span class="clan-place-info"><span class="clan-place-name">${esc(p.name)}</span>
        <span class="clan-place-meta">${esc(p.category)} · ${ownVisited(p) && ownWish(p) ? 'Besucht · nochmal hin' : ownVisited(p) ? 'Besucht' : 'Merkliste'}</span></span>
      </button>`).join('');
  }

  // Standard-Liste im Clan: will (nochmal) hin → "Wollen wir hin", sonst "Gemeinsam besucht"
  function defaultList(visited, wish) { return wish || !visited ? 'wishlist' : 'visited'; }
  // Begleiter für den Clan: nur echte Accounts (companions), nie freie Namen (companionNames)
  function accountCompanions(p) {
    return p && ownVisited(p) && p.visitedWith === 'friends' && Array.isArray(p.companions) && p.companions.length
      ? p.companions.slice() : null;
  }

  function snapshot(p, withNote) {
    // Nur Recherche-Felder + Besuchsdatum (wenn besucht). Keine Fotos (nur auf Wunsch als photoRefs), keine freien Begleiter-Namen.
    const s = { name: p.name, category: p.category, lat: p.lat, lng: p.lng, difficulty: p.difficulty, condition: p.condition, danger: p.danger, status: ownVisited(p) ? 'visited' : 'wishlist' };
    if (ownVisited(p) && p.date) s.date = p.date;
    if (withNote && p.note) s.note = p.note;
    return s;
  }

  function pickOwn(id) {
    const p = ownPlaces().find(x => x.id === id);
    if (!p) return;
    setPick(p, p.id, '', accountCompanions(p));
    if (S.sheetState && S.sheetState.mode === 'share' && !S.sheetState.listTouched) {
      // Vorschlag passend zum Status des Ortes ("nochmal hin" → "Wollen wir hin")
      S.sheetState.list = defaultList(ownVisited(p), ownWish(p));
      updateSheetList();
    }
  }

  function setPick(place, source, sub, companions) {
    if (!S.sheetState) return;
    S.sheetState.pick = { place, source, companions: companions || null };
    const box = elSheet.querySelector('#clanPicked');
    if (box) {
      box.hidden = false;
      box.innerHTML = `${ic('check')}<span>Gewählt: <b>${esc(place.name)}</b>${sub ? ' <span class="clan-muted">' + esc(sub) + '</span>' : ''}</span>`;
    }
    const btn = elSheet.querySelector('#clanSheetSubmit');
    if (btn) btn.disabled = false;
    renderPickList();
    updatePhotoOpt();
  }

  // „Fotos mitschicken“ nur anbieten, wenn der gewählte eigene Ort Fotos hat, die auf diesem Gerät liegen
  async function updatePhotoOpt() {
    const st = S.sheetState;
    const box = elSheet && elSheet.querySelector('#clanSheetPhotoOpt');
    if (!st || !box) return;
    const pick = st.pick;
    st.photoIds = [];
    box.hidden = true;
    if (!pick || !pick.source || !hasPhotos() || !Array.isArray(pick.place.photoIds) || !pick.place.photoIds.length) return;
    const ids = pick.place.photoIds.slice(0, IMG_MAX_MSG);
    const have = [];
    for (const id of ids) { try { if (await PS().has(id)) have.push(id); } catch (e) { /* egal */ } }
    if (S.sheetState !== st || st.pick !== pick || !have.length) return;
    st.photoIds = have;
    const lbl = elSheet.querySelector('#clanSheetPhotoLbl');
    if (lbl) lbl.textContent = `${have.length} Foto${have.length === 1 ? '' : 's'} mitschicken (24 Stunden abrufbar)`;
    box.hidden = false;
  }

  function updateSheetList() {
    const st = S.sheetState;
    if (!st || st.mode !== 'share') return;
    elSheet.querySelectorAll('.clan-seg-btn').forEach(b => {
      const on = b.dataset.list === st.list;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on);
    });
    const h = elSheet.querySelector('#clanSheetListHint');
    if (h) {
      h.textContent = st.list === 'wishlist' && !isMgr()
        ? 'Als Mitglied startest du damit eine Umfrage – der Anführer entscheidet.'
        : st.list === 'visited' ? 'Kommt in die Liste „Gemeinsam besucht“ und in den Chat.'
        : st.list === 'wishlist' ? 'Kommt direkt auf „Wollen wir hin“ und in den Chat.'
        : 'Wird nur im Chat gezeigt.';
    }
  }

  async function submitSheet(btn) {
    const st = S.sheetState;
    if (!st || !st.pick) return;
    const clanId = S.clanId;
    await busy(btn, async () => {
      let res, msgId;
      if (st.mode === 'share') {
        const withNote = !!(elSheet.querySelector('#clanSheetNote') || {}).checked;
        const place = st.pick.source ? snapshot(st.pick.place, withNote) : st.pick.place;
        const withPhotos = !!(elSheet.querySelector('#clanSheetPhotos') || {}).checked && st.photoIds && st.photoIds.length;
        if (withPhotos) {
          const refs = await uploadPlacePhotos(clanId, st.photoIds);
          if (refs.length) place.photoRefs = refs;
        }
        res = await rpc('share_place_to_clan', {
          p_clan: clanId, p_place: place, p_source: st.pick.source,
          p_list: st.list === 'chat' ? null : st.list,
          p_companions: st.pick.companions, p_comment: (elSheet.querySelector('#clanSheetComment') || {}).value || null,
        });
        msgId = res && res.message_id;
        toast(res && res.status === 'poll' ? 'Umfrage gestartet ✓' : 'Ort geteilt ✓');
      } else {
        const place = st.pick.source ? snapshot(st.pick.place, false) : st.pick.place;
        msgId = await rpc('create_clan_poll', {
          p_clan: clanId, p_place: place, p_source: st.pick.source,
          p_question: (elSheet.querySelector('#clanPollQ') || {}).value || null,
        });
        toast('Umfrage gestartet ✓');
      }
      closeSheet();
      if (S.tab !== 'chat') setTab('chat');
      if (msgId) await fetchOne(msgId);
      elBody.scrollTop = elBody.scrollHeight;
      reloadClan(true);
      afterPlacesChanged(400);
    });
  }

  function showJoinSheet(info, code) {
    buildDom();
    if (!S.open) openPanel();
    closeSheet();
    elSheet.innerHTML = `
      <div class="clan-sheet clan-sheet-small" role="dialog" aria-modal="true" aria-labelledby="clanJoinTitle">
        <div class="clan-sheet-head">
          <h3 class="clan-sheet-title" id="clanJoinTitle">Clan beitreten?</h3>
          <button class="clan-icon-btn" data-act="sheet-close" aria-label="Schließen">${ic('x')}</button>
        </div>
        <div class="clan-sheet-body">
          <div class="clan-card">
            <span class="clan-dot clan-dot-lg" style="--clan:${safeColor(info.color)}" aria-hidden="true"></span>
            <div class="clan-card-main">
              <div class="clan-card-title">${esc(info.name)}</div>
              <div class="clan-card-sub">${Number(info.member_count) || 0} Mitglied${Number(info.member_count) === 1 ? '' : 'er'}</div>
              ${info.description ? `<div class="clan-card-desc">${esc(info.description)}</div>` : ''}
            </div>
          </div>
          <p class="clan-note">Du wurdest per Link eingeladen. Im Clan seht ihr den Chat und die gemeinsamen Orte – deine eigene Karte bleibt privat.</p>
        </div>
        <div class="clan-sheet-foot">
          <button class="btn btn-ghost" data-act="sheet-close">Nein danke</button>
          <button class="btn btn-primary" data-act="join-confirm" data-code="${esc(code)}" data-autofocus>${ic('check')}Beitreten</button>
        </div>
      </div>`;
    elSheet.hidden = false;
    setTimeout(() => { const f = elSheet.querySelector('[data-autofocus]'); if (f) f.focus(); }, 30);
  }

  // Code aus Link oder Text herausholen
  function extractCode(text) {
    const t = String(text || '').trim();
    const m = /[?&]join=([A-Za-z0-9]+)/.exec(t);
    const code = m ? m[1] : t;
    return /^[A-Za-z0-9]{4,16}$/.test(code) ? code.toUpperCase() : null;
  }

  async function tryJoin(code, btn) {
    await busy(btn, async () => {
      const info = await rpc('preview_invite_code', { p_code: code });
      if (!info) { toast('Der Einladungslink ist ungültig oder abgelaufen.', 'error'); return; }
      if (info.used) { toast('Dieser Einladungslink wurde schon benutzt.', 'error'); return; }
      if (info.is_member) { await refreshOverview(); openClan(info.id); toast('Du bist schon in diesem Clan.'); return; }
      showJoinSheet(info, code);
    });
  }

  /* ═════════ KLICKS & EINGABEN ═════════ */
  async function onClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el || !panel.contains(el)) {
      const sug = panel.querySelector('#clanSuggest');
      if (sug && !e.target.closest('.clan-suggest-wrap')) sug.hidden = true;
      return;
    }
    const d = el.dataset;
    switch (d.act) {
      case 'close': closePanel(); break;
      case 'home': closeSheet(); S.view = 'home'; S.clanId = null; S.clan = null; S.messages = []; renderHome(); refreshOverview(); break;
      case 'open-clan': openClan(d.id); break;
      case 'tab': setTab(d.tab); break;
      case 'home-form':
        S.homeForm = d.form && S.homeForm !== d.form ? d.form : null;
        renderHome();
        { const f = panel.querySelector(S.homeForm === 'create' ? '#clanNewName' : '#clanJoinCode'); if (f) f.focus(); }
        break;
      case 'clan-map': startClanMap(S.clanId); break;

      case 'open-inbox':
        // Einladungen annehmen/ablehnen: in der Inbox (js/inbox.js)
        if (typeof window.openInbox === 'function') { closePanel(); window.openInbox(); }
        else toast('Die Inbox ist gerade nicht verfügbar.', 'error');
        break;

      case 'create-clan': {
        const name = panel.querySelector('#clanNewName').value.trim();
        if (name.length < 2) { toast('Der Name braucht mindestens 2 Zeichen.', 'error'); panel.querySelector('#clanNewName').focus(); return; }
        const desc = panel.querySelector('#clanNewDesc').value.trim();
        const col = (panel.querySelector('input[name="clanNewColor"]:checked') || {}).value || DEFAULT_COLOR;
        await busy(el, async () => {
          const id = await rpc('create_clan', { p_name: name, p_description: desc, p_color: col });
          S.homeForm = null;
          await refreshOverview();
          openClan(id, 'members');
          toast('Clan gegründet ✓ – lade jetzt deine Leute ein.');
        });
        break;
      }
      case 'join-code': {
        const code = extractCode(panel.querySelector('#clanJoinCode').value);
        if (!code) { toast('Das sieht nicht nach einem Einladungslink aus.', 'error'); return; }
        await tryJoin(code, el);
        break;
      }
      case 'join-confirm':
        await busy(el, async () => {
          const id = await rpc('join_by_code', { p_code: d.code });
          closeSheet();
          S.homeForm = null;
          toast('Willkommen im Clan ✓');
          await refreshOverview();
          openClan(id);
        });
        break;

      case 'send': sendMessage(el); break;
      case 'noop': break;
      case 'pick-photo': { const inp = panel.querySelector('#clanPhotoInput') || (elComposer && elComposer.querySelector('#clanPhotoInput')); if (inp) inp.click(); break; }
      case 'draft-del':
        if (S.photoDraft) {
          const files = S.photoDraft.files.filter((f, i) => i !== Number(d.i));
          if (files.length) openPhotoSheet(files); else closeSheet();
        }
        break;
      case 'photos-submit': submitPhotos(el); break;
      case 'img-view': openViewer(d.transfer); break;
      case 'viewer-close': closeViewer(); break;
      case 'viewer-save': {
        const P = PS();
        if (!P || typeof P.saveToDevice !== 'function') break;
        await busy(el, async () => { await P.saveToDevice(d.id); });
        break;
      }
      case 'img-save': { const slot = el.closest('.clan-img'); if (slot) fetchImg(d.transfer, slot.dataset, false); break; }
      case 'img-retry': delete S.img[d.transfer]; paintImg(d.transfer); resolveImages(overlay); break;
      case 'more-msgs': loadMessages(true); break;
      case 'sheet-share': openSheet('share', d.list); break;
      case 'sheet-poll': openSheet('poll'); break;
      case 'sheet-close': closeSheet(); break;
      case 'sheet-pick': pickOwn(d.src); break;
      case 'sheet-list': if (S.sheetState) { S.sheetState.list = d.list; S.sheetState.listTouched = true; updateSheetList(); } break;
      case 'sheet-submit': submitSheet(el); break;

      case 'vote':
        await busy(el, async () => { await rpc('vote_clan_poll', { p_message: Number(d.id), p_vote: d.v === '1' }); await fetchOne(Number(d.id)); });
        break;
      case 'decide': {
        const yes = d.v === '1';
        const q = d.type === 'kick' ? (yes ? 'Abstimmung annehmen? Die Person wird aus dem Clan entfernt.' : 'Abstimmung ablehnen? Die Person bleibt im Clan.')
          : d.type === 'remove' ? (yes ? 'Annehmen? Der Ort wird aus der Clan-Liste entfernt.' : 'Ablehnen? Der Ort bleibt in der Liste.')
          : (yes ? 'Ort annehmen? Er kommt auf „Wollen wir hin“.' : 'Vorschlag ablehnen?');
        if (!confirm(q)) return;
        await busy(el, async () => {
          await rpc('decide_clan_poll', { p_message: Number(d.id), p_accept: yes });
          await fetchOne(Number(d.id));
          reloadClan(true);
          afterPlacesChanged(400);
        });
        break;
      }
      case 'kick-poll': {
        const m = S.clan.members.find(x => x.user_id === d.user);
        const n = m ? m.username : 'diese Person';
        const reason = prompt(`Abstimmung starten: Soll ${n} aus dem Clan geworfen werden?\nAlle sehen die Abstimmung (auch ${n}, darf aber nicht abstimmen). Der Anführer entscheidet.\n\nGrund (optional):`, '');
        if (reason === null) return;
        await busy(el, async () => {
          const msgId = await rpc('create_kick_poll', { p_clan: S.clanId, p_user: d.user, p_reason: String(reason).trim() || null });
          toast('Abstimmung gestartet ✓');
          setTab('chat');
          if (msgId) await fetchOne(msgId);
        });
        break;
      }
      case 'del-msg':
        if (!confirm('Nachricht löschen?')) return;
        await busy(el, async () => { await rpc('delete_clan_message', { p_message: Number(d.id) }); await fetchOne(Number(d.id)); });
        break;
      case 'show-place': showPlace(d.key); break;

      case 'cp-move':
        await busy(el, async () => { await rpc('move_clan_place', { p_id: d.id, p_list: d.list }); await reloadClan(true); afterPlacesChanged(300); });
        break;
      case 'cp-remove':
        if (!confirm('Diesen Ort aus der Clan-Liste entfernen? (Deine eigenen Orte bleiben unverändert.)')) return;
        await busy(el, async () => { await rpc('remove_clan_place', { p_id: d.id }); await reloadClan(true); afterPlacesChanged(300); });
        break;
      case 'cp-remove-poll': {
        const cp = (S.clan.places || []).find(x => x.id === d.id);
        if (!confirm(`Umfrage starten: Soll „${cp && cp.place ? cp.place.name : 'dieser Ort'}“ aus der Liste entfernt werden?\nAnführer oder Vize entscheidet.`)) return;
        await busy(el, async () => {
          const msgId = await rpc('create_remove_poll', { p_clan_place: d.id, p_question: null });
          toast('Umfrage gestartet ✓');
          setTab('chat');
          if (msgId) await fetchOne(msgId);
        });
        break;
      }
      case 'cpf-open': { const f = filterState(S.tab); f.open = !f.open; renderPlaces(S.tab); break; }
      case 'cpf-toggle': {
        const f = filterState(S.tab);
        const arr = d.kind === 'cat' ? f.cats : d.kind === 'mark' ? f.marks : f.by;
        const i = arr.indexOf(d.val);
        if (i >= 0) arr.splice(i, 1); else arr.push(d.val);
        renderPlaces(S.tab);
        break;
      }
      case 'cpf-reset': { const f = filterState(S.tab); f.q = ''; f.cats = []; f.by = []; f.marks = []; renderPlaces(S.tab); break; }
      case 'cp-mark': {
        const cp = S.clan && (S.clan.places || []).find(x => x.id === d.id);
        if (!cp) return;
        const next = cp.my_mark === d.mark ? null : d.mark;   // aktive Markierung nochmal klicken = entfernen
        const clanId = S.clanId, tab = S.tab;
        const hadFocus = document.activeElement === el;
        await busy(el, async () => {
          await setMarks([cp.id], next, clanId);
          if (S.open && S.view === 'clan' && S.clanId === clanId && S.tab === tab) {
            renderCpList(tab);
            if (hadFocus) {
              const b = elBody.querySelector(`[data-act="cp-mark"][data-id="${esc(cp.id)}"][data-mark="${esc(d.mark)}"]`);
              if (b) b.focus();
            }
          }
          if (S.clanMap && S.clanMap.id === clanId) soon('clanmap', loadClanMap, 300);
        });
        break;
      }
      case 'cp-adopt': adoptPlace(d.key, el); break;

      case 'invite-user': {
        const inp = panel.querySelector('#clanInviteName');
        const name = inp.value.trim();
        if (!name) { inp.focus(); return; }
        await busy(el, async () => {
          await rpc('invite_by_username', { p_clan: S.clanId, p_username: name });
          inp.value = '';
          const sug = panel.querySelector('#clanSuggest'); if (sug) sug.hidden = true;
          toast('Einladung an ' + name + ' verschickt ✓');
          elBody.dataset.tab = '';
          await reloadClan(true);
        });
        break;
      }
      case 'pick-user': {
        const inp = panel.querySelector('#clanInviteName');
        if (inp) { inp.value = d.name; inp.focus(); }
        const sug = panel.querySelector('#clanSuggest'); if (sug) sug.hidden = true;
        break;
      }
      case 'copy-link': copyText(inviteLink(S.clan.invite_code), panel.querySelector('#clanInviteLink')); break;
      case 'share-link':
        try { await navigator.share({ title: 'Lostplaces-Clan', text: 'Komm in meinen Clan „' + S.clan.name + '“ auf Lostplaces:', url: inviteLink(S.clan.invite_code) }); }
        catch (err) { /* abgebrochen */ }
        break;
      case 'new-link':
        if (!confirm('Neuen Einladungslink erzeugen? Der alte Link funktioniert dann nicht mehr.')) return;
        await busy(el, async () => { await rpc('regenerate_invite_code', { p_clan: S.clanId }); elBody.dataset.tab = ''; await reloadClan(true); toast('Neuer Link erzeugt ✓'); });
        break;
      case 'cancel-invite':
        await busy(el, async () => { await rpc('cancel_invite', { p_invite: d.id }); elBody.dataset.tab = ''; await reloadClan(true); });
        break;

      case 'role': {
        const m = S.clan.members.find(x => x.user_id === d.user);
        const n = m ? m.username : 'diese Person';
        const q = d.role === 'leader' ? `Führung an ${n} übergeben? Du wirst dann Vize-Anführer.`
          : d.role === 'vice' ? `${n} zum Vize-Anführer machen? Vize dürfen einladen, Mitglieder entfernen und Umfragen entscheiden.`
          : d.role === 'veteran' ? `${n} zum Veteran ernennen? Veteranen dürfen immer einladen (per Name und Link).`
          : m && m.role === 'veteran' ? `${n} den Veteran-Rang entziehen?`
          : `${n} den Vize-Rang entziehen?`;
        if (!confirm(q)) return;
        await busy(el, async () => { await rpc('set_member_role', { p_clan: S.clanId, p_user: d.user, p_role: d.role }); elBody.dataset.tab = ''; await reloadClan(true); refreshOverview(); });
        break;
      }
      case 'remove-member': {
        const m = S.clan.members.find(x => x.user_id === d.user);
        if (!confirm(`${m ? m.username : 'Diese Person'} aus dem Clan entfernen?`)) return;
        await busy(el, async () => { await rpc('remove_member', { p_clan: S.clanId, p_user: d.user }); elBody.dataset.tab = ''; await reloadClan(true); });
        break;
      }
      case 'save-settings': {
        const name = panel.querySelector('#clanEditName').value.trim();
        const desc = panel.querySelector('#clanEditDesc').value.trim();
        const col = (panel.querySelector('input[name="clanEditColor"]:checked') || {}).value || S.clan.color;
        const inv = panel.querySelector('#clanEditInvite').checked;
        await busy(el, async () => {
          await rpc('update_clan', { p_clan: S.clanId, p_name: name, p_description: desc, p_color: col, p_members_can_invite: inv });
          document.activeElement && document.activeElement.blur && document.activeElement.blur();
          elBody.dataset.tab = '';
          await reloadClan(true);
          refreshOverview();
          toast('Gespeichert ✓');
        });
        break;
      }
      case 'leave': {
        const alone = S.clan.members.length <= 1;
        if (isLeader() && !alone) { toast('Übergib zuerst die Führung (bei einem Mitglied „Führung übergeben“) oder löse den Clan auf.', 'error'); return; }
        if (!confirm(alone && isLeader() ? 'Du bist allein im Clan – beim Verlassen wird er aufgelöst. Fortfahren?' : `„${S.clan.name}“ wirklich verlassen?`)) return;
        await busy(el, async () => {
          await rpc('leave_clan', { p_clan: S.clanId });
          S.clanId = null; S.clan = null; S.messages = [];
          await refreshOverview(); renderHome(); toast('Clan verlassen.');
        });
        break;
      }
      case 'dissolve':
        if (!confirm(`Clan „${S.clan.name}“ auflösen? Chat, Umfragen und gemeinsame Listen werden für alle gelöscht. Eure eigenen Orte bleiben erhalten.`)) return;
        await busy(el, async () => {
          await rpc('delete_clan', { p_clan: S.clanId });
          S.clanId = null; S.clan = null; S.messages = [];
          await refreshOverview(); renderHome(); toast('Clan aufgelöst.');
        });
        break;
    }
  }

  function onChange(e) {
    const t = e.target;
    if (t.matches('[data-act="map-toggle"]')) setMapOn(t.checked);
    else if (t.id === 'clanPhotoInput') onPhotoFiles(t);
  }

  function onInput(e) {
    const t = e.target;
    if (t.id === 'clanInput') autoGrow(t);
    else if (t.id === 'clanInviteName') soon('suggest', () => updateSuggest(t), 250);
    else if (t.id === 'clanSheetFilter' && S.sheetState) { S.sheetState.filter = t.value.trim(); renderPickList(); }
    else if (t.id === 'clanCpSearch' && t.dataset.list) { filterState(t.dataset.list).q = t.value; renderCpList(t.dataset.list); }
  }

  function onKey(e) {
    const t = e.target;
    if (t.id === 'clanInput' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendMessage(panel.querySelector('[data-act="send"]')); }
    else if (t.id === 'clanInviteName' && e.key === 'Enter') { e.preventDefault(); panel.querySelector('[data-act="invite-user"]').click(); }
    else if (t.id === 'clanJoinCode' && e.key === 'Enter') { e.preventDefault(); panel.querySelector('[data-act="join-code"]').click(); }
    else if (t.id === 'clanNewName' && e.key === 'Enter') { e.preventDefault(); panel.querySelector('[data-act="create-clan"]').click(); }
  }

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !S.open) return;
    if (document.querySelector('.ps-dropdown:not([hidden])')) return; // Suchliste schließt sich selbst
    if (S.viewer) { closeViewer(); return; }
    if (S.sheetState || (elSheet && !elSheet.hidden)) closeSheet(); else closePanel();
  });

  /* ═════════ KARTE: Clan-Orte ═════════ */
  function clanIcon(place, color, extraCls) {
    return L.divIcon({
      className: 'clan-pin-wrap',
      html: `<div class="clan-pin ${extraCls || ''}" style="--clan:${safeColor(color)}"><span>${catIcon(place && place.category)}</span></div>`,
      iconSize: [32, 38], iconAnchor: [16, 36], popupAnchor: [0, -32],
    });
  }
  function popupHtml(place, clan, list, companions) {
    return `<div class="clan-popup-body">
        <div class="clan-popup-name">${catIcon(place.category)} ${esc(place.name)}</div>
        ${clan ? `<div class="clan-popup-clan"><span class="clan-dot" style="--clan:${safeColor(clan.color)}"></span>${esc(clan.name)}${list ? ' · ' + esc(LIST_LABEL[list] || '') : ''}</div>` : ''}
        ${Array.isArray(companions) && companions.length ? `<div class="clan-popup-meta">mit ${companions.map(esc).join(', ')}</div>` : ''}
        ${place.danger ? `<div class="clan-popup-meta">⚠ ${esc(place.danger)}</div>` : ''}
      </div>`;
  }

  async function loadMapPlaces() {
    if (!S.uid || !S.mapOn || !hasMap()) return;
    if (!S.mapLayer) S.mapLayer = L.layerGroup();
    const ids = S.clans.map(c => c.id);
    let rows = [];
    if (ids.length) {
      const { data, error } = await window._sb.from('clan_places')
        .select('id, clan_id, list, place, companions, source_place_id').in('clan_id', ids).limit(2000);
      if (error) { console.warn('Clan-Orte für die Karte:', error); return; }
      rows = data || [];
    }
    if (!S.uid || !S.mapOn) return;
    S.mapLayer.clearLayers();
    const own = new Set(ownPlaces().map(p => p.id));
    rows.forEach(row => {
      const p = row.place || {};
      const lat = Number(p.lat), lng = Number(p.lng);
      if (!isFinite(lat) || !isFinite(lng)) return;
      if (row.source_place_id && own.has(row.source_place_id)) return; // eigener Ort ist schon auf der Karte
      const clan = S.clans.find(c => c.id === row.clan_id);
      const m = L.marker([lat, lng], { icon: clanIcon(p, clan && clan.color, 'is-' + row.list) });
      m.bindPopup(popupHtml(p, clan, row.list, row.companions), { className: 'clan-popup' });
      S.mapLayer.addLayer(m);
    });
    if (!S.clanMap && !map.hasLayer(S.mapLayer)) S.mapLayer.addTo(map); // Clan-Karte aktiv → nur deren Orte
  }

  function setMapOn(on) {
    S.mapOn = !!on;
    store.set('lp-clan-map', on ? '1' : '0');
    if (panel) panel.querySelectorAll('[data-act="map-toggle"]').forEach(cb => { cb.checked = S.mapOn; });
    if (S.mapOn) { loadMapPlaces(); toast('Clan-Orte werden auf der Karte gezeigt.'); }
    else if (S.mapLayer && hasMap()) map.removeLayer(S.mapLayer);
  }

  /* ═════════ CLAN-KARTE: nur die Orte eines Clans ═════════ */
  // Eigene Marker ausblenden (app.js: setOwnPlacesVisible) – Rückfall: Cluster-Ebene direkt entfernen
  function setOwnVisible(on) {
    if (typeof window.setOwnPlacesVisible === 'function') { window.setOwnPlacesVisible(on); return; }
    if (!hasMap() || typeof clusterGroup === 'undefined' || !clusterGroup) return;
    if (on) { if (!map.hasLayer(clusterGroup)) map.addLayer(clusterGroup); }
    else if (map.hasLayer(clusterGroup)) map.removeLayer(clusterGroup);
  }

  function clanMapPopup(entry, clan) {
    const p = entry.place;
    const lists = entry.lists.map(l => esc(LIST_LABEL[l] || l)).join(' + ');
    const by = [...new Set(entry.by)].map(esc).join(', ');
    const comps = [...new Set(entry.companions)];
    const o = ownNear(p);
    const diff = Number(p.difficulty) || 0;
    return `<div class="clan-popup-body">
        <div class="clan-popup-name">${catIcon(p.category)} ${esc(p.name)}</div>
        <div class="clan-popup-clan"><span class="clan-dot" style="--clan:${safeColor(clan.color)}"></span>${esc(clan.name)} · ${lists}</div>
        <div class="clan-popup-meta">${esc(p.category || 'Sonstiges')}${diff ? ' · Schwierigkeit ' + diff + '/5' : ''}${p.condition ? ' · ' + esc(p.condition) : ''}</div>
        ${by ? `<div class="clan-popup-meta">geteilt von ${by}</div>` : ''}
        ${comps.length ? `<div class="clan-popup-meta">mit ${comps.map(esc).join(', ')}</div>` : ''}
        ${p.danger ? `<div class="clan-popup-meta clan-popup-danger">⚠ ${esc(p.danger)}</div>` : ''}
        ${p.note ? `<div class="clan-popup-note">${esc(p.note)}</div>` : ''}
        ${o ? `<div class="clan-popup-own ${o.visited ? 'is-visited' : 'is-wish'}">${ic(o.visited ? 'check' : 'bookmark')}${esc(ownNearText(o))}${o.place.name && o.place.name !== p.name ? ` <span class="clan-muted">(„${esc(o.place.name)}“)</span>` : ''}</div>` : ''}
        ${entry.key && entry.ids && entry.ids.length ? markHtml(entry.mark || null, `data-cmg="${esc(entry.key)}"`, 'data-cmark') : ''}
      </div>`;
  }

  // Markierung im Info-Fenster der Clan-Karte setzen. Leaflet stoppt Klicks im Popup –
  // deshalb in der Capture-Phase am Dokument abfangen.
  document.addEventListener('click', async e => {
    const b = e.target && e.target.closest && e.target.closest('[data-cmark]');
    if (!b) return;
    const cm = S.clanMap;
    const g = cm && cm.groups && cm.groups.get(b.dataset.cmg);
    if (!g || b.disabled) return;
    e.preventDefault();
    e.stopPropagation(); // sonst schließt Leaflet das Info-Fenster, wenn es neu gezeichnet wird
    const next = g.mark === b.dataset.cmark ? null : b.dataset.cmark;
    const box = b.closest('.clan-mark');
    const btns = box ? [...box.querySelectorAll('button')] : [b];
    btns.forEach(x => { x.disabled = true; });
    try {
      await setMarks(g.ids, next, cm.id);
      g.mark = next;
      if (S.clanMap === cm && g.marker && g.marker.getPopup()) {
        g.marker.getPopup().setContent(clanMapPopup(g, cm.clan));
        const nb = g.marker.getPopup().getElement && g.marker.getPopup().getElement();
        const f = nb && nb.querySelector(`[data-cmark="${esc(b.dataset.cmark)}"]`);
        if (f) f.focus();
      }
      if (S.open && S.view === 'clan' && S.clanId === cm.id && (S.tab === 'visited' || S.tab === 'wishlist')) renderCpList(S.tab);
    } catch (err) {
      btns.forEach(x => { if (x.isConnected) x.disabled = false; });
      hint('Markierung nicht gespeichert: ' + errText(err));
    }
  }, true);

  function ensureClanMapBar() {
    let bar = document.getElementById('clanMapBar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.id = 'clanMapBar';
    bar.className = 'clan-map-bar';
    bar.setAttribute('role', 'status');
    bar.hidden = true;
    bar.addEventListener('click', e => {
      if (e.target.closest('[data-cm="stop"]')) stopClanMap();
      else if (e.target.closest('[data-cm="open"]') && S.clanMap) { const id = S.clanMap.id; openClans(); if (S.uid) openClan(id, 'visited'); }
    });
    const host = (hasMap() && map.getContainer && map.getContainer().parentElement) || document.body;
    host.appendChild(bar);
    return bar;
  }

  function paintClanMapBar() {
    const bar = ensureClanMapBar();
    const cm = S.clanMap;
    if (!cm) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.style.setProperty('--clan', safeColor(cm.color));
    bar.innerHTML = `
      <span class="clan-map-bar-ic" aria-hidden="true">${ic('map')}</span>
      <span class="clan-map-bar-text">Clan-Karte: <b>${esc(cm.name)}</b>
        <span class="clan-map-bar-sub">${cm.loading ? 'wird geladen…' : cm.count ? cm.count + ' Ort' + (cm.count === 1 ? '' : 'e') + ' · deine eigenen sind ausgeblendet' : 'noch keine Orte in den Clan-Listen'}</span></span>
      <button class="clan-map-bar-btn is-ghost" data-cm="open" title="Clan-Fenster öffnen">${ic('users')}<span>Clan</span></button>
      <button class="clan-map-bar-btn" data-cm="stop">${ic('x')}<span>Beenden</span></button>`;
    bar.hidden = false;
  }

  async function startClanMap(clanId) {
    if (!clanId || !hasMap()) return;
    const c = S.clans.find(x => x.id === clanId) || (S.clan && S.clan.id === clanId ? S.clan : null);
    if (!c) return;
    if (S.clanMap && S.clanMap.layer) map.removeLayer(S.clanMap.layer);
    S.clanMap = { id: clanId, name: c.name, color: c.color, layer: L.layerGroup(), count: 0, loading: true, fitted: false };
    closePanel();
    if (S.tempMarker) { map.removeLayer(S.tempMarker); S.tempMarker = null; }
    if (S.mapLayer && map.hasLayer(S.mapLayer)) map.removeLayer(S.mapLayer);
    setOwnVisible(false);
    S.clanMap.layer.addTo(map);
    document.body.classList.add('clan-map-active');
    paintClanMapBar();
    await loadClanMap();
  }

  async function loadClanMap() {
    const cm = S.clanMap;
    if (!cm || !S.uid || !hasMap()) return;
    let clan;
    try { clan = await rpc('get_clan', { p_clan: cm.id }); }
    catch (e) {
      if (S.clanMap !== cm) return;
      hint(/nicht in diesem Clan/i.test((e && e.message) || '') ? 'Du bist nicht mehr in diesem Clan.' : 'Clan-Karte: ' + errText(e));
      stopClanMap();
      return;
    }
    if (S.clanMap !== cm) return;
    cm.name = clan.name; cm.color = clan.color;
    // Gleicher Ort in beiden Listen → ein Marker
    const groups = new Map();
    (clan.places || []).forEach(cp => {
      const p = cp.place || {};
      const lat = Number(p.lat), lng = Number(p.lng);
      if (!isFinite(lat) || !isFinite(lng)) return;
      const k = cp.source_place_id ? 's:' + cp.source_place_id : 'c:' + lat.toFixed(5) + ',' + lng.toFixed(5);
      let g = groups.get(k);
      if (!g) { g = { key: k, place: p, lat, lng, lists: [], by: [], companions: [], ids: [], mark: null }; groups.set(k, g); }
      g.ids.push(cp.id);
      if (!g.mark && cp.my_mark) g.mark = cp.my_mark;
      if (!g.lists.includes(cp.list)) g.lists.push(cp.list);
      if (cp.added_by) g.by.push(cp.added_by);
      (cp.companions || []).forEach(x => g.companions.push(x));
    });
    // Offenes Info-Fenster nach dem Neuladen wieder öffnen (z.B. nach Markierung in der Liste)
    let reopen = null;
    if (cm.groups) cm.groups.forEach(g => { if (g.marker && g.marker.isPopupOpen && g.marker.isPopupOpen()) reopen = g.key; });
    cm.layer.clearLayers();
    cm.clan = clan;
    cm.groups = groups;
    const bounds = [];
    groups.forEach(g => {
      const cls = g.lists.length > 1 ? 'is-both' : 'is-' + g.lists[0];
      const m = L.marker([g.lat, g.lng], { icon: clanIcon(g.place, clan.color, cls), riseOnHover: true });
      g.marker = m;
      m.bindPopup(() => clanMapPopup(g, clan), { className: 'clan-popup', maxWidth: 300 });
      m.bindTooltip(esc(g.place.name), { direction: 'top', offset: [0, -30], className: 'lp-tooltip' });
      cm.layer.addLayer(m);
      bounds.push([g.lat, g.lng]);
    });
    cm.count = groups.size;
    cm.loading = false;
    paintClanMapBar();
    if (reopen && groups.get(reopen)) groups.get(reopen).marker.openPopup();
    if (!cm.fitted && bounds.length) {
      cm.fitted = true;
      if (bounds.length === 1) map.flyTo(bounds[0], Math.max(map.getZoom(), 14), { duration: 0.8 });
      else map.flyToBounds(bounds, { padding: [60, 60], maxZoom: 15, duration: 0.8 });
    }
  }

  function stopClanMap() {
    const cm = S.clanMap;
    S.clanMap = null;
    if (cm && cm.layer && hasMap()) map.removeLayer(cm.layer);
    document.body.classList.remove('clan-map-active');
    paintClanMapBar();
    if (window._currentUser) setOwnVisible(true);
    if (S.mapOn) soon('map', loadMapPlaces, 50);
  }

  // Nach Änderungen an Clan-Listen: Karten-Ebenen neu laden
  function afterPlacesChanged(ms) {
    if (S.mapOn) soon('map', loadMapPlaces, ms || 300);
    if (S.clanMap) soon('clanmap', loadClanMap, ms || 300);
  }

  /* ═════════ ECHTZEIT ═════════ */
  function unsubscribe() {
    if (S.channel && window._sb) { try { window._sb.removeChannel(S.channel); } catch (e) { /* egal */ } }
    S.channel = null; S.channelKey = ''; S.rtStatus = '';
  }

  function ensureSubscription() {
    if (!S.uid || !window._sb || typeof window._sb.channel !== 'function') return;
    const ids = S.clans.map(c => c.id).sort();
    const key = S.uid + '|' + ids.join(',');
    if (S.channel && S.channelKey === key) return;
    unsubscribe();
    S.channelKey = key;
    const ch = window._sb.channel('lp-clans-' + Date.now().toString(36));
    const inv = { schema: 'public', table: 'clan_invites', filter: 'invited_user=eq.' + S.uid };
    ch.on('postgres_changes', Object.assign({ event: 'INSERT' }, inv), () => soon('overview', refreshOverview, 300));
    ch.on('postgres_changes', Object.assign({ event: 'UPDATE' }, inv), () => soon('overview', refreshOverview, 300));
    if (ids.length) {
      const f = 'clan_id=in.(' + ids.join(',') + ')';
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'clan_messages', filter: f }, p => onMessageEvent(p.new, true));
      ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'clan_messages', filter: f }, p => onMessageEvent(p.new, false));
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'clan_poll_votes', filter: f }, p => onVoteEvent(p.new));
      ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'clan_poll_votes', filter: f }, p => onVoteEvent(p.new));
    }
    ch.subscribe(status => { S.rtStatus = status; });
    S.channel = ch;
  }

  function onMessageEvent(row, isInsert) {
    if (!row || !row.clan_id || !S.uid) return;
    if (isInsert && row.kind === 'image') autoSaveRow(row);
    const viewing = S.open && S.view === 'clan' && S.clanId === row.clan_id;
    if (viewing && S.tab === 'chat') {
      fetchOne(row.id);
      if (isInsert) markRead();
    } else if (isInsert && row.user_id !== S.uid) {
      const c = S.clans.find(x => x.id === row.clan_id);
      if (c) { c.unread = (Number(c.unread) || 0) + 1; updateBadge(); if (S.open && S.view === 'home') renderHome(); }
    }
    // Mitglieder, Rollen oder Listen können sich geändert haben
    if (row.kind === 'system' || row.kind === 'place' || (row.kind === 'poll' && !isInsert)) {
      if (viewing) soon('clan', () => reloadClan(true), 400);
      if (row.kind === 'system') soon('overview', refreshOverview, 800);
      if (S.mapOn) soon('map', loadMapPlaces, 800);
      if (S.clanMap && S.clanMap.id === row.clan_id) soon('clanmap', loadClanMap, 800);
    }
  }

  function onVoteEvent(row) {
    if (!row || !S.open || S.view !== 'clan' || S.clanId !== row.clan_id || S.tab !== 'chat') return;
    soon('vote' + row.message_id, () => fetchOne(row.message_id), 250);
  }

  // Fotos auf diesem Gerät haben sich geändert (z. B. Sync) → Bild-Zustände im offenen Fenster neu prüfen
  window.addEventListener('lp:photos-changed', () => {
    if (!S.open || !overlay) return;
    soon('imgrefresh', () => {
      Object.keys(S.img).forEach(k => { const s = S.img[k]; if (s && s.state !== 'expired' && s.state !== 'loading') delete S.img[k]; });
      resolveImages(overlay);
    }, 500);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !S.uid) return;
    refreshOverview();
    if (S.open && S.view === 'clan' && S.tab === 'chat') loadMessages(false);
  });

  /* ═════════ LOGIN / LOGOUT / EINLADUNGSLINK ═════════ */
  // ?join=CODE merken und sofort aus der Adresszeile entfernen
  (function readJoinParam() {
    try {
      const params = new URLSearchParams(location.search);
      if (!params.has('join')) return;
      const code = extractCode(params.get('join'));
      if (code) sessionStorage.setItem('lp-join', code);
      params.delete('join');
      const q = params.toString();
      history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '') + location.hash);
    } catch (e) { /* egal */ }
  })();

  async function processPendingJoin() {
    let code = null;
    try { code = sessionStorage.getItem('lp-join'); } catch (e) { /* egal */ }
    if (!code || !S.uid) return;
    try { sessionStorage.removeItem('lp-join'); } catch (e) { /* egal */ }
    buildDom();
    openPanel();
    await tryJoin(code, null);
  }

  function reset() {
    unsubscribe();
    closePanel();
    if (S.mapLayer && hasMap()) map.removeLayer(S.mapLayer);
    if (S.tempMarker && hasMap()) map.removeLayer(S.tempMarker);
    if (S.clanMap) stopClanMap();
    Object.keys(timers).forEach(k => clearTimeout(timers[k]));
    Object.assign(S, {
      uid: null, username: null, clans: [], invites: [], loaded: false,
      view: 'home', clanId: null, clan: null, tab: 'chat', messages: [], hasMore: false,
      mapLayer: null, tempMarker: null, reg: {}, slot: null,
      homeForm: null, placeFilter: {}, clanMap: null,
      img: {}, imgBusy: {}, imgMap: null, autosave: false, viewer: null,
    });
    revokeDraft();
    if (elComposer) { elComposer.innerHTML = ''; elComposer.dataset.clan = ''; }
    updateBadge();
  }

  window.addEventListener('lp:auth', e => onAuth(e.detail && e.detail.user));
  // Inbox (js/inbox.js) hat eine Clan-Einladung angenommen/abgelehnt → Clans neu laden
  const onClansChanged = () => { if (S.uid) soon('overview', refreshOverview, 100); };
  window.addEventListener('lp:clans-changed', onClansChanged);
  document.addEventListener('lp:clans-changed', onClansChanged);
  function onAuth(u) {
    if (!u) { reset(); return; }
    if (S.uid === u.uid) { refreshOverview(); processPendingJoin(); return; }
    reset();
    S.uid = u.uid;
    S.username = u.username;
    loadSettings();
    rpc('ensure_profile').then(n => { if (n) S.username = n; }).catch(() => {});
    refreshOverview();
    processPendingJoin();
  }

  // Nicht eingeloggt, aber mit Einladungslink gekommen → Login anbieten
  function maybePromptJoinLogin() {
    let code = null;
    try { code = sessionStorage.getItem('lp-join'); } catch (e) { /* egal */ }
    if (!code || window._currentUser || S.joinPrompted || typeof openAuth !== 'function') return;
    S.joinPrompted = true;
    setTimeout(() => { if (!window._currentUser) openAuth('login', 'Melde dich an (oder registriere dich), um dem Clan beizutreten.'); }, 50);
  }
  window.addEventListener('lp:view', maybePromptJoinLogin);
  // Die Login-Prüfung kann schon fertig sein, bevor diese Datei geladen ist (dann kam lp:view zu früh)
  if (document.body.classList.contains('view-landing') || document.body.classList.contains('view-app')) maybePromptJoinLogin();

  /* ═════════ SCHNITTSTELLE FÜR DAS ORT-FORMULAR ═════════ */
  // renderShareSlot(container, place|null): zeigt im Formular "Im Clan teilen" (nur wenn man in Clans ist)
  async function renderShareSlot(container, place) {
    S.slot = null;
    const token = ++S.slotToken;
    if (!container) return;
    container.innerHTML = '';
    container.hidden = true;
    if (!S.uid) return;
    if (!S.loaded) await refreshOverview();
    if (token !== S.slotToken || !S.clans.length) return;
    const last = store.get('lp-clan-last');
    const flags = formFlags(place);
    const st = {
      container, enabled: false, touched: false, note: false,
      clanId: S.clans.some(c => c.id === last) ? last : S.clans[0].id,
      list: defaultList(flags.visited, flags.wish),
    };
    S.slot = st;
    container.hidden = false;
    container.innerHTML = `
      <div class="clan-slot">
        <label class="clan-check clan-slot-main"><input type="checkbox" data-slot="enabled" /> ${ic('users')}<span>Im Clan teilen</span></label>
        <div class="clan-slot-opts" hidden>
          ${S.clans.length > 1 ? `<label class="clan-label" for="clanSlotClan">Clan</label>
            <select class="clan-input clan-select" id="clanSlotClan" data-slot="clan">
              ${S.clans.map(c => `<option value="${esc(c.id)}" ${c.id === st.clanId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>` : `<div class="clan-slot-one"><span class="clan-dot" style="--clan:${safeColor(S.clans[0].color)}"></span>${esc(S.clans[0].name)}</div>`}
          <div class="clan-seg" role="radiogroup" aria-label="Liste im Clan">
            <button type="button" class="clan-seg-btn" data-slot-list="visited" role="radio">${ic('check')}Gemeinsam besucht</button>
            <button type="button" class="clan-seg-btn" data-slot-list="wishlist" role="radio">${ic('bookmark')}Wollen wir hin</button>
            <button type="button" class="clan-seg-btn" data-slot-list="chat" role="radio">Nur im Chat</button>
          </div>
          <p class="clan-note" data-slot="hint"></p>
          <label class="clan-check"><input type="checkbox" data-slot="note" /> Notiz mitschicken</label>
          ${hasPhotos() ? `<label class="clan-check"><input type="checkbox" data-slot="photos" /> Fotos mitschicken <span class="clan-muted">(24 Stunden abrufbar)</span></label>` : ''}
          <p class="clan-note">Geteilt wird ein Schnappschuss (Name, Kategorie, Standort, Schwierigkeit …)${hasPhotos() ? ' – Fotos nur, wenn du es ankreuzt, und nur die, die auf diesem Gerät liegen' : ' – ohne Fotos'}. Wird nach dem Speichern verschickt.</p>
        </div>
      </div>`;
    const opts = container.querySelector('.clan-slot-opts');
    const paint = () => {
      container.querySelectorAll('[data-slot-list]').forEach(b => {
        const on = b.dataset.slotList === st.list;
        b.classList.toggle('active', on);
        b.setAttribute('aria-checked', on);
      });
      const c = S.clans.find(x => x.id === st.clanId);
      const mgr = c && (c.role === 'leader' || c.role === 'vice');
      const h = container.querySelector('[data-slot="hint"]');
      h.textContent = st.list === 'wishlist' && !mgr ? 'Als Mitglied startet das eine Umfrage – der Anführer entscheidet.'
        : st.list === 'chat' ? 'Wird nur als Nachricht im Chat gezeigt.' : '';
      h.hidden = !h.textContent;
    };
    st.paint = paint;
    const slotEl = container.querySelector(".clan-slot");
    slotEl.addEventListener('change', ev => {
      const t = ev.target;
      if (t.dataset.slot === 'enabled') { st.enabled = t.checked; opts.hidden = !t.checked; }
      else if (t.dataset.slot === 'clan') { st.clanId = t.value; paint(); }
      else if (t.dataset.slot === 'note') st.note = t.checked;
      else if (t.dataset.slot === 'photos') st.photos = t.checked;
    });
    slotEl.addEventListener('click', ev => {
      const b = ev.target.closest('[data-slot-list]');
      if (!b) return;
      ev.preventDefault();
      st.list = b.dataset.slotList; st.touched = true; paint();
    });
    paint();
  }

  // Status im Formular: "Besucht" / "Möchte ich besuchen" (beides möglich). Globale Variablen aus app.js.
  function formFlags(place) {
    if (place) return { visited: ownVisited(place), wish: ownWish(place) };
    if (typeof formVisited !== 'undefined' && typeof formWish !== 'undefined') return { visited: !!formVisited, wish: !!formWish };
    const s = typeof formStatus !== 'undefined' ? formStatus : 'wishlist';
    return { visited: s !== 'wishlist', wish: s === 'wishlist' };
  }

  // Statuswechsel im Formular → Vorschlag im Slot anpassen (solange nicht selbst gewählt).
  // Nach dem Klick kurz warten, bis app.js die Status-Variablen gesetzt hat.
  document.addEventListener('click', e => {
    const st = S.slot;
    if (!st || st.touched || !st.container.isConnected) return;
    if (!e.target.closest('#btnVisited, #btnWishlist, .status-toggle')) return;
    setTimeout(() => {
      if (S.slot !== st || st.touched) return;
      const f = formFlags(null);
      st.list = defaultList(f.visited, f.wish);
      if (st.paint) st.paint();
    }, 0);
  });

  // onPlaceSaved(place): nach dem Speichern teilen, falls "Im Clan teilen" angehakt war
  async function onPlaceSaved(place) {
    const st = S.slot;
    S.slot = null;
    if (!st || !st.enabled || !st.clanId || !place || !S.uid) return null;
    const list = st.touched ? st.list : defaultList(ownVisited(place), ownWish(place));
    const comps = accountCompanions(place); // nur Accounts, keine freien Namen (companionNames)
    try {
      const snap = snapshot(place, st.note);
      if (st.photos && hasPhotos() && Array.isArray(place.photoIds) && place.photoIds.length) {
        try {
          const refs = await uploadPlacePhotos(st.clanId, place.photoIds);
          if (refs.length) snap.photoRefs = refs;
        } catch (e) { hint('Fotos konnten nicht mitgeschickt werden: ' + errText(e)); }
      }
      const res = await rpc('share_place_to_clan', {
        p_clan: st.clanId, p_place: snap, p_source: place.id || null,
        p_list: list === 'chat' ? null : list, p_companions: comps, p_comment: null,
      });
      store.set('lp-clan-last', st.clanId);
      const c = S.clans.find(x => x.id === st.clanId);
      hint(res && res.status === 'poll' ? `Umfrage in „${c ? c.name : 'Clan'}“ gestartet` : `In „${c ? c.name : 'Clan'}“ geteilt ✓`);
      afterPlacesChanged(500);
      if (S.open && S.clanId === st.clanId) reloadClan(true);
      return res;
    } catch (e) {
      hint('Teilen im Clan fehlgeschlagen: ' + errText(e));
      return null;
    }
  }

  async function suggestUsernames(text) {
    if (!S.uid) return [];
    try { const r = await rpc('suggest_usernames', { p_query: String(text || ''), p_clan: null }); return Array.isArray(r) ? r : []; }
    catch (e) { return []; }
  }

  /* ═════════ START ═════════ */
  decorateButton();
  updateBadge();
  // Falls der Login schon vor dem Laden dieser Datei fertig war (lp:auth kam zu früh)
  if (window._currentUser && window._currentUser.uid) onAuth(window._currentUser);
  // Eigene Orte erst nach dem Laden kennen → Clan-Pins dann neu bauen (keine Doppelten)
  window.addEventListener("lp:places-loaded", () => { if (S.mapOn) soon("map", loadMapPlaces, 200); });

  window.openClans = openClans;
  window.LPClans = {
    suggestUsernames,
    renderShareSlot,
    onPlaceSaved,
    open: openClans,
    refresh: refreshOverview,
  };
})();
