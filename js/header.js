'use strict';
// ── KOPFLEISTE: Menü „Mehr“, Suchmodus am Handy, Seitenleiste am PC ein-/ausklappen ──
// Das Aussehen je Bildschirmbreite steht in css/header.css (nur CSS, keine Messung).
// Dieses Skript macht nur das Verhalten: Menü öffnen/schließen (Klick außerhalb, Esc, Pfeiltasten),
// Menüpunkte an die vorhandenen Funktionen weiterleiten, Suchfeld über der Kopfzeile (Handy),
// Beschriftungen (Hell/Dunkel, Benutzername, Clan-Zähler) im Menü aktuell halten.
// Wird zuletzt geladen (nach clans.js, calendar.js, inbox.js).
(function () {
  const $ = (id) => document.getElementById(id);
  const header = $('appHeader');
  const btn = $('hdMoreBtn');
  const menu = $('hdMenu');
  if (!header || !btn || !menu) return;

  const isPhone = () => window.matchMedia('(max-width: 768px)').matches;

  // Höhe der Kopfleiste als Variable (für das fest verankerte Kartensprache-Fenster)
  function updateBottom() {
    document.documentElement.style.setProperty('--hd-bottom', Math.round(header.getBoundingClientRect().bottom) + 'px');
  }

  // ═════════ MENÜ ═════════
  const items = () => [...menu.querySelectorAll('.hd-mi, .hd-mi-seg button')].filter(el => el.offsetParent !== null && !el.disabled);
  function openMenu(focusFirst) {
    updateBottom();
    if (window.MapLayers && MapLayers.closeOptions) MapLayers.closeOptions();
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('active');
    if (focusFirst) { const f = items()[0]; if (f) f.focus(); }
  }
  function closeMenu(restoreFocus) {
    if (menu.hidden) return;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    btn.classList.remove('active');
    if (restoreFocus) btn.focus();
  }
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menu.hidden) openMenu(e.detail === 0); else closeMenu(false);
  });
  document.addEventListener('click', (e) => { if (!menu.hidden && !e.target.closest('#hdMoreWrap')) closeMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (menu.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const list = items();
    if (!list.length) return;
    e.preventDefault();
    let i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') i = i < list.length - 1 ? i + 1 : 0;
    else if (e.key === 'ArrowUp') i = i > 0 ? i - 1 : list.length - 1;
    else i = e.key === 'Home' ? 0 : list.length - 1;
    list[i].focus();
  });
  menu.addEventListener('focusout', (e) => {
    // Tab aus dem Menü heraus schließt es
    if (!e.relatedTarget || !menu.contains(e.relatedTarget)) { if (e.relatedTarget !== btn) setTimeout(() => { if (!menu.contains(document.activeElement)) closeMenu(false); }, 0); }
  });
  window.addEventListener('lp:view', () => closeMenu(false));
  window.addEventListener('resize', () => { updateBottom(); if (!isPhone()) closeSearch(); });

  // ═════════ MENÜPUNKT „Fotos & Geräte“ (js/photosync.js) – nur eingeloggt ═════════
  // Wird hier per JS eingefügt (vor „Heller/Dunkler Modus“), damit index.html unverändert bleiben kann.
  (function addPhotosItem() {
    if (menu.querySelector('[data-hd="photos"]')) return;
    const b = document.createElement('button');
    b.className = 'hd-mi only-auth'; b.type = 'button';
    b.setAttribute('role', 'menuitem'); b.dataset.hd = 'photos';
    b.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-8 8"/></svg>'
      + '<span>Fotos &amp; Geräte</span><i class="hd-mi-count" id="hdPhotosCount" hidden></i>';
    const before = menu.querySelector('[data-hd="theme"]');
    menu.insertBefore(b, before || null);
  })();
  // Punkt am Eintrag, solange die Geräte-Frage offen ist
  function updatePhotosCount() {
    const c = $('hdPhotosCount'); if (!c) return;
    let ask = false;
    try { ask = !!(window.PhotoSync && window.PhotoSync.devicePrompt); } catch (e) { ask = false; }
    c.hidden = !ask; c.textContent = ask ? '1' : '';
  }
  window.addEventListener('lp:photosync', updatePhotosCount);

  // ═════════ MENÜPUNKTE ═════════
  const call = (name) => { if (typeof window[name] === 'function') window[name](); };
  const ACTIONS = {
    search: () => openSearch(),
    lang: () => setTimeout(() => { if (window.MapLayers) MapLayers.openOptions(); }, 0),
    route: () => call('openRoutePlanner'),
    clans: () => call('openClans'),
    calendar: () => call('openCalendar'),
    photos: () => { if (window.PhotoSync && typeof window.PhotoSync.openSettings === 'function') window.PhotoSync.openSettings(); },
    theme: () => call('toggleTheme'),
    tutorial: () => call('openTutorial'),
    logout: () => call('doLogout'),
  };
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-hd]');
    if (!b) return;
    e.stopPropagation();
    const act = b.dataset.hd;
    if (act === 'view') {
      if (window.MapLayers) MapLayers.setView(b.dataset.view);
      closeMenu(false);
      return;
    }
    closeMenu(act !== 'search');
    if (ACTIONS[act]) ACTIONS[act]();
  });

  // ═════════ SUCHMODUS (Handy) ═════════
  const input = $('citySearchInput');
  function openSearch() {
    header.classList.add('search-open');
    if (input) input.focus();
  }
  function closeSearch() {
    header.classList.remove('search-open');
  }
  const closeBtn = $('hdSearchClose');
  if (closeBtn) closeBtn.addEventListener('click', () => { closeSearch(); if (input) input.blur(); });
  if (input) {
    // nach der Auswahl eines Treffers (search.js ruft blur) oder Tippen daneben: wieder die normale Kopfzeile
    input.addEventListener('blur', () => {
      setTimeout(() => {
        const a = document.activeElement;
        if (a === input || (a && a.closest && a.closest('#hdControls'))) return;
        closeSearch();
      }, 200);
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && header.classList.contains('search-open')) closeSearch(); });
  }

  // ═════════ SEITENLEISTE AM PC ═════════
  // Am Handy schaltet toggleSidebar() (app.js) die Leiste; am PC klappen wir sie hiermit weg.
  const sbBtn = $('hdSidebarBtn');
  if (sbBtn) sbBtn.addEventListener('click', () => {
    if (isPhone()) return;
    document.body.classList.toggle('sb-collapsed');
    sbBtn.setAttribute('aria-pressed', document.body.classList.contains('sb-collapsed') ? 'true' : 'false');
    [60, 320].forEach(ms => setTimeout(() => { if (typeof map !== 'undefined' && map.invalidateSize) map.invalidateSize(); }, ms));
  });

  // ═════════ BESCHRIFTUNGEN IM MENÜ ═════════
  const ICO_MOON = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z"/></svg>';
  const ICO_SUN = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>';
  function updateTheme() {
    const light = document.documentElement.dataset.theme === 'light';
    $('hdThemeLabel').textContent = light ? 'Dunkler Modus' : 'Heller Modus';   // was ein Klick bewirkt
    $('hdThemeIco').innerHTML = light ? ICO_MOON : ICO_SUN;
  }
  window.addEventListener('lp:theme', updateTheme);
  updateTheme();

  const uname = $('headerUsername');
  function updateUser() {
    const t = uname ? uname.textContent : '';
    $('hdMenuUsername').textContent = t;
  }
  if (uname) { new MutationObserver(updateUser).observe(uname, { childList: true, characterData: true, subtree: true }); updateUser(); }

  // Clans-Zähler (ungelesene Nachrichten) – wenn der Knopf im Menü steckt, zeigt der Menü-Knopf einen Punkt
  const clansBtn = header.querySelector('.btn-clans');
  function updateClanCount() {
    const b = header.querySelector('.btn-clans .clan-badge');
    const n = b && !b.hidden ? b.textContent.trim() : '';
    const c = $('hdClansCount');
    c.hidden = !n; c.textContent = n;
    $('hdMoreDot').hidden = !n || !window.matchMedia('(max-width: 1023px)').matches;
  }
  if (clansBtn) new MutationObserver(updateClanCount).observe(clansBtn, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('resize', updateClanCount);
  updateClanCount();

  // Gäste: Menü „Anmelden“ ist als eigener Knopf immer sichtbar – hier nichts weiter nötig.
  updateBottom();
  if (window.ResizeObserver) new ResizeObserver(updateBottom).observe(header);
})();
