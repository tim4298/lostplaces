'use strict';
// ── KARTE, LISTE, DETAILS, FORMULAR ──

// ── MAP ──
const CATEGORY_ICONS = {
  'Fabrik':'🏭','Krankenhaus':'🏥','Schloss':'🏰','Hotel':'🏨',
  'Kirche':'⛪','Schule':'🏫','Militär':'🪖','Bahnhof':'🚉',
  'Freizeitpark':'🎢','Sonstiges':'🏚'
};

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
  x:        '<path d="M18 6 6 18M6 6l12 12"/>'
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

let places        = [];
let editingId     = null;
let pendingPhotos = [];
let activeId      = null;
let visFilter     = 'all';
let formStatus    = 'visited';
let coordMethod   = 'coords';
let pickingMode   = false;
let pickedLat     = null;
let pickedLng     = null;
let formFav       = false;
let formDifficulty = 1;

const LAYERS = {
  // Straßenkarte: OpenStreetMap, per CSS-Filter (Klasse tiles-dark in app.css) dunkel eingefärbt
  street: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>', maxZoom: 19, className: 'tiles-dark' }),
  satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: '© Esri World Imagery', maxZoom: 19, className: 'tiles-sat' })
};

const map = L.map('map', { center: [50, 14], zoom: 5, zoomControl: false, layers: [LAYERS.street], minZoom: 3, maxBounds: [[-85, -180], [85, 180]], maxBoundsViscosity: 1.0 });
L.control.zoom({ position: 'bottomright' }).addTo(map);
let currentLayer = 'street';

const clusterGroup = L.markerClusterGroup({
  maxClusterRadius: 50,
  iconCreateFunction: function(cluster) {
    const count = cluster.getChildCount();
    const size = count < 10 ? 40 : count < 50 ? 46 : 54;
    return L.divIcon({ html: `<div class="cluster-icon"><span>${count}</span></div>`, className: 'cluster-wrap', iconSize: [size, size], iconAnchor: [size/2, size/2] });
  }
});
map.addLayer(clusterGroup);

function switchLayer(name) {
  if (name === currentLayer) return;
  map.removeLayer(LAYERS[currentLayer]);
  map.addLayer(LAYERS[name]);
  currentLayer = name;
  document.getElementById('btnStreet').classList.toggle('active', name === 'street');
  document.getElementById('btnSatellite').classList.toggle('active', name === 'satellite');
}

map.on('click', (e) => {
  if (pickingMode) {
    pickedLat = e.latlng.lat; pickedLng = e.latlng.lng;
    stopPickingLocation();
    document.getElementById('pickHint').textContent = `✓ Gewählt: ${pickedLat.toFixed(5)}, ${pickedLng.toFixed(5)}`;
    document.getElementById('btnPickLocation').classList.remove('picking');
    document.getElementById('btnPickLocation').textContent = 'Standort neu auswählen';
    showHint('Standort gesetzt ✓');
  }
});

// City search
let citySearchTimeout = null, citySuggestions = [];
function onCityInput() { clearTimeout(citySearchTimeout); const val = document.getElementById('citySearchInput').value.trim(); if (val.length < 2) { closeCitySuggestions(); return; } citySearchTimeout = setTimeout(() => fetchCitySuggestions(val), 350); }
function onCityKey(e) { if (e.key === 'Enter') doSearchCity(); if (e.key === 'Escape') closeCitySuggestions(); }
async function fetchCitySuggestions(q) { try { const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=6`, { headers: { 'Accept-Language': 'de' } }); citySuggestions = await res.json(); renderCitySuggestions(); } catch(e) { closeCitySuggestions(); } }
function renderCitySuggestions() { const box = document.getElementById('citySuggestions'); if (!citySuggestions.length) { closeCitySuggestions(); return; } box.innerHTML = citySuggestions.map((s,i) => `<div class="city-suggestion-item" onclick="selectCitySuggestion(${i})">${ico('pin')}<span>${escHtml(s.display_name)}</span></div>`).join(''); box.classList.add('open'); }
function selectCitySuggestion(i) { const s = citySuggestions[i]; document.getElementById('citySearchInput').value = s.display_name.split(',')[0]; closeCitySuggestions(); map.flyTo([parseFloat(s.lat), parseFloat(s.lon)], 14, { duration: 1.2 }); }
function doSearchCity() { const val = document.getElementById('citySearchInput').value.trim(); if (!val) return; if (citySuggestions.length) { selectCitySuggestion(0); return; } fetchCitySuggestions(val).then(() => { if (citySuggestions.length) selectCitySuggestion(0); }); }
function closeCitySuggestions() { document.getElementById('citySuggestions').classList.remove('open'); }
document.addEventListener('click', e => { if (!e.target.closest('.city-search-wrap')) closeCitySuggestions(); });

// Markers
const markerMap = {};
function makeIcon(place, highlight = false) {
  const emoji = CATEGORY_ICONS[place.category] || '🏚';
  // Stecknadel: grün = besucht, blau = Merkliste, rot = gerade ausgewählt, Stern = Favorit
  const cls = 'map-pin'
    + (place.status === 'wishlist' ? ' is-wishlist' : ' is-visited')
    + (highlight ? ' is-active' : '')
    + (place.fav ? ' is-fav' : '');
  const fav = place.fav ? `<span class="map-pin-fav">${ico('star', 'ic-fill')}</span>` : '';
  return L.divIcon({
    className: 'map-pin-wrap',
    html: `<div class="${cls}"><div class="map-pin-head"><span class="map-pin-emoji">${emoji}</span></div>${fav}</div>`,
    iconSize: [40, 46], iconAnchor: [20, 41], tooltipAnchor: [0, -38]
  });
}
function addMarker(place) {
  const marker = L.marker([place.lat, place.lng], { icon: makeIcon(place), riseOnHover: true });
  const emoji = CATEGORY_ICONS[place.category] || '🏚';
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
  let visible;
  if (visFilter === 'none') visible = false;
  else if (visFilter === 'all') visible = true;
  else if (visFilter === 'fav') visible = !!place.fav;
  else visible = place.status === visFilter;
  if (visible) { if (!clusterGroup.hasLayer(markerMap[place.id])) clusterGroup.addLayer(markerMap[place.id]); }
  else         { if (  clusterGroup.hasLayer(markerMap[place.id])) clusterGroup.removeLayer(markerMap[place.id]); }
}
function applyAllVisibility() { places.forEach(p => applyVisibility(p)); }

function setVisFilter(f) {
  visFilter = f;
  ['fAll','fVisited','fWishlist','fFav','fNone'].forEach(id => document.getElementById(id).className = 'filter-btn');
  const btnMap = { all:'fAll', visited:'fVisited', wishlist:'fWishlist', fav:'fFav', none:'fNone' };
  const clsMap = { all:'active', visited:'active-green', wishlist:'active-blue', fav:'active-gold', none:'active' };
  document.getElementById(btnMap[f]).classList.add('filter-btn', clsMap[f]);
  applyAllVisibility(); renderSidebar();
}

function toggleSidebar() { document.getElementById('sidebar').classList.toggle('open'); }

function renderSidebar() {
  const list   = document.getElementById('placeList');
  const filter = document.getElementById('searchInput').value.toLowerCase();
  const filtered = places.filter(p => p.name.toLowerCase().includes(filter) || p.category.toLowerCase().includes(filter));
  const visited  = filtered.filter(p => p.status === 'visited');
  const wishlist = filtered.filter(p => p.status === 'wishlist');
  // Darstellung: Anzahl neben der Überschrift, Name im Konto-Bereich der Seitenleiste (Handy)
  const countEl = document.getElementById('placeCount');
  if (countEl) countEl.textContent = places.length ? places.length : '';
  const sideUser = document.getElementById('sidebarUsername');
  const headUser = document.getElementById('headerUsername');
  if (sideUser && headUser) sideUser.textContent = headUser.textContent;
  if (!filtered.length) {
    list.innerHTML = places.length === 0
      ? `<div class="empty-list">
           <div class="empty-icon">${ico('pin')}</div>
           <div class="empty-title">Noch keine Orte</div>
           <p>Trag deinen ersten Lostplace ein –<br/>per Koordinaten oder Klick auf die Karte.</p>
           <button class="btn btn-primary btn-sm empty-add-link" onclick="openAddModal()">${ico('plus')}Ort hinzufügen</button>
         </div>`
      : `<div class="empty-list">
           <div class="empty-icon">${ico('search')}</div>
           <div class="empty-title">Keine Treffer</div>
           <p>Versuch es mit einem anderen Suchbegriff.</p>
         </div>`;
    return;
  }
  let html = '';
  if (visited.length)  { html += `<div class="list-section-title"><span class="list-section-dot dot-visited"></span>Besucht<span class="list-section-count">${visited.length}</span></div>` + visited.map(placeItemHtml).join(''); }
  if (wishlist.length) { html += `<div class="list-section-title"><span class="list-section-dot dot-wishlist"></span>Möchte ich besuchen<span class="list-section-count">${wishlist.length}</span></div>` + wishlist.map(placeItemHtml).join(''); }
  list.innerHTML = html;
}

function placeItemHtml(p) {
  const isActive = activeId === p.id;
  const activeCls = isActive ? ` active active-${p.status}` : '';
  const icon = CATEGORY_ICONS[p.category] || '🏚';
  const thumb = p.photos && p.photos.length
    ? `<img src="${escHtml(p.photos[0])}" alt="" loading="lazy" />`
    : `<span class="place-thumb-emoji">${icon}</span>`;
  const cond = p.condition ? ` · ${escHtml(CONDITION_LABELS[p.condition] || p.condition)}` : '';
  const warn = p.danger ? `<span class="place-item-warn" title="${escHtml(p.danger)}">${ico('alert')}Gefahr</span>` : '';
  const fav = p.fav ? `<span class="place-item-fav" title="Favorit">${ico('star', 'ic-fill')}</span>` : '';
  return `<div class="place-item status-${p.status === 'wishlist' ? 'wishlist' : 'visited'}${activeCls}" onclick="openDetail('${p.id}')"
      role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openDetail('${p.id}')}">
    <div class="place-thumb">${thumb}</div>
    <div class="place-item-body">
      <div class="place-item-name">${escHtml(p.name)}</div>
      <div class="place-item-meta">${escHtml(p.category)}${cond}</div>
      <div class="place-item-foot">${diffMeter(p.difficulty)}${warn}</div>
    </div>
    ${fav}
  </div>`;
}

function openDetail(id) {
  const place = places.find(p => p.id === id);
  if (!place) return;
  activeId = id; renderSidebar();
  Object.entries(markerMap).forEach(([mid, m]) => m.setIcon(makeIcon(places.find(p=>p.id===mid), mid===id)));
  map.flyTo([place.lat, place.lng], Math.max(map.getZoom(), 13), { duration: 0.8 });
  const photos = place.photos || [];
  const icon = CATEGORY_ICONS[place.category] || '🏚';
  const statusKey = place.status === 'wishlist' ? 'wishlist' : 'visited';
  const diff = Math.min(5, Math.max(1, parseInt(place.difficulty, 10) || 1));

  // Großes erstes Foto oben (oder Platzhalter mit Kategorie-Symbol)
  const heroHtml = photos.length
    ? `<button class="detail-hero" onclick="openLightbox('${id}',0)" aria-label="Foto vergrößern">
         <img src="${escHtml(photos[0])}" alt="Foto von ${escHtml(place.name)}" />
         ${photos.length > 1 ? `<span class="detail-hero-count">${ico('camera')}${photos.length} Fotos</span>` : ''}
       </button>`
    : `<div class="detail-hero is-empty status-${statusKey}">
         <span class="detail-hero-emoji">${icon}</span>
         <span class="detail-hero-note">Noch keine Fotos</span>
       </div>`;
  const moreHtml = photos.length > 1
    ? `<div class="detail-section-title">Weitere Fotos</div>
       <div class="photo-grid">${photos.slice(1).map((src,i) => `<img src="${escHtml(src)}" alt="Foto ${i+2}" loading="lazy" onclick="openLightbox('${id}',${i+1})" />`).join('')}</div>`
    : '';

  const statusChip = statusKey === 'visited'
    ? `<span class="chip chip-green">${ico('check')}Besucht</span>`
    : `<span class="chip chip-blue">${ico('bookmark')}Merkliste</span>`;
  const favChip = place.fav ? `<span class="chip chip-gold">${ico('star', 'ic-fill')}Favorit</span>` : '';
  const dangerHtml = place.danger
    ? `<div class="detail-danger" role="note">${ico('alert')}
         <div><div class="detail-danger-title">Gefahrenhinweis</div><div class="detail-danger-text">${escHtml(place.danger)}</div></div>
       </div>`
    : '';
  const condText = place.condition ? escHtml(CONDITION_LABELS[place.condition] || place.condition) : '';
  const dateText = place.date ? formatDateDe(place.date) : '';

  document.getElementById('detailBody').innerHTML = `
    ${heroHtml}
    <div class="detail-content">
      <div class="detail-kicker"><span class="chip">${icon} ${escHtml(place.category)}</span>${statusChip}${favChip}</div>
      <h2 class="detail-name">${escHtml(place.name)}</h2>
      <div class="detail-coords">${ico('pin')}${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}</div>
      ${dangerHtml}
      <div class="detail-stats">
        <div class="stat"><div class="stat-label">${ico('bars')}Schwierigkeit</div><div class="stat-value">${diffMeter(diff)}<span>${diff} / 5</span></div></div>
        <div class="stat"><div class="stat-label">${ico('building')}Zustand</div><div class="stat-value${condText ? '' : ' is-empty'}" title="${condText}">${condText || '–'}</div></div>
        <div class="stat"><div class="stat-label">${ico('calendar')}Besucht am</div><div class="stat-value${dateText ? '' : ' is-empty'}">${dateText || '–'}</div></div>
      </div>
      ${moreHtml}
      <div class="detail-section-title">Notizen</div>
      <div class="detail-note">${place.note ? escHtml(place.note) : '<span class="detail-note-empty">Keine Notizen.</span>'}</div>
      <div class="detail-actions">
        <button class="btn btn-secondary btn-edit" onclick="openEditModal('${id}')">${ico('edit')}Bearbeiten</button>
        <button class="btn btn-danger btn-delete" onclick="deletePlace('${id}')" title="Ort löschen">${ico('trash')}Löschen</button>
      </div>
      <div class="route-section">
        <div class="route-title">${ico('car')}Route planen</div>
        <div class="route-input-row">
          <div class="route-field">${ico('pin')}
            <input class="route-input" id="routeFrom" placeholder="Startpunkt, z.B. Köln" aria-label="Startpunkt" onkeydown="if(event.key==='Enter') calcRoute('${id}')" />
          </div>
          <button class="btn btn-primary btn-route" onclick="calcRoute('${id}')">${ico('nav')}Los</button>
        </div>
        <div class="route-result" id="routeResult" aria-live="polite"></div>
      </div>
    </div>`;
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

async function calcRoute(placeId) {
  const place = places.find(p => p.id === placeId);
  if (!place) return;
  const fromRaw = document.getElementById('routeFrom').value.trim();
  if (!fromRaw) { showRouteResult(`<span class="route-error">${ico('alert')}Bitte Startpunkt eingeben.</span>`); return; }
  showRouteResult('<div class="route-loading"><span class="spinner-sm"></span>Route wird berechnet…</div>');
  try {
    const geoRes  = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(fromRaw)}&format=json&limit=1`, { headers: { 'Accept-Language': 'de' } });
    const geoData = await geoRes.json();
    if (!geoData.length) { showRouteResult(`<span class="route-error">${ico('alert')}Startpunkt nicht gefunden.</span>`); return; }
    const fromLat = parseFloat(geoData[0].lat), fromLon = parseFloat(geoData[0].lon);
    const osrmRes  = await fetch(`https://router.project-osrm.org/route/v1/driving/${fromLon},${fromLat};${place.lng},${place.lat}?overview=false`);
    const osrmData = await osrmRes.json();
    if (osrmData.code !== 'Ok' || !osrmData.routes.length) { showRouteResult(`<span class="route-error">${ico('alert')}Keine Route gefunden.</span>`); return; }
    const route = osrmData.routes[0];
    const durationMin = Math.round(route.duration/60);
    const distanceKm  = (route.distance/1000).toFixed(1);
    const h = Math.floor(durationMin/60), m = durationMin%60;
    const dStr = h > 0 ? `${h}h ${m}min` : `${m} min`;
    const gmUrl = `https://www.google.com/maps/dir/?api=1&origin=${fromLat},${fromLon}&destination=${place.lat},${place.lng}&travelmode=driving`;
    showRouteResult(`<div class="route-summary"><div class="route-duration">${dStr}</div><div class="route-distance">${distanceKm} km · Auto</div></div><div class="route-from">Von: ${escHtml(geoData[0].display_name.split(',').slice(0,2).join(','))}</div><a class="route-link" href="${gmUrl}" target="_blank" rel="noopener">In Google Maps öffnen ${ico('external')}</a>`);
  } catch(e) { showRouteResult(`<span class="route-error">${ico('alert')}Fehler beim Abrufen der Route.</span>`); }
}
function showRouteResult(html) { const el = document.getElementById('routeResult'); if (!el) return; el.innerHTML = html; el.classList.add('show'); }

// Form helpers
function setDifficulty(n) { formDifficulty = n; document.querySelectorAll('.diff-btn').forEach((btn,i) => btn.classList.toggle('active', i < n)); }
function toggleFav() { formFav = !formFav; const btn = document.getElementById('btnFav'); btn.textContent = formFav ? 'Favorit' : 'Als Favorit markieren'; btn.classList.toggle('active', formFav); }

function openAddModal() {
  if (!requireLogin()) return;
  editingId = null; pendingPhotos = []; pickedLat = null; pickedLng = null; formFav = false; formDifficulty = 1;
  document.getElementById('modalTitle').textContent = 'Neuen Ort eintragen';
  ['fieldName','fieldLat','fieldLng','fieldNote','fieldDanger','fieldDate'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('fieldCategory').value = 'Fabrik';
  document.getElementById('fieldCondition').value = 'Unbekannt';
  document.getElementById('photoPreviewRow').innerHTML = '';
  document.getElementById('pickHint').textContent = 'Noch kein Standort gewählt.';
  document.getElementById('btnPickLocation').textContent = 'Standort auf der Karte auswählen';
  document.getElementById('btnPickLocation').classList.remove('picking');
  document.getElementById('btnFav').textContent = 'Als Favorit markieren';
  document.getElementById('btnFav').classList.remove('active');
  setDifficulty(1); setStatus('visited'); setCoordMethod('coords');
  document.getElementById('modalBackdrop').classList.add('open');
}

function openEditModal(id) {
  if (!requireLogin("Melde dich an, um Orte zu bearbeiten.")) return;
  const place = places.find(p => p.id === id);
  if (!place) return;
  editingId = id; pendingPhotos = [...(place.photos||[])]; pickedLat = place.lat; pickedLng = place.lng; formFav = !!place.fav; formDifficulty = place.difficulty||1;
  document.getElementById('modalTitle').textContent = 'Ort bearbeiten';
  document.getElementById('fieldName').value = place.name;
  document.getElementById('fieldCategory').value = place.category;
  document.getElementById('fieldLat').value = place.lat;
  document.getElementById('fieldLng').value = place.lng;
  document.getElementById('fieldNote').value = place.note||'';
  document.getElementById('fieldDanger').value = place.danger||'';
  document.getElementById('fieldDate').value = place.date||'';
  document.getElementById('fieldCondition').value = place.condition||'Unbekannt';
  document.getElementById('pickHint').textContent = `✓ Gewählt: ${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`;
  document.getElementById('btnPickLocation').textContent = 'Standort neu auswählen';
  document.getElementById('btnFav').textContent = formFav ? 'Favorit' : 'Als Favorit markieren';
  document.getElementById('btnFav').classList.toggle('active', formFav);
  setDifficulty(formDifficulty); renderPhotoPreview(); setStatus(place.status||'visited'); setCoordMethod('coords');
  document.getElementById('modalBackdrop').classList.add('open');
}

function closeModal() { if (pickingMode) stopPickingLocation(); document.getElementById('modalBackdrop').classList.remove('open'); pendingPhotos = []; editingId = null; }
function setStatus(s) { formStatus = s; document.getElementById('btnVisited').className = 'status-btn'+(s==='visited'?' active-visited':''); document.getElementById('btnWishlist').className = 'status-btn'+(s==='wishlist'?' active-wishlist':''); }
function setCoordMethod(m) { coordMethod = m; document.getElementById('tabCoords').classList.toggle('active', m==='coords'); document.getElementById('tabCursor').classList.toggle('active', m==='cursor'); document.getElementById('panelCoords').classList.toggle('active', m==='coords'); document.getElementById('panelCursor').classList.toggle('active', m==='cursor'); }

function startPickingLocation() { pickingMode = true; document.getElementById('map').classList.add('picking-location'); document.getElementById('pickOverlay').classList.add('active'); document.getElementById('btnPickLocation').classList.add('picking'); document.getElementById('btnPickLocation').textContent = 'Warte auf Klick in die Karte…'; document.getElementById('modalBackdrop').style.pointerEvents = 'none'; document.getElementById('modalBackdrop').style.opacity = '0.15'; }
function stopPickingLocation() { pickingMode = false; document.getElementById('map').classList.remove('picking-location'); document.getElementById('pickOverlay').classList.remove('active'); document.getElementById('modalBackdrop').style.pointerEvents = ''; document.getElementById('modalBackdrop').style.opacity = ''; }

async function savePlace() {
  if (!requireLogin()) return;
  const name = document.getElementById('fieldName').value.trim();
  const cat  = document.getElementById('fieldCategory').value;
  const note = document.getElementById('fieldNote').value.trim();
  const danger = document.getElementById('fieldDanger').value.trim();
  const date = document.getElementById('fieldDate').value;
  const condition = document.getElementById('fieldCondition').value;
  let lat, lng;
  if (coordMethod === 'coords') { lat = parseFloat(document.getElementById('fieldLat').value); lng = parseFloat(document.getElementById('fieldLng').value); }
  else { lat = pickedLat; lng = pickedLng; }
  if (!name) { alert('Bitte einen Namen eingeben.'); return; }
  if (lat == null || lng == null || isNaN(lat) || isNaN(lng)) { alert('Bitte einen Standort festlegen.'); return; }
  const placeData = { name, category: cat, status: formStatus, lat, lng, note, photos: [...pendingPhotos], fav: formFav, difficulty: formDifficulty, danger, date, condition };
  if (editingId) {
    const idx = places.findIndex(p => p.id === editingId);
    places[idx] = { ...places[idx], ...placeData };
    removeMarker(editingId);
    addMarker(places[idx]);
    await savePlaceToFirebase(places[idx]);
  } else {
    const id = 'p_' + Date.now();
    const place = { id, ...placeData };
    places.push(place);
    addMarker(place);
    await savePlaceToFirebase(place);
  }
  const wasEditing = editingId;
  closeModal(); renderSidebar();
  if (wasEditing) openDetail(wasEditing);
}

async function deletePlace(id) {
  if (!requireLogin("Melde dich an, um Orte zu verwalten.")) return;
  if (!confirm('Diesen Ort wirklich löschen?')) return;
  places = places.filter(p => p.id !== id);
  removeMarker(id);
  await deletePlaceFromFirebase(id);
  closeDetail(); renderSidebar();
}

function handlePhotoUpload(e) { Array.from(e.target.files).forEach(file => { const reader = new FileReader(); reader.onload = ev => { pendingPhotos.push(ev.target.result); renderPhotoPreview(); }; reader.readAsDataURL(file); }); e.target.value = ''; }
function renderPhotoPreview() { document.getElementById('photoPreviewRow').innerHTML = pendingPhotos.map((src,i) => `<div class="photo-preview-item"><img src="${src}" alt="Vorschau"/><button class="photo-remove" onclick="removePhoto(${i})" aria-label="Foto entfernen" title="Foto entfernen">${ico('x')}</button></div>`).join(''); }
function removePhoto(i) { pendingPhotos.splice(i,1); renderPhotoPreview(); }

function openLightbox(placeId, idx) { const place = places.find(p => p.id===placeId); if (!place||!place.photos) return; document.getElementById('lightboxImg').src = place.photos[idx]; document.getElementById('lightbox').classList.add('open'); }
function closeLightbox() { document.getElementById('lightbox').classList.remove('open'); }
function escHtml(str) { return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function showHint(msg) { const h = document.getElementById('mapHint'); h.textContent = msg; h.style.opacity = '1'; clearTimeout(h._t); h._t = setTimeout(() => { h.style.opacity = '0'; }, 2500); }

document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (pickingMode) { cancelPickingLocation(); return; } closeModal(); closeLightbox(); } });

// Standort-Auswahl abbrechen (Esc oder Knopf oben auf der Karte) – setzt den Knopf im Formular zurück
function cancelPickingLocation() {
  stopPickingLocation();
  const btn = document.getElementById('btnPickLocation');
  btn.classList.remove('picking');
  btn.textContent = (pickedLat != null && pickedLng != null) ? 'Standort neu auswählen' : 'Standort auf der Karte auswählen';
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
