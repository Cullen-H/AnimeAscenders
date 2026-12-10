/* =====================================================================
   ANIME ASCENDERS: pwa.js
   Lets the game be installed as an app ("Add to Home screen") and played
   offline, together with sw.js and manifest.webmanifest.
   - Registers the service worker on the live https site (or with ?sw).
   - Once, on Wi-Fi, downloads every image and video listed in
     assets.json so the whole game works offline, showing its progress in
     a small chip in the corner. It runs again only when assets.json
     changes (a new version adds or changes files).
   ===================================================================== */
(function () {
    'use strict';
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && !/[?&]sw\b/.test(location.search)) return;

    const KEY = 'aa_offline_assets';
    let chip = null;
    function show(text, done) {
        if (!chip) {
            chip = document.createElement('div');
            chip.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:99999;padding:7px 12px;border-radius:10px;background:rgba(14,16,22,.9);color:#cfe3ff;font:600 12px Barlow,sans-serif;border:1px solid rgba(255,255,255,.15);pointer-events:none;transition:opacity .6s';
            document.body.appendChild(chip);
        }
        chip.textContent = text;
        chip.style.opacity = '1';
        if (done) setTimeout(() => { chip.style.opacity = '0'; }, 4000);
    }

    async function download() {
        if (!navigator.onLine) return;
        const c = navigator.connection;
        if (c && (c.saveData || c.type === 'cellular')) return; // wait for Wi-Fi
        let list;
        try { list = await fetch('assets.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null); } catch (e) { return; }
        if (!list || !Array.isArray(list.files)) return;
        if (localStorage.getItem(KEY) === list.version) return;
        if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (e) { /* fine */ } }
        const cache = await caches.open('aa-media');
        const base = new URL('./', location.href);
        const want = [];
        for (const f of list.files) {
            const u = new URL(f.path, base).href;
            const hit = await cache.match(u);
            // A file whose size changed has been updated: fetch it again.
            if (!hit || (f.size && Number(hit.headers.get('content-length') || f.size) !== f.size)) want.push(u);
        }
        let done = list.files.length - want.length, failed = 0;
        const total = list.files.length;
        for (let i = 0; i < want.length; i += 4) {
            if (!navigator.onLine) { show('Offline download paused', true); return; }
            show(`Saving for offline: ${done}/${total}`);
            await Promise.all(want.slice(i, i + 4).map(async u => {
                try { const r = await fetch(u, { cache: 'no-store' }); if (r.ok) { await cache.put(u, r); done++; } else failed++; }
                catch (e) { failed++; }
            }));
        }
        if (!failed) { localStorage.setItem(KEY, list.version); show('Ready to play offline ✓', true); }
        else show(`Saved ${done}/${total} for offline (will finish next time)`, true);
    }

    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(() => navigator.serviceWorker.ready)
            .then(() => setTimeout(download, 4000))
            .catch(() => {});
    });
})();
