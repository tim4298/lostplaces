// resolve-maplink – löst Karten-Kurzlinks (Google Maps, Google Earth, Apple Karten) auf.
//
// Warum: Der Browser darf Kurzlinks wie https://maps.app.goo.gl/… wegen CORS nicht selbst
// auflösen. Diese Funktion folgt den Weiterleitungen und gibt NUR die End-Adresse und – falls
// darin oder im Seitenkopf lesbar – die Koordinaten zurück.
//
// Sicherheit (kein offener Proxy):
//  • Nur https und nur Hosts aus der Allowlist (auch bei jeder Weiterleitung).
//  • Höchstens 5 Weiterleitungen, Zeitlimit pro Abruf und insgesamt, Seiteninhalt max. 512 KB.
//  • Es werden keine Kopfzeilen/Inhalte des Aufrufers weitergereicht und kein Seiteninhalt
//    zurückgegeben – Antwort ist nur { url, lat, lng, name }.
// Aufruf: GET  /functions/v1/resolve-maplink?url=<Link>
//         POST /functions/v1/resolve-maplink   { "url": "<Link>" }
// Veröffentlicht mit verify_jwt = false (die Seite ruft sie mit dem Publishable Key auf,
// der kein JWT ist). Die Funktion liest keine Datenbank.

const MAX_HOPS = 5;
const HOP_TIMEOUT_MS = 4000;
const TOTAL_TIMEOUT_MS = 9000;
const MAX_BODY_BYTES = 512 * 1024;
const MAX_URL_LEN = 2048;

const ALLOWED_ORIGINS = new Set([
  'https://tim4298.github.io',
  'http://localhost:5600',
  'http://127.0.0.1:5600',
]);

function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

// ── Allowlist ──
const GOOGLE_TLD = /^(?:www\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;
const MAPS_GOOGLE_TLD = /^maps\.google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;

function isAllowed(u: URL): boolean {
  if (u.protocol !== 'https:') return false;
  if (u.username || u.password || (u.port && u.port !== '443')) return false;
  const h = u.hostname.toLowerCase();
  const p = u.pathname;
  if (h === 'maps.app.goo.gl' || h === 'earth.app.goo.gl') return true;
  if (h === 'goo.gl') return /^\/maps(?:\/|$)/.test(p);
  if (h === 'g.co') return /^\/kgs\//.test(p);
  if (h === 'earth.google.com') return true;
  if (h === 'maps.apple.com' || h === 'maps.apple') return true;
  if (MAPS_GOOGLE_TLD.test(h)) return true;
  if (GOOGLE_TLD.test(h)) return /^\/maps(?:\/|$|\?)/.test(p) || p === '/maps';
  return false;
}

function toUrl(raw: string, base?: string): URL | null {
  try {
    const u = new URL(raw, base);
    if (u.protocol === 'http:') u.protocol = 'https:';
    return u;
  } catch { return null; }
}

// Google-Zustimmungsseite (EU): consent.google.com/?continue=<eigentliche Adresse>
function unwrapConsent(u: URL): URL | null {
  if (!/^consent\.google\.[a-z.]+$/.test(u.hostname)) return null;
  const cont = u.searchParams.get('continue');
  return cont ? toUrl(cont) : null;
}

// ── Koordinaten lesen ──
function valid(lat: number, lng: number): { lat: number; lng: number } | null {
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: Math.round(lat * 1e7) / 1e7, lng: Math.round(lng * 1e7) / 1e7 };
}
const N = '([-+]?\\d{1,3}(?:\\.\\d+)?)';
const URL_PATTERNS = [
  new RegExp('!3d' + N + '!4d' + N),
  new RegExp('/(?:search|place|dir)/(?:[^/?#]*/)?' + N + '\\s*,\\s*' + N),
  new RegExp('[?&](?:q|query|ll|sll|daddr|destination|center|coordinate)=(?:loc:)?' + N + '\\s*,\\s*' + N),
  new RegExp('@' + N + ',' + N),
];
function coordsFromUrl(s: string): { lat: number; lng: number } | null {
  let t = s;
  try { t = decodeURIComponent(s); } catch { /* Original */ }
  for (const re of URL_PATTERNS) {
    const m = re.exec(t);
    if (m) { const r = valid(parseFloat(m[1]), parseFloat(m[2])); if (r) return r; }
  }
  return null;
}
const HTML_PATTERNS = [
  /place:location:latitude"\s+content="([-\d.]+)"[\s\S]{0,200}?place:location:longitude"\s+content="([-\d.]+)"/,
  /(?:center|markers)=([-\d.]+)(?:%2C|,)([-\d.]+)/,
  /!3d([-\d.]+)!4d([-\d.]+)/,
  /\/@([-\d.]+),([-\d.]+),\d/,
];
function coordsFromHtml(html: string): { lat: number; lng: number } | null {
  for (const re of HTML_PATTERNS) {
    const m = re.exec(html);
    if (m) { const r = valid(parseFloat(m[1]), parseFloat(m[2])); if (r) return r; }
  }
  return null;
}
function nameFromUrl(u: URL): string | null {
  let name: string | null = null;
  const m = /\/maps\/(?:place|search)\/([^/@?#]+)/.exec(u.pathname);
  if (m) name = m[1];
  if (!name) name = u.searchParams.get('q') || u.searchParams.get('query') || u.searchParams.get('name') || u.searchParams.get('address');
  if (!name) return null;
  try { name = decodeURIComponent(name.replace(/\+/g, ' ')); } catch { /* */ }
  name = name.replace(/\s+/g, ' ').trim();
  if (!name || /^[-+\d.,\s]+$/.test(name)) return null;   // nur Zahlen = Koordinaten
  return name.slice(0, 200);
}

async function readLimited(res: Response, signal: AbortSignal): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < MAX_BODY_BYTES && !signal.aborted) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value); size += value.length;
    }
  } finally { try { await reader.cancel(); } catch { /* */ } }
  const all = new Uint8Array(Math.min(size, MAX_BODY_BYTES));
  let off = 0;
  for (const c of chunks) { const part = c.subarray(0, all.length - off); all.set(part, off); off += part.length; if (off >= all.length) break; }
  return new TextDecoder().decode(all);
}

async function resolve(start: URL): Promise<{ url: string; lat: number | null; lng: number | null; name: string | null }> {
  const total = AbortSignal.timeout(TOTAL_TIMEOUT_MS);
  let cur = start;
  let html = '';
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    // Schon Koordinaten in der Adresse? Dann nicht weiter abrufen.
    if (coordsFromUrl(cur.href)) break;
    if (hop === MAX_HOPS) break;
    const signal = AbortSignal.any([total, AbortSignal.timeout(HOP_TIMEOUT_MS)]);
    const res = await fetch(cur.href, {
      method: 'GET', redirect: 'manual', signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; lostplaces-maplink/1.0)',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'de,en;q=0.8',
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      try { await res.body?.cancel(); } catch { /* */ }
      if (!loc) break;
      let next = toUrl(loc, cur.href);
      if (!next) break;
      const unwrapped = unwrapConsent(next);
      if (unwrapped) next = unwrapped;
      if (!isAllowed(next)) break;          // Weiterleitung zu fremdem Host: nicht folgen
      cur = next;
      continue;
    }
    if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
      html = await readLimited(res, signal);
    } else {
      try { await res.body?.cancel(); } catch { /* */ }
    }
    break;
  }
  const c = coordsFromUrl(cur.href) || (html ? coordsFromHtml(html) : null);
  return { url: cur.href, lat: c ? c.lat : null, lng: c ? c.lng : null, name: nameFromUrl(cur) };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== 'GET' && req.method !== 'POST') return json({ error: 'method' }, 405, origin);

  let raw: string | null = null;
  if (req.method === 'GET') raw = new URL(req.url).searchParams.get('url');
  else {
    try {
      const text = (await req.text()).slice(0, 4096);
      raw = JSON.parse(text)?.url ?? null;
    } catch { raw = null; }
  }
  if (typeof raw !== 'string' || !raw.trim() || raw.length > MAX_URL_LEN) return json({ error: 'url' }, 400, origin);
  raw = raw.trim();
  if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
  const start = toUrl(raw);
  if (!start || !isAllowed(start)) return json({ error: 'host' }, 400, origin);

  try {
    const out = await resolve(start);
    return json(out, 200, origin);
  } catch (e) {
    const timeout = e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return json({ error: timeout ? 'timeout' : 'fetch' }, 502, origin);
  }
});
