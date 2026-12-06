'use strict';
// ── KARTE, LISTE, DETAILS, FORMULAR ──

// ── MAP ──
const CATEGORY_ICONS = {
  'Fabrik':'🏭','Krankenhaus':'🏥','Schloss':'🏰','Hotel':'🏨',
  'Gasthaus':'🍺','Haus':'🏠',
  'Kirche':'⛪','Schule':'🏫','Militär':'🪖','Bahnhof':'🚉',
  'Freizeitpark':'🎢','Sonstiges':'🏗️'
};
const DEFAULT_CATEGORY_ICON = '🏗️';

// ── STATUS ──
// status: 'visited' | 'wishlist' (wie bisher). revisit: true = besucht UND will nochmal hin
// (gehört dann in beide Listen, zählt aber nur einmal).
function isPlaceVisited(p)  { return !!p && p.status !== 'wishlist'; }
function isPlaceRevisit(p)  { return isPlaceVisited(p) && p.revisit === true; }
function isPlaceWishlist(p) { return !!p && (p.status === 'wishlist' || isPlaceRevisit(p)); }
window.isPlaceVisited = isPlaceVisited;
window.isPlaceWishlist = isPlaceWishlist;
window.isPlaceRevisit = isPlaceRevisit;

// ── FOTOS ──
// Fotos liegen nur auf dem Gerät (js/photostore.js). Im Ort steht nur photoIds (uuids, max. 30).
// Alte Base64-Fotos (p.photos) werden ignoriert und beim nächsten Speichern entfernt.
const PHOTO_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function placePhotoIds(p) {
  if (!p || !Array.isArray(p.photoIds)) return [];
  return [...new Set(p.photoIds.filter(id => typeof id === 'string' && PHOTO_ID_RE.test(id)))].slice(0, MAX_PHOTOS_PER_PLACE);
}
window.placePhotoIds = placePhotoIds;
function photoImg(id, size, alt, extra = '') {
  return `<img data-photo-id="${escHtml(id)}" data-photo-size="${size}" alt="${escHtml(alt || '')}" ${extra}/>`;
}
function hydratePhotos(el) { if (el && window.PhotoStore) window.PhotoStore.hydrate(el); }

// ── UI-ICONS (nur Darstellung, Linien-Icons im Stil der Oberfläche) ──
const ICON_PATHS = {
  pin:      '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  star:     '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
  alert:    '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  edit:     '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash:    '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>',
  car:      '<path d="M5 13l1.6-4.6A2 2 0 0 1 8.5 7h7a2 2 0 0 1 1.9 1.4L19 13"/><rect x="3" y="13" width="18" height="5" rx="1.5"/><path d="M6.5 18v2M17.5 18v2"/>',
  nav:      '<path d="M3 11 21 3l-8 18-2-8z"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  camera:   '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  check:    '<path d="M20 6 9 17l-5-5"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  building: '<path d="M3 21h18"/><path d="M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6"/>',
  bars:     '<path d="M4 20v-5M10 20V10M16 20V6M22 20V3"/>',
  search:   '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus:     '<path d="M12 5v14M5 12h14"/>',
  x:        '<path d="M18 6 6 18M6 6l12 12"/>',
  filter:   '<path d="M4 5h16l-6 7.5V19l-4 1.5v-8L4 5z"/>',
  user:     '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users:    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18.5 14.2A6.5 6.5 0 0 1 21.5 20"/>',
  tag:      '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  repeat:   '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  share:    '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>'
};
function ico(name, extraCls = '') {
  return `<svg class="ic ${extraCls}" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
}
// Fünf kleine Balken für die Schwierigkeit
function diffMeter(n) {
  n = Math.min(5, Math.max(1, parseInt(n, 10) || 1));
  let bars = '';
  for (let i = 1; i <= 5; i++) bars += `<i class="${i <= n ? 'on' : ''}"></i>`;
  return `<span class="diff-meter" data-level="${n}" title="Schwierigkeit ${n} von 5">${bars}</span>`;
}
const CONDITION_LABELS = { 'Gut':'Gut erhalten', 'Mittel':'Mittel', 'Verfallen':'Stark verfallen', 'Ruine':'Ruine', 'Unbekannt':'Unbekannt' };
function formatDateDe(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : escHtml(d || '');
}

// ── VORAUSSICHTLICHES BESUCHSDATUM (plannedDate, nur solange der Ort auf der Merkliste ist) ──
function todayIso() {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
function isIsoDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || ''); }
// Geplantes Datum, das angezeigt werden soll (sonst '')
function placePlannedDate(p) { return isPlaceWishlist(p) && isIsoDate(p.plannedDate) ? p.plannedDate : ''; }
// Überfällig = Datum liegt in der Vergangenheit und der Ort ist noch nicht erledigt
// (bei "Nochmal hin" gilt er als erledigt, wenn das Besuchsdatum am/nach dem geplanten Tag liegt)
function isPlannedOverdue(p) {
  const d = placePlannedDate(p);
  if (!d || d >= todayIso()) return false;
  if (isPlaceVisited(p) && isIsoDate(p.date) && p.date >= d) return false;
  return true;
}
window.isPlannedOverdue = isPlannedOverdue;

let places        = [];
let editingId     = null;
let pendingPhotos = [];        // Foto-IDs (PhotoStore) im offenen Formular, in Anzeige-Reihenfolge
let formAddedPhotos = new Set(); // in diesem Formular neu importierte Fotos (bei Abbrechen wieder löschen)
let formSyncPhotos  = new Set(); // nach dem Speichern an andere Geräte schicken (neu importiert oder übernommen)
let photoImporting  = 0;         // laufende Importe (Speichern wartet darauf)
let formGen         = 0;         // zählt hoch, sobald das Formular geöffnet/geschlossen wird
const MAX_PHOTOS_PER_PLACE = 30;
let activeId      = null;
let formStatus    = 'wishlist'; // abgeleitet: 'visited' sobald "Besucht" angekreuzt (js/clans.js liest das)
let formVisited   = false;      // Knopf "Besucht"
let formWish      = true;       // Knopf "Möchte ich besuchen"
let pickingMode   = false;
let formFav       = false;
let formDifficulty = 1;
let formCompany   = null;   // 'alone' | 'friends' | null (nicht angegeben)
let formCompanions = [];    // Benutzernamen echter Accounts
let formCompanionNames = []; // freie Namen (Leute ohne Account)

// Kartenebenen (Karte / Satellit, Kartensprache, Namen) kommen aus js/maplayers.js.
// maxZoom muss hier stehen, weil die Ebenen erst danach hinzukommen (MarkerCluster braucht es).
const map = L.map('map', { center: [50, 14], zoom: 5, zoomControl: false, minZoom: 3, maxZoom: 19, maxBounds: [[-85, -180], [85, 180]], maxBoundsViscosity: 1.0 });
L.control.zoom({ position: 'bottomright' }).addTo(map);

const clusterGroup = L.markerClusterGroup({
  maxClusterRadius: 50,
  iconCreateFunction: function(cluster) {
    const count = cluster.getChildCount();
    const size = count < 10 ? 40 : count < 50 ? 46 : 54;
    return L.divIcon({ html: `<div class="cluster-icon"><span>${count}</span></div>`, className: 'cluster-wrap', iconSize: [size, size], iconAnchor: [size/2, size/2] });
  }
});
map.addLayer(clusterGroup);

// 'street' | 'satellite' – Umsetzung in js/maplayers.js
function switchLayer(name) { if (window.MapLayers) window.MapLayers.setView(name); }

map.on('click', (e) => {
  if (pickingMode) {
    // Gewählte Position ins Koordinatenfeld schreiben, Formular wieder zeigen
    const ll = e.latlng.wrap();
    document.getElementById('fieldCoords').value = `${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}`;
    stopPickingLocation();
    updateCoordHint();
    showHint('Standort gesetzt ✓');
  }
});

// City search → steckt jetzt in js/search.js (createPlaceSearch + Header-Suche)

// Markers
const markerMap = {};
function makeIcon(place, highlight = false) {
  const emoji = CATEGORY_ICONS[place.category] || DEFAULT_CATEGORY_ICON;
  // Stecknadel: grün = besucht, blau = Merkliste, grün/blau geteilt = besucht + nochmal hin,
  // rot = gerade ausgewählt, Stern = Favorit
  const revisit = isPlaceRevisit(place);
  const cls = 'map-pin'
    + (place.status === 'wishlist' ? ' is-wishlist' : ' is-visited')
    + (revisit ? ' is-revisit' : '')
    + (highlight ? ' is-active' : '')
    + (place.fav ? ' is-fav' : '');
  const fav = place.fav ? `<span class="map-pin-fav">${ico('star', 'ic-fill')}</span>` : '';
  const again = revisit ? `<span class="map-pin-revisit" title="Nochmal hin">${ico('repeat')}</span>` : '';
  return L.divIcon({
    className: 'map-pin-wrap',
    html: `<div class="${cls}"><div class="map-pin-head"><span class="map-pin-emoji">${emoji}</span></div>${fav}${again}</div>`,
    iconSize: [40, 46], iconAnchor: [20, 41], tooltipAnchor: [0, -38]
  });
}
function addMarker(place) {
  const marker = L.marker([place.lat, place.lng], { icon: makeIcon(place), riseOnHover: true });
  const emoji = CATEGORY_ICONS[place.category] || DEFAULT_CATEGORY_ICON;
  marker.bindTooltip(
    `<div class="tt-name">${escHtml(place.name)}</div><div class="tt-meta">${emoji} ${escHtml(place.category)} ${diffMeter(place.difficulty)}</div>`,
    { direction: 'top', className: 'lp-tooltip', opacity: 1 }
  );
  marker.on('click', () => openDetail(place.id));
  markerMap[place.id] = marker;
  clusterGroup.addLayer(marker);
  applyVisibility(place);
}
function removeMarker(id) { if (markerMap[id]) { clusterGroup.removeLayer(markerMap[id]); delete markerMap[id]; } }
function clearMap() { Object.keys(markerMap).forEach(id => removeMarker(id)); }
function applyVisibility(place) {
  if (!markerMap[place.id]) return;
  const visible = isPlaceVisible(place);
  if (visible) { if (!clusterGroup.hasLayer(markerMap[place.id])) clusterGroup.addLayer(markerMap[place.id]); }
  else         { if (  clusterGroup.hasLayer(markerMap[place.id])) clusterGroup.removeLayer(markerMap[place.id]); }
}
function applyAllVisibility() { places.forEach(p => applyVisibility(p)); }

// ── FÜR ANDERE DATEIEN (z. B. Clan-Karte in js/clans.js) ──
// Eigene Marker auf der Karte aus-/einblenden, ohne Liste oder Filter zu ändern.
let ownPlacesShown = true;
function setOwnPlacesVisible(on) {
  ownPlacesShown = on !== false;
  if (ownPlacesShown) { if (!map.hasLayer(clusterGroup)) map.addLayer(clusterGroup); }
  else if (map.hasLayer(clusterGroup)) map.removeLayer(clusterGroup);
  window.dispatchEvent(new CustomEvent('lp:own-places-visible', { detail: { visible: ownPlacesShown } }));
}
window.setOwnPlacesVisible = setOwnPlacesVisible;
window.areOwnPlacesVisible = () => ownPlacesShown;
// Nach Abmelden immer wieder einblenden
window.addEventListener('lp:auth', () => { if (!ownPlacesShown) setOwnPlacesVisible(true); });

// Eigener Ort in der Nähe (Luftlinie in Metern) oder null – der nächste gewinnt.
function findOwnPlaceNear(lat, lng, meters = 60) {
  if ((typeof previewMode !== 'undefined' && previewMode) || !window._currentUser) return null;
  lat = Number(lat); lng = Number(lng);
  if (!isFinite(lat) || !isFinite(lng)) return null;
  const max = Number(meters) > 0 ? Number(meters) : 60;
  const here = L.latLng(lat, lng);
  let best = null, bestDist = Infinity;
  places.forEach(p => {
    if (!isFinite(p.lat) || !isFinite(p.lng)) return;
    const d = here.distanceTo([p.lat, p.lng]);
    if (d <= max && d < bestDist) { best = p; bestDist = d; }
  });
  return best;
}
window.findOwnPlaceNear = findOwnPlaceNear;

// Alle eigenen Orte (in der Vorschau: die Beispielorte). Bitte nicht direkt verändern.
function getPlaces() { return places; }
window.getPlaces = getPlaces;
try {
  Object.defineProperty(window, 'places', {
    configurable: true,
    get: () => places,
    set: v => { if (Array.isArray(v)) places = v; }
  });
} catch (e) { /* egal */ }

// ── FILTER ──
// visMode: 'all' = alles zeigen, 'none' = nichts zeigen, 'custom' = Filter aus dem Dropdown.
// Innerhalb einer Gruppe reicht ein Treffer (ODER), zwischen den Gruppen muss alles passen (UND).
// Ausnahme "Merkmale": jedes Häkchen ist eine eigene Bedingung (alle müssen zutreffen).
let visMode = 'all';
const FILTER_GROUPS = [
  { key: 'status', label: 'Status', options: [
      { v: 'visited',  label: 'Besucht',     dot: 'visited' },
      { v: 'wishlist', label: 'Merkliste',   dot: 'wishlist' },
      { v: 'revisit',  label: 'Nochmal hin', icon: 'repeat' },
      { v: 'fav',      label: 'Favoriten',   icon: 'star' } ],
    test: (p, v) => v === 'fav' ? !!p.fav
                  : v === 'revisit' ? isPlaceRevisit(p)
                  : v === 'wishlist' ? isPlaceWishlist(p)
                  : isPlaceVisited(p) },
  { key: 'category', label: 'Kategorie',
    options: Object.keys(CATEGORY_ICONS).map(c => ({ v: c, label: c, emoji: CATEGORY_ICONS[c] })),
    test: (p, v) => (CATEGORY_ICONS[p.category] ? p.category : 'Sonstiges') === v },
  { key: 'difficulty', label: 'Schwierigkeit', compact: true,
    options: [1,2,3,4,5].map(n => ({ v: String(n), label: String(n) })),
    test: (p, v) => String(Math.min(5, Math.max(1, parseInt(p.difficulty, 10) || 1))) === v },
  { key: 'condition', label: 'Zustand',
    options: Object.keys(CONDITION_LABELS).map(c => ({ v: c, label: CONDITION_LABELS[c] })),
    test: (p, v) => (p.condition || 'Unbekannt') === v },
  { key: 'company', label: 'Begleitung', options: [
      { v: 'alone',   label: 'Alleine',      icon: 'user' },
      { v: 'friends', label: 'Mit Freunden', icon: 'users' } ],
    test: (p, v) => p.visitedWith === v },
  { key: 'extras', label: 'Merkmale', all: true, options: [
      { v: 'danger', label: 'Mit Gefahrenhinweis', icon: 'alert' },
      { v: 'photos', label: 'Mit Fotos',           icon: 'camera' },
      { v: 'note',   label: 'Mit Notizen',         icon: 'edit' } ],
    test: (p, v) => v === 'danger' ? !!String(p.danger || '').trim()
                  : v === 'photos' ? placePhotoIds(p).length > 0
                  : !!String(p.note || '').trim() }
];
const filterSel = {};
FILTER_GROUPS.forEach(g => { filterSel[g.key] = new Set(); });

// Hauptstatus (für Farbe usw.); "beides" steckt in p.revisit (isPlaceRevisit)
function placeStatus(p) { return p.status === 'wishlist' ? 'wishlist' : 'visited'; }
function activeFilterCount() { return FILTER_GROUPS.reduce((n, g) => n + filterSel[g.key].size, 0); }

// Global: wird auch von anderen Dateien benutzt (window.isPlaceVisible)
function isPlaceVisible(place) {
  if (!place) return false;
  if (visMode === 'none') return false;
  if (visMode === 'all') return true;
  return FILTER_GROUPS.every(g => {
    const sel = filterSel[g.key];
    if (!sel.size) return true;
    const vals = [...sel];
    return g.all ? vals.every(v => g.test(place, v)) : vals.some(v => g.test(place, v));
  });
}
window.isPlaceVisible = isPlaceVisible;

function onFilterChanged() {
  applyAllVisibility();
  renderSidebar();
  updateFilterUi();
  window.dispatchEvent(new CustomEvent('lp:filter-change'));
}

// "Alle" / "Keine" setzen alle Dropdown-Filter zurück
function setVisMode(mode) {
  FILTER_GROUPS.forEach(g => filterSel[g.key].clear());
  visMode = mode === 'none' ? 'none' : 'all';
  onFilterChanged();
}
function toggleFilterOption(groupKey, value) {
  const sel = filterSel[groupKey];
  if (!sel) return;
  if (sel.has(value)) sel.delete(value); else sel.add(value);
  visMode = activeFilterCount() ? 'custom' : 'all';
  onFilterChanged();
}
function resetFilters() { setVisMode('all'); }
// Alter Name, falls noch irgendwo benutzt: 'visited' | 'wishlist' | 'revisit' | 'fav' | 'all' | 'none'
function setVisFilter(f) {
  if (f === 'all' || f === 'none') { setVisMode(f); return; }
  FILTER_GROUPS.forEach(g => filterSel[g.key].clear());
  filterSel.status.add(f);
  visMode = 'custom';
  onFilterChanged();
}

function renderFilterPanel() {
  const panel = document.getElementById('filterPanel');
  if (!panel) return;
  const groupsHtml = FILTER_GROUPS.map(g => `
    <fieldset class="fp-group${g.compact ? ' is-compact' : ''}">
      <legend class="fp-legend">${escHtml(g.label)}${g.all ? '<span class="fp-legend-note">alle müssen zutreffen</span>' : ''}</legend>
      <div class="fp-chips">${g.options.map(o => {
        const lead = o.dot ? `<i class="filter-dot dot-${o.dot}"></i>`
                   : o.emoji ? `<span class="fp-emoji" aria-hidden="true">${o.emoji}</span>`
                   : o.icon ? ico(o.icon, o.icon === 'star' ? 'ic-fill' : '') : '';
        return `<button type="button" class="fp-chip" role="checkbox" aria-checked="false"
                  data-group="${g.key}" data-value="${escHtml(o.v)}"
                  onclick="toggleFilterOption(this.dataset.group, this.dataset.value)">${lead}<span>${escHtml(o.label)}</span></button>`;
      }).join('')}</div>
    </fieldset>`).join('');
  panel.innerHTML = `
    <div class="fp-head">
      <div class="fp-title">${ico('filter')}Filter</div>
      <button type="button" class="fp-close" onclick="closeFilterPanel()" aria-label="Filter schließen" title="Schließen">${ico('x')}</button>
    </div>
    <p class="fp-hint">In einer Gruppe reicht <b>eins</b> davon, zwischen den Gruppen muss <b>alles</b> passen.</p>
    <div class="fp-body">${groupsHtml}</div>
    <div class="fp-foot">
      <button type="button" class="btn btn-ghost btn-sm" id="fpReset" onclick="resetFilters()">Zurücksetzen</button>
      <button type="button" class="btn btn-primary btn-sm" id="fpDone" onclick="closeFilterPanel()">Fertig</button>
    </div>`;
  updateFilterUi();
}

function updateFilterUi() {
  const n = activeFilterCount();
  const setBtn = (id, on) => {
    const b = document.getElementById(id);
    if (!b) return;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  };
  setBtn('fAll', visMode === 'all');
  setBtn('fNone', visMode === 'none');
  const more = document.getElementById('fMore');
  if (more) more.classList.toggle('active', n > 0);
  const badge = document.getElementById('filterBadge');
  if (badge) { badge.textContent = n; badge.hidden = !n; }
  document.querySelectorAll('#filterPanel .fp-chip').forEach(b => {
    const on = !!filterSel[b.dataset.group]?.has(b.dataset.value);
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const done = document.getElementById('fpDone');
  if (done) {
    const shown = places.filter(isPlaceVisible).length;
    done.textContent = `${shown} ${shown === 1 ? 'Ort' : 'Orte'} anzeigen`;
  }
  const reset = document.getElementById('fpReset');
  if (reset) reset.disabled = !n;
}

function toggleFilterPanel() {
  const panel = document.getElementById('filterPanel');
  if (panel.hidden) openFilterPanel(); else closeFilterPanel();
}
function openFilterPanel() {
  const panel = document.getElementById('filterPanel');
  if (!panel.innerHTML.trim()) renderFilterPanel();
  updateFilterUi();
  panel.hidden = false;
  document.getElementById('fMore').setAttribute('aria-expanded', 'true');
}
function closeFilterPanel() {
  const panel = document.getElementById('filterPanel');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  document.getElementById('fMore').setAttribute('aria-expanded', 'false');
}
// Klick außerhalb schließt das Dropdown
document.addEventListener('click', e => {
  const panel = document.getElementById('filterPanel');
  if (!panel || panel.hidden) return;
  if (!e.target.isConnected || e.target.closest('#filterPanel, #fMore')) return;
  closeFilterPanel();
});
renderFilterPanel();

function toggleSidebar() { document.getElementById('sidebar').classList.toggle('open'); }

function renderSidebar() {
  const list   = document.getElementById('placeList');
  const query  = document.getElementById('searchInput').value.trim().toLowerCase();
  // Liste = Filter (wie auf der Karte) + Textsuche
  const filtered = places.filter(p => isPlaceVisible(p) && (!query
    || String(p.name || '').toLowerCase().includes(query)
    || String(p.category || '').toLowerCase().includes(query)));
  // Orte mit "Nochmal hin" stehen in beiden Listen, die Anzahl oben zählt sie aber nur einmal
  const visited  = filtered.filter(isPlaceVisited);
  const wishlist = filtered.filter(isPlaceWishlist);
  // Darstellung: Anzahl neben der Überschrift ("3 von 9", wenn gefiltert), Name im Konto-Bereich der Seitenleiste (Handy)
  const countEl = document.getElementById('placeCount');
  if (countEl) countEl.textContent = !places.length ? ''
    : filtered.length === places.length ? places.length : `${filtered.length} von ${places.length}`;
  const sideUser = document.getElementById('sidebarUsername');
  const headUser = document.getElementById('headerUsername');
  if (sideUser && headUser) sideUser.textContent = headUser.textContent;
  updateFilterUi();
  if (!filtered.length) {
    const filtersOn = visMode !== 'all';
    let emptyText = 'Versuch es mit einem anderen Suchbegriff.';
    if (visMode === 'none') emptyText = 'Alle Orte sind ausgeblendet.';
    else if (filtersOn && query) emptyText = 'Ändere den Suchbegriff oder die Filter.';
    else if (filtersOn) emptyText = 'Kein Ort passt zu den gewählten Filtern.';
    list.innerHTML = places.length === 0
      ? `<div class="empty-list">
           <div class="empty-icon">${ico('pin')}</div>
           <div class="empty-title">Noch keine Orte</div>
           <p>Trag deinen ersten Lostplace ein –<br/>per Koordinaten oder Klick auf die Karte.</p>
           <button class="btn btn-primary btn-sm empty-add-link" onclick="openAddModal()">${ico('plus')}Ort hinzufügen</button>
         </div>`
      : `<div class="empty-list">
           <div class="empty-icon">${ico(filtersOn ? 'filter' : 'search')}</div>
           <div class="empty-title">Keine Treffer</div>
           <p>${emptyText}</p>
           ${filtersOn ? `<button class="btn btn-secondary btn-sm" onclick="setVisMode('all')">Alle Orte zeigen</button>` : ''}
         </div>`;
    return;
  }
  let html = '';
  if (visited.length)  { html += `<div class="list-section-title"><span class="list-section-dot dot-visited"></span>Besucht<span class="list-section-count">${visited.length}</span></div>` + visited.map(p => placeItemHtml(p, 'visited')).join(''); }
  if (wishlist.length) { html += `<div class="list-section-title"><span class="list-section-dot dot-wishlist"></span>Möchte ich besuchen<span class="list-section-count">${wishlist.length}</span></div>` + wishlist.map(p => placeItemHtml(p, 'wishlist')).join(''); }
  list.innerHTML = html;
  hydratePhotos(list);
}

// section: in welcher Liste der Eintrag gerade steht ('visited' | 'wishlist')
function placeItemHtml(p, section) {
  const isActive = activeId === p.id;
  const activeCls = isActive ? ` active active-${p.status}` : '';
  const revisit = isPlaceRevisit(p);
  const otherList = section === 'wishlist' ? 'Besucht' : 'Möchte ich besuchen';
  const again = revisit
    ? `<span class="place-item-revisit" title="Nochmal hin – steht auch unter „${otherList}“">${ico('repeat')}Nochmal hin</span>` : '';
  const icon = CATEGORY_ICONS[p.category] || DEFAULT_CATEGORY_ICON;
  const firstPhoto = placePhotoIds(p)[0];
  const thumb = firstPhoto
    ? photoImg(firstPhoto, 'thumb', '')
    : `<span class="place-thumb-emoji">${icon}</span>`;
  const cond = p.condition ? ` · ${escHtml(CONDITION_LABELS[p.condition] || p.condition)}` : '';
  const warn = p.danger ? `<span class="place-item-warn" title="${escHtml(p.danger)}">${ico('alert')}Gefahr</span>` : '';
  const fav = p.fav ? `<span class="place-item-fav" title="Favorit">${ico('star', 'ic-fill')}</span>` : '';
  // Voraussichtliches Besuchsdatum nur in der Merkliste
  const plannedDate = section === 'wishlist' ? placePlannedDate(p) : '';
  const overdue = plannedDate && isPlannedOverdue(p);
  const planned = plannedDate
    ? `<span class="place-item-planned${overdue ? ' is-overdue' : ''}" title="Voraussichtliches Besuchsdatum${overdue ? ' – überfällig' : ''}">📅 geplant: ${formatDateDe(plannedDate)}${overdue ? '<em>überfällig</em>' : ''}</span>` : '';
  return `<div class="place-item status-${p.status === 'wishlist' ? 'wishlist' : 'visited'}${revisit ? ' status-revisit' : ''}${activeCls}" onclick="openDetail('${p.id}')"
      role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openDetail('${p.id}')}">
    <div class="place-thumb">${thumb}</div>
    <div class="place-item-body">
      <div class="place-item-name">${escHtml(p.name)}</div>
      <div class="place-item-meta">${escHtml(p.category)}${cond}</div>
      <div class="place-item-foot">${diffMeter(p.difficulty)}${again}${warn}${planned}</div>
    </div>
    ${fav}
  </div>`;
}

// Desktop: Das Detail-Panel schwebt rechts über der Karte. Um wie viele Pixel muss die
// Kartenmitte nach rechts, damit der Ort mittig im freien Teil liegt? (Handy/zu schmal: 0)
function detailPanelShiftX() {
  if (window.matchMedia('(max-width: 768px)').matches) return 0;
  const panel = document.getElementById('detailPanel');
  if (!panel) return 0;
  const covered = panel.offsetWidth + (parseFloat(getComputedStyle(panel).right) || 0);
  return map.getSize().x - covered >= 200 ? Math.round(covered / 2) : 0;
}
function flyToPlaceBesideDetail(lat, lng, zoom, opts) {
  let target = L.latLng(lat, lng);
  const shift = detailPanelShiftX();
  if (shift) target = map.unproject(map.project(target, zoom).add([shift, 0]), zoom);
  map.flyTo(target, zoom, opts);
}

function openDetail(id) {
  const place = places.find(p => p.id === id);
  if (!place) return;
  activeId = id; renderSidebar();
  Object.entries(markerMap).forEach(([mid, m]) => m.setIcon(makeIcon(places.find(p=>p.id===mid), mid===id)));
  flyToPlaceBesideDetail(place.lat, place.lng, Math.max(map.getZoom(), 13), { duration: 0.8 });
  const photos = placePhotoIds(place);
  const icon = CATEGORY_ICONS[place.category] || DEFAULT_CATEGORY_ICON;
  const statusKey = place.status === 'wishlist' ? 'wishlist' : 'visited';
  const diff = Math.min(5, Math.max(1, parseInt(place.difficulty, 10) || 1));

  // Großes erstes Foto oben (oder Platzhalter mit Kategorie-Symbol)
  const heroHtml = photos.length
    ? `<button class="detail-hero" onclick="openLightbox('${id}',0)" aria-label="Foto vergrößern">
         ${photoImg(photos[0], 'full', 'Foto von ' + place.name)}
         ${photos.length > 1 ? `<span class="detail-hero-count">${ico('camera')}${photos.length} Fotos</span>` : ''}
       </button>`
    : `<div class="detail-hero is-empty status-${statusKey}">
         <span class="detail-hero-emoji">${icon}</span>
         <span class="detail-hero-note">Noch keine Fotos</span>
       </div>`;
  const moreHtml = photos.length > 1
    ? `<div class="detail-section-title">Weitere Fotos</div>
       <div class="photo-grid">${photos.slice(1).map((pid,i) => photoImg(pid, 'thumb', `Foto ${i+2}`, `onclick="openLightbox('${id}',${i+1})"`)).join('')}</div>`
    : '';

  const revisit = isPlaceRevisit(place);
  const statusChip = (statusKey === 'visited' ? `<span class="chip chip-green">${ico('check')}Besucht</span>` : '')
    + (statusKey === 'wishlist' ? `<span class="chip chip-blue">${ico('bookmark')}Merkliste</span>` : '')
    + (revisit ? `<span class="chip chip-blue" title="Steht auch auf der Merkliste">${ico('repeat')}Nochmal hin</span>` : '');
  const favChip = place.fav ? `<span class="chip chip-gold">${ico('star', 'ic-fill')}Favorit</span>` : '';
  const dangerHtml = place.danger
    ? `<div class="detail-danger" role="note">${ico('alert')}
         <div><div class="detail-danger-title">Gefahrenhinweis</div><div class="detail-danger-text">${escHtml(place.danger)}</div></div>
       </div>`
    : '';
  const condText = place.condition ? escHtml(CONDITION_LABELS[place.condition] || place.condition) : '';
  const dateText = place.date ? formatDateDe(place.date) : '';
  // Begleitung: "Mit markus, lisa besucht" / "Alleine besucht" (bei Merkliste: "geplant")
  const verb = statusKey === 'wishlist' ? 'geplant' : 'besucht';
  // Accounts fett mit Personen-Symbol, freie Namen (ohne Account) normal
  const companions = Array.isArray(place.companions) ? place.companions.filter(Boolean) : [];
  const companionNames = Array.isArray(place.companionNames) ? place.companionNames.filter(Boolean) : [];
  let companyHtml = '';
  if (place.visitedWith === 'alone') {
    companyHtml = `<div class="detail-company">${ico('user')}<span>Alleine ${verb}</span></div>`;
  } else if (place.visitedWith === 'friends') {
    const people = companions.map(n => `<b class="detail-person is-account" title="Account">${ico('user')}${escHtml(n)}</b>`)
      .concat(companionNames.map(n => `<span class="detail-person is-name" title="Name ohne Account">${escHtml(n)}</span>`));
    const names = people.length ? `Mit ${people.join(', ')}` : 'Mit Freunden';
    companyHtml = `<div class="detail-company">${ico('users')}<span>${names} ${verb}</span></div>`;
  }
  // Voraussichtliches Besuchsdatum (nur solange auf der Merkliste)
  const plannedDate = placePlannedDate(place);
  const plannedOverdue = plannedDate && isPlannedOverdue(place);
  const plannedHtml = plannedDate
    ? `<div class="detail-planned${plannedOverdue ? ' is-overdue' : ''}"><span class="detail-planned-emoji" aria-hidden="true">📅</span>
         <span>geplant: <b>${formatDateDe(plannedDate)}</b></span>
         ${plannedOverdue ? '<span class="detail-planned-tag" title="Das Datum ist vorbei, der Ort steht aber noch auf der Merkliste">überfällig</span>' : ''}
       </div>`
    : '';
  // Teilen (js/inbox.js) – nur eingeloggt, nicht in der Vorschau
  const canShare = !!window._currentUser && !(typeof previewMode !== 'undefined' && previewMode);
  const shareBtn = canShare
    ? `<button class="btn btn-secondary btn-share" onclick="sharePlaceById('${id}')" title="Ort per Nachricht teilen">${ico('share')}Teilen</button>` : '';

  document.getElementById('detailBody').innerHTML = `
    ${heroHtml}
    <div class="detail-content">
      ${photos.length ? '<div class="ph-perm-slot" data-photo-perm-slot></div>' : ''}
      <div class="detail-kicker"><span class="chip">${icon} ${escHtml(place.category)}</span>${statusChip}${favChip}</div>
      <h2 class="detail-name">${escHtml(place.name)}</h2>
      <div class="detail-coords">${ico('pin')}${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}</div>
      ${dangerHtml}
      <div class="detail-stats">
        <div class="stat"><div class="stat-label">${ico('bars')}Schwierigkeit</div><div class="stat-value">${diffMeter(diff)}<span>${diff} / 5</span></div></div>
        <div class="stat"><div class="stat-label">${ico('building')}Zustand</div><div class="stat-value${condText ? '' : ' is-empty'}" title="${condText}">${condText || '–'}</div></div>
        <div class="stat"><div class="stat-label">${ico('calendar')}Besucht am</div><div class="stat-value${dateText ? '' : ' is-empty'}">${dateText || (statusKey === 'wishlist' ? 'Noch nicht' : '–')}</div></div>
      </div>
      ${plannedHtml}
      ${companyHtml}
      ${moreHtml}
      <div class="detail-section-title">Notizen</div>
      <div class="detail-note">${place.note ? escHtml(place.note) : '<span class="detail-note-empty">Keine Notizen.</span>'}</div>
      <div class="detail-actions">
        <button class="btn btn-secondary btn-edit" onclick="openEditModal('${id}')">${ico('edit')}Bearbeiten</button>
        ${shareBtn}
        <button class="btn btn-danger btn-delete" onclick="deletePlace('${id}')" title="Ort löschen">${ico('trash')}Löschen</button>
      </div>
      <button class="btn btn-primary btn-block btn-route-here" onclick="planRouteTo('${id}')">${ico('car')}Route hierher planen</button>
    </div>`;
  hydratePhotos(document.getElementById('detailBody'));
  document.getElementById('detailBody').scrollTop = 0;
  document.getElementById('detailPanel').classList.add('open');
  document.getElementById('sidebar').classList.remove('open');
}

function closeDetail() {
  document.getElementById('detailPanel').classList.remove('open');
  activeId = null;
  places.forEach(p => { if (markerMap[p.id]) markerMap[p.id].setIcon(makeIcon(p, false)); });
  renderSidebar();
}

// "Route hierher planen" im Detail-Panel → Routenplaner (js/route.js)
function planRouteTo(placeId) {
  if (typeof openRoutePlanner !== 'function') { showHint('Routenplaner ist noch nicht verfügbar.'); return; }
  openRoutePlanner({ destinationPlaceId: placeId });
}

// "Teilen" im Detail-Panel → Inbox (js/inbox.js) öffnet "Neue Nachricht" mit dem Ort als Anhang
function sharePlaceById(placeId) {
  if (!requireLogin('Melde dich an, um Orte zu teilen.')) return;
  const place = places.find(p => p.id === placeId);
  if (!place) return;
  if (typeof window.LPInbox?.sharePlace !== 'function') { showHint('Teilen ist gerade nicht verfügbar.'); return; }
  try { window.LPInbox.sharePlace(JSON.parse(JSON.stringify(place))); }
  catch (e) { console.error('Teilen fehlgeschlagen:', e); showHint('Teilen hat nicht geklappt.'); }
}

// Form helpers
function setDifficulty(n) { formDifficulty = n; document.querySelectorAll('.diff-btn').forEach((btn,i) => btn.classList.toggle('active', i < n)); }
function toggleFav() { formFav = !formFav; const btn = document.getElementById('btnFav'); btn.textContent = formFav ? 'Favorit' : 'Als Favorit markieren'; btn.classList.toggle('active', formFav); }

function openAddModal() {
  if (!requireLogin()) return;
  discardFormPhotos();
  editingId = null; pendingPhotos = []; formFav = false; formDifficulty = 1;
  setPhotoMsg('');
  document.getElementById('modalTitle').textContent = 'Neuen Ort eintragen';
  ['fieldName','fieldCoords','fieldNote','fieldDanger','fieldDate','fieldPlannedDate'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('fieldCategory').value = 'Fabrik';
  document.getElementById('fieldCondition').value = 'Unbekannt';
  document.getElementById('photoPreviewRow').innerHTML = '';
  document.getElementById('btnFav').textContent = 'Als Favorit markieren';
  document.getElementById('btnFav').classList.remove('active');
  setDifficulty(1); setStatusFlags(false, true); setCompany(null, [], []); updateCoordHint();
  renderClanSlot(null);
  document.getElementById('modalBackdrop').classList.add('open');
}

function openEditModal(id) {
  if (!requireLogin("Melde dich an, um Orte zu bearbeiten.")) return;
  const place = places.find(p => p.id === id);
  if (!place) return;
  discardFormPhotos();
  editingId = id; pendingPhotos = placePhotoIds(place); formFav = !!place.fav; formDifficulty = place.difficulty||1;
  setPhotoMsg('');
  document.getElementById('modalTitle').textContent = 'Ort bearbeiten';
  document.getElementById('fieldName').value = place.name;
  document.getElementById('fieldCategory').value = CATEGORY_ICONS[place.category] ? place.category : 'Sonstiges';
  document.getElementById('fieldCoords').value = `${place.lat}, ${place.lng}`;
  document.getElementById('fieldNote').value = place.note||'';
  document.getElementById('fieldDanger').value = place.danger||'';
  document.getElementById('fieldDate').value = place.date||'';
  const plannedField = document.getElementById('fieldPlannedDate');
  if (plannedField) plannedField.value = isIsoDate(place.plannedDate) ? place.plannedDate : '';
  document.getElementById('fieldCondition').value = place.condition||'Unbekannt';
  document.getElementById('btnFav').textContent = formFav ? 'Favorit' : 'Als Favorit markieren';
  document.getElementById('btnFav').classList.toggle('active', formFav);
  setDifficulty(formDifficulty); renderPhotoPreview();
  setStatusFlags(isPlaceVisited(place), isPlaceWishlist(place));
  setCompany(place.visitedWith || null,
    Array.isArray(place.companions) ? place.companions : [],
    Array.isArray(place.companionNames) ? place.companionNames : []);
  updateCoordHint();
  renderClanSlot(place);
  document.getElementById('modalBackdrop').classList.add('open');
}

// Formular "Ort hinzufügen" mit vorausgefüllten Feldern öffnen (z. B. aus der Inbox: Ort übernehmen).
// data: Orts-Daten wie in places (name, category, lat, lng, status, revisit, date, plannedDate, difficulty,
// condition, danger, note, fav, photoIds, visitedWith, companions, companionNames). Gespeichert wird als NEUER Ort.
// photoIds: Fotos, die schon im PhotoStore liegen (z. B. vorher per PhotoSync.fetch übernommen). Sie werden beim
// Abbrechen NICHT gelöscht (das entscheidet der Aufrufer); nach dem Speichern gehören sie zum Ort (owner 'own').
// opts: { title } – Überschrift des Formulars. Rückgabe: true, wenn das Formular offen ist.
function openAddModalPrefilled(data, opts) {
  if (!requireLogin('Melde dich an, um den Ort in deine Liste zu übernehmen.')) return false;
  if (pickingMode) stopPickingLocation();
  openAddModal();
  const d = data && typeof data === 'object' ? data : {};
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  document.getElementById('modalTitle').textContent = (opts && opts.title) || 'Ort übernehmen';
  setVal('fieldName', String(d.name || '').slice(0, 200));
  setVal('fieldCategory', CATEGORY_ICONS[d.category] ? d.category : 'Sonstiges');
  const lat = Number(d.lat), lng = Number(d.lng);
  setVal('fieldCoords', isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? `${lat}, ${lng}` : '');
  setVal('fieldNote', String(d.note || ''));
  setVal('fieldDanger', String(d.danger || ''));
  setVal('fieldDate', isIsoDate(d.date) ? d.date : '');
  setVal('fieldPlannedDate', isIsoDate(d.plannedDate) ? d.plannedDate : '');
  setVal('fieldCondition', CONDITION_LABELS[d.condition] ? d.condition : 'Unbekannt');
  formFav = !!d.fav;
  const favBtn = document.getElementById('btnFav');
  favBtn.textContent = formFav ? 'Favorit' : 'Als Favorit markieren';
  favBtn.classList.toggle('active', formFav);
  setDifficulty(Math.min(5, Math.max(1, parseInt(d.difficulty, 10) || 1)));
  // Nur Foto-IDs übernehmen (alte Base64-Fotos in d.photos werden ignoriert)
  pendingPhotos = placePhotoIds(d);
  pendingPhotos.forEach(pid => formSyncPhotos.add(pid));
  renderPhotoPreview();
  // Status: ohne Angabe "Möchte ich besuchen"
  const visited = d.status === 'visited' || (!!d.status && d.status !== 'wishlist');
  setStatusFlags(visited, d.status === 'wishlist' || (visited && d.revisit === true) || !visited);
  // Begleiter: Accounts (ohne mich selbst) + freie Namen
  const me = normalizeUsername(window._currentUser?.username || '');
  const accs = (Array.isArray(d.companions) ? d.companions : []).map(normalizeUsername).filter(n => n && n !== me);
  const names = Array.isArray(d.companionNames) ? d.companionNames : [];
  const company = d.visitedWith === 'alone' || d.visitedWith === 'friends' ? d.visitedWith
    : (accs.length || names.length ? 'friends' : null);
  setCompany(company, company === 'friends' ? [...new Set(accs)] : [], company === 'friends' ? names : []);
  updateCoordHint();
  return true;
}
window.openAddModalPrefilled = openAddModalPrefilled;

// Clan-Bereich am Ende des Formulars – Inhalt baut js/clans.js
function renderClanSlot(placeOrNull) {
  const slot = document.getElementById('clanShareSlot');
  if (!slot) return;
  slot.innerHTML = '';
  try { window.LPClans?.renderShareSlot?.(slot, placeOrNull); }
  catch (e) { console.error('Clan-Bereich konnte nicht angezeigt werden:', e); }
}

function closeModal() {
  if (pickingMode) stopPickingLocation();
  closeCompanionSuggest();
  document.getElementById('modalBackdrop').classList.remove('open');
  discardFormPhotos();
  pendingPhotos = []; editingId = null;
  setPhotoMsg('');
}
// ── STATUS IM FORMULAR ──
// Zwei Ankreuz-Knöpfe, beide gleichzeitig möglich, mindestens einer muss an sein.
function setStatusFlags(visited, wish) {
  formVisited = !!visited;
  formWish = !!wish || !formVisited; // nie beides aus
  formStatus = formVisited ? 'visited' : 'wishlist';
  const set = (id, on, cls) => {
    const b = document.getElementById(id);
    if (!b) return;
    b.classList.toggle(cls, on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  };
  set('btnVisited', formVisited, 'active-visited');
  set('btnWishlist', formWish, 'active-wishlist');
  // Persönliche Felder nur, wenn "Besucht" dabei ist (Eingaben bleiben beim Umschalten erhalten)
  document.querySelectorAll('.personal-only').forEach(el => { el.hidden = !formVisited; });
  // Voraussichtliches Besuchsdatum nur, solange "Möchte ich besuchen" an ist
  document.querySelectorAll('.wish-only').forEach(el => { el.hidden = !formWish; });
  const note = document.getElementById('personalHiddenNote');
  if (note) note.hidden = formVisited;
  if (!formVisited) closeCompanionSuggest();
  const hint = document.getElementById('statusHint');
  if (hint) {
    hint.classList.remove('is-warn');
    hint.innerHTML = formVisited && formWish
      ? `${ico('repeat')}<span>Nochmal hin: steht unter „Besucht“ und auf der Merkliste – zählt aber als ein Ort.</span>`
      : '';
  }
}
function toggleStatusFlag(which) {
  const visited = which === 'visited' ? !formVisited : formVisited;
  const wish    = which === 'wishlist' ? !formWish : formWish;
  if (!visited && !wish) {
    const hint = document.getElementById('statusHint');
    if (hint) { hint.classList.add('is-warn'); hint.innerHTML = `${ico('alert')}<span>Mindestens eins muss gewählt sein.</span>`; }
    return;
  }
  setStatusFlags(visited, wish);
}
// Alter Name (falls noch irgendwo benutzt): setzt genau einen Status
function setStatus(s) { setStatusFlags(s !== 'wishlist', s === 'wishlist'); }

// ── KOORDINATEN-FELD ──
// Liest Text wie "48.2093, 16.3725" (und mehr, über parseCoordinates aus js/search.js).
function readCoordinates(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  let res = null;
  if (typeof parseCoordinates === 'function') {
    try { res = parseCoordinates(t); } catch (e) { res = null; }
  } else {
    // Einfacher Ersatz, solange parseCoordinates fehlt: "lat, lng" oder deutsch "48,2093; 16,3725"
    let m = /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/.exec(t);
    if (!m) m = /^(-?\d+(?:,\d+)?)\s*(?:;|\s|,\s+)\s*(-?\d+(?:,\d+)?)$/.exec(t);
    if (m) res = { lat: parseFloat(m[1].replace(',', '.')), lng: parseFloat(m[2].replace(',', '.')) };
  }
  if (!res) return null;
  const lat = Number(res.lat), lng = Number(res.lng);
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
function updateCoordHint() {
  const input = document.getElementById('fieldCoords');
  const hint  = document.getElementById('coordHint');
  if (!input || !hint) return;
  const text = input.value.trim();
  const res  = readCoordinates(text);
  hint.classList.remove('is-ok', 'is-bad');
  input.classList.remove('is-invalid');
  if (!text) {
    hint.textContent = 'Dezimal, Grad/Minuten oder Google-Maps-Link – oder auf der Karte auswählen.';
  } else if (res) {
    hint.textContent = `✓ ${res.lat.toFixed(5)}, ${res.lng.toFixed(5)}`;
    hint.classList.add('is-ok');
  } else if (typeof isGoogleShortLink === 'function' && isGoogleShortLink(text)) {
    hint.textContent = GOOGLE_SHORTLINK_HINT;
    hint.classList.add('is-bad');
    input.classList.add('is-invalid');
  } else {
    hint.textContent = 'Format nicht erkannt';
    hint.classList.add('is-bad');
    input.classList.add('is-invalid');
  }
}

// Standort auf der Karte wählen: Formular ist währenddessen komplett ausgeblendet
function startPickingLocation() {
  pickingMode = true;
  closeCompanionSuggest();
  document.getElementById('map').classList.add('picking-location');
  document.getElementById('pickOverlay').classList.add('active');
  document.getElementById('modalBackdrop').classList.add('is-picking');
  // Aktuelle Eingabe auf der Karte zeigen, damit man weiß, wo man ist
  const cur = readCoordinates(document.getElementById('fieldCoords').value);
  if (cur) map.setView([cur.lat, cur.lng], Math.max(map.getZoom(), 13));
}
function stopPickingLocation() {
  pickingMode = false;
  document.getElementById('map').classList.remove('picking-location');
  document.getElementById('pickOverlay').classList.remove('active');
  document.getElementById('modalBackdrop').classList.remove('is-picking');
}

// ── BEGLEITUNG ──
// company: 'alone' | 'friends' | null; nochmal Klick auf die aktive Auswahl hebt sie auf
// companions = Accounts, names = freie Namen (beide nur beim Öffnen des Formulars übergeben)
function setCompany(company, companions, names) {
  if (companions !== undefined) {
    formCompanions = [...companions].map(normalizeUsername).filter(Boolean);
    formCompanionNames = [...(names || [])].map(cleanPersonName).filter(Boolean);
    accountLookupCache.clear();
  }
  else if (company === formCompany) company = null;
  formCompany = company === 'alone' || company === 'friends' ? company : null;
  const set = (id, on) => { const b = document.getElementById(id); b.classList.toggle('active-company', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); };
  set('btnAlone', formCompany === 'alone');
  set('btnFriends', formCompany === 'friends');
  document.getElementById('companionGroup').hidden = formCompany !== 'friends';
  document.getElementById('companionInput').value = '';
  closeCompanionSuggest();
  renderCompanionChips();
}
// Erlaubt: Buchstaben (auch Umlaute), Ziffern, _ . -  · höchstens 30 Zeichen; alles andere fällt weg
function normalizeUsername(s) {
  return String(s || '').trim().replace(/^@+/, '').toLowerCase().replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_.\-]/gu, '').slice(0, 30);
}
// Freier Name (Person ohne Account): Groß/klein bleibt, Leerzeichen zusammengefasst, max. 40 Zeichen
function cleanPersonName(s) {
  return String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
}
// Account-Chip (echter Benutzername)
function addCompanion(name) {
  const n = normalizeUsername(name);
  if (!n) return;
  if (!formCompanions.includes(n)) formCompanions.push(n);
  // gleicher Text war vorher als freier Name drin → durch den Account ersetzen
  formCompanionNames = formCompanionNames.filter(x => normalizeUsername(x) !== n);
  renderCompanionChips();
}
// Name-Chip (ohne Account)
function addCompanionName(name) {
  const n = cleanPersonName(name);
  if (!n) return;
  const low = n.toLowerCase();
  if (!formCompanionNames.some(x => x.toLowerCase() === low) && !formCompanions.includes(normalizeUsername(n))) formCompanionNames.push(n);
  renderCompanionChips();
}
// Suche nach echten Accounts (js/clans.js). Ergebnisse werden pro Formular-Öffnung gemerkt.
const accountLookupCache = new Map();
function lookupAccounts(text) {
  const key = String(text || '').trim().toLowerCase();
  if (!key || typeof window.LPClans?.suggestUsernames !== 'function') return Promise.resolve([]);
  if (!accountLookupCache.has(key)) {
    accountLookupCache.set(key, Promise.resolve()
      .then(() => window.LPClans.suggestUsernames(String(text).trim()))
      .then(r => Array.isArray(r) ? [...new Set(r.map(normalizeUsername))].filter(Boolean) : [])
      .catch(() => []));
  }
  return accountLookupCache.get(key);
}
// Enter/Komma ohne gewählten Vorschlag: genau ein existierender Account → Account-Chip, sonst Name-Chip
async function commitCompanionText(text) {
  const t = cleanPersonName(text);
  if (!t) return;
  const n = normalizeUsername(t);
  const accounts = n ? await lookupAccounts(t) : [];
  if (n && accounts.includes(n)) addCompanion(n); else addCompanionName(t);
}
function removeCompanion(kind, i) {
  if (kind === 'name') formCompanionNames.splice(i, 1); else formCompanions.splice(i, 1);
  renderCompanionChips();
  document.getElementById('companionInput').focus();
}
function renderCompanionChips() {
  const chip = (kind, n, i) => {
    const isAcc = kind === 'account';
    return `<span class="person-chip ${isAcc ? 'is-account' : 'is-name'}" title="${isAcc ? 'Account' : 'Name ohne Account'}">${ico(isAcc ? 'user' : 'tag')}${escHtml(n)}<button type="button" onclick="event.stopPropagation(); removeCompanion('${kind}', ${i})" aria-label="${escHtml(n)} entfernen" title="Entfernen">${ico('x')}</button></span>`;
  };
  document.getElementById('companionChips').innerHTML =
    formCompanions.map((n, i) => chip('account', n, i)).join('') +
    formCompanionNames.map((n, i) => chip('name', n, i)).join('');
}
// Klick (oder Enter) auf einen Vorschlag
function pickCompanionOption(btn) {
  if (!btn) return;
  if (btn.dataset.kind === 'name') addCompanionName(btn.dataset.name); else addCompanion(btn.dataset.name);
  const input = document.getElementById('companionInput');
  input.value = ''; closeCompanionSuggest(); input.focus();
}
function onCompanionKey(e) {
  const input = e.target;
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    const active = document.querySelector('#companionSuggest .companion-option.is-active');
    if (active) { pickCompanionOption(active); return; }
    const text = input.value;
    input.value = ''; closeCompanionSuggest();
    commitCompanionText(text);
  } else if (e.key === 'Backspace' && !input.value && (formCompanions.length || formCompanionNames.length)) {
    // letzter Chip (Namen stehen hinter den Accounts)
    if (formCompanionNames.length) formCompanionNames.pop(); else formCompanions.pop();
    renderCompanionChips();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const opts = [...document.querySelectorAll('#companionSuggest .companion-option')];
    if (!opts.length) return;
    e.preventDefault();
    let i = opts.findIndex(o => o.classList.contains('is-active'));
    i = e.key === 'ArrowDown' ? (i + 1) % opts.length : (i <= 0 ? opts.length - 1 : i - 1);
    opts.forEach((o, k) => o.classList.toggle('is-active', k === i));
  } else if (e.key === 'Escape' && document.getElementById('companionSuggest').classList.contains('open')) {
    e.stopPropagation(); closeCompanionSuggest();
  }
}
let companionSuggestTimer = null, companionSuggestSeq = 0;
function onCompanionInput() {
  const input = document.getElementById('companionInput');
  // Eingefügter Text mit Kommas → mehrere Personen
  if (input.value.includes(',')) {
    const parts = input.value.split(',');
    input.value = parts.pop();
    parts.forEach(commitCompanionText);
  }
  clearTimeout(companionSuggestTimer);
  const text = cleanPersonName(input.value);
  const seq = ++companionSuggestSeq;
  if (!text) { closeCompanionSuggest(); return; }
  // Sofort: Option "als Name hinzufügen"; Account-Vorschläge kommen kurz danach dazu
  renderCompanionSuggest(text, []);
  companionSuggestTimer = setTimeout(async () => {
    const names = await lookupAccounts(text);
    if (seq !== companionSuggestSeq) return; // veraltete Antwort
    renderCompanionSuggest(text, names.filter(n => !formCompanions.includes(n)).slice(0, 8));
  }, 200);
}
function renderCompanionSuggest(text, accounts) {
  const box = document.getElementById('companionSuggest');
  if (!box) return;
  const acc = accounts.map(n => `<button type="button" class="companion-option is-account" role="option" data-kind="account" data-name="${escHtml(n)}"
      onmousedown="event.preventDefault()" onclick="pickCompanionOption(this)">${ico('user')}<span class="companion-option-text">${escHtml(n)}</span><span class="companion-option-tag">Account</span></button>`).join('');
  const nameOpt = `<button type="button" class="companion-option is-name" role="option" data-kind="name" data-name="${escHtml(text)}"
      onmousedown="event.preventDefault()" onclick="pickCompanionOption(this)">${ico('tag')}<span class="companion-option-text">„${escHtml(text)}“ als Name hinzufügen</span><span class="companion-option-tag">ohne Account</span></button>`;
  box.innerHTML = acc + nameOpt;
  box.classList.add('open');
}
function closeCompanionSuggest() {
  const box = document.getElementById('companionSuggest');
  if (box) { box.classList.remove('open'); box.innerHTML = ''; }
}
document.addEventListener('click', e => { if (!e.target.closest('#companionGroup')) closeCompanionSuggest(); });

let savingPlace = false;
async function savePlace() {
  if (!requireLogin()) return;
  const name = document.getElementById('fieldName').value.trim();
  const cat  = document.getElementById('fieldCategory').value;
  const note = document.getElementById('fieldNote').value.trim();
  const danger = document.getElementById('fieldDanger').value.trim();
  const date = document.getElementById('fieldDate').value;
  const plannedDate = document.getElementById('fieldPlannedDate')?.value || '';
  const condition = document.getElementById('fieldCondition').value;
  const coordText = document.getElementById('fieldCoords').value.trim();
  const coords = readCoordinates(coordText);
  if (!name) { alert('Bitte einen Namen eingeben.'); return; }
  if (!coords) {
    alert(coordText ? 'Die Koordinaten wurden nicht erkannt. Beispiel: 48.2093, 16.3725' : 'Bitte einen Standort festlegen.');
    return;
  }
  const { lat, lng } = coords;
  if (photoImporting > 0) { setPhotoMsg('Fotos werden noch gespeichert – einen Moment, dann nochmal auf „Speichern“.', 'info'); return; }
  // Doppelklick-Schutz: während gespeichert wird, ist der Button gesperrt
  if (savingPlace) return;
  savingPlace = true;
  const saveBtn = document.querySelector('.btn-save');
  if (saveBtn) saveBtn.disabled = true;
  let savedPlace, ok, photosBefore = [];
  try {
    // Begleitung: Rest im Eingabefeld (ohne Enter) auch übernehmen
    if (formVisited && formCompany === 'friends') {
      const input = document.getElementById('companionInput');
      const rest = input.value;
      input.value = ''; closeCompanionSuggest();
      if (rest.trim()) await commitCompanionText(rest);
    }
    // Status: 'visited' | 'wishlist'; revisit nur zusammen mit 'visited'
    const status = formVisited ? 'visited' : 'wishlist';
    const placeData = { name, category: cat, status, lat, lng, note, photoIds: pendingPhotos.slice(0, MAX_PHOTOS_PER_PLACE), fav: formFav, difficulty: formDifficulty, danger, condition };
    if (formVisited) {
      placeData.date = date;
      placeData.visitedWith = formCompany;
      placeData.companions = formCompany === 'friends' ? [...formCompanions] : [];
      placeData.companionNames = formCompany === 'friends' ? [...formCompanionNames] : [];
      if (formWish) placeData.revisit = true;
    }
    // Voraussichtliches Besuchsdatum nur mit "Möchte ich besuchen"
    if (formWish && isIsoDate(plannedDate)) placeData.plannedDate = plannedDate;
    // Nur "Möchte ich besuchen": persönliche Felder gar nicht speichern (auch alte Werte weg)
    const strip = obj => {
      delete obj.photos; // alte Base64-Fotos nicht mehr speichern
      if (!formVisited) ['date', 'visitedWith', 'companions', 'companionNames'].forEach(k => delete obj[k]);
      if (!(formVisited && formWish)) delete obj.revisit;
      if (!(formWish && isIsoDate(plannedDate))) delete obj.plannedDate;
      return obj;
    };
    if (editingId) {
      const idx = places.findIndex(p => p.id === editingId);
      const before = places[idx];
      photosBefore = placePhotoIds(before);
      savedPlace = strip({ ...before, ...placeData });
      ok = await savePlaceToFirebase(savedPlace);
      if (ok !== false) {
        places[idx] = savedPlace;
        removeMarker(editingId);
        addMarker(savedPlace);
      }
    } else {
      savedPlace = strip({ id: newPlaceId(), ...placeData });
      ok = await savePlaceToFirebase(savedPlace);
      if (ok !== false) {
        places.push(savedPlace);
        addMarker(savedPlace);
      }
    }
  } finally {
    savingPlace = false;
    if (saveBtn) saveBtn.disabled = false;
  }
  if (ok === false) {
    alert(window._lastPlaceSaveError || 'Speichern fehlgeschlagen. Bitte Internetverbindung prüfen und nochmal versuchen.');
    return;
  }
  // Fotos: entfernte löschen, neue als eigene markieren und an andere Geräte schicken
  try { await finishFormPhotos(savedPlace, photosBefore); }
  catch (e) { console.error('Fotos nach dem Speichern:', e); }
  // Clan-Freigabe (js/clans.js) – Fehler dort sollen das Speichern nicht stören
  try { await window.LPClans?.onPlaceSaved?.(savedPlace); }
  catch (e) { console.error('Clan-Freigabe fehlgeschlagen:', e); }
  const wasEditing = editingId;
  // Für Kalender, Inbox (Begleiter-Vorschläge) usw.
  try { window.dispatchEvent(new CustomEvent('lp:place-saved', { detail: { place: savedPlace, isNew: !wasEditing } })); }
  catch (e) { console.error('lp:place-saved:', e); }
  closeModal(); renderSidebar();
  if (wasEditing) openDetail(wasEditing);
}

async function deletePlace(id) {
  if (!requireLogin("Melde dich an, um Orte zu verwalten.")) return;
  if (!confirm('Diesen Ort wirklich löschen?')) return;
  const ok = await deletePlaceFromFirebase(id);
  if (ok === false) { alert('Löschen fehlgeschlagen. Bitte nochmal versuchen.'); return; }
  const deleted = places.find(p => p.id === id);
  places = places.filter(p => p.id !== id);
  // Fotos des Ortes auf diesem Gerät mit löschen (außer ein anderer Ort benutzt dasselbe Foto)
  if (deleted && window.PhotoStore) {
    placePhotoIds(deleted).filter(pid => !photoUsedByOtherPlace(pid, id))
      .forEach(pid => window.PhotoStore.remove(pid).catch(e => console.warn('Foto löschen:', e)));
  }
  removeMarker(id);
  closeDetail(); renderSidebar();
  window.dispatchEvent(new CustomEvent('lp:place-deleted', { detail: { id } }));
}

// ── FOTOS IM FORMULAR ──
function photoUsedByOtherPlace(photoId, exceptPlaceId) {
  return places.some(p => p.id !== exceptPlaceId && placePhotoIds(p).includes(photoId));
}
function setPhotoMsg(text, kind) {
  const el = document.getElementById('photoUploadMsg');
  if (!el) return;
  el.textContent = text || '';
  el.className = 'photo-upload-msg' + (text ? ' is-' + (kind || 'error') : '');
}
// Neu importierte, aber nicht gespeicherte Fotos wieder löschen (Abbrechen/Schließen)
function discardFormPhotos() {
  formGen++;
  const ids = [...formAddedPhotos];
  formAddedPhotos = new Set();
  formSyncPhotos = new Set();
  if (!window.PhotoStore) return;
  ids.filter(pid => !photoUsedByOtherPlace(pid, null))
    .forEach(pid => window.PhotoStore.remove(pid).catch(e => console.warn('Foto verwerfen:', e)));
}
// Nach erfolgreichem Speichern: entfernte Fotos löschen, Fotos dem Ort zuordnen, neue an andere Geräte schicken
async function finishFormPhotos(place, photosBefore) {
  const now = placePhotoIds(place);
  const removed = photosBefore.filter(pid => !now.includes(pid) && !photoUsedByOtherPlace(pid, place.id));
  const orphans = [...formAddedPhotos].filter(pid => !now.includes(pid) && !photoUsedByOtherPlace(pid, place.id));
  const added = now.filter(pid => formSyncPhotos.has(pid) && !photosBefore.includes(pid));
  formAddedPhotos = new Set(); // gehören jetzt zum Ort → closeModal löscht sie nicht
  formSyncPhotos = new Set();
  if (!window.PhotoStore) return;
  for (const pid of [...removed, ...orphans]) {
    try { await window.PhotoStore.remove(pid); } catch (e) { console.warn('Foto löschen:', e); }
  }
  if (now.length) await window.PhotoStore.adopt?.(now, { owner: 'own', ref: place.id });
  if (added.length && typeof window.PhotoSync?.afterPhotosAdded === 'function') {
    // Nicht abwarten: das Hochladen (bis 30 × 15 MB) soll das Speichern/Schließen des Formulars nicht blockieren
    Promise.resolve().then(() => window.PhotoSync.afterPhotosAdded(added))
      .catch(e => console.error('Fotos an andere Geräte schicken:', e));
  }
}

async function handlePhotoUpload(e) {
  const input = e.target;
  const files = Array.from(input.files || []);
  input.value = '';
  if (!files.length) return;
  if (!requireLogin('Melde dich an, um Fotos zu speichern.')) return;
  if (!window.PhotoStore) { setPhotoMsg('Fotos können gerade nicht gespeichert werden.'); return; }
  const errors = [];
  const free = MAX_PHOTOS_PER_PLACE - pendingPhotos.length;
  if (free <= 0) { setPhotoMsg(`Maximal ${MAX_PHOTOS_PER_PLACE} Fotos pro Ort.`); return; }
  // Erst alle prüfen (schnell, ohne Speichern), dann nacheinander importieren
  const valid = [];
  files.forEach(f => { const v = window.PhotoStore.validate(f); if (v.ok) valid.push(f); else errors.push(v.error); });
  if (valid.length > free) {
    errors.push(`Maximal ${MAX_PHOTOS_PER_PLACE} Fotos pro Ort – ${valid.length - free} ${valid.length - free === 1 ? 'Foto wurde' : 'Fotos wurden'} nicht übernommen.`);
    valid.length = free;
  }
  const gen = formGen;
  setPhotoMsg(errors.join('\n'));
  for (const f of valid) {
    photoImporting++;
    renderPhotoPreview();
    try {
      const res = await window.PhotoStore.importFile(f, { owner: 'own', ref: editingId || null });
      // Formular inzwischen geschlossen/gewechselt? Dann Foto gleich wieder löschen.
      if (gen !== formGen) { window.PhotoStore.remove(res.id).catch(() => {}); continue; }
      pendingPhotos.push(res.id);
      formAddedPhotos.add(res.id);
      formSyncPhotos.add(res.id);
    } catch (err) {
      console.warn('Foto-Import:', err);
      errors.push(err && err.message ? err.message : 'Ein Foto konnte nicht gespeichert werden.');
    } finally {
      photoImporting--;
      renderPhotoPreview();
      setPhotoMsg(errors.join('\n'));
    }
  }
}
function renderPhotoPreview() {
  const row = document.getElementById('photoPreviewRow');
  if (!row) return;
  row.innerHTML = pendingPhotos.map((pid, i) =>
    `<div class="photo-preview-item">${photoImg(pid, 'thumb', 'Vorschau')}<button type="button" class="photo-remove" onclick="removePhoto(${i})" aria-label="Foto entfernen" title="Foto entfernen">${ico('x')}</button></div>`).join('')
    + (photoImporting > 0 ? '<div class="photo-preview-item is-loading" role="status" aria-label="Foto wird gespeichert"><span class="ph-spinner"></span></div>' : '');
  hydratePhotos(row);
}
function removePhoto(i) {
  const pid = pendingPhotos[i];
  pendingPhotos.splice(i, 1);
  // Gerade erst hinzugefügt und noch nicht gespeichert → sofort löschen. Gespeicherte Fotos erst beim Speichern.
  if (pid && formAddedPhotos.has(pid)) {
    formAddedPhotos.delete(pid); formSyncPhotos.delete(pid);
    window.PhotoStore?.remove(pid).catch(() => {});
  }
  renderPhotoPreview();
}

// ── LIGHTBOX ── (großes Foto, blättern, „In Fotos sichern“)
let lightboxState = { ids: [], idx: 0, name: '' };
function openLightbox(placeId, idx) {
  const place = places.find(p => p.id === placeId);
  const ids = placePhotoIds(place);
  if (!ids.length) return;
  lightboxState = { ids, idx: Math.min(Math.max(0, idx | 0), ids.length - 1), name: place.name || '' };
  document.getElementById('lightbox').classList.add('open');
  showLightboxPhoto();
}
function showLightboxPhoto() {
  const { ids, idx, name } = lightboxState;
  const img = document.getElementById('lightboxImg');
  if (!img || !ids.length) return;
  img.setAttribute('data-photo-id', ids[idx]);
  img.setAttribute('data-photo-size', 'full');
  img.alt = `Foto ${idx + 1} von ${ids.length}${name ? ' – ' + name : ''}`;
  const multi = ids.length > 1;
  const cnt = document.getElementById('lightboxCount');
  if (cnt) { cnt.textContent = multi ? `${idx + 1} / ${ids.length}` : ''; cnt.hidden = !multi; }
  document.querySelectorAll('#lightbox .lightbox-nav').forEach(b => { b.hidden = !multi; });
  const saveBtn = document.querySelector('#lightbox .lightbox-save');
  if (saveBtn) saveBtn.disabled = true;
  if (!window.PhotoStore) return;
  window.PhotoStore.hydrate(document.getElementById('lightbox')).then(() => {
    // „In Fotos sichern“ nur, wenn das Original auf diesem Gerät lesbar ist
    if (saveBtn && img.getAttribute('data-photo-id') === ids[idx]) {
      saveBtn.disabled = img.classList.contains('ph-missing') || img.classList.contains('ph-lowres');
    }
  });
}
function lightboxStep(dir) {
  const n = lightboxState.ids.length;
  if (n < 2) return;
  lightboxState.idx = (lightboxState.idx + dir + n) % n;
  showLightboxPhoto();
}
async function lightboxSave() {
  const id = lightboxState.ids[lightboxState.idx];
  if (!id || !window.PhotoStore) return;
  const ok = await window.PhotoStore.saveToDevice(id, { name: lightboxState.name });
  if (!ok && !(await window.PhotoStore.has(id))) showHint('Dieses Foto ist nicht auf diesem Gerät.');
}
function closeLightbox() {
  const lb = document.getElementById('lightbox');
  if (!lb.classList.contains('open')) return;
  lb.classList.remove('open');
  const img = document.getElementById('lightboxImg');
  img.removeAttribute('src'); img.removeAttribute('data-photo-id'); delete img.dataset.phLoaded;
  lightboxState = { ids: [], idx: 0, name: '' };
}
// Wischen auf dem Handy
(function () {
  const lb = document.getElementById('lightbox');
  if (!lb) return;
  let x0 = null, y0 = 0;
  lb.addEventListener('touchstart', e => { if (e.touches.length === 1) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
  lb.addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) lightboxStep(dx < 0 ? 1 : -1);
  }, { passive: true });
})();
// Neue/entfernte Fotos (Import, Sync von anderen Geräten, Ordner-Zugriff erlaubt) → Bilder neu füllen
window.addEventListener('lp:photos-changed', () => {
  hydratePhotos(document.getElementById('placeList'));
  hydratePhotos(document.getElementById('detailBody'));
  hydratePhotos(document.getElementById('photoPreviewRow'));
  if (document.getElementById('lightbox')?.classList.contains('open')) showLightboxPhoto();
});
function escHtml(str) { return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function showHint(msg) { const h = document.getElementById('mapHint'); h.textContent = msg; h.style.opacity = '1'; clearTimeout(h._t); h._t = setTimeout(() => { h.style.opacity = '0'; }, 2500); }

document.addEventListener('keydown', e => {
  const lbOpen = document.getElementById('lightbox')?.classList.contains('open');
  if (lbOpen && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); lightboxStep(e.key === 'ArrowRight' ? 1 : -1); return; }
  if (e.key !== 'Escape') return;
  if (lbOpen) { closeLightbox(); return; }
  if (pickingMode) { cancelPickingLocation(); return; }
  const fp = document.getElementById('filterPanel');
  if (fp && !fp.hidden) { closeFilterPanel(); document.getElementById('fMore').focus(); return; }
  closeModal(); closeLightbox();
});

// Standort-Auswahl abbrechen (Esc oder Knopf oben auf der Karte) – Formular erscheint wieder unverändert
function cancelPickingLocation() {
  stopPickingLocation();
}

// Handy: Seitenleiste schließt sich bei Tipp außerhalb
document.addEventListener('click', e => {
  const sb = document.getElementById('sidebar');
  if (!sb.classList.contains('open')) return;
  if (!e.target.isConnected || e.target.closest('#sidebar, .btn-menu-toggle')) return;
  sb.classList.remove('open');
});
window.addEventListener('resize', () => { map.invalidateSize(); });
document.getElementById('modalBackdrop').addEventListener('click', e => { if (e.target === document.getElementById('modalBackdrop')) closeModal(); });
