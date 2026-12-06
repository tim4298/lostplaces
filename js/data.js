'use strict';
// ── SUPABASE-DATEN (Namen "Firebase" sind nur ein Rest, alles läuft über Supabase) ──

// ── SUPABASE DATA ──
async function loadPlacesFromFirebase() {
  showLoading(true);
  try {
    const uid = window._currentUser.uid;
    const { data, error } = await window._sb.from('places').select('*').eq('user_id', uid);
    if (error) throw error;
    places = [];
    clearMap();
    (data || []).forEach(row => {
      const p = { ...row.data, id: row.place_id };
      places.push(p);
    });
    places.forEach(p => addMarker(p));
    renderSidebar();
    window.dispatchEvent(new CustomEvent("lp:places-loaded"));
    console.log('Geladen:', places.length, 'Orte');
  } catch(e) {
    console.error('Laden fehlgeschlagen:', e);
  }
  showLoading(false);
}

// Neue Orts-ID: zufällig statt Uhrzeit (nicht vorhersagbar)
function newPlaceId() {
  if (window.crypto && typeof crypto.randomUUID === 'function') return 'p_' + crypto.randomUUID();
  const b = new Uint8Array(16); crypto.getRandomValues(b);
  return 'p_' + [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}

async function savePlaceToFirebase(place) {
  if (previewMode || !window._currentUser) return;
  const uid = window._currentUser.uid;
  window._lastPlaceSaveError = '';
  const { error } = await window._sb.from('places').upsert(
    { place_id: place.id, user_id: uid, data: place },
    { onConflict: 'user_id,place_id' }
  );
  if (error) {
    console.error('Speichern fehlgeschlagen:', error);
    // Grenzen vom Server (Ort zu groß / Speicher voll) im Klartext weitergeben
    const m = String(error.message || '');
    if (/zu groß zum Speichern|Speicher für Orte ist voll/.test(m)) window._lastPlaceSaveError = m;
    return false;
  }
  console.log('Gespeichert:', place.name);
  return true;
}

async function deletePlaceFromFirebase(id) {
  if (previewMode || !window._currentUser) return;
  const uid = window._currentUser.uid;
  const { error } = await window._sb.from('places').delete().eq('place_id', id).eq('user_id', uid);
  if (error) { console.error('Löschen fehlgeschlagen:', error); return false; }
  return true;
}

function showLoading(on) {
  document.getElementById('loadingOverlay').style.display = on ? 'flex' : 'none';
}
