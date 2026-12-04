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
  };
  function ic(name, cls) { return `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`; }
  // Text sicher ausgeben (escHtml aus app.js; Attribute immer in doppelten Anführungszeichen)
  function esc(s) {
    s = s == null ? '' : String(s);
    return typeof escHtml === 'function' ? escHtml(s)
      : s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  const ROLE_LABEL = { leader: 'Anführer', vice: 'Vize-Anführer', member: 'Mitglied' };
  const ROLE_ICON = { leader: 'crown', vice: 'shield', member: 'user' };
  const LIST_LABEL = { visited: 'Gemeinsam besucht', wishlist: 'Wollen wir hin' };
  const SWATCHES = ['#c8a96e', '#e05c3a', '#5fa877', '#4f8bb8', '#9a7bd1', '#3fb5a8', '#e39a3b', '#d16a9c'];
  const DEFAULT_COLOR = '#c8a96e';
  const safeColor = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : DEFAULT_COLOR);
  const catIcon = cat => (typeof CATEGORY_ICONS !== 'undefined' && CATEGORY_ICONS[cat]) || '🏗️';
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
  };
  let overlay, panel, elHead, elTabs, elBody, elComposer, elSheet, elToast;

  const isMgr = () => !!(S.clan && (S.clan.my_role === 'leader' || S.clan.my_role === 'vice'));
  const isLeader = () => !!(S.clan && S.clan.my_role === 'leader');

  /* ═════════ HEADER-KNOPF ═════════ */
  function decorateButton() {
    document.querySelectorAll('.btn-clans').forEach(btn => {
      if (!btn.querySelector('.clan-btn-ic')) btn.insertAdjacentHTML('afterbegin', ic('users', 'clan-btn-ic'));
      if (!btn.querySelector('.clan-badge')) btn.insertAdjacentHTML('beforeend', '<span class="clan-badge" hidden></span>');
      btn.setAttribute('aria-label', 'Clans');
    });
  }
  function updateBadge() {
    let n = S.invites.length;
    S.clans.forEach(c => { if (!(S.open && S.view === 'clan' && S.clanId === c.id && S.tab === 'chat')) n += Number(c.unread) || 0; });
    document.querySelectorAll('.btn-clans .clan-badge').forEach(b => {
      b.hidden = !n;
      b.textContent = n > 99 ? '99+' : String(n);
    });
    document.querySelectorAll('.btn-clans').forEach(btn => {
      btn.title = n ? `Clans – ${S.invites.length ? S.invites.length + ' Einladung(en), ' : ''}${n - S.invites.length} neue Nachricht(en)` : 'Clans';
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

    const inv = S.invites.map(i => `
      <div class="clan-card clan-invite">
        <span class="clan-dot" style="--clan:${safeColor(i.clan_color)}" aria-hidden="true"></span>
        <div class="clan-card-main">
          <div class="clan-card-title">${esc(i.clan_name)}</div>
          <div class="clan-card-sub">Eingeladen von <b>${esc(i.invited_by)}</b> · ${Number(i.member_count) || 0} Mitglied${Number(i.member_count) === 1 ? '' : 'er'}</div>
          ${i.description ? `<div class="clan-card-desc">${esc(i.description)}</div>` : ''}
        </div>
        <div class="clan-card-actions">
          <button class="btn btn-primary btn-sm" data-act="invite-accept" data-id="${esc(i.id)}">${ic('check')}Annehmen</button>
          <button class="btn btn-ghost btn-sm" data-act="invite-decline" data-id="${esc(i.id)}">Ablehnen</button>
        </div>
      </div>`).join('');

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

    elBody.innerHTML = `
      <div class="clan-home">
        ${errorMsg ? `<div class="clan-alert">${esc(errorMsg)}</div>` : ''}
        ${S.invites.length ? `<section class="clan-section"><h3 class="clan-h3">${ic('mail')}Einladungen</h3>${inv}</section>` : ''}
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
        <section class="clan-section">
          <h3 class="clan-h3">${ic('plus')}Clan gründen</h3>
          <div class="clan-form">
            <label class="clan-label" for="clanNewName">Name</label>
            <input class="clan-input" id="clanNewName" maxlength="40" placeholder="z.B. Ruhrpott-Crew" autocomplete="off" />
            <label class="clan-label" for="clanNewDesc">Beschreibung <span class="clan-opt">(optional)</span></label>
            <textarea class="clan-input clan-textarea" id="clanNewDesc" maxlength="300" rows="2" placeholder="Worum geht's in eurem Clan?"></textarea>
            <span class="clan-label">Farbe (für die Karte)</span>
            ${swatchesHtml('clanNewColor', SWATCHES[(S.clans.length) % SWATCHES.length])}
            <button class="btn btn-primary" data-act="create-clan">${ic('plus')}Clan gründen</button>
            <p class="clan-note">Du wirst Anführer. Du kannst später Vize-Anführer ernennen und die Führung übergeben.</p>
          </div>
        </section>
        <section class="clan-section">
          <h3 class="clan-h3">${ic('link')}Mit Einladungslink beitreten</h3>
          <div class="clan-inline">
            <input class="clan-input" id="clanJoinCode" maxlength="300" placeholder="Link oder Code einfügen" autocomplete="off" />
            <button class="btn btn-secondary" data-act="join-code">Beitreten</button>
          </div>
        </section>
      </div>`;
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
    elHead.innerHTML = headHtml({ back: true, color: cl.color, eyebrow: ROLE_LABEL[cl.my_role || cl.role] ? 'Du bist ' + ROLE_LABEL[cl.my_role || cl.role] : 'Clan', title: cl.name || 'Clan' });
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
          ${placeCardHtml(p.place, key, { companions: p.companions })}
          ${m.body ? `<div class="clan-card-comment">${fmtBody(m.body)}</div>` : ''}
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
    const v = m.votes || { yes: 0, no: 0, mine: null, voters: [] };
    const yes = Number(v.yes) || 0, no = Number(v.no) || 0, total = yes + no;
    const status = p.status || 'open';
    const open = status === 'open';
    const key = reg('m' + m.id, p.place, p.source, S.clanId);
    const yesNames = (v.voters || []).filter(x => x.vote).map(x => esc(x.username)).join(', ');
    const noNames = (v.voters || []).filter(x => !x.vote).map(x => esc(x.username)).join(', ');
    let foot;
    if (open && isMgr()) {
      foot = `<div class="clan-poll-decide">
          <span>Du entscheidest:</span>
          <button class="btn btn-primary btn-sm" data-act="decide" data-id="${Number(m.id)}" data-v="1">${ic('check')}Annehmen</button>
          <button class="btn btn-danger btn-sm" data-act="decide" data-id="${Number(m.id)}" data-v="0">Ablehnen</button>
        </div>`;
    } else if (open) {
      foot = `<div class="clan-poll-note">Die Stimmen sind ein Meinungsbild – der Anführer entscheidet.</div>`;
    } else {
      foot = `<div class="clan-poll-result is-${status === 'accepted' ? 'yes' : 'no'}">
          ${ic(status === 'accepted' ? 'check' : 'x')}${status === 'accepted' ? 'Angenommen' : 'Abgelehnt'}${p.decided_by ? ' von ' + esc(p.decided_by) : ''}
          ${status === 'accepted' ? ' · steht auf „Wollen wir hin“' : ''}
        </div>`;
    }
    return `<div class="clan-bubble clan-poll is-${esc(status)}">
        <div class="clan-poll-q">${ic('poll')}${esc(m.body || 'Sollen wir dort hin?')}</div>
        ${placeCardHtml(p.place, key, {})}
        <div class="clan-votes">
          <button class="clan-vote is-yes ${v.mine === true ? 'is-on' : ''}" data-act="vote" data-id="${Number(m.id)}" data-v="1" ${open ? '' : 'disabled'} aria-pressed="${v.mine === true}">
            ${ic('thumbUp')}Ja <b>${yes}</b></button>
          <button class="clan-vote is-no ${v.mine === false ? 'is-on' : ''}" data-act="vote" data-id="${Number(m.id)}" data-v="0" ${open ? '' : 'disabled'} aria-pressed="${v.mine === false}">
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
    return `<button class="clan-place" data-act="show-place" data-key="${esc(key)}" title="Auf der Karte zeigen">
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
  function renderPlaces(list) {
    const items = (S.clan.places || []).filter(p => p.list === list);
    const intro = list === 'visited'
      ? 'Orte, die ihr zusammen besucht habt. Jeder im Clan kann einen besuchten Ort teilen.'
      : 'Orte, die ihr zusammen besuchen wollt. Vorschläge laufen über eine Umfrage im Chat – der Anführer (oder Vize) entscheidet.';
    const action = list === 'visited'
      ? `<button class="btn btn-secondary btn-sm" data-act="sheet-share" data-list="visited">${ic('plus')}Besuchten Ort teilen</button>`
      : `<button class="btn btn-secondary btn-sm" data-act="sheet-poll">${ic('poll')}Ort vorschlagen</button>`
        + (isMgr() ? `<button class="btn btn-ghost btn-sm" data-act="sheet-share" data-list="wishlist">${ic('plus')}Direkt hinzufügen</button>` : '');
    const own = new Set(ownPlaces().map(p => p.id));
    const cards = items.map(cp => {
      const key = reg('cp' + cp.id, cp.place, cp.source_place_id, S.clanId, { cpId: cp.id });
      const canRemove = isMgr() || cp.added_by_id === S.uid;
      const isOwn = cp.source_place_id && own.has(cp.source_place_id);
      return `<div class="clan-cp">
          ${placeCardHtml(cp.place, key, { companions: cp.companions })}
          <div class="clan-cp-foot">
            <span class="clan-cp-by">von ${esc(cp.added_by)} · ${esc(fmtDate(cp.created_at))}${isOwn ? ' · <span class="clan-chip-mini">dein Ort</span>' : ''}</span>
            <span class="clan-cp-actions">
              ${!isOwn ? `<button class="btn btn-ghost btn-sm" data-act="cp-adopt" data-key="${esc(key)}" title="In meine eigenen Orte übernehmen">${ic('download')}Übernehmen</button>` : ''}
              ${isMgr() && list === 'wishlist' ? `<button class="btn btn-ghost btn-sm" data-act="cp-move" data-id="${esc(cp.id)}" data-list="visited" title="Als gemeinsam besucht markieren">${ic('check')}Waren wir da</button>` : ''}
              ${isMgr() && list === 'visited' ? `<button class="btn btn-ghost btn-sm" data-act="cp-move" data-id="${esc(cp.id)}" data-list="wishlist" title="Zurück auf „Wollen wir hin“">${ic('bookmark')}Nochmal hin</button>` : ''}
              ${canRemove ? `<button class="btn btn-ghost btn-sm clan-danger-txt" data-act="cp-remove" data-id="${esc(cp.id)}" aria-label="Aus der Liste entfernen" title="Aus der Liste entfernen">${ic('trash')}</button>` : ''}
            </span>
          </div>
        </div>`;
    }).join('');
    elBody.innerHTML = `
      <div class="clan-places">
        <p class="clan-intro">${intro}</p>
        <div class="clan-row-tools">${action}<span class="clan-spacer"></span>${mapToggleHtml()}</div>
        ${items.length ? `<div class="clan-cp-list">${cards}</div>` : `
          <div class="clan-empty">
            <div class="clan-empty-ic">${ic(list === 'visited' ? 'check' : 'bookmark')}</div>
            <div class="clan-empty-title">${list === 'visited' ? 'Noch keine gemeinsamen Orte' : 'Noch nichts geplant'}</div>
            <p>${list === 'visited' ? 'Teile einen Ort, den ihr zusammen besucht habt.' : 'Schlag einen Ort vor – im Chat wird abgestimmt.'}</p>
          </div>`}
      </div>`;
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

  // Clan-Ort in die eigenen Orte übernehmen (als Merkliste, ohne Fotos)
  async function adoptPlace(key, btn) {
    const r = S.reg[key];
    if (!r || !r.place || typeof savePlaceToFirebase !== 'function' || typeof places === 'undefined') return;
    const p = r.place;
    if (!confirm(`„${p.name}“ in deine eigenen Orte übernehmen (als Merkliste)?`)) return;
    await busy(btn, async () => {
      const place = {
        id: 'p_' + Date.now(), name: String(p.name || 'Ort'), category: p.category || 'Sonstiges', status: 'wishlist',
        lat: Number(p.lat), lng: Number(p.lng), note: p.note || '', photos: [], fav: false,
        difficulty: Number(p.difficulty) || 1, danger: p.danger || '', date: '', condition: p.condition || 'Unbekannt',
      };
      places.push(place);
      if (typeof addMarker === 'function') addMarker(place);
      await savePlaceToFirebase(place);
      if (typeof renderSidebar === 'function') renderSidebar();
      toast('In deine Orte übernommen ✓');
    });
  }

  /* ═════════ MITGLIEDER ═════════ */
  function renderMembers() {
    const c = S.clan;
    const me = c.my_role;
    const members = c.members.map(m => {
      const self = m.user_id === S.uid;
      let actions = '';
      if (!self && me === 'leader') {
        actions += m.role === 'vice'
          ? `<button class="btn btn-ghost btn-sm" data-act="role" data-user="${esc(m.user_id)}" data-role="member">Vize entziehen</button>`
          : `<button class="btn btn-ghost btn-sm" data-act="role" data-user="${esc(m.user_id)}" data-role="vice">${ic('shield')}Zum Vize</button>`;
        actions += `<button class="btn btn-ghost btn-sm" data-act="role" data-user="${esc(m.user_id)}" data-role="leader">${ic('crown')}Führung übergeben</button>`;
      }
      if (!self && m.role !== 'leader' && (me === 'leader' || (me === 'vice' && m.role === 'member'))) {
        actions += `<button class="btn btn-ghost btn-sm clan-danger-txt" data-act="remove-member" data-user="${esc(m.user_id)}">Entfernen</button>`;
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

    const canInvite = !!c.invite_code;
    const link = canInvite ? inviteLink(c.invite_code) : '';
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
        ${canInvite ? `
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
          <p class="clan-note">Wer den Link hat, kann beitreten. ${isMgr() ? `<button class="clan-link-btn" data-act="new-link">${ic('refresh')}Neuen Link erzeugen</button> – der alte funktioniert dann nicht mehr.` : ''}</p>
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

  function inviteLink(code) { return location.origin + location.pathname + '?join=' + encodeURIComponent(code); }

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
            <input class="clan-input" id="clanSheetComment" maxlength="500" placeholder="z.B. War mega, nächstes Mal mit Stirnlampe" />` : ''}
          <p class="clan-note">Fotos werden nie mitgeschickt.${mode === 'poll' ? (mgr ? ' Als Anführer/Vize kannst du danach direkt annehmen.' : ' Der Anführer entscheidet, ob der Ort auf „Wollen wir hin“ kommt.') : ''}</p>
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
        <span class="clan-place-meta">${esc(p.category)} · ${p.status === 'wishlist' ? 'Merkliste' : 'Besucht'}</span></span>
      </button>`).join('');
  }

  function snapshot(p, withNote) {
    const s = { name: p.name, category: p.category, lat: p.lat, lng: p.lng, difficulty: p.difficulty, condition: p.condition, danger: p.danger, date: p.date, status: p.status };
    if (withNote && p.note) s.note = p.note;
    return s;
  }

  function pickOwn(id) {
    const p = ownPlaces().find(x => x.id === id);
    if (!p) return;
    const comps = p.visitedWith === 'friends' && Array.isArray(p.companions) ? p.companions : null;
    setPick(p, p.id, '', comps);
    if (S.sheetState && S.sheetState.mode === 'share' && S.sheetState.list === 'chat' && !S.sheetState.listTouched) {
      // Vorschlag passend zum Status des Ortes
      S.sheetState.list = p.status === 'wishlist' ? 'wishlist' : 'visited';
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
      if (S.mapOn) soon('map', loadMapPlaces, 400);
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

      case 'invite-accept':
        await busy(el, async () => {
          const clanId = await rpc('respond_invite', { p_invite: d.id, p_accept: true });
          toast('Willkommen im Clan ✓');
          await refreshOverview();
          openClan(clanId);
        });
        break;
      case 'invite-decline':
        if (!confirm('Einladung ablehnen?')) return;
        await busy(el, async () => { await rpc('respond_invite', { p_invite: d.id, p_accept: false }); await refreshOverview(); });
        break;

      case 'create-clan': {
        const name = panel.querySelector('#clanNewName').value.trim();
        if (name.length < 2) { toast('Der Name braucht mindestens 2 Zeichen.', 'error'); panel.querySelector('#clanNewName').focus(); return; }
        const desc = panel.querySelector('#clanNewDesc').value.trim();
        const col = (panel.querySelector('input[name="clanNewColor"]:checked') || {}).value || DEFAULT_COLOR;
        await busy(el, async () => {
          const id = await rpc('create_clan', { p_name: name, p_description: desc, p_color: col });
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
          toast('Willkommen im Clan ✓');
          await refreshOverview();
          openClan(id);
        });
        break;

      case 'send': sendMessage(el); break;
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
        if (!confirm(yes ? 'Ort annehmen? Er kommt auf „Wollen wir hin“.' : 'Vorschlag ablehnen?')) return;
        await busy(el, async () => {
          await rpc('decide_clan_poll', { p_message: Number(d.id), p_accept: yes });
          await fetchOne(Number(d.id));
          reloadClan(true);
          if (S.mapOn) soon('map', loadMapPlaces, 400);
        });
        break;
      }
      case 'del-msg':
        if (!confirm('Nachricht löschen?')) return;
        await busy(el, async () => { await rpc('delete_clan_message', { p_message: Number(d.id) }); await fetchOne(Number(d.id)); });
        break;
      case 'show-place': showPlace(d.key); break;

      case 'cp-move':
        await busy(el, async () => { await rpc('move_clan_place', { p_id: d.id, p_list: d.list }); await reloadClan(true); if (S.mapOn) soon('map', loadMapPlaces, 300); });
        break;
      case 'cp-remove':
        if (!confirm('Diesen Ort aus der Clan-Liste entfernen? (Deine eigenen Orte bleiben unverändert.)')) return;
        await busy(el, async () => { await rpc('remove_clan_place', { p_id: d.id }); await reloadClan(true); if (S.mapOn) soon('map', loadMapPlaces, 300); });
        break;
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
  }

  function onInput(e) {
    const t = e.target;
    if (t.id === 'clanInput') autoGrow(t);
    else if (t.id === 'clanInviteName') soon('suggest', () => updateSuggest(t), 250);
    else if (t.id === 'clanSheetFilter' && S.sheetState) { S.sheetState.filter = t.value.trim(); renderPickList(); }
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
    if (!map.hasLayer(S.mapLayer)) S.mapLayer.addTo(map);
  }

  function setMapOn(on) {
    S.mapOn = !!on;
    store.set('lp-clan-map', on ? '1' : '0');
    if (panel) panel.querySelectorAll('[data-act="map-toggle"]').forEach(cb => { cb.checked = S.mapOn; });
    if (S.mapOn) { loadMapPlaces(); toast('Clan-Orte werden auf der Karte gezeigt.'); }
    else if (S.mapLayer && hasMap()) map.removeLayer(S.mapLayer);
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
    }
  }

  function onVoteEvent(row) {
    if (!row || !S.open || S.view !== 'clan' || S.clanId !== row.clan_id || S.tab !== 'chat') return;
    soon('vote' + row.message_id, () => fetchOne(row.message_id), 250);
  }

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
    Object.keys(timers).forEach(k => clearTimeout(timers[k]));
    Object.assign(S, {
      uid: null, username: null, clans: [], invites: [], loaded: false,
      view: 'home', clanId: null, clan: null, tab: 'chat', messages: [], hasMore: false,
      mapLayer: null, tempMarker: null, reg: {}, slot: null,
    });
    if (elComposer) { elComposer.innerHTML = ''; elComposer.dataset.clan = ''; }
    updateBadge();
  }

  window.addEventListener('lp:auth', e => onAuth(e.detail && e.detail.user));
  function onAuth(u) {
    if (!u) { reset(); return; }
    if (S.uid === u.uid) { refreshOverview(); processPendingJoin(); return; }
    reset();
    S.uid = u.uid;
    S.username = u.username;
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
    const status = (place && place.status) || (typeof formStatus !== 'undefined' ? formStatus : 'visited');
    const st = {
      container, enabled: false, touched: false, note: false,
      clanId: S.clans.some(c => c.id === last) ? last : S.clans[0].id,
      list: status === 'wishlist' ? 'wishlist' : 'visited',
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
          <p class="clan-note">Geteilt wird ein Schnappschuss (Name, Kategorie, Standort, Schwierigkeit …) – ohne Fotos. Wird nach dem Speichern verschickt.</p>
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
    const slotEl = container.querySelector(".clan-slot");
    slotEl.addEventListener('change', ev => {
      const t = ev.target;
      if (t.dataset.slot === 'enabled') { st.enabled = t.checked; opts.hidden = !t.checked; }
      else if (t.dataset.slot === 'clan') { st.clanId = t.value; paint(); }
      else if (t.dataset.slot === 'note') st.note = t.checked;
    });
    slotEl.addEventListener('click', ev => {
      const b = ev.target.closest('[data-slot-list]');
      if (!b) return;
      ev.preventDefault();
      st.list = b.dataset.slotList; st.touched = true; paint();
    });
    paint();
  }

  // Statuswechsel im Formular → Vorschlag im Slot anpassen (solange nicht selbst gewählt)
  document.addEventListener('click', e => {
    const st = S.slot;
    if (!st || st.touched || !st.container.isConnected) return;
    const b = e.target.closest('#btnVisited, #btnWishlist');
    if (!b) return;
    st.list = b.id === 'btnWishlist' ? 'wishlist' : 'visited';
    st.container.querySelectorAll('[data-slot-list]').forEach(x => {
      x.classList.toggle('active', x.dataset.slotList === st.list);
      x.setAttribute('aria-checked', x.dataset.slotList === st.list);
    });
    const c = S.clans.find(x => x.id === st.clanId);
    const h = st.container.querySelector('[data-slot="hint"]');
    if (h) { h.textContent = st.list === 'wishlist' && c && c.role === 'member' ? 'Als Mitglied startet das eine Umfrage – der Anführer entscheidet.' : ''; h.hidden = !h.textContent; }
  });

  // onPlaceSaved(place): nach dem Speichern teilen, falls "Im Clan teilen" angehakt war
  async function onPlaceSaved(place) {
    const st = S.slot;
    S.slot = null;
    if (!st || !st.enabled || !st.clanId || !place || !S.uid) return null;
    const list = st.touched ? st.list : (place.status === 'wishlist' ? 'wishlist' : 'visited');
    const comps = place.visitedWith === 'friends' && Array.isArray(place.companions) ? place.companions : null;
    try {
      const res = await rpc('share_place_to_clan', {
        p_clan: st.clanId, p_place: snapshot(place, st.note), p_source: place.id || null,
        p_list: list === 'chat' ? null : list, p_companions: comps, p_comment: null,
      });
      store.set('lp-clan-last', st.clanId);
      const c = S.clans.find(x => x.id === st.clanId);
      hint(res && res.status === 'poll' ? `Umfrage in „${c ? c.name : 'Clan'}“ gestartet` : `In „${c ? c.name : 'Clan'}“ geteilt ✓`);
      if (S.mapOn) soon('map', loadMapPlaces, 500);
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
