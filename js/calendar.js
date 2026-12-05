'use strict';
// ── KALENDER (Update 4) ──
// window.openCalendar() öffnet ein eigenes Panel (Handy: Vollbild) mit Monatsansicht und Liste.
// Einträge: besuchte Orte am Besuchsdatum (date), geplante Orte am voraussichtlichen Besuchsdatum
// (plannedDate, nur solange auf der Merkliste) und gespeicherte Routen (window.LPRoutes.list()) an ihrem Datum.
// Baut sein DOM selbst. Nutzt aus app.js: getPlaces, openDetail, isPlaceVisited/isPlaceWishlist, isPlannedOverdue.
(function () {
  const KINDS = {
    visited:      { label: 'Orte besucht',   one: 'Besucht',        sym: '✔' },
    planned:      { label: 'Orte geplant',   one: 'Geplant',        sym: '📅' },
    routeDone:    { label: 'Routen gemacht', one: 'Route gemacht',  sym: '🏁' },
    routePlanned: { label: 'Routen geplant', one: 'Route geplant',  sym: '🚗' }
  };
  const KIND_ORDER = ['visited', 'planned', 'routeDone', 'routePlanned'];
  const CAT_ICONS = {
    'Fabrik':'🏭','Krankenhaus':'🏥','Schloss':'🏰','Hotel':'🏨','Gasthaus':'🍺','Haus':'🏠',
    'Kirche':'⛪','Schule':'🏫','Militär':'🪖','Bahnhof':'🚉','Freizeitpark':'🎢','Sonstiges':'🏗️'
  };
  const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const MOBILE_MQ = '(max-width: 768px)';

  const S = {
    built: false, open: false,
    view: null,                 // 'month' | 'list' – null = automatisch (Handy: Liste)
    month: null,                // Date am 1. des angezeigten Monats
    selected: null,             // 'YYYY-MM-DD'
    filters: { visited: true, planned: true, routeDone: true, routePlanned: true },
    lastFocus: null
  };
  let el = {};

  // ── Hilfen ──
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  const pad = n => String(n).padStart(2, '0');
  const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const isIso = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseIso(s));
  function parseIso(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  const today = () => isoOf(new Date());
  function dayDiff(iso) { return Math.round((parseIso(iso) - parseIso(today())) / 864e5); }
  function relLabel(iso) {
    const n = dayDiff(iso);
    if (n === 0) return 'heute';
    if (n === 1) return 'morgen';
    if (n === -1) return 'gestern';
    return n > 0 ? `in ${n} Tagen` : `vor ${-n} Tagen`;
  }
  function longDate(iso) {
    return parseIso(iso).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  function shortDate(iso) {
    return parseIso(iso).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  const isMobile = () => window.matchMedia(MOBILE_MQ).matches;
  const isLoggedIn = () => !!window._currentUser;
  const inPreview = () => typeof previewMode !== 'undefined' && previewMode;
  const currentView = () => S.view || (isMobile() ? 'list' : 'month');

  // ── Daten sammeln ──
  function getRoutes() {
    try {
      if (window.LPRoutes && typeof window.LPRoutes.list === 'function') {
        const r = window.LPRoutes.list();
        return Array.isArray(r) ? r : [];
      }
    } catch (e) { console.error('Kalender: Routen konnten nicht gelesen werden:', e); }
    return [];
  }
  function collectEntries() {
    const out = [];
    const list = typeof window.getPlaces === 'function' ? (window.getPlaces() || []) : [];
    const visitedFn = typeof window.isPlaceVisited === 'function' ? window.isPlaceVisited : p => p.status !== 'wishlist';
    const wishFn = typeof window.isPlaceWishlist === 'function' ? window.isPlaceWishlist
      : p => p.status === 'wishlist' || (p.status !== 'wishlist' && p.revisit === true);
    const t = today();
    list.forEach(p => {
      if (!p || !p.id) return;
      const base = { type: 'place', id: p.id, name: p.name || 'Ohne Namen', cat: p.category || 'Sonstiges' };
      if (visitedFn(p) && isIso(p.date)) out.push({ ...base, kind: 'visited', date: p.date });
      if (wishFn(p) && isIso(p.plannedDate)) {
        const overdue = typeof window.isPlannedOverdue === 'function' ? window.isPlannedOverdue(p) : p.plannedDate < t;
        out.push({ ...base, kind: 'planned', date: p.plannedDate, overdue: !!overdue });
      }
    });
    getRoutes().forEach(r => {
      if (!r || r.id == null || !isIso(r.date)) return;
      const done = r.status === 'done';
      out.push({
        type: 'route', id: r.id, name: r.name || 'Route', kind: done ? 'routeDone' : 'routePlanned', date: r.date,
        stops: Array.isArray(r.stops) ? r.stops.length : 0,
        km: Number(r.distanceKm) > 0 ? Number(r.distanceKm) : 0,
        overdue: !done && r.date < t
      });
    });
    out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1
      : KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || String(a.name).localeCompare(String(b.name), 'de'));
    return out;
  }
  const visibleEntries = all => all.filter(e => S.filters[e.kind]);

  // ── Aufbau ──
  function build() {
    if (S.built) return;
    const root = document.createElement('div');
    root.className = 'cal-backdrop';
    root.id = 'calendarOverlay';
    root.hidden = true;
    root.innerHTML = `
      <div class="cal-panel" role="dialog" aria-modal="true" aria-labelledby="calTitle">
        <div class="cal-head">
          <div class="cal-head-title">
            <span class="cal-eyebrow">Lostplaces</span>
            <h2 class="cal-title" id="calTitle">Kalender</h2>
          </div>
          <div class="cal-viewswitch" role="tablist" aria-label="Ansicht">
            <button type="button" class="cal-vs-btn" role="tab" data-view="month">Monat</button>
            <button type="button" class="cal-vs-btn" role="tab" data-view="list">Liste</button>
          </div>
          <button type="button" class="cal-close" data-act="close" aria-label="Kalender schließen" title="Schließen">
            <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="cal-guest" hidden></div>
        <div class="cal-filters" role="group" aria-label="Filter und Legende"></div>
        <div class="cal-body"></div>
      </div>`;
    document.body.appendChild(root);
    el = {
      root, panel: root.querySelector('.cal-panel'), body: root.querySelector('.cal-body'),
      filters: root.querySelector('.cal-filters'), guest: root.querySelector('.cal-guest'),
      close: root.querySelector('.cal-close'), vs: root.querySelectorAll('.cal-vs-btn')
    };
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    S.built = true;
  }

  // ── Zeichnen ──
  function render() {
    if (!S.built || !S.open) return;
    const all = collectEntries();
    const shown = visibleEntries(all);
    const view = currentView();
    el.vs.forEach(b => {
      const on = b.dataset.view === view;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    el.panel.classList.toggle('is-month', view === 'month');
    el.panel.classList.toggle('is-list', view === 'list');
    renderGuest();
    renderFilters(all);
    el.body.innerHTML = view === 'month' ? monthHtml(shown) : listHtml(shown, all.length);
  }

  function renderGuest() {
    if (isLoggedIn() && !inPreview()) { el.guest.hidden = true; el.guest.innerHTML = ''; return; }
    el.guest.hidden = false;
    el.guest.innerHTML = `<span>${inPreview() ? 'Vorschau mit Beispielorten.' : 'Du bist nicht angemeldet.'}
      Melde dich an, um deinen eigenen Kalender zu sehen.</span>
      <button type="button" class="btn btn-primary btn-sm" data-act="login">Anmelden</button>`;
  }

  function renderFilters(all) {
    const counts = {};
    KIND_ORDER.forEach(k => { counts[k] = 0; });
    all.forEach(e => { counts[e.kind]++; });
    el.filters.innerHTML = `<span class="cal-filters-label">Zeigen:</span>` + KIND_ORDER.map(k => {
      const on = S.filters[k];
      return `<button type="button" class="cal-chip k-${k}${on ? ' on' : ''}" data-act="filter" data-kind="${k}"
          role="checkbox" aria-checked="${on}" title="${esc(KINDS[k].label)} ${on ? 'ausblenden' : 'einblenden'}">
          <span class="cal-dot k-${k}" aria-hidden="true"></span><span class="cal-chip-sym" aria-hidden="true">${KINDS[k].sym}</span>
          <span>${esc(KINDS[k].label)}</span><span class="cal-chip-count">${counts[k]}</span></button>`;
    }).join('') + `<span class="cal-legend-overdue" title="Datum vorbei, aber noch nicht erledigt"><span class="cal-od-mark" aria-hidden="true"></span>überfällig</span>`;
  }

  function entryTitle(e) {
    return `${KINDS[e.kind].one}: ${e.name}${e.overdue ? ' (überfällig)' : ''}`;
  }
  function entrySub(e) {
    if (e.type === 'route') {
      const parts = [];
      if (e.stops) parts.push(`${e.stops} ${e.stops === 1 ? 'Stopp' : 'Stopps'}`);
      if (e.km) parts.push(`${e.km.toLocaleString('de-DE', { maximumFractionDigits: e.km < 10 ? 1 : 0 })} km`);
      return parts.join(' · ') || 'ohne Stopps';
    }
    return `${CAT_ICONS[e.cat] || CAT_ICONS.Sonstiges} ${e.cat}`;
  }
  // Kleiner Eintrag im Monatsraster
  function pillHtml(e) {
    return `<button type="button" class="cal-pill k-${e.kind}${e.overdue ? ' is-overdue' : ''}" data-act="entry"
        data-type="${e.type}" data-id="${esc(e.id)}" title="${esc(entryTitle(e))}">
        <span class="cal-pill-sym" aria-hidden="true">${KINDS[e.kind].sym}</span><span class="cal-pill-name">${esc(e.name)}</span></button>`;
  }
  // Großer Eintrag (Tagesliste, Listenansicht)
  function rowHtml(e, withDate) {
    const date = withDate ? `<span class="cal-row-date">${esc(shortDate(e.date))} · ${esc(relLabel(e.date))}</span>` : '';
    return `<button type="button" class="cal-row k-${e.kind}${e.overdue ? ' is-overdue' : ''}" data-act="entry"
        data-type="${e.type}" data-id="${esc(e.id)}" title="${e.type === 'route' ? 'Route öffnen' : 'Ort auf der Karte zeigen'}">
        <span class="cal-row-sym" aria-hidden="true">${KINDS[e.kind].sym}</span>
        <span class="cal-row-main">
          <span class="cal-row-name">${esc(e.name)}</span>
          <span class="cal-row-sub"><span class="cal-row-kind">${esc(KINDS[e.kind].one)}</span> · ${esc(entrySub(e))}</span>
          ${date}
        </span>
        ${e.overdue ? '<span class="cal-od-tag">überfällig</span>' : ''}
      </button>`;
  }

  function monthHtml(entries) {
    if (!S.month) { const n = new Date(); S.month = new Date(n.getFullYear(), n.getMonth(), 1); }
    const y = S.month.getFullYear(), m = S.month.getMonth();
    const first = new Date(y, m, 1);
    const start = new Date(y, m, 1 - ((first.getDay() + 6) % 7));    // Montag davor
    const last = new Date(y, m + 1, 0);
    const end = new Date(y, m, last.getDate() + (6 - ((last.getDay() + 6) % 7)));  // Sonntag danach
    const byDay = {};
    entries.forEach(e => { (byDay[e.date] = byDay[e.date] || []).push(e); });
    const t = today();
    if (!S.selected) S.selected = (t.slice(0, 7) === isoOf(first).slice(0, 7)) ? t : isoOf(first);
    const maxPills = 3;
    let cells = '';
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const iso = isoOf(d);
      const list = byDay[iso] || [];
      const out = d.getMonth() !== m;
      const cls = ['cal-day', out ? 'is-out' : '', iso === t ? 'is-today' : '', iso === S.selected ? 'is-sel' : '',
        list.length ? 'has-entries' : '', d.getDay() === 0 || d.getDay() === 6 ? 'is-weekend' : ''].filter(Boolean).join(' ');
      const pills = list.slice(0, maxPills).map(pillHtml).join('');
      const more = list.length > maxPills ? `<span class="cal-more">+${list.length - maxPills} mehr</span>` : '';
      const aria = `${longDate(iso)}${list.length ? `, ${list.length} ${list.length === 1 ? 'Eintrag' : 'Einträge'}` : ''}`;
      cells += `<div class="${cls}" role="gridcell" data-act="day" data-date="${iso}" tabindex="${iso === S.selected ? 0 : -1}" aria-label="${esc(aria)}" aria-selected="${iso === S.selected}">
          <span class="cal-day-num">${d.getDate()}</span>
          <span class="cal-day-entries">${pills}${more}</span>
        </div>`;
    }
    const title = first.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
    const sel = byDay[S.selected] || [];
    const selHtml = `
      <div class="cal-dayinfo" aria-live="polite">
        <div class="cal-dayinfo-title">${esc(longDate(S.selected))}<span class="cal-dayinfo-rel">${esc(relLabel(S.selected))}</span></div>
        ${sel.length ? `<div class="cal-rows">${sel.map(e => rowHtml(e, false)).join('')}</div>`
                     : '<p class="cal-empty-small">Keine Einträge an diesem Tag.</p>'}
      </div>`;
    const monthCount = entries.filter(e => e.date.slice(0, 7) === isoOf(first).slice(0, 7)).length;
    return `
      <div class="cal-month">
        <div class="cal-month-main">
          <div class="cal-nav">
            <button type="button" class="cal-nav-btn" data-act="prev" aria-label="Voriger Monat" title="Voriger Monat">
              <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
            <div class="cal-nav-title" aria-live="polite">${esc(title)}<span class="cal-nav-count">${monthCount ? `${monthCount} ${monthCount === 1 ? 'Eintrag' : 'Einträge'}` : 'keine Einträge'}</span></div>
            <button type="button" class="cal-nav-btn" data-act="next" aria-label="Nächster Monat" title="Nächster Monat">
              <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
            <button type="button" class="btn btn-secondary btn-sm cal-today-btn" data-act="today">Heute</button>
          </div>
          <div class="cal-grid" role="grid" aria-label="${esc(title)}">
            ${WEEKDAYS.map(w => `<div class="cal-wd" role="columnheader">${w}</div>`).join('')}
            ${cells}
          </div>
        </div>
        ${selHtml}
      </div>`;
  }

  function listHtml(entries, totalAll) {
    const t = today();
    const upcoming = entries.filter(e => e.date >= t);
    // Überfällige (geplant, Datum vorbei) gehören zu "Demnächst" ganz oben – sie sind ja noch offen
    const overdue = entries.filter(e => e.date < t && e.overdue);
    const past = entries.filter(e => e.date < t && !e.overdue).reverse();
    if (!entries.length) {
      return `<div class="cal-empty">
          <div class="cal-empty-icon" aria-hidden="true">📅</div>
          <div class="cal-empty-title">${totalAll ? 'Nichts passt zum Filter' : 'Noch keine Termine'}</div>
          <p>${totalAll ? 'Schalte oben weitere Arten ein.'
            : 'Trag bei einem Ort ein <b>Besuchsdatum</b> oder ein <b>voraussichtliches Besuchsdatum</b> ein – oder speichere eine Route mit Datum.'}</p>
        </div>`;
    }
    const group = list => {
      let html = '', cur = null;
      list.forEach(e => {
        if (e.date !== cur) {
          if (cur !== null) html += '</div>';
          cur = e.date;
          html += `<div class="cal-list-day"><div class="cal-list-date${e.date === t ? ' is-today' : ''}">${esc(shortDate(e.date))}<span>${esc(relLabel(e.date))}</span></div>`;
        }
        html += rowHtml(e, false);
      });
      return html + (cur !== null ? '</div>' : '');
    };
    return `
      <div class="cal-list">
        <section class="cal-list-sec">
          <h3 class="cal-list-head">Demnächst<span>${upcoming.length + overdue.length}</span></h3>
          ${overdue.length ? `<div class="cal-list-sub is-overdue">Überfällig – Datum vorbei, noch nicht erledigt</div>${group(overdue)}` : ''}
          ${upcoming.length ? group(upcoming) : (overdue.length ? '' : '<p class="cal-empty-small">Nichts geplant.</p>')}
        </section>
        <section class="cal-list-sec">
          <h3 class="cal-list-head">Vergangen<span>${past.length}</span></h3>
          ${past.length ? group(past) : '<p class="cal-empty-small">Noch nichts.</p>'}
        </section>
      </div>`;
  }

  // ── Bedienung ──
  function onClick(e) {
    if (e.target === el.root) { closeCalendar(); return; }
    const btn = e.target.closest('[data-act], [data-view]');
    if (!btn || !el.root.contains(btn)) return;
    if (btn.dataset.view) { S.view = btn.dataset.view; render(); return; }
    const act = btn.dataset.act;
    if (act === 'close') closeCalendar();
    else if (act === 'login') { closeCalendar(); if (typeof requireLogin === 'function') requireLogin('Melde dich an, um deinen eigenen Kalender zu sehen.'); }
    else if (act === 'filter') { const k = btn.dataset.kind; S.filters[k] = !S.filters[k]; render(); }
    else if (act === 'prev' || act === 'next') shiftMonth(act === 'prev' ? -1 : 1);
    else if (act === 'today') goToday();
    else if (act === 'entry') {
      // Auf dem Handy sind die Mini-Einträge im Raster nur Punkte → Tipp wählt den Tag
      if (btn.classList.contains('cal-pill') && isMobile()) { selectDay(btn.closest('.cal-day').dataset.date); return; }
      openEntry(btn.dataset.type, btn.dataset.id);
    }
    else if (act === 'day') selectDay(btn.dataset.date);
  }

  function onKey(e) {
    if (e.key === 'Tab') { trapFocus(e); return; }
    const day = e.target.closest && e.target.closest('.cal-day');
    if (!day || e.target !== day) return;
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectDay(day.dataset.date); return; }
    if (steps[e.key] == null) return;
    e.preventDefault();
    const d = parseIso(day.dataset.date); d.setDate(d.getDate() + steps[e.key]);
    selectDay(isoOf(d), true);
  }
  function trapFocus(e) {
    const f = [...el.panel.querySelectorAll('button, [tabindex="0"]')].filter(x => x.offsetParent !== null && !x.disabled);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function selectDay(iso, focus) {
    if (!isIso(iso)) return;
    S.selected = iso;
    const d = parseIso(iso);
    if (!S.month || d.getMonth() !== S.month.getMonth() || d.getFullYear() !== S.month.getFullYear()) S.month = new Date(d.getFullYear(), d.getMonth(), 1);
    render();
    const cell = el.body.querySelector(`.cal-day[data-date="${iso}"]`);
    if (focus && cell) cell.focus();
    // Handy: Tagesliste steht unter dem Raster → hinscrollen
    if (isMobile()) { const info = el.body.querySelector('.cal-dayinfo'); if (info) info.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  function shiftMonth(n) {
    const base = S.month || new Date();
    S.month = new Date(base.getFullYear(), base.getMonth() + n, 1);
    const t = today();
    S.selected = t.slice(0, 7) === isoOf(S.month).slice(0, 7) ? t : isoOf(S.month);
    render();
  }
  function goToday() {
    const n = new Date();
    S.month = new Date(n.getFullYear(), n.getMonth(), 1);
    S.selected = today();
    render();
  }

  function openEntry(type, id) {
    if (type === 'route') {
      const R = window.LPRoutes;
      if (!R || typeof R.open !== 'function') { hint('Routen sind gerade nicht verfügbar.'); return; }
      const route = getRoutes().find(r => String(r.id) === String(id));
      closeCalendar(false);
      try { R.open(route ? route.id : id); } catch (e) { console.error('Route öffnen fehlgeschlagen:', e); }
      return;
    }
    closeCalendar(false);
    if (typeof window.openDetail === 'function') window.openDetail(id);
  }
  function hint(msg) { if (typeof showHint === 'function') showHint(msg); }

  // ── Öffnen / Schließen ──
  function openCalendar() {
    build();
    if (S.open) { render(); return; }
    S.open = true;
    S.lastFocus = document.activeElement;
    const n = new Date();
    if (!S.month) S.month = new Date(n.getFullYear(), n.getMonth(), 1);
    if (!S.selected) S.selected = today();
    // Seitenleiste (Handy) und Filter-Dropdown schließen, damit nichts darüber liegt
    document.getElementById('sidebar')?.classList.remove('open');
    if (typeof closeFilterPanel === 'function') { try { closeFilterPanel(); } catch (e) { /* egal */ } }
    el.root.hidden = false;
    document.body.classList.add('cal-open');
    render();
    try { el.close.focus({ preventScroll: true }); } catch (e) { /* egal */ }
    requestAnimationFrame(() => el.root.classList.add('open'));
  }
  function closeCalendar(restoreFocus = true) {
    if (!S.open) return;
    S.open = false;
    el.root.classList.remove('open');
    el.root.hidden = true;
    document.body.classList.remove('cal-open');
    if (restoreFocus && S.lastFocus && S.lastFocus.isConnected && typeof S.lastFocus.focus === 'function') {
      try { S.lastFocus.focus(); } catch (e) { /* egal */ }
    }
    S.lastFocus = null;
  }

  window.openCalendar = openCalendar;
  window.closeCalendar = closeCalendar;
  // Esc schließt (auch wenn der Fokus gerade nicht im Kalender liegt)
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && S.open) { e.stopPropagation(); closeCalendar(); }
  }, true);

  // ── Automatisch aktualisieren ──
  ['lp:places-loaded', 'lp:place-saved', 'lp:place-deleted', 'lp:routes-changed', 'lp:auth'].forEach(ev =>
    window.addEventListener(ev, () => { if (S.open) render(); }));
  window.addEventListener('lp:view', e => {
    if (e.detail && e.detail.view === 'landing') closeCalendar(false);
    else if (S.open) render();
  });
  // Umschalten Handy ↔ PC: automatische Ansicht neu zeichnen
  try { window.matchMedia(MOBILE_MQ).addEventListener('change', () => { if (S.open && !S.view) render(); }); } catch (e) { /* alte Browser */ }
  // Mitternacht / Tab wieder sichtbar: "heute" und "überfällig" neu berechnen
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.open) render(); });
})();
