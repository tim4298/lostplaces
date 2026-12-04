'use strict';
// Hell/Dunkel – wird im <head> geladen, damit beim Laden nichts aufblitzt.
// Standard ist DUNKEL. Hell nur, wenn in localStorage 'lp-theme' = 'light' gespeichert ist
// (bewusst kein Folgen der System-Einstellung).
// Bereitgestellt (global): getTheme(), setTheme(theme), toggleTheme()
// Event bei jedem Wechsel: window 'lp:theme' mit detail.theme = 'light' | 'dark'
(function () {
  try { if (localStorage.getItem('lp-theme') === 'light') document.documentElement.dataset.theme = 'light'; } catch (e) {}
})();

const THEME_ICONS = {
  // Mond = gerade dunkel, Sonne = gerade hell
  dark:  '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z"/></svg>',
  light: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>'
};

function getTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

// Knöpfe .btn-theme (Lobby + App-Header) mit Symbol und Beschriftung füllen
function updateThemeButtons() {
  const theme = getTheme();
  const label = theme === 'light' ? 'Dunkler Modus' : 'Heller Modus'; // was ein Klick bewirkt
  document.querySelectorAll('.btn-theme').forEach(btn => {
    btn.innerHTML = THEME_ICONS[theme];
    btn.setAttribute('aria-label', label);
    btn.title = label;
  });
}

function setTheme(theme) {
  theme = theme === 'light' ? 'light' : 'dark';
  const root = document.documentElement;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce && theme !== getTheme()) {
    // Kurz weiche Farbübergänge einschalten (Klasse wird danach wieder entfernt)
    root.classList.add('lp-theme-anim');
    clearTimeout(setTheme._t);
    setTheme._t = setTimeout(() => root.classList.remove('lp-theme-anim'), 450);
  }
  if (theme === 'light') root.dataset.theme = 'light';
  else delete root.dataset.theme;
  try { localStorage.setItem('lp-theme', theme); } catch (e) {}
  updateThemeButtons();
  window.dispatchEvent(new CustomEvent('lp:theme', { detail: { theme } }));
}

function toggleTheme() {
  setTheme(getTheme() === 'light' ? 'dark' : 'light');
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', updateThemeButtons);
else updateThemeButtons();
