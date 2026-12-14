/* =====================================================================
   ANIME ASCENDERS: pwa.js
   Lets the game be installed as an app ("Add to Home screen") and played
   offline, together with sw.js and manifest.webmanifest.
   - Registers the service worker on the live https site (or with ?sw).
   - Once, on Wi-Fi, downloads every image and video listed in
     assets.json so the whole game works offline, showing its progress in
     a small chip in the corner. It runs again only when assets.json
     changes (a new version adds or changes files).
   - Notices when a newer version has been published (version.txt) and
     offers a tap-to-update button, so an open or cached copy never
     stays out of date.
   - After an update has loaded, says so once with a small notice that
     opens the update log when tapped.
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

    /* Updates. publish.sh writes the build's id into BUILD below and into version.txt. If the site's
       version.txt says something newer, this copy is out of date: offer a reload (never mid-match). */
    const BUILD = '20261214025949';
    let updBtn = null;
    async function checkUpdate() {
        if (BUILD === 'dev' || !navigator.onLine) return;
        let v;
        try { v = (await fetch('version.txt', { cache: 'no-store' }).then(r => r.ok ? r.text() : '')).trim(); } catch (e) { return; }
        if (!v || v === BUILD || updBtn) return;
        updBtn = document.createElement('button');
        updBtn.type = 'button';
        updBtn.textContent = '⬇ Update ready, tap to load it';
        updBtn.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:99999;padding:10px 16px;border-radius:12px;background:#2f7cf6;color:#fff;font:800 14px Barlow,sans-serif;border:0;box-shadow:0 6px 18px rgba(0,0,0,.45);cursor:pointer';
        updBtn.onclick = () => {
            if (typeof isInMatch === 'function' && isInMatch()) { updBtn.textContent = 'Finish the match first, then tap to update'; return; }
            try { if (typeof saveGame === 'function') saveGame(); } catch (e) { /* the save guard handles it */ }
            location.reload();
        };
        document.body.appendChild(updBtn);
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
    setInterval(checkUpdate, 10 * 60 * 1000);

    /* "Game updated" notice: shown once, the first time a new build runs on this device. */
    function updatedNotice() {
        if (BUILD === 'dev') return;
        let prev = null;
        try { prev = localStorage.getItem('aa_build'); localStorage.setItem('aa_build', BUILD); } catch (e) { return; }
        if (!prev || prev === BUILD) return; // first install, or nothing new
        const cl = typeof CHANGELOG !== 'undefined' && CHANGELOG[0];
        const b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = '✨ <b>Game updated' + (cl ? ' (' + cl.version + ' ' + cl.title + ')' : '') + '</b><br><span style="font-weight:600;opacity:.85">Tap to see what\'s new</span>';
        b.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translate(-50%,20px);opacity:0;z-index:99998;padding:10px 18px;border-radius:14px;background:linear-gradient(180deg,#2f7cf6,#1d5fd0);color:#fff;font:800 14px/1.3 Barlow,sans-serif;border:0;box-shadow:0 8px 22px rgba(0,0,0,.5);cursor:pointer;text-align:center;transition:opacity .4s,transform .4s';
        const hide = () => { b.style.opacity = '0'; b.style.transform = 'translate(-50%,20px)'; setTimeout(() => b.remove(), 450); };
        b.onclick = () => { hide(); if (typeof showUpdateLog === 'function') showUpdateLog(); };
        document.body.appendChild(b);
        requestAnimationFrame(() => { b.style.opacity = '1'; b.style.transform = 'translate(-50%,0)'; });
        setTimeout(hide, 12000);
    }

    window.addEventListener('load', () => {
        setTimeout(updatedNotice, 1500);
        setTimeout(checkUpdate, 2500);
        navigator.serviceWorker.register('sw.js')
            .then(() => navigator.serviceWorker.ready)
            .then(() => setTimeout(download, 4000))
            .catch(() => {});
    });
})();
