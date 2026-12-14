const gameEngine = new GameEngine();
gameEngine.init();

const imageCache = {};
const DEVMODE = false; // Set to false for production

function getUnitImage(src) {
    if (!imageCache[src]) {
        const img = new Image();
        img.src = src;
        // GIFs only keep advancing frames on canvas drawImage() calls while the <img> element
        // is attached to the document -- an off-DOM Image() freezes on frame 1 in most browsers.
        // Mount gif sources invisibly so animated unit/skin icons actually animate in-game.
        if (/\.gif($|\?)/i.test(src)) {
            img.style.cssText = 'position:absolute; width:1px; height:1px; opacity:0; pointer-events:none; left:-9999px; top:-9999px;';
            document.body.appendChild(img);
        }
        imageCache[src] = img;
    }
    return imageCache[src];
}

let tabSwitchTimeout = null;
/* Bumped by every switchTab. A deferred animation step compares the token it captured against
   this one and gives up if a newer switch has taken over. */
let tabSwitchToken = 0;

/* ================= STATE MANAGEMENT ================= */

let currentEquipBannerIndex = 0;

let currentCelestial = null;

const MAX_NOTIFICATIONS = 4;   // beyond this the column runs off the bottom of the screen

/* ---- Notification log ----
   Toasts disappear after a few seconds; the last 30 are kept here for this session. */
const NOTIF_LOG = [];
const NOTIF_LOG_MAX = 30;

function logNotification(message, type) {
    NOTIF_LOG.unshift({ message: String(message), type, at: Date.now() });
    if (NOTIF_LOG.length > NOTIF_LOG_MAX) NOTIF_LOG.length = NOTIF_LOG_MAX;
}

function showNotification(message, type = 'info', duration = 3000) {
    logNotification(message, type);
    const container = document.getElementById('notification-container');
    const notif = document.createElement('div');
    notif.style.padding = '12px 20px';
    notif.style.borderRadius = '8px';
    notif.style.color = 'white';
    notif.style.fontWeight = 'bold';
    notif.style.boxShadow = '0 4px 10px rgba(0,0,0,0.5)';
    notif.style.opacity = '0';
    notif.style.transform = 'translateY(-20px)';
    notif.style.transition = 'opacity 0.3s ease, transform 0.3s ease';

    switch(type) {
        case 'error':
            notif.style.background = 'linear-gradient(45deg, #ef4444, #b91c1c)';
            break;
        case 'success':
            notif.style.background = 'linear-gradient(45deg, #22c55e, #15803d)';
            break;
        case 'achievement':
            notif.style.background = 'linear-gradient(45deg, #f7b733, #b8860b)';
            notif.style.border = '1px solid #ffe08a';
            notif.style.whiteSpace = 'pre-line';
            break;
        default: // info
            notif.style.background = 'linear-gradient(45deg, #3b82f6, #2563eb)';
            break;
    }

    notif.innerText = message;
    container.appendChild(notif);
    /* Notifications stack downward from the top. The manor can fire several at once (a card, a
       capsule, the Candy Canes, a boss) and past a handful the column runs off the bottom edge, leaving
       the newest one, the one actually worth reading, cut in half. The oldest make way. */
    while (container.children.length > MAX_NOTIFICATIONS) container.firstChild.remove();

    // Animate in
    setTimeout(() => {
        notif.style.opacity = '1';
        notif.style.transform = 'translateY(0)';
    }, 10);

    // Animate out and remove
    setTimeout(() => {
        notif.style.opacity = '0';
        notif.style.transform = 'translateY(20px)';
        notif.addEventListener('transitionend', () => notif.remove());
    }, duration); // Notification duration (default 3s)
}

function openAbilityChoiceModal(unit, title, choices) {
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeModalBtn = document.querySelector('#modal-overlay .close-modal');

    modalTitle.innerText = title;
    closeModalBtn.innerText = "CANCEL";
    
    let html = `<div style="display:flex; flex-direction:column; gap:10px;">`;
    choices.forEach((choice, index) => {
        html += `
            <button id="ability-choice-${index}" class="nav-btn" style="background:#333; text-align:left; padding:15px; width: 100%;">
                <div style="color:var(--primary); font-weight:bold; font-size:16px; margin-bottom:5px;">${choice.label}</div>
                <div style="color:#ccc; font-size:12px;">${choice.desc}</div>
            </button>
        `;
    });
    html += `</div>`;
    
    modalBody.innerHTML = html;
    document.getElementById('modal-overlay').style.display = 'flex';

    choices.forEach((choice, index) => {
        document.getElementById(`ability-choice-${index}`).onclick = () => {
            choice.callback();
            closeModal();
            if (gameEngine && gameEngine.selectedUnit === unit) {
                gameEngine.showUnitControl(unit);
            }
        };
    });
}


/* The [MAGIC] menu. Every spell the unit owns, what it costs, and what it does, with the one
   currently selected marked and anything unaffordable or already spent shown as such. Selecting
   is free; the cost is paid per attack afterwards, which is why an unaffordable spell is still
   listed rather than hidden: it tells you what you are building tension towards. */
function openSpellMenu(unit) {
    if (!unit || !unit.db.spells) return;
    const cfg = unit.tpConfig();
    const tp = Math.floor(unit.tp || 0);
    const choices = unit.db.spells.map(sp => {
        const spent = sp.oneUse && unit.spentSpells && unit.spentSpells[sp.id];
        const afford = spent ? false : (sp.cost || 0) <= tp;
        const bits = [];
        if (sp.costPerSecond) bits.push(sp.costPerSecond + "% TP / SEC");
        else if (sp.cost) bits.push(sp.cost + "% TP");
        else bits.push("FREE");
        bits.push(sp.gain ? "TP GAIN ALLOWED" : "NO TP GAIN");
        if (sp.oneUse) bits.push(spent ? "ALREADY SPENT" : "ONE USE");
        if (sp.nonFatal) bits.push("CANNOT KILL");
        const unlocked = unit.spellUnlocked(sp);
        const label = unit.spellLabel(sp);
        const head = (unit.spellId === sp.id ? "▶ " : "") + label + (unlocked ? ((afford || spent) ? "" : " (NOT ENOUGH TP)") : " (???)");
        return {
            label: head,
            desc: "<b style=\"color:" + (unlocked && afford ? "#f1c40f" : "#e74c3c") + "\">" + bits.join(" • ") + "</b><br>" + (unlocked ? (sp.unlockDesc || sp.desc || "") : (sp.desc || "")),
            callback: () => {
                if (!unlocked) return showNotification("You... I don't know that spell.", 'error');
                if (spent) return showNotification(label + " has already been used.", 'error');
                unit.setSpell(sp.id);
            }
        };
    });
    openAbilityChoiceModal(unit, "[MAGIC] · " + tp + " / " + cfg.max + " TP", choices);
}

/* Frisk's [INVENTORY]. Every set it owns, with the level that unlocks it; the locked ones are
   listed rather than hidden, so you can see what the next level is worth. */
function openGearMenu(unit) {
    if (!unit || !unit.db.gearSets) return;
    const lv = unit.displayLevel();
    const choices = unit.db.gearSets.map((set, i) => {
        const open = unit.gearUnlocked(set);
        const bits = [];
        if (set.dmgMult) bits.push("+" + Math.round((set.dmgMult - 1) * 100) + "% DMG");
        if (set.aoe) bits.push(set.aoe + " " + (set.aoeVal || 0));
        if (set.multiHit) bits.push("+" + set.multiHit + " MULTI-HIT");
        if (set.statuses && set.statuses.length) bits.push(set.statuses.map(s => (STATUS_EFFECTS_DB[s.type] || {}).name || s.type).join(", "));
        if (!bits.length) bits.push("Normal damage and stats");
        return {
            label: (unit.gearIndex === i ? "▶ " : "") + set.name + (open ? "" : " (LV " + set.unlockLv + ")"),
            desc: "<b style=\"color:" + (open ? "#f1c40f" : "#e74c3c") + "\">" + (open ? "UNLOCKED" : "LOCKED · reach LV " + set.unlockLv) + "</b><br>" + bits.join(" • "),
            callback: () => {
                if (!open) return showNotification("Not yet. Reach LV " + set.unlockLv + " first.", 'error');
                unit.setGear(i);
            }
        };
    });
    openAbilityChoiceModal(unit, "[INVENTORY] · LV " + lv, choices);
}

/* Ultron's Machine menu. Everything he can build, cheapest first, with what it costs in
   [MACHINES] and what it is for. Anything he cannot afford is still listed rather than hidden,
   because the whole decision is whether to spend one stack now or save for the factory. */
function openMachineMenu(unit) {
    if (!unit) return;
    const stacks = unit.machines || 0;
    const choices = MACHINE_SHOP.map(entry => {
        const db = UNITS_DB.find(u => u.id === entry.dbId);
        if (!db) return null;
        const afford = stacks >= entry.cost;
        const out = (gameEngine && gameEngine.units)
            ? gameEngine.units.filter(u => u.active && u.summonerId === unit.id && u.db.id === entry.dbId).length : 0;
        const bits = [entry.cost + (entry.cost === 1 ? " MACHINE POINT" : " MACHINE POINTS")];
        if (db.stats && db.stats.dmg) bits.push(Math.round(db.stats.dmg) + " DMG");
        if (db.breaksAfter) bits.push("BREAKS AFTER " + db.breaksAfter + " ATTACKS");
        if (out) bits.push(out + " STANDING");
        return {
            label: db.icon + " " + db.name + (afford ? "" : " (NOT ENOUGH)"),
            desc: "<b style=\"color:" + (afford ? "#f1c40f" : "#e74c3c") + "\">" + bits.join(" • ") + "</b><br>" + entry.blurb,
            callback: () => {
                if ((unit.machines || 0) < entry.cost) return showNotification("Not enough [MACHINES]. Fill the [Reconstruction] bar.", 'error');
                if (!gameEngine) return;
                /* Dec 13: you pick where it goes, anywhere free inside Ultron's Range. A miss
                   keeps the pick open, and nothing is spent until it is built. */
                const pick = (x, y) => {
                    if (!unit.active) return;
                    if ((unit.machines || 0) < entry.cost) return showNotification("Not enough [MACHINES]. Fill the [Reconstruction] bar.", 'error');
                    if (Math.hypot(x - unit.x, y - unit.y) > unit.getStats(true).rng) {
                        showNotification("It has to go inside Ultron's Range.", 'error');
                        gameEngine.placementCallback = pick;
                        return;
                    }
                    if (!unit.spawnMachine(entry.dbId, { at: { x, y } })) { gameEngine.placementCallback = pick; return; }
                    unit.machines -= entry.cost;
                    showNotification(db.name + " built. " + unit.machines + " [MACHINES] left.", 'success');
                };
                showNotification("Pick where the " + db.name + " goes, inside Ultron's Range...", 'info');
                gameEngine.placementCallback = pick;
            }
        };
    }).filter(Boolean);
    openAbilityChoiceModal(unit, "[MACHINES] · " + stacks + " to spend", choices);
}

/* Cid's "ATOMIC!" menu. The three variants want different fractions of the bar and sit on
   separate, very long cooldowns, so the decision is which one the bar can afford to spend rather
   than whether to fire at all. Everything is listed either way, because what you are saving
   towards is the whole point. */
function openAtomicMenu(unit) {
    if (!unit) return;
    const have = Math.floor(unit.atomized || 0);
    const choices = CID.variants.map(v => {
        const need = Math.floor(CID.atomizedMax * v.need);
        const cd = Math.ceil(unit.abilityCooldowns[v.id] || 0);
        const afford = have >= need && cd <= 0;
        const bits = [Math.round(v.need * 100) + "% OF THE BAR", v.charge + "s CHARGE", Math.round(v.cooldown / 60) + " MIN COOLDOWN"];
        if (v.rngMult > 1) bits.push("+" + Math.round((v.rngMult - 1) * 100) + "% RANGE");
        bits.push(v.cleanse ? "CLEANSES ALLIES" : "STUNS ALLIES 3s");
        return {
            label: v.name + (cd > 0 ? " (" + cd + "s)" : (afford ? "" : " (NOT ENOUGH)")),
            desc: "<b style=\"color:" + (afford ? "#f1c40f" : "#e74c3c") + "\">" + bits.join(" • ") + "</b><br>" +
                  "Hits the whole map for Damage multiplied by SPA, divided between everything in Range. Survivors are left with " +
                  v.statuses.map(t => (STATUS_EFFECTS_DB[t] || {}).name || t).join(", ") + ".",
            callback: () => {
                if (cd > 0) return showNotification("Not yet. " + cd + "s left.", 'error');
                if (have < need) return showNotification("The bar is not full enough for that one.", 'error');
                unit.atomized -= need;
                unit.abilityCooldowns[v.id] = v.cooldown;
                CID.variants.forEach(o => { unit.abilityCooldowns[o.id] = Math.max(unit.abilityCooldowns[o.id] || 0, v.cooldown); });
                unit.cidCharging = v;
                unit.cidCharge = 0;
                showNotification(v.name + " is charging.", 'error');
            }
        };
    });
    openAbilityChoiceModal(unit, "☢️ [ATOMIZED] · " + formatNum(have) + " / " + formatNum(CID.atomizedMax), choices);
}

/* Chrollo's [STUDY]. One page per unit he has finished watching, each listing exactly what that
   unit was carrying at the time. Turning to a page hands him all of it. Pages are kept rather
   than spent, so the book only ever grows. */
function openStudyMenu(unit) {
    if (!unit) return;
    const book = unit.studyBook || [];
    if (!book.length) {
        return showNotification("The book is empty. Watch one unit take 50 kills without being Stunned.", 'error');
    }
    const choices = book.map((pg, i) => {
        const bits = [];
        if (pg.passives.length) bits.push(pg.passives.length + (pg.passives.length === 1 ? " PASSIVE" : " PASSIVES"));
        if (pg.tags.length) bits.push(pg.tags.length + (pg.tags.length === 1 ? " TAG" : " TAGS"));
        const lines = pg.passives.map(p => p.type).concat(pg.tags.map(t => "'" + t + "' tag"));
        return {
            label: (unit.studyPage === i ? "▶ " : "") + pg.icon + " " + pg.name,
            desc: "<b style=\"color:#9b59b6\">" + (bits.join(" • ") || "NOTHING LEFT TO TAKE") + "</b><br>" + lines.join("<br>"),
            callback: () => {
                if (!unit.openStudyPage(i)) return showNotification("That page is gone.", 'error');
                showNotification("Chrollo turns to " + pg.name + ".", 'success');
            }
        };
    });
    openAbilityChoiceModal(unit, "📕 [STUDY] · " + book.length + (book.length === 1 ? " page" : " pages"), choices);
}

/* The Overlord's spell book. Which tiers are open is decided by the SIZE of the bar rather than
   what is in it, so Arcane Growth is what unlocks the later pages and the bar itself only decides
   what can be cast today. Locked tiers are listed rather than hidden: knowing a World spell is
   2,250 away is the reason to keep feeding the thing. */
function openOverlordMenu(unit) {
    if (!unit) return;
    const max = unit.manaMax();
    const have = Math.floor(unit.mana || 0);
    const tierOpen = [true, max >= AINZ.tierHigh, max >= AINZ.tierWorld];
    const tierName = ["LOW", "HIGH", "WORLD"];
    const tierNeed = [0, AINZ.tierHigh, AINZ.tierWorld];
    const choices = OVERLORD_SPELLS.map(sp => {
        const open = tierOpen[sp.tier];
        const afford = open && have >= sp.cost;
        const bits = [sp.cost + " MANA", "LV " + sp.lv];
        if (!open) bits.push("NEEDS A " + tierNeed[sp.tier] + " MANA CEILING");
        else if (!afford) bits.push("NOT ENOUGH");
        if (sp.tier === 2) bits.push("BURNS THE CEILING TOO");
        return {
            label: (open ? "" : "🔒 ") + sp.name,
            desc: "<b style=\"color:" + (afford ? "#16a085" : "#e74c3c") + "\">" + tierName[sp.tier] + " · " + bits.join(" • ") + "</b><br>" + sp.desc,
            callback: () => {
                if (!open) return showNotification("That tier is beyond him. Raise the ceiling with Arcane Growth.", 'error');
                unit.castOverlordSpell(sp);
            }
        };
    });
    openAbilityChoiceModal(unit, "🔮 [OVERLORD SPELLS] · " + formatNum(have) + " / " + formatNum(Math.floor(max)), choices);
}

/* Mai's Arsenal. Picking one holds it for a minute instead of rotating, so the choice is which
   gun is worth giving up the other five for. */
function openArsenalMenu(unit) {
    if (!unit) return;
    const current = unit.currentGun();
    const choices = MAI_VARIANTS.map(v => {
        const bits = [v.aoe + " " + v.aoeVal];
        if (v.dmgMult) bits.push((v.dmgMult > 1 ? "+" : "") + Math.round((v.dmgMult - 1) * 100) + "% DMG");
        if (v.spaMult) bits.push((v.spaMult > 1 ? "+" : "") + Math.round((v.spaMult - 1) * 100) + "% SPA");
        if (v.rngMult) bits.push("+" + Math.round((v.rngMult - 1) * 100) + "% RNG");
        if (v.shieldPierce) bits.push("BREAKS EVERY SHIELD");
        if (v.statuses && v.statuses.length) bits.push(v.statuses.map(s => (STATUS_EFFECTS_DB[s.type] || {}).name || s.type).join(", "));
        return {
            label: (current && current.id === v.id ? "▶ " : "") + v.name,
            desc: "<b style=\"color:#c0392b\">" + bits.join(" • ") + "</b><br>In the rotation it lasts " +
                  v.shots + (v.shots === 1 ? " attack." : " attacks.") + " Picked here it stays up for " + MAI.arsenalLock + " seconds.",
            callback: () => {
                unit.gunLock = v;
                unit.gunLockTimer = MAI.arsenalLock;
                showNotification(v.name + " for the next " + MAI.arsenalLock + " seconds.", 'success');
            }
        };
    });
    openAbilityChoiceModal(unit, "🔫 MAI'S ARSENAL", choices);
}

function checkSukunaUnlock() {
    if (player.kamutokeUnlocked) return;

    // Check if player has Sukuna (Heian) - ID 53
    const hasSukuna = player.inventory.some(u => u.dbId === 53);

    if (hasSukuna) {
        player.kamutokeUnlocked = true;
        // Check if they already have Kamutoke (ID 118) to avoid duplicates if re-checking
        if (!player.equipmentInventory.includes(118)) {
            player.equipmentInventory.push(118);
        }
        saveGame();

        // Show a special modal
        const modalTitle = document.getElementById('modal-title');
        const modalBody = document.getElementById('modal-body');
        modalTitle.innerText = "A CURSED GIFT";
        modalBody.innerHTML = `
            <div style="text-align:center;">
                <h1 style="color:var(--celestial);">THE KING OF CURSES</h1>
                <p>The acquisition of Sukuna has manifested a cursed tool from the Heian Era...</p>
                <div style="font-size: 80px;">⚡</div>
                <h2 style="color: var(--celestial);">Kamutoke has been added to your inventory!</h2>
            </div>
        `;
        document.getElementById('modal-overlay').style.display = 'flex';
    }
}

/* ================= MATCH DETAILS (post-match damage breakdown) ================= */
// Snapshot of the last match's per-unit damage, kept after the engine resets so the end screen
// can still show it (and so RETRY doesn't wipe the numbers you're reading).
let _lastMatchStats = null;

function captureMatchStats() {
    if (!gameEngine || !gameEngine.matchDamage) { _lastMatchStats = null; return; }
    const rows = Object.values(gameEngine.matchDamage).filter(r => r.dmg > 0 || r.kills > 0);
    _lastMatchStats = {
        rows: rows.sort((a, b) => b.dmg - a.dmg),
        totalDmg: rows.reduce((a, r) => a + r.dmg, 0),
        totalKills: rows.reduce((a, r) => a + r.kills, 0),
        wave: gameEngine.wave,
        durationMs: Date.now() - (gameEngine.startTime || Date.now())
    };
}

function openMatchStats() {
    const modal = document.getElementById('match-stats-modal');
    if (!modal) return;
    modal.style.display = 'block';
    makeMatchStatsDraggable();
    renderMatchStats();
}
function closeMatchStats() {
    const modal = document.getElementById('match-stats-modal');
    if (modal) modal.style.display = 'none';
}

function renderMatchStats() {
    const s = _lastMatchStats;
    const body = document.getElementById('match-stats-body');
    const summary = document.getElementById('match-stats-summary');
    if (!body || !summary) return;

    if (!s || !s.rows.length) {
        summary.innerHTML = '';
        body.innerHTML = `<div style="color:var(--text-muted); text-align:center; padding:18px; font-size:12px;">No damage was recorded this match.</div>`;
        return;
    }

    const mins = Math.floor(s.durationMs / 60000);
    const secs = Math.floor((s.durationMs % 60000) / 1000).toString().padStart(2, '0');
    summary.innerHTML = `
        <div class="ms-summary-row">
            <div><span class="ms-lab">TOTAL DMG</span><span class="ms-val">${formatNum(Math.floor(s.totalDmg))}</span></div>
            <div><span class="ms-lab">KILLS</span><span class="ms-val">${formatNum(s.totalKills)}</span></div>
            <div><span class="ms-lab">WAVE</span><span class="ms-val">${s.wave}</span></div>
            <div><span class="ms-lab">TIME</span><span class="ms-val">${mins}:${secs}</span></div>
        </div>`;

    body.innerHTML = s.rows.map((r, i) => {
        const db = getUnitDb(r.dbId);
        const pct = s.totalDmg > 0 ? (r.dmg / s.totalDmg) * 100 : 0;
        const color = db ? (RARITY_COLORS[db.rarity] || '#fff') : '#fff';
        const dps = s.durationMs > 0 ? r.dmg / (s.durationMs / 1000) : 0;
        return `
            <div class="ms-row">
                <div class="ms-rank">${i + 1}</div>
                <div class="ms-icon">${db ? unitIconHTML(db, 30) : '❔'}</div>
                <div class="ms-main">
                    <div class="ms-name" style="color:${color};">${r.name}</div>
                    <div class="ms-bar"><div class="ms-bar-fill" style="width:${pct.toFixed(1)}%; background:${color};"></div></div>
                </div>
                <div class="ms-nums">
                    <div class="ms-dmg">${formatNum(Math.floor(r.dmg))}</div>
                    <div class="ms-sub">${pct.toFixed(1)}% · ${formatNum(r.kills)} kills · ${formatNum(Math.floor(dps))}/s</div>
                </div>
            </div>`;
    }).join('');
}

function makeMatchStatsDraggable() {
    const modal = document.getElementById('match-stats-modal');
    const handle = document.getElementById('match-stats-header');
    if (!modal || !handle || modal._dragInit) return;
    modal._dragInit = true;
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    handle.addEventListener('mousedown', (e) => {
        if (e.target.id === 'match-stats-close') return;
        dragging = true;
        const rect = modal.getBoundingClientRect();
        modal.style.left = rect.left + 'px'; modal.style.top = rect.top + 'px';
        modal.style.transform = 'none';
        sx = e.clientX; sy = e.clientY; ox = rect.left; oy = rect.top;
        e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        modal.style.left = (ox + (e.clientX - sx)) + 'px';
        modal.style.top = (oy + (e.clientY - sy)) + 'px';
    });
    window.addEventListener('mouseup', () => { dragging = false; });
}

/* ================= BINDING VOW MODAL (draggable, toggleable contracts) ================= */
let _vowModalUnit = null;

function openVowModal(unit) {
    _vowModalUnit = unit || (gameEngine && gameEngine.selectedUnit);
    if (!_vowModalUnit) return;
    const modal = document.getElementById('vow-modal');
    if (!modal) return;
    modal.style.display = 'block';
    makeVowModalDraggable();
    renderVowModal();
}
function closeVowModal() {
    const modal = document.getElementById('vow-modal');
    if (modal) modal.style.display = 'none';
    _vowModalUnit = null;
}

function renderVowModal() {
    const modal = document.getElementById('vow-modal');
    if (!modal || modal.style.display === 'none') return;
    const unit = _vowModalUnit;
    if (!unit || !unit.active) return closeVowModal();

    document.getElementById('vow-modal-title').innerText = `${unit.db.name}, Binding Vows`;
    const bound = (unit.activeVows || []).length;
    document.getElementById('vow-modal-count').innerHTML =
        `<b style="color:#c39bd3;">${bound}/${MAX_BINDING_VOWS}</b> vows bound, a vow can be released at any time, but its price is never refunded.`;

    document.getElementById('vow-modal-body').innerHTML = BINDING_VOWS.map(v => {
        const on = unit.hasVow(v.id);
        const atCap = !on && bound >= MAX_BINDING_VOWS;
        return `
            <div class="vow-card ${on ? 'vow-on' : ''} ${atCap ? 'vow-capped' : ''}"
                 ${atCap ? '' : `onclick="toggleUnitVow('${v.id}')"`}>
                <div class="vow-head">
                    <span class="vow-name">${v.icon} ${v.name}</span>
                    <span class="vow-state">${on ? 'BOUND' : (atCap ? 'CAP REACHED' : 'BIND')}</span>
                </div>
                <div class="vow-line vow-restrict">⛓ ${v.restriction}</div>
                <div class="vow-line vow-reward">✦ ${v.reward}</div>
            </div>`;
    }).join('');
}

function toggleUnitVow(id) {
    if (!_vowModalUnit) return;
    _vowModalUnit.toggleVow(id);
    renderVowModal();
}

function makeVowModalDraggable() {
    const modal = document.getElementById('vow-modal');
    const handle = document.getElementById('vow-modal-header');
    if (!modal || !handle || modal._dragInit) return;
    modal._dragInit = true;
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    handle.addEventListener('mousedown', (e) => {
        if (e.target.id === 'vow-modal-close') return;
        dragging = true;
        const rect = modal.getBoundingClientRect();
        modal.style.left = rect.left + 'px'; modal.style.top = rect.top + 'px';
        modal.style.transform = 'none';
        sx = e.clientX; sy = e.clientY; ox = rect.left; oy = rect.top;
        e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        modal.style.left = (ox + (e.clientX - sx)) + 'px';
        modal.style.top = (oy + (e.clientY - sy)) + 'px';
    });
    window.addEventListener('mouseup', () => { dragging = false; });
}

/* ================= MULTI-PATH UPGRADE MODAL (draggable) ================= */
let _pathModalUnit = null;

function openPathModal(unit) {
    _pathModalUnit = unit || (gameEngine && gameEngine.selectedUnit);
    if (!_pathModalUnit) return;
    const modal = document.getElementById('path-modal');
    if (!modal) return;
    modal.style.display = 'block';
    makePathModalDraggable();
    renderPathModal();
}

function closePathModal() {
    const modal = document.getElementById('path-modal');
    if (modal) modal.style.display = 'none';
    _pathModalUnit = null;
}

// Re-renders the open modal. Cheap + signature-guarded because it's called every tick.
function renderPathModal() {
    const modal = document.getElementById('path-modal');
    if (!modal || modal.style.display === 'none') return;
    const unit = _pathModalUnit;
    if (!unit || !unit.active || !isMultiPath(unit.db)) return closePathModal();

    const db = unit.db;
    const money = gameEngine ? gameEngine.money : 0;
    document.getElementById('path-modal-title').innerText = `${db.name} · Upgrade Paths`;

    const rule = getPathRule(db);
    const cross = rule[1] || 0;
    const extras = rule.length > 2 ? ` The remaining path${rule.length > 3 ? 's stay' : ' stays'} locked.` : '';
    document.getElementById('path-modal-rule').innerHTML = cross > 0
        ? `Master <b>one</b> path (${rule[0]}), then take up to <b>${cross}</b> in one other.${extras}`
        : `Pick <b>one</b> path and ride it to the end (${rule[0]}). No crossing over, so choose carefully.`;

    const rows = db.upgradePaths.map((path, i) => {
        const tier = unit.pathLevels[i] || 0;
        const maxTier = path.upgrades.length;
        const next = getNextPathUpgrade(db, unit.pathLevels, i);
        const allowed = pathRuleAllows(db, unit.pathLevels, i);
        let cost = next ? next.cost : 0;
        if (unit.sourceUnit.trait === 'Fortunate') cost = Math.floor(cost * 0.75);
        cost = Math.floor(cost * traitCostMult(unit.sourceUnit));   // Hyper Trait "Warlord"
        const canAfford = money >= cost;

        let state, label;
        if (tier >= maxTier) { state = 'mastered'; label = 'MASTERED'; }
        else if (!allowed)   { state = 'locked';   label = '🔒 LOCKED'; }
        else if (!canAfford) { state = 'poor';     label = `$${formatNum(cost)}`; }
        else                 { state = 'ready';    label = `$${formatNum(cost)}`; }

        const pips = Array.from({ length: maxTier }, (_, t) =>
            `<span class="up-pip${t < tier ? ' on' : ''}"></span>`).join('');
        const desc = (tier >= maxTier)
            ? ((path.upgrades[maxTier - 1] || {}).desc || '')
            : (!allowed ? 'Committed to your other paths.' : (next ? next.desc : ''));

        // Custom path art, falling back to the emoji until the PNG exists.
        const iconHtml = path.iconImage
            ? `<img class="up-path-icon" src="${path.iconImage}" alt="" onerror="this.onerror=null;this.replaceWith(document.createTextNode('${path.icon || '⭐'}'))">`
            : `${path.icon || '⭐'}`;

        return `
            <div class="up-path up-${state}" style="--pc:${path.color || '#f1c40f'};"
                 ${(state === 'ready' || state === 'poor') ? `onclick="buyPathUpgrade(${i})"` : ''}>
                <div class="up-path-head">
                    <span class="up-path-name">${iconHtml} ${path.name}</span>
                    <span class="up-path-cost">${label}</span>
                </div>
                <div class="up-pips">${pips}<span class="up-tier">${tier}/${maxTier}</span></div>
                <div class="up-path-desc">${desc}</div>
            </div>`;
    }).join('');

    const sig = unit.id + '|' + unit.pathLevels.join(',') + '|' + db.upgradePaths.map((p, i) => {
        const n = getNextPathUpgrade(db, unit.pathLevels, i);
        const base = n ? (unit.sourceUnit.trait === 'Fortunate' ? Math.floor(n.cost * 0.75) : n.cost) : 0;
        const c = Math.floor(base * traitCostMult(unit.sourceUnit));
        return money >= c ? '1' : '0';
    }).join('');
    if (modal._sig !== sig) { document.getElementById('path-modal-body').innerHTML = rows; modal._sig = sig; }
}

function buyPathUpgrade(pathIdx) {
    if (!_pathModalUnit) return;
    _pathModalUnit.upgrade(pathIdx);
    renderPathModal();
}

function makePathModalDraggable() {
    const modal = document.getElementById('path-modal');
    const handle = document.getElementById('path-modal-header');
    if (!modal || !handle || modal._dragInit) return;
    modal._dragInit = true;
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    handle.addEventListener('mousedown', (e) => {
        if (e.target.id === 'path-modal-close') return; // don't drag when hitting the X
        dragging = true;
        const rect = modal.getBoundingClientRect();
        modal.style.left = rect.left + 'px';
        modal.style.top = rect.top + 'px';
        modal.style.transform = 'none';
        sx = e.clientX; sy = e.clientY; ox = rect.left; oy = rect.top;
        e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        modal.style.left = (ox + (e.clientX - sx)) + 'px';
        modal.style.top = (oy + (e.clientY - sy)) + 'px';
    });
    window.addEventListener('mouseup', () => { dragging = false; });
}

// Small "🔒 Path, Tier N" chip shown next to a path-gated passive in the out-of-match menus,
// so players can see which upgrade path unlocks it before they commit.
function pathRequirementTag(db, p) {
    if (!p || !p.requiresPath || !db || !Array.isArray(db.upgradePaths)) return '';
    const idx = typeof p.requiresPath.path === 'number'
        ? p.requiresPath.path
        : db.upgradePaths.findIndex(x => x.name === p.requiresPath.path);
    const path = db.upgradePaths[idx];
    if (!path) return '';
    const isMax = p.requiresPath.tier === 'max';
    const need = isMax ? path.upgrades.length : (p.requiresPath.tier || 1);
    const label = isMax ? `${path.name}, MASTERED` : `${path.name}, Tier ${need}`;
    return ` <span style="font-size:10px; font-weight:700; color:${path.color || '#f1c40f'}; background:rgba(0,0,0,0.35); border:1px solid ${path.color || '#f1c40f'}55; border-radius:10px; padding:1px 7px; margin-left:6px; white-space:nowrap;">🔒 ${label}</span>`;
}

function getUnitDbByName(name) {
    return UNITS_DB.find(u => u.name === name);
}


/* ================= HELPER FUNCTIONS ================= */
function getUnitDb(id) { 
    // Safety check for ID and undefined entries in DB
    if (id === undefined || id === null) return null;
    return UNITS_DB.find(u => u && u.id === id); 
}

function checkDoodleUnlock() {
    if (player.doodleUnlocked) return;

    const requiredIds = [52, 46, 48, 50]; // The Bob (EOM), Patrick (Star), Squidward (Sour Note), Mr. Krabs (SF)
    const inventoryIds = player.inventory.map(u => u.dbId);

    const hasAll = requiredIds.every(id => inventoryIds.includes(id));

    if (hasAll) {
        player.doodleUnlocked = true;
        const doodleUnit = generateUnit(55); // The Doodle's ID is 55
        player.inventory.push(doodleUnit);
        unlockAchievement('ref_mehoyminoy');
        saveGame();

        // Show a special modal for this unique unlock
        const modalTitle = document.getElementById('modal-title');
        const modalBody = document.getElementById('modal-body');
        modalTitle.innerText = "A NEW CHALLENGER APPEARS!";
        modalBody.innerHTML = `
            <div style="text-align:center;">
                <h1 style="color:var(--legendary);">"ME HOY MINOY!"</h1>
                <p>By gathering all the residents of Bikini Bottom, you have drawn the attention of a powerful being...</p>
                <div style="font-size: 80px;">✏️</div>
                <h2 style="color: var(--celestial);">The Doodle has been added to your inventory!</h2>
            </div>
        `;
        document.getElementById('modal-overlay').style.display = 'flex';
    }
}

function generateUnit(unitDbId) {
    const db = getUnitDb(unitDbId);
    if (!db) {
        console.warn("Invalid unitDbId passed to generateUnit:", unitDbId);
        // Fallback to ID 1 (Krillin) to prevent crash
        const fallback = getUnitDb(1);
        if (fallback && unitDbId !== 1) return generateUnit(1);
        return null;
    }

    const grades = ["C", "C", "C", "B", "B", "B", "B", "A", "A", "A", "S", "S", "S", "SS", "SS", "SSS"];
    const grade = grades[Math.floor(Math.random() * grades.length)];
    
    let trait = null;
    if (Math.random() < 0.4) { 
        const rand = Math.random();
        let traitRarity = "Rare";
        if (rand < 0.001) traitRarity = "Celestial";      
        else if (rand < 0.01) traitRarity = "Mythic";     
        else if (rand < 0.05) traitRarity = "Legendary";  
        else if (rand < 0.20) traitRarity = "Epic";       
        else traitRarity = "Rare";                        

        // A freshly summoned unit is never ascended, so it must never draw from the HYPER pool.
        // Without the !v.hyper filter a brand-new pull could roll Khan or Ruler straight out of the
        // banner, which skips the entire Ascension+ grind those traits are the reward for.
        const possibleTraits = Object.entries(TRAITS).filter(([k, v]) => !v.hyper && v.rarity === traitRarity);
        if (possibleTraits.length > 0) {
            trait = possibleTraits[Math.floor(Math.random() * possibleTraits.length)][0];
        } else {
            const fallback = Object.entries(TRAITS).filter(([k, v]) => !v.hyper && v.rarity === "Rare");
            if(fallback.length > 0) trait = fallback[Math.floor(Math.random() * fallback.length)][0];
        }
    }

    return {
        uid: Date.now() + Math.random().toString(36).substr(2, 9),
        dbId: unitDbId,
        grade: grade,
        trait: trait,
        level: 1,
        exp: 0,
        stars: 0,
        locked: false
    };
}

function updateUI() {
    document.getElementById('gems-display').innerText = player.gems.toLocaleString();
    document.getElementById('reroll-shards-display').innerText = player.rerollShards.toLocaleString();
    const totalShards = Object.values(player.shards).reduce((a, b) => a + b, 0);
    document.getElementById('shards-display').innerText = totalShards.toLocaleString();
    if (typeof checkMilestoneAchievements === 'function') checkMilestoneAchievements();
    if (typeof syncCollection === 'function') syncCollection(); // record newly-obtained discoveries
}

/* ================= BANNER LOGIC ================= */

const BANNERS = [
    {
        name: "STARLIGHT BANNER",
        celestialId: 18,
        mythicPool: [11, 12],
        legendaryPool: [8, 9, 132],
        reqMap: null, // Always unlocked
        video: 'img/banners/starlight.mp4'
    },
    {
        name: "UNSTOPPABLE BANNER",
        celestialId: 19,
        mythicPool: [12, 11],
        legendaryPool: [10, 22],
        reqMap: 'Planet_Namek', // Unlocks after beating Namek
        video: 'img/banners/unstoppable.mp4'
    },
    {
        name: "JUSTICE BANNER",
        celestialId: 20,
        mythicPool: [11, 12],
        legendaryPool: [8, 10],
        reqMap: 'Desert_Village',
        video: 'img/banners/justice.mp4'
    },
    {
        name: "JOESTAR BANNER",
        celestialId: 21,
        mythicPool: [26, 12, 181],   // …and Stone Pillar, the start of the Pillar Men line
        legendaryPool: [9, 22],
        reqMap: 'Karakura_Town',
        video: 'img/banners/joestar.mp4'
    },
    {
        name: "ADAPTIVE BANNER",
        celestialId: 32,
        mythicPool: [34, 133],
        legendaryPool: [8, 9],
        reqMap: 'Jujutsu_High',
        video: 'img/banners/adaptive.mp4'
    },
    {
        name: "STEEL BALL BANNER",
        celestialId: 170,          // Johnny (No act)
        mythicPool: [166, 168, 179],   // Diego, Gyro, Funny
        legendaryPool: [164, 134],// Pocoloco, Joseph (Young)
        // Unlocks as soon as Steel Ball Run is REACHABLE, you don't have to beat it first.
        reqMapUnlocked: 'Steel_Ball_Run',
        video: 'img/banners/steel_ball.mp4'
    }
];

// A story map is "unlocked" once every map before it in MAP_UNLOCK_ORDER is fully cleared.
function isStoryMapUnlocked(mapKey) {
    const idx = MAP_UNLOCK_ORDER.indexOf(mapKey);
    if (idx <= 0) return idx === 0;
    for (let i = 0; i < idx; i++) {
        const k = MAP_UNLOCK_ORDER[i];
        if ((player.storyProgress[k] || 0) < MAPS[k].acts) return false;
    }
    return true;
}

const EQUIPMENT_BANNERS = [
    { 
        name: "CHAINS OF FATE", 
        celestialId: 108, 
        mythicPool: [106, 107], 
        legendaryPool: [103, 104],
        reqMap: null
    },
    { 
        name: "MONKEY KING'S ARSENAL", 
        celestialId: 109, 
        mythicPool: [105, 106], 
        legendaryPool: [103, 104],
        reqMap: 'Desert_Village'
    },
    { 
        name: "HONORED BANNER", 
        celestialId: 110, 
        mythicPool: [105, 107], 
        legendaryPool: [103, 104],
        reqMap: 'Jujutsu_High'
    },
    { 
        name: "KRUSTY BANNER", 
        celestialId: 113, 
        mythicPool: [112, 114, 115], 
        legendaryPool: [116, 117],
        reqMap: 'Bikini_Bottom'
    },
    {
        name: "CURSED COLLECTION",
        celestialId: [126, 128, 129],
        mythicPool: [123, 124],
        legendaryPool: [120, 121, 122],
        // The Inverted Spear Of Heaven is SECRET now: not featured, not listed in the pools, and
        // only visible if you open the banner's full odds. See generateEquipSummonResult().
        secretPool: [127],
        reqMap: 'Shinjuku_Showdown'
    },
    {
        name: "WILD WEST BANNER",
        celestialId: 134,          // The Peacemaker
        mythicPool: [132, 133],    // Cowboy Hat, Rango
        legendaryPool: [130, 131], // Boot Spur, Lasso
        reqMap: 'Steel_Ball_Run'
    }
];
let currentBannerIndex = 0;

function switchBanner(dir) {
    currentBannerIndex += dir;
    if (currentBannerIndex < 0) currentBannerIndex = BANNERS.length - 1;
    if (currentBannerIndex >= BANNERS.length) currentBannerIndex = 0;
    updateCelestial();
}

function switchEquipBanner(dir) {
    currentEquipBannerIndex += dir;
    if (currentEquipBannerIndex < 0) currentEquipBannerIndex = EQUIPMENT_BANNERS.length - 1;
    if (currentEquipBannerIndex >= EQUIPMENT_BANNERS.length) currentEquipBannerIndex = 0;
    updateEquipFeatured();
}

// Set the hero media for a banner: play a video if provided, otherwise show a sprite.
// Falls back to the sprite automatically if the video file is missing.
function setBannerHero(prefix, videoSrc, imgSrc) {
    const video = document.getElementById(prefix + '-banner-video');
    const img = document.getElementById(prefix + '-banner-img');
    const bg = document.getElementById(prefix + '-banner-bg');
    if (!video || !img) return;
    const showImage = () => {
        video.style.display = 'none';
        try { video.pause(); } catch (e) {}
        video.removeAttribute('src');
        img.style.display = 'block';
        img.src = imgSrc || '';
        if (bg) { bg.style.backgroundImage = imgSrc ? `url('${imgSrc}')` : 'none'; bg.style.display = imgSrc ? 'block' : 'none'; }
    };
    if (videoSrc) {
        video.onerror = showImage;
        img.style.display = 'none';
        video.style.display = 'block';
        if (bg) bg.style.display = 'none';
        if (video.getAttribute('src') !== videoSrc) {
            video.src = videoSrc;
            video.load();
            const p = video.play();
            if (p && p.catch) p.catch(() => {});
        }
    } else {
        showImage();
    }
}

// Toggle between the Characters and Equipment banner views.
function switchSummonView(view) {
    const uv = document.getElementById('unit-banner-view');
    const ev = document.getElementById('equip-banner-view');
    if (!uv || !ev) return;
    const isUnit = view === 'unit';
    uv.style.display = isUnit ? 'flex' : 'none';
    ev.style.display = isUnit ? 'none' : 'flex';
    const ut = document.getElementById('summon-tab-unit');
    const et = document.getElementById('summon-tab-equip');
    if (ut) ut.classList.toggle('active', isUnit);
    if (et) et.classList.toggle('active', !isUnit);
    if (isUnit) updateCelestial(); else updateEquipFeatured();
}

// Rates & featured-pool details popup (reuses the shared modal).
function openSummonRates(type) {
    const isUnit = type === 'unit';
    const banner = isUnit ? BANNERS[currentBannerIndex] : EQUIPMENT_BANNERS[currentEquipBannerIndex];
    const celIds = Array.isArray(banner.celestialId) ? banner.celestialId : [banner.celestialId];
    const nameFor = (id) => isUnit
        ? ((getUnitDb(id) || {}).name || '???')
        : ((EQUIPMENT_DB.find(e => e.id === id) || {}).name || '???');
    const featured = celIds.map(nameFor).join(', ');
    const mythicNames = banner.mythicPool.map(nameFor).join(', ');
    const legNames = banner.legendaryPool.map(nameFor).join(', ');
    const cel = isUnit ? '0.1' : '0.2';
    const myth = isUnit ? '4.9' : '4.8';
    const pity = isUnit ? 2500 : 1000;
    // The SECRET tier is deliberately absent from the banner art and the featured line. This
    // breakdown is the one place it is ever shown, which is exactly the point of it being secret.
    const secretIds = banner.secretPool || [];
    const secretNames = secretIds.map(nameFor).join(', ');

    const row = (label, color, rate) => `<div style="display:flex;justify-content:space-between;padding:9px 14px;border-bottom:1px solid var(--border);">
        <span style="color:${color};font-weight:700;">${label}</span><span style="font-weight:700;">${rate}%</span></div>`;

    const body = document.getElementById('modal-body');
    body.innerHTML = `
        <div style="text-align:left;max-width:520px;margin:0 auto;">
            <div style="font-size:13px;color:var(--text-muted);margin-bottom:14px;">${banner.name}, pull rates per summon.</div>
            <div style="background:var(--bg-inset);border:1px solid var(--border);border-radius:var(--r-md);overflow:hidden;margin-bottom:18px;">
                ${secretIds.length ? row('Secret', RARITY_COLORS.Secret, '0.02') : ''}
                ${row('Celestial', RARITY_COLORS.Celestial, cel)}
                ${row('Mythic', RARITY_COLORS.Mythic, myth)}
                ${row('Legendary', RARITY_COLORS.Legendary, '10')}
                ${row('Epic', RARITY_COLORS.Epic, '25')}
                ${row('Rare', RARITY_COLORS.Rare, '60')}
            </div>
            <div style="font-size:13px;line-height:1.7;">
                ${secretIds.length ? `<div style="margin-bottom:6px;"><b style="color:${RARITY_COLORS.Secret}">Secret pool:</b> ${secretNames} <span style="color:var(--text-muted);font-size:11px;">(not shown on the banner, and pity never grants it)</span></div>` : ''}
                <div style="margin-bottom:6px;"><b style="color:${RARITY_COLORS.Celestial}">Featured Celestial:</b> ${featured}</div>
                <div style="margin-bottom:6px;"><b style="color:${RARITY_COLORS.Mythic}">Mythic pool:</b> ${mythicNames}</div>
                <div style="margin-bottom:6px;"><b style="color:${RARITY_COLORS.Legendary}">Legendary pool:</b> ${legNames}</div>
                <div style="color:var(--text-muted);margin-top:12px;">Pity: a Celestial is guaranteed at <b>${pity}</b> summons on this banner. Active luck boosts increase top-rarity odds.</div>
            </div>
        </div>`;
    document.getElementById('modal-title').innerText = "RATES & DETAILS";
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) closeBtn.innerText = "CLOSE";
    document.getElementById('modal-overlay').style.display = 'flex';
}

/* Summon screen extras: banner dots, the featured portrait, the rates bar, "N summons to go",
   and the recent-pulls strip. Rates match openSummonRates (and the summon code). */
function renderSummonExtras(kind, banner, featImg, pity) {
    const p = kind;
    const list = kind === 'unit' ? BANNERS : EQUIPMENT_BANNERS;
    const idx = kind === 'unit' ? currentBannerIndex : currentEquipBannerIndex;
    const dots = document.getElementById(p + '-banner-dots');
    if (dots) dots.innerHTML = list.length > 1 ? list.map((_, i) => `<i class="${i === idx ? 'on' : ''}"></i>`).join('') : '';
    const feat = document.getElementById(p + '-banner-feat');
    if (feat) {
        const img = feat.querySelector('img');
        if (featImg) { img.onerror = () => { feat.style.display = 'none'; }; feat.style.display = ''; if (img.getAttribute('src') !== featImg) img.src = featImg; }
        else feat.style.display = 'none';
    }
    const isUnit = kind === 'unit';
    const rates = [
        ['Rare', 60], ['Epic', 25], ['Legendary', 10],
        ['Mythic', isUnit ? 4.9 : 4.8], ['Celestial', isUnit ? 0.1 : 0.2],
    ];
    if ((banner.secretPool || []).length) rates.push(['Secret', 0.02]);
    const bar = document.getElementById(p + '-rates-bar');
    if (bar) bar.innerHTML = rates.map(([r, v]) => `<i style="width:${v}%;background:${RARITY_COLORS[r] || '#888'}" title="${r} ${v}%"></i>`).join('');
    const leg = document.getElementById(p + '-rates-legend');
    if (leg) leg.innerHTML = rates.map(([r, v]) => `<span><i style="background:${RARITY_COLORS[r] || '#888'}"></i>${r}<b>${v}%</b></span>`).join('');
    const max = isUnit ? 2500 : 1000;
    const left = document.getElementById(p + '-pity-left');
    if (left) left.textContent = Math.max(0, max - (pity || 0)).toLocaleString();
    renderRecentPulls(kind);
}
function recordRecentPulls(entries) {
    if (!Array.isArray(player.recentPulls)) player.recentPulls = [];
    player.recentPulls = entries.slice(-10).reverse().concat(player.recentPulls).slice(0, 20);
}
function renderRecentPulls(kind) {
    const row = document.getElementById(kind + '-recent-pulls');
    if (!row) return;
    const want = kind === 'unit' ? 'u' : 'e';
    const items = (player.recentPulls || []).filter(x => x.k === want).slice(0, 10);
    if (!items.length) { row.innerHTML = '<div class="rp-empty">Your pulls will show up here.</div>'; return; }
    row.innerHTML = items.map(x => {
        const d = want === 'u' ? getUnitDb(x.id) : EQUIPMENT_DB.find(e => e.id === x.id);
        if (!d) return '';
        const img = d.image ? `<img src="${d.image}" alt="" onerror="this.remove()">` : `<span>${d.icon || '?'}</span>`;
        return `<div class="rp-cell" style="--rc:${RARITY_COLORS[d.rarity] || '#888'}" title="${d.name} (${d.rarity})">${img}</div>`;
    }).join('');
}

function updateCelestial() {
    const banner = BANNERS[currentBannerIndex];
    
    let featuredText;
    if (Array.isArray(banner.celestialId)) {
        const featuredUnits = banner.celestialId.map(id => getUnitDb(id));
        featuredText = "Featured: " + featuredUnits.map(u => u ? u.name : 'Unknown').join(' / ');
    } else {
        const celestial = getUnitDb(banner.celestialId);
        featuredText = `Featured: ${celestial ? celestial.name : 'Loading...'}`;
    }
    
    document.getElementById('banner-title').innerText = banner.name;
    document.getElementById('featured-celestial').innerText = featuredText;

    // Hero media (video if provided, else featured unit sprite)
    const heroImg = Array.isArray(banner.celestialId)
        ? (getUnitDb(banner.celestialId[0]) || {}).image
        : (getUnitDb(banner.celestialId) || {}).image;
    setBannerHero('unit', banner.video, heroImg);

    // Update Pity Bar (horizontal)
    const pity = player.unitPityMap[banner.name] || 0;
    const percent = Math.min(100, (pity / 2500) * 100);
    document.getElementById('unit-pity-fill').style.width = percent + "%";
    const upc = document.getElementById('unit-pity-count');
    if (upc) upc.innerText = `${pity} / 2500`;
    renderSummonExtras('unit', banner, heroImg, pity);

    // CHECK UNLOCK STATUS
    const btns = document.getElementById('unit-summon-buttons');
    const msg = document.getElementById('unit-banner-lock-msg');

    // reqMapUnlocked = the map only has to be REACHABLE; reqMap = it must be fully cleared.
    if (banner.reqMapUnlocked) {
        const open = isStoryMapUnlocked(banner.reqMapUnlocked);
        btns.style.display = open ? 'flex' : 'none';
        msg.style.display = open ? 'none' : 'block';
        if (!open) msg.innerText = `LOCKED: Reach ${MAPS[banner.reqMapUnlocked].name}`;
    } else if (banner.reqMap) {
        const requiredMapName = MAPS[banner.reqMap].name;
        const actsRequired = MAPS[banner.reqMap].acts;
        const currentProgress = player.storyProgress[banner.reqMap] || 0;

        if (currentProgress < actsRequired) {
            // Locked
            btns.style.display = 'none';
            msg.style.display = 'block';
            msg.innerText = `LOCKED: Complete ${requiredMapName}`;
        } else {
            // Unlocked
            btns.style.display = 'flex';
            msg.style.display = 'none';
        }
    } else {
        // Always Unlocked
        btns.style.display = 'flex';
        msg.style.display = 'none';
    }
}

// Update the summon function to use currentCelestial correctly
/* ================= SUMMONING LOGIC ================= */

// Helper to handle RNG and Pity
function generateSummonResult(banner) {
    player.unitPityMap[banner.name]++;
    const luck = getActiveLuckMultiplier('banner');
    
    let rarity = "Rare";
    const rand = Math.random();
    
    // Pity Check (2500)
    if (player.unitPityMap[banner.name] >= 2500) {
        rarity = "Celestial";
    } else {
        if (rand < (0.001 * luck)) rarity = "Celestial";
        else if (rand < (0.05 * luck)) rarity = "Mythic";
        else if (rand < (0.15 * luck)) rarity = "Legendary";
        else if (rand < (0.40 * luck)) rarity = "Epic";
    }

    let resultUnitId = null;

    if (rarity === "Celestial") {
        player.unitPityMap[banner.name] = 0;
        if (Array.isArray(banner.celestialId)) {
            resultUnitId = banner.celestialId[Math.floor(Math.random() * banner.celestialId.length)];
        } else {
            resultUnitId = banner.celestialId;
        }
    } else {
        // Hybrid Pool Logic
        let pool =[];
        if (rarity === "Mythic") {
            pool = banner.mythicPool.map(id => getUnitDb(id)).filter(u => u && !u.isEvolved && !u.isStageDrop);
        } else if (rarity === "Legendary") {
            pool = banner.legendaryPool.map(id => getUnitDb(id)).filter(u => u && !u.isEvolved && !u.isStageDrop);
        } else {
            pool = UNITS_DB.filter(u => u.rarity === rarity && !u.isEvolved && !u.isStageDrop && !u.isSummonOnly && !u.noSummon);
        }

        if (pool.length === 0) {
            pool = UNITS_DB.filter(u => u.rarity === "Rare" && !u.isEvolved && !u.isStageDrop && !u.isSummonOnly && !u.noSummon);
        }

        const unitDb = pool[Math.floor(Math.random() * pool.length)];
        resultUnitId = unitDb.id;
    }

    // --- ASCENDER QUEST TRACKING ---
    if (typeof trackQuestProgress === 'function') {
        trackQuestProgress('OBTAIN_UNIT', { unitId: resultUnitId });
    }
    // -------------------------------

    return generateUnit(resultUnitId);
}

function updateEquipFeatured() {
    const banner = EQUIPMENT_BANNERS[currentEquipBannerIndex];
    
    let featuredText;
    if (Array.isArray(banner.celestialId)) {
        const featuredEquips = banner.celestialId.map(id => EQUIPMENT_DB.find(e => e.id === id));
        featuredText = "Featured: " + featuredEquips.map(e => e ? e.name : 'Unknown').join(' / ');
    } else {
        const equip = EQUIPMENT_DB.find(e => e.id === banner.celestialId);
        featuredText = `Featured: ${equip ? equip.name : 'Loading...'}`;
    }
    
    document.getElementById('equip-banner-title').innerText = banner.name;
    document.getElementById('featured-equip').innerText = featuredText;

    // Hero media (video if provided, else featured equipment sprite)
    const firstEquipId = Array.isArray(banner.celestialId) ? banner.celestialId[0] : banner.celestialId;
    const heroEquip = EQUIPMENT_DB.find(e => e.id === firstEquipId);
    setBannerHero('equip', banner.video, heroEquip && heroEquip.image);

    // Update Pity Bar (horizontal)
    const pity = player.equipPityMap[banner.name] || 0;
    const percent = Math.min(100, (pity / 1000) * 100);
    document.getElementById('equip-pity-fill').style.width = percent + "%";
    const epc = document.getElementById('equip-pity-count');
    if (epc) epc.innerText = `${pity} / 1000`;
    renderSummonExtras('equip', banner, heroEquip && heroEquip.image, pity);

    // CHECK UNLOCK STATUS
    const btns = document.getElementById('equip-summon-buttons');
    const msg = document.getElementById('equip-banner-lock-msg');

    // reqMapUnlocked = the map only has to be REACHABLE; reqMap = it must be fully cleared.
    if (banner.reqMapUnlocked) {
        const open = isStoryMapUnlocked(banner.reqMapUnlocked);
        btns.style.display = open ? 'flex' : 'none';
        msg.style.display = open ? 'none' : 'block';
        if (!open) msg.innerText = `LOCKED: Reach ${MAPS[banner.reqMapUnlocked].name}`;
    } else if (banner.reqMap) {
        const requiredMapName = MAPS[banner.reqMap].name;
        const actsRequired = MAPS[banner.reqMap].acts;
        const currentProgress = player.storyProgress[banner.reqMap] || 0;

        if (currentProgress < actsRequired) {
            // Locked
            btns.style.display = 'none';
            msg.style.display = 'block';
            msg.innerText = `LOCKED: Complete ${requiredMapName}`;
        } else {
            // Unlocked
            btns.style.display = 'flex';
            msg.style.display = 'none';
        }
    } else {
        // Always Unlocked
        btns.style.display = 'flex';
        msg.style.display = 'none';
    }
}

function generateEquipSummonResult(banner) {
    player.equipPityMap[banner.name]++;
    const luck = getActiveLuckMultiplier('banner');
    
    let rarity = "Rare";
    const rand = Math.random();

    if (player.equipPityMap[banner.name] >= 1000) {
        rarity = "Celestial";
    } else {
        /* SECRET sits above Celestial and is rolled first, at a tenth of the Celestial rate. It is
           never advertised on the banner, it only appears in the full odds breakdown, and pity
           never grants it, the only way to a Secret is to actually hit the roll. */
        if (banner.secretPool && banner.secretPool.length && rand < (0.0002 * luck)) rarity = "Secret";
        else if (rand < (0.002 * luck)) rarity = "Celestial";
        else if (rand < (0.05 * luck)) rarity = "Mythic";
        else if (rand < (0.15 * luck)) rarity = "Legendary";
        else if (rand < (0.40 * luck)) rarity = "Epic";
    }

    if (rarity === "Secret") {
        const pool = banner.secretPool.map(id => EQUIPMENT_DB.find(e => e.id === id)).filter(Boolean);
        if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
        rarity = "Celestial"; // pool misconfigured, fall back rather than hand back nothing
    }

    if (rarity === "Celestial") {
        player.equipPityMap[banner.name] = 0;
        let celestialId;
        if (Array.isArray(banner.celestialId)) {
            celestialId = banner.celestialId[Math.floor(Math.random() * banner.celestialId.length)];
        } else {
            celestialId = banner.celestialId;
        }
        return EQUIPMENT_DB.find(e => e.id === celestialId);
    }

    let pool = [];
    if (rarity === "Mythic") {
        pool = banner.mythicPool.map(id => EQUIPMENT_DB.find(e => e.id === id)).filter(e => e && !e.isStageDrop && !e.isEventGear);
    } else if (rarity === "Legendary") {
        pool = banner.legendaryPool.map(id => EQUIPMENT_DB.find(e => e.id === id)).filter(e => e && !e.isStageDrop && !e.isEventGear);
    } else {
        pool = EQUIPMENT_DB.filter(e => e.rarity === rarity && !e.isStageDrop && !e.isEventGear);
    }

    if (pool.length === 0) pool = EQUIPMENT_DB.filter(e => e.rarity === "Rare" && !e.isStageDrop);

    return pool[Math.floor(Math.random() * pool.length)];
}

function summon(amount, type) {
    const cost = amount * 50;
    if (player.gems < cost) return showNotification("Not enough Gems!", 'error');
    player.gems -= cost;
    player.stats.totalSummons = (player.stats.totalSummons || 0) + amount;
    unlockAchievement('gen_first_summon');
    checkMilestoneAchievements();

    const pulls = [];
    const banner = type === 'unit' ? BANNERS[currentBannerIndex] : EQUIPMENT_BANNERS[currentEquipBannerIndex];

    for (let i = 0; i < amount; i++) {
        if (type === 'unit') {
            const unit = generateSummonResult(banner);
            player.inventory.push(unit);
            pulls.push(unit);
        } else {
            const equip = generateEquipSummonResult(banner);
            if (!player.equipmentInventory.includes(equip.id)) {
                player.equipmentInventory.push(equip.id);
            }
            pulls.push(equip);
        }
    }
    
    saveGame();
    updateUI();
    if (type === 'unit') {
        updateCelestial();
        showSummonResults(pulls);
    } else {
        updateEquipFeatured();
        showEquipSummonResults(pulls);
    }
}

function summonMax(type) {
    const maxPulls = Math.floor(player.gems / 50);
    if (maxPulls === 0) return showNotification("Not enough Gems!", 'error');
    
    const pulls = [];
    let cost = 0;
    const banner = type === 'unit' ? BANNERS[currentBannerIndex] : EQUIPMENT_BANNERS[currentEquipBannerIndex];
    
    for (let i = 0; i < maxPulls; i++) {
        cost += 50;
        let result;
        if (type === 'unit') {
            result = generateSummonResult(banner);
            player.inventory.push(result);
        } else {
            result = generateEquipSummonResult(banner);
            if (!player.equipmentInventory.includes(result.id)) {
                player.equipmentInventory.push(result.id);
            }
        }
        pulls.push(result);
        
        // Stop on Celestial
        if (result.rarity === "Celestial" || (type === 'unit' && getUnitDb(result.dbId).rarity === "Celestial")) {
            break;
        }
    }
    
    player.gems -= cost;
    // MAX summons count toward the lifetime summon stat & achievements exactly like normal pulls.
    player.stats.totalSummons = (player.stats.totalSummons || 0) + pulls.length;
    unlockAchievement('gen_first_summon');
    checkMilestoneAchievements();

    saveGame();
    updateUI();
    if (type === 'unit') {
        updateCelestial();
        showSummonResults(pulls);
    } else {
        updateEquipFeatured();
        showEquipSummonResults(pulls);
    }
}

function showEquipSummonResults(equips) {
    recordRecentPulls(equips.map(e => ({ k: 'e', id: e.id })));
    updateEquipFeatured(); // VISUAL PITY FIX
    playSummonReveal(equips, 'equip', () => renderSummonGrid(equips, 'equip'));
}

function showSummonResults(units) {
    recordRecentPulls(units.map(u => ({ k: 'u', id: u.dbId })));
    updateCelestial(); // VISUAL PITY FIX
    playSummonReveal(units, 'unit', () => renderSummonGrid(units, 'unit'));
}

// Renders the final results grid (shown after the reveal cutscene / skip).
function renderSummonGrid(items, kind) {
    const body = document.getElementById('modal-body');
    body.innerHTML = '<div class="grid-container"></div>';
    const grid = body.querySelector('.grid-container');

    items.forEach((it, index) => {
        const el = (kind === 'unit') ? createUnitCard(it, false, false) : createEquipCard(it);
        el.style.opacity = '0';
        const delay = Math.min(index * 0.06, 0.8); // cap total stagger for large (Max) pulls
        el.style.animation = `summonPop 0.5s cubic-bezier(.2,.9,.3,1.4) ${delay}s forwards`;
        grid.appendChild(el);
    });

    document.getElementById('modal-title').innerText = (kind === 'unit') ? "SUMMON RESULTS" : "EQUIPMENT RESULTS";
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) closeBtn.innerText = "COLLECT";
    document.getElementById('modal-overlay').style.display = 'flex';
}

/* ===== Summon reveal cutscene ===== */
let summonRevealTimers = [];
let summonRevealDone = null;

function playSummonReveal(items, kind, onDone) {
    const cs = document.getElementById('summon-cutscene');
    if (!cs) { onDone(); return; }

    // Best rarity in the batch sets the "tease" color (the classic DBL color hint).
    let best = 0;
    items.forEach(it => {
        const r = (kind === 'unit') ? (getUnitDb(it.dbId) || {}).rarity : it.rarity;
        const idx = RARITIES.indexOf(r);
        if (idx > best) best = idx;
    });
    cs.style.setProperty('--tease', RARITY_COLORS[RARITIES[best]] || '#4aa6ff');

    summonRevealDone = onDone;
    summonRevealTimers.forEach(clearTimeout);
    summonRevealTimers = [];

    cs.classList.remove('active', 'flash');
    void cs.offsetWidth; // force reflow so the keyframes restart cleanly each summon
    cs.classList.add('active');

    summonRevealTimers.push(setTimeout(() => cs.classList.add('flash'), 840));
    summonRevealTimers.push(setTimeout(finishSummonReveal, 1150));
}

function finishSummonReveal() {
    const cs = document.getElementById('summon-cutscene');
    if (cs) cs.classList.remove('active', 'flash');
    summonRevealTimers.forEach(clearTimeout);
    summonRevealTimers = [];
    const done = summonRevealDone;
    summonRevealDone = null;
    if (done) done();
}

function skipSummonReveal() { finishSummonReveal(); }

function closeModal() {
    document.getElementById('modal-overlay').style.display = 'none';
    // Reset button text to default in case it was changed
    document.querySelector('#modal-overlay .close-modal').innerText = "COLLECT";
}

function openFastForwardPrompt() {
    if (gameEngine.mode !== 'infinite') return;
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeModalBtn = document.querySelector('#modal-overlay .close-modal');

    modalTitle.innerText = "FAST FORWARD";
    closeModalBtn.innerText = "CANCEL";

    modalBody.innerHTML = `
        <div style="text-align:center; padding:6px 10px;">
            <div style="color:var(--text-muted); font-size:13px; margin-bottom:16px;">Simulate ahead to a target wave. Currently on Wave ${gameEngine.wave}.</div>
            <input type="number" id="ff-target-wave-input" min="${gameEngine.wave + 1}" placeholder="Target wave" style="width:180px; padding:9px 12px; text-align:center; font-size:16px; margin-bottom:18px; border-radius:var(--r-sm); border:1px solid var(--border-strong); background:var(--bg-inset); color:white;">
            <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
                <button onclick="confirmFastForward(false)" style="background:var(--primary); border:none; color:white; padding:10px 22px; border-radius:var(--r-sm); cursor:pointer; font-weight:700; transition:filter var(--t-fast);" onmouseover="this.style.filter='brightness(1.1)'" onmouseout="this.style.filter='none'">Go</button>
                <button onclick="confirmFastForward(true)" style="background:transparent; border:1px solid var(--border-strong); color:var(--text-main); padding:10px 22px; border-radius:var(--r-sm); cursor:pointer; font-weight:700; transition:all var(--t-fast);" onmouseover="this.style.borderColor='#8e44ad'; this.style.color='#b884ff';" onmouseout="this.style.borderColor='var(--border-strong)'; this.style.color='var(--text-main)';">Until Failure (Max)</button>
            </div>
        </div>
    `;

    document.getElementById('modal-overlay').style.display = 'flex';
}

function confirmFastForward(untilFailure) {
    let target;
    if (untilFailure) {
        target = Infinity;
    } else {
        const input = document.getElementById('ff-target-wave-input');
        target = parseInt(input.value, 10);
        if (!target || target <= gameEngine.wave) {
            return showNotification("Enter a wave number higher than your current wave.", 'error');
        }
    }
    closeModal();
    gameEngine.fastForwardTo(target);
}

/* ================= TEAM & INVENTORY ================= */

/* Rarity filter pills. Only rarities the player actually owns are shown, plus "All". */
let teamRarityFilter = 'All';
function renderRarityChips(boxId, current, onPick, units = player.inventory) {
    const box = document.getElementById(boxId);
    if (!box) return;
    const owned = new Set(units.map(u => getUnitDb(u.dbId).rarity));
    const list = ['All', ...RARITIES.filter(r => owned.has(r))];
    if (!list.includes(current)) current = 'All';
    box.innerHTML = list.map(r => `<button class="rchip-btn ${r === current ? 'on' : ''}" style="--rc:var(--${r.toLowerCase()}, #e8ecf0)" data-r="${r}">${r === 'All' ? '' : '<i></i>'}${r}</button>`).join('');
    box.querySelectorAll('button').forEach(b => b.onclick = () => onPick(b.dataset.r));
}

function renderTeamScreen() {
    const sb = document.getElementById('unit-search-bar');
    if (sb && !sb.dataset.live) { sb.dataset.live = '1'; sb.addEventListener('input', () => renderTeamScreen()); }
    const slotsContainer = document.getElementById('team-slots-container');
    const inventoryContainer = document.getElementById('inventory-grid-team-view');
    const previewPanel = document.getElementById('team-preview-panel');
    slotsContainer.innerHTML = '';
    inventoryContainer.innerHTML = '';

    const selectedUnitUid = (selectedTeamSlot !== -1) ? player.team[selectedTeamSlot] : null;
    const selectedUnit = selectedUnitUid ? player.inventory.find(u => u.uid === selectedUnitUid) : null;

    const selectedEquipId = (selectedTeamSlot !== -1) ? player.equipmentTeam[selectedTeamSlot] : null;
    const selectedEquip = selectedEquipId ? EQUIPMENT_DB.find(e => e.id === selectedEquipId) : null;
    const selectedPetId = (selectedTeamSlot !== -1) ? player.petTeam[selectedTeamSlot] : null;
    const selectedPet = selectedPetId ? PETS_DB.find(p => p.id === selectedPetId) : null;

    if (teamViewMode === 'units' && selectedUnit) {
        previewPanel.style.display = 'block';
        renderTeamPreviewPanel(selectedUnit, selectedTeamSlot);
    } else if (teamViewMode === 'equipment' && selectedEquip) {
        previewPanel.style.display = 'block';
        renderEquipPreviewPanel(selectedEquip, selectedTeamSlot);
    } else if (teamViewMode === 'pets' && selectedPet) {
        previewPanel.style.display = 'block';
        renderPetPreviewPanel(selectedPet, selectedTeamSlot);
    } else {
        previewPanel.style.display = 'none';
    }

    // Add Toggle Header & Fuse Button
    const header = document.createElement('div');
    header.style.width = '100%';
    header.style.display = 'flex';
    header.style.justifyContent = 'center';
    header.style.gap = '20px';
    header.style.marginBottom = '20px';
    header.className = 'team-head';
    header.removeAttribute('style');
    const teamTab = (mode, label) => `<button class="seg-btn ${teamViewMode === mode ? 'on' : ''}" onclick="teamViewMode='${mode}'; renderTeamScreen();">${label}</button>`;
    // Team summary, from data the game already has: placement cost, farm income, slots filled.
    const teamUnits = player.team.map(uid => uid && player.inventory.find(u => u.uid === uid)).filter(Boolean);
    const teamCost = teamUnits.reduce((s, u) => s + (getUnitDb(u.dbId).cost || 0), 0);
    const teamFarm = teamUnits.reduce((s, u) => s + (getUnitDb(u.dbId).passives || []).filter(p => /^Farm/.test(p.type)).reduce((a, p) => a + (p.value || 0), 0), 0);
    header.innerHTML = `
        <div class="seg">${teamTab('units', 'Units')}${teamTab('equipment', 'Equipment')}${teamTab('skins', 'Skins')}${teamTab('pets', 'Pets')}</div>
        <button class="btn-secondary" onclick="openFusionScreen()">Fuse</button>
        <button class="btn-secondary" onclick="openTeamPresets()">Presets</button>
        <div class="team-summary">
            <div>Team cost<b>$${formatNum(teamCost)}</b></div>
            <div>Farm / wave<b>$${formatNum(teamFarm)}</b></div>
            <div>Slots<b>${teamUnits.length} / 5</b></div>
        </div>
    `;
    slotsContainer.appendChild(header);

    const slotsWrapper = document.createElement('div');
    slotsWrapper.style.display = 'flex';
    slotsWrapper.style.gap = '15px';
    slotsWrapper.style.justifyContent = 'center';
    slotsContainer.appendChild(slotsWrapper);

    // 1. Render Slots
    for (let i = 0; i < 5; i++) {
        const slot = document.createElement('div');
        slot.className = 'unit-slot team-slot' + (selectedTeamSlot === i ? ' selected' : '');

        let content = null;
        let unequipAction = null;
        
        if (teamViewMode === 'units') {
            const unitUid = player.team[i];
            if (unitUid) {
                const unit = player.inventory.find(u => u.uid === unitUid);
                content = createUnitCard(unit, false, false, i);
                unequipAction = () => unequipUnit(i);
            } else {
                slot.innerHTML = `<div class="slot-empty"><i>+</i>Add unit</div>`;
            }
        } else if (teamViewMode === 'equipment') {
            const equipId = player.equipmentTeam[i];
            if (equipId) {
                const equip = EQUIPMENT_DB.find(e => e.id === equipId);
                content = createEquipCard(equip);
                unequipAction = () => unequipEquipment(i);
            } else {
                slot.innerHTML = `<div class="slot-empty"><i>+</i>Equipment</div>`;
            }
        } else if (teamViewMode === 'skins') {
             const skinId = player.skinTeam[i];
            if (skinId) {
                const skin = ITEMS_DB.find(s => s.id === skinId);
                content = createSkinCard(skin);
                unequipAction = () => unequipSkin(i);
            } else {
                 slot.innerHTML = `<div class="slot-empty"><i>+</i>Skin</div>`;
            }
        } else if (teamViewMode === 'pets') {
            const petId = player.petTeam[i];
            if (petId) {
                const pet = PETS_DB.find(p => p.id === petId);
                if (pet) {
                    slot.innerHTML = `
                        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px;">
                            ${petIconHTML(pet, 40)}
                            <div style="font-size:11px;font-weight:800;color:var(--${pet.rarity.toLowerCase()});">${pet.name}</div>
                            <div style="font-size:10px;color:#aaa;">${pet.rarity}</div>
                        </div>`;
                    unequipAction = () => { player.petTeam[i] = null; saveGame(); renderTeamScreen(); };
                }
            } else {
                slot.innerHTML = `<div class="slot-empty"><i>+</i>Pet</div>`;
            }
        }
        
        if (content) {
            slot.innerHTML = ''; // Clear empty text before appending
            slot.appendChild(content);
        }
        // Unequip "X" button, works for equipment/skin (content) AND pets (innerHTML-based slots)
        if (unequipAction) {
            const unequipBtn = document.createElement('button');
            unequipBtn.className = 'slot-x';
            unequipBtn.title = 'Remove from team';
            unequipBtn.innerText = '×';
            unequipBtn.onclick = (e) => { e.stopPropagation(); unequipAction(); };
            slot.appendChild(unequipBtn);
        }
        
        slot.onclick = () => { 
            if(selectedTeamSlot === i) selectedTeamSlot = -1; 
            else selectedTeamSlot = i; 
            renderTeamScreen(); 
        };
        slotsWrapper.appendChild(slot);
    }


    // 2. Render Inventory
    const searchTerm = document.getElementById('unit-search-bar').value.toLowerCase();
    
    const teamFilterControls = document.getElementById('team-filter-controls');
    const chipBox = document.getElementById('team-rarity-chips');
    if (chipBox) chipBox.style.display = teamViewMode === 'units' ? '' : 'none';
    if (teamViewMode === 'units') {
        document.getElementById('unit-search-bar').style.display = 'block';
        if (teamFilterControls) teamFilterControls.style.display = 'flex';
        const sortMethod = document.getElementById('team-sort-select')?.value || 'rarity-desc';
        renderRarityChips('team-rarity-chips', teamRarityFilter, r => { teamRarityFilter = r; renderTeamScreen(); });
        player.inventory
            .filter(u => getUnitDb(u.dbId).name.toLowerCase().includes(searchTerm))
            .filter(u => teamRarityFilter === 'All' || getUnitDb(u.dbId).rarity === teamRarityFilter)
            .sort((a,b) => {
                const dbA = getUnitDb(a.dbId), dbB = getUnitDb(b.dbId);
                switch (sortMethod) {
                    case 'rarity-asc': return RARITIES.indexOf(dbA.rarity) - RARITIES.indexOf(dbB.rarity);
                    case 'level-desc': return b.level - a.level;
                    case 'name-az':    return dbA.name.localeCompare(dbB.name);
                    case 'rarity-desc':
                    default:           return RARITIES.indexOf(dbB.rarity) - RARITIES.indexOf(dbA.rarity);
                }
            })
            .forEach(u => {
                const isEquipped = player.team.includes(u.uid);
                const card = createUnitCard(u, false, true, -1);
                if (isEquipped) card.classList.add('in-team');
                else { card.onclick = () => equipUnit(u.uid); }
                inventoryContainer.appendChild(card);
            });
    } else if (teamViewMode === 'equipment') {
        if (teamFilterControls) teamFilterControls.style.display = 'none';
        player.equipmentInventory.forEach(id => {
            const equip = EQUIPMENT_DB.find(e => e.id === id);
            const isEquipped = player.equipmentTeam.includes(id);
            const card = createEquipCard(equip);
            
            let canEquip = true;
            if (equip.restrictedTo || equip.requiresTag) {
                // Without a unit selected there is nothing to check the requirement against.
                canEquip = selectedUnit ? canEquipOnUnit(equip, selectedUnit).ok : false;
            }

            if (isEquipped || !canEquip) { 
                card.style.opacity = '0.5'; 
                card.style.filter = 'grayscale(80%)'; 
                if (!isEquipped) {
                    card.style.cursor = 'not-allowed';
                }
            } else { 
                card.onclick = () => equipEquipment(id); 
            }
            inventoryContainer.appendChild(card);
        });
    } else if (teamViewMode === 'skins') {
        if (teamFilterControls) teamFilterControls.style.display = 'none';
        if (!selectedUnit) {
            const ownedSkins = ITEMS_DB.filter(item => item.type === 'Skin' && (player.items[item.id] || 0) > 0);
            if (ownedSkins.length === 0) {
                inventoryContainer.innerHTML = `<div style="color:#666; text-align:center; padding: 20px;">No skins owned yet. Select a team slot with a unit to see which skins you can earn for it.</div>`;
            } else {
                ownedSkins.forEach(skin => {
                    const isEquipped = player.skinTeam.some(s => s === skin.id);
                    const card = createSkinCard(skin, isEquipped);
                    inventoryContainer.appendChild(card);
                });
            }
        } else {
            const applicableSkins = ITEMS_DB.filter(item =>
                item.type === 'Skin' &&
                skinTargetsUnit(item, selectedUnit.dbId) &&
                (player.items[item.id] || 0) > 0
            );

            if (applicableSkins.length === 0) {
                 inventoryContainer.innerHTML = `<div style="color:#666; text-align:center; padding: 20px;">No skins available for this unit.</div>`;
            } else {
                applicableSkins.forEach(skin => {
                    const isEquippedOnAnotherSlot = player.skinTeam.some(s => s === skin.id);
                    const card = createSkinCard(skin);
                    if (isEquippedOnAnotherSlot) {
                        card.style.opacity = '0.5';
                        card.style.filter = 'grayscale(80%)';
                    } else {
                        card.onclick = () => equipSkin(skin.id);
                    }
                    inventoryContainer.appendChild(card);
                });
            }
        }
    } else if (teamViewMode === 'pets') {
        if (teamFilterControls) teamFilterControls.style.display = 'none';
        const ownedPets = PETS_DB.filter(p => player.petInventory.includes(p.id));
        if (ownedPets.length === 0) {
            inventoryContainer.innerHTML = `<div style="color:#666; text-align:center; padding: 20px;">No pets yet! Complete events and portals to find them.</div>`;
        } else {
            ownedPets.forEach(pet => {
                const rarityColor = RARITY_COLORS[pet.rarity] || '#555';
                const isEquipped = player.petTeam.includes(pet.id);
                const card = document.createElement('div');
                card.className = 'unit-card';
                card.style.cursor = isEquipped ? 'default' : 'pointer';
                card.style.border = `2px solid ${rarityColor}`;
                if (isEquipped) { card.style.opacity = '0.5'; card.style.filter = 'grayscale(70%)'; }
                card.innerHTML = `
                    <div style="display:flex;justify-content:center;margin-bottom:4px;">${petIconHTML(pet, 44)}</div>
                    <div style="font-size:11px;font-weight:800;text-align:center;color:${rarityColor};">${pet.name}</div>
                    <div style="font-size:10px;text-align:center;color:#aaa;">${pet.rarity}</div>
                `;
                if (!isEquipped) card.onclick = () => equipPet(pet.id);
                inventoryContainer.appendChild(card);
            });
        }
    }
}

// Renders a unit's portrait, its image when it has one, gracefully falling back to the emoji icon.
// `inline: true` renders a small icon suited to sitting next to text on one line.
/* ================= [SPOILERS!], settings UI =================
   The picker lists every series, then its story arcs. Toggling is instant and re-renders whatever
   screen you're on, so you can flip a series on and watch the roster censor itself. */
function openSpoilerPicker() {
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    modalTitle.innerText = "SPOILERS";

    const chosen = player.settings.spoilerTags || [];
    const active = getActiveSpoilerTags();

    const chip = (s) => {
        // An arc can be censored on its own, or dragged along by its parent series.
        const direct = chosen.includes(s.tag);
        const viaParent = !direct && s.arcOf && chosen.includes(s.arcOf);
        const on = direct || viaParent;
        const count = UNITS_DB.filter(u => (u.tags || []).includes(s.tag)).length;
        return `<div class="spoiler-chip ${on ? 'on' : ''} ${viaParent ? 'inherited' : ''}"
                     style="--chip:${s.color};"
                     onclick="${viaParent ? `showNotification('Covered by ${s.arcOf}. Turn that off first.', 'info')` : `toggleSpoilerTag('${s.tag.replace(/'/g, "\\'")}')`}">
            <span class="spoiler-chip-ico">${s.icon}</span>
            <span class="spoiler-chip-name">${s.tag}</span>
            <span class="spoiler-chip-count">${count} unit${count === 1 ? '' : 's'}</span>
            <span class="spoiler-chip-state">${viaParent ? 'via ' + s.arcOf : (on ? 'HIDDEN' : 'shown')}</span>
        </div>`;
    };

    const series = SERIES_TAGS.filter(s => !s.arcOf).map(chip).join('');
    const arcs = SERIES_TAGS.filter(s => s.arcOf).map(chip).join('');
    const hiddenUnits = UNITS_DB.filter(u => (u.tags || []).some(t => active.has(t))).length;

    modalBody.innerHTML = `
        <div style="text-align:left; max-height:62vh; overflow-y:auto; padding-right:6px;">
            <p style="color:var(--text-muted); font-size:13px; margin:0 0 14px;">
                Pick anything you're not caught up on. Hidden units keep working exactly as they do now,
                this only changes what you're shown.
            </p>
            <h4 class="spoiler-group-head">SERIES</h4>
            <div class="spoiler-grid">${series}</div>
            <h4 class="spoiler-group-head">STORY ARCS</h4>
            <p style="color:var(--text-faint); font-size:11px; margin:0 0 8px;">Hiding a series already covers its arcs. Hide an arc on its own if you're partway through.</p>
            <div class="spoiler-grid">${arcs}</div>
            <div class="spoiler-footer">
                <span><b style="color:var(--primary);">${hiddenUnits}</b> unit${hiddenUnits === 1 ? '' : 's'} currently hidden</span>
                <button onclick="clearSpoilerTags()" ${chosen.length ? '' : 'disabled'}>Show Everything</button>
            </div>
        </div>`;

    document.getElementById('modal-overlay').style.display = 'flex';
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) closeBtn.innerText = "DONE";
}

function toggleSpoilerTag(tag) {
    if (!Array.isArray(player.settings.spoilerTags)) player.settings.spoilerTags = [];
    const i = player.settings.spoilerTags.indexOf(tag);
    if (i === -1) {
        player.settings.spoilerTags.push(tag);
        // Anything peeked at earlier goes back under wraps when its series is re-hidden.
        revealedSpoilerUnits = new Set();
    } else {
        player.settings.spoilerTags.splice(i, 1);
    }
    saveGame();
    openSpoilerPicker();
    refreshSpoilerViews();
}

function clearSpoilerTags() {
    player.settings.spoilerTags = [];
    saveGame();
    openSpoilerPicker();
    refreshSpoilerViews();
}

/* Let the player peek at one unit without changing the setting. Session-only. */
function revealSpoilerUnit(dbId) {
    if (dbId == null) return;
    revealedSpoilerUnits.add(dbId);
    const db = getUnitDb(dbId);
    showNotification(`Revealed ${db ? db.name : 'unit'} for this session.`, 'info');
    refreshSpoilerViews();
}

/* Re-render whatever is on screen so a toggle takes effect immediately. */
function refreshSpoilerViews() {
    updateSpoilerSummary();
    try {
        const onScreen = id => { const el = document.getElementById(id); return el && el.classList.contains('active'); };
        if (onScreen('screen-team')) renderTeamScreen();
        if (onScreen('screen-inventory')) renderInventoryScreen();
        if (onScreen('screen-upgrade')) {
            renderUpgradeList();
            // Keep the centre preview in sync too, or it keeps showing the uncensored unit.
            if (typeof selectedUpgradeUnit !== 'undefined' && selectedUpgradeUnit) selectUpgradeUnit(selectedUpgradeUnit);
        }
        // Mid-match: refresh the open unit popup so its passives censor/uncensor live.
        if (typeof gameEngine !== 'undefined' && gameEngine && gameEngine.selectedUnit) {
            gameEngine.showUnitControl(gameEngine.selectedUnit);
            // If the passives modal is what's open, redraw that too rather than leaving a stale sheet.
            const overlay = document.getElementById('modal-overlay');
            const title = document.getElementById('modal-title');
            if (overlay && overlay.style.display === 'flex' && title && /- Passives$/.test(title.innerText)) {
                gameEngine.showPassivesModal(gameEngine.selectedUnit);
            }
        }
    } catch (e) { /* a screen that isn't built yet is not an error */ }
}

/* The one-line "3 series hidden" readout under the Settings button. */
function updateSpoilerSummary() {
    const el = document.getElementById('spoiler-summary');
    if (!el) return;
    const chosen = (player.settings && player.settings.spoilerTags) || [];
    if (!chosen.length) {
        el.innerHTML = `<span style="color:var(--text-faint);">Nothing hidden, everything is visible.</span>`;
        return;
    }
    const pills = chosen.map(t => {
        const s = SERIES_TAGS.find(x => x.tag === t) || { icon: SPOILER_ICON, color: '#888' };
        return `<span style="background:rgba(0,0,0,0.3); border:1px solid ${s.color}; color:${s.color}; padding:2px 8px; border-radius:10px; margin:0 4px 4px 0; display:inline-block; font-size:11px;">${s.icon} ${t}</span>`;
    }).join('');
    const active = getActiveSpoilerTags();
    const n = UNITS_DB.filter(u => (u.tags || []).some(t => active.has(t))).length;
    el.innerHTML = `${pills}<div style="color:var(--text-faint); margin-top:4px;">${n} unit${n === 1 ? '' : 's'} hidden.</div>`;
}

function unitIconHTML(db, size = 40, opts = {}) {
    if (!db) return '';
    const emoji = db.icon || '❔';
    const radius = opts.round ? '50%' : '8px';
    const inlineCss = opts.inline ? 'vertical-align:middle; margin-right:6px; display:inline-block;' : '';
    const extra = opts.style || '';
    // A hidden unit shows a blank plate instead of its portrait, the art is often the biggest tell.
    if (isSpoiled(db)) {
        return `<span class="spoiler-plate" style="width:${size}px; height:${size}px; border-radius:${radius}; font-size:${Math.round(size * 0.5)}px; ${inlineCss} ${extra}">${SPOILER_ICON}</span>`;
    }
    if (db.image) {
        const fallback = `<span style=&quot;font-size:${size}px; line-height:1; ${opts.inline ? 'vertical-align:middle; margin-right:6px;' : ''}&quot;>${emoji}</span>`;
        return `<img src="${db.image}" alt="" style="width:${size}px; height:${size}px; object-fit:cover; border-radius:${radius}; ${inlineCss} ${extra}" onerror="this.onerror=null; this.style.display='none'; this.insertAdjacentHTML('afterend','${fallback}')">`;
    }
    return `<span style="font-size:${size}px; line-height:1; ${inlineCss} ${extra}">${emoji}</span>`;
}

// Renders a pet's custom image (img/pets/<id>.png) with a graceful fallback to its emoji icon.
function petIconHTML(pet, size) {
    if (pet && pet.image) {
        return `<img src="${pet.image}" style="width:${size}px; height:${size}px; object-fit:cover; border-radius:8px;" onerror="this.onerror=null; this.style.display='none'; this.insertAdjacentHTML('afterend','<div style=&quot;font-size:${size}px; line-height:1;&quot;>${pet.icon}</div>')">`;
    }
    return `<div style="font-size:${size}px; line-height:1;">${pet ? pet.icon : '🐾'}</div>`;
}

// Exclusive-pet restrictions: petId -> { test(unitDb) => bool, msg }
const PET_RESTRICTIONS = {
    scratch_off:   { test: db => (db.passives || []).some(p => /Farm|Krusty Krab/.test(p.type)), msg: "Scratch-Off Ticket can only be equipped on a Farm unit." },
    fuzzy_dice:    { test: db => (db.passives || []).some(p => /Farm|Krusty Krab/.test(p.type)), msg: "Fuzzy Dice can only be equipped on a Farm unit." },
    panda_3cores:  { test: db => (db.tags || []).includes('Sorcerer'), msg: "Panda (3 Cores) can only be equipped on a Sorcerer-tag unit." },
    mini_mahoraga: { test: db => db.name.includes('Mahoraga'), msg: "Mini Mahoraga can only be equipped on a Mahoraga unit." },
    zygarde_core:  { test: db => (db.tags || []).includes('Fusion'), msg: "Zygarde Core can only be equipped on a Fusion-tag unit." }
};

function equipPet(petId) {
    if (selectedTeamSlot === -1) return showNotification("Select a slot first.", 'error');
    // Enforce exclusive-pet restrictions against the unit in this team slot
    const restriction = PET_RESTRICTIONS[petId];
    if (restriction) {
        const unitUid = player.team[selectedTeamSlot];
        const unit = unitUid ? player.inventory.find(u => u.uid === unitUid) : null;
        const unitDb = unit ? getUnitDb(unit.dbId) : null;
        if (!unitDb || !restriction.test(unitDb)) return showNotification(restriction.msg, 'error');
    }
    player.petTeam[selectedTeamSlot] = petId;
    selectedTeamSlot = -1;
    unlockAchievement('gen_first_pet');
    saveGame();
    renderTeamScreen();
}

// Jumps to the Upgrade screen with this unit already picked (the Team panel's Upgrade / Roll trait).
function openUpgradeFor(uid) {
    const unit = player.inventory.find(u => u.uid === uid);
    if (!unit) return;
    switchTab('upgrade');
    setTimeout(() => selectUpgradeUnit(unit), 60);
}

/* One of the three slots under a team unit (equipment, pet, trait). Filled, it shows the thing in
   its rarity frame; empty, it's a dashed "+" that opens the right picker. */
function teamSlotTileHTML({ filled, color, art, label, onclick, empty, emptyIcon }) {
    if (!filled) {
        return `<button class="tp-slot empty" onclick="${onclick}"><span class="plus">${emptyIcon || '+'}</span>${empty}</button>`;
    }
    return `<button class="tp-slot" style="--c:${color};" onclick="${onclick}" title="${escapeHtmlAttr(label)}"><span class="art">${art}</span><span class="nm">${label}</span></button>`;
}

function renderTeamPreviewPanel(unit, slotIndex) {
    const panel = document.getElementById('team-preview-panel');
    const db = getUnitDb(unit.dbId);
    const color = RARITY_COLORS[db.rarity];
    const hidden = isSpoiled(db);
    const equip = EQUIPMENT_DB.find(e => e.id === player.equipmentTeam[slotIndex]);
    const pet = PETS_DB.find(p => p.id === player.petTeam[slotIndex]);
    const selfTerms = Object.fromEntries((db.passives || []).map(p => [p.type, p.desc]));
    const traitNames = getTraitNames(unit);

    // Image vs Icon Logic with Skin check
    const skinId = player.skinTeam[slotIndex];
    let finalImageSrc = db.image;
    if (skinId) {
        const skinData = ITEMS_DB.find(i => i.id === skinId);
        if (skinData && skinTargetsUnit(skinData, db.id)) finalImageSrc = skinData.skinImage;
    }
    const portrait = hidden
        ? `<span class="spoiler-plate" style="width:100%; height:100%; font-size:34px;">${SPOILER_ICON}</span>`
        : (finalImageSrc ? `<img src="${finalImageSrc}" alt="">` : `<span style="font-size:44px;">${db.icon}</span>`);

    // Stats at the unit's current power (grade and trait included), before any in-match upgrade.
    const base = Unit.getStatsForLevel(unit, 0);
    const farmType = getFarmPassiveType(db.passives);
    const kv = (label, value, style = '') => `<div class="ui-kv"><span>${label}</span><b style="${style}">${value}</b></div>`;
    const stats = farmType
        ? [kv('$ / wave', `$${formatNum(db.passives.find(p => p.type === farmType).value || 0)}`, 'color:#ffd36b'), kv('Rng', formatNum(base.rng)), kv('Cost', `$${formatNum(db.cost)}`, 'color:#ffd36b')]
        : [kv('Dmg', formatNum(base.dmg)), kv('Rng', formatNum(base.rng)), kv('Cost', `$${formatNum(db.cost)}`, 'color:#ffd36b')];

    // Equipment, pet and trait slots.
    const firstTrait = traitNames.length ? TRAITS[traitNames[0]] : null;
    const slots = [
        teamSlotTileHTML({
            filled: !!equip, color: equip && RARITY_COLORS[equip.rarity],
            art: equip ? (equip.image ? `<img src="${equip.image}" alt="" onerror="this.replaceWith(document.createTextNode('${equip.icon}'))">` : equip.icon) : '',
            label: equip ? equip.name : '', empty: 'Equipment',
            onclick: "teamViewMode='equipment'; renderTeamScreen();"
        }),
        teamSlotTileHTML({
            filled: !!pet, color: pet && (RARITY_COLORS[pet.rarity] || '#fff'),
            art: pet ? petIconHTML(pet, 34) : '', label: pet ? pet.name : '', empty: 'Pet',
            onclick: "teamViewMode='pets'; renderTeamScreen();"
        }),
        teamSlotTileHTML({
            filled: !!firstTrait, color: firstTrait && RARITY_COLORS[firstTrait.rarity],
            art: firstTrait ? `<b style="color:${RARITY_COLORS[firstTrait.rarity]};">${traitNames[0].charAt(0)}</b>` : '',
            label: traitNames.length > 1 ? `${traitNames[0]} +${traitNames.length - 1}` : (traitNames[0] || ''),
            empty: 'Roll trait', emptyIcon: '⟳',
            onclick: escapeHtmlAttr(`openUpgradeFor(${JSON.stringify(unit.uid)})`)
        })
    ].join('');

    // The details of whatever is in those slots, only when something is.
    let gear = '';
    if (equip) gear += `<div class="ui-pcard" style="--c:${RARITY_COLORS[equip.rarity]};"><div class="t">${equip.icon} ${equip.name}</div><p>${linkGlossaryTerms(equip.desc, selfTerms)}</p></div>`;
    if (pet) gear += `<div class="ui-pcard" style="--c:${RARITY_COLORS[pet.rarity] || '#fff'};"><div class="t">${pet.icon} ${pet.name}</div><p>${linkGlossaryTerms(pet.desc, selfTerms)}</p>
        ${(pet.passives || []).map(pp => `<p><b style="color:color-mix(in srgb, ${RARITY_COLORS[pet.rarity] || '#fff'} 80%, #fff);">${pp.name}</b>: ${linkGlossaryTerms(pp.desc, selfTerms)}</p>`).join('')}</div>`;
    // Every trait the unit carries, listed separately, duplicates included, since a fusion of two
    // same-trait units genuinely holds that trait twice and both copies apply.
    traitNames.forEach((tName, i) => {
        const tData = TRAITS[tName];
        if (!tData) return;
        const dupIdx = traitNames.slice(0, i).filter(x => x === tName).length;
        gear += `<div class="ui-pcard" style="--c:${RARITY_COLORS[tData.rarity]};"><div class="t">${tName}${dupIdx > 0 ? ` <span class="ui-ptype pas">×${dupIdx + 1}</span>` : ''} <span class="ui-ptype pas">Trait</span></div><p>${linkGlossaryTerms(tData.desc, selfTerms)}</p></div>`;
    });

    let passivesHtml = '<div class="ui-empty">No passives.</div>';
    if (hidden) passivesHtml = spoilerBlockHTML(db, 'passives');
    else if ((db.passives || []).length) {
        passivesHtml = db.passives.map(p => {
            const kind = passiveKindLabel(p);
            return `<div class="ui-pcard" style="--c:${p.requiresPath ? '#8e8e8e' : 'var(--accent)'};"><div class="t">${p.type} <span class="ui-ptype${kind ? '' : ' pas'}">${kind || 'Passive'}</span>${pathRequirementTag(db, p)}</div><p>${linkGlossaryTerms(p.desc, selfTerms)}</p></div>`;
        }).join('');
    }

    let special = '';
    if (hidden) {
        // The boost and gimmick names give away just as much as the passives do.
        if (db.ascenderBoost || db.gimmick) special = spoilerBlockHTML(db, 'Ascender Boost & Gimmick');
    } else {
        if (db.ascenderBoost) special += `<div class="ui-pcard" style="--c:var(--ascender);"><div class="t">Ascender Boost: ${db.ascenderBoost.name}</div><p>${linkGlossaryTerms(db.ascenderBoost.desc, selfTerms)}</p><small>Only active if this unit is in the first team slot.</small></div>`;
        if (db.gimmick) special += `<div class="ui-pcard gimmick-entry" style="--c:${db.gimmick.color || 'var(--ascender)'};"><div class="t">${db.gimmick.icon || '✦'} Gimmick: ${db.gimmick.name}</div><p>${linkGlossaryTerms(db.gimmick.desc, selfTerms)}</p><small>This Ascender's unique mechanic, always active.</small></div>`;
    }

    const inflicts = (!hidden && !db.noAttack && (db.statuses || []).length)
        ? `<div class="tp-row"><span class="tp-lbl">Inflicts</span><div style="display:flex; gap:5px; flex-wrap:wrap;">${db.statuses.map(inflictedStatusChip).join('')}</div></div>` : '';

    const upgrades = db.upgrades || UPGRADE_PATH_DEFAULT;
    const maxLvl = upgrades.length;
    const preview = isMultiPath(db) ? `
        <p class="ix-note">This unit upgrades along <b style="color:var(--primary);">${db.upgradePaths.length} paths</b> in battle.
            ${(getPathRule(db)[1] || 0) > 0 ? `Master one fully, then take up to ${getPathRule(db)[1]} in another.` : `Pick one path and ride it to the end. No crossing over.`}</p>
        <div class="ix-list">${db.upgradePaths.map(p => `<div class="ui-pcard" style="--c:${p.color || '#f1c40f'};"><div class="t">${p.icon || '⭐'} ${p.name}</div><p>${p.desc || ''}</p></div>`).join('')}</div>`
        : `<div class="tp-slider"><span>Lv 1</span><input type="range" id="upgrade-preview-slider" min="0" max="${maxLvl}" value="0"><span>Lv ${maxLvl + 1}</span></div>`;

    panel.innerHTML = `
        <div class="tp-head">
            <div class="ui-frame" style="--c:${hidden ? 'var(--border-strong)' : color};"><div>${portrait}</div></div>
            <div class="ix-title">
                <span><span class="ui-rtag" style="--c:${color};">${db.rarity}</span></span>
                <h2 style="font-size:20px; ${sNameStyle(db)}">${sName(db)}</h2>
                <div class="sub">Lv ${unit.level} · Grade ${unit.grade}</div>
            </div>
        </div>
        ${sTags(db).length ? `<div class="ix-tags">${sTags(db).map(t => `<span class="ui-chip" style="padding:2px 8px; font-size:10.5px;">${t}</span>`).join('')}</div>` : ''}
        <div class="tp-stats">${stats.join('')}</div>
        <div class="tp-slots">${slots}</div>
        ${gear ? `<div class="ix-list">${gear}</div>` : ''}
        <div class="ui-sect">Passives${!hidden && db.passives ? ` · ${db.passives.length}` : ''}</div>
        <div class="ix-list">${passivesHtml}</div>
        ${special ? `<div class="ix-list">${special}</div>` : ''}
        ${inflicts}
        <div class="ui-sect">Upgrade preview</div>
        ${preview}
        <div id="preview-stats-display" class="tp-preview"></div>
        <div id="preview-upgrade-desc" class="ix-note"></div>
        <div class="tp-actions">
            <button class="ui-btn sec" onclick="unequipUnit(${slotIndex})">Remove</button>
            <button class="ui-btn pri" onclick="${escapeHtmlAttr(`openUpgradeFor(${JSON.stringify(unit.uid)})`)}">Upgrade</button>
        </div>
    `;

    // A different unit starts at the top; re-rendering the same one (after equipping) keeps your place.
    if (panel._uid !== unit.uid) { panel.scrollTop = 0; panel._uid = unit.uid; }
    const slider = document.getElementById('upgrade-preview-slider');
    if (slider) slider.oninput = () => updateTeamPreviewStats(unit, parseInt(slider.value));
    updateTeamPreviewStats(unit, 0);
}

function renderEquipPreviewPanel(equip, slotIndex) {
    const panel = document.getElementById('team-preview-panel');
    const color = RARITY_COLORS[equip.rarity] || '#fff';
    panel.innerHTML = `
        <div class="tp-head">
            <div class="ui-frame" style="--c:${color};"><div>${equip.image ? `<img src="${equip.image}" alt="" style="object-fit:contain; padding:6px;" onerror="this.replaceWith(document.createTextNode('${equip.icon}'))">` : `<span style="font-size:44px;">${equip.icon}</span>`}</div></div>
            <div class="ix-title">
                <span><span class="ui-rtag" style="--c:${color};">${equip.rarity}${equip.type ? ' · ' + equip.type : ''}</span></span>
                <h2 style="font-size:20px; color:color-mix(in srgb, ${color} 80%, #fff);">${equip.name}</h2>
            </div>
        </div>
        <div class="ui-sect">Effect</div>
        <p class="ix-prose">${equip.desc}</p>
        ${equipRequirementHTML(equip)}
        ${teamBondedToHTML(slotIndex, 'Equipped on')}
        ${equip.tags && equip.tags.length ? `<div class="ix-tags">${equip.tags.map(t => `<span class="ui-chip">${t}</span>`).join('')}</div>` : ''}
    `;
}

function renderPetPreviewPanel(pet, slotIndex) {
    const panel = document.getElementById('team-preview-panel');
    const color = RARITY_COLORS[pet.rarity] || '#fff';
    const n = (pet.passives || []).length;
    panel.innerHTML = `
        <div class="tp-head">
            <div class="ui-frame" style="--c:${color};"><div>${petIconHTML(pet, 76)}</div></div>
            <div class="ix-title">
                <span><span class="ui-rtag" style="--c:${color};">${pet.rarity} pet</span></span>
                <h2 style="font-size:20px; color:color-mix(in srgb, ${color} 80%, #fff);">${pet.name}</h2>
            </div>
        </div>
        ${pet.desc ? `<p class="ix-prose" style="font-style:italic;">${pet.desc}</p>` : ''}
        <div class="ui-sect">Passives · ${n}</div>
        <div class="ix-list">${n ? ixPassiveCards(pet.passives, 'name', color) : '<div class="ui-empty">None.</div>'}</div>
        ${teamBondedToHTML(slotIndex, 'Bonded to')}
    `;
}

// "Equipped on" / "Bonded to": the unit in the same team slot.
function teamBondedToHTML(slotIndex, label) {
    const unitUid = player.team[slotIndex];
    const unit = unitUid ? player.inventory.find(u => u.uid === unitUid) : null;
    const unitDb = unit ? getUnitDb(unit.dbId) : null;
    return `<div class="ui-kv"><span>${label}</span>${unitDb
        ? `<b style="display:flex; align-items:center; gap:8px; font-size:13.5px; color:color-mix(in srgb, ${RARITY_COLORS[unitDb.rarity] || '#fff'} 80%, #fff);">${unitIconHTML(unitDb, 24, { round: true })}${sName(unitDb)}</b><small>Slot ${slotIndex + 1}</small>`
        : `<small class="ui-empty">No unit in this slot</small>`}</div>`;
}

function updateTeamPreviewStats(unit, level) {
    const statsDisplay = document.getElementById('preview-stats-display');
    const descDisplay = document.getElementById('preview-upgrade-desc');
    if (!statsDisplay || !descDisplay) return;

    const stats = Unit.getStatsForLevel(unit, level); // level is 0-4
    const base = Unit.getStatsForLevel(unit, 0);
    const db = getUnitDb(unit.dbId);
    const upgrades = db.upgrades || UPGRADE_PATH_DEFAULT;

    // "8 → 14": the value at Lv 1, then what the slider shows, in green when it went up.
    const row = (label, from, to, fmt, lowerIsBetter) => {
        const changed = Math.abs(to - from) > 1e-9;
        const better = lowerIsBetter ? to < from : to > from;
        return `<div class="tp-prow"><span>${label}</span><b>${fmt(from)}${changed ? ` <i>→</i> <em style="color:${better ? '#34d17a' : '#ff8080'};">${fmt(to)}</em>` : ''}</b></div>`;
    };
    // Farm units don't attack, so DMG/SPA are meaningless placeholder values, show money per wave instead.
    const farmType = getFarmPassiveType(db.passives);
    if (farmType) {
        const farmPassive = db.passives.find(p => p.type === farmType);
        let mult = 1;
        for (let i = 0; i < level; i++) { if (upgrades[i] && upgrades[i].effects.passive_val) mult = upgrades[i].effects.passive_val; }
        const farmValue = Math.floor((farmPassive.value || 0) * mult);
        statsDisplay.innerHTML = row('$ / wave', farmPassive.value || 0, farmValue, v => `$${formatNum(v)}`)
            + (stats.rng > 0 ? row('Rng', base.rng, stats.rng, formatNum) : '');
    } else {
        statsDisplay.innerHTML = row('Dmg', base.dmg, stats.dmg, formatNum)
            + row('SPA', base.spa, stats.spa, v => v.toFixed(2) + 's', true)
            + row('Rng', base.rng, stats.rng, formatNum)
            // Only show CRIT once it's actually been boosted off the 0%/150% defaults.
            + (stats.critChance > 0 ? `<div class="tp-prow"><span>Crit</span><b>${(stats.critChance * 100).toFixed(0)}% · ×${stats.critDamage.toFixed(2)}</b></div>` : '');
    }

    if (level === 0) {
        descDisplay.innerHTML = `<b>Base stats.</b> Placement costs $${(db.cost || 0).toLocaleString()}.`;
    } else if (upgrades[level - 1]) {
        const upgradeData = upgrades[level - 1];
        descDisplay.innerHTML = `<b>Upgrade ${level}:</b> ${upgradeData.desc} Costs $${(upgradeData.cost || 0).toLocaleString()}.`;
    } else {
        descDisplay.innerHTML = `<b>Max level.</b> No further upgrades.`;
    }
}

function createEquipCard(equip) {
    const div = document.createElement('div');
    div.className = `unit-card card-${equip.rarity.toLowerCase()}`;
    div.style.width = '100%';
    div.style.height = '100%';

    let displayContent = `<div class="unit-img">${equip.icon}</div>`;
    if (equip.image) {
        // Changed object-fit to cover and border-radius to 50% to make it circular
        displayContent = `<img src="${equip.image}" class="unit-img" style="object-fit:cover; border-radius:50%;">`;
    }

    div.innerHTML = `
        ${displayContent}
        <div class="unit-name" style="font-size:11px;">${equip.name}</div>
        <div style="font-size:8px; color:#aaa; padding:2px;">${equip.desc}</div>
    `;
    return div;
}

/* Gear can be gated two ways: `restrictedTo` names one specific unit, `requiresTag` names a TAG
   (or a list of tags, ALL of which must be present). The tag form lets a piece of gear open up to
   anything wearing the right tag now or later, rather than to one hard-coded unit. */
function equipRequiredTags(equip) {
    if (!equip || !equip.requiresTag) return [];
    return Array.isArray(equip.requiresTag) ? equip.requiresTag : [equip.requiresTag];
}

// Can this equipment go on this inventory unit? Returns { ok, reason }.
function canEquipOnUnit(equip, invUnit) {
    if (!equip) return { ok: false, reason: "Unknown equipment." };
    if (!invUnit) return { ok: false, reason: "Select a unit first." };
    const db = getUnitDb(invUnit.dbId);
    if (equip.restrictedTo && db.name !== equip.restrictedTo) {
        return { ok: false, reason: `This equipment can only be used by ${equip.restrictedTo}.` };
    }
    const needed = equipRequiredTags(equip);
    const missing = needed.filter(t => !(db.tags || []).includes(t));
    if (missing.length) {
        return { ok: false, reason: `Requires the ${needed.map(t => `'${t}'`).join(' + ')} tag${needed.length > 1 ? 's' : ''}.` };
    }
    return { ok: true };
}

function equipEquipment(id) {
    if (selectedTeamSlot === -1) return showNotification("Select a slot first.", 'error');

    const equip = EQUIPMENT_DB.find(e => e.id === id);
    if (equip.restrictedTo || equip.requiresTag) {
        const unitInSlot = player.inventory.find(u => u.uid === player.team[selectedTeamSlot]);
        const check = canEquipOnUnit(equip, unitInSlot);
        if (!check.ok) return showNotification(check.reason, 'error');
    }

    player.equipmentTeam[selectedTeamSlot] = id;
    selectedTeamSlot = -1;
    unlockAchievement('gen_first_equip');
    saveGame();
    renderTeamScreen();
}

function unequipEquipment(slotIndex) {
    player.equipmentTeam[slotIndex] = null;
    saveGame();
    renderTeamScreen();
}

function equipUnit(unitUid) {
    if (selectedTeamSlot === -1) {
        showNotification("Select a team slot first.", 'error');
        return;
    }

    if (player.team.includes(unitUid)) {
        showNotification("This unit is already on your team.", 'error');
        return;
    }

    const unitToEquip = player.inventory.find(u => u.uid === unitUid);
    if (!unitToEquip) return;

    const isDuplicate = player.team.some(team_uid => {
        if (!team_uid) return false;
        const teamUnit = player.inventory.find(u => u.uid === team_uid);
        return teamUnit && teamUnit.dbId === unitToEquip.dbId;
    });

    if (isDuplicate) {
        showNotification("You cannot have two of the same character on your team.", 'error');
        return;
    }

    player.team[selectedTeamSlot] = unitUid;
    selectedTeamSlot = -1;
    saveGame();
    renderTeamScreen();
}

function unequipUnit(slotIndex) {
    if (player.team[slotIndex]) {
        player.team[slotIndex] = null;
        player.equipmentTeam[slotIndex] = null; // Also unequip associated equipment
        player.skinTeam[slotIndex] = null; // Also unequip associated skin
        player.petTeam[slotIndex] = null; // Also unequip associated pet
    }
    saveGame();
    renderTeamScreen();
}

// Add this near the end of the script
document.getElementById('unit-search-bar').addEventListener('input', renderTeamScreen);

/* ================= UPGRADE & TRAITS ================= */
let selectedUpgradeUnit = null;

function renderUpgradeList() {
    const list = document.getElementById('upgrade-inventory-list');
    const sortMethod = document.getElementById('upgrade-sort-select')?.value || 'rarity-desc';
    const search = (document.getElementById('upgrade-search')?.value || '').toLowerCase().trim();
    list.innerHTML = '';

    // Create a copy to sort (filtered by the search box)
    let sortedInventory = [...player.inventory];
    if (search) sortedInventory = sortedInventory.filter(u => getUnitDb(u.dbId).name.toLowerCase().includes(search));

    sortedInventory.sort((a, b) => {
        const isAEquipped = player.team.includes(a.uid);
        const isBEquipped = player.team.includes(b.uid);

        // 1. Priority: Equipped units always come first
        if (isAEquipped && !isBEquipped) return -1;
        if (!isAEquipped && isBEquipped) return 1;

        // 2. Secondary: Apply chosen sort method
        const dbA = getUnitDb(a.dbId);
        const dbB = getUnitDb(b.dbId);

        switch (sortMethod) {
            case 'rarity-desc':
                return RARITIES.indexOf(dbB.rarity) - RARITIES.indexOf(dbA.rarity);
            case 'rarity-asc':
                return RARITIES.indexOf(dbA.rarity) - RARITIES.indexOf(dbB.rarity);
            case 'level-desc':
                return b.level - a.level;
            case 'name-az':
                return dbA.name.localeCompare(dbB.name);
            default:
                return 0;
        }
    });

    // Compact rows: portrait in its rarity colour, name, trait, level; a green dot marks team units.
    sortedInventory.forEach(u => {
        const db = getUnitDb(u.dbId);
        const row = document.createElement('div');
        row.className = 'upg-row' + (selectedUpgradeUnit && u.uid === selectedUpgradeUnit.uid ? ' selected' : '');
        row.id = `card-${u.uid}`;
        row.style.setProperty('--rc', RARITY_COLORS[db.rarity] || '#888');
        const hidden = isSpoiled(db);
        const pic = hidden ? `<span class="upg-row-pic spoiler-plate">${SPOILER_ICON}</span>`
            : (db.image ? `<img class="upg-row-pic" src="${db.image}" alt="" onerror="this.outerHTML='<span class=&quot;upg-row-pic&quot;>${db.icon}</span>'">` : `<span class="upg-row-pic">${db.icon}</span>`);
        const tn = getTraitNames(u);
        row.innerHTML = `${pic}${player.team.includes(u.uid) ? '<i class="upg-row-team" title="In your team"></i>' : ''}
            <div class="upg-row-txt"><b>${sName(db)}</b><span>${tn.length ? tn[0] + (tn.length > 1 ? ' +' + (tn.length - 1) : '') : 'No trait'}</span></div>
            <span class="upg-row-lv">LV ${u.level}</span>${u.locked ? '<span class="upg-row-lock" title="Locked">' + icon('lock', 'ico-sm') + '</span>' : ''}`;
        row.onclick = () => selectUpgradeUnit(u);
        row.ondblclick = (e) => { e.preventDefault(); toggleUnitLock(u); };
        list.appendChild(row);
    });
}

let isAutoRerolling = false;

// Empty state for the upgrade menu (center slot + right options), shown when no unit is picked.
function renderUpgradeEmpty() {
    const preview = document.getElementById('upgrade-preview');
    const options = document.getElementById('upgrade-options');
    if (preview) preview.innerHTML = `
        <div class="upg-slot-empty">
            <div class="upg-slot-ring"><div class="upg-slot-box"><span>SELECT<br>A UNIT</span></div></div>
            <p style="color:var(--text-muted); font-size:13px; margin:16px 0 2px;">Pick a unit from your collection</p>
            <p style="color:var(--text-faint); font-size:12px; margin:0;">Preview its stats & passives, then choose an option.</p>
        </div>`;
    if (options) options.innerHTML = `<div class="upg-opt-placeholder">Select a unit to see its options.</div>`;
}

function selectUpgradeUnit(unit) {
    document.querySelectorAll('.unit-card, .upg-row').forEach(c => c.classList.remove('selected'));
    const selectedCard = document.getElementById(`card-${unit.uid}`);
    if (selectedCard) selectedCard.classList.add('selected');

    selectedUpgradeUnit = unit;
    const db = getUnitDb(unit.dbId);
    const stats = Unit.calculateStats(unit);
    const rColor = RARITY_COLORS[db.rarity];
    const selfTerms = Object.fromEntries((db.passives || []).map(p => [p.type, p.desc]));

    // ---- CENTER: team-menu-style preview (portrait, badges, stats, passives) ----
    const passivesHtml = isSpoiled(db)
        ? spoilerBlockHTML(db, 'passives')
        : ((db.passives && db.passives.length)
            ? db.passives.map(p => `
                <div class="upg-passive">
                    <div class="upg-passive-name">${p.type}${pathRequirementTag(db, p)}</div>
                    <div class="upg-passive-desc">${linkGlossaryTerms(p.desc, selfTerms)}</div>
                </div>`).join('')
            : `<div style="color:var(--text-faint); font-style:italic; font-size:12px;">No passives.</div>`);

    const preview = document.getElementById('upgrade-preview');
    preview.innerHTML = `
        <div class="upg-preview">
            <div class="upg-preview-top" style="border-color:${rColor};">
                <div class="upg-portrait upg-portrait-lg" style="border-color:${rColor}; box-shadow:0 0 22px -4px ${rColor};">
                    ${isSpoiled(db) ? `<span class="spoiler-plate" style="width:100%; height:100%; border-radius:50%; font-size:34px;">${SPOILER_ICON}</span>`
                                    : (db.image ? `<img src="${db.image}" alt="">` : `<span>${db.icon}</span>`)}
                </div>
                <div class="upg-name" style="${sNameStyle(db)}; font-size:20px;">${sName(db)}</div>
                <div class="upg-badges" style="justify-content:center;">
                    <span class="upg-badge" style="color:${rColor}; border-color:${rColor};">${db.rarity}</span>
                    <span class="upg-badge" style="color:var(--accent);">Grade ${unit.grade}</span>
                    <span class="upg-badge">Lv ${unit.level}</span>
                </div>
                <div class="upg-stars-row">${renderStars(unit.stars, 16)}${(unit.stars || 0) >= 5 ? ' ' + renderRedStars(unit.redStars, 13) : ''}</div>
            </div>
            <div class="upg-stats upg-stats-bars" style="margin:12px 0;">${(() => {
                // Bars are relative to the rarity's usual band, so they show where THIS unit is strong.
                const capDmg = { Rare: 40, Epic: 80, Legendary: 150, Mythic: 320, Celestial: 900, Ascender: 1500, Secret: 1500 }[db.rarity] || 300;
                const pct = v => Math.max(4, Math.min(100, Math.round(v * 100)));
                const row = (lbl, val, frac, col) => `<div class="upg-stat"><span class="upg-stat-lbl">${lbl}</span><span class="upg-bar"><i style="width:${pct(frac)}%;background:${col}"></i></span><span class="upg-stat-val">${val}</span></div>`;
                return row('Damage', formatNum(stats.dmg), stats.dmg / capDmg, '#ef6b4b')
                     + row('Range', formatNum(stats.rng), stats.rng / 320, '#3b9bff')
                     + row('Attack speed', stats.spa >= 900 ? 'n/a' : stats.spa.toFixed(2) + 's', stats.spa >= 900 ? 0 : (4 - stats.spa) / 3.5, '#34d17a')
                     + row('Cost', '$' + formatNum(db.cost || 0), (db.cost || 0) / 1500, '#ffd36b');
            })()}</div>
            <div class="upg-preview-passives">
                <div class="section-head" style="margin-bottom:8px;"><span class="sec-icon">✨</span>Passives</div>
                ${passivesHtml}
            </div>
        </div>`;

    // ---- RIGHT: options list ----
    const traitColor = unit.trait ? RARITY_COLORS[TRAITS[unit.trait].rarity] : 'var(--text-muted)';
    let evolutionInfo = '';
    if (db.evolvesTo) {
        let btn = '';
        if (Array.isArray(db.evolvesTo)) {
            btn = `<button onclick="evolveUnit()" class="upg-action-btn" style="background:var(--epic);">✨ Evolve (Multiple Paths)</button>`;
        } else if (db.evolutionCost) {
            const costStr = Object.entries(db.evolutionCost).map(([key, amount]) => {
                // Spirit Shards read "5 Mythic"; an item reads by its name, not its id.
                if (player.shards[key] !== undefined) return `${amount} ${key}`;
                const it = ITEMS_DB.find(i => i.id === key);
                return `${amount} ${it ? it.name : key}`;
            }).join(', ');
            btn = `<button onclick="evolveUnit()" class="upg-action-btn" style="background:var(--epic);">✨ Evolve → ${db.evolvesTo}</button>
                   <div style="font-size:11px; color:var(--text-muted); margin-top:8px;">Cost: ${costStr}</div>`;
        }
        if (btn) evolutionInfo = `<div class="section-card sec-green"><div class="section-head"><span class="sec-icon">⬆️</span>Evolution</div>${btn}</div>`;
    }

    const options = document.getElementById('upgrade-options');
    options.innerHTML = `
        ${evolutionInfo}
        <div class="section-card sec-purple">
            <div class="section-head"><span class="sec-icon">🧬</span>Trait</div>
            <div>
                <span id="details-trait-name" style="color:${traitColor}; font-weight:800; font-size:15px;">${unit.trait || 'None'}</span>
                <small id="details-trait-desc" style="display:block; color:var(--text-muted); font-size:11px; margin-top:3px;">${unit.trait ? TRAITS[unit.trait].desc : 'No trait yet, reroll to roll one.'}</small>
                ${(() => {
                    // Extra traits beyond the primary (double traits / fusion inheritance), listed
                    // separately, duplicates included, since every copy stacks additively.
                    const all = getTraitNames(unit);
                    const extra = all.slice(1);
                    if (!extra.length) return '';
                    return `<div style="margin-top:8px; border-top:1px solid var(--border); padding-top:6px;">
                        <div style="font-size:10px; color:var(--text-faint); margin-bottom:4px;">ALSO CARRIES</div>
                        ${extra.map(t => TRAITS[t] ? `<div style="font-size:11px;"><span style="color:${RARITY_COLORS[TRAITS[t].rarity]}; font-weight:800;">${t}</span> <span style="color:var(--text-muted);">— ${TRAITS[t].desc}</span></div>` : '').join('')}
                    </div>`;
                })()}
            </div>
            <button id="reroll-btn" onclick="rerollTrait()" class="upg-action-btn" style="margin-top:12px; background:var(--primary);">Reroll trait <span class="rw-chip" style="margin-left:6px;">${icon('reroll')}1 · ${formatNum(player.rerollShards || 0)} owned</span></button>
            <div style="display:flex; gap:8px; margin-top:8px;">
                <button id="auto-reroll-btn" onclick="toggleAutoReroll()" class="upg-action-btn" style="flex:2; background:${isAutoRerolling ? 'var(--mythic)' : 'var(--bg-elevated)'}; border:1px solid var(--border-strong);">${isAutoRerolling ? '⏹ STOP AUTO' : autoRerollLabel()}</button>
                <button onclick="openRerollFilter()" class="upg-action-btn" style="flex:1; background:var(--bg-elevated); border:1px solid var(--border-strong);" title="Traits that stop Auto reroll">Stop list (${(player.settings.autoRerollStopList || []).length})</button>
            </div>
        </div>

        <div class="section-card sec-gold">
            <div class="section-head"><span class="sec-icon">⭐</span>Ascension</div>
            <div class="asc-stars" style="margin-bottom:6px;">${renderStars(unit.stars, 20)}${(unit.stars || 0) >= 5 ? `<div style="margin-top:4px;">${renderRedStars(unit.redStars, 16)}</div>` : ''}</div>
            <div style="font-size:11px; color:var(--text-muted); margin-bottom:10px;">${
                (unit.redStars || 0) >= 10 ? 'ASCENSION+! +35% to all stats.'
                : (unit.stars || 0) >= 5 ? `Ascension+ · ${unit.redStars || 0}/10 red stars · all 10 = +35% all stats`
                : `${unit.stars || 0}/5 Stars · each star: +5% Dmg & Range, -5% SPA`
            }</div>
            ${
                (unit.stars || 0) < 5 ? `<button onclick="promptAscension('${unit.uid}')" class="upg-action-btn" style="background:linear-gradient(135deg,#f6cb45,#f39c12); color:#3d2700;">⭐ Ascend (use duplicates)</button>`
                : (unit.redStars || 0) < 10 ? `<button onclick="promptAscension('${unit.uid}')" class="upg-action-btn" style="background:linear-gradient(135deg,#e74c3c,#8e1a10); color:#fff;">🔴 Ascension+ (use duplicates)</button>`
                : '<div style="text-align:center; color:#e74c3c; font-weight:800;">🔴 ASCENSION+ MAXED 🔴</div>'
            }
        </div>`;
}

function openRerollFilter() {
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeModalBtn = document.querySelector('#modal-overlay .close-modal');

    modalTitle.innerText = "AUTO REROLL FILTERS";
    closeModalBtn.innerText = "SAVE & CLOSE";

    /* Legendary and up, from BOTH pools. This used to read "Mythic or Celestial, plus Fortunate",
       which predates Hyper Traits: it silently left out the entire ASCENDER tier (Unique, Monarch,
       Glitched, Ruler), so the four rarest traits in the game were the only ones you could not stop
       on. The two pools are listed separately because a unit only ever rolls from one of them. */
    const TIERS = ["Ascender", "Celestial", "Mythic", "Legendary"];
    const eligible = Object.keys(TRAITS).filter(t => TIERS.includes(TRAITS[t].rarity));
    const rank = t => TIERS.indexOf(TRAITS[t].rarity);

    const card = trait => {
        const isEnabled = player.settings.autoRerollStopList.includes(trait);
        const color = TRAITS[trait].hyper ? '#f39c12' : RARITY_COLORS[TRAITS[trait].rarity];
        return `
            <div onclick="toggleStopTrait('${trait}')" id="filter-${trait}"
                 style="background:${isEnabled ? '#252525' : '#111'}; border: 1px solid ${isEnabled ? color : '#333'};
                 padding:10px; border-radius:5px; cursor:pointer; transition: 0.2s; position:relative;">
                <div style="color:${color}; font-weight:bold; font-size:14px; padding-right:22px;">${trait}</div>
                <div style="font-size:10px; color:#777;">${TRAITS[trait].rarity}${TRAITS[trait].hyper ? ' · Hyper' : ''}</div>
                <div style="position:absolute; top:10px; right:10px;">${isEnabled ? '✅' : '❌'}</div>
            </div>`;
    };
    const grid = list => `<div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px; text-align:left; margin-bottom:16px;">${list.map(card).join('')}</div>`;

    const normal = eligible.filter(t => !TRAITS[t].hyper).sort((a, b) => rank(a) - rank(b));
    const hyper  = eligible.filter(t =>  TRAITS[t].hyper).sort((a, b) => rank(a) - rank(b));

    // Which pool is the unit on this screen actually rolling from? Saves a lot of confusion about
    // why a chosen trait never comes up.
    const pu = selectedUpgradeUnit && (player.inventory.find(u => u.uid === selectedUpgradeUnit.uid) || selectedUpgradeUnit);
    const onHyper = hasHyperTraits(pu);
    const poolNote = !pu ? '' : `<div style="font-size:12px; color:${onHyper ? '#f39c12' : '#5dade2'}; background:rgba(255,255,255,0.05); border-radius:6px; padding:8px; margin-bottom:12px;">
        ${onHyper
            ? '🔶 This unit is FULLY ASCENDED, so it rolls from the <b>HYPER</b> pool only. Normal traits below can never come up for it.'
            : 'This unit rolls from the <b>NORMAL</b> pool. Hyper traits below can only be rolled by a fully ascended unit (5 gold stars and all 10 red stars).'}
    </div>`;

    modalBody.innerHTML = `
        <p style="font-size:13px; color:#aaa; margin-bottom:10px;">Auto-Reroll will stop if any enabled trait is rolled. Legendary and above, from both pools.</p>
        ${poolNote}
        <div style="max-height:55vh; overflow-y:auto;">
            <h3 style="border-left:3px solid var(--primary); padding-left:8px; margin:0 0 10px; font-size:14px; text-align:left;">NORMAL TRAITS</h3>
            ${grid(normal)}
            <h3 style="border-left:3px solid #f39c12; padding-left:8px; margin:0 0 10px; font-size:14px; text-align:left; color:#f39c12;">🔶 HYPER TRAITS</h3>
            ${grid(hyper)}
        </div>
    `;

    document.getElementById('modal-overlay').style.display = 'flex';
}

function toggleStopTrait(trait) {
    const list = player.settings.autoRerollStopList;
    const index = list.indexOf(trait);
    
    if (index > -1) {
        list.splice(index, 1);
    } else {
        list.push(trait);
    }
    
    // Refresh modal UI without closing
    const el = document.getElementById(`filter-${trait}`);
    if (!el) { saveGame(); return; }
    const isEnabled = list.includes(trait);
    const color = TRAITS[trait].hyper ? '#f39c12' : RARITY_COLORS[TRAITS[trait].rarity];
    
    el.style.background = isEnabled ? '#252525' : '#111';
    el.style.borderColor = isEnabled ? color : '#333';
    el.querySelector('div:last-child').innerText = isEnabled ? '✅' : '❌';
    // Hyper traits keep their amber border rather than borrowing the rarity colour.
    
    saveGame();
}

function playAbilityCutscene(abilityName, rarity, unit = null) {
    const overlay = document.getElementById('ability-cutscene');
    const imgEl = document.getElementById('ability-cutscene-image');

    if (!overlay || !imgEl) return;

    // A hidden unit's ability splash is pure spoiler, skip the cutscene, keep the ability itself.
    if (unit && typeof isSpoiled === 'function' && isSpoiled(unit.db)) return;

    let finalImageSrc = null;

    // NEW: Check for skin-specific ability image
    if (unit && unit.skinImage) { // If the unit has a skin applied
        const skinId = player.skinTeam[unit.slotIndex];
        if (skinId) {
            const skinData = ITEMS_DB.find(i => i.id === skinId);
            if (skinData && skinData.abilityImages && skinData.abilityImages[abilityName]) {
                finalImageSrc = skinData.abilityImages[abilityName];
            }
        }
    }

    // Fallback to default
    if (!finalImageSrc) {
        const fileName = abilityName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        const rarityFolder = rarity.toLowerCase();
        finalImageSrc = `img/ability/${rarityFolder}/${fileName}.png`;
    }
    
    imgEl.src = finalImageSrc;
    
    imgEl.onerror = () => {
        // Fallback to a default image if specific one not found
        console.warn(`Ability image not found: ${finalImageSrc}, at rarity ${rarity} falling back to default.`);
        imgEl.src = `img/ability/default.png`; 
    };

    // Make it appear instantly
    overlay.classList.remove('active');
    overlay.style.display = 'flex';
    
    // Force reflow and restart animation
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            overlay.classList.add('active');
        });
    });

    // Hide after the fade-out is complete
    setTimeout(() => {
        overlay.style.display = 'none';
        overlay.classList.remove('active');
        imgEl.onerror = null;
        imgEl.src = "";
    }, 450); // Match animation duration
}

function playCelestialCutscene(traitName) {
    let overlay = document.getElementById('celestial-cutscene');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'celestial-cutscene';
        document.body.appendChild(overlay);
    }
    overlay.innerHTML = `<div class="celestial-text">CELESTIAL</div><div style="color:#333; font-weight:bold; margin-top:20px;">${traitName}</div>`;
    overlay.style.display = 'flex';
    setTimeout(() => { overlay.style.display = 'none'; }, 2000);
}

function rerollTrait() {
    if(!selectedUpgradeUnit) return showNotification("Select a unit first.", 'error');
    if(player.rerollShards < 1) {
        stopAutoReroll();
        return showNotification("Need 1 Reroll Shard to reroll.", 'error');
    }

    // Warning for rolling off Mythic+
    if (selectedUpgradeUnit.trait && !isAutoRerolling) {
        const rarity = TRAITS[selectedUpgradeUnit.trait].rarity;
        if (rarity === "Mythic" || rarity === "Celestial") {
            if (!confirm(`Warning: You are about to roll off a ${rarity} trait (${selectedUpgradeUnit.trait}). Are you sure?`)) return;
        }
    }
    
    performReroll();
}

/* ================= AUTO REROLL =================
   The AUTO REROLL button ARMS auto mode and the next Reroll press starts the run, as it always has.
   Its label shows the Trait Reroll Speed it will run at. */
function autoRerollLabel() {
    const sp = player.settings.rerollSpeed;
    if (sp === 'sim') return '⚡ AUTO: SIMULATE';
    return sp && sp !== '1' ? `🔁 AUTO REROLL · ${sp}x` : '🔁 AUTO REROLL';
}
function setAutoRerollBtn(on) {
    const btn = document.getElementById('auto-reroll-btn');
    if (!btn) return;
    btn.innerText = on ? '⏹ STOP AUTO' : autoRerollLabel();
    btn.style.background = on ? 'var(--mythic)' : 'var(--bg-elevated)';
}
function toggleAutoReroll() {
    isAutoRerolling = !isAutoRerolling;
    setAutoRerollBtn(isAutoRerolling);
}
function stopAutoReroll() {
    isAutoRerolling = false;
    setAutoRerollBtn(false);
}

/* ONE trait roll: spends a shard, advances pity and sets the unit's new trait. No saving and no UI,
   so performReroll() can run as many as the Trait Reroll Speed asks for and redraw once.
   Returns { trait, rarity }, or null if there was nothing to roll. */
function rollTraitOnce(pu, luck) {
    player.rerollShards--;
    if (!pu.traitPity) pu.traitPity = { Legendary: 0, Mythic: 0, Celestial: 0 };
    pu.traitPity.Legendary++; pu.traitPity.Mythic++; pu.traitPity.Celestial++;

    const rand = Math.random();
    let traitRarity;
    /* The Hyper pool goes one tier further than the normal one, up to ASCENDER, at a tenth of the
       Celestial rate. Only a fully ascended unit can reach it, and pity never grants it. */
    const hyperRoll = hasHyperTraits(pu);
    if (pu.traitPity.Celestial >= 500) traitRarity = "Celestial";       // 500-roll Celestial pity
    else if (pu.traitPity.Mythic >= 175) traitRarity = "Mythic";        // 175-roll Mythic pity
    else if (pu.traitPity.Legendary >= 50) traitRarity = "Legendary";   // 50-roll Legendary pity
    else if (hyperRoll && rand < (0.0001 * luck)) traitRarity = "Ascender";
    else if (rand < (0.001 * luck)) traitRarity = "Celestial";
    else if (rand < (0.01 * luck)) traitRarity = "Mythic";
    else if (rand < (0.05 * luck)) traitRarity = "Legendary";
    else if (rand < (0.20 * luck)) traitRarity = "Epic";
    else traitRarity = "Rare";

    // Reset the pity counters for the tier obtained (a higher tier also satisfies lower pities)
    const traitTierRank = { Rare: 0, Epic: 1, Legendary: 2, Mythic: 3, Celestial: 4, Ascender: 5 };
    const gotRank = traitTierRank[traitRarity];
    if (gotRank >= 2) pu.traitPity.Legendary = 0;
    if (gotRank >= 3) pu.traitPity.Mythic = 0;
    if (gotRank >= 4) pu.traitPity.Celestial = 0;

    /* HYPER TRAITS: the two pools are mutually exclusive and there is no crossing between them.
       A fully ascended unit rolls ONLY Hyper traits, and everything else rolls ONLY normal ones,
       at whatever rarity the roll above landed on. Every fallback below stays inside the chosen
       pool, so a fully ascended unit can never be handed a normal trait by a stray edge case. */
    const useHyper = hyperRoll;
    const fromPool = (rarity) => Object.entries(TRAITS).filter(([, v]) => !!v.hyper === useHyper && v.rarity === rarity);
    let pool = fromPool(traitRarity);
    if (pool.length === 0) {
        // Roll landed on a tier this pool doesn't have; drop to its highest available tier.
        const order = ["Ascender", "Celestial", "Mythic", "Legendary", "Epic", "Rare"];
        for (const r of order) {
            if (r === "Ascender" && !useHyper) continue;   // normal traits never reach Ascender
            pool = fromPool(r);
            if (pool.length) { traitRarity = r; break; }
        }
    }
    // Last resort still respects the pool the unit belongs to.
    if (pool.length === 0) pool = Object.entries(TRAITS).filter(([, v]) => !!v.hyper === useHyper);
    if (pool.length === 0) { player.rerollShards++; return null; }   // nothing to roll, give the shard back
    let newTrait = pool[Math.floor(Math.random() * pool.length)][0];

    pu.trait = newTrait;
    return { trait: newTrait, rarity: traitRarity };
}

function performReroll() {
    if (!selectedUpgradeUnit) return;
    if (player.rerollShards < 1) {
        stopAutoReroll();
        return showNotification("Out of Reroll Shards!", 'error');
    }
    unlockAchievement('gen_first_reroll');

    /* Always work from the LIVE inventory entry. The selection can be holding a stale copy after an
       ascension or an evolution, and reading stars off a stale object would quietly drop a fully
       ascended unit back into the normal trait pool. */
    const pu = player.inventory.find(u => u.uid === selectedUpgradeUnit.uid) || selectedUpgradeUnit;
    selectedUpgradeUnit = pu;

    /* TRAIT REROLL SPEED. A manual press is always one roll. Auto reroll does N rolls per tick at Nx
       and saves and redraws once per tick; the save + redraw on every single roll is what capped it
       at ~65 rolls a second, so this is a real speed-up rather than a shorter timer. Simulate runs
       every roll it needs right now, in one go, and only shows where it landed. The stop list is
       checked after EVERY roll, so a batch can never roll straight past a trait you wanted. */
    const speed = player.settings.rerollSpeed || '1';
    const simulate = isAutoRerolling && speed === 'sim';
    const stopList = player.settings.autoRerollStopList;
    if (simulate) {
        // Simulate can't be interrupted, so refuse up front if it could never stop on its own.
        const hyper = hasHyperTraits(pu);
        if (!stopList.some(t => TRAITS[t] && !!TRAITS[t].hyper === hyper)) {
            stopAutoReroll();
            return showNotification(stopList.length
                ? `None of your stop-list traits can roll on this unit (it rolls from the ${hyper ? 'HYPER' : 'NORMAL'} pool), so Simulate would spend every shard.`
                : "Pick at least one trait under ⚙ FILTER first, or Simulate would spend every shard.", 'error');
        }
    }
    const perTick = !isAutoRerolling ? 1 : simulate ? Infinity : (parseInt(speed, 10) || 1);

    // Once per batch: it also saves whenever a potion is active, which would be a save per roll.
    const luck = getActiveLuckMultiplier('trait');
    let rolls = 0, last = null, stopped = false;
    while (rolls < perTick && player.rerollShards >= 1) {
        const r = rollTraitOnce(pu, luck);
        if (!r) break;
        last = r;
        rolls++;
        if (isAutoRerolling && stopList.includes(r.trait)) { stopped = true; break; }
    }
    if (!last) { stopAutoReroll(); return showNotification("No traits available to roll.", 'error'); }
    const newTrait = last.trait;

    saveGame();
    updateUI();

    // TARGETED UI UPDATES
    const traitNameEl = document.getElementById('details-trait-name');
    const traitDescEl = document.getElementById('details-trait-desc');
    const cardTraitEl = document.querySelector(`#card-${selectedUpgradeUnit.uid} .unit-trait-label`);

    if (traitNameEl) traitNameEl.innerText = newTrait;
    if (traitDescEl) traitDescEl.innerText = TRAITS[newTrait].desc;
    if (cardTraitEl) cardTraitEl.innerText = newTrait;

    // Only the roll that's actually shown gets the cutscene, so a fast batch can't queue a stack of them.
    if (last.rarity === "Celestial") {
        playCelestialCutscene(newTrait);
    }

    if (isAutoRerolling) {
        if (stopped) {
            stopAutoReroll();
            showNotification(simulate
                ? `Simulated ${rolls.toLocaleString()} roll${rolls === 1 ? '' : 's'}, stopped on: ${newTrait}!`
                : `Auto-reroll stopped on: ${newTrait}!`, 'success');
        } else if (player.rerollShards < 1) {
            stopAutoReroll();
            showNotification(`Out of Reroll Shards${simulate ? ` after ${rolls.toLocaleString()} simulated rolls` : ''}. Landed on: ${newTrait}.`, 'error');
        } else {
            setTimeout(performReroll, 5);
        }
    } else {
        showNotification(`Rerolled ${isHyperTrait(newTrait) ? 'HYPER trait' : 'trait'} to: ${newTrait}`, 'success');
    }
}

function showShardCounts() {
    const body = document.getElementById('modal-body');
    body.innerHTML = `
        <div style="text-align: left; max-width: 310px; margin: auto; display: flex; flex-direction: column; gap: 10px;">
            <div style="color: ${RARITY_COLORS.Rare}; font-size: 18px;">Rare Spirit Shards: <b>${(player.shards.Rare || 0).toLocaleString()}</b></div>
            <div style="color: ${RARITY_COLORS.Epic}; font-size: 18px;">Epic Spirit Shards: <b>${(player.shards.Epic || 0).toLocaleString()}</b></div>
            <div style="color: ${RARITY_COLORS.Legendary}; font-size: 18px;">Legendary Spirit Shards: <b>${(player.shards.Legendary || 0).toLocaleString()}</b></div>
            <div style="color: ${RARITY_COLORS.Mythic}; font-size: 18px;">Mythic Spirit Shards: <b>${(player.shards.Mythic || 0).toLocaleString()}</b></div>
            <div style="color: ${RARITY_COLORS.Celestial}; font-size: 18px;">Celestial Spirit Shards: <b>${(player.shards.Celestial || 0).toLocaleString()}</b></div>
        </div>
    `;
    
    document.getElementById('modal-title').innerText = "SPIRIT SHARDS";
    document.querySelector('#modal-overlay .close-modal').innerText = "CLOSE";
    document.getElementById('modal-overlay').style.display = 'flex';
}

// Add this near the end of the script, before the loadGame() call
document.getElementById('shards-button').addEventListener('click', showShardCounts);


/* ================= GAME MODES & MAPS ================= */
let challengeTimerInterval;

// Challenge tiers: difficulty multiplier + display title per type.
// Ceiling on the difficulty multiplier you can dial a stage up to. Rewards scale 1:1 with it, so
// this is also the ceiling on reward scaling from difficulty. Mirrored by the `max` on the input.
const MAX_DIFFICULTY_MULT = 5;
const CHALLENGE_DIFF = { normal: 1.5, daily: 2.5, nightmare: 3.5 };
const CHALLENGE_TITLES = { normal: 'Normal Challenge', daily: 'Daily Boss', nightmare: 'Nightmare' };

function setupChallenges() {
    if (challengeTimerInterval) clearInterval(challengeTimerInterval);

    function updateChallenge() {
        const now = Date.now();
        const availableMaps = MAP_UNLOCK_ORDER.filter(mapKey => (player.storyProgress[mapKey] || 0) >= MAPS[mapKey].acts);
        
        if (availableMaps.length === 0) {
            player.challenge.normal.map = null;
            player.challenge.daily.map = null;
            return; 
        }

        let saveNeeded = false;

        // 1. Update Normal Challenge (10 min refresh)
        if (now > player.challenge.normal.endTime || !player.challenge.normal.map) {
            const randomMap = availableMaps[Math.floor(Math.random() * availableMaps.length)];
            player.challenge.normal.map = randomMap;
            player.challenge.normal.endTime = now + 10 * 60 * 1000;
            player.challenge.normal.completed = false; // RESET COMPLETION
            player.challenge.normal.modifiers = rollModifiersFromPools(['easy', 'medium'], 2); // Normal: 2 modifiers
            saveNeeded = true;
        }

        // 2. Update Daily Challenge (24 hour refresh)
        if (now > player.challenge.daily.endTime || !player.challenge.daily.map) {
            const randomMap = availableMaps[Math.floor(Math.random() * availableMaps.length)];
            player.challenge.daily.map = randomMap;
            player.challenge.daily.endTime = now + 24 * 60 * 60 * 1000;
            player.challenge.daily.completed = false; // RESET COMPLETION
            player.challenge.daily.modifiers = rollModifiersFromPools(['medium', 'hard'], 3); // Daily: 3 tougher modifiers
            saveNeeded = true;
        }

        // 3. Update Nightmare Challenge (48 hour refresh), the hardest tier
        if (!player.challenge.nightmare) player.challenge.nightmare = { map: null, endTime: 0, completed: false };
        if (now > player.challenge.nightmare.endTime || !player.challenge.nightmare.map) {
            const randomMap = availableMaps[Math.floor(Math.random() * availableMaps.length)];
            player.challenge.nightmare.map = randomMap;
            player.challenge.nightmare.endTime = now + 48 * 60 * 60 * 1000;
            player.challenge.nightmare.completed = false;
            player.challenge.nightmare.modifiers = rollModifiersFromPools(['hard', 'nightmare'], 4); // Nightmare: 4 brutal modifiers
            saveNeeded = true;
        }

        // Backfill modifiers for challenges from older saves that don't have them yet
        if (!player.challenge.normal.modifiers) { player.challenge.normal.modifiers = rollModifiersFromPools(['easy', 'medium'], 2); saveNeeded = true; }
        if (!player.challenge.daily.modifiers) { player.challenge.daily.modifiers = rollModifiersFromPools(['medium', 'hard'], 3); saveNeeded = true; }
        if (!player.challenge.nightmare.modifiers) { player.challenge.nightmare.modifiers = rollModifiersFromPools(['hard', 'nightmare'], 4); saveNeeded = true; }

        if (saveNeeded) saveGame();
        
        if (document.getElementById('modal-overlay').style.display === 'flex' && 
            document.getElementById('modal-title').innerText === "SELECT CHALLENGE") {
            openChallengeSelection();
        }
    }

    updateChallenge();
    challengeTimerInterval = setInterval(updateChallenge, 1000);
}

function renderChallengeInfo() {
    const infoDiv = document.getElementById('challenge-info');
    const playBtn = document.getElementById('challenge-play-btn');

    // Case 1: No maps unlocked yet
    if (!player.challenge.map) {
        infoDiv.innerHTML = `<p style='color: var(--text-muted); padding-top:20px;'>Complete a Story Map to unlock Challenges.</p>`;
        playBtn.disabled = true;
        playBtn.style.opacity = '0.5';
        playBtn.style.cursor = 'not-allowed';
        return;
    }

    // Case 2: Challenge Available
    const mapName = MAPS[player.challenge.map].name;
    const timeLeft = Math.max(0, player.challenge.endTime - Date.now());
    const minutes = Math.floor(timeLeft / 60000);
    const seconds = Math.floor((timeLeft % 60000) / 1000).toString().padStart(2, '0');

    infoDiv.innerHTML = `
        <p style="color:var(--text-muted); margin-bottom: 5px;">Current Map: <strong style="color:var(--accent); font-size:18px;">${mapName}</strong></p>
        <p style="color:#ddd; font-size:12px; margin-bottom: 5px;">Enemies have 1.5x Health</p>
        <p style="color:var(--text-muted); font-size:12px;">Refreshes in: ${minutes}:${seconds}</p>
    `;
    playBtn.disabled = false;
    playBtn.style.opacity = '1';
    playBtn.style.cursor = 'pointer';
}

function startChallenge(type) {
    const mapKey = player.challenge[type].map;
    if (!mapKey) return showNotification("Challenge loading...", 'error');
    
    closeModal();
    
    // Define difficulty: Daily is harder (2.5x) than Normal (1.5x)
    const diff = CHALLENGE_DIFF[type] || 1.5;
    
    // We pass the type ('normal' or 'daily') into options so we can calculate rewards later
    startGame('challenge', mapKey, { difficulty: diff, challengeType: type, portalModifiers: (player.challenge[type] && player.challenge[type].modifiers) || [] });
}

/* ================= NEW UNIFIED MENU LOGIC ================= */
// 1. STORY MODE ENTRY (Direct to Screen, no Modal)
function openStorySelection() {
    setupLevelSelectScreen('story');
}

// 2. INFINITE MODE ENTRY (Direct to Screen)
function openInfiniteSelection() {
    setupLevelSelectScreen('infinite');
}

// 3. RAID MODE ENTRY (Direct to Screen)
function openRaidSelection() {
    setupLevelSelectScreen('raid');
}

// 4. CHALLENGE MODE ENTRY (Direct to Screen)
function openChallengeSelection() {
    // Check if challenges are unlocked
    if (!player.challenge.normal.map && !player.challenge.daily.map) {
        showNotification("Complete a Story Map to unlock Challenges.", 'error');
        return;
    }
    setupLevelSelectScreen('challenge');
}

let levelSelectState = {
    mode: 'story', // 'story', 'raid', 'infinite', 'challenge'
    map: null,
    act: null,
    challengeType: null
};

// Main Entry Point
function setupLevelSelectScreen(mode) {
    levelSelectState.mode = mode;
    levelSelectState.map = null;
    levelSelectState.act = null;
    levelSelectState.challengeType = null;
    
    // Update the UI input floor
    const diffInput = document.getElementById('level-diff-input');
    let floor = 1.0;
    if (mode === 'raid') floor = 1.5;
    // Default challenge floor is 1.5 (Normal) until they click a specific type
    if (mode === 'challenge') floor = 1.5; 

    if (diffInput) {
        // Default the multiplier to this mode's base every time (no carry-over from a prior stage).
        diffInput.min = floor;
        diffInput.max = MAX_DIFFICULTY_MULT;
        updateDifficultyMult(floor);
        diffInput.value = floor;
    }

    switchTab('level-select');
    renderMapList();
}

// Renders the List of Maps (Step 1)
function renderMapList() {
    const listHeader = document.getElementById('level-list-header');
    const listItems = document.getElementById('level-list-items');
    listItems.innerHTML = '';
    resetLevelInfoPanel();

    if (levelSelectState.mode === 'story') {
        listHeader.innerText = "SELECT CHAPTER";
        
        // Calculate Unlocks
        let lastUnlockedIndex = -1;
        for(let i = 0; i < MAP_UNLOCK_ORDER.length; i++) {
            const mapKey = MAP_UNLOCK_ORDER[i];
            if ((player.storyProgress[mapKey] || 0) >= MAPS[mapKey].acts) {
                lastUnlockedIndex = i;
            } else {
                break;
            }
        }

        // Preview the chapter you're up to, so the screen never opens on an empty box.
        const nextKey = MAP_UNLOCK_ORDER[Math.min(lastUnlockedIndex + 1, MAP_UNLOCK_ORDER.length - 1)];
        if (nextKey) {
            drawMapPreview(nextKey, 'story');
            document.getElementById('level-info-title').innerText = MAPS[nextKey].name;
            document.getElementById('level-preview-overlay').innerText = '';
        }
        MAP_UNLOCK_ORDER.forEach((mapKey, index) => {
            const mapData = MAPS[mapKey];
            const isUnlocked = index <= lastUnlockedIndex + 1;
            const progress = player.storyProgress[mapKey] || 0;
            const isComplete = progress >= mapData.acts;

            const btn = document.createElement('div');
            btn.className = `level-opt-btn ${!isUnlocked ? 'locked' : ''} ${isComplete ? 'completed' : ''}`;
            btn.style.setProperty('--mc', mapData.pathColor || '#95a5a6');
            btn.innerHTML = `<span class="lv-thumb"></span><span class="lv-name">${mapData.name}<small>${!isUnlocked ? (index > 0 ? 'Clear ' + MAPS[MAP_UNLOCK_ORDER[index - 1]].name + ' to unlock' : 'Locked') : (isComplete ? 'Cleared' : `${progress} / ${mapData.acts} acts`)}</small></span>${!isUnlocked ? icon('lock', 'ico-sm') : (isComplete ? icon('check', 'ico-sm') : '')}`;
            
            if (isUnlocked) {
                btn.onclick = () => {
                    document.querySelectorAll('.level-opt-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    enterMap(mapKey);
                };
            }
            listItems.appendChild(btn);
        });
    }
    
    else if (levelSelectState.mode === 'raid') {
        listHeader.innerText = "SELECT RAID";
        
        const unlockedRaids = Object.keys(RAID_MAPS).filter(key => {
            const reqStory = RAID_MAPS[key].reqStory;
            return (player.storyProgress[reqStory] || 0) >= MAPS[reqStory].acts;
        });

        if (unlockedRaids.length === 0) {
            listItems.innerHTML = "<div style='color:#777; padding:10px;'>Complete Story Chapters to unlock Raids.</div>";
        }

        unlockedRaids.forEach((mapKey) => {
            const mapData = RAID_MAPS[mapKey];
            const progress = player.raidProgress[mapKey] || 0;
            const isComplete = progress >= mapData.acts;

            const btn = document.createElement('div');
            btn.className = `level-opt-btn ${isComplete ? 'completed' : ''}`;
            btn.style.borderLeft = "4px solid #8e44ad";
            btn.innerHTML = `<span>${mapData.name}</span> ${isComplete ? '✔' : ''}`;
            
            btn.onclick = () => {
                document.querySelectorAll('.level-opt-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                enterMap(mapKey);
            };
            listItems.appendChild(btn);
        });
    }

    else if (levelSelectState.mode === 'infinite') {
        listHeader.innerText = "SELECT MAP";
        const unlockedMaps = MAP_UNLOCK_ORDER.filter(key => (player.storyProgress[key] || 0) >= MAPS[key].acts);
        
        unlockedMaps.forEach((mapKey) => {
            const mapData = MAPS[mapKey];
            const btn = document.createElement('div');
            btn.className = 'level-opt-btn';
            btn.innerHTML = `<span>${mapData.name}</span>`;
            
            btn.onclick = () => {
                document.querySelectorAll('.level-opt-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                selectLevelOption({ map: mapKey });
            };
            listItems.appendChild(btn);
        });
    }

    else if (levelSelectState.mode === 'challenge') {
        listHeader.innerText = "CHALLENGE TYPE";
        const types = [
            { id: 'normal', name: 'Normal Challenge', color: '#f1c40f' },
            { id: 'daily', name: 'Daily Boss', color: '#e74c3c' },
            { id: 'nightmare', name: 'Nightmare', color: '#7b1f3a' }
        ];

        types.forEach((t) => {
            const isBeaten = player.challenge[t.id].completed;
            const btn = document.createElement('div');
            btn.className = `level-opt-btn ${isBeaten ? 'completed' : ''}`;
            btn.style.borderLeft = `4px solid ${t.color}`;
            btn.innerHTML = `<span>${t.name}</span> ${isBeaten ? '✔' : ''}`;
            
            btn.onclick = () => {
                document.querySelectorAll('.level-opt-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                selectLevelOption({ type: t.id });
            };
            listItems.appendChild(btn);
        });
        const firstOpen = types.findIndex(t => player.challenge[t.id] && player.challenge[t.id].map);
        if (firstOpen >= 0) listItems.children[firstOpen].click();
    }
}

// Transition to Act List (Step 2)
function enterMap(mapKey) {
    levelSelectState.map = mapKey;
    
    // Update preview immediately to show the map before selecting an act
    const mode = levelSelectState.mode;
    drawMapPreview(mapKey, mode);
    
    const dataMap = mode === 'raid' ? RAID_MAPS[mapKey] : MAPS[mapKey];
    document.getElementById('level-info-title').innerText = dataMap.name;
    document.getElementById('level-info-mode').innerText = mode === 'raid' ? 'Raid' : 'Story';
    
    renderActList();
}

function renderActList() {
    const listHeader = document.getElementById('level-list-header');
    const listItems = document.getElementById('level-list-items');
    listItems.innerHTML = '';
    
    const mode = levelSelectState.mode;
    const mapKey = levelSelectState.map;
    const mapData = mode === 'raid' ? RAID_MAPS[mapKey] : MAPS[mapKey];
    const progressObj = mode === 'raid' ? player.raidProgress : player.storyProgress;
    const progress = progressObj[mapKey] || 0;

    listHeader.innerText = "SELECT ACT";

    // 1. Back Button
    const backBtn = document.createElement('div');
    backBtn.className = 'level-opt-btn ls-back';
    backBtn.innerHTML = `<span>← ${mode === 'raid' ? 'Raids' : 'Chapters'}</span>`;
    backBtn.onclick = () => renderMapList();
    listItems.appendChild(backBtn);

    // 2. Act Buttons
    let nextActIndex = -1;

    for (let i = 1; i <= mapData.acts; i++) {
        const isUnlocked = i <= progress + 1;
        const isCompleted = i <= progress;
        
        const btn = document.createElement('div');
        btn.className = `level-opt-btn ${!isUnlocked ? 'locked' : ''} ${isCompleted ? 'completed' : ''}`;
        if (mode === 'raid') btn.style.borderLeft = "4px solid #8e44ad";
        
        const best = ((player.records[mode] || {})[mapKey] || {})[i];
        const meta = isCompleted ? `✓${best ? ' ' + formatMsClock(best).replace(/^00:0?/, '') : ''}` : (isUnlocked ? 'Not cleared' : '🔒');
        btn.innerHTML = `<span>Act ${i}</span><span class="ls-meta">${meta}</span>`;
        
        if (isUnlocked) {
            btn.onclick = () => {
                document.querySelectorAll('.level-opt-btn').forEach(b => {
                    if(b !== backBtn) b.classList.remove('active');
                });
                btn.classList.add('active');
                selectLevelOption({ act: i, map: mapKey });
            };
            // Identify the next act to auto-select
            if (i === progress + 1) nextActIndex = i;
        }
        
        listItems.appendChild(btn);
    }

    // Auto-select logic
    if (nextActIndex !== -1) {
        // We use a timeout to let the DOM settle, finding the specific button to click
        // But for simplicity, we can just call the logic directly:
        selectLevelOption({ act: nextActIndex, map: mapKey });
        
        // Visual update (hacky way to highlight the correct button we just generated)
        // Since we are appending sequentially, it's index `nextActIndex` inside listItems
        // (Index 0 is Back Btn, so Act 1 is index 1)
        if (listItems.children[nextActIndex]) {
            listItems.children[nextActIndex].classList.add('active');
        }
    } else {
        // If all completed, select last one
        selectLevelOption({ act: mapData.acts, map: mapKey });
        if (listItems.children[mapData.acts]) {
            listItems.children[mapData.acts].classList.add('active');
        }
    }
}

function selectLevelOption(data) {
    const mode = levelSelectState.mode;
    
    levelSelectState.map = data.map || levelSelectState.map;
    levelSelectState.act = data.act || levelSelectState.act;
    levelSelectState.challengeType = data.type || levelSelectState.challengeType;

    const titleEl = document.getElementById('level-info-title');
    const modeEl = document.getElementById('level-info-mode');
    const rewardsEl = document.getElementById('level-rewards-list');
    const startBtn = document.getElementById('level-start-btn');
    const overlay = document.getElementById('level-preview-overlay');
    
    const recordLabelEl = document.getElementById('level-record-label');
    const recordValEl = document.getElementById('level-record-val');

    overlay.innerText = "";
    rewardsEl.innerHTML = "";
    startBtn.disabled = false;
    startBtn.innerText = "Start";
    startBtn.style.background = "";

    const diffInput = document.getElementById('level-diff-input');
    let floor = 1.0;
    if (mode === 'raid') floor = 1.5;
    if (mode === 'challenge') floor = CHALLENGE_DIFF[data.type || levelSelectState.challengeType] || 1.5;

    if (diffInput) {
        // A real new pick (map / act / challenge type) resets the multiplier to the stage's base.
        // A bare re-render (empty data, e.g. from updateDifficultyMult) leaves the user's chosen value alone.
        const isNewSelection = !!(data.map || data.act || data.type);
        diffInput.min = floor;
        diffInput.max = MAX_DIFFICULTY_MULT;
        if (isNewSelection || selectedDifficultyMult < floor) {
            // Set directly rather than calling updateDifficultyMult(): that function
            // re-renders by calling back into selectLevelOption({}), and since we're
            // still mid-render here, that nested call would populate the rewards list
            // and then this same call would populate it again right after -- doubling
            // every reward box (this was the cause of the duplicated reward previews).
            selectedDifficultyMult = floor;
            document.getElementById('level-info-diff').innerText = floor.toFixed(1) + 'x';
            diffInput.value = floor.toFixed(1);
            const range = document.getElementById('level-diff-range');
            if (range) range.innerText = `${floor.toFixed(1)}× – ${MAX_DIFFICULTY_MULT}×`;
        }
    }

    function formatRecordTime(ms) {
        if (!ms) return '--';
        const minutes = Math.floor(ms / 60000);
        const seconds = Math.floor((ms % 60000) / 1000).toString().padStart(2, '0');
        return `${minutes}:${seconds}`;
    }

    let recordVal = '--';
    if (mode === 'story' || mode === 'raid') {
        recordLabelEl.innerText = "BEST TIME";
        const mapKey = levelSelectState.map;
        const act = levelSelectState.act;
        if (player.records[mode] && player.records[mode][mapKey] && player.records[mode][mapKey][act]) {
            recordVal = formatRecordTime(player.records[mode][mapKey][act]);
        }
    } else if (mode === 'infinite') {
        recordLabelEl.innerText = "HIGHEST WAVE";
        const mapKey = levelSelectState.map;
        if (player.records.infinite && player.records.infinite[mapKey]) {
            recordVal = player.records.infinite[mapKey].toString();
        }
    } else if (mode === 'challenge') {
        recordLabelEl.innerText = "BEST TIME";
        const mapKey = levelSelectState.map;
        const cType = data.type || levelSelectState.challengeType;
        if (player.records.challenge && player.records.challenge[`${mapKey}_${cType}`]) {
            recordVal = formatRecordTime(player.records.challenge[`${mapKey}_${cType}`]);
        }
    }
    recordValEl.innerText = recordVal;

    if (mode === 'story' || mode === 'raid') {
        const mapKey = levelSelectState.map;
        const act = levelSelectState.act;
        const mapData = mode === 'raid' ? RAID_MAPS[mapKey] : MAPS[mapKey];
        
        titleEl.innerText = `${mapData.name} - Act ${act}`;
        modeEl.innerText = mode === 'raid' ? "Raid" : "Story";

        drawMapPreview(mapKey, mode);

        const rewards = mapData.actRewards[act] ||[];
        rewards.forEach(r => {
            // FIX: Correctly align the pity key with how it is saved in winGame()
            const pityKey = `${r.type}_${r.id}_${mapKey}_${act}`;
            const currentPity = player.stagePity[pityKey] || 0;
            const adjustedPity = r.pity ? Math.ceil(r.pity / selectedDifficultyMult) : 0;
            const adjustedChance = r.chance ? (r.chance * selectedDifficultyMult).toFixed(1) : 0;

            if (r.type === 'unit') {
                const unitDb = getUnitDb(r.id);
                const color = RARITY_COLORS[unitDb.rarity];
                rewardsEl.innerHTML += `
                    <div class="reward-item-box" style="border-color: ${color}44; box-shadow: inset 0 0 10px ${color}10;">
                        <div class="reward-item-name" style="color:${color}">${unitIconHTML(unitDb, 22, { round: true, inline: true })}${r.name}</div>
                        <div style="font-size:9px; color:#555; margin-top:2px;">Unit Drop</div>
                        ${r.pity ? `<div class="reward-item-amount" style="color:#aaa;">(${currentPity}/${adjustedPity})</div>` : ''}
                        <div class="reward-item-chance">${adjustedChance}%</div>
                    </div>`;
            } else if (r.type === 'equip') {
                const equipDb = EQUIPMENT_DB.find(e => e.id === r.id);
                const color = RARITY_COLORS[equipDb.rarity];
                rewardsEl.innerHTML += `
                    <div class="reward-item-box" style="border-color: ${color}44; box-shadow: inset 0 0 10px ${color}10;">
                        <div class="reward-item-name" style="color:${color}">${equipDb.icon} ${r.name}</div>
                        <div style="font-size:9px; color:#555; margin-top:2px;">Equip Drop</div>
                        ${r.pity ? `<div class="reward-item-amount" style="color:#aaa;">(${currentPity}/${adjustedPity})</div>` : ''}
                        <div class="reward-item-chance">${adjustedChance}%</div>
                    </div>`;
            } else if (r.type === 'item') {
                // FIX: Support Item Pity UI display
                const itemDb = ITEMS_DB.find(i => i.id === r.id) || { name: r.name, rarity: 'Rare' };
                const color = RARITY_COLORS[itemDb.rarity] || '#aaa';
                rewardsEl.innerHTML += `
                    <div class="reward-item-box" style="border-color: ${color}44; box-shadow: inset 0 0 10px ${color}10;">
                        <div class="reward-item-name" style="color:${color}">${r.name}</div>
                        <div style="font-size:9px; color:#555; margin-top:2px;">Item Drop</div>
                        ${r.pity ? `<div class="reward-item-amount" style="color:#aaa;">(${currentPity}/${adjustedPity})</div>` : ''}
                        <div class="reward-item-chance">${adjustedChance}%</div>
                    </div>`;
            } else {
                addRewardBox(rewardsEl, r, selectedDifficultyMult);
            }
        });
        addRewardBox(rewardsEl, { name: "Gold", rarity: "Legendary", min: "???", max: "", chance: 100, sub: "In-Game" });
    } 
    else if (mode === 'infinite') {
        const mapData = MAPS[data.map];
        titleEl.innerText = `${mapData.name}`;
        modeEl.innerText = "Infinite";
        drawMapPreview(data.map, 'story');
        const rewards = mapData.infiniteRewards ||[];
        rewards.forEach(r => addRewardBox(rewardsEl, { ...r, sub: "Every 25 Waves" }, selectedDifficultyMult)); 
    }
    else if (mode === 'challenge') {
        const cType = data.type || levelSelectState.challengeType;
        const cData = player.challenge[cType];
        if (!cData || !cData.map) return;
        levelSelectState.map = cData.map;
        const mapData = MAPS[cData.map];
        titleEl.innerText = CHALLENGE_TITLES[cType] || "Normal Challenge";
        modeEl.innerText = "Challenge";
        drawMapPreview(cData.map, 'story');
        if (cData.completed) {
            startBtn.disabled = true;
            startBtn.innerText = "BEATEN";
        }
        const timeLeft = Math.max(0, cData.endTime - Date.now());
        const h = Math.floor(timeLeft / 3600000);
        const m = Math.floor((timeLeft % 3600000) / 60000);
        const modsHtml = (cData.modifiers && cData.modifiers.length)
            ? `<div style="margin-top:8px; color:#e29bc0; font-weight:700; font-size:11px;">MODIFIERS</div>
               <div style="margin-top:4px; display:flex; flex-wrap:wrap; gap:5px; justify-content:center;">${cData.modifiers.map(id => { const md = getModifierById(id); return md ? `<span title="${md.desc}" style="background:#2a1622; border:1px solid #7b1f3a; border-radius:12px; padding:2px 8px; font-size:11px;">${md.icon} ${md.name}</span>` : ''; }).join('')}</div>`
            : '';
        overlay.innerHTML = `
            <div style="background:rgba(0,0,0,0.8); padding:10px; border-radius:8px; color:white; border:1px solid #444; font-size:12px; text-align:center;">
                ${cData.completed ? `<div style="color:#2ecc71; font-weight:bold;">CHALLENGE BEATEN</div>` : `Map: ${mapData.name}`}
                <div style="margin-top:5px; color:#aaa;">Reset: ${h}h ${m}m</div>
                ${modsHtml}
            </div>`;
        if (cType === 'normal') {
            addRewardBox(rewardsEl, { name: "Spirit Shards", rarity: "Legendary", min: 1, max: 15, chance: 100, sub: "Random Rarity" });
        } else if (cType === 'nightmare') {
            addRewardBox(rewardsEl, { name: "Spirit Shards", rarity: "Celestial", min: 10, max: 40, chance: 100, sub: "All Rarities" });
            addRewardBox(rewardsEl, { name: "Celestial Shard", rarity: "Celestial", min: 6, max: 10, chance: 100 });
        } else {
            addRewardBox(rewardsEl, { name: "Spirit Shards", rarity: "Mythic", min: 5, max: 25, chance: 100, sub: "All Rarities" });
            addRewardBox(rewardsEl, { name: "Celestial Shard", rarity: "Celestial", min: 3, max: 5, chance: 100 });
        }
    }
}

/* ================= LOOPING ROOMS (Slay-the-Spire-style roguelite) ================= */
// The run lives in player.loopingRun so it saves and can be left & resumed at any time.
// A floor is a randomly-generated branching node map you scroll through; clearing the Boss
// node climbs to the next floor (+0.5x difficulty and +1 permanent modifier each time).
const LOOP_COLUMNS = 5;        // horizontal lanes nodes can sit in
const LOOP_ENCOUNTER_ROWS = 5; // encounter rows below the single Boss row
const LOOP_NODE_ICONS = { combat: '⚔️', elite: '☠️', treasure: '🎁', boss: '👑' };
const LOOP_NODE_NAMES = { combat: 'Combat', elite: 'Elite', treasure: 'Treasure', boss: 'Boss' };

// Random room map pool = maps the player has at least started (fallback to the first map).
function getLoopMaps() {
    const avail = MAP_UNLOCK_ORDER.filter(k => (player.storyProgress[k] || 0) >= 1);
    return avail.length ? avail : ['Planet_Namek'];
}

// Which modifier pools a given floor draws its new permanent modifier from.
function loopFloorPools(floor) {
    if (floor <= 2) return ['easy'];
    if (floor <= 4) return ['easy', 'medium'];
    if (floor <= 6) return ['medium', 'hard'];
    return ['hard', 'nightmare'];
}

// Picks one fresh (non-duplicate) modifier id for the given floor; null if all are already active.
function loopRollNewModifier(floor, existing) {
    const pool = [];
    loopFloorPools(floor).forEach(p => (PORTAL_MODIFIERS[p] || []).forEach(m => pool.push(m.id)));
    const choices = pool.filter(id => !existing.includes(id));
    if (!choices.length) return null;
    return choices[Math.floor(Math.random() * choices.length)];
}

// Builds a random branching node map (Slay-the-Spire style) for one floor.
function generateLoopFloorMap(floor) {
    const maps = getLoopMaps();
    const pickMap = () => maps[Math.floor(Math.random() * maps.length)];
    const rows = [];

    for (let r = 0; r < LOOP_ENCOUNTER_ROWS; r++) {
        const count = 2 + Math.floor(Math.random() * 2); // 2 or 3 nodes per row
        const cols = [];
        while (cols.length < count) {
            const c = Math.floor(Math.random() * LOOP_COLUMNS);
            if (!cols.includes(c)) cols.push(c);
        }
        cols.sort((a, b) => a - b);
        const nodes = cols.map(col => {
            let type = 'combat';
            const roll = Math.random();
            const eliteChance = Math.min(0.4, 0.10 + r * 0.05 + floor * 0.02);
            if (r > 0 && r < LOOP_ENCOUNTER_ROWS - 1 && roll < 0.15) type = 'treasure';
            else if (roll < 0.15 + eliteChance) type = 'elite';
            return { col, type, map: pickMap(), next: [], cleared: false };
        });
        rows.push(nodes);
    }
    // Boss row: a single centered node
    rows.push([{ col: Math.floor(LOOP_COLUMNS / 2), type: 'boss', map: pickMap(), next: [], cleared: false }]);

    // Connect each row to the next: 1-2 forward edges to the closest columns, and guarantee
    // every next-row node keeps at least one incoming edge so the whole map is traversable.
    for (let r = 0; r < rows.length - 1; r++) {
        const cur = rows[r], nxt = rows[r + 1];
        cur.forEach(node => {
            const sorted = nxt.map((n, i) => ({ i, dist: Math.abs(n.col - node.col) })).sort((a, b) => a.dist - b.dist);
            const edges = 1 + (Math.random() < 0.4 && sorted.length > 1 ? 1 : 0);
            node.next = sorted.slice(0, edges).map(s => s.i);
        });
        nxt.forEach((n, i) => {
            if (!cur.some(node => node.next.includes(i))) {
                let best = 0, bestDist = Infinity;
                cur.forEach((node, ci) => { const d = Math.abs(node.col - n.col); if (d < bestDist) { bestDist = d; best = ci; } });
                if (!cur[best].next.includes(i)) cur[best].next.push(i);
            }
        });
    }
    return { rows };
}

// The node indices in the "next" row the player is currently allowed to enter.
function loopReachableNodes() {
    const run = player.loopingRun;
    if (!run) return { row: -1, indices: [] };
    if (run.progressRow < 0) return { row: 0, indices: run.map.rows[0].map((_, i) => i) };
    const nextRow = run.progressRow + 1;
    if (nextRow >= run.map.rows.length) return { row: nextRow, indices: [] };
    return { row: nextRow, indices: run.map.rows[run.progressRow][run.progressCol].next.slice() };
}

// Info modal, Start a fresh run, or Resume / Abandon one already in progress.
function openLoopingRooms() {
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) { closeBtn.innerText = "CLOSE"; closeBtn.style.display = ''; }
    modalTitle.innerText = "🔁 LOOPING ROOMS";
    const best = (player.records && player.records.looping) || 0;
    const run = player.loopingRun;

    let actionHtml;
    if (run) {
        const modChips = run.modifiers.length
            ? run.modifiers.map(id => { const md = getModifierById(id); return md ? `<span title="${md.desc}" style="background:#2a1622; border:1px solid #7b1f3a; border-radius:12px; padding:2px 8px; font-size:11px; display:inline-block; margin:2px;">${md.icon} ${md.name}</span>` : ''; }).join('')
            : '<span style="color:#888;">None yet</span>';
        actionHtml = `
            <div style="background:var(--bg-inset); border:1px solid #8e44ad; border-radius:10px; padding:10px; margin-bottom:12px; font-size:13px; text-align:left;">
                <div>Run in progress, <b style="color:#c39bff;">Floor ${run.floor}</b> &nbsp;•&nbsp; Difficulty <b style="color:#f5a623;">${run.difficulty.toFixed(1)}x</b></div>
                <div style="margin-top:6px;">Active Modifiers:<br>${modChips}</div>
            </div>
            <button class="nav-btn" style="width:100%; background:linear-gradient(135deg,#8e44ad,#c0392b); color:#fff; margin-bottom:8px;" onclick="closeModal(); openLoopMap();">RESUME RUN</button>
            <button class="nav-btn" style="width:100%; background:var(--bg-elevated); border:1px solid var(--border-strong); color:#e57373;" onclick="abandonLoopingRun();">ABANDON RUN</button>`;
    } else {
        actionHtml = `<button class="nav-btn" style="width:100%; background:linear-gradient(135deg,#8e44ad,#c0392b); color:#fff;" onclick="closeModal(); startLoopingRun();">START RUN (Floor 1)</button>`;
    }

    modalBody.innerHTML = `
        <div style="text-align:center;">
            <div style="font-size:52px; margin-bottom:8px;">🔁</div>
            <div style="color:#ccc; font-size:13px; line-height:1.6; margin-bottom:12px; text-align:left;">
                Climb a randomly-generated branching map. Pick your path node by node, ${LOOP_NODE_ICONS.combat} Combat, ${LOOP_NODE_ICONS.elite} Elite and ${LOOP_NODE_ICONS.treasure} Treasure rooms, then beat the ${LOOP_NODE_ICONS.boss} <b style="color:#e74c3c;">Boss</b> to reach the next floor.
                Every floor you finish adds <b style="color:#f5a623;">+0.5x</b> difficulty and <b style="color:#c39bff;">+1 permanent modifier</b>. You can leave any time and resume later, only a defeat ends the run.
            </div>
            <div style="background:var(--bg-inset); border:1px solid var(--border); border-radius:10px; padding:10px; margin-bottom:14px; font-size:13px;">
                🏆 Best Floor Reached: <b style="color:#f5a623;">${best}</b>
            </div>
            ${actionHtml}
        </div>`;
    document.getElementById('modal-overlay').style.display = 'flex';
}

function startLoopingRun() {
    if (player.team.filter(u => u).length === 0) return showNotification("Equip at least one unit first!", 'error');
    player.loopingRun = {
        floor: 1,
        difficulty: 1.0,
        modifiers: [],
        map: generateLoopFloorMap(1),
        progressRow: -1,   // last cleared encounter row (-1 = at the start)
        progressCol: null, // index of the cleared node within that row
        pendingRow: null,  // node currently being fought
        pendingCol: null
    };
    if (player.loopingRun.floor > (player.records.looping || 0)) player.records.looping = player.loopingRun.floor;
    saveGame();
    openLoopMap();
}

function abandonLoopingRun() {
    if (!confirm("Abandon your current Looping run? This can't be undone.")) return;
    player.loopingRun = null;
    saveGame();
    closeModal();
    showNotification("Looping run abandoned.", 'info');
}

// Renders the scrollable Slay-the-Spire-style floor map.
function openLoopMap() {
    const run = player.loopingRun;
    if (!run) return openLoopingRooms();

    // If the Boss was cleared but the floor wasn't advanced yet (e.g. the player left the end
    // screen via EXIT instead of "Next Floor"), climb the floor now so they aren't stranded.
    if (run.progressRow >= run.map.rows.length - 1) return completeLoopFloor();

    // Hide game & menus, show the map screen.
    document.getElementById('game-end-screen').style.display = 'none';
    document.getElementById('game-container').style.display = 'none';
    const _lnav = document.querySelector('body > nav'); if (_lnav) _lnav.style.display = 'none';
    document.querySelectorAll('.screen').forEach(s => { s.style.display = 'none'; s.classList.remove('active'); });

    const screen = document.getElementById('looping-map-screen');
    screen.style.display = 'flex';

    // Header: floor, difficulty, best, and active modifiers.
    const best = player.records.looping || 0;
    const modChips = run.modifiers.length
        ? run.modifiers.map(id => { const md = getModifierById(id); return md ? `<span title="${md.desc}" class="loop-mod-chip">${md.icon} ${md.name}</span>` : ''; }).join('')
        : '<span style="color:#888; font-size:12px;">No modifiers yet</span>';
    document.getElementById('loop-map-info').innerHTML = `
        <div class="loop-map-title">🔁 Floor ${run.floor} <span style="color:#f5a623;">${run.difficulty.toFixed(1)}x</span> <span style="color:#888; font-size:12px;">• Best: ${best}</span></div>
        <div class="loop-map-mods">${modChips}</div>`;

    // Build the node map (boss at top, start row at the bottom).
    const COL_W = 92, ROW_H = 118, PAD_X = 46, PAD_Y = 46;
    const rows = run.map.rows;
    const totalRows = rows.length;
    const width = LOOP_COLUMNS * COL_W + PAD_X * 2;
    const height = totalRows * ROW_H + PAD_Y * 2;
    const cx = col => PAD_X + col * COL_W + COL_W / 2;
    const cy = rowIdx => PAD_Y + (totalRows - 1 - rowIdx) * ROW_H + ROW_H / 2;

    const reach = loopReachableNodes();
    const reachSet = new Set(reach.indices.map(i => `${reach.row}:${i}`));

    // Edges first (SVG under the nodes).
    let edges = '';
    for (let r = 0; r < totalRows - 1; r++) {
        rows[r].forEach((node, ni) => {
            node.next.forEach(nj => {
                const x1 = cx(node.col), y1 = cy(r), x2 = cx(rows[r + 1][nj].col), y2 = cy(r + 1);
                const active = node.cleared && node.next.includes(nj);
                edges += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${active ? '#f5a623' : '#3a3550'}" stroke-width="${active ? 4 : 3}" stroke-linecap="round" ${active ? '' : 'stroke-dasharray="6 6"'} />`;
            });
        });
    }

    // Nodes.
    let nodeHtml = '';
    rows.forEach((row, r) => {
        row.forEach((node, ni) => {
            const available = reachSet.has(`${r}:${ni}`);
            let state = 'locked';
            if (node.cleared) state = 'cleared';
            else if (available) state = 'available';
            const icon = node.cleared ? '✓' : LOOP_NODE_ICONS[node.type];
            const mapName = (MAPS[node.map] && MAPS[node.map].name) || node.map;
            const label = state === 'available' ? `<div class="loop-node-label">${LOOP_NODE_NAMES[node.type]}<br><span>${mapName}</span></div>` : '';
            const click = available ? `onclick="enterLoopNode(${r}, ${ni})"` : '';
            nodeHtml += `<div class="loop-node loop-node-${node.type} loop-node-${state}" style="left:${cx(node.col) - 30}px; top:${cy(r) - 30}px;" ${click}>
                <span class="loop-node-icon">${icon}</span>${label}</div>`;
        });
    });

    const inner = document.getElementById('loop-map-inner');
    inner.style.width = width + 'px';
    inner.style.height = height + 'px';
    inner.innerHTML = `<svg width="${width}" height="${height}" style="position:absolute; left:0; top:0; pointer-events:none;">${edges}</svg>${nodeHtml}`;

    // Scroll to the current position (bottom on a fresh floor).
    const scroll = document.getElementById('loop-map-scroll');
    requestAnimationFrame(() => {
        const targetRow = run.progressRow < 0 ? 0 : Math.min(totalRows - 1, run.progressRow + 1);
        scroll.scrollTop = Math.max(0, (totalRows - 1 - targetRow) * ROW_H - scroll.clientHeight / 2 + ROW_H);
    });
}

// Leave the map to the Lobby, the run persists and can be resumed from the Looping Rooms card.
function closeLoopMap() {
    document.getElementById('looping-map-screen').style.display = 'none';
    exitToLobby();
}

// Enter a chosen node: fight it (combat/elite/boss) or claim it (treasure).
function enterLoopNode(row, nodeIndex) {
    const run = player.loopingRun;
    if (!run) return;
    const reach = loopReachableNodes();
    if (reach.row !== row || !reach.indices.includes(nodeIndex)) return; // not currently reachable
    const node = run.map.rows[row][nodeIndex];

    if (node.type === 'treasure') {
        // Free reward room, no fight.
        const gems = 40 * run.floor + Math.floor(Math.random() * 40);
        player.gems += gems;
        player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + gems;
        let msg = `🎁 Treasure! +${gems} Gems`;
        if (Math.random() < 0.5) { player.rerollShards += 3; msg += ', +3 Reroll Shards'; }
        node.cleared = true;
        run.progressRow = row;
        run.progressCol = nodeIndex;
        saveGame();
        showNotification(msg, 'success');
        openLoopMap();
        return;
    }

    const isBoss = node.type === 'boss';
    let roomDiff = run.difficulty + row * 0.1 + (node.type === 'elite' ? 0.35 : 0) + (isBoss ? 0.5 : 0);
    roomDiff = Math.round(roomDiff * 10) / 10;

    // Room modifiers = the run's permanent set, plus one extra for Elite rooms.
    const roomMods = run.modifiers.slice();
    if (node.type === 'elite') {
        const extra = loopRollNewModifier(run.floor, roomMods);
        if (extra) roomMods.push(extra);
    }

    run.pendingRow = row;
    run.pendingCol = nodeIndex;
    saveGame();

    document.getElementById('looping-map-screen').style.display = 'none';
    startGame('looping', node.map, {
        loopFloor: run.floor,
        loopRoom: row + 1,
        loopBoss: isBoss,
        difficulty: roomDiff,
        rewardMult: roomDiff,
        portalModifiers: roomMods
    });
}

// Called from endGame when a Looping room is won, mark the node cleared and record progress.
function onLoopRoomWin() {
    const run = player.loopingRun;
    if (!run || run.pendingRow == null) return false;
    const node = run.map.rows[run.pendingRow][run.pendingCol];
    node.cleared = true;
    run.progressRow = run.pendingRow;
    run.progressCol = run.pendingCol;
    const wasBoss = node.type === 'boss';
    run.pendingRow = null;
    run.pendingCol = null;
    saveGame();
    return wasBoss;
}

// Boss cleared, climb a floor: +0.5x difficulty, +1 permanent modifier, fresh random map.
function completeLoopFloor() {
    const run = player.loopingRun;
    if (!run) return;
    run.floor += 1;
    unlockAchievement('pg_looping');
    run.difficulty = Math.round((run.difficulty + 0.5) * 10) / 10;
    const newMod = loopRollNewModifier(run.floor, run.modifiers);
    if (newMod) run.modifiers.push(newMod);
    run.map = generateLoopFloorMap(run.floor);
    run.progressRow = -1;
    run.progressCol = null;
    run.pendingRow = null;
    run.pendingCol = null;
    if (run.floor > (player.records.looping || 0)) player.records.looping = run.floor;
    saveGame();
    const modName = newMod ? (getModifierById(newMod)?.name || 'a modifier') : null;
    showNotification(`⬆️ Floor ${run.floor}! Difficulty ${run.difficulty.toFixed(1)}x${modName ? `, gained "${modName}"` : ''}`, 'success');
    openLoopMap();
}

// A run has ended (defeat), record the floor reached and clear it.
function endLoopingRun() {
    const run = player.loopingRun;
    if (!run) return;
    if (run.floor > (player.records.looping || 0)) player.records.looping = run.floor;
    player.loopingRun = null;
    saveGame();
}

// Helper: Modal for Story Map Selection (unchanged logic, just cleaned up)
function openMapModal(mode) {
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeModalBtn = document.querySelector('#modal-overlay .close-modal');

    modalTitle.innerText = 'SELECT STORY CHAPTER';
    closeModalBtn.innerText = 'CLOSE';
    modalBody.innerHTML = '<div class="grid-container" style="grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));"></div>';
    const grid = modalBody.querySelector('.grid-container');

    let lastUnlockedMapIndex = -1;
    for(let i = 0; i < MAP_UNLOCK_ORDER.length; i++) {
        const mapKey = MAP_UNLOCK_ORDER[i];
        if ((player.storyProgress[mapKey] || 0) >= MAPS[mapKey].acts) {
            lastUnlockedMapIndex = i;
        } else {
            break;
        }
    }
    
    MAP_UNLOCK_ORDER.forEach((mapKey, index) => {
        const mapData = MAPS[mapKey];
        const progress = player.storyProgress[mapKey] || 0;
        const isUnlocked = index <= lastUnlockedMapIndex + 1;
        const isComplete = progress >= mapData.acts;

        const card = document.createElement('div');
        card.className = 'mission-option';
        card.style.opacity = isUnlocked ? '1' : '0.4';
        card.style.cursor = isUnlocked ? 'pointer' : 'not-allowed';
        card.style.textAlign = 'left';
        card.style.padding = '15px';

        let progressText = isComplete 
            ? `<p style="color:#2ecc71;">Completed</p>` 
            : (isUnlocked ? `<p>Act ${progress + 1} / ${mapData.acts}</p>` : `<p style="color:#aaa;">Locked</p>`);

        card.innerHTML = `<h3 style="margin-top:0; margin-bottom:10px;">${mapData.name}</h3>${progressText}`;

        if (isUnlocked) {
            card.onclick = () => {
                closeModal();
                // Pass the selected map to the screen setup
                setupLevelSelectScreen('story', mapKey);
            };
        }
        grid.appendChild(card);
    });

    document.getElementById('modal-overlay').style.display = 'flex';
}

function resetLevelInfoPanel() {
    document.getElementById('level-info-title').innerText = "Select an option";
    document.getElementById('level-info-mode').innerText = "--";
    document.getElementById('level-info-diff').innerText = "--";
    document.getElementById('level-rewards-list').innerHTML = '';
    document.getElementById('level-start-btn').disabled = true;
    
    const canvas = document.getElementById('level-preview-canvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    document.getElementById('level-preview-overlay').innerText = "Select a level to preview";
}

function addRewardBox(container, reward, multiplier = 1.0) {
    const color = RARITY_COLORS[reward.rarity] || '#fff';
    let amountStr = '';
    if (reward.min && reward.max) {
        amountStr = reward.min === reward.max ? `${reward.min}x` : `${reward.min}-${reward.max}x`;
    } else if (reward.min) {
        amountStr = `${reward.min}x`;
    }
    
    const adjustedChance = (reward.chance * multiplier).toFixed(1);

    container.innerHTML += `
        <div class="reward-item-box" style="border-color: ${color}; box-shadow: inset 0 0 10px ${color}20;">
            <div class="reward-item-name" style="color:${color}">${reward.name}</div>
            <div style="font-size:10px; color:#777; margin-top:4px;">${reward.sub || reward.rarity}</div>
            <div class="reward-item-amount">${amountStr}</div>
            <div class="reward-item-chance">${adjustedChance}%</div>
        </div>
    `;
}

function addRewardPill(container, amount, type, subtitle, color) {
    container.innerHTML += `
        <div class="reward-pill" style="border-color: ${color};">
            <div class="reward-chance" style="color:${color}">${amount}</div>
            <div class="reward-amount">${type}</div>
            <div style="font-size:10px; color:#aaa;">${subtitle}</div>
        </div>
    `;
}

function exitLevelSelect() {
    switchTab('lobby');
}

// Updated Map Draw function (Same as before, just ensured target ID matches new HTML)
function drawMapPreview(mapKey, mode = 'story') {
    const canvas = document.getElementById('level-preview-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    // Select Data Source
    const map = (mode === 'raid') ? RAID_MAPS[mapKey] : MAPS[mapKey];
    
    if (!map) return; // Safety check
    
    // Reset Canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    const { w: gameW, h: gameH } = mapSize(map);   // custom map sizes preview at their own shape
    const padding = 50;
    // Portal ends are drawn in their portal's colour instead of the usual green spawn / red exit.
    const portals = mapPortals(map);
    const endsInPortal = {}, startsFromPortal = {};
    portals.forEach(p => { endsInPortal[p.from] = startsFromPortal[p.to] = portalColor(portals, p.to); });
    const scaleX = (canvas.width - padding * 2) / gameW;
    const scaleY = (canvas.height - padding * 2) / gameH;
    const scale = Math.min(scaleX, scaleY);
    
    const offsetX = (canvas.width - (gameW * scale)) / 2;
    const offsetY = (canvas.height - (gameH * scale)) / 2;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Ground: the same generated terrain as the match (see GameEngine.buildTerrain).
    try {
        const fake = { mapData: map, path: map.path || (map.paths && map.paths[0]), worldWidth: gameW, worldHeight: gameH, mapKey: 'preview:' + mode + ':' + mapKey, terrainPaths: GameEngine.prototype.terrainPaths };
        const t = GameEngine.prototype.buildTerrain.call(fake);
        ctx.drawImage(t.canvas, 0, 0, gameW, gameH);
    } catch (e) {
        ctx.fillStyle = "#1e1e1e";
        ctx.fillRect(0, 0, gameW, gameH);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, gameW, gameH);

    // Draw Path
    const paths = map.paths || [map.path];
    
    // Updated Color Logic for Multi-Paths
    const pathColors = ['#27ae60', '#3498db', '#8e44ad', '#f1c40f'];

    paths.forEach((path, index) => {
        // If it's a multi-path map, use the distinct colors. If single, use map definition or grey.
        if (map.paths) {
            ctx.strokeStyle = pathColors[index] || '#95a5a6';
        } else {
            ctx.strokeStyle = map.pathColor || '#95a5a6';
        }

        GameEngine.prototype.drawPathStyled.call(null, ctx, path, ctx.strokeStyle);

        if(path.length > 0) {
            ctx.fillStyle = startsFromPortal[index] || "#2ecc71";
            ctx.beginPath();
            ctx.arc(path[0].x, path[0].y, 30, 0, Math.PI*2);
            ctx.fill();
            ctx.fillStyle = endsInPortal[index] || "#e74c3c";
            ctx.beginPath();
            ctx.arc(path[path.length-1].x, path[path.length-1].y, 30, 0, Math.PI*2);
            ctx.fill();
        }
    });

    ctx.restore();
}

function selectStoryAct(mapKey) {
    const mapData = MAPS[mapKey];
    const progress = player.storyProgress[mapKey] || 0;
    
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    
    modalTitle.innerText = `${mapData.name} - SELECT ACT`;
    modalBody.innerHTML = '<div style="display: flex; flex-wrap: wrap; gap: 15px; justify-content: center;"></div>';
    const container = modalBody.querySelector('div');

    for (let i = 1; i <= mapData.acts; i++) {
        const actButton = document.createElement('button');
        actButton.className = 'nav-btn';
        actButton.innerText = `Act ${i}`;
        
        if (i <= progress + 1) { // Unlocked
            actButton.onclick = () => {
                closeModal();
                startGame('story', mapKey, { act: i });
            };
        } else { // Locked
            actButton.disabled = true;
            actButton.style.opacity = '0.5';
            actButton.style.cursor = 'not-allowed';
        }
        
        if (i <= progress) { actButton.style.background = '#22c55e'; }

        container.appendChild(actButton);
    }
}

/* ================= SETTINGS & EXTRAS ================= */
function openFeedbackForm() {
    window.open('https://docs.google.com/forms/d/e/1FAIpQLSfYo0EBHteG9PitN8iYf0d8EH6KbDInjcFVQx874lr7aEP6TA/viewform?usp=dialog', '_blank');
}

/* ================= REDEEM CODES =================
   To add a new code, just add an entry below, no need to touch redeemCode().
   Declarative rewards:  gems / reroll / shards{rarity:amt} / items{id:amt} / msg
   Custom logic:         apply(player) -> { success, message, type }
   Restricted:           devOnly: true  (only works while DEVMODE is on)
   Index listing:        grants: [itemId]  (for apply() codes, so "Where to get it" can name them)
*/
const SHARD_PACK = { Rare: 20, Epic: 15, Legendary: 10, Mythic: 5 };
const REDEEM_CODES = {
    RELEASE:          { gems: 500,  msg: "Redeemed 500 Gems!" },
    SOEXCITED:        { gems: 1500, msg: "Redeemed 1500 Gems!" },
    ANSWERTHEFORM:    { gems: 1000, msg: "Redeemed 1000 Gems!" },
    THANKTHETESTERS:  { gems: 1000, msg: "Redeemed 1000 Gems!" },
    YEAHIREADTHETIPS: { gems: 1500, msg: "Redeemed 1500 Gems!" },
    BABYSFIRSTPATCH:  { gems: 2000, reroll: 5,  msg: "Redeemed 2000 Gems & 5 Trait Reroll Shards!" },
    INVENTORYTIME:    { gems: 2000, reroll: 15, msg: "Redeemed 2000 Gems & 15 Trait Reroll Shards!" },
    SUKUNACYCLE:      { gems: 3000, reroll: 20, msg: "Redeemed 3000 Gems & 20 Trait Reroll Shards!" },
    IVEWAITED:        { gems: 5000, reroll: 50, msg: "Redeemed 5000 Gems & 50 Trait Reroll Shards!" },
    NEXTUPDATEISJJBA: { gems: 1500, reroll: 15, msg: "Redeemed 1500 Gems & 15 Trait Reroll Shards!" },
    DELAYDELAYDELAY:  { gems: 2500, reroll: 5,  msg: "Redeemed 2500 Gems & 5 Trait Reroll Shards!" },
    NEWYEARNEWME:     { gems: 2026, reroll: 26, shards: { Rare: 50, Epic: 30, Legendary: 15, Mythic: 5 }, msg: "Welcome back! Redeemed 2026 Gems, 26 Reroll Shards & Spirit Shards!" },
    // --- v1.3.1 ---
    WANDERINGUNIT:    { gems: 2500, reroll: 15, items: { halloween_capsule: 2 }, msg: "Something wanders the Soul Society... Redeemed 2500 Gems, 15 Reroll Shards & 2 Christmas Capsules!" },
    PETSINDEX:        { gems: 1500, pets: ['lofi_cat'], msg: "Pets are in the Index now! Redeemed 1500 Gems & Lofi Girl's Cat!" },
    THANKSFORTHEBUGS: { gems: 2000, reroll: 10, msg: "Thanks for reporting! Redeemed 2000 Gems & 10 Reroll Shards!" },
    // --- v1.3.2, the apology. Deliberately the largest payout in the game. ---
    SORRYABOUTTHAT:   { gems: 10000, reroll: 100, shards: { Rare: 100, Epic: 75, Legendary: 40, Mythic: 15, Celestial: 5 }, items: { halloween_capsule: 5, super_lucky_potion: 2 },
                        msg: "Sorry about that. Redeemed 10,000 Gems, 100 Reroll Shards, a pile of Spirit Shards, 5 Capsules & 2 Super Lucky Potions!" },
    SHATTERFIXED:     { gems: 3000, reroll: 25, msg: "Shattering behaves now! Redeemed 3000 Gems & 25 Reroll Shards!" },
    BTD6:             { units: [189], msg: "A monkey drops out of the trees. Redeemed the NINJA MONKEY!" },
    RULESALONE:       { gems: 2500, reroll: 40, items: { trait_luck_potion: 2 }, msg: "Go reroll something. Redeemed 2500 Gems, 40 Reroll Shards & 2 Trait Luck Potions!" },
    FUSIONTIME:       { gems: 3000, reroll: 20, items: { portal_t1: 1 }, msg: "Redeemed 3000 Gems, 20 Reroll Shards & a Tier I Portal!" },
    GOTTACATCHEMALL:  { gems: 2000, items: { halloween_capsule: 3 }, msg: "Redeemed 2000 Gems & 3 Christmas Capsules!" },
    TIMEWELLSPENT:    { gems: 2500, reroll: 15, msg: "Time Chamber update! Redeemed 2500 Gems & 15 Trait Reroll Shards!" },
    CLASHOFTITANS:    { gems: 3000, reroll: 25, shards: { Mythic: 5, Celestial: 2 }, msg: "Dabura VS Mahoraga has arrived! Redeemed 3000 Gems, 25 Reroll Shards & Spirit Shards!" },
    ALMIGHTYKING:     { gems: 3000, reroll: 25, shards: { Mythic: 5, Celestial: 2 }, msg: "The Almighty has arrived! Redeemed 3000 Gems, 25 Reroll Shards & Spirit Shards!" },
    SECRETOFSPIN:     { gems: 3500, reroll: 25, shards: { Mythic: 6, Celestial: 3 }, msg: "The race is on! Redeemed 3500 Gems, 25 Reroll Shards & Spirit Shards!" },
    // --- Steel Ball Run wave ---
    TUSKACT4:         { gems: 4000, reroll: 30, shards: { Mythic: 6, Celestial: 3 }, msg: "ACT 4! Redeemed 4000 Gems, 30 Reroll Shards & Spirit Shards!" },
    GOLDENRECTANGLE:  { gems: 2600, reroll: 20, msg: "A natural, perfect golden rectangle! Redeemed 2600 Gems & 20 Reroll Shards!" },
    HORSERIDER:       { gems: 2200, reroll: 15, msg: "Saddle up! Redeemed 2200 Gems & 15 Reroll Shards!" },
    DOKANOTOKORO:     { gems: 1900, items: { halloween_capsule: 2 }, msg: "Redeemed 1900 Gems & 2 Christmas Capsules!" },
    LOVETRAIN:        { gems: 3000, reroll: 20, shards: { Legendary: 20, Mythic: 4 }, msg: "The Love Train rolls in! Redeemed 3000 Gems, 20 Reroll Shards & Spirit Shards!" },
    // --- Wild West / Pillar Men wave ---
    WILDWESTBANNER:   { gems: 3200, reroll: 20, msg: "Welcome to the Wild West! Redeemed 3200 Gems & 20 Reroll Shards!" },
    ITIPMYHAT:        { gems: 2400, reroll: 15, msg: "Much obliged. Redeemed 2400 Gems & 15 Reroll Shards!" },
    ONESHOTONLY:      { gems: 2800, reroll: 18, shards: { Mythic: 4 }, msg: "It only ever takes one shot. Redeemed 2800 Gems, 18 Reroll Shards & Spirit Shards!" },
    HONORSYSTEM:      { gems: 2000, reroll: 12, msg: "Honor among outlaws. Redeemed 2000 Gems & 12 Reroll Shards!" },
    STONEMASK:        { gems: 2500, reroll: 15, shards: { Mythic: 4 }, msg: "The mask awakens! Redeemed 2500 Gems, 15 Reroll Shards & Spirit Shards!" },
    PILLARMEN:        { gems: 3000, reroll: 20, shards: { Mythic: 5, Celestial: 1 }, msg: "The Pillar Men rise! Redeemed 3000 Gems, 20 Reroll Shards & Spirit Shards!" },
    PERFECTLIFEFORM:  { gems: 4000, reroll: 30, shards: { Celestial: 4 }, msg: "The ultimate lifeform! Redeemed 4000 Gems, 30 Reroll Shards & Celestial Shards!" },
    WAMUUWINDPILLAR:  { gems: 2200, reroll: 12, msg: "Redeemed 2200 Gems & 12 Reroll Shards!" },
    ESIDISIBLAZE:     { gems: 2200, reroll: 12, msg: "Redeemed 2200 Gems & 12 Reroll Shards!" },
    // --- Systems wave ---
    HYPERTRAITS:      { gems: 3500, reroll: 50, msg: "Go beyond! Redeemed 3500 Gems & 50 Reroll Shards!" },
    NOWYOUSEEME:      { gems: 2600, reroll: 15, msg: "Camo spotted! Redeemed 2600 Gems & 15 Reroll Shards!" },
    DEADEYE:          { gems: 2400, reroll: 15, msg: "Draw! Redeemed 2400 Gems & 15 Reroll Shards!" },
    TRAPCARD:         { gems: 2000, items: { halloween_capsule: 2 }, msg: "Redeemed 2000 Gems & 2 Christmas Capsules!" },
    TWENTYFIVEX:      { gems: 3000, reroll: 25, msg: "Redeemed 3000 Gems & 25 Reroll Shards!" },
    SHARDS:       { shards: SHARD_PACK, msg: "Redeemed some Spirit Shards!" },
    SHARDS2:      { shards: SHARD_PACK, msg: "Redeemed some Spirit Shards!" },
    CRAFTINGAWAY: { shards: SHARD_PACK, msg: "Redeemed some Spirit Shards!" },
    SHENRON:      { items: { dragon_ball_7: 1 }, msg: "The 7-Star Dragon Ball has appeared!" },
    SGOTS: { grants: ['gojo_thug_school_skin'], apply: (p) => {
        if (!p.items) p.items = {};
        if ((p.items['gojo_thug_school_skin'] || 0) > 0)
            return { success: false, message: "You already own the Gojo School skin.", type: 'info' };
        p.items['gojo_thug_school_skin'] = 1;
        return { success: true, message: "Redeemed Satoru Gojo Of the School skin!", type: 'success' };
    }},
    DEV12345678900: { devOnly: true, repeatable: true, apply: (p) => devUnlockEverything(p) }
};

function applyRedeemReward(def) {
    if (typeof def.apply === 'function') return def.apply(player);
    if (def.gems) { player.gems += def.gems; player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + def.gems; }
    if (def.reroll) player.rerollShards += def.reroll;
    if (def.shards) for (const [r, a] of Object.entries(def.shards)) player.shards[r] = (player.shards[r] || 0) + a;
    if (def.items) { if (!player.items) player.items = {}; for (const [id, a] of Object.entries(def.items)) player.items[id] = (player.items[id] || 0) + a; }
    if (def.units) def.units.forEach(uid => { const db = getUnitDb(uid); if (db) player.inventory.push(generateUnit(uid)); });
    if (def.currencies) { player.currencies = player.currencies || {}; for (const [id, a] of Object.entries(def.currencies)) player.currencies[id] = (player.currencies[id] || 0) + a; }
    if (def.pets) { if (!player.petInventory) player.petInventory = []; def.pets.forEach(pid => { if (PETS_DB.some(p => p.id === pid) && !player.petInventory.includes(pid)) player.petInventory.push(pid); }); }
    return { success: true, message: def.msg || "Code redeemed!", type: 'success' };
}

function redeemCode() {
    const input = document.getElementById('code-input');
    const code = input.value.toUpperCase().trim();
    if (!code) return;

    if (!player.codesClaimed) player.codesClaimed = []; // safety for old saves
    const def = REDEEM_CODES[code];

    // Repeatable codes (e.g. the dev code) bypass the one-time-claim check.
    if (!(def && def.repeatable) && player.codesClaimed.includes(code)) {
        showNotification("Code already claimed!", 'error');
        return;
    }

    let result = { success: false, message: "Invalid Code", type: 'error' };
    if (def && (!def.devOnly || DEVMODE === true)) {
        result = applyRedeemReward(def);
    }

    showNotification(result.message, result.type);

    if (result.success) {
        if (!def.repeatable) player.codesClaimed.push(code);
        unlockAchievement('gen_redeem_code');
        if (typeof refreshClaimAllBtn === 'function') refreshClaimAllBtn();
        input.value = "";
        saveGame();
        updateUI();
    }
}

const CHANGELOG = [
    {
        version: "v1.4", title: "Super Festive", date: "TBA",
        sections: [
            { name: "Christmas Event", cls: "sec-green", icon: "🎄", items: [
                "🎭 LIMITED EVENT SKINS in the Christmas Shop, 20,000 Candy Canes each: Bandana (Kenjaku (Games)), La Cucaracha (every Kurourushi form), Potential Man (every Megumi form) and Sukuna Blob (Sukuna (Heian)).",
                "🎃 BOOSTERS in the Christmas Shop. The PUMPKIN TOTEM (30,000 Candy Canes): while it's enabled, every 'Christmas Event' unit gets the \"Trick or Treat!\" passive. Every 2 minutes it walks over to another unit in its Range that has it, gets a [Trick] or a [Treat] for 90 seconds (20% of Damage, SPA and Range changes hands), and walks back. The CANDY BAG (5,000 Candy Canes, one per restock, 4 in total): while it's enabled, every unit hits +25% harder in the Christmas Mansion for each bag you own.",
                "🎃 EVENT EQUIPMENT in the Christmas Shop's Others section. JACK O' LANTERN (Celestial, 40,000): attacks Burn, Burns last twice as long, hitting a Burning enemy Detonates the Burn for 2x, and the wearer becomes a Horse Rider (a born rider gets 1.25x Horse Speed instead). TRICK OR TREAT BAG (Mythic, 25,000): the wearer gets the 'Christmas Event' tag, and a Stun on it is passed to an ally in Range (2 minute cooldown). COSTUME (Legendary, 10,000): the wearer gets the 'Christmas Event' tag.",
                "👻 NEW PET: ZERO (Mythic), from Christmas Capsules. Leading The Way: hidden enemies within half its unit's Range can be targeted. Candy Frenzy: +20% Candy Cane gain while it's placed. Once you own Zero, the capsule's pet share goes back to the unit roll.",
                "🍀 NEW POTIONS in the Christmas Shop. LUCKY DROP POTION (2,000): your next 5 completed stages have 25% higher drop odds and +25% currency rewards. ULTRA LUCKY POTION (6,000): 3x luck on summons and traits for an hour, plus 35% higher drop odds and +30% currency (Candy Canes from Mansion waves too) for that hour. Both stack with the other luck potions.",
                "🎃 This update is the Halloween update and the Christmas update fused into one. The Halloween update ran so late it was almost Christmas, so the whole event got dressed for the holidays instead.",
                "❄️ Everything is dressed for Christmas: red and green colours, a candy cane wordmark, snow falling over the lobby and a snowy Christmas Mansion.",
                "The Summer Sun event has ended. Summer Portals and Capsules can't be earned from the event any more, but any you still have work exactly as before, and Portals still open onto Summer Beach.",
                "🎄 THE CHRISTMAS SHOP, behind a button under Urahara. Click it and the whole shop swaps over to event stock paid for in Candy Canes; click again to go back. Its 🍬 General section sells Christmas Capsules, Trait Reroll Shards, luck potions and Legendary / Mythic / Celestial Spirit Shards, with per-cycle limits that reset on the same 2-hour restock as the rest of the shop. Urahara's Friendly Discount is a Gems deal and doesn't apply. Its Evolutions, Skins and Others sections are waiting on the event items themselves.",
                "Clearing a Portal now pays 🍬 Candy Canes instead of a Capsule and a new Portal: 500 for Tier I, 750 for II, 1,000 for III, 1,500 for IV, 2,000 for V and 3,000 for the Secret Portal, which still has its chance at a Secret pet. Day 5 of the Daily Login is 1,000 Candy Canes instead of a Tier I Portal.",
                "Everywhere else that gave out Capsules now gives 🎄 CHRISTMAS CAPSULES instead: Urahara's Shop (🧪 Consumables, 2,500 Gems, 3 per cycle), Day 6 of the Daily Login, every 3rd boss floor of Looping Rooms, and every code that included Capsules. The old ones are now called Summer Capsules so you can tell them apart.",
                "NEW EVENT: THE CHRISTMAS EVENT. The Events tab now leads into the 👻 CHRISTMAS MANSION, an endless stage. There's no last wave: the run always ends in defeat, and you keep everything you earned along the way.",
                "The Christmas Mansion is too big for one screen, so it scrolls in both directions. Its two routes cut through each other's rooms by portal.",
                "🍬 CANDY CANES, the Christmas Event's own currency. Every wave you clear in the Christmas Mansion pays Candy Canes, and each wave pays 1% more than the last: 101 on Wave 1, 128 on Wave 25, 164 on Wave 50, 270 on Wave 100. It's saved as you earn it, and it's listed in the Inventory's Currency tab.",
                "🎄 CHRISTMAS CAPSULES: every 10 waves you clear in the Christmas Mansion has a 25% chance to drop one. Open them from the Inventory's Capsules tab for Candy Canes (50 to 500, big amounts rarer), a Christmas Pet or a Christmas Unit.",
                "🃏 CHRISTMAS MANSION CARDS: every 10 waves, 3 cards fold out and you keep one. No wave can start for 15 seconds while they're out (game speed doesn't shorten it), then waves carry on and the cards wait until you pick. If you fall behind, hands queue up and come one at a time.",
                "16 cards across 4 rarities. COMMON cards are pure buffs (Empower, Pace Setting, Reaching). RARE cards trade a stat for +15% Candy Canes (Weaken, Slowing, Blinding). LEGENDARY cards bend the rules for more (Fragile, Confused, Decaying, Chaos, Burnout, Unfocused). MYTHICAL cards let the mansion fight back for the most (Haunted, Ritual, Reversal, Overwhelmed). Taking a card again makes it stronger.",
                "Every card also carries a TAG: a random challenge modifier of the same rarity (Common = Easy, Rare = Medium, Legendary = Hard, Mythical = Nightmare), e.g. Chaos (Splitting). Take the card, take the modifier. The cards you've taken, your total Candy Cane Gain and your active modifiers sit under the wave counter.",
                "🎄 SANTA CLAUS: every 50 waves, the mansion's boss joins the wave with 10 health bars and the Wandering Boss health bar across the top of the screen. It drops nothing. It's only there to end your run.",
                "Like Infinite, the Christmas Mansion sends a Boss every 10 waves, and enemies keep getting tougher past Wave 60.",
                "The Events screen shows your Candy Canes, your Christmas Capsules, how the payouts work and your best Christmas Mansion run. The results screen after a run shows the Candy Canes and Capsules it earned."
            ]},
            { name: "Settings", cls: "sec-blue", icon: "⚙️", items: [
                "Every on/off setting is now a proper TOGGLE SWITCH instead of a checkbox, and each new setting has a one-line explanation under its name.",
                "GHOST PLACEMENTS (off by default): aim a unit you can't afford yet and click the map, and a 👻 ghost holds that spot. The moment you have the money it deploys itself right on the ghost. Ghosts queue in the order you placed them, so a cheap ghost never jumps the line and spends what you were saving for the big one, and a ring around the next one fills as you save up. Click a ghost to remove it; aim the same unit again to move it.",
                "CHAOS SPAWNING (on by default): enemies spawn twice as fast and arrive packed together. Every enemy in the wave still comes, just all at once. Turn it off for the old pacing.",
                "TRAIT REROLL SPEED: run Auto Reroll at 1x, 2x, 3x, 5x or 10x, or pick SIMULATE UNTIL AUTOSTOP to roll instantly until you hit a trait on your stop list. The stop list is checked after every single roll, so even 10x can never roll past a trait you wanted. Simulate refuses to start if nothing on your stop list can roll on that unit, so it can't quietly burn every shard you own.",
                "DMG NUMBER ABBREVIATION: Scientific (1.23M, the default and how it's always looked) or Standard (1,234,567). Switches instantly, even for numbers already on screen.",
                "QUICK LOADER (off by default): loading screens take half as long.",
                "ALLOW JUMPSCARES (on by default).",
                "Some settings are now SLIDERS instead of on/off. The first is UI SCALE, under Display: make the menus anywhere from 0.5x to 2x their normal size. Matches aren't affected, they already fit the window on their own.",
                "The difficulty multiplier now tops out at 5x instead of 25x.",
                "COMPLEX BACKGROUNDS (on by default), under Display: maps have ground, rocks and grass, and paths have depth. Turn it off to go back to the original flat, single-colour maps.",
                "HOLD TO CLAIM EVERY CODE, under Redeem a Code: hold it down and it types in and redeems every code from the Update Log you haven't claimed yet, about one a second, newest first. Let go (or slide off) to stop. It shows how many are left."
            ]},

            { name: "Interface", cls: "sec-green", icon: "🎨", items: [
                "🏆 NEW: a Tier List in the Index. DPS, Support and Farm tabs, META down to D, up to five evolved units per tier. Hover a unit to see why it sits where it does, click it to open its page.",
                "The Christmas Shop's Candy Cane buy buttons are red to match the rest of the event (they were still Halloween orange).",
                "Normal passives now get the same clean card as Obtained Passives: a tinted box in the passive's own colour, a coloured title, and breathing room between entries, under their own 📜 PASSIVES heading. Traits, gear, pets and gimmicks all use the same card in their own colour, in the passives menu and the Team / Upgrade preview alike.",
                "INFLICTED STATUSES: every unit's passives menu now opens its kit with a 🎯 Inflicted Statuses box showing exactly what its attacks apply on every hit, with durations and strengths (e.g. Slow 30% · 2.5s). Hover a status for what it does. Works for every unit already in the game.",
                "Two new Inventory tabs. CURRENCY lists every currency you're holding, Gems, Reroll Shards, each rarity of Spirit Shards and event currencies like Candy Canes, with what it's for and where to get more. EVOLUTION holds the items units evolve with, and each one lists exactly which evolution it's for.",
                "Kars (Perfect Lifeform)'s 'Life over Living' counter is now a bar on his unit panel, showing how many Bleeding hits are left and which form they unlock next. It was completely hidden before.",
                "Evolutions that cost an item now show the item's name in the cost, not its internal id.",
                "Ultron (Unyeilding)'s summons now wait for you to choose where they go. Pick one from the Machine menu, then click anywhere free inside his Range. Nothing is spent until it's built.",
                "The lobby now scrolls when it's too tall for the window, instead of cutting off its top and bottom.",
                "🎮 HANDHELD SUPPORT: the game now plays on touch screens and with a controller (made for the AYN Thor, works on phones, tablets and gamepads too).",
                "Touch: drag big maps to look around, drag windows by their title bar, and the unit popup shrinks to fit small screens. Matches get on-screen Pause and Phone buttons, and the Coconut, Subway and Timing minigames get touch buttons.",
                "Controller: the left stick moves an on-screen cursor, the D-pad jumps it to the nearest button, A clicks (hold A to drag) and B goes back. Y upgrades the selected unit, X sells it, Start pauses, LB opens the phone, RB starts the next wave and Back opens the unit manager. The right stick scrolls lists and big maps.",
                "📲 PLAY ANYWHERE: Anime Ascenders now has its own website at cullen-h.github.io/AnimeAscenders. Open it once, choose Add to Home screen and it installs like an app. It saves every image for offline play the first time it's opened on Wi-Fi. Move your progress over with the save code in Settings.",
                "💾 SAVE SAFETY: having the game open in two places at once (the app and a browser tab, or a copy left in the background) could make the older copy save over your progress, which looked like a wiped save. The game now checks before every save and loads the newest save instead of overwriting it. It also asks your device to keep its data, keeps a backup copy it offers back if your save ever goes missing, and warns you if a save fails.",
                "🎮 HANDHELD CONTROLS, ROUND 2: things a mouse did that a touch screen or controller couldn't. Hold the Upgrade button (or hold Y) to turn auto-upgrade on or off. Double-tap a unit card (or press A on it twice) to lock it. Upgrade every unit at once with the new ⇈ button in matches, or RT on a controller. On the Tier List, tap a unit once to read why it's in that tier and tap again to open its page (with a controller, just point the cursor at it).",
                "📐 SMALL SCREEN FIXES: in the Team menu, picking a unit no longer squeezes the five slots off the edges of the screen. When there isn't room, the unit's details move above the slots instead. In the Play menu, START no longer gets pushed off the bottom corner, and the difficulty box has room to show its number.",
                "Evolving a unit that's in your team no longer takes it out. The evolved unit stays in the same slot, keeps that slot's equipment and pet, and replaces the old unit in your saved team presets too.",
                "📱 The phone shrinks to fit short screens, so its top and bottom are no longer cut off on handhelds.",
                "⬇ UPDATES: the installed app now always checks for a newer version instead of reusing its saved copy for a while, and if you have the game open when an update comes out, an \"Update ready\" button appears at the top. Tap it to load the new version. After an update loads, a small \"Game updated\" notice pops up once at the bottom; tap it to see what's new.",
                "🎮 KEY HINTS MATCH YOUR CONTROLS: with a controller, the key badges show its buttons instead of keyboard keys (Upgrade shows Y, Sell shows X), and the phone and minigame instructions name the buttons to press. On a touch screen, the keyboard-only badges (the 1-5 on unit slots, T and X on the unit menu) are hidden and the instructions say what to tap. With a keyboard nothing changes."
            ]},

            { name: "New Mechanics", cls: "sec-purple", icon: "✨", items: [
                "Behind the scenes: a PASSIVE INDEX of every passive in the game, plus a way for a unit to copy a single passive from another. Nothing uses it yet. It's groundwork for future evolutions and reworks, and Yuta's and Chrollo's own copying hasn't changed.",
                "Fusion is no longer limited to two units. Any number of units can now be fused at once, and the result inherits every one of their loadouts. The existing two-unit Clash fusions are unchanged.",
                "🥷 THE NINJA MONKEY, a Celestial from the code BTD6. It THROWS things instead of hitting an area: every shot is a real object that flies across the map, damages each enemy it passes through, and disappears once it has pierced enough of them. It upgrades along three paths under Bloons crosspath rules, master ONE to Tier 5 and take up to 2 in ONE other, and every single upgrade unlocks a passive. On its own it's weak for a Celestial; the upgrades are the point.",
                "SHURIKEN path: more shurikens per throw (1, then 2, 5, and finally 16 fanned out in every direction) and far more pierce. SABOTAGE path: Confuse, Reveal, a permanent Shadow Clone you can upgrade and sell, and a map-wide slow that upgrades into Grand Sabotage. BOMB path: shots that steer to their targets, caltrops dropped on the track, stuns, and bombs stuck to the toughest enemy that go off two seconds later.",
                "The Ninja Monkey's slot places THREE of them, each upgraded separately, and the slot shows a counter of how many are out. Paragon needs a Tier 5 on each path at once and a single monkey can only master one path, so three of them is what makes it reachable. Any unit can opt into this with maxPlacements.",
                "🌑 THE ASCENDED SHADOW. Get a Tier 5 Ninja Monkey out on EACH of the three paths at once and the Paragon ability FUSES every Ninja Monkey on the field into one. It is a real fusion, so it inherits all of their Traits, Equipment and Pets at once, stacked (three different pets means it carries all three, and a shared trait comes through once per monkey), and its stats are built from theirs: their Damage combined, the fastest attack speed among them and the longest Range. It throws 16 seeking shots that pierce 10, slows everything in range by 60%, stacks Talismans that detonate together, and splits off a copy of itself every 15s.",
                "New status: 👁️ REVEALED. A camouflaged enemy is pulled into the open for 5s, and while it is Revealed every unit can target it, including ones that cannot normally see camo. Revealed enemies are drawn solid with a gold outline instead of faded.",
                "New trap type: ATTACHED TRAPS. Instead of sitting on the ground, these stick to a single enemy and ride along with it until their fuse runs out. If that enemy dies first, the trap hops to the nearest one. The Ninja Monkey's Sticky and Master Bombs are the first to use it.",
                "RESURRECTION: a unit that is shattered, or would have been, comes straight back instead, with every bar, stack, boost and summon it had, as if it never left. Only a shatter triggers it, never a sale. Everything that reacts to a unit being shattered still fires, because it technically was.",
                "New status: 🚫 ANTI-HEALING. The enemy can't regenerate while it lasts (3s by default), and afterwards it's immune to Anti-Healing for twice as long. Doesn't stack.",
                "🐾 GRIMMJOW has the same SONIDO dodge Ulquiorra does and a PESQUISA that only reaches a quarter of his range. While any Ichigo is in range, both of them gain +30% Damage and attack 20% faster. CLAW IT OUT upgrades what his attacks inflict. They already apply Bleed, and once something nearby is Bleeding they apply Hemorrhage as well, and once something nearby is Hemorrhaging they apply Divine Bleed too.",
                "GRIMMJOW (PANTERA) counts his attacks. Every 5th one is a SONIC SCREECH that hits everything in range, Stuns, and lands two extra times. Every 10th also throws ten claws that deal a fifth of a hit each. [GRIND] gives every unit around him with the Transformation tag +20% Damage, and every unit with the Resurreccion tag +30%. DESGARRON lasts sixty seconds and gives him +50% Damage, 20% faster attacks, +30% Range, two extra hits, one more shield broken per hit, and Divine Bleed on everything he hits.",
                "A stunned unit is now marked as stunned. It gets a spinning dashed ring and a countdown showing how long is left. Until now there was no way to tell a stun-locked tower apart from one that was just performing badly.",
                "🦇 ULQUIORRA comes in three forms. Each of them gives every Arrancar and Hollow unit in range ARRANCAR'S HIERRO, which makes debuffs 25% shorter. Each of them also dodges Stuns with SONIDO and attacks 20% faster for a minute afterwards. PESQUISA reveals anything that comes within half their range, camouflaged or not.",
                "ULQUIORRA (RESURRECCION) can charge. HOLLOW REIATSU Stuns him where he stands and builds +5% Damage every second you hold it. How long you held it decides what the next attack becomes. Under five seconds it is a BALA, between five and ten it is a CERO, and past ten seconds it is a CERO OSCURAS, a 95 Cone that applies Black Flames, Stun and Vulnerable. REGENERATION also makes being Stunned worth something, since he gains +3% Damage every half second while stunned and uses all of it on his first attack afterwards.",
                "ULQUIORRA (SEGUNDO) throws the LANZA DEL RELAMPAGO on every thirtieth attack. The spear explodes where it lands, dealing 65% of his Damage to whatever it hit and 20% of that to everything else in the blast. LATIGO Confuses and then Grabs the first enemy that escapes his Range.",
                "Projectiles can now burst into an area where they make contact, instead of only damaging whatever they hit directly.",
                "💀 SANS and ❤️ FRISK are here from Undertale, and they both work differently from the rest of the roster.",
                "Anything that tries to Stun SANS misses, and he teleports somewhere else nearby instead. His Circle attacks leave a BONE ZONE behind that only damages enemies while they are MOVING through it, so anything being held still inside one takes nothing. SANS (KARMA) runs through a fixed cycle of six attacks that you do not get to pick from. It starts with a cheap Bone Zone and runs through Gaster Blaster, 'Dunked On', Mercy Kill and 'Care for a dog?' before ending on a free Blaster Circle that hits everything in range.",
                "Every one of those attacks costs [STAMINA], and sleeping is the only thing that refills it. If the bar empties he falls into [Resting...] until it is full again. While he is resting he cannot attack, his turn is skipped and he cannot be woken early, but every ally in range attacks 20% faster. Killing the same enemy repeatedly pays stamina back for the streak, and having a Villain nearby makes the whole thing cheaper.",
                "FRISK is deliberately weak to start with. It levels up during a match, from LV 1 to LV 20, and its Damage is MULTIPLIED by that level, so at LV 20 it hits for twenty times what it did at LV 1. Getting there is slow, because the first level costs ten EXP and the last costs 49,999. Every critical hit records a [SAVE], and holding one lets it survive the next shatter.",
                "FRISK (LV 20) gets an [INVENTORY] of eight loadouts, each unlocked by reaching its level, and the one equipped decides how it attacks. They run from Stick & Bandage at LV 1 up to Real Knife & The Locket at LV 20, which swings a 90 Cone for +45% Damage and applies Bleed, Hemorrhage and Divine Bleed.",
                "🦌 NOELLE and 🐦 BERDLY finish the party off. Noelle's spells are all cold. [ICESHOCK] Freezes what it hits and [SLEEPMIST] puts enemies to sleep without killing them. NOELLE (ICE MAGE) also gets a [FREEZINGZONE], which stops her attacking and freezes anything that stays inside it for five seconds. She deals 20% more damage to anything already Frozen, and when you place her she wanders over to the nearest ally before settling down.",
                "BERDLY throws [ELECTRICSPEAR], which Stuns and breaks an extra shield, and [TWISTER], which drops a storm on the nearest enemy anywhere on the map. BERDLY (ELECTRIC BIRD) also gets [STRAIGHTS], which fires five bolts along a cone on top of the attack, and [SHORTOUT]. He lands a critical hit 99% of the time for 110% damage, and any attack that fails to crit makes his crits permanently 10% stronger.",
                "There is one spell Noelle does not know. It sits in her menu from the moment she evolves with no description, and it cannot be cast. The only thing that unlocks it is Kris' [COMMAND], and using [COMMAND] on her is the one case where it does not hand out [PROCEED]. What the spell does is not written down anywhere.",
                "💙 KRIS, SUSIE and RALSEI join the Christmas Event, and each one has an evolution you buy with Candy Canes. They are built to be fielded together and none of them does much on their own.",
                "KRIS opens a [DARK FOUNTAIN] where he stands, and that zone is what switches the rest of the party on. A Lightner or Darkner standing inside it has its later passives available, and loses them as soon as it steps out. Only one fountain can exist at a time, it follows Kris around, and it closes if he leaves the field. He also takes the Party Commander role from whoever had it.",
                "KRIS (VESSEL) levels up during a match from his own kills, and his [COMMAND] puts an ally into the turn order. Using it on an INNOCENT ally gives them something far worse instead, and that is the last time it can be used. Before that happens you can keep using it, and anything it has already handed out is kept.",
                "SUSIE fights on TP and starts with [RUDE BUSTER]. SUSIE (DRAGON) has six spells, including [SCYTHE-MARE], which hits everything in range, [BETTERHEAL], which puts everything into buffing one ally, and [BESTBUDDY], which throws traps onto the track instead of attacking. Her critical hits inflict CHAOS.",
                "RALSEI is the support of the group. [PACIFY] puts enemies to sleep without killing them, and [HEALPRAYER] buffs one ally and protects them from every stun and debuff. RALSEI (PRINCE) also gets [DUALHEAL] for two allies at once, [FIRESHOCK], which leaves the ground burning, and a one-use [REVIVESONG] that brings a shattered ally back. If he is shattered he leaves a PILE OF FLUFF behind, which disappears when he is placed again.",
                "There is a new TURN-BASED tag. Units carrying it fight in an order, earliest placed first, and only the one whose turn it is can attack. Once it does, the next unit in line has to wait out that unit's attack speed, so a slow member holds everyone up. A unit that cannot act, because nothing is in range or because it is stunned or asleep, passes its turn on rather than blocking the units behind it. Every member of the order gives all of them +15% Damage.",
                "There are also new LIGHTNER and DARKNER tags. Both are always part of the Turn-Based order whether or not their sheet lists the tag, and both can lead it. One of them becomes the PARTY COMMANDER. A passive can claim the role, and if nothing claims it the first unit in the order takes it. If the commander is lost, whoever is next is promoted.",
                "The PARTY COMMANDER has a 50% chance to [ACT] instead of attacking, which still uses up its turn. Flex gives +20% Damage, Hold Breath gives -20% SPA and Squint gives +20% Range, each for 15s. Acting the same way again resets the 15s rather than adding another 20%. It can also call a [GIGA-ACT], which pulls every Lightner and Darkner on the field in with it. Giga-Flex, XDance and BreathAll each pay 7.5% per ally taking part, and Giga-Flirt?! confuses every enemy on the map for 2s per ally.",
                "Some units now fight on TENSION POINTS. TP builds up from attacking, with a kill paying the most and a hit that failed to kill paying less, and it is spent on [MAGIC] spells chosen from a menu. Whichever spell is picked stays picked and changes how the unit attacks until you choose a different one, and it pays its cost every time the unit attacks. If the unit runs out of TP it drops back to its plain [ATTACK], which is the only thing that builds TP back up.",
                "Some attacks are not meant to kill. They land in full but can never take an enemy's last point of health, and anything spared this way has SPARED shown over it.",
                "There are two new kinds of tracker on the unit panel, next to the bars. A state chip shows which of something is currently true, like which form Kars is standing in, and a small dial shows a short countdown without taking up a whole row. Any unit can use either.",
                "Aizen VS Yhwach's 'Immortal VS Almighty' now shows its 60s countdown as a dial, with a chip saying how many Reiatsu Dragons are in range for it to eat. If that chip says NONE the dial turns red and warns you that it is about to shatter him instead. The mechanic was always working, but there was no way to see it coming.",
                "New status: 💤 SLEEPING. The enemy nods off and stands completely still, by default for 3s, but every application rolls its own length anywhere from half to one and a half times that, so it can end early or run long. It is NOT a Stun: stun immunity doesn't block it and passives that hunt Stunned enemies ignore it. Other statuses still land on top and keep ticking while it sleeps.",
                "New status: 🎲 CHAOS. Rolls one random non-damaging status and applies that instead, out of Stun, Freeze, Slow, Confused, Blinded, Grabbed, Sleeping, Revealed, Scanned, Vulnerable, Anti-Healing and Betrayal. The roll does not check immunities, so using Chaos on an enemy that cannot be given whatever came up will do nothing.",
                "New status: 🔪 BETRAYAL. Does nothing while the enemy lives. Kill it within 20s and it turns on its own side: an identical Track Summon appears where it fell, with that enemy's MAX health, and walks back up the track damaging everything it touches. Mark something huge and you get a very strong ally out of it.",
                "New status: 🐛 INFESTATION. A weaker Poison that stacks, draining 1% of the target's MAX health per second per stack. Hit 10 stacks and it HATCHES: the enemy instantly takes 20% of the caster's CURRENT Damage and every stack is cleared. One 5s timer for the whole thing, refreshed by each new stack.",
                "New status: ☢️ ATOMIZED. Does nothing while the enemy lives. If it dies Atomized, it breaks down into a damage zone on the spot that hits everything inside for 10% of that enemy's MAX health every second, for 3 seconds. Lasts forever and doesn't stack.",
                "The SECRET rarity now sits above Celestial and below Ascender, and from this update event units can be Secret too.",
                "🌀 PORTAL PATHS: a path can now end in a portal. Enemies that reach it vanish and come out of the linked portal somewhere else on the map, then carry on down that path. Your units still target whoever is furthest along the WHOLE route, portals included.",
                "Maps can now be any size. A bigger map either shows whole on screen, just drawn smaller, or scrolls. A scrolling map now scrolls up and down as well as sideways. Use the mouse wheel for up and down, Shift and the wheel for sideways, click and drag in any direction, or the arrow keys.",
                "Maps with several portals colour-code them: each IN portal matches the colour of the OUT portal it leads to.",
                "🤖 ULTRON joins the Christmas Event, and he is the first unit who buys his own summons. He reaches further than almost anything in the game and misses a quarter of his swings, and a miss leaves him Stunned for three seconds. He also hates company. Every unit with the Hero tag in his range loses 20% of its Damage, and he gains +30% for each one of them standing there.",
                "⚙️ ULTRON (UNYEILDING) runs on MACHINE POINTS. Every attack made inside his range, including his own, adds 1% to a [Reconstruction] bar, and a full bar empties into one stack of [MACHINES]. His [MACHINES] are spent from a menu on four summons: a Mechanical Husk for 1, an Advanced Husk for 3, a Splitting Husk for 5 and a Machine Factory for 20. Every summon of his own in range is worth +10% Damage to him.",
                "The economy pays for itself through its own losses. RECYCLING gives him +25% [Reconstruction] whenever one of his machines breaks in his range, and his machines are built to break. A Mechanical Husk lasts five attacks, the other two last ten, and a Splitting Husk leaves three more husks behind when it goes.",
                "His machines are also what happens to him. HIVE MIND moves any Stun landed on him onto one of his summons instead, and SELF LOVE hands each summon in range a quarter of any debuff he is given, so with four of them standing with him the debuff does not reach him. TRUE ADAMANTIUM SHELL refuses the first attempt to shatter or sell him, once per match.",
                "A MACHINE FACTORY is a second summoner that never attacks and never defends itself. Its [Manufacturing] bar fills by one for every stack of [MACHINES] Ultron earns, and at five it builds a Mechanical Husk in Ultron's range. It wears out after building ten of them.",
                "Every husk is MINDLESS. It cannot attack until another ally in its range has attacked, and it can never go first, so a field of husks on its own does nothing without something real standing in it. They also crowd each other up. A Mechanical Husk gains +5% Damage for every other one in range, and an Advanced or Splitting Husk gains +10%."
            ]},

            { name: "Balance", cls: "sec-gold", icon: "⚖️", items: [
                "UNRETRACTABLE (Legendary Hyper Trait) was far stronger than intended: +200% Money Gain dwarfed Unfathomable's +35% for the first twenty-odd waves. It is now +100% Money Gain, and the gain falls 4% per wave instead of 3%. It still opens bigger than Unfathomable, and now falls behind sooner.",
                "🎄 CHRISTMAS CAPSULES drop far more often and pay out units far more often. The Christmas Mansion's drop is 25% every 10 waves (was 5%), and a capsule is a unit 30% of the time (was 15%). Until the Christmas pets are out, the pet roll gives a unit instead of Candy Canes, so for now it's 65%.",
                "Which Christmas unit you get now depends on its rarity: Legendary 45%, Mythic 30%, Celestial 18%, Secret 7%, split evenly inside each rarity. Before, Alucard was exactly as likely as Kris. A unit's info page shows its exact chance per capsule.",
                "Every evolution item in the Christmas Shop costs about half as much: 12,000, 15,000 or 25,000 Candy Canes (were 25,000, 30,000 and 45,000). The full set drops from 510,000 to 257,000.",
                "The STANDARD UPGRADE PATH (every unit without its own) gave 270x Damage at max level, while Ascenders' own paths give around 20x, so ordinary units outgrew them. It's now +50%, +100%, +150%, +200%, +120%: about 50x at max. Range, SPA and AOE upgrades are unchanged.",
                "SPA BUFFS NOW HAVE A FLOOR. However many stack, a unit attacks at most 5x faster than its own SPA (-80%), the same limit penalties already had in the other direction. Naoya (Vengeful)'s \"I TOLD YOU.\" used to stack his SPA down to 0.01.",
                "Yhwach (Soul King)'s 9 Years now stops at +100% Range. It used to grow past 3,500.",
                "SECRET units hit 50% harder (Alucard, Alucard (Level Zero), Ainz (Momon), Ainz (Overlord), Cid Kagenou, Cid Kagenou (ATOMIC)), so the tier sits above Celestial instead of below it.",
                "Units far ahead of the rest of their rarity have lower base Damage: The Doodle 200 → 158, Killua (Godspeed) 150 → 99, Kashimo 60 → 36, Kashimo (Mythical Beast Amber) 120 → 60, Mahito (Modulo) 725 → 363, Megumi (Culling) 80 → 40, Yoruichi (Shunkō) 200 → 148, Esidisi (Blaze Pillar) 210 → 150, Kars (Light Pillar) 200 → 100, Kars (Perfect Lifeform) 620 → 310, Ascended Shadow 900 → 450, Grimmjow (Pantera) 340 → 170, Junpei 145 → 73.",
                "POISON now stacks at most 4 times (20% of max HP per second) and does half damage to Bosses. It used to stack forever, so a unit that applied it every hit could take 125% of a boss's health every second.",
                "Mahito's Transfiguration bonuses (Idle Transfiguration, and Mahito (Modulo)'s Understanding Like No Other) count at most 20 stacks, and at most 6 on Mahito (Modulo). Enemies still collect stacks forever.",
                "Kars (Perfect Lifeform)'s [Cold Blood] stops at 20 stacks (+160% Damage). It used to reach 300+ in half a minute.",
                "Blades Upon Blades (Kars, Kars (Light Pillar)) stops at -50% SPA, still enough to keep [Shining] lit.",
                "Ascended Shadow throws 8 shurikens per attack instead of 16.",
                "Ichigo (Hero)'s The Mask now stops at +300% Damage (30 stacks). It had no cap, so on a long boss fight he grew forever.",
                "[Black Flash!]'s chance still climbs +5% with every Black Flash, but now stops at 40%. It used to keep climbing until every attack was a Black Flash.",
                "The Steel Ball Run and Pillar Men upgrade paths gave 71x to 80x Damage at max, far past the standard path's new 50x. Their last upgrade is now +180% Damage (was +300%), or +215% (was +350%) on the forms that had the bigger one, for about 50x and 56x. Johnny (Act 4) is an Ascender and keeps his.",
                "To make up for it, the Steel Ball Run units that fell behind have higher base Damage: Diego 105 → 169, Diego (Timelines) 320 → 640, Gyro 180 → 360, Gyro (Ball Breaker) 480 → 814, Johnny (Act 1) 150 → 300, Johnny (Act 2) 300 → 600, Johnny (Act 3) 420 → 700, Funny (D4C) 180 → 360, Funny (D4C:LT) 460 → 920.",
                "Kurourushi grows much faster. CONSUME is ready every 30s instead of 60s, Infestation HATCHES at 5 stacks instead of 10, and [Insect Boons] fills +10% of the [SWARMING] bar per hatch instead of +2.5%. [GROWTH] used to take half an hour to get anywhere.",
                "Ainz (Overlord)'s [MANA] now always refills at 1.5% of its maximum a second, and still at 5% after three seconds without attacking. Fully upgraded he attacks about every 3 seconds, so the old rule almost never let him make mana mid-fight.",
                "EMPEROR (Celestial Hyper Trait)'s Unbroken Streak now stops at 10 stacks (+100% Crit Chance, +100% Crit Damage). On a unit that always crits, like Pocoloco, the streak never broke and Crit Damage grew every hit for the whole match.",
                "Yoruichi (Cat)'s Black Cat Luck now pays 20% of her Damage per wave (was 50%). Fully upgraded she was earning about $3,400 a wave, nearly double Mr. Krabs, while still fighting.",
                "Fuzzy Dice's Jackpot now banks +1x for every 6 rolled (was +6x). It averaged about 8x farm money; it now averages about 4x.",
                "Dabura VS Mahoraga (Clash)'s Brawl Between Divine Beings now stops at 40 kills (+100% Damage). It had no cap.",
                "Mini Curry's Greatest Shooter Of All Time now stops at 20 stacks (+200% Damage). Long-range units almost never killed in the near half, so it never reset.",
                "Killua (Godspeed) 99 → 75 and Yoruichi (Shunkō) 148 → 115 base Damage. Both were still far ahead of the other Mythics after the last pass.",
                "🎄 Christmas Mansion cards: Fragile now gives +15% Candy Canes (was +35%), since a team that never sells lost nothing for it, and Unfocused gives +10% (was +20%, more than Weaken for a far smaller penalty).",
                "UNFATHOMABLE (Legendary Hyper Trait)'s Compounding Interest now stops at +100% (40 waves). In the endless Christmas Mansion it reached 8x by wave 200.",
                "👁️ HIDDEN ENEMIES are easier to answer. They show up from wave 18, but until now nothing below Mythic could see them. These can now see Camouflaged enemies:",
                "BYAKUGAN (Legendary equipment): whoever wears it can see Camouflaged enemies.",
                "SIX EYES (Celestial equipment): whoever wears it can see Camouflaged enemies, not just Gojo (Strongest). Gojo keeps his guaranteed on-kill effect.",
                "SHARINGAN (Legendary equipment): sees Camouflaged enemies within half of its wearer's Range.",
                "Gyro (Ball Breaker)'s Right Eye: Scan now also Reveals every Camouflaged enemy in his Range (5s), so the whole team can hit them.",
                "Yhwach (A) and Yhwach (Soul King) can see Camouflaged enemies (The Almighty).",
                "Kars (Light Pillar)'s [Shining] range now shows Camouflaged enemies to every unit while they stand in it.",
                "♾️ INFINITE got a shake-up. Every 10 waves you now pick 1 of 3 cards, the same cards as the Christmas Mansion. Each card's % gain raises your Infinite rewards for the rest of the run instead of Candy Canes, and each card brings its modifier with it. (Fast Forward skips the picks.)",
                "Infinite milestone rewards grow as you climb: every 25 waves pays (wave ÷ 25)x the Gems and Shards, so wave 50 pays double and wave 100 pays 4x, and the Reroll Shards grow the same way (1 at wave 25, 2 at 50, 4 at 100).",
                "Later maps paid the same Infinite Gems as Planet Namek. Infinite Gems per milestone are now 60-600 on Joestar Mansion, 70-700 on Cape Canaveral, 80-800 on Soul Society and 90-900 on Steel Ball Run.",
                "Infinite gets harder in steps: clearing wave 25 adds a random easy Portal modifier for the rest of the run, wave 50 a medium one, wave 75 a hard one and wave 100 a nightmare one.",
                "Infinite THEMED WAVES: every 5th wave that isn't a Boss wave is all one kind of enemy, a Tank Wave, Shield Wave, Resistant Wave, Hidden Wave or Stalker Rush, picked from the kinds already unlocked by that wave.",
                "New Infinite achievements: Still Climbing (wave 75), Triple Digits (wave 100), Past The Stars (wave 150) and Truly Infinite (wave 200).",
            ]},

            { name: "Fixes", cls: "sec-red", icon: "🛠️", items: [
                "Kashimo and Kashimo (Mythical Beast Amber)'s Conduit (2x on Stunned enemies) and 'Is this a player?' (1.5x on a first hit) multiplied together for every enemy one attack hit, so the 8th stunned enemy in a swing took up to 256x. Each enemy now gets its own bonus, as the descriptions say.",
                "Hiding the unit bar in a match (F, or the arrow) left the speed button, Next Wave and the unit panel floating where the bar used to be. They now drop down with it.",
                "Claiming a Quick or Daily quest didn't update the list: the quest kept showing CLAIM until you switched tabs. It now updates the moment you claim.",
                "The KRUSTY KRAB HAT froze the match the moment its wearer had The Bob in range (or The Bob wore it himself). It now works as described: the wearer hands 25% of its Damage to The Bob. On The Bob himself it does nothing.",
                "Killua (Godspeed)'s Wish Girl POWER let you pick the unit to sacrifice but never the unit to receive the boost: the second pick was thrown away the instant it was asked for. Both picks now work, and you can't pick the same unit for both.",
                "Units with the Warlord Hyper Trait showed HALF their real price on the match bar and then silently refused to place when you only had that much. The price shown, the price checked and the price paid are now the same number everywhere.",
                "Clicking Urahara's slot let you place him by hand, even though the hotkey correctly refused ('Brilliant Scientist' means he only deploys himself on Wave 5). Clicking a slot and pressing its number now go through the exact same check.",
                "Pressing 1-5 in a match now actually highlights the slot you picked on the match bar.",
                "Pressing EXIT on the results screen no longer throws an error in the background.",
                "Self-shatter abilities (Kashimo's Mythical Beast Amber, Culling Games, True Soul, Rage, Will to Fight) were being treated as a SALE: they paid out the unit's sell value, and passives that react to a shatter (Johnny's 'Arigato, Gyro...', the Naoya line, Soul King's All-Knowing) never saw them. They're now real shatters, worth $0, and everything reacts to them.",
                "PERFORMANCE: floating damage numbers had no ceiling. A piercing volley into a packed track makes one number per enemy per shot, so a few Ninja Monkeys firing at once piled up thousands of them and the frame rate collapsed (measured at 3,419 numbers, 67ms a frame, about 15 FPS). At most 120 float at once now, and the same frame takes 2ms. Damage is completely unaffected, it just stops labelling every single hit once the screen is already full, and labels return as the old ones fade.",
                "Stacking enough penalties on one unit could drag its Damage past zero and turn it NEGATIVE, at which point its attacks HEALED the enemies they hit. No matter how many debuffs pile up, from Christmas Mansion cards, portal modifiers or passives, a unit now always keeps at least 20% of its own Damage and Range and never attacks more than 80% slower than its own speed. Buffs are not capped, and a negative damage figure from any source is now refused outright.",
                "Secret equipment paid only 50 Gems as a Collection reward, less than a Rare. Secret equipment now pays 1,800 and Secret units 1,750.",
                "The 'World Traveler' achievement (Complete every Story map) could never unlock, because it also wanted the Summer Beach event stage cleared as if it were a Story map. It now only counts real Story maps, so if you've already cleared them all it unlocks as soon as you load in."
            ]}
        ]
    },
    {
        version: "v1.3.2", title: "Sorry About That", date: "September 22nd, 2026",
        sections: [
            { name: "Highlights", cls: "sec-gold", icon: "⭐", items: [
                "A hotfix, and an apology. v1.3.1 went out with shattering still broken in a way I missed, a Johnny quest that genuinely could not be completed, a Hyper Trait that was worse than having no trait, and a filter menu that hid the four rarest traits in the game.",
                "Every one of these was found and reported by players, not by me. Redeem <b>SORRYABOUTTHAT</b> below, it's the biggest apology code the game has handed out.",
                "If you've been stuck on 'The Secret Of Spin' Act 4, try it again. It should pop now."
            ]},

            { name: "Shattering", cls: "sec-red", icon: "💥", items: [
                "SHATTERING IS FIXED. A shattered unit could still be placed again by pressing its number key (1-5), even though clicking the same slot correctly refused. Slot clicks were checking what was true when the slot was last drawn, while the hotkeys checked live state, so the two could disagree the moment anything removed a unit without redrawing the bar.",
                "Any unit leaving the field now redraws the slot bar no matter how it left, and both the click and the hotkey read live state. They can no longer disagree.",
                "Aizen VS Yhwach's 'Immortal VS Almighty' was consuming a Reiatsu Dragon by hiding it rather than shattering it, which is one of the ways a slot could end up in that broken state. It now shatters it properly, so every 'on shatter' effect sees it."
            ]},

            { name: "Johnny's Quest", cls: "sec-blue", icon: "🌀", items: [
                "'Lose Gyro (Ball Breaker) within Johnny's range' now counts SELLING him, not only shattering him. Selling is the obvious way to 'lose' a unit and it was never being counted, which is why the task could be attempted 30+ times and never move.",
                "The range check now accepts Johnny's live position OR the spot he was placed on. Johnny is a Horse Rider, so he's usually somewhere out on his lap when you go to sell Gyro, and a lap in progress could quietly eat the trigger even when you did everything right.",
                "The task text now says so explicitly, and existing saves pick up the new wording without losing progress.",
                "This is on top of the v1.3.1 fix for Valentine's Menger Sponge Rule and Sukuna's Binding Vows, which were deleting Gyro instead of shattering him. All three routes now count."
            ]},

            { name: "Traits", cls: "sec-purple", icon: "🧬", items: [
                "ETHNARCH reworked. It was losing 25% Damage for every ally standing in its range, with no floor, so on any real team it landed well below having no trait at all, despite being a Celestial Hyper Trait. It now loses 10% per rival, floored at -50%, and if it truly rules alone (no rivals in range) it gains +50% Damage and -15% SPA on top of its +175%.",
                "'Warlard' is now spelled WARLORD. Units that already rolled it are renamed automatically, and so is anything sitting in your auto-reroll stop list.",
                "AUTO REROLL FILTERS were missing the entire ASCENDER tier. Unique, Monarch, Glitched and Ruler, the four rarest traits in the game, were the only ones you could not tell auto-reroll to stop on. The menu was written before Hyper Traits existed and was never updated.",
                "The filter now lists everything Legendary and above from BOTH pools, split into NORMAL and 🔶 HYPER sections, and tells you which pool the unit you're rerolling actually draws from, so it's clear why a non-ascended unit will never roll a Monarch."
            ]},

            { name: "Codes", cls: "sec-purple", icon: "🎁", codes: [
                "SORRYABOUTTHAT", "SHATTERFIXED", "RULESALONE"
            ] }
        ]
    },
    {
        version: "v1.3.1", title: "New Year, New Me", date: "September 18th, 2026",
        sections: [
            { name: "Highlights", cls: "sec-gold", icon: "⭐", items: [
                "A patch for v1.3, built almost entirely out of what you sent in. Keep the reports coming, the feedback form is one tap away in Settings now (and Clippy will offer it to you once).",
                "A brand new enemy type, the WANDERING BOSS, and the first Wandering Unit: Yhwach himself, haunting the Soul Society. Beat every one of his phases and he's yours, which finally answers 'how do I obtain Yhwach'.",
                "Pets have their own tab in the Index, Ichigo (Hero)'s Vastolorde transformation fires on every kind of shatter, and the Johnny quests that were getting stuck now count."
            ]},

            { name: "Wandering Bosses", cls: "sec-red", icon: "👁", items: [
                "WANDERING BOSS is a new enemy type, about 10x stronger than a normal Boss, and it is EXTREMELY rare. It represents a WANDERING UNIT, a unit from the roster who is not guaranteed to appear on any one stage. When one shows up it takes a final wave OF ITS OWN, one past the stage's normal limit.",
                "Wandering Bosses have a big health bar pinned to the top of the screen and wear the art of the unit they represent, so you always know exactly who wandered in.",
                "They fight in PHASES. Their first bar is 10x a Boss's health; when it runs out they heal, but only to 9x, then 8x, and so on down. Every time a phase dies they are stunned for 1s, so there's a window to reload.",
                "First Wandering Unit: UNEVOLVED YHWACH. He can appear on any Soul Society story stage and the Blood War - Soul Society raid, with a 10% chance the moment you're about to win. Put his last phase down and he DROPS as a unit, on top of the stage's normal rewards. Letting him walk into your base just costs a life, you still win the stage, but you don't get him.",
                "The Bestiary has a full write-up, the Index's 'Where to get it' for Yhwach points at him, and there's a new Milestone achievement, 'Not Guaranteed', for the first time you finish one off."
            ]},

            { name: "Interface", cls: "sec-green", icon: "🎨", items: [
                "PETS TAB in the Index: every pet, sorted by rarity, with its passives, exclusivity rules, whether you own it, and where to get it (Capsules, Secret Portals, or a code).",
                "FEEDBACK PROMPT: after the tutorial (or on your next launch if you've already done it), Clippy asks once whether you'd like to fill out the update feedback form. Say no and he'll tell you it lives in Settings → Submit Feedback. He won't ask again.",
                "Fixed the ⭐ level counter above units: the number was being drawn on top of the star, so it was unreadable. It's now one clean label with an outline. (Reported by a player, thank you.)",
                "Fixed unit icons turning pixelated when the browser is zoomed in or out. The battlefield now renders at your screen's real pixel density and unit art is filtered instead of nearest-neighbour scaled, so it stays crisp at any zoom. (Also reported, also thank you.)"
            ]},

            { name: "Balance & Fixes", cls: "sec-red", icon: "🛠️", items: [
                "Ichigo (Hero)'s Vastolorde passive (\"If you aren't willing to assert your strength...\") now triggers on EVERY way a unit can leave the field. Fusing two units, Funny's Menger Sponge Rule, Sukuna's Binding Vows and Soul Sell were all removing units without telling him. Losing a stock, selling and shattering already worked.",
                "Johnny's 'G-gyro..?' quest task (Lose Gyro (Ball Breaker) within Johnny's range) now counts when Gyro is shattered by Funny Valentine's Menger Sponge Rule or by Sukuna's Binding Vows. Both were deleting the unit outright instead of shattering it, so no 'on shatter' passive in the game saw it happen, not the quest, not Ichigo, not Pochita, not the Naoya line. (Reported, thank you.)",
                "All of Johnny's other quest hooks (laps, Golden Ratio hits, the SPIN pact, Bullet Holes, wormholes) were audited and are wired to the right events.",
                "A unit that refuses to be shattered (The Will to Protect, Rika, a still-human Ichigo) now also refuses a Binding Vow, instead of the vow binding anyway with nothing sacrificed."
            ]},

            { name: "Codes", cls: "sec-purple", icon: "🎁", codes: [
                "WANDERINGUNIT", "PETSINDEX", "THANKSFORTHEBUGS"
            ] }
        ]
    },
    {
        version: "v1.3", title: "New Year, New Me", date: "September 15th, 2026",
        sections: [
            { name: "Highlights", cls: "sec-gold", icon: "⭐", items: [
                "The biggest update the game has ever had. Everything below is new in v1.3.",
                "Three new story maps and a new kind of stage, capped by STEEL BALL RUN, a nine-Act race across America.",
                "Over thirty new units, including three ASCENDERS with signature mechanics no other unit has: Gojo, Ichigo (Hero), and Johnny Joestar.",
                "Whole new systems to build around: Fusion, Pets, Multi-Path Upgrades, Hyper Traits, Traps, Crit, and Horse Riders that ride around the map instead of standing still.",
                "A complete visual rebuild. Navigation is a phone now, summoning has a proper cutscene, and every menu was redrawn.",
                "Scroll down for the full picture, or just grab the codes at the bottom and go play."
            ]},

            { name: "New Maps & Modes", cls: "sec-blue", icon: "🗺️", items: [
                "STEEL BALL RUN, a 9-Act cross-country story map with two winding routes and far steeper health scaling than anything before it. Its Acts drop the whole SBR roster.",
                "JOESTAR MANSION, a winding dual-path mansion, and SOUL SOCIETY, plus Cape Canaveral and the Soul Society raid, 'Blood War - Soul Society'.",
                "UNIQUE STAGES, a new kind of stage built around one gimmick instead of a wave ladder, each with its own unlock requirement and rules. Preview one before committing to see its gimmick, difficulty, a sketch of the map, and every reward. First in: the STEEL BALL RUN ROUTE, the entire course drawn at once, about 3.7 screens wide, which you drag or arrow-key along.",
                "LOOPING ROOMS, a Slay-the-Spire-style climb. Each floor is a randomly generated branching map you pick through node by node, ⚔️ Combat, ☠️ Elite and 🎁 Treasure rooms up to a 👑 Boss. Every floor adds +0.5x difficulty and a permanent modifier, a Capsule drops every 3rd floor, and the whole run saves so you can leave and resume. Only a defeat ends it.",
                "EVENTS, opened from the Lobby, starting with Summer Sun on the Summer Beach map.",
                "NIGHTMARE CHALLENGE, a brutal third challenge tier with four Hard/Nightmare modifiers and top-tier rewards.",
                "INFINITE MODE FAST FORWARD, a ⏩ button that simulates ahead to a target wave or 'Until Failure'. It really simulates every wave in between, so your run stays honest, and you can cancel any time to resume live.",
                "The TIME CHAMBER is no longer an AFK gem drip. Pick any Story or Raid stage you've cleared and it plays that stage in the background for its real rewards, drops and pity included. Each run takes 2x your fastest clear of that stage, so idling is always slower than playing.",
                "Difficulty can be dialled up to 25x on any stage, with rewards scaling 1:1."
            ]},

            { name: "Ascenders", cls: "sec-gold", icon: "🌟", items: [
                "ASCENDER is a rarity above Celestial. An Ascender has an overwhelming passive kit, an ASCENDER BOOST that buffs every ally sharing a tag while it sits in team slot 1, and a GIMMICK, a mechanic no other unit in the game has.",
                "GOJO (STRONGEST) leads with raw dominance, a High bar, Hollow Purple orbs, and a passive list long enough to need its own scroll.",
                "ICHIGO (HERO)'s gimmick is MULTI-PATH UPGRADES. Instead of one upgrade track he has three, ⚔️ Soul Reaper (speed & range), 👹 Hollow (raw damage), and 🕊️ Horn of Salvation (balanced). Bloons-style rules: master ONE path completely, then take up to 2 upgrades in ONE other. The third stays locked, so every build is a real choice, and mastering a path visibly transforms him. Each path hands out its own passives at the 2nd, 4th and 5th upgrade: Soul Reaper builds toward Flashstep Mastery and Bankai: Tensa Zangetsu, Hollow toward The King and His Horse and a one-way Vastolorde transformation with its own Cero Beam, and Horn of Salvation toward The Will to Protect and a three-move Getsuga Jūjisho / Gran Rey Cero / Cero Creciente cycle.",
                "JOHNNY (ACT 4)'s gimmick is the ROUNDABOUT PATH. His SPIN bar is ammunition, not a meter, every shot costs SPIN and he cannot fire without it. Run it dry and that's Overuse: SPIN comes back 25% slower for 3s, and Tusk uses the opening to break off and hunt on his own. His Stand, Tusk, fights alongside him, inherits his stars and gear, and stays locked to his upgrade level for the whole match.",
                "ASCENDER QUESTS unlock them, and can now be CHAINS. Each stage has its own requirements and its own evolution, shown as a stepper so you can see the whole road ahead. Johnny's 'The Secret Of Spin' runs four stages from a man who cannot walk all the way to Tusk Act 4.",
                "An Ascender can be ascended using any earlier form in its line, not just the one its quest consumed."
            ]},

            { name: "New Units", cls: "sec-blue", icon: "🆕", items: [
                "STEEL BALL RUN: Pocoloco → (Hey Ya!), a crit engine running on absurd luck. Diego → (Timelines), a MULTI-PATH Celestial where committing to one timeline closes the other for good. Gyro → (Ball Breaker), the original SPIN bar unit. Johnny → Acts 1-4 with Tusk alongside him. Funny (D4C) → (D4C:LT), a clone engine whose every clone rolls a role that rewrites how it fights.",
                "THE PILLAR MEN: Stone Pillar is a piece of scenery that farms $185 a wave and holds one Stone Mask, a single use that permanently makes any unit on the field [Vampiric]. It then evolves into your choice of Wamuu (wind), Esidisi (blaze), or Kars (light). Kars goes furthest, all the way to KARS (PERFECT LIFEFORM), who cycles through Mammalia → Aves → Reptilia → Amphibia and, only once all four are spent, [Perfect]. You keep every mode's passives, and you never leave Perfect.",
                "BLEACH: the Ichigo line through Fullbring Bankai and Dual Blade, the Yhwach line to Soul King, Aizen (TYBW), the Yoruichi line from cat to Raijū Senkei, Rukia, Urahara (Shop Keeper), and Reiatsu Dragons.",
                "JUJUTSU KAISEN: the Megumi line (a full Slow → Bleed → Stun → Confuse → Poison chain), Ryu (Granite Blast) → (Dessert), Naoya → (Top Speed) → (Vengeful), Nanami (Parade), and more.",
                "JOJO: the Joseph line from Young through Hermit Purple to Old, and Gappy (JoJolion) → (Go Beyond), a SECRET unit found in Capsules.",
                "DRAGON BALL: Gohan (Kid), Vegeta, and Goku (Black).",
                "FUSION UNITS: Ryu VS Yuta (Clash), Dabura VS Mahoraga (Clash), and Aizen VS Yhwach (Clash), each made by combining two specific units on the field."
            ]},

            { name: "New Systems: Fusion, Pets & Gear", cls: "sec-purple", icon: "⚔️", items: [
                "FUSION combines two units on the field into one much stronger unit, shattering both originals. Fusions inherit the Traits, Equipment AND Pets of both parents, and they all stack, so fusing two double-trait units gives you four traits. Clash Fusions attack constantly whether or not they have a target, and each fusion combines its parents' stats its own way.",
                "PETS are a second equippable slot alongside Equipment. Rare and Epic pets have one passive, Legendary two, Mythic and above three or more. They range from Lofi Girl's Cat and the Annoying Goose up to Mini Curry, Pochita, Fuzzy Dice, and the SECRET Mini Mahoraga and Zygarde Core hidden in the rarest Portals.",
                "New EQUIPMENT across every rarity, including the Wild West set: Boot Spur and Lasso (Legendary), the Cowboy Hat and Rango (Mythic), and THE PEACEMAKER, which marks enemies entering range with Deadeye and runs an HONOR bar from -100 to 100 that swings randomly on every Deadeye kill. Below zero it buys Damage, above zero it buys attack speed.",
                "Equipment can be locked to a specific unit OR to a TAG, so gear opens up to anything wearing the right tag rather than one hard-coded unit.",
                "SKINS can target more than one unit, so earning one applies it to every eligible form, Aizen's 'Dead Stare' covering him all the way through his TYBW form, and Kars' animated 'Ultimate Being' (a Joestar Mansion Act 6 drop) covering every Pillar form. Several are animated, and fusions of skinned units get their own animated form.",
                "SOUL CANDY CANES, a new consumable type: pick a unit, choose how many to feed, and watch the levels tick up live."
            ]},

            { name: "Progression", cls: "sec-gold", icon: "📈", items: [
                "ASCENSION+ : after maxing a unit's 5 gold stars, feed it up to 10 more duplicates for red stars. Fill all 10 for +35% to ALL stats. Ascending inherits the fodder's own star count, so feeding a highly-ascended duplicate into a low-star unit is never wasted.",
                "HYPER TRAITS: fully ascend a unit (5 gold stars AND all 10 red stars) and its rerolls switch to an entirely new trait pool that goes a whole rarity further, up to ASCENDER. Hyper Traits work like normal traits and replace whatever you had, except every one carries an extra PASSIVE alongside its stats. 22 of them, from Strength and Speed up to Khan, Monarch, Glitched and Ruler.",
                "TRAIT REROLL PITY, tracked per unit: guaranteed Legendary by 50 rolls, Mythic by 175, Celestial by 500.",
                "ACHIEVEMENTS, sorted into General, Milestones, Progression and References, with a gold pop-up the moment you earn one. Includes cheeky reference achievements for pulling off specific unit interactions.",
                "PLAYER STATS under Settings → Information: playtime, gems earned, enemies defeated, total summons, matches played, highest Infinite wave, and your most placed units.",
                "A first-launch TUTORIAL you actually play. Clippy 📎 rings the real button and waits for you to tap it, so by the end you have opened the phone and every menu yourself rather than reading past them. Skip or finish and he drops you on Settings with the replay button highlighted, so it is never lost."
            ]},

            { name: "Combat Mechanics", cls: "sec-red", icon: "💥", items: [
                "HORSE RIDERS are MOVING TOWERS. Place two or more and they link into a circuit and gallop around it forever, fighting the whole way. They have a fourth stat, HORSE SPEED, and a Collision Zone so they can't overlap.",
                "TRAPS, a summon that never moves, follows or picks a target, it just waits for something to walk in. A DMG TRAP fires once per enemy it catches; a DMG/TICK TRAP covers an AOE and damages everything inside it every tick. Because they never target, traps hit camouflaged enemies without any special help.",
                "CAMOUFLAGE: Hidden and Stalker enemies (plus Super and Ultra tiers) cannot be TARGETED unless a unit can see camouflage, and Stalkers are faster on top. They're still hit normally by anything that doesn't pick a target, splash, auras, tick damage, traps and Domains, so they're a targeting problem, not an invulnerability.",
                "CRIT CHANCE & CRIT DAMAGE, two new stats. Crit only shows on a unit's card once something has actually granted it.",
                "New statuses: 🎯 Deadeye (the marking unit does nothing for 5s, then 3x forever), 🕶️ Blinded, 🩸 Divine Bleed, 🎯 Vulnerable, 🫧 Bubbled, 🎞️ Framed, ✋ Grabbed, 🌀 Spin, ♾️ Infinite Spin, 🔍 Scanned and 🦠 Decay. All browsable in the Index.",
                "TAG GIMMICKS: some tags carry a mechanic every unit wearing them inherits, like Horse Rider, Pillarmen, Perfect and Vampire.",
                "SPECIAL BARS: units can carry more than one at once. Johnny keeps his SPIN bar and gains an Honor bar the moment The Peacemaker goes on him.",
                "OBTAINED PASSIVES: a passive gained mid-match gets its own section in the passive menu, saying where it came from, so it's never confused with the unit's printed kit.",
                "UNIT SIZE, a hidden visual stat some passives change mid-match. It affects nothing but how large the unit is drawn."
            ]},

            { name: "Summoning & Shop", cls: "sec-cyan", icon: "🎰", items: [
                "Reworked summon menu: one focused banner at a time with a Characters / Equipment toggle, animated video banners, and a dramatic summon cutscene where a charging portal teases your best pull before the reveal.",
                "A 'Rates & Details' popup showing exact pull odds and the full featured pools, plus a horizontal pity bar tracking your progress to a guaranteed Celestial.",
                "SECRET rarity for items, pets and equipment, sitting above Celestial. A Secret is never advertised on the banner that drops it and pity will never hand it over, it only appears if you open the full odds. The Inverted Spear Of Heaven is the first.",
                "URAHARA'S SHOP, split into a 🎲 Randomized rotation that refreshes every 2 hours (and only ever offers units from stages you've cleared) plus three always-available sections: 🔮 Guaranteed Shards, 🧪 Guaranteed Consumables and 🎭 Skins.",
                "DAILY LOGIN, a 7-day cycle in the Shop escalating to a big Day 7 prize. Miss a day and you pick up where you left off.",
                "PORTALS & CAPSULES: Portals launch a stage loaded with difficulty Modifiers across 6 tiers including a rare Secret tier. Finishing one always grants a Capsule and a chance at an equal-or-better Portal. Capsules can be opened in bulk, up to 100 at once, and every Modifier is browsable in the Index."
            ]},

            { name: "Interface", cls: "sec-green", icon: "🎨", items: [
                "Navigation is a PHONE. Tap 📱 Menu (or press P) and every menu is its own app, with customizable icons. Mid-match only Games and Settings stay usable so you can't accidentally abandon a run, with a 'Return to Match' button to jump back in.",
                "A HOVER GLOSSARY: ability and passive text links its own key terms, so you can hover any Status Effect, Mechanic, AOE type or Copy Technique for an instant explanation. Passives that reference another passive on the same unit link straight to it, highlighted in amber.",
                "The INDEX now covers Units, Items, Equipment, Traits, Status Effects, Mechanics, AOE Types, Copy Techniques, Modifiers, Grades and a Bestiary. Every entry shows WHERE TO GET IT, worked out live from the drop tables and banner pools so it can never go stale.",
                "SPOILERS: pick any series or story arc in Settings and every unit from it gets censored on sight, name, art, passives, tags and evolutions all sealed. It only changes what you're SHOWN, hidden units still summon, place, upgrade and fight exactly as before. 'Reveal anyway' peeks at one for the session.",
                "Unit cards show a live DPS counter, and DMG/SPA/RNG show a green + or red − when running above or below base. Click the stat row for the exact numbers. Farm units show 💰/WAVE instead of meaningless DMG/SPA.",
                "Big numbers are shortened everywhere: exact below 1,000, then 1.30M / 4.50B / 1.20T, rolling into scientific notation past that.",
                "Every menu redesigned: Lobby, Upgrade (a three-column pick-preview-choose flow), Team, Quests, Inventory, Crafting, Fusion, Shop, results screens and this Update Log. Click any code below to copy it.",
                "Minigames now play INSIDE the phone with a proper header and an in-phone game-over card showing your Score and Best, and your high scores save."
            ]},

            { name: "Balance & Fixes", cls: "sec-red", icon: "🛠️", items: [
                "Fixed a major stun bug: units that stunned themselves or an ally (Gojo's Purple, Maki's 'Dodge this...') were being stunned PERMANENTLY. Stuns now count down and wear off normally.",
                "A pile of passives that did nothing now actually work: Yuta's 'Katana Infusion Training', Sukuna (Shibuya)'s 'Until I Say', Mahito (Modulo)'s 'Soul Reawakening', Rika's 'Special Grade Spirit', Itachi (Reanimated)'s 'Mangekyō', and Rukia's 'Icy' / 'Pure Ice'.",
                "Fixed Gojo (Strongest)'s 'For real..!' buff dropping early, and 'The Sukuna Raid' firing on a normal sell instead of only on a real shatter.",
                "Summons now inherit their summoner's Equipment and Pet, not just its Trait. Yuta's Rika, Sukuna's Uraume and Maki's Mai were all spawning with empty gear slots.",
                "Abilities with a requirement stay hidden until you can actually use them, instead of showing a button that just errors. Passives that explicitly aren't manual abilities no longer generate a button by mistake.",
                "Fixed Doodle Bob's infinite damage exploit, his damage now scales with live clone count.",
                "The game keeps running while you're tabbed out instead of freezing, catching up in small fixed steps so enemies never teleport into your base.",
                "The DPS counter is throttled instead of recalculating every frame, which was causing noticeable lag in busy fights.",
                "The difficulty Multiplier defaults to each stage's own base value instead of carrying over from the last stage, fixing the buggy multiplier on Raids and Challenges.",
                "Finishing a match now closes every mid-match menu instead of leaving them stranded on top of the results screen.",
                "In-game notifications now appear on every screen, the Settings menu scrolls, MAX summons count toward records, challenge modifiers survive starting from level select, and the match-stats breakdown opens above the end screen instead of behind it.",
                "Ichigo (Fullbring Bankai) and (Dual Blade) had their damage toned down so they no longer dwarf Ascender Gojo. Higaruma now drops from Shinjuku Showdown (Story, Act 5) instead of the Ruined Shinjuku raid."
            ]},

            { name: "Codes", cls: "sec-purple", icon: "🎁", codes: [
                "NEWYEARNEWME", "FUSIONTIME", "GOTTACATCHEMALL", "TIMEWELLSPENT", "CLASHOFTITANS", "ALMIGHTYKING", "SECRETOFSPIN",
                "TUSKACT4", "GOLDENRECTANGLE", "HORSERIDER", "DOKANOTOKORO", "LOVETRAIN",
                "WILDWESTBANNER", "ITIPMYHAT", "ONESHOTONLY", "HONORSYSTEM",
                "STONEMASK", "PILLARMEN", "PERFECTLIFEFORM", "WAMUUWINDPILLAR", "ESIDISIBLAZE",
                "HYPERTRAITS", "NOWYOUSEEME", "DEADEYE", "TRAPCARD", "TWENTYFIVEX"
            ] }
        ]
    },
    {
        version: "v1.2", title: "JJK & Crafting/Inventory", date: "March 18th, 2026",
        sections: [
            { name: "Highlights", cls: "sec-gold", icon: "⭐", items: [
                "Jujutsu Kaisen is here! Check out the new Story Maps, Units, and more!",
                "Mahito (Modulo), Geto/Kenjaku, Gojo, Yuta/Rika, Maki/Mai, Higaruma, Todo, Choso, and Kashimo! (Total of 9 new units!)",
                "New rarity added: Ascender",
                "Ascender units have an overwhelming amount of passives and an 'Ascender' boost that boosts units on the team with the same tag as the boost.",
                "Form responses have been WIPED, allowing new responses to be made."
            ]},
            { name: "New Features & Content", cls: "sec-green", icon: "⚙️", items: [
                "Inventory System", "Crafting System", "Totems (Buff Items)", "Skins (Purely Cosmetic)",
                "Ascender Rarity", "New Units", "New Story Map", "New Raid Map",
                "Image support for unit sprites (No more emojis)", "Starting Game Speed Option",
                "Updated index with more detailed info on units, equipment, and items",
                "Updated unit preview to show more stats and info",
                "Unit popup now shows more info and has a nicer design",
                "New summoner unit style", "And much more!"
            ]},
            { name: "Bug Fixes", cls: "sec-red", icon: "🐛", items: [
                "Stage Pity & Dropping Fixed", "Fixed some typos and UI issues"
            ]},
            { name: "Balance Patches", cls: "sec-blue", icon: "⚖️", items: [
                "(Sorry for nerfing legendary Aizen (Please take this instead))",
                "All units have been given +1 upgrade to make up for the new units being added at higher rarities.",
                "Buffed Itachi (Reanimated): Damage: 90 → 145. Range: 220 → 250.",
                "Buffed Aizen (Traitor): Cost 1050 → 550.",
                "Buffed Aizen (Hogyoku): Cost 1200 → 675. Damage: 200 → 350.",
                "Buffed Gogeta (Angel): Range: 120 → 150.",
                "Buffed Vegito (Ki Blade): SPA: 6s → 4.5s. Cost 3000 → 1500.",
                "Added new passives to Sukuna (Heian)",
                "Reworked Yuji (Modulo): Added new passives and adjusted stats.",
                "Added a new evolution to Mahito (Perfection)"
            ]},
            { name: "Codes", cls: "sec-purple", icon: "🎁", codes: [
                "INVENTORYTIME", "CRAFTINGAWAY", "SGOTS", "SUKUNACYCLE", "IVEWAITED", "NEXTUPDATEISJJBA", "SHENRON", "DELAYDELAYDELAY"
            ]}
        ]
    },
    {
        version: "v1.1", title: "Patch", date: "March 3rd, 2026",
        sections: [
            { name: "Highlights", cls: "sec-gold", icon: "⭐", items: [
                "Baby's first patch 🥰",
                "Form responses have been WIPED, allowing new responses to be made. Please use this feature more often!"
            ]},
            { name: "Bug Fixes", cls: "sec-red", icon: "🐛", items: [
                "Fixed game crashing upon finishing a stage. (Credit to: 'Baby, I'm preying on you tonight...' and 'Nanami 7:3')",
                "Fixed quests incorrectly showing the level name. (Pretty sure...) (Credit: 'DYLAN BORDELON')",
                "Fixed swapping menu tabs too fast soft-locking the game. (Credit: 'Me! I found it!')"
            ]},
            { name: "Balance Patches", cls: "sec-blue", icon: "⚖️", items: [
                "Nerfed & Buffed Legendary Aizen → Slightly Decreased Range & Full AOE to Cone AOE. Decreased SPA by 2s. (Credit to: 'Preston Lambeth (SGOTS)')"
            ]},
            { name: "Codes", cls: "sec-purple", icon: "🎁", codes: ["BABYSFIRSTPATCH"] }
        ]
    },
    {
        version: "v1.0", title: "Release", date: "March 2nd, 2026",
        sections: [
            { name: "Highlights", cls: "sec-gold", icon: "⭐", items: [
                "The Game has released!",
                "5 Story Maps with 7 Stories, and 4 Raid Maps, and more!",
                "There are units to collect, equipment to farm, and upgrades to unlock!",
                "(Total of 66 units and 19 equipments.)",
                "Index and a lot other stuff",
                "A WHOLE lot of stuff man",
                "Progress saves! You don't have to worry about losing anything."
            ]},
            { name: "Codes", cls: "sec-purple", icon: "🎁", codes: [
                "RELEASE", "[Secret Code in Loading Screen]", "SOEXCITED", "ANSWERTHEFORM", "SHARDS", "SHARDS2", "THANKTHETESTERS"
            ]}
        ]
    }
];

/* ================= HOLD TO CLAIM EVERY CODE =================
   Holding the button types the next unclaimed code into the box and redeems it, about one a
   second, through the normal redeemCode(), so every claim is recorded exactly like a typed one.
   "Every code" means every code printed in the Update Log above, newest first, so a new code is
   picked up the moment it's added to a log. Codes that aren't in any log (the loading-screen tip
   secret, the dev code) are never auto-filled. */
const CLAIM_ALL_INTERVAL_MS = 1000;

function claimableCodes() {
    const claimed = new Set(player.codesClaimed || []);
    const out = [];
    CHANGELOG.forEach(v => v.sections.forEach(sec => (sec.codes || []).forEach(code => {
        const def = REDEEM_CODES[code];
        if (!def || def.repeatable || (def.devOnly && DEVMODE !== true)) return;
        if (claimed.has(code) || out.includes(code)) return;
        out.push(code);
    })));
    return out;
}

function refreshClaimAllBtn() {
    const btn = document.getElementById('claim-all-codes-btn');
    if (!btn) return;
    const left = claimableCodes().length;
    btn.disabled = left === 0;
    btn.innerText = left ? `⏩ Hold to Claim Every Code (${left} left)` : '✓ Every code claimed';
}

(function initClaimAllCodes() {
    const btn = document.getElementById('claim-all-codes-btn');
    if (!btn) return;
    /* Driven by a timer rather than requestAnimationFrame: claiming is an action, and a window
       that's occluded or not painting would otherwise freeze it mid-hold. The fill is cosmetic. */
    let timer = 0, cycleStart = 0, tried = null;
    const setFill = p => btn.style.setProperty('--hold', p);
    const stop = () => { if (timer) clearInterval(timer); timer = 0; setFill(0); };
    const claimNext = () => {
        const code = claimableCodes().find(c => !tried.has(c));
        if (!code) return false;
        tried.add(code);   // never retried within one hold, so a code that fails can't loop forever
        document.getElementById('code-input').value = code;
        redeemCode();
        return true;
    };
    const tick = () => {
        const now = performance.now();
        const p = Math.min(1, (now - cycleStart) / CLAIM_ALL_INTERVAL_MS);
        setFill(p);
        if (p < 1) return;
        claimNext();
        if (claimableCodes().every(c => tried.has(c))) {
            stop();
            refreshClaimAllBtn();
            if (!claimableCodes().length) showNotification("Every code claimed!", 'success');
            return;
        }
        cycleStart = now;
    };
    const start = () => {
        if (timer || btn.disabled) return;
        tried = new Set();
        cycleStart = performance.now();
        timer = setInterval(tick, 30);
    };
    // Press and hold; letting go, or sliding off the button, stops it.
    btn.addEventListener('pointerdown', e => { e.preventDefault(); start(); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, stop));
    btn.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(); } });
    btn.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') stop(); });
    btn.addEventListener('blur', stop);
})();

let changelogTab = 0;

function renderChangelog(idx) {
    changelogTab = idx;
    const v = CHANGELOG[idx];
    const tabs = CHANGELOG.map((cl, i) =>
        `<button class="pill-tab ${i === idx ? 'active' : ''}" onclick="renderChangelog(${i})">${cl.version}</button>`
    ).join('');

    const sections = v.sections.map(s => {
        const inner = s.roadmap
            ? `<div class="rm-list">${s.roadmap.map(r => `
                    <div class="rm-row ${r.cls}">
                        <span class="rm-status">${r.status}</span>
                        <div class="rm-body">
                            <div class="rm-name">${r.name}</div>
                            <div class="rm-desc">${r.desc}</div>
                        </div>
                    </div>`).join('')}</div>`
            : s.codes
            ? `<div>${s.codes.map(c => `<span class="code-chip" onclick="copyCode('${c}', this)" title="Click to copy">${c}</span>`).join('')}</div>
               <div class="code-hint">💡 Click a code to copy it, then redeem it in Settings.</div>`
            : `<ul class="dot-list">${s.items.map(it => `<li>${it}</li>`).join('')}</ul>`;
        return `<div class="section-card ${s.cls}">
            <div class="section-head"><span class="sec-icon">${s.icon}</span>${s.name}</div>
            ${inner}
        </div>`;
    }).join('');

    document.getElementById('modal-body').innerHTML = `
        <div class="changelog">
            <button class="ul-close-top" onclick="closeModal()">✕ Close</button>
            <div class="pill-tabs" style="justify-content:center; margin-bottom:18px;">${tabs}</div>
            <div class="cl-version-head">
                <span class="ul-badge">${v.version}</span>
                <span class="cl-title">${v.title}</span>
                <span class="cl-date">Released: ${v.date}</span>
            </div>
            ${sections}
        </div>`;
}

function showUpdateLog() {
    document.getElementById('modal-title').innerText = "UPDATE LOG";
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) closeBtn.innerText = "CLOSE";
    renderChangelog(0);
    document.getElementById('modal-overlay').style.display = 'flex';
}

function formatPlaytime(ms) {
    const totalMin = Math.floor((ms || 0) / 60000);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function openPlayerStats() {
    const modalTitle = document.getElementById('modal-title');
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    modalTitle.innerText = "PLAYER STATS";
    if (closeBtn) closeBtn.innerText = "CLOSE";
    renderPlayerStats(false);
    document.getElementById('modal-overlay').style.display = 'flex';
}

function renderPlayerStats(showAll) {
    const modalBody = document.getElementById('modal-body');
    const stats = player.stats || {};
    const highestInfiniteWave = Object.values(player.records.infinite || {}).reduce((max, w) => Math.max(max, w), 0);

    const tiles = [
        { label: "Playtime", value: formatPlaytime(stats.totalPlaytimeMs) },
        { label: "Matches played", value: formatNum(stats.matchesPlayed || 0) },
        { label: "Highest infinite wave", value: formatNum(highestInfiniteWave) },
        { label: "Enemies defeated", value: formatNum(stats.totalEnemiesDefeated || 0) },
        { label: "Gems earned", value: formatNum(stats.totalGemsEarned || 0) },
        { label: "Summons", value: formatNum(stats.totalSummons || 0) }
    ];
    const tilesHtml = `<div class="ps-tiles">${tiles.map(t => `<div class="ui-kv"><span>${t.label}</span><b>${t.value}</b></div>`).join('')}</div>`;

    const placedEntries = Object.entries(stats.unitsPlaced || {})
        .map(([id, count]) => ({ id: parseInt(id, 10), count, db: getUnitDb(parseInt(id, 10)) }))
        .filter(e => e.db)
        .sort((a, b) => b.count - a.count);
    const listEntries = showAll ? placedEntries : placedEntries.slice(0, 5);
    const top = placedEntries.length ? placedEntries[0].count : 1;

    // Ranked, with a bar measured against the most-placed unit.
    const placedListHtml = listEntries.length === 0
        ? `<div class="ui-empty" style="padding:10px 0;">No units placed yet. Place a unit in any match and it shows up here.</div>`
        : listEntries.map((e, i) => {
            const c = RARITY_COLORS[e.db.rarity] || '#fff';
            return `<div class="ps-row" style="--c:${c};">
                <b class="rk">${i + 1}</b>
                ${unitIconHTML(e.db, 34, { round: true, style: `border:2px solid ${c};` })}
                <b class="nm">${sName(e.db)}</b>
                <div class="ui-bar"><i style="width:${Math.max(2, e.count / top * 100)}%"></i></div>
                <span class="ct">${formatNum(e.count)}×</span>
            </div>`;
        }).join('');

    const more = placedEntries.length > 5
        ? `<button class="ui-btn ghost" style="height:30px; font-size:12px; justify-self:start;" onclick="renderPlayerStats(${!showAll})">${showAll ? 'Show top 5' : `Show all ${placedEntries.length}`}</button>`
        : '';

    modalBody.innerHTML = `
        ${tilesHtml}
        <div class="ps-list">
            <div class="ui-sect">Most placed units</div>
            <div class="ps-rows" style="${showAll ? 'max-height:46vh; overflow-y:auto;' : ''}">${placedListHtml}</div>
            ${more}
        </div>
    `;
}

// Copy a redeem code to the clipboard (with a legacy fallback for file:// pages).
function copyCode(code, el) {
    const onDone = () => {
        showNotification(`Copied "${code}" to clipboard!`, 'success');
        if (el) { el.classList.add('copied'); setTimeout(() => el.classList.remove('copied'), 900); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(onDone).catch(() => fallbackCopy(code, onDone));
    } else {
        fallbackCopy(code, onDone);
    }
}

function fallbackCopy(text, cb) {
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok && cb) cb();
        else if (!ok) showNotification('Could not copy automatically, please copy it manually.', 'error');
    } catch (e) {
        showNotification('Could not copy code automatically, please copy it manually.', 'error');
    }
}

/* ================= GAME CONTROLS ================= */


/* ================= ACHIEVEMENTS ================= */
function hasAchievement(id) { return Array.isArray(player.achievements) && player.achievements.includes(id); }

// Unlock an achievement (idempotent) and pop a gold toast.
function unlockAchievement(id) {
    if (!Array.isArray(player.achievements)) player.achievements = [];
    if (player.achievements.includes(id)) return false;
    const def = ACHIEVEMENTS_DB.find(a => a.id === id);
    if (!def) return false;
    player.achievements.push(id);
    saveGame();
    showNotification(`🏆 Achievement Unlocked!\n${def.icon || ''} ${def.name}`, 'achievement', 5000);
    if (document.getElementById('screen-achievements')?.classList.contains('active')) renderAchievements();
    return true;
}

// State-based checks (milestones + collection + progression state). Cheap; safe to call from updateUI.
function checkMilestoneAchievements() {
    const s = player.stats || {};
    const gems = player.gems || 0;
    if (gems >= 10000)   unlockAchievement('ms_gems_10k');
    if (gems >= 100000)  unlockAchievement('ms_gems_100k');
    if (gems >= 1000000) unlockAchievement('ms_gems_1m');
    const kills = s.totalEnemiesDefeated || 0;
    if (kills >= 1000)  unlockAchievement('ms_kills_1k');
    if (kills >= 10000) unlockAchievement('ms_kills_10k');
    const summ = s.totalSummons || 0;
    if (summ >= 100)  unlockAchievement('ms_summ_100');
    if (summ >= 1000) unlockAchievement('ms_summ_1000');

    // Matches, playtime, lifetime gems earned
    const matches = s.matchesPlayed || 0;
    if (matches >= 10)  unlockAchievement('ms_matches_10');
    if (matches >= 100) unlockAchievement('ms_matches_100');
    const hrs = (s.totalPlaytimeMs || 0) / 3600000;
    if (hrs >= 1)  unlockAchievement('ms_playtime_1h');
    if (hrs >= 10) unlockAchievement('ms_playtime_10h');
    const earned = s.totalGemsEarned || 0;
    if (earned >= 100000)  unlockAchievement('ms_earned_100k');
    if (earned >= 1000000) unlockAchievement('ms_earned_1m');

    // Collection
    const inv = player.inventory || [];
    if (inv.length >= 25)  unlockAchievement('ms_collect_25');
    if (inv.length >= 100) unlockAchievement('ms_collect_100');
    if (inv.some(u => u.level >= MAX_UNIT_LEVEL)) unlockAchievement('ms_maxlevel');
    if ((player.petInventory || []).length >= 5) unlockAchievement('ms_pets_5');
    if (inv.some(u => { const d = getUnitDb(u.dbId); return d && d.rarity === 'Celestial'; })) unlockAchievement('ms_own_celestial');
    if (inv.some(u => { const d = getUnitDb(u.dbId); return d && d.rarity === 'Ascender'; })) unlockAchievement('ms_own_ascender');
    if (['Rare','Epic','Legendary','Mythic','Celestial'].every(r => inv.some(u => { const d = getUnitDb(u.dbId); return d && d.rarity === r; }))) unlockAchievement('ms_all_rarities');

    // General state
    if ((player.team || []).filter(Boolean).length >= 5) unlockAchievement('gen_full_team');

    // Progression state
    // Story maps only: event maps live in MAPS too but never record story progress.
    if (MAP_UNLOCK_ORDER.every(k => (player.storyProgress[k] || 0) >= MAPS[k].acts)) unlockAchievement('pg_all_story');
    if (Object.keys(RAID_MAPS).every(k => (player.raidProgress[k] || 0) >= RAID_MAPS[k].acts)) unlockAchievement('pg_all_raids');
    if (Object.values(player.records?.infinite || {}).some(w => (w || 0) >= 50)) unlockAchievement('pg_infinite_50');
    [75, 100, 150, 200].forEach(n => { if (Object.values(player.records?.infinite || {}).some(w => (w || 0) >= n)) unlockAchievement('pg_infinite_' + n); });
    if ((player.records?.looping || 0) >= 5) unlockAchievement('pg_looping_5');
}

// Combat/state checks, called (throttled) from the game loop while a match runs.
function checkCombatAchievements() {
    if (!gameEngine || !gameEngine.active || !Array.isArray(gameEngine.units)) return;
    const units = gameEngine.units.filter(u => u.active);
    const has = name => units.some(u => u.db && u.db.name === name);
    const find = name => units.filter(u => u.db && u.db.name === name);

    if (has("Gojo (Strongest)") && has("Kenjaku (Games)")) unlockAchievement('ref_creepy');
    if (has("Netero (100 Hands)") && has("Meruem (King)")) unlockAchievement('ref_glory');
    if (has("Mahito (Modulo)") && has("Yuji (Modulo)")) unlockAchievement('ref_itadori');

    // Mahito (Perfection) inside a Yuji (Shibuya)'s range
    const yujis = find("Yuji (Shibuya)"), mahitos = find("Mahito (Perfection)");
    if (yujis.length && mahitos.length && yujis.some(y => mahitos.some(m => Math.hypot(m.x - y.x, m.y - y.y) <= y.getStats().rng)))
        unlockAchievement('ref_birthday');

    // Yuta (True Love) copying Shrine with a Sukuna (Heian) in range
    const yutas = find("Yuta (True Love)").filter(y => y.yutaCopyMode === 'Shrine' || (y.yutaDomainActive));
    const sukunas = find("Sukuna (Heian)");
    if (yutas.length && sukunas.length && yutas.some(y => sukunas.some(s => Math.hypot(s.x - y.x, s.y - y.y) <= y.getStats().rng)))
        unlockAchievement('ref_shrine');
}

/* ---------- Achievement rewards ---------- */
function getAchievementTier(a) {
    if (!a) return 1;
    return ACHIEVEMENT_TIERS[a.id] || ACHIEVEMENT_DEFAULT_TIER[a.cat] || 1;
}
function getAchievementReward(a) { return ACHIEVEMENT_TIER_REWARDS[getAchievementTier(a)] || ACHIEVEMENT_TIER_REWARDS[1]; }
function isAchievementClaimed(id) { return (player.achievementsClaimed || []).includes(id); }
function isAchievementClaimable(a) { return hasAchievement(a.id) && !isAchievementClaimed(a.id); }

// Pays out a reward definition ({gems, reroll, shards}), shared by achievements & collection.
function grantRewardDef(def) {
    if (!def) return;
    if (def.gems) { player.gems += def.gems; player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + def.gems; }
    if (def.reroll) player.rerollShards += def.reroll;
    if (def.shards) for (const [r, n] of Object.entries(def.shards)) player.shards[r] = (player.shards[r] || 0) + n;
}

function claimAchievement(id) {
    const a = ACHIEVEMENTS_DB.find(x => x.id === id);
    if (!a) return;
    if (!hasAchievement(id)) return showNotification("You haven't unlocked that yet.", 'error');
    if (isAchievementClaimed(id)) return showNotification("Already claimed.", 'info');
    grantRewardDef(getAchievementReward(a));
    player.achievementsClaimed.push(id);
    saveGame(); updateUI(); renderAchievements();
    showNotification(`Claimed: ${a.name}, ${getAchievementReward(a).label}`, 'success');
}

function claimAllAchievements() {
    const pending = ACHIEVEMENTS_DB.filter(isAchievementClaimable);
    if (!pending.length) return showNotification("Nothing to claim yet.", 'info');
    let gems = 0;
    pending.forEach(a => { const r = getAchievementReward(a); gems += r.gems || 0; grantRewardDef(r); player.achievementsClaimed.push(a.id); });
    saveGame(); updateUI(); renderAchievements();
    showNotification(`Claimed ${pending.length} achievement${pending.length === 1 ? '' : 's'}, 💎${formatNum(gems)}!`, 'success');
}

/* ---------- Collection (permanent discovery log) ---------- */
// Scans everything currently owned and records anything new. Called on load and after obtains, so
// no single grant site has to remember to register a discovery.
function syncCollection() {
    if (!player.collection) player.collection = { units: [], equips: [], pets: [], items: [] };
    let found = 0;
    const add = (bucket, id) => { if (id != null && !player.collection[bucket].includes(id)) { player.collection[bucket].push(id); found++; } };
    (player.inventory || []).forEach(u => add('units', u.dbId));
    (player.equipmentInventory || []).forEach(id => add('equips', id));
    (player.petInventory || []).forEach(id => add('pets', id));
    Object.entries(player.items || {}).forEach(([id, n]) => { if (n > 0) add('items', id); });
    if (found > 0) saveGame();
    return found;
}

// Every collection entry, with its discovery/claim state. `kind` selects the category.
function getCollectionEntries(kind) {
    const cat = COLLECTION_CATEGORIES.find(c => c.kind === kind);
    if (!cat) return [];
    const owned = new Set(player.collection[cat.key] || []);
    let all = [];
    if (kind === 'unit')  all = UNITS_DB.filter(u => !u.isSummonOnly).map(u => ({ id: u.id, name: u.name, rarity: u.rarity, icon: u.icon, image: u.image }));
    if (kind === 'equip') all = EQUIPMENT_DB.map(e => ({ id: e.id, name: e.name, rarity: e.rarity, icon: e.icon, image: e.image }));
    if (kind === 'pet')   all = PETS_DB.map(p => ({ id: p.id, name: p.name, rarity: p.rarity, icon: p.icon, image: p.image }));
    if (kind === 'item')  all = ITEMS_DB.map(i => ({ id: i.id, name: i.name, rarity: i.rarity || 'Rare', icon: i.icon, image: i.img }));
    return all.map(e => ({
        ...e, kind,
        key: `${kind}_${e.id}`,
        found: owned.has(e.id),
        claimed: (player.collectionClaimed || []).includes(`${kind}_${e.id}`)
    }));
}

function getCollectionReward(kind, rarity) {
    const table = COLLECTION_REWARDS[kind] || {};
    return { gems: table[rarity] != null ? table[rarity] : (table.default || 50) };
}

function claimCollectionEntry(kind, id) {
    const entry = getCollectionEntries(kind).find(e => String(e.id) === String(id));
    if (!entry) return;
    if (!entry.found) return showNotification("You haven't discovered that yet.", 'error');
    if (entry.claimed) return showNotification("Already claimed.", 'info');
    const r = getCollectionReward(kind, entry.rarity);
    grantRewardDef(r);
    player.collectionClaimed.push(entry.key);
    saveGame(); updateUI(); renderAchievements();
    showNotification(`Discovered ${entry.name}, 💎${formatNum(r.gems)}!`, 'success');
}

function claimAllCollection() {
    let gems = 0, count = 0;
    COLLECTION_CATEGORIES.forEach(cat => {
        getCollectionEntries(cat.kind).forEach(e => {
            if (!e.found || e.claimed) return;
            const r = getCollectionReward(cat.kind, e.rarity);
            grantRewardDef(r); gems += r.gems || 0;
            player.collectionClaimed.push(e.key); count++;
        });
    });
    if (!count) return showNotification("Nothing to claim yet.", 'info');
    saveGame(); updateUI(); renderAchievements();
    showNotification(`Claimed ${count} discover${count === 1 ? 'y' : 'ies'}, 💎${formatNum(gems)}!`, 'success');
}

let _achFilterCat = 'All';
let _achTab = 'achievements'; // 'achievements' | 'collection'
let _colFilterKind = 'unit';
function switchAchievementTab(tab) { _achTab = tab; renderAchievements(); }
function filterCollection(kind) { _colFilterKind = kind; renderAchievements(); }

/* Progress for achievements whose goal is a number the save already tracks. Returns [current, goal]
   or null. Only used for the bar on the card; unlocking still happens where it always did. */
function achievementProgress(a) {
    const s = player.stats || {};
    const bestWave = Object.values((player.records && player.records.infinite) || {}).reduce((m, w) => Math.max(m, w || 0), 0);
    const map = {
        gen_full_team: [player.team.filter(Boolean).length, 5],
        ms_gems_10k: [player.gems, 1e4], ms_gems_100k: [player.gems, 1e5], ms_gems_1m: [player.gems, 1e6],
        ms_kills_1k: [s.totalEnemiesDefeated || 0, 1e3], ms_kills_10k: [s.totalEnemiesDefeated || 0, 1e4],
        ms_summ_100: [s.totalSummons || 0, 100], ms_summ_1000: [s.totalSummons || 0, 1000],
        ms_matches_10: [s.matchesPlayed || 0, 10], ms_matches_100: [s.matchesPlayed || 0, 100],
        ms_playtime_1h: [Math.floor((s.totalPlaytimeMs || 0) / 60000), 60], ms_playtime_10h: [Math.floor((s.totalPlaytimeMs || 0) / 60000), 600],
        ms_earned_100k: [s.totalGemsEarned || 0, 1e5], ms_earned_1m: [s.totalGemsEarned || 0, 1e6],
        ms_collect_25: [player.inventory.length, 25], ms_collect_100: [player.inventory.length, 100],
        ms_pets_5: [(player.petInventory || []).length, 5],
        pg_infinite_25: [bestWave, 25], pg_infinite_50: [bestWave, 50],
        pg_infinite_75: [bestWave, 75], pg_infinite_100: [bestWave, 100], pg_infinite_150: [bestWave, 150], pg_infinite_200: [bestWave, 200],
        pg_looping_5: [(player.records && player.records.looping) || 0, 5],
    };
    const p = map[a.id];
    return p ? [Math.min(p[0], p[1]), p[1]] : null;
}

function renderAchievements() {
    const container = document.getElementById('achievements-content');
    if (!container) return;
    syncCollection(); // record anything newly obtained before drawing

    // Top-level switcher shared by both views.
    const topTabs = `
        <div class="ach-toptabs">
            <button class="ach-toptab ${_achTab === 'achievements' ? 'active' : ''}" onclick="switchAchievementTab('achievements')">Achievements</button>
            <button class="ach-toptab ${_achTab === 'collection' ? 'active' : ''}" onclick="switchAchievementTab('collection')">Collection</button>
        </div>`;

    if (_achTab === 'collection') { container.innerHTML = topTabs + renderCollectionView(); return; }

    const unlocked = new Set(player.achievements || []);
    const total = ACHIEVEMENTS_DB.length;
    const gotCount = ACHIEVEMENTS_DB.filter(a => unlocked.has(a.id)).length;
    const pending = ACHIEVEMENTS_DB.filter(isAchievementClaimable);
    const pendingGems = pending.reduce((s, a) => s + (getAchievementReward(a).gems || 0), 0);

    const cats = ['All', ...ACHIEVEMENT_CATEGORIES];
    const catCount = c => { const l = c === 'All' ? ACHIEVEMENTS_DB : ACHIEVEMENTS_DB.filter(a => a.cat === c); return `${l.filter(a => unlocked.has(a.id)).length}/${l.length}`; };
    const tabsHtml = cats.map(c =>
        `<button class="ach-tab ${c === _achFilterCat ? 'active' : ''}" onclick="filterAchievements('${c}')">${c}<i>${catCount(c)}</i></button>`).join('');
    // The locked achievement you're closest to, as a next goal.
    let closest = null;
    ACHIEVEMENTS_DB.forEach(a => {
        if (unlocked.has(a.id)) return;
        const p = achievementProgress(a);
        if (p && p[0] > 0 && (!closest || p[0] / p[1] > closest.f)) closest = { a, p, f: p[0] / p[1] };
    });

    const catsToShow = _achFilterCat === 'All' ? ACHIEVEMENT_CATEGORIES : [_achFilterCat];
    const sections = catsToShow.map(cat => {
        const list = ACHIEVEMENTS_DB.filter(a => a.cat === cat);
        const got = list.filter(a => unlocked.has(a.id)).length;
        const cards = list.map(a => {
            const done = unlocked.has(a.id);
            const claimed = isAchievementClaimed(a.id);
            const claimable = done && !claimed;
            const rw = getAchievementReward(a);
            const tier = getAchievementTier(a);
            return `
                <div class="ach-card ${done ? 'unlocked' : 'locked'} ${claimable ? 'claimable' : ''}"
                     ${claimable ? `onclick="claimAchievement('${a.id}')" title="Click to claim"` : ''}>
                    <div class="ach-icon">${a.icon || '🏆'}</div>
                    <div class="ach-body">
                        <div class="ach-name">${a.name} <span class="ach-tier t${tier}">T${tier}</span></div>
                        <div class="ach-desc">${a.desc}</div>
                        ${(() => { const p = !done && achievementProgress(a); return p ? `<div class="ach-prog"><div class="ach-prog-bar"><i style="width:${Math.round(p[0] / p[1] * 100)}%"></i></div><span>${formatNum(p[0])} / ${formatNum(p[1])}</span></div>` : ''; })()}
                        <div class="ach-reward">🎁 ${rw.label}${claimed ? ' <span class="ach-claimed-tag">CLAIMED</span>' : (claimable ? ' <span class="ach-claim-tag">CLICK TO CLAIM</span>' : '')}</div>
                    </div>
                    ${done ? `<div class="ach-check">${claimed ? '✓' : '🎁'}</div>` : ''}
                </div>`;
        }).join('');
        return `<div class="ach-section-title">${cat} <span class="ach-count">${got}/${list.length}</span></div>
                <div class="ach-grid">${cards}</div>`;
    }).join('');

    container.innerHTML = `
        ${topTabs}
        <div class="ach-summary">
            <svg class="ach-ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" fill="none" stroke="#262b34" stroke-width="7"/><circle cx="32" cy="32" r="27" fill="none" stroke="#f5a623" stroke-width="7" stroke-linecap="round" stroke-opacity="${gotCount ? 1 : 0}" stroke-dasharray="${(2 * Math.PI * 27 * gotCount / total).toFixed(1)} 200" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle" fill="#eef1f6" font-family="Chakra Petch, sans-serif" font-weight="700" font-size="14">${Math.round(gotCount / total * 100)}%</text></svg>
            <div>
                <h2 class="ach-sum-title">${gotCount} of ${total} unlocked</h2>
                <p class="ach-sum-sub">${pending.length ? `${pending.length} ready to claim.` : 'Nothing to claim yet.'}${closest ? ` Closest: <b>${closest.a.name}</b>, ${formatNum(closest.p[0])} of ${formatNum(closest.p[1])}.` : ''}</p>
            </div>
        </div>
        <button class="claim-all-btn" ${pending.length ? '' : 'disabled'} onclick="claimAllAchievements()">
            ${pending.length ? `🎁 CLAIM ALL (${pending.length}), 💎${formatNum(pendingGems)}` : 'Nothing to claim'}
        </button>
        <div class="ach-tabs">${tabsHtml}</div>
        ${sections}`;
}

// The Collection view, a fill-in index of everything you've ever obtained.
function renderCollectionView() {
    const catTabs = COLLECTION_CATEGORIES.map(c =>
        `<button class="ach-tab ${c.kind === _colFilterKind ? 'active' : ''}" onclick="filterCollection('${c.kind}')">${c.icon} ${c.name}</button>`).join('');

    // Totals across every category (so CLAIM ALL covers the whole index, not just the open tab).
    let allPending = 0, allGems = 0, foundTotal = 0, entryTotal = 0;
    COLLECTION_CATEGORIES.forEach(c => {
        getCollectionEntries(c.kind).forEach(e => {
            entryTotal++;
            if (e.found) foundTotal++;
            if (e.found && !e.claimed) { allPending++; allGems += getCollectionReward(c.kind, e.rarity).gems || 0; }
        });
    });

    const cat = COLLECTION_CATEGORIES.find(c => c.kind === _colFilterKind);
    const entries = getCollectionEntries(_colFilterKind);
    const found = entries.filter(e => e.found).length;
    const pct = entries.length ? Math.round((found / entries.length) * 100) : 0;

    const cards = entries.map(e => {
        const color = RARITY_COLORS[e.rarity] || '#fff';
        const claimable = e.found && !e.claimed;
        const art = e.image
            ? `<img src="${e.image}" onerror="this.onerror=null;this.replaceWith(document.createTextNode('${e.icon || '❔'}'))">`
            : (e.icon || '❔');
        return `
            <div class="col-card ${e.found ? 'found' : 'undiscovered'} ${claimable ? 'claimable' : ''}"
                 ${claimable ? `onclick="claimCollectionEntry('${e.kind}','${e.id}')" title="Click to claim"` : ''}
                 style="--rc:${color};">
                <div class="col-art">${e.found ? art : '❔'}</div>
                <div class="col-name">${e.found ? e.name : '???'}</div>
                <div class="col-sub">${e.found ? e.rarity : 'Undiscovered'}</div>
                ${claimable ? `<div class="col-claim">🎁 ${formatNum(getCollectionReward(e.kind, e.rarity).gems)}</div>` : ''}
                ${e.claimed ? `<div class="col-done">✓</div>` : ''}
            </div>`;
    }).join('');

    return `
        <div class="ach-header">
            <h2 class="section-title" style="margin:0;">📖 Collection</h2>
            <div class="ach-total">${foundTotal} / ${entryTotal} discovered</div>
        </div>
        <button class="claim-all-btn" ${allPending ? '' : 'disabled'} onclick="claimAllCollection()">
            ${allPending ? `🎁 CLAIM ALL (${allPending}), 💎${formatNum(allGems)}` : 'Nothing to claim'}
        </button>
        <div class="ach-tabs">${catTabs}</div>
        <div class="ach-section-title">${cat.icon} ${cat.name}
            <span class="ach-count">${found}/${entries.length} · ${pct}%</span>
        </div>
        <div class="col-progress"><div class="col-progress-fill" style="width:${pct}%;"></div></div>
        <div class="col-grid">${cards}</div>`;
}
function filterAchievements(cat) { _achFilterCat = cat; renderAchievements(); }

// --- Global Tab Order ---
const TAB_ORDER = ['lobby', 'team', 'summon', 'upgrade', 'inventory', 'crafting', 'shop', 'quests', 'settings', 'level-select', 'afk', 'events', 'achievements'];
let currentTabIndex = 0;
let selectedStoryMap = null;
let selectedStoryAct = null;

// Drawn icons from the SVG sprite in index.html. Use these in UI strings instead of currency emoji.
const ICON_IDS = { gem: 'i-gem', gems: 'i-gem', reroll: 'i-reroll', shards: 'i-orb', orb: 'i-orb', heart: 'i-heart', skull: 'i-skull', cash: 'i-cash', candy: 'i-candy', lock: 'i-lock', check: 'i-check' };
function icon(name, cls = 'ico') {
    const id = ICON_IDS[name] || name;
    return `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
}

/* Counts of things waiting for the player, shown as badges on the lobby dock and the phone apps.
   Each entry is a number (0 = no badge) or '!' for a single yes/no item. */
function getMenuBadges() {
    const b = { quests: 0, shop: 0, achievements: 0, crafting: 0 };
    try {
        const q = player.quests || {};
        ['quick', 'daily'].forEach(k => (q[k] || []).forEach(x => { if (x.completed && !x.claimed) b.quests++; }));
        (q.ascender || []).forEach(x => { const st = (typeof getQuestStage === 'function') ? getQuestStage(x) : null; if (st && st.completed && !st.claimed) b.quests++; });
        if (typeof canClaimDaily === 'function' && canClaimDaily()) b.shop = '!';
        b.achievements = (player.achievements || []).filter(id => !(player.achievementsClaimed || []).includes(id)).length;
        if (typeof countCraftableRecipes === 'function') b.crafting = countCraftableRecipes();
    } catch (e) { /* a badge is never worth breaking the menu over */ }
    return b;
}
function refreshMenuBadges() {
    const b = getMenuBadges();
    document.querySelectorAll('[data-badge]').forEach(el => {
        const v = b[el.dataset.badge];
        el.textContent = v ? String(v) : '';
    });
}

// Lobby: event banner + the one-line state on each mode tile.
function renderLobbyState() {
    const set = (id, text, chip, pct) => {
        const el = document.getElementById(id); if (!el) return;
        el.textContent = text;
        const c = document.getElementById(id + '-chip'); if (c) c.textContent = chip || '';
        const bar = document.getElementById(id + '-bar');
        if (bar) { bar.classList.toggle('on', pct != null); if (pct != null) bar.firstElementChild.style.width = Math.round(Math.max(0, Math.min(1, pct)) * 100) + '%'; }
    };
    try {
        // Story: next chapter + overall progress
        let total = 0, done = 0, next = null;
        MAP_UNLOCK_ORDER.forEach(k => {
            const acts = MAPS[k].acts, prog = Math.min(acts, player.storyProgress[k] || 0);
            total += acts; done += prog;
            if (!next && prog < acts) next = { k, prog, acts };
        });
        if (next) set('lc-story-state', `${MAPS[next.k].name}, act ${next.prog + 1} of ${next.acts}`, done > 0 ? 'CONTINUE' : 'START HERE', done / total);
        else set('lc-story-state', 'Every chapter cleared', 'DONE', 1);

        // Raids
        const raidKeys = Object.keys(RAID_MAPS || {});
        const raidsDone = raidKeys.filter(k => (player.raidProgress[k] || 0) >= RAID_MAPS[k].acts).length;
        set('lc-raids-state', raidKeys.length ? `${raidsDone} of ${raidKeys.length} raids cleared` : 'Harder versions of finished maps', '', raidKeys.length ? raidsDone / raidKeys.length : null);

        // Infinite
        const bestWave = Object.values(player.records.infinite || {}).reduce((m, w) => Math.max(m, w || 0), 0);
        set('lc-infinite-state', bestWave ? `Best: wave ${bestWave}` : 'No runs yet. How far can you go?');

        // Challenges
        const ch = player.challenge || {};
        if (!ch.normal || (!ch.normal.map && !(ch.daily && ch.daily.map))) set('lc-challenges-state', 'Clear a story map to unlock', '', null);
        else {
            const d = ch.daily || {};
            const ms = Math.max(0, (d.endTime || 0) - Date.now());
            const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
            set('lc-challenges-state', d.completed ? 'Daily challenge cleared' : 'Daily challenge not cleared yet', ms > 0 ? (h > 0 ? `RESETS ${h}H` : `RESETS ${m}M`) : '');
        }

        // Unique stages
        const uKeys = Object.keys(UNIQUE_STAGES || {});
        const uOpen = uKeys.filter(k => isUniqueStageUnlocked(k)).length;
        set('lc-unique-state', `${uOpen} of ${uKeys.length} stages unlocked`, '');

        // Looping rooms
        const bestFloor = player.records.looping || 0;
        set('lc-looping-state', player.loopingRun ? `Run in progress, floor ${player.loopingRun.floor || 1}` : (bestFloor ? `Best: floor ${bestFloor}` : 'An endless tower of rooms'), player.loopingRun ? 'RESUME' : '');
    } catch (e) { console.warn('lobby state', e); }

    // Event banner: the first active event, illustrated with its own units.
    const hero = document.getElementById('lobby-event-hero');
    const ev = (typeof getActiveEvents === 'function') ? getActiveEvents()[0] : null;
    if (hero) {
        if (!ev) { hero.style.display = 'none'; }
        else {
            const order = ['Rare', 'Epic', 'Legendary', 'Mythic', 'Celestial', 'Ascender', 'Secret'];
            const candidates = UNITS_DB.filter(u => u.image && (u.tags || []).some(t => String(t).toLowerCase().replace(/ event$/, '') === (ev.unitTag || ev.id)))
                .sort((a, b) => order.indexOf(b.rarity) - order.indexOf(a.rarity)).slice(0, 6); // a few tries, not the whole roster
            const left = eventTimeLeftText(ev);
            hero.style.setProperty('--ev', ev.color || '#f5a623');
            hero.innerHTML = `
                <div class="lh-copy">
                    <div class="lh-eb">Limited event</div>
                    <h2>${ev.name}</h2>
                    <p>${ev.desc}</p>
                    <div class="lh-cta"><button class="btn-primary" onclick="switchTab('events')">Play event</button>${left ? `<span class="lh-timer">${left}</span>` : ''}</div>
                </div>
                <div class="lh-art"></div>`;
            hero.style.display = '';
            // Some event units don't have art yet: keep the first three whose image actually loads.
            if (hero.dataset.artFor !== ev.id) {
                hero.dataset.artFor = ev.id;
                (async () => {
                    const ok = [];
                    for (const u of candidates) {
                        if (ok.length >= 3) break;
                        const loaded = await new Promise(res => { const im = new Image(); im.onload = () => res(true); im.onerror = () => res(false); im.src = u.image; });
                        if (loaded) ok.push(u);
                    }
                    if (ok.length === 3) ok.splice(0, 3, ok[1], ok[0], ok[2]); // best unit in the middle
                    hero._art = ok.map(u => `<img src="${u.image}" alt="${u.name}" title="${u.name}">`).join('');
                    const box = hero.querySelector('.lh-art'); if (box) box.innerHTML = hero._art;
                })();
            } else if (hero._art) hero.querySelector('.lh-art').innerHTML = hero._art;
        }
    }
    refreshMenuBadges();
}

/* Puts every screen except one away, including the classes that would otherwise leave two of
   them marked 'active' at once. The slide animation needs the outgoing screen to stay up for a
   moment, so switchTab normally defers this; it is only called directly when a switch arrives
   before the last one finished. */
function hideScreensExcept(keep) {
    document.querySelectorAll('.screen').forEach(s => {
        if (s === keep) return;
        s.style.display = 'none';
        s.classList.remove('slide-out-left', 'slide-out-right', 'slide-in-left', 'slide-in-right', 'active');
    });
}

// Ends a switch at once, with no animation: used when one is cut short.
function settleOnScreen(screen) {
    screen.style.display = 'flex';
    screen.classList.remove('slide-out-left', 'slide-out-right', 'slide-in-left', 'slide-in-right');
    screen.classList.add('active');
    hideScreensExcept(screen);
}

function switchTab(tabId) {
    const nextScreen = document.getElementById(`screen-${tabId}`);
    if (!nextScreen) return;

    /* A switch has two deferred steps: the frame that starts the slide, and the timer that puts
       the old screens away once it has finished. Both used to survive being superseded. Clicking
       through tabs faster than the 450ms animation cancelled each cleanup without replacing it,
       so nothing was ever hidden, and the stale frame then re-added 'active' to a screen that had
       already been put away, which brought it back because that class carries display:flex. The
       pile stayed until something switched tabs slowly again, and clicking the tab you were
       already on returned before scheduling anything, which made it permanent.

       Every switch now takes a token. A deferred step checks it and gives up if it has been
       superseded, and a switch that cuts another one short snaps rather than sliding. */
    const interrupted = tabSwitchTimeout !== null;
    if (interrupted) { clearTimeout(tabSwitchTimeout); tabSwitchTimeout = null; }
    const myToken = ++tabSwitchToken;

    if (tabId === 'afk') timeChamber.start();
    else if (timeChamber.active) timeChamber.stop();
    const nextIndex = TAB_ORDER.indexOf(tabId);
    if (nextIndex === currentTabIndex) {
        // Already here. If a switch was still running, land on this screen instead of stranding it.
        if (interrupted) settleOnScreen(nextScreen);
        return;
    }
    if (interrupted) hideScreensExcept(nextScreen);

    const currentScreen = document.querySelector('.screen.active');
    const direction = nextIndex > currentTabIndex ? 'right' : 'left';
    
    // Legacy bottom nav removed (navigation is via the phone launcher now); guard in case it exists.
    const bottomNav = document.querySelector('body > nav');
    if (bottomNav) bottomNav.style.display = (tabId === 'level-select') ? 'none' : 'flex';
    // (Bottom-nav highlight loop removed, navigation is via the phone launcher now, and .nav-btn
    // is reused as a generic button style elsewhere, so we must not strip 'active' from those.)

    nextScreen.style.display = 'flex';
    nextScreen.classList.remove('slide-out-left', 'slide-out-right', 'active');
    nextScreen.classList.add(direction === 'right' ? 'slide-in-right' : 'slide-in-left');

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            if (myToken !== tabSwitchToken) return;   // a newer switch owns the screens now
            if (currentScreen && currentScreen !== nextScreen) {
                currentScreen.classList.remove('active');
                currentScreen.classList.add(direction === 'right' ? 'slide-out-left' : 'slide-out-right');
            }
            nextScreen.classList.remove('slide-in-left', 'slide-in-right');
            nextScreen.classList.add('active');
        });
    });

    tabSwitchTimeout = setTimeout(() => {
        if (myToken !== tabSwitchToken) return;
        hideScreensExcept(nextScreen);
        tabSwitchTimeout = null; // Clear ID after running
    }, 450);

    currentTabIndex = nextIndex;
    if (tabId === 'lobby') renderLobbyState();
    if (tabId === 'team') renderTeamScreen();
    if (tabId === 'upgrade') {
        if (selectedUpgradeUnit && !player.inventory.some(u => u.uid === selectedUpgradeUnit.uid)) selectedUpgradeUnit = null;
        renderUpgradeList();
        // Never open on an empty preview: fall back to the first unit in the list.
        if (!selectedUpgradeUnit) {
            const first = document.querySelector('#upgrade-inventory-list .upg-row');
            const u = first && player.inventory.find(x => 'card-' + x.uid === first.id);
            if (u) selectedUpgradeUnit = u;
        }
        if (selectedUpgradeUnit) selectUpgradeUnit(selectedUpgradeUnit); else renderUpgradeEmpty();
    }
    if (tabId === 'inventory') renderInventoryScreen();
    if (tabId === 'crafting') renderCraftingScreen();
    if (tabId === 'shop') renderShop();
    if (tabId === 'quests') renderQuestsScreen();
    if (tabId === 'events') renderEventsScreen();
    if (tabId === 'achievements') renderAchievements();
}

function startGame(mode, mapKey, options = {}) {
    // Never carry a previous match's Details panel into the next stage.
    if (typeof closeMatchStats === 'function') closeMatchStats();
    if (player.team.filter(u => u).length === 0) {
        showNotification("You must equip at least one unit to your team!", 'error');
        return;
    }

    const loader = document.getElementById('loading-screen');
    const tipEl = document.getElementById('loading-tip');
    const barFill = document.getElementById('loading-bar-fill');
    const barPercent = document.getElementById('loading-bar-percent');

    // Set Random Tip
    if(tipEl) tipEl.innerText = TIPS[Math.floor(Math.random() * TIPS.length)];

    // Quick Loader halves every leg of the loading screen: fade in, the load itself, and fade out.
    const loadSpeed = player.settings.quickLoader ? 0.5 : 1;
    const fadeMs = 500 * loadSpeed;
    loader.style.transitionDuration = (fadeMs / 1000) + 's';

    // 1. Setup initial state for fade-in
    loader.style.opacity = '0';
    loader.style.display = 'flex';
    if (barFill) barFill.style.width = '0%';
    if (barPercent) barPercent.innerText = '0%';

    // 2. Trigger Fade-In Animation
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            loader.style.opacity = '1';
        });
    });

    const loadTime = (500 + Math.random() * 2000) * loadSpeed;
    const totalLoadTime = fadeMs + loadTime; // must match the setTimeout delay below

    // Drive the fill with a native CSS transition (smooth regardless of JS/rAF
    // throttling on backgrounded tabs) and the % text off real elapsed time.
    if (barFill) {
        barFill.style.transition = 'none';
        barFill.style.width = '0%';
        void barFill.offsetWidth; // force reflow so the transition below starts fresh
        barFill.style.transition = `width ${totalLoadTime}ms linear`;
        barFill.style.width = '100%';
    }
    const loadStart = Date.now();
    const barIntervalId = setInterval(() => {
        const pct = Math.min(100, Math.floor(((Date.now() - loadStart) / totalLoadTime) * 100));
        if (barPercent) barPercent.innerText = pct + '%';
        if (pct >= 100) clearInterval(barIntervalId);
    }, 100);

    // 3. Wait for Fade-In + Load Time
    setTimeout(() => {
        clearInterval(barIntervalId);
        if (barFill) barFill.style.width = '100%';
        if (barPercent) barPercent.innerText = '100%';

        gameEngine.stop();
        document.getElementById('game-container').style.display = 'flex';
        gameEngine.resizeCanvas();
        gameEngine.reset(mode, mapKey, options);
        gameEngine.start();

        // 4. Fade Out
        loader.style.opacity = '0';
        setTimeout(() => {
            loader.style.display = 'none';
        }, fadeMs);
    }, totalLoadTime);
}

function exitToLobby() {
    if (typeof closeMatchStats === 'function') closeMatchStats();
    document.getElementById('game-end-screen').style.display = 'none';
    document.getElementById('game-container').style.display = 'none';
    document.getElementById('pause-menu').style.display = 'none';
    const _rtm = document.getElementById('return-to-match-btn'); if (_rtm) _rtm.style.display = 'none';

    // (Legacy bottom nav removed, navigation is via the phone launcher now; guard if present.)
    const _exNav = document.querySelector('body > nav'); if (_exNav) _exNav.style.display = 'flex';

    // Force reset screens to prevent them being stuck in slide states
    document.querySelectorAll('.screen').forEach(s => {
        s.style.display = 'none';
        s.classList.remove('active', 'slide-out-left', 'slide-out-right');
    });
    
    const lobby = document.getElementById('screen-lobby');
    lobby.style.display = 'flex';
    lobby.classList.add('active');
    currentTabIndex = TAB_ORDER.indexOf('lobby');
    
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    // The old bottom-nav Lobby button is gone (the phone replaced it); this threw on every EXIT.
    const lobbyNavBtn = document.querySelector(`button[onclick="switchTab('lobby')"]`);
    if (lobbyNavBtn) lobbyNavBtn.classList.add('active');
}

function retryLevel() {
    document.getElementById('game-end-screen').style.display = 'none';
    // Looping runs are node-based, send the player back to the map (or the intro if the run ended).
    if (gameEngine.mode === 'looping') {
        return player.loopingRun ? openLoopMap() : openLoopingRooms();
    }
    // Restart with same settings
    startGame(gameEngine.mode, gameEngine.mapKey, {
        act: gameEngine.act,
        difficulty: gameEngine.difficulty,
        rewardMult: gameEngine.rewardMult
    });
}

// Total rewards earned across an Infinite run's periodic 25-wave milestones, shown on the
// end screen no matter how the run ends, since Infinite is always going to end in a "failure" eventually.
function buildInfiniteRunRewardsHtml(runRewards) {
    if (!runRewards) return '';
    const parts = [];
    if (runRewards.gems > 0) parts.push(`<div class="reward-item" style="border-color:#3498db">💎 ${runRewards.gems} Gems</div>`);
    if (runRewards.rerollShards > 0) parts.push(`<div class="reward-item" style="border-color:#f39c12">✨ ${runRewards.rerollShards} Reroll Shards</div>`);
    Object.entries(runRewards.shards || {}).forEach(([rarity, amt]) => {
        if (amt > 0) parts.push(`<div class="reward-item" style="border-color:${RARITY_COLORS[rarity] || '#aaa'}; color:${RARITY_COLORS[rarity] || '#aaa'}">+${amt} ${rarity} Shards</div>`);
    });
    if (parts.length === 0) return '';
    return `<div style="font-size:11px; color:#888; margin:10px 0 4px; text-transform:uppercase; letter-spacing:1px;">Total Run Rewards</div><div style="display:flex; flex-wrap:wrap; gap:6px; justify-content:center;">${parts.join('')}</div>`;
}

/* Everything that only makes sense DURING a match. A finished match leaves these behind otherwise,
   so a stale Upgrade Paths panel sits on top of the results screen pointing at a unit that no
   longer exists. Called whenever a match ends, however it ended. */
function closeInMatchMenus() {
    if (typeof closePathModal === 'function') closePathModal();
    if (typeof closeMatchStats === 'function') closeMatchStats();
    if (typeof closeVowModal === 'function') closeVowModal();
    // The shared overlay is what ability-choice / passive / vow popups render into. The results
    // screen is its own element, so closing this can't hide it.
    if (typeof closeModal === 'function') closeModal();
    if (gameEngine) {
        gameEngine.selectedUnit = null;
        if (typeof gameEngine.hideUnitControl === 'function') gameEngine.hideUnitControl();
        gameEngine.placementCallback = null;
        gameEngine.targetingAbilityCallback = null;
        gameEngine.placingUnit = null;
    }
    const speedMenu = document.getElementById('speed-menu');
    if (speedMenu) speedMenu.style.display = 'none';
}

function endGame(reason, rewards = {}) {
    captureMatchStats(); // snapshot per-unit damage before anything resets
    closeInMatchMenus();
    gameEngine.stop();
    renderManorCards();   // the run is over: put any cards away

    const endScreen = document.getElementById('game-end-screen');
    const titleEl = document.getElementById('end-title');
    const subEl = document.getElementById('end-subtitle');
    const timeEl = document.getElementById('end-time');
    const rewardsBox = document.getElementById('end-rewards');
    const nextBtn = document.getElementById('btn-end-next');

    let modeText = gameEngine.mode === 'story' ? 'Story' : (gameEngine.mode === 'challenge' ? 'Challenge' : (gameEngine.mode === 'raid' ? 'Raid' : (gameEngine.mode === 'portal' ? 'Portal' : (gameEngine.mode === 'event' ? 'Event' : (gameEngine.mode === 'unique' ? 'Unique Stage' : 'Infinite')))));
    if (gameEngine.mode === 'challenge') modeText += ` (${CHALLENGE_TITLES[gameEngine.challengeType] || 'Normal'})`;
    if (gameEngine.mode === 'looping') modeText = `Looping Rooms, Floor ${gameEngine.loopFloor || 1}, Room ${gameEngine.loopRoom || 1}`;
    if (gameEngine.mode === 'portal') modeText += ` (${PORTAL_TIERS[gameEngine.portalTier]?.name || 'Tier ?'})`;
    if (gameEngine.mode === 'event' && gameEngine.eventDef && gameEngine.eventDef.endless) modeText = `${gameEngine.eventDef.icon} ${gameEngine.eventDef.name}`;

    let mapName = gameEngine.mapData.name;
    let actText = gameEngine.act ? ` - Act ${gameEngine.act}` : '';
    subEl.innerText = `${modeText}: ${mapName}${actText}`;

    const timeTaken = Date.now() - gameEngine.startTime;
    const minutes = Math.floor(timeTaken / 60000);
    const seconds = Math.floor((timeTaken % 60000) / 1000).toString().padStart(2, '0');
    timeEl.innerText = `${minutes}:${seconds}`;

    // --- QUEST TRACKING (FIXED) ---
    trackQuestProgress('REACH_WAVE', { mapKey: gameEngine.mapKey, wave: gameEngine.wave });

    // --- ACHIEVEMENTS (progression) ---
    if (reason === 'win') {
        if (gameEngine.mode === 'story') { unlockAchievement('pg_story_first'); if (gameEngine.mapKey === 'Soul_Society') unlockAchievement('pg_soul_society'); }
        if (gameEngine.mode === 'raid') unlockAchievement('pg_raid_first');
        if (gameEngine.mode === 'event') unlockAchievement('pg_event');
        if (gameEngine.mode === 'challenge') {
            unlockAchievement('pg_challenge');
            if (gameEngine.challengeType === 'nightmare') unlockAchievement('pg_nightmare');
        }
        if (gameEngine.mode === 'portal') unlockAchievement('pg_portal');
        if (!gameEngine.lifeLost) unlockAchievement('ms_flawless');
    }
    if (gameEngine.mode === 'infinite' && (gameEngine.wave || 0) >= 25) unlockAchievement('pg_infinite_25');
    if (gameEngine.mode === 'infinite' && (gameEngine.wave || 0) >= 50) unlockAchievement('pg_infinite_50');
    [75, 100, 150, 200].forEach(n => { if (gameEngine.mode === 'infinite' && (gameEngine.wave || 0) >= n) unlockAchievement('pg_infinite_' + n); });

    // --- LEADERBOARD & RECORD SAVING ---
    if (reason === 'win') {
        if (gameEngine.mode === 'story' || gameEngine.mode === 'raid') {
            if (!player.records[gameEngine.mode][gameEngine.mapKey]) {
                player.records[gameEngine.mode][gameEngine.mapKey] = {};
            }
            const currentRecord = player.records[gameEngine.mode][gameEngine.mapKey][gameEngine.act];
            if (!currentRecord || timeTaken < currentRecord) {
                player.records[gameEngine.mode][gameEngine.mapKey][gameEngine.act] = timeTaken;
            }
        } else if (gameEngine.mode === 'challenge') {
            const cType = gameEngine.challengeType || 'normal';
            const key = `${gameEngine.mapKey}_${cType}`;
            const currentRecord = player.records.challenge[key];
            if (!currentRecord || timeTaken < currentRecord) {
                player.records.challenge[key] = timeTaken;
            }
        }
    }
    
    if (gameEngine.mode === 'infinite') {
        const currentHighest = player.records.infinite[gameEngine.mapKey] || 0;
        if (gameEngine.wave > currentHighest) {
            player.records.infinite[gameEngine.mapKey] = gameEngine.wave;
        }
    }

    rewardsBox.innerHTML = '';
    
    if (reason === 'win') {
        titleEl.innerText = "🏆 VICTORY";
        titleEl.style.color = "#2ecc71";
        document.querySelector('#game-end-screen .end-card').style.borderTopColor = "#2ecc71";
        
        // --- Win-Specific Quest Tracking ---
        trackQuestProgress('BEAT_STORY', { mapKey: gameEngine.mapKey, act: gameEngine.act });
        if (gameEngine.mode === 'challenge') {
            trackQuestProgress('BEAT_CHALLENGE', { type: gameEngine.challengeType });
        }
        // --- END QUEST TRACKING ---

        if (gameEngine.mode === 'challenge') {
            const type = gameEngine.challengeType;
            if (type === 'normal') {
                player.rerollShards += 5;
                rewardsBox.innerHTML += `<div class="reward-item" style="border-color:#f39c12">✨ 5 Reroll Shards</div>`;
            } else if (type === 'daily') {
                player.rerollShards += 25;
                rewardsBox.innerHTML += `<div class="reward-item" style="border-color:#f39c12">✨ 25 Reroll Shards</div>`;
            } else if (type === 'nightmare') {
                player.rerollShards += 50;
                player.shards.Celestial = (player.shards.Celestial || 0) + 5;
                rewardsBox.innerHTML += `<div class="reward-item" style="border-color:#f39c12">✨ 50 Reroll Shards</div>`;
                rewardsBox.innerHTML += `<div class="reward-item" style="border-color:${RARITY_COLORS.Celestial}; color:${RARITY_COLORS.Celestial}">+5 Celestial Shards</div>`;
            }
        }

        if (rewards.gems) {
            player.gems += rewards.gems;
            player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + rewards.gems;
            rewardsBox.innerHTML += `<div class="reward-item" style="border-color:#3498db">💎 ${rewards.gems} Gems</div>`;
        }
        
        if (rewards.candy) rewardsBox.innerHTML += `<div class="reward-item" style="border-color:#e74c3c; color:#e74c3c;">🍬 +${rewards.candy.toLocaleString()} Candy Canes</div>`;
        if (rewards.shards) {
            Object.entries(rewards.shards).forEach(([rarity, amt]) => {
                rewardsBox.innerHTML += `<div class="reward-item" style="border-color:${RARITY_COLORS[rarity]}; color:${RARITY_COLORS[rarity]}">+${amt} ${rarity} Shards</div>`;
            });
        }

        if (rewards.unit) {
            const db = getUnitDb(rewards.unit.dbId);
            rewardsBox.innerHTML += `<div class="reward-item" style="border-color:${RARITY_COLORS[db.rarity]}; display:flex; align-items:center; justify-content:center;">${unitIconHTML(db, 26, { round: true, inline: true })}${db.name} DROPPED!</div>`;
        }

        // Wandering Boss put down: its own card, then whatever it dropped.
        if (rewards.wandering) {
            const w = rewards.wandering;
            rewardsBox.innerHTML += `<div class="reward-item" style="border-color:${w.color || '#e74c3c'}; color:${w.color || '#e74c3c'}; display:flex; align-items:center; justify-content:center; gap:8px;">
                <img src="${w.image}" alt="" style="width:26px; height:26px; border-radius:50%; object-fit:cover; border:2px solid ${w.color || '#e74c3c'};">
                👁 WANDERING UNIT DEFEATED: ${w.name.toUpperCase()}</div>`;
            (w.units || []).forEach(u => {
                const db = getUnitDb(u.dbId);
                if (!db) return;
                rewardsBox.innerHTML += `<div class="reward-item" style="border-color:${RARITY_COLORS[db.rarity]}; display:flex; align-items:center; justify-content:center;">${unitIconHTML(db, 26, { round: true, inline: true })}${db.name} DROPPED!</div>`;
            });
        }
        
        if (rewards.equip) {
            rewardsBox.innerHTML += `<div class="reward-item" style="border-color:${RARITY_COLORS[rewards.equip.rarity]}">${rewards.equip.icon} ${rewards.equip.name} FOUND!</div>`;
        }

        // NEW: Render dropped items correctly
        if (rewards.items && rewards.items.length > 0) {
            rewards.items.forEach(itemId => {
                const itemDb = ITEMS_DB.find(i => i.id === itemId);
                if (itemDb) {
                    rewardsBox.innerHTML += `<div class="reward-item" style="border-color:${RARITY_COLORS[itemDb.rarity] || '#ccc'}">📦 ${itemDb.name} FOUND!</div>`;
                }
            });
        }

        // Basic Wave Bonus (Only if no specific Gems were defined in the actRewards)
        if (!rewards.gems) {
            const baseGems = Math.floor(gameEngine.wave * 2 * (gameEngine.rewardMult || 1.0));
            player.gems += baseGems;
            player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + baseGems;
            rewardsBox.innerHTML += `<div class="reward-item">💎 ${baseGems} Gems</div>`;
        }

        if (gameEngine.mode === 'story' || gameEngine.mode === 'raid') {
            const nextAct = gameEngine.act + 1;
            if (nextAct <= gameEngine.mapData.acts) {
                nextBtn.disabled = false;
                nextBtn.innerText = "Next Act ➤";
                nextBtn.onclick = () => {
                    document.getElementById('game-end-screen').style.display = 'none';
                    startGame(gameEngine.mode, gameEngine.mapKey, {
                        act: nextAct,
                        difficulty: gameEngine.difficulty,
                        rewardMult: gameEngine.rewardMult
                    });
                };
            } else {
                nextBtn.disabled = true;
            }
        } else if (gameEngine.mode === 'looping') {
            // Mark the node cleared on the map, then head back to the map (or climb a floor after a boss).
            const wasBoss = onLoopRoomWin();
            nextBtn.disabled = false;
            if (wasBoss) {
                nextBtn.innerText = "Next Floor ➤";
                nextBtn.onclick = () => { document.getElementById('game-end-screen').style.display = 'none'; completeLoopFloor(); };
            } else {
                nextBtn.innerText = "Return to Map ➤";
                nextBtn.onclick = () => { document.getElementById('game-end-screen').style.display = 'none'; openLoopMap(); };
            }
        } else {
            nextBtn.disabled = true;
        }

    } else if (reason === 'quit') {
        titleEl.innerText = "🏳️ SURRENDER";
        titleEl.style.color = "#aaa";
        document.querySelector('#game-end-screen .end-card').style.borderTopColor = "#888";
        const gemReward = Math.floor(gameEngine.wave / 2);
        if (gemReward > 0) {
            player.gems += gemReward;
            player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + gemReward;
            rewardsBox.innerHTML = `<div class="reward-item">💎 ${gemReward} Gems</div>`;
        }
        if (gameEngine.mode === 'infinite') {
            rewardsBox.innerHTML += buildInfiniteRunRewardsHtml(gameEngine.infiniteRunRewards);
        }
        if (gameEngine.mode === 'event') rewardsBox.innerHTML += buildEventRunRewardsHtml();
        if (gameEngine.mode === 'looping' && player.loopingRun) {
            // Leaving a room does NOT end the run, return to the map and pick again later.
            player.loopingRun.pendingRow = null;
            player.loopingRun.pendingCol = null;
            saveGame();
            nextBtn.disabled = false;
            nextBtn.innerText = "Return to Map ➤";
            nextBtn.onclick = () => { document.getElementById('game-end-screen').style.display = 'none'; openLoopMap(); };
        } else {
            nextBtn.disabled = true;
        }

    } else {
        titleEl.innerText = "💀 DEFEAT";
        titleEl.style.color = "#e74c3c";
        document.querySelector('#game-end-screen .end-card').style.borderTopColor = "#e74c3c";
        if (gameEngine.mode === 'looping') {
            const reached = gameEngine.loopFloor || 1;
            endLoopingRun(); // records best floor and clears the run
            rewardsBox.innerHTML = `<div style='color:#e74c3c; font-weight:700;'>Run Over, reached Floor ${reached}, Room ${gameEngine.loopRoom || 1}</div><div style='color:#f5a623; margin-top:4px;'>🏆 Best Floor: ${player.records.looping}</div>`;
        } else if (gameEngine.mode === 'infinite') {
            rewardsBox.innerHTML = `<div style='color:#e74c3c'>Wave ${gameEngine.wave} Reached</div>` + buildInfiniteRunRewardsHtml(gameEngine.infiniteRunRewards);
        } else if (gameEngine.mode === 'event' && gameEngine.eventDef && gameEngine.eventDef.endless) {
            rewardsBox.innerHTML = `<div style='color:#e74c3c'>Wave ${gameEngine.wave} Reached</div>` + buildEventRunRewardsHtml();
        } else {
            rewardsBox.innerHTML = `<div style='color:#e74c3c'>Wave ${gameEngine.wave} Reached</div>`;
        }
        nextBtn.disabled = true;
    }

    if (rewardsBox.innerHTML === '') rewardsBox.innerHTML = "<div class='ui-empty'>No rewards</div>";

    const clock = ms => `${Math.floor(ms / 60000)}:${Math.floor((ms % 60000) / 1000).toString().padStart(2, '0')}`;
    const recs = player.records || {};
    let best = null, bestIsWave = false;
    if (gameEngine.mode === 'story' || gameEngine.mode === 'raid') best = ((recs[gameEngine.mode] || {})[gameEngine.mapKey] || {})[gameEngine.act];
    else if (gameEngine.mode === 'challenge') best = (recs.challenge || {})[`${gameEngine.mapKey}_${gameEngine.challengeType || 'normal'}`];
    else if (gameEngine.mode === 'infinite') { best = (recs.infinite || {})[gameEngine.mapKey]; bestIsWave = true; }
    const bestEl = document.getElementById('end-best');
    document.getElementById('end-best-label').innerText = bestIsWave ? 'Best wave' : 'Best';
    const isNew = best != null && (bestIsWave ? best === gameEngine.wave : (reason === 'win' && best === timeTaken));
    bestEl.innerHTML = best == null ? '--' : `${bestIsWave ? best : clock(best)}${isNew ? ' <small class="end-new">NEW</small>' : ''}`;
    document.getElementById('end-wave').innerText = gameEngine.wave || 1;
    document.querySelector('#game-end-screen .end-card').style.setProperty('--end-c', titleEl.style.color || '#2ecc71');

    saveGame();
    updateUI();
    endScreen.style.display = 'flex';
}

function nextLevel() {
    // Logic handled inside endGame assignment, but kept here for safety
    if ((gameEngine.mode === 'story' || gameEngine.mode === 'raid') && gameEngine.act < gameEngine.mapData.acts) {
        document.getElementById('game-end-screen').style.display = 'none';
        startGame(gameEngine.mode, gameEngine.mapKey, { act: gameEngine.act + 1 });
    }
}

function toggleUnitManager() {
    const ui = document.getElementById('game-ui');
    const btn = document.getElementById('unit-manager-toggle');
    
    ui.classList.toggle('collapsed');
    btn.classList.toggle('collapsed');
    
    // Update Arrow Direction
    const isCollapsed = ui.classList.contains('collapsed');
    btn.innerHTML = isCollapsed ? '▲' : '▼';
    
    // No canvas resize needed; the UI just slides over the static map.
}

function openChallengeMenu() {
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeModalBtn = document.querySelector('#modal-overlay .close-modal');

    modalTitle.innerText = "SELECT CHALLENGE";
    closeModalBtn.innerText = "CLOSE";

    const normal = player.challenge.normal;
    const daily = player.challenge.daily;

    const normalTimeLeft = Math.max(0, normal.endTime - Date.now());
    const nMin = Math.floor(normalTimeLeft / 60000);
    const nSec = Math.floor((normalTimeLeft % 60000) / 1000).toString().padStart(2, '0');

    const dailyTimeLeft = Math.max(0, daily.endTime - Date.now());
    const dHours = Math.floor(dailyTimeLeft / 3600000);
    const dMin = Math.floor((dailyTimeLeft % 3600000) / 60000);

    modalBody.innerHTML = `
        <div style="display: flex; gap: 20px; justify-content: center; flex-wrap: wrap; padding: 10px;">
            <!-- Normal Challenge -->
            <div class="mission-select-box" style="border-color: var(--primary); max-width: 300px; flex: 1; min-width: 250px;">
                <h3 style="color:var(--primary); margin-top:0;">NORMAL</h3>
                <p style="font-size:14px; margin: 5px 0;">Map: ${normal.map ? MAPS[normal.map].name : 'None'}</p>
                <p style="font-size:12px; color:#aaa; margin-bottom:10px;">Refreshes in: ${nMin}:${nSec}</p>
                <div style="font-size:11px; text-align:left; background:rgba(0,0,0,0.3); padding:10px; border-radius:5px;">
                    Rewards:<br/>
                    10-15 Rare (85%)<br/>
                    5-10 Epic (75%)<br/>
                    3-5 Legendary (50%)<br/>
                    2-3 Mythic (25%)<br/>
                    1-2 Celestial (15%)
                </div>
                <button class="nav-btn" style="width:100%; margin-top:10px; background:var(--primary);" onclick="closeModal(); startGame('challenge', '${normal.map}', { difficulty: 1.5 })">PLAY</button>
            </div>

            <!-- Daily Challenge -->
            <div class="mission-select-box" style="border-color: var(--accent); max-width: 300px; flex: 1; min-width: 250px; ${daily.completed ? 'opacity:0.7;' : ''}">
                <h3 style="color:var(--accent); margin-top:0;">DAILY</h3>
                <p style="font-size:14px; margin: 5px 0;">Map: ${daily.map ? MAPS[daily.map].name : 'None'}</p>
                <p style="font-size:12px; color:#aaa; margin-bottom:10px;">Reset in: ${dHours}h ${dMin}m</p>
                <div style="font-size:11px; text-align:left; background:rgba(0,0,0,0.3); padding:10px; border-radius:5px;">
                    Rewards (Guaranteed):<br/>
                    20-25 Rare | 15-20 Epic<br/>
                    10-15 Legendary | 5-10 Mythic<br/>
                    3-5 Celestial
                </div>
                ${daily.completed 
                    ? '<p style="color:#2ecc71; margin-top:15px; font-weight:bold; height:38px; display:flex; align-items:center; justify-content:center;">COMPLETED</p>' 
                    : `<button class="nav-btn" style="width:100%; margin-top:10px; background:var(--accent);" onclick="closeModal(); startGame('daily_challenge', '${daily.map}', { difficulty: 2.0 })">PLAY</button>`
                }
            </div>
        </div>
    `;

    document.getElementById('modal-overlay').style.display = 'flex';
}


/* ================= GAME INDEX SYSTEM ================= */

/* ================= TIER LIST (Index) =================
   Evolved units only. Three tabs, six tiers each, up to five units per tier. A unit can sit on more
   than one tab. Placements come from the Dec 10 balance tests (one fully upgraded unit vs a wave of
   8 enemies and vs one 20M HP boss, abilities pressed for the Ascenders) plus what each kit does for
   a team. Each entry is [unit name, reason shown on hover]. */
const TIER_LIST_TIERS = ['META', 'S', 'A', 'B', 'C', 'D'];
const TIER_LIST_COLORS = { META: '#ff4d6d', S: '#ff9f43', A: '#feca57', B: '#1dd1a1', C: '#54a0ff', D: '#8395a7' };
const TIER_LIST = {
    updated: "v1.4 Super Festive",
    tabs: [
        { key: 'dps', name: 'DPS', icon: '⚔️', note: "Raw damage, fully upgraded, against a wave and against a boss.", tiers: {
            META: [
                ["Ichigo (Hero)", "On the right paths (Horn of Salvation mastered) nothing comes close. The Mask makes him permanently stronger every time an attack fails to kill, so long boss fights only feed him."],
                ["Johnny (Act 4)", "Huge Range, The Infinite Spin Bullet and Tusk (Act 4) hunting on his own make him the most consistent damage in the game, on waves and on bosses alike."],
                ["Yuji (Modulo)", "Black Flash buffs, a rotating Shrine Cone and Blood Line, and DISMANTLE on demand. Shreds bosses."],
                ["Megumi (Culling)", "Slow into Bleed into Stun into Confused into Poison: each Shikigami sets up the next, and the Poison eats a slice of a boss's max HP every second."],
                ["Ascended Shadow", "8 seeking shurikens that pierce 10 enemies each, Talismans that detonate, a 60% slow and Vulnerable on everything it hits."]
            ],
            S: [
                ["Gojo (Strongest)", "Limitless and the High bar hit very hard, and chanting into Infinite Void keeps everything stunned. Held back from META because he stops your other JJK units from attacking."],
                ["Kurourushi (Parthenogenesis)", "Infestation Hatchings fill [SWARMING], [GROWTH] never stops climbing, and CONSUME eats a target outright. Great against bosses."],
                ["Mahito (Modulo)", "Transfiguration stacks boost every hit, Understanding Like No Other hurts everything in range each second, and Transfigured Humans keep walking the track."],
                ["Mahito (Perfection)", "Idle Transfiguration plus Black Flash on a Cone, with True Soul for a 60 second burst when you need it."],
                ["Yoruichi (Raijū Senkei)", "Vulnerable on every hit, stuns from Mastered Shunkō, and Shunpo Master chases anything that slips past."]
            ],
            A: [
                ["Netero (100 Hands)", "100-Type Guanyin ramps his damage and speed every attack, and Zero Hand cashes the stacks in for a giant hit."],
                ["Kars (Perfect Lifeform)", "Cold Blood stacks and a wide fast Cone melt waves. Weaker into a single boss."],
                ["Alucard (Level Zero)", "Blood Frenzy detonates every Bleed on hit, and Restriction Level Zero turns his [SOUL] bar into an army."],
                ["Naoya (Vengeful)", "Turns Stun, Confused and Slow into Framed, then feeds on it with Mach stacks for blistering attack speed."],
                ["Aizen (TYBW)", "According to Plan stacks Damage for every Confused enemy, Spiritual Pressure hits all of range, and Kurohitsugi stuns."]
            ],
            B: [
                ["Ichigo VS Ulquiorra (Clash)", "Full AOE with Stun, Burn, Bleed and Black Flames from two alternating fighters, and it becomes Ichigo (Vastolorde) when [HUNT] fills."],
                ["Sukuna (Heian)", "Shrine Bleed and Hemorrhage that never tick down while enemies are in range, plus Furnace and World Cutting Slash for burst. Needs his Binding Vows to shine."],
                ["Meruem (King)", "Devour grows him on every kill and Dark Ants block the track. Much better with Netero next to him."],
                ["Ichigo (Dual Blade)", "Every attack follows up, statuses make it hit 1.5x harder, and kills stack up to +300% Damage."],
                ["Ainz (Overlord)", "The spell book is strong once [MANA] grows, but Despair Aura slows weaker allies around him."]
            ],
            C: [
                ["Gon (Rage)", "Rock, Paper, Scissors covers Confuse, Stun and Bleed, and the sacrifice burst is big but kills him."],
                ["Grimmjow (Pantera)", "Sonic Screech, claws and Desgarrón give good bursts, and he gets much better beside any Ichigo."],
                ["Gyro (Ball Breaker)", "Executes anything under 10% and gets faster with SPIN, but has to wind up first."],
                ["Kashimo (Mythical Beast Amber)", "Conduit doubles damage on Stunned enemies and Mythical Beast Amber is a strong one-time burst."],
                ["Killua (Godspeed)", "Fast stuns and solid damage for a Mythic. His real value is Wish Girl (see Support)."]
            ],
            D: [
                ["Sukuna (Shibuya)", "Until I Say is a nice opening stun, but there is little damage behind it."],
                ["Naoya (Top Speed)", "Only really gets going when allies near him are shattered."],
                ["Goku (SSJ)", "Plain kit with low damage for its rarity."],
                ["Aizen (Traitor)", "Confuses well, but his damage falls behind every other evolution."],
                ["Mai (Mournful)", "A Legendary with very low damage. Fine early, replaced quickly."]
            ]
        } },
        { key: 'support', name: 'Support', icon: '🛡️', note: "Buffs, debuffs and crowd control that make the rest of your team better.", tiers: {
            META: [
                ["Ai (Idol)", "Idol v2 gives every ally in range +10% stats per upgrade level. Nothing else buffs that much for that price."],
                ["Kars (Perfect Lifeform)", "[Consciousness] shares up to +200% Range with every ally in range, and his hits leave enemies Confused and Vulnerable."],
                ["Ichigo (Hero)", "With Horn of Salvation, every hit breaks shields, slows by 40% and makes the enemy take +50% damage from everyone."],
                ["Yuji (Modulo)", "[Holding Back] gives allies +25% Damage and Range, and DISMANTLE buffs them again."],
                ["Killua (Godspeed)", "Wish Girl can revive a shattered unit or give one ally a permanent 2.5x Damage. Picking the right target wins games."]
            ],
            S: [
                ["Kenjaku (Games)", "IDLE TRANSFIGURATION: CULLING GAMES shatters him to give everything in range up to +50% Damage, -25% SPA, +100% Range and a free status."],
                ["Pocoloco (Hey Ya!)", "+15% Crit Rate and +20% Crit Damage for allies in range, and every Horse Rider gets it wherever they are."],
                ["Higaruma (Death Penalty)", "Deadly Sentencing powers up an ally, and Domain Amplification gives JJK units +30% Damage and +45% Range."],
                ["Ascended Shadow", "Slows everything in range by 60% and leaves what it hits Vulnerable for +30% damage."],
                ["Megumi (Culling)", "Keeps enemies Slowed, Stunned and Confused, and Slowed enemies take +20% damage from everyone (Rabbit Escape)."]
            ],
            A: [
                ["Kris (Vessel)", "Becomes Party Commander, opens the [Dark Fountain] for Lightners and Darkners, and [COMMAND] hands out Turn-Based to allies."],
                ["Gojo (Strongest)", "Infinite Void can stun everything in range for 10s, or a smaller area for 30s. Watch out: Taunt makes allies attack slower."],
                ["Yoruichi (Raijū Senkei)", "Every hit leaves Vulnerable, and Hanki stuns Confused enemies for 5s."],
                ["Ichigo (Fullbring Bankai)", "Who I am! gives all Bleach units in range +25% Damage whenever Getsuga triggers."],
                ["Rukia (Bankai)", "Sub-Zero slows enemies in range by 50% and freezes them. Watch out: it also slows your allies' attacks, except Ichigo."]
            ],
            B: [
                ["Kashimo (Mythical Beast Amber)", "Stuns on every hit, and Electrical Discharge stuns the area and gives allies -25% SPA when he shatters."],
                ["Aizen (TYBW)", "Confuses on hit, then Kurohitsugi stuns and leaves enemies Vulnerable (+30%)."],
                ["Aizen VS Yhwach (Clash)", "Long Confuse on every hit keeps waves stumbling."],
                ["Uraume (Frozen Star)", "Freezes on every hit and deals extra damage when the freeze lands and ends."],
                ["Joseph (Hermit Purple)", "Reliable 2.5s stuns on every hit."]
            ],
            C: [
                ["Sukuna (Shadows)", "Step 7 of 10 Shadows buffs allies instead of attacking. Nice, but it is one step in ten."],
                ["Ichigo (Dual Blade)", "Stuns that ignore stun immunity, but he is mostly a damage unit."],
                ["Aizen (Hogyoku)", "Long 5s stuns on a Line, but low damage."],
                ["Killua (Electrified)", "Cheap 2.5s stuns for a Legendary."],
                ["Patrick (Star)", "Confuses on every hit for a cheap price."]
            ],
            D: [
                ["The Bob (Employee of the Month)", "My Best Friends! only buffs Patrick, Squidward and Mr. Krabs."],
                ["Megumi (Sister Event)", "A short slow and not much else."],
                ["Aizen (Traitor)", "Confuses, but you will want Aizen (TYBW) or Aizen (Hogyoku) instead."]
            ]
        } },
        { key: 'farm', name: 'Farm', icon: '💰', note: "Money per wave, and units that boost your farms.", tiers: {
            META: [
                ["Mr. Krabs (Secret Formula)", "Up to $2,100 per wave fully upgraded. The best pure farm."]
            ],
            S: [
                ["Speed Wagon (Foundation)", "Costs almost nothing to place and reaches $1,200 per wave."],
                ["Joseph (Old)", "Places himself for free next to every farm you place, and farms in his range earn +30% more (more per upgrade)."]
            ],
            A: [
                ["Funny (D4C:LT)", "Up to $720 per wave, +10% for every Horse Rider placed, and he still fights. A farm that does DPS."]
            ],
            B: [
                ["Killua (Godspeed)", "Wish Girl can sacrifice a farm for 5x money, once. A strong cash-out, not steady income."]
            ],
            C: [],
            D: []
        } }
    ]
};
let tierListTab = 'dps';
function setTierListTab(key) { tierListTab = key; openIndexCategory('tierlist'); }

function renderTierListHTML() {
    const tab = TIER_LIST.tabs.find(t => t.key === tierListTab) || TIER_LIST.tabs[0];
    const tabs = TIER_LIST.tabs.map(t =>
        '<button class="ui-chip ' + (t.key === tab.key ? 'on' : '') + '" onclick="' + ixCall('setTierListTab', t.key) + '">' + t.icon + ' ' + t.name + '</button>').join('');
    const rows = TIER_LIST_TIERS.map(tier => {
        const list = (tab.tiers[tier] || []).map(([name, reason]) => {
            const u = UNITS_DB.find(x => x.name === name);
            if (!u) return '';
            const hidden = isSpoiled(u);
            const tip = hidden ? "Keep playing to find out." : reason;
            return '<button class="tl-unit" style="--c:' + (hidden ? 'var(--border-strong)' : RARITY_COLORS[u.rarity]) + ';" onclick="showUnitIndexDetail(' + u.id + ')">'
                + '<span class="tl-art">' + (hidden ? SPOILER_ICON : (u.image ? '<img src="' + u.image + '" alt="" loading="lazy">' : u.icon)) + '</span>'
                + '<span class="tl-nm">' + (hidden ? '???' : sName(u)) + '</span>'
                + '<span class="tl-tip"><b>' + (hidden ? '???' : sName(u)) + '</b>' + escapeHtmlAttr(tip) + '</span></button>';
        }).join('');
        return '<div class="tl-row" style="--t:' + TIER_LIST_COLORS[tier] + ';"><div class="tl-label">' + tier + '</div>'
            + '<div class="tl-units">' + (list || '<span class="tl-empty">Nobody yet.</span>') + '</div></div>';
    }).join('');
    return '<div class="ix-filters">' + tabs + '</div>'
        + '<p class="ix-note">' + tab.note + ' Evolved units only, up to five per tier, and a unit can appear on more than one tab. Hover a unit to see why it is there. Updated for ' + TIER_LIST.updated + '.</p>'
        + '<div class="tl-board">' + rows + '</div>';
}

/* ================= INDEX SHEET =================
   Every Index page is drawn into one sheet: a header with a breadcrumb, a rail of categories down
   the left and the page itself on the right. The modal grows into the sheet on its own whenever an
   .ix-sheet is inside it (see style.css), so nothing else that uses the modal has to care. */
const INDEX_CATEGORIES = [
    { key: 'units',           icon: '🦸', name: 'Units',           cls: 'sec-blue',   count: () => UNITS_DB.length },
    { key: 'items',           icon: '📦', name: 'Items',           cls: 'sec-cyan',   count: () => ITEMS_DB.length },
    { key: 'equipment',       icon: '⚔️', name: 'Equipment',       cls: 'sec-gold',   count: () => EQUIPMENT_DB.length },
    { key: 'pets',            icon: '🐾', name: 'Pets',            cls: 'sec-teal',   count: () => PETS_DB.length },
    { key: 'traits',          icon: '🧬', name: 'Traits',          cls: 'sec-purple', count: () => Object.keys(TRAITS).length },
    { key: 'statuses',        icon: '☠️', name: 'Status Effects',  cls: 'sec-red',    count: () => Object.keys(STATUS_EFFECTS_DB).length },
    { key: 'mechanics',       icon: '🖱️', name: 'Mechanics',       cls: 'sec-pink',   count: () => Object.keys(MECHANICS_DB).length },
    { key: 'aoe_types',       icon: '🎯', name: 'AOE Types',       cls: 'sec-teal',   count: () => Object.keys(AOE_TYPES_DB).length },
    { key: 'copy_techniques', icon: '📋', name: 'Copy Techniques', cls: 'sec-indigo', count: () => Object.keys(COPY_TECHNIQUES_DB).length },
    { key: 'modifiers',       icon: '🌀', name: 'Modifiers',       cls: 'sec-orange', count: () => Object.values(PORTAL_MODIFIERS).flat().length },
    { key: 'grades',          icon: '📊', name: 'Grades',          cls: 'sec-green',  count: () => Object.keys(STAT_GRADES).length },
    { key: 'bestiary',        icon: '👹', name: 'Bestiary',        cls: 'sec-red',    count: () => Object.keys(ENEMY_TYPES).length },
    { key: 'tierlist',        icon: '🏆', name: 'Tier List',       cls: 'sec-gold',   count: () => new Set(TIER_LIST.tabs.flatMap(t => Object.values(t.tiers).flat().map(e => e[0]))).size }
];
const INDEX_GRADE_COLORS = { SSS: "#06b2d4", SS: "#e5e4e2", S: "#eab308", A: "#a855f7", B: "#3b82f6", C: "#777" };
const INDEX_TIER_COLORS = { easy: '#2ecc71', medium: '#f1c40f', hard: '#e67e22', nightmare: '#8e44ad' };
// The unit list remembers its filter, so going into a unit and back lands where you were.
let indexUnitFilter = { rarity: 'All', q: '' };

// onclick="fn(arg)" with the argument safely quoted, whatever characters a key contains.
function ixCall(fn, arg) {
    return `${fn}(${escapeHtmlAttr(JSON.stringify(arg))})`;
}

function indexCategoryName(key) {
    const c = INDEX_CATEGORIES.find(c => c.key === key);
    return c ? c.name : 'Index';
}

/* Draws the sheet. `trail` is the breadcrumb after "Index": a list of { label, key } where key opens
   that category; the last entry is the page itself. `back` puts a back button in the header. */
function renderIndexSheet(activeKey, trail, mainHtml, back) {
    const crumbs = [`<a onclick="openIndex()">Index</a>`];
    trail.forEach((t, i) => {
        crumbs.push('<span class="sep">/</span>');
        crumbs.push(i === trail.length - 1 ? `<b>${t.label}</b>` : `<a onclick="${ixCall('openIndexCategory', t.key)}">${t.label}</a>`);
    });
    if (!trail.length) crumbs[0] = '<b>Index</b>';
    const rail = INDEX_CATEGORIES.map(c =>
        `<button class="${c.key === activeKey ? 'on' : ''}" onclick="${ixCall('openIndexCategory', c.key)}">${c.name} <em>${c.count()}</em></button>`
    ).join('');
    document.getElementById('modal-title').innerText = 'GAME INDEX';
    document.getElementById('modal-body').innerHTML = `
        <div class="ix-sheet">
            <div class="ix-head">
                ${back ? `<button class="ui-btn sec ix-back" onclick="${back.onclick}">← ${back.label}</button>` : ''}
                <div class="ix-crumb">${crumbs.join(' ')}</div>
                <button class="ui-x" onclick="closeModal()" title="Close">×</button>
            </div>
            <div class="ix-body">
                <div class="ix-rail">${rail}</div>
                <div class="ix-main">${mainHtml}</div>
            </div>
        </div>`;
    document.getElementById('modal-overlay').style.display = 'flex';
    const main = document.querySelector('.ix-main');
    if (main) main.scrollTop = 0;
}

// The back button on a detail page: to the category it came from.
function indexBack(key) {
    return { label: indexCategoryName(key), onclick: ixCall('openIndexCategory', key) };
}

function openIndex() {
    const cards = INDEX_CATEGORIES.map(c => `
        <div class="index-cat ${c.cls}" onclick="${ixCall('openIndexCategory', c.key)}">
            <div class="index-cat-icon">${c.icon}</div>
            <div class="index-cat-name">${c.name}</div>
            <div class="index-cat-sub">${c.count()} entries</div>
        </div>`).join('');
    renderIndexSheet(null, [], `<div class="index-grid">${cards}</div>`);
}

// A tile in an Index grid. art is HTML; owned shows the green check.
function ixTileHTML({ onclick, color, art, name, owned, contain, spoiled }) {
    return `<button class="ix-tile${spoiled ? ' spoil' : ''}" style="--c:${color};" onclick="${onclick}" title="${escapeHtmlAttr(name)}">
        <div class="art${contain ? ' contain' : ''}">${art}</div><div class="band"></div><div class="nm">${name}</div>
        ${owned ? '<span class="owned">✓</span>' : ''}
    </button>`;
}

// A row in an Index list.
function ixRowHTML({ onclick, color, name, sub, end }) {
    return `<button class="ix-row" style="--c:${color};" onclick="${onclick}">
        <span><span class="nm">${name}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</span>
        <span class="end">${end || '▶'}</span>
    </button>`;
}

function renderIndexUnitGrid() {
    const grid = document.getElementById('ix-unit-grid');
    if (!grid) return;
    const q = indexUnitFilter.q.trim().toLowerCase();
    const owned = new Set((player.inventory || []).map(u => u.dbId));
    const list = [...UNITS_DB]
        .sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity))
        .filter(u => {
            const hidden = isSpoiled(u);
            // A hidden unit's rarity and name are part of the spoiler, so filters never surface one.
            if (indexUnitFilter.rarity !== 'All' && (hidden || u.rarity !== indexUnitFilter.rarity)) return false;
            if (!q) return true;
            if (hidden) return false;
            return u.name.toLowerCase().includes(q) || (u.tags || []).some(t => t.toLowerCase().includes(q));
        });
    grid.innerHTML = list.map(u => {
        const hidden = isSpoiled(u);
        return ixTileHTML({
            onclick: `showUnitIndexDetail(${u.id})`,
            color: hidden ? 'var(--border-strong)' : RARITY_COLORS[u.rarity],
            art: hidden ? SPOILER_ICON : (u.image ? `<img src="${u.image}" alt="" loading="lazy">` : u.icon),
            name: sName(u),
            owned: !hidden && owned.has(u.id),
            spoiled: hidden
        });
    }).join('') || '<div class="ui-empty">No units match.</div>';
    document.querySelectorAll('.ix-filters .ui-chip[data-r]').forEach(c => c.classList.toggle('on', c.dataset.r === indexUnitFilter.rarity));
}

function setIndexUnitRarity(r) { indexUnitFilter.rarity = r; renderIndexUnitGrid(); }
function setIndexUnitSearch(q) { indexUnitFilter.q = q; renderIndexUnitGrid(); }

function openIndexCategory(category) {
    const trail = [{ label: indexCategoryName(category), key: category }];
    let html = '';

    if (category === 'units') {
        const counts = {};
        UNITS_DB.forEach(u => { counts[u.rarity] = (counts[u.rarity] || 0) + 1; });
        const chips = [`<button class="ui-chip" data-r="All" onclick="setIndexUnitRarity('All')">All <em>${UNITS_DB.length}</em></button>`]
            .concat([...RARITIES].reverse().filter(r => counts[r]).map(r =>
                `<button class="ui-chip" data-r="${r}" style="--c:${RARITY_COLORS[r]};" onclick="${ixCall('setIndexUnitRarity', r)}"><i></i>${r} <em>${counts[r]}</em></button>`));
        html = `
            <div class="ix-filters">${chips.join('')}
                <input id="ix-unit-search" class="ix-search" type="search" placeholder="Search units or tags" value="${escapeHtmlAttr(indexUnitFilter.q)}" oninput="setIndexUnitSearch(this.value)">
            </div>
            <div id="ix-unit-grid" class="ix-grid"></div>`;
        renderIndexSheet(category, trail, html);
        renderIndexUnitGrid();
        return;
    }

    if (category === 'tierlist') {
        renderIndexSheet(category, trail, renderTierListHTML());
        return;
    }

    if (category === 'items') {
        // Every type gets a group, the common ones first, anything new added later goes on the end.
        const order = ['Normal', 'Consumable', 'Experience Booster', 'Totem', 'Evolution', 'Portal', 'Capsule', 'Skin'];
        const types = order.concat([...new Set(ITEMS_DB.map(i => i.type))].filter(t => !order.includes(t)));
        types.forEach(type => {
            const items = ITEMS_DB.filter(i => i.type === type);
            if (!items.length) return;
            html += `<div class="ix-group"><div class="ui-sect">${type} items · ${items.length}</div><div class="ix-grid">${items.map(i => ixTileHTML({
                onclick: ixCall('showItemIndexDetail', i.id),
                color: RARITY_COLORS[i.rarity] || 'var(--border-strong)',
                art: i.img ? `<img src="${i.img}" alt="" onerror="this.replaceWith(document.createTextNode('${i.icon || '❓'}'))">` : (i.icon || '❓'),
                name: i.name, contain: true,
                owned: ((player.items || {})[i.id] || 0) > 0
            })).join('')}</div></div>`;
        });
    }

    else if (category === 'equipment') {
        const owned = new Set(player.equipmentInventory || []);
        html = `<div class="ix-grid">${[...EQUIPMENT_DB].sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity)).map(e => ixTileHTML({
            onclick: `showEquipIndexDetail(${e.id})`,
            color: RARITY_COLORS[e.rarity],
            art: e.image ? `<img src="${e.image}" alt="" loading="lazy" onerror="this.replaceWith(document.createTextNode('${e.icon}'))">` : e.icon,
            name: e.name, contain: true, owned: owned.has(e.id)
        })).join('')}</div>`;
    }

    else if (category === 'pets') {
        const owned = new Set(player.petInventory || []);
        html = `<p class="ix-note">A Pet is a second equippable slot alongside Equipment. Rare and Epic pets carry one passive, Legendary two, Mythic and above three or more. Some are exclusive to a tag or role. ✓ marks the ones you own.</p>
            <div class="ix-grid">${[...PETS_DB].sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity)).map(p => ixTileHTML({
                onclick: ixCall('showPetIndexDetail', p.id),
                color: RARITY_COLORS[p.rarity] || '#fff',
                art: p.image ? `<img src="${p.image}" alt="" onerror="this.replaceWith(document.createTextNode('${p.icon}'))">` : p.icon, name: p.name, owned: owned.has(p.id)
            })).join('')}</div>`;
    }

    else if (category === 'traits') {
        const rowFor = ([key, t]) => ixRowHTML({
            onclick: ixCall('showTraitIndexDetail', key),
            color: t.hyper ? '#f39c12' : RARITY_COLORS[t.rarity],
            name: key, sub: t.desc, end: `${t.rarity} ▶`
        });
        // Per-tier roll odds, the same bands performReroll() uses. Ascender is Hyper-only.
        const odds = rows => `<div class="ix-odds">${rows.map(([label, pct]) =>
            `<div class="ui-kv" style="--c:${RARITY_COLORS[label]};"><span>${label}</span><b>${pct}%</b></div>`).join('')}</div>`;
        const base = [['Celestial', '0.1'], ['Mythic', '0.9'], ['Legendary', '4'], ['Epic', '15'], ['Rare', '80']];
        const normal = Object.entries(TRAITS).filter(([, t]) => !t.hyper).map(rowFor).join('');
        const hyper = Object.entries(TRAITS).filter(([, t]) => t.hyper).map(rowFor).join('');
        html = `<p class="ix-note">Roll odds per Reroll Shard. Luck boosts raise the top tiers. Pity guarantees a Legendary by 50 rolls, a Mythic by 175 and a Celestial by 500, per unit.</p>
            ${odds(base)}
            <div class="ix-list">${normal}</div>
            ${hyper ? `<div class="ix-group" style="margin-top:8px;"><div class="ui-sect" style="color:#f39c12;">Hyper traits</div>
                <p class="ix-note">Only rollable on a FULLY ascended unit (5 gold stars and all 10 Ascension+ red stars). Once a unit qualifies it rolls Hyper traits <b>exclusively</b>, it can never roll a normal one again. Every Hyper Trait carries an extra passive on top of its stats, and the pool reaches one tier further than the normal one: <b style="color:${RARITY_COLORS.Ascender};">ASCENDER</b>, at 0.01%, which pity will never grant.</p>
                ${odds([['Ascender', '0.01']].concat(base))}
                <div class="ix-list">${hyper}</div></div>` : ''}`;
    }

    else if (category === 'bestiary') {
        // Sorted by the wave they start appearing, so it reads as a difficulty ladder.
        html = `<div class="ix-list">${Object.entries(ENEMY_TYPES)
            .sort((a, b) => (a[1].unlockWave || 0) - (b[1].unlockWave || 0))
            .map(([key, e]) => {
                const traits = [];
                if (e.healthMultiplier && e.healthMultiplier !== 1) traits.push(`${e.healthMultiplier}× HP`);
                if (e.shieldHits) traits.push(`🛡️ ${e.shieldHits}`);
                if (e.isResistant) traits.push('Resistant');
                if (e.isCamo) traits.push('🫥 Camouflaged');
                if (e.speedMultiplier && e.speedMultiplier !== 1) traits.push(`${e.speedMultiplier}× Speed`);
                return ixRowHTML({
                    onclick: ixCall('showBestiaryDetail', key), color: e.color,
                    name: `<span style="display:inline-block; width:12px; height:12px; border-radius:50%; background:${e.color}; margin-right:8px; vertical-align:-1px;"></span>${key}`,
                    sub: `From Wave ${e.unlockWave || 1}${traits.length ? ' · ' + traits.join(' · ') : ''}`
                });
            }).join('')}</div>`;
    }

    else if (category === 'statuses' || category === 'mechanics' || category === 'aoe_types' || category === 'copy_techniques') {
        const src = { statuses: [STATUS_EFFECTS_DB, 'showStatusIndexDetail'], mechanics: [MECHANICS_DB, 'showMechanicIndexDetail'],
                      aoe_types: [AOE_TYPES_DB, 'showAoeTypeIndexDetail'], copy_techniques: [COPY_TECHNIQUES_DB, 'showCopyTechniqueIndexDetail'] }[category];
        html = `<div class="ix-list">${Object.entries(src[0]).map(([key, s]) => ixRowHTML({
            onclick: ixCall(src[1], key), color: s.color, name: `${s.icon} ${s.name}`, sub: s.desc
        })).join('')}</div>`;
    }

    else if (category === 'modifiers') {
        html = Object.entries(PORTAL_MODIFIERS).map(([tier, mods]) => `
            <div class="ix-group"><div class="ui-sect" style="text-transform:uppercase;">${tier} · ${mods.length}</div>
            <div class="ix-list">${mods.map(m => ixRowHTML({
                onclick: `showModifierIndexDetail(${escapeHtmlAttr(JSON.stringify(tier))}, ${escapeHtmlAttr(JSON.stringify(m.id))})`,
                color: INDEX_TIER_COLORS[tier] || '#aaa', name: `${m.icon} ${m.name}`, sub: m.desc
            })).join('')}</div></div>`).join('');
    }

    else if (category === 'grades') {
        html = `<p class="ix-note">Grades are permanent stat multipliers assigned when a unit is summoned. They cannot be changed.</p>
            <div class="ix-list">${["SSS", "SS", "S", "A", "B", "C"].map(g => {
                const s = STAT_GRADES[g];
                return ixRowHTML({ onclick: ixCall('showGradeIndexDetail', g), color: INDEX_GRADE_COLORS[g], name: g,
                    sub: s ? `Damage ×${s.dmg.toFixed(2)} · SPA ×${s.spa.toFixed(2)} · Range ×${s.rng.toFixed(2)}` : '' });
            }).join('')}</div>`;
    }

    renderIndexSheet(category, trail, html);
}

/* ---- Index detail pages ---- */

// Renders an obtainment list as its own block. Empty list renders nothing at all.
function obtainmentHTML(sources) {
    if (!sources || !sources.length) return '';
    return `<div class="ix-group"><div class="ui-sect">Where to get it</div>
        <div class="ui-kv ix-sources">${sources.map(s => `<div>${s.icon} ${s.label}</div>`).join('')}</div></div>`;
}

// What kind of passive this is, read from the same wording that decides whether it gets a button.
function passiveKindLabel(p) {
    const d = String(p.desc || '').toLowerCase();
    if (d.includes('not a manual ability') || d.includes('not manually activated')) return null;
    if (d.includes('toggle ability')) return 'Toggle';
    if (d.includes('menu ability')) return 'Menu';
    if (d.includes('manual ability')) return 'Manual';
    return null;
}

function ixPassiveCards(passives, nameKey, color) {
    const selfTerms = Object.fromEntries(passives.map(p => [p[nameKey], p.desc]));
    return passives.map(p => {
        const kind = passiveKindLabel(p);
        return `<div class="ui-pcard"${color ? ` style="--c:${color};"` : ''}><div class="t">${p[nameKey]} <span class="ui-ptype${kind ? '' : ' pas'}">${kind || 'Passive'}</span></div>
            <p>${linkGlossaryTerms(p.desc, selfTerms)}</p></div>`;
    }).join('');
}

// The big framed icon + name block used by every page but the unit page.
function ixHeroHTML({ color, art, tag, name, sub, nameStyle }) {
    return `<div class="ix-hero">
        <div class="ui-frame" style="--c:${color};"><div>${art}</div></div>
        <div class="ix-title">${tag ? `<span><span class="ui-rtag" style="--c:${color};">${tag}</span></span>` : ''}
            <h2 style="${nameStyle || ''}">${name}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div>
    </div>`;
}

function showUnitIndexDetail(id) {
    const u = getUnitDb(id);
    if (!u) return;
    const color = RARITY_COLORS[u.rarity];
    const hidden = isSpoiled(u);
    const kv = (label, value, extra = '') => `<div class="ui-kv"><span>${label}</span><b${extra}>${value}</b></div>`;

    const portrait = hidden
        ? `<div class="ui-frame ix-portrait" style="--c:var(--border-strong);"><div class="spoiler-plate" style="width:100%; font-size:48px;">${SPOILER_ICON}</div></div>`
        : `<div class="ui-frame ix-portrait" style="--c:${color};"><div>${u.image ? `<img src="${u.image}" alt="">` : u.icon}</div><span class="ui-rtag" style="--c:${color};">${u.rarity}</span></div>`;

    // Farm units don't attack, so DMG/SPA are meaningless placeholder values, show money per wave instead.
    const farmType = getFarmPassiveType(u.passives);
    const stats = [];
    if (farmType) {
        const fp = u.passives.find(p => p.type === farmType);
        stats.push(kv('$ / wave', `$${formatNum(fp.value || 0)}`, ' style="color:#ffd36b"'));
        if (u.stats.rng > 0) stats.push(kv('Range', u.stats.rng));
    } else {
        stats.push(kv('Damage', formatNum(u.stats.dmg)), kv('Range', u.stats.rng), kv('SPA', `${u.stats.spa}s`));
        const crit = u.critChance != null ? u.critChance : (u.stats.critChance || 0);
        if (crit > 0) stats.push(kv('Crit', `${Math.round(crit * 100)}% · ×${(u.critDamage || u.stats.critDamage || 1.5).toFixed(2)}`));
    }
    if (u.stats.horseSpeed) stats.push(kv('🐎 Speed', u.stats.horseSpeed));
    stats.push(kv('Placement', `$${(u.cost || 0).toLocaleString()}`, ' style="color:#ffd36b"'));
    if (u.maxPlacements) stats.push(kv('Max placed', u.maxPlacements));

    // AOE and what every hit inflicts, side by side. A unit with no AOE just doesn't get the tile.
    const extras = [];
    if (u.aoe && u.aoe !== 'None') extras.push(`<div class="ui-kv"><span>AOE</span><b style="font-size:13.5px">${u.aoe}${u.aoeVal != null ? ` · ${u.aoeVal}` : ''}</b></div>`);
    if (!hidden && !u.noAttack && (u.statuses || []).length)
        extras.push(`<div class="ui-kv"><span>Inflicts</span><div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:2px;">${u.statuses.map(inflictedStatusChip).join('')}</div></div>`);

    const passives = hidden ? spoilerBlockHTML(u, 'passives')
        : ((u.passives || []).length ? ixPassiveCards(u.passives, 'type') : '<div class="ui-empty">No passives.</div>');

    let special = '';
    if (!hidden && u.ascenderBoost) special += `<div class="ui-pcard" style="--c:var(--ascender);"><div class="t">Ascender Boost: ${u.ascenderBoost.name}</div><p>${u.ascenderBoost.desc}</p><small>Only active if this unit is in the first team slot.</small></div>`;
    if (!hidden && u.gimmick) special += `<div class="ui-pcard" style="--c:${u.gimmick.color || 'var(--ascender)'};"><div class="t">${u.gimmick.icon || '✦'} Gimmick: ${u.gimmick.name}</div><p>${u.gimmick.desc}</p><small>Unique to this Ascender, always active.</small></div>`;

    // Evolutions link straight to the unit they become.
    let evo = '';
    if (u.evolvesTo) {
        const names = Array.isArray(u.evolvesTo) ? u.evolvesTo : [u.evolvesTo];
        evo = hidden ? `<div class="ui-kv"><span>Evolves into</span><b class="ui-empty">${SPOILER_LABEL}</b></div>`
            : `<div class="ui-kv"><span>Evolves into</span><div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:3px;">${names.map(n => {
                const t = UNITS_DB.find(x => x.name === n);
                return t ? `<button class="ui-chip" style="--c:${RARITY_COLORS[t.rarity]};" onclick="showUnitIndexDetail(${t.id})"><i></i>${sName(t)}</button>` : `<span class="ui-chip">${n}</span>`;
            }).join('')}</div></div>`;
    } else if (u.isEvolved && !hidden) {
        evo = `<div><span class="ui-chip" style="--c:${color};"><i></i>Evolved unit</span></div>`;
    }

    const tags = sTags(u);
    const left = `<div class="ix-col">
        ${portrait}
        ${tags.length ? `<div class="ix-tags">${tags.map(t => `<span class="ui-chip">${t}</span>`).join('')}</div>` : ''}
        ${evo}
        ${hidden ? '' : obtainmentHTML(getUnitObtainment(id))}
    </div>`;
    const right = `<div class="ix-col">
        <div class="ix-title"><h2 style="${sNameStyle(u)}">${sName(u)}</h2></div>
        <div class="ix-stats">${stats.join('')}</div>
        ${extras.length ? `<div class="ix-stats" style="grid-template-columns:repeat(${extras.length}, 1fr);">${extras.join('')}</div>` : ''}
        <div class="ui-sect">Passives${!hidden && u.passives ? ` · ${u.passives.length}` : ''}</div>
        <div class="ix-list">${passives}</div>
        ${special ? `<div class="ix-list">${special}</div>` : ''}
    </div>`;
    renderIndexSheet('units', [{ label: 'Units', key: 'units' }, { label: sName(u) }],
        `<div class="ix-detail">${left}${right}</div>`, indexBack('units'));
}

function showEquipIndexDetail(id) {
    const e = EQUIPMENT_DB.find(x => x.id === id);
    if (!e) return;
    const color = RARITY_COLORS[e.rarity];
    const owned = (player.equipmentInventory || []).includes(e.id);
    const art = e.image ? `<img src="${e.image}" alt="" onerror="this.replaceWith(document.createTextNode('${e.icon}'))">` : e.icon;
    renderIndexSheet('equipment', [{ label: 'Equipment', key: 'equipment' }, { label: e.name }], `
        <div class="ix-detail wide-side">
            <div class="ix-col">
                ${ixHeroHTML({ color, art, tag: `${e.rarity} equipment`, name: e.name, sub: owned ? '✓ In your collection' : 'Not owned yet' })}
                ${equipRequirementHTML(e)}
                <p class="ix-prose">${e.desc}</p>
            </div>
            <div class="ix-col">${obtainmentHTML(getEquipObtainment(e.id)) || '<div class="ui-empty">No listed source.</div>'}</div>
        </div>`, indexBack('equipment'));
}

function showPetIndexDetail(id) {
    const p = PETS_DB.find(x => x.id === id);
    if (!p) return;
    const color = RARITY_COLORS[p.rarity] || '#fff';
    const owned = (player.petInventory || []).includes(p.id);
    const restriction = (typeof PET_RESTRICTIONS !== 'undefined' && PET_RESTRICTIONS[p.id]) ? PET_RESTRICTIONS[p.id].msg : null;
    const n = (p.passives || []).length;
    renderIndexSheet('pets', [{ label: 'Pets', key: 'pets' }, { label: p.name }], `
        <div class="ix-detail wide-side">
            <div class="ix-col">
                ${ixHeroHTML({ color, art: petIconHTML(p, 76), tag: `${p.rarity} pet`, name: p.name, sub: `${n} passive${n === 1 ? '' : 's'} · ${owned ? '✓ In your collection' : 'Not owned yet'}` })}
                ${restriction ? `<div class="ui-kv" style="border-color:rgba(245,166,35,.45);"><span>Restriction</span><small style="color:#f5c453;">🔒 ${restriction}</small></div>` : ''}
                ${p.desc ? `<p class="ix-prose" style="font-style:italic;">${p.desc}</p>` : ''}
                <div class="ui-sect">Passives · ${n}</div>
                <div class="ix-list">${n ? ixPassiveCards(p.passives, 'name', color) : '<div class="ui-empty">None.</div>'}</div>
            </div>
            <div class="ix-col">${obtainmentHTML(getPetObtainment(p.id))}</div>
        </div>`, indexBack('pets'));
}

// "Requirement" line for gear that only fits certain units.
function equipRequirementHTML(e) {
    const tags = equipRequiredTags(e);
    let req = null;
    if (e.restrictedTo) req = e.restrictedTo;
    else if (tags.length) req = tags.map(t => `'${t}'`).join(' + ') + ` tag${tags.length > 1 ? 's' : ''}`;
    if (!req) return '';
    return `<div class="ui-kv" style="border-color:rgba(245,166,35,.45);"><span>Requires</span><small style="color:#f5c453;">🔒 ${req}</small></div>`;
}

/* One row of a multiplier list: a bar that grows with the size of the change, green when it helps
   and red when it hurts. SPA is inverted, a lower number is faster. */
function ixMultRow(label, mult, invert) {
    if (mult == null || mult === 1) return `<div class="ix-mult"><span>${label}</span><div class="ui-bar"><i style="width:0"></i></div><b style="color:var(--text-faint)">—</b></div>`;
    const pct = (mult - 1) * 100;
    const good = invert ? pct < 0 : pct > 0;
    const color = good ? '#34d17a' : '#ef4b4b';
    return `<div class="ix-mult"><span>${label}</span><div class="ui-bar" style="--c:${color};"><i style="width:${Math.min(100, Math.abs(pct) * 2)}%"></i></div><b style="color:${color}">×${mult.toFixed(2)}</b></div>`;
}

function showTraitIndexDetail(key) {
    const t = TRAITS[key];
    if (!t) return;
    const color = t.hyper ? '#f39c12' : RARITY_COLORS[t.rarity];

    /* Roll odds, taken from the same bands performReroll() uses so the two can't drift apart.
       Within a tier the roll picks evenly, so a specific trait's real odds are the tier's odds
       divided by how many traits share that tier IN ITS OWN POOL. */
    const TIER_ODDS = { Ascender: "0.01", Celestial: "0.1", Mythic: "0.9", Legendary: "4", Epic: "15", Rare: "80" };
    const tierPct = TIER_ODDS[t.rarity] || "?";
    const siblings = Object.entries(TRAITS).filter(([, v]) => !!v.hyper === !!t.hyper && v.rarity === t.rarity);
    const exactPct = parseFloat(tierPct) / (siblings.length || 1);
    const exactStr = exactPct >= 0.01 ? exactPct.toFixed(2) : exactPct.toPrecision(2);

    let strategy = "General purpose";
    const s = t.stats || {};
    if (s.dmg > 1.1) strategy = "Main DPS units";
    if (s.spa < 0.9) strategy = "Status effect units, spammers and money farms";
    if (s.rng > 1.1) strategy = "Snipers and support units (buff auras)";
    if (key === "Solar" || key === "Lunar") strategy = "Fast attackers (to apply the buff quickly)";
    if (key === "Godspeed") strategy = "Debuffers (slow and stun) and farms";
    if (key === "The One") strategy = "God tier. Put it on your best unit.";

    const hasStats = t.stats && Object.keys(t.stats).length > 0;
    const others = siblings.filter(([k]) => k !== key);
    renderIndexSheet('traits', [{ label: 'Traits', key: 'traits' }, { label: key }], `
        <div class="ix-detail wide-side">
            <div class="ix-col">
                ${ixHeroHTML({ color, art: `<b style="font-size:36px; color:${color};">${key.charAt(0)}</b>`, tag: `${t.rarity}${t.hyper ? ' · Hyper' : ''} trait`, name: key, sub: t.desc })}
                ${t.hyper ? `<div class="ui-kv" style="border-color:rgba(243,156,18,.45);"><small style="color:#f5cb7a;">🔶 Only rollable on a FULLY ascended unit (5 gold stars and all 10 Ascension+ red stars). Rolling one replaces the unit's normal trait.</small></div>` : ''}
                ${t.passive ? `<div class="ui-pcard" style="--c:${color};"><div class="t">Hyper passive: ${t.passive.name}</div><p>${t.passive.desc}</p></div>` : ''}
                <div class="ui-sect">Stat changes</div>
                ${hasStats ? `<div class="ix-mults">${ixMultRow('Damage', s.dmg)}${ixMultRow('Range', s.rng)}${ixMultRow('SPA', s.spa, true)}</div>`
                           : '<div class="ui-empty">No raw stat multipliers.</div>'}
                <div class="ui-sect">Best on</div>
                <p class="ix-prose">${strategy}</p>
            </div>
            <div class="ix-col">
                <div class="ui-kv"><span>Roll chance</span><b style="font-size:22px;">${exactStr}%</b><small>${tierPct}% to roll ${t.rarity}, then 1 of ${siblings.length} ${t.rarity} trait${siblings.length === 1 ? '' : 's'}${t.hyper ? ' in the Hyper pool' : ''}</small></div>
                <div class="ui-kv"><span>Rolled with</span><b style="font-size:13.5px;">Reroll Shards</b><small>Upgrade screen, trait reroll</small></div>
                ${others.length ? `<div class="ui-kv" style="border-style:dashed;"><span>Same tier</span><div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:4px;">${others.map(([k]) =>
                    `<button class="ui-chip" onclick="${ixCall('showTraitIndexDetail', k)}">${k}</button>`).join('')}</div></div>` : ''}
            </div>
        </div>`, indexBack('traits'));
}

function showGradeIndexDetail(grade) {
    const s = STAT_GRADES[grade];
    if (!s) return;
    const color = INDEX_GRADE_COLORS[grade];
    renderIndexSheet('grades', [{ label: 'Grades', key: 'grades' }, { label: grade }], `
        <div class="ix-col" style="max-width:640px;">
            ${ixHeroHTML({ color, art: `<b style="font-size:34px; color:${color};">${grade}</b>`, tag: 'Grade', name: `Grade ${grade}`, sub: 'Stat multipliers' })}
            <div class="ix-mults">${ixMultRow('Damage', s.dmg)}${ixMultRow('Range', s.rng)}${ixMultRow('SPA', s.spa, true)}</div>
            <p class="ix-note">Grades are permanent stat multipliers assigned when a unit is summoned. They cannot be changed.</p>
        </div>`, indexBack('grades'));
}

// Bestiary detail, what this enemy type actually does to you, in plain terms.
function showBestiaryDetail(key) {
    const e = ENEMY_TYPES[key];
    if (!e) return;

    // Human-readable notes derived from the raw numbers, so players don't have to interpret them.
    const notes = [];
    if (e.healthMultiplier > 1) notes.push(`Has <b>${e.healthMultiplier}×</b> the health of a Basic enemy at the same wave.`);
    else if (e.healthMultiplier < 1) notes.push(`Has only <b>${e.healthMultiplier}×</b> the health of a Basic enemy.`);
    else notes.push(`Baseline health, every other enemy is measured against this one.`);
    if (e.shieldHits) notes.push(`Carries a shield that absorbs the first <b>${e.shieldHits}</b> hits outright, no matter how strong they are. Shield-breaking and shield-piercing effects tear through it.`);
    if (e.isResistant) notes.push(`<b>Immune to every status effect</b>, freezes, stuns, bleeds and burns all slide off. Bring raw damage.`);
    if (e.isCamo) notes.push(`<b>Camouflaged</b>, your units cannot TARGET it unless a passive says they can see camouflage. It is still hit normally by anything that doesn't pick a target: AOE splash aimed at another enemy, aura and tick damage, Traps, entrance damage and Domains.`);
    if (e.speedMultiplier && e.speedMultiplier > 1) notes.push(`Moves at <b>${e.speedMultiplier}×</b> normal speed, so it reaches your base far sooner than anything else on the track.`);
    else if (e.speedMultiplier && e.speedMultiplier < 1) notes.push(`Moves at <b>${e.speedMultiplier}×</b> normal speed, a slow walk that gives you time to chew through all that health.`);
    if (e.radius >= 16) notes.push(`Physically large, so AOE attacks reach it easily.`);
    if (key === 'Boss') notes.push(`Appears as the final wave of a stage (or every 10th wave in Infinite).`);
    if (e.isWandering) {
        notes.push(`A <b>WANDERING UNIT</b>. It is never part of a normal wave and is not guaranteed to appear on any one stage: it rolls once, right as you are about to win, and if it shows up it takes a <b>final wave of its own, one past the stage's limit</b>. Its health bar is pinned to the top of the screen and it wears the art of the unit it represents.`);
        notes.push(`Fights in <b>PHASES</b>. When a bar empties it is stunned for 1s, heals to the next bar one step weaker (10×, 9×, 8× ... a Boss's health), and carries on. Only the last bar counts as a kill. Letting it reach your base costs a life like any other leak, the stage is still won, but its rewards are not.`);
        (typeof WANDERING_BOSSES !== 'undefined' ? WANDERING_BOSSES : []).forEach(w => {
            const where = (w.maps || []).map(k => (MAPS[k] || RAID_MAPS[k] || {}).name || k).join(' and ');
            const drops = (w.rewards || []).filter(r => r.type === 'unit').map(r => { const d = getUnitDb(r.id); return d ? sName(d) : r.name; });
            notes.push(`<b style="color:${w.color}">${w.name}, ${w.title}</b>: ${Math.round((w.chance || 0) * 100)}% to appear on ${where}. ${w.phases} phases.${drops.length ? ` Drops <b>${drops.join(', ')}</b>.` : ''}<br><i style="color:var(--text-muted)">${w.flavor || ''}</i>`);
        });
    }
    const kv = (label, val) => `<div class="ui-kv"><span>${label}</span><b>${val}</b></div>`;
    const dot = Math.max(22, Math.min(52, e.radius * 2.6));
    renderIndexSheet('bestiary', [{ label: 'Bestiary', key: 'bestiary' }, { label: key }], `
        <div class="ix-col">
            ${ixHeroHTML({ color: e.color, art: `<span style="width:${dot}px; height:${dot}px; border-radius:50%; background:${e.color}; box-shadow:0 0 18px ${e.color}88;"></span>`, tag: 'Enemy', name: key, sub: `First appears on wave ${e.unlockWave || 1}` })}
            <div class="ix-stats">
                ${kv('Health', e.healthMultiplier + '×')}${kv('Speed', (e.speedMultiplier || 1) + '×')}${kv('Shield hits', e.shieldHits || 'None')}
                ${kv('Status immune', e.isResistant ? 'Yes' : 'No')}${kv('Camouflaged', e.isCamo ? 'Yes' : 'No')}${kv('Size', e.radius)}
            </div>
            <div class="ui-sect">What it does</div>
            <div class="ix-list">${notes.map(n => `<div class="ui-pcard" style="--c:${e.color};"><p>${n}</p></div>`).join('')}</div>
        </div>`, indexBack('bestiary'));
}

// The status, mechanic, AOE type and copy technique pages share one simple layout.
function ixSimpleDetail(category, entry, kind) {
    renderIndexSheet(category, [{ label: indexCategoryName(category), key: category }, { label: entry.name }], `
        <div class="ix-col" style="max-width:760px;">
            ${ixHeroHTML({ color: entry.color, art: `<span style="font-size:38px;">${entry.icon}</span>`, tag: kind, name: entry.name })}
            <div class="ui-sect">${kind === 'Portal modifier' ? 'Effect' : 'What it does'}</div>
            <p class="ix-prose">${entry.desc}</p>
            ${entry.notes ? `<div class="ui-sect">Notes</div><p class="ix-prose">${entry.notes}</p>` : ''}
        </div>`, indexBack(category));
}

function showStatusIndexDetail(key) { if (STATUS_EFFECTS_DB[key]) ixSimpleDetail('statuses', STATUS_EFFECTS_DB[key], 'Status effect'); }
function showMechanicIndexDetail(key) { if (MECHANICS_DB[key]) ixSimpleDetail('mechanics', MECHANICS_DB[key], 'Mechanic'); }
function showAoeTypeIndexDetail(key) { if (AOE_TYPES_DB[key]) ixSimpleDetail('aoe_types', AOE_TYPES_DB[key], 'AOE type'); }
function showCopyTechniqueIndexDetail(key) { if (COPY_TECHNIQUES_DB[key]) ixSimpleDetail('copy_techniques', COPY_TECHNIQUES_DB[key], 'Copy technique'); }

function showModifierIndexDetail(tier, id) {
    const m = (PORTAL_MODIFIERS[tier] || []).find(x => x.id === id);
    if (!m) return;
    ixSimpleDetail('modifiers', { ...m, color: INDEX_TIER_COLORS[tier] || '#fff' }, 'Portal modifier');
    const sub = document.querySelector('.ix-hero .ui-rtag');
    if (sub) sub.textContent = `${tier} portal modifier`;
}

/* "INFLICTED STATUSES": what a unit's attacks apply on EVERY hit. Read straight from its own
   `statuses` list, so every unit that already exists shows it with no new data. Statuses that only
   come from a cycling passive or a piece of gear are described by whatever grants them. */
function inflictedStatusChip(s) {
    const d = STATUS_EFFECTS_DB[s.type];
    const name = d ? d.name : String(s.type).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    const bits = [];
    if (s.value != null) bits.push(`${Math.round(s.value * 100)}%`);   // Slow / Vulnerable strength
    if (s.duration != null) bits.push(`${s.duration}s`);
    const color = d ? d.color : 'var(--text-muted)';
    return `<span class="status-chip" style="color:${color};" title="${escapeHtmlAttr(d ? d.desc : name)}">${d ? d.icon + ' ' : ''}${name}${bits.length ? ` <small>${bits.join(' · ')}</small>` : ''}</span>`;
}
function inflictedStatusesHTML(db) {
    if (!db || db.noAttack || isSpoiled(db)) return '';
    const list = db.statuses || [];
    const body = list.length
        ? `<div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:4px;">${list.map(inflictedStatusChip).join('')}</div>`
        : `<div class="passive-desc">None. This unit's attacks don't inflict anything on their own.</div>`;
    return `<div class="passive-entry" style="--pc: #e67e22;">
        <div class="passive-header">🎯 Inflicted Statuses</div>
        ${body}
    </div>`;
}

function escapeHtmlAttr(str) {
    return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Passive `type` names are authored with curly quotes ('Taunt') while desc prose
// referencing them uses straight quotes ('Taunt'), normalize so both compare equal.
function normalizeQuotes(str) {
    return String(str).replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
}

// Wraps recognized status effects, mechanics, and unit-specific self-referenced
// passives (e.g. "'Taunt'" referenced by other Gojo passives) in hoverable spans
// for the glossary tooltip. selfTerms is an optional { passiveType: passiveDesc } map.
function linkGlossaryTerms(text, selfTerms) {
    if (!text) return text;

    const candidates = [];
    Object.values(STATUS_EFFECTS_DB).forEach(s => {
        (s.matches || [s.name]).forEach(m => candidates.push({ literal: m, boundary: true, cat: 'Status Effect', name: s.name, color: s.color, desc: s.desc, notes: s.notes || '' }));
    });
    Object.values(MECHANICS_DB).forEach(m => {
        (m.matches || [m.name]).forEach(lit => candidates.push({ literal: lit, boundary: true, cat: 'Mechanic', name: m.name, color: m.color, desc: m.desc, notes: m.notes || '' }));
    });
    Object.values(AOE_TYPES_DB).forEach(a => {
        (a.matches || [a.name]).forEach(lit => candidates.push({ literal: lit, boundary: true, cat: 'AOE Type', name: a.name, color: a.color, desc: a.desc, notes: a.notes || '' }));
    });
    Object.values(COPY_TECHNIQUES_DB).forEach(c => {
        (c.matches || [c.name]).forEach(lit => candidates.push({ literal: lit, boundary: true, cat: 'Copy Technique', name: c.name, color: c.color, desc: c.desc, notes: c.notes || '' }));
    });
    if (selfTerms) {
        Object.entries(selfTerms).forEach(([type, desc]) => {
            candidates.push({ literal: normalizeQuotes(type), boundary: false, cat: 'Passive', name: type, color: '#f5a623', desc: desc, notes: '' });
        });
    }
    if (candidates.length === 0) return text;

    // Longest literal first so e.g. "Divine Bleed" wins over "Bleed" at the same position
    candidates.sort((a, b) => b.literal.length - a.literal.length);

    const alt = candidates.map(c => (c.boundary ? `\\b${escapeRegex(c.literal)}\\b` : escapeRegex(c.literal))).join('|');
    const combined = new RegExp(alt, 'gi');

    // Single combined regex, single pass, sequential per-term replaces could match text
    // just injected into an earlier match's data-desc attribute and corrupt the markup.
    return text.replace(combined, (match) => {
        const normMatch = normalizeQuotes(match).toLowerCase();
        const hit = candidates.find(c => c.literal.toLowerCase() === normMatch);
        if (!hit) return match;
        return `<span class="glossary-term" data-cat="${escapeHtmlAttr(hit.cat)}" data-title="${escapeHtmlAttr(hit.name)}" data-color="${escapeHtmlAttr(hit.color)}" data-desc="${escapeHtmlAttr(hit.desc)}" data-notes="${escapeHtmlAttr(hit.notes)}">${match}</span>`;
    });
}

/* ================= OBTAINMENT =================
   Where a thing actually comes from, worked out from the live data rather than written by hand, so
   it can never drift out of sync with the drop tables or banner pools. Reads:
     MAPS / RAID_MAPS actRewards → stage drops (with the act and the drop chance)
     UNIQUE_STAGES rewards       → unique-stage drops
     BANNERS / EQUIPMENT_BANNERS → summon pools (featured, mythic, legendary, secret)
     evolvesTo across UNITS_DB   → "evolves from X"
   Returns a list of { icon, label } lines. */
function getUnitObtainment(id) {
    const out = [];
    const seen = new Set();
    const add = (icon, label) => { const k = icon + label; if (!seen.has(k)) { seen.add(k); out.push({ icon, label }); } };

    const scanRewards = (rewards, icon, mapName, actLabel) => {
        (rewards || []).forEach(r => {
            if (r.type !== 'unit' || r.id !== id) return;
            const chance = r.chance != null ? `, ${r.chance}%` : '';
            add(icon, `${mapName}${actLabel ? ` (${actLabel})` : ''}${chance}`);
        });
    };

    Object.values(MAPS || {}).forEach(m => {
        Object.entries(m.actRewards || {}).forEach(([act, rewards]) => scanRewards(rewards, '📖', m.name, `Act ${act}`));
        scanRewards(m.infiniteRewards, '♾️', m.name, 'Infinite');
    });
    Object.values(RAID_MAPS || {}).forEach(m => {
        Object.entries(m.actRewards || {}).forEach(([act, rewards]) => scanRewards(rewards, '⚔️', m.name, `Act ${act}`));
    });
    Object.values(typeof UNIQUE_STAGES !== 'undefined' ? UNIQUE_STAGES : {}).forEach(st => {
        scanRewards(st.rewards, '⭐', st.name, 'Unique Stage');
    });

    (BANNERS || []).forEach(b => {
        const cel = Array.isArray(b.celestialId) ? b.celestialId : [b.celestialId];
        if (cel.includes(id)) add('🎰', `${b.name} (Featured)`);
        else if ((b.mythicPool || []).includes(id)) add('🎰', `${b.name} (Mythic pool)`);
        else if ((b.legendaryPool || []).includes(id)) add('🎰', `${b.name} (Legendary pool)`);
        else if ((b.secretPool || []).includes(id)) add('🎰', `${b.name} (Secret)`);
    });

    // Evolutions and choice-evolutions both live in evolvesTo, so one pass covers both.
    UNITS_DB.forEach(other => {
        if (!other.evolvesTo) return;
        const names = Array.isArray(other.evolvesTo) ? other.evolvesTo : [other.evolvesTo];
        const me = getUnitDb(id);
        if (me && names.includes(me.name)) add('🧬', `Evolves from ${sName(other)}`);
    });

    const db = getUnitDb(id);
    if (db && db.isFusionOnly) add('⚔️', 'Created by a Fusion');
    if (db && db.isSummonOnly) add('✨', 'Summoned by another unit');
    // Wandering Bosses: a rare extra wave on certain maps, and the only source for some units.
    (typeof WANDERING_BOSSES !== 'undefined' ? WANDERING_BOSSES : []).forEach(w => {
        (w.rewards || []).forEach(r => {
            if (r.type !== 'unit' || r.id !== id) return;
            const where = (w.maps || []).map(k => (MAPS[k] || RAID_MAPS[k] || {}).name || k).join(' / ');
            add('👁', `Defeat the Wandering Unit ${w.name} (${Math.round((w.chance || 0) * 100)}% to appear after the final wave of ${where}${r.chance != null && r.chance < 100 ? `, ${r.chance}% drop` : ''})`);
        });
    });
    // Ascender quests (single-stage and staged chains alike).
    (ASCENDER_QUESTS || []).forEach(q => {
        const stages = q.stages || [q];
        stages.forEach(st => { if (st.evolvesTo === id) add('🪜', `Ascender Quest: ${q.name}${q.stages ? ` (${st.name})` : ''}`); });
    });
    // Codes that hand the unit over. Some units (the Ninja Monkey) have no other source at all.
    Object.entries(REDEEM_CODES || {}).forEach(([code, def]) => {
        if (def.devOnly) return;
        if ((def.units || []).includes(id)) add('🎁', `Redeem code: ${code}`);
    });
    // The 7-day login calendar.
    (typeof DAILY_REWARDS !== 'undefined' ? DAILY_REWARDS : []).forEach((d, i) => {
        if (d.def && (d.def.units || []).includes(id)) add('📅', `Daily Login, Day ${i + 1}`);
    });
    // Event capsule pools.
    if (typeof HALLOWEEN_CAPSULE !== 'undefined' && (HALLOWEEN_CAPSULE.unit.pool || []).includes(id)) {
        const pct = halloweenCapsuleUnitOdds(id) * 100;
        add('🎄', `Christmas Capsule (${pct >= 1 ? pct.toFixed(1) : pct.toFixed(2)}% per capsule)`);
    }
    // Anything with a one-off source writes it on the unit itself.
    if (db && db.obtainNote) add(db.obtainIcon || '✨', db.obtainNote);

    return out;
}

function getEquipObtainment(id) {
    const out = [];
    const seen = new Set();
    const add = (icon, label) => { const k = icon + label; if (!seen.has(k)) { seen.add(k); out.push({ icon, label }); } };

    const scanRewards = (rewards, icon, mapName, actLabel) => {
        (rewards || []).forEach(r => {
            if (r.type !== 'equipment' || r.id !== id) return;
            const chance = r.chance != null ? `, ${r.chance}%` : '';
            add(icon, `${mapName}${actLabel ? ` (${actLabel})` : ''}${chance}`);
        });
    };
    Object.values(MAPS || {}).forEach(m => Object.entries(m.actRewards || {}).forEach(([act, rw]) => scanRewards(rw, '📖', m.name, `Act ${act}`)));
    Object.values(RAID_MAPS || {}).forEach(m => Object.entries(m.actRewards || {}).forEach(([act, rw]) => scanRewards(rw, '⚔️', m.name, `Act ${act}`)));

    (EQUIPMENT_BANNERS || []).forEach(b => {
        const cel = Array.isArray(b.celestialId) ? b.celestialId : [b.celestialId];
        if (cel.includes(id)) add('🎰', `${b.name} (Featured)`);
        else if ((b.mythicPool || []).includes(id)) add('🎰', `${b.name} (Mythic pool)`);
        else if ((b.legendaryPool || []).includes(id)) add('🎰', `${b.name} (Legendary pool)`);
        else if ((b.secretPool || []).includes(id)) add('🎰', `${b.name} (Secret, hidden from the banner)`);
    });

    const e = EQUIPMENT_DB.find(x => x.id === id);
    if (e && e.isStageDrop && out.length === 0) add('📖', 'Drops from a stage');
    return out;
}

function getItemObtainment(id) {
    const out = [];
    const seen = new Set();
    const add = (icon, label) => { const k = icon + label; if (!seen.has(k)) { seen.add(k); out.push({ icon, label }); } };

    const scanRewards = (rewards, icon, mapName, actLabel) => {
        (rewards || []).forEach(r => {
            if (r.type !== 'item' || r.id !== id) return;
            const chance = r.chance != null ? `, ${r.chance}%` : '';
            add(icon, `${mapName}${actLabel ? ` (${actLabel})` : ''}${chance}`);
        });
    };
    Object.values(MAPS || {}).forEach(m => Object.entries(m.actRewards || {}).forEach(([act, rw]) => scanRewards(rw, '📖', m.name, `Act ${act}`)));
    Object.values(RAID_MAPS || {}).forEach(m => Object.entries(m.actRewards || {}).forEach(([act, rw]) => scanRewards(rw, '⚔️', m.name, `Act ${act}`)));
    Object.values(UNIQUE_STAGES || {}).forEach(st => scanRewards(st.rewards, '⭐', st.name, ''));
    (EVENTS_DB || []).forEach(ev => {
        scanRewards(ev.extraRewards, ev.icon || '🎉', `${ev.name} (Event)`, '');
        if (ev.capsule && ev.capsule.id === id) {
            const map = MAPS[ev.mapKey];
            add(ev.icon || '🎉', `${map ? map.name : ev.name}, every ${ev.capsule.every} waves (${Math.round(ev.capsule.chance * 100)}%)`);
        }
    });

    const item = ITEMS_DB.find(i => i.id === id);
    // Every skin sits in Urahara's Skins section, at the same price.
    if (item && item.type === 'Skin') add('🛒', "Urahara's Shop, 🎭 Skins (5,000 Gems)");
    if ((CRAFTING_RECIPES || []).some(r => r.id === id)) add('🔨', 'Crafting');
    (typeof SHOP_GUARANTEED_CONSUMABLES !== 'undefined' ? SHOP_GUARANTEED_CONSUMABLES : []).forEach(c => {
        if (c.id === id) add('🛒', `Urahara's Shop, 🧪 Consumables (${c.price.toLocaleString()} Gems)`);
    });
    (typeof DAILY_REWARDS !== 'undefined' ? DAILY_REWARDS : []).forEach((d, i) => {
        if (d.def && d.def.items && d.def.items[id]) add('📅', `Daily Login, Day ${i + 1}`);
    });
    // Codes that hand it out, declaratively (items) or by their own logic (grants).
    Object.entries(REDEEM_CODES || {}).forEach(([code, def]) => {
        if (def.devOnly) return;
        const gives = Object.keys(def.items || {}).concat(def.grants || []);
        if (gives.includes(id)) add('🎁', `Redeem code: ${code}`);
    });
    return out;
}

// Renders an obtainment list as its own block. Empty list renders nothing at all.
/* Pets have no drop tables of their own: they come out of Capsules (any non-Secret), the Secret
   ones out of a Tier VI (Secret) Portal clear, plus anything a code hands over. Derived live from
   the same odds those systems use, so it can't drift. */
function getPetObtainment(id) {
    const out = [];
    const p = PETS_DB.find(x => x.id === id);
    if (!p) return out;
    if (p.rarity === 'Secret') {
        out.push({ icon: '🌀', label: 'Clearing a SECRET (Tier VI) Portal, 20% for a random unowned Secret pet' });
    } else {
        out.push({ icon: '📦', label: 'Opening a Capsule, 5% for a random unowned pet' });
    }
    Object.entries(REDEEM_CODES || {}).forEach(([code, def]) => {
        if (def.devOnly) return;
        if ((def.pets || []).includes(id)) out.push({ icon: '🎁', label: `Redeem code: ${code}` });
    });
    return out;
}

// "Requirement" line for gear that only fits certain units.
// Bestiary detail, what this enemy type actually does to you, in plain terms.
let selectedDifficultyMult = 1.0;

function toggleLevelDropdown(id) {
    const target = document.getElementById(id);
    const isActive = target.classList.contains('active');
    document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.remove('active'));
    if (!isActive) target.classList.add('active');
}

window.addEventListener('click', (e) => {
    if (!e.target.closest('.info-box')) {
        document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.remove('active'));
    }
});

function quickSwapMode(mode) {
    setupLevelSelectScreen(mode);
    
    // Update the difficulty floor based on the mode
    const diffInput = document.getElementById('level-diff-input');
    let floor = 1.0;
    
    if (mode === 'raid') floor = 1.5;
    if (mode === 'challenge') {
        // We check the specific challenge type if possible, otherwise default to Normal Challenge floor
        const type = levelSelectState.challengeType || 'normal';
        floor = CHALLENGE_DIFF[type] || 1.5;
    }

    diffInput.min = floor;
    diffInput.max = MAX_DIFFICULTY_MULT;
    // Reset the multiplier to the new mode's base rather than carrying the old value over.
    updateDifficultyMult(floor);
    diffInput.value = floor;
}

function updateDifficultyMult(val) {
    let num = parseFloat(val);
    const diffInput = document.getElementById('level-diff-input');
    const floor = parseFloat(diffInput.min) || 1.0;

    if (isNaN(num) || num < floor) num = floor;
    if (num > MAX_DIFFICULTY_MULT) num = MAX_DIFFICULTY_MULT;

    selectedDifficultyMult = num;
    document.getElementById('level-info-diff').innerText = num.toFixed(1) + 'x';
    const range = document.getElementById('level-diff-range');
    if (range) range.innerText = `${floor.toFixed(1)}× – ${MAX_DIFFICULTY_MULT}×`;

    // Re-render the rewards display if a level is selected
    if (levelSelectState.map) {
        selectLevelOption({}); // Pass empty object to trigger re-render with current state
    }
}

// The − / + buttons beside the difficulty: 0.1 a click, held inside the mode's floor and the cap.
function stepDifficultyMult(dir) {
    const input = document.getElementById('level-diff-input');
    const floor = parseFloat(input.min) || 1.0;
    const next = Math.round((selectedDifficultyMult + dir * 0.1) * 10) / 10;
    const v = Math.min(MAX_DIFFICULTY_MULT, Math.max(floor, next));
    input.value = v.toFixed(1);
    updateDifficultyMult(v);
}

function startSelectedLevel() {
    const { mode, map, act, challengeType } = levelSelectState;
    
    // Define the absolute floor for the mode
    let baseFloor = 1.0;
    if (mode === 'raid') baseFloor = 1.5;
    if (mode === 'challenge') baseFloor = CHALLENGE_DIFF[challengeType] || 1.5;
    
    // Enforcement: If the player somehow bypassed the UI to set a lower mult
    const finalMult = Math.max(baseFloor, selectedDifficultyMult);

    startGame(mode, map, {
        act: act,
        difficulty: finalMult,
        rewardMult: finalMult, // Rewards now scale 1:1 with the final difficulty
        challengeType: challengeType,
        portalModifiers: (player.challenge[challengeType] && player.challenge[challengeType].modifiers) || []
    });
}

function getExpForNextLevel(level) {
    if (level >= MAX_UNIT_LEVEL) return Infinity;
    // Formula: Base * (1.15 ^ (level - 1))
    return Math.floor(BASE_EXP_REQ * Math.pow(EXP_SCALING, level - 1));
}

function addUnitExp(unit, amount) {
    if (unit.level >= MAX_UNIT_LEVEL) return;
    
    unit.exp += amount;
    let req = getExpForNextLevel(unit.level);
    
    while (unit.exp >= req && unit.level < MAX_UNIT_LEVEL) {
        unit.exp -= req;
        unit.level++;
        req = getExpForNextLevel(unit.level);
    }
    
    if (unit.level >= MAX_UNIT_LEVEL) {
        unit.exp = 0; // Cap exp at max level
    }
}

function toggleUnitLock(unit) {
    unit.locked = !unit.locked;
    saveGame();
    
    // Refresh UI based on where we are
    const card = document.getElementById(`card-${unit.uid}`);
    if (card) {
        if (unit.locked) card.classList.add('locked');
        else card.classList.remove('locked');
    }
    
    // If in fusion screen, refresh grid
    if (document.getElementById('screen-fusion').style.display === 'flex') {
        renderFusionScreen();
    }
}

let fusionTargetUnit = null;
let fusionSelectedFodder = [];

function openFusionScreen() {
    switchTab('fusion');
    clearFusionTarget();
}

function clearFusionTarget() {
    fusionTargetUnit = null;
    fusionSelectedFodder = [];
    renderFusionScreen();
}

function clearFusionSelection() {
    fusionSelectedFodder = [];
    renderFusionScreen();
}

function quickSelectFodder(rarity) {
    if (!fusionTargetUnit) return showNotification("Select a target unit first!", "error");
    
    player.inventory.forEach(u => {
        const db = getUnitDb(u.dbId);
        // Criteria: Match Rarity, Not Target, Not Locked / on the team / in a preset, Not already selected
        if (db.rarity === rarity &&
            u.uid !== fusionTargetUnit.uid &&
            !isProtectedUnit(u) &&
            !fusionSelectedFodder.includes(u.uid)) {
            
            fusionSelectedFodder.push(u.uid);
        }
    });
    renderFusionScreen();
}

function selectFusionTarget(unit) {
    fusionTargetUnit = unit;
    fusionSelectedFodder = [];
    renderFusionScreen();
}

function toggleFusionFodder(unit) {
    if (!fusionTargetUnit) return;
    if (unit.uid === fusionTargetUnit.uid) return;
    
    const idx = fusionSelectedFodder.indexOf(unit.uid);
    if (idx > -1) {
        fusionSelectedFodder.splice(idx, 1);
    } else {
        fusionSelectedFodder.push(unit.uid);
    }
    renderFusionScreen();
}

function renderFusionScreen() {
    const targetSlot = document.getElementById('fusion-target-slot');
    const statsPreview = document.getElementById('fusion-stats-preview');
    const grid = document.getElementById('fusion-inventory-grid');
    const countSpan = document.getElementById('fusion-count');
    
    grid.innerHTML = '';
    countSpan.innerText = fusionSelectedFodder.length;

    // 1. Render Target Slot
    if (fusionTargetUnit) {
        targetSlot.innerHTML = '';
        targetSlot.classList.add('filled');
        targetSlot.appendChild(createUnitCard(fusionTargetUnit, false, false));
        statsPreview.style.display = 'block';
        
        // Calculate XP Gain (duplicates become Ascension stars, gold first, then Ascension+ red stars)
        let totalXpGain = 0;
        let starsGain = 0, redGain = 0;
        let pStars = fusionTargetUnit.stars || 0;
        let pRed = fusionTargetUnit.redStars || 0;
        fusionSelectedFodder.forEach(uid => {
            const u = player.inventory.find(x => x.uid === uid);
            if (!u) return;
            const db = getUnitDb(u.dbId);
            if (isAscensionDuplicate(u, fusionTargetUnit)) {
                if (pStars < 5) { pStars++; starsGain++; }
                else if (pRed < 10) { pRed++; redGain++; }
                else totalXpGain += (FODDER_EXP[db.rarity] || 15);
            } else {
                totalXpGain += (FODDER_EXP[db.rarity] || 15);
            }
        });

        // Ascension preview row
        const starsRow = document.getElementById('fusion-stars-row');
        if (starsRow) {
            if ((fusionTargetUnit.stars || 0) > 0 || (fusionTargetUnit.redStars || 0) > 0 || starsGain > 0 || redGain > 0) {
                starsRow.style.display = 'flex';
                document.getElementById('fusion-stars-cur').innerHTML = renderStars(fusionTargetUnit.stars, 14) + ((fusionTargetUnit.redStars || 0) > 0 ? ' ' + renderRedStars(fusionTargetUnit.redStars, 12) : '');
                let gainText = '';
                if (starsGain > 0) gainText += `+${starsGain}⭐`;
                if (redGain > 0) gainText += `${gainText ? ' ' : ''}+${redGain}🔴`;
                document.getElementById('fusion-stars-gain').innerText = gainText || (((fusionTargetUnit.stars || 0) >= 5 && (fusionTargetUnit.redStars || 0) >= 10) ? 'MAX' : '');
            } else {
                starsRow.style.display = 'none';
            }
        }

        // Simulate Level Up
        let simLevel = fusionTargetUnit.level;
        let simExp = fusionTargetUnit.exp + totalXpGain;
        let req = getExpForNextLevel(simLevel);
        
        while (simExp >= req && simLevel < MAX_UNIT_LEVEL) {
            simExp -= req;
            simLevel++;
            req = getExpForNextLevel(simLevel);
        }
        if (simLevel >= MAX_UNIT_LEVEL) { simLevel = MAX_UNIT_LEVEL; simExp = 0; }

        // Update UI
        document.getElementById('fusion-lvl-current').innerText = `Lvl ${fusionTargetUnit.level}`;
        document.getElementById('fusion-lvl-next').innerText = `Lvl ${simLevel}`;
        // What gets used up, shown right above the Fuse button (fusion can't be undone).
        const consume = document.getElementById('fusion-consume');
        if (consume) {
            const picks = fusionSelectedFodder.map(uid => player.inventory.find(x => x.uid === uid)).filter(Boolean);
            consume.innerHTML = picks.length
                ? `<div class="fc-pics">${picks.slice(0, 6).map(u => { const d = getUnitDb(u.dbId); return d.image ? `<img src="${d.image}" alt="" style="border-color:${RARITY_COLORS[d.rarity] || '#888'}">` : `<span style="border-color:${RARITY_COLORS[d.rarity] || '#888'}">${d.icon}</span>`; }).join('')}${picks.length > 6 ? `<em>+${picks.length - 6}</em>` : ''}</div><span>${picks.length} unit${picks.length === 1 ? '' : 's'} will be used up</span>`
                : '<span>Pick materials on the right.</span>';
        }
        const fuseBtn = document.getElementById('btn-confirm-fuse');
        if (fuseBtn) fuseBtn.disabled = fusionSelectedFodder.length === 0;
        document.getElementById('fusion-xp-gain').innerText = `+${totalXpGain} XP`;
        
        // Bars
        const currentReq = getExpForNextLevel(fusionTargetUnit.level);
        const currentPct = (fusionTargetUnit.exp / currentReq) * 100;
        document.getElementById('fusion-xp-fill').style.width = `${currentPct}%`;
        document.getElementById('fusion-xp-text').innerText = `${fusionTargetUnit.exp} / ${currentReq} XP`;
        
        // Preview Bar (Visual approximation for current level progress + gain)
        // If leveling up, fill bar. If not, show added length.
        if (simLevel > fusionTargetUnit.level) {
            document.getElementById('fusion-xp-preview').style.width = '100%';
        } else {
            const newPct = ((fusionTargetUnit.exp + totalXpGain) / currentReq) * 100;
            document.getElementById('fusion-xp-preview').style.width = `${Math.min(100, newPct)}%`;
        }

    } else {
        targetSlot.innerHTML = '<span style="color:#555; font-weight:bold;">SELECT<br>UNIT</span>';
        targetSlot.classList.remove('filled');
        statsPreview.style.display = 'none';
    }

    // 2. Render Inventory Grid
    // Filter: If no target, show all. If target selected, show valid fodder.
    const fuseSearch = (document.getElementById('fusion-search')?.value || '').toLowerCase().trim();
    const validUnits = player.inventory.filter(u => {
        // Search by unit name OR trait name, so you can pull up "all my Godspeed units" too.
        if (fuseSearch) {
            const db = getUnitDb(u.dbId);
            if (!db) return false;
            const hay = (db.name + ' ' + db.rarity + ' ' + getTraitNames(u).join(' ')).toLowerCase();
            if (!hay.includes(fuseSearch)) return false;
        }
        if (!fusionTargetUnit) return true; // Selection Mode
        // Fodder Mode: Not Target, Not Locked, Not Equipped
        return u.uid !== fusionTargetUnit.uid && !u.locked && !player.team.includes(u.uid);
    });

    // Sort
    const fuseSort = document.getElementById('fusion-sort-select')?.value || 'rarity-desc';
    validUnits.sort((a, b) => {
        const dbA = getUnitDb(a.dbId), dbB = getUnitDb(b.dbId);
        switch (fuseSort) {
            case 'rarity-asc': return RARITIES.indexOf(dbA.rarity) - RARITIES.indexOf(dbB.rarity);
            case 'level-desc': return b.level - a.level;
            case 'name-az':    return dbA.name.localeCompare(dbB.name);
            case 'rarity-desc':
            default:           return RARITIES.indexOf(dbB.rarity) - RARITIES.indexOf(dbA.rarity);
        }
    });

    const note = document.getElementById('fusion-note');
    if (note) note.textContent = fusionTargetUnit
        ? 'Units in your team and locked units are kept out of the materials list.'
        : 'Pick the unit you want to level up first.';
    // Live count so you can see how much the search narrowed things down.
    const fuseCountEl = document.getElementById('fusion-result-count');
    if (fuseCountEl) fuseCountEl.innerText = `${validUnits.length} unit${validUnits.length === 1 ? '' : 's'}`;

    validUnits.forEach(u => {
        const card = createUnitCard(u, false, true);
        
        if (!fusionTargetUnit) {
            // Mode: Select Target
            card.onclick = () => selectFusionTarget(u);
        } else {
            // Mode: Select Fodder
            const isDup = isAscensionDuplicate(u, fusionTargetUnit);
            if (isDup) {
                const star = document.createElement('div');
                star.innerText = '⭐';
                star.title = 'Duplicate / pre-evolution, grants +1 Ascension star';
                star.style.cssText = 'position:absolute; bottom:4px; left:4px; font-size:14px; z-index:3; filter:drop-shadow(0 0 3px #f5a623);';
                card.appendChild(star);
            }
            const isSelected = fusionSelectedFodder.includes(u.uid);
            if (isSelected) {
                const col = isDup ? '#f5a623' : '#34d17a';
                card.style.borderColor = col;
                card.style.boxShadow = `0 0 10px ${col}`;
                const check = document.createElement('div');
                check.innerText = isDup ? '⭐' : '✔';
                check.style.cssText = `position:absolute; top:5px; right:5px; background:${col}; color:white; border-radius:50%; width:20px; height:20px; line-height:20px; text-align:center; font-weight:bold; font-size:12px; z-index:3;`;
                card.appendChild(check);
            }
            card.onclick = () => toggleFusionFodder(u);
        }
        grid.appendChild(card);
    });
}

/* ================= ASCENSION (STARS) ================= */
// All dbIds that `dbId` evolves into (transitively) via the evolvesTo chain.
function getEvolutionChainIds(dbId) {
    const out = [];
    const visit = (id) => {
        const db = getUnitDb(id);
        if (!db || !db.evolvesTo) return;
        const names = Array.isArray(db.evolvesTo) ? db.evolvesTo : [db.evolvesTo];
        names.forEach(name => {
            const evo = getUnitDbByName(name);
            if (evo && !out.includes(evo.id)) { out.push(evo.id); visit(evo.id); }
        });
    };
    visit(dbId);
    return out;
}

// A fodder unit ascends `target` if it's the same unit OR a pre-evolution of it.
function isAscensionDuplicate(fodder, target) {
    if (!fodder || !target) return false;
    if (fodder.dbId === target.dbId) return true;
    // Select-choice ascension materials (e.g. Gojo (Strongest) accepts Gojo (Sealed))
    const targetDb = getUnitDb(target.dbId);
    if (targetDb && Array.isArray(targetDb.ascendsWith) && targetDb.ascendsWith.includes(fodder.dbId)) return true;
    return getEvolutionChainIds(fodder.dbId).includes(target.dbId);
}

// Returns "★★★☆☆" style HTML for a star count (out of 5).
function renderStars(n, size = 16) {
    n = Math.min(5, n || 0);
    let s = '';
    for (let i = 0; i < 5; i++) {
        s += `<span style="color:${i < n ? '#f5a623' : '#3a4150'}; font-size:${size}px; text-shadow:${i < n ? '0 0 6px rgba(245,166,35,.6)' : 'none'};">★</span>`;
    }
    return s;
}

// Ascension+ red stars (out of 10). Only meaningful once the 5 gold stars are maxed.
function renderRedStars(n, size = 14) {
    n = Math.min(10, n || 0);
    let s = '';
    for (let i = 0; i < 10; i++) {
        s += `<span style="color:${i < n ? '#e74c3c' : '#3a1f1f'}; font-size:${size}px; text-shadow:${i < n ? '0 0 6px rgba(231,76,60,.7)' : 'none'};">★</span>`;
    }
    return s;
}

// True if the unit still has any ascension room (gold stars or Ascension+ red stars).
function canAscendMore(unit) {
    return (unit.stars || 0) < 5 || (unit.redStars || 0) < 10;
}

function executeFusion() {
    if (!fusionTargetUnit) return;
    if (fusionSelectedFodder.length === 0) return showNotification("Select materials first!", "error");

    let totalXp = 0;
    let starsAdded = 0;   // gold stars
    let redAdded = 0;     // Ascension+ red stars
    let projStars = fusionTargetUnit.stars || 0;
    let projRed = fusionTargetUnit.redStars || 0;
    fusionSelectedFodder.forEach(uid => {
        const u = player.inventory.find(x => x.uid === uid);
        if (!u) return;
        const db = getUnitDb(u.dbId);
        if (isAscensionDuplicate(u, fusionTargetUnit)) {
            if (projStars < 5) { projStars++; starsAdded++; }        // gold star first
            else if (projRed < 10) { projRed++; redAdded++; }        // then Ascension+ red stars
            else totalXp += (FODDER_EXP[db.rarity] || 15);           // maxed -> XP
        } else {
            totalXp += (FODDER_EXP[db.rarity] || 15); // everything else -> XP
        }
    });

    // Remove Fodder
    player.inventory = player.inventory.filter(u => !fusionSelectedFodder.includes(u.uid));

    fusionTargetUnit.stars = projStars;
    fusionTargetUnit.redStars = projRed;
    if (totalXp > 0) addUnitExp(fusionTargetUnit, totalXp);

    fusionSelectedFodder = [];
    saveGame();
    renderFusionScreen();

    const name = getUnitDb(fusionTargetUnit.dbId).name;
    if (redAdded > 0 && fusionTargetUnit.redStars >= 10) {
        showNotification(`🔴 ${name} reached ASCENSION+! (+35% all stats)`, "success");
    } else if (starsAdded > 0 && fusionTargetUnit.stars >= 5 && redAdded === 0) {
        showNotification(`⭐ ${name} is now FULLY ASCENDED! Ascension+ unlocked.`, "success");
    } else {
        let parts = [];
        if (starsAdded > 0) parts.push(`+${starsAdded}⭐ (${fusionTargetUnit.stars}/5)`);
        if (redAdded > 0) parts.push(`+${redAdded}🔴 (${fusionTargetUnit.redStars}/10)`);
        if (totalXp > 0) parts.push(`+${totalXp} XP`);
        showNotification(`Fusion Complete! ${parts.join(' · ') || 'No effect.'}`, "success");
    }
    checkDoodleUnlock();
}

// Ascension flow from the Upgrade menu: only duplicates / pre-evolutions allowed.
function promptAscension(targetUid) {
    const unit = player.inventory.find(u => u.uid === targetUid);
    if (!unit) return;
    if (!canAscendMore(unit)) return showNotification("This unit is already at max Ascension+!", "info");
    renderAscensionModal(targetUid);
    document.getElementById('modal-title').innerText = "ASCEND UNIT";
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) closeBtn.innerText = "DONE";
    document.getElementById('modal-overlay').style.display = 'flex';
}

function renderAscensionModal(targetUid) {
    const unit = player.inventory.find(u => u.uid === targetUid);
    const body = document.getElementById('modal-body');
    if (!unit) { body.innerHTML = ''; return; }
    const db = getUnitDb(unit.dbId);
    const dups = player.inventory.filter(u =>
        u.uid !== unit.uid && !u.locked && !player.team.includes(u.uid) && isAscensionDuplicate(u, unit)
    );

    const dupCards = dups.map(d => {
        const ddb = getUnitDb(d.dbId);
        const isPre = d.dbId !== unit.dbId;
        return `<div id="asc-dup-${d.uid}" class="asc-dup-card card-${ddb.rarity.toLowerCase()}" onclick="ascendWithUnit('${unit.uid}','${d.uid}')">
            ${ddb.image ? `<img src="${ddb.image}">` : `<div class="asc-dup-icon">${ddb.icon}</div>`}
            <div class="asc-dup-name">${ddb.name}</div>
            ${isPre ? '<div class="asc-dup-tag">PRE-EVO</div>' : ''}
        </div>`;
    }).join('');

    const goldMaxed = (unit.stars || 0) >= 5;
    const starsHtml = goldMaxed
        ? `${renderStars(5, 26)}<div style="margin-top:6px;">${renderRedStars(unit.redStars, 20)}</div>`
        : renderStars(unit.stars, 26);
    const infoHtml = goldMaxed
        ? `Ascension+ · ${unit.redStars || 0}/10 red stars · <b style="color:#e74c3c;">all 10 = +35% to all stats</b>`
        : `${unit.stars || 0}/5 Ascensions · each star: +5% Dmg & Range, -5% SPA`;
    const consumeHtml = goldMaxed
        ? `Tap a duplicate (or pre-evolution) to consume it for <b style="color:#e74c3c;">+1 red star ★</b>:`
        : `Tap a duplicate (or pre-evolution) to consume it for <b style="color:#f5a623;">+1 ⭐</b>:`;

    body.innerHTML = `
        <div style="text-align:center; margin-bottom:14px;">
            <div style="font-size:20px; font-weight:900; ${unitNameStyle(db)}">${db.name}</div>
            <div class="asc-stars" style="margin:8px 0;">${starsHtml}</div>
            <div style="font-size:12px; color:var(--text-muted);">${infoHtml}</div>
        </div>
        <div style="text-align:left; font-size:13px; color:var(--text-muted); margin-bottom:10px;">
            ${consumeHtml}
        </div>
        ${dups.length ? `<div class="asc-dup-grid">${dupCards}</div>`
            : `<div style="text-align:center; color:var(--text-faint); padding:24px;">No duplicate or pre-evolution units available.<br>Summon more or use Fusion.</div>`}
    `;
}

function ascendWithUnit(targetUid, fodderUid) {
    const target = player.inventory.find(u => u.uid === targetUid);
    const fodder = player.inventory.find(u => u.uid === fodderUid);
    if (!target || !fodder) return;
    if (!canAscendMore(target)) return showNotification("Already at max Ascension+!", "info");
    if (!isAscensionDuplicate(fodder, target)) return showNotification("That unit can't ascend this one.", "error");
    unlockAchievement('gen_first_ascend');

    const name = getUnitDb(target.dbId).name;
    let isRed = false;
    if ((target.stars || 0) < 5) {
        // Inherit the fodder's own star count if it's more ascended than a plain +1 would give,
        // so feeding a highly-ascended duplicate into a low-star unit isn't wasteful.
        target.stars = Math.min(5, Math.max((target.stars || 0) + 1, fodder.stars || 0));
        if (target.stars >= 5 && (fodder.stars || 0) >= 5) {
            target.redStars = Math.min(10, Math.max(target.redStars || 0, fodder.redStars || 0));
        }
    } else {
        isRed = true;
        target.redStars = Math.min(10, Math.max((target.redStars || 0) + 1, fodder.redStars || 0));
    }
    player.inventory = player.inventory.filter(u => u.uid !== fodderUid);
    // saveGame() is deferred to queueAscensionRefresh() below, serialising the whole inventory on
    // every click is what made rapid ascending lock the page up.

    if (isRed) {
        if (target.redStars >= 10) showNotification(`🔴 ${name} reached ASCENSION+! (+35% all stats)`, "success");
        else showNotification(`${name} gained a red star! (${target.redStars}/10)`, "success");
    } else if (target.stars >= 5) {
        showNotification(`⭐ ${name} is now FULLY ASCENDED! Ascension+ unlocked.`, "success");
    } else {
        showNotification(`${name} ascended to ${target.stars}/5 ⭐!`, "success");
    }

    // Take the consumed duplicate off screen straight away so the click feels instant, then let the
    // coalesced refresh below rebuild everything properly.
    const spentCard = document.getElementById(`asc-dup-${fodderUid}`);
    if (spentCard) spentCard.remove();

    if (!canAscendMore(target)) { document.getElementById('modal-overlay').style.display = 'none'; }
    queueAscensionRefresh(targetUid);
}

/* Ascending used to do all of its expensive work synchronously on every single click: a full
   saveGame() (serialising the entire inventory) plus a full rebuild of the upgrade list AND the
   duplicate grid. On a large inventory that is well over 100ms a click, so clicking quickly queued
   up more work than the browser could clear and the page locked solid.

   The star maths and the removal of the duplicate still happen immediately, so every click counts
   and nothing is lost. Only the costly redraw and the save are deferred, where a burst of clicks
   collapses into one.

   Deliberately a timer and not requestAnimationFrame: rAF is frozen while the tab is hidden, so a
   player who ascended and immediately tabbed away would never get their save written. */
let _ascensionRefreshQueued = false;
function queueAscensionRefresh(targetUid) {
    if (_ascensionRefreshQueued) return;
    _ascensionRefreshQueued = true;
    setTimeout(() => {
        _ascensionRefreshQueued = false;
        saveGame();
        renderUpgradeList();
        // Re-select from the live inventory: the object we captured may have been replaced.
        if (selectedUpgradeUnit) {
            const live = player.inventory.find(u => u.uid === selectedUpgradeUnit.uid);
            if (live) selectUpgradeUnit(live);
        }
        const modalOpen = document.getElementById('modal-overlay').style.display !== 'none';
        const stillThere = player.inventory.find(u => u.uid === targetUid);
        if (modalOpen && stillThere && canAscendMore(stillThere)) renderAscensionModal(targetUid);
    });
}

// --- DATABASE PATCHING ---
(function() {
    const missingUnits = [
        { id: 64, name: "Netero (100 Hands)", rarity: "Celestial", icon: "🤛", stats: { dmg: 1500, rng: 300, spa: 3.0 }, cost: 3200, aoe: "Line", aoeVal: 100, isEvolved: true, passives: [ { type: "100-Type Guanyin Bodhisattva", desc: "+2% damage & -2% SPA per attack. Resets at 100th attack." }, { type: "Unmatched Physicality", desc: "If strongest unit in range, +25% Damage & Range." }, { type: "'I live for this.'", desc: "If Meruem is in range, +30% All Stats." }, { type: "Zero Hand", desc: "MANUAL ABILITY (One Use): Stop for 5s. Next attack does (5x * 100 Hands Stack) damage. If 100 stacks, 10x multiplier." }, { type: "Poor Man's Rose", desc: "MANUAL ABILITY (One Use): Explode self. Deals 10x Current Dmg to ALL in range + Poison. Shatters Netero." } ] },
        { id: 66, name: "Meruem (King)", rarity: "Celestial", icon: "👑", stats: { dmg: 1800, rng: 200, spa: 3.5 }, cost: 3500, aoe: "Cone", aoeVal: 90, isEvolved: true, statuses: [{ type: 'bleed' }], passives: [ { type: "The King of Ants", desc: "25% chance to summon a Dark Ant (2.5x Dmg HP) instead of attacking." }, { type: "Devour", desc: "+5% Dmg & +1% SPA per kill." }, { type: "Gungi", desc: "MANUAL TOGGLE (0.5s CD): Stop attacking to gain +1% Dmg/sec for next attack." }, { type: "Aura Absorption", desc: "If a unit is sold in range, gain 50% of their Dmg & 25% Rng, and -15% SPA." }, { type: "Will to Fight", desc: "If Aura Absorption fails (or via Demise): Set AOE 180, +50% Dmg, inflict Hemorrhage." }, { type: "'You will die for this.'", desc: "If Netero is in range, +30% All Stats." }, { type: "Ant King's Demise", desc: "If Netero uses Poor Man's Rose in range, enter Will To Fight for 15s then shatter." } ] }
    ];

    missingUnits.forEach(newU => {
        // Safe check for existence
        const exists = UNITS_DB.some(u => u && u.id === newU.id);
        if (!exists) {
            UNITS_DB.push(newU);
        }
    });
})();

/* ================= QUEST SYSTEM ================= */
const QUICK_QUEST_POOL = [
    { type: 'BEAT_STORY', text: 'Beat Act {act} of {mapName}', target: 1, rewards: { gems: 10, reroll: 1 } },
    { type: 'REACH_WAVE', text: 'Reach Wave 50 of {mapName}', target: 50, rewards: { gems: 250, reroll: 5 } },
    { type: 'EVOLVE_UNIT', text: 'Evolve a Unit of any kind', target: 1, rewards: { gems: 500, reroll: 5 } },
    { type: 'BEAT_CHALLENGE', text: 'Beat a Normal Challenge', target: 1, params: { type: 'normal' }, rewards: { gems: 500, reroll: 5 } }
];

const DAILY_QUEST_POOL = [
    { id: 'd_story', type: 'BEAT_STORY', text: 'Beat Act {act} of {mapName}', target: 1, rewards: { gems: 50, reroll: 2 } },
    { id: 'd_infinite', type: 'REACH_WAVE', text: 'Reach Wave {wave} of {mapName}', target: 1, rewards: { gems: 10, reroll: 10 } }, // gems are per wave
    { id: 'd_evolve', type: 'EVOLVE_UNIT', text: 'Evolve {count} Units of any kind', target: 3, rewards: { gems: 1500, reroll: 5 } },
    { id: 'd_challenge', type: 'BEAT_CHALLENGE', text: 'Beat {count} Challenges', target: 1, rewards: { gems: 500, reroll: 15 } }, // gems are per challenge
    { id: 'd_daily', type: 'BEAT_CHALLENGE', text: 'Beat the Daily Challenge', target: 1, params: { type: 'daily' }, rewards: { gems: 1500, reroll: 20 } },
    { id: 'd_all', type: 'COMPLETE_DAILIES', text: 'Finish all other Daily Quests', target: 5, rewards: { gems: 3000, reroll: 25 } }
];

function initializeQuests() {
    const now = Date.now();
    let saveNeeded = false;

    // Quick Quests (15 min)
    if (now > player.quests.quickRefreshTime) {
        player.quests.quick = generateQuickQuests();
        player.quests.quickRefreshTime = now + 15 * 60 * 1000;
        saveNeeded = true;
    }

    // Daily Quests (24 hrs)
    if (now > player.quests.dailyRefreshTime) {
        player.quests.daily = generateDailyQuests();
        player.quests.dailyRefreshTime = now + 24 * 60 * 60 * 1000;
        saveNeeded = true;
    }

    // Ascender Quests (Static, initialize if empty)
    if (!player.quests.ascender || player.quests.ascender.length === 0) {
        player.quests.ascender = JSON.parse(JSON.stringify(ASCENDER_QUESTS));
        saveNeeded = true;
    } else {
        // Add Ascender Quests that didn't exist when this save was made (e.g. a new Ascender ships).
        ASCENDER_QUESTS.forEach(def => {
            if (!player.quests.ascender.some(q => q.id === def.id)) {
                player.quests.ascender.push(JSON.parse(JSON.stringify(def)));
                saveNeeded = true;
            }
        });
        // Migrate existing saves onto the current task definitions (e.g. reworked requirements).
        // Reconciles one task list against its definition; used for both flat and staged quests.
        const mergeTasks = (liveTasks, defTasks) => {
            const defIds = defTasks.map(t => t.id);
            const before = liveTasks.map(t => t.id).join(',');
            let out = liveTasks.filter(t => defIds.includes(t.id));   // drop removed tasks
            // Reworded or retargeted tasks pick up their new text/target; progress is untouched.
            out.forEach(t => { const dt = defTasks.find(d => d.id === t.id); if (dt) { t.text = dt.text; if (dt.target != null) t.target = dt.target; } });
            const have = out.map(t => t.id);
            defTasks.forEach(dt => { if (!have.includes(dt.id)) out.push(JSON.parse(JSON.stringify(dt))); });
            return { tasks: out, changed: out.map(t => t.id).join(',') !== before };
        };

        player.quests.ascender.forEach(quest => {
            if (quest.completed) return;
            const def = ASCENDER_QUESTS.find(q => q.id === quest.id);
            if (!def) return;

            if (isStagedQuest(def)) {
                // Keep the save's stage progress, but re-sync each stage's task list.
                if (typeof quest.stageIndex !== 'number') { quest.stageIndex = 0; saveNeeded = true; }
                if (!Array.isArray(quest.stages)) { quest.stages = JSON.parse(JSON.stringify(def.stages)); saveNeeded = true; }
                def.stages.forEach((defStage, i) => {
                    if (!quest.stages[i]) { quest.stages[i] = JSON.parse(JSON.stringify(defStage)); saveNeeded = true; return; }
                    const live = quest.stages[i];
                    if (live.claimed) return;                       // don't rewrite finished stages
                    live.name = defStage.name; live.subtitle = defStage.subtitle;
                    live.targetUnitId = defStage.targetUnitId; live.evolvesTo = defStage.evolvesTo;
                    const merged = mergeTasks(live.tasks || [], defStage.tasks);
                    live.tasks = merged.tasks;
                    if (merged.changed) saveNeeded = true;
                });
                return;
            }

            const merged = mergeTasks(quest.tasks || [], def.tasks);
            quest.tasks = merged.tasks;
            if (merged.changed) saveNeeded = true;
        });
    }

    if (saveNeeded) saveGame();

    // Retroactive check for Ascender unit requirements
    checkAscenderUnitRequirements();
}

/* ================= STAGED ASCENDER QUESTS =================
   A staged quest is a chain: each [Stage] has its own task list and its own evolution reward, and
   finishing one advances the chain to the next. Single-stage quests keep working untouched, since
   every helper below falls back to the quest's own `tasks` / `targetUnitId` / `evolvesTo`. */
function isStagedQuest(q) { return !!(q && Array.isArray(q.stages) && q.stages.length); }
function getQuestStage(q) {
    if (!isStagedQuest(q)) return null;
    const i = Math.min(q.stageIndex || 0, q.stages.length - 1);
    return q.stages[i];
}
// The task list that is currently live for this quest.
function getQuestTasks(q) {
    const st = getQuestStage(q);
    return (st && st.tasks) || q.tasks || [];
}
// The unit this quest consumes / produces right now.
function getQuestTarget(q) { const st = getQuestStage(q); return st ? st.targetUnitId : q.targetUnitId; }
function getQuestEvolvesTo(q) { const st = getQuestStage(q); return st ? st.evolvesTo : q.evolvesTo; }
function isQuestFullyDone(q) {
    return isStagedQuest(q) ? ((q.stageIndex || 0) >= q.stages.length) : !!q.claimed;
}

function checkAscenderUnitRequirements() {
    if (!player.quests.ascender) return;
    
    let updated = false;
    player.quests.ascender.forEach(quest => {
        if (isQuestFullyDone(quest)) return;
        const stage = getQuestStage(quest);
        if (stage ? stage.completed : quest.completed) return;
        const tasks = getQuestTasks(quest);

        tasks.forEach(task => {
            if (task.type === 'OBTAIN_UNIT' && task.progress < task.target) {
                // Check inventory
                const hasUnit = player.inventory.some(u => u.dbId === task.targetId);
                if (hasUnit) {
                    task.progress = 1;
                    updated = true;
                }
            }
        });

        // Check if all tasks are complete
        const allTasksDone = tasks.every(t => t.progress >= t.target);
        if (allTasksDone) {
            if (stage && !stage.completed) {
                stage.completed = true;
                showNotification(`${quest.name}, ${stage.name} complete!`, 'success');
                updated = true;
            } else if (!stage && !quest.completed) {
                quest.completed = true;
                showNotification(`Ascender Quest Complete: ${quest.name}!`, 'success');
                updated = true;
            }
        }
    });

    if (updated) {
        saveGame();
        if (document.getElementById('screen-quests').classList.contains('active')) {
            renderQuestsScreen();
        }
    }
}

function generateQuickQuests() {
    const quests = [];
    // Correctly find maps available to the player
    let lastCompletedMapIndex = -1;
    for (let i = 0; i < MAP_UNLOCK_ORDER.length; i++) {
        const mapKey = MAP_UNLOCK_ORDER[i];
        const mapData = MAPS[mapKey];
        if ((player.storyProgress[mapKey] || 0) >= mapData.acts) {
            lastCompletedMapIndex = i;
        } else {
            break;
        }
    }
    const unlockedMaps = MAP_UNLOCK_ORDER.slice(0, lastCompletedMapIndex + 2);

    if (unlockedMaps.length === 0) { // Should not happen with the logic above, but as a safeguard
         unlockedMaps.push('Planet_Namek');
    }


    for (let i = 0; i < 5; i++) {
        const template = QUICK_QUEST_POOL[Math.floor(Math.random() * QUICK_QUEST_POOL.length)];
        const quest = { ...JSON.parse(JSON.stringify(template)), id: `q_${i}`, progress: 0, target: template.target, claimed: false };
        
        if (quest.type === 'BEAT_STORY' || quest.type === 'REACH_WAVE') {
            const mapKey = unlockedMaps[Math.floor(Math.random() * unlockedMaps.length)];
            quest.params = { mapKey };
            quest.text = quest.text.replace('{mapName}', MAPS[mapKey].name);
            if (quest.type === 'BEAT_STORY') {
                const progress = player.storyProgress[mapKey] || 0;
                const maxReachableAct = Math.min(progress + 1, MAPS[mapKey].acts);
                const act = Math.floor(Math.random() * maxReachableAct) + 1; // Pick an act up to the one they can play
                quest.params.act = act;
                quest.text = quest.text.replace('{act}', act);
            }
        }
        quests.push(quest);
    }
    return quests;
}

function generateDailyQuests() {
    const quests = [];
    // Correctly find maps available to the player
    let lastCompletedMapIndex = -1;
    for (let i = 0; i < MAP_UNLOCK_ORDER.length; i++) {
        const mapKey = MAP_UNLOCK_ORDER[i];
        const mapData = MAPS[mapKey];
        if ((player.storyProgress[mapKey] || 0) >= mapData.acts) {
            lastCompletedMapIndex = i;
        } else {
            break;
        }
    }
    const unlockedMaps = MAP_UNLOCK_ORDER.slice(0, lastCompletedMapIndex + 2);

    if (unlockedMaps.length === 0) { // Safeguard
         unlockedMaps.push('Planet_Namek');
    }

    DAILY_QUEST_POOL.forEach(template => {
        const quest = { ...JSON.parse(JSON.stringify(template)), progress: 0, claimed: false };

        if (quest.id === 'd_story') {
            const mapKey = unlockedMaps[Math.floor(Math.random() * unlockedMaps.length)];
            const progress = player.storyProgress[mapKey] || 0;
            const maxReachableAct = Math.min(progress + 1, MAPS[mapKey].acts);
            const act = Math.floor(Math.random() * maxReachableAct) + 1;
            quest.params = { mapKey, act };
            quest.text = quest.text.replace('{mapName}', MAPS[mapKey].name).replace('{act}', act);
        }
        if (quest.id === 'd_infinite') {
            const mapKey = unlockedMaps[Math.floor(Math.random() * unlockedMaps.length)];
            const wave = (Math.floor(Math.random() * (200 - 50 + 1) / 25) * 25) + 50; // Multiple of 25
            quest.params = { mapKey, wave };
            quest.target = wave;
            quest.rewards.gems *= wave; // Adjust gem reward
            quest.text = quest.text.replace('{mapName}', MAPS[mapKey].name).replace('{wave}', wave);
        }
        if (quest.id === 'd_evolve') {
            quest.text = quest.text.replace('{count}', quest.target);
        }
        if (quest.id === 'd_challenge') {
            const count = Math.floor(Math.random() * 4) + 2; // 2-5
            quest.target = count;
            quest.rewards.gems *= count;
            quest.text = quest.text.replace('{count}', count);
        }
        quests.push(quest);
    });
    return quests;
}

function trackQuestProgress(type, params = {}) {
    let questUpdated = false;
    const allQuests =[...player.quests.quick, ...player.quests.daily];
    
    allQuests.forEach(q => {
        if (q.completed || q.type !== type) return;

        let conditionsMet = true;
        if (q.params) {
            for (const key in q.params) {
                if (q.params[key] !== params[key]) {
                    conditionsMet = false;
                    break;
                }
            }
        }
        
        if (conditionsMet) {
            if (type === 'REACH_WAVE') q.progress = Math.max(q.progress, params.wave);
            else q.progress += (params.count || 1);
            
            if (q.progress >= q.target) {
                q.progress = q.target;
                q.completed = true;
                showNotification(`Quest Complete: ${q.text}`, 'success');
            }
            questUpdated = true;
        }
    });

    // Special case for "All Dailies" quest
    const allDailiesQuest = player.quests.daily.find(q => q.type === 'COMPLETE_DAILIES');
    if (allDailiesQuest && !allDailiesQuest.completed) {
        const otherDailies = player.quests.daily.filter(q => q.type !== 'COMPLETE_DAILIES');
        const completedCount = otherDailies.filter(q => q.completed).length;
        allDailiesQuest.progress = completedCount;
        if (allDailiesQuest.progress >= allDailiesQuest.target) {
            allDailiesQuest.completed = true;
            showNotification(`Quest Complete: Finish all other Daily Quests`, 'success');
        }
        questUpdated = true;
    }

    // --- ASCENDER QUEST TRACKING ---
    if (player.quests.ascender) {
        player.quests.ascender.forEach(quest => {
            if (isQuestFullyDone(quest)) return;
            const stage = getQuestStage(quest);
            if (stage ? stage.completed : quest.completed) return;
            const tasks = getQuestTasks(quest);

            tasks.forEach(task => {
                if (task.type === type && task.progress < task.target) {
                    let conditionsMet = true;
                    if (type === 'OBTAIN_UNIT' && task.targetId !== params.unitId) conditionsMet = false;
                    if (type === 'APPLY_STATUS' && task.status !== params.status) conditionsMet = false;
                    if (type === 'BEAT_CHALLENGE' && task.challengeType && task.challengeType !== params.type) conditionsMet = false;
                    if (type === 'REACH_WAVE' && task.mapKey && task.mapKey !== params.mapKey) conditionsMet = false;
                    if (type === 'BEAT_STORY' && task.mapKey && task.mapKey !== params.mapKey) conditionsMet = false;
                    // Optional act gate, so a task can demand the FINAL act of a map (i.e. fully clearing it).
                    if (type === 'BEAT_STORY' && task.act && task.act !== params.act) conditionsMet = false;
                    if (type === 'BEAT_UNIQUE' && task.stageKey && task.stageKey !== params.stageKey) conditionsMet = false;

                    if (conditionsMet) {
                        if (type === 'REACH_WAVE') task.progress = Math.max(task.progress, params.wave);
                        else task.progress += (params.count || 1);

                        if (task.progress >= task.target) {
                            task.progress = task.target;
                            showNotification(`Ascender Task Complete: ${task.text}`, 'info');
                        }
                        questUpdated = true;
                    }
                }
            });

            // Check if all tasks are complete
            const allTasksDone = tasks.every(t => t.progress >= t.target);
            if (allTasksDone) {
                if (stage && !stage.completed) {
                    stage.completed = true;
                    showNotification(`${quest.name}, ${stage.name} complete!`, 'success');
                    questUpdated = true;
                } else if (!stage && !quest.completed) {
                    quest.completed = true;
                    showNotification(`Ascender Quest Complete: ${quest.name}!`, 'success');
                    questUpdated = true;
                }
            }
        });
    }
    // -------------------------------

    if (questUpdated && document.getElementById('screen-quests').classList.contains('active')) {
        renderQuestsScreen();
    }
}

let activeQuestTab = 'quick';
let selectedQuestId = null;

function formatTime(ms) {
    if (ms <= 0) return "0s";
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    let str = "";
    if (h > 0) str += `${h}h `;
    if (m > 0 || h > 0) str += `${m}m `;
    str += `${s}s`;
    return str;
}

function renderQuestsScreen() {
    initializeQuests();
    // Keep the active tab highlighted on every render
    document.querySelectorAll('#quest-tabs .nav-btn').forEach(b => b.classList.remove('active'));
    const _activeQuestBtn = document.querySelector(`#quest-tabs .nav-btn[onclick="switchQuestTab('${activeQuestTab}')"]`);
    if (_activeQuestBtn) _activeQuestBtn.classList.add('active');
    const listContainer = document.getElementById('quest-list-items');
    const timerDisplay = document.getElementById('quest-timer-display');
    listContainer.innerHTML = '';

    const now = Date.now();
    let refreshTime = 0;
    if (activeQuestTab === 'quick') refreshTime = player.quests.quickRefreshTime - now;
    else if (activeQuestTab === 'daily') refreshTime = player.quests.dailyRefreshTime - now;
    
    if (refreshTime > 0) {
        timerDisplay.innerText = `Refresh: ${formatTime(refreshTime)}`;
    } else {
        timerDisplay.innerText = '';
    }

    let questsToList =[];
    if (activeQuestTab === 'quick') questsToList = player.quests.quick;
    else if (activeQuestTab === 'daily') questsToList = player.quests.daily;
    else if (activeQuestTab === 'ascender') questsToList = player.quests.ascender;

    // Quick and Daily quests are short, so they're one list with everything on each row. Ascender
    // quests keep the list + details layout, since their details (stages, the evolution) need room.
    const flat = activeQuestTab !== 'ascender';
    const qScreen = document.getElementById('screen-quests');
    if (qScreen) qScreen.classList.toggle('quests-flat', flat);
    document.querySelectorAll('#quest-tabs .nav-btn').forEach(b => {
        const m = (b.getAttribute('onclick') || '').match(/switchQuestTab\('([^']+)'\)/);
        if (!m) return;
        const list = player.quests[m[1]] || [];
        const ready = m[1] === 'ascender'
            ? list.filter(x => { const st = getQuestStage(x); return st && st.completed && !st.claimed; }).length
            : list.filter(x => x.completed && !x.claimed).length;
        if (!b.dataset.label) b.dataset.label = b.textContent.trim();
        b.innerHTML = `${b.dataset.label}${ready ? `<i class="qt-badge">${ready}</i>` : ''}`;
    });

    if (questsToList.length === 0) {
        listContainer.innerHTML = `<div class="inv-empty"><b>No quests right now</b>New ones arrive when the timer runs out.</div>`;
        document.getElementById('quest-details-content').innerHTML = '';
        return;
    }

    if (flat) {
        const qIcon = {
            REACH_WAVE: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
            BEAT_STORY: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
            EVOLVE_UNIT: '<path d="M12 19V5M5 12l7-7 7 7"/>',
            BEAT_CHALLENGE: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M12 13v4M8 21h8"/>',
            COMPLETE_DAILIES: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
        };
        const qColor = { REACH_WAVE: '#06b6d4', BEAT_STORY: '#3b9bff', EVOLVE_UNIT: '#a855f7', BEAT_CHALLENGE: '#f5a623', COMPLETE_DAILIES: '#34d17a' };
        listContainer.innerHTML = questsToList.map(q => {
            const pct = Math.max(0, Math.min(100, (q.progress / q.target) * 100));
            const col = q.completed ? 'var(--good)' : (qColor[q.type] || 'var(--primary)');
            const rewards = [
                q.rewards.gems ? `<span class="rw-chip">${icon('gem')}${formatNum(q.rewards.gems)}</span>` : '',
                q.rewards.reroll ? `<span class="rw-chip">${icon('reroll')}${formatNum(q.rewards.reroll)}</span>` : '',
            ].join('');
            const action = q.claimed ? '<span class="q-done">Claimed</span>'
                : q.completed ? `<button class="q-claim" onclick="claimQuestReward('${q.id}')">Claim</button>`
                : (questGoTarget(q) ? `<button class="q-go" onclick="questGo('${q.id}')">Go</button>` : '<span class="q-done">In progress</span>');
            return `<div class="q-row ${q.completed && !q.claimed ? 'ready' : ''} ${q.claimed ? 'claimed' : ''}" style="--qc:${col}">
                <div class="q-ic"><svg viewBox="0 0 24 24">${qIcon[q.type] || '<circle cx="12" cy="12" r="6"/>'}</svg></div>
                <div class="q-main"><b>${q.text}</b><div class="q-bar"><i style="width:${pct}%"></i></div><span>${formatNum(Math.min(q.progress, q.target))} / ${formatNum(q.target)}</span></div>
                <div class="q-rw">${rewards}</div>
                <div class="q-act">${action}</div>
            </div>`;
        }).join('');
        return;
    }
    
    if (!selectedQuestId || !questsToList.some(q => q.id === selectedQuestId)) {
        selectedQuestId = questsToList[0].id;
    }

    questsToList.forEach(q => {
        const item = document.createElement('div');
        item.className = 'quest-item';
        if (q.id === selectedQuestId) item.classList.add('selected');
        if (q.completed) item.classList.add('completed');
        
        // Ascender styling
        if (activeQuestTab === 'ascender') {
            item.style.borderLeftColor = 'var(--ascender)';
            if (q.id === selectedQuestId) item.style.background = '#222';
        }

        let progressHtml = '';
        if (activeQuestTab === 'ascender') {
            const qTasks = getQuestTasks(q);
            const totalTasks = qTasks.length || 1;
            const completedTasks = qTasks.filter(t => t.progress >= t.target).length;
            const stageTag = isStagedQuest(q)
                ? `<div style="font-size:10px; color:var(--ascender); font-weight:800;">${isQuestFullyDone(q) ? 'COMPLETE' : `STAGE ${Math.min((q.stageIndex||0)+1, q.stages.length)} / ${q.stages.length}`}</div>`
                : '';
            progressHtml = `
                ${stageTag}
                <div class="quest-progress-bar-container">
                    <div class="quest-progress-bar-fill" style="width: ${(completedTasks / totalTasks) * 100}%; background: var(--ascender);"></div>
                </div>
            `;
        } else {
            progressHtml = `
                <div class="quest-progress-bar-container">
                    <div class="quest-progress-bar-fill" style="width: ${(q.progress / q.target) * 100}%;"></div>
                </div>
            `;
        }

        item.innerHTML = `
            <div class="quest-title" style="${activeQuestTab === 'ascender' ? 'color:var(--ascender);' : ''}">${q.name || q.text}</div>
            ${progressHtml}
        `;
        item.onclick = () => {
            selectedQuestId = q.id;
            renderQuestsScreen();
        };
        listContainer.appendChild(item);
    });

    renderQuestDetails();
}

function renderQuestDetails() {
    const detailsContainer = document.getElementById('quest-details-content');
    
    let quest = null;
    if (activeQuestTab === 'quick') quest = player.quests.quick.find(q => q.id === selectedQuestId);
    else if (activeQuestTab === 'daily') quest = player.quests.daily.find(q => q.id === selectedQuestId);
    else if (activeQuestTab === 'ascender') quest = player.quests.ascender.find(q => q.id === selectedQuestId);

    if (!quest) {
        detailsContainer.innerHTML = `<h3 style="color:#666;">Select a quest to view details</h3>`;
        return;
    }

    if (activeQuestTab === 'ascender') {
        const stage = getQuestStage(quest);
        const finished = isQuestFullyDone(quest);
        const targetUnitDb = getUnitDb(getQuestTarget(quest));
        const evolvedUnitDb = getUnitDb(getQuestEvolvesTo(quest));

        // Staged quests show a stepper so the whole chain is visible at a glance.
        let stageHtml = '';
        if (isStagedQuest(quest)) {
            const cur = Math.min(quest.stageIndex || 0, quest.stages.length - 1);
            stageHtml = `
                <div class="qs-stepper">
                    ${quest.stages.map((s, i) => {
                        const state = s.claimed ? 'done' : (i === cur && !finished ? 'active' : 'locked');
                        return `<div class="qs-step qs-${state}"><span>${i + 1}</span><small>${s.name}</small></div>`;
                    }).join('<div class="qs-link"></div>')}
                </div>
                <div style="font-size:12px; color:var(--ascender); font-weight:800; margin-bottom:6px;">
                    ${finished ? 'All stages complete' : `${quest.stages[cur].name}, ${quest.stages[cur].subtitle || ''}`}
                </div>`;
        }

        let tasksHtml = getQuestTasks(quest).map(t => {
            const isDone = t.progress >= t.target;
            return `
                <div style="background:#252525; padding:10px; border-radius:5px; margin-bottom:5px; border-left: 3px solid ${isDone ? '#2ecc71' : '#e74c3c'};">
                    <div style="font-size:13px; color:${isDone ? '#aaa' : '#fff'}; text-decoration:${isDone ? 'line-through' : 'none'};">${t.text}</div>
                    <div style="font-size:11px; color:#777; margin-top:3px;">${t.progress} / ${t.target}</div>
                </div>
            `;
        }).join('');

        detailsContainer.innerHTML = `
            <h2 class="section-title" style="color:var(--ascender); border-color:var(--ascender);">${quest.name}</h2>
            <p style="color:#aaa; font-size:14px;">${quest.desc}</p>
            ${stageHtml}

            <div style="display:flex; align-items:center; justify-content:center; gap:20px; margin:20px 0; background:rgba(0,0,0,0.3); padding:15px; border-radius:8px;">
                <div style="text-align:center;">
                    ${unitIconHTML(targetUnitDb, 56, { round: true })}
                    <div style="font-size:12px; color:#aaa; margin-top:6px;">${targetUnitDb.name}</div>
                </div>
                <div style="font-size:24px; color:var(--ascender);">➡</div>
                <div style="text-align:center;">
                    ${unitIconHTML(evolvedUnitDb, 56, { round: true, style: 'border:2px solid var(--ascender); box-shadow:0 0 12px var(--ascender);' })}
                    <div style="font-size:12px; color:var(--ascender); font-weight:bold; margin-top:6px;">${evolvedUnitDb.name}</div>
                </div>
            </div>

            <h3 style="font-size:14px; margin-bottom:10px;">Requirements:</h3>
            <div style="max-height: 200px; overflow-y: auto; padding-right: 5px;">
                ${tasksHtml}
            </div>
            
            <button id="claim-quest-btn" class="nav-btn" style="width:100%; margin-top:20px; background:var(--ascender); color:black;" onclick="claimQuestReward('${quest.id}')">
                ${finished ? 'Ascended' : (stage ? (stage.claimed ? 'Stage Claimed' : (stage.completed ? 'ASCEND UNIT' : 'In Progress'))
                                                 : (quest.claimed ? 'Ascended' : (quest.completed ? 'ASCEND UNIT' : 'In Progress')))}
            </button>
        `;
    } else {
        const progressPercent = (quest.progress / quest.target) * 100;
        
        detailsContainer.innerHTML = `
            <h2 class="section-title">${quest.text}</h2>
            <p style="color:#aaa; font-size:14px;">Track your progress towards completing this objective.</p>
            
            <div style="font-weight:bold; margin-bottom:5px;">Progress: ${quest.progress} / ${quest.target}</div>
            <div class="quest-progress-bar-container" style="height:20px;">
                <div class="quest-progress-bar-fill" style="width:${progressPercent}%;"></div>
            </div>
            
            <div class="quest-rewards-container">
                ${quest.rewards.gems ? `<div class="reward-item">💎 ${quest.rewards.gems} Gems</div>` : ''}
                ${quest.rewards.reroll ? `<div class="reward-item">✨ ${quest.rewards.reroll} Reroll Shards</div>` : ''}
            </div>
            
            <button id="claim-quest-btn" class="nav-btn" onclick="claimQuestReward('${quest.id}')">
                ${quest.claimed ? 'Claimed' : (quest.completed ? 'Claim Reward' : 'In Progress')}
            </button>
        `;
    }
    
    /* A STAGED quest is never `completed` until the whole chain is done, so reading the quest's own
       flags here left ASCEND UNIT permanently greyed out on multi-stage quests. Read the ACTIVE
       STAGE's flags instead when there is one; single-stage quests fall back to the quest itself. */
    const claimBtn = document.getElementById('claim-quest-btn');
    const claimStage = (activeQuestTab === 'ascender') ? getQuestStage(quest) : null;
    const claimDone = claimStage ? claimStage.completed : quest.completed;
    const claimTaken = claimStage ? claimStage.claimed : quest.claimed;
    if (claimTaken || !claimDone) claimBtn.disabled = true;
}

// Where a quest's Go button takes you (null = nowhere sensible, no button).
function questGoTarget(q) {
    switch (q.type) {
        case 'BEAT_STORY': return 'story';
        case 'REACH_WAVE': return 'infinite';
        case 'EVOLVE_UNIT': return 'upgrade';
        case 'BEAT_CHALLENGE': return 'challenge';
    }
    if (q.id === 'd_story') return 'story';
    if (q.id === 'd_infinite') return 'infinite';
    return null;
}
function questGo(id) {
    const q = (player.quests[activeQuestTab] || []).find(x => x.id === id);
    if (!q) return;
    const t = questGoTarget(q);
    if (t === 'upgrade') return switchTab('upgrade');
    if (t === 'challenge') return openChallengeSelection();
    if (t === 'story' || t === 'infinite') {
        setupLevelSelectScreen(t);
        const key = q.params && q.params.mapKey;
        if (key && typeof enterMap === 'function') { try { enterMap(key); } catch (e) { /* the map list is still open */ } }
    }
}

function switchQuestTab(tab) {
    activeQuestTab = tab;
    selectedQuestId = null;
    document.querySelectorAll('#quest-tabs .nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelector(`#quest-tabs .nav-btn[onclick="switchQuestTab('${tab}')"]`).classList.add('active');
    renderQuestsScreen();
}

function claimQuestReward(id) {
    let quest = null;
    if (activeQuestTab === 'quick') quest = player.quests.quick.find(q => q.id === id);
    else if (activeQuestTab === 'daily') quest = player.quests.daily.find(q => q.id === id);
    else if (activeQuestTab === 'ascender') quest = player.quests.ascender.find(q => q.id === id);

    if (!quest) return;
    const stage = (activeQuestTab === 'ascender') ? getQuestStage(quest) : null;
    const isDone = stage ? stage.completed : quest.completed;
    const isClaimed = stage ? stage.claimed : quest.claimed;
    if (!isDone || isClaimed) return;

    if (activeQuestTab === 'ascender') {
        // Ascender Evolution Logic (staged quests evolve once per stage)
        const targetId = getQuestTarget(quest);
        const evolvesToId = getQuestEvolvesTo(quest);
        const targetUnitIndex = player.inventory.findIndex(u => u.dbId === targetId);
        if (targetUnitIndex === -1) {
            return showNotification(`You must have ${sName(getUnitDb(targetId))} in your inventory to ascend!`, 'error');
        }

        const unitToEvolve = player.inventory[targetUnitIndex];
        const evolvedDb = getUnitDb(evolvesToId);

        const newUnit = {
            ...unitToEvolve,
            uid: Date.now() + Math.random().toString(36).substr(2, 9),
            dbId: evolvedDb.id,
            grade: "SSS", // Ascenders get max grade
        };

        // Remove old unit, add new
        player.inventory.splice(targetUnitIndex, 1);
        player.team = player.team.map(uid => (uid === unitToEvolve.uid ? null : uid));
        player.inventory.push(newUnit);

        if (stage) {
            stage.claimed = true;
            quest.stageIndex = (quest.stageIndex || 0) + 1;   // advance the chain
            if (quest.stageIndex >= quest.stages.length) {
                quest.completed = true; quest.claimed = true;
                showNotification(`${quest.name}, chain complete!`, 'success');
            } else {
                showNotification(`${quest.name}, ${quest.stages[quest.stageIndex].name} unlocked!`, 'success');
                /* The stage that just unlocked has its own "obtain X" tasks, and the player very
                   likely already owns those units. Without this sweep they sit at 0/1 until the
                   page is reloaded, which reads as the whole chain being stuck. */
                checkAscenderUnitRequirements();
            }
        } else {
            quest.claimed = true;
        }
        showNotification(`${sName(evolvedDb)} has Ascended!`, "success");

        // Special Cutscene - Dynamically uses the Ascender's name
        playAbilityCutscene(`${evolvedDb.name} Ascension`, "Ascender");

    } else {
        // Normal Rewards
        quest.claimed = true;
        if (quest.rewards.gems) { player.gems += quest.rewards.gems; player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + quest.rewards.gems; }
        if (quest.rewards.reroll) player.rerollShards += quest.rewards.reroll;
        showNotification("Reward Claimed!", "success");
    }
    
    saveGame();
    updateUI();
    // The list holds the Claim buttons (Quick and Daily have no details pane), so it has to be
    // redrawn too, or the quest keeps showing "Claim" until the tab is switched.
    renderQuestsScreen();
}

/* ================= TIME CHAMBER (Anime-Expeditions-style auto-play) ================= */
function formatMsClock(ms) {
    ms = Math.max(0, ms);
    const h = Math.floor(ms / 3600000).toString().padStart(2, '0');
    const m = Math.floor((ms % 3600000) / 60000).toString().padStart(2, '0');
    const s = Math.floor((ms % 60000) / 1000).toString().padStart(2, '0');
    return `${h}:${m}:${s}`;
}

// Rolls the same act-clear rewards a live playthrough would grant (gems, shards, unit/equip
// drops via the normal pity system) without re-simulating the fight, the Time Chamber only
// ever lets you pick a stage you already have a recorded clear time for, so the fight itself
// isn't in question, only the loot roll.
function grantIdleStageRewards(mode, mapKey, act) {
    const mapData = mode === 'raid' ? RAID_MAPS[mapKey] : MAPS[mapKey];
    const rewards = { gems: 0, shards: {}, unit: null, equip: null, items: [] };
    if (!mapData) return rewards;
    const rMult = 1.0;

    const progressObj = mode === 'story' ? player.storyProgress : player.raidProgress;
    const currentProgress = progressObj[mapKey] || 0;
    if (act > currentProgress) progressObj[mapKey] = act;

    const possibleRewards = mapData.actRewards[act] || [];
    possibleRewards.forEach(r => {
        let dropped = false;
        const pityKey = `${r.type}_${r.id}_${mapKey}_${act}`;
        let currentPity = player.stagePity[pityKey] || 0;
        const adjustedPity = r.pity ? Math.ceil(r.pity / rMult) : 9999;
        const adjustedChance = r.chance ? (r.chance * rMult) : 0;

        if (r.pity && currentPity >= adjustedPity) {
            dropped = true;
        } else if ((Math.random() * 100) < adjustedChance) {
            dropped = true;
        }

        if (dropped) {
            if (r.type === 'unit') {
                const droppedUnit = generateUnit(r.id);
                player.inventory.push(droppedUnit);
                rewards.unit = droppedUnit;
            } else if (r.type === 'equip') {
                const equipItem = EQUIPMENT_DB.find(e => e.id === r.id);
                if (equipItem) {
                    if (!player.equipmentInventory.includes(equipItem.id)) player.equipmentInventory.push(equipItem.id);
                    rewards.equip = equipItem;
                }
            } else if (r.type === 'item') {
                player.items[r.id] = (player.items[r.id] || 0) + 1;
                rewards.items.push(r.id);
            }
            if (r.pity) player.stagePity[pityKey] = 0;
        } else {
            if (r.pity) player.stagePity[pityKey] = currentPity + rMult;
        }

        if (!r.type) {
            if ((Math.random() * 100) < adjustedChance) {
                if (r.name.includes("Shard")) {
                    const rarity = r.rarity;
                    const amt = Math.floor((Math.random() * (r.max - r.min + 1) + r.min) * rMult);
                    rewards.shards[rarity] = (rewards.shards[rarity] || 0) + amt;
                    player.shards[rarity] = (player.shards[rarity] || 0) + amt;
                } else if (r.name === "Gems") {
                    const amt = Math.floor((Math.random() * (r.max - r.min + 1) + r.min) * rMult);
                    rewards.gems += amt;
                }
            }
        }
    });

    if (rewards.gems) {
        player.gems += rewards.gems;
        player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + rewards.gems;
    }
    return rewards;
}

function summarizeIdleRewards(rewards) {
    const parts = [];
    if (rewards.gems) parts.push(`💎 ${rewards.gems} Gems`);
    Object.entries(rewards.shards).forEach(([rarity, amt]) => parts.push(`+${amt} ${rarity} Shard${amt > 1 ? 's' : ''}`));
    if (rewards.unit) { const db = getUnitDb(rewards.unit.dbId); parts.push(`${db.icon} ${db.name} DROPPED!`); }
    if (rewards.equip) parts.push(`${rewards.equip.icon} ${rewards.equip.name} FOUND!`);
    rewards.items.forEach(id => { const it = ITEMS_DB.find(i => i.id === id); if (it) parts.push(`📦 ${it.name}`); });
    return parts.length ? parts.join(', ') : 'Nothing this round.';
}

const TC_RING_LEN = 2 * Math.PI * 64; // circumference of the Time Chamber progress ring

// Adds one Time Chamber loop's payout to the running total kept on player.timeChamber.
function addIdleRewardsToTotal(tc, rewards) {
    const e = tc.earned || (tc.earned = {});
    if (rewards.gems) e.gems = (e.gems || 0) + rewards.gems;
    Object.entries(rewards.shards || {}).forEach(([r, amt]) => { e.shards = e.shards || {}; e.shards[r] = (e.shards[r] || 0) + amt; });
    if (rewards.unit) { e.units = e.units || {}; e.units[rewards.unit.dbId] = (e.units[rewards.unit.dbId] || 0) + 1; }
    if (rewards.equip) { e.equips = e.equips || {}; e.equips[rewards.equip.id] = (e.equips[rewards.equip.id] || 0) + 1; }
    (rewards.items || []).forEach(id => { e.items = e.items || {}; e.items[id] = (e.items[id] || 0) + 1; });
}

function idleRewardsTotalHTML(e) {
    e = e || {};
    const chips = [];
    if (e.gems) chips.push(`<span class="ui-chip" style="color:var(--text-main);">💎 ${formatNum(e.gems)} gems</span>`);
    Object.entries(e.shards || {}).forEach(([r, n]) => chips.push(`<span class="ui-chip" style="--c:${RARITY_COLORS[r]}; color:color-mix(in srgb, ${RARITY_COLORS[r]} 70%, #fff);"><i></i>${n} ${r} shard${n > 1 ? 's' : ''}</span>`));
    Object.entries(e.units || {}).forEach(([id, n]) => { const d = getUnitDb(+id); if (d) chips.push(`<span class="ui-chip" style="--c:${RARITY_COLORS[d.rarity]};"><i></i>${sName(d)}${n > 1 ? ' ×' + n : ''}</span>`); });
    Object.entries(e.equips || {}).forEach(([id, n]) => { const q = EQUIPMENT_DB.find(x => String(x.id) === id); if (q) chips.push(`<span class="ui-chip">${q.icon} ${q.name}${n > 1 ? ' ×' + n : ''}</span>`); });
    Object.entries(e.items || {}).forEach(([id, n]) => { const it = ITEMS_DB.find(x => x.id === id); if (it) chips.push(`<span class="ui-chip">${it.name} ×${n}</span>`); });
    return chips.length ? chips.join('') : '<span class="ui-empty">Nothing yet. The first loop pays out when the ring fills.</span>';
}

const timeChamber = {
    active: false,
    tickInterval: null,

    start() {
        this.active = true;
        this.createStars();
        this.render();
        if (this.tickInterval) clearInterval(this.tickInterval);
        this.tickInterval = setInterval(() => this.tick(), 1000);
    },

    stop() {
        this.active = false;
        if (this.tickInterval) { clearInterval(this.tickInterval); this.tickInterval = null; }
        document.getElementById('stars-container').innerHTML = '';
    },

    // Every cleared story/raid act with a recorded fastest time is selectable.
    getEligibleStages() {
        const out = [];
        ['story', 'raid'].forEach(mode => {
            const maps = mode === 'raid' ? RAID_MAPS : MAPS;
            Object.entries(player.records[mode] || {}).forEach(([mapKey, acts]) => {
                const mapData = maps[mapKey];
                if (!mapData) return;
                Object.entries(acts).forEach(([act, timeMs]) => {
                    if (timeMs > 0) out.push({ mode, mapKey, act: parseInt(act), name: mapData.name, timeMs });
                });
            });
        });
        out.sort((a, b) => a.name.localeCompare(b.name) || a.act - b.act);
        return out;
    },

    select(mode, mapKey, act, timeMs) {
        // "2x slower", the auto-play takes twice your fastest real clear time, so it's never
        // faster than actually playing it yourself. Floored so a very fast clear can't loop absurdly often.
        const duration = Math.max(30000, timeMs * 2);
        player.timeChamber = { mode, mapKey, act, startTime: Date.now(), duration, since: Date.now(), loops: 0, earned: {} };
        unlockAchievement('pg_time_chamber');
        saveGame();
        this.render();
    },

    changeStage() {
        player.timeChamber = null;
        saveGame();
        this.render();
    },

    tick() {
        if (!this.active || !player.timeChamber) return;
        const tc = player.timeChamber;
        const elapsed = Date.now() - tc.startTime;
        if (elapsed >= tc.duration) {
            const rewards = grantIdleStageRewards(tc.mode, tc.mapKey, tc.act);
            showNotification(`Time Chamber run complete! ${summarizeIdleRewards(rewards)}`, 'success');
            tc.loops = (tc.loops || 0) + 1;
            addIdleRewardsToTotal(tc, rewards);
            tc.startTime = Date.now(); // loop immediately
            this.render();
            saveGame();
            updateUI();
        }
        this.updateProgressUI();
    },

    updateProgressUI() {
        const tc = player.timeChamber;
        if (!tc) return;
        const elapsed = Date.now() - tc.startTime;
        const remaining = Math.max(0, tc.duration - elapsed);
        const pct = Math.min(1, elapsed / tc.duration);
        const ring = document.getElementById('tc-ring');
        const text = document.getElementById('tc-progress-text');
        const running = document.getElementById('tc-running');
        if (ring) ring.style.strokeDashoffset = (TC_RING_LEN * (1 - pct)).toFixed(1);
        if (text) text.innerText = formatMsClock(remaining).replace(/^00:0?/, '');
        if (running) running.innerText = formatPlaytime(Date.now() - (tc.since || tc.startTime));
    },

    render() {
        const container = document.getElementById('time-chamber-content');
        if (!container) return;
        if (player.timeChamber) this.renderInProgress(container);
        else this.renderPicker(container);
    },

    renderInProgress(container) {
        const tc = player.timeChamber;
        const mapData = (tc.mode === 'raid' ? RAID_MAPS : MAPS)[tc.mapKey];
        const label = mapData ? mapData.name : tc.mapKey;
        const loopClock = formatMsClock(tc.duration).replace(/^00:0?/, '');
        container.innerHTML = `
            <p class="tc-lede">Auto-clearing at 2× your best time. Rewards match a normal clear.</p>
            <div class="tc-card">
                <div class="tc-ring">
                    <svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="64" class="track"/><circle id="tc-ring" cx="75" cy="75" r="64" class="fill" style="stroke-dasharray:${TC_RING_LEN}; stroke-dashoffset:${TC_RING_LEN};"/></svg>
                    <div><b id="tc-progress-text">--</b><span>left this loop</span></div>
                </div>
                <div class="tc-info">
                    <div class="ix-title"><span class="tc-mode">${tc.mode === 'raid' ? 'Raid' : 'Story'} · Act ${tc.act}</span><h2>${label}</h2></div>
                    <div class="tc-stats">
                        <div class="ui-kv"><span>Loops</span><b>${tc.loops || 0}</b></div>
                        <div class="ui-kv"><span>Loop time</span><b>${loopClock}</b></div>
                        <div class="ui-kv"><span>Running</span><b id="tc-running">--</b></div>
                    </div>
                    <div class="ui-sect">Collected so far</div>
                    <div class="tc-earned">${idleRewardsTotalHTML(tc.earned)}</div>
                </div>
            </div>
            <button class="ui-btn sec" onclick="timeChamber.changeStage()">Change stage</button>
            <p class="tc-note">Keep this tab open while it runs.</p>
        `;
        this.updateProgressUI();
    },

    renderPicker(container) {
        const stages = this.getEligibleStages();
        const rows = stages.map(s => `
            <div class="tc-row" role="button" tabindex="0" onclick="timeChamber.select('${s.mode}', '${s.mapKey}', ${s.act}, ${s.timeMs})">
                <b>${s.name}, ${s.mode === 'raid' ? 'Raid' : 'Act'} ${s.act}</b>
                <span>Best ${formatMsClock(s.timeMs).replace(/^00:/, '')}</span>
                <span>Loop ${formatMsClock(Math.max(30000, s.timeMs * 2)).replace(/^00:/, '')}</span>
                <span class="tc-start">Start</span>
            </div>
        `).join('');
        if (!rows) {
            // Locked: say so plainly, give a way to unlock it, and say what it does.
            container.innerHTML = `
                <div class="tc-hg"><svg viewBox="0 0 24 24"><path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"/></svg></div>
                <p class="tc-lede">Pick a stage you've cleared and it plays itself on a loop, paying that stage's normal rewards each time.</p>
                <div class="tc-req">${icon('lock')}Clear any Story or Raid stage to unlock</div>
                <button class="btn-primary" onclick="openStorySelection()">Play Story</button>
                <div class="tc-benefits">
                    <div><b>Any cleared stage</b>Every Story or Raid act you've beaten can go on loop.</div>
                    <div><b>Paced by your record</b>Each loop takes twice your best clear time, and at least 30 seconds.</div>
                    <div><b>Normal rewards</b>Every loop pays what a normal clear of that stage pays.</div>
                </div>`;
            return;
        }
        container.innerHTML = `
            <p style="color:#aaa; margin:0;">Pick a stage you've cleared. Each loop takes twice your best clear time (at least 30s) and pays that stage's normal rewards.</p>
            <div class="tc-list">
                ${rows}
            </div>
        `;
    },

    createStars() {
        const container = document.getElementById('stars-container');
        container.innerHTML = '';
        const count = 100;
        for(let i=0; i<count; i++) {
            const s = document.createElement('div');
            s.className = 'star';
            s.style.left = Math.random() * 100 + '%';
            s.style.top = Math.random() * 100 + '%';
            s.style.animationDuration = (2 + Math.random() * 3) + 's';
            s.style.animationDelay = (Math.random() * 5) + 's';
            container.appendChild(s);
        }
    }
};

/* ================= PHONE APP LAUNCHER (primary navigation) ================= */
// Each app opens a menu screen (tab) or the Games folder. Icons are uploadable:
// drop img/apps/<icon>.png and it replaces the emoji fallback automatically.
const PHONE_APPS = [
    { tab: 'lobby',    name: 'Lobby',        emoji: '🏠', img: 'img/apps/lobby.png',        ac: '#3b9bff' },
    { tab: 'team',     name: 'Team',         emoji: '🛡️', img: 'img/apps/team.png',         ac: '#2ecc71' },
    { tab: 'summon',   name: 'Summon',       emoji: '🎰', img: 'img/apps/summon.png',       ac: '#9b59b6' },
    { tab: 'upgrade',  name: 'Upgrade',      emoji: '⬆️', img: 'img/apps/upgrade.png',      ac: '#e67e22' },
    { tab: 'inventory',name: 'Inventory',    emoji: '🎒', img: 'img/apps/inventory.png',    ac: '#f1c40f' },
    { tab: 'crafting', name: 'Crafting',     emoji: '🔨', img: 'img/apps/crafting.png',     ac: '#16a085' },
    { tab: 'shop',     name: 'Shop',         emoji: '🛒', img: 'img/apps/shop.png',         ac: '#7ecb5a' },
    { tab: 'quests',   name: 'Quests',       emoji: '📜', img: 'img/apps/quests.png',       ac: '#e91e63' },
    { tab: 'afk',      name: 'Time Chamber', emoji: '⏳', img: 'img/apps/time_chamber.png', ac: '#5dade2' },
    { tab: 'achievements', name: 'Achievements', emoji: '🏆', img: 'img/apps/achievements.png', ac: '#f7b733' },
    { tab: 'settings', name: 'Settings',     emoji: '⚙️', img: 'img/apps/settings.png',     ac: '#95a5a6' },
    { games: true,     name: 'Games',        emoji: '🎮', img: 'img/apps/games.png',        ac: '#e74c3c' },
    { action: 'openNotificationLog()', name: 'Alerts', emoji: '🔔', ac: '#3b82f6' },
    ...(DEVMODE ? [{ action: 'toggleDevPanel(true)', name: 'Dev', emoji: '🛠️', ac: '#ef4444' }] : [])
];

/* Are we currently in a match?

   This used to ask whether the game canvas was visible, which quietly broke the moment Settings was
   opened over a running match: opening Settings HIDES the canvas, so the check reported "not in a
   match" and every other app (and the tutorial's menu tour) unlocked mid-run.

   The engine's own `active` flag is the real answer, it stays true while a match is running no
   matter which screen is drawn on top, and only clears when the match actually stops. The canvas
   check is kept as a fallback for the brief window during loading before the engine starts. */
function isInMatch() {
    if (typeof gameEngine !== 'undefined' && gameEngine && gameEngine.active) return true;
    const gc = document.getElementById('game-container');
    return !!gc && getComputedStyle(gc).display !== 'none';
}

function renderPhoneHome() {
    const grid = document.getElementById('phone-home-apps');
    if (!grid) return;
    const inMatch = isInMatch();
    grid.innerHTML = PHONE_APPS.map((a) => {
        const iconInner = a.img ? `<img src="${a.img}" alt="" onerror="this.onerror=null;this.parentElement.textContent='${a.emoji}'">` : a.emoji;
        // Mid-match, only Games, Settings and the apps that open over the screen are usable, you can't navigate away and abandon a match.
        const allowedInMatch = a.games || a.tab === 'settings' || a.action;
        const disabled = inMatch && !allowedInMatch;
        const onclick = disabled
            ? `showNotification('Can\\'t leave mid-match! Finish or leave the game first.','error')`
            : (a.games ? 'showPhoneGames()' : a.action ? `minigameSystem.close(); ${a.action}` : `launchApp('${a.tab}')`);
        const badgeKey = { quests: 'quests', shop: 'shop', achievements: 'achievements', crafting: 'crafting' }[a.tab];
        return `<div class="phone-app ${disabled ? 'phone-app-disabled' : ''}" data-app="${a.games ? 'games' : (a.tab || a.name.toLowerCase())}" onclick="${onclick}"><div class="app-icon" style="--ac:${a.ac};">${iconInner}${badgeKey ? `<em class="app-badge" data-badge="${badgeKey}"></em>` : ''}</div><span>${a.name}</span></div>`;
    }).join('');
    renderPhoneWidgets();
    refreshMenuBadges();
}

/* Home-screen widget: only what's waiting for the player (daily reward, quests, achievements).
   Each row opens the app that handles it. Hidden when there's nothing to say. */
function renderPhoneWidgets() {
    const box = document.getElementById('phone-widgets');
    if (!box) return;
    const b = getMenuBadges();
    const inMatch = isInMatch();
    const rows = [];
    if (b.shop) rows.push({ dot: '#f5a623', text: 'Daily login reward ready', go: 'Claim', tab: 'shop' });
    if (b.quests) rows.push({ dot: '#34d17a', text: `${b.quests} quest${b.quests === 1 ? '' : 's'} ready to claim`, go: 'Open', tab: 'quests' });
    if (b.achievements) rows.push({ dot: '#f7b733', text: `${b.achievements} achievement${b.achievements === 1 ? '' : 's'} to claim`, go: 'Open', tab: 'achievements' });
    if (!rows.length && player.quests && player.quests.quickRefreshTime) {
        const ms = player.quests.quickRefreshTime - Date.now();
        if (ms > 0) rows.push({ dot: '#7fd3ff', text: `New quests in ${Math.ceil(ms / 60000)}m`, go: 'Open', tab: 'quests' });
    }
    box.innerHTML = rows.slice(0, 3).map(r => `<button class="pw-row" ${inMatch ? 'disabled' : `onclick="launchApp('${r.tab}')"`}><i style="--d:${r.dot}"></i><b>${r.text}</b>${inMatch ? '' : `<span>${r.go}</span>`}</button>`).join('');
    box.style.display = rows.length ? '' : 'none';
    const ev = (typeof getActiveEvents === 'function') ? getActiveEvents()[0] : null;
    const scr = document.querySelector('#minigame-menu .phone-screen');
    if (scr) scr.style.setProperty('--wall', ev ? ev.color : '#3b9bff');
}

// Open the phone to its home screen (menu apps).
function openPhone() {
    minigameSystem.openMenu();     // shows the phone frame, sets clock, makes draggable
    showPhoneHome();
    renderPhoneHome();
}
function setPhoneView(view) { // 'home' | 'games' | 'game'
    const map = { home: 'phone-home-apps', games: 'phone-games-apps', game: 'phone-game-view' };
    Object.entries(map).forEach(([k, id]) => {
        const el = document.getElementById(id);
        if (el) el.style.display = (k === view) ? '' : 'none';
    });
    document.querySelectorAll('#minigame-menu [data-home-only]').forEach(el => { el.hidden = view !== 'home'; });
    // The menus get a bigger phone; a running minigame keeps the original size its canvas expects.
    const phone = document.getElementById('minigame-menu');
    if (phone) phone.classList.toggle('phone-big', view !== 'game');
}
function showPhoneHome() { setPhoneView('home'); }
function showPhoneGames() { setPhoneView('games'); }
// Tapping a menu app: navigate to that screen, then close the phone.
function launchApp(tab) {
    const inMatch = isInMatch();
    if (inMatch && tab !== 'settings') {
        return showNotification("Can't leave mid-match! Finish or leave the game first.", 'error');
    }
    minigameSystem.close();
    if (inMatch && tab === 'settings') {
        // Open Settings over the running match (the sim keeps ticking in the background).
        document.getElementById('game-container').style.display = 'none';
        const btn = document.getElementById('return-to-match-btn');
        if (btn) btn.style.display = 'block';
        switchTab('settings');
        return;
    }
    switchTab(tab);
}

// Restore the match view after tweaking Settings mid-match.
function returnToMatch() {
    const gc = document.getElementById('game-container');
    if (gc) gc.style.display = 'flex';
    if (gameEngine && typeof gameEngine.resizeCanvas === 'function') gameEngine.resizeCanvas();
    const btn = document.getElementById('return-to-match-btn');
    if (btn) btn.style.display = 'none';
}

/* ================= HIDDEN MINIGAMES SYSTEM ================= */
const minigameSystem = {
    mode: null,
    active: false,
    canvas: null,
    ctx: null,
    width: 400,
    height: 500,
    loopId: null,
    score: 0,
    
    // Game State Data
    coconut: { playerX: 175, items: [], speed: 5, spawnTimer: 0 },
    memory: { grid: [], sequence: [], playerSeq: [], showing: false, flashTimer: 0 },
    flappy: { birdY: 250, velocity: 0, pipes: [], gap: 120, gravity: 0.25, jump: -5, frame: 0 },
    
    // NEW STATES
    timing: { lanes: [[], [], []], speed: 4, spawnTimer: 0, feedback: "", feedbackTimer: 0, keys: ['q', 'w', 'e'] },
    subway: { lane: 1, obstacles: [], speed: 8, spawnTimer: 0, playerY: 400, invuln: 0 },
    tictactoe: { board: Array(9).fill(null), turn: 'X', winner: null, winTimer: 0 },

    keys: { left: false, right: false },

    init() {
        this.canvas = document.getElementById('minigame-canvas');
        this.ctx = this.canvas.getContext('2d');
        
        // Input Handling
        window.addEventListener('keydown', (e) => {
            if(!this.active) return;
            const k = e.key.toLowerCase();

            // Coconut Controls
            if(this.mode === 'coconut') {
                if(k === 'arrowleft' || k === 'a') this.keys.left = true;
                if(k === 'arrowright' || k === 'd') this.keys.right = true;
            }
            
            // Timing Controls
            if(this.mode === 'timing') {
                if(k === 'q') this.checkTimingHit(0);
                if(k === 'w') this.checkTimingHit(1);
                if(k === 'e') this.checkTimingHit(2);
            }

            // Subway Controls
            if(this.mode === 'subway') {
                if((k === 'arrowleft' || k === 'a') && this.subway.lane > 0) this.subway.lane--;
                if((k === 'arrowright' || k === 'd') && this.subway.lane < 2) this.subway.lane++;
            }
        });

        window.addEventListener('keyup', (e) => {
            if(this.mode === 'coconut') {
                if(e.key === 'ArrowLeft' || e.key === 'a') this.keys.left = false;
                if(e.key === 'ArrowRight' || e.key === 'd') this.keys.right = false;
            }
        });

        this.canvas.addEventListener('mousedown', (e) => this.handleClick(e));
    },

    openMenu() {
        if(!this.canvas) this.init();
        document.getElementById('minigame-overlay').style.display = 'flex';
        const phone = document.getElementById('minigame-menu');
        phone.style.display = 'flex';
        phone.style.flexDirection = 'column';
        // Re-center the phone each time it opens (clears any drag offset)
        phone.style.position = '';
        phone.style.left = '';
        phone.style.top = '';
        phone.style.margin = '';
        const clock = document.getElementById('phone-clock');
        if (clock) clock.innerText = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        this.makePhoneDraggable();
    },

    makePhoneDraggable() {
        const phone = document.getElementById('minigame-menu');
        const handle = document.getElementById('phone-drag-handle');
        if (!phone || !handle || phone._dragInit) return;
        phone._dragInit = true;
        let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
        handle.addEventListener('mousedown', (e) => {
            dragging = true;
            const rect = phone.getBoundingClientRect();
            phone.style.position = 'absolute';
            phone.style.margin = '0';
            phone.style.left = rect.left + 'px';
            phone.style.top = rect.top + 'px';
            sx = e.clientX; sy = e.clientY; ox = rect.left; oy = rect.top;
            e.preventDefault();
        });
        window.addEventListener('mousemove', (e) => {
            if (!dragging) return;
            phone.style.left = (ox + (e.clientX - sx)) + 'px';
            phone.style.top = (oy + (e.clientY - sy)) + 'px';
        });
        window.addEventListener('mouseup', () => { dragging = false; });
    },

    close() {
        this.stopGame();
        document.getElementById('minigame-overlay').style.display = 'none';
    },

    titles: { coconut: '🥥 Coconut', memory: '🧠 Memory', flappy: '🐦 Flappy', timing: '🎵 Timing', subway: '🚄 Subway', tictactoe: '⭕ Tic Tac Toe' },

    startGame(mode) {
        if (!this.canvas) this.init();
        this.mode = mode;
        this.active = true;
        this.score = 0;
        // The game now runs *inside* the phone, swap the phone screen to its game view.
        setPhoneView('game');
        document.getElementById('phone-game-over').style.display = 'none';
        document.getElementById('phone-game-title').innerText = this.titles[mode] || 'Game';
        document.getElementById('minigame-score').innerText = mode === 'tictactoe' ? "Wins: 0" : "Score: 0";

        const instr = document.getElementById('minigame-instructions');
        
        if (mode === 'coconut') {
            instr.innerText = "A / D or Arrows to Move";
            this.coconut = { playerX: 175, items: [], speed: 5, spawnTimer: 0 };
        } else if (mode === 'memory') {
            instr.innerText = "Memorize the pattern!";
            this.memory = { grid: [], sequence: [], playerSeq: [], showing: false, timer: 0 };
            this.nextMemoryRound();
        } else if (mode === 'flappy') {
            instr.innerText = "Click to Flap";
            this.flappy = { birdY: 200, velocity: 0, pipes: [], frame: 0, gap: 120, gravity: 0.25, jump: -5 };
        } else if (mode === 'timing') {
            instr.innerText = "Press Q, W, E when dots hit the line!";
            this.timing = { lanes: [[], [], []], speed: 4, spawnTimer: 0, feedback: "", feedbackTimer: 0, keys: ['q', 'w', 'e'] };
        } else if (mode === 'subway') {
            instr.innerText = "A / D to Switch Lanes. Avoid Trains!";
            this.subway = { lane: 1, obstacles: [], speed: 8, spawnTimer: 0, playerY: 400, invuln: 0 };
        } else if (mode === 'tictactoe') {
            instr.innerText = "Click to place X. Beat the AI!";
            this.tictactoe = { board: Array(9).fill(null), turn: 'X', winner: null, winTimer: 0 };
        }

        if(this.loopId) cancelAnimationFrame(this.loopId);
        this.loop();
    },

    // Leave the game and go back to the Games folder (phone stays open).
    stopGame() {
        this.active = false;
        cancelAnimationFrame(this.loopId);
        const gv = document.getElementById('phone-game-view');
        if (gv) gv.style.display = 'none';
        const go = document.getElementById('phone-game-over');
        if (go) go.style.display = 'none';
        if (typeof showPhoneGames === 'function') showPhoneGames();
    },

    // A run ended: stop the loop and show the in-phone Game Over card (records a high score).
    gameOver() {
        this.active = false;
        cancelAnimationFrame(this.loopId);
        if (!player.minigameScores) player.minigameScores = {};
        const prevBest = player.minigameScores[this.mode] || 0;
        const isNewBest = this.score > prevBest;
        if (isNewBest) { player.minigameScores[this.mode] = this.score; saveGame(); }
        document.getElementById('pgo-score').innerText = this.score;
        document.getElementById('pgo-best').innerText = player.minigameScores[this.mode] || 0;
        document.getElementById('pgo-new').style.display = isNewBest ? 'block' : 'none';
        document.getElementById('phone-game-over').style.display = 'flex';
    },

    retry() { this.startGame(this.mode); },

    loop() {
        if(!this.active) return;
        this.ctx.clearRect(0,0,this.width, this.height);
        
        if(this.mode === 'coconut') this.updateCoconut();
        else if(this.mode === 'memory') this.updateMemory();
        else if(this.mode === 'flappy') this.updateFlappy();
        else if(this.mode === 'timing') this.updateTiming();
        else if(this.mode === 'subway') this.updateSubway();
        else if(this.mode === 'tictactoe') this.updateTicTacToe();

        this.loopId = requestAnimationFrame(() => this.loop());
    },

    handleClick(e) {
        if(!this.active) return;
        const rect = this.canvas.getBoundingClientRect();
        // The canvas is CSS-scaled to fit inside the phone, so convert screen px -> canvas px.
        const scaleX = this.canvas.width / (rect.width || this.canvas.width);
        const scaleY = this.canvas.height / (rect.height || this.canvas.height);
        const x = (e.clientX - rect.left) * scaleX;
        const y = (e.clientY - rect.top) * scaleY;

        if(this.mode === 'flappy') {
            this.flappy.velocity = -6; // Jump
        }
        else if(this.mode === 'memory' && !this.memory.showing) {
            const col = Math.floor(x / 133);
            const row = Math.floor(y / 133);
            if(col >=0 && col < 3 && row >= 0 && row < 3) {
                const idx = row * 3 + col;
                this.memoryFlash(idx);
                this.memory.playerSeq.push(idx);
                
                const step = this.memory.playerSeq.length - 1;
                if(this.memory.playerSeq[step] !== this.memory.sequence[step]) {
                    alert("Wrong Pattern! Score: " + this.score);
                    this.stopGame();
                } else {
                    if(this.memory.playerSeq.length === this.memory.sequence.length) {
                        this.score++;
                        document.getElementById('minigame-score').innerText = "Score: " + this.score;
                        setTimeout(() => this.nextMemoryRound(), 1000);
                    }
                }
            }
        }
        else if (this.mode === 'tictactoe') {
            if (this.tictactoe.winner || this.tictactoe.turn === 'O') return; // Wait for reset or AI
            const col = Math.floor(x / 133);
            const row = Math.floor(y / 166);
            const idx = row * 3 + col;
            
            if (this.tictactoe.board[idx] === null) {
                this.tictactoe.board[idx] = 'X';
                if (!this.checkTTTWin()) {
                    this.tictactoe.turn = 'O';
                    setTimeout(() => this.aiTicTacToe(), 500);
                }
            }
        }
    },

    // --- COCONUT LOGIC ---
    updateCoconut() {
        if(this.keys.left) this.coconut.playerX -= this.coconut.speed;
        if(this.keys.right) this.coconut.playerX += this.coconut.speed;
        this.coconut.playerX = Math.max(0, Math.min(350, this.coconut.playerX));

        this.ctx.fillStyle = '#8d6e63';
        this.ctx.fillRect(this.coconut.playerX, 450, 50, 10); 
        this.ctx.fillText("🐵", this.coconut.playerX + 10, 480);

        this.coconut.spawnTimer++;
        if(this.coconut.spawnTimer > Math.max(20, 60 - this.score)) {
            this.coconut.items.push({ x: Math.random() * 380, y: -20 });
            this.coconut.spawnTimer = 0;
        }

        for(let i = this.coconut.items.length - 1; i >= 0; i--) {
            let item = this.coconut.items[i];
            item.y += (3 + (this.score * 0.1));
            this.ctx.fillText("🥥", item.x, item.y);

            if(item.y > 440 && item.y < 460 && item.x > this.coconut.playerX - 20 && item.x < this.coconut.playerX + 50) {
                this.score++;
                document.getElementById('minigame-score').innerText = "Score: " + this.score;
                this.coconut.items.splice(i, 1);
            }
            else if(item.y > 500) {
                this.gameOver();
            }
        }
    },

    // --- MEMORY LOGIC ---
    updateMemory() {
        for(let r=0; r<3; r++) {
            for(let c=0; c<3; c++) {
                const idx = r*3 + c;
                if(this.memory.flashIdx === idx) this.ctx.fillStyle = '#3498db';
                else this.ctx.fillStyle = '#444';
                this.ctx.fillRect(c*133 + 5, r*133 + 5, 123, 123);
                this.ctx.strokeStyle = '#fff';
                this.ctx.strokeRect(c*133 + 5, r*133 + 5, 123, 123);
            }
        }
    },
    nextMemoryRound() {
        this.memory.playerSeq = [];
        this.memory.sequence.push(Math.floor(Math.random() * 9));
        this.playSequence();
    },
    playSequence() {
        this.memory.showing = true;
        let i = 0;
        const interval = setInterval(() => {
            if(i >= this.memory.sequence.length) {
                clearInterval(interval);
                this.memory.showing = false;
                return;
            }
            this.memoryFlash(this.memory.sequence[i]);
            i++;
        }, 800);
    },
    memoryFlash(idx) {
        this.memory.flashIdx = idx;
        setTimeout(() => this.memory.flashIdx = -1, 400);
    },

    // --- FLAPPY BIRD LOGIC ---
    updateFlappy() {
        const f = this.flappy;
        f.frame++;
        f.velocity += f.gravity;
        f.birdY += f.velocity;

        if(f.frame % 100 === 0) {
            const gapY = Math.random() * 250 + 100; 
            f.pipes.push({ x: 400, gapY: gapY, passed: false });
        }

        f.pipes.forEach(p => {
            p.x -= 3;
            this.ctx.fillStyle = '#2ecc71';
            this.ctx.fillRect(p.x, 0, 50, p.gapY - 60); 
            this.ctx.fillRect(p.x, p.gapY + 60, 50, 500);
            
            if (p.x < 50 && p.x > 0) {
                if (f.birdY < p.gapY - 60 || f.birdY > p.gapY + 60) {
                    this.gameOver();
                }
            }
            if(p.x < 0 && !p.passed) { this.score++; p.passed = true; document.getElementById('minigame-score').innerText = "Score: " + this.score; }
        });

        if(f.birdY > 500 || f.birdY < 0) { this.gameOver(); }
        this.ctx.font = "30px Arial";
        this.ctx.fillText("🐦", 20, f.birdY);
    },

    // --- TIMING MASTER LOGIC ---
    updateTiming() {
        const t = this.timing;
        const targetY = 450;
        const laneX = [66, 200, 333];
        const labels = ['Q', 'W', 'E'];

        // Draw Lanes
        this.ctx.lineWidth = 2;
        this.ctx.strokeStyle = '#555';
        for(let i=0; i<3; i++) {
            this.ctx.beginPath(); this.ctx.moveTo(laneX[i], 0); this.ctx.lineTo(laneX[i], 500); this.ctx.stroke();
            this.ctx.fillStyle = '#aaa'; this.ctx.font = '20px monospace'; this.ctx.fillText(labels[i], laneX[i]-5, 480);
        }
        
        // Target Line
        this.ctx.strokeStyle = '#fff';
        this.ctx.beginPath(); this.ctx.moveTo(0, targetY); this.ctx.lineTo(400, targetY); this.ctx.stroke();

        // Spawn
        t.spawnTimer++;
        if(t.spawnTimer > Math.max(20, 50 - this.score)) {
            const l = Math.floor(Math.random()*3);
            t.lanes[l].push({ y: -20 });
            t.spawnTimer = 0;
        }

        // Update Dots
        this.ctx.fillStyle = '#3498db';
        for(let l=0; l<3; l++) {
            for(let i = t.lanes[l].length-1; i>=0; i--) {
                let dot = t.lanes[l][i];
                dot.y += t.speed;
                this.ctx.beginPath(); this.ctx.arc(laneX[l], dot.y, 15, 0, Math.PI*2); this.ctx.fill();

                if (dot.y > 500) {
                    t.lanes[l].splice(i, 1);
                    t.feedback = "MISS!"; t.feedbackTimer = 30;
                    this.score = Math.max(0, this.score - 1);
                    document.getElementById('minigame-score').innerText = "Score: " + this.score;
                }
            }
        }

        // Feedback
        if(t.feedbackTimer > 0) {
            t.feedbackTimer--;
            this.ctx.fillStyle = t.feedback === "PERFECT!" ? '#2ecc71' : '#e74c3c';
            this.ctx.font = '30px bold sans-serif';
            this.ctx.fillText(t.feedback, 130, 250);
        }
    },

    checkTimingHit(lane) {
        const t = this.timing;
        const targetY = 450;
        let hit = false;
        
        for(let i=0; i<t.lanes[lane].length; i++) {
            const dot = t.lanes[lane][i];
            const diff = Math.abs(dot.y - targetY);
            if(diff < 30) {
                t.lanes[lane].splice(i, 1);
                this.score++;
                document.getElementById('minigame-score').innerText = "Score: " + this.score;
                t.feedback = "PERFECT!"; t.feedbackTimer = 20;
                hit = true;
                break;
            }
        }
        if(!hit) {
            t.feedback = "MISS!"; t.feedbackTimer = 20;
            this.score = Math.max(0, this.score - 1);
            document.getElementById('minigame-score').innerText = "Score: " + this.score;
        }
    },

    // --- SUBWAY SLIDERS LOGIC ---
    updateSubway() {
        const s = this.subway;
        const laneW = 133;
        
        // Draw Track
        this.ctx.fillStyle = '#222';
        this.ctx.fillRect(0, 0, 400, 500);
        this.ctx.strokeStyle = '#444';
        this.ctx.beginPath(); this.ctx.moveTo(laneW, 0); this.ctx.lineTo(laneW, 500); this.ctx.stroke();
        this.ctx.beginPath(); this.ctx.moveTo(laneW*2, 0); this.ctx.lineTo(laneW*2, 500); this.ctx.stroke();

        // Spawn Obstacles
        s.spawnTimer++;
        if(s.spawnTimer > Math.max(30, 60 - (this.score / 5))) {
            const l = Math.floor(Math.random()*3);
            s.obstacles.push({ lane: l, y: -50, type: 'train' });
            s.spawnTimer = 0;
        }

        // Draw Player
        const px = s.lane * laneW + (laneW/2) - 15;
        this.ctx.fillStyle = s.invuln > 0 ? '#fff' : '#f1c40f';
        this.ctx.fillRect(px, s.playerY, 30, 50);
        if(s.invuln > 0) s.invuln--;

        // Update Obstacles
        this.ctx.fillStyle = '#e74c3c';
        for(let i=s.obstacles.length-1; i>=0; i--) {
            let obs = s.obstacles[i];
            obs.y += s.speed;
            
            const ox = obs.lane * laneW + 20;
            this.ctx.fillRect(ox, obs.y, 90, 60);

            // Collision
            if(obs.lane === s.lane && obs.y > s.playerY - 50 && obs.y < s.playerY + 50) {
                this.gameOver();
            }

            // Score
            if(obs.y > 500) {
                s.obstacles.splice(i, 1);
                this.score++;
                document.getElementById('minigame-score').innerText = "Score: " + this.score;
            }
        }
    },

    // --- TIC TAC TOE LOGIC ---
    updateTicTacToe() {
        const board = this.tictactoe.board;
        const cellW = 133;
        const cellH = 166;

        this.ctx.lineWidth = 4;
        this.ctx.strokeStyle = '#fff';
        
        // Grid
        this.ctx.beginPath(); this.ctx.moveTo(cellW, 0); this.ctx.lineTo(cellW, 500); this.ctx.stroke();
        this.ctx.beginPath(); this.ctx.moveTo(cellW*2, 0); this.ctx.lineTo(cellW*2, 500); this.ctx.stroke();
        this.ctx.beginPath(); this.ctx.moveTo(0, cellH); this.ctx.lineTo(400, cellH); this.ctx.stroke();
        this.ctx.beginPath(); this.ctx.moveTo(0, cellH*2); this.ctx.lineTo(400, cellH*2); this.ctx.stroke();

        this.ctx.font = "80px Arial";
        this.ctx.textAlign = "center";
        this.ctx.textBaseline = "middle";

        for(let i=0; i<9; i++) {
            if(board[i]) {
                const c = i % 3;
                const r = Math.floor(i / 3);
                this.ctx.fillStyle = board[i] === 'X' ? '#3498db' : '#e74c3c';
                this.ctx.fillText(board[i], c*cellW + cellW/2, r*cellH + cellH/2);
            }
        }

        if(this.tictactoe.winner) {
            this.tictactoe.winTimer++;
            this.ctx.fillStyle = "rgba(0,0,0,0.7)";
            this.ctx.fillRect(0, 150, 400, 200);
            this.ctx.fillStyle = "#fff";
            this.ctx.font = "40px Arial";
            this.ctx.fillText(this.tictactoe.winner + " WINS!", 200, 250);
            
            if(this.tictactoe.winTimer > 100) {
                this.tictactoe.board = Array(9).fill(null);
                this.tictactoe.winner = null;
                this.tictactoe.winTimer = 0;
                this.tictactoe.turn = 'X';
            }
        }
    },

    aiTicTacToe() {
        if(this.tictactoe.winner) return;
        
        // Simple AI: Find empty spot
        const empty = this.tictactoe.board.map((v, i) => v === null ? i : null).filter(v => v !== null);
        if(empty.length > 0) {
            const choice = empty[Math.floor(Math.random() * empty.length)];
            this.tictactoe.board[choice] = 'O';
            this.tictactoe.turn = 'X';
            this.checkTTTWin();
        }
    },

    checkTTTWin() {
        const b = this.tictactoe.board;
        const wins = [[0,1,2],[3,4,5],[6,7,8], [0,3,6],[1,4,7],[2,5,8], [0,4,8],[2,4,6]];
        
        for(let w of wins) {
            if(b[w[0]] && b[w[0]] === b[w[1]] && b[w[0]] === b[w[2]]) {
                this.tictactoe.winner = b[w[0]];
                if(b[w[0]] === 'X') { 
                    this.score++; 
                    document.getElementById('minigame-score').innerText = "Wins: " + this.score; 
                }
                return true;
            }
        }
        if(!b.includes(null)) {
            this.tictactoe.winner = "NO ONE"; // Draw
            return true;
        }
        return false;
    }
};

/* ================= INVENTORY & CRAFTING ================= */

let activeInventoryTab = 'normal';
let selectedItemId = null;

/* ================= CURRENCIES =================
   Everything you can hold that isn't an item. The Inventory's CURRENCY tab lists whatever you
   currently have any of, straight from here; `get` reads the live amount. Event currencies live
   in player.currencies (Candy Canes is the first), so a future event only needs one more row. */
const SHARD_RARITIES = ['Rare', 'Epic', 'Legendary', 'Mythic', 'Celestial'];
const CURRENCIES = [
    { id: 'gems', name: "Gems", icon: '💎', color: '#3498db', get: () => player.gems || 0,
      desc: "The main currency. Spent on summons, and in Urahara's Shop.",
      source: "Clearing stages, Quests, Achievements, the Daily Login, Collection rewards and codes." },
    { id: 'reroll', name: "Trait Reroll Shards", icon: '✨', color: '#f39c12', get: () => player.rerollShards || 0,
      desc: "Rerolls a unit's Trait, one shard per roll.",
      source: "Challenges, every 25 waves of Infinite, Capsules, Quests and codes." },
    ...SHARD_RARITIES.map(r => ({
      id: 'shard_' + r, name: `${r} Spirit Shards`, icon: '🔮', color: RARITY_COLORS[r], get: () => (player.shards && player.shards[r]) || 0,
      desc: `Spirit Shards are spent to evolve units. Each evolution lists how many of each rarity it needs.`,
      source: "Story and Raid stages, Challenges, Infinite mode, Capsules and codes." })),
    { id: 'candy', name: "Candy Canes", icon: '🍬', color: '#e74c3c', get: () => (player.currencies && player.currencies.candy) || 0,
      desc: "The Christmas Event's own currency, spent in the Christmas Shop.",
      source: "Surviving waves in the Christmas Mansion, Christmas Capsules, clearing a Portal you still own, and Day 5 of the Daily Login." }
];

// Every evolution an item is spent on, as "Unit → Target (xN)" lines, read from UNITS_DB.
function evolutionUsesOf(itemId) {
    const uses = [];
    UNITS_DB.forEach(db => {
        if (db.evolutionCost && db.evolutionCost[itemId] && db.evolvesTo && !Array.isArray(db.evolvesTo)) {
            uses.push({ from: db, to: db.evolvesTo, amount: db.evolutionCost[itemId] });
        }
        if (Array.isArray(db.evolvesTo) && Array.isArray(db.evolutionCosts)) {
            db.evolvesTo.forEach((to, i) => {
                const c = db.evolutionCosts[i];
                if (c && c[itemId]) uses.push({ from: db, to, amount: c[itemId] });
            });
        }
    });
    return uses;
}

function switchInventoryTab(tab) {
    activeInventoryTab = tab;
    selectedItemId = null;
    document.querySelectorAll('#inventory-tabs .inv-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelector(`#inventory-tabs .inv-tab-btn[onclick="switchInventoryTab('${tab}')"]`).classList.add('active');
    renderInventoryScreen();
}

/* Where each kind of item comes from, for empty tabs. */
const INVENTORY_SOURCES = {
    'normal': "Materials such as the Dragon Balls drop from story and raid stages.",
    'consumable': "Luck potions are sold in Urahara's shop, and the Super Lucky Potion can also be crafted.",
    'experience booster': "XP items come from stages and events. Feed them to a unit to level it up.",
    'totem': "Totems are made in Crafting.",
    'skin': "Skins are sold in Urahara's shop and some can be crafted.",
    'portal': "Portals came from the Summer Sun event. Any you still own keep working.",
    'capsule': "Christmas Capsules drop in the Christmas Mansion and are sold in the shop.",
};
// Tab labels with how many different items you hold of each kind; empty tabs are dimmed.
function refreshInventoryTabCounts() {
    document.querySelectorAll('#inventory-tabs .inv-tab-btn').forEach(btn => {
        const m = (btn.getAttribute('onclick') || '').match(/switchInventoryTab\('([^']+)'\)/);
        if (!m) return;
        const t = m[1];
        const n = t === 'currency'
            ? CURRENCIES.filter(c => c.get() > 0).length
            : ITEMS_DB.filter(i => i.type.toLowerCase() === t && (player.items[i.id] || 0) > 0).length;
        if (!btn.dataset.label) btn.dataset.label = btn.textContent.trim();
        btn.innerHTML = `${btn.dataset.label}<i>${n}</i>`;
        btn.classList.toggle('empty', n === 0);
    });
}

function renderInventoryScreen() {
    const listContainer = document.getElementById('inventory-list-items');
    const detailsPanel = document.getElementById('inventory-details-panel');
    listContainer.innerHTML = '';
    refreshInventoryTabCounts();

    if (activeInventoryTab === 'currency') return renderCurrencyTab(listContainer, detailsPanel);

    const itemsToList = ITEMS_DB.filter(item => item.type.toLowerCase() === activeInventoryTab && (player.items[item.id] || 0) > 0);

    if (itemsToList.length === 0) {
        const emptyMsg = activeInventoryTab === 'evolution'
            ? "Evolution items come from events and event shops, and each one lists the evolution it's for."
            : (INVENTORY_SOURCES[activeInventoryTab] || "Items of this kind show up here once you have some.");
        listContainer.innerHTML = `<div class="inv-empty"><b>Nothing here yet</b>${emptyMsg}</div>`;
        detailsPanel.innerHTML = `<div class="inv-empty big"><b>No item selected</b>Pick a tab with items in it to see details.</div>`;
        return;
    }
    
    if (!selectedItemId || !itemsToList.some(i => i.id === selectedItemId)) {
        selectedItemId = itemsToList[0].id;
    }

    itemsToList.forEach(item => {
        const itemEl = document.createElement('div');
        itemEl.className = 'inventory-item';
        if (item.id === selectedItemId) itemEl.classList.add('selected');

        const iconHtml = item.img
            ? `<img src="${item.img}" class="item-icon">`
            : `<div class="item-icon" style="display:flex;align-items:center;justify-content:center;font-size:28px;">${item.icon || '📦'}</div>`;

        itemEl.innerHTML = `
            ${iconHtml}
            <div class="item-name">${item.name}</div>
            <div class="item-count">×${formatNum(player.items[item.id])}</div>
        `;
        itemEl.title = item.name;
        itemEl.onclick = () => {
            selectedItemId = item.id;
            renderInventoryScreen();
        };
        listContainer.appendChild(itemEl);
    });

    renderInventoryDetails();
}

// CURRENCY tab: same list + details layout as items, fed from CURRENCIES instead of ITEMS_DB.
function renderCurrencyTab(listContainer, detailsPanel) {
    const owned = CURRENCIES.filter(c => c.get() > 0);
    if (!owned.length) {
        listContainer.innerHTML = `<div style="color:#666; text-align:center; padding:20px;">You don't hold any currency right now.</div>`;
        detailsPanel.innerHTML = `<div class="placeholder-text" style="color: #666; font-size: 18px;">Select a currency to view details</div>`;
        return;
    }
    const key = id => 'cur:' + id;
    if (!selectedItemId || !owned.some(c => key(c.id) === selectedItemId)) selectedItemId = key(owned[0].id);

    owned.forEach(c => {
        const el = document.createElement('div');
        el.className = 'inventory-item';
        if (key(c.id) === selectedItemId) el.classList.add('selected');
        el.innerHTML = `
            <div class="item-icon" style="display:flex;align-items:center;justify-content:center;font-size:28px;">${c.icon}</div>
            <div class="item-name" style="color:${c.color};">${c.name}</div>
            <div class="item-count">${formatNum(c.get())}</div>`;
        el.onclick = () => { selectedItemId = key(c.id); renderInventoryScreen(); };
        listContainer.appendChild(el);
    });

    const c = owned.find(x => key(x.id) === selectedItemId);
    const amount = c.get();
    detailsPanel.innerHTML = `
        <h2 class="section-title" style="color:${c.color};">${c.name}</h2>
        <div class="item-image-large" style="display:flex;align-items:center;justify-content:center;font-size:72px;">${c.icon}</div>
        <div style="font-size:30px; font-weight:900; margin:4px 0 2px;">${formatNum(amount)}</div>
        ${amount >= 1000 ? `<div style="font-size:12px; color:var(--text-muted); margin-bottom:10px;">${Math.floor(amount).toLocaleString('en-US')} exactly</div>` : ''}
        <div class="item-description">${c.desc}</div>
        <div class="item-description" style="font-size:12px; color:var(--text-muted);"><b>Where to get it:</b> ${c.source}</div>`;
}

function renderInventoryDetails() {
    const detailsPanel = document.getElementById('inventory-details-panel');
    const item = ITEMS_DB.find(i => i.id === selectedItemId);

    if (!item) {
        detailsPanel.innerHTML = `<h3 style="color:#666;">Select an item to view details</h3>`;
        return;
    }
    
    let optionsHtml = '';
    let extraInfoHtml = '';
    if (item.type === 'Consumable') {
        optionsHtml = `<button class="nav-btn" style="width:100%; background:var(--primary);" onclick="useItem('${item.id}')">USE</button>`;
    } else if (item.type === 'Experience Booster') {
        optionsHtml = `<button class="nav-btn" style="width:100%; background:var(--primary);" onclick="openXpBoosterModal('${item.id}')">USE</button>`;
    } else if (item.type === 'Totem') {
        const isEnabled = player.enabledTotems.includes(item.id);
        optionsHtml = `<button class="nav-btn" style="width:100%; background:${isEnabled ? '#e74c3c' : '#2ecc71'};" onclick="toggleTotem('${item.id}')">${isEnabled ? 'DISABLE' : 'ENABLE'}</button>`;
    } else if (item.type === 'Portal') {
        optionsHtml = `
            <button class="nav-btn" style="width:100%; background:#8e44ad;" onclick="usePortal('${item.id}')">ENTER PORTAL</button>
            <button class="nav-btn" style="width:100%; margin-top:8px; background:var(--bg-elevated); border:1px solid var(--border-strong);" onclick="showOddsModal('portal','${item.id}')">📊 View Odds & Modifiers</button>`;
    } else if (item.type === 'Evolution') {
        // What it's for, worked out from the evolution costs so it can never drift from them.
        const uses = evolutionUsesOf(item.id);
        extraInfoHtml = `<div class="item-description" style="text-align:left;">
            <b>Used to evolve:</b>
            ${uses.length
                ? uses.map(u => `<div style="margin-top:4px;">${sName(u.from)} → ${sText(UNITS_DB.find(d => d.name === u.to) || u.from, u.to)} <span style="color:var(--text-muted);">(x${u.amount})</span></div>`).join('')
                : `<div style="margin-top:4px; color:var(--text-muted);">Nothing yet.</div>`}
        </div>`;
    } else if (item.type === 'Capsule') {
        optionsHtml = `
            <button class="nav-btn" style="width:100%; background:#f39c12;" onclick="openCapsuleModal('${item.id}')">OPEN CAPSULE</button>
            <button class="nav-btn" style="width:100%; margin-top:8px; background:var(--bg-elevated); border:1px solid var(--border-strong);" onclick="showOddsModal('capsule','${item.id}')">📊 View Odds</button>`;
    }

    // Which event an item belongs to: the Christmas Capsule is Christmas's, every other Portal
    // and Capsule is from Summer Sun.
    const eventBadge = item.id === 'halloween_capsule'
        ? `<div style="display:inline-block; background:linear-gradient(90deg,#c0392b,#27ae60); color:#fff; font-weight:800; padding:4px 14px; border-radius:20px; margin-bottom:10px; font-size:12px;">🎄 Christmas Event Item</div>`
        : (item.type === 'Portal' || item.type === 'Capsule')
        ? `<div style="display:inline-block; background:linear-gradient(90deg,#f97316,#fbbf24); color:#3d1800; font-weight:800; padding:4px 14px; border-radius:20px; margin-bottom:10px; font-size:12px;">🏖️ Summer Sun Event Item</div>`
        : '';

    const iconDisplay = item.img
        ? `<img src="${item.img}" class="item-image-large">`
        : `<div class="item-image-large" style="display:flex;align-items:center;justify-content:center;font-size:72px;">${item.icon || '📦'}</div>`;

    detailsPanel.innerHTML = `
        <div class="inv-detail-art">${iconDisplay}</div>
        <h2 class="section-title inv-detail-name">${item.name}</h2>
        <div class="inv-detail-type">${item.type}</div>
        ${eventBadge}
        <div class="item-description">${item.desc}</div>
        <div class="inv-kv"><span>Owned</span><b>${formatNum(player.items[item.id] || 0)}</b></div>
        ${extraInfoHtml}
        ${optionsHtml}
    `;
}

// Returns a modifier's full data ({id,name,desc,icon}) from any pool, by id.
function getModifierById(id) {
    for (const pool in PORTAL_MODIFIERS) {
        const m = PORTAL_MODIFIERS[pool].find(x => x.id === id);
        if (m) return m;
    }
    return null;
}
// Picks `count` unique modifier ids drawn from the given difficulty pools.
function rollModifiersFromPools(pools, count) {
    const bag = [];
    pools.forEach(pool => (PORTAL_MODIFIERS[pool] || []).forEach(m => bag.push(m.id)));
    const shuffled = bag.slice().sort(() => Math.random() - 0.5);
    const picked = [];
    for (const id of shuffled) { if (!picked.includes(id)) picked.push(id); if (picked.length >= count) break; }
    return picked;
}

// Maps a portal item id to its tier number (1-5, or 6 for Secret).
function portalTierFromId(id) {
    if (id === 'portal_secret') return 6;
    const m = id.match(/portal_t(\d)/);
    return m ? parseInt(m[1]) : 1;
}

function renderPortalInfo(id) {
    const tier = portalTierFromId(id);
    const t = PORTAL_TIERS[tier];
    if (!t) return '';
    const poolMods = t.pools.map(pool => (PORTAL_MODIFIERS[pool] || []).map(m => `${m.icon} ${m.name}`).join(', '));
    return `
        <div style="text-align:left; background:var(--bg-inset); border:1px solid ${t.color}; border-radius:10px; padding:12px; margin:10px 0;">
            <div style="font-weight:800; color:${t.color}; margin-bottom:6px;">${t.icon} ${t.name} Portal</div>
            <div style="font-size:12px; color:#bbb; line-height:1.6;">
                • Applies <b>${t.modCount}</b> random modifier${t.modCount > 1 ? 's' : ''} &nbsp;•&nbsp; Enemy HP ×${t.healthScaling}<br>
                • Possible modifiers: ${poolMods.join(' | ')}
            </div>
            <div style="font-size:12px; color:#888; margin-top:8px; border-top:1px solid var(--border); padding-top:8px;">
                <b>On completion:</b> 🍬 ${(PORTAL_CANDY_REWARD[tier] || 0).toLocaleString()} Candy Canes${tier === 6 ? ', plus a 20% chance at a Secret pet' : ''}.<br>
                <span style="color:#666;">Portals no longer drop Capsules or new Portals now that Summer Sun has ended.</span>
            </div>
        </div>`;
}

function renderCapsuleInfo() {
    // Mirrors the odds rolled in openCapsule(), keep in sync if those change.
    const odds = [
        { label: '🫧 Gappy, SECRET Event Unit', pct: 1,  color: '#48dbfb' },
        { label: '🐾 Pet (non-Secret)', pct: 5,  color: '#16a085' },
        { label: '⚙️ Equipment',        pct: 3,  color: '#f1c40f' },
        { label: 'Legendary Shards',    pct: 7,  color: '#f39c12' },
        { label: 'Epic Shards',         pct: 15, color: '#a855f7' },
        { label: 'Rare Shards',         pct: 25, color: '#3498db' },
        { label: '💎 Gems',             pct: 20, color: '#5dade2' },
        { label: '✨ Reroll Shards',     pct: 25, color: '#f5a623' },
    ];
    return `
        <div style="text-align:left; background:var(--bg-inset); border:1px solid #f39c12; border-radius:10px; padding:12px; margin:10px 0;">
            <div style="font-weight:800; color:#f39c12; margin-bottom:6px;">💊 Reward Chances</div>
            ${odds.map(o => `<div style="display:flex; justify-content:space-between; font-size:12px; padding:2px 0; color:${o.color};"><span>${o.label}</span><span>${o.pct}%</span></div>`).join('')}
        </div>`;
}

/* Christmas Capsule unit odds (balance pass, Dec 9). While the pet pool is empty, the pet share
   goes to the unit roll instead of Candy Canes. The unit itself is picked by rarity first
   (HALLOWEEN_CAPSULE.unitRarityWeights), then evenly inside that rarity. */
// Is there still a Christmas pet in the pool you don't own? Once you have them all, the pet
// share goes back to the unit roll, the same as before any pet existed (Dec 13, Zero).
function halloweenCapsulePetOpen() {
    const H = HALLOWEEN_CAPSULE;
    return H.pet.pool.some(p => !(player.petInventory || []).includes(p));
}
function halloweenCapsuleUnitChance() {
    const H = HALLOWEEN_CAPSULE;
    if (!H.unit.pool.length) return 0;
    return H.unit.chance + (halloweenCapsulePetOpen() ? 0 : H.pet.chance);
}
function halloweenCapsuleRarityGroups() {
    const H = HALLOWEEN_CAPSULE, w = H.unitRarityWeights || {};
    const groups = {};
    H.unit.pool.forEach(id => {
        const db = UNITS_DB.find(u => u.id === id);
        const r = db ? db.rarity : '?';
        (groups[r] = groups[r] || []).push(id);
    });
    // A rarity with no weight listed counts as 1, so a new pool entry is never unreachable.
    const total = Object.keys(groups).reduce((t, r) => t + (w[r] != null ? w[r] : 1), 0);
    return Object.keys(groups).map(r => ({ rarity: r, ids: groups[r], share: (w[r] != null ? w[r] : 1) / total }));
}
function pickHalloweenCapsuleUnit() {
    const groups = halloweenCapsuleRarityGroups();
    let roll = Math.random();
    let g = groups[groups.length - 1];
    for (const x of groups) { if (roll < x.share) { g = x; break; } roll -= x.share; }
    return g.ids[Math.floor(Math.random() * g.ids.length)];
}
// Chance that one capsule gives this exact unit.
function halloweenCapsuleUnitOdds(id) {
    const g = halloweenCapsuleRarityGroups().find(x => x.ids.includes(id));
    return g ? halloweenCapsuleUnitChance() * g.share / g.ids.length : 0;
}

// Mirrors HALLOWEEN_CAPSULE / openHalloweenCapsules(). An empty pet or unit pool pays Candy Canes instead,
// so its share is shown folded into the Candy Canes line until there's something in it.
function renderHalloweenCapsuleInfo() {
    const H = HALLOWEEN_CAPSULE;
    const petPct = halloweenCapsulePetOpen() ? H.pet.chance : 0, unitPct = halloweenCapsuleUnitChance();
    const odds = [
        { label: `🍬 ${H.candy.min}-${H.candy.max} Candy Canes (bigger amounts are rarer)`, pct: 1 - petPct - unitPct, color: '#e74c3c' },
        { label: '🐾 Random Christmas Pet', pct: petPct, color: '#16a085' },
        { label: '⭐ Random Christmas Unit', pct: unitPct, color: '#a855f7' },
        ...halloweenCapsuleRarityGroups().map(g => ({ label: `&nbsp;&nbsp;&nbsp;↳ ${g.rarity} (${g.ids.length} units)`, pct: unitPct * g.share, color: RARITY_COLORS[g.rarity] || '#a855f7', fine: true })),
    ];
    return `
        <div style="text-align:left; background:var(--bg-inset); border:1px solid #e74c3c; border-radius:10px; padding:12px; margin:10px 0;">
            <div style="font-weight:800; color:#e74c3c; margin-bottom:6px;">🎄 Reward Chances</div>
            ${odds.map(o => `<div style="display:flex; justify-content:space-between; font-size:12px; padding:2px 0; color:${o.color}; ${o.pct ? '' : 'opacity:.45;'}"><span>${o.label}</span><span>${o.pct ? (o.fine ? (o.pct * 100).toFixed(1) : Math.round(o.pct * 100)) + '%' : 'coming soon'}</span></div>`).join('')}
            <div style="font-size:11px; color:var(--text-muted); margin-top:6px;">Once you own every Christmas pet, their share goes to the unit roll.</div>
        </div>`;
}

// Opens a modal showing portal modifiers/upgrade odds or capsule reward chances.
function showOddsModal(type, itemId) {
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) { closeBtn.innerText = "CLOSE"; closeBtn.style.display = ''; }
    if (type === 'portal') {
        modalTitle.innerText = "PORTAL DETAILS";
        modalBody.innerHTML = renderPortalInfo(itemId);
    } else {
        modalTitle.innerText = "CAPSULE ODDS";
        modalBody.innerHTML = itemId === 'halloween_capsule' ? renderHalloweenCapsuleInfo() : renderCapsuleInfo();
    }
    document.getElementById('modal-overlay').style.display = 'flex';
}

// Modal that lets the player pick how many capsules to open at once (slider or number, max 100).
function openCapsuleModal(itemId = 'capsule') {
    const owned = player.items[itemId] || 0;
    const icon = (ITEMS_DB.find(i => i.id === itemId) || {}).icon || '💊';
    if (owned <= 0) return showNotification("No capsules to open!", 'error');
    const max = Math.min(100, owned);
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) { closeBtn.innerText = "CANCEL"; closeBtn.style.display = ''; }
    modalTitle.innerText = "OPEN CAPSULES";
    modalBody.innerHTML = `
        <div style="text-align:center;">
            <div style="font-size:48px; margin-bottom:8px;">${icon}</div>
            <div style="color:#aaa; font-size:13px; margin-bottom:14px;">You own ${owned} capsule${owned !== 1 ? 's' : ''}. Open up to ${max} at once.</div>
            <div style="display:flex; align-items:center; gap:10px; margin-bottom:16px;">
                <input type="range" id="capsule-qty-slider" min="1" max="${max}" value="1" style="flex:1;" oninput="document.getElementById('capsule-qty-input').value=this.value;">
                <input type="number" id="capsule-qty-input" min="1" max="${max}" value="1" style="width:70px; text-align:center; font-weight:800; padding:6px; border-radius:6px;" oninput="let v=Math.max(1,Math.min(${max},parseInt(this.value)||1)); this.value=v; document.getElementById('capsule-qty-slider').value=v;">
            </div>
            <button class="nav-btn" style="width:100%; background:#2ecc71;" onclick="openCapsule(Math.max(1,Math.min(${max},parseInt(document.getElementById('capsule-qty-input').value)||1)), '${itemId}')">OPEN</button>
        </div>`;
    document.getElementById('modal-overlay').style.display = 'flex';
}

function useItem(id) {
    const item = ITEMS_DB.find(i => i.id === id);
    if (!item || item.type !== 'Consumable' || !player.items[id] || player.items[id] <= 0) return;

    player.items[id]--;
    
    const potionId = id.replace('_potion', '');
    /* LUCKY DROP POTION (Dec 13) counts stages, not time. Its entry never expires on the clock
       (endTime far in the future); winGame() spends one stage per win and removes it at zero.
       Drinking another while one is running adds 5 more stages rather than a second bonus. */
    if (item.stages) {
        const running = player.activePotions.find(p => p.id === potionId);
        if (running) running.stagesLeft = (running.stagesLeft || 0) + item.stages;
        else player.activePotions.push({ id: potionId, stagesLeft: item.stages, endTime: Number.MAX_SAFE_INTEGER });
        const left = player.activePotions.find(p => p.id === potionId).stagesLeft;
        showNotification(`${item.name} used! Active for your next ${left} completed stages.`, 'success');
        saveGame();
        renderInventoryScreen();
        return;
    }
    player.activePotions.push({
        id: potionId,
        endTime: Date.now() + (item.duration * 1000)
    });

    showNotification(`${item.name} used! Effect active for 1 hour.`, 'success');
    saveGame();
    renderInventoryScreen();
}

/* ===== Experience Booster (Soul Candy), select unit → select amount → accept ===== */
let _xpBoostState = { itemId: null, unitUid: null, amount: 1 };

function openXpBoosterModal(itemId) {
    const item = ITEMS_DB.find(i => i.id === itemId);
    if (!item || (player.items[itemId] || 0) <= 0) return showNotification("You don't have any of that.", 'error');
    _xpBoostState = { itemId, unitUid: null, amount: 1 };
    renderXpBoosterStep();
    document.getElementById('modal-overlay').style.display = 'flex';
}

function renderXpBoosterStep() {
    const item = ITEMS_DB.find(i => i.id === _xpBoostState.itemId);
    if (!item) return;
    const owned = player.items[item.id] || 0;
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    closeBtn.innerText = "CANCEL";

    // STEP 1, pick a unit
    if (!_xpBoostState.unitUid) {
        modalTitle.innerText = `Use ${item.name}, Pick a Unit`;
        const units = [...player.inventory].sort((a, b) => {
            const da = getUnitDb(a.dbId), db = getUnitDb(b.dbId);
            const r = RARITIES.indexOf(db.rarity) - RARITIES.indexOf(da.rarity);
            return r !== 0 ? r : (b.level - a.level);
        });
        const cards = units.map(u => {
            const db = getUnitDb(u.dbId);
            if (!db) return '';
            const maxed = u.level >= MAX_UNIT_LEVEL;
            return `
                <div class="xp-unit-pick ${maxed ? 'maxed' : ''}" ${maxed ? '' : `onclick="selectXpBoosterUnit('${u.uid}')"`}
                     style="display:flex; align-items:center; gap:10px; padding:8px 10px; background:var(--bg-inset); border:1px solid var(--border); border-radius:8px; cursor:${maxed ? 'not-allowed' : 'pointer'}; opacity:${maxed ? 0.45 : 1};">
                    ${unitIconHTML(db, 40)}
                    <div style="flex:1; min-width:0;">
                        <div style="font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${db.name}</div>
                        <div style="font-size:12px; color:var(--text-muted);">Lv ${u.level}${maxed ? ', MAX' : ''}</div>
                    </div>
                </div>`;
        }).join('');
        modalBody.innerHTML = `
            <div style="text-align:center; color:var(--text-muted); font-size:13px; margin-bottom:12px;">You own ${owned} ${item.name}. Choose which unit to feed.</div>
            <div style="display:flex; flex-direction:column; gap:8px; max-height:52vh; overflow-y:auto; padding-right:4px;">${cards || '<div style="color:var(--text-muted); text-align:center; padding:20px;">No units.</div>'}</div>`;
        return;
    }

    // STEP 2, pick an amount
    const unit = player.inventory.find(u => u.uid === _xpBoostState.unitUid);
    const db = unit ? getUnitDb(unit.dbId) : null;
    if (!unit || !db) { _xpBoostState.unitUid = null; return renderXpBoosterStep(); }
    const xpPer = item.xpPer || 200;
    const amt = Math.max(1, Math.min(_xpBoostState.amount, owned));
    _xpBoostState.amount = amt;

    // Simulate the level gain for a live preview
    let simLvl = unit.level, simExp = unit.exp, gain = xpPer * amt;
    while (simLvl < MAX_UNIT_LEVEL) {
        const req = getExpForNextLevel(simLvl);
        if (simExp + gain >= req) { gain -= (req - simExp); simExp = 0; simLvl++; }
        else { simExp += gain; gain = 0; break; }
    }
    if (simLvl >= MAX_UNIT_LEVEL) simExp = 0;
    const lvlUpText = simLvl > unit.level ? ` → <span style="color:var(--success,#2ecc71);">Lv ${simLvl}</span>` : '';

    modalTitle.innerText = `Use ${item.name}, Amount`;
    modalBody.innerHTML = `
        <div style="display:flex; align-items:center; gap:12px; justify-content:center; margin-bottom:14px;">
            ${unitIconHTML(db, 56)}
            <div><div style="font-weight:800; font-size:16px;">${db.name}</div>
            <div style="font-size:13px; color:var(--text-muted);">Lv ${unit.level}${lvlUpText}</div></div>
        </div>
        <div style="text-align:center; color:var(--text-muted); font-size:13px; margin-bottom:6px;">${xpPer} XP each · Granting <b style="color:var(--primary);">${formatNum(xpPer * amt)} XP</b></div>
        <div style="display:flex; align-items:center; gap:8px; justify-content:center; margin:12px 0;">
            <button class="nav-btn" style="padding:6px 14px; background:var(--bg-elevated); border:1px solid var(--border-strong);" onclick="setXpBoosterAmount(${amt - 1})">−</button>
            <input type="number" id="xp-amount-input" min="1" max="${owned}" value="${amt}" oninput="setXpBoosterAmount(this.valueAsNumber)"
                   style="width:90px; padding:9px 12px; text-align:center; font-size:16px; border-radius:var(--r-sm); border:1px solid var(--border-strong); background:var(--bg-inset); color:white;">
            <button class="nav-btn" style="padding:6px 14px; background:var(--bg-elevated); border:1px solid var(--border-strong);" onclick="setXpBoosterAmount(${amt + 1})">+</button>
            <button class="nav-btn" style="padding:6px 14px; background:var(--bg-elevated); border:1px solid var(--border-strong);" onclick="setXpBoosterAmount(${owned})">MAX</button>
        </div>
        <div style="font-size:12px; color:var(--text-faint); text-align:center; margin-bottom:14px;">Owned: ${owned}</div>
        <div style="display:flex; gap:10px; justify-content:center;">
            <button class="nav-btn" style="background:var(--bg-elevated); border:1px solid var(--border-strong); padding:10px 20px;" onclick="_xpBoostState.unitUid=null; renderXpBoosterStep();">◀ Back</button>
            <button class="nav-btn" style="background:var(--primary); padding:10px 24px; font-weight:800;" onclick="confirmXpBooster()">ACCEPT</button>
        </div>`;
}

function selectXpBoosterUnit(uid) {
    _xpBoostState.unitUid = uid;
    _xpBoostState.amount = 1;
    renderXpBoosterStep();
}

function setXpBoosterAmount(n) {
    const owned = player.items[_xpBoostState.itemId] || 0;
    if (isNaN(n)) n = 1;
    _xpBoostState.amount = Math.max(1, Math.min(Math.floor(n), owned));
    renderXpBoosterStep();
}

function confirmXpBooster() {
    const item = ITEMS_DB.find(i => i.id === _xpBoostState.itemId);
    const unit = player.inventory.find(u => u.uid === _xpBoostState.unitUid);
    const owned = item ? (player.items[item.id] || 0) : 0;
    const amt = Math.max(1, Math.min(_xpBoostState.amount, owned));
    if (!item || !unit) return closeModal();
    if (owned <= 0) { showNotification("You're out of those.", 'error'); return closeModal(); }
    if (unit.level >= MAX_UNIT_LEVEL) { showNotification(`${getUnitDb(unit.dbId).name} is already max level.`, 'info'); return; }

    player.items[item.id] -= amt;
    if (player.items[item.id] <= 0) delete player.items[item.id];
    const before = unit.level;
    addUnitExp(unit, (item.xpPer || 200) * amt);
    saveGame();
    updateUI();
    renderInventoryScreen();
    closeModal();
    const gained = unit.level - before;
    showNotification(`Fed ${amt} ${item.name} to ${getUnitDb(unit.dbId).name}${gained > 0 ? ` (+${gained} level${gained > 1 ? 's' : ''}!)` : ''}.`, 'success');
}

function toggleTotem(id) {
    const index = player.enabledTotems.indexOf(id);
    if (index > -1) {
        player.enabledTotems.splice(index, 1);
        showNotification(`Totem disabled.`, 'info');
    } else {
        player.enabledTotems.push(id);
        showNotification(`Totem enabled!`, 'success');
        unlockAchievement('gen_enable_totem');
        if (id === 'dragon_balls_totem') unlockAchievement('ref_shenron');
    }
    saveGame();
    renderInventoryDetails();
}

// ================= PORTAL SYSTEM =================

function usePortal(portalId) {
    if (!player.items[portalId] || player.items[portalId] <= 0) {
        return showNotification("No portals of this type!", 'error');
    }
    if (player.team.filter(u => u).length === 0) {
        return showNotification("You must equip at least one unit!", 'error');
    }

    // Determine tier number from portal id
    const tierMap = { portal_t1: 1, portal_t2: 2, portal_t3: 3, portal_t4: 4, portal_t5: 5, portal_secret: 6 };
    const tier = tierMap[portalId];
    if (!tier) return showNotification("Unknown portal type.", 'error');

    const tierData = PORTAL_TIERS[tier];

    // Roll modifiers for this portal
    const allPools = tierData.pools;
    const modCount = tierData.modCount;
    let pool = [];
    allPools.forEach(p => pool.push(...PORTAL_MODIFIERS[p]));
    // Shuffle and pick without duplicates
    pool = pool.sort(() => Math.random() - 0.5);
    const selectedMods = [];
    const seen = new Set();
    for (const mod of pool) {
        if (!seen.has(mod.id) && selectedMods.length < modCount) {
            selectedMods.push(mod);
            seen.add(mod.id);
        }
    }
    const modifierIds = selectedMods.map(m => m.id);

    // Show confirmation modal with modifiers
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    modalTitle.innerText = `${tierData.icon} ${tierData.name} PORTAL`;

    let modsHtml = selectedMods.map(m => `
        <div style="display:flex; align-items:center; gap:10px; padding:8px 12px; background:rgba(255,255,255,0.05); border-radius:6px; border-left:3px solid #e74c3c;">
            <span style="font-size:20px;">${m.icon}</span>
            <div>
                <div style="font-weight:bold; color:#e74c3c;">${m.name}</div>
                <div style="font-size:12px; color:#aaa;">${m.desc}</div>
            </div>
        </div>
    `).join('');

    // Store pending portal data to avoid JSON-in-onclick issues
    window._pendingPortal = { portalId, tier, modifierIds };

    modalBody.innerHTML = `
        <div style="text-align:center; margin-bottom:15px;">
            <div style="font-size:48px;">${tierData.icon}</div>
            <p style="color:#aaa; margin:5px 0;">Active Modifiers for this run:</p>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:20px;">${modsHtml}</div>
        <div style="display:flex; gap:10px;">
            <button class="nav-btn" style="flex:1; background:#2ecc71;" id="portal-enter-btn">ENTER</button>
            <button class="nav-btn" style="flex:1; background:#555;" onclick="closeModal()">CANCEL</button>
        </div>
    `;
    document.getElementById('modal-overlay').style.display = 'flex';
    document.querySelector('#modal-overlay .close-modal').style.display = 'none';
    document.getElementById('portal-enter-btn').onclick = () => confirmPortalEntry(window._pendingPortal.portalId, window._pendingPortal.tier, window._pendingPortal.modifierIds);
}

function confirmPortalEntry(portalId, tier, modifierIds) {
    player.items[portalId] = (player.items[portalId] || 1) - 1;
    if (player.items[portalId] <= 0) delete player.items[portalId];
    unlockAchievement('gen_first_portal');
    saveGame();
    closeModal();
    document.querySelector('#modal-overlay .close-modal').style.display = '';
    window._pendingPortal = null;

    // Portals are Summer Sun items: they always open onto the beach, even now the event has moved on.
    const mapKey = 'Summer_Beach';

    startGame('portal', mapKey, {
        portalTier: tier,
        portalModifiers: modifierIds,
        difficulty: PORTAL_TIERS[tier].healthScaling
    });
}

function openCapsule(count = 1, itemId = 'capsule') {
    if (itemId === 'halloween_capsule') return openHalloweenCapsules(count);
    const owned = player.items['capsule'] || 0;
    if (owned <= 0) return showNotification("No capsules to open!", 'error');
    count = Math.max(1, Math.min(100, Math.min(owned, Math.floor(count) || 1)));

    player.items['capsule'] = owned - count;
    if (player.items['capsule'] <= 0) delete player.items['capsule'];
    unlockAchievement('gen_first_capsule');

    // Roll each capsule, aggregating results (odds mirror renderCapsuleInfo, keep in sync).
    let gems = 0, rerolls = 0;
    const shards = { Rare: 0, Epic: 0, Legendary: 0, Mythic: 0, Celestial: 0 };
    const petsGot = [];
    const equipsGot = [];
    let gappyGot = false;

    for (let i = 0; i < count; i++) {
        // SECRET: ~1% chance at the event unit Gappy (only if you don't already own one).
        if (!gappyGot && !player.inventory.some(u => u.dbId === 158) && Math.random() < 0.01) {
            player.inventory.push(generateUnit(158));
            gappyGot = true;
            continue;
        }
        const roll = Math.random();
        if (roll < 0.05) {
            const petPool = PETS_DB.filter(p => p.rarity !== 'Secret' && !p.eventOnly && !player.petInventory.includes(p.id));
            if (petPool.length > 0) {
                const picked = petPool[Math.floor(Math.random() * petPool.length)];
                player.petInventory.push(picked.id);
                petsGot.push({ icon: picked.icon, name: picked.name, color: RARITY_COLORS[picked.rarity] || '#fff' });
            } else { shards.Legendary += 2; }
        } else if (roll < 0.08) {
            const pool = EQUIPMENT_DB.filter(e => e.rarity !== 'Celestial' && e.rarity !== 'Mythic' && !e.isEventGear);
            if (pool.length > 0) {
                const picked = pool[Math.floor(Math.random() * pool.length)];
                if (!player.equipmentInventory.includes(picked.id)) { player.equipmentInventory.push(picked.id); equipsGot.push({ icon: picked.icon, name: picked.name }); }
                else shards.Epic += 3;
            }
        } else if (roll < 0.15) { shards.Legendary += Math.floor(Math.random() * 3) + 1; }
        else if (roll < 0.30) { shards.Epic += Math.floor(Math.random() * 5) + 2; }
        else if (roll < 0.55) { shards.Rare += Math.floor(Math.random() * 10) + 5; }
        else if (roll < 0.75) { gems += Math.floor(Math.random() * 150) + 50; }
        else { rerolls += Math.floor(Math.random() * 5) + 2; }
    }

    // Apply aggregated rewards
    player.gems += gems;
    player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + gems;
    player.rerollShards += rerolls;
    for (const r in shards) if (shards[r] > 0) player.shards[r] = (player.shards[r] || 0) + shards[r];

    // Build a summary
    const rows = [];
    if (gappyGot) rows.push({ label: `🫧 Gappy (SECRET UNIT!)`, color: '#48dbfb' });
    petsGot.forEach(p => rows.push({ label: `${p.icon} ${p.name} (Pet!)`, color: p.color }));
    equipsGot.forEach(e => rows.push({ label: `${e.icon} ${e.name} (Equipment!)`, color: '#f1c40f' }));
    if (shards.Legendary) rows.push({ label: `+${shards.Legendary} Legendary Shards`, color: '#f39c12' });
    if (shards.Epic) rows.push({ label: `+${shards.Epic} Epic Shards`, color: '#a855f7' });
    if (shards.Rare) rows.push({ label: `+${shards.Rare} Rare Shards`, color: '#3498db' });
    if (gems) rows.push({ label: `+${gems} Gems 💎`, color: '#5dade2' });
    if (rerolls) rows.push({ label: `+${rerolls} Reroll Shards ✨`, color: '#f5a623' });

    saveGame();
    updateUI();

    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    modalTitle.innerText = count > 1 ? `💊 ${count} CAPSULES OPENED!` : "💊 CAPSULE OPENED!";
    modalBody.innerHTML = `
        <div style="text-align:center;">
            <div style="font-size:60px; margin-bottom:10px;">💊</div>
            <div style="max-height:42vh; overflow-y:auto; display:flex; flex-direction:column; gap:6px;">
                ${rows.map(r => `<div class="reward-item" style="border-color:${r.color}; color:${r.color}; font-size:16px;">${r.label}</div>`).join('') || '<div style="color:#777;">Nothing this time…</div>'}
            </div>
            <button class="nav-btn" style="width:100%; margin-top:15px; background:#2ecc71;" id="capsule-collect-btn">COLLECT</button>
        </div>
    `;
    document.getElementById('modal-overlay').style.display = 'flex';
    document.querySelector('#modal-overlay .close-modal').style.display = 'none';
    setTimeout(() => {
        const btn = document.getElementById('capsule-collect-btn');
        if (btn) btn.onclick = () => {
            closeModal();
            document.querySelector('#modal-overlay .close-modal').style.display = '';
            renderInventoryScreen();
        };
    }, 0);
}

// Opens Christmas Capsules (see HALLOWEEN_CAPSULE). Same bulk rules and results popup as the Summer ones.
function openHalloweenCapsules(count = 1) {
    const id = 'halloween_capsule';
    const owned = player.items[id] || 0;
    if (owned <= 0) return showNotification("No Christmas Capsules to open!", 'error');
    count = Math.max(1, Math.min(100, Math.min(owned, Math.floor(count) || 1)));
    player.items[id] = owned - count;
    if (player.items[id] <= 0) delete player.items[id];
    unlockAchievement('gen_first_capsule');

    const H = HALLOWEEN_CAPSULE;
    const rollCandy = () => Math.round(H.candy.min + (H.candy.max - H.candy.min) * Math.pow(Math.random(), H.candy.skew || 1));
    let candy = 0;
    const rows = [];
    for (let i = 0; i < count; i++) {
        const roll = Math.random();
        if (roll < halloweenCapsuleUnitChance()) {
            const dbId = pickHalloweenCapsuleUnit();
            const db = UNITS_DB.find(u => u.id === dbId);
            player.inventory.push(generateUnit(dbId));
            rows.push({ label: `⭐ ${db ? db.name : 'Christmas Unit'} (Unit!)`, color: RARITY_COLORS[db && db.rarity] || '#a855f7' });
        } else if (roll < H.unit.chance + H.pet.chance && halloweenCapsulePetOpen()) {
            const unowned = H.pet.pool.filter(p => !player.petInventory.includes(p));
            if (!unowned.length) { candy += rollCandy(); continue; }
            const pet = PETS_DB.find(p => p.id === unowned[Math.floor(Math.random() * unowned.length)]);
            player.petInventory.push(pet.id);
            rows.push({ label: `${pet.icon} ${pet.name} (Pet!)`, color: RARITY_COLORS[pet.rarity] || '#16a085' });
        } else {
            candy += rollCandy();
        }
    }
    player.currencies.candy = (player.currencies.candy || 0) + candy;
    if (candy) rows.push({ label: `+${candy.toLocaleString()} Candy Canes 🍬`, color: '#e74c3c' });
    saveGame();
    updateUI();

    document.getElementById('modal-title').innerText = count > 1 ? `🎄 ${count} CHRISTMAS CAPSULES OPENED!` : "🎄 CHRISTMAS CAPSULE OPENED!";
    document.getElementById('modal-body').innerHTML = `
        <div style="text-align:center;">
            <div style="font-size:60px; margin-bottom:10px;">🎁</div>
            <div style="max-height:42vh; overflow-y:auto; display:flex; flex-direction:column; gap:6px;">
                ${rows.map(r => `<div class="reward-item" style="border-color:${r.color}; color:${r.color}; font-size:16px;">${r.label}</div>`).join('')}
            </div>
            <button class="nav-btn" style="width:100%; margin-top:15px; background:#2ecc71;" id="capsule-collect-btn">COLLECT</button>
        </div>`;
    document.getElementById('modal-overlay').style.display = 'flex';
    document.querySelector('#modal-overlay .close-modal').style.display = 'none';
    setTimeout(() => {
        const btn = document.getElementById('capsule-collect-btn');
        if (btn) btn.onclick = () => {
            closeModal();
            document.querySelector('#modal-overlay .close-modal').style.display = '';
            renderInventoryScreen();
        };
    }, 0);
}

// ================= EVENTS SCREEN =================

function renderEventsScreen() {
    const container = document.getElementById('events-content');
    if (!container) return;

    const activeEvents = getActiveEvents();

    if (activeEvents.length === 0) {
        container.innerHTML = `<div style="color:#666; text-align:center; padding:40px;">No active events right now. Check back soon!</div>`;
        return;
    }

    container.innerHTML = activeEvents.map(ev => {
        if (ev.endless) return endlessEventCardHTML(ev);
        const portalCount = (player.items['portal_t1'] || 0) + (player.items['portal_t2'] || 0) + (player.items['portal_t3'] || 0) + (player.items['portal_t4'] || 0) + (player.items['portal_t5'] || 0) + (player.items['portal_secret'] || 0);
        const capsuleCount = player.items['capsule'] || 0;

        return `
        <div style="background:var(--bg-panel); border:2px solid ${ev.color}; border-radius:var(--r-lg); padding:24px; display:flex; flex-direction:column; gap:16px;">
            <div style="display:flex; align-items:center; gap:16px;">
                <div style="font-size:48px;">${ev.icon}</div>
                <div>
                    <h2 style="color:${ev.color}; margin:0 0 4px;">${ev.name}${eventTimeLeftText(ev) ? ` <span style="font-size:12px; color:#e74c3c; font-weight:800;">⏳ ${eventTimeLeftText(ev)}</span>` : ''}</h2>
                    <p style="color:#aaa; margin:0; font-size:14px;">${ev.desc}</p>
                </div>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                <div style="background:var(--bg-inset); border-radius:var(--r-sm); padding:14px; text-align:center;">
                    <div style="font-size:28px;">🌀</div>
                    <div style="font-weight:bold; font-size:18px; margin:4px 0;">${portalCount}</div>
                    <div style="color:#aaa; font-size:12px;">Portals Owned</div>
                </div>
                <div style="background:var(--bg-inset); border-radius:var(--r-sm); padding:14px; text-align:center;">
                    <div style="font-size:28px;">💊</div>
                    <div style="font-weight:bold; font-size:18px; margin:4px 0;">${capsuleCount}</div>
                    <div style="color:#aaa; font-size:12px;">Capsules Owned</div>
                </div>
            </div>

            <div style="background:var(--bg-inset); border-radius:var(--r-sm); padding:14px;">
                <div style="font-weight:bold; margin-bottom:8px; color:#ccc;">Event Stage Rewards</div>
                ${ev.extraRewards.map(r => `<div style="font-size:13px; color:#aaa; margin:2px 0;">• ${r.name}: ${r.min}–${r.max} (${Math.round(r.chance*100)}% chance)</div>`).join('')}
                <div style="font-size:13px; color:#f39c12; margin-top:4px;">• 🌀 Tier I Portal: ${Math.round(ev.portalChance*100)}% chance on win</div>
            </div>

            <div style="display:flex; gap:10px;">
                <button class="nav-btn" style="flex:1; background:${ev.color}; color:#000; font-weight:900;" onclick="startEventStage('${ev.id}')">▶ PLAY EVENT STAGE</button>
                <button class="nav-btn" style="flex:1; background:#8e44ad;" onclick="switchTab('inventory'); switchInventoryTab('portal')">OPEN PORTALS 🌀</button>
            </div>
        </div>
        `;
    }).join('');
}

/* The Events screen card for an ENDLESS event (the Christmas Mansion): what you're holding, how the
   payout works, and your best run. The payout text is built from the event's own numbers. */
function endlessEventCardHTML(ev) {
    const cur = CURRENCIES.find(c => c.id === (ev.currency || 'candy')) || { icon: '🍬', name: 'Candy Canes', get: () => 0 };
    const cap = ev.capsule ? ITEMS_DB.find(i => i.id === ev.capsule.id) : null;
    const best = (player.records && player.records.events && player.records.events[ev.id]) || 0;
    const map = MAPS[ev.mapKey];
    const left = eventTimeLeftText(ev);
    const ruleTile = (color, svg, title, text, wide) => `
        <div class="ev-rule${wide ? ' wide' : ''}" style="--c:${color}">
            <div class="ev-rule-ic"><svg viewBox="0 0 24 24">${svg}</svg></div>
            <div><b>${title}</b><span>${text}</span></div>
        </div>`;
    const rules = [
        ruleTile('#ef4b4b', '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>', 'No last wave', "The run always ends in defeat. You keep everything you earned on the way."),
        ev.candy ? ruleTile('#f5a623', '<circle cx="12" cy="12" r="5"/><path d="M4 8l3 2M20 8l-3 2M4 16l3-2M20 16l-3-2"/>', `${cur.name} every wave`, `Each wave you clear pays ${cur.name}, ${Math.round(ev.candy.growth * 100)}% more than the last.`) : '',
        cap ? ruleTile('#c084fc', '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M4 12h16M12 8v12"/>', 'Capsules', `Every ${ev.capsule.every} waves: ${Math.round(ev.capsule.chance * 100)}% chance at a ${cap.name}.`) : '',
        ev.cards ? ruleTile('#7fd3ff', '<rect x="3" y="6" width="8" height="12" rx="1.5"/><rect x="13" y="6" width="8" height="12" rx="1.5"/>', 'Cards', `Every ${ev.cards.every} waves, pick 1 of ${ev.cards.choices}. Riskier cards pay more ${cur.name} and add a challenge modifier. Waves hold for ${ev.cards.freeze}s while you choose.`) : '',
        ev.boss ? ruleTile('#ff6b3b', '<path d="M12 4c-5 0-8 3.5-8 8s3 8 8 8 8-3.5 8-8-3-8-8-8zM12 4V2"/><path d="M9 11l1 1M15 11l-1 1M9 16h6"/>', `${ev.boss.name}, every ${ev.boss.every} waves`, `${ev.boss.phases} health bars, drops nothing. It's there to end your run.`, true) : '',
    ].join('');
    return `
        <div class="ev-card" style="--ev:${ev.color}">
            <div class="ev-hero">
                <div class="ev-hero-copy">
                    <div class="ev-eb">Limited event${map ? ' · ' + map.name + ': Endless' : ''}${left ? ' · ' + left : ''}</div>
                    <h2>${ev.name}</h2>
                    <p>${ev.desc}</p>
                    <div class="ev-stats">
                        <div>${cur.name}<b>${cur.get().toLocaleString()}</b></div>
                        ${cap ? `<div>Capsules<b>${(player.items[cap.id] || 0).toLocaleString()}</b></div>` : ''}
                        <div>Best run<b>${best ? 'Wave ' + best : '—'}</b></div>
                    </div>
                </div>
                <div class="ev-cta">
                    <button class="btn-primary" onclick="startEventStage('${ev.id}')">Enter the ${map ? map.name : 'stage'}</button>
                    ${cap ? `<button class="btn-secondary" onclick="switchTab('inventory'); switchInventoryTab('capsule')">Open capsules (${(player.items[cap.id] || 0).toLocaleString()})</button>` : ''}
                </div>
            </div>
            <div class="ev-low">
                <div class="ev-rules">${rules}</div>
                ${ev.candy ? eventCandyChart(ev, cur) : ''}
            </div>
        </div>`;
}

// Candy Canes per wave, drawn from the event's own formula (base × (1 + growth)^wave).
function eventCandyChart(ev, cur) {
    const at = w => Math.round(ev.candy.base * Math.pow(1 + ev.candy.growth, w));
    const W = 300, H = 170, L = 38, R = 290, T = 18, B = 140, maxW = 100;
    const top = Math.ceil(at(maxW) / 100) * 100;
    const x = w => L + (w - 1) / (maxW - 1) * (R - L);
    const y = v => B - v / top * (B - T);
    const pts = []; for (let w = 1; w <= maxW; w += 3) pts.push([x(w), y(at(w))]); pts.push([x(maxW), y(at(maxW))]);
    const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const grid = [0, 0.5, 1].map(f => Math.round(top * f));
    const marks = [1, 25, 50, 100];
    return `
        <div class="ev-chart">
            <div class="ev-chart-h">${cur.name} per wave</div>
            <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${cur.name} per wave: ${marks.map(w => 'wave ' + w + ' pays ' + at(w)).join(', ')}">
                <g stroke="#262b34" stroke-width="1">${grid.map(g => `<line x1="${L}" y1="${y(g)}" x2="${R}" y2="${y(g)}"/>`).join('')}</g>
                <g fill="#98a1b1" font-size="10" font-family="Barlow, sans-serif">${grid.map(g => `<text x="${L - 6}" y="${y(g) + 3}" text-anchor="end">${g}</text>`).join('')}
                    ${marks.map(w => `<text x="${x(w)}" y="${B + 14}" text-anchor="middle">${w}</text>`).join('')}<text x="${(L + R) / 2}" y="${B + 28}" text-anchor="middle">wave</text></g>
                <path d="${line} L${R} ${B} L${L} ${B} Z" fill="rgba(245,166,35,.14)"/>
                <path d="${line}" fill="none" stroke="#f5a623" stroke-width="2.5"/>
                ${marks.map(w => `<circle cx="${x(w)}" cy="${y(at(w))}" r="${w === maxW ? 4.5 : 3.5}" fill="#f5a623"/><text x="${x(w) + (w === maxW ? -6 : 0)}" y="${y(at(w)) - 8}" text-anchor="${w === maxW ? 'end' : 'middle'}" fill="#eef1f6" font-size="11" font-weight="700" font-family="Barlow, sans-serif">${at(w)}</text>`).join('')}
            </svg>
        </div>`;
}

/* ================= CHRISTMAS MANSION CARDS (UI) =================
   #manor-cards shows the hand at the front of the queue; #manor-active lists every card taken,
   the total Candy Cane Gain and the modifiers the tags have added. Both read gameEngine.manor, so this
   can simply be re-run whenever anything changes. `fresh` plays the fold-out for a new hand. */
function manorModifier(id) { return Object.values(PORTAL_MODIFIERS).flat().find(m => m.id === id) || null; }

// Infinite reuses the Mansion's cards, but their gain goes to the run's rewards, not Candy Canes (Dec 14).
function manorGainWords() {
    return (gameEngine && gameEngine.mode === 'infinite') ? { icon: '🎁', short: 'Rewards', long: 'Reward Gain' } : { icon: '🍬', short: 'Candy Canes', long: 'Candy Cane Gain' };
}

function renderManorCards(fresh = false) {
    const wrap = document.getElementById('manor-cards'), strip = document.getElementById('manor-active');
    if (!wrap || !strip) return;
    const m = gameEngine && gameEngine.active !== false ? gameEngine.manor : null;
    if (!m) { wrap.style.display = strip.style.display = 'none'; wrap.innerHTML = strip.innerHTML = ''; return; }

    /* Taken so far. Deep into a run this is dozens of entries, and spelled out in full it ate
       the top of the screen and told you nothing at a glance. What matters while you are playing
       is the one number you are optimising and HOW MANY things are riding on it; the detail lives
       one click away, in a scrollable panel. */
    const taken = MANOR_CARDS.filter(c => m.cards[c.id]);
    const mods = (gameEngine.portalModifiers || []).map(manorModifier).filter(Boolean);
    const copies = taken.reduce((n, c) => n + m.cards[c.id], 0);
    const chips = [];
    const gw = manorGainWords();
    if (taken.length) chips.push(`<span class="ma-chip candy${m.candyPct < 0 ? ' bad' : ''}" title="${gw.long} from every card you've taken">${gw.icon} ${m.candyPct >= 0 ? '+' : ''}${m.candyPct}% ${gw.short}</span>`);
    if (copies || mods.length) {
        const bits = [];
        if (copies) bits.push(`${copies} card${copies > 1 ? 's' : ''}`);
        if (mods.length) bits.push(`${mods.length} modifier${mods.length > 1 ? 's' : ''}`);
        chips.push(`<button class="ma-chip ma-more" onclick="openManorActiveModal()" title="See everything running in this manor">🃏 ${bits.join(' · ')} ▸</button>`);
    }
    if (m.chaosNext) chips.push(`<span class="ma-chip bad">🎲 Next draw: ALL CHAOS</span>`);
    strip.innerHTML = chips.join('');
    strip.style.display = chips.length ? 'flex' : 'none';

    // The hand
    const d = m.drafts[0];
    if (!d || !d.cards) { wrap.style.display = 'none'; wrap.innerHTML = ''; return; }
    const cardHTML = (pick, i) => {
        const c = MANOR_CARDS.find(x => x.id === pick.id);
        const r = MANOR_CARD_RARITIES[c.rarity];
        const tag = pick.tag ? manorModifier(pick.tag) : null;
        const have = tag && gameEngine.portalModifiers.includes(tag.id);
        const owned = m.cards[c.id] || 0;
        const gain = c.candy === 'chaos' ? `${gw.icon} -50% to +50% ${gw.short}` : (c.candy ? `${gw.icon} +${c.candy}% ${gw.short}` : `No ${gw.long}`);
        return `
            <button class="manor-card" style="--mc:${r.color}; animation-delay:${i * 0.12}s;" onclick="gameEngine.pickManorCard(${i})">
                <div class="mc-rarity">${c.rarity}</div>
                <div class="mc-icon">${c.icon}</div>
                <div class="mc-name">${c.name}${owned ? ` <span class="mc-owned">×${owned + 1}</span>` : ''}</div>
                <div class="mc-gain${c.candy ? '' : ' none'}">${gain}</div>
                <div class="mc-desc">${c.desc}</div>
                ${tag ? `<div class="mc-tag${have ? ' have' : ''}">${tag.icon} ${tag.name}${have ? ' (already on)' : ''}<small>${tag.desc}</small></div>` : ''}
            </button>`;
    };
    wrap.innerHTML = `
        <div class="mc-head">
            <span>🃏 WAVE ${d.wave}${d.chaosOnly ? ' · 🎲 CHAOS DRAW' : ''} · TAKE ONE</span>
            <span id="manor-freeze"></span>
            ${m.drafts.length > 1 ? `<span class="mc-queue">+${m.drafts.length - 1} more hand${m.drafts.length > 2 ? 's' : ''} waiting</span>` : ''}
        </div>
        <div class="mc-row${fresh ? ' fold' : ''}">${d.cards.map(cardHTML).join('')}</div>`;
    wrap.style.display = 'flex';
    updateManorFreezeText();
}

/* Everything running in this manor, in full, in a panel you can scroll. The strip above only
   carries the headline; this is where the reading happens. */
function openManorActiveModal() {
    const m = gameEngine && gameEngine.manor;
    if (!m) return;
    const taken = MANOR_CARDS.filter(c => m.cards[c.id]);
    const mods = (gameEngine.portalModifiers || []).map(manorModifier).filter(Boolean);
    const row = (color, icon, name, count, desc) => `
        <div class="ma-row" style="--mc:${color};">
            <div class="ma-row-head">${icon} ${name}${count > 1 ? ` <span class="ma-row-x">×${count}</span>` : ''}</div>
            <div class="ma-row-desc">${desc}</div>
        </div>`;
    const gw = manorGainWords();
    let html = `<div class="ma-total${m.candyPct < 0 ? ' bad' : ''}">${gw.icon} ${m.candyPct >= 0 ? '+' : ''}${m.candyPct}% ${gw.long}</div>`;
    if (taken.length) {
        html += `<div class="ma-group">Cards taken</div>`;
        html += taken.map(c => row(MANOR_CARD_RARITIES[c.rarity].color, c.icon, c.name, m.cards[c.id], c.desc)).join('');
    }
    if (mods.length) {
        html += `<div class="ma-group">Modifiers</div>`;
        html += mods.map(md => row('#7f8c8d', md.icon, md.name, 1, md.desc)).join('');
    }
    if (m.chaosNext) html += `<div class="ma-group bad">🎲 The next draw is nothing but Chaos cards.</div>`;
    document.getElementById('modal-body').innerHTML = `<div class="ma-scroll">${html}</div>`;
    document.getElementById('modal-title').innerText = gameEngine.mode === 'infinite' ? "RUNNING IN THIS RUN" : "RUNNING IN THIS MANOR";
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) closeBtn.innerText = "CLOSE";
    document.getElementById('modal-overlay').style.display = 'flex';
}

// The countdown in the card header: the hold on waves, or that waves are running again.
function updateManorFreezeText() {
    const el = document.getElementById('manor-freeze');
    const m = gameEngine && gameEngine.manor;
    if (!el || !m) return;
    const left = Math.ceil(m.freeze);
    el.classList.toggle('running', left <= 0);
    el.textContent = left > 0 ? `⏳ next wave in ${left}s` : 'waves are running, take one when ready';
}

// The results-screen lines for an endless event run: currency and capsules banked this run.
function buildEventRunRewardsHtml() {
    const ev = gameEngine.eventDef;
    if (!ev || !ev.endless) return '';
    const r = gameEngine.eventRunRewards || { currency: 0, capsules: 0 };
    const cur = CURRENCIES.find(c => c.id === (ev.currency || 'candy')) || { icon: '🍬', name: 'Candy Canes', color: '#e74c3c' };
    let html = `<div class="reward-item" style="border-color:${cur.color}; color:${cur.color};">${cur.icon} ${r.currency.toLocaleString()} ${cur.name}</div>`;
    const cap = ev.capsule ? ITEMS_DB.find(i => i.id === ev.capsule.id) : null;
    if (cap && r.capsules) html += `<div class="reward-item" style="border-color:#f1c40f; color:#f1c40f;">${cap.icon} ${r.capsules}× ${cap.name}</div>`;
    // Best run on record for this event.
    player.records = player.records || {};
    player.records.events = player.records.events || {};
    const prev = player.records.events[ev.id] || 0;
    if (gameEngine.wave > prev) player.records.events[ev.id] = gameEngine.wave;
    html += `<div style='color:#f5a623; margin-top:4px;'>🏆 Best: Wave ${Math.max(prev, gameEngine.wave)}${gameEngine.wave > prev && prev ? ' (new record!)' : ''}</div>`;
    return html;
}

function startEventStage(eventId) {
    const ev = EVENTS_DB.find(e => e.id === eventId);
    if (!ev) return;
    if (!isEventActive(ev)) return showNotification(`${ev.name} has ended.`, 'error');
    if (player.team.filter(u => u).length === 0) {
        return showNotification("You must equip at least one unit!", 'error');
    }
    startGame('event', ev.mapKey, { difficulty: 1.0 });
}

/* ================= EVENT WINDOWS ================= */
// An event runs only while `active` is true AND (if given) the current time sits inside its window.
function isEventActive(ev) {
    if (!ev || !ev.active) return false;
    const now = Date.now();
    if (ev.startsAt && now < new Date(ev.startsAt).getTime()) return false;
    if (ev.endsAt && now > new Date(ev.endsAt).getTime()) return false;
    return true;
}
function getActiveEvents() { return EVENTS_DB.filter(isEventActive); }
// "3d 4h left" for an event with an end date, or '' when it runs indefinitely.
function eventTimeLeftText(ev) {
    if (!ev || !ev.endsAt) return '';
    const ms = new Date(ev.endsAt).getTime() - Date.now();
    if (ms <= 0) return 'Ended';
    const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000);
    return d > 0 ? `${d}d ${h}h left` : (h > 0 ? `${h}h ${m}m left` : `${m}m left`);
}

/* ================= UNIQUE STAGES ================= */
// Is this Unique Stage's requirement met? (e.g. every act of its story map cleared)
function isUniqueStageUnlocked(key) {
    const st = UNIQUE_STAGES[key];
    if (!st) return false;
    if (st.reqStoryMap) {
        const m = MAPS[st.reqStoryMap];
        if (!m) return false;
        return (player.storyProgress[st.reqStoryMap] || 0) >= m.acts;
    }
    return true;
}

function openUniqueStages() {
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) { closeBtn.innerText = "CLOSE"; closeBtn.style.display = ''; }
    modalTitle.innerText = "UNIQUE STAGES";

    const cards = Object.entries(UNIQUE_STAGES).map(([key, st]) => {
        const open = isUniqueStageUnlocked(key);
        const req = st.reqStoryMap ? `Clear every Act of ${MAPS[st.reqStoryMap].name}` : '';
        return `
            <div class="uq-card ${open ? '' : 'locked'}">
                <div class="uq-icon">${st.icon || '⭐'}</div>
                <div class="uq-body">
                    <div class="uq-name">${st.name}</div>
                    <div class="uq-desc">${st.desc || ''}</div>
                    <div class="uq-gimmick">✦ ${st.gimmick || ''}</div>
                    ${open ? '' : `<div class="uq-req">🔒 ${req}</div>`}
                </div>
                <button class="uq-btn" onclick="previewUniqueStage('${key}')">${open ? 'PREVIEW' : '🔒 DETAILS'}</button>
            </div>`;
    }).join('');

    modalBody.innerHTML = `<div class="uq-list">${cards || '<div style="color:#777;text-align:center;padding:20px;">No Unique Stages yet.</div>'}</div>`;
    document.getElementById('modal-overlay').style.display = 'flex';
}

// Preview a Unique Stage before committing: its gimmick, difficulty, a map sketch and its rewards.
function previewUniqueStage(key) {
    const st = UNIQUE_STAGES[key];
    if (!st) return;
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeBtn = document.querySelector('#modal-overlay .close-modal');
    if (closeBtn) { closeBtn.innerText = "CLOSE"; closeBtn.style.display = ''; }
    modalTitle.innerText = st.name.toUpperCase();

    const rewardsHtml = (st.rewards || []).map(r => {
        if (r.type === 'unit') {
            const db = getUnitDb(r.id);
            return db ? `<div class="reward-item" style="border-color:${RARITY_COLORS[db.rarity]}; color:${RARITY_COLORS[db.rarity]};">${db.icon} ${db.name} · ${r.chance}%</div>` : '';
        }
        if (r.type === 'item') {
            const it = ITEMS_DB.find(x => x.id === r.id);
            return `<div class="reward-item" style="border-color:#16a085; color:#16a085;">${it ? it.name : r.id} · ${r.chance}%</div>`;
        }
        const col = RARITY_COLORS[r.rarity] || '#3498db';
        return `<div class="reward-item" style="border-color:${col}; color:${col};">${r.name} ${r.min === r.max ? r.min : r.min + '-' + r.max} · ${r.chance}%</div>`;
    }).join('');

    const open = isUniqueStageUnlocked(key);
    const req = st.reqStoryMap ? `Clear every Act of ${MAPS[st.reqStoryMap].name}` : '';

    modalBody.innerHTML = `
        <div class="uq-preview">
            <div class="uq-preview-head">
                <div class="uq-preview-icon">${st.icon || '⭐'}</div>
                <div>
                    <div class="uq-preview-name">${st.name}</div>
                    <div class="uq-preview-desc">${st.desc || ''}</div>
                </div>
            </div>
            <canvas id="uq-preview-canvas" width="560" height="180"></canvas>
            <div class="uq-preview-gimmick"><b>✦ Gimmick</b><br>${st.gimmick || ''}</div>
            <div class="uq-preview-stats">
                <div><span>WAVES</span><b>${st.maxWaves || 30}</b></div>
                <div><span>ENEMY HP</span><b>${st.healthScaling || 1}×</b></div>
                <div><span>DIFFICULTY</span><b>${st.difficulty || 1}×</b></div>
                <div><span>MAP WIDTH</span><b>${st.mapWidth || 1400}px</b></div>
            </div>
            <div style="text-align:left; font-size:12px; color:#aaa; margin-top:10px;">Rewards on completion:</div>
            <div class="rewards-box" style="margin-top:6px;">${rewardsHtml || '<div style="color:#777;">None listed.</div>'}</div>
            ${open ? '' : `<div class="uq-req" style="margin-top:10px;">🔒 ${req}</div>`}
            <button class="uq-btn" style="width:100%; margin-top:14px;" ${open ? `onclick="startUniqueStage('${key}')"` : 'disabled'}>${open ? 'ENTER STAGE' : 'LOCKED'}</button>
        </div>`;
    document.getElementById('modal-overlay').style.display = 'flex';
    drawUniqueStagePreview(key);
}

// Sketches the stage's full route into the preview canvas, scaled to fit.
function drawUniqueStagePreview(key) {
    const st = UNIQUE_STAGES[key];
    const cv = document.getElementById('uq-preview-canvas');
    if (!st || !cv) return;
    const c = cv.getContext('2d');
    c.clearRect(0, 0, cv.width, cv.height);
    c.fillStyle = '#11141a'; c.fillRect(0, 0, cv.width, cv.height);
    const { w: worldW, h: worldH } = mapSize(st);
    const s = Math.min(cv.width / worldW, cv.height / worldH);
    const offX = (cv.width - worldW * s) / 2, offY = (cv.height - worldH * s) / 2;
    (st.paths || []).forEach(p => {
        c.strokeStyle = st.pathColor || '#c98a3d';
        c.lineWidth = Math.max(2, 26 * s); c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath();
        p.forEach((pt, i) => {
            const x = offX + pt.x * s, y = offY + pt.y * s;
            i === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
        });
        c.stroke();
    });
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.font = '10px sans-serif';
    if ((st.camera || 'scroll') === 'scroll' && worldW > DEFAULT_MAP_W) c.fillText(`${worldW}px wide, scroll to see it all`, 8, cv.height - 8);
}

function startUniqueStage(key) {
    const st = UNIQUE_STAGES[key];
    if (!st) return;
    if (!isUniqueStageUnlocked(key)) return showNotification("You haven't unlocked that stage yet.", 'error');
    if (player.team.filter(u => u).length === 0) return showNotification("You must equip at least one unit!", 'error');
    closeModal();
    startGame('unique', key, { difficulty: st.difficulty || 1.0, mapWidth: st.mapWidth });
}

let activeCraftingTab = 'normal';
let selectedCraftingRecipeId = null;

function switchCraftingTab(tab) {
    activeCraftingTab = tab;
    selectedCraftingRecipeId = null;
    document.querySelectorAll('#crafting-tabs .inv-tab-btn').forEach(b => b.classList.remove('active'));
    const newActiveButton = document.querySelector(`#crafting-tabs .inv-tab-btn[data-tab='${tab}']`);
    if (newActiveButton) {
        newActiveButton.classList.add('active');
    }
    renderCraftingScreen();
}

// How many of a recipe you could make right now (0 = something is missing).
function craftableTimes(recipe) {
    return Math.min(...Object.entries(recipe.requirements).map(([id, n]) => Math.floor((player.items[id] || 0) / n)));
}
function countCraftableRecipes() {
    return (typeof CRAFTING_RECIPES !== 'undefined' ? CRAFTING_RECIPES : []).filter(r => craftableTimes(r) > 0).length;
}
// Where an ingredient can be had, from the shop's own catalog and the recipe list.
function itemSourceHint(itemId) {
    const parts = [];
    if (typeof SHOP_GUARANTEED_CONSUMABLES !== 'undefined' && SHOP_GUARANTEED_CONSUMABLES.some(c => c.id === itemId)) parts.push(`<a href="#" onclick="switchTab('shop'); return false;">Sold in the Shop</a>`);
    if (CRAFTING_RECIPES.some(r => r.id === itemId)) parts.push('Can be crafted');
    return parts.join(' · ');
}
let craftQty = 1;

function renderCraftingScreen() {
    const listContainer = document.getElementById('crafting-list-items');
    const tabsContainer = document.getElementById('crafting-tabs');
    listContainer.innerHTML = '';
    tabsContainer.innerHTML = '';

    const craftableTypes =[...new Set(CRAFTING_RECIPES.map(r => ITEMS_DB.find(i => i.id === r.id)?.type).filter(Boolean))];
    
    if (craftableTypes.length === 0) { // Safety check if there are no craftable item types
        activeCraftingTab = 'normal';
        craftableTypes.push('Normal');
    }

    if (!craftableTypes.map(t => t.toLowerCase()).includes(activeCraftingTab)) {
        activeCraftingTab = craftableTypes[0].toLowerCase();
    }
    
    craftableTypes.forEach(type => {
        const btn = document.createElement('button');
        btn.className = 'inv-tab-btn';
        const typeLower = type.toLowerCase();
        if (typeLower === activeCraftingTab) btn.classList.add('active');
        const ready = CRAFTING_RECIPES.filter(r => (ITEMS_DB.find(i => i.id === r.id) || {}).type === type && craftableTimes(r) > 0).length;
        btn.innerHTML = `${type.toUpperCase()}${ready ? `<i>${ready}</i>` : ''}`;
        btn.dataset.tab = typeLower;
        btn.onclick = () => switchCraftingTab(typeLower);
        tabsContainer.appendChild(btn);
    });

    const recipesToList = CRAFTING_RECIPES.filter(recipe => {
        const item = ITEMS_DB.find(i => i.id === recipe.id);
        return item && item.type.toLowerCase() === activeCraftingTab;
    });

    if (recipesToList.length === 0) {
        listContainer.innerHTML = `<div style="color:#666; text-align:center; padding:20px;">No recipes of this type.</div>`;
        document.getElementById('crafting-details-panel').innerHTML = `<div class="placeholder-text" style="color: #666; font-size: 18px;">Select a recipe to view details</div>`;
        return;
    }
    
    if (!selectedCraftingRecipeId || !recipesToList.some(r => r.id === selectedCraftingRecipeId)) {
        selectedCraftingRecipeId = recipesToList[0].id;
    }

    recipesToList.forEach(recipe => {
        const item = ITEMS_DB.find(i => i.id === recipe.id);
        const itemEl = document.createElement('div');
        itemEl.className = 'crafting-item';
        if (item.id === selectedCraftingRecipeId) itemEl.classList.add('selected');

        const times = craftableTimes(recipe);
        const missing = Object.entries(recipe.requirements).filter(([id, n]) => (player.items[id] || 0) < n).length;
        itemEl.innerHTML = `
            <img src="${item.img}" class="item-icon">
            <div class="craft-row-txt"><div class="item-name">${item.name}</div>
            <div class="craft-row-status ${times ? 'ok' : 'no'}">${times ? 'Ready to craft' + (times > 1 ? ` (×${times})` : '') : `Missing ${missing} ingredient${missing === 1 ? '' : 's'}`}</div></div>
        `;
        itemEl.onclick = () => {
            if (selectedCraftingRecipeId !== item.id) craftQty = 1;
            selectedCraftingRecipeId = item.id;
            renderCraftingScreen();
        };
        listContainer.appendChild(itemEl);
    });

    renderCraftingDetails();
}

function renderCraftingDetails() {
    const detailsPanel = document.getElementById('crafting-details-panel');
    if (!selectedCraftingRecipeId) {
        detailsPanel.innerHTML = `<div class="placeholder-text" style="color: #666; font-size: 18px;">Select a recipe to view details</div>`;
        return;
    }
    const recipe = CRAFTING_RECIPES.find(r => r.id === selectedCraftingRecipeId);
    const item = ITEMS_DB.find(i => i.id === recipe.id);

    const maxTimes = craftableTimes(recipe);
    craftQty = Math.max(1, Math.min(craftQty, Math.max(1, maxTimes)));
    const canCraft = maxTimes >= 1;
    let requirementsHtml = '';
    const shortfalls = [];
    for (const [itemId, requiredAmount] of Object.entries(recipe.requirements)) {
        const ownedAmount = player.items[itemId] || 0;
        const reqItem = ITEMS_DB.find(i => i.id === itemId);
        const need = requiredAmount * craftQty;
        const met = ownedAmount >= need;
        if (ownedAmount < requiredAmount) shortfalls.push(`${requiredAmount - ownedAmount} more ${reqItem.name}`);
        const hint = met ? '' : itemSourceHint(itemId);
        requirementsHtml += `
            <div class="craft-ing ${met ? 'met' : 'unmet'}">
                ${reqItem.img ? `<img src="${reqItem.img}" alt="">` : `<span class="craft-ing-ico">${reqItem.icon || '📦'}</span>`}
                <b>${reqItem.name}</b>
                <span class="craft-ing-count">${formatNum(ownedAmount)} / ${formatNum(need)}</span>
                <span class="craft-ing-hint">${hint}</span>
            </div>
        `;
    }

    detailsPanel.innerHTML = `
        <div class="craft-detail">
            <div class="craft-art">${item.img ? `<img src="${item.img}" alt="">` : `<span>${item.icon || '📦'}</span>`}</div>
            <div class="craft-info">
                <div class="craft-eb">Recipe · ${item.type}</div>
                <h2 class="craft-name">${item.name}</h2>
                <div class="craft-desc">${item.desc}</div>
                <div class="craft-owned">You own ${formatNum(player.items[item.id] || 0)}</div>
            </div>
        </div>
        <h3 class="craft-sub">Ingredients</h3>
        <div class="craft-ings">${requirementsHtml}</div>
        <div class="craft-bar">
            <div class="craft-step">
                <button onclick="craftQty = Math.max(1, craftQty - 1); renderCraftingDetails();" ${craftQty <= 1 ? 'disabled' : ''} aria-label="One fewer">−</button>
                <b>${craftQty}</b>
                <button onclick="craftQty = craftQty + 1; renderCraftingDetails();" ${craftQty >= maxTimes ? 'disabled' : ''} aria-label="One more">+</button>
            </div>
            <button class="btn-primary" ${canCraft ? '' : 'disabled'} onclick="craftItemTimes('${recipe.id}', craftQty)">Craft${craftQty > 1 ? ' ×' + craftQty : ''}</button>
            ${canCraft ? '' : `<span class="craft-miss">Need ${shortfalls.join(', ')}</span>`}
        </div>
    `;
}

// Craft a recipe several times in one go (same rules as craftItem, one notification).
function craftItemTimes(id, times) {
    const recipe = CRAFTING_RECIPES.find(r => r.id === id);
    if (!recipe) return;
    const n = Math.min(Math.max(1, times | 0), craftableTimes(recipe));
    if (n < 1) return showNotification("Missing materials!", "error");
    for (const [itemId, requiredAmount] of Object.entries(recipe.requirements)) player.items[itemId] -= requiredAmount * n;
    player.items[id] = (player.items[id] || 0) + n;
    const craftedItem = ITEMS_DB.find(i => i.id === id);
    showNotification(`Crafted ${craftedItem.name}${n > 1 ? ' ×' + n : ''}!`, "success");
    unlockAchievement('gen_first_craft');
    craftQty = 1;
    saveGame();
    renderCraftingScreen();
}

function craftItem(id) {
    const recipe = CRAFTING_RECIPES.find(r => r.id === id);
    if (!recipe) return;

    // Double check requirements
    for (const [itemId, requiredAmount] of Object.entries(recipe.requirements)) {
        if ((player.items[itemId] || 0) < requiredAmount) {
            return showNotification("Missing materials!", "error");
        }
    }
    
    // Consume materials
    for (const [itemId, requiredAmount] of Object.entries(recipe.requirements)) {
        player.items[itemId] -= requiredAmount;
    }
    
    // Grant item
    player.items[id] = (player.items[id] || 0) + 1;
    
    const craftedItem = ITEMS_DB.find(i => i.id === id);
    showNotification(`Crafted ${craftedItem.name}!`, "success");
    unlockAchievement('gen_first_craft');

    saveGame();
    renderCraftingScreen();
}

// Add this new helper function somewhere in main.js
function getActiveLuckMultiplier(type) { // type is 'banner' or 'trait'
    const now = Date.now();
    player.activePotions = player.activePotions.filter(p => p.endTime > now); // Clean expired

    let multiplier = 1.0;
    const hasNormal = player.activePotions.some(p => p.id === `${type}_luck`);
    const hasSuper = player.activePotions.some(p => p.id === 'super_lucky');

    if (hasNormal) multiplier *= 2.0;
    if (hasSuper) multiplier *= 2.5;
    // Ultra Lucky Potion (Dec 13): 3x on both, stacking with the rest.
    if (player.activePotions.some(p => p.id === 'ultra_lucky')) multiplier *= CHRISTMAS_EXTRAS.ultraLucky.luck;
    
    if(multiplier > 1.0) saveGame(); // Save if potions were cleaned

    return multiplier;
}

function performEvolution(targetName, cost) {
    for (const [key, amount] of Object.entries(cost)) {
        if (player.shards[key] !== undefined) {
            player.shards[key] -= amount;
        } else {
            // Assume item ID
            player.items[key] = (player.items[key] || 0) - amount;
        }
    }

    const evolvedDb = UNITS_DB.find(u => u.name === targetName);
    
    // Grade Increase Logic
    const gradeOrder =["C", "B", "A", "S", "SS", "SSS"];
    const currentGradeIndex = gradeOrder.indexOf(selectedUpgradeUnit.grade);
    const gradeIncrease = Math.floor(Math.random() * 2) + 1; // 1 or 2
    const newGradeIndex = Math.min(gradeOrder.length - 1, currentGradeIndex + gradeIncrease);
    const newGrade = gradeOrder[newGradeIndex];

    const newUnit = {
        ...selectedUpgradeUnit,
        uid: Date.now() + Math.random().toString(36).substr(2, 9),
        dbId: evolvedDb.id,
        grade: newGrade, // Apply new grade
    };

    // --- QUEST TRACKING ---
    trackQuestProgress('EVOLVE_UNIT', { count: 1 });
    trackQuestProgress('OBTAIN_UNIT', { unitId: evolvedDb.id }); // Ascender tracking
    // --- END QUEST TRACKING ---
    unlockAchievement('gen_first_evolve');

    // --- NEW SUKUNA EQUIPMENT LOGIC ---
    if (targetName === "Sukuna (Heian)") {
        const kamutokeId = 118; 
        if (!player.equipmentInventory.includes(kamutokeId)) {
            player.equipmentInventory.push(kamutokeId);
            showNotification("The Cursed Tool 'Kamutoke' was acquired!", "success");
        }
    }
    // ------------------------------------

    player.inventory = player.inventory.filter(u => u.uid !== selectedUpgradeUnit.uid);
    // The evolved unit takes the old one's place: same team slot (its equipment, pet and skin
    // stay with the slot) and the same spot in any saved team presets.
    player.team = player.team.map(uid => (uid === selectedUpgradeUnit.uid ? newUnit.uid : uid));
    (player.teamPresets || []).forEach(p => { if (p && Array.isArray(p.team)) p.team = p.team.map(uid => (uid === selectedUpgradeUnit.uid ? newUnit.uid : uid)); });
    player.inventory.push(newUnit);
    selectedUpgradeUnit = null;

    saveGame();
    updateUI();
    renderUpgradeList();
    renderUpgradeEmpty();
    showNotification(`Evolution to ${targetName} successful! New Grade: ${newGrade}!`, 'success');
}

function evolveUnit() {
    if (!selectedUpgradeUnit) return showNotification("Select a unit first.", 'error');
    const db = getUnitDb(selectedUpgradeUnit.dbId);
    if (!db.evolvesTo) return showNotification("This unit cannot evolve.", 'info');

    if (Array.isArray(db.evolvesTo)) {
        openEvolutionChoiceModal(db);
        return;
    }

    const cost = db.evolutionCost;
    for (const [key, amount] of Object.entries(cost)) {
        if (player.shards[key] !== undefined) {
            if ((player.shards[key] || 0) < amount) {
                return showNotification(`Not enough shards! Need ${amount} ${key} Shards.`, 'error');
            }
        } else {
            // Assume item
            const owned = player.items[key] || 0;
            const itemData = ITEMS_DB.find(i => i.id === key);
            const itemName = itemData ? itemData.name : key;
            if (owned < amount) {
                return showNotification(`Missing item! Need ${amount} ${itemName}.`, 'error');
            }
        }
    }

    if (confirm(`Evolve ${db.name} into ${db.evolvesTo}?`)) {
        performEvolution(db.evolvesTo, cost);
    }
}

function openEvolutionChoiceModal(db) {
    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const closeModalBtn = document.querySelector('#modal-overlay .close-modal');

    modalTitle.innerText = "CHOOSE EVOLUTION PATH";
    closeModalBtn.innerText = "CANCEL";
    
    let html = `<div style="display:flex; flex-direction:column; gap:15px;">`;
    
    db.evolvesTo.forEach((targetName, index) => {
        const targetDb = UNITS_DB.find(u => u.name === targetName);
        const cost = db.evolutionCosts[index];
        
        let costStr = "";
        let canAfford = true;

        const costEntries = Object.entries(cost);
        costEntries.forEach(([key, val], idx) => {
            if (player.shards[key] !== undefined) {
                // Shard
                if ((player.shards[key] || 0) < val) canAfford = false;
                costStr += `${val} ${key}`;
            } else {
                // Item
                const itemData = ITEMS_DB.find(i => i.id === key);
                const itemName = itemData ? itemData.name : key;
                const owned = player.items[key] || 0;
                if (owned < val) canAfford = false;
                costStr += `${val} ${itemName}`;
            }
            if (idx < costEntries.length - 1) costStr += ", ";
        });
        
        html += `
            <div style="background:#252525; padding:15px; border-radius:8px; display:flex; align-items:center; gap:15px; border: 1px solid ${canAfford ? '#444' : '#c0392b'};">
                <div style="font-size:40px;">${targetDb.icon}</div>
                <div style="flex:1; text-align: left;">
                    <div style="font-weight:bold; font-size:18px; color:${RARITY_COLORS[targetDb.rarity]}">${targetName}</div>
                    <div style="font-size:12px; color:#aaa;">Cost: ${costStr}</div>
                </div>
                <button class="nav-btn" ${canAfford ? '' : 'disabled'} style="background:${canAfford ? 'var(--primary)' : '#555'};" 
                    onclick="closeModal(); performEvolution('${targetName}', ${JSON.stringify(cost).replace(/"/g, '&quot;')})">EVOLVE</button>
            </div>
        `;
    });
    
    html += `</div>`;
    modalBody.innerHTML = html;
    document.getElementById('modal-overlay').style.display = 'flex';
}

function createUnitCard(unit, isClickable, showEquippedBadge = true, slotIndex = -1) {
    const db = getUnitDb(unit.dbId);
    const isEquipped = player.team.includes(unit.uid);
    const div = document.createElement('div');
    div.className = `unit-card card-${db.rarity.toLowerCase()}`;
    div.id = `card-${unit.uid}`;
    if (isEquipped && showEquippedBadge) div.classList.add('equipped');
    if (unit.locked) div.classList.add('locked');
    if ((unit.stars || 0) >= 5) div.classList.add('ascended');
    
    // Check for an equipped skin if a slotIndex is provided
    let finalImageSrc = db.image;
    if (slotIndex !== -1) {
        const skinId = player.skinTeam[slotIndex];
        if (skinId) {
            const skinData = ITEMS_DB.find(i => i.id === skinId);
            if (skinData && skinTargetsUnit(skinData, db.id)) {
                finalImageSrc = skinData.skinImage;
            }
        }
    }
    
    const hidden = isSpoiled(db);
    if (hidden) finalImageSrc = null;

    let displayContent = `<div class="unit-img">${sIcon(db)}</div>`;
    if (hidden) {
        displayContent = `<div class="unit-img spoiler-plate" style="border-radius:50%;">${SPOILER_ICON}</div>`;
    } else if (finalImageSrc) {
        // Fall back to the emoji icon if the art file is missing
        displayContent = `<img src="${finalImageSrc}" class="unit-img" style="object-fit:cover; border-radius:50%;" onerror="this.onerror=null; this.style.display='none'; this.insertAdjacentHTML('afterend','<div class=&quot;unit-img&quot;>${db.icon}</div>')">`;
    }

    div.innerHTML = `
        ${showEquippedBadge ? '<div class="equipped-badge">IN TEAM</div>' : ''}
        <div class="lock-icon">🔒</div>
        <div class="stat-grade">${unit.grade}</div>
        <div class="lvl-badge">Lvl ${unit.level}</div>
        ${displayContent}
        <div class="unit-name ${hidden ? 'spoiler-name' : ''}" ${(!hidden && db.gradient) ? `style="${unitNameStyle(db)}"` : ''}>${sName(db)}</div>
        <div class="unit-trait-label" style="font-size:10px; color:var(--text-muted);">${(() => {
            const tn = getTraitNames(unit);
            if (!tn.length) return "No Trait";
            return tn.length === 1 ? tn[0] : `${tn[0]} +${tn.length - 1}`;
        })()}</div>
        ${((unit.stars || 0) > 0 || (unit.redStars || 0) > 0) ? `<div class="card-stars"><span style="color:#f5a623;">★x${Math.min(5, unit.stars || 0)}</span>${(unit.redStars || 0) > 0 ? `<span style="color:#e74c3c;"> ★x${Math.min(10, unit.redStars || 0)}</span>` : ''}</div>` : ''}
    `;
    
    // Double click to lock
    div.ondblclick = (e) => {
        e.stopPropagation();
        e.preventDefault();
        toggleUnitLock(unit);
    };

    return div;
}

function showItemIndexDetail(id) {
    const item = ITEMS_DB.find(i => i.id === id);
    if (!item) return;
    const color = RARITY_COLORS[item.rarity] || 'var(--border-strong)';
    const have = (player.items || {})[id] || 0;
    const recipe = CRAFTING_RECIPES.find(r => r.id === id);

    // Each ingredient shows how many you have against how many the recipe needs.
    let recipeHtml = '';
    if (recipe) {
        recipeHtml = `<div class="ui-sect">Crafting recipe</div><div class="ix-list">${Object.entries(recipe.requirements).map(([itemId, need]) => {
            const req = ITEMS_DB.find(i => i.id === itemId);
            const got = (player.items || {})[itemId] || 0;
            return `<button class="ix-row" style="--c:${got >= need ? '#34d17a' : '#ef4b4b'};" onclick="${ixCall('showItemIndexDetail', itemId)}">
                ${req && req.img ? `<img src="${req.img}" alt="" style="width:26px; height:26px; object-fit:contain;">` : `<span>${(req && req.icon) || '❓'}</span>`}
                <span class="nm" style="color:var(--text-main);">${req ? req.name : itemId}</span>
                <span class="end" style="color:${got >= need ? '#34d17a' : '#ff8080'}; font-weight:800;">${formatNum(got)} / ${need}</span>
            </button>`;
        }).join('')}</div>`;
    }
    renderIndexSheet('items', [{ label: 'Items', key: 'items' }, { label: item.name }], `
        <div class="ix-detail wide-side">
            <div class="ix-col">
                ${ixHeroHTML({ color, art: item.img ? `<img src="${item.img}" alt="">` : `<span style="font-size:40px;">${item.icon || '❓'}</span>`,
                    tag: `${item.rarity ? item.rarity + ' · ' : ''}${item.type}`, name: item.name, sub: have ? `You have ${formatNum(have)}` : 'You have none' })}
                <p class="ix-prose">${item.desc}</p>
                ${recipeHtml}
            </div>
            <div class="ix-col">${obtainmentHTML(getItemObtainment(id)) || '<div class="ui-empty">No listed source.</div>'}</div>
        </div>`, indexBack('items'));
}

// skin.targetUnitId may be a single unit id (legacy) or an array of ids for
// skins shared across a line of units (e.g. one skin usable on multiple forms).
function skinTargetsUnit(skin, unitDbId) {
    return Array.isArray(skin.targetUnitId) ? skin.targetUnitId.includes(unitDbId) : skin.targetUnitId === unitDbId;
}

function createSkinCard(skin, isEquipped = false) {
    const div = document.createElement('div');
    div.className = `unit-card`;
    if (isEquipped) div.classList.add('equipped');
    div.style.border = '2px solid #7f8c8d';
    const targetIds = Array.isArray(skin.targetUnitId) ? skin.targetUnitId : [skin.targetUnitId];
    const targetNames = targetIds.map(id => getUnitDb(id).name).join(' / ');
    div.innerHTML = `
        <div class="equipped-badge">EQUIPPED</div>
        <img src="${skin.img}" class="unit-img" style="width:50px; height:50px; object-fit:contain; border-radius:8px;">
        <div class="unit-name" style="font-size:11px;">${skin.name}</div>
        <div style="font-size:9px; color:#888; text-align:center; margin-top:2px;">${targetNames}</div>
    `;
    return div;
}

function equipSkin(itemId) {
    if (selectedTeamSlot === -1) return showNotification("Select a unit slot first.", 'error');
    
    const skin = ITEMS_DB.find(i => i.id === itemId);
    const unitUid = player.team[selectedTeamSlot];
    if (!unitUid) return showNotification("No unit in this slot to apply a skin to.", 'error');

    const unit = player.inventory.find(u => u.uid === unitUid);
    if (!skinTargetsUnit(skin, unit.dbId)) {
        const targetIds = Array.isArray(skin.targetUnitId) ? skin.targetUnitId : [skin.targetUnitId];
        const targetNames = targetIds.map(id => getUnitDb(id).name).join(' / ');
        return showNotification(`This skin is for ${targetNames}.`, 'error');
    }

    player.skinTeam[selectedTeamSlot] = itemId;
    selectedTeamSlot = -1;
    unlockAchievement('gen_first_skin');
    saveGame();
    renderTeamScreen();
}

function unequipSkin(slotIndex) {
    player.skinTeam[slotIndex] = null;
    saveGame();
    renderTeamScreen();
}

function populateDefaultSpeedSetting() {
    const speedSelect = document.getElementById('setting-defaultspeed');
    if (!speedSelect) return;
    speedSelect.innerHTML = '';
    gameEngine.speedOptions.forEach(speed => {
        const option = document.createElement('option');
        option.value = speed;
        option.innerText = `${speed}x`;
        speedSelect.appendChild(option);
    });
    // Clamp saved default speed into the new (capped) range for older saves
    const maxSpeed = gameEngine.speedOptions[gameEngine.speedOptions.length - 1];
    if (!gameEngine.speedOptions.includes(player.settings.defaultSpeed)) {
        player.settings.defaultSpeed = Math.min(player.settings.defaultSpeed || 1, maxSpeed);
        if (!gameEngine.speedOptions.includes(player.settings.defaultSpeed)) player.settings.defaultSpeed = maxSpeed;
    }
    // Set the dropdown's value to the saved setting
    speedSelect.value = player.settings.defaultSpeed;
}

function initGlossaryTooltip() {
    const tooltip = document.getElementById('glossary-tooltip');
    if (!tooltip) return;
    const catEl = tooltip.querySelector('.glossary-tooltip-cat');
    const titleEl = tooltip.querySelector('.glossary-tooltip-title');
    const descEl = tooltip.querySelector('.glossary-tooltip-desc');
    const notesEl = tooltip.querySelector('.glossary-tooltip-notes');
    let activeTerm = null;

    function positionTooltip(x, y) {
        const pad = 14;
        const rect = tooltip.getBoundingClientRect();
        let left = x + pad;
        let top = y + pad;
        if (left + rect.width > window.innerWidth - 10) left = x - rect.width - pad;
        if (top + rect.height > window.innerHeight - 10) top = y - rect.height - pad;
        tooltip.style.left = `${Math.max(10, left)}px`;
        tooltip.style.top = `${Math.max(10, top)}px`;
    }

    document.addEventListener('mouseover', (e) => {
        const term = e.target.closest('.glossary-term');
        if (!term || term === activeTerm) return;
        activeTerm = term;
        catEl.innerText = term.dataset.cat || '';
        titleEl.innerText = term.dataset.title || '';
        titleEl.style.color = term.dataset.color || 'white';
        descEl.innerText = term.dataset.desc || '';
        notesEl.innerText = term.dataset.notes || '';
        tooltip.style.display = 'block';
        positionTooltip(e.clientX, e.clientY);
    });

    document.addEventListener('mousemove', (e) => {
        if (activeTerm) positionTooltip(e.clientX, e.clientY);
    });

    document.addEventListener('mouseout', (e) => {
        if (!activeTerm || e.target !== activeTerm) return;
        if (e.relatedTarget && activeTerm.contains(e.relatedTarget)) return;
        tooltip.style.display = 'none';
        activeTerm = null;
    });
}

/* ================= NPC DIALOGUE SYSTEM (Clippy tutorial / Urahara shop) ================= */
const NPC = {
    CLIPPY:  { name: "Clippy", avatar: "📎", img: "img/npc/clippy.png" },
    URAHARA: { name: "Urahara", avatar: "🎩", img: "img/npc/urahara.png" }
};

let _dlgQueue = [], _dlgIdx = 0, _dlgOnDone = null;

// steps: [{ npc, text, action? }], action() runs when the step is shown (e.g. switch a tab).
function showDialogue(steps, onDone) {
    _dlgQueue = steps || [];
    _dlgIdx = 0;
    _dlgOnDone = onDone || null;
    if (!_dlgQueue.length) { if (onDone) onDone(); return; }
    document.getElementById('dialogue-overlay').style.display = 'flex';
    renderDialogueStep();
}
function renderDialogueStep() {
    const step = _dlgQueue[_dlgIdx];
    if (!step) return endDialogue(true);
    if (typeof step.action === 'function') { try { step.action(); } catch (e) { console.warn('dialogue action failed', e); } }
    const npc = step.npc || NPC.CLIPPY;
    const av = document.getElementById('dialogue-avatar');
    // Use the NPC's image if present; fall back to the emoji if it fails to load.
    av.innerHTML = npc.img
        ? `<img src="${npc.img}" alt="" onerror="this.onerror=null;this.parentElement.textContent='${npc.avatar || '❓'}'">`
        : (npc.avatar || '❓');
    document.getElementById('dialogue-nameplate').innerText = npc.name || '';
    document.getElementById('dialogue-text').innerText = step.text || '';
    document.getElementById('dialogue-next').innerText = (_dlgIdx >= _dlgQueue.length - 1) ? 'Done ✓' : 'Next ▶';
    // Hide Skip on a single-step (greeting) dialogue.
    document.getElementById('dialogue-skip').style.display = _dlgQueue.length > 1 ? '' : 'none';
    // A step that names a target is finished by tapping that thing, not by pressing Next.
    setDialoguePointer(step.target || null, step.hint);
    /* A step can offer CHOICES instead of Next. Each choice may run `onPick()` and may carry
       `then`, a list of steps that replaces everything after this one, which is how a yes/no
       branches into two different sign-offs. */
    const choicesEl = document.getElementById('dialogue-choices');
    if (Array.isArray(step.choices) && step.choices.length) {
        choicesEl.innerHTML = step.choices.map((c, i) =>
            `<button class="dlg-choice ${i === 0 ? 'primary' : ''}" onclick="dialogueChoice(${i})">${c.label}</button>`).join('');
        choicesEl.style.display = 'flex';
        document.getElementById('dialogue-next').style.display = 'none';
        document.getElementById('dialogue-skip').style.display = 'none';
    } else {
        choicesEl.style.display = 'none';
        choicesEl.innerHTML = '';
    }
}
function dialogueChoice(i) {
    const step = _dlgQueue[_dlgIdx];
    const c = step && step.choices && step.choices[i];
    if (!c) return;
    if (typeof c.onPick === 'function') { try { c.onPick(); } catch (e) { console.warn('dialogue choice failed', e); } }
    if (Array.isArray(c.then)) _dlgQueue = _dlgQueue.slice(0, _dlgIdx + 1).concat(c.then);
    dialogueNext();
}

/* ================= TUTORIAL POINTER =================
   A dialogue step can carry a `target` CSS selector. While that step is up, a ring and a bouncing
   hand sit on the element and everything except it (and the dialogue panel) stops taking clicks,
   so the player drives the tour themselves instead of reading past it. */
let _dlgPointSel = null, _dlgPointRaf = 0, _dlgPointSince = 0;

function placeTutorialPointer(el) {
    const spot = document.getElementById('tutorial-spot');
    const arrow = document.getElementById('tutorial-arrow');
    const r = el.getBoundingClientRect();
    const pad = 6;
    spot.style.display = 'block';
    spot.style.left = (r.left - pad) + 'px';
    spot.style.top = (r.top - pad) + 'px';
    spot.style.width = (r.width + pad * 2) + 'px';
    spot.style.height = (r.height + pad * 2) + 'px';
    // Point down at it when there's headroom, up at it when it's near the top of the screen.
    const fromAbove = r.top > 90;
    arrow.style.display = 'block';
    arrow.innerText = fromAbove ? '👇' : '👆';
    arrow.style.left = (r.left + r.width / 2 - 16) + 'px';
    arrow.style.top = (fromAbove ? r.top - 46 : r.bottom + 10) + 'px';
}

function setDialoguePointer(selector, hint) {
    const spot = document.getElementById('tutorial-spot');
    const arrow = document.getElementById('tutorial-arrow');
    const overlay = document.getElementById('dialogue-overlay');
    const hintEl = document.getElementById('dialogue-hint');
    const nextBtn = document.getElementById('dialogue-next');

    if (_dlgPointRaf) { cancelAnimationFrame(_dlgPointRaf); _dlgPointRaf = 0; }
    _dlgPointSel = selector;

    if (!selector) {
        spot.style.display = 'none';
        arrow.style.display = 'none';
        hintEl.style.display = 'none';
        nextBtn.style.display = '';
        overlay.classList.remove('dlg-pointing');
        return;
    }

    overlay.classList.add('dlg-pointing');
    hintEl.innerText = hint || 'Tap the highlighted button to continue';
    hintEl.style.display = '';
    nextBtn.style.display = 'none';
    _dlgPointSince = Date.now();

    /* Targets move: the phone re-centres when it opens, screens scroll, the header reflows. Rather
       than measuring once, follow the element. It may not exist yet either (a step can open the
       phone on a short delay), so keep looking, and hand back the Next button if it never shows. */
    const track = () => {
        if (_dlgPointSel !== selector) return;
        const el = document.querySelector(selector);
        if (el) {
            placeTutorialPointer(el);
        } else {
            spot.style.display = 'none';
            arrow.style.display = 'none';
            if (Date.now() - _dlgPointSince > 4000) nextBtn.style.display = '';
        }
        _dlgPointRaf = requestAnimationFrame(track);
    };
    track();
}

/* Tapping the highlighted thing advances the tour; taps anywhere else are swallowed so a stray
   click can't strand the player halfway through. The dialogue panel keeps working for Skip. */
document.addEventListener('click', e => {
    if (!_dlgPointSel) return;
    if (e.target.closest('#dialogue-panel')) return;
    if (e.target.closest(_dlgPointSel)) {
        setDialoguePointer(null);
        setTimeout(dialogueNext, 0);   // let the button's own handler run first
        return;
    }
    e.preventDefault();
    e.stopPropagation();
}, true);
function dialogueNext() {
    _dlgIdx++;
    if (_dlgIdx >= _dlgQueue.length) return endDialogue(true);
    renderDialogueStep();
}
function skipDialogue() { endDialogue(true); }   // jump to the end of the sequence
function endDialogue(runOnDone) {
    setDialoguePointer(null);
    document.getElementById('dialogue-overlay').style.display = 'none';
    const cb = _dlgOnDone;
    _dlgQueue = []; _dlgIdx = 0; _dlgOnDone = null;
    if (runOnDone && cb) cb();
}

/* ================= CLIPPY FIRST-LAUNCH TUTORIAL ================= */
/* The tour is driven by the player, not by the Next button: nearly every step highlights a real
   button and waits for it to be tapped, so by the end they have opened the phone and every menu
   themselves. `openLater` gives them a beat to actually look at the screen they just opened before
   the phone slides back over it. */
function startTutorial() {
    /* Each step opens a menu for real, which goes around the phone's mid-match lock. Replaying the
       tour during a run would therefore drag you out of the match one screen at a time, so it is
       refused outright while a match is live. */
    if (isInMatch()) {
        return showNotification("Finish or leave your match first, the tutorial visits every menu.", 'error');
    }
    const c = NPC.CLIPPY;
    const app = tab => `.phone-app[data-app="${tab}"]`;
    // Reopen the phone a moment later, so the menu that was just opened gets a look-in first.
    const openLater = () => setTimeout(() => { if (_dlgPointSel) openPhone(); }, 900);
    const tap = name => `Tap ${name} on the phone`;

    const steps = [
        { npc: c, text: "Hi there! I'm Clippy, your guide. 📎 Welcome to Anime Ascenders! I'll walk you through every menu, and you'll be doing the tapping. Hit Next!", action: () => switchTab('lobby') },
        { npc: c, text: "Everything in this game lives on your phone. Give the 📱 Menu button in the top-right a tap to open it.",
          target: '.phone-launch-btn', hint: "Tap 📱 Menu in the header" },
        { npc: c, text: "There they are, every menu is an app. Start with the LOBBY, where you pick a game mode: Story, Raids, Infinite, Challenges, Looping Rooms, and limited-time Events.",
          target: app('lobby'), hint: tap('Lobby') },
        { npc: c, text: "TEAM is where you build your squad. Equip up to 5 units, give them Equipment and Pets, and Fuse certain units together. Go take a look!",
          action: openLater, target: app('team'), hint: tap('Team') },
        { npc: c, text: "SUMMON spends 💎 Gems on the banners to pull new units and equipment. Keep an eye on your pity counter!",
          action: openLater, target: app('summon'), hint: tap('Summon') },
        { npc: c, text: "UPGRADE is where a unit Evolves, Rerolls its Trait, or Ascends using duplicate copies for permanent stat boosts.",
          action: openLater, target: app('upgrade'), hint: tap('Upgrade') },
        { npc: c, text: "INVENTORY holds everything you own that isn't a unit: potions, Portals, Capsules, Skins and Totems.",
          action: openLater, target: app('inventory'), hint: tap('Inventory') },
        { npc: c, text: "CRAFTING turns materials into gear and special items. Worth checking whenever a stage drops something new.",
          action: openLater, target: app('crafting') , hint: tap('Crafting') },
        { npc: c, text: "The SHOP! My pal Urahara stocks rotating goods for Gems, and there's a 7-day login calendar of free rewards. Don't miss it.",
          action: openLater, target: app('shop'), hint: tap('Shop') },
        { npc: c, text: "QUESTS pay out for objectives you were going to do anyway. Quick, Daily, and the long Ascender chains.",
          action: openLater, target: app('quests'), hint: tap('Quests') },
        { npc: c, text: "The TIME CHAMBER auto-plays a stage you've already cleared in the background, farming its rewards while you're away.",
          action: openLater, target: app('afk'), hint: tap('Time Chamber') },
        { npc: c, text: "ACHIEVEMENTS tracks the milestones you hit along the way, and hands out Gems for them.",
          action: openLater, target: app('achievements'), hint: tap('Achievements') },
        { npc: c, text: "SETTINGS has your options, code redemption, player stats, and the button that replays this tour.",
          action: openLater, target: app('settings'), hint: tap('Settings') },
        { npc: c, text: "Last one: the GAMES folder. The old minigames all live in here if you ever want a break.",
          action: openLater, target: app('games'), hint: tap('Games') },
        { npc: c, text: "And that's everything! Tap 📱 Menu any time to jump around. You're free to play however you like now, good luck, Ascender! 🌟",
          action: () => minigameSystem.close() }
    ];
    showDialogue(steps, () => {
        player.tutorialDone = true;
        saveGame();
        minigameSystem.close();
        // Skipped or finished, either way sign off by showing where the replay button lives.
        switchTab('settings');
        showNotification("Want another look? Replay the tutorial from Settings any time.", 'info');
        highlightReplayTutorial();
        // First time through, Clippy follows up with the one-time feedback-form offer.
        setTimeout(maybeOfferFeedbackForm, 1500);
    });
}

/* ================= ONE-TIME FEEDBACK ASK =================
   Clippy offers the update feedback form exactly once per save: right after the tutorial for a new
   player, or on the next launch for anyone who already finished it. Either answer marks it seen,
   and both sign-offs point at Settings → Submit Feedback so the form is never lost. It waits out a
   live match rather than interrupting one; the next launch picks it up. */
function maybeOfferFeedbackForm() {
    if (player.feedbackPromptSeen) return;
    if (isInMatch() || _dlgQueue.length) return;
    player.feedbackPromptSeen = true;
    saveGame();
    const c = NPC.CLIPPY;
    showDialogue([{
        npc: c,
        text: "One more thing! v1.3 'New Year, New Me' is the biggest update this game has ever had, and I'd love to know how it's treating you. Fancy filling out a quick feedback form on the update so far?",
        choices: [
            { label: "Sure, open the form 📝", onPick: () => openFeedbackForm(),
              then: [{ npc: c, text: "Thank you! The form opened in a new tab. If you ever want it again it lives in Settings → Submit Feedback. I won't ask again, promise. 📎" }] },
            { label: "Maybe later",
              then: [{ npc: c, text: "No problem! If you change your mind, the form is in Settings → Submit Feedback any time. I won't bring it up again. 📎" }] }
        ]
    }]);
}

/* Settings: a section sidebar and a search box, built around the existing section cards so no
   setting's markup or id moves. Danger Zone sits apart at the bottom of the sidebar. */
let settingsSection = null;
function initSettingsLayout() {
    const cont = document.querySelector('#screen-settings .settings-container');
    if (!cont || cont.dataset.layout) return;
    cont.dataset.layout = '1';
    const cards = [...cont.querySelectorAll(':scope > .section-card')];
    if (!cards.length) return;
    const nav = document.createElement('nav');
    nav.className = 'settings-nav';
    const main = document.createElement('div');
    main.className = 'settings-main';
    const search = document.createElement('div');
    search.className = 'settings-search';
    search.innerHTML = '<input type="search" id="settings-search" placeholder="Search settings" aria-label="Search settings">';
    main.appendChild(search);
    const ret = document.getElementById('return-to-match-btn');
    if (ret) main.appendChild(ret);
    cards.forEach((card, i) => {
        const head = card.querySelector('.section-head');
        let name = 'Section ' + (i + 1);
        if (head) { const h = head.cloneNode(true); h.querySelectorAll('.sec-icon').forEach(x => x.remove()); name = h.textContent.trim(); }
        card.dataset.section = name;
        const b = document.createElement('button');
        b.className = 'settings-nav-btn' + (/danger/i.test(name) ? ' danger' : '');
        b.textContent = name;
        b.dataset.section = name;
        b.onclick = () => { document.getElementById('settings-search').value = ''; showSettingsSection(name); };
        nav.appendChild(b);
        main.appendChild(card);
    });
    cont.appendChild(nav);
    cont.appendChild(main);
    cont.classList.add('with-nav');
    document.getElementById('settings-search').addEventListener('input', e => filterSettings(e.target.value));
    showSettingsSection(cards[0].dataset.section);
}
function showSettingsSection(name) {
    settingsSection = name;
    document.querySelectorAll('#screen-settings .settings-main > .section-card').forEach(c => {
        c.style.display = c.dataset.section === name ? '' : 'none';
        c.querySelectorAll('.setting-row').forEach(r => r.style.display = '');
    });
    document.querySelectorAll('#screen-settings .settings-nav-btn').forEach(b => b.classList.toggle('on', b.dataset.section === name));
}
function filterSettings(q) {
    q = (q || '').trim().toLowerCase();
    if (!q) return showSettingsSection(settingsSection);
    document.querySelectorAll('#screen-settings .settings-nav-btn').forEach(b => b.classList.remove('on'));
    document.querySelectorAll('#screen-settings .settings-main > .section-card').forEach(c => {
        const rows = [...c.querySelectorAll('.setting-row')];
        const sectionHit = c.dataset.section.toLowerCase().includes(q);
        let any = sectionHit;
        rows.forEach(r => { const hit = sectionHit || r.textContent.toLowerCase().includes(q); r.style.display = hit ? '' : 'none'; if (hit) any = true; });
        c.style.display = any ? '' : 'none';
    });
}
// Make sure a control inside Settings is on screen (its section shown), e.g. for the tutorial arrow.
function revealSetting(el) {
    const card = el && el.closest('.section-card');
    if (card && card.dataset.section) showSettingsSection(card.dataset.section);
}

/* Park the pointer on the Settings replay button for a few seconds once the tour ends, so nobody
   has to hunt for it later. Purely cosmetic, it takes no clicks and blocks nothing. */
function highlightReplayTutorial() {
    revealSetting(document.getElementById('settings-replay-tutorial'));
    const btn = document.getElementById('settings-replay-tutorial');
    if (!btn) return;
    setTimeout(() => {
        const spot = document.getElementById('tutorial-spot');
        const arrow = document.getElementById('tutorial-arrow');
        let frames = 0, raf = 0;
        const tick = () => {
            if (_dlgPointSel || frames++ > 60 * 6) {   // a new dialogue wins, otherwise ~6s
                cancelAnimationFrame(raf);
                spot.style.display = 'none';
                arrow.style.display = 'none';
                return;
            }
            placeTutorialPointer(btn);
            raf = requestAnimationFrame(tick);
        };
        tick();
    }, 250);
}

/* ================= SHOP (Urahara's rotating merchant) ================= */
const SHOP_REFRESH_MS = 2 * 60 * 60 * 1000; // 2 hours
const _pick = a => a[Math.floor(Math.random() * a.length)];

const SHOP_GREETINGS = [
    "Welcome, welcome~ Take your time browsing.",
    "Ah, a customer! Everything's fairly priced... mostly.",
    "Fresh stock, just for you. Don't be shy!",
    "Kisuke Urahara, at your service. Gems only, please~",
    "See anything you like? Sales help keep the lights on!"
];

// Units the player can currently buy from the Randomized section: only those that DROP from a
// story/raid stage act the player has already cleared. Scans every map's actRewards for
// { type:'unit' } entries and keeps the ones whose act <= the player's progress on that map.
function getClearedStageUnitIds() {
    const ids = new Set();
    const scan = (maps, progressMap) => {
        for (const key in maps) {
            const cleared = (progressMap[key] || 0);
            const rewards = maps[key].actRewards || {};
            for (const actStr in rewards) {
                if (Number(actStr) > cleared) continue;
                (rewards[actStr] || []).forEach(r => { if (r.type === 'unit' && r.id != null) ids.add(r.id); });
            }
        }
    };
    scan(MAPS, player.storyProgress || {});
    scan(RAID_MAPS, player.raidProgress || {});
    return ids;
}

// Urahara (Shop Keeper), "Friendly Discount": owning him takes 20% off everything OUTSIDE the
// Randomized section. Returns the price multiplier (1.0 or 0.8). Defensive so it works before the
// unit exists in the DB.
function ownsUrahara() {
    const db = (typeof getUnitDbByName === 'function') && getUnitDbByName("Urahara (Shop Keeper)");
    if (!db) return false;
    return player.inventory.some(u => u.dbId === db.id);
}
function shopGuaranteedMult() { return ownsUrahara() ? 0.8 : 1.0; }
// Guaranteed sections carry a +20% markup over base so the Randomized section stays the value play.
const SHOP_GUARANTEED_MARKUP = 1.20;
function guaranteedListPrice(base) { return Math.round(base * SHOP_GUARANTEED_MARKUP); }                       // sticker price (with markup)
function guaranteedFinalPrice(base) { return Math.round(base * SHOP_GUARANTEED_MARKUP * shopGuaranteedMult()); } // after Urahara's discount

// Per-cycle purchase counts (reset when the shop refreshes). Keyed by the helpers below.
function shopBought() { if (!player.shop.guaranteedBought) player.shop.guaranteedBought = {}; return player.shop.guaranteedBought; }
function shopRemaining(key, limit) { return Math.max(0, limit - (shopBought()[key] || 0)); }

// Always-available "guaranteed but expensive" catalogs (do not rotate; limited buys per cycle).
const SHOP_GUARANTEED_SHARDS = [
    { rarity: 'Rare',      amount: 30, price: 600,   limit: 3 },
    { rarity: 'Epic',      amount: 20, price: 1200,  limit: 3 },
    { rarity: 'Legendary', amount: 12, price: 2200,  limit: 3 },
    { rarity: 'Mythic',    amount: 6,  price: 4800,  limit: 2 },
    { rarity: 'Celestial', amount: 2,  price: 11000, limit: 1 }
];
const SHOP_GUARANTEED_CONSUMABLES = [
    { kind: 'potion', id: 'banner_luck_potion', price: 1000, limit: 3 },
    { kind: 'potion', id: 'trait_luck_potion',  price: 1000, limit: 3 },
    { kind: 'potion', id: 'super_lucky_potion', price: 2200, limit: 2 },
    { kind: 'reroll', amount: 10,               price: 1000, limit: 3 },
    { kind: 'item',   id: 'halloween_capsule',  price: 2500, limit: 3 }   // v1.4: Summer Capsules retired
];
const SHOP_SKIN_LIMIT = 1;

// Build a fresh set of ~5 random offers from the chosen categories.
function generateShopStock() {
    const potions = ['banner_luck_potion', 'trait_luck_potion', 'super_lucky_potion'];
    const skins = ITEMS_DB.filter(i => i.type === 'Skin');
    const rarities = ['Rare', 'Epic', 'Legendary', 'Mythic', 'Celestial'];
    const shardPrice = { Rare: 300, Epic: 600, Legendary: 1000, Mythic: 2200, Celestial: 5000 };
    const shardAmt   = { Rare: 30, Epic: 20, Legendary: 12, Mythic: 6, Celestial: 2 };

    const makers = [
        () => { const pid = _pick(potions); const it = ITEMS_DB.find(x => x.id === pid); return { kind: 'potion', id: it.id, name: it.name, img: it.img, icon: '🧪', price: 500, qty: 1 }; },
        () => ({ kind: 'reroll', name: 'Trait Reroll Shards ×10', icon: '✨', amount: 10, price: 500, qty: 1 }),
        () => { const r = _pick(rarities); return { kind: 'shards', rarity: r, amount: shardAmt[r], name: `${r} Spirit Shards ×${shardAmt[r]}`, icon: '🔮', price: shardPrice[r], qty: 1 }; },
        () => { if (!skins.length) return null; const s = _pick(skins); return { kind: 'skin', id: s.id, name: s.name, img: s.img, icon: '🎭', price: 3000, qty: 1 }; },
        () => {
            if (Math.random() < 0.6) {
                // Only units that DROP from a stage the player has already cleared can appear here.
                const clearedIds = getClearedStageUnitIds();
                const pool = UNITS_DB.filter(u => clearedIds.has(u.id) && !u.isSummonOnly && !u.isFusionOnly);
                if (!pool.length) return null;
                const u = _pick(pool);
                const price = u.rarity === 'Celestial' ? 12000 : (u.rarity === 'Mythic' ? 6000 : (u.rarity === 'Legendary' ? 3000 : 1500));
                return { kind: 'unit', id: u.id, name: u.name, img: u.image, icon: u.icon, price, qty: 1 };
            }
            const e = _pick(EQUIPMENT_DB);
            return { kind: 'equip', id: e.id, name: e.name, img: e.image, icon: e.icon, price: 2500, qty: 1 };
        }
    ];

    const offers = [];
    let attempts = 0;
    while (offers.length < 5 && attempts < 50) {
        attempts++;
        const o = makers[Math.floor(Math.random() * makers.length)]();
        if (!o || offers.some(x => x.name === o.name)) continue;
        o.sold = false;
        offers.push(o);
    }
    player.shop.stock = offers;
    player.shop.refreshTime = Date.now() + SHOP_REFRESH_MS;
    player.shop.guaranteedBought = {}; // reset guaranteed-section purchase limits each cycle
    saveGame();
}

// Which shop section is showing. 'halloween' means the event shop is open.
let shopTab = 'stock';
function setShopTab(t) {
    if (t === 'halloween') { if (!_halloweenShopOpen) toggleHalloweenShop(); return; }
    shopTab = t;
    if (_halloweenShopOpen) { toggleHalloweenShop(); return; }   // renderShop() re-applies the tabs
    applyShopTabs();
}
function applyShopTabs() {
    const hw = EVENTS_DB.find(e => e.id === 'halloween' && isEventActive(e));
    const evBtn = document.querySelector('#shop-tabs [data-shop-tab="halloween"]');
    if (evBtn) evBtn.style.display = hw ? '' : 'none';
    const active = _halloweenShopOpen ? 'halloween' : shopTab;
    document.querySelectorAll('#shop-tabs .seg-btn').forEach(b => b.classList.toggle('on', b.dataset.shopTab === active));
    document.querySelectorAll('#urahara-shop-sections [data-shop-sec]').forEach(s => { s.style.display = s.dataset.shopSec === shopTab ? '' : 'none'; });
}
// Price button for a gem-priced card: shows how far short you are instead of just greying out.
function gemBuyBtn(price, onclick, labelHtml) {
    const short = price - player.gems;
    if (short > 0) return `<button class="shop-buy-btn cant" disabled>${labelHtml || (icon('gem', 'ico-sm') + ' ' + formatNum(price))}</button><div class="shop-short">${formatNum(short)} short</div>`;
    return `<button class="shop-buy-btn" onclick="${onclick}">${labelHtml || (icon('gem', 'ico-sm') + ' ' + formatNum(price))}</button>`;
}

function renderShop() {
    // Refresh stock if the timer elapsed or there's none yet.
    if (!player.shop.stock || !player.shop.stock.length || Date.now() >= (player.shop.refreshTime || 0)) {
        generateShopStock();
    }

    /* The Christmas shop takes over the whole screen while it's open, so the button, the banner
       and which set of sections is shown all swap together. */
    const hwEvent = EVENTS_DB.find(e => e.id === 'halloween' && isEventActive(e));
    if (!hwEvent) _halloweenShopOpen = false;          // event over: always back to Urahara
    const hwBtn = document.getElementById('halloween-shop-btn');
    if (hwBtn) {
        hwBtn.style.display = hwEvent ? 'block' : 'none';
        hwBtn.classList.toggle('open', _halloweenShopOpen);
        hwBtn.innerHTML = _halloweenShopOpen
            ? `↩ Back to Urahara's Shop`
            : `🎄 Christmas Shop <small>Spend your Candy Canes on event stock</small>`;
    }
    document.getElementById('halloween-shop').style.display = _halloweenShopOpen ? 'flex' : 'none';
    document.getElementById('urahara-shop-sections').style.display = _halloweenShopOpen ? 'none' : 'contents';
    document.getElementById('shop-npc-banner').classList.toggle('halloween', _halloweenShopOpen);
    document.getElementById('shop-npc-name').innerText = _halloweenShopOpen ? "The Christmas Shop" : "Urahara's Shop";
    document.getElementById('shop-npc-avatar').innerHTML = _halloweenShopOpen
        ? '🎄'
        : `<img src="img/npc/urahara.png" alt="" onerror="this.onerror=null;this.parentElement.textContent='🎩'">`;

    if (_halloweenShopOpen) {
        document.getElementById('shop-greeting').innerText = _pick(HALLOWEEN_SHOP_GREETINGS);
        renderHalloweenShop();
        renderDailyLogin();
        updateShopTimer();
        applyShopTabs();
        return;
    }
    document.getElementById('shop-greeting').innerText = _pick(SHOP_GREETINGS);

    // Discount note in the Guaranteed Shards header
    const discNote = document.getElementById('shop-discount-note');
    if (discNote) discNote.innerText = ownsUrahara() ? "Urahara's Friendly Discount: −20% on all guaranteed sections!" : "Guaranteed stock, pricey but always available.";

    // --- Randomized (rotating, index-based stock) ---
    document.getElementById('shop-stock-grid').innerHTML = player.shop.stock.map((o, i) => {
        const btn = o.sold
            ? `<button class="shop-buy-btn" disabled>SOLD OUT</button>`
            : gemBuyBtn(o.price, `buyShopItem(${i})`);
        return shopCardHtml(o.name, o.img, o.icon, o.sold ? `Sold out` : `${o.qty} left`, btn, o.sold, shopRarityOf(o));
    }).join('');

    // Helper: build a guaranteed-section card with markup pricing + per-cycle purchase limit.
    const guaranteedCard = (name, img, icon, base, limit, key, onclickCall, rarity) => {
        const list = guaranteedListPrice(base);
        const price = guaranteedFinalPrice(base);
        const left = shopRemaining(key, limit);
        const sub = `${left}/${limit} left this cycle`;
        const btn = (left <= 0)
            ? `<button class="shop-buy-btn" disabled>LIMIT REACHED</button>`
            : gemBuyBtn(price, onclickCall, shopPriceHtml(list, price));
        return shopCardHtml(name, img, icon, sub, btn, left <= 0, rarity);
    };

    // --- Guaranteed Shards ---
    document.getElementById('shop-shards-grid').innerHTML = SHOP_GUARANTEED_SHARDS.map((s, i) =>
        guaranteedCard(`${s.rarity} Spirit Shards ×${s.amount}`, null, '🔮', s.price, s.limit, 'shard_' + s.rarity, `buyGuaranteedShard(${i})`, s.rarity)
    ).join('');

    // --- Guaranteed Consumables ---
    document.getElementById('shop-consumables-grid').innerHTML = SHOP_GUARANTEED_CONSUMABLES.map((c, i) => {
        let name, img = null, icon = '🧪';
        if (c.kind === 'reroll') { name = `Trait Reroll Shards ×${c.amount}`; icon = '✨'; }
        else { const it = ITEMS_DB.find(x => x.id === c.id); name = it ? it.name : c.id; img = it ? it.img : null; icon = it ? (it.icon || '🧪') : '🧪'; }
        return guaranteedCard(name, img, icon, c.price, c.limit, 'cons_' + (c.id || c.kind), `buyGuaranteedConsumable(${i})`);
    }).join('');

    // --- Skins (always available, premium) ---
    const SKIN_PRICE = 5000;
    const skins = ITEMS_DB.filter(i => i.type === 'Skin');
    document.getElementById('shop-skins-grid').innerHTML = skins.length ? skins.map(s =>
        guaranteedCard(s.name, s.img, '🎭', SKIN_PRICE, SHOP_SKIN_LIMIT, 'skin_' + s.id, `buyGuaranteedSkin('${s.id}')`, s.rarity)
    ).join('') : `<div style="color:var(--text-muted); padding:12px;">No skins available.</div>`;

    renderDailyLogin();
    updateShopTimer();
    applyShopTabs();
}

// Rarity of a rotating-stock line, for its card frame (units, skins, items; potions have none).
function shopRarityOf(o) {
    if (o.rarity) return o.rarity;
    const it = o.id && ITEMS_DB.find(x => x.id === o.id);
    if (it && it.rarity) return it.rarity;
    const u = o.dbId != null && getUnitDb(o.dbId);
    return u ? u.rarity : null;
}

/* ================= CHRISTMAS SHOP =================
   Same cards and per-cycle limits as Urahara's guaranteed sections, paid for in Candy Canes. Its stock
   lives in HALLOWEEN_SHOP; a section with nothing in it prints its own "not yet" line, so event
   items can be added there as they're built without touching any of this. */
let _halloweenShopOpen = false;
const HALLOWEEN_SHOP_GREETINGS = [
    "Ho ho ho. Everything's wrapped, for a price.",
    "Candy Canes are the only coin I take. Spend them or go earn more.",
    "Everything here goes back under the tree when the event ends.",
    "You survived the mansion for this. Choose well.",
    "Fresh from the workshop~"
];

function toggleHalloweenShop() {
    _halloweenShopOpen = !_halloweenShopOpen;
    renderShop();
    document.getElementById('screen-shop').scrollTop = 0;
}

function candyHeld() { return (player.currencies && player.currencies.candy) || 0; }

// Name / art / icon for one stock line, whatever kind it is.
function halloweenStockInfo(e) {
    if (e.kind === 'reroll') return { name: `Trait Reroll Shards ×${e.amount}`, img: null, icon: '✨' };
    if (e.kind === 'shards') return { name: `${e.rarity} Spirit Shards ×${e.amount}`, img: null, icon: '🔮' };
    if (e.kind === 'equip') { const q = EQUIPMENT_DB.find(x => x.id === e.id) || {}; return { name: q.name || e.id, img: q.image, icon: q.icon || '⚙️' }; }
    if (e.kind === 'unit') { const u = getUnitDb(e.id) || {}; return { name: u.name || e.id, img: u.image, icon: u.icon || '👻' }; }
    const it = ITEMS_DB.find(x => x.id === e.id) || {};
    return { name: it.name || e.id, img: it.img, icon: it.icon || '📦' };
}

/* Ownership caps, on top of the per-restock limit (Dec 13). Equipment is one copy each, and a
   stock line can set `maxOwned` (the Candy Bag: 4 in total). Returns the button text, or ''. */
function halloweenStockCapped(e) {
    if (e.kind === 'equip') return (player.equipmentInventory || []).includes(e.id) ? 'OWNED' : '';
    if (e.maxOwned && e.kind === 'item') return ((player.items || {})[e.id] || 0) >= e.maxOwned ? 'MAX OWNED' : '';
    return '';
}

function renderHalloweenShop() {
    const wrap = document.getElementById('halloween-shop');
    const candy = candyHeld();
    // What you are shopping against belongs ABOVE the things you are shopping for.
    const purse = `<div class="hw-purse">🍬 <b>${candy.toLocaleString()}</b> Candy Canes &nbsp;·&nbsp; <span>Earn more by surviving waves in the Christmas Mansion.</span></div>`;
    wrap.innerHTML = purse + HALLOWEEN_SHOP.map((sec, si) => {
        const body = sec.stock.length
            ? `<div class="shop-stock-grid">${sec.stock.map((e, i) => {
                const info = halloweenStockInfo(e);
                const key = `hw_${sec.id}_${e.id || e.kind + (e.rarity || '')}`;
                const left = shopRemaining(key, e.limit);
                const capped = halloweenStockCapped(e);
                const btn = capped
                    ? `<button class="shop-buy-btn" disabled>${capped}</button>`
                    : left <= 0
                    ? `<button class="shop-buy-btn" disabled>LIMIT REACHED</button>`
                    : `<button class="shop-buy-btn hw" ${candy >= e.price ? '' : 'disabled'} onclick="buyHalloweenItem(${si},${i})">🍬 ${formatNum(e.price)}</button>`;
                return shopCardHtml(info.name, info.img, info.icon, `${left}/${e.limit} left this cycle`, btn, left <= 0);
            }).join('')}</div>`
            : `<div class="hw-empty">${sec.empty || "Nothing in stock."}</div>`;
        return `
            <div class="shop-section">
                <div class="shop-section-head">
                    <h3 class="shop-section-title">${sec.title}</h3>
                    ${sec.note ? `<span class="shop-section-note">${sec.note}</span>` : ''}
                </div>
                ${body}
            </div>`;
    }).join('');
}

function buyHalloweenItem(sectionIdx, itemIdx) {
    const sec = HALLOWEEN_SHOP[sectionIdx];
    const e = sec && sec.stock[itemIdx];
    if (!e) return;
    const key = `hw_${sec.id}_${e.id || e.kind + (e.rarity || '')}`;
    const capped = halloweenStockCapped(e);
    if (capped) return showNotification(capped === 'OWNED' ? "You already own that. You can only hold one." : "You already own as many of those as you can.", 'info');
    if (shopRemaining(key, e.limit) <= 0) return showNotification("Purchase limit reached, resets when the shop restocks.", 'info');
    if (candyHeld() < e.price) return showNotification("Not enough Candy Canes! Survive more waves in the Christmas Mansion.", 'error');

    player.currencies.candy -= e.price;
    const info = halloweenStockInfo(e);
    if (e.kind === 'reroll') player.rerollShards += e.amount;
    else if (e.kind === 'shards') player.shards[e.rarity] = (player.shards[e.rarity] || 0) + e.amount;
    else if (e.kind === 'equip') { if (!player.equipmentInventory.includes(e.id)) player.equipmentInventory.push(e.id); }
    else if (e.kind === 'unit') player.inventory.push(generateUnit(e.id));
    else { if (!player.items) player.items = {}; player.items[e.id] = (player.items[e.id] || 0) + 1; }

    shopBought()[key] = (shopBought()[key] || 0) + 1;
    saveGame(); updateUI(); renderShop();
    showNotification(`Purchased ${info.name} for ${e.price.toLocaleString()} Candy Canes!`, 'success');
}

// Shared shop card markup.
function shopCardHtml(name, img, icon, sub, btnHtml, sold, rarity) {
    const iconHtml = img ? `<img src="${img}" onerror="this.onerror=null;this.replaceWith(document.createTextNode('${icon || '📦'}'))">` : (icon || '📦');
    const rc = rarity && RARITY_COLORS[rarity];
    return `
        <div class="shop-item ${sold ? 'sold' : ''} ${rc ? 'framed' : ''}" ${rc ? `style="--rc:${rc}"` : ''}>
            <div class="shop-item-icon">${iconHtml}</div>
            <div class="shop-item-name">${name}</div>
            <div class="shop-item-qty">${sub}</div>
            ${btnHtml}
        </div>`;
}

// Price label; shows a struck-through original when a discount applies.
function shopPriceHtml(base, actual) {
    if (actual < base) return `<span class="shop-item-price-was">${formatNum(base)}</span> ${icon('gem', 'ico-sm')} ${formatNum(actual)}`;
    return `${icon('gem', 'ico-sm')} ${formatNum(actual)}`;
}

function buyGuaranteedShard(i) {
    const s = SHOP_GUARANTEED_SHARDS[i];
    if (!s) return;
    const key = 'shard_' + s.rarity;
    if (shopRemaining(key, s.limit) <= 0) return showNotification("Purchase limit reached, resets when the shop refreshes.", 'info');
    const price = guaranteedFinalPrice(s.price);
    if (player.gems < price) return showNotification("Not enough Gems!", 'error');
    player.gems -= price;
    player.shards[s.rarity] = (player.shards[s.rarity] || 0) + s.amount;
    shopBought()[key] = (shopBought()[key] || 0) + 1;
    saveGame(); updateUI(); renderShop();
    showNotification(`Purchased ${s.rarity} Spirit Shards ×${s.amount}!`, 'success');
}

function buyGuaranteedConsumable(i) {
    const c = SHOP_GUARANTEED_CONSUMABLES[i];
    if (!c) return;
    const key = 'cons_' + (c.id || c.kind);
    if (shopRemaining(key, c.limit) <= 0) return showNotification("Purchase limit reached, resets when the shop refreshes.", 'info');
    const price = guaranteedFinalPrice(c.price);
    if (player.gems < price) return showNotification("Not enough Gems!", 'error');
    player.gems -= price;
    let name;
    if (c.kind === 'reroll') { player.rerollShards += c.amount; name = `Trait Reroll Shards ×${c.amount}`; }
    else { if (!player.items) player.items = {}; player.items[c.id] = (player.items[c.id] || 0) + 1; name = (ITEMS_DB.find(x => x.id === c.id) || {}).name || c.id; }
    shopBought()[key] = (shopBought()[key] || 0) + 1;
    saveGame(); updateUI(); renderShop();
    showNotification(`Purchased ${name}!`, 'success');
}

function buyGuaranteedSkin(id) {
    const s = ITEMS_DB.find(i => i.id === id && i.type === 'Skin');
    if (!s) return;
    const key = 'skin_' + id;
    if (shopRemaining(key, SHOP_SKIN_LIMIT) <= 0) return showNotification("Purchase limit reached, resets when the shop refreshes.", 'info');
    const price = guaranteedFinalPrice(5000);
    if (player.gems < price) return showNotification("Not enough Gems!", 'error');
    player.gems -= price;
    if (!player.items) player.items = {};
    player.items[id] = (player.items[id] || 0) + 1;
    shopBought()[key] = (shopBought()[key] || 0) + 1;
    saveGame(); updateUI(); renderShop();
    showNotification(`Purchased ${s.name}!`, 'success');
}

function buyShopItem(index) {
    const o = player.shop.stock[index];
    if (!o || o.sold) return;
    if (player.gems < o.price) return showNotification("Not enough Gems!", 'error');
    player.gems -= o.price;

    if (o.kind === 'potion' || o.kind === 'skin') {
        if (!player.items) player.items = {};
        player.items[o.id] = (player.items[o.id] || 0) + 1;
    } else if (o.kind === 'reroll') {
        player.rerollShards += o.amount;
    } else if (o.kind === 'shards') {
        player.shards[o.rarity] = (player.shards[o.rarity] || 0) + o.amount;
    } else if (o.kind === 'unit') {
        player.inventory.push(generateUnit(o.id));
    } else if (o.kind === 'equip') {
        if (!player.equipmentInventory.includes(o.id)) player.equipmentInventory.push(o.id);
    }

    o.sold = true;
    saveGame();
    updateUI();
    renderShop();
    showNotification(`Purchased ${o.name}!`, 'success');
}

function updateShopTimer() {
    const el = document.getElementById('shop-refresh-timer');
    if (!el) return;
    const remaining = (player.shop.refreshTime || 0) - Date.now();
    if (remaining <= 0) { el.innerText = "Refreshing…"; return; }
    const h = Math.floor(remaining / 3600000).toString().padStart(2, '0');
    const m = Math.floor((remaining % 3600000) / 60000).toString().padStart(2, '0');
    const s = Math.floor((remaining % 60000) / 1000).toString().padStart(2, '0');
    el.innerText = `${h}:${m}:${s}`;
}

/* ================= DAILY LOGIN (7-day calendar) ================= */
const DAILY_REWARDS = [
    { icon: '💎', label: '500 Gems',            def: { gems: 500 } },
    { icon: '✨', label: '5 Reroll',            def: { reroll: 5 } },
    { icon: '🧪', label: 'Luck Potion',         def: { items: { banner_luck_potion: 1 } } },
    { icon: '🔮', label: '10 Epic Shards',      def: { shards: { Epic: 10 } } },
    { icon: '🍬', label: '1,000 Candy Canes',         def: { currencies: { candy: 1000 } } },   // was a Tier I Portal before v1.4
    { icon: '🎁', label: '2 Christmas Capsules', def: { items: { halloween_capsule: 2 } } },
    { icon: '🎩', label: 'Urahara (Shop Keeper) + 2026 Gems', def: { units: [157], gems: 2026 } }
];
const _todayKey = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD (local)
const canClaimDaily = () => player.dailyLogin.lastClaimDate !== _todayKey();

function renderDailyLogin() {
    const grid = document.getElementById('daily-login-grid');
    if (!grid) return;
    const cur = player.dailyLogin.day || 0;
    const claimable = canClaimDaily();
    grid.innerHTML = DAILY_REWARDS.map((r, i) => {
        const isClaimed = i < cur;                    // already collected this cycle
        const isToday = i === cur && claimable;       // ready to claim now
        const cls = ['daily-day', i === 6 ? 'day7' : '', isClaimed ? 'claimed' : '', isToday ? 'today' : ''].filter(Boolean).join(' ');
        return `
            <div class="${cls}" ${isToday ? 'onclick="claimDaily()"' : ''}>
                <div class="daily-day-label">Day ${i + 1}</div>
                <div class="daily-day-icon">${r.icon}</div>
                <div class="daily-day-reward">${r.label}</div>
                ${isToday ? '<div class="daily-claim-hint">CLAIM!</div>' : ''}
            </div>`;
    }).join('');
}

function claimDaily() {
    if (!canClaimDaily()) return showNotification("Already claimed today, come back tomorrow!", 'info');
    const day = player.dailyLogin.day || 0;
    const reward = DAILY_REWARDS[day];
    applyRedeemReward(reward.def);
    unlockAchievement('gen_daily_login');
    player.dailyLogin.day = (day + 1) % 7;            // advance; wraps for a new week
    player.dailyLogin.lastClaimDate = _todayKey();
    saveGame();
    updateUI();
    renderDailyLogin();
    showNotification(`Day ${day + 1} reward claimed: ${reward.label}!`, 'success');
}

// Live shop countdown (only ticks while the Shop screen is showing).
setInterval(() => {
    const shop = document.getElementById('screen-shop');
    if (shop && shop.classList.contains('active')) {
        if (Date.now() >= (player.shop.refreshTime || 0)) renderShop();
        else updateShopTimer();
    }
}, 1000);

// Initial Load
loadGame();
populateDefaultSpeedSetting();
initializeQuests();
setInterval(saveGame, 30000); // Autosave every 30 seconds
updateEquipFeatured();
updateCelestial();
initGlossaryTooltip();
initSettingsLayout();
renderLobbyState();
setInterval(() => { const l = document.getElementById('screen-lobby'); if (l && l.classList.contains('active')) renderLobbyState(); }, 30000);

// Total Playtime, only accrues while the tab is actually visible/focused, so backgrounding
// the tab doesn't inflate it.
setInterval(() => {
    if (document.visibilityState === 'visible') {
        player.stats.totalPlaytimeMs = (player.stats.totalPlaytimeMs || 0) + 10000;
    }
}, 10000);

// First-launch: Clippy tutorial (only if never seen). Small delay so the UI is fully laid out.
if (!player.tutorialDone) {
    setTimeout(() => startTutorial(), 600);
} else {
    showNotification("💻 Best on desktop, play fullscreen or in a large window. Press P anytime for minigames. Enjoy!", 'info', 8000);
    // Veterans get Clippy's one-time feedback-form offer on launch instead (new players get it after the tour).
    setTimeout(maybeOfferFeedbackForm, 1200);
}

/* ================= QUALITY OF LIFE =================
   Save export / import, team presets, the notification log and the fusion duplicate picker.
   The in-match helpers (Shift+T, sell confirmation, remembered targeting) live in classes.js. */

// Opens the shared modal with a title, a body and a close-button label.
function openInfoModal(title, bodyHtml, closeLabel = 'CLOSE') {
    document.getElementById('modal-title').innerText = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    const btn = document.querySelector('#modal-overlay .close-modal');
    if (btn) btn.innerText = closeLabel;
    document.getElementById('modal-overlay').style.display = 'flex';
}

/* ---- Save export / import ----
   The save only lives in this browser's localStorage, so clearing site data loses it. A save code
   is the whole player object as base64 JSON; importing one keeps a backup of the save it replaces
   and reloads, so loadGame() fills in anything an older code is missing. */
const SAVE_BACKUP_KEY = 'AnimeAscendersSave_backup';

function encodeSave() {
    saveGame();
    return btoa(unescape(encodeURIComponent(JSON.stringify(player))));
}

function decodeSave(code) {
    const json = decodeURIComponent(escape(atob(String(code).trim().replace(/\s+/g, ''))));
    const data = JSON.parse(json);
    if (!data || typeof data !== 'object' || !Array.isArray(data.inventory) || typeof data.gems !== 'number') {
        throw new Error('not a save');
    }
    return data;
}

function openSaveExport() {
    const code = encodeSave();
    openInfoModal('EXPORT SAVE', `
        <p class="ix-note" style="text-align:left;">This code is your whole save. Keep it somewhere safe; pasting it into <b>Import save</b> on any browser brings everything back.</p>
        <textarea id="save-export-text" class="save-code" readonly>${code}</textarea>
        <div style="display:flex; gap:8px; justify-content:flex-end;">
            <button class="ui-btn acc" onclick="copySaveCode()">Copy code</button>
        </div>`);
    const ta = document.getElementById('save-export-text');
    if (ta) { ta.focus(); ta.select(); }
}

function copySaveCode() {
    const ta = document.getElementById('save-export-text');
    if (!ta) return;
    const done = () => showNotification('Save code copied.', 'success');
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ta.value).then(done, () => { ta.select(); document.execCommand('copy'); done(); });
    } else { ta.select(); document.execCommand('copy'); done(); }
}

function openSaveImport() {
    openInfoModal('IMPORT SAVE', `
        <p class="ix-note" style="text-align:left;">Paste a save code. Your current save is kept as a backup first, so you can undo this from here afterwards.</p>
        <textarea id="save-import-text" class="save-code" placeholder="Paste your save code here"></textarea>
        <div id="save-import-msg" class="ix-note" style="text-align:left; min-height:18px;"></div>
        <div style="display:flex; gap:8px; justify-content:space-between; flex-wrap:wrap;">
            <button class="ui-btn ghost" onclick="restoreSaveBackup()" ${localStorage.getItem(SAVE_BACKUP_KEY) ? '' : 'disabled'}>Restore previous save</button>
            <button class="ui-btn acc" onclick="importSaveCode()">Load this save</button>
        </div>`, 'CANCEL');
}

function importSaveCode() {
    const ta = document.getElementById('save-import-text');
    const msg = document.getElementById('save-import-msg');
    let data;
    try { data = decodeSave(ta.value); }
    catch (e) { msg.innerHTML = '<span style="color:#ff8080;">That isn\'t a valid save code. Copy the whole code and try again.</span>'; return; }
    saveGame();
    const current = localStorage.getItem('AnimeAscendersSave');
    if (current) localStorage.setItem(SAVE_BACKUP_KEY, current);
    localStorage.setItem('AnimeAscendersSave', JSON.stringify(data));
    window.location.reload();
}

function restoreSaveBackup() {
    const backup = localStorage.getItem(SAVE_BACKUP_KEY);
    if (!backup) return;
    localStorage.setItem(SAVE_BACKUP_KEY, localStorage.getItem('AnimeAscendersSave') || backup);
    localStorage.setItem('AnimeAscendersSave', backup);
    window.location.reload();
}

/* ---- Team presets ----
   Three named slots, each a copy of the five team slots and what's equipped on them. Loading
   leaves out anything no longer owned (a fused or sold unit, say) rather than failing. */
const TEAM_PRESET_COUNT = 3;

function teamPresetSummary(p) {
    if (!p) return '<span class="ui-empty">Empty</span>';
    const units = (p.team || []).map(uid => uid && player.inventory.find(u => u.uid === uid)).filter(Boolean);
    const missing = (p.team || []).filter(Boolean).length - units.length;
    const icons = units.map(u => unitIconHTML(getUnitDb(u.dbId), 30, { round: true, style: `border:2px solid ${RARITY_COLORS[getUnitDb(u.dbId).rarity]};` })).join('');
    return `<span class="tpre-icons">${icons || '<span class="ui-empty">No units</span>'}</span>${missing > 0 ? `<span class="tpre-miss">${missing} no longer owned</span>` : ''}`;
}

function openTeamPresets() {
    const presets = player.teamPresets || [];
    const rows = Array.from({ length: TEAM_PRESET_COUNT }, (_, i) => {
        const p = presets[i];
        return `<div class="tpre-row">
            <input class="tpre-name" id="tpre-name-${i}" value="${escapeHtmlAttr(p ? p.name : `Team ${i + 1}`)}" maxlength="24" onchange="renameTeamPreset(${i}, this.value)">
            <div class="tpre-units">${teamPresetSummary(p)}</div>
            <button class="ui-btn sec" onclick="saveTeamPreset(${i})">${p ? 'Overwrite' : 'Save current'}</button>
            <button class="ui-btn pri" onclick="loadTeamPreset(${i})" ${p ? '' : 'disabled'}>Load</button>
        </div>`;
    }).join('');
    openInfoModal('TEAM PRESETS', `<p class="ix-note" style="text-align:left;">Saves the five slots with their equipment, skins and pets. Units in a preset are also left out of the fusion quick-select buttons.</p><div class="tpre-list">${rows}</div>`);
}

function saveTeamPreset(i) {
    if (!player.teamPresets) player.teamPresets = [];
    const nameEl = document.getElementById(`tpre-name-${i}`);
    player.teamPresets[i] = {
        name: (nameEl && nameEl.value.trim()) || `Team ${i + 1}`,
        team: [...player.team], equipmentTeam: [...player.equipmentTeam],
        skinTeam: [...player.skinTeam], petTeam: [...(player.petTeam || [null, null, null, null, null])]
    };
    saveGame();
    showNotification(`Saved the current team to "${player.teamPresets[i].name}".`, 'success');
    openTeamPresets();
}

function renameTeamPreset(i, name) {
    const p = (player.teamPresets || [])[i];
    if (!p) return;
    p.name = String(name).trim() || `Team ${i + 1}`;
    saveGame();
}

function loadTeamPreset(i) {
    const p = (player.teamPresets || [])[i];
    if (!p) return;
    const ownsUnit = uid => uid && player.inventory.some(u => u.uid === uid);
    const ownsEquip = id => id != null && (player.equipmentInventory || []).includes(id);
    const ownsPet = id => id != null && (player.petInventory || []).includes(id);
    const ownsSkin = id => id != null && ((player.items || {})[id] || 0) > 0;
    let dropped = 0;
    for (let s = 0; s < 5; s++) {
        const uid = (p.team || [])[s];
        const ok = ownsUnit(uid);
        if (uid && !ok) dropped++;
        player.team[s] = ok ? uid : null;
        player.equipmentTeam[s] = ok && ownsEquip((p.equipmentTeam || [])[s]) ? p.equipmentTeam[s] : null;
        player.skinTeam[s] = ok && ownsSkin((p.skinTeam || [])[s]) ? p.skinTeam[s] : null;
        player.petTeam[s] = ok && ownsPet((p.petTeam || [])[s]) ? p.petTeam[s] : null;
    }
    // The same piece of equipment can't sit on two slots; keep its first one.
    const seen = new Set();
    player.equipmentTeam = player.equipmentTeam.map(id => (id == null || seen.has(id)) ? null : (seen.add(id), id));
    saveGame();
    closeModal();
    selectedTeamSlot = -1;
    renderTeamScreen();
    showNotification(`Loaded "${p.name}".${dropped ? ` ${dropped} unit${dropped > 1 ? 's' : ''} you no longer own left out.` : ''}`, dropped ? 'info' : 'success');
}

// A unit the quick-select buttons must never feed: locked, on the team, or saved in a preset.
function isProtectedUnit(u) {
    if (!u) return true;
    if (u.locked || player.team.includes(u.uid)) return true;
    return (player.teamPresets || []).some(p => p && (p.team || []).includes(u.uid));
}

// Fusion: every unlocked copy of the target (anything that counts as an Ascension duplicate).
function quickSelectDuplicates() {
    if (!fusionTargetUnit) return showNotification("Select a target unit first!", "error");
    let added = 0;
    player.inventory.forEach(u => {
        if (u.uid === fusionTargetUnit.uid || isProtectedUnit(u) || fusionSelectedFodder.includes(u.uid)) return;
        if (isAscensionDuplicate(u, fusionTargetUnit)) { fusionSelectedFodder.push(u.uid); added++; }
    });
    if (!added) showNotification("No spare duplicates of this unit (locked, team and preset units are skipped).", "info");
    renderFusionScreen();
}

// The notification log (NOTIF_LOG) sits next to showNotification.
function openNotificationLog() {
    const colors = { error: '#ff8080', success: '#34d17a', achievement: '#f7b733', info: '#7cc0ff' };
    const rows = NOTIF_LOG.map(n => {
        const mins = Math.floor((Date.now() - n.at) / 60000);
        return `<div class="nlog-row" style="--c:${colors[n.type] || colors.info};"><i></i><span>${escapeHtmlAttr(n.message).replace(/\n/g, '<br>')}</span><em>${mins < 1 ? 'now' : mins + 'm ago'}</em></div>`;
    }).join('');
    openInfoModal('NOTIFICATIONS', rows ? `<div class="nlog-list">${rows}</div>` : '<div class="ui-empty">Nothing yet this session.</div>');
}

/* ================= DEV / TESTING MENU =================
   Only exists while DEVMODE is true. Opened with the backquote key or the DEV chip in the header.
   Every button changes the save directly and saves; the Match tab acts on the running gameEngine. */
const DEV_SNAPSHOT_KEY = 'AnimeAscendersDevSnapshots';
let devTab = 'resources';
let devArmed = null;          // the two-step buttons: which one is waiting for its second click

// What the DEV12345678900 code has always done; the code and the Units tab both call this.
function devUnlockEverything(p) {
    p.gems += 1000000;
    p.rerollShards += 100000;
    p.shards = { Rare: 5000, Epic: 5000, Legendary: 5000, Mythic: 5000, Celestial: 5000 };
    Object.keys(MAPS).forEach(key => { p.storyProgress[key] = MAPS[key].acts; });
    Object.keys(RAID_MAPS).forEach(key => { p.raidProgress[key] = RAID_MAPS[key].acts; });
    UNITS_DB.forEach(u => { const unit = generateUnit(u.id); unit.grade = "SSS"; p.inventory.push(unit); });
    EQUIPMENT_DB.forEach(e => { if (!p.equipmentInventory.includes(e.id)) p.equipmentInventory.push(e.id); });
    if (!p.items) p.items = {};
    ITEMS_DB.forEach(i => { p.items[i.id] = (p.items[i.id] || 0) + 100; });
    if (!p.petInventory) p.petInventory = [];
    PETS_DB.forEach(pet => { if (!p.petInventory.includes(pet.id)) p.petInventory.push(pet.id); });
    // Event currencies too, or the dev code can't reach the Christmas Shop's stock.
    p.currencies = p.currencies || {};
    CURRENCIES.forEach(c => { if (c.id === 'candy') p.currencies.candy = (p.currencies.candy || 0) + 1000000; });
    p.doodleUnlocked = true;
    p.kamutokeUnlocked = true;
    return { success: true, message: "DEV MODE: EVERYTHING UNLOCKED!", type: 'success' };
}

function toggleDevPanel(force) {
    if (!DEVMODE) return;
    let panel = document.getElementById('dev-panel');
    if (!panel) {
        panel = document.createElement('div');
        panel.id = 'dev-panel';
        document.body.appendChild(panel);
    }
    const open = force !== undefined ? force : !panel.classList.contains('open');
    panel.classList.toggle('open', open);
    if (open) renderDevPanel();
}

// After any change: save, refresh whatever screen is up, redraw the panel.
function devCommit(msg) {
    saveGame();
    try { updateUI(); } catch (e) {}
    try { if (typeof refreshMenuBadges === 'function') refreshMenuBadges(); } catch (e) {}
    if (msg) showNotification('DEV: ' + msg, 'success', 1800);
    renderDevPanel();
}

// A button that needs a second click within 3 seconds.
function devTwoStep(key, fn) {
    if (devArmed === key) { devArmed = null; fn(); return; }
    devArmed = key;
    renderDevPanel();
    setTimeout(() => { if (devArmed === key) { devArmed = null; renderDevPanel(); } }, 3000);
}

const devNum = id => { const v = Number((document.getElementById(id) || {}).value); return isFinite(v) ? v : 0; };
const devVal = id => (document.getElementById(id) || {}).value || '';
const devOpts = (list, sel) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${escapeHtmlAttr(v)}" ${v === sel ? 'selected' : ''}>${escapeHtmlAttr(l)}</option>`; }).join('');

function renderDevPanel() {
    const panel = document.getElementById('dev-panel');
    if (!panel || !panel.classList.contains('open')) return;
    const tabs = [['resources', 'Resources'], ['units', 'Units'], ['progress', 'Progress'], ['match', 'Match'], ['save', 'Save']];
    const body = { resources: devResourcesHTML, units: devUnitsHTML, progress: devProgressHTML, match: devMatchHTML, save: devSaveHTML }[devTab]();
    // Keep typed-in values and focus across redraws.
    const keep = {};
    panel.querySelectorAll('input[id]:not([data-live]), select[id]').forEach(el => { keep[el.id] = el.value; });
    const focused = document.activeElement && panel.contains(document.activeElement) ? document.activeElement.id : null;
    panel.innerHTML = `
        <div class="dev-head"><b>DEV MENU</b><span class="dev-hint">\` to toggle</span><button class="ui-x" onclick="toggleDevPanel(false)">✕</button></div>
        <div class="seg dev-tabs">${tabs.map(([k, l]) => `<button class="seg-btn ${devTab === k ? 'active' : ''}" onclick="devTab='${k}'; renderDevPanel()">${l}</button>`).join('')}</div>
        <div class="dev-body">${body}</div>`;
    Object.entries(keep).forEach(([id, v]) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.value = v;
        if (el.tagName === 'SELECT' && el.selectedIndex < 0) el.selectedIndex = 0;   // the search filtered the old pick out
    });
    if (focused) { const el = document.getElementById(focused); if (el) el.focus(); }
}

const devBtn = (label, onclick, cls = 'sec', key) => {
    const armed = key && devArmed === key;
    return `<button class="ui-btn ${armed ? 'danger' : cls}" onclick="${onclick}">${armed ? 'Click again to confirm' : label}</button>`;
};
const devRow = (label, inner) => `<div class="dev-row"><label>${label}</label><div class="dev-ctl">${inner}</div></div>`;

/* ---- Resources ---- */
function devResourcesHTML() {
    const res = [['gems', 'Gems', player.gems], ['reroll', 'Reroll shards', player.rerollShards], ['candy', 'Candy Canes', (player.currencies || {}).candy || 0]]
        .concat(SHARD_RARITIES.map(r => ['shard_' + r, r + ' shards', (player.shards || {})[r] || 0]));
    const rows = res.map(([k, l, v]) => devRow(`${l} <em>${formatDevNum(v)}</em>`,
        `<input type="number" id="dev-res-${k}" value="1000">
         <button class="ui-btn sec" onclick="devAddResource('${k}', devNum('dev-res-${k}'))">Add</button>
         <button class="ui-btn ghost" onclick="devSetResource('${k}', devNum('dev-res-${k}'))">Set</button>`)).join('');
    const items = ITEMS_DB.map(i => [i.id, `${i.name} (${(player.items || {})[i.id] || 0})`]);
    return `<div class="ui-sect">Currencies</div>${rows}
        <div class="ui-sect">Items</div>
        ${devRow('Item', `<select id="dev-item">${devOpts(items)}</select>`)}
        ${devRow('Amount', `<input type="number" id="dev-item-qty" value="10"><button class="ui-btn sec" onclick="devGiveItem(devVal('dev-item'), devNum('dev-item-qty'))">Give</button><button class="ui-btn ghost" onclick="devGiveAllItems(devNum('dev-item-qty'))">Give every item</button>`)}`;
}
function formatDevNum(n) { return Math.floor(n).toLocaleString(); }

function devResourceRef(key) {
    if (key === 'gems') return [player, 'gems'];
    if (key === 'reroll') return [player, 'rerollShards'];
    if (key === 'candy') { player.currencies = player.currencies || {}; return [player.currencies, 'candy']; }
    if (key.startsWith('shard_')) { player.shards = player.shards || {}; return [player.shards, key.slice(6)]; }
    return null;
}
function devAddResource(key, amount) { const r = devResourceRef(key); if (!r) return; r[0][r[1]] = Math.max(0, (r[0][r[1]] || 0) + amount); devCommit(); }
function devSetResource(key, amount) { const r = devResourceRef(key); if (!r) return; r[0][r[1]] = Math.max(0, amount); devCommit(); }
function devGiveItem(id, qty) {
    if (!id) return;
    player.items = player.items || {};
    player.items[id] = Math.max(0, (player.items[id] || 0) + qty);
    devCommit(`${qty} x ${(ITEMS_DB.find(i => i.id === id) || {}).name || id}`);
}
function devGiveAllItems(qty) {
    player.items = player.items || {};
    ITEMS_DB.forEach(i => { player.items[i.id] = Math.max(0, (player.items[i.id] || 0) + qty); });
    devCommit(`${qty} of every item`);
}

/* ---- Units ---- */
function devUnitsHTML() {
    const q = devVal('dev-unit-q').toLowerCase();
    const list = UNITS_DB.filter(u => !q || u.name.toLowerCase().includes(q) || String(u.id) === q).slice(0, 200)
        .map(u => [String(u.id), `#${u.id} ${u.name} (${u.rarity})`]);
    const traits = [['', 'No trait']].concat(Object.keys(TRAITS).map(t => [t, `${t} (${TRAITS[t].rarity})`]));
    return `<div class="ui-sect">Give a unit</div>
        ${devRow('Search', `<input id="dev-unit-q" placeholder="name or id" oninput="renderDevPanel()">`)}
        ${devRow('Unit', `<select id="dev-unit">${devOpts(list)}</select>`)}
        ${devRow('Grade', `<select id="dev-unit-grade">${devOpts(['SSS', 'SS', 'S', 'A', 'B', 'C'])}</select>`)}
        ${devRow('Trait', `<select id="dev-unit-trait">${devOpts(traits)}</select>`)}
        ${devRow('Level / copies', `<input type="number" id="dev-unit-level" value="${MAX_UNIT_LEVEL}" title="Level"><input type="number" id="dev-unit-copies" value="1" title="Copies"><button class="ui-btn acc" onclick="devGiveUnit()">Give</button>`)}
        <div class="ui-sect">Bulk</div>
        <div class="dev-btns">
            ${devBtn('Unlock everything (dev code)', "devUnlockEverything(player); devCommit('everything unlocked')", 'pri')}
            ${devBtn('Every unit once (SSS)', 'devGiveEveryUnit()')}
            ${devBtn('All equipment', 'devGiveAllEquipment()')}
            ${devBtn('All pets', 'devGiveAllPets()')}
            ${devBtn(`Clear units not on team (${player.inventory.length})`, "devTwoStep('clearunits', devClearUnits)", 'ghost', 'clearunits')}
        </div>`;
}
function devGiveUnit() {
    const id = Number(devVal('dev-unit'));
    if (!getUnitDb(id)) return showNotification('DEV: pick a unit first', 'error');
    const copies = Math.max(1, Math.min(50, Math.floor(devNum('dev-unit-copies')) || 1));
    const level = Math.max(1, Math.min(MAX_UNIT_LEVEL, Math.floor(devNum('dev-unit-level')) || 1));
    for (let i = 0; i < copies; i++) {
        const u = generateUnit(id);
        u.grade = devVal('dev-unit-grade') || 'SSS';
        u.trait = devVal('dev-unit-trait') || null;
        u.level = level;
        u.exp = 0;
        player.inventory.push(u);
    }
    devCommit(`${copies} x ${getUnitDb(id).name}`);
}
function devGiveEveryUnit() {
    UNITS_DB.forEach(d => { const u = generateUnit(d.id); if (u) { u.grade = 'SSS'; player.inventory.push(u); } });
    devCommit(`${UNITS_DB.length} units`);
}
function devGiveAllEquipment() {
    EQUIPMENT_DB.forEach(e => { if (!player.equipmentInventory.includes(e.id)) player.equipmentInventory.push(e.id); });
    devCommit('all equipment');
}
function devGiveAllPets() {
    player.petInventory = player.petInventory || [];
    PETS_DB.forEach(p => { if (!player.petInventory.includes(p.id)) player.petInventory.push(p.id); });
    devCommit('all pets');
}
function devClearUnits() {
    const before = player.inventory.length;
    player.inventory = player.inventory.filter(u => player.team.includes(u.uid));
    devCommit(`removed ${before - player.inventory.length} units`);
}

/* ---- Progress ---- */
function devProgressHTML() {
    const ach = player.achievements || [];
    return `<div class="ui-sect">Stages</div>
        <div class="dev-btns">
            ${devBtn('Unlock all story', 'devSetStory(true)')}
            ${devBtn('Reset story', "devTwoStep('story', () => devSetStory(false))", 'ghost', 'story')}
            ${devBtn('Unlock all raids', 'devSetRaids(true)')}
            ${devBtn('Reset raids', "devTwoStep('raids', () => devSetRaids(false))", 'ghost', 'raids')}
        </div>
        <div class="ui-sect">Quests and rewards</div>
        <div class="dev-btns">
            ${devBtn('Reroll quick + daily quests', 'devResetQuests()')}
            ${devBtn('Complete all quests', 'devCompleteQuests()')}
            ${devBtn('Daily login claimable', 'devResetDaily()')}
            ${devBtn(`Unlock all achievements (${ach.length}/${ACHIEVEMENTS_DB.length})`, 'devUnlockAchievements()')}
            ${devBtn('Reset achievements', "devTwoStep('ach', devResetAchievements)", 'ghost', 'ach')}
        </div>
        <div class="ui-sect">Flags</div>
        ${devRow(`Tutorial seen <em>${player.tutorialDone ? 'yes' : 'no'}</em>`, devBtn(player.tutorialDone ? 'Show it again' : 'Mark seen', 'player.tutorialDone = !player.tutorialDone; devCommit()'))}`;
}
function devSetStory(on) {
    Object.keys(MAPS).forEach(k => { if (on) player.storyProgress[k] = MAPS[k].acts; else delete player.storyProgress[k]; });
    devCommit(on ? 'story unlocked' : 'story reset');
}
function devSetRaids(on) {
    Object.keys(RAID_MAPS).forEach(k => { if (on) player.raidProgress[k] = RAID_MAPS[k].acts; else delete player.raidProgress[k]; });
    devCommit(on ? 'raids unlocked' : 'raids reset');
}
function devResetQuests() {
    player.quests.quickRefreshTime = 0;
    player.quests.dailyRefreshTime = 0;
    initializeQuests();
    devCommit('quests rerolled');
}
function devCompleteQuests() {
    ['quick', 'daily', 'ascender'].forEach(k => (player.quests[k] || []).forEach(q => { q.progress = q.target; q.completed = true; }));
    devCommit('quests completed');
}
function devResetDaily() { player.dailyLogin.lastClaimDate = null; devCommit('daily reward is claimable'); }
function devUnlockAchievements() {
    player.achievements = player.achievements || [];
    ACHIEVEMENTS_DB.forEach(a => { if (!player.achievements.includes(a.id)) player.achievements.push(a.id); });
    devCommit('achievements unlocked');
}
function devResetAchievements() { player.achievements = []; player.achievementsClaimed = []; devCommit('achievements reset'); }

/* ---- Match ---- */
function devMatchHTML() {
    const g = gameEngine;
    if (!isInMatch()) return '<div class="ui-empty">Start a match to use these.</div>';
    const types = Object.keys(ENEMY_TYPES).filter(k => !ENEMY_TYPES[k].isWandering);
    const live = g.enemies.filter(e => e.active).length;
    return `<div class="ui-sect">Run</div>
        ${devRow(`Money <em>$${formatDevNum(g.money)}</em>`, `<input type="number" id="dev-money" value="10000"><button class="ui-btn sec" onclick="gameEngine.money += devNum('dev-money'); devMatchCommit()">Add</button><button class="ui-btn ghost" onclick="gameEngine.money = Math.max(0, devNum('dev-money')); devMatchCommit()">Set</button>`)}
        ${devRow(`Lives <em>${g.lives}</em>`, `<input type="number" id="dev-lives" value="100"><button class="ui-btn ghost" onclick="gameEngine.lives = Math.max(1, devNum('dev-lives')); devMatchCommit()">Set</button>`)}
        ${devRow(`Wave <em>${g.wave}${g.maxWaves > 0 ? ' / ' + g.maxWaves : ''}</em>`, `<input type="number" id="dev-wave" data-live value="${g.wave}"><button class="ui-btn ghost" onclick="devSetWave(devNum('dev-wave'))">Jump</button>`)}
        ${devRow('Speed', [1, 2, 5, 10].map(s => `<button class="ui-btn ${g.gameSpeed === s ? 'acc' : 'ghost'}" onclick="gameEngine.setSpeed(${s}); renderDevPanel()">${s}x</button>`).join(''))}
        <div class="ui-sect">Toggles</div>
        <div class="dev-btns">
            ${devBtn(`God mode: ${g.devGodMode ? 'ON' : 'off'}`, 'gameEngine.devGodMode = !gameEngine.devGodMode; renderDevPanel()', g.devGodMode ? 'acc' : 'sec')}
            ${devBtn(`All ranges: ${g.showAllRanges ? 'ON' : 'off'}`, 'gameEngine.showAllRanges = !gameEngine.showAllRanges; renderDevPanel()', g.showAllRanges ? 'acc' : 'sec')}
            ${devBtn('Reset all cooldowns', 'devResetCooldowns()')}
        </div>
        <div class="ui-sect">Enemies <em>${live} alive</em></div>
        ${devRow('Spawn', `<select id="dev-enemy">${devOpts(types)}</select><input type="number" id="dev-enemy-n" value="1"><button class="ui-btn sec" onclick="devSpawnEnemies(devVal('dev-enemy'), devNum('dev-enemy-n'))">Spawn</button>`)}
        <div class="dev-btns">${devBtn('Kill all enemies', 'devKillAll()', 'danger')}</div>`;
}
function devMatchCommit() { try { gameEngine.updateHUD(); } catch (e) {} renderDevPanel(); }
function devSetWave(n) {
    const g = gameEngine;
    n = Math.max(1, Math.floor(n));
    if (g.maxWaves > 0) n = Math.min(n, g.maxWaves);
    g.enemies.forEach(e => { e.active = false; });
    g.enemies = [];
    g.enemiesToSpawn = 0;
    g.waveActive = false;
    g.wave = n;
    const btn = document.getElementById('start-wave-btn');
    if (btn) btn.style.display = '';
    devMatchCommit();
}
function devSpawnEnemies(type, n) {
    const g = gameEngine;
    if (!ENEMY_TYPES[type]) return;
    n = Math.max(1, Math.min(100, Math.floor(n) || 1));
    for (let i = 0; i < n; i++) { g.devForceType = type; try { g.spawnEnemy(); } finally { g.devForceType = null; } }
    devMatchCommit();
}
function devKillAll() {
    gameEngine.enemies.filter(e => e.active).forEach(e => e.takeDamage(e.hp + e.maxHp + 1, null, { ignoreShield: true }));
    devMatchCommit();
}
function devResetCooldowns() {
    gameEngine.units.forEach(u => { u.cooldown = 0; if (u.abilityCooldowns) Object.keys(u.abilityCooldowns).forEach(k => { u.abilityCooldowns[k] = 0; }); });
    devMatchCommit();
}

/* ---- Save ---- */
function devSnapshots() { try { return JSON.parse(localStorage.getItem(DEV_SNAPSHOT_KEY)) || {}; } catch (e) { return {}; } }
// Snapshot names in the order the Save tab lists them, newest first.
const devSnapshotNames = () => Object.entries(devSnapshots()).sort((a, b) => b[1].at - a[1].at).map(e => e[0]);
function devSaveHTML() {
    const all = devSnapshots();
    const snaps = devSnapshotNames().map(n => [n, all[n]]);
    const rows = snaps.map(([name, s], i) => `<div class="dev-row"><label>${escapeHtmlAttr(name)} <em>${new Date(s.at).toLocaleString()}</em></label><div class="dev-ctl">
        ${devBtn('Restore', `devTwoStep('restore${i}', () => devRestoreSnapshot(${i}))`, 'sec', 'restore' + i)}
        <button class="ui-btn ghost" onclick="devDeleteSnapshot(${i})">Delete</button></div></div>`).join('');
    return `<div class="ui-sect">Save code</div>
        <div class="dev-btns">${devBtn('Export save', 'openSaveExport()')}${devBtn('Import save', 'openSaveImport()')}</div>
        <div class="ui-sect">Snapshots (this browser)</div>
        ${devRow('Name', `<input id="dev-snap-name" placeholder="before testing X"><button class="ui-btn acc" onclick="devTakeSnapshot(devVal('dev-snap-name'))">Snapshot</button>`)}
        ${rows || '<div class="ui-empty">No snapshots yet.</div>'}
        <div class="ui-sect">Danger</div>
        <div class="dev-btns">${devBtn('Wipe save and reload', "devTwoStep('wipe', devWipeSave)", 'ghost', 'wipe')}</div>`;
}
function devTakeSnapshot(name) {
    saveGame();
    const snaps = devSnapshots();
    name = String(name).trim() || new Date().toLocaleString();
    snaps[name] = { at: Date.now(), data: localStorage.getItem('AnimeAscendersSave') };
    try { localStorage.setItem(DEV_SNAPSHOT_KEY, JSON.stringify(snaps)); }
    catch (e) { return showNotification('DEV: out of storage space for snapshots', 'error'); }
    devCommit(`snapshot "${name}"`);
}
function devRestoreSnapshot(i) {
    const s = devSnapshots()[devSnapshotNames()[i]];
    if (!s || !s.data) return;
    localStorage.setItem('AnimeAscendersSave', s.data);
    window.location.reload();
}
function devDeleteSnapshot(i) {
    const snaps = devSnapshots();
    delete snaps[devSnapshotNames()[i]];
    localStorage.setItem(DEV_SNAPSHOT_KEY, JSON.stringify(snaps));
    renderDevPanel();
}
function devWipeSave() {
    localStorage.removeItem('AnimeAscendersSave');
    // saveGame() on unload would write the old save straight back.
    window.saveGame = () => {};
    window.location.reload();
}

// The header chip; added once the page has loaded.
function initDevMenu() {
    if (!DEVMODE || document.getElementById('dev-chip')) return;
    const bar = document.querySelector('header .currency-container');
    if (!bar) return;
    const chip = document.createElement('button');
    chip.id = 'dev-chip';
    chip.className = 'dev-chip';
    chip.title = 'Dev menu (`)';
    chip.textContent = 'DEV';
    chip.onclick = () => toggleDevPanel();
    bar.insertBefore(chip, bar.firstChild);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initDevMenu); else initDevMenu();
