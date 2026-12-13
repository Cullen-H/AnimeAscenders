/* =====================================================================
   ANIME ASCENDERS: sw.js (service worker)
   Makes the game installable and playable offline once it has been
   opened online.
   - Game code (index.html, style.css, js/): network first, so updates
     arrive; the saved copy is used offline or when the network is slow.
   - Images and videos (img/): saved copy first; they rarely change.
     js/pwa.js downloads all of them once, on Wi-Fi, from assets.json.
   - Google Fonts: saved copy first.
   ===================================================================== */
const CORE = 'aa-core-v1';
const MEDIA = 'aa-media';           // kept across versions; files are replaced when assets.json changes
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const EXTRA = ['manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'img/favicon.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CORE);
    const res = await fetch('./', { cache: 'no-store' });
    const html = await res.clone().text();
    await cache.put('./', res);
    const urls = new Set(EXTRA);
    for (const m of html.matchAll(/(?:src|href)="([^"#]+\.(?:js|css)(?:\?[^"]*)?)"/g)) if (!/^https?:/.test(m[1])) urls.add(m[1]);
    await Promise.all([...urls].map(u => cache.add(new Request(u, { cache: 'no-store' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CORE && k !== MEDIA) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function put(cacheName, req, res) {
  if (!res || !(res.ok || res.type === 'opaque') || res.status === 206) return;
  await (await caches.open(cacheName)).put(req, res);
}

/* Videos are asked for in pieces (Range requests). Serve the piece from the saved whole file. */
async function ranged(req, res) {
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (!m) return res;
  const blob = await res.blob(), size = blob.size;
  const start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const end = m[1] !== '' && m[2] !== '' ? Math.min(size - 1, Number(m[2])) : size - 1;
  return new Response(blob.slice(start, end + 1), {
    status: 206, statusText: 'Partial Content',
    headers: { 'Content-Type': res.headers.get('Content-Type') || 'video/mp4', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' }
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith((async () => (await caches.match(req)) || fetch(req).then(res => { e.waitUntil(put(CORE, req, res.clone())); return res; }))());
    return;
  }
  if (url.origin !== location.origin) return;

  // Images and videos: saved copy first.
  if (/\/img\//.test(url.pathname)) {
    const key = new Request(url.origin + url.pathname);
    e.respondWith((async () => {
      const hit = await caches.match(key, { cacheName: MEDIA });
      if (hit) return req.headers.has('range') ? ranged(req, hit) : hit;
      if (req.headers.has('range')) return fetch(req); // a piece of a video we don't have yet
      const res = await fetch(req);
      e.waitUntil(put(MEDIA, key, res.clone()));
      return res;
    })());
    return;
  }

  // Game code: network first, saved copy after 3 seconds or when offline.
  e.respondWith((async () => {
    const key = req.mode === 'navigate' ? new Request('./') : req;
    // no-cache: always ask the server whether the file changed. Without it the phone's own HTTP
    // cache hands back the old file for up to 10 minutes after an update is published.
    const net = (req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req, { cache: 'no-cache' }))
      .then(res => { if (res.ok) e.waitUntil(put(CORE, key, res.clone())); return res; });
    net.catch(() => {});
    try {
      const first = await Promise.race([net, new Promise(r => setTimeout(r, 3000, null))]);
      if (first) return first;
      return (await caches.match(key)) || (await caches.match(key, { ignoreSearch: true })) || net;
    } catch (err) {
      const hit = (await caches.match(key)) || (await caches.match(key, { ignoreSearch: true }));
      if (hit) return hit;
      throw err;
    }
  })());
});
