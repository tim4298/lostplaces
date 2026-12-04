'use strict';
// ── SUPABASE + LOGIN + ANSICHTEN (Lobby / Karte / Vorschau) ──
// Wird als letztes der App-Skripte geladen (nach demo.js, data.js, app.js).

const SUPABASE_URL = 'https://umdsgbyllgvgirtgsfxl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_tf1CqZVHfGQ2fy-yD4v_dQ_hNL0Iqr4';
window._sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let authMode = 'login';
let previewMode = false;
let lastAuthUid = null;

// ── Ansichten ──
// Body-Klassen, auf die CSS reagieren kann:
//   is-auth     → eingeloggt
//   is-preview  → Karten-Vorschau ohne Login
//   view-landing / view-app → welche Ansicht gerade sichtbar ist
//
// Adressen: Lobby = <Basis>/lobby, Karte = <Basis>/karte. <Basis> ist "/lostplaces/" auf GitHub Pages
// und "/" in der lokalen Vorschau (wird aus der Adresse ermittelt). GitHub Pages kennt keine
// Umleitungen: Direktaufrufe von /karte oder /lobby landen auf 404.html, die nach <Basis>?route=karte
// weiterleitet. Hier wird daraus wieder die schöne Adresse (Suchteil wie ?join=CODE bleibt erhalten,
// clans.js liest ihn danach – auth.js wird vor clans.js geladen und fasst nur "route" an).
const LP_PATHS = { landing: 'lobby', app: 'karte' };

const LP_BASE = (function () {
  let p = location.pathname.replace(/index\.html$/i, '');
  p = p.replace(/(?:^|\/)(?:lobby|karte)\/?$/i, '/');
  if (!p.endsWith('/')) p = p.replace(/[^/]*$/, '');
  return p || '/';
})();

// 'landing' | 'app' laut Adresse (Pfad oder ?route=), sonst null
function lpViewFromLocation() {
  let r = new URLSearchParams(location.search).get('route');
  if (!r) { const m = location.pathname.match(/\/(lobby|karte)\/?$/i); r = m ? m[1] : ''; }
  r = String(r || '').toLowerCase();
  return r === 'karte' ? 'app' : r === 'lobby' ? 'landing' : null;
}

const LP_START_VIEW = lpViewFromLocation();

// ?route=… aus der Adresszeile entfernen (andere Teile wie ?join=… bleiben)
(function stripRouteParam() {
  try {
    const params = new URLSearchParams(location.search);
    if (!params.has('route')) return;
    params.delete('route');
    const q = params.toString();
    history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '') + location.hash);
  } catch (e) { /* egal */ }
})();

// Adresszeile an die Ansicht anpassen. mode: 'push' (neuer Verlaufseintrag, Standard),
// 'replace' (Eintrag ersetzen, z. B. beim ersten Aufruf) oder 'none' (Zurück/Vor-Knopf).
function lpSyncUrl(view, mode) {
  if (mode === 'none') return;
  const target = LP_BASE + LP_PATHS[view];
  if (location.pathname === target) return;
  try {
    const url = target + location.search + (mode === 'replace' ? location.hash : '');
    history[mode === 'replace' ? 'replaceState' : 'pushState']({ lpView: view }, '', url);
  } catch (e) { /* egal, z. B. file:// */ }
}

let currentView = null;

function showView(view, opts) {
  const mode = (opts && opts.history) || 'push';
  currentView = view;
  document.body.classList.toggle('view-landing', view === 'landing');
  document.body.classList.toggle('view-app', view === 'app');
  document.getElementById('landing').style.display = view === 'landing' ? '' : 'none';
  document.getElementById('appWrapper').style.display = view === 'app' ? 'flex' : 'none';
  if (view === 'app') setTimeout(() => map.invalidateSize(true), 50);
  if (view === 'landing') document.getElementById('landing').scrollTop = 0;
  lpSyncUrl(view, mode);
  window.dispatchEvent(new CustomEvent('lp:view', { detail: { view } }));
}

function showLanding(opts) {
  closeDetail();
  document.getElementById('sidebar').classList.remove('open');
  showView('landing', opts);
}

// Karte öffnen: eingeloggt → eigene Orte, sonst Vorschau mit Beispielorten
function openMap(opts) {
  if (window._currentUser) enterApp(opts);
  else enterPreview(opts);
}

// Zurück/Vor im Browser: passende Ansicht zeigen, ohne neuen Verlaufseintrag
window.addEventListener('popstate', () => {
  const want = lpViewFromLocation() || (window._currentUser ? 'app' : 'landing');
  if (want === currentView) return; // z. B. nur #Anker geändert
  if (want === 'app') openMap({ history: 'none' });
  else showLanding({ history: 'none' });
});

function enterPreview(opts) {
  previewMode = true;
  document.body.classList.add('is-preview');
  closeDetail();
  clearMap();
  places = DEMO_PLACES.map(p => ({ ...p }));
  places.forEach(p => addMarker(p));
  renderSidebar();
  showView('app', opts);
  setTimeout(() => map.flyToBounds(L.latLngBounds(places.map(p => [p.lat, p.lng])).pad(0.2), { duration: 0.8 }), 150);
}

function enterApp(opts) {
  previewMode = false;
  document.body.classList.remove('is-preview');
  document.body.classList.add('is-auth');
  document.getElementById('headerUsername').textContent = window._currentUser.username;
  document.querySelector('.user-badge')?.setAttribute('title', 'Angemeldet als ' + window._currentUser.username);
  closeDetail();
  clearMap();
  places = [];
  renderSidebar();
  showView('app', opts);
  setTimeout(() => { map.invalidateSize(true); loadPlacesFromFirebase(); }, 300);
  // Nur bei echtem Login (neuer Benutzer) melden, nicht bei jedem Wechsel Lobby → Karte.
  if (lastAuthUid !== window._currentUser.uid) {
    lastAuthUid = window._currentUser.uid;
    window.dispatchEvent(new CustomEvent("lp:auth", { detail: { user: window._currentUser } }));
  }
}

// Gibt true zurück, wenn eingeloggt. Sonst öffnet sich das Login-Fenster mit Hinweis.
function requireLogin(message) {
  if (window._currentUser) return true;
  openAuth('login', message || 'Melde dich an, um deine Einträge zu speichern.');
  return false;
}

// ── Login-Fenster ──
function openAuth(mode = 'login', message = '') {
  switchAuthTab(mode);
  const info = document.getElementById('authInfo');
  info.textContent = message;
  info.classList.toggle('show', !!message);
  document.getElementById('authScreen').style.display = 'flex';
  setTimeout(() => document.getElementById('authUsername').focus(), 50);
}

function closeAuth() {
  document.getElementById('authScreen').style.display = 'none';
  setAuthError('');
}

function switchAuthTab(mode) {
  authMode = mode;
  document.getElementById('tabLogin').classList.toggle('active', mode === 'login');
  document.getElementById('tabRegister').classList.toggle('active', mode === 'register');
  document.getElementById('authSubmitBtn').textContent = mode === 'login' ? 'Anmelden' : 'Account erstellen';
  document.getElementById('authPassword').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  document.getElementById('authHint').innerHTML = mode === 'login'
    ? 'Noch kein Account? Wechsle zu <b>Registrieren</b>.<br/>Du kannst mehrere Accounts erstellen – z.B. einen privaten und einen zum Ausprobieren.<br/>Mit Freunden unterwegs? Gründet einen Clan – jeder behält seinen eigenen Account.'
    : 'Der Benutzername ist dein Anmeldename.<br/>Mindestens 6 Zeichen für das Passwort.';
  setAuthError('');
}

function setAuthError(msg) {
  const el = document.getElementById('authError');
  el.textContent = msg;
  el.classList.toggle('show', !!msg);
}

async function doAuth() {
  const username = document.getElementById('authUsername').value.trim().toLowerCase().replace(/\s+/g, '_');
  const password = document.getElementById('authPassword').value;
  if (!username) { setAuthError('Bitte einen Benutzernamen eingeben.'); return; }
  if (password.length < 6) { setAuthError('Passwort muss mindestens 6 Zeichen haben.'); return; }
  const email = username + '@lostplaces.app';
  setAuthError('');
  const btn = document.getElementById('authSubmitBtn');
  btn.textContent = '…';
  btn.disabled = true;
  try {
    let result;
    if (authMode === 'login') {
      result = await window._sb.auth.signInWithPassword({ email, password });
    } else {
      result = await window._sb.auth.signUp({ email, password, options: { data: { username } } });
    }
    if (result.error) throw result.error;
    const user = result.data.user;
    window._currentUser = { uid: user.id, username, email };
    document.getElementById('authPassword').value = '';
    closeAuth();
    enterApp();
  } catch (e) {
    const msgs = {
      'Invalid login credentials': 'Benutzername oder Passwort falsch.',
      'User already registered': 'Dieser Benutzername ist bereits vergeben.',
      'Password should be at least 6 characters': 'Passwort zu schwach (min. 6 Zeichen).',
      'Failed to fetch': 'Keine Verbindung zum Server. Bitte später erneut versuchen.',
    };
    setAuthError(msgs[e.message] || 'Fehler: ' + e.message);
  }
  btn.disabled = false;
  btn.textContent = authMode === 'login' ? 'Anmelden' : 'Account erstellen';
}

async function doLogout() {
  if (!confirm('Wirklich abmelden?')) return;
  try { await window._sb.auth.signOut(); } catch (e) { console.error('Abmelden fehlgeschlagen:', e); }
  window._currentUser = null;
  lastAuthUid = null;
  window.dispatchEvent(new CustomEvent("lp:auth", { detail: { user: null } }));
  // Alles zurücksetzen, damit der nächste Benutzer nichts vom vorherigen sieht
  try { if (typeof setVisMode === 'function') setVisMode('all'); } catch (e) {}
  try { window._headerSearch?.clear?.(); } catch (e) {}
  ['searchInput', 'citySearchInput'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  ['headerUsername', 'sidebarUsername'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = ''; });
  document.body.classList.remove('is-auth');
  clearMap();
  places = [];
  renderSidebar();
  showLanding();
}

async function initAuth() {
  try {
    const { data: { session } } = await window._sb.auth.getSession();
    if (session) {
      window._currentUser = {
        uid: session.user.id,
        username: session.user.user_metadata.username || session.user.email.split('@')[0],
        email: session.user.email,
      };
      document.body.classList.add('is-auth');
    }
  } catch (e) {
    console.error('Sitzung konnte nicht geprüft werden:', e);
  }
  // Adresse bestimmt die Ansicht (/lobby, /karte). Ohne Zusatz: Eingeloggte → Karte, Gäste → Lobby.
  // Gast auf /karte = Kartenvorschau. Die Adresse wird dabei ersetzt (kein zusätzlicher Verlaufseintrag).
  const startView = LP_START_VIEW || (window._currentUser ? 'app' : 'landing');
  if (startView === 'app') openMap({ history: 'replace' });
  else showView('landing', { history: 'replace' });
  showLoading(false);
}

document.getElementById('authScreen').addEventListener('click', e => {
  if (e.target.id === 'authScreen') closeAuth();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.getElementById('authScreen').style.display === 'flex') closeAuth();
});

initAuth();
