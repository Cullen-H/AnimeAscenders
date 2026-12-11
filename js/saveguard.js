/* =====================================================================
   ANIME ASCENDERS: saveguard.js
   Keeps the save from being lost. Loaded right after state.js, so it can
   wrap saveGame() before main.js starts the 30-second autosave.

   1. Two copies of the game open at once (the installed app and a
      browser tab, or one on each screen) used to overwrite each other:
      an old copy left in the background kept autosaving its old, or
      brand new, progress over the real save. Now, before every save, the
      game checks whether another copy saved since this one loaded. If so,
      it doesn't save over it, and reloads to pick up the newer progress.
   2. Asks the browser to keep this site's data ("persistent storage"),
      so a phone low on space doesn't clear it.
   3. Keeps a backup copy in a second storage area (IndexedDB). If the
      save ever goes missing, the game offers to restore it.
   4. If a save fails (storage full), it says so instead of failing
      silently.
   ===================================================================== */
(function () {
    'use strict';
    const KEY = 'AnimeAscendersSave';
    const stampOf = raw => { if (!raw) return null; try { const v = JSON.parse(raw).lastSave; return v == null ? 0 : v; } catch (e) { return 'bad'; } };
    let known = stampOf(localStorage.getItem(KEY));   // what this copy of the game loaded
    const hadSave = known !== null;
    let stale = false, reloading = false, lastWarn = 0;
    // With no save at start, a backup may hold a lost save: don't overwrite it until we've checked.
    let backupBlocked = !hadSave;

    const note = (msg, type, ms) => { try { showNotification(msg, type, ms); } catch (e) { /* UI not ready yet */ } };
    function reloadForNewer() {
        if (reloading) return;
        reloading = true;
        note('Your game was saved in another window. Loading the newest save…', 'info', 2500);
        setTimeout(() => location.reload(), 1500);
    }

    /* ---- backup copy in IndexedDB ---- */
    function idb() {
        return new Promise((res, rej) => {
            const r = indexedDB.open('aa-save-backup', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('kv');
            r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
        });
    }
    async function idbSet(k, v) { const db = await idb(); return new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(true); t.onerror = () => res(false); }); }
    async function idbGet(k) { const db = await idb(); return new Promise(res => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); }
    async function idbDel(k) { const db = await idb(); return new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = () => res(true); t.onerror = () => res(false); }); }
    let lastBackup = 0;
    function backup(raw, force) {
        if (!raw || backupBlocked || typeof indexedDB === 'undefined') return;
        if (!force && Date.now() - lastBackup < 60000) return;
        lastBackup = Date.now();
        idbSet('save', { at: Date.now(), raw }).catch(() => {});
    }

    /* ---- the guarded save ---- */
    const plainSave = saveGame;
    saveGame = function () {
        if (stale || reloading) { reloadForNewer(); return; }
        const now = stampOf(localStorage.getItem(KEY));
        if (now !== null && now !== known) { stale = true; reloadForNewer(); return; }
        try {
            player.lastSave = Date.now();
            const raw = JSON.stringify(player);
            localStorage.setItem(KEY, raw);
            known = player.lastSave;
            backup(raw);
        } catch (e) {
            console.error('Could not save game:', e);
            if (Date.now() - lastWarn > 60000) { lastWarn = Date.now(); note('⚠️ Your progress could not be saved (storage full?). Export your save code in Settings to be safe.', 'error', 8000); }
        }
    };
    saveGame._plain = plainSave;

    // Another copy saved: this one is now behind. Reload now, unless a match is running
    // (then the next save attempt reloads instead of overwriting).
    window.addEventListener('storage', e => {
        if (e.key !== KEY && e.key !== null) return;
        if (stampOf(e.newValue) === known) return;
        stale = true;
        const inMatch = typeof isInMatch === 'function' && isInMatch();
        if (!inMatch) reloadForNewer();
    });
    // Coming back to a copy that sat in the background: check before it does anything.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        const now = stampOf(localStorage.getItem(KEY));
        if (now !== null && now !== known) { stale = true; if (!(typeof isInMatch === 'function' && isInMatch())) reloadForNewer(); }
    });

    // Hard reset also clears the backup, so it isn't offered back.
    if (typeof hardReset === 'function') {
        hardReset = function () {
            if (confirm("Are you sure? This will delete all your progress permanently.")) {
                stale = true; reloading = true; // nothing may save over the reset
                localStorage.removeItem(KEY);
                const go = () => window.location.reload();
                if (typeof indexedDB !== 'undefined') idbDel('save').then(go, go); else go();
            }
        };
    }

    window.addEventListener('load', () => {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
        if (hadSave) { backup(localStorage.getItem(KEY), true); return; }
        // No save: if a backup exists, offer it (it may be a save that was lost).
        if (typeof indexedDB === 'undefined') return;
        idbGet('save').then(b => {
            if (!b || !b.raw) { backupBlocked = false; return; }
            const when = new Date(b.at).toLocaleString();
            if (confirm('Your save seems to be missing, but a backup from ' + when + ' was found. Restore it?')) {
                stale = true; reloading = true;
                localStorage.setItem(KEY, b.raw);
                location.reload();
            } else backupBlocked = false; // a fresh start was wanted: back that up from now on
        }).catch(() => { backupBlocked = false; });
    });

    window.SAVEGUARD = { get known() { return known; }, get stale() { return stale; }, idbGet };
})();
