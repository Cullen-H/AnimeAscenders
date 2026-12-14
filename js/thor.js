/* =====================================================================
   ANIME ASCENDERS: handheld support (touch screens and controllers)
   Made for the AYN Thor, but it works on any phone, tablet or gamepad.
   Everything here is added on top of the game, without changing it:
   touches and gamepad buttons are turned into the mouse and key events
   the game already understands.

   TOUCH
   - Dragging the map (big maps) and dragging windows by their title bar.
   - The unit popup shrinks to fit small screens.
   - Hold the Upgrade button to turn auto-upgrade on or off (a mouse
     right-clicks it for the same thing).
   - Double-tap a unit card to lock it (same as a mouse double-click).
   - In a match: on-screen Pause, Phone and Upgrade-all buttons.
   - Phone minigames that need keys get on-screen buttons.
   - Key hints (T, X, 1-5, P, Q/W/E...) change to controller buttons, or are
     hidden / reworded for touch.
   - Tier List: tap a unit to read its note, tap again to open it.

   CONTROLLER
   - Left stick moves an on-screen cursor. D-pad jumps it to the nearest
     button that way. A clicks (hold A and move to drag). B = Esc.
   - Right stick scrolls lists, or moves around a big map.
   - Y upgrades the selected unit (hold Y: auto-upgrade on/off), X sells it,
     Start pauses,
     LB opens the phone, Back/Select opens the unit manager,
     RB starts the next wave, RT upgrades every unit (Shift+T).
   - Press A twice on a unit card to lock it.
   - Tier List notes show while the cursor is over a unit.
   - Minigames: D-pad steers; X / Y / A hit the three timing lanes.
   ===================================================================== */
(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const inMatch = () => typeof isInMatch === 'function' && isInMatch();
    const phoneOpen = () => { const o = $('minigame-overlay'); return !!o && o.style.display === 'flex'; };
    const mgMode = () => (typeof minigameSystem !== 'undefined' && minigameSystem.active) ? minigameSystem.mode : null;

    /* Sends a key press the game's hotkey code will see, as if typed. */
    function sendKey(key, type = 'keydown', extra = {}) {
        const code = key.length === 1 ? (/[0-9]/.test(key) ? 'Digit' + key : /[a-z]/i.test(key) ? 'Key' + key.toUpperCase() : '') : (key === ' ' ? 'Space' : key);
        const t = document.activeElement && document.activeElement !== document.body && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) ? document.activeElement : document.body;
        t.dispatchEvent(new KeyboardEvent(type, Object.assign({ key, code: key === ' ' ? 'Space' : code, bubbles: true, cancelable: true }, extra)));
    }
    function tapKey(key, extra) { sendKey(key, 'keydown', extra); sendKey(key, 'keyup', extra); }

    function mouse(type, target, x, y, extra = {}) {
        if (!target) return;
        target.dispatchEvent(new MouseEvent(type, Object.assign({
            bubbles: true, cancelable: true, view: window, clientX: x, clientY: y,
            button: 0, buttons: type === 'mouseup' || type === 'click' ? 0 : (extra.held ? 1 : 0)
        }, extra)));
    }

    /* ------------------------------------------------------------------ styles */
    const css = document.createElement('style');
    css.textContent = `
        #thor-cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; margin: -3px 0 0 -3px; z-index: 2147483647;
            pointer-events: none; display: none; filter: drop-shadow(0 0 3px #000) drop-shadow(0 0 6px rgba(80,170,255,.7)); }
        #thor-cursor.down { transform: scale(0.85); }
        .thor-hover { outline: 2px solid #5fb4ff !important; outline-offset: 2px; }
        #thor-match-btns { position: absolute; left: 8px; top: 64px; display: none; flex-direction: column; gap: 8px; z-index: 60; }
        #thor-match-btns button, #thor-mg-pad button {
            min-width: 46px; height: 46px; border-radius: 12px; border: 1px solid rgba(255,255,255,.18);
            background: rgba(20,22,30,.82); color: #fff; font: 800 15px Barlow, sans-serif; touch-action: manipulation; }
        #thor-match-btns button:active, #thor-mg-pad button:active { background: rgba(70,120,220,.9); }
        #thor-mg-pad { display: none; gap: 10px; justify-content: center; margin-top: 10px; user-select: none; -webkit-user-select: none; }
        #thor-mg-pad button { min-width: 70px; height: 58px; font-size: 20px; }
        body.thor-touch #thor-match-btns.on, body.thor-pad #thor-match-btns.on { display: flex; }
        .tl-unit.thor-tip .tl-tip { display: block; }
        .tl-unit.thor-tip { z-index: 5; }
        body.thor-hints .slot-hotkey { display: none; }
        body.thor-touch:not(.thor-pad) .uc-key { display: none; }
        .uc-key.thor-btn { border-radius: 50%; background: #2b2f38; color: #fff; box-shadow: 0 0 0 2px #e8ecf0, 0 2px 0 2px #9aa3b2; }    `;
    document.head.appendChild(css);

    /* --------------------------------------- tier list "why is it here" notes */
    // On a PC they show on hover. Touch: the first tap shows the note, a second tap opens the
    // unit's page. Controller: the note shows while the cursor is over the unit (see hover()).
    let lastTouchAt = 0;
    document.addEventListener('touchstart', () => { lastTouchAt = Date.now(); }, { capture: true, passive: true });
    function showTip(unit) {
        document.querySelectorAll('.tl-unit.thor-tip').forEach(u => { if (u !== unit) u.classList.remove('thor-tip'); });
        if (!unit || unit.classList.contains('thor-tip')) return;
        unit.classList.add('thor-tip');
        // Small screens: if the note is cut off at the bottom of the list, scroll it into view.
        const tip = unit.querySelector('.tl-tip');
        if (tip) tip.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
    document.addEventListener('click', e => {
        if (Date.now() - lastTouchAt > 1000) return; // not a touch
        const unit = e.target.closest && e.target.closest('.tl-unit');
        if (!unit) { showTip(null); return; }
        if (unit.classList.contains('thor-tip')) return; // second tap: open it
        e.preventDefault(); e.stopImmediatePropagation();
        showTip(unit);
    }, true);

    /* ============================================================== TOUCH */
    let touchDrag = null;
    const isCanvas = el => el && el.id === 'game-canvas';
    function dragHandleFor(el) {
        // Window title bars are marked with a "move" cursor in the game's own CSS / code.
        for (let e = el; e && e !== document.body; e = e.parentElement) {
            if (/^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(e.tagName)) return null;
            if (getComputedStyle(e).cursor === 'move') return e;
        }
        return null;
    }
    document.addEventListener('touchstart', e => {
        document.body.classList.add('thor-touch');
        if (e.touches.length !== 1) { touchDrag = null; return; }
        const t = e.touches[0], el = t.target;
        const target = isCanvas(el) ? el : dragHandleFor(el);
        if (!target) return;
        // The canvas and title bars get the full mouse sequence from us, so the browser's own
        // (which only arrives after the finger lifts, with no drag) is switched off here.
        e.preventDefault();
        touchDrag = { target, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, moved: 0 };
        mouse('mousemove', target, t.clientX, t.clientY);
        mouse('mouseover', target, t.clientX, t.clientY);
        mouse('mousedown', target, t.clientX, t.clientY, { held: true });
    }, { capture: true, passive: false });
    document.addEventListener('touchmove', e => {
        if (!touchDrag) return;
        const t = e.touches[0];
        e.preventDefault();
        touchDrag.x = t.clientX; touchDrag.y = t.clientY;
        touchDrag.moved = Math.max(touchDrag.moved, Math.hypot(t.clientX - touchDrag.x0, t.clientY - touchDrag.y0));
        mouse('mousemove', touchDrag.target, t.clientX, t.clientY, { held: true });
    }, { capture: true, passive: false });
    const touchEnd = e => {
        if (!touchDrag) return;
        const d = touchDrag; touchDrag = null;
        e.preventDefault();
        mouse('mouseup', d.target, d.x, d.y);
        if (d.moved < 12) mouse('click', d.target, d.x, d.y);
    };
    document.addEventListener('touchend', touchEnd, { capture: true, passive: false });
    document.addEventListener('touchcancel', touchEnd, { capture: true, passive: false });
    document.addEventListener('mousemove', e => { if (e.isTrusted && !e.sourceCapabilities?.firesTouchEvents) { document.body.classList.remove('thor-touch'); } }, true);

    /* ------------------------------ hold Upgrade = auto-upgrade (a mouse right-clicks) */
    // On a PC, right-clicking Upgrade toggles auto-upgrade. A touch screen has no right-click, so
    // holding the button does it. Android sometimes sends its own "right-click" on a long press too;
    // whichever comes first counts, and the tap that ends the hold doesn't also buy an upgrade.
    let hold = null, eatClickUntil = 0;
    function toggleAuto(btn) {
        const sel = typeof gameEngine !== 'undefined' && gameEngine && gameEngine.selectedUnit;
        if (sel && btn && typeof btn.oncontextmenu === 'function') {
            btn.oncontextmenu(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
            if (navigator.vibrate) try { navigator.vibrate(30); } catch (e) { /* no vibration */ }
            return true;
        }
        return false;
    }
    document.addEventListener('touchstart', e => {
        const btn = e.target.closest && e.target.closest('#unit-upgrade-btn');
        if (!btn || e.touches.length !== 1) return;
        const t = e.touches[0];
        hold = { btn, x: t.clientX, y: t.clientY, done: false };
        hold.timer = setTimeout(() => { if (hold && !hold.done) { hold.done = true; toggleAuto(btn); eatClickUntil = Date.now() + 1500; } }, 500);
    }, { capture: true, passive: true });
    document.addEventListener('touchmove', e => {
        if (!hold) return;
        const t = e.touches[0];
        if (Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > 12) { clearTimeout(hold.timer); hold = null; }
    }, { capture: true, passive: true });
    const endHold = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
    document.addEventListener('touchend', endHold, { capture: true, passive: true });
    document.addEventListener('touchcancel', endHold, { capture: true, passive: true });
    document.addEventListener('contextmenu', e => {
        if (!hold || !e.target.closest || !e.target.closest('#unit-upgrade-btn')) return;
        if (hold.done) { e.preventDefault(); e.stopImmediatePropagation(); return; } // ours already toggled it
        hold.done = true; clearTimeout(hold.timer); eatClickUntil = Date.now() + 1500; // Android's own; let it through
    }, true);
    document.addEventListener('click', e => {
        if (Date.now() < eatClickUntil && e.target.closest && e.target.closest('#unit-upgrade-btn')) { e.preventDefault(); e.stopImmediatePropagation(); eatClickUntil = 0; }
    }, true);

    /* ------------------------------ double-tap = double-click (locking a unit) */
    // Unit cards lock on a double-click. Some phones never turn a double tap into one, so a
    // second tap on the same card within 350ms sends it, unless the phone already did.
    let lastTap = null, nativeDbl = 0;
    const dblTarget = el => { for (; el && el !== document.body; el = el.parentElement) if (typeof el.ondblclick === 'function') return el; return null; };
    document.addEventListener('dblclick', e => { if (e.isTrusted) nativeDbl = Date.now(); }, true);
    document.addEventListener('touchend', e => {
        if (e.changedTouches.length !== 1) return;
        const t = e.changedTouches[0], el = dblTarget(e.target), now = Date.now();
        if (el && lastTap && lastTap.el === el && now - lastTap.t < 350 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30) {
            lastTap = null;
            setTimeout(() => { if (Date.now() - nativeDbl > 400) el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: t.clientX, clientY: t.clientY })); }, 60);
        } else lastTap = el ? { el, t: now, x: t.clientX, y: t.clientY } : null;
    }, { capture: true, passive: true });

    /* ----------------------------------------------- the phone on small screens */
    // The phone is taller than a handheld's screen. Its insides are zoomed down and its frame
    // narrowed to match, so the whole phone fits. The frame itself isn't zoomed, because dragging
    // it by the status bar sets its left/top in screen pixels.
    let phoneFitAt = 0;
    function fitPhone(force) {
        const ov = $('minigame-overlay'), ph = $('minigame-menu');
        if (!ov || !ph) return;
        const kids = [...ph.children];
        if (ov.style.display === 'none' || getComputedStyle(ov).display === 'none') {
            if (ph.style.width) { ph.style.width = ''; kids.forEach(c => { c.style.zoom = ''; }); }
            return;
        }
        const now = performance.now();
        if (!force && now - phoneFitAt < 300) return;
        phoneFitAt = now;
        kids.forEach(c => { c.style.zoom = ''; });
        ph.style.width = '';
        const r = ph.getBoundingClientRect(), cs = getComputedStyle(ph);
        const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
        const k = Math.max(0.5, Math.min(1, (innerHeight - 12 - padY) / (r.height - padY), (innerWidth - 12 - padX) / (r.width - padX)));
        if (k >= 0.98) return;
        const z = String(Math.floor(k * 100) / 100);
        kids.forEach(c => { c.style.zoom = z; });
        ph.style.width = ((r.width - padX) * Number(z) + padX) + 'px';
        // A phone dragged lower than the screen now allows is pulled back into view.
        const r2 = ph.getBoundingClientRect();
        if (ph.style.position === 'absolute' && r2.bottom > innerHeight) ph.style.top = Math.max(0, innerHeight - r2.height - 6) + 'px';
    }

    /* ----------------------------------------- the unit popup on small screens */
    function fitPopup() {
        const w = $('unit-control-popup-wrapper');
        if (!w || w.style.display === 'none' || getComputedStyle(w).display === 'none') return;
        // Zoom the popup's parts, not the popup itself: the game drags the popup by setting its
        // left/top in screen pixels, which a zoomed popup would get wrong.
        const kids = [...w.children];
        const was = kids.map(c => c.style.zoom);
        kids.forEach(c => { c.style.zoom = ''; });
        const r = w.getBoundingClientRect();
        const k = Math.max(0.45, Math.min(1, (innerWidth - 12) / r.width, (Math.max(r.bottom, innerHeight * 0.6) - 6) / r.height));
        const z = k < 0.98 ? String(Math.round(k * 100) / 100) : '';
        kids.forEach(c => { c.style.zoom = z; });
        if (w.style.zoom) w.style.zoom = '';
    }

    /* ------------------------------------------- in-match Pause / Phone buttons */
    function matchButtons() {
        let box = $('thor-match-btns');
        const gc = $('game-container');
        if (!box && gc) {
            box = document.createElement('div');
            box.id = 'thor-match-btns';
            box.innerHTML = '<button type="button" data-k="pause" title="Pause">❚❚</button><button type="button" data-k="phone" title="Phone">☎</button><button type="button" data-k="upall" title="Upgrade all units">⇈</button>';
            box.querySelector('[data-k=upall]').onclick = () => { if (typeof gameEngine !== 'undefined' && gameEngine && gameEngine.active) gameEngine.upgradeAll(); };
            box.querySelector('[data-k=pause]').onclick = () => { if (typeof gameEngine !== 'undefined' && gameEngine && gameEngine.active) gameEngine.togglePause(); };
            box.querySelector('[data-k=phone]').onclick = () => { if (typeof openPhone === 'function') openPhone(); };
            gc.appendChild(box);
        }
        if (box) box.classList.toggle('on', inMatch());
    }

    /* ------------------------------------------------ minigame touch buttons */
    const MG_KEYS = {
        coconut: [['◀', 'ArrowLeft', true], ['▶', 'ArrowRight', true]],
        subway: [['◀', 'ArrowLeft'], ['▶', 'ArrowRight']],
        timing: [['1', 'q'], ['2', 'w'], ['3', 'e']]
    };
    let mgShown = null;
    function minigamePad() {
        const cv = $('minigame-canvas');
        if (!cv) return;
        let pad = $('thor-mg-pad');
        if (!pad) { pad = document.createElement('div'); pad.id = 'thor-mg-pad'; cv.insertAdjacentElement('afterend', pad); }
        const mode = phoneOpen() ? mgMode() : null;
        const want = mode && MG_KEYS[mode] && (document.body.classList.contains('thor-touch') || document.body.classList.contains('thor-pad')) ? mode : null;
        if (want === mgShown) return;
        mgShown = want;
        pad.style.display = want ? 'flex' : 'none';
        pad.innerHTML = '';
        if (!want) return;
        for (const [label, key, hold] of MG_KEYS[want]) {
            const b = document.createElement('button');
            b.type = 'button'; b.textContent = label;
            const down = ev => { ev.preventDefault(); sendKey(key, 'keydown'); if (!hold) sendKey(key, 'keyup'); };
            const up = ev => { if (hold) { ev.preventDefault(); sendKey(key, 'keyup'); } };
            b.addEventListener('pointerdown', down);
            b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
            pad.appendChild(b);
        }
    }

    /* ------------------------------------------- key hints for touch / controller */
    // The game labels things with keyboard keys (T, X, 1-5, P, Q/W/E...). With a controller
    // they show the controller's button instead, and with touch the ones that need a keyboard
    // are hidden or reworded. A mouse and keyboard see the game's own labels.
    const UC_PAD = { T: 'Y', X: 'X' };
    const MG_TEXT = {
        pad: { coconut: 'D-pad ◀ ▶ to move', flappy: 'A to flap', timing: 'X / Y / A when dots hit the line!', subway: 'D-pad ◀ ▶ to switch lanes. Avoid trains!', tictactoe: 'A to place X. Beat the AI!' },
        touch: { coconut: 'Hold ◀ ▶ below to move', flappy: 'Tap to flap', timing: 'Tap 1 / 2 / 3 below when dots hit the line!', subway: 'Tap ◀ ▶ below to switch lanes. Avoid trains!', tictactoe: 'Tap to place X. Beat the AI!' }
    };
    const PHONE_HINT = {
        pad: '<span class="kbd">LB</span> open / close <span class="kbd">B</span> back <span class="kbd">A</span> open an app',
        touch: 'Tap an app to open it'
    };
    function inputMode() {
        const b = document.body.classList;
        return b.contains('thor-pad') ? 'pad' : b.contains('thor-touch') ? 'touch' : null;
    }
    function keyHints() {
        const m = inputMode();
        document.body.classList.toggle('thor-hints', !!m);
        for (const k of document.querySelectorAll('.uc-key')) {
            const own = k.dataset.kb && k.textContent === k.dataset.shown ? k.dataset.kb : k.textContent;
            k.dataset.kb = own;
            const want = m === 'pad' ? (UC_PAD[own] || own) : own;
            if (k.textContent !== want) k.textContent = want;
            k.dataset.shown = want;
            k.classList.toggle('thor-btn', m === 'pad');
        }
        const ph = document.querySelector('.phone-hint');
        if (ph) {
            if (ph.dataset.kb === undefined) ph.dataset.kb = ph.innerHTML;
            const want = m ? PHONE_HINT[m] : ph.dataset.kb;
            if (ph.innerHTML !== want) ph.innerHTML = want;
        }
        const ins = $('minigame-instructions'), mode = mgMode();
        if (ins && mode) {
            const ours = Object.values(MG_TEXT).some(t => t[mode] === ins.textContent);
            if (!ours) ins.dataset.kb = ins.textContent;
            const want = (m && MG_TEXT[m][mode]) || ins.dataset.kb;
            if (want && ins.textContent !== want) ins.textContent = want;
        }
    }

    /* ========================================================= CONTROLLER */
    const cur = { x: innerWidth / 2, y: innerHeight / 2, on: false, el: null, down: null, prev: [], held: null, holdT: 0 };
    const cursorEl = document.createElement('div');
    cursorEl.id = 'thor-cursor';
    cursorEl.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l15 10-6.5 1.3L15 21l-3 1.4-3.2-7.6L3 19z" fill="#fff" stroke="#123" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.addEventListener('DOMContentLoaded', () => document.body.appendChild(cursorEl));
    if (document.body) document.body.appendChild(cursorEl);

    function setPadMode(on) {
        if (cur.on === on) return;
        cur.on = on;
        cursorEl.style.display = on ? 'block' : 'none';
        document.body.classList.toggle('thor-pad', on);
        if (!on) hover(null);
    }
    // Any real mouse movement or touch hands control back.
    window.addEventListener('mousemove', e => { if (e.isTrusted && cur.on && (Math.abs(e.movementX) + Math.abs(e.movementY) > 2)) setPadMode(false); }, true);
    window.addEventListener('touchstart', () => setPadMode(false), { capture: true, passive: true });

    function under() {
        cursorEl.style.display = 'none';
        const el = document.elementFromPoint(cur.x, cur.y);
        if (cur.on) cursorEl.style.display = 'block';
        return el;
    }
    function hover(el) {
        if (el === cur.el) return;
        if (cur.el) { mouse('mouseout', cur.el, cur.x, cur.y, { relatedTarget: el }); cur.el.classList && cur.el.classList.remove('thor-hover'); }
        cur.el = el;
        showTip(el && el.closest ? el.closest('.tl-unit') : null);
        if (el) mouse('mouseover', el, cur.x, cur.y);
    }
    function moveTo(x, y) {
        cur.x = Math.max(0, Math.min(innerWidth - 2, x));
        cur.y = Math.max(0, Math.min(innerHeight - 2, y));
        cursorEl.style.transform = `translate(${cur.x}px, ${cur.y}px)`;
        const el = under();
        hover(el);
        if (el) mouse('mousemove', cur.down ? cur.down.target : el, cur.x, cur.y, { held: !!cur.down });
        if (cur.down) cur.down.moved = Math.max(cur.down.moved, Math.hypot(cur.x - cur.down.x, cur.y - cur.down.y));
    }

    /* Things worth jumping to with the D-pad: anything the game made clickable. */
    function clickables() {
        const out = [];
        for (const e of document.body.querySelectorAll('*')) {
            const tag = e.tagName;
            let ok = /^(BUTTON|A|INPUT|SELECT)$/.test(tag) || e.hasAttribute('onclick') || typeof e.onclick === 'function';
            if (!ok) { const c = getComputedStyle(e).cursor; ok = c === 'pointer'; if (ok && e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer') ok = false; }
            if (!ok || e.disabled) continue;
            const r = e.getBoundingClientRect();
            if (r.width < 6 || r.height < 6 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
            const cx = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), cy = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
            cursorEl.style.display = 'none';
            const top = document.elementFromPoint(cx, cy);
            if (cur.on) cursorEl.style.display = 'block';
            if (!top || !(top === e || e.contains(top))) continue; // covered by a window on top
            out.push(e);
        }
        return out;
    }
    function snap(dx, dy) {
        const list = clickables();
        let best = null, bs = Infinity;
        for (const e of list) {
            const r = e.getBoundingClientRect();
            const px = Math.min(Math.max(cur.x, r.left), r.right), py = Math.min(Math.max(cur.y, r.top), r.bottom);
            const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            const inside = cur.x >= r.left && cur.x <= r.right && cur.y >= r.top && cur.y <= r.bottom;
            if (inside) continue;
            const ax = cx - cur.x, ay = cy - cur.y, along = ax * dx + ay * dy;
            if (along < 6) continue;
            const across = Math.abs((px - cur.x) * dy - (py - cur.y) * dx) + Math.abs(ax * dy - ay * dx) * 0.5;
            const s = along + across * 2;
            if (s < bs) { bs = s; best = e; }
        }
        if (!best) return false;
        const r = best.getBoundingClientRect();
        moveTo(r.left + r.width / 2, r.top + r.height / 2);
        if (best.scrollIntoView) { best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r2 = best.getBoundingClientRect(); moveTo(r2.left + r2.width / 2, r2.top + r2.height / 2); }
        return true;
    }
    function adjustUnder(dir) {
        const el = cur.el;
        if (!el) return false;
        if (el.tagName === 'INPUT' && el.type === 'range') {
            const st = +el.step || ((+el.max - +el.min) / 20) || 1;
            el.value = String(Math.min(+el.max, Math.max(+el.min, +el.value + st * dir)));
            el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        if (el.tagName === 'SELECT') {
            const n = el.options.length; el.selectedIndex = (el.selectedIndex + dir + n) % n;
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        return false;
    }
    function scrollUnder(dx, dy) {
        let el = under();
        if (el && el.id === 'game-canvas') { el.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: dy, clientX: cur.x, clientY: cur.y, bubbles: true, cancelable: true })); return; }
        for (; el && el !== document.documentElement; el = el.parentElement) {
            const s = getComputedStyle(el);
            if ((/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 2) || (/(auto|scroll)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 2)) { el.scrollBy(dx, dy); return; }
        }
        window.scrollBy(dx, dy);
    }
    function pressA() {
        const el = under();
        if (!el) return;
        if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') el.focus();
        cur.down = { target: el, x: cur.x, y: cur.y, moved: 0 };
        cursorEl.classList.add('down');
        mouse('mousedown', el, cur.x, cur.y, { held: true });
        if (el.dispatchEvent && window.PointerEvent) el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: cur.x, clientY: cur.y, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 }));
    }
    function releaseA() {
        const d = cur.down; if (!d) return;
        cur.down = null;
        cursorEl.classList.remove('down');
        const el = under() || d.target;
        if (window.PointerEvent) el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: cur.x, clientY: cur.y, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0 }));
        mouse('mouseup', el, cur.x, cur.y);
        if (d.moved < 14 && (el === d.target || d.target.contains(el) || el.contains(d.target))) {
            if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) el.click();
            else if (el.tagName === 'SELECT') adjustUnder(1);
            else {
                mouse('click', d.target, cur.x, cur.y);
                // Two A presses on the same thing = double-click (locks a unit card).
                const now = performance.now();
                if (cur.lastA && cur.lastA.target === d.target && now - cur.lastA.t < 400) { mouse('dblclick', d.target, cur.x, cur.y); cur.lastA = null; }
                else cur.lastA = { target: d.target, t: now };
            }
        }
    }

    /* What's on screen: the open windows and the current menu screen. */
    function screenSig() {
        const open = [...document.querySelectorAll('body *')].filter(e => {
            const st = getComputedStyle(e);
            if (st.position !== 'fixed' || st.display === 'none' || st.visibility === 'hidden' || e.id === 'thor-cursor') return false;
            const r = e.getBoundingClientRect();
            return r.width * r.height > innerWidth * innerHeight * 0.15;
        });
        const act = document.querySelector('.screen.active');
        return open.length + '|' + (act ? act.id : '');
    }
    /* B: Esc closes the top window. If nothing was open to close, go back to the lobby. */
    function goBack() {
        const before = screenSig();
        tapKey('Escape');
        setTimeout(() => {
            const after = screenSig();
            if (inMatch() || phoneOpen() || after !== before || !after.startsWith('0|')) return; // a window is still open
            const act = document.querySelector('.screen.active');
            if (act && act.id !== 'screen-lobby' && typeof switchTab === 'function' && document.getElementById('screen-lobby')) switchTab('lobby');
        }, 60);
    }

    function poll(dt) {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const p = pads && [...pads].find(x => x && x.connected !== false);
        if (!p) { if (cur.down) releaseA(); return; }
        const b = p.buttons.map(x => x.pressed), ax = p.axes;
        const hit = i => b[i] && !cur.prev[i];
        const lx = ax[0] || 0, ly = ax[1] || 0, rx = ax[2] || 0, ry = ax[3] || 0;
        const anyInput = b.some(Boolean) || Math.hypot(lx, ly) > 0.3 || Math.hypot(rx, ry) > 0.3;
        if (anyInput) setPadMode(true);
        if (!cur.on) { cur.prev = b; return; }
        const mode = phoneOpen() ? mgMode() : null;
        const steer = mode === 'coconut' || mode === 'subway';

        // Left stick: free cursor (faster the further it's pushed).
        const m = Math.hypot(lx, ly);
        if (m > 0.18) {
            const sp = (260 + 900 * (m - 0.18) * (m - 0.18)) * Math.min(1.6, Math.max(0.8, innerWidth / 1100));
            moveTo(cur.x + lx / m * sp * dt * Math.min(1, m), cur.y + ly / m * sp * dt * Math.min(1, m));
        }
        // Right stick: scroll / pan.
        if (Math.hypot(rx, ry) > 0.2) scrollUnder(rx * 900 * dt, ry * 900 * dt);

        // D-pad: in steering minigames it's the arrow keys, otherwise it jumps the cursor.
        const dirs = [[12, 0, -1, 'ArrowUp'], [13, 0, 1, 'ArrowDown'], [14, -1, 0, 'ArrowLeft'], [15, 1, 0, 'ArrowRight']];
        for (const [i, dx, dy, key] of dirs) {
            if (steer) {
                if (hit(i)) sendKey(key, 'keydown');
                if (!b[i] && cur.prev[i]) sendKey(key, 'keyup');
                continue;
            }
            const now = performance.now();
            let fire = hit(i);
            if (b[i] && !fire && cur.held === i && now >= cur.holdT) { fire = true; cur.holdT = now + 120; }
            if (hit(i)) { cur.held = i; cur.holdT = now + 400; }
            if (!b[i] && cur.held === i) cur.held = null;
            if (fire && !(dx && adjustUnder(dx)) && !snap(dx, dy)) {
                // Nothing that way on screen: scroll that way, then look again.
                scrollUnder(dx * innerWidth * 0.5, dy * innerHeight * 0.5);
                snap(dx, dy);
            }
        }

        const timing = mode === 'timing';
        // A: click (held = drag).
        if (timing) { if (hit(0)) tapKey('e'); }
        else { if (hit(0)) pressA(); if (!b[0] && cur.prev[0]) releaseA(); }
        // B: back (Esc).
        if (hit(1)) goBack();
        // X / Y: sell / upgrade the selected unit, or timing lanes.
        if (hit(2)) tapKey(timing ? 'q' : 'x');
        if (timing) { if (hit(3)) tapKey('w'); }
        else {
            // Y: tap = upgrade, hold = auto-upgrade on/off.
            if (hit(3)) cur.yDown = performance.now();
            if (b[3] && cur.yDown && performance.now() - cur.yDown > 500) { cur.yDown = 0; toggleAuto(document.getElementById('unit-upgrade-btn')); }
            if (!b[3] && cur.prev[3] && cur.yDown) { cur.yDown = 0; tapKey('t'); }
        }
        // LB: phone. RB: next wave. Back: unit manager. Start: pause.
        if (hit(4)) { if (phoneOpen()) tapKey('Escape'); else if (typeof openPhone === 'function') openPhone(); }
        if (hit(5) && inMatch() && !phoneOpen()) tapKey(' ');
        if (hit(8) && inMatch()) tapKey('f');
        // RT: upgrade every unit you can afford (Shift+T on a keyboard).
        if (hit(7) && inMatch() && !phoneOpen()) tapKey('T', { shiftKey: true });
        if (hit(9)) {
            if (inMatch() && !phoneOpen() && typeof gameEngine !== 'undefined' && gameEngine) gameEngine.togglePause();
            else tapKey('Escape');
        }
        cur.prev = b;
    }

    /* ============================================================== loop */
    let last = performance.now();
    function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        try { poll(dt); } catch (e) { console.error('[thor] pad', e); }
        try { fitPopup(); fitPhone(); matchButtons(); minigamePad(); keyHints(); } catch (e) { console.error('[thor] ui', e); }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    window.THOR = { poll, sendKey, moveTo, snap, cur, clickables, ui: () => { fitPopup(); fitPhone(true); matchButtons(); minigamePad(); keyHints(); } };
})();
