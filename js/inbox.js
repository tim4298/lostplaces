'use strict';
// ── INBOX: Direktnachrichten, Clan-Einladungen, Begleiter-Vorschläge ──
// Wird nach js/auth.js und js/clans.js geladen. Nutzt zur Laufzeit (alles optional geprüft):
//   window._sb (Supabase), window._currentUser, previewMode, requireLogin, showHint, escHtml,
//   map + L (Leaflet), CATEGORY_ICONS, openDetail, closeDetail, findOwnPlaceNear,
//   openAddModalPrefilled (app.js), LPClans.suggestUsernames / openClans (clans.js), LPRoutes.save (route.js).
// Datenbank (Migrationen update4_inbox_01–06): Schreiben nur über RPCs inbox_* (Rechteprüfung,
// Rate-Limit, Größenlimits, Blockieren). Realtime nur für die kleine Tabelle dm_messages (RLS).
// Schnittstelle: window.openInbox(), window.LPInbox = { open, sharePlace, shareRoute, refresh }.
// Event 'lp:clans-changed' nach Annehmen/Ablehnen einer Clan-Einladung.

(function () {
  /* ═════════ KLEINE HELFER ═════════ */
  const ICONS = {
    inbox:   '<path d="M3.5 13.5 6 5.5h12l2.5 8"/><path d="M3.5 13.5v5a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5v-5h-5.5a3 3 0 0 1-6 0z"/>',
    x:       '<path d="M18 6 6 18M6 6l12 12"/>',
    back:    '<path d="M15 18l-6-6 6-6"/>',
    send:    '<path d="M4 12 20 4l-4 16-4-7-8-1z"/><path d="m12 13 8-9"/>',
    pen:     '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    pin:     '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    route:   '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
    users:   '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
    user:    '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    trash:   '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
    check:   '<path d="M20 6 9 17l-5-5"/>',
    block:   '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
    plus:    '<path d="M12 5v14M5 12h14"/>',
    map:     '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
    list:    '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    camera:  '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    info:    '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L3 9"/><path d="M3 4v5h5"/><path d="M4 13a8 8 0 0 0 14.6 4.5L21 15"/><path d="M21 20v-5h-5"/>',
  };
  function ic(name, cls) { return `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`; }
  // Text sicher ausgeben (Attribute immer in doppelten Anführungszeichen)
  function esc(s) {
    s = s == null ? '' : String(s);
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  const CAT_FALLBACK = {
    'Fabrik': '🏭', 'Krankenhaus': '🏥', 'Schloss': '🏰', 'Hotel': '🏨', 'Gasthaus': '🍺', 'Haus': '🏠',
    'Kirche': '⛪', 'Schule': '🏫', 'Militär': '🪖', 'Bahnhof': '🚉', 'Freizeitpark': '🎢', 'Sonstiges': '🏗️',
  };
  function catIcon(cat) {
    const m = (typeof CATEGORY_ICONS !== 'undefined' && CATEGORY_ICONS) || CAT_FALLBACK;
    return m[cat] || CAT_FALLBACK[cat] || '🏗️';
  }
  function hint(msg) { if (typeof showHint === 'function') showHint(msg); }
  const isPreview = () => typeof previewMode !== 'undefined' && !!previewMode;
  const hasMap = () => typeof map !== 'undefined' && map && typeof L !== 'undefined';
  const normName = s => String(s || '').trim().toLowerCase().replace(/\s+/g, '_').slice(0, 40);
  const MAX_ATTACH = 3000000;        // ≈ 3 MB für Ort mit Fotos (Server prüft selbst nochmal)
  const MAX_BODY = 2000;

  function dayKey(d) { return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  function fmtWhen(ts) {
    const d = new Date(ts); if (isNaN(d)) return '';
    const now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
    if (dayKey(d) === dayKey(now)) return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    if (dayKey(d) === dayKey(y)) return 'Gestern';
    return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: d.getFullYear() === now.getFullYear() ? undefined : '2-digit' });
  }
  function fmtDay(ts) {
    const d = new Date(ts), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
    if (dayKey(d) === dayKey(now)) return 'Heute';
    if (dayKey(d) === dayKey(y)) return 'Gestern';
    return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function fmtTime(ts) { const d = new Date(ts); return isNaN(d) ? '' : d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); }
  function fmtIso(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s.split('-').reverse().join('.') : ''; }
  function fmtBody(text) {
    return esc(text)
      .replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer nofollow">${u}</a>`)
      .replace(/\n/g, '<br>');
  }
  function fmtKm(km) { const n = Number(km); return isFinite(n) && n > 0 ? (n < 10 ? n.toFixed(1).replace('.', ',') : Math.round(n)) + ' km' : ''; }
  function fmtDur(min) {
    const n = Math.round(Number(min)); if (!isFinite(n) || n <= 0) return '';
    return n < 60 ? n + ' min' : Math.floor(n / 60) + ' h ' + String(n % 60).padStart(2, '0') + ' min';
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function distM(lat1, lng1, lat2, lng2) {
    const R = 6371000, r = Math.PI / 180;
    const a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lng2 - lng1) * r / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }
  function ownNear(lat, lng) {
    try { return typeof window.findOwnPlaceNear === 'function' ? window.findOwnPlaceNear(lat, lng, 60) : null; }
    catch (e) { return null; }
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
    if ((e && e.code === 'PGRST202') || /Could not find the function/i.test(m)) return 'Die Inbox ist auf dem Server nicht eingerichtet.';
    if (/JWT|not authenticated/i.test(m)) return 'Bitte melde dich erneut an.';
    if (/payload too large|413/i.test(m)) return 'Der Anhang ist zu groß. Bitte ohne Fotos senden.';
    return m;
  }
  const timers = {};
  function soon(key, fn, ms) { clearTimeout(timers[key]); timers[key] = setTimeout(fn, ms || 300); }

  /* ═════════ ZUSTAND ═════════ */
  const S = {
    uid: null, username: null,
    open: false, view: 'list', tab: 'all',
    summary: { unread: 0, invites: 0, suggestions: 0 },
    convs: [], invites: [], suggestions: [], loaded: false, listError: '',
    partner: null, messages: [], hasMore: false, threadError: '', loadingThread: false,
    compose: null,          // { to, body, att: { kind, data, title, photos, withPhotos, tooBig } }
    blocked: [], notice: null,
    pendingAccept: null,    // { id, lat, lng, at, seenOpen } – Vorschlag, der gerade übernommen wird
    knownCompanions: new Map(),
    channel: null, poll: null, tempLayer: null,
  };
  let overlay = null, panel = null, lastFocus = null;

  /* ═════════ ABZEICHEN ═════════ */
  function totalCount() { return (S.summary.unread | 0) + (S.summary.invites | 0) + (S.summary.suggestions | 0); }
  function updateBadge() {
    const n = S.uid ? totalCount() : 0;
    const el = document.getElementById('inboxBadge');
    if (el) { el.textContent = n > 99 ? '99+' : String(n); el.hidden = n <= 0; }
    document.querySelectorAll('.btn-inbox').forEach(b => {
      b.setAttribute('aria-label', n > 0 ? `Inbox öffnen (${n} neu)` : 'Inbox öffnen');
    });
    // Menü-Eintrag im Header-Menü (falls vorhanden) – optionales Abzeichen
    document.querySelectorAll('[data-inbox-count]').forEach(x => { x.textContent = n > 0 ? String(n > 99 ? '99+' : n) : ''; x.hidden = n <= 0; });
  }

  async function refreshSummary() {
    if (!S.uid) return;
    try {
      const s = await rpc('inbox_get_summary');
      if (!S.uid || !s) return;
      S.summary = { unread: s.unread | 0, invites: s.invites | 0, suggestions: s.suggestions | 0 };
      updateBadge();
      if (S.open && S.view === 'list') renderTabs();
    } catch (e) { console.warn('Inbox-Zähler konnte nicht geladen werden:', e); }
  }

  /* ═════════ LADEN ═════════ */
  async function loadList() {
    if (!S.uid) return;
    try {
      const [convs, invites, sugg] = await Promise.all([
        rpc('inbox_get_conversations'),
        rpc('get_my_invites').catch(e => { console.warn('Clan-Einladungen:', e); return []; }),
        rpc('inbox_get_suggestions'),
      ]);
      if (!S.uid) return;
      S.convs = Array.isArray(convs) ? convs : [];
      S.invites = Array.isArray(invites) ? invites : [];
      S.suggestions = Array.isArray(sugg) ? sugg : [];
      S.loaded = true; S.listError = '';
      S.summary = {
        unread: S.convs.filter(c => !c.blocked).reduce((a, c) => a + (c.unread | 0), 0),
        invites: S.invites.length, suggestions: S.suggestions.length,
      };
      updateBadge();
    } catch (e) {
      S.loaded = true; S.listError = errText(e);
      console.warn('Inbox konnte nicht geladen werden:', e);
    }
    if (S.open && S.view === 'list') renderBody();
    if (S.open) renderTabs();
  }

  async function loadThread(partnerId, opts) {
    opts = opts || {};
    if (!S.uid || !partnerId) return;
    S.loadingThread = true;
    const older = !!opts.older && S.messages.length;
    const before = older ? S.messages[0].id : null;
    const limit = opts.keep ? Math.min(100, Math.max(50, S.messages.length)) : 50;
    try {
      const r = await rpc('inbox_get_thread', { p_user: partnerId, p_before: before, p_limit: limit });
      if (!S.partner || S.partner.id !== partnerId) return;
      const msgs = Array.isArray(r && r.messages) ? r.messages : [];
      S.partner = Object.assign({}, S.partner, r && r.partner ? r.partner : {});
      S.messages = older ? msgs.concat(S.messages) : msgs;
      if (!older) S.hasMore = !!(r && r.has_more); else S.hasMore = !!(r && r.has_more);
      S.threadError = '';
    } catch (e) {
      S.threadError = errText(e);
    } finally { S.loadingThread = false; }
    if (S.open && S.view === 'thread' && S.partner && S.partner.id === partnerId) {
      const list = panel.querySelector('.ibx-msgs');
      const fromBottom = list ? list.scrollHeight - list.scrollTop : 0;
      renderBody();
      const nl = panel.querySelector('.ibx-msgs');
      if (nl) nl.scrollTop = older ? nl.scrollHeight - fromBottom : nl.scrollHeight;
      // Gelesen markieren (nur wenn wirklich sichtbar)
      if (!document.hidden && S.messages.some(m => !m.mine && !m.read_at)) markRead(partnerId);
    }
  }

  async function markRead(partnerId) {
    try {
      const n = await rpc('inbox_mark_read', { p_user: partnerId });
      if (n > 0) {
        S.messages.forEach(m => { if (!m.mine && !m.read_at) m.read_at = new Date().toISOString(); });
        const c = S.convs.find(x => x.partner_id === partnerId); if (c) c.unread = 0;
        refreshSummary();
      }
    } catch (e) { console.warn('Gelesen-Markierung fehlgeschlagen:', e); }
  }

  /* ═════════ FENSTER ═════════ */
  function ensurePanel() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'ibx-overlay';
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="ibx-panel" role="dialog" aria-modal="true" aria-labelledby="ibxTitle">
        <div class="ibx-head"></div>
        <div class="ibx-tabs" role="tablist" aria-label="Inbox-Bereiche"></div>
        <div class="ibx-body"></div>
        <div class="ibx-foot"></div>
      </div>`;
    document.body.appendChild(overlay);
    panel = overlay.querySelector('.ibx-panel');
    overlay.addEventListener('mousedown', e => { if (e.target === overlay) overlay._downOutside = true; });
    overlay.addEventListener('click', e => {
      if (e.target === overlay && overlay._downOutside) closeInbox();
      overlay._downOutside = false;
    });
    panel.addEventListener('click', onClick);
    panel.addEventListener('input', onInput);
    panel.addEventListener('keydown', onKey);
    panel.addEventListener('change', onChange);
  }

  function openInbox(opts) {
    opts = opts || {};
    if (isPreview() || !window._currentUser) {
      if (typeof requireLogin === 'function') requireLogin('Melde dich an, um die Inbox zu nutzen.');
      return false;
    }
    if (!S.uid) start(window._currentUser);
    ensurePanel();
    clearTempLayer();
    if (!S.open) lastFocus = document.activeElement;
    S.open = true;
    overlay.hidden = false;
    document.body.classList.add('ibx-open');
    if (opts.view === 'compose') { S.view = 'compose'; }
    else if (opts.view === 'thread' && opts.partner) { openThread(opts.partner); }
    else if (!opts.keepView) { S.view = 'list'; }
    renderAll();
    if (S.view === 'list') loadList();
    setTimeout(() => {
      const f = S.view === 'compose' ? panel.querySelector(S.compose && S.compose.to ? '#ibxBody' : '#ibxTo')
        : panel.querySelector('.ibx-close');
      if (f) f.focus();
    }, 30);
    return true;
  }

  function closeInbox() {
    if (!overlay || !S.open) return;
    S.open = false;
    overlay.hidden = true;
    document.body.classList.remove('ibx-open');
    closeSuggest();
    if (lastFocus && typeof lastFocus.focus === 'function' && document.contains(lastFocus)) { try { lastFocus.focus(); } catch (e) { /* egal */ } }
  }

  function renderAll() { renderHead(); renderTabs(); renderBody(); }

  function renderHead() {
    const head = panel.querySelector('.ibx-head');
    if (S.view === 'thread' && S.partner) {
      const p = S.partner;
      head.innerHTML = `
        <button class="ibx-icon-btn" data-act="back" aria-label="Zurück zur Übersicht" title="Zurück">${ic('back')}</button>
        <span class="ibx-avatar" aria-hidden="true">${esc((p.username || '?').charAt(0).toUpperCase())}</span>
        <div class="ibx-head-text">
          <div class="ibx-eyebrow">Unterhaltung mit</div>
          <h2 class="ibx-title ibx-title-sm" id="ibxTitle">${esc(p.username || 'Unbekannt')}</h2>
        </div>
        <button class="ibx-icon-btn" data-act="${p.blocked ? 'unblock' : 'block'}" data-id="${esc(p.id)}" data-name="${esc(p.username)}"
          title="${p.blocked ? 'Blockierung aufheben' : 'Blockieren'}" aria-label="${p.blocked ? 'Blockierung aufheben' : 'Blockieren'}">${ic('block')}</button>
        <button class="ibx-icon-btn" data-act="delete-conv" data-id="${esc(p.id)}" title="Unterhaltung für mich löschen" aria-label="Unterhaltung für mich löschen">${ic('trash')}</button>
        <button class="ibx-icon-btn ibx-close" data-act="close" aria-label="Inbox schließen" title="Schließen (Esc)">${ic('x')}</button>`;
      return;
    }
    const sub = { compose: 'Neue Nachricht', blocked: 'Blockierte Personen' }[S.view];
    head.innerHTML = `
      ${sub ? `<button class="ibx-icon-btn" data-act="back" aria-label="Zurück zur Übersicht" title="Zurück">${ic('back')}</button>`
            : `<span class="ibx-head-ic" aria-hidden="true">${ic('inbox')}</span>`}
      <div class="ibx-head-text">
        <div class="ibx-eyebrow">${sub ? 'Inbox' : 'Nachrichten & Einladungen'}</div>
        <h2 class="ibx-title" id="ibxTitle">${esc(sub || 'Inbox')}</h2>
      </div>
      ${S.view === 'list' ? `
        <button class="btn btn-primary ibx-new-btn" data-act="compose" title="Neue Nachricht schreiben">${ic('pen')}<span>Neue Nachricht</span></button>
        <button class="ibx-icon-btn" data-act="blocked" title="Blockierte Personen" aria-label="Blockierte Personen anzeigen">${ic('block')}</button>` : ''}
      <button class="ibx-icon-btn ibx-close" data-act="close" aria-label="Inbox schließen" title="Schließen (Esc)">${ic('x')}</button>`;
  }

  function renderTabs() {
    if (!panel) return;
    const tabs = panel.querySelector('.ibx-tabs');
    if (S.view !== 'list') { tabs.hidden = true; tabs.innerHTML = ''; return; }
    tabs.hidden = false;
    const req = (S.summary.invites | 0) + (S.summary.suggestions | 0);
    const unread = S.summary.unread | 0;
    const t = (id, label, n) => `
      <button class="ibx-tab${S.tab === id ? ' is-active' : ''}" role="tab" aria-selected="${S.tab === id}" data-act="tab" data-tab="${id}">
        <span>${label}</span>${n > 0 ? `<span class="ibx-count">${n > 99 ? '99+' : n}</span>` : ''}</button>`;
    tabs.innerHTML = t('all', 'Alle', unread + req) + t('messages', 'Nachrichten', unread) + t('requests', 'Einladungen & Vorschläge', req);
  }

  function renderBody() {
    if (!panel) return;
    const body = panel.querySelector('.ibx-body');
    const foot = panel.querySelector('.ibx-foot');
    foot.innerHTML = ''; foot.hidden = true;
    body.classList.toggle('is-thread', S.view === 'thread');
    if (S.view === 'thread') { body.innerHTML = threadHtml(); renderReply(foot); return; }
    if (S.view === 'compose') { body.innerHTML = composeHtml(); return; }
    if (S.view === 'blocked') { body.innerHTML = blockedHtml(); return; }
    body.innerHTML = listHtml();
  }

  /* ═════════ ÜBERSICHT ═════════ */
  function listHtml() {
    if (!S.loaded) return `<div class="ibx-empty"><span class="ibx-spinner" aria-hidden="true"></span>Lädt …</div>`;
    let html = '';
    if (S.listError) html += `<div class="ibx-error" role="alert">${esc(S.listError)} <button class="ibx-link" data-act="reload">Nochmal versuchen</button></div>`;
    if (S.notice) html += noticeHtml();
    const showReq = S.tab === 'all' || S.tab === 'requests';
    const showMsg = S.tab === 'all' || S.tab === 'messages';
    if (showReq) {
      const cards = S.invites.map(inviteHtml).join('') + S.suggestions.map(suggestionHtml).join('');
      if (cards) html += `${S.tab === 'all' ? '<h3 class="ibx-sec">Einladungen & Vorschläge</h3>' : ''}<div class="ibx-cards">${cards}</div>`;
      else if (S.tab === 'requests') html += `<div class="ibx-empty">${ic('users', 'ibx-empty-ic')}<b>Keine offenen Einladungen oder Vorschläge</b>
        <span>Hier landen Clan-Einladungen und Orte, bei denen dich jemand als Begleiter eingetragen hat.</span></div>`;
    }
    if (showMsg) {
      if (S.convs.length) {
        html += `${S.tab === 'all' ? '<h3 class="ibx-sec">Nachrichten</h3>' : ''}<ul class="ibx-convs">${S.convs.map(convHtml).join('')}</ul>`;
      } else if (S.tab === 'messages' || !(S.invites.length || S.suggestions.length)) {
        html += `<div class="ibx-empty">${ic('inbox', 'ibx-empty-ic')}<b>Noch keine Nachrichten</b>
          <span>Schreib jemandem über seinen Benutzernamen – du kannst auch Orte und Routen mitschicken.</span>
          <button class="btn btn-secondary" data-act="compose">${ic('pen')}Neue Nachricht</button></div>`;
      }
    }
    return html;
  }

  function noticeHtml() {
    const n = S.notice;
    return `<div class="ibx-notice" role="status">${ic('check')}<span>${esc(n.text)}</span>
      ${n.clanId && typeof window.openClans === 'function' ? `<button class="ibx-link" data-act="open-clan" data-id="${esc(n.clanId)}">Clan öffnen</button>` : ''}
      <button class="ibx-icon-btn ibx-icon-sm" data-act="notice-x" aria-label="Hinweis schließen">${ic('x')}</button></div>`;
  }

  function convHtml(c) {
    const last = c.last || {};
    let preview = last.kind === 'place' ? `📍 ${last.att_name || 'Ort'}` : last.kind === 'route' ? `🧭 ${last.att_name || 'Route'}` : '';
    if (last.body) preview = preview ? preview + ' – ' + last.body : last.body;
    const unread = c.unread | 0;
    return `
      <li><button class="ibx-conv${unread ? ' is-unread' : ''}" data-act="open-thread" data-id="${esc(c.partner_id)}" data-name="${esc(c.username)}">
        <span class="ibx-avatar" aria-hidden="true">${esc((c.username || '?').charAt(0).toUpperCase())}</span>
        <span class="ibx-conv-main">
          <span class="ibx-conv-top"><b class="ibx-conv-name">${esc(c.username)}</b>${c.blocked ? '<span class="ibx-tag">blockiert</span>' : ''}
            <time class="ibx-conv-time">${esc(fmtWhen(last.created_at))}</time></span>
          <span class="ibx-conv-prev">${last.mine ? '<span class="ibx-me">Du: </span>' : ''}${esc(preview)}</span>
        </span>
        ${unread ? `<span class="ibx-count" aria-label="${plural(unread, 'ungelesene Nachricht', 'ungelesene Nachrichten')}">${unread > 99 ? '99+' : unread}</span>` : ''}
      </button></li>`;
  }

  function inviteHtml(i) {
    const color = /^#[0-9a-f]{6}$/i.test(i.clan_color || '') ? i.clan_color : '#c8a96e';
    return `
      <article class="ibx-card ibx-card-invite">
        <div class="ibx-card-top">
          <span class="ibx-card-ic" style="--ibx-clan:${color}" aria-hidden="true">${ic('users')}</span>
          <div class="ibx-card-text">
            <div class="ibx-card-kicker">Clan-Einladung · ${esc(fmtWhen(i.created_at))}</div>
            <div><b>${esc(i.invited_by || 'Jemand')}</b> lädt dich in den Clan <b>„${esc(i.clan_name)}“</b> ein.</div>
            ${i.description ? `<div class="ibx-card-sub">${esc(i.description)}</div>` : ''}
            <div class="ibx-card-sub">${plural(i.member_count | 0, 'Mitglied', 'Mitglieder')}</div>
          </div>
        </div>
        <div class="ibx-card-actions">
          <button class="btn btn-primary" data-act="invite-accept" data-id="${esc(i.id)}" data-name="${esc(i.clan_name)}">${ic('check')}Annehmen</button>
          <button class="btn btn-ghost" data-act="invite-decline" data-id="${esc(i.id)}" data-name="${esc(i.clan_name)}">Ablehnen</button>
        </div>
      </article>`;
  }

  function suggestionHtml(s) {
    const m = s.meta || {};
    const own = ownNear(m.lat, m.lng);
    const bits = [m.category ? `${catIcon(m.category)} ${esc(m.category)}` : '', m.date ? 'besucht am ' + esc(fmtIso(m.date)) : '',
      m.photos ? `${ic('camera')}${m.photos}` : ''].filter(Boolean);
    return `
      <article class="ibx-card ibx-card-sugg">
        <div class="ibx-card-top">
          <span class="ibx-card-ic ibx-card-emoji" aria-hidden="true">${catIcon(m.category)}</span>
          <div class="ibx-card-text">
            <div class="ibx-card-kicker">Begleiter-Vorschlag · ${esc(fmtWhen(s.updated_at || s.created_at))}</div>
            <div><b>${esc(s.from_name)}</b> hat <b>„${esc(s.place_name)}“</b> eingetragen und dich als Begleiter genannt – in deine Liste übernehmen?</div>
            ${bits.length ? `<div class="ibx-card-sub ibx-meta">${bits.map(b => `<span class="ibx-meta-bit">${b}</span>`).join('<span aria-hidden="true">·</span>')}</div>` : ''}
            ${own ? `<div class="ibx-have">${ic('info')}<span>Du hast diesen Ort schon: <b>${esc(own.name)}</b></span>
              <button class="ibx-link" data-act="show-own" data-id="${esc(own.id)}">Ansehen</button></div>` : ''}
            ${m.photosOmitted ? `<div class="ibx-card-sub">Fotos waren zu groß und wurden nicht mitgeschickt.</div>` : ''}
          </div>
        </div>
        <div class="ibx-card-actions">
          <button class="btn ${own ? 'btn-secondary' : 'btn-primary'}" data-act="sugg-accept" data-id="${esc(s.id)}">${ic('plus')}${own ? 'Trotzdem übernehmen' : 'Übernehmen'}</button>
          <button class="btn btn-ghost" data-act="sugg-map" data-lat="${esc(m.lat)}" data-lng="${esc(m.lng)}" data-name="${esc(s.place_name)}">${ic('map')}Karte</button>
          <button class="btn btn-ghost" data-act="sugg-decline" data-id="${esc(s.id)}">Ablehnen</button>
        </div>
      </article>`;
  }

  /* ═════════ UNTERHALTUNG ═════════ */
  function openThread(partner) {
    S.view = 'thread';
    S.partner = { id: partner.id, username: partner.username || '', blocked: !!partner.blocked };
    S.messages = []; S.hasMore = false; S.threadError = '';
    if (S.open) renderAll();
    loadThread(partner.id);
  }

  function threadHtml() {
    if (S.threadError && !S.messages.length) return `<div class="ibx-error" role="alert">${esc(S.threadError)} <button class="ibx-link" data-act="reload-thread">Nochmal versuchen</button></div>`;
    if (S.loadingThread && !S.messages.length) return `<div class="ibx-empty"><span class="ibx-spinner" aria-hidden="true"></span>Lädt …</div>`;
    let html = '<div class="ibx-msgs" aria-live="polite">';
    if (S.hasMore) html += `<button class="ibx-more" data-act="older">Ältere Nachrichten laden</button>`;
    if (!S.messages.length) html += `<div class="ibx-empty ibx-empty-sm">Noch keine Nachrichten. Schreib die erste!</div>`;
    let lastDay = '';
    const lastMineRead = [...S.messages].reverse().find(m => m.mine);
    S.messages.forEach(m => {
      const dk = dayKey(new Date(m.created_at));
      if (dk !== lastDay) { html += `<div class="ibx-day"><span>${esc(fmtDay(m.created_at))}</span></div>`; lastDay = dk; }
      html += msgHtml(m, lastMineRead && lastMineRead.id === m.id);
    });
    html += '</div>';
    return html;
  }

  function msgHtml(m, isLastMine) {
    const att = m.kind === 'place' || m.kind === 'route' ? attHtml(m) : '';
    return `
      <div class="ibx-msg ${m.mine ? 'is-mine' : 'is-theirs'}" data-mid="${esc(m.id)}">
        <div class="ibx-bubble">
          ${att}
          ${m.body ? `<div class="ibx-text">${fmtBody(m.body)}</div>` : ''}
          <div class="ibx-msg-meta"><time>${esc(fmtTime(m.created_at))}</time>
            ${m.mine && isLastMine && m.read_at ? '<span class="ibx-read">· gelesen</span>' : ''}
            <button class="ibx-msg-del" data-act="delete-msg" data-id="${esc(m.id)}" title="Für mich löschen" aria-label="Nachricht für mich löschen">${ic('trash')}</button>
          </div>
        </div>
      </div>`;
  }

  function attHtml(m) {
    const a = m.att_meta || {};
    if (m.kind === 'place') {
      const own = !m.mine ? ownNear(a.lat, a.lng) : null;
      const st = a.status === 'visited' ? (a.revisit ? 'Besucht · will nochmal hin' : 'Besucht') : 'Auf der Merkliste';
      return `
        <div class="ibx-att">
          <div class="ibx-att-top"><span class="ibx-att-emoji" aria-hidden="true">${catIcon(a.category)}</span>
            <div class="ibx-att-text"><b>${esc(a.name || 'Ort')}</b>
              <span>${esc(a.category || '')}${a.category ? ' · ' : ''}${esc(st)}${a.photos ? ` · ${plural(a.photos | 0, 'Foto', 'Fotos')}` : ''}</span></div></div>
          ${own ? `<div class="ibx-have">${ic('info')}<span>Du hast diesen Ort schon: <b>${esc(own.name)}</b></span></div>` : ''}
          <div class="ibx-att-actions">
            <button class="btn btn-ghost btn-sm" data-act="att-map" data-id="${esc(m.id)}" data-lat="${esc(a.lat)}" data-lng="${esc(a.lng)}" data-name="${esc(a.name)}">${ic('map')}Auf Karte zeigen</button>
            ${!m.mine ? `<button class="btn btn-secondary btn-sm" data-act="att-take-place" data-id="${esc(m.id)}">${ic('plus')}In meine Liste übernehmen</button>` : ''}
          </div>
        </div>`;
    }
    const canSave = !m.mine && window.LPRoutes && typeof window.LPRoutes.save === 'function';
    const facts = [plural(a.stops | 0, 'Stopp', 'Stopps'), fmtKm(a.distanceKm), fmtDur(a.durationMin),
      a.date ? (a.status === 'done' ? 'gemacht am ' : 'geplant für ') + fmtIso(a.date) : ''].filter(Boolean);
    return `
      <div class="ibx-att">
        <div class="ibx-att-top"><span class="ibx-att-emoji ibx-att-route" aria-hidden="true">${ic('route')}</span>
          <div class="ibx-att-text"><b>${esc(a.name || 'Route')}</b>
            <span>${esc(facts.join(' · '))}</span>
            ${a.first ? `<span class="ibx-att-path">${esc(a.first)}${a.last && (a.stops | 0) > 1 ? ' → ' + esc(a.last) : ''}</span>` : ''}</div></div>
        <div class="ibx-att-stops" data-stops-for="${esc(m.id)}" hidden></div>
        <div class="ibx-att-actions">
          <button class="btn btn-ghost btn-sm" data-act="att-stops" data-id="${esc(m.id)}" aria-expanded="false">${ic('list')}Stopps</button>
          <button class="btn btn-ghost btn-sm" data-act="att-route-map" data-id="${esc(m.id)}">${ic('map')}Auf Karte zeigen</button>
          ${canSave ? `<button class="btn btn-secondary btn-sm" data-act="att-take-route" data-id="${esc(m.id)}">${ic('plus')}In meine Routen übernehmen</button>` : ''}
        </div>
      </div>`;
  }

  function renderReply(foot) {
    if (!S.partner) return;
    foot.hidden = false;
    if (S.partner.blocked) {
      foot.innerHTML = `<div class="ibx-blocked-note">${ic('block')}<span>Du hast <b>${esc(S.partner.username)}</b> blockiert.</span>
        <button class="btn btn-secondary btn-sm" data-act="unblock" data-id="${esc(S.partner.id)}" data-name="${esc(S.partner.username)}">Blockierung aufheben</button></div>`;
      return;
    }
    const draft = (S.drafts && S.drafts[S.partner.id]) || '';
    foot.innerHTML = `
      <div class="ibx-reply-err" role="alert" hidden></div>
      <div class="ibx-reply">
        <button class="ibx-icon-btn ibx-attach-btn" data-act="attach-in-thread" data-kind="place" aria-label="Ort anhängen" title="Ort anhängen">${ic('pin')}</button>
        <button class="ibx-icon-btn ibx-attach-btn" data-act="attach-in-thread" data-kind="route" aria-label="Route anhängen" title="Route anhängen">${ic('route')}</button>
        <label class="sr-only" for="ibxReply">Antwort an ${esc(S.partner.username)}</label>
        <textarea id="ibxReply" class="ibx-input ibx-reply-input" rows="1" maxlength="${MAX_BODY}" placeholder="Nachricht schreiben …">${esc(draft)}</textarea>
        <button class="btn btn-primary ibx-send" data-act="send-reply" aria-label="Senden" title="Senden (Enter)">${ic('send')}</button>
      </div>`;
    autoGrow(foot.querySelector('#ibxReply'));
  }

  function autoGrow(ta) { if (!ta) return; ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight + 2) + 'px'; }

  /* ═════════ NEUE NACHRICHT ═════════ */
  function newCompose(att) { S.compose = { to: '', body: '', att: att || null, error: '', picker: null, pickQ: '' }; }

  /* Auswahl-Liste: eigene Orte / gespeicherte Routen zum Anhängen */
  function pickerItems() {
    const c = S.compose, q = (c.pickQ || '').trim().toLowerCase();
    if (c.picker === 'place') {
      let list = [];
      try { list = typeof window.getPlaces === 'function' ? (window.getPlaces() || []) : []; } catch (e) { list = []; }
      list = list.filter(p => p && p.name && (!q || String(p.name).toLowerCase().includes(q)))
        .sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'));
      return list.slice(0, 60).map(p => `<button type="button" class="ibx-sug ibx-pick-item" data-act="pick-att" data-id="${esc(p.id)}">
        <span class="ibx-pick-emoji" aria-hidden="true">${catIcon(p.category)}</span><span>${esc(p.name)}</span>
        <small>${p.status === 'visited' ? (p.revisit ? 'Nochmal hin' : 'Besucht') : 'Merkliste'}</small></button>`).join('')
        || `<div class="ibx-pick-empty">${q ? 'Kein Ort gefunden.' : 'Du hast noch keine Orte eingetragen.'}</div>`;
    }
    let routes = [];
    try { routes = window.LPRoutes && typeof window.LPRoutes.list === 'function' ? window.LPRoutes.list() : []; } catch (e) { routes = []; }
    routes = routes.filter(r => r && (!q || String(r.name || '').toLowerCase().includes(q)));
    return routes.slice(0, 60).map(r => `<button type="button" class="ibx-sug ibx-pick-item" data-act="pick-att" data-id="${esc(r.id)}">
      ${ic('route')}<span>${esc(r.name || 'Route')}</span><small>${plural((r.stops || []).length, 'Stopp', 'Stopps')}</small></button>`).join('')
      || `<div class="ibx-pick-empty">${q ? 'Keine Route gefunden.' : 'Du hast noch keine Routen gespeichert (Routenplaner → „Meine Routen“).'}</div>`;
  }
  function pickerHtml() {
    const c = S.compose;
    if (!c.picker) {
      return `<div class="ibx-att-add">
        <button type="button" class="btn btn-secondary btn-sm" data-act="picker" data-kind="place">${ic('pin')}Ort anhängen</button>
        <button type="button" class="btn btn-secondary btn-sm" data-act="picker" data-kind="route">${ic('route')}Route anhängen</button>
      </div>`;
    }
    return `<div class="ibx-picker">
      <div class="ibx-picker-head">
        <input id="ibxPickQ" class="ibx-input" type="search" value="${esc(c.pickQ || '')}" placeholder="${c.picker === 'place' ? 'Ort suchen …' : 'Route suchen …'}" autocomplete="off" />
        <button type="button" class="ibx-icon-btn ibx-icon-sm" data-act="picker-close" aria-label="Auswahl schließen" title="Schließen">${ic('x')}</button>
      </div>
      <div class="ibx-picker-list" id="ibxPickList">${pickerItems()}</div>
    </div>`;
  }

  function composeHtml() {
    if (!S.compose) newCompose();
    const c = S.compose, a = c.att;
    let attBox = a ? '' : pickerHtml();
    if (a) {
      const d = a.data || {};
      if (a.kind === 'place') {
        attBox = `
          <div class="ibx-att ibx-att-compose">
            <div class="ibx-att-top"><span class="ibx-att-emoji" aria-hidden="true">${catIcon(d.category)}</span>
              <div class="ibx-att-text"><b>${esc(d.name || 'Ort')}</b><span>Ort als Anhang</span></div>
              <button class="ibx-icon-btn ibx-icon-sm" data-act="att-remove" aria-label="Anhang entfernen" title="Anhang entfernen">${ic('x')}</button></div>
            ${a.photos ? (a.tooBig
              ? `<div class="ibx-card-sub ibx-warn">${ic('camera')}${a.photos === 1 ? 'Das Foto ist' : `Die ${a.photos} Fotos sind zusammen`} zu groß (max. 3 MB) – der Ort wird ohne Fotos gesendet.</div>`
              : `<label class="ibx-check"><input type="checkbox" id="ibxWithPhotos" ${a.withPhotos ? 'checked' : ''}/> ${plural(a.photos, 'Foto', 'Fotos')} mitsenden</label>`) : ''}
          </div>`;
      } else {
        attBox = `
          <div class="ibx-att ibx-att-compose">
            <div class="ibx-att-top"><span class="ibx-att-emoji ibx-att-route" aria-hidden="true">${ic('route')}</span>
              <div class="ibx-att-text"><b>${esc(d.name || 'Route')}</b><span>Route als Anhang · ${plural((d.stops || []).length, 'Stopp', 'Stopps')}</span></div>
              <button class="ibx-icon-btn ibx-icon-sm" data-act="att-remove" aria-label="Anhang entfernen" title="Anhang entfernen">${ic('x')}</button></div>
          </div>`;
      }
    }
    return `
      <form class="ibx-compose" data-form="compose" autocomplete="off" novalidate>
        <label class="ibx-label" for="ibxTo">An (Benutzername)</label>
        <div class="ibx-to-wrap">
          <input id="ibxTo" class="ibx-input" type="text" maxlength="40" value="${esc(c.to)}" placeholder="z. B. max_mustermann"
            role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ibxToList" spellcheck="false" autocapitalize="off" />
          <div class="ibx-suggest" id="ibxToList" role="listbox" hidden></div>
        </div>
        ${attBox}
        <label class="ibx-label" for="ibxBody">Nachricht${a ? ' (optional)' : ''}</label>
        <textarea id="ibxBody" class="ibx-input ibx-textarea" rows="5" maxlength="${MAX_BODY}" placeholder="${a ? 'Ein paar Worte dazu …' : 'Deine Nachricht …'}">${esc(c.body)}</textarea>
        <div class="ibx-compose-foot">
          <span class="ibx-chars" id="ibxChars">${c.body.length}/${MAX_BODY}</span>
          <div class="ibx-error ibx-inline-err" role="alert" ${c.error ? '' : 'hidden'}>${esc(c.error)}</div>
          <button type="submit" class="btn btn-primary" data-act="send-compose">${ic('send')}Senden</button>
        </div>
      </form>`;
  }

  let sugSeq = 0;
  async function updateSuggest(text) {
    const box = panel && panel.querySelector('#ibxToList');
    const input = panel && panel.querySelector('#ibxTo');
    if (!box || !input) return;
    const q = normName(text);
    if (q.length < 2) { closeSuggest(); return; }
    const seq = ++sugSeq;
    let names = [];
    try {
      names = window.LPClans && typeof window.LPClans.suggestUsernames === 'function'
        ? await window.LPClans.suggestUsernames(q)
        : await rpc('suggest_usernames', { p_query: q, p_clan: null });
    } catch (e) { names = []; }
    if (seq !== sugSeq || !S.open || S.view !== 'compose') return;
    names = (Array.isArray(names) ? names : []).filter(n => n && n !== S.username).slice(0, 8);
    if (!names.length) { closeSuggest(); return; }
    box.innerHTML = names.map((n, i) => `<button type="button" class="ibx-sug${i === 0 ? ' is-active' : ''}" role="option" data-act="pick-to" data-name="${esc(n)}"
      tabindex="-1">${ic('user')}<span>${esc(n)}</span></button>`).join('');
    box.hidden = false; input.setAttribute('aria-expanded', 'true');
  }
  function closeSuggest() {
    const box = panel && panel.querySelector('#ibxToList');
    if (box) { box.hidden = true; box.innerHTML = ''; }
    const input = panel && panel.querySelector('#ibxTo');
    if (input) input.setAttribute('aria-expanded', 'false');
  }

  function attachmentPayload(att) {
    if (!att) return null;
    if (att.kind === 'route') return att.data;
    const d = Object.assign({}, att.data);
    if (!att.withPhotos || att.tooBig) delete d.photos;
    return d;
  }

  async function sendCompose(btn) {
    const c = S.compose; if (!c) return;
    const to = normName(panel.querySelector('#ibxTo').value);
    const body = panel.querySelector('#ibxBody').value.trim();
    c.to = to; c.body = body;
    const fail = msg => { c.error = msg; const el = panel.querySelector('.ibx-inline-err'); if (el) { el.textContent = msg; el.hidden = !msg; } };
    if (!to) { fail('Bitte einen Benutzernamen eingeben.'); panel.querySelector('#ibxTo').focus(); return; }
    if (to === normName(S.username)) { fail('Du kannst dir nicht selbst schreiben.'); return; }
    if (!body && !c.att) { fail('Die Nachricht ist leer.'); panel.querySelector('#ibxBody').focus(); return; }
    if (body.length > MAX_BODY) { fail(`Die Nachricht ist zu lang (max. ${MAX_BODY} Zeichen).`); return; }
    fail('');
    await busy(btn, async () => {
      try {
        const r = await rpc('inbox_send', { p_to: to, p_body: body, p_kind: c.att ? c.att.kind : 'text', p_attachment: attachmentPayload(c.att) });
        S.compose = null;
        if (S.drafts && r && r.partner_id) delete S.drafts[r.partner_id];
        hint(c.att ? 'Gesendet ✓' : 'Nachricht gesendet ✓');
        openThread({ id: r.partner_id, username: r.partner });
        loadList();
      } catch (e) { fail(errText(e)); }
    });
  }

  async function sendReply(btn) {
    const ta = panel.querySelector('#ibxReply'); if (!ta || !S.partner) return;
    const body = ta.value.trim();
    const errEl = panel.querySelector('.ibx-reply-err');
    const fail = msg => { if (errEl) { errEl.textContent = msg; errEl.hidden = !msg; } };
    if (!body) { ta.focus(); return; }
    if (body.length > MAX_BODY) { fail(`Die Nachricht ist zu lang (max. ${MAX_BODY} Zeichen).`); return; }
    fail('');
    await busy(btn, async () => {
      try {
        await rpc('inbox_send', { p_to: S.partner.username, p_body: body, p_kind: 'text', p_attachment: null });
        if (S.drafts) delete S.drafts[S.partner.id];
        const t = panel.querySelector('#ibxReply'); if (t) { t.value = ''; autoGrow(t); t.focus(); }
        await loadThread(S.partner.id, { keep: true });
        soon('list', loadList, 500);
      } catch (e) { fail(errText(e)); }
    });
  }

  /* ═════════ BLOCKIERTE ═════════ */
  function blockedHtml() {
    if (S.blocked == null) return `<div class="ibx-empty"><span class="ibx-spinner" aria-hidden="true"></span>Lädt …</div>`;
    if (!S.blocked.length) return `<div class="ibx-empty">${ic('block', 'ibx-empty-ic')}<b>Niemand blockiert</b>
      <span>Blockierte Personen können dir keine Nachrichten und keine Begleiter-Vorschläge mehr schicken. Blockieren kannst du in einer Unterhaltung.</span></div>`;
    return `<p class="ibx-intro">Diese Personen können dir keine Nachrichten und keine Begleiter-Vorschläge schicken.</p>
      <ul class="ibx-blocked">${S.blocked.map(b => `
        <li><span class="ibx-avatar" aria-hidden="true">${esc((b.username || '?').charAt(0).toUpperCase())}</span>
          <b>${esc(b.username)}</b>
          <button class="btn btn-secondary btn-sm" data-act="unblock" data-id="${esc(b.id)}" data-name="${esc(b.username)}">Blockierung aufheben</button></li>`).join('')}
      </ul>`;
  }
  async function loadBlocked() {
    S.blocked = null; renderBody();
    try { const r = await rpc('inbox_get_blocked'); S.blocked = Array.isArray(r) ? r : []; }
    catch (e) { S.blocked = []; hint(errText(e)); }
    if (S.open && S.view === 'blocked') renderBody();
  }

  /* ═════════ AKTIONEN ═════════ */
  async function busy(btn, fn) {
    if (btn) { if (btn.disabled) return; btn.disabled = true; btn.classList.add('is-busy'); }
    try { await fn(); }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('is-busy'); } }
  }

  function goList() {
    S.view = 'list'; S.partner = null; S.messages = []; closeSuggest();
    renderAll(); loadList();
  }

  async function onClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el || !panel.contains(el)) {
      if (!e.target.closest('.ibx-to-wrap')) closeSuggest();
      return;
    }
    const d = el.dataset;
    switch (d.act) {
      case 'close': closeInbox(); break;
      case 'back':
        if (S.view === 'thread' && S.partner) saveDraft();
        goList(); break;
      case 'tab': S.tab = d.tab; renderTabs(); renderBody(); break;
      case 'reload': S.loaded = false; renderBody(); loadList(); break;
      case 'reload-thread': if (S.partner) loadThread(S.partner.id); break;
      case 'compose':
        e.preventDefault(); newCompose(); S.view = 'compose'; renderAll();
        setTimeout(() => { const f = panel.querySelector('#ibxTo'); if (f) f.focus(); }, 20); break;
      case 'blocked': S.view = 'blocked'; renderAll(); loadBlocked(); break;
      case 'notice-x': S.notice = null; renderBody(); break;
      case 'open-clan':
        closeInbox();
        if (typeof window.openClans === 'function') window.openClans();
        break;
      case 'open-thread': openThread({ id: d.id, username: d.name, blocked: (S.convs.find(c => c.partner_id === d.id) || {}).blocked }); break;
      case 'older': if (S.partner && !S.loadingThread) { el.disabled = true; loadThread(S.partner.id, { older: true }); } break;

      case 'send-reply': sendReply(el); break;
      case 'send-compose': e.preventDefault(); sendCompose(el); break;
      case 'pick-to': {
        const input = panel.querySelector('#ibxTo');
        if (input) { input.value = d.name; S.compose && (S.compose.to = d.name); }
        closeSuggest();
        const b = panel.querySelector('#ibxBody'); if (b) b.focus();
        break;
      }
      case 'att-remove': if (S.compose) { S.compose.att = null; saveComposeFields(); renderBody(); } break;
      case 'picker':
        if (S.compose) {
          saveComposeFields(); S.compose.picker = d.kind; S.compose.pickQ = ''; renderBody();
          setTimeout(() => { const f = panel.querySelector('#ibxPickQ'); if (f) f.focus(); }, 20);
        }
        break;
      case 'picker-close': if (S.compose) { saveComposeFields(); S.compose.picker = null; renderBody(); } break;
      case 'pick-att': {
        const c = S.compose; if (!c) break;
        saveComposeFields();
        let att = null;
        if (c.picker === 'place') {
          let list = [];
          try { list = window.getPlaces() || []; } catch (err) { list = []; }
          att = placeAttachment(list.find(p => String(p.id) === String(d.id)));
        } else {
          att = routeAttachment(window.LPRoutes && window.LPRoutes.get(d.id));
          if (!att) hint('Die Route hat keine Stopps.');
        }
        if (att) { c.att = att; c.picker = null; c.pickQ = ''; renderBody(); }
        break;
      }
      case 'attach-in-thread':
        if (S.partner) {
          saveDraft();
          const draft = (S.drafts && S.drafts[S.partner.id]) || '';
          newCompose(); S.compose.to = S.partner.username; S.compose.body = draft; S.compose.picker = d.kind || null;
          S.view = 'compose'; renderAll();
          setTimeout(() => { const f = panel.querySelector('#ibxPickQ'); if (f) f.focus(); }, 20);
        }
        break;

      case 'delete-msg': {
        if (!confirm('Diese Nachricht für dich löschen? Die andere Person sieht sie weiterhin.')) return;
        await busy(el, async () => {
          try {
            await rpc('inbox_delete_message', { p_message: Number(d.id) });
            S.messages = S.messages.filter(m => String(m.id) !== String(d.id));
            renderBody(); soon('list', loadList, 300);
          } catch (err) { hint(errText(err)); }
        });
        break;
      }
      case 'delete-conv': {
        const name = S.partner ? S.partner.username : '';
        if (!confirm(`Die ganze Unterhaltung mit ${name} für dich löschen? ${name} sieht sie weiterhin.`)) return;
        await busy(el, async () => {
          try { await rpc('inbox_delete_conversation', { p_user: d.id }); hint('Unterhaltung gelöscht'); goList(); }
          catch (err) { hint(errText(err)); }
        });
        break;
      }
      case 'block': {
        if (!confirm(`${d.name} blockieren?\n${d.name} kann dir dann keine Nachrichten und keine Begleiter-Vorschläge mehr schicken. Du kannst das jederzeit wieder aufheben.`)) return;
        await busy(el, async () => {
          try {
            await rpc('inbox_block', { p_user: d.id });
            if (S.partner && S.partner.id === d.id) S.partner.blocked = true;
            hint(`${d.name} ist blockiert`);
            renderAll(); refreshSummary();
          } catch (err) { hint(errText(err)); }
        });
        break;
      }
      case 'unblock': {
        await busy(el, async () => {
          try {
            await rpc('inbox_unblock', { p_user: d.id });
            if (S.partner && S.partner.id === d.id) S.partner.blocked = false;
            hint(`Blockierung von ${d.name} aufgehoben`);
            if (S.view === 'blocked') loadBlocked(); else renderAll();
            refreshSummary();
          } catch (err) { hint(errText(err)); }
        });
        break;
      }

      case 'invite-accept':
        await busy(el, async () => {
          try {
            const clanId = await rpc('respond_invite', { p_invite: d.id, p_accept: true });
            S.notice = { text: `Du bist jetzt im Clan „${d.name}“.`, clanId };
            hint('Willkommen im Clan ✓');
            clansChanged(clanId, true);
            await loadList();
          } catch (err) { hint(errText(err)); }
        });
        break;
      case 'invite-decline':
        if (!confirm(`Einladung in den Clan „${d.name}“ ablehnen?`)) return;
        await busy(el, async () => {
          try {
            await rpc('respond_invite', { p_invite: d.id, p_accept: false });
            clansChanged(null, false);
            await loadList();
          } catch (err) { hint(errText(err)); }
        });
        break;

      case 'sugg-accept': await busy(el, () => takeSuggestion(d.id)); break;
      case 'sugg-decline':
        if (!confirm('Vorschlag ablehnen? Er wird entfernt und kommt für diesen Ort nicht wieder.')) return;
        await busy(el, async () => {
          try { await rpc('inbox_respond_suggestion', { p_id: d.id, p_accept: false }); await loadList(); }
          catch (err) { hint(errText(err)); }
        });
        break;
      case 'sugg-map': case 'att-map': showPointOnMap(Number(d.lat), Number(d.lng), d.name); break;
      case 'show-own':
        closeInbox();
        if (typeof window.openDetail === 'function') window.openDetail(d.id);
        else if (typeof openDetail === 'function') openDetail(d.id);
        break;

      case 'att-take-place': await busy(el, () => takePlaceFromMessage(Number(d.id))); break;
      case 'att-stops': await busy(el, () => toggleStops(el, Number(d.id))); break;
      case 'att-route-map': await busy(el, () => showRouteFromMessage(Number(d.id))); break;
      case 'att-take-route': await busy(el, () => takeRouteFromMessage(Number(d.id))); break;
    }
  }

  function saveDraft() {
    const ta = panel && panel.querySelector('#ibxReply');
    if (!ta || !S.partner) return;
    S.drafts = S.drafts || {};
    if (ta.value.trim()) S.drafts[S.partner.id] = ta.value; else delete S.drafts[S.partner.id];
  }
  function saveComposeFields() {
    if (!S.compose || !panel) return;
    const t = panel.querySelector('#ibxTo'), b = panel.querySelector('#ibxBody');
    if (t) S.compose.to = t.value; if (b) S.compose.body = b.value;
  }

  function onInput(e) {
    const t = e.target;
    if (t.id === 'ibxTo') { if (S.compose) S.compose.to = t.value; soon('sug', () => updateSuggest(t.value), 200); }
    else if (t.id === 'ibxBody') {
      if (S.compose) S.compose.body = t.value;
      const c = panel.querySelector('#ibxChars'); if (c) c.textContent = `${t.value.length}/${MAX_BODY}`;
    } else if (t.id === 'ibxReply') autoGrow(t);
    else if (t.id === 'ibxPickQ' && S.compose) {
      S.compose.pickQ = t.value;
      const l = panel.querySelector('#ibxPickList'); if (l) l.innerHTML = pickerItems();
    }
  }
  function onChange(e) {
    if (e.target.id === 'ibxWithPhotos' && S.compose && S.compose.att) S.compose.att.withPhotos = !!e.target.checked;
  }
  function onKey(e) {
    const t = e.target;
    if (t.id === 'ibxReply' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault(); sendReply(panel.querySelector('[data-act="send-reply"]')); return;
    }
    if (t.id === 'ibxTo') {
      const box = panel.querySelector('#ibxToList');
      const opts = box && !box.hidden ? [...box.querySelectorAll('.ibx-sug')] : [];
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opts.length) {
        e.preventDefault();
        let i = opts.findIndex(o => o.classList.contains('is-active'));
        opts.forEach(o => o.classList.remove('is-active'));
        i = e.key === 'ArrowDown' ? (i + 1) % opts.length : (i - 1 + opts.length) % opts.length;
        opts[i].classList.add('is-active');
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const act = opts.find(o => o.classList.contains('is-active'));
        if (act) { t.value = act.dataset.name; if (S.compose) S.compose.to = act.dataset.name; }
        closeSuggest();
        const b = panel.querySelector('#ibxBody'); if (b) b.focus();
        return;
      }
      if (e.key === 'Escape' && box && !box.hidden) { e.preventDefault(); e.stopPropagation(); closeSuggest(); return; }
    }
    if (t.id === 'ibxPickQ') {
      if (e.key === 'Enter') { e.preventDefault(); const first = panel.querySelector('#ibxPickList [data-act="pick-att"]'); if (first) first.click(); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); saveComposeFields(); S.compose.picker = null; renderBody(); return; }
    }
    if (t.id === 'ibxBody' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault(); sendCompose(panel.querySelector('[data-act="send-compose"]'));
    }
  }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !S.open || e.defaultPrevented) return;
    // Andere Fenster darüber (Login, Formular) zuerst schließen lassen
    const auth = document.getElementById('authScreen');
    if (auth && auth.style.display === 'flex') return;
    closeInbox();
  });
  // Formular abschicken (Enter im Formular)
  document.addEventListener('submit', e => {
    if (!panel || !panel.contains(e.target)) return;
    e.preventDefault(); sendCompose(panel.querySelector('[data-act="send-compose"]'));
  });

  function clansChanged(clanId, accepted) {
    try { window.dispatchEvent(new CustomEvent('lp:clans-changed', { detail: { clanId: clanId || null, accepted: !!accepted, fromInbox: true } })); }
    catch (e) { console.warn('lp:clans-changed:', e); }
    try { if (window.LPClans && typeof window.LPClans.refresh === 'function') window.LPClans.refresh(); } catch (e) { /* egal */ }
  }

  /* ═════════ ORTE / ROUTEN ÜBERNEHMEN ═════════ */
  function canPrefill() {
    if (typeof window.openAddModalPrefilled === 'function') return true;
    hint('Übernehmen ist gerade nicht verfügbar.');
    return false;
  }
  function confirmIfOwn(lat, lng) {
    const own = ownNear(lat, lng);
    return !own || confirm(`Du hast in der Nähe schon „${own.name}“.\nTrotzdem als neuen Ort übernehmen?`);
  }

  async function takeSuggestion(id) {
    if (!canPrefill()) return;
    let r;
    try { r = await rpc('inbox_get_suggestion', { p_id: id }); }
    catch (e) { hint(errText(e)); return; }
    if (!r || !r.data || !r.data.name) { hint('Dieser Vorschlag ist nicht mehr verfügbar.'); loadList(); return; }
    const d = r.data;
    if (!confirmIfOwn(d.lat, d.lng)) return;
    const me = normName(S.username);
    const from = normName(r.from_name);
    const others = (Array.isArray(d.companions) ? d.companions : []).map(normName).filter(n => n && n !== me && n !== from);
    const copy = {
      name: d.name, category: d.category, lat: d.lat, lng: d.lng,
      status: 'visited', date: d.date || '', difficulty: d.difficulty, condition: d.condition,
      danger: d.danger || '', note: d.note || '', photos: Array.isArray(d.photos) ? d.photos : [],
      visitedWith: 'friends',
      companions: [from].concat(others).filter(Boolean),
      companionNames: Array.isArray(d.companionNames) ? d.companionNames : [],
    };
    watchModal();
    S.pendingAccept = { id, lat: Number(d.lat), lng: Number(d.lng), at: Date.now(), seenOpen: false };
    closeInbox();
    const ok = window.openAddModalPrefilled(copy, { title: 'Ort übernehmen' });
    if (ok === false) { S.pendingAccept = null; return; }
    if (d.photosOmitted) hint('Fotos waren zu groß und wurden nicht mitgeschickt.');
  }

  async function getAttachment(id) {
    try {
      const r = await rpc('inbox_get_attachment', { p_message: id });
      if (!r || !r.data) { hint('Der Anhang ist nicht mehr verfügbar.'); return null; }
      return r;
    } catch (e) { hint(errText(e)); return null; }
  }

  async function takePlaceFromMessage(id) {
    if (!canPrefill()) return;
    const r = await getAttachment(id); if (!r) return;
    const d = r.data;
    if (!confirmIfOwn(d.lat, d.lng)) return;
    // Persönliche Angaben der anderen Person (Besuch, Begleitung, Termin) nicht übernehmen
    const copy = {
      name: d.name, category: d.category, lat: d.lat, lng: d.lng, status: 'wishlist',
      difficulty: d.difficulty, condition: d.condition, danger: d.danger || '', note: d.note || '',
      photos: Array.isArray(d.photos) ? d.photos : [],
    };
    closeInbox();
    window.openAddModalPrefilled(copy, { title: 'Ort übernehmen' });
  }

  async function toggleStops(btn, id) {
    const box = panel.querySelector(`[data-stops-for="${CSS.escape(String(id))}"]`);
    if (!box) return;
    if (!box.hidden) { box.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
    if (!box.dataset.loaded) {
      const r = await getAttachment(id); if (!r) return;
      const stops = Array.isArray(r.data.stops) ? r.data.stops : [];
      box.innerHTML = `<ol class="ibx-stops">${stops.map(s => `<li>${esc(s.name)}</li>`).join('')}</ol>`;
      box.dataset.loaded = '1';
    }
    box.hidden = false; btn.setAttribute('aria-expanded', 'true');
  }

  async function showRouteFromMessage(id) {
    const r = await getAttachment(id); if (!r) return;
    const stops = (Array.isArray(r.data.stops) ? r.data.stops : []).filter(s => isFinite(s.lat) && isFinite(s.lng));
    if (!stops.length || !hasMap()) return;
    closeInbox();
    clearTempLayer();
    const pts = stops.map(s => [Number(s.lat), Number(s.lng)]);
    const g = L.layerGroup();
    if (pts.length > 1) L.polyline(pts, { color: '#c8a96e', weight: 3, opacity: 0.85, dashArray: '6 8' }).addTo(g);
    stops.forEach((s, i) => {
      L.circleMarker(pts[i], { radius: 9, color: '#141210', weight: 2, fillColor: i === 0 ? '#5fa877' : i === stops.length - 1 ? '#e05c3a' : '#c8a96e', fillOpacity: 1 })
        .bindTooltip(`${i + 1}. ${esc(s.name)}`, { direction: 'top' }).addTo(g);
    });
    g.addTo(map); S.tempLayer = g;
    try { if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(0.2)); else map.setView(pts[0], 15); } catch (e) { /* egal */ }
    hint(`Route „${r.data.name || 'Route'}“ (Luftlinie) – Klick auf die Karte blendet sie aus`);
    armTempClear();
  }

  async function takeRouteFromMessage(id) {
    if (!(window.LPRoutes && typeof window.LPRoutes.save === 'function')) { hint('Routen speichern ist gerade nicht verfügbar.'); return; }
    const r = await getAttachment(id); if (!r) return;
    const d = r.data;
    try {
      await window.LPRoutes.save({
        name: d.name || 'Route', status: 'planned', date: d.status === 'planned' && d.date ? d.date : null,
        stops: (d.stops || []).map(s => ({ name: s.name, lat: Number(s.lat), lng: Number(s.lng) })),
        distanceKm: d.distanceKm != null ? Number(d.distanceKm) : null,
        durationMin: d.durationMin != null ? Number(d.durationMin) : null,
      });
      hint(`Route „${d.name || 'Route'}“ in deine Routen übernommen ✓`);
    } catch (e) { hint('Route konnte nicht gespeichert werden: ' + errText(e)); }
  }

  function clearTempLayer() {
    if (S.tempLayer && hasMap()) { try { map.removeLayer(S.tempLayer); } catch (e) { /* egal */ } }
    S.tempLayer = null;
  }
  function armTempClear() {
    if (!hasMap()) return;
    setTimeout(() => map.once('click', clearTempLayer), 400);
  }

  function showPointOnMap(lat, lng, name) {
    if (!isFinite(lat) || !isFinite(lng) || !hasMap()) return;
    closeInbox();
    if (typeof closeDetail === 'function') { try { closeDetail(); } catch (e) { /* egal */ } }
    clearTempLayer();
    const g = L.layerGroup();
    L.circleMarker([lat, lng], { radius: 11, color: '#141210', weight: 3, fillColor: '#e05c3a', fillOpacity: 1 })
      .bindTooltip(esc(name || 'Ort'), { permanent: true, direction: 'top', offset: [0, -10], className: 'ibx-map-tip' }).addTo(g);
    g.addTo(map); S.tempLayer = g;
    try { map.flyTo([lat, lng], Math.max(map.getZoom(), 15), { duration: 0.8 }); } catch (e) { map.setView([lat, lng], 15); }
    armTempClear();
  }

  /* ═════════ TEILEN (Schnittstelle für app.js / route.js) ═════════ */
  function placeSize(obj) { try { return JSON.stringify(obj).length; } catch (e) { return Infinity; } }

  function placeAttachment(place) {
    if (!place || typeof place !== 'object' || !place.name) return null;
    const photos = (Array.isArray(place.photos) ? place.photos : []).filter(s => typeof s === 'string' && /^data:image\//i.test(s));
    // Begleiter/Persönliches anderer Leute nicht mitschicken
    const data = {
      name: place.name, category: place.category, lat: place.lat, lng: place.lng,
      status: place.status === 'visited' ? 'visited' : 'wishlist', revisit: place.revisit === true,
      date: place.date || null, difficulty: place.difficulty, condition: place.condition,
      danger: place.danger || '', note: place.note || '', photos,
    };
    const tooBig = photos.length > 0 && placeSize(data) > MAX_ATTACH;
    return { kind: 'place', data, photos: photos.length, withPhotos: photos.length > 0 && !tooBig, tooBig };
  }

  function routeAttachment(route) {
    if (!route || typeof route !== 'object') return null;
    const stops = (Array.isArray(route.stops) ? route.stops : [])
      .filter(s => s && isFinite(Number(s.lat)) && isFinite(Number(s.lng)))
      .slice(0, 50).map(s => ({ name: String(s.name || 'Stopp').slice(0, 120), lat: Number(s.lat), lng: Number(s.lng) }));
    if (!stops.length) return null;
    const data = {
      name: route.name || 'Route', status: route.status === 'done' ? 'done' : 'planned', date: route.date || null,
      stops, distanceKm: route.distanceKm != null ? Number(route.distanceKm) : null,
      durationMin: route.durationMin != null ? Number(route.durationMin) : null,
    };
    return { kind: 'route', data };
  }

  function sharePlace(place) {
    if (isPreview() || !window._currentUser) {
      if (typeof requireLogin === 'function') requireLogin('Melde dich an, um Orte zu teilen.');
      return false;
    }
    const att = placeAttachment(place);
    if (!att) return false;
    newCompose(att);
    return openInbox({ view: 'compose' });
  }

  function shareRoute(route) {
    if (isPreview() || !window._currentUser) {
      if (typeof requireLogin === 'function') requireLogin('Melde dich an, um Routen zu teilen.');
      return false;
    }
    const att = routeAttachment(route);
    if (!att) { hint('Die Route hat keine Stopps.'); return false; }
    newCompose(att);
    return openInbox({ view: 'compose' });
  }

  /* ═════════ BEGLEITER-VORSCHLÄGE SENDEN (nach dem Speichern eines Ortes) ═════════ */
  // Bekannte Account-Begleiter pro Ort (um beim Bearbeiten nur bei NEUEN Begleitern zu senden)
  function companionSet(p, me) {
    if (!p || p.status !== 'visited') return new Set();
    return new Set((Array.isArray(p.companions) ? p.companions : []).map(normName).filter(n => n && n !== me));
  }
  function snapshotCompanions() {
    S.knownCompanions = new Map();
    if (!S.uid) return;
    let list = [];
    try { list = typeof window.getPlaces === 'function' ? window.getPlaces() : (typeof places !== 'undefined' ? places : []); }
    catch (e) { list = []; }
    const me = normName(S.username);
    (Array.isArray(list) ? list : []).forEach(p => { if (p && p.id != null) S.knownCompanions.set(String(p.id), companionSet(p, me)); });
  }

  // Übernommener Vorschlag: Formular ohne Speichern geschlossen → Vormerkung verwerfen.
  // (app.js meldet lp:place-saved VOR dem Schließen, ein echtes Speichern wird also vorher erkannt.)
  let modalObserver = null;
  function watchModal() {
    if (modalObserver) return;
    const mb = document.getElementById('modalBackdrop');
    if (!mb || typeof MutationObserver !== 'function') return;
    modalObserver = new MutationObserver(() => {
      const pa = S.pendingAccept;
      if (!pa) return;
      if (mb.classList.contains('open')) pa.seenOpen = true;
      else if (pa.seenOpen) S.pendingAccept = null;
    });
    modalObserver.observe(mb, { attributes: true, attributeFilter: ['class'] });
  }

  async function onPlaceSaved(e) {
    const det = (e && e.detail) || {};
    const p = det.place;
    if (!S.uid || !p || isPreview()) return;
    // 1) Wurde gerade ein Vorschlag übernommen? → als angenommen markieren
    const pa = S.pendingAccept;
    if (pa && det.isNew && Date.now() - pa.at < 6 * 3600 * 1000
        && isFinite(Number(p.lat)) && distM(pa.lat, pa.lng, Number(p.lat), Number(p.lng)) < 1000) {
      S.pendingAccept = null;
      rpc('inbox_respond_suggestion', { p_id: pa.id, p_accept: true })
        .then(() => { refreshSummary(); if (S.open && S.view === 'list') loadList(); })
        .catch(err => console.warn('Vorschlag konnte nicht als übernommen markiert werden:', err));
    }
    // 2) Begleiter-Accounts benachrichtigen (Server: einmal pro Ort und Person, Blockierungen, Rate-Limit).
    //    Nur bei neuem Ort oder neu hinzugekommenen Account-Begleitern. Gesendet wird nur die Orts-ID –
    //    der Server liest die Daten (inkl. Fotos) selbst aus dem gespeicherten eigenen Ort.
    const me = normName(S.username);
    const comps = companionSet(p, me);
    const before = S.knownCompanions.get(String(p.id));
    S.knownCompanions.set(String(p.id), comps);
    if (p.status !== 'visited' || !comps.size || !p.id) return;
    if (!det.isNew && before && ![...comps].some(n => !before.has(n))) return;
    try {
      const r = await rpc('inbox_suggest_companions', { p_place: { id: String(p.id) } });
      const n = r && r.sent | 0;
      if (n > 0) hint(n === 1 ? 'Begleiter bekommt einen Vorschlag in der Inbox' : `${n} Begleiter bekommen einen Vorschlag in der Inbox`);
    } catch (err) {
      console.warn('Begleiter-Vorschlag fehlgeschlagen:', err);
      hint('Begleiter-Vorschlag nicht gesendet: ' + errText(err));
    }
  }

  /* ═════════ ECHTZEIT + ABFRAGE ═════════ */
  function subscribe() {
    unsubscribe();
    if (!S.uid || !window._sb || typeof window._sb.channel !== 'function') return;
    try {
      const ch = window._sb.channel('lp-inbox-' + Date.now().toString(36));
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_messages', filter: 'recipient=eq.' + S.uid }, p => onNewMessage(p.new));
      ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'dm_messages', filter: 'sender=eq.' + S.uid }, p => onReadUpdate(p.new));
      const inv = { schema: 'public', table: 'clan_invites', filter: 'invited_user=eq.' + S.uid };
      ch.on('postgres_changes', Object.assign({ event: 'INSERT' }, inv), () => soon('sum', onSomethingNew, 300));
      ch.on('postgres_changes', Object.assign({ event: 'UPDATE' }, inv), () => soon('sum', onSomethingNew, 300));
      ch.subscribe();
      S.channel = ch;
    } catch (e) { console.warn('Inbox-Echtzeit nicht verfügbar:', e); }
  }
  function unsubscribe() {
    if (S.channel && window._sb) { try { window._sb.removeChannel(S.channel); } catch (e) { /* egal */ } }
    S.channel = null;
  }
  function onSomethingNew() {
    refreshSummary();
    if (S.open && S.view === 'list') loadList();
  }
  function onNewMessage(row) {
    if (!row || !S.uid) return;
    if (S.open && S.view === 'thread' && S.partner && S.partner.id === row.sender) {
      soon('thread', () => loadThread(S.partner.id, { keep: true }), 150);
    }
    soon('sum', onSomethingNew, 300);
  }
  function onReadUpdate(row) {
    if (!row || !S.open || S.view !== 'thread' || !S.partner || S.partner.id !== row.recipient) return;
    const m = S.messages.find(x => String(x.id) === String(row.id));
    if (m && row.read_at && !m.read_at) { m.read_at = row.read_at; soon('rerender', () => { if (S.view === 'thread') rerenderThreadKeepScroll(); }, 200); }
  }
  function rerenderThreadKeepScroll() {
    const list = panel.querySelector('.ibx-msgs');
    const top = list ? list.scrollTop : 0;
    saveDraft();
    const body = panel.querySelector('.ibx-body');
    body.innerHTML = threadHtml();
    const nl = panel.querySelector('.ibx-msgs'); if (nl) nl.scrollTop = top;
  }

  function startPolling() {
    stopPolling();
    S.poll = setInterval(() => {
      if (!S.uid || document.hidden) return;
      refreshSummary();
      if (S.open && S.view === 'list') loadList();
      if (S.open && S.view === 'thread' && S.partner) loadThread(S.partner.id, { keep: true });
    }, 30000);
  }
  function stopPolling() { if (S.poll) clearInterval(S.poll); S.poll = null; }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !S.uid) return;
    refreshSummary();
    if (S.open && S.view === 'thread' && S.partner) loadThread(S.partner.id, { keep: true });
  });

  /* ═════════ LOGIN / LOGOUT ═════════ */
  function start(user) {
    if (!user || !user.uid) return;
    if (S.uid === user.uid) return;
    stop();
    S.uid = user.uid; S.username = user.username || '';
    refreshSummary();
    snapshotCompanions();
    watchModal();
    subscribe();
    startPolling();
  }
  function stop() {
    unsubscribe(); stopPolling();
    if (S.open) closeInbox();
    clearTempLayer();
    Object.assign(S, {
      uid: null, username: null, view: 'list', tab: 'all',
      summary: { unread: 0, invites: 0, suggestions: 0 },
      convs: [], invites: [], suggestions: [], loaded: false, listError: '',
      partner: null, messages: [], compose: null, blocked: [], notice: null, pendingAccept: null, drafts: {},
      knownCompanions: new Map(),
    });
    updateBadge();
  }
  function onAuth(user) { if (user && user.uid) start(user); else stop(); }

  window.addEventListener('lp:auth', e => onAuth(e.detail && e.detail.user));
  window.addEventListener('lp:place-saved', onPlaceSaved);
  window.addEventListener('lp:places-loaded', () => { if (S.uid) snapshotCompanions(); });
  // Vorschau / Lobby: offenes Fenster schließen
  window.addEventListener('lp:view', e => { if (S.open && (isPreview() || (e.detail && e.detail.view !== 'app'))) closeInbox(); });
  // Clans-Teil hat etwas geändert (z. B. Einladung dort beantwortet) → Zähler neu
  window.addEventListener('lp:clans-changed', e => { if (!(e.detail && e.detail.fromInbox)) soon('sum', onSomethingNew, 300); });

  /* ═════════ START ═════════ */
  // Falls der Login schon vor dem Laden dieser Datei fertig war (lp:auth kam zu früh)
  if (window._currentUser && window._currentUser.uid && !isPreview()) start(window._currentUser);
  updateBadge();

  window.openInbox = function () { return openInbox(); };
  window.LPInbox = {
    open: () => openInbox(),
    sharePlace,
    shareRoute,
    refresh: () => { refreshSummary(); if (S.open && S.view === 'list') loadList(); },
  };
})();
