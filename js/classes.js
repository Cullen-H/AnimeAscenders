/* =========================================================
   GAME ENGINE (CANVAS)
   ========================================================= */
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
let animationFrameId;

// --- Background-safe simulation timing (so tabbing out keeps the game running, not frozen) ---
const SIM_FIXED_STEP   = 0.05; // seconds of game-time per sub-step, small enough nothing teleports
const SIM_MAX_SUBSTEPS = 3600; // hard cap on sub-steps per advance (~58ms of work) so catch-up can't freeze the tab
const SIM_MAX_CATCHUP  = 180;  // seconds of real backlog we're willing to replay (excess is dropped)

// Does this passive get a clickable ability button? Manual/toggle abilities do, but NOT passives
// whose text explicitly says they aren't one (e.g. the Domain Expansion that "is not a MANUAL
// ABILITY, and can only proc through" another passive), which would otherwise match on the phrase.
/* ================= MULTI-PATH UPGRADES (generic framework) =================
   A unit opts in by adding `upgradePaths: [{name, icon, color, desc, upgrades:[...]}, ...]` and
   `pathRule: [5,2,0]` to its UNITS_DB entry. The rule is read Bloons-style: sort the per-path tiers
   high→low, and each must fit under the matching rule slot (so 5-2-0, 5-1-0, 3-2-0 … are legal;
   3-3-0 and 5-2-1 are not). Units without `upgradePaths` are completely unaffected. */

function isMultiPath(db) { return !!(db && Array.isArray(db.upgradePaths) && db.upgradePaths.length); }

// The effective tier cap list for a unit, high slot first.
// Authors can either write `pathRule` by hand, or just set `crosspathLimit` (how many upgrades may
// be taken OUTSIDE the mastered path). crosspathLimit: 0 means "commit to one path, no crossing".
function getPathRule(db) {
    if (!isMultiPath(db)) return [];
    if (Array.isArray(db.pathRule)) return db.pathRule;
    const mainMax = Math.max(...db.upgradePaths.map(p => p.upgrades.length));
    const cross = (db.crosspathLimit != null) ? db.crosspathLimit : 2;
    const rule = [mainMax];
    for (let i = 1; i < db.upgradePaths.length; i++) rule.push(i === 1 ? cross : 0);
    return rule;
}

// Total upgrades a unit can ever buy (7 for a [5,2,0] rule; falls back to the linear path length).
function getMaxTotalUpgrades(db) {
    if (isMultiPath(db)) return getPathRule(db).reduce((a, b) => a + b, 0);
    return (db.upgrades || UPGRADE_PATH_DEFAULT).length;
}

// Would buying one more tier in `pathIdx` still satisfy the unit's pathRule?
function pathRuleAllows(db, pathLevels, pathIdx) {
    if (!isMultiPath(db)) return false;
    const rule = getPathRule(db);
    const path = db.upgradePaths[pathIdx];
    if (!path) return false;
    const next = pathLevels.slice();
    next[pathIdx] = (next[pathIdx] || 0) + 1;
    if (next[pathIdx] > path.upgrades.length) return false;          // that path is fully bought
    const sorted = next.slice().sort((a, b) => b - a);
    return sorted.every((tier, i) => tier <= (rule[i] != null ? rule[i] : 0));
}

// The next upgrade definition on a path (or null if that path is exhausted).
function getNextPathUpgrade(db, pathLevels, pathIdx) {
    if (!isMultiPath(db)) return null;
    const path = db.upgradePaths[pathIdx];
    if (!path) return null;
    return path.upgrades[pathLevels[pathIdx] || 0] || null;
}

// Money actually sunk into upgrades, multi-path aware, so sell value & Soul Sell price correctly.
function getUpgradeCostSpent(db, level, pathLevels) {
    let total = 0;
    if (isMultiPath(db) && Array.isArray(pathLevels)) {
        db.upgradePaths.forEach((path, pIdx) => {
            const tier = pathLevels[pIdx] || 0;
            for (let i = 0; i < tier; i++) if (path.upgrades[i]) total += path.upgrades[i].cost;
        });
        return total;
    }
    const upgrades = db.upgrades || UPGRADE_PATH_DEFAULT;
    for (let i = 0; i < level; i++) if (upgrades[i]) total += upgrades[i].cost;
    return total;
}

// Resolve a path reference (name string or index) to its index; -1 if unknown.
function resolvePathIndex(db, ref) {
    if (!isMultiPath(db)) return -1;
    if (typeof ref === 'number') return ref;
    return db.upgradePaths.findIndex(p => p.name === ref);
}

// PATH-GATED PASSIVES: a passive may declare `requiresPath: { path: "Hollow", tier: 3 }`
// (tier defaults to 1, or use tier: 'max' for "must be fully mastered"). Locked passives are simply
// left OUT of unit.passives, so every existing `passives.some(...)` check honours them for free.
function isPassiveUnlocked(db, pathLevels, p) {
    if (!p || !p.requiresPath) return true;
    if (!isMultiPath(db) || !Array.isArray(pathLevels)) return true;
    const idx = resolvePathIndex(db, p.requiresPath.path);
    if (idx < 0) return true; // unknown path name, fail open rather than silently deleting a passive
    const path = db.upgradePaths[idx];
    const need = (p.requiresPath.tier === 'max') ? path.upgrades.length : (p.requiresPath.tier || 1);
    return (pathLevels[idx] || 0) >= need;
}

// If a unit has fully MASTERED one of its paths, that path's `masteredImage` becomes its art.
// Returns null when no path is mastered (or the path defines no art).
function getMasteredPathImage(unit) {
    if (!unit || !isMultiPath(unit.db) || !Array.isArray(unit.pathLevels)) return null;
    for (let i = 0; i < unit.db.upgradePaths.length; i++) {
        const path = unit.db.upgradePaths[i];
        if ((unit.pathLevels[i] || 0) >= path.upgrades.length && path.masteredImage) return path.masteredImage;
    }
    return null;
}

// The art a unit should display: an equipped Skin wins, then a transformation (Vastolorde), then
// mastered-path art, then its base image.
// A [SPOILERS!]-hidden unit shows nothing, so every caller falls back to the censored icon.
function getUnitDisplayImage(unit) {
    if (!unit) return null;
    if (typeof isSpoiled === 'function' && isSpoiled(unit.db)) return null;
    if (unit.vastolorde && unit.db && unit.db.vastolordeImage && !unit.skinImage) return unit.db.vastolordeImage;
    return unit.skinImage || getMasteredPathImage(unit) || (unit.db && unit.db.image);
}

// Every upgrade a unit has actually bought, in tier order per path (used for passive_val lookups).
function getPurchasedUpgrades(db, level, pathLevels) {
    const out = [];
    if (isMultiPath(db) && Array.isArray(pathLevels)) {
        db.upgradePaths.forEach((path, pIdx) => {
            const tier = pathLevels[pIdx] || 0;
            for (let i = 0; i < tier; i++) if (path.upgrades[i]) out.push(path.upgrades[i]);
        });
        return out;
    }
    const upgrades = db.upgrades || UPGRADE_PATH_DEFAULT;
    for (let i = 0; i < level; i++) if (upgrades[i]) out.push(upgrades[i]);
    return out;
}

// Every tag a unit currently has: its datasheet tags plus any gained mid-match (e.g. Yhwach
// tagging an ally). Leader buffs read this, so newly-gained tags immediately start counting.
function getUnitTags(unit) {
    if (!unit) return [];
    const base = (unit.db && unit.db.tags) || [];
    const extra = unit.extraTags || [];
    const gear = gearGrantedTags(unit);
    if (!extra.length && !gear.length) return base;
    return [...new Set([...base, ...extra, ...gear])];
}

// Tags handed over by worn equipment (`grantsTags`): the Christmas Event gear, Dec 13.
function gearGrantedTags(unit) {
    const ids = [];
    if (unit.equipmentId != null) ids.push(unit.equipmentId);
    if (unit.fusionEquipIds) unit.fusionEquipIds.forEach(i => { if (!ids.includes(i)) ids.push(i); });
    if (!ids.length) return [];
    const out = [];
    ids.forEach(id => { const q = EQUIPMENT_DB.find(e => e.id === id); if (q && q.grantsTags) out.push(...q.grantsTags); });
    return out;
}

/* LUCKY DROP / ULTRA LUCKY POTIONS (Dec 13). What they do to one stage's rewards right now:
   `drop` scales drop odds, `currency` scales Gems and Candy Canes. Lucky Drop counts stages
   (spendLuckyDropStage, once per win); Ultra Lucky runs on the clock. */
function stageLuckMults() {
    const X = CHRISTMAS_EXTRAS, now = Date.now(), pots = (player && player.activePotions) || [];
    let drop = 1, currency = 1;
    if (pots.some(p => p.id === 'lucky_drop' && (p.stagesLeft || 0) > 0)) { drop *= X.luckyDrop.drop; currency *= X.luckyDrop.currency; }
    if (pots.some(p => p.id === 'ultra_lucky' && p.endTime > now)) { drop *= X.ultraLucky.drop; currency *= X.ultraLucky.currency; }
    return { drop, currency };
}
function ultraLuckyActive() {
    return ((player && player.activePotions) || []).some(p => p.id === 'ultra_lucky' && p.endTime > Date.now());
}
/* ================= THE PASSIVE INDEX (Dec 13) =================
   Every passive in the game, by name, built from UNITS_DB the first time it is asked for. It is
   groundwork for future copiers and evolutions: nothing in the game reads it yet, and Yuta's
   [COPY] and Chrollo's [STUDY] keep their own systems.
     owners    the unit ids that list it
     variants  one entry per different description, when the same name means different things
     needsBar  some owner runs it off a bar (Mana, Swarming, TP...) a copier would not have
     copyable  only what COPYABLE_PASSIVES allows: a copier can take it and it works as written */
const PASSIVE_BAR_FLAGS = ['atomizedBar', 'expBar', 'manaBar', 'reconBar', 'soulBar', 'spinBar', 'staminaBar', 'swarmingBar', 'tpBar'];
let _passiveIndex = null;
function getPassiveIndex() {
    if (_passiveIndex) return _passiveIndex;
    const idx = {};
    UNITS_DB.forEach(db => (db.passives || []).forEach(p => {
        if (!p || !p.type) return;
        const e = idx[p.type] = idx[p.type] || { name: p.type, owners: [], variants: [], needsBar: false, copyable: false };
        if (!e.owners.includes(db.id)) e.owners.push(db.id);
        let v = e.variants.find(x => x.desc === p.desc);
        if (!v) e.variants.push(v = { desc: p.desc, owners: [] });
        if (!v.owners.includes(db.id)) v.owners.push(db.id);
        if (PASSIVE_BAR_FLAGS.some(f => db[f])) e.needsBar = true;
    }));
    (typeof COPYABLE_PASSIVES !== 'undefined' ? COPYABLE_PASSIVES : []).forEach(name => { if (idx[name]) idx[name].copyable = true; });
    return _passiveIndex = idx;
}
function isPassiveCopyable(name) {
    const e = getPassiveIndex()[name];
    return !!(e && e.copyable);
}
/* For the console: the names that need a look before they can go on COPYABLE_PASSIVES (shared
   names with different effects, and the ones tied to a bar). */
function passiveIndexReport() {
    const all = Object.values(getPassiveIndex());
    return {
        total: all.length,
        copyable: all.filter(e => e.copyable).map(e => e.name),
        sameNameDifferentEffect: all.filter(e => e.variants.length > 1).map(e => e.name + ' (' + e.variants.length + ')'),
        needsBar: all.filter(e => e.needsBar).map(e => e.name)
    };
}

// Spends one Lucky Drop stage. Returns the stages left, or null with none running.
function spendLuckyDropStage() {
    const pots = (player && player.activePotions) || [];
    const p = pots.find(x => x.id === 'lucky_drop');
    if (!p) return null;
    p.stagesLeft = (p.stagesLeft || 0) - 1;
    if (p.stagesLeft <= 0) player.activePotions = pots.filter(x => x !== p);
    return Math.max(0, p.stagesLeft);
}

// The combined leader-buff multipliers an ally gets from the Ascender in team slot 0.
// Supports both the classic single-`tag` boost and the newer per-tag `tagEffects` map, where a
// unit holding several matching tags receives EVERY matching effect (stacked additively).
function getAscenderBoostMods(unit) {
    const mods = { dmg: 1, rng: 1, spa: 1, addStatus: null };
    if (!gameEngine || !unit) return mods;
    const leadUid = player.team[0];
    if (!leadUid) return mods;
    const lead = gameEngine.units.find(u => u.sourceUnit && u.sourceUnit.uid === leadUid);
    if (!lead || !lead.db.ascenderBoost || lead.id === unit.id) return mods;

    const boost = lead.db.ascenderBoost;
    const tags = getUnitTags(unit);
    const add = { dmg: 0, rng: 0, spa: 0 };
    let matched = false;

    if (boost.tagEffects) {
        Object.entries(boost.tagEffects).forEach(([tag, eff]) => {
            if (!tags.includes(tag)) return;
            matched = true;
            if (eff.dmg) add.dmg += eff.dmg - 1;
            if (eff.rng) add.rng += eff.rng - 1;
            if (eff.spa) add.spa += eff.spa - 1;
            if (eff.addStatus) mods.addStatus = eff.addStatus;
        });
    } else if (boost.tag && tags.includes(boost.tag)) {
        matched = true;
        const eff = boost.effects || {};
        if (eff.dmg) add.dmg += eff.dmg - 1;
        if (eff.rng) add.rng += eff.rng - 1;
        if (eff.spa) add.spa += eff.spa - 1;
        if (eff.addStatus) mods.addStatus = eff.addStatus;
    }
    if (!matched) return mods;
    mods.dmg = Math.max(0.05, 1 + add.dmg);
    mods.rng = Math.max(0.05, 1 + add.rng);
    mods.spa = Math.max(0.05, 1 + add.spa);
    return mods;
}

/* TIMESTOP, freezes an enemy through any immunity or resistance. Damage is only HELD back if a
   unit with Diego's "High Voltage" is on the field; otherwise a timestop is just an unstoppable freeze. */
function applyTimestop(enemy, duration, source) {
    if (!enemy || !enemy.active) return;
    const highVoltage = gameEngine && gameEngine.units &&
        gameEngine.units.some(u => u.active && u.passives.some(p => p.type === "High Voltage"));
    if (highVoltage) {
        enemy.timeStopped = true;
        enemy.storedDamage = enemy.storedDamage || 0;
    }
    enemy.applyStatus({ type: 'freeze', duration: duration, bypassImmunity: true }, source);
}

/* An [Infestation Hatching] is a named event, not just damage, because units feed on one going
   off nearby (Kurourushi's [Insect Boons] tops up his [SWARMING] bar by 2.5% per hatch in range).
   Broadcast rather than a direct call, so anything else that wants to listen later just adds a case. */
function notifyInfestationHatch(enemy, caster) {
    if (!gameEngine || !gameEngine.units || !enemy) return;
    gameEngine.units.forEach(u => {
        if (!u.active || !u.passives) return;
        if (Math.hypot(u.x - enemy.x, u.y - enemy.y) > u.getStats().rng) return;
        if (u.passives.some(p => p.type === '[Insect Boons]')) {
            u.gainSwarm(KURO.swarmOnHatch);
        }
        /* A Cockroach Swarm standing over a hatch pins whatever it happened to. The enemy that
           hatched is the one blinded, not the whole field. */
        if (u.passives.some(p => p.type === '[Blinding, Blinding]') && enemy.active) {
            enemy.applyStatus({ type: 'stun', duration: KURO.swarmStun }, u);
        }
    });
}

/* TARGETING PRIORITY. Picked per placed unit from its panel. 'First' is the long-standing default
   (the enemy furthest along the track), so a unit nobody touches behaves exactly as before. */
const TARGET_PRIORITIES = ['First', 'Last', 'Strongest', 'Weakest', 'Closest'];
// Selling a unit worth this much or more asks for a second press.
const SELL_CONFIRM_AT = 1000;

function sortByTargetPriority(enemies, unit) {
    const p = unit.targetPriority || 'First';
    if (p === 'Last') return enemies.sort((a, b) => a.distTraveled - b.distTraveled);
    if (p === 'Strongest') return enemies.sort((a, b) => b.hp - a.hp || b.distTraveled - a.distTraveled);
    if (p === 'Weakest') return enemies.sort((a, b) => a.hp - b.hp || b.distTraveled - a.distTraveled);
    if (p === 'Closest') return enemies.sort((a, b) => Math.hypot(a.x - unit.x, a.y - unit.y) - Math.hypot(b.x - unit.x, b.y - unit.y));
    return enemies.sort((a, b) => b.distTraveled - a.distTraveled);
}

function isManualAbility(p) {
    const d = p.desc.toLowerCase();
    if (d.includes("not a manual ability") || d.includes("not manually activated")) return false;
    return d.includes("manual ability") || d.includes("toggle ability") || d.includes("menu ability");
}

// Every trait name on a source unit. Fusion units carry a stacked `fusionTraits` list (up to 4
// once two double-trait units fuse); a double-trait unit carries a `traits` array; everyone else
// has a single `trait`. De-duplicated so the same trait never counts twice.
function getTraitNames(sourceUnit) {
    if (!sourceUnit) return [];
    // A multi-trait list is AUTHORITATIVE and already contains the primary `trait`, so it must not
    // be appended again. Duplicates inside the list are deliberate: fusing two units that share a
    // trait keeps both copies, and each one counts separately (ALS-style double traits).
    if (Array.isArray(sourceUnit.fusionTraits) && sourceUnit.fusionTraits.length) return sourceUnit.fusionTraits.filter(Boolean);
    if (Array.isArray(sourceUnit.traits) && sourceUnit.traits.length) return sourceUnit.traits.filter(Boolean);
    return sourceUnit.trait ? [sourceUnit.trait] : [];
}

/* ================= TOGGLE ABILITIES =================
   A toggle is an ability that stays on until you press it again. The button has to say so: it
   flips to the "turn it off" wording and goes red while the toggle is live. Rather than hard-coding
   one unit's toggle into the panel, every toggle registers here by its ability name and says which
   flag on the unit tracks it. Adding a new toggle means adding a line, nothing else. */
const TOGGLE_ABILITIES = {
    '[Holding Back]':          { flag: 'yujiHoldingBack',  activeLabel: "Stop Holding Back" },
    'Gungi':                   { flag: 'gungiActive',      activeLabel: "Gungi (Analyzing…)" },
    'Herbal Tea Time':         { flag: 'herbalTeaActive',  activeLabel: "End Herbal Tea Time" },
    '"I Tip My Hat To You"':   { flag: 'hatTipActive',     activeLabel: "Put The Hat Back On" },
    'Giant Cartwheel Prison':  { flag: 'cartwheelActive',  activeLabel: "Release The Prison" },
    'Cero Beam':               { flag: 'ceroBeamCharging', activeLabel: "Fire Cero Beam" },
    'Hollow Reiatsu':          { flag: 'hollowCharging',   activeLabel: "Release" },
    /* Like Hollow Reiatsu, this one stuns the unit holding it, so it has to be listed here or
       there is no way to ever let it go. */
    'Cero Charge':             { flag: 'ceroCharging',     activeLabel: "Release the Cero" },
    '[Blattokinesis]':         { flag: 'blattokinesis',    activeLabel: "Stop Building" },
    'Restriction Level Zero':  { flag: 'levelZero',        activeLabel: "Situation B" },
    'Nullification: Emotions': { flag: 'emotionsOff',      activeLabel: "Feel Again" },
    'Preparation Boosting':    { flag: 'prepBoosting',     activeLabel: "Stop Preparing" }
};
// Ichigo (Hero)'s Hollow capstone. Quoted in full on the sheet, so the checks share this.
// Chaos Spawning multiplies the gap between enemy spawns by this. Lower = tighter packs.
const CHAOS_SPAWN_INTERVAL = 0.5;

// Kars (Perfect Lifeform)'s [Transformation] order. The bar and nextKarsTransformation() both read it.
const KARS_MODE_ORDER = ['Mammalia', 'Aves', 'Reptilia', 'Amphibia', 'Perfect'];

const VASTOLORDE_PASSIVE = "\"If you aren't willing to assert your strength and retain the crown, then I'll destroy you…\"";

/* Ichigo (Hero)'s crown reacts to ANY unit leaving the field, sold or shattered. Unit.sell() calls
   this itself, but several removals never go through sell() (fusing two parents, Soul Sell, the
   Mahoraga sacrifice, and anything that simply flips `active`), so they call it directly. `leaving`
   is the unit on its way out, which is skipped so a unit can't react to its own removal. */
/* ULTRON, Recycling. A machine coming apart is worth most of a [Reconstruction] bar to any
   Ultron whose Range it broke inside, which is what makes a field of cheap husks an income
   rather than an expense. Called from breakSummon and from sell, so a husk that is picked off
   by something else pays out exactly the same. */
function notifySummonBroke(summon) {
    if (!gameEngine || !gameEngine.units || !summon) return;
    gameEngine.units.forEach(u => {
        if (!u.active || u.id === summon.id) return;
        if (!u.passives.some(p => p.type === 'Recycling')) return;
        if (Math.hypot(u.x - summon.x, u.y - summon.y) > u.getStats(true).rng) return;
        u.gainReconstruction(ULTRON.recycle);
        gameEngine.visualEffects.push(new DamageNumber(u.x, u.y - 44, "♻️ RECYCLING", "#2ecc71"));
    });
}

function notifyVastolordeAllies(leaving, reason) {
    if (!gameEngine || !gameEngine.units) return;
    gameEngine.units.forEach(u => {
        if (!u.active || (leaving && u.id === leaving.id) || u.vastolorde) return;
        if (!u.passives.some(p => p.type === VASTOLORDE_PASSIVE)) return;
        u.becomeVastolorde(reason);
    });
}
const TOGGLE_ACTIVE_BG = "#e74c3c";
const TOGGLE_IDLE_BG = "linear-gradient(45deg, #444, #222)";

/* ================= CAMOUFLAGE =================
   Camouflaged enemies (Hidden / Stalker and their higher tiers) can't be picked as a TARGET unless
   the unit has a reason to see them. Everything that doesn't pick a target, splash from an attack
   aimed elsewhere, aura ticks, traps, entrance damage, ignores camouflage entirely and never calls
   into here. Keeping the rule in one function means new "sees camo" passives only get added once. */
function canUnitSeeCamo(unit) {
    if (!unit) return false;
    // Granted for a window by Johnny's Golden Ratio, or permanently by Mahoraga's adaptation.
    if ((unit.camoSightTimer || 0) > 0 || unit.camoSightPermanent) return true;
    const p = unit.passives || [];
    // Six Eyes (110) and Byakugan (104): anyone wearing either sees camo (Dec 14, was Gojo (Strongest) only).
    if (typeof unit.hasEquip === 'function' && (unit.hasEquip(110) || unit.hasEquip(104))) return true;
    // Yhwach (A) / Yhwach (Soul King): The Almighty sees what is coming, hidden or not (Dec 14).
    if (p.some(x => x.type === "The Almighty" || x.type === "The Almighty One")) return true;
    // Kars (Perfect Lifeform)'s senses, and the Reptilia mode's tongue.
    if (p.some(x => x.type === "[Immediate Senses]" || x.type === "[Tracking Tongue]")) return true;
    // The Ninja Monkey line sees camo from the moment it's placed, no upgrades needed.
    if (p.some(x => x.type === "Ninja")) return true;
    return false;
}

// Is this enemy inside a [Shining] Kars (Light Pillar)'s range? The list of shining Kars is built once
// per frame, since this runs for every unit against every camouflaged enemy.
function camoLitByShining(enemy) {
    if (typeof gameEngine === 'undefined' || !gameEngine || !gameEngine.units) return false;
    const c = camoLitByShining._cache;
    if (!c || c.frame !== gameEngine._frameId) {
        const lit = gameEngine.units.filter(u => u.active && u.shiningActive).map(u => ({ x: u.x, y: u.y, r: u.getStats().rng }));
        camoLitByShining._cache = { frame: gameEngine._frameId, lit };
    }
    return camoLitByShining._cache.lit.some(k => Math.hypot(k.x - enemy.x, k.y - enemy.y) <= k.r);
}

// Can `unit` legally TARGET `enemy` right now? Wamuu's horn is a partial answer: he only sees a
// camouflaged enemy once it has closed to within half his range.
function canUnitTarget(unit, enemy, rng) {
    if (!enemy || !enemy.isCamo) return true;
    // REVEALED: dragged into the open, so every unit can see it while it lasts.
    if (enemy.statuses && enemy.statuses.some(s => s.type === 'revealed')) return true;
    if (canUnitSeeCamo(unit)) return true;
    // Kars (Light Pillar), [Shining]: anything standing in his lit range is visible to every unit (Dec 14).
    if (camoLitByShining(enemy)) return true;
    // Sharingan (103): hidden enemies inside half the Range can be targeted (Dec 14).
    if (unit && typeof unit.hasEquip === 'function' && unit.hasEquip(103)) {
        const reach = (rng != null ? rng : unit.getStats().rng) * SHARINGAN_SIGHT;
        if (Math.hypot(enemy.x - unit.x, enemy.y - unit.y) <= reach) return true;
    }
    // Zero (pet), Leading The Way: hidden enemies inside half the Range can be targeted (Dec 13).
    if (unit && typeof unit.hasPetPassive === 'function' && unit.hasPetPassive('leading_the_way')) {
        const reach = (rng != null ? rng : unit.getStats().rng) * CHRISTMAS_EXTRAS.zeroSight;
        if (Math.hypot(enemy.x - unit.x, enemy.y - unit.y) <= reach) return true;
    }
    // Mai, Thermal Scopes: three quarters of her Range is lit up whatever is standing in it.
    if (unit && (unit.passives || []).some(p => p.type === "Thermal Scopes")) {
        const reach = (rng != null ? rng : unit.getStats().rng) * MAI.thermalRange;
        if (Math.hypot(enemy.x - unit.x, enemy.y - unit.y) <= reach) return true;
    }
    if (unit && (unit.passives || []).some(p => p.type === "Wind Sensing Horn")) {
        const reach = (rng != null ? rng : unit.getStats().rng) * 0.5;
        return Math.hypot(enemy.x - unit.x, enemy.y - unit.y) <= reach;
    }
    return false;
}

/* What a unit's TRAITS do to its placement and upgrade prices. Only the Hyper Trait "Warlord"
   uses this today (it pays double for its damage), but it is the one place any future cost-altering
   trait should hook into. Works off a source unit so the price can be shown before placement. */
function traitCostMult(sourceUnit) {
    let mult = 1;
    getTraitNames(sourceUnit).forEach(t => { const d = TRAITS[t]; if (d && d.costMult) mult *= d.costMult; });
    return mult;
}

// Persists which stat's buff/debuff breakdown is expanded in the unit control panel
// across re-renders (that panel's HTML is rebuilt every game tick while a unit is selected).
let statBreakdownOpen = { dmg: false, spa: false, rng: false };
function toggleStatBreakdown(key) {
    statBreakdownOpen[key] = !statBreakdownOpen[key];
    if (gameEngine && gameEngine.selectedUnit) gameEngine.updateUnitControl(gameEngine.selectedUnit);
}

/* ================= GAME ENGINE ================= */
/* =========================================================
   PATH SUMMON
   ========================================================= */
class PathSummon {
    constructor(path, pathIdx, hp, damage, color, summonerId = null, radius = 10) {
        this.path = path;
        this.pathIdx = pathIdx; // Start index
        this.x = path[pathIdx].x;
        this.y = path[pathIdx].y;
        
        this.hp = hp;
        this.maxHp = hp;
        this.damage = damage;
        this.color = color || "#a29bfe";
        this.speed = 60;
        this.radius = radius;
        this.active = true;
        this.summonerId = summonerId;
        
        this.targetIdx = this.pathIdx - 1;
    }

    // Mahito (Modulo) "Soul Reawakening": when a Transfigured Human is killed on the track,
    // 15% chance to respawn it at the start (end) of the track.
    _maybeReawaken() {
        if (!this.reawaken || Math.random() >= 0.15 || !gameEngine || !gameEngine.pathSummons) return;
        const endIdx = this.path.length - 1;
        const rev = new PathSummon(this.path, endIdx, this.maxHp, this.maxHp, this.color, this.summonerId, this.radius);
        rev.reawaken = true;
        gameEngine.pathSummons.push(rev);
        gameEngine.visualEffects.push(new DamageNumber(this.path[endIdx].x, this.path[endIdx].y - 10, "REAWAKEN", "#a29bfe"));
    }

    update(dt) {
        if (this.hp <= 0) { this._maybeReawaken(); this.active = false; return; }
        if (this.targetIdx < 0) { this.active = false; return; }

        const p1 = {x: this.x, y: this.y};
        const p2 = this.path[this.targetIdx];
        
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dist = Math.hypot(dx, dy);
        
        if (dist <= this.speed * dt) {
            this.x = p2.x;
            this.y = p2.y;
            this.pathIdx--;
            this.targetIdx--;
        } else {
            const angle = Math.atan2(dy, dx);
            this.x += Math.cos(angle) * this.speed * dt;
            this.y += Math.sin(angle) * this.speed * dt;
        }

        if (gameEngine && gameEngine.enemies) {
            for (let e of gameEngine.enemies) {
                if (e.active && Math.hypot(e.x - this.x, e.y - this.y) < (this.radius + e.radius)) {
                    
                    // FIX: Capture the enemy's health BEFORE we obliterate it into the negatives
                    const enemyHpBeforeHit = Math.max(0, e.hp); 
                    
                    e.takeDamage(this.hp, null, { color: this.color });
                    
                    // Subtract the positive HP so the summon actually loses health
                    this.hp -= enemyHpBeforeHit; 
                    
                    gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: this.radius * 2, color: this.color, duration: 0.2 }));
                    
                    if (this.hp <= 0) {
                        this._maybeReawaken();
                        this.active = false;
                        break;
                    }
                }
            }
        }
    }

    draw(ctx) {
        ctx.save();
        ctx.fillStyle = this.color;
        ctx.shadowBlur = 10;
        ctx.shadowColor = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI*2);
        ctx.fill();
        ctx.fillStyle = "black"; ctx.fillRect(this.x - 10, this.y - (this.radius + 5), 20, 3);
        ctx.fillStyle = "#0f0"; ctx.fillRect(this.x - 10, this.y - (this.radius + 5), 20 * (Math.max(0, this.hp)/this.maxHp), 3);
        ctx.restore();
    }
}

class GameEngine {
    constructor() { 
        this.active = false;
        this.paused = false;
        this.bgIntervalId = null; // background simulation pump (keeps the game running while tabbed out)
        this.simulating = false; // true while Fast Forward owns the loop
        this.ffCancelled = false;
        this.gameSpeed = 1.0;
        this.speedOptions = [1.0, 2.0, 2.5, 3, 5];
        this.speedIndex = 0;
        this.bannedUnits = []; 
        this.pathSummons = [];
        
        this.baseWidth = 1400; 
        this.baseHeight = 800; 
        this.scale = 1;
        this.offsetX = 0;
        this.offsetY = 0;
        this.mousePos = { x: 0, y: 0 };

        this.targetingAbilityCallback = null; 
        this.truePattyActive = false; // New Global Flag
        this.revivalMode = false;
        this.placementCallback = null; 
        this.todoRocks =[];
    }

    init() {
        this.resizeCanvas();
        window.addEventListener('resize', () => this.resizeCanvas());

        this.populateSpeedMenu();

        canvas.addEventListener('mousemove', (e) => {
            if (this.paused) return;
            const rect = canvas.getBoundingClientRect();
            this.mousePos.x = (e.clientX - rect.left - this.offsetX) / this.scale + (this.cameraX || 0);
            this.mousePos.y = (e.clientY - rect.top - this.offsetY) / this.scale + (this.cameraY || 0);
        });

        canvas.addEventListener('click', (e) => {
            document.getElementById('speed-menu').style.display = 'none';
            if (!this.paused) this.handleClick(e);
        });

        // --- Scrolling maps: drag, wheel or arrow keys to look around a map bigger than the view ---
        canvas.addEventListener('wheel', (e) => {
            if (!this.isScrollableMap()) return;
            let dx = e.deltaX, dy = e.deltaY;
            if (e.shiftKey && !dx) { dx = dy; dy = 0; }                 // Shift + wheel goes sideways
            if (!this.canScrollY() && !dx) { dx = dy; dy = 0; }         // a map that only scrolls sideways takes the plain wheel sideways
            this.panCamera(dx * 0.8, dy * 0.8);
            e.preventDefault();
        }, { passive: false });
        canvas.addEventListener('mousedown', (e) => {
            if (!this.isScrollableMap() || this.placingUnit) return;
            this._dragPan = { active: true, startX: e.clientX, startY: e.clientY, startCamX: this.cameraX || 0, startCamY: this.cameraY || 0, moved: 0 };
        });
        window.addEventListener('mousemove', (e) => {
            if (!this._dragPan || !this._dragPan.active) return;
            const dx = (e.clientX - this._dragPan.startX) / this.scale;
            const dy = (e.clientY - this._dragPan.startY) / this.scale;
            this._dragPan.moved = Math.hypot(dx, dy);
            this.cameraX = this._dragPan.startCamX; this.cameraY = this._dragPan.startCamY;
            this.panCamera(-dx, -dy);
        });
        window.addEventListener('mouseup', () => { if (this._dragPan) this._dragPan.active = false; });

        document.addEventListener('keydown', (e) => {
            if (!this.active) return;
            // Typing in a text box (the dev menu, a rename field) is not a hotkey.
            const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
            if (typing) return;
            const mgo = document.getElementById('minigame-overlay');
            if (e.key === 'Escape' && mgo && mgo.style.display === 'flex') return; // Esc is closing the phone, not pausing
            if (e.key === 'Escape') {
                if (this.placingUnit) this.cancelPlacement();
                else if (this.targetingAbilityCallback) this.targetingAbilityCallback = null;
                else if (this.revivalMode) { // Allow cancelling revival
                    this.revivalMode = false;
                    this.renderSlots();
                    showNotification("Revival cancelled.", "info");
                }
                else if (this.selectedUnit) { this.selectedUnit = null; this.hideUnitControl(); }
                else this.togglePause();
            }
            if (e.key === 'f' || e.key === 'F') toggleUnitManager();

            // Arrow keys scroll a map that's bigger than the view.
            const arrow = { ArrowLeft: [-120, 0], ArrowRight: [120, 0], ArrowUp: [0, -120], ArrowDown: [0, 120] }[e.key];
            if (arrow && this.isScrollableMap()) {
                this.panCamera(arrow[0], arrow[1]);
                e.preventDefault();
            }

            if ((e.key === 't' || e.key === 'T') && e.shiftKey) {
                if (!e.repeat) this.upgradeAll();
            } else if (e.key === 't' || e.key === 'T') {
                if (this.selectedUnit) this.selectedUnit.upgrade();
            }
            if ((e.key === 'x' || e.key === 'X') && this.selectedUnit && !e.repeat) {
                const u = this.selectedUnit;
                if (u.active) this.requestSell(u);
            }

            if (this.paused) return;
            if (['1','2','3','4','5'].includes(e.key)) this.selectSlotByIndex(parseInt(e.key) - 1);
            if (e.code === 'Space' && !this.waveActive) this.startWave();
        });
        
        document.getElementById('unit-passives-info-btn').onclick = () => {
            if (this.selectedUnit) this.showPassivesModal(this.selectedUnit);
        };

        document.getElementById('unit-control-close').onclick = () => {
            this.selectedUnit = null;
            this.hideUnitControl();
        };

        const popupWrapper = document.getElementById('unit-control-popup-wrapper');
        const header = document.getElementById('unit-control-top-bar');
        if (header && popupWrapper) {
            header.style.cursor = 'move';
            let isDragging = false;
            let startX, startY, initialLeft, initialTop;

            header.addEventListener('mousedown', (e) => {
                isDragging = true;
                const rect = popupWrapper.getBoundingClientRect();
                startX = e.clientX;
                startY = e.clientY;
                initialLeft = rect.left;
                initialTop = rect.top;
                
                popupWrapper.style.bottom = 'auto';
                popupWrapper.style.left = initialLeft + 'px';
                popupWrapper.style.top = initialTop + 'px';
                popupWrapper.style.transform = 'none';
            });

            window.addEventListener('mousemove', (e) => {
                if (!isDragging) return;
                e.preventDefault(); 
                popupWrapper.style.left = (initialLeft + (e.clientX - startX)) + 'px';
                popupWrapper.style.top = (initialTop + (e.clientY - startY)) + 'px';
            });

            window.addEventListener('mouseup', () => { isDragging = false; });
        }
    }

    resizeCanvas() {
        const container = document.getElementById('game-container');
        if(container.style.display === 'none') return;
        /* The backing store follows devicePixelRatio, so browser zoom (and HiDPI screens) get a
           canvas with real pixels behind every CSS pixel instead of a stretched, blocky one. All
           layout math below stays in CSS pixels; draw() folds `dpr` into the base transform. */
        this.dpr = Math.max(1, window.devicePixelRatio || 1);
        const cssW = container.clientWidth, cssH = container.clientHeight;
        canvas.width = Math.round(cssW * this.dpr);
        canvas.height = Math.round(cssH * this.dpr);
        const scaleX = cssW / this.baseWidth;
        const scaleY = cssH / this.baseHeight;
        this.scale = Math.min(scaleX, scaleY);
        this.offsetX = (cssW - (this.baseWidth * this.scale)) / 2;
        this.offsetY = (cssH - (this.baseHeight * this.scale)) / 2;
    }

    reset(mode, mapKey, options = {}) {
        this.mode = mode;
        this.mapKey = mapKey;
        player.stats.matchesPlayed = (player.stats.matchesPlayed || 0) + 1;
        this.mapData = (this.mode === 'raid') ? RAID_MAPS[mapKey]
                     : (this.mode === 'unique') ? UNIQUE_STAGES[mapKey]
                     : MAPS[mapKey];
        this.challengeType = options.challengeType || 'normal';
        this.rewardMult = options.rewardMult || 1.0; 

        if (this.mapData.paths) {
            this.path = this.mapData.paths[0]; 
            this.paths = this.mapData.paths;
        } else {
            this.path = this.mapData.path;
            this.paths = [this.path];
        }

        this.act = options.act || null;
        this.difficulty = options.difficulty || 1.0;

        this.wave = 1;
        this.lives = 5;
        this.lifeLost = false; // for the "Flawless" achievement
        this.matchDamage = {};  // per-unit damage & kills for the post-match breakdown
        this.traps = [];        // stationary summons (Bullet Holes etc.)
        /* MAP SIZE (see mapSize()). A 'fit' map is shown whole: the view IS the map, so resizeCanvas()
           scales any size to the screen. A 'scroll' map keeps the standard 1400×800 view and pans
           across whatever doesn't fit, sideways, up and down, or both; Unique Stages scroll unless
           they say otherwise. */
        const size = mapSize(this.mapData);
        this.cameraMode = (this.mapData && this.mapData.camera) || (this.mode === 'unique' ? 'scroll' : 'fit');
        const scrolls = this.cameraMode === 'scroll';
        this.worldWidth = scrolls ? ((this.mapData && this.mapData.mapWidth) || options.mapWidth || DEFAULT_MAP_W) : size.w;
        this.worldHeight = size.h;
        this.baseWidth = scrolls ? Math.min(this.worldWidth, DEFAULT_MAP_W) : size.w;
        this.baseHeight = scrolls ? Math.min(this.worldHeight, DEFAULT_MAP_H) : size.h;
        this.cameraX = 0;
        this.cameraY = 0;

        /* PORTAL PATHS (see mapPortals()). portalMap[from] = to. A path only reached through a portal
           is never spawned on, so enemies can't appear halfway through the route. */
        this.portalMap = {};
        mapPortals(this.mapData).forEach(p => { this.portalMap[p.from] = p.to; });
        const portalExits = new Set(Object.values(this.portalMap));
        this.spawnPathIndices = this.paths.map((_, i) => i).filter(i => !portalExits.has(i));
        if (!this.spawnPathIndices.length) this.spawnPathIndices = [0];
        this.money = 600;
        this.enemies = [];
        this.units = [];
        this.visualEffects = [];
        this.waveActive = false;
        this.enemiesToSpawn = 0;
        this.spawnTimer = 0;
        this.placingUnit = null;
        this.selectedUnit = null;
        this.mousePos = {x:0, y:0};
        this.bannedUnits = []; 
        this.targetingAbilityCallback = null;
        this.pathSummons = [];
        this.truePattyActive = false; // Reset flag
        this.wanderingBoss = null;    // set by rollWanderingBoss() if a Wandering Unit shows up
        this.ghosts = [];             // Ghost Placements waiting on money, oldest first
        this.projectiles = [];        // shots in the air from "Monkey" units
        this.darkFountain = null;     // Kris' [Dark Fountain], at most one per match
        this.turnIndex = 0;           // whose turn it is in the Turn-Based order
        this.turnWait = 0;            // how long the current holder still has to wait
        this.ninjaCloneCD = 0;        // Shadow Clone is on a GLOBAL cooldown, shared by every Ninja Monkey
        this.ninjaSabotageCD = 0;
        this.wanderingWave = 0;

        // Indexed by act-1. Extends past 6 for long maps like Steel Ball Run (9 Acts).
        this.wavesPerAct = [10, 15, 20, 25, 30, 40, 50, 60, 75];
        this.maxWaves = 0;
        this.eventDef = null;   // set below for event stages only

        if (this.mode === 'story' || this.mode === 'raid') this.maxWaves = this.wavesPerAct[this.act - 1];
        else if (this.mode === 'challenge') this.maxWaves = 20;
        else if (this.mode === 'portal') this.maxWaves = 15 + (this.portalTier * 3); // T1=18, T2=21 ... T6=33
        else if (this.mode === 'event') {
            // An endless event (the Christmas Mansion) has no last wave: it pays as you go instead.
            this.eventDef = (typeof EVENTS_DB !== 'undefined' ? EVENTS_DB : []).find(ev => ev.mapKey === mapKey) || null;
            this.maxWaves = (this.eventDef && this.eventDef.endless) ? 0 : 20;
        }
        else if (this.mode === 'unique') this.maxWaves = (this.mapData && this.mapData.maxWaves) || 30;
        else if (this.mode === 'looping') {
            this.loopFloor = options.loopFloor || 1;
            this.loopRoom = options.loopRoom || 1;
            this.loopBoss = !!options.loopBoss;
            this.maxWaves = this.loopBoss ? (10 + this.loopFloor * 2) : (7 + this.loopFloor); // boss rooms are longer
        }

        // Portal mode state
        this.portalTier = options.portalTier || 1;
        this.portalModifiers = options.portalModifiers || [];
        this.portalEmpoweredStack = 0;
        this.portalRelentlessPool = [];
        this.portalCursedTimer = 0;
        this.portalAttackSpeedPenalty = 0;

        // Running total of the periodic Infinite-mode rewards (every 25 waves) earned THIS run,
        // shown on the end screen regardless of how the run ends.
        this.infiniteRunRewards = { gems: 0, shards: {}, rerollShards: 0 };
        // What an endless event run has paid out so far (see payEndlessEventWave()).
        this.eventRunRewards = { currency: 0, capsules: 0 };
        /* CHRISTMAS MANSION CARDS (see MANOR_CARDS). Only an event with a card draft gets this.
           cards: id -> copies taken · candyPct: total Candy Cane Gain % · drafts: dealt hands waiting to
           be picked, oldest first · freeze: real seconds left before a wave may start. */
        this.manor = ((this.mode === 'event' && this.eventDef && this.eventDef.cards) || this.mode === 'infinite') ? {
            cards: {}, candyPct: 0, chaosNext: false, drafts: [], freeze: 0,
            reversalCasts: 0, hauntClock: 0, ghosts: [], draftSeq: 0
        } : null;
        if (typeof renderManorCards === 'function') renderManorCards();

        this.paused = false;
        this.simulating = false;
        this.ffCancelled = false;
        this.ffGeneration = (this.ffGeneration || 0) + 1; // invalidate any fast-forward batch still pending from the previous match
        this.gameSpeed = player.settings.defaultSpeed || 1.0;
        document.getElementById('speed-btn').innerText = `${this.gameSpeed}x`;
        const ffBtn = document.getElementById('fastforward-btn');
        if (ffBtn) ffBtn.style.display = (this.mode === 'infinite') ? 'inline-block' : 'none';
        document.getElementById('pause-menu').style.display = 'none';
        document.getElementById('start-wave-btn').style.display = 'block';
        document.getElementById('game-end-screen').style.display = 'none';

        const ui = document.getElementById('game-ui');
        const btn = document.getElementById('unit-manager-toggle');
        ui.classList.remove('collapsed');
        btn.classList.remove('collapsed');
        btn.innerHTML = '▼';

        this.startTime = Date.now();

        this.updateHUD();
        this.renderSlots();
        this.hideUnitControl();
        
        this.resizeCanvas();
        setTimeout(() => this.resizeCanvas(), 50);
    }

    winGame() {
        this.active = false;
        let rewards = { gems: 0, shards: {}, unit: null, equip: null, items: [] };
        // Lucky Drop / Ultra Lucky potions raise every drop chance through rMult (Dec 13).
        const _luck = stageLuckMults();
        const rMult = (this.rewardMult || 1.0) * _luck.drop; 

        if (this.mode === 'challenge') {
            const type = this.challengeType || 'normal';
            player.challenge[type].completed = true;
            const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

            if (type === 'normal') {
                if (Math.random() < Math.min(0.98, 0.85 * rMult)) rewards.shards.Rare = Math.floor(randInt(10, 15) * rMult);
                if (Math.random() < Math.min(0.98, 0.75 * rMult)) rewards.shards.Epic = Math.floor(randInt(5, 10) * rMult);
                if (Math.random() < Math.min(0.98, 0.50 * rMult)) rewards.shards.Legendary = Math.floor(randInt(3, 5) * rMult);
                if (Math.random() < Math.min(0.98, 0.25 * rMult)) rewards.shards.Mythic = Math.floor(randInt(2, 3) * rMult);
                if (Math.random() < Math.min(0.98, 0.15 * rMult)) {
                    let amt = Math.floor(randInt(1, 2) * rMult);
                    rewards.shards.Celestial = amt;
                    player.shards.Celestial = (player.shards.Celestial || 0) + amt;
                }
            } else if (type === 'daily') {
                rewards.shards.Rare = Math.floor(randInt(20, 25) * rMult);
                rewards.shards.Epic = Math.floor(randInt(15, 20) * rMult);
                rewards.shards.Legendary = Math.floor(randInt(10, 15) * rMult);
                rewards.shards.Mythic = Math.floor(randInt(5, 10) * rMult);
                let celAmount = Math.floor(randInt(3, 5) * rMult);
                rewards.shards.Celestial = celAmount;
                player.shards.Celestial = (player.shards.Celestial || 0) + celAmount;
            }

            if (rewards.shards.Rare) player.shards.Rare += rewards.shards.Rare;
            if (rewards.shards.Epic) player.shards.Epic += rewards.shards.Epic;
            if (rewards.shards.Legendary) player.shards.Legendary += rewards.shards.Legendary;
            if (rewards.shards.Mythic) player.shards.Mythic += rewards.shards.Mythic;

        } else if (this.mode === 'event') {
            // Event stage win: give event rewards + chance at T1 portal
            const eventData = EVENTS_DB.find(ev => ev.mapKey === this.mapKey);
            if (eventData) {
                (eventData.extraRewards || []).forEach(r => {
                    if (Math.random() < r.chance) {
                        const amt = Math.floor(Math.random() * (r.max - r.min + 1) + r.min);
                        if (r.name === 'Gems') { rewards.gems += amt; player.gems += amt; player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + amt; }
                        else if (r.name.includes('Shard')) { rewards.shards[r.rarity] = (rewards.shards[r.rarity] || 0) + amt; player.shards[r.rarity] = (player.shards[r.rarity] || 0) + amt; }
                    }
                });
                if (Math.random() < eventData.portalChance) {
                    player.items['portal_t1'] = (player.items['portal_t1'] || 0) + 1;
                    rewards.items.push('portal_t1');
                }
            }

        } else if (this.mode === 'portal') {
            // Portal win: Candy Canes by tier (v1.4, Summer Capsules and new Portals are retired).
            const tier = this.portalTier;
            const candy = Math.round((PORTAL_CANDY_REWARD[tier] || PORTAL_CANDY_REWARD[1]) * (1 + this.zeroCandyPct() / 100));
            player.currencies = player.currencies || {};
            player.currencies.candy = (player.currencies.candy || 0) + candy;
            rewards.candy = candy;

            if (tier === 6) {
                // The Secret Portal still has its chance at a Secret pet.
                if (Math.random() < 0.20) {
                    const secretPets = PETS_DB.filter(p => p.rarity === 'Secret' && !player.petInventory.includes(p.id));
                    if (secretPets.length > 0) {
                        const picked = secretPets[Math.floor(Math.random() * secretPets.length)];
                        player.petInventory.push(picked.id);
                        rewards.items.push(`pet:${picked.id}`);
                    }
                }
            }

        } else if (this.mode === 'looping') {
            // Looping Rooms: gems scale with floor; clearing a boss room grants shards (and a Christmas Capsule every 3rd floor).
            const floor = this.loopFloor || 1;
            rewards.gems += 30 * floor + (this.loopBoss ? 100 * floor : 0);
            if (this.loopBoss) {
                const amt = Math.min(6, floor);
                rewards.shards.Legendary = (rewards.shards.Legendary || 0) + amt;
                player.shards.Legendary = (player.shards.Legendary || 0) + amt;
                if (floor % 3 === 0) {
                    player.items['halloween_capsule'] = (player.items['halloween_capsule'] || 0) + 1;
                    rewards.items.push('halloween_capsule');
                }
            }

        } else if (this.mode === 'unique') {
            if (typeof trackQuestProgress === 'function') trackQuestProgress('BEAT_UNIQUE', { stageKey: this.mapKey });
            // Unique Stages carry their own flat reward list.
            (this.mapData.rewards || []).forEach(r => {
                if (r.type === 'unit') {
                    if ((Math.random() * 100) < (r.chance || 100)) {
                        const u = generateUnit(r.id); player.inventory.push(u); rewards.unit = u;
                    }
                } else if (r.type === 'item') {
                    if ((Math.random() * 100) < (r.chance || 100)) { player.items[r.id] = (player.items[r.id] || 0) + 1; rewards.items.push(r.id); }
                } else if ((Math.random() * 100) < (r.chance || 100)) {
                    const amt = Math.floor(Math.random() * (r.max - r.min + 1) + r.min);
                    if (r.name && r.name.includes("Shard")) {
                        rewards.shards[r.rarity] = (rewards.shards[r.rarity] || 0) + amt;
                        player.shards[r.rarity] = (player.shards[r.rarity] || 0) + amt;
                    } else rewards.gems += amt;
                }
            });

        } else if (this.mode === 'story' || this.mode === 'raid') {
            const progressObj = this.mode === 'story' ? player.storyProgress : player.raidProgress;
            showNotification(`Act ${this.act} Complete!`, 'success');
            
            const currentProgress = progressObj[this.mapKey] || 0;
            if (this.act > currentProgress) {
                progressObj[this.mapKey] = this.act;
            }

            const possibleRewards = this.mapData.actRewards[this.act] || [];
            
            possibleRewards.forEach(r => {
                let dropped = false;
                const pityKey = `${r.type}_${r.id}_${this.mapKey}_${this.act}`;
                let currentPity = player.stagePity[pityKey] || 0;
                const adjustedPity = r.pity ? Math.ceil(r.pity / rMult) : 9999;
                const adjustedChance = r.chance ? (r.chance * rMult) : 0;
                
                // First, check if pity guarantees the drop
                if (r.pity && currentPity >= adjustedPity) {
                    dropped = true;
                } 
                // If not, roll for the chance
                else if ((Math.random() * 100) < adjustedChance) {
                    dropped = true;
                }

                if (dropped) {
                    if (r.type === 'unit') {
                        const droppedUnit = generateUnit(r.id);
                        player.inventory.push(droppedUnit);
                        rewards.unit = droppedUnit;
                    } else if (r.type === 'equip') {
                        const equipItem = EQUIPMENT_DB.find(e => e.id === r.id);
                        if (!player.equipmentInventory.includes(equipItem.id)) {
                            player.equipmentInventory.push(equipItem.id);
                        }
                        rewards.equip = equipItem;
                    } else if (r.type === 'item') {
                        player.items[r.id] = (player.items[r.id] || 0) + 1;
                        rewards.items.push(r.id);
                    }
                    if(r.pity) player.stagePity[pityKey] = 0; // Reset pity on drop
                } else {
                    if(r.pity) player.stagePity[pityKey] = currentPity + rMult; // Increment pity if no drop
                }
                
                // Handle non-pity rewards (gems, shards)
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
        }

        /* Wandering Boss: its rewards sit on top of the stage's own, and only if its LAST phase
           actually went down. Letting it walk into the base still wins the stage, but that's all. */
        if (this.wanderingBoss && this.wanderingBoss.defeated) {
            const def = this.wanderingBoss.def;
            rewards.wandering = { name: def.name, color: def.color, image: def.image, units: [], gems: 0 };
            (def.rewards || []).forEach(r => {
                if ((Math.random() * 100) >= (r.chance == null ? 100 : r.chance)) return;
                if (r.type === 'unit') {
                    const u = generateUnit(r.id);
                    player.inventory.push(u);
                    rewards.wandering.units.push(u);
                } else if (r.type === 'item') {
                    player.items[r.id] = (player.items[r.id] || 0) + 1;
                    rewards.items.push(r.id);
                } else if (r.name && r.name.includes("Shard")) {
                    const amt = Math.floor((Math.random() * (r.max - r.min + 1) + r.min) * rMult);
                    rewards.shards[r.rarity] = (rewards.shards[r.rarity] || 0) + amt;
                    player.shards[r.rarity] = (player.shards[r.rarity] || 0) + amt;
                } else if (r.name === "Gems") {
                    const amt = Math.floor((Math.random() * (r.max - r.min + 1) + r.min) * rMult);
                    rewards.gems += amt;
                    rewards.wandering.gems += amt;
                }
            });
            if (typeof unlockAchievement === 'function') unlockAchievement('ms_wandering');
        }

        /* Lucky Drop / Ultra Lucky (Dec 13): the currency bonus lands on top of everything above,
           and then this win spends one of the Lucky Drop potion's stages. */
        if (_luck.currency > 1) {
            if (rewards.gems) rewards.gems = Math.floor(rewards.gems * _luck.currency);
            if (rewards.candy) {
                const extra = Math.floor(rewards.candy * (_luck.currency - 1));
                player.currencies.candy = (player.currencies.candy || 0) + extra;
                rewards.candy += extra;
            }
        }
        const _dropLeft = spendLuckyDropStage();
        if (_dropLeft != null) showNotification(_dropLeft > 0 ? `🍀 Lucky Drop: ${_dropLeft} stage${_dropLeft === 1 ? '' : 's'} left.` : "🍀 Your Lucky Drop Potion has run out.", 'info');

        setTimeout(() => endGame('win', rewards), 1500);
    }

    start() {
        this.active = true;
        this.lastTime = performance.now();
        animationFrameId = requestAnimationFrame((t) => this.loop(t));
        // Background pump: requestAnimationFrame is frozen while the tab is hidden, so this timer
        // keeps the simulation advancing. Background timers are throttled (~1s), but they still
        // fire, so the game keeps running when you tab out instead of freezing. It shares
        // lastTime with the rAF loop, so whichever fires first consumes the elapsed time and they
        // never double-simulate.
        if (this.bgIntervalId) clearInterval(this.bgIntervalId);
        this.bgIntervalId = setInterval(() => { if (this.active) this.advance(performance.now()); }, 200);
    }

    stop() {
        this.active = false;
        cancelAnimationFrame(animationFrameId);
        if (this.bgIntervalId) { clearInterval(this.bgIntervalId); this.bgIntervalId = null; }
    }

    loop(timestamp = 0) {
        if (!this.active) return;
        this.advance(timestamp);
        this.draw();
        // Evaluate state-based (combat) achievements about once a second.
        if (typeof checkCombatAchievements === 'function' && (!this._achCheckAt || timestamp - this._achCheckAt > 1000)) {
            this._achCheckAt = timestamp;
            checkCombatAchievements();
        }
        animationFrameId = requestAnimationFrame((t) => this.loop(t));
    }

    // Advances the simulation by the real time elapsed since the last tick, in small fixed
    // sub-steps so nothing teleports even after a long catch-up (e.g. returning from a background
    // tab). Called by both the rAF loop (foreground, smooth) and the background setInterval.
    advance(now) {
        let real = (now - this.lastTime) / 1000;
        this.lastTime = now;
        if (!(real > 0)) return;                 // negative / first-frame guard
        if (real > SIM_MAX_CATCHUP) real = SIM_MAX_CATCHUP; // drop backlog beyond the cap
        if (this.paused) return;                 // time is consumed, but we don't simulate while paused
        if (this.manor && this.manor.freeze > 0) this.tickManorFreeze(real);

        // Total game-time to simulate this tick, capped so a large catch-up can't freeze the tab.
        let gameTime = real * this.gameSpeed;
        const maxGameTime = SIM_MAX_SUBSTEPS * SIM_FIXED_STEP;
        if (gameTime > maxGameTime) gameTime = maxGameTime;

        const steps = Math.max(1, Math.ceil(gameTime / SIM_FIXED_STEP));
        const stepDt = gameTime / steps;         // <= SIM_FIXED_STEP, so it stays teleport-safe
        for (let i = 0; i < steps && this.active; i++) this.update(stepDt);
    }

    // Simulates ahead to a target wave (or Infinity for "until failure") without rendering,
    // drives update() directly in chunks instead of through the wall-clock-based advance(),
    // reusing the same fixed-step constants so behavior matches real play exactly.
    fastForwardTo(targetWave) {
        if (this.mode !== 'infinite') { showNotification("Fast Forward is only available in Infinite mode.", 'error'); return; }
        if (this.simulating) return;
        if (targetWave <= this.wave) { showNotification("Already at or past that wave.", 'error'); return; }

        cancelAnimationFrame(animationFrameId);
        if (this.bgIntervalId) { clearInterval(this.bgIntervalId); this.bgIntervalId = null; }

        // A generation token so a stray setTimeout-scheduled batch() from a PREVIOUS fast-forward
        // (or a match that ended/reset while one was still pending) can't clobber this run's state.
        this.ffGeneration = (this.ffGeneration || 0) + 1;
        const myGen = this.ffGeneration;

        this.simulating = true;
        this.ffCancelled = false;
        const savedAutoPlay = player.settings.autoPlay;
        const savedAutoSkip = player.settings.autoSkip;
        player.settings.autoPlay = false;
        player.settings.autoSkip = false;

        const FF_MAX_WAVE = 100000;
        const FF_MAX_MS = 30000;
        const startTime = performance.now();

        const overlay = document.getElementById('fastforward-overlay');
        const barFill = document.getElementById('fastforward-bar-fill');
        const barPercent = document.getElementById('fastforward-bar-percent');
        const waveTextEl = document.getElementById('fastforward-wave-text');
        const progressEl = document.getElementById('fastforward-progress');
        const targetLabel = targetWave === Infinity ? 'Failure' : `Wave ${targetWave}`;
        if (overlay) overlay.style.display = 'flex';
        if (progressEl) progressEl.innerText = `Fast-forwarding to ${targetLabel}`;

        // Tracks the enemy count for whichever wave is currently being simulated, so the bar
        // reflects THIS wave's progress (spawned+killed / total) rather than overall FF progress,
        // it fills once per wave, resetting as each new wave starts.
        let waveTotalEnemies = this.enemiesToSpawn + this.enemies.length;

        const setBar = (pct) => {
            const clamped = Math.max(0, Math.min(100, Math.round(pct * 100)));
            if (barFill) barFill.style.width = clamped + '%';
            if (barPercent) barPercent.innerText = clamped + '%';
        };

        const finish = (resumeLive) => {
            this.simulating = false;
            player.settings.autoPlay = savedAutoPlay;
            player.settings.autoSkip = savedAutoSkip;
            if (overlay) overlay.style.display = 'none';
            saveGame(); // persist whatever was earned during the run, notifications/saves were suppressed while simulating
            updateUI();
            if (resumeLive && this.active) this.start();
        };

        const batch = () => {
            if (myGen !== this.ffGeneration) return; // superseded by a newer fast-forward or a match reset, abandon silently
            if (this.ffCancelled) { finish(true); return; }
            if (!this.active) { finish(false); return; } // died, updateHUD() below already queued endGame('lose')

            for (let i = 0; i < SIM_MAX_SUBSTEPS; i++) {
                if (!this.waveActive && this.enemiesToSpawn === 0 && this.enemies.length === 0 && this.wave < targetWave) {
                    this.startWave();
                    waveTotalEnemies = this.enemiesToSpawn; // fresh wave, reset the bar's basis
                }
                this.update(SIM_FIXED_STEP);
                if (!this.active || this.wave >= targetWave) break;
            }
            this.updateHUD(); // also runs the lives<=0 death check that draw() would normally trigger

            if (!this.active) { finish(false); return; }
            if (this.wave >= targetWave) {
                setBar(1);
                showNotification(`Fast-forwarded to Wave ${this.wave}!`, 'success');
                finish(true);
                return;
            }
            if (this.wave > FF_MAX_WAVE || (performance.now() - startTime) > FF_MAX_MS) {
                showNotification("Fast Forward stopped, this was taking a while. Resuming here.", 'info');
                finish(true);
                return;
            }

            const resolved = waveTotalEnemies - this.enemiesToSpawn - this.enemies.length;
            setBar(waveTotalEnemies > 0 ? resolved / waveTotalEnemies : 0);
            if (waveTextEl) waveTextEl.innerText = `Simulating Wave ${this.wave}...`;
            setTimeout(batch, 0);
        };

        setTimeout(batch, 0);
    }

    cancelFastForward() {
        this.ffCancelled = true;
    }

    /* ================= HORSE RIDER CIRCUIT (moving towers) =================
       Every placed 'Horse Rider' contributes its placement spot as a node. Those nodes form a
       closed circuit (2 riders = a line ridden back and forth, 3 = a triangle, 4 = a rectangle…)
       and each rider gallops that loop at its own Horse Speed, keeping its relative starting
       offset so they chase each other rather than stacking up. */
    updateHorseRiders(dt) {
        const riders = this.units.filter(u => u.active && getUnitTags(u).includes('Horse Rider'));
        if (!riders.length) return;

        // A lone rider just sits on its spot, a circuit needs at least two nodes.
        if (riders.length < 2) {
            const solo = riders[0];
            solo.x = solo.homeX; solo.y = solo.homeY;
            this.updateHorseTimers(solo, dt, riders);
            return;
        }

        // Circuit nodes, in placement order so the shape is stable as riders come and go.
        const nodes = riders.map(r => ({ x: r.homeX, y: r.homeY }));
        const segs = [];
        let total = 0;
        for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i], b = nodes[(i + 1) % nodes.length];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            segs.push({ a, b, len });
            total += len;
        }
        if (total <= 0) return;

        riders.forEach((r, i) => {
            const speed = Math.max(5, r.getStats().horseSpeed || HORSE_BASE_SPEED);
            const advanced = r.raceDist + speed * dt;
            // Crossing the loop boundary is one completed lap.
            if (advanced >= total) {
                if (r.passives.some(p => p.type === '"Nante toori mawari michi.."')) {
                    if (!r.lapStacks) r.lapStacks = [];
                    r.lapStacks.push(10);
                    this.visualEffects.push(new DamageNumber(r.x, r.y - 50, `LAP x${r.lapStacks.length}`, "#d4af37"));
                }
                // Any Johnny riding counts toward the first stage of his quest.
                if (/^Johnny/.test(r.db.name) && typeof trackQuestProgress === 'function') trackQuestProgress('JOHNNY_LAPS', {});
            }
            r.raceDist = advanced % total;
            // Stagger each rider around the loop by its own node offset so they stay spread out.
            let offset = 0;
            for (let k = 0; k < i; k++) offset += segs[k].len;
            let d = (r.raceDist + offset) % total;
            for (const s of segs) {
                if (d <= s.len) {
                    const t = s.len > 0 ? d / s.len : 0;
                    r.x = s.a.x + (s.b.x - s.a.x) * t;
                    r.y = s.a.y + (s.b.y - s.a.y) * t;
                    break;
                }
                d -= s.len;
            }
            this.updateHorseTimers(r, dt, riders);
        });
    }

    /* Tusk and any other `followsSummoner` stand trails its owner. Tusk (Act 4) breaks off to hunt
       when Johnny's SPIN is over half, and snaps back the moment it drops below. */
    updateStands(dt) {
        this.units.forEach(u => {
            if (!u.active || !u.db.followsSummoner) return;
            const owner = this.units.find(o => o.active && o.id === u.summonerId);
            if (!owner) return;

            // Tusk is never upgraded directly, it simply mirrors whatever Johnny is sitting on.
            if (u.level !== owner.level) {
                u.level = owner.level;
                if (owner.pathLevels) u.pathLevels = { ...owner.pathLevels };
                u._statsCache = null;
            }

            let tx = owner.x - 26, ty = owner.y + 14;   // trailing just behind the rider
            const hunts = (u.passives.some(p => p.type === "True Stand Power") &&
                           owner.spinMax > 0 && (owner.spin || 0) > owner.spinMax * 0.5)
                       || owner.overuseTimer > 0;                    // Overuse frees him for 3s
            if (hunts) {
                let best = null, bestD = Infinity;
                this.enemies.forEach(e => {
                    if (!e.active) return;
                    const d = Math.hypot(e.x - u.x, e.y - u.y);
                    if (d < bestD) { bestD = d; best = e; }
                });
                if (best) { tx = best.x; ty = best.y; }
            }
            // Ease toward the target so it reads as a trailing stand rather than a teleport.
            u.x += (tx - u.x) * Math.min(1, dt * 8);
            u.y += (ty - u.y) * Math.min(1, dt * 8);

            // "Chumimin!", hand Johnny back a slice of his bar every 5s.
            const chumi = u.passives.find(p => p.type === "Chumimin!");
            if (chumi) {
                u.chumiTimer = (u.chumiTimer || 0) + dt;
                if (u.chumiTimer >= 5) {
                    u.chumiTimer = 0;
                    const pct = /20%/.test(chumi.desc) ? 0.20 : 0.25;
                    if (owner.spinMax > 0) {
                        owner.spin = Math.min(owner.spinMax, (owner.spin || 0) + owner.spinMax * pct * owner.spinGainMult());
                        this.visualEffects.push(new DamageNumber(u.x, u.y - 26, "Chumimin!", "#d4af37"));
                    }
                }
            }
        });
    }

    // Johnny-style units summon their Tusk once, as close to themselves as possible.
    spawnTuskFor(unit) {
        if (!unit.db.summonsTusk || unit.tuskSpawned) return;
        /* The Stand has no inventory entry of its own, so it is built straight off Johnny's copy.
           That way it inherits his account level, grade and stars instead of defaulting to a blank
           one, and every later upgrade keeps it in step (see updateStands). */
        const js = unit.sourceUnit || {};
        const src = {
            dbId: unit.db.summonsTusk,
            uid: 'tusk_' + Math.random().toString(36).slice(2),
            level: js.level || 1, exp: js.exp || 0,
            grade: js.grade || 'SSS',
            stars: js.stars || 0, redStars: js.redStars || 0
        };
        const spot = this.findClosestValidPlacement(unit.x, unit.y) || { x: unit.x - 26, y: unit.y + 14 };
        const tusk = new Unit(spot.x, spot.y, src, -1, { isClone: false, summonerId: unit.id });
        tusk.level = unit.level;                    // the Stand mirrors Johnny's upgrade level
        tusk.inheritLoadoutFrom(unit);
        this.units.push(tusk);
        if (typeof tusk.onPlace === 'function') tusk.onPlace();
        unit.tuskSpawned = true;
        this.visualEffects.push(new DamageNumber(spot.x, spot.y - 30, "TUSK!", "#d4af37"));
        return tusk;
    }

    // Per-rider timers: the "Hey Ya!" speed reroll and the Collision-Zone "Unbeatable Luck" check.
    updateHorseTimers(r, dt, riders) {
        // "Hey Ya!", every 5s, reroll Horse Speed between -50% and +50%. A negative roll forces
        // the NEXT roll positive (+1%..+100%), so a bad streak can't stack.
        if (r.passives.some(p => p.type === "Hey Ya!")) {
            r.heyYaTimer -= dt;
            if (r.heyYaTimer <= 0) {
                r.heyYaTimer = 5;
                let pct;
                if (r.heyYaWasNegative) { pct = 0.01 + Math.random() * 0.99; r.heyYaWasNegative = false; }
                else { pct = (Math.random() - 0.5); r.heyYaWasNegative = pct < 0; }
                r.heyYaMult = Math.max(0.1, 1 + pct);
                this.visualEffects.push(new DamageNumber(r.x, r.y - 34, `HEY YA! ${pct >= 0 ? '+' : ''}${Math.round(pct * 100)}%`, pct >= 0 ? '#2ecc71' : '#e74c3c'));
            }
        }
        // "Unbeatable Luck", 1-in-20 each second while another rider shares the Collision Zone.
        if (r.passives.some(p => p.type === "Unbeatable Luck")) {
            r.luckyTickTimer -= dt;
            if (r.luckyTickTimer <= 0) {
                r.luckyTickTimer = 1;
                const contested = riders.some(o => o !== r && Math.hypot(o.x - r.x, o.y - r.y) <= HORSE_COLLISION_RADIUS);
                if (contested && Math.random() < 0.05) {
                    r.horseSpeedMult = (r.horseSpeedMult || 1) * 1.5;
                    r.luckyCritBonus = (r.luckyCritBonus || 0) + 0.25;
                    this.visualEffects.push(new DamageNumber(r.x, r.y - 48, "UNBEATABLE LUCK!", "#f1c40f"));
                }
            }
        }
    }

    /* Draws the Horse Rider circuit: a pulsing glowing node on every rider's spot, glowing lines
       between them, and chevrons sliding along each line to show which way the loop runs. */
    drawRaceTrack(ctx) {
        const riders = this.units.filter(u => u.active && getUnitTags(u).includes('Horse Rider'));
        if (riders.length < 2) return;

        const t = Date.now() / 1000;
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);      // 0..1 breathing
        const nodes = riders.map(r => ({ x: r.homeX, y: r.homeY }));

        ctx.save();
        ctx.lineCap = 'round';

        // --- glowing lines between consecutive nodes ---
        ctx.shadowBlur = 12 + pulse * 10;
        ctx.shadowColor = '#3bb0ff';
        ctx.strokeStyle = `rgba(59,176,255,${0.35 + pulse * 0.3})`;
        ctx.lineWidth = 3 + pulse * 1.5;
        ctx.beginPath();
        nodes.forEach((n, i) => { i === 0 ? ctx.moveTo(n.x, n.y) : ctx.lineTo(n.x, n.y); });
        ctx.closePath();
        ctx.stroke();

        // --- chevrons sliding along each segment, pointing the way the loop travels ---
        ctx.shadowBlur = 8;
        ctx.fillStyle = `rgba(150,215,255,${0.6 + pulse * 0.4})`;
        for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i], b = nodes[(i + 1) % nodes.length];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            if (len < 1) continue;
            const ang = Math.atan2(b.y - a.y, b.x - a.x);
            const spacing = 70;
            const count = Math.max(1, Math.floor(len / spacing));
            const slide = (t * 55) % spacing;            // marching offset
            for (let k = 0; k < count; k++) {
                const d = (k * spacing + slide) % len;
                const px = a.x + Math.cos(ang) * d;
                const py = a.y + Math.sin(ang) * d;
                ctx.save();
                ctx.translate(px, py);
                ctx.rotate(ang);
                ctx.beginPath();                          // a ">" chevron
                ctx.moveTo(-5, -5); ctx.lineTo(5, 0); ctx.lineTo(-5, 5);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }
        }

        // --- pulsing node rings on each rider's home spot ---
        nodes.forEach(n => {
            ctx.shadowBlur = 14 + pulse * 10;
            ctx.shadowColor = '#3bb0ff';
            ctx.strokeStyle = `rgba(59,176,255,${0.55 + pulse * 0.35})`;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(n.x, n.y, 13 + pulse * 4, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = `rgba(59,176,255,${0.10 + pulse * 0.12})`;
            ctx.fill();
        });

        ctx.restore();
    }

    /* The unit panel's ability buttons. Christmas Mansion's Burnout reacts to a MANUAL ability (never
       a toggle) that actually went off, which shows as its cooldown starting or it being spent. */
    useAbilityFromPanel(unit, ability) {
        const name = ability.type;
        const cdBefore = unit.abilityCooldowns[name] || 0, usedBefore = !!(unit.usedAbilities && unit.usedAbilities[name]);
        unit.useAbility(name);
        const burnout = this.manorCount('burnout');
        if (!burnout || /toggle ability/i.test(ability.desc || '')) return;
        const fired = ((unit.abilityCooldowns[name] || 0) > 0 && cdBefore <= 0) || (!usedBefore && unit.usedAbilities && unit.usedAbilities[name]);
        if (!fired || !unit.active) return;
        unit.manorBurnout = 10 * burnout;
        this.visualEffects.push(new DamageNumber(unit.x, unit.y - 52, `🔥 BURNOUT ${10 * burnout}s`, '#e67e22'));
    }

    /* ================= [DARK FOUNTAIN] =================
       One zone, owned by whoever opened it. Opening a second closes the first, which is what
       "only one can exist at a time" means in practice. */
    openDarkFountain(unit) {
        this.darkFountain = { x: unit.x, y: unit.y, radius: DARK_FOUNTAIN.radius, ownerId: unit.id };
        this.visualEffects.push(new VisualEffect('circle', { x: unit.x, y: unit.y, size: DARK_FOUNTAIN.radius, color: 'rgba(108,52,131,0.55)', duration: 0.8 }));
        this.visualEffects.push(new DamageNumber(unit.x, unit.y - 50, "🌑 DARK FOUNTAIN", DARK_FOUNTAIN.color));
    }

    // The fountain closes with its owner, so a shattered Kris takes the whole party's kit with him.
    updateDarkFountain() {
        if (!this.darkFountain) return;
        const owner = this.units.find(u => u.id === this.darkFountain.ownerId && u.active);
        if (!owner) { this.darkFountain = null; return; }
        this.darkFountain.x = owner.x;
        this.darkFountain.y = owner.y;
    }

    inDarkFountain(unit) {
        const f = this.darkFountain;
        if (!f || !unit) return false;
        return Math.hypot(unit.x - f.x, unit.y - f.y) <= f.radius;
    }

    // Painted under the units, so it reads as ground rather than as something standing on it.
    /* CHROLLO's line. Which unit he is copying is the whole of his kit, and there is no other
       way to tell from the board, so it is drawn rather than only written on the panel. */
    drawChrolloLines(ctx) {
        this.units.forEach(u => {
            if (!u.active || !u.db.copiesNearest) return;
            const mark = u.chrolloMark();
            if (!mark) return;
            ctx.save();
            ctx.strokeStyle = CHROLLO.lineColor;
            ctx.globalAlpha = 0.55;
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 5]);
            ctx.beginPath();
            ctx.moveTo(u.x, u.y);
            ctx.lineTo(mark.x, mark.y);
            ctx.stroke();
            ctx.restore();
        });
    }

    drawDarkFountain(ctx) {
        const f = this.darkFountain;
        if (!f) return;
        const pulse = 0.18 + 0.07 * Math.sin(Date.now() / 400);
        const grad = ctx.createRadialGradient(f.x, f.y, 4, f.x, f.y, f.radius);
        grad.addColorStop(0, 'rgba(108,52,131,' + (pulse + 0.25) + ')');
        grad.addColorStop(1, 'rgba(108,52,131,0)');
        ctx.save();
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(155,89,182,0.55)';
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
    }

    /* ================= TURN ORDER =================
       "Wait Your Turn!": Turn-Based units fight in sequence rather than all at once. Lightners and
       Darkners are always part of it whether or not their sheet lists the tag ("Recruited!"), and
       a unit can be handed the tag mid-match (Kris' [COMMAND]), which is what turnBasedGranted is. */
    isTurnBased(unit) {
        if (!unit || !unit.db) return false;
        if (unit.turnBasedGranted) return true;
        const tags = unit.db.tags || [];
        return tags.includes('Turn-Based') || tags.includes('Lightner') || tags.includes('Darkner');
    }

    /* The order itself, earliest placed first. Cached per tick: unit stats ask for this constantly
       (the party damage bonus is in every member's stat computation) and rebuilding a sorted list
       for each of those would be the single most expensive thing on the field. */
    turnOrder() {
        const frame = this._frameId || 0;
        if (this._turnOrderFrame === frame && this._turnOrderCache) return this._turnOrderCache;
        this._turnOrderFrame = frame;
        this._turnOrderCache = this.units
            .filter(u => u.active && this.isTurnBased(u))
            .sort((a, b) => (a.placeSeq || 0) - (b.placeSeq || 0));
        return this._turnOrderCache;
    }

    // Whose turn it is right now, or null when nobody is in the order.
    turnHolder() {
        const order = this.turnOrder();
        if (!order.length) return null;
        return order[(this.turnIndex || 0) % order.length];
    }

    // A party of one is always up; otherwise it must be this unit's turn and the wait must be over.
    isUnitsTurn(unit) {
        const order = this.turnOrder();
        if (order.length <= 1) return true;
        if ((this.turnWait || 0) > 0) return false;
        return this.turnHolder() === unit;
    }

    /* Hand the turn on. 'wait' is how long the NEXT unit must hold off, which is the SPA of the
       unit that just swung, so a slow member genuinely slows the whole party down. Passing 0 is a
       skip: nothing was spent, so nobody waits. */
    passTurnFrom(unit, wait) {
        const order = this.turnOrder();
        if (!order.length) { this.turnIndex = 0; this.turnWait = 0; return; }
        const i = order.indexOf(unit);
        this.turnIndex = ((i < 0 ? (this.turnIndex || 0) : i) + 1) % order.length;
        this.turnWait = Math.max(0, wait || 0);
    }

    /* Nobody gets to hold the party hostage. The unit whose turn it is might be stunned, asleep,
       resting or simply gone, none of which ever reaches the attack code that would pass the turn
       on, so the stall is broken here instead. */
    updateTurnOrder(dt) {
        if (this.turnWait > 0) this.turnWait -= dt;
        const order = this.turnOrder();
        if (!order.length) { this.turnIndex = 0; this.turnWait = 0; return; }
        if (this.turnWait > 0) return;
        const holder = this.turnHolder();
        if (!holder || !holder.active || holder.isStunned || holder.isResting ||
            (holder.statuses && holder.statuses.some && holder.statuses.some(s => s.type === 'sleeping'))) {
            this.passTurnFrom(holder, 0);
        }
    }

    /* The PARTY COMMANDER. A passive can claim the role for its own unit (Kris' "Leader's SOUL");
       with nothing claiming it, the first Lightner or Darkner in the order leads. Recomputed live,
       so losing the commander promotes whoever is next rather than leaving the party headless. */
    partyCommander() {
        const party = this.turnOrder().filter(u => {
            const tags = u.db.tags || [];
            return tags.includes('Lightner') || tags.includes('Darkner');
        });
        if (!party.length) return null;
        return party.find(u => u.passives.some(p => p.type === "Leader's SOUL")) || party[0];
    }

    /* Keep the Party Commander passive on exactly one unit. Granted, not printed, because which
       unit holds it is a question only the live field can answer. */
    syncPartyCommander() {
        const cmd = this.partyCommander();
        this.units.forEach(u => {
            if (!u.active) return;
            const has = u.passives.some(p => p.type === "Party Commander");
            if (u === cmd && !has) {
                u.grantPassive({ ...PARTY_COMMANDER_PASSIVE }, { from: "Recruited!", color: '#f1c40f' });
            } else if (u !== cmd && has) {
                u.passives = u.passives.filter(p => p.type !== "Party Commander");
            }
        });
    }

    // Scroll the camera, clamped to the map's edges.
    panCamera(dx, dy = 0) {
        const maxX = Math.max(0, (this.worldWidth || this.baseWidth) - this.baseWidth);
        const maxY = Math.max(0, (this.worldHeight || this.baseHeight) - this.baseHeight);
        this.cameraX = Math.max(0, Math.min(maxX, (this.cameraX || 0) + dx));
        this.cameraY = Math.max(0, Math.min(maxY, (this.cameraY || 0) + dy));
    }
    canScrollX() { return (this.worldWidth || this.baseWidth) > this.baseWidth; }
    canScrollY() { return (this.worldHeight || this.baseHeight) > this.baseHeight; }
    isScrollableMap() { return this.canScrollX() || this.canScrollY(); }

    togglePause() {
        this.paused = !this.paused;
        document.getElementById('pause-menu').style.display = this.paused ? 'flex' : 'none';
        document.getElementById('speed-menu').style.display = 'none';
        if(!this.paused) this.lastTime = performance.now();
    }
    
    populateSpeedMenu() {
        const menu = document.getElementById('speed-menu');
        menu.innerHTML = '';
        this.speedOptions.forEach(speed => {
            const btn = document.createElement('button');
            btn.className = 'speed-option-btn';
            btn.innerText = `${speed}x`;
            btn.onclick = (e) => {
                e.stopPropagation();
                this.setSpeed(speed);
            };
            menu.appendChild(btn);
        });
    }

    setSpeed(speed) {
        this.gameSpeed = speed;
        this.speedIndex = this.speedOptions.indexOf(speed);
        document.getElementById('speed-btn').innerText = `${speed}x`;
        document.getElementById('speed-menu').style.display = 'none';
        if (speed >= 5 && typeof unlockAchievement === 'function') unlockAchievement('gen_speed_max');
    }

    toggleSpeedMenu() {
        const menu = document.getElementById('speed-menu');
        const isOpen = menu.style.display === 'flex';
        menu.style.display = isOpen ? 'none' : 'flex';
        if (!isOpen) {
            const currentSpeedIndex = this.speedOptions.indexOf(this.gameSpeed);
            Array.from(menu.children).forEach((btn, index) => {
                btn.classList.toggle('active', index === currentSpeedIndex);
            });
        }
    }

    update(dt) {
        /* One tick = one stats "frame". Units recompute getStats() constantly (a busy field was
           measured at ~480 calls a tick across only nine units, because most auras ask every other
           unit for its stats), and a full computation walks the whole unit list. Stamping a frame
           id here lets Unit.getStats() serve the same answer to every caller within one tick.
           `_inTick` keeps the cache confined to the simulation: menu and panel code always
           recomputes, so nothing on screen can ever show a stale number. */
        this._frameId = (this._frameId || 0) + 1;
        this._inTick = true;
        try {
            this._updateSim(dt);
        } finally {
            this._inTick = false;
        }
    }

    _updateSim(dt) {
        if (this.waveActive && this.enemiesToSpawn > 0) {
            this.spawnTimer -= dt;
            if (this.spawnTimer <= 0) {
                this.spawnEnemy();
                let spawnInterval = Math.max(0.1, 1.0 - (this.wave * 0.02));
                if (this.hasModifier('rushing')) spawnInterval *= 0.80;
                // Chaos Spawning (setting, on by default): the same wave, packed tighter. Every
                // enemy still spawns, they just arrive in half the time and bunch up on the track.
                if (player.settings.chaosSpawning) spawnInterval *= CHAOS_SPAWN_INTERVAL;
                this.spawnTimer = spawnInterval;
                this.enemiesToSpawn--;
            }
        } 
        else if (this.waveActive && this.enemiesToSpawn === 0) {
            const notFinalWave = (this.maxWaves === 0 || this.wave < this.maxWaves);
            if (player.settings.autoSkip && notFinalWave) {
                this.waveEnd(); 
                this.startWave(); 
            }
            else if (this.enemies.length === 0) {
                this.waveEnd();
            }
        }

        // Portal: Cursed, units lose 10% attack speed per minute, capped at -40%
        if (this.hasModifier('cursed') && this.waveActive) {
            this.portalCursedTimer += dt;
            this.portalAttackSpeedPenalty = Math.min(0.40, Math.floor(this.portalCursedTimer / 60) * 0.10);
        }

        /* Is ANY support spell running right now? One pass here replaces every unit asking the
           same question inside its own stat computation. The same pass re-wards the allies being
           supported, because that ward is what stops them being stunned or debuffed. */
        this.supportActive = false;
        this.units.forEach(u => { if (u.active) u.supportWarded = false; });
        this.units.forEach(u => {
            if (!u.active || !u.supportTargets || !u.supportTargets.length || u.isStunned) return;
            const sp = u.currentSpell && u.currentSpell();
            if (!sp || !sp.supportMode) return;
            this.supportActive = true;
            u.supportTargets.forEach(id => {
                const ally = this.units.find(a => a.active && a.id === id);
                if (ally) ally.supportWarded = true;
            });
        });
        this.updateDarkFountain();
        this.updateTurnOrder(dt);
        this.syncPartyCommander();
        this.updateManor(dt);
        if (this.ninjaCloneCD > 0) this.ninjaCloneCD -= dt;
        if (this.ninjaSabotageCD > 0) this.ninjaSabotageCD -= dt;

        // Dabura VS Mahoraga (Clash), Domain Expansion window countdown
        if (this.daburaMahoragaDomain && this.daburaMahoragaDomain.timer > 0) {
            this.daburaMahoragaDomain.timer -= dt;
        }

        this.enemies.forEach(e => e.update(dt));
        this.units.forEach(u => {
            u.update(dt, this.enemies);
            // Auto-upgrade logic
            if (u.autoUpgrade) {
                u.upgrade();
            }
        });
        this.visualEffects.forEach(v => v.update(dt));

        this.enemies = this.enemies.filter(e => e.active);
        this.pathSummons.forEach(s => s.update(dt)); 
        this.pathSummons = this.pathSummons.filter(s => s.active); 
        
        /* Any unit leaving the field, by whatever route, re-renders the slot bar. Slot handlers
           used to trust what they saw at render time, so a removal that never called renderSlots()
           left a slot looking placed to a click while its hotkey happily placed the unit again. */
        const before = this.units.length;
        this.units = this.units.filter(u => u.active);
        if (this.units.length !== before && !this.simulating) this.renderSlots();
        this.updateGhosts();
        this.visualEffects = this.visualEffects.filter(v => v.active);
        // Counted once here rather than per hit, so takeDamage can check it for free.
        this.dmgNumberCount = this.visualEffects.reduce((n, v) => n + (v instanceof DamageNumber ? 1 : 0), 0);

        // Traps sit still and wait for something to walk into them.
        if (!this.traps) this.traps = [];
        this.traps.forEach(t => t.update(dt));
        this.traps = this.traps.filter(t => t.active);

        // Shots in the air move after the enemies have, so they can't be dodged by a teleport.
        if (!this.projectiles) this.projectiles = [];
        this.projectiles.forEach(p => p.update(dt));
        this.projectiles = this.projectiles.filter(p => p.active);
        if (this.projectiles.length > MAX_PROJECTILES) this.projectiles.splice(0, this.projectiles.length - MAX_PROJECTILES);

        // Horse Riders gallop their shared circuit before anything reads their position this tick.
        this.updateHorseRiders(dt);
        // Stands trail their owner, so they must move AFTER the riders have.
        this.updateStands(dt);
        // Johnny-likes summon their Tusk once they're on the field.
        this.units.forEach(u => { if (u.active && u.db.summonsTusk && !u.tuskSpawned) this.spawnTuskFor(u); });
        // D4C clone lifetimes, Love Train drift, and the Menger Sponge collision.
        this.updateD4C(dt);

        // Auto-refresh popup if a unit is selected
        if (this.selectedUnit && this.selectedUnit.active) {
            this.updateUnitControl(this.selectedUnit);
        } else if (this.selectedUnit && !this.selectedUnit.active) {
            this.selectedUnit = null;
            this.hideUnitControl();
        }

        this.updateHUD();
    }

    draw() {
        const dpr = this.dpr || 1;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);   // 1 unit = 1 CSS pixel from here on
        ctx.fillStyle = "#2c3e50";
        ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);

        // A scrolling map can be bigger than the screen: the camera pans across the world.
        ctx.translate(this.offsetX - (this.cameraX || 0) * this.scale, this.offsetY - (this.cameraY || 0) * this.scale);
        ctx.scale(this.scale, this.scale);

        this.drawTerrain(ctx);
        if (this.mapData.paths) {
            this.mapData.paths.forEach((p, i) => this.drawPathStyled(ctx, p, MAP_PATH_COLORS[i % MAP_PATH_COLORS.length]));
        } else {
            this.drawPathStyled(ctx, this.path, this.mapData.pathColor || "#95a5a6");
        }

        this.drawPortals(ctx);

        if (this.todoRocks) {
            this.todoRocks.forEach(r => {
                ctx.fillStyle = '#7f8c8d';
                ctx.beginPath(); ctx.arc(r.x, r.y, 15, 0, Math.PI*2); ctx.fill();
                ctx.fillStyle = '#fff'; ctx.font = '10px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('ROCK', r.x, r.y);
            });
        }
        if (this.placementCallback) {
            ctx.strokeStyle = "#2ecc71"; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(this.mousePos.x, this.mousePos.y, 15, 0, Math.PI * 2); ctx.stroke();
            ctx.font = "bold 14px sans-serif"; ctx.fillStyle = "#2ecc71"; ctx.fillText("PLACE HERE", this.mousePos.x, this.mousePos.y - 25);
        }

        if (this.showAllRanges) {
            ctx.save();
            ctx.setLineDash([4, 6]);
            ctx.lineWidth = 1;
            this.units.forEach(u => {
                if (!u.active || u === this.selectedUnit) return;
                const r = u.getStats().rng;
                if (!(r > 0)) return;
                ctx.beginPath(); ctx.arc(u.x, u.y, r, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(59,155,255,0.035)'; ctx.fill();
                ctx.strokeStyle = 'rgba(124,192,255,0.35)'; ctx.stroke();
            });
            ctx.restore();
        }
        if (this.selectedUnit) this.selectedUnit.drawSelection(ctx);

        // Haschwalth Bond, a glowing line between Yhwach and its tagged Quincy partner
        this.units.forEach(u => {
            if (u.active && u.haschwalthTargetId != null) {
                const partner = this.units.find(p => p.id === u.haschwalthTargetId && p.active);
                if (partner) {
                    ctx.save();
                    ctx.strokeStyle = "rgba(93, 173, 226, 0.7)";
                    ctx.lineWidth = 3;
                    ctx.shadowBlur = 8;
                    ctx.shadowColor = "#5dade2";
                    ctx.beginPath();
                    ctx.moveTo(u.x, u.y);
                    ctx.lineTo(partner.x, partner.y);
                    ctx.stroke();
                    ctx.restore();
                }
            }
        });

        this.drawDarkFountain(ctx);
        this.drawChrolloLines(ctx);
        this.units.forEach(u => { if (u && typeof u.draw === 'function') u.draw(ctx); });
        this.drawGhosts(ctx);

        // Gojo's Red/Blue Orb towers, drawn ON TOP of the normal unit body (which is a dark circle
        // that would otherwise bury them on the dark map) as a big, bright, pulsing glowing orb.
        this.units.forEach(u => {
            if (!u.active || !(u.db.name === "Red Orb" || u.db.name === "Blue Orb")) return;
            const isRed = u.db.name === "Red Orb";
            const core = isRed ? "#ff5a5a" : "#5ab6ff";
            const glow = isRed ? "#e74c3c" : "#3498db";
            const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 220);
            const r = 15 + 5 * pulse;
            ctx.save();
            // Outer glow halo
            ctx.globalAlpha = 0.5 + 0.3 * pulse;
            ctx.shadowBlur = 28; ctx.shadowColor = glow;
            const grad = ctx.createRadialGradient(u.x, u.y, 2, u.x, u.y, r);
            grad.addColorStop(0, "#ffffff");
            grad.addColorStop(0.4, core);
            grad.addColorStop(1, glow);
            ctx.fillStyle = grad;
            ctx.beginPath(); ctx.arc(u.x, u.y, r, 0, Math.PI * 2); ctx.fill();
            // Bright ring
            ctx.globalAlpha = 1;
            ctx.lineWidth = 2.5; ctx.strokeStyle = "#fff";
            ctx.beginPath(); ctx.arc(u.x, u.y, r + 2, 0, Math.PI * 2); ctx.stroke();
            ctx.restore();
        });

        this.enemies.forEach(e => e.draw(ctx));
        (this.projectiles || []).forEach(p => p.draw(ctx));
        this.drawManorGhosts(ctx);
        (this.traps || []).forEach(t => t.draw(ctx));   // under the units, on the ground
        this.pathSummons.forEach(s => s.draw(ctx));
        this.visualEffects.forEach(v => { if (typeof v.draw === 'function') v.draw(ctx); });
        
        if(this.placingUnit) {
            const stats = Unit.calculateStats(this.placingUnit);
            const isValid = this.isValidPlacement(this.mousePos.x, this.mousePos.y, this.placingOwnGhost());
            const ghosting = this.money < this.slotPlacementCost(this.placingUnit, this.placingSlotIndex);
            ctx.fillStyle = isValid ? "rgba(0, 255, 0, 0.2)" : "rgba(255, 0, 0, 0.2)";
            ctx.beginPath();
            ctx.arc(this.mousePos.x, this.mousePos.y, stats.rng, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = isValid ? "rgba(0, 255, 0, 0.8)" : "rgba(255, 0, 0, 0.8)";
            ctx.stroke();
            
            // Preview the unit's actual portrait (honoring an equipped skin), not just its emoji.
            const db = getUnitDb(this.placingUnit.dbId);
            let previewSrc = sImage(db);
            const pSkinId = (!isSpoiled(db) && this.placingSlotIndex != null && player.skinTeam) ? player.skinTeam[this.placingSlotIndex] : null;
            if (pSkinId) {
                const skinData = ITEMS_DB.find(i => i.id === pSkinId);
                if (skinData && skinTargetsUnit(skinData, db.id)) previewSrc = skinData.skinImage;
            }
            const pImg = previewSrc ? getUnitImage(previewSrc) : null;
            if (ghosting) {
                ctx.save();
                ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.fillStyle = '#dfe6ff';
                ctx.strokeText('👻 GHOST', this.mousePos.x, this.mousePos.y + 32);
                ctx.fillText('👻 GHOST', this.mousePos.x, this.mousePos.y + 32);
                ctx.restore();
            }
            if (pImg && pImg.complete && pImg.naturalHeight !== 0) {
                ctx.save();
                if (ghosting) ctx.globalAlpha = 0.45;
                ctx.beginPath();
                ctx.arc(this.mousePos.x, this.mousePos.y, 18, 0, Math.PI * 2);
                ctx.clip();
                ctx.drawImage(pImg, this.mousePos.x - 18, this.mousePos.y - 18, 36, 36);
                ctx.restore();
            } else {
                ctx.font = '32px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillStyle = '#fff';
                ctx.fillText(sIcon(db), this.mousePos.x, this.mousePos.y);
            }
        }

        this.drawRaceTrack(ctx);

        if (this.targetingAbilityCallback) {
            ctx.strokeStyle = "#06b2d4";
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(this.mousePos.x, this.mousePos.y, 30, 0, Math.PI * 2);
            ctx.stroke();
            ctx.font = "bold 14px sans-serif";
            ctx.fillStyle = "#06b2d4";
            ctx.fillText("SELECT TARGET", this.mousePos.x, this.mousePos.y - 40);
        }

        // Pinned to the top of the screen, outside the world transform.
        if (this.wanderingBoss) this.drawWanderingBar(ctx);
    }

    // FIX: Updated to check ALL paths
    /* Where something already on the board may WALK. Placement also keeps towers 25px apart,
       which is right for putting one down and wrong for one moving under its own power: it
       stands inside its own radius, and a unit walking AWAY from a neighbour starts inside the
       neighbour's, so every step it could take is rejected and it never moves at all. This asks
       only the two questions that still matter once a unit is in play. */
    canWalkTo(x, y) {
        if (x < 20 || y < 20 || x > this.worldWidth - 20 || y > this.worldHeight - 20) return false;
        const pathBuffer = 35;
        for (const path of this.paths) {
            for (let i = 0; i < path.length - 1; i++) {
                const p1 = path[i], p2 = path[i + 1];
                const lenSq = Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2);
                if (lenSq === 0) continue;
                let t = ((x - p1.x) * (p2.x - p1.x) + (y - p1.y) * (p2.y - p1.y)) / lenSq;
                t = Math.max(0, Math.min(1, t));
                const px = p1.x + t * (p2.x - p1.x), py = p1.y + t * (p2.y - p1.y);
                if (Math.hypot(x - px, y - py) < pathBuffer) return false;
            }
        }
        return true;
    }

    /* `ignoreUnit` is for a unit that is WALKING rather than being placed: it stands within the
       placement radius of itself, so without this it could never take a step. */
    isValidPlacement(x, y, ignoreGhost = null, ignoreUnit = null) {
        const placementRadius = 25;
        // Only active units block placement, a shattered/inactive unit still lingering in the
        // array this tick shouldn't reserve its old spot (matters for fusion/summon relocation).
        if (this.units.some(u => u.active && u !== ignoreUnit && Math.hypot(u.x - x, u.y - y) < placementRadius)) return false;
        // A ghost holds its spot for the unit it's waiting on.
        if ((this.ghosts || []).some(g => g !== ignoreGhost && Math.hypot(g.x - x, g.y - y) < placementRadius)) return false;

        const pathBuffer = 35;
        
        for (const path of this.paths) {
            for (let i = 0; i < path.length - 1; i++) {
                const p1 = path[i]; const p2 = path[i+1];
                const len_sq = Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2);
                if (len_sq == 0) continue;
                let t = ((x - p1.x) * (p2.x - p1.x) + (y - p1.y) * (p2.y - p1.y)) / len_sq;
                t = Math.max(0, Math.min(1, t));
                const projX = p1.x + t * (p2.x - p1.x);
                const projY = p1.y + t * (p2.y - p1.y);
                if (Math.hypot(x - projX, y - projY) < pathBuffer) return false;
            }
        }
        return true;
    }

    hasModifier(id) {
        // Modifiers apply in Portal runs, Challenges, and Looping Rooms (all fill this.portalModifiers).
        // Christmas Mansion card tags add theirs to the same list.
        return (this.mode === 'portal' || this.mode === 'challenge' || this.mode === 'looping' || !!this.manor) && this.portalModifiers.includes(id);
    }

    /* Selling something worth SELL_CONFIRM_AT or more takes two presses (button or X) within a few
       seconds, so a stray keypress can't throw away a maxed unit. Cheap units sell at once. */
    requestSell(u) {
        if (!u || !u.active) return;
        if (u.getSellValue() < SELL_CONFIRM_AT || this.isSellArmed(u)) {
            this.sellConfirm = null;
            u.sell();
            return;
        }
        this.sellConfirm = { unit: u, until: Date.now() + 2500 };
    }
    isSellArmed(u) {
        return !!(this.sellConfirm && this.sellConfirm.unit === u && Date.now() < this.sellConfirm.until);
    }

    /* Shift+T: keep buying the cheapest single-path upgrade on the field until the money runs out.
       Multi-path units are left alone, since which path to take is the player's call. */
    upgradeAll() {
        const skip = new Set();
        let count = 0;
        for (let guard = 0; guard < 500; guard++) {
            let best = null, bestCost = Infinity;
            this.units.forEach(u => {
                if (!u.active || u.isClone || u.db.noUpgrade || isMultiPath(u.db) || skip.has(u)) return;
                const ups = u.db.upgrades || UPGRADE_PATH_DEFAULT;
                if (!ups[u.level]) return;
                let cost = ups[u.level].cost;
                if (u.sourceUnit.trait === 'Fortunate') cost = Math.floor(cost * 0.75);
                cost = Math.floor(cost * traitCostMult(u.sourceUnit));
                if (cost < bestCost) { bestCost = cost; best = u; }
            });
            if (!best || bestCost > this.money) break;
            const before = best.level;
            best.upgrade();
            if (best.level === before) { skip.add(best); continue; }
            count++;
        }
        showNotification(count ? `Upgraded ${count} time${count === 1 ? '' : 's'}.` : 'Nothing affordable to upgrade.', count ? 'success' : 'info', 1500);
        if (this.selectedUnit) this.showUnitControl(this.selectedUnit);
        this.updateHUD();
        return count;
    }

    startWave() {
        if (this.waveActive || this.paused) return;
        if (this.maxWaves > 0 && this.wave > this.maxWaves) return;
        // Christmas Mansion: no wave may start while freshly dealt cards are still holding the mansion.
        if (this.manor && this.manor.freeze > 0) {
            if (!this.simulating) showNotification(`🃏 ${this.mode === 'infinite' ? 'Pick a card first' : 'The cards hold the mansion still'}, next wave in ${Math.ceil(this.manor.freeze)}s.`, 'info', 1500);
            return;
        }

        this.waveActive = true;
        let enemyCount = 5 + Math.floor(this.wave * 1.5);
        if (this.hasModifier('overwhelming')) enemyCount *= 2;
        // A Wandering Boss takes its wave alone.
        const isWanderingWave = !!(this.wanderingBoss && this.wave === this.wanderingWave);
        if (isWanderingWave) enemyCount = 1;
        this.enemiesToSpawn = enemyCount;
        // INFINITE themed waves (Dec 14): every 5th wave that isn't a Boss wave is one kind of enemy.
        this.waveTheme = null;
        if (this.mode === 'infinite' && this.wave % INFINITE_MODE.themedEvery === 0 && this.wave % 10 !== 0) {
            const themes = INFINITE_MODE.themes
                .map(t => ({ ...t, types: t.types.filter(k => ENEMY_TYPES[k] && this.wave >= ENEMY_TYPES[k].unlockWave) }))
                .filter(t => t.types.length);
            if (themes.length) {
                this.waveTheme = themes[Math.floor(Math.random() * themes.length)];
                if (!this.simulating) showNotification(`${this.waveTheme.icon} Wave ${this.wave}: ${this.waveTheme.name}!`, 'info', 3500);
            }
        }
        this.spawnTimer = 0;
        document.getElementById('start-wave-btn').style.display = 'none';

        // Urahara, "Brilliant Scientist": from Wave 5 on, auto-deploy any un-placed team Urahara by
        // replacing the FIRST-placed farm (inheriting its upgrade level). If no farm is out yet, wait.
        if (this.wave >= 5) {
            player.team.forEach((uid, slotIndex) => {
                if (!uid) return;
                const src = player.inventory.find(u => u.uid === uid);
                if (!src) return;
                const db = getUnitDb(src.dbId);
                if (!db || !db.passives || !db.passives.some(p => p.type === 'Brilliant Scientist')) return;
                if (this.units.some(u => u.sourceUnit.uid === uid)) return; // already deployed
                const farm = this.units.find(u => u.active && getFarmPassiveType(u.passives));
                if (!farm) return; // no farm placed yet, wait for a later wave
                const fx = farm.x, fy = farm.y, flvl = farm.level;
                farm.sell(true); // shatter the replaced farm
                const urahara = new Unit(fx, fy, src, slotIndex);
                urahara.level = flvl; // inherit the farm's upgrade level
                this.units.push(urahara);
                if (typeof urahara.onPlace === 'function') urahara.onPlace();
                this.visualEffects.push(new VisualEffect('circle', { x: fx, y: fy, size: 50, color: 'rgba(46,204,113,0.6)', duration: 0.6 }));
                this.visualEffects.push(new DamageNumber(fx, fy - 40, "BRILLIANT SCIENTIST!", "#2ecc71"));
                showNotification("Urahara sets up shop where the farm stood!", 'success');
            });
        }

        this.units.forEach(u => u.onWaveStart(this.wave));

        // Warlord: spawn a mini-boss at the start of every 3rd wave
        if (this.hasModifier('warlord') && this.wave % 3 === 0) {
            const targetPath = this.randomSpawnPath();
            const baseHp = (25 + this.wave * 10) * (this.mapData.healthScaling || 1.0) * this.difficulty * 2;
            const warlordEnemy = new Enemy(targetPath, baseHp, 55, 'Boss');
            warlordEnemy.isWarlord = true;
            this.enemies.push(warlordEnemy);
            this.visualEffects.push(new DamageNumber(targetPath[0].x, targetPath[0].y - 30, "WARLORD!", "#e74c3c"));
        }

        // Christmas Mansion, Ritual: extra Bosses every 5th wave, one per copy.
        const ritual = this.manorCount('ritual');
        if (ritual && this.wave % 5 === 0) {
            for (let i = 0; i < ritual; i++) {
                const p = this.randomSpawnPath();
                const boss = new Enemy(p, this.baseEnemyHp(this.wave), 60, 'Boss');
                boss.distTraveled = -i * 40;   // a short gap so they don't stack into one blob
                this.enemies.push(boss);
            }
            this.visualEffects.push(new DamageNumber(this.cameraX + this.baseWidth / 2, this.cameraY + 130, `🕯️ RITUAL: +${ritual} BOSS${ritual > 1 ? 'ES' : ''}`, '#e84393'));
        }

        // Endless event boss (Santa Claus): joins every Nth wave on top of the normal enemies.
        const eb = this.eventDef && this.eventDef.endless && this.eventDef.boss;
        if (eb && this.wave % eb.every === 0) this.spawnEventBoss(eb);
    }

    /* The endless event's boss. It borrows the Wandering Boss's body, phases and pinned health bar
       (wanderingBoss holds it for the bar), but never pays anything: rewards only come from a
       Wandering Unit's own reward list in winGame(), and an endless run never wins. */
    spawnEventBoss(def) {
        const path = this.randomSpawnPath();
        const hp = this.baseEnemyHp(this.wave);
        const boss = new Enemy(path, hp, 55, 'Wandering Boss');
        boss.initWandering(def, hp * (ENEMY_TYPES['Boss'].healthMultiplier || 2.5));
        this.enemies.push(boss);
        this.wanderingBoss = { def, defeated: false, enemy: boss, eventBoss: true };
        if (this.simulating) return;
        this.visualEffects.push(new DamageNumber(path[0].x, path[0].y - 40, `${def.name.toUpperCase()} HAS ARRIVED`, def.color || '#e74c3c'));
        showNotification(`${def.icon || '⚠️'} ${def.name}, ${def.title}, has come for you!`, 'error', 8000);
        if (typeof playAbilityCutscene === 'function') playAbilityCutscene(def.name.toUpperCase(), 'Secret');
    }

    spawnEnemy() {
        // The Wandering Boss's wave is only ever the boss.
        if (!this.devForceType && this.wanderingBoss && this.wave === this.wanderingWave) { this.spawnWanderingBoss(); return; }

        let enemyTypeKey = 'Basic';
        let isBossWave = false;
        if (this.isEndlessRun()) isBossWave = (this.wave % 10 === 0);
        else isBossWave = (this.wave === this.maxWaves);

        if (isBossWave && this.enemiesToSpawn === 1) {
            enemyTypeKey = 'Boss';
        } else {
            const availableTypes = (this.waveTheme && this.waveTheme.types.length) ? this.waveTheme.types
                : Object.keys(ENEMY_TYPES).filter(key => key !== 'Boss' && !ENEMY_TYPES[key].isWandering && this.wave >= ENEMY_TYPES[key].unlockWave);
            enemyTypeKey = availableTypes[Math.floor(Math.random() * availableTypes.length)] || 'Basic';
        }
        if (this.devForceType) enemyTypeKey = this.devForceType;   // the dev menu's Spawn button
        
        let baseHp = 25;
        // Waves 1-15: Linear growth
        if (this.wave <= 15) {
            baseHp += this.wave * 10;
        } 
        // Waves 16-40: Smoothed out polynomial growth
        else if (this.wave <= 40) {
            const hpAt15 = 25 + (15 * 10);
            baseHp = hpAt15 + Math.pow(this.wave - 15, 1.75) * 8;
        }
        // Waves 41+: Steep growth
        else {
            const hpAt15 = 25 + (15 * 10);
            const hpAt40 = hpAt15 + Math.pow(40 - 15, 1.75) * 8;
            baseHp = hpAt40 + Math.pow(this.wave - 40, 1.85) * 15;
        }

        // Infinite Mode scaling (and endless events, which play the same way)
        if (this.isEndlessRun() && this.wave >= 60) {
            const hpAt15 = 25 + (15 * 10);
            const hpAt40 = hpAt15 + Math.pow(40 - 15, 1.75) * 8;
            const hpAt60 = hpAt40 + Math.pow(60 - 40, 1.85) * 15;
            baseHp = hpAt60 * Math.pow(1.06, this.wave - 60);
        }
        
        // --- HEALTH SCALING VARIABLE ---
        const mapScaling = (this.mapData.healthScaling !== undefined) ? this.mapData.healthScaling : 1.0;
        let hp = baseHp * this.difficulty * mapScaling;
        if (this.hasModifier('powerful')) hp *= 1.15;
        if (isBossWave && this.hasModifier('fortified')) hp *= 1.30;

        let speed = 60;
        if (this.wave >= 5) speed = 65;
        if (this.wave >= 15) speed = 70;
        if (this.wave >= 25) speed = 75;
        if (this.hasModifier('aggressive')) speed *= 1.10;

        // --- PATH SELECTION LOGIC (Including Simultaneous Spawns) ---
        let activePathIndices = [];

        if (this.mapData.pathSequence && this.mapData.paths) {
            // Use Custom Sequence
            const seqIndex = (this.wave - 1) % this.mapData.pathSequence.length;
            const seqItem = this.mapData.pathSequence[seqIndex];
            // If it's an array (like [0, 1]), use all indices. Otherwise, wrap single index in array.
            activePathIndices = Array.isArray(seqItem) ? seqItem : [seqItem];
        } else if (this.mapData.paths) {
            // Standard Rotation fallback
            const spawnable = this.spawnPathIndices || this.mapData.paths.map((_, i) => i);
            activePathIndices = [spawnable[(this.wave - 1) % spawnable.length]];
        } else {
            // Legacy single path fallback
            activePathIndices = [null];
        }

        // Spawn one enemy per active path in the current sequence step
        activePathIndices.forEach(idx => {
            const targetPath = (idx === null) ? this.path : this.mapData.paths[idx];
            if (targetPath) {
                const enemy = new Enemy(targetPath, hp, speed, enemyTypeKey);
                if (this.hasModifier('defensive')) enemy.shieldHits = (enemy.shieldHits || 0) + 1;
                this.enemies.push(enemy);
            }
        });

        // Gojo 'I'll be that monster they need.'
            if (enemyTypeKey === 'Boss') {
                const gojo = this.units.find(u => u.active && u.db.name === "Gojo (Strongest)");
                if (gojo) {
                    const newEnemy = this.enemies[this.enemies.length - 1];
                    newEnemy.shieldHits = 0;
                    this.visualEffects.push(new DamageNumber(newEnemy.x, newEnemy.y - 30, "SHIELDS BROKEN", "#8e44ad"));
                }
            }
    }

    waveEnd() {
        this.waveActive = false;
        let waveBonus = 100 + (this.wave * 10);
        if (this.hasModifier('bankrupt')) waveBonus = Math.floor(waveBonus * 0.5);
        this.money += waveBonus;

        // Portal: Empowered, gain +5% damage resistance stack each wave
        if (this.hasModifier('empowered')) {
            this.portalEmpoweredStack++;
        }

        // Portal: Relentless, respawn enemies that died this wave at 50% HP
        if (this.hasModifier('relentless') && this.portalRelentlessPool.length > 0) {
            this.portalRelentlessPool.forEach(data => {
                const respawn = new Enemy(data.path, data.hp, data.speed, data.type);
                respawn.distTraveled = data.dist;
                respawn.pathStart = data.pathStart || 0;
                respawn.hasRespawned = true;
                respawn.isSplit = true; // prevent further relentless/splitting triggers
                this.enemies.push(respawn);
            });
            this.portalRelentlessPool = [];
        }
        
        const farmMult = this.truePattyActive ? 1.45 : 1.0;
        const retirementUnits = this.units.filter(j => j.passives.some(p => p.type === 'Retirement Funds')); // Joseph (Old)

        this.units.forEach(u => {
            const farmType = getFarmPassiveType(u.passives);
            if (!farmType) return;
            let mult = farmMult;
            // Retirement Funds: each Joseph (Old) in range boosts this farm's payout
            retirementUnits.forEach(j => {
                if (Math.hypot(j.x - u.x, j.y - u.y) <= j.getStats().rng) mult *= (1 + 0.30 + 0.05 * j.level);
            });
            let farmPayout = u.getPassiveValue(farmType) * mult * u.moneyGainMult();

            // --- PET: Fuzzy Dice, Gambling Issues / Jackpot ---
            if (u.hasPetPassive('gambling_issues')) {
                const roll = Math.floor(Math.random() * 7); // 0..6
                if (roll === 0) u.fuzzyBaseMult = 0;         // Jackpot stacks wiped on a 0x
                const effectiveMult = roll + (u.fuzzyBaseMult || 0);
                if (roll === 6) u.fuzzyBaseMult = (u.fuzzyBaseMult || 0) + FUZZY_JACKPOT_BANK; // bank the 6x for the future
                farmPayout *= effectiveMult;
                this.visualEffects.push(new DamageNumber(u.x, u.y - 40, `x${effectiveMult}`, roll === 6 ? '#f1c40f' : (roll === 0 ? '#e74c3c' : '#2ecc71')));
            }

            // --- PET: Scratch-Off Ticket, Parlay (store 3 waves, pay 2x on the 4th) ---
            if (u.hasPetPassive('parlay')) {
                u.parlayWaveCount = (u.parlayWaveCount || 0) + 1;
                if (u.parlayWaveCount >= 4) {
                    const payout = ((u.parlayStored || 0) + farmPayout) * 2;
                    const paid = this.hasModifier('bankrupt') ? Math.floor(payout * 0.5) : payout;
                    this.money += paid;
                    u.moneyEarned = (u.moneyEarned || 0) + paid;
                    this.visualEffects.push(new DamageNumber(u.x, u.y - 40, `PARLAY! $${Math.floor(payout)}`, '#f1c40f'));
                    u.parlayStored = 0; u.parlayWaveCount = 0;
                } else {
                    u.parlayStored = (u.parlayStored || 0) + farmPayout; // banked, no payout this wave
                }
                return;
            }

            const paid = this.hasModifier('bankrupt') ? Math.floor(farmPayout * 0.5) : farmPayout;
            this.money += paid;
            u.moneyEarned = (u.moneyEarned || 0) + paid;
        });

        /* CHROLLO, the other half of Learn From The Best. With nobody worth copying he is a
           middling farm, and standing beside a real one he simply earns what it earns. */
        this.units.forEach(u => {
            if (!u.active || !u.db.copiesNearest) return;
            if (u.chrolloMark()) return;                   // he has someone to copy, so he fights
            const rng = u.getStats(true).rng;
            const farm = this.units.find(f => f.active && getFarmPassiveType(f.passives) &&
                Math.hypot(f.x - u.x, f.y - u.y) <= rng);
            let payout = farm ? farm.getPassiveValue(getFarmPassiveType(farm.passives)) : CHROLLO.farmPerWave;
            payout *= u.moneyGainMult();
            if (this.hasModifier('bankrupt')) payout *= 0.5;
            if (payout > 0) {
                this.money += payout;
                u.moneyEarned = (u.moneyEarned || 0) + payout;
                this.visualEffects.push(new DamageNumber(u.x, u.y - 40, `📖 $${formatNum(Math.floor(payout))}`, '#9b59b6'));
            }
        });

        // Yoruichi (Cat), Black Cat Luck: also earns money per wave equal to 50% of its current Damage
        this.units.forEach(u => {
            if (!u.active || !u.passives.some(p => p.type === 'Black Cat Luck')) return;
            let payout = u.getStats().dmg * BLACK_CAT_LUCK_PCT * u.moneyGainMult();
            if (this.hasModifier('bankrupt')) payout *= 0.5;
            if (payout > 0) {
                this.money += payout;
                this.visualEffects.push(new DamageNumber(u.x, u.y - 40, `🐾 $${formatNum(Math.floor(payout))}`, '#2ecc71'));
            }
        });

        // Funny Valentine "U.S. TAXES!!", a flat levy each wave, swollen by every rider on the field.
        this.units.forEach(u => {
            if (!u.active || u.isClone || !u.passives.some(p => p.type === '"U.S. TAXES!!"')) return;
            let payout = u.getPassiveValue('"U.S. TAXES!!"') * u.moneyGainMult();
            if (u.passives.some(p => p.type === '"Mister President..."')) {
                const riders = this.units.filter(r => r.active && r.db.tags && r.db.tags.includes("Horse Rider")).length;
                payout *= (1 + 0.10 * riders);
            }
            if (this.hasModifier('bankrupt')) payout *= 0.5;
            if (payout > 0) {
                this.money += payout;
                this.visualEffects.push(new DamageNumber(u.x, u.y - 40, `🇺🇸 $${formatNum(Math.floor(payout))}`, '#2ecc71'));
            }
        });

        // --- INFINITE REWARDS CHECK (Every 25 Waves) ---
        // Always accumulate into infiniteRunRewards (shown on the end screen regardless of outcome).
        // Notifications/save/UI-refresh are skipped while Fast Forward owns the loop (this.simulating),
        // blasting through hundreds of waves in a second would otherwise spam a wall of notifications
        // and hammer saveGame()/updateUI() for a screen the player can't even see under the overlay.
        if (this.mode === 'infinite' && this.wave % 25 === 0) {
            const infRewards = this.mapData.infiniteRewards || [];
            const rMult = this.rewardMult || 1.0;
            // Rewards grow with the climb (wave 50 pays 2x, wave 100 pays 4x) and with the cards taken (Dec 14).
            const tier = this.wave / 25;
            const amtMult = rMult * tier * this.infiniteCardMult();
            let earnedGems = 0;
            let earnedShards = {};
            let gotReward = false;

            const rerolls = Math.max(1, Math.floor(tier)); // 1 at wave 25, 2 at 50, 4 at 100...
            player.rerollShards += rerolls;
            this.infiniteRunRewards.rerollShards += rerolls;
            if (!this.simulating) showNotification(`+${rerolls} Reroll Shard${rerolls > 1 ? 's' : ''}!`, "success");

            infRewards.forEach(r => {
                if (Math.random() * 100 <= (r.chance * rMult)) {
                    const amt = Math.floor((Math.random() * ((r.max || r.min) - r.min + 1) + r.min) * amtMult);
                    if (r.name === "Gems") earnedGems += amt;
                    else if (r.name.includes("Shard")) earnedShards[r.rarity] = (earnedShards[r.rarity] || 0) + amt;
                    gotReward = true;
                }
            });

            if (gotReward) {
                if (earnedGems > 0) {
                    player.gems += earnedGems;
                    player.stats.totalGemsEarned = (player.stats.totalGemsEarned || 0) + earnedGems;
                    this.infiniteRunRewards.gems += earnedGems;
                }
                for (let rarity in earnedShards) {
                    player.shards[rarity] = (player.shards[rarity] || 0) + earnedShards[rarity];
                    this.infiniteRunRewards.shards[rarity] = (this.infiniteRunRewards.shards[rarity] || 0) + earnedShards[rarity];
                }
                if (!this.simulating) {
                    saveGame();
                    updateUI();
                    showNotification(`Wave ${this.wave} Reached! Infinite Rewards Granted!`, "success");
                }
            }
        }
        // ----------------------------------------------------
        if (this.mode === 'infinite') this.infiniteWaveCleared(this.wave);

        if (this.mode === 'event' && this.eventDef && this.eventDef.endless) this.payEndlessEventWave();

        if (this.maxWaves > 0 && this.wave >= this.maxWaves) {
            // A Wandering Unit may step in right here and push the win back one wave.
            if (this.rollWanderingBoss()) return;
            this.winGame();
            return;
        }

        this.wave++;
        document.getElementById('start-wave-btn').style.display = 'block';
        
        if (player.settings.autoPlay) {
            setTimeout(() => this.startWave(), 500);
        }
    }

    /* ENDLESS EVENTS (the Christmas Mansion): clearing wave W pays base × (1 + growth)^W of the event's
       currency straight into the save, so a run that ends in defeat keeps everything. Every
       `capsule.every` waves also rolls for a capsule. Called once per wave cleared. */
    payEndlessEventWave() {
        const ev = this.eventDef, W = this.wave;
        const cur = ev.currency || 'candy';
        if (ev.candy) {
            const amt = Math.round(ev.candy.base * Math.pow(1 + ev.candy.growth, W) * this.eventCurrencyMult());
            player.currencies = player.currencies || {};
            player.currencies[cur] = (player.currencies[cur] || 0) + amt;
            this.eventRunRewards.currency += amt;
            if (!this.simulating) this.visualEffects.push(new DamageNumber(this.cameraX + this.baseWidth / 2, this.cameraY + 90, `+${formatNum(amt)} 🍬`, '#ff6b6b'));
        }
        if (ev.capsule && W % ev.capsule.every === 0) {
            if (Math.random() < ev.capsule.chance) {
                player.items[ev.capsule.id] = (player.items[ev.capsule.id] || 0) + 1;
                this.eventRunRewards.capsules++;
                const item = ITEMS_DB.find(i => i.id === ev.capsule.id);
                showNotification(`${item ? item.icon + ' ' + item.name : 'Capsule'} found on Wave ${W}!`, 'success', 5000);
            }
            if (W >= 10) unlockAchievement('pg_event');
            saveGame();   // bank the run so far, in case the tab closes mid-run
        }
        if (this.manor && ev.cards && W % ev.cards.every === 0) this.dealManorDraft(W);
    }

    // Infinite, or an event that never ends. Both get a Boss every 10 waves and the late HP curve.
    isEndlessRun() { return this.mode === 'infinite' || !!(this.mode === 'event' && this.eventDef && this.eventDef.endless); }

    // The multiplier on the event currency: 1 + every taken card's Candy Cane Gain. Never below zero.
    eventCurrencyMult() {
        const cards = this.manor ? this.manor.candyPct : 0;
        const ultra = ultraLuckyActive() ? CHRISTMAS_EXTRAS.ultraLucky.currency : 1;
        return Math.max(0, 1 + (cards + this.zeroCandyPct()) / 100) * ultra;
    }
    // Zero (pet), Candy Frenzy: +20% Candy Cane Gain while it is placed, added like a card's (Dec 13).
    zeroCandyPct() {
        return (this.units || []).some(u => u.active && typeof u.hasPetPassive === 'function' && u.hasPetPassive('candy_frenzy'))
            ? CHRISTMAS_EXTRAS.zeroCandy * 100 : 0;
    }

    /* ================= CHRISTMAS MANSION CARDS =================
       A draft is dealt every 10 waves. Drafts queue: only the oldest is on screen, and each
       newer one waits its turn, so two milestones never fight over the same cards. The hand is
       only rolled once it reaches the front, so a Chaos card taken from the one before it can
       still turn it into all Chaos. Every deal holds waves for cards.freeze real seconds. */
    manorCount(id) { return this.manor ? (this.manor.cards[id] || 0) : 0; }
    // The card draft's settings: the event's own, or Infinite's (Dec 14).
    manorCfg() { return (this.mode === 'event' && this.eventDef && this.eventDef.cards) || INFINITE_MODE.cards; }
    // Infinite: every taken card's % gain raises the run's milestone rewards. Never below zero.
    infiniteCardMult() { return this.manor ? Math.max(0, 1 + this.manor.candyPct / 100) : 1; }

    /* INFINITE, called once per wave cleared (Dec 14). Milestone waves add a Portal modifier that
       stays for the rest of the run, and every 10th wave deals a card pick. Fast Forward skips the
       picks, since nobody is there to choose. */
    infiniteWaveCleared(W) {
        const pool = INFINITE_MODE.modifierAt[W];
        if (pool) {
            const options = (PORTAL_MODIFIERS[pool] || []).filter(md => !this.portalModifiers.includes(md.id));
            if (options.length) {
                const md = options[Math.floor(Math.random() * options.length)];
                this.portalModifiers.push(md.id);
                if (!this.simulating) showNotification(`${md.icon} Wave ${W}: ${md.name} joins the run. ${md.desc}`, 'error', 6000);
                if (typeof renderManorCards === 'function') renderManorCards();
            }
        }
        if (this.manor && !this.simulating && W % INFINITE_MODE.cards.every === 0) this.dealManorDraft(W);
    }

    dealManorDraft(wave) {
        const m = this.manor, cfg = this.manorCfg();
        m.drafts.push({ id: ++m.draftSeq, wave, cards: null });
        // "Never Pause": the hand still folds out, the mansion simply doesn't hold its breath for it.
        m.freeze = player.settings.manorNeverPause ? 0 : Math.max(m.freeze, cfg.freeze || 15);
        this.rollFrontManorDraft();
        if (typeof renderManorCards === 'function') renderManorCards(true);
        if (!this.simulating) showNotification(`🃏 Wave ${wave} cleared: pick a card!`, 'success', 3000);
    }

    rollFrontManorDraft() {
        const m = this.manor, front = m.drafts[0];
        if (!front || front.cards) return;
        const n = this.manorCfg().choices || 3;
        const chaosOnly = m.chaosNext;
        m.chaosNext = false;
        const rarities = Object.keys(MANOR_CARD_RARITIES);
        const pickRarity = () => {
            let r = Math.random() * rarities.reduce((a, k) => a + MANOR_CARD_RARITIES[k].weight, 0);
            for (const k of rarities) { r -= MANOR_CARD_RARITIES[k].weight; if (r < 0) return k; }
            return rarities[0];
        };
        const hand = [], usedTags = new Set();
        for (let i = 0; i < n; i++) {
            let card;
            if (chaosOnly) card = MANOR_CARDS.find(c => c.id === 'chaos');
            else {
                // Never the same card twice in one hand, if it can be helped.
                const rarity = pickRarity();
                const pool = MANOR_CARDS.filter(c => c.rarity === rarity);
                const fresh = pool.filter(c => !hand.some(h => h.id === c.id));
                card = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
            }
            // The tag: a modifier from this rarity's pool, preferring one you don't already have.
            const modPool = PORTAL_MODIFIERS[MANOR_CARD_RARITIES[card.rarity].pool] || [];
            const unseen = modPool.filter(md => !this.portalModifiers.includes(md.id) && !usedTags.has(md.id));
            const tagPool = unseen.length ? unseen : modPool;
            const tag = tagPool[Math.floor(Math.random() * tagPool.length)];
            if (tag) usedTags.add(tag.id);
            hand.push({ id: card.id, tag: tag ? tag.id : null });
        }
        front.cards = hand;
        front.chaosOnly = chaosOnly;
    }

    pickManorCard(index) {
        const m = this.manor;
        const draft = m && m.drafts[0];
        const pick = draft && draft.cards && draft.cards[index];
        if (!pick) return;
        const card = MANOR_CARDS.find(c => c.id === pick.id);
        m.cards[card.id] = (m.cards[card.id] || 0) + 1;

        let gain = card.candy;
        if (gain === 'chaos') {
            gain = Math.floor(Math.random() * 101) - 50;          // -50 .. +50
            if (gain < 0) m.chaosNext = true;
        }
        m.candyPct += gain;
        if (pick.tag && !this.portalModifiers.includes(pick.tag)) this.portalModifiers.push(pick.tag);
        if (card.id === 'reversal') this.castReversal();

        const tag = pick.tag ? Object.values(PORTAL_MODIFIERS).flat().find(md => md.id === pick.tag) : null;
        const gainText = gain ? ` · ${gain > 0 ? '+' : ''}${gain}% ${this.mode === 'infinite' ? 'Rewards' : 'Candy Canes'}` : '';
        showNotification(`${card.icon} ${card.name}${tag ? ` (${tag.name})` : ''} taken${gainText}${m.chaosNext ? ' · next draw is ALL CHAOS' : ''}`, gain < 0 ? 'error' : 'success', 4000);
        this.visualEffects.push(new DamageNumber(this.cameraX + this.baseWidth / 2, this.cameraY + 130, `${card.icon} ${card.name.toUpperCase()}`, MANOR_CARD_RARITIES[card.rarity].color));

        m.drafts.shift();
        this.rollFrontManorDraft();
        // Picking clears the hold, unless another hand is still waiting behind this one.
        if (!m.drafts.length) this.endManorFreeze();
        if (typeof renderManorCards === 'function') renderManorCards(!!m.drafts.length);
        this.updateHUD();
    }

    // Counts real time (paused time doesn't count, game speed doesn't shorten it).
    tickManorFreeze(real) {
        const m = this.manor;
        m.freeze = Math.max(0, m.freeze - real);
        if (m.freeze === 0) this.endManorFreeze();
        if (typeof updateManorFreezeText === 'function') updateManorFreezeText();
    }
    endManorFreeze() {
        const m = this.manor;
        if (!m) return;
        m.freeze = 0;
        if (typeof updateManorFreezeText === 'function') updateManorFreezeText();
        // Auto-start picks back up by itself once the hold is over.
        if (!this.waveActive && (player.settings.autoPlay || player.settings.autoSkip)) {
            setTimeout(() => { if (this.active && !this.waveActive) this.startWave(); }, 300);
        }
    }

    // Reversal: every unit loses upgrades, 1 more with each cast (1, then 2, then 3...).
    castReversal() {
        const m = this.manor;
        m.reversalCasts++;
        const n = m.reversalCasts;
        this.units.forEach(u => {
            if (!u.active || u.isClone) return;
            if (u.levelLockedExternally && u.levelLockedExternally()) return;   // Alucard, Restriction Level Two
            if (isMultiPath(u.db) && Array.isArray(u.pathLevels)) {
                for (let k = 0; k < n; k++) {
                    let hi = -1;
                    u.pathLevels.forEach((lv, i) => { if (lv > 0 && (hi < 0 || lv > u.pathLevels[hi])) hi = i; });
                    if (hi < 0) break;
                    u.pathLevels[hi]--;
                }
                u.level = u.pathLevels.reduce((a, b) => a + b, 0);
            } else {
                u.level = Math.max(0, u.level - n);
            }
            this.units.forEach(c => { if (c.isClone && c.summonerId === u.id) c.level = u.level; });
            this.visualEffects.push(new DamageNumber(u.x, u.y - 40, `⏪ -${n} UPGRADE${n > 1 ? 'S' : ''}`, '#e84393'));
        });
        if (this.selectedUnit) this.showUnitControl(this.selectedUnit);
    }

    // Per-tick card upkeep: Haunted's clock and ghosts, and the Burnout / Haunt timers on units.
    updateManor(dt) {
        const m = this.manor;
        if (!m) return;
        this.units.forEach(u => {
            if (u.manorBurnout > 0) u.manorBurnout -= dt;
            if (u.manorHaunt > 0) { u.manorHaunt -= dt; if (u.manorHaunt <= 0) u.manorGhost = null; }
        });
        m.ghosts.forEach(g => g.life -= dt);
        m.ghosts = m.ghosts.filter(g => g.life > 0);

        const haunted = this.manorCount('haunted');
        if (!haunted) return;
        m.hauntClock += dt;
        if (m.hauntClock < MANOR_HAUNT.every) return;
        m.hauntClock = 0;
        // Somewhere along a random path, so it looks like it walked in with everything else.
        const path = this.paths[Math.floor(Math.random() * this.paths.length)] || this.path;
        const i = Math.floor(Math.random() * Math.max(1, path.length - 1));
        const a = path[i], b = path[Math.min(path.length - 1, i + 1)], t = Math.random();
        const ghost = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, life: MANOR_HAUNT.lasts, max: MANOR_HAUNT.lasts };
        m.ghosts.push(ghost);
        const pool = this.units.filter(u => u.active && !u.isClone && !u.manorHaunt && !u.db.isSummonOnly);
        for (let k = 0; k < haunted && pool.length; k++) {
            const u = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
            u.manorHaunt = MANOR_HAUNT.lasts;
            u.manorGhost = ghost;
            this.visualEffects.push(new DamageNumber(u.x, u.y - 40, "👻 HAUNTED", '#dfe6ff'));
        }
    }

    // A haunted unit's "attack": a wisp at its ghost, which shrugs it off.
    hauntedShot(u) {
        const g = u.manorGhost;
        if (!g || this.simulating) return;
        this.visualEffects.push(new VisualEffect('line', { x1: u.x, y1: u.y, x2: g.x, y2: g.y, size: 3, color: 'rgba(223,230,255,0.7)', duration: 0.2 }));
        if (Math.random() < 0.3) this.visualEffects.push(new DamageNumber(g.x, g.y - 24, 'IMMUNE', '#dfe6ff'));
    }

    drawManorGhosts(ctx) {
        const m = this.manor;
        if (!m || !m.ghosts.length) return;
        const t = Date.now() / 1000;
        m.ghosts.forEach(g => {
            const fade = Math.min(1, g.life / 1.5, (g.max - g.life) / 0.6 + 0.2);
            ctx.save();
            ctx.globalAlpha = 0.85 * fade;
            ctx.translate(g.x, g.y + Math.sin(t * 3) * 4);
            ctx.shadowBlur = 18; ctx.shadowColor = '#dfe6ff';
            ctx.font = '34px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('👻', 0, 0);
            ctx.restore();
        });
    }

    /* ================= WANDERING BOSSES =================
       Rolled once, on the maps a Wandering Unit haunts, the moment the stage's real final wave is
       cleared. A hit holds the win back: the stage grows one wave, and that wave is nothing but the
       boss. Losing it to the base just costs a life like any leak, the win still lands afterward,
       but the boss's own rewards only come from actually putting its last phase down. */
    rollWanderingBoss() {
        if (this.wanderingBoss) return false;                       // one per match
        if (this.mode !== 'story' && this.mode !== 'raid') return false;
        if (typeof WANDERING_BOSSES === 'undefined') return false;
        const candidates = WANDERING_BOSSES.filter(w => (w.maps || []).includes(this.mapKey));
        if (!candidates.length) return false;
        const def = candidates[Math.floor(Math.random() * candidates.length)];
        if (Math.random() >= (def.chance || 0)) return false;

        this.wanderingBoss = { def, defeated: false, enemy: null };
        this.maxWaves += 1;                                          // one past the limit
        this.wave++;
        this.wanderingWave = this.wave;
        this.updateHUD();

        // Foreshadow, then let the wave run under the same start rules as any other.
        this.visualEffects.push(new VisualEffect('circle', { x: (this.cameraX || 0) + this.baseWidth / 2, y: (this.cameraY || 0) + this.baseHeight / 2, size: 400, color: 'rgba(93,173,226,0.25)', duration: 1.5 }));
        showNotification(`⚠️ A WANDERING UNIT approaches... ${def.name}, ${def.title}!`, 'error', 8000);
        if (typeof playAbilityCutscene === 'function') playAbilityCutscene(`WANDERING UNIT: ${def.name.toUpperCase()}`, 'Ascender');

        document.getElementById('start-wave-btn').style.display = 'block';
        if (player.settings.autoPlay) setTimeout(() => this.startWave(), 1500);
        return true;
    }

    spawnWanderingBoss() {
        const def = this.wanderingBoss.def;
        const targetPath = this.randomSpawnPath();
        /* Same health curve as spawnEnemy() at this wave, so "10x a Boss" tracks the stage's real
           difficulty instead of a flat number. */
        const hp = this.baseEnemyHp(this.wave);
        const boss = new Enemy(targetPath, hp, 55, 'Wandering Boss');
        boss.initWandering(def, hp * (ENEMY_TYPES['Boss'].healthMultiplier || 2.5));
        this.enemies.push(boss);
        this.wanderingBoss.enemy = boss;
        this.visualEffects.push(new DamageNumber(targetPath[0].x, targetPath[0].y - 40, `${def.name.toUpperCase()} HAS ARRIVED`, def.color || '#e74c3c'));
    }

    // A random path an enemy may START on: every path except ones only reached through a portal.
    randomSpawnPath() {
        const idx = this.spawnPathIndices || [0];
        return this.paths[idx[Math.floor(Math.random() * idx.length)]] || this.path;
    }

    // Draws each portal pair: a swirl where a path ends in one, and a matching swirl where its
    // enemies come out, both in the same colour (see portalColor()).
    /* ---------- MAP LOOK: textured ground + layered path ----------
       The ground is generated once per map into an offscreen canvas (seeded by the map key, so a map
       always looks the same) and blitted each frame. Its colour comes from the map's own pathColor,
       darkened and pushed toward slate, so no map data had to change. */
    terrainPaths() {
        return this.mapData && this.mapData.paths ? this.mapData.paths : [this.path];
    }
    buildTerrain() {
        const W = Math.min(4096, Math.round(this.worldWidth || this.baseWidth || 1400));
        const H = Math.min(4096, Math.round(this.worldHeight || this.baseHeight || 800));
        const key = (this.mapKey || '') + ':' + W + 'x' + H;
        if (this._terrain && this._terrain.key === key) return this._terrain;
        const cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        const g = cv.getContext('2d');
        let seed = 7; for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647; if (seed <= 0) seed += 2147483646;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const tint = mapColorRGB(this.mapData.paths ? MAP_PATH_COLORS[0] : (this.mapData.pathColor || '#95a5a6'));
        // Christmas reskin: a map flagged snowy gets icy blue ground with snow specks instead.
        const snowy = !!(this.mapData && this.mapData.snowy);
        const ground = snowy ? [104, 122, 146] : mixRGB(tint, [26, 34, 44], 0.8);
        const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
        const grad = g.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, rgb(mixRGB(ground, [255, 255, 255], 0.05)));
        grad.addColorStop(1, rgb(mixRGB(ground, [0, 0, 0], 0.12)));
        g.fillStyle = grad; g.fillRect(0, 0, W, H);
        const blotches = Math.round(W * H / 16000);
        for (let i = 0; i < blotches; i++) {
            const x = rnd() * W, y = rnd() * H, r = 30 + rnd() * 90, light = rnd() > 0.5;
            const rg = g.createRadialGradient(x, y, 0, x, y, r);
            rg.addColorStop(0, light ? rgb(mixRGB(ground, [255, 255, 255], 0.35), 0.16) : 'rgba(0,0,0,0.18)');
            rg.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        }
        const specks = Math.round(W * H / 1300);
        if (snowy) for (let i = 0; i < specks; i++) {   // drifts of snow
            g.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.45})`;
            g.beginPath(); g.arc(rnd() * W, rnd() * H, 1 + rnd() * 2.2, 0, Math.PI * 2); g.fill();
        }
        for (let i = 0; i < specks; i++) {
            g.fillStyle = rnd() > 0.5 ? rgb(mixRGB(ground, [255, 255, 255], 0.3), 0.22) : 'rgba(0,0,0,0.22)';
            g.fillRect(rnd() * W, rnd() * H, 2, 2 + rnd() * 2);
        }
        // Rocks and tufts, kept off the path so nothing looks placeable-but-blocked.
        const segs = [];
        this.terrainPaths().forEach(p => { for (let i = 1; i < (p || []).length; i++) segs.push([p[i - 1], p[i]]); });
        const nearPath = (x, y, d) => segs.some(([a, b]) => {
            const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L));
            return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)) < d;
        });
        const decor = Math.round(W * H / 11000);
        for (let i = 0; i < decor; i++) {
            const x = rnd() * W, y = rnd() * H;
            if (nearPath(x, y, 46)) continue;
            if (rnd() < 0.45) {        // rock
                const r = 3 + rnd() * 6;
                g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x + 2, y + r * 0.7, r * 1.1, r * 0.45, 0, 0, Math.PI * 2); g.fill();
                g.fillStyle = rgb(mixRGB(ground, [150, 150, 150], 0.45)); g.beginPath(); g.ellipse(x, y, r, r * 0.75, rnd(), 0, Math.PI * 2); g.fill();
                g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.3, r * 0.45, r * 0.3, 0, 0, Math.PI * 2); g.fill();
            } else {                   // tuft
                g.strokeStyle = rgb(mixRGB(ground, [255, 255, 255], 0.28), 0.55); g.lineWidth = 1.5; g.lineCap = 'round';
                for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(x + k * 2, y); g.lineTo(x + k * 3.2, y - 6 - rnd() * 5); g.stroke(); }
            }
        }
        this._terrain = { key, canvas: cv, W, H };
        return this._terrain;
    }
    drawTerrain(ctx) {
        // Complex Backgrounds off: keep the flat #2c3e50 fill already drawn, like the original maps.
        if (player.settings && player.settings.complexBackgrounds === false) return;
        try {
            const t = this.buildTerrain();
            ctx.drawImage(t.canvas, 0, 0, t.W, t.H);
        } catch (e) { /* fall back to the flat fill already drawn */ }
    }
    drawPathStyled(ctx, pts, color) {
        if (!pts || pts.length < 2) return;
        const c = mapColorRGB(color);
        const trace = () => { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y); };
        ctx.save();
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        if (player.settings && player.settings.complexBackgrounds === false) {
            // The original look: one flat 40px stroke in the path's colour.
            trace(); ctx.strokeStyle = color; ctx.lineWidth = 40; ctx.stroke();
            ctx.restore();
            return;
        }
        ctx.translate(0, 5); trace(); ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 48; ctx.stroke(); ctx.translate(0, -5);
        trace(); ctx.strokeStyle = `rgb(${mixRGB(c, [0, 0, 0], 0.45).map(v => v | 0).join(',')})`; ctx.lineWidth = 48; ctx.stroke();
        trace(); ctx.strokeStyle = color; ctx.lineWidth = 40; ctx.stroke();
        trace(); ctx.strokeStyle = `rgba(${mixRGB(c, [255, 255, 255], 0.3).map(v => v | 0).join(',')},0.35)`; ctx.lineWidth = 24; ctx.stroke();
        trace(); ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 2; ctx.setLineDash([10, 14]); ctx.stroke();
        ctx.restore();
    }

    drawPortals(ctx) {
        const pairs = Object.entries(this.portalMap || {});
        if (!pairs.length) return;
        const t = Date.now() / 1000;
        const list = pairs.map(([from, to]) => ({ from: +from, to: +to }));
        pairs.forEach(([from, to]) => {
            const a = this.paths[from], b = this.paths[to];
            if (!a || !b || !a.length || !b.length) return;
            const col = portalColor(list, to);   // an IN and its OUT share a colour
            [a[a.length - 1], b[0]].forEach((p, k) => {
                ctx.save();
                ctx.translate(p.x, p.y);
                const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
                glow.addColorStop(0, hexToRgba(col, 0.95, 0.75));
                glow.addColorStop(0.45, hexToRgba(col, 0.85));
                glow.addColorStop(1, hexToRgba(col, 0));
                ctx.fillStyle = glow;
                ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill();
                ctx.setLineDash([9, 6]);
                ctx.lineWidth = 3;
                for (let r = 0; r < 2; r++) {
                    ctx.save();
                    ctx.rotate((k === 0 ? 1 : -1) * t * (1.4 + r * 0.9));   // the way in and the way out spin opposite ways
                    ctx.strokeStyle = r ? hexToRgba(col, 0.9, 0.6) : col;
                    ctx.beginPath(); ctx.arc(0, 0, 25 - r * 8, 0, Math.PI * 2); ctx.stroke();
                    ctx.restore();
                }
                ctx.setLineDash([]);
                ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.fillStyle = hexToRgba(col, 1, 0.7);
                const tag = k === 0 ? 'IN' : 'OUT';
                ctx.strokeText(tag, 0, 38); ctx.fillText(tag, 0, 38);
                ctx.restore();
            });
        });
    }

    // The per-wave base health every enemy is built on (before type multipliers). Pulled out of
    // spawnEnemy() so a boss spawned elsewhere lands on exactly the same curve.
    baseEnemyHp(wave) {
        let baseHp = 25;
        const hpAt15 = 25 + (15 * 10);
        const hpAt40 = hpAt15 + Math.pow(40 - 15, 1.75) * 8;
        if (wave <= 15) baseHp += wave * 10;
        else if (wave <= 40) baseHp = hpAt15 + Math.pow(wave - 15, 1.75) * 8;
        else baseHp = hpAt40 + Math.pow(wave - 40, 1.85) * 15;
        if (this.isEndlessRun() && wave >= 60) {
            const hpAt60 = hpAt40 + Math.pow(60 - 40, 1.85) * 15;
            baseHp = hpAt60 * Math.pow(1.06, wave - 60);
        }
        const mapScaling = (this.mapData.healthScaling !== undefined) ? this.mapData.healthScaling : 1.0;
        let hp = baseHp * this.difficulty * mapScaling;
        if (this.hasModifier('powerful')) hp *= 1.15;
        return hp;
    }

    // Draws the pinned health bar for a live Wandering Boss. Screen space, called after the world.
    drawWanderingBar(ctx) {
        const wb = this.wanderingBoss;
        const e = wb && wb.enemy;
        if (!e || !e.active) return;
        const def = wb.def;
        const dpr = this.dpr || 1;
        const cssW = canvas.width / dpr;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Sits under the Wave / Enemies / Lives line so the two never collide on narrow windows.
        const w = Math.min(520, cssW * 0.46), h = 18;
        const x = (cssW - w) / 2, y = 56;
        const pct = Math.max(0, Math.min(1, e.hp / e.maxHp));
        const phasesLeft = e.wanderPhases - e.wanderPhase;   // bars still to come after this one

        // Plate
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.beginPath(); ctx.roundRect(x - 46, y - 8, w + 60, h + 40, 10); ctx.fill();
        ctx.strokeStyle = def.color || '#e74c3c'; ctx.lineWidth = 1.5; ctx.stroke();

        // Portrait of the unit it represents
        const img = def.image ? getUnitImage(def.image) : null;
        const px = x - 24, py = y + 12, pr = 18;
        ctx.save();
        ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.clip();
        ctx.fillStyle = '#111'; ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
        if (img && img.complete && img.naturalHeight !== 0) ctx.drawImage(img, px - pr, py - pr, pr * 2, pr * 2);
        else if (def.icon) { ctx.font = '26px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(def.icon, px, py + 1); }
        ctx.restore();
        ctx.strokeStyle = def.color || '#e74c3c'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.stroke();

        // Name line
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = '#fff';
        ctx.fillText(`${def.label || 'WANDERING UNIT'} · ${def.name.toUpperCase()}`, x, y + 1);
        ctx.textAlign = 'right'; ctx.fillStyle = def.color || '#e74c3c';
        ctx.fillText(`PHASE ${e.wanderPhase}/${e.wanderPhases}`, x + w, y + 1);

        // Bar, with a ghost of the bars still stacked behind it
        const by = y + 12;
        ctx.fillStyle = '#1a1a1a'; ctx.fillRect(x, by, w, h);
        const grad = ctx.createLinearGradient(x, 0, x + w, 0);
        grad.addColorStop(0, def.color || '#e74c3c'); grad.addColorStop(1, '#ffffff');
        ctx.fillStyle = grad; ctx.fillRect(x, by, w * pct, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; ctx.strokeRect(x, by, w, h);
        // Phase pips
        for (let i = 0; i < phasesLeft; i++) {
            ctx.fillStyle = def.color || '#e74c3c';
            ctx.fillRect(x + i * 9, by + h + 4, 6, 3);
        }
        ctx.textAlign = 'center'; ctx.font = 'bold 11px sans-serif'; ctx.fillStyle = '#fff';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        const hpText = `${formatNum(Math.max(0, Math.ceil(e.hp)))} / ${formatNum(Math.ceil(e.maxHp))}`;
        ctx.strokeText(hpText, x + w / 2, by + h / 2 + 1); ctx.fillText(hpText, x + w / 2, by + h / 2 + 1);
        if (e.statuses.some(s => s.type === 'stun')) {
            ctx.fillStyle = '#f1c40f'; ctx.font = 'bold 11px sans-serif';
            ctx.strokeText('STAGGERED', x + w / 2, by + h + 10); ctx.fillText('STAGGERED', x + w / 2, by + h + 10);
        }
        ctx.restore();
    }

    handleClick(e) {
        // A camera drag shouldn't also register as a click on the battlefield.
        if (this._dragPan && this._dragPan.moved > 6) { this._dragPan.moved = 0; return; }
        // Each callback is cleared BEFORE it runs, so one that arms a follow-up pick (Wish Girl's
        // POWER: the sacrifice, then the receiver) keeps it instead of having it wiped afterwards.
        if (this.placementCallback) {
            const cb = this.placementCallback;
            this.placementCallback = null;
            cb(this.mousePos.x, this.mousePos.y);
            return;
        }
        if (this.targetingAbilityCallback) {
            const clickedUnit = this.units.find(u => Math.hypot(u.x - this.mousePos.x, u.y - this.mousePos.y) < 25);
            if (clickedUnit) {
                const cb = this.targetingAbilityCallback;
                this.targetingAbilityCallback = null;
                cb(clickedUnit);
            }
            return;
        }

        // Clicking a ghost removes it.
        const ghost = this.ghostAt(this.mousePos.x, this.mousePos.y);
        if (ghost) {
            this.removeGhost(ghost);
            showNotification("👻 Ghost removed.", 'info');
            return;
        }

        if (this.placingUnit) {
            if (this.isValidPlacement(this.mousePos.x, this.mousePos.y, this.placingOwnGhost())) {
                this.placeUnit(this.mousePos.x, this.mousePos.y);
            }
            return;
        }
        
        const popup = document.getElementById('unit-control-popup');
        if (popup.style.display !== 'none') {
            const rect = popup.getBoundingClientRect();
            const closeBtnRect = document.getElementById('unit-control-close').getBoundingClientRect();
            if (e.clientX >= closeBtnRect.left && e.clientX <= closeBtnRect.right && e.clientY >= closeBtnRect.top && e.clientY <= closeBtnRect.bottom) return;
            if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) return;
        }

        // Hit radius follows the unit's SIZE, so an enlarged unit is as easy to click as it looks.
        const clickedUnit = this.units.find(u => Math.hypot(u.x - this.mousePos.x, u.y - this.mousePos.y) < 15 * Math.max(0.25, u.sizeMult || 1));
        if (clickedUnit) {
            this.selectedUnit = clickedUnit;
            this.showUnitControl(clickedUnit);
        } else {
            this.selectedUnit = null;
            this.hideUnitControl();
        }
    }

    /* A summoner whose Stand fights alongside it (Johnny and his Tusk) hides a second unit behind
       one team slot. Clicking that slot again, while its owner's menu is already open, hands you
       the Stand's menu instead of doing nothing. Clicking once more cycles back to the owner. */
    companionOf(unit) {
        if (!unit || !unit.db.summonsTusk) return null;
        return this.units.find(u => u.active && u.summonerId === unit.id) || null;
    }

    selectSlotByIndex(index) {
        if (index < 0 || index >= 5) return;
        const uid = player.team[index];
        if (!uid) return;
        
        // --- REVIVAL MODE INTERCEPTION ---
        if (this.revivalMode) {
            if (this.bannedUnits.includes(uid)) {
                this.executeRevival(uid);
            } else {
                showNotification("That unit is not shattered! Select a LOCKED unit.", "error");
            }
            return;
        }
        // ---------------------------------
        
        if (this.bannedUnits.includes(uid)) return showNotification("Unit is shattered!", 'error');

        const u = player.inventory.find(x => x.uid === uid);
        if (!u) return;

        /* A multi-placement unit with copies to spare puts another one down instead of
           selecting; click the unit on the map to select it. */
        const placedUnit = this.canPlaceMore(u) ? null : this.units.find(placed => placed.active && placed.sourceUnit.uid === u.uid);
        if (placedUnit) {
            this.placingUnit = null;
            // Already looking at this unit? Hand over its Stand instead (Johnny → Tusk).
            let toSelect = placedUnit;
            if (this.selectedUnit === placedUnit) {
                const companion = this.companionOf(placedUnit);
                if (companion) toSelect = companion;
            } else if (this.selectedUnit && this.companionOf(placedUnit) === this.selectedUnit) {
                toSelect = placedUnit;   // cycle back from the Stand to its owner
            }
            this.selectedUnit = toSelect;
            this.showUnitControl(toSelect);
            document.querySelectorAll('.unit-slot').forEach(s => s.classList.remove('selected'));
            const slots = document.querySelectorAll('.unit-slot');
            if(slots[index]) slots[index].classList.add('selected');
            return;
        }

        this.beginPlacement(u, index);
    }

    /* ================= PLACEMENT =================
       What it costs to put down the unit in a team slot. Every price the player sees or pays goes
       through here: the slot label, the click/hotkey check, the placement itself and Ghost
       Placements. It used to be worked out in three places and only the placement applied the
       Warlord cost, so a Warlord unit's slot showed half its real price and then silently refused. */
    /* How many copies of one team unit may stand on the field at once, and how many already do.
       Almost everything is 1; a unit opts in with db.maxPlacements. Ghosts count as reservations
       so a queue of them can't overshoot the cap. */
    maxPlacementsOf(src) {
        const db = getUnitDb(src.dbId);
        return Math.max(1, (db && db.maxPlacements) || 1);
    }
    placedCountOf(uid) {
        return this.units.filter(u => u.active && u.sourceUnit && u.sourceUnit.uid === uid).length
             + (this.ghosts || []).filter(g => g.uid === uid).length;
    }
    canPlaceMore(src) {
        return this.placedCountOf(src.uid) < this.maxPlacementsOf(src);
    }

    slotPlacementCost(src, slotIndex) {
        const db = getUnitDb(src.dbId);
        let cost = db.cost;
        if (player.equipmentTeam[slotIndex] === 105) cost *= 3;
        return Math.floor(cost * traitCostMult(src));   // Hyper Trait "Warlord"
    }

    // Start aiming a team unit. Shared by the slot click and the 1-5 hotkeys so they can't disagree.
    beginPlacement(u, index) {
        const db = getUnitDb(u.dbId);
        // Urahara, "Brilliant Scientist": can't be placed by hand. He auto-deploys on Wave 5 by
        // replacing the first-placed farm.
        if (db.passives && db.passives.some(p => p.type === 'Brilliant Scientist')) {
            return showNotification("Urahara can't be placed, he takes over a farm on Wave 5.", 'info');
        }
        const cost = this.slotPlacementCost(u, index);
        // With Ghost Placements on you may aim a unit you can't afford yet; the click drops a ghost.
        if (this.money < cost && !player.settings.ghostPlacements) return showNotification(`Need $${cost}!`, 'error');

        this.placingUnit = u;
        this.placingSlotIndex = index;
        this.selectedUnit = null;
        this.hideUnitControl();
        // Scoped to the match bar: the Team screen reuses .unit-slot and sits earlier in the page.
        const slots = document.querySelectorAll('#game-ui .unit-slot');
        slots.forEach(s => s.classList.remove('selected'));
        if (slots[index]) slots[index].classList.add('selected');
    }

    // The ghost belonging to the unit being aimed right now, so re-aiming can land near it.
    placingOwnGhost() {
        return this.placingUnit ? (this.ghosts || []).find(g => g.uid === this.placingUnit.uid) || null : null;
    }

    /* ================= GHOST PLACEMENTS =================
       With the setting on, aiming a unit you can't afford drops a GHOST instead of refusing. A ghost
       holds its spot (nothing else can be placed there) and deploys itself the moment you have the
       money, through the same deployUnit() a normal placement uses.

       Ghosts queue first come, first served: only the OLDEST one ever waits on your money, so a
       cheap ghost can't jump the line and spend what you were saving for the big one. One ghost per
       team slot, aiming that unit again moves its ghost. Clicking a ghost removes it. */
    addGhost(src, slotIndex, x, y) {
        this.ghosts = this.ghosts || [];
        // One ghost per unit, except for a multi-placement unit, which may queue up to its cap.
        if (this.maxPlacementsOf(src) === 1) this.ghosts = this.ghosts.filter(g => g.uid !== src.uid);
        else if (!this.canPlaceMore(src)) return showNotification("That's all of them already out or queued.", 'error');
        this.ghosts.push({ uid: src.uid, slotIndex, x, y });
        this.cancelPlacement();
        this.renderSlots();
        const db = getUnitDb(src.dbId);
        const ahead = this.ghosts.length - 1;
        showNotification(`👻 ${sName(db)} will deploy at $${formatNum(this.slotPlacementCost(src, slotIndex))}${ahead ? ` (after ${ahead} ahead of it)` : ''}. Click the ghost to cancel.`, 'info');
    }

    removeGhost(ghost) {
        this.ghosts = (this.ghosts || []).filter(g => g !== ghost);
        this.renderSlots();
    }

    clearGhosts() {
        if (!this.ghosts || !this.ghosts.length) return;
        this.ghosts = [];
        this.renderSlots();
    }

    ghostAt(x, y) {
        return (this.ghosts || []).find(g => Math.hypot(g.x - x, g.y - y) < 20) || null;
    }

    // Every tick: deploy the oldest ghost once it's affordable, and drop any that can't deploy anymore.
    updateGhosts() {
        if (!this.ghosts || !this.ghosts.length) return;
        if (!player.settings.ghostPlacements) { this.clearGhosts(); return; }
        while (this.ghosts.length) {
            const g = this.ghosts[0];
            const src = player.inventory.find(u => u.uid === g.uid);
            // Its unit got where it was going some other way: placed by hand, shattered, or swapped out.
            const maxed = src && this.units.filter(u => u.active && u.sourceUnit.uid === g.uid).length >= this.maxPlacementsOf(src);
            const stale = !src || player.team[g.slotIndex] !== g.uid || this.bannedUnits.includes(g.uid) || maxed;
            if (stale) { this.ghosts.shift(); this.renderSlots(); continue; }
            if (this.money < this.slotPlacementCost(src, g.slotIndex)) return;   // the head of the queue waits
            // A summon or fusion may have landed on the spot since; nudge to the nearest free one.
            let { x, y } = g;
            if (!this.isValidPlacement(x, y, g)) {
                const spot = this.findClosestValidPlacement(x, y);
                if (!spot) return;   // nowhere free right now, try again next tick
                x = spot.x; y = spot.y;
            }
            if (this.placingUnit && this.placingUnit.uid === g.uid) this.cancelPlacement();
            if (this.deployUnit(src, g.slotIndex, x, y)) {
                this.visualEffects.push(new VisualEffect('circle', { x, y, size: 40, color: 'rgba(184,199,255,0.6)', duration: 0.5 }));
                this.visualEffects.push(new DamageNumber(x, y - 32, "👻 DEPLOYED", "#b8c7ff"));
            }
        }
    }

    drawGhosts(ctx) {
        if (!this.ghosts || !this.ghosts.length) return;
        this.ghosts.forEach((g, i) => {
            const src = player.inventory.find(u => u.uid === g.uid);
            if (!src) return;
            const db = getUnitDb(src.dbId);
            const cost = this.slotPlacementCost(src, g.slotIndex);
            const pct = Math.max(0, Math.min(1, this.money / cost));
            const y = g.y + Math.sin(Date.now() / 350 + i) * 3;   // ghosts float
            ctx.save();
            ctx.globalAlpha = 0.4;
            ctx.fillStyle = '#1b2233';
            ctx.beginPath(); ctx.arc(g.x, y, 18, 0, Math.PI * 2); ctx.fill();
            const art = sImage(db);
            const img = art ? getUnitImage(art) : null;
            if (img && img.complete && img.naturalHeight !== 0) {
                ctx.save();
                ctx.beginPath(); ctx.arc(g.x, y, 18, 0, Math.PI * 2); ctx.clip();
                ctx.drawImage(img, g.x - 18, y - 18, 36, 36);
                ctx.restore();
            } else {
                ctx.font = '22px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillStyle = '#fff'; ctx.fillText(sIcon(db), g.x, y + 1);
            }
            ctx.globalAlpha = 1;
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = 'rgba(184,199,255,0.85)'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(g.x, y, 21, 0, Math.PI * 2); ctx.stroke();
            ctx.setLineDash([]);
            // Savings ring. Only the head of the queue is actually spending, so the rest are dimmed.
            ctx.strokeStyle = i === 0 ? '#2ecc71' : 'rgba(46,204,113,0.35)'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(g.x, y, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct); ctx.stroke();
            ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.fillStyle = '#dfe6ff';
            const label = `👻 ${this.ghosts.length > 1 ? '#' + (i + 1) + ' · ' : ''}$${formatNum(cost)}`;
            ctx.strokeText(label, g.x, y + 37); ctx.fillText(label, g.x, y + 37);
            ctx.restore();
        });
    }

    renderSlots() {
        const ui = document.getElementById('game-ui');
        ui.innerHTML = '';
        player.team.forEach((uid, index) => {
            if (!uid) {
                const div = document.createElement('div');
                div.className = 'unit-slot';
                div.style.opacity = '0.2';
                div.style.cursor = 'default';
                div.innerHTML = `<div class="slot-hotkey">${index + 1}</div>`;
                ui.appendChild(div);
                return;
            }

            const u = player.inventory.find(x => x.uid === uid);
            if (!u) return;
            const db = getUnitDb(u.dbId);
            const isBanned = this.bannedUnits.includes(uid);

            const cost = this.slotPlacementCost(u, index);

            const maxPlace = this.maxPlacementsOf(u);
            const liveCount = this.units.filter(p => p.active && p.sourceUnit.uid === u.uid).length;
            const isPlaced = !this.canPlaceMore(u);          // "placed" now means "no copies left"
            const hasGhost = (this.ghosts || []).some(g => g.uid === uid);

             const div = document.createElement('div');
            div.className = 'unit-slot hb-slot';
            div.style.setProperty('--rc', `var(--${String(db.rarity || 'rare').toLowerCase()}, #6b7280)`);
            if (this.money < cost) div.classList.add('too-expensive');
            if (isPlaced) div.classList.add('unit-placed');
            if (isBanned) div.classList.add('banned');
            if (hasGhost) div.classList.add('ghost-queued');
            
            // Image vs Icon logic for Slots
            let iconDisplay = `<div style="font-size:32px">${sIcon(db)}</div>`;
            if (isSpoiled(db)) {
                iconDisplay = `<div class="spoiler-plate" style="width:45px; height:45px; border-radius:50%; font-size:22px;">${SPOILER_ICON}</div>`;
            } else if (db.image) {
                iconDisplay = `<img src="${db.image}" class="hb-img">`;
            }
            
            // Visual cue for revival
            if (this.revivalMode && isBanned) {
                div.style.borderColor = "#2ecc71";
                div.style.boxShadow = "0 0 15px #2ecc71";
                div.style.cursor = "pointer";
            }
            
            div.innerHTML = `
                <div class="slot-hotkey">${index + 1}</div>
                ${maxPlace > 1 ? `<div class="slot-count">${liveCount}/${maxPlace}</div>` : ''}
                ${iconDisplay}
                <div class="hb-cost" style="${player.equipmentTeam[index] === 105 ? 'color:#ff4444;' : ''}">$${cost}</div>
            `;
            
            div.onclick = () => {
                // Read the LIVE state, not what was true when this slot was drawn, so click and
                // hotkey can never disagree about whether a unit is out or shattered.
                const isBannedNow = this.bannedUnits.includes(uid);
                const isPlacedNow = !this.canPlaceMore(u);

                // --- REVIVAL MODE INTERCEPTION ---
                if (this.revivalMode) {
                    if (isBannedNow) {
                        this.executeRevival(uid); // This calls the function above
                    } else {
                        showNotification("That unit is not shattered! Select a LOCKED unit.", "error");
                    }
                    return; // Stop normal click processing
                }
                // ---------------------------------

                // ... existing placement logic below ...
                if (isBannedNow) return showNotification("This unit is shattered and cannot be used!", 'error');
                if (isPlacedNow) return showNotification(this.maxPlacementsOf(u) > 1 ? `All ${this.maxPlacementsOf(u)} are already out!` : "Unit already placed!", 'error');
                
                if (this.placingUnit && this.placingUnit.uid === u.uid) {
                    this.cancelPlacement();
                } else {
                    this.beginPlacement(u, index);
                }
            };
            ui.appendChild(div);
        });
    }

    placeUnit(x, y) {
        const u = this.placingUnit, index = this.placingSlotIndex;
        if (this.money < this.slotPlacementCost(u, index)) {
            // Can't afford it yet. With Ghost Placements on, hold the spot instead of refusing.
            if (player.settings.ghostPlacements) this.addGhost(u, index, x, y);
            return;
        }
        this.deployUnit(u, index, x, y);
        this.cancelPlacement();
    }

    // Put a team unit on the field and pay for it. The one path both a click and a ghost go through.
    deployUnit(src, slotIndex, x, y) {
        const db = getUnitDb(src.dbId);
        const cost = this.slotPlacementCost(src, slotIndex);
        if (this.money < cost) return null;
        /* The cap is enforced here, the one place every route to the field goes through, so a
           ghost or any other caller can't overshoot it. Counts only units actually standing:
           the ghost being cashed in may still be in the queue at this point. */
        const live = this.units.filter(u => u.active && u.sourceUnit && u.sourceUnit.uid === src.uid).length;
        if (live >= this.maxPlacementsOf(src)) return null;
        this.money -= cost;
        // Placing by hand beats ONE of its own ghosts (a multi-placement unit may have more queued).
        const gi = (this.ghosts || []).findIndex(g => g.uid === src.uid);
        if (gi >= 0) this.ghosts.splice(gi, 1);
        const newUnit = new Unit(x, y, src, slotIndex);
        this.units.push(newUnit);
        if (typeof unlockAchievement === 'function') unlockAchievement('gen_first_place');
        player.stats.unitsPlaced[db.id] = (player.stats.unitsPlaced[db.id] || 0) + 1;
        newUnit.onPlace(); // Call onPlace hook after adding to array
        this.tryFamilyTreeDeploy(newUnit, db); // Joseph (Old): auto-deploy near a placed farm
        this.renderSlots();
        return newUnit;
    }

    // FUSION: shatter two placed units (and any Rika summon) and spawn a fused unit in their place.
    // statFormula(statsA, statsB) => {dmg, spa?, rng?} lets each fusion define its own stat-combination
    // math; defaults to the original Ryu VS Yuta behavior (dmg = both units' damage summed, spa/rng
    // come from the result unit's own datasheet).
    /* Two-unit fusion (the Clash fusions). Kept as-is for its callers; the work happens in
       performFusionMulti, which takes any number of parents. */
    performFusion(unitA, unitB, resultDbId, statFormula = null) {
        return this.performFusionMulti([unitA, unitB], resultDbId,
            statFormula ? (all) => statFormula(all[0], all[1]) : null);
    }

    /* FUSION, any number of parents. Every parent is consumed and counts as shattered, and the
       result inherits ALL of their Traits, Equipment and Pets stacked together: three parents
       carrying three different pets hand the fusion all three. Traits are deliberately NOT
       de-duplicated, so two parents sharing a trait give the fusion that trait twice.
       opts.x / opts.y place the result somewhere specific instead of at the parents' centre. */
    performFusionMulti(parents, resultDbId, statFormula = null, opts = {}) {
        if (!this.bannedUnits) this.bannedUnits = [];
        const units = (parents || []).filter(u => u && u.active);
        if (!units.length) return null;

        if (typeof unlockAchievement === 'function') {
            unlockAchievement('gen_first_fuse');
            if (resultDbId === 142) unlockAchievement('ref_dessert'); // Ryu VS Yuta
            if (resultDbId === 145) unlockAchievement('ref_adapt');   // Dabura VS Mahoraga
        }

        // Capture every parent's live stats BEFORE deactivating them, so any mutual auras they were
        // giving each other (Bleach/Quincy tag buffs, etc.) still count toward the fused unit's stats.
        const allStats = units.map(u => u.getStats());

        units.forEach(u => {
            if (u.rikaRef && u.rikaRef.active) u.rikaRef.active = false; // shatter Rika too
            if (u.sourceUnit && u.sourceUnit.uid && !this.bannedUnits.includes(u.sourceUnit.uid)) this.bannedUnits.push(u.sourceUnit.uid);
            u.active = false;
            this.visualEffects.push(new VisualEffect('circle', { x: u.x, y: u.y, size: 60, color: 'rgba(233,30,99,0.5)', duration: 0.4 }));
        });
        // Every parent counts as shattered for Ichigo (Hero)'s crown.
        notifyVastolordeAllies(null, units.length > 2 ? `${units.length} allies fused` : "two allies fused");

        // Spawn at the parents' centre (or wherever the caller asked), never on a path or a tower.
        // (Parents are already inactive above, so they no longer reserve their spots.)
        let x = opts.x != null ? opts.x : units.reduce((a, u) => a + u.x, 0) / units.length;
        let y = opts.y != null ? opts.y : units.reduce((a, u) => a + u.y, 0) / units.length;
        if (!this.isValidPlacement(x, y)) {
            const spot = this.findClosestValidPlacement(x, y) || this.findClosestValidPlacement(units[0].x, units[0].y);
            if (spot) { x = spot.x; y = spot.y; }
        }

        // Every parent's loadout, stacked. A parent may itself already carry several (a double-trait
        // unit, or a fusion of a fusion), so gather ALL of theirs, not one each.
        const collectEquipIds = u => (u.fusionEquipIds && u.fusionEquipIds.length) ? u.fusionEquipIds.slice() : (u.equipmentId != null ? [u.equipmentId] : []);
        const fusionTraits = units.flatMap(u => getTraitNames(u.sourceUnit));
        const fusionEquipIds = [...new Set(units.flatMap(collectEquipIds))];
        const fusionPetIds = [...new Set(units.flatMap(u => (u.getPets ? u.getPets() : []).map(p => p.id)))];
        const customStats = statFormula ? statFormula(allStats) : { dmg: allStats.reduce((a, s) => a + (s.dmg || 0), 0) };

        // Synthetic source (not in inventory, this is a temporary fusion unit)
        const src = { dbId: resultDbId, uid: 'fusion_' + Math.random().toString(36).slice(2), level: Math.max(...units.map(u => u.level || 0)), grade: 'S', trait: fusionTraits[0] || null, stars: 0, fusionTraits };
        const fused = new Unit(x, y, src, -1);
        fused.fusionBaseDmg = customStats.dmg;
        if (customStats.spa != null) fused.fusionBaseSpa = customStats.spa;
        if (customStats.rng != null) fused.fusionBaseRng = customStats.rng;
        if (resultDbId === 142) fused.yutaCopyMode = 'Sky Manipulation'; // Ryu VS Yuta, "His technique hasn't refreshed yet!"

        // Inherit equipment (both stack) + pets (both stack)
        fused.fusionEquipIds = fusionEquipIds;
        if (fusionEquipIds.length) {
            fused.equipmentId = fusionEquipIds[0];
            fused.equipData = EQUIPMENT_DB.find(e => e.id === fused.equipmentId) || null;
            fused.fusionEquipData = fusionEquipIds.map(id => EQUIPMENT_DB.find(e => e.id === id)).filter(Boolean);
            fusionEquipIds.forEach(eid => fused.applyEquipmentInit(eid));
        }
        fused.fusionPetIds = fusionPetIds;

        // Fusion skin bonus: if either fused unit currently has an animated skin equipped,
        // and the fusion result itself has a dedicated animated variant, show that instead.
        if (units.some(u => u.skinImage) && fused.db.fusionSkinImage) {
            fused.skinImage = fused.db.fusionSkinImage;
        }

        this.units.push(fused);
        if (typeof fused.onPlace === 'function') fused.onPlace();
        this.visualEffects.push(new VisualEffect('circle', { x, y, size: 220, color: 'rgba(233,30,99,0.5)', duration: 0.9 }));
        showNotification(`FUSION${units.length > 2 ? ` (${units.length}-WAY)` : ' (CLASH)'}! ` + fused.db.name + "!", 'success');
        this.hideUnitControl();
        return fused;
    }

    // Family Tree (Joseph Old): when a farm is placed, auto-deploy one un-placed Joseph (Old) next to it for free.
    tryFamilyTreeDeploy(placedUnit, placedDb) {
        const isFarm = (placedDb.passives || []).some(p => p.type.includes('Farm') || p.type.includes('Krusty Krab'));
        if (!isFarm) return;
        for (let idx = 0; idx < player.team.length; idx++) {
            const uid = player.team[idx];
            if (!uid || this.bannedUnits.includes(uid)) continue;
            const src = player.inventory.find(u => u.uid === uid);
            if (!src) continue;
            const sdb = getUnitDb(src.dbId);
            if (!sdb || !(sdb.passives || []).some(p => p.type === 'Family Tree')) continue;
            if (this.units.some(pl => pl.sourceUnit.uid === src.uid)) continue; // already on the field
            const spot = this.findClosestValidPlacement(placedUnit.x, placedUnit.y);
            if (!spot) return;
            const joseph = new Unit(spot.x, spot.y, src, idx);
            this.units.push(joseph);
            joseph.onPlace();
            this.visualEffects.push(new DamageNumber(spot.x, spot.y - 30, "FAMILY TREE", "#f5a623"));
            return; // one Joseph per farm placement
        }
    }

    cancelPlacement() {
        this.placingUnit = null;
        document.querySelectorAll('.unit-slot').forEach(s => s.classList.remove('selected'));
    }
    
    showUnitControl(unit) {
        const wrapper = document.getElementById('unit-control-popup-wrapper');
        wrapper.style.display = 'flex';

        // Static Info
        const rarityColor = RARITY_COLORS[unit.db.rarity] || '#fff';
        document.getElementById('unit-control-popup').style.setProperty('--uc', rarityColor);
        const ucName = document.getElementById('unit-control-name');
        ucName.innerText = sName(unit.db);
        ucName.style.cssText = sNameStyle(unit.db); // per-unit gradient for Ascenders, else rarity color
        const ucRarity = document.getElementById('unit-control-rarity');
        ucRarity.innerText = unit.db.rarity;
        ucRarity.style.setProperty('--c', rarityColor);

        const imageContainer = document.getElementById('unit-control-image-container');
        imageContainer.innerHTML = '';
        const finalImageSrc = getUnitDisplayImage(unit);
        if(finalImageSrc) {
            const img = document.createElement('img');
            img.onerror = () => { imageContainer.innerHTML = `<span class="uc-emoji">${unit.db.icon || '❔'}</span>`; };
            img.src = finalImageSrc;
            imageContainer.appendChild(img);
        } else if (isSpoiled(unit.db)) {
            imageContainer.innerHTML = `<span class="spoiler-plate" style="width:100%; height:100%; font-size:40px;">${SPOILER_ICON}</span>`;
        } else {
            imageContainer.innerHTML = `<span class="uc-emoji">${unit.db.icon}</span>`;
        }

        // Down the left of the card: the unit's trait(s), then what every hit inflicts. Hover for the name.
        const icons = [];
        getTraitNames(unit.sourceUnit).forEach(t => {
            const td = TRAITS[t];
            if (td) icons.push(`<span class="uc-ico" style="--c:${RARITY_COLORS[td.rarity] || '#fff'};" title="${escapeHtmlAttr(t + ': ' + td.desc)}">${t.charAt(0)}</span>`);
        });
        if (!isSpoiled(unit.db)) (unit.db.statuses || []).forEach(s => {
            const sd = STATUS_EFFECTS_DB[s.type];
            if (sd) icons.push(`<span class="uc-ico" style="--c:${sd.color};" title="${escapeHtmlAttr('Inflicts ' + sd.name + ': ' + sd.desc)}">${sd.icon}</span>`);
        });
        document.getElementById('uc-icons').innerHTML = icons.slice(0, 5).join('');

        // Toggles down the right: every unit's range, auto-upgrade, passives.
        const rangeBtn = document.getElementById('uc-range-btn');
        rangeBtn.classList.toggle('on', !!this.showAllRanges);
        rangeBtn.onclick = () => { this.showAllRanges = !this.showAllRanges; rangeBtn.classList.toggle('on', this.showAllRanges); };
        const autoBtn = document.getElementById('uc-auto-btn');
        autoBtn.style.display = (unit.db.noUpgrade || isMultiPath(unit.db)) ? 'none' : '';
        autoBtn.onclick = () => unit.toggleAutoUpgrade();

        // Targeting: only for a unit that actually picks targets.
        const farm = getFarmPassiveType(unit.passives);
        const targets = !farm && !unit.db.noAttack && (unit.db.stats.dmg || 0) > 0;
        document.getElementById('uc-target').style.display = targets ? '' : 'none';
        const stepTarget = dir => {
            const i = TARGET_PRIORITIES.indexOf(unit.targetPriority || 'First');
            unit.targetPriority = TARGET_PRIORITIES[(i + dir + TARGET_PRIORITIES.length) % TARGET_PRIORITIES.length];
            document.getElementById('uc-target-label').innerText = unit.targetPriority;
            // Remembered on the owned unit, so the next placement (this match or a later one) starts with it.
            if (unit.sourceUnit && !unit.isClone) { unit.sourceUnit.targetPriority = unit.targetPriority; saveGame(); }
        };
        document.getElementById('uc-target-prev').onclick = () => stepTarget(-1);
        document.getElementById('uc-target-next').onclick = () => stepTarget(1);
        document.getElementById('uc-target-label').innerText = unit.targetPriority || 'First';
        document.getElementById('unit-control-stats')._sig = null; // a new unit always rebuilds its pills

        const abContainer = document.getElementById('unit-ability-container');
        abContainer.innerHTML = '';
        const abilities = unit.passives.filter(isManualAbility);
        abilities.forEach(ability => {
            const btn = document.createElement('button');
            btn.className = 'ability-btn';
            btn.id = `ability-btn-${ability.type.replace(/\s/g, '-')}`;
            btn.onclick = () => this.useAbilityFromPanel(unit, ability);
            abContainer.appendChild(btn);
        });

        document.getElementById('unit-sell-btn').onclick = () => this.requestSell(unit);
        // Multi-path units open the draggable Upgrade Paths modal instead of buying directly.
        document.getElementById('unit-upgrade-btn').onclick = isMultiPath(unit.db)
            ? () => openPathModal(unit)
            : () => unit.upgrade();
        document.getElementById('unit-upgrade-btn').oncontextmenu = (e) => {
            e.preventDefault();
            unit.toggleAutoUpgrade();
        };
        // Switching to a different unit shouldn't leave another unit's path modal open.
        if (!isMultiPath(unit.db)) closePathModal();

        document.getElementById('unit-passives-info-btn').onclick = () => this.showPassivesModal(unit);

        // Perform initial update of dynamic content
        this.updateUnitControl(unit);
    }

    /* ================= SPECIAL BARS, CHIPS AND DIALS =================
       Every tracker a unit currently owns, in display order. They are additive rather than
       exclusive: Johnny keeps his SPIN bar and gains an Honor bar the moment The Peacemaker goes
       on him. Each entry carries a 'kind', and the three kinds exist because not everything worth
       showing is a quantity between nothing and full:

         kind: 'bar'   (the default, so every older entry keeps working untouched)
                       A filling bar. { id, label, pct, color, text }
         kind: 'value' A STATE, not an amount: which weapon is drawn, which attack comes next,
                       how many stacks are banked with no ceiling to measure them against.
                       { id, label, value, color }
         kind: 'ring'  A small dial for the minor countdowns that would drown out the real bars
                       if they each took a full row. { id, label, pct, color, text }

       renderUnitBars() lays the bars out as rows, then the chips, then the dials. */
    getUnitBars(unit) {
        const bars = [];
        if (!unit) return bars;

        if (unit.db.name === "Gojo (Strongest)") {
            const v = Math.min(100, Math.max(0, unit.gojoHighBar || 0));
            bars.push({ id: 'high', label: "High", pct: v, color: unit.gojoHighBarDrain ? "#e74c3c" : "#8e44ad", text: `${Math.floor(v)} / 100` });
        }
        if (unit.passives.some(p => p.type === "Hunger")) {
            const v = Math.min(100, Math.max(0, unit.hunger || 0));
            bars.push({ id: 'hunger', label: unit.dessertActive ? "🍰 DESSERT" : "Hunger", pct: v, color: unit.dessertActive ? "#e91e63" : "#e67e22", text: `${Math.floor(v)} / 100` });
        }
        if (unit.db.spinBar && unit.db.spinBar.costPerAttack) {
            // Johnny's SPIN bar: ammunition. Red when he can't afford a shot.
            const spin = Math.floor(unit.spin || 0), max = unit.spinMax || 50;
            const canFire = spin >= unit.db.spinBar.costPerAttack;
            bars.push({
                id: 'spin',
                label: unit.overuseTimer > 0 ? `💢 OVERUSE (${Math.ceil(unit.overuseTimer)}s)` : (unit.herbalTeaActive ? "🍵 HERBAL TEA" : "🌀 SPIN"),
                pct: max > 0 ? Math.min(100, (spin / max) * 100) : 0,
                color: canFire ? "#d4af37" : "#e74c3c",
                text: `${spin} / ${max}`
            });
        } else if (unit.db.spinBar) {
            // Gyro's SPIN bar. The ceiling itself can grow via "Pizza Mozzarella".
            const spin = Math.floor(unit.spin || 0), max = unit.spinMax || 1000;
            const bored = unit.passives.some(p => p.type === "Pizza Mozzarella") && unit.timeSinceLastAttack >= 5;
            bars.push({
                id: 'spin',
                label: bored ? "🍕 SPIN (Bored)" : "🌀 SPIN",
                pct: max > 0 ? Math.min(100, (spin / max) * 100) : 0,
                color: spin >= max * 0.5 ? "#f1c40f" : "#5dade2",
                text: `${spin} / ${max}`
            });
        }
        if (unit.db.name === "Naoya (Vengeful)") {
            // Supersonic Speeds Mach bar (0-3). Turns red once awakened to Special Grade.
            const mach = Math.min(3, Math.max(0, unit.machStacks || 0));
            bars.push({
                id: 'mach',
                label: unit.cursedWombState === 'special' ? "⚡ MACH (Special Grade)" : "⚡ Mach",
                pct: (mach / 3) * 100,
                color: unit.cursedWombState === 'special' ? "#c0392b" : "#48dbfb",
                text: `${mach} / 3`
            });
        }
        // Kars (Perfect Lifeform), "Life over Living": 50 hits on Bleeding enemies unlock the next form.
        if (unit.passives.some(p => p.type === "Life over Living")) {
            const modes = unit.karsModes || ['Mammalia'];
            const next = KARS_MODE_ORDER.find(m => !modes.includes(m));
            const hits = Math.min(50, Math.max(0, unit.lifeOverLiving || 0));
            bars.push(next
                ? { id: 'lifeoverliving', label: `🩸 Life over Living → [${next}]`, pct: (hits / 50) * 100, color: "#c0392b", text: `${hits} / 50` }
                : { id: 'lifeoverliving', label: "🌈 [PERFECT]", pct: 100, color: "#f1c40f", text: "Final form" });
        }
        // In-match levels. The bar is the progress to the next one, the chip is the level itself.
        if (unit.db.expBar || unit.hasExpBar) {
            const need = unit.expToNext();
            const have = Math.max(0, unit.unitExp || 0);
            bars.push({ id: 'unitexp', label: "⭐ EXP",
                pct: need === Infinity ? 100 : (need > 0 ? (have / need) * 100 : 0),
                color: "#f1c40f", text: need === Infinity ? "MAX" : (have + " / " + need) });
            bars.push({ kind: 'value', id: 'unitlv', label: "Level", value: "LV " + unit.displayLevel(), color: "#f1c40f" });
        }
        // [STAMINA]. Red while he is asleep, because that is when he is doing nothing at all.
        if (unit.db.staminaBar) {
            const cfg = unit.staminaConfig();
            const stm = Math.max(0, Math.min(cfg.max, unit.stamina || 0));
            bars.push({ id: 'stamina', label: unit.isResting ? "💤 RESTING" : "🖤 STM",
                pct: (stm / cfg.max) * 100, color: unit.isResting ? "#e74c3c" : "#74b9ff",
                text: Math.floor(stm) + " / " + cfg.max });
        }
        // Any state currently reshaping every attack (Desgarron).
        (unit.timedAttackMods || []).forEach(t => {
            bars.push({ kind: 'value', id: 'state_' + t.mod.name, label: "Active",
                value: t.mod.name + " · " + Math.ceil(t.timer) + "s", color: "#5dade2" });
        });

        // Ulquiorra: what he is gathering, and what the next swing will be.
        if (unit.hollowCharging) {
            const tier = unit.hollowTier();
            bars.push({ kind: 'value', id: 'hollow', label: "Gathering",
                value: tier.name + " · " + Math.floor(unit.hollowCharge || 0) + "s · +" + Math.round((unit.hollowCharge || 0) * HOLLOW_REIATSU.dmgPerSecond * 100) + "% DMG",
                color: tier.color });
        }
        if (unit.regenStacks) {
            bars.push({ kind: 'value', id: 'regen', label: "Banked", value: "+" + Math.round(unit.regenStacks * 3) + "% DMG", color: "#2ecc71" });
        }
        const _pend = unit.pendingAttackMod;
        if (_pend && _pend.name) bars.push({ kind: 'value', id: 'pending', label: "Next swing", value: _pend.name, color: "#f1c40f" });

        // Which attack is coming next, and what Frisk is holding.
        const _step = unit.currentCycleStep && unit.currentCycleStep();
        if (_step) bars.push({ kind: 'value', id: 'cycle', label: "Next attack", value: _step.name, color: "#a29bfe" });
        const _gear = unit.currentGear && unit.currentGear();
        if (_gear) bars.push({ kind: 'value', id: 'gear', label: "Equipped", value: _gear.name, color: "#f1c40f" });
        if (unit.supportTargets && unit.supportTargets.length) {
            const names = unit.supportTargets
                .map(id => (gameEngine.units.find(u => u.id === id) || {}).db)
                .filter(Boolean).map(d => sName(d));
            if (names.length) bars.push({ kind: 'value', id: 'support', label: "Supporting", value: names.join(" + "), color: "#2ecc71" });
        }

        /* The turn order, from this unit's point of view. Without this a Turn-Based unit that is
           simply waiting its turn looks identical to one that is broken. */
        if (this.isTurnBased(unit)) {
            const order = this.turnOrder();
            const idx = order.indexOf(unit);
            const mine = this.isUnitsTurn(unit);
            bars.push({
                kind: 'value', id: 'turn',
                label: "Turn " + (idx + 1) + " of " + order.length,
                value: mine ? "▶ NOW" : (this.turnHolder() === unit ? "WAIT " + Math.ceil(this.turnWait || 0) + "s" : "WAITING"),
                color: mine ? "#2ecc71" : "#95a5a6"
            });
            if (unit.passives.some(p => p.type === "Party Commander")) {
                bars.push({ kind: 'value', id: 'commander', label: "Role", value: "★ PARTY COMMANDER", color: "#f1c40f" });
            }
        }

        /* TENSION POINTS, plus a chip naming the spell that tension is being spent on. The chip
           is the whole point of the mode tracker: a unit in [RUDE BUSTER] looks identical to one
           in [ATTACK] otherwise. */
        if (unit.db.tpBar || unit.db.spells) {
            const cfg = unit.tpConfig();
            const tp = Math.max(0, Math.min(cfg.max, unit.tp || 0));
            const spell = unit.currentSpell();
            bars.push({
                id: 'tp', label: "⚡ TP",
                pct: cfg.max > 0 ? (tp / cfg.max) * 100 : 0,
                color: spell && spell.cost > tp ? "#e74c3c" : "#f1c40f",
                text: Math.floor(tp) + " / " + cfg.max
            });
            if (spell) {
                bars.push({
                    kind: 'value', id: 'spell', label: "Casting",
                    value: unit.spellLabel(spell),
                    color: spell.id === 'ATTACK' ? "#95a5a6" : "#a29bfe"
                });
            }
        }

        /* Kars' current form. He already has a bar for the hits to his NEXT form; this says which
           one he is standing in right now, which the bar alone never told you. */
        if (unit.karsModes && unit.karsModes.length) {
            bars.push({
                kind: 'value', id: 'karsmode', label: "Form",
                value: "[" + unit.karsModes[unit.karsModes.length - 1] + "]",
                color: unit.karsModes.includes('Perfect') ? "#f1c40f" : "#a29bfe"
            });
        }
        /* Aizen VS Yhwach, Immortal VS Almighty. Sixty seconds is a long time to sit wondering
           whether a mechanic is working, and the one that ends in SHATTERING the unit should
           never be invisible: the dial counts the window down and the chip says what it is going
           to find when it fires. */
        if (unit.passives.some(p => p.type === 'Immortal VS Almighty')) {
            const left = Math.max(0, unit.immortalTimer || 0);
            const inRange = gameEngine && gameEngine.units ? gameEngine.units.filter(u =>
                u.active && u.db.name === "Reiatsu Dragon" &&
                Math.hypot(u.x - unit.x, u.y - unit.y) <= unit.getStats().rng).length : 0;
            bars.push({
                kind: 'ring', id: 'immortal', label: inRange > 0 ? "Absorb" : "⚠️ Shatter",
                pct: ((60 - left) / 60) * 100,
                color: inRange > 0 ? "#9b59b6" : "#e74c3c",
                text: Math.ceil(left) + "s"
            });
            bars.push({
                kind: 'value', id: 'dragons', label: "Dragons in range",
                value: inRange > 0 ? String(inRange) : "NONE",
                color: inRange > 0 ? "#9b59b6" : "#e74c3c"
            });
        }
        /* ULTRON. The bar he fills off everyone else's work, the stacks it turns into, and how
           many machines he has standing. A field of husks is the whole unit, so the count of them
           belongs next to the currency that bought them. */
        if (unit.db.reconBar) {
            const v = Math.max(0, Math.min(ULTRON.reconMax, unit.reconstruction || 0));
            bars.push({ id: 'recon', label: "⚙️ [Reconstruction]", pct: (v / ULTRON.reconMax) * 100,
                color: "#95a5a6", text: Math.floor(v) + " / " + ULTRON.reconMax });
            const stacks = unit.machines || 0;
            bars.push({ kind: 'value', id: 'machines', label: "[MACHINES]", value: String(stacks),
                color: stacks > 0 ? "#f1c40f" : "#95a5a6" });
            const out = (gameEngine && gameEngine.units) ? gameEngine.units.filter(u => u.active && u.summonerId === unit.id).length : 0;
            bars.push({ kind: 'value', id: 'machinesout', label: "Machines standing", value: String(out), color: "#7f8c8d" });
        }
        /* THE CLASH. Which of them is holding the sword, how far the hunt has got, and whether
           Ichigo has stopped paying attention to the enemy. */
        if (unit.db.clashVU) {
            bars.push({ kind: 'value', id: 'clashside', label: "Swinging",
                value: "[" + unit.clashState() + "]", color: unit.clashState() === 'Ichigo' ? "#e74c3c" : "#8e44ad" });
            const h = Math.min(CLASH_VU.huntMax, unit.hunt || 0);
            bars.push({ id: 'hunt', label: "⚔️ [HUNT]", pct: (h / CLASH_VU.huntMax) * 100,
                color: "#e74c3c", text: h + " / " + CLASH_VU.huntMax });
            bars.push({ kind: 'value', id: 'conflict', label: "[CONFLICT]",
                value: unit.clashCompany ? "OPEN" : "closed", color: unit.clashCompany ? "#e74c3c" : "#95a5a6" });
            if (unit.feralStacks) bars.push({ kind: 'value', id: 'feral', label: "Feral Instincts",
                value: "x" + unit.feralStacks, color: "#e74c3c" });
        }
        // ICHIGO (VASTOLORDE). What the Cero has gathered, and what it will come out as.
        if (unit.ceroCharging) {
            const tier = unit.ceroTier();
            bars.push({ kind: 'value', id: 'cero', label: "Gathering",
                value: tier.name + " · " + Math.floor(unit.ceroCharge || 0) + "s · +" + Math.round((unit.ceroCharge || 0) * CLASH_VU.ceroDmgPerSecond * 100) + "% DMG",
                color: tier.color });
        }

        // MAI. Which gun is up, how many shots it has left, and what her sister has cost her.
        if (unit.db.maiArsenal) {
            const gun = unit.currentGun();
            const locked = unit.gunLock && unit.gunLockTimer > 0;
            if (gun) bars.push({ kind: 'value', id: 'mai_gun', label: locked ? "Locked" : "Firing",
                value: gun.name + (locked ? " · " + Math.ceil(unit.gunLockTimer) + "s" : (gun.shots > 1 ? " · " + (gun.shots - (unit.gunShots || 0)) + " left" : "")),
                color: locked ? "#f1c40f" : "#c0392b" });
        }
        if (unit.makiStacks) bars.push({ kind: 'value', id: 'maki', label: "Maki? Maki!",
            value: unit.makiStacks + " · +" + Math.round(MAI.makiBonus * unit.makiStacks * 100) + "% DMG", color: "#c0392b" });

        /* AINZ. The bar and its ceiling, what the preparation has banked, and whichever minute
           long spell is currently running. */
        if (unit.db.manaBar) {
            const max = unit.manaMax();
            const v = Math.max(0, Math.min(max, unit.mana || 0));
            bars.push({ id: 'mana', label: "🔮 [MANA]", pct: max > 0 ? (v / max) * 100 : 0,
                color: unit.prepBoosting ? "#e74c3c" : "#16a085",
                text: Math.floor(v) + " / " + Math.floor(max) });
            const tier = max >= AINZ.tierWorld ? "WORLD" : (max >= AINZ.tierHigh ? "HIGH" : "LOW");
            bars.push({ kind: 'value', id: 'spelltier', label: "Spells", value: tier, color: "#16a085" });
            if (unit.prepStacks) bars.push({ kind: 'value', id: 'prep', label: "Preparation",
                value: "+" + Math.round(AINZ.prepGain * unit.prepStacks * 100) + "% DMG · " + Math.ceil(unit.prepTimer || 0) + "s", color: "#16a085" });
            if (unit.emotionsOff) bars.push({ kind: 'value', id: 'emotions', label: "Emotions", value: "NULLIFIED", color: "#16a085" });
            [['goalTimer', "The Goal Of All Life Is Death"], ['timeStopTimer', "Greater Time Stop"], ['undeadTimer', "Create High Tier Undead"]].forEach(([k, label]) => {
                if (unit[k] > 0) bars.push({ kind: 'ring', id: k, label, pct: ((60 - unit[k]) / 60) * 100, color: "#16a085", text: Math.ceil(unit[k]) + "s" });
            });
        }
        if (unit.revengeStacks) bars.push({ kind: 'value', id: 'revenge', label: "Revenge",
            value: "+" + Math.round(AINZ.revengePerSecond * unit.revengeStacks * 100) + "% DMG", color: "#f1c40f" });

        /* KUROURUSHI. The bar, the count it feeds, and whatever he is doing instead of fighting. */
        if (unit.db.swarmingBar) {
            const v = Math.max(0, Math.min(100, unit.swarmBar || 0));
            bars.push({ id: 'swarming', label: "🪳 [SWARMING]", pct: v, color: "#badc58", text: Math.floor(v) + " / 100" });
            if ((unit.growth || 0) >= 1) {
                bars.push({ kind: 'value', id: 'growth', label: "[GROWTH]",
                    value: unit.growth + (unit.passives.some(p => p.type === 'Heavy Handed') ? " · +" + Math.round(KURO.heavyHandedPerStack * unit.growth * 100) + "% DMG" : ""),
                    color: "#badc58" });
            }
            if (unit.eatenDmg) bars.push({ kind: 'value', id: 'eaten', label: "Swallowed",
                value: "+" + formatNum(Math.round(unit.eatenDmg)) + " DMG", color: "#badc58" });
            if (unit.blattokinesis) {
                const n = gameEngine ? gameEngine.units.filter(u => u.active && u.summonerId === unit.id && u.db.id === 230).length : 0;
                bars.push({ kind: 'value', id: 'blatto', label: "[Blattokinesis]", value: n + " / " + KURO.swarmMax + " swarms", color: "#badc58" });
            }
            if (unit.parthenoWind > 0) bars.push({ kind: 'ring', id: 'partheno', label: "Splitting",
                pct: ((KURO.partheno.wind - unit.parthenoWind) / KURO.partheno.wind) * 100,
                color: "#badc58", text: Math.ceil(unit.parthenoWind) + "s" });
        }

        /* CHROLLO. Who he is copying, how far the study has got, and which page he is turned to. */
        if (unit.db.copiesNearest) {
            const mark = unit.chrolloMark();
            bars.push({ kind: 'value', id: 'chrollomark', label: "Copying",
                value: mark ? sName(mark.db) : "nobody (farming)", color: mark ? "#9b59b6" : "#2ecc71" });
            if (unit.db.stealsPassives) {
                const k = Math.min(CHROLLO.secretKills, unit.secretKills || 0);
                bars.push({ id: 'secret', label: "📕 [Bandit's Secret]",
                    pct: (k / CHROLLO.secretKills) * 100, color: "#9b59b6",
                    text: k + " / " + CHROLLO.secretKills + " kills" });
                const pages = (unit.studyBook || []).length;
                bars.push({ kind: 'value', id: 'studybook', label: "Pages",
                    value: pages ? (pages + (unit.studyPage != null && unit.studyBook[unit.studyPage] ? " · reading " + unit.studyBook[unit.studyPage].name : "")) : "none",
                    color: pages ? "#9b59b6" : "#95a5a6" });
            }
        }

        // TOORU and his Stand: the silence Rock Human costs, and what is on the track right now.
        if (unit.passives.some(p => p.type === 'Rock Human') && unit.calamitySilence > 0) {
            bars.push({ kind: 'ring', id: 'rockhuman', label: "Rock Human",
                pct: ((WONDER_OF_U.rockHumanSilence - unit.calamitySilence) / WONDER_OF_U.rockHumanSilence) * 100,
                color: "#7f8c8d", text: Math.ceil(unit.calamitySilence) + "s" });
        }
        if (unit.passives.some(p => p.type === 'The Forces of Calamity') && gameEngine) {
            const mine = (gameEngine.traps || []).filter(t => t.active && t.owner === unit);
            bars.push({ kind: 'value', id: 'calamities', label: "Calamities out",
                value: mine.length ? mine.map(t => t.label).join(", ") : "none", color: "#7f8c8d" });
        }

        /* CID. The bar, what it can afford, and whether he is standing still for one reason or
           another rather than simply doing nothing. */
        if (unit.db.atomizedBar) {
            const v = Math.max(0, Math.min(CID.atomizedMax, unit.atomized || 0));
            bars.push({ id: 'atomized', label: "☢️ [ATOMIZED]", pct: (v / CID.atomizedMax) * 100,
                color: "#f1c40f", text: formatNum(Math.floor(v)) + " / " + formatNum(CID.atomizedMax) });
            const ready = CID.variants.filter(x => v >= CID.atomizedMax * x.need && !(unit.abilityCooldowns[x.id] > 0)).length;
            bars.push({ kind: 'value', id: 'atomicready', label: "ATOMIC", value: ready + " of 3 ready", color: ready ? "#f1c40f" : "#95a5a6" });
            if (unit.irradiated) bars.push({ kind: 'ring', id: 'irradiated', label: "Irradiated",
                pct: ((CID.irradiatedDuration - unit.irradiated.timer) / CID.irradiatedDuration) * 100,
                color: "#f1c40f", text: Math.ceil(unit.irradiated.timer) + "s" });
            if (unit.cidCharging) bars.push({ kind: 'ring', id: 'atomiccharge', label: unit.cidCharging.name,
                pct: ((unit.cidCharge || 0) / unit.cidCharging.charge) * 100,
                color: "#e74c3c", text: Math.max(0, unit.cidCharging.charge - (unit.cidCharge || 0)).toFixed(1) + "s" });
        }
        if (unit.cidClimb && unit.cidClimb > 1) {
            bars.push({ kind: 'value', id: 'cidclimb', label: unit.cidClimbing ? "Climbing (not attacking)" : "Climbed",
                value: "+" + Math.round((unit.cidClimb - 1) * 100) + "% DMG", color: "#5d3fd3" });
        }

        /* ALUCARD. The bar that buys Level Zero, what a soul is worth this minute, which gun is
           up, and whether the Frenzy is running. */
        if (unit.db.soulBar) {
            const v = Math.max(0, Math.min(ALUCARD.soulMax, unit.souls || 0));
            bars.push({ id: 'soul', label: "🩸 [SOUL]", pct: (v / ALUCARD.soulMax) * 100,
                color: unit.levelZero ? "#e74c3c" : "#8b0000",
                text: formatNum(Math.floor(v)) + " / " + formatNum(ALUCARD.soulMax) });
            if ((unit.soulMult || 1) > 1) bars.push({ kind: 'value', id: 'wings', label: "Eating my wings",
                value: "x" + (unit.soulMult || 1) + " per kill", color: "#8b0000" });
            bars.push({ kind: 'value', id: 'levelzero', label: "Restriction",
                value: unit.levelZero ? "LEVEL ZERO" : "LEVELS ONE TO THREE",
                color: unit.levelZero ? "#e74c3c" : "#95a5a6" });
        }
        if (unit.passives.some(p => p.type === 'Vampiric Boons')) {
            bars.push({ kind: 'value', id: 'frenzy', label: "Blood",
                value: unit.bloodFrenzy ? "[BLOOD FRENZY]" : ((unit.alucardInRange || 0) + " in Range"),
                color: unit.bloodFrenzy ? "#8b0000" : "#95a5a6" });
        }

        // JUNPEI. How many tendrils his attack has grown.
        if (unit.passives.some(p => p.type === 'Jellyfish Tendrils')) {
            const hits = 1 + (unit.db.baseMultiHit || 0) + (unit.bonusMultiHit || 0);
            bars.push({ kind: 'value', id: 'tendrils', label: "Hits per attack", value: String(hits), color: "#1abc9c" });
        }

        /* A husk with a fixed number of attacks in it. The dial is the point of the thing: these
           are bought with a currency, and knowing one is about to break is how you decide whether
           to spend more. */
        if (unit.db.breaksAfter) {
            const used = unit.summonAttacks || 0;
            const left = Math.max(0, unit.db.breaksAfter - used);
            bars.push({ kind: 'ring', id: 'wear', label: left > 0 ? "Attacks left" : "Breaking",
                pct: (used / unit.db.breaksAfter) * 100,
                color: left <= 2 ? "#e74c3c" : "#95a5a6", text: String(left) });
        }
        if (unit.passives.some(p => p.type === '[Manufacturing]')) {
            const m = Math.max(0, Math.min(ULTRON.factoryMax, unit.manufacturing || 0));
            bars.push({ id: 'manufacturing', label: "🏭 [Manufacturing]", pct: (m / ULTRON.factoryMax) * 100,
                color: "#e67e22", text: m + " / " + ULTRON.factoryMax });
            bars.push({ kind: 'value', id: 'factorybuilt', label: "Husks built",
                value: (unit.factoryBuilt || 0) + " / " + ULTRON.factorySummons, color: "#e67e22" });
        }
        // The Peacemaker's HONOR bar, -100 to 100, so the fill is measured from the middle out.
        if (unit.hasEquip && unit.hasEquip(134)) {
            const honor = Math.max(-100, Math.min(100, Math.round(unit.honor || 0)));
            bars.push({
                id: 'honor',
                label: honor < 0 ? "🤠 HONOR (Outlaw)" : "🤠 HONOR",
                pct: (honor + 100) / 2,        // -100 → 0%, 0 → 50%, 100 → 100%
                color: honor < 0 ? "#c0392b" : "#3498db",
                text: `${honor} / 100`
            });
        }
        return bars;
    }

    /* Paints every tracker the unit owns: bars as full rows, then the state chips, then the
       dials. Signature-guarded because this runs every tick while a unit is selected, and the
       signature covers value as well as pct so a chip that only changes its text still repaints. */
    renderUnitBars(unit) {
        const wrap = document.getElementById('unit-control-special-bars');
        if (!wrap) return;
        const all = this.getUnitBars(unit);
        const sig = all.map(b => [b.kind || 'bar', b.id, b.label, Math.round(b.pct || 0), b.color, b.text, b.value].join('|')).join('¬');
        if (wrap._sig === sig) return;
        wrap._sig = sig;

        const bars = all.filter(b => (b.kind || 'bar') === 'bar');
        const chips = all.filter(b => b.kind === 'value');
        const rings = all.filter(b => b.kind === 'ring');

        let html = bars.map(b => `
            <div class="unit-special-bar">
                <div class="unit-special-bar-label">${b.label}</div>
                <div class="xp-bar-container" style="height: 12px; border-radius: 6px;">
                    <div class="xp-bar-fill" style="border-radius: 6px; width:${Math.max(0, Math.min(100, b.pct))}%; background:${b.color};"></div>
                    <div class="xp-text" style="font-size: 10px;">${b.text}</div>
                </div>
            </div>`).join('');

        if (chips.length) {
            html += '<div class="unit-value-row">' + chips.map(c => `
                <div class="unit-value-chip" style="--chip:${c.color};">
                    <span>${c.label}</span><b style="color:${c.color};">${c.value}</b>
                </div>`).join('') + '</div>';
        }
        if (rings.length) {
            html += '<div class="unit-ring-row">' + rings.map(r => `
                <div class="unit-ring">
                    <div class="unit-ring-dial" style="--ring:${r.color}; --pct:${Math.max(0, Math.min(100, r.pct))};"><b>${r.text}</b></div>
                    <span>${r.label}</span>
                </div>`).join('') + '</div>';
        }
        wrap.innerHTML = html;
    }

    updateUnitControl(unit) {
        if (!unit || !unit.active) return;

        const stats = unit.getStats();
        const farmTypeTiles = getFarmPassiveType(unit.passives);
        // DPS (Damage / SPA), refreshed at most every 3.5s so the panel stays cheap even at huge stats.
        const nowMs = Date.now();
        if (this._dpsPanelUnit !== unit) { this._dpsPanelUnit = unit; this._dpsPanelTime = 0; }
        if (!this._dpsPanelTime || nowMs - this._dpsPanelTime >= 3500) {
            document.getElementById('unit-control-dps').innerText = farmTypeTiles ? '—' : `${formatNum(Math.floor(unit.getDps()))}/s`;
            this._dpsPanelTime = nowMs;
        }
        // Match totals: damage and takedowns for this unit (counted per unit type, the same numbers
        // the end-of-match breakdown shows), or money earned for a farm.
        const setText = (id, t) => { const el = document.getElementById(id); if (el && el.textContent !== t) el.textContent = t; };
        if (farmTypeTiles) {
            setText('uc-tile1-label', 'Money earned'); setText('uc-tile1', `$${formatNum(Math.floor(unit.moneyEarned || 0))}`);
            const placedSame = this.units.filter(u => u.active && u.db.id === unit.db.id && !u.isClone).length;
            setText('uc-tile2-label', 'Placed'); setText('uc-tile2', unit.db.maxPlacements ? `${placedSame} / ${unit.db.maxPlacements}` : String(placedSame));
            setText('uc-tile3-label', 'DPS');
        } else {
            const rec = (this.matchDamage || {})[unit.db.id] || { dmg: 0, kills: 0 };
            setText('uc-tile1-label', 'Total dmg'); setText('uc-tile1', formatNum(Math.floor(rec.dmg || 0)));
            setText('uc-tile2-label', 'Takedowns'); setText('uc-tile2', formatNum(rec.kills || 0));
            setText('uc-tile3-label', 'DPS');
        }
        document.getElementById('uc-tile1').style.color = farmTypeTiles ? '#ffd36b' : '#ff7b7b';

        // Update Special Bars. A unit can own several at once, so this renders the whole list.
        this.renderUnitBars(unit);

        // Update Stats Display
        const statsContainer = document.getElementById('unit-control-stats');
        const upgrades = unit.db.upgrades || UPGRADE_PATH_DEFAULT;
        const multiPath = isMultiPath(unit.db);
        // Multi-path: "can upgrade" means at least one path is still legal under the pathRule.
        const hasUpgrade = multiPath
            ? unit.db.upgradePaths.some((p, i) => pathRuleAllows(unit.db, unit.pathLevels, i))
            : unit.level < upgrades.length;
        // Pre-buff stat baseline for this unit's current upgrade level, used both for the
        // next-level preview below and for the buff/debuff indicators (live stats vs this base).
        const baseStatsCurrent = Unit.getStatsForLevel(unit.sourceUnit, unit.level, unit.pathLevels);
        let nextStats = null;
        // Multi-path units skip the inline "next level" preview, each path row shows its own
        // effect text instead, since there are up to three different "next" upgrades.
        if (hasUpgrade && !multiPath) {
            const baseStatsNext = Unit.getStatsForLevel(unit.sourceUnit, unit.level + 1);
            const dmgMult = baseStatsCurrent.dmg > 0 ? baseStatsNext.dmg / baseStatsCurrent.dmg : 1;
            const rngMult = baseStatsCurrent.rng > 0 ? baseStatsNext.rng / baseStatsCurrent.rng : 1;
            nextStats = {
                dmg: (stats.dmg || 0) * dmgMult,
                rng: (stats.rng || 0) * rngMult,
                spa: baseStatsNext.spa || 0
            };
        }

        const formatVal = (val, isSpa = false) => {
            if (val === undefined || val === null || isNaN(val)) return "0";
            return isSpa ? val.toFixed(2) + 's' : formatNum(val);
        };

        // Buff/debuff indicator: compares the live (buffed) stat to the pre-buff base at this level.
        // SPA is inverted, a LOWER value (faster attacks) counts as a buff, not a debuff.
        const getBuffInfo = (curr, base, isSpa) => {
            if (!base || Math.abs(curr - base) < Math.abs(base) * 0.001) return null;
            const buffed = isSpa ? curr < base : curr > base;
            return { buffed, pct: ((curr - base) / base) * 100, amount: curr - base };
        };
        // valueMap holds the dynamic text per stat (updated in place on the fast path); sigParts
        // captures only the STRUCTURE (which rows, buffed sign, breakdown open, has-next) so the DOM
        // is only rebuilt when the structure changes, never on a mere number change.
        const valueMap = {};
        const sigParts = [];
        /* One full-width stat pill: "DMG 1.20×   120 → 180". The multiplier only appears while a
           buff or debuff is on the stat, and clicking it opens the same breakdown as before. A stat
           the next upgrade leaves alone says "no change" rather than repeating itself. */
        const getRow = (label, curr, next, cls, isSpa = false, statKey = null) => {
            let indicator = '', breakdown = '', sign = '_', multText = '';
            const info = statKey ? getBuffInfo(curr, baseStatsCurrent[statKey], isSpa) : null;
            let bdText = '';
            if (info) {
                sign = info.buffed ? '+' : '−';
                const color = info.buffed ? '#34d17a' : '#ff6b6b';
                multText = `${(1 + info.pct / 100).toFixed(2)}×`;
                indicator = ` <span class="stat-buff-indicator stat-mult" data-k="${statKey}" style="color:${color};">${multText}</span>`;
                if (statBreakdownOpen[statKey]) {
                    const pctText = `${info.pct >= 0 ? '+' : ''}${info.pct.toFixed(1)}%`;
                    const amtText = isSpa ? `${info.amount >= 0 ? '+' : ''}${info.amount.toFixed(2)}s` : `${info.amount >= 0 ? '+' : ''}${formatNum(Math.round(info.amount))}`;
                    bdText = `${pctText} (${amtText})`;
                    breakdown = `<div class="stat-breakdown" data-k="${statKey}" style="color:${color};">${bdText}</div>`;
                }
            }
            const curText = formatVal(curr, isSpa);
            const same = next && formatVal(next, isSpa) === curText;
            const nextText = !next ? 'MAX' : (same ? 'no change' : formatVal(next, isSpa));
            valueMap[statKey] = { cur: curText, next: nextText, bd: bdText, mult: multText };
            sigParts.push(`${statKey}:${sign}:${statBreakdownOpen[statKey] ? 'O' : 'C'}:${next ? (same ? 'S' : 'N') : 'M'}`);
            const quiet = !next || same;
            const nextHtml = `<span class="stat-arrow" ${quiet ? 'style="display:none;"' : ''}>→</span><span class="stat-next${quiet ? ' quiet' : ''}" data-k="${statKey}">${nextText}</span>`;
            const click = info ? ` stat-row-clickable" onclick="toggleStatBreakdown('${statKey}')" title="Click for the breakdown` : '';
            return `<div class="uc-pill full uc-${statKey}${click}"><b class="uc-lbl ${cls}">${label}${indicator}</b><span class="uc-val"><span class="stat-cur" data-k="${statKey}">${curText}</span>${nextHtml}</span></div>${breakdown}`;
        };
        // A half-width pill, two to a row, for everything that isn't DMG / SPA / RNG.
        const halfPill = (key, label, value, color) => {
            sigParts.push(`${key}:${value}`);
            return `<div class="uc-pill half" style="--pc:${color};"><b class="uc-lbl">${label}</b><b class="uc-v">${value}</b></div>`;
        };

        // Farm units don't attack, so DMG/SPA are meaningless placeholder values (dmg:0, spa:999), hide them.
        const farmType = getFarmPassiveType(unit.passives);
        let statsHtml = farmType ? '' : (getRow("DMG", stats.dmg, nextStats?.dmg, "stat-dmg", false, "dmg") +
                        getRow("SPA", stats.spa, nextStats?.spa, "stat-spa", true, "spa"));
        if (!farmType || stats.rng > 0) statsHtml += getRow("RNG", stats.rng, nextStats?.rng, "stat-rng", false, "rng");
        // Only show CRIT if it's actually been boosted off the 0%/150% defaults, stays hidden otherwise.
        if (stats.critChance > 0) {
            statsHtml += halfPill('crit', 'CRIT', `${(stats.critChance * 100).toFixed(0)}%`, '249,115,22');
            statsHtml += halfPill('critdmg', 'CRIT DMG', `×${stats.critDamage.toFixed(2)}`, '168,85,247');
        } else sigParts.push('crit:_');

        // HORSE SPEED, the 4th stat, shown only for Horse Riders (moving towers).
        if (getUnitTags(unit).includes('Horse Rider')) {
            statsHtml += halfPill('horse', '🐎 SPEED', String(Math.round(stats.horseSpeed || 0)), '52,209,122');
        } else sigParts.push('horse:_');
        if (stats.aoeType && stats.aoeType !== 'None' && stats.aoeType !== 'Single') {
            statsHtml += halfPill('aoe', 'AOE', `${stats.aoeType} ${Math.round(stats.aoeVal || 0)}`, '168,85,247');
        }
        if (unit.db.maxPlacements) {
            const placed = this.units.filter(u => u.active && u.db.id === unit.db.id && !u.isClone).length;
            statsHtml += halfPill('placed', 'PLACED', `${placed} / ${unit.db.maxPlacements}`, '6,182,212');
        }

        // Live 💰/WAVE: base payout plus every deterministic boost that would apply right now
        // (True Krabby Patty, Retirement Funds range boost, Bankrupt modifier) so the panel
        // matches what the farm actually pays out at wave end.
        if (farmType) {
            let farmAmount = unit.getPassiveValue(farmType);
            let boosted = false;
            if (this.truePattyActive) { farmAmount *= 1.45; boosted = true; }
            // Retirement Funds: each Joseph (Old) in range multiplies this farm's payout
            this.units.forEach(j => {
                if (j !== unit && j.active && j.passives.some(p => p.type === 'Retirement Funds') &&
                    Math.hypot(j.x - unit.x, j.y - unit.y) <= j.getStats().rng) {
                    farmAmount *= (1 + 0.30 + 0.05 * j.level);
                    boosted = true;
                }
            });
            if (this.hasModifier('bankrupt')) { farmAmount *= 0.5; boosted = true; }

            if (farmAmount > 0) {
                const farmStr = `$${formatNum(Math.floor(farmAmount))}`;
                // What the next upgrade would pay, using the same multiplier the farm has right now.
                let farmNext = '';
                if (hasUpgrade && !multiPath) {
                    const now = unit.getPassiveValue(farmType);
                    const nextUpg = upgrades[unit.level];
                    const baseVal = (unit.passives.find(p => p.type === farmType) || {}).value || 0;
                    if (nextUpg && nextUpg.effects && nextUpg.effects.passive_val && now > 0) {
                        farmNext = `$${formatNum(Math.floor(farmAmount * (baseVal * nextUpg.effects.passive_val) / now))}`;
                    }
                }
                statsHtml = `<div class="uc-pill full uc-farm"><b class="uc-lbl stat-farm">$/WAVE${boosted ? ' <span class="stat-buff-indicator" style="color:#34d17a;">▲</span>' : ''}</b><span class="uc-val"><span>${farmStr}</span>${farmNext && farmNext !== farmStr ? `<span class="stat-arrow">→</span><span class="stat-next">${farmNext}</span>` : ''}</span></div>` + statsHtml;
                sigParts.push(`farm:${farmStr}:${farmNext}:${boosted ? '1' : '0'}`);
            } else sigParts.push('farm:_');
        }

        // Rebuild the DOM only when the STRUCTURE changes (which rows exist, buff signs, breakdown
        // open/closed, etc.). When only the numbers changed, update the value text in place, this
        // keeps the row elements alive so a click on them is never swallowed by a mid-click rebuild.
        const structSig = sigParts.join('|') + '#' + unit.id;
        if (statsContainer._sig === structSig) {
            for (const k in valueMap) {
                const v = valueMap[k];
                const curEl = statsContainer.querySelector(`.stat-cur[data-k="${k}"]`);
                if (curEl && curEl.textContent !== v.cur) curEl.textContent = v.cur;
                const nextEl = statsContainer.querySelector(`.stat-next[data-k="${k}"]`);
                if (nextEl && nextEl.textContent !== v.next) nextEl.textContent = v.next;
                if (v.mult) { const mEl = statsContainer.querySelector(`.stat-mult[data-k="${k}"]`); if (mEl && mEl.textContent !== v.mult) mEl.textContent = v.mult; }
                if (v.bd) { const bdEl = statsContainer.querySelector(`.stat-breakdown[data-k="${k}"]`); if (bdEl && bdEl.textContent !== v.bd) bdEl.textContent = v.bd; }
            }
        } else {
            statsContainer.innerHTML = statsHtml;
            statsContainer._sig = structSig;
        }

        // Update Ability Buttons
        const abilities = unit.passives.filter(isManualAbility);
        abilities.forEach(ability => {
            const btn = document.getElementById(`ability-btn-${ability.type.replace(/\s/g, '-')}`);
            if (!btn) return;

            // 400 Years of Thirst, only show while Yuta (True Love) is in range
            if (ability.type === '[400 Years of Thirst]') {
                const yutaInRange = gameEngine && gameEngine.units.some(u => u.active && u.db.name === "Yuta (True Love)" && Math.hypot(u.x - unit.x, u.y - unit.y) <= unit.getStats().rng);
                btn.style.display = (yutaInRange && !unit.usedAbilities[ability.type]) ? '' : 'none';
                if (!yutaInRange) return;
            }

            // World Cutting Slash, only show once 3 Binding Vows are stacked
            if (ability.type === 'World Cutting Slash') {
                const ready = unit.bindingVowStacks >= 3;
                btn.style.display = ready ? '' : 'none';
                if (!ready) return;
            }

            // 'Dodge this...', only show once 4 Binding Vows are stacked
            if (ability.type === "'Dodge this...'") {
                const ready = unit.bindingVowStacks >= 4;
                btn.style.display = ready ? '' : 'none';
                if (!ready) return;
            }

            /* Spent for good: anything one-use disappears once it has been used, rather than
               sitting there forever doing nothing. A passive can keep its button with keepWhenSpent. */
            if (unit.usedAbilities[ability.type] && !ability.keepWhenSpent) {
                btn.style.display = 'none';
                return;
            }

            // Haschwalth, one use: hide the button once a partner has been tagged
            if (ability.type === 'Haschwalth' && unit.usedAbilities[ability.type]) {
                btn.style.display = 'none';
                return;
            }

            // 'My Imagination!', only show once this Doodle is Max Level with 10+ clones placed
            if (ability.type === "'My Imagination!'") {
                const isMax = unit.level >= getMaxTotalUpgrades(unit.db);
                const cloneCount = gameEngine ? gameEngine.units.filter(u => u.db.name === "The Doodle").length : 0;
                const ready = isMax && cloneCount >= 10;
                btn.style.display = ready ? '' : 'none';
                if (!ready) return;
            }

            const cd = unit.abilityCooldowns[ability.type] || 0;
            btn.disabled = cd > 0;
            let btnText = ability.type;

            // Toggle abilities read their live state from the registry, so every unit that owns
            // one (Yuji, Meruem, Johnny, Esidisi, the Cowboy Hat) gets the same treatment.
            const toggle = TOGGLE_ABILITIES[ability.type];
            if (toggle) {
                const on = !!unit[toggle.flag];
                if (on) btnText = toggle.activeLabel;
                btn.style.background = on ? TOGGLE_ACTIVE_BG : TOGGLE_IDLE_BG;
                btn.classList.toggle('ability-toggle-on', on);
            }

            // A hidden unit's abilities stay fully usable, only their names are withheld.
            if (isSpoiled(unit.db)) {
                const idx = abilities.indexOf(ability) + 1;
                btnText = abilities.length > 1 ? `${SPOILER_ICON} Ability ${idx}` : `${SPOILER_ICON} Ability`;
            }
            if (cd > 0) btnText += ` (${Math.ceil(cd)}s)`;
            btn.innerText = btnText;
        });

        // Update Buttons. Only touch the DOM when the text actually changes, this runs every tick.
        const setHTML = (el, html) => { if (el._html !== html) { el.innerHTML = html; el._html = html; } };
        const sellBtn = document.getElementById('unit-sell-btn');
        const confirming = this.isSellArmed(unit);
        sellBtn.classList.toggle('confirm', confirming);
        setHTML(sellBtn, `<small>${confirming ? 'Press again to sell' : 'Sell'}</small><b>$${formatNum(unit.getSellValue())}</b><span class="uc-key">X</span>`);
        const upgradeBtn = document.getElementById('unit-upgrade-btn');
        const maxUpg = multiPath ? getMaxTotalUpgrades(unit.db) : upgrades.length;
        upgradeBtn.classList.remove('multi', 'auto', 'maxed');

        if (unit.db.noUpgrade) {
            // Never-upgradable units (Gojo's orbs), no button at all.
            upgradeBtn.classList.add('disabled', 'maxed');
            setHTML(upgradeBtn, `<span class="uc-upg-main"><small>Upgrade</small><b>Can't upgrade</b></span>`);
        } else if (multiPath) {
            // --- MULTI-PATH: one button that opens the draggable Upgrade Paths modal ---
            upgradeBtn.classList.remove('disabled'); // always clickable, you can inspect paths even when broke
            upgradeBtn.classList.add('multi');
            setHTML(upgradeBtn, `<span class="uc-upg-main"><small>${hasUpgrade ? 'Choose a path' : 'Every path complete'}</small><b>🌿 Upgrade paths</b></span><span class="uc-key">T</span>`);
            renderPathModal(); // keep an open modal live as money/tiers change
        } else {
            if (hasUpgrade) {
                let cost = upgrades[unit.level].cost;
                if (unit.sourceUnit.trait === 'Fortunate') cost = Math.floor(cost * 0.75);
                cost = Math.floor(cost * traitCostMult(unit.sourceUnit));

                const canAfford = this.money >= cost;
                upgradeBtn.classList.toggle('disabled', !canAfford);
                upgradeBtn.classList.toggle('auto', !!unit.autoUpgrade);
                const side = unit.autoUpgrade ? '<span class="uc-upg-side">Auto-upgrade on</span>'
                    : (canAfford ? '' : `<span class="uc-upg-side short">$${formatNum(Math.ceil(cost - this.money))} short</span>`);
                setHTML(upgradeBtn, `<span class="uc-upg-main"><small>Upgrade ${unit.level + 1} → ${unit.level + 2}</small><b>$${formatNum(cost)}</b></span>${side}<span class="uc-key">T</span>`);
            } else {
                upgradeBtn.classList.add('disabled', 'maxed');
                setHTML(upgradeBtn, `<span class="uc-upg-main"><small>Upgrade</small><b>Max level</b></span>`);
            }
        }
        document.getElementById('uc-auto-btn').classList.toggle('on', !!unit.autoUpgrade);

        // The level line on the card: account level, then upgrades bought this match.
        setText('uc-level-text', `LV ${unit.sourceUnit.level || 1}${unit.db.noUpgrade ? '' : ` · UPG ${unit.level}/${maxUpg}`}`);

        // One line for the unit's main passive, unless special bars need the room.
        const passiveLine = document.getElementById('uc-passive-line');
        const hasBars = !!document.getElementById('unit-control-special-bars').innerHTML.trim();
        const mainPassive = isSpoiled(unit.db) ? null : (unit.passives.find(p => !isManualAbility(p)) || unit.passives[0]);
        setHTML(passiveLine, (!hasBars && mainPassive)
            ? `<b>${mainPassive.type}</b><span>${mainPassive.desc}</span>` : '');

        // Update EXP Bar
        const xpContainer = document.getElementById('unit-control-xp-bar-container');
        if (unit.sourceUnit.level < MAX_UNIT_LEVEL) {
            xpContainer.style.display = 'block';
            const req = getExpForNextLevel(unit.sourceUnit.level);
            const percent = (unit.sourceUnit.exp / req) * 100;
            document.getElementById('unit-control-xp-fill').style.width = `${percent}%`;
            setText('unit-control-xp-text', `${unit.sourceUnit.exp} / ${req} XP`);
        } else {
            xpContainer.style.display = 'none';
            setText('unit-control-xp-text', 'Max level');
        }
    }

    renderHudDetail(enemiesLeft) {
        // Hearts: up to 10 drawn; past that, one heart and the number does the talking.
        this.hudMaxLives = Math.max(this.hudMaxLives || 5, this.lives);
        const hearts = document.getElementById('hud-hearts');
        if (hearts) {
            const max = Math.min(10, this.hudMaxLives), full = Math.max(0, Math.min(max, this.lives));
            hearts.innerHTML = this.hudMaxLives > 10 ? '<svg class="ico"><use href="#i-heart"/></svg>'
                : Array.from({ length: max }, (_, i) => `<svg class="ico"><use href="#${i < full ? 'i-heart' : 'i-heart-o'}"/></svg>`).join('');
        }
        const max = this.maxWaves || 0;
        const wm = document.getElementById('wave-max'); if (wm) wm.textContent = max > 0 ? ` / ${max}` : '';
        const segs = document.getElementById('hud-wave-segs');
        if (segs) {
            if (max > 0 && max <= 40) {
                segs.className = 'segs';
                segs.style.gridTemplateColumns = `repeat(${max}, 1fr)`;
                segs.innerHTML = Array.from({ length: max }, (_, i) => {
                    const w = i + 1;
                    const cls = w < this.wave ? 'd' : (w === this.wave ? (this.waveActive ? 'c' : 'n') : '');
                    return `<i class="${cls}"></i>`;
                }).join('');
            } else if (max > 40) {
                segs.className = 'bar';
                segs.style.gridTemplateColumns = '';
                segs.innerHTML = `<i style="width:${Math.min(100, (this.wave - 1) / max * 100)}%"></i>`;
            } else { segs.className = ''; segs.innerHTML = ''; }
        }
        const sub = document.getElementById('hud-wave-sub');
        if (sub) {
            const parts = [];
            if (this.waveActive) parts.push(`${enemiesLeft} enem${enemiesLeft === 1 ? 'y' : 'ies'} left`);
            else parts.push('Ready');
            if (max > 0 && (this.mode === 'story' || this.mode === 'raid') && this.wave < max) parts.push(`boss on wave ${max}`);
            else if (max > 0 && this.wave === max) parts.push('final wave');
            else if (max === 0) parts.push('endless');
            sub.textContent = parts.join(' · ');
        }
    }

    hideUnitControl() {
        document.getElementById('unit-control-popup-wrapper').style.display = 'none';
    }

    updateHUD() {
        const enemiesLeft = this.enemies.length + this.enemiesToSpawn;
        document.getElementById('wave-num').innerText = this.wave;
        document.getElementById('enemy-count').innerText = enemiesLeft;
        document.getElementById('lives-num').innerText = this.lives;
        document.getElementById('game-money').innerText = Math.floor(this.money);
        const hudKey = this.wave + '|' + this.maxWaves + '|' + this.lives + '|' + enemiesLeft + '|' + this.waveActive;
        if (hudKey !== this._hudKey) { this._hudKey = hudKey; this.renderHudDetail(enemiesLeft); }
        
        if (this.lives <= 0 && this.active) {
            this.active = false;
            setTimeout(() => endGame('lose'), 2000);
        }
    }

    findClosestValidPlacement(x, y, searchRadius = 300) {
        const step = 30; // How far apart to check points
        // Check in an expanding spiral
        for (let r = step; r < searchRadius; r += step) {
            for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
                const checkX = x + Math.cos(a) * r;
                const checkY = y + Math.sin(a) * r;
                if (this.isValidPlacement(checkX, checkY)) {
                    return { x: checkX, y: checkY };
                }
            }
        }
        return null; // No valid spot found in range
    }

    spawnUnitFromPassive(summoner) {
        const spot = this.findClosestValidPlacement(summoner.x, summoner.y);
        if (!spot) {
            return null;
        }

        const newClone = new Unit(spot.x, spot.y, summoner.sourceUnit, summoner.slotIndex, {
            isClone: true,
            summonerId: summoner.id,
            level: summoner.level, 
            pencilStacks: summoner.pencilStacks,
            clonesCanSummon: summoner.clonesCanSummon
        });
        
        this.visualEffects.push(new VisualEffect('circle', {x: spot.x, y: spot.y, size: 30, color: "#000", duration: 0.5}));
        this.visualEffects.push(new DamageNumber(spot.x, spot.y - 40, "CLONE!", "#000"));

        this.units.push(newClone);
        newClone.onPlace(); // Call onPlace hook for the clone too
        return newClone;
    }

    // --- D4C: Funny Valentine's clone system ---------------------------------
    // Every clone rolls one role out of Universal Differences. Clones spawned BY an
    // Overwhelmer are barred from rolling Overwhelmer again, so the chain terminates.
    spawnFunnyClone(funny, x, y, allowOverwhelmer = true) {
        const spot = this.isValidPlacement(x, y) ? { x, y } : this.findClosestValidPlacement(x, y);
        if (!spot) return null;

        const roles = allowOverwhelmer ? ["Bomber", "Gunsman", "Overwhelmer"] : ["Bomber", "Gunsman"];
        const role = roles[Math.floor(Math.random() * roles.length)];

        const clone = new Unit(spot.x, spot.y, funny.sourceUnit, funny.slotIndex, {
            isClone: true,
            summonerId: funny.id,
            level: funny.level,
            pathLevels: funny.pathLevels
        });
        clone.funnyRole = role;
        clone.funnyOrigin = funny.funnyOrigin || funny.id;  // whose statuses a Bomber may detonate
        clone.cloneLifetime = 30;
        clone.canRollOverwhelmer = role !== "Overwhelmer";

        const tint = role === "Bomber" ? "#e74c3c" : (role === "Gunsman" ? "#3498db" : "#9b59b6");
        this.visualEffects.push(new VisualEffect('circle', { x: spot.x, y: spot.y, size: 34, color: tint, duration: 0.45 }));
        this.visualEffects.push(new DamageNumber(spot.x, spot.y - 40, role.toUpperCase(), tint));

        this.units.push(clone);
        clone.onPlace();
        return clone;
    }

    // Love Train drifts Funny toward the nearest enemy; the Menger clone hunts its twin,
    // accelerating 1%/s until they meet and both shatter.
    updateD4C(dt) {
        this.units.forEach(u => {
            if (!u.active) return;

            if (u.cloneLifetime > 0) {
                u.cloneLifetime -= dt;
                if (u.cloneLifetime <= 0) {
                    this.visualEffects.push(new DamageNumber(u.x, u.y - 30, "gone.", "#888"));
                    u.active = false;
                    return;
                }
            }

            if (u.loveTrainTimer > 0) {
                u.loveTrainTimer -= dt;
                u.statuses = [];
                u.isStunned = false; u.stunTimer = 0;
                const target = this.enemies.filter(e => e.active && !e.isDying)
                    .sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];
                if (target) {
                    const d = Math.hypot(target.x - u.x, target.y - u.y) || 1;
                    u.x += ((target.x - u.x) / d) * 22 * dt;
                    u.y += ((target.y - u.y) / d) * 22 * dt;
                }
                if (u.loveTrainTimer <= 0) this.visualEffects.push(new DamageNumber(u.x, u.y - 40, "the train departs.", "#f1c40f"));
            }

            if (u.mengerTarget) {
                const twin = this.units.find(t => t.active && t.id === u.mengerTarget);
                if (!twin) { u.active = false; return; }
                u.mengerSpeed = (u.mengerSpeed || 14) * (1 + 0.01 * dt);
                const d = Math.hypot(twin.x - u.x, twin.y - u.y);
                if (d <= 12) {
                    this.visualEffects.push(new VisualEffect('circle', { x: twin.x, y: twin.y, size: 70, color: "#fff", duration: 0.8 }));
                    this.visualEffects.push(new DamageNumber(twin.x, twin.y - 44, "TWO OF THE SAME.", "#fff"));
                    // A real shatter, so "when X is shattered" hooks (Johnny's quest, Ichigo's crown) see it.
                    twin.shatter();
                    u.active = false;
                    return;
                }
                u.x += ((twin.x - u.x) / (d || 1)) * u.mengerSpeed * dt;
                u.y += ((twin.y - u.y) / (d || 1)) * u.mengerSpeed * dt;
            }
        });
    }

    handleWishGirl(choice, unit) {
        if (choice === 'revival') {
            const shatteredUids = this.bannedUnits;
            if (shatteredUids.length === 0) return showNotification("No units are shattered!", 'error');
            
            closeModal();
            
            this.revivalMode = true;
            this.targetingAbilityCallback = null; 
            this.placingUnit = null; 
            
            showNotification("SELECT A SHATTERED SLOT (LOCKED) TO REVIVE!", "success");
            
            this.renderSlots();
        }
        else if (choice === 'wealth') {
            showNotification("Select a Farm Unit to sacrifice for WEALTH...", 'info');
            this.targetingAbilityCallback = (targetUnit) => {
                const isFarm = targetUnit.passives.some(p => p.type.includes('Farm') || p.type.includes('Krusty Krab'));
                if (!isFarm) {
                    showNotification("Target must be a farm unit!", 'error');
                    this.targetingAbilityCallback = null;
                    return;
                }
                this.money *= 5;
                targetUnit.sell(true); // Sell for $0
                playAbilityCutscene("WEALTH", "Mythic", unit);
                this.targetingAbilityCallback = null;
            };
        }
        else if (choice === 'power') {
            showNotification("Select a unit to SACRIFICE for POWER...", 'info');
            const pickSacrifice = (sacrificeUnit) => {
                if (sacrificeUnit.isClone || sacrificeUnit.db.isSummonOnly) {
                    showNotification("Cannot sacrifice clones or summons! Pick another unit.", "error");
                    this.targetingAbilityCallback = pickSacrifice;   // a misclick shouldn't waste the wish
                    return;
                }
                
                showNotification("Now, select a unit to RECEIVE the power...", 'info');
                const receive = (targetUnit) => {
                    if (targetUnit === sacrificeUnit) {
                        showNotification("Pick a different unit to receive the power!", 'error');
                        this.targetingAbilityCallback = receive;
                        return;
                    }
                    if (!targetUnit.permDmgBoost) targetUnit.permDmgBoost = 1;
                    targetUnit.permDmgBoost *= 2.5;
                    
                    sacrificeUnit.sell(true);
                    playAbilityCutscene("POWER", "Mythic", unit);
                };
                this.targetingAbilityCallback = receive;
            };
            this.targetingAbilityCallback = pickSacrifice;
        }
    }

    executeRevival(uid, unit) {
        // 1. Remove the unit from the banned list
        this.bannedUnits = this.bannedUnits.filter(b_uid => b_uid !== uid);
        
        // 2. IMPORTANT: Turn off revival mode immediately
        this.revivalMode = false;
        
        // 3. Clear any cursor overrides or targeting states
        this.targetingAbilityCallback = null;
        
        // 4. Update the UI
        this.renderSlots();
        
        // 5. Play effects
        playAbilityCutscene("REVIVAL", "Mythic", unit);
        showNotification("Unit has been revived!", 'success');
    }

    createParticleBurst(x, y, count, icon, color) {
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 50 + Math.random() * 50;
            const particle = new DamageNumber(x, y, icon, color);
            particle.yVelocity = -Math.sin(angle) * speed; // Negative because y goes up
            particle.xVelocity = Math.cos(angle) * speed;
            particle.duration = 0.5 + Math.random() * 0.5;
            this.visualEffects.push(particle);
        }
    }

    showPassivesModal(unit) {
        const modalTitle = document.getElementById('modal-title');
        const modalBody = document.getElementById('modal-body');
        const closeModalBtn = document.querySelector('#modal-overlay .close-modal');

        modalTitle.innerText = `${sName(unit.db)} - Passives`;
        closeModalBtn.innerText = "CLOSE";

        // A censored unit shows nothing but the reveal offer, its passives ARE the spoiler.
        if (isSpoiled(unit.db)) {
            modalBody.innerHTML = `<div style="text-align:left;">${spoilerBlockHTML(unit.db, 'passives, traits and gimmicks')}</div>`;
            document.getElementById('modal-overlay').style.display = 'flex';
            return;
        }

        let html = "";
        const selfTerms = Object.fromEntries(unit.passives.map(p => [p.type, p.desc]));
        // Active Ascender Boost (from an Ascender in team slot 0) shows at the very top, in that Ascender's gradient.
        const boostSource = (gameEngine && gameEngine.units && player.team) ? gameEngine.units.find(u => u.sourceUnit && u.sourceUnit.uid === player.team[0]) : null;
        if (boostSource && boostSource.id !== unit.id && boostSource.db.ascenderBoost) {
            const b = boostSource.db.ascenderBoost;
            const mods = getAscenderBoostMods(unit);
            const isActive = mods.dmg !== 1 || mods.rng !== 1 || mods.spa !== 1 || mods.addStatus;
            if (isActive) {
                const bColor = (boostSource.db.gradient && boostSource.db.gradient[0]) || RARITY_COLORS.Ascender || '#ecf0f1';
                // Show which of this unit's tags matched, and the resulting combined numbers.
                const matched = b.tagEffects ? Object.keys(b.tagEffects).filter(t => getUnitTags(unit).includes(t)) : (b.tag ? [b.tag] : []);
                const pct = (m, invert) => { const d = Math.round((m - 1) * 100); const good = invert ? d < 0 : d > 0; return `<span style="color:${good ? '#2ecc71' : (d === 0 ? '#aaa' : '#e74c3c')};">${d >= 0 ? '+' : ''}${d}%</span>`; };
                html += `<div class="passive-entry" style="--pc: ${bColor};">
                    <div class="passive-header" style="${sNameStyle(boostSource.db)}">[Ascender Boost: ${sText(boostSource.db, b.name)}], from ${sName(boostSource.db)}</div>
                    <div class="passive-desc">${isSpoiled(boostSource.db) ? SPOILER_LABEL : linkGlossaryTerms(b.desc, selfTerms)}</div>
                    ${matched.length ? `<div style="font-size:11px; margin-top:4px; color:var(--text-muted);">Matched: <b style="color:${bColor};">${matched.join(' + ')}</b> → DMG ${pct(mods.dmg)} · SPA ${pct(mods.spa, true)} · RNG ${pct(mods.rng)}</div>` : ''}
                </div>`;
            }
        }
        // Order: Ascender Boost → Equipment → Pet → Trait → GIMMICKS → Passives
        // Equipment (fusion units list both inherited artifacts)
        const equipList = (unit.fusionEquipData && unit.fusionEquipData.length) ? unit.fusionEquipData : (unit.equipData ? [unit.equipData] : []);
        equipList.forEach(eq => { html += `<div class="passive-entry" style="--pc: ${RARITY_COLORS[eq.rarity] || '#fff'};"><div class="passive-header">[Artifact] ${eq.name}</div><div class="passive-desc">${linkGlossaryTerms(eq.desc, selfTerms)}</div></div>`; });
        // Pet passives (shown above the trait, like an artifact/trait entry), fusion units carry both pets
        unit.getPets().forEach(petData => {
            const petColor = RARITY_COLORS[petData.rarity] || '#fff';
            petData.passives.forEach(pp => {
                html += `<div class="passive-entry" style="--pc: ${petColor};"><div class="passive-header" style="color:${petColor};">[Pet: ${petData.icon} ${petData.name}] ${pp.name}</div><div class="passive-desc">${linkGlossaryTerms(pp.desc, selfTerms)}</div></div>`;
            });
        });
        /* Traits, a unit can carry several (double traits, or up to 4 on a fusion of two of them).
           A HYPER TRAIT also carries one extra passive, shown in the same entry as the trait, since
           the whole point is that it lives in the trait's slot rather than the unit's kit. */
        getTraitNames(unit.sourceUnit).forEach(tName => {
            const tData = TRAITS[tName];
            if (!tData) return;
            const label = tData.hyper ? '[Hyper Trait]' : '[Trait]';
            const color = tData.hyper ? '#f39c12' : (RARITY_COLORS[tData.rarity] || '#fff');
            html += `<div class="passive-entry" style="--pc: ${color};">
                <div class="passive-header"${tData.hyper ? ` style="color:${color};"` : ''}>${label} ${tName}</div>
                <div class="passive-desc">${linkGlossaryTerms(tData.desc, selfTerms)}</div>
                ${tData.passive ? `<div class="passive-desc" style="margin-top:6px; padding-top:6px; border-top:1px dashed rgba(255,255,255,0.15);">
                    <b style="color:${color};">${tData.passive.name}</b>, ${linkGlossaryTerms(tData.passive.desc, selfTerms)}
                </div>` : ''}
            </div>`;
        });

        // GIMMICKS, after Equipment/Pets/Traits, before the unit's own passives.
        // Covers both an Ascender's signature `gimmick` field and any TAG gimmick it carries.
        if (unit.db.gimmick) {
            const g = unit.db.gimmick;
            const gColor = g.color || (unit.db.gradient && unit.db.gradient[0]) || RARITY_COLORS.Ascender || '#ecf0f1';
            html += `<div class="passive-entry gimmick-entry" style="--pc: ${gColor};">
                <div class="passive-header" style="color:${gColor};">${g.icon || '✦'} [Gimmick] ${g.name}</div>
                <div class="passive-desc">${linkGlossaryTerms(g.desc, selfTerms)}</div>
            </div>`;
        }
        getUnitTags(unit).forEach(tag => {
            const tg = TAG_GIMMICKS[tag];
            if (!tg) return;
            html += `<div class="passive-entry gimmick-entry" style="--pc: ${tg.color};">
                <div class="passive-header" style="color:${tg.color};">${tg.icon} [Gimmick Tag] ${tag}</div>
                <div class="passive-desc">${linkGlossaryTerms(tg.desc, selfTerms)}</div>
            </div>`;
        });

        // A unit's own printed kit, then anything it has PICKED UP since the match started.
        const basePassives = unit.passives.filter(p => !p.obtained);
        const obtained = unit.passives.filter(p => p.obtained);
        // What this unit's attacks inflict on every hit, read from its own statuses list.
        if (typeof inflictedStatusesHTML === 'function') html += inflictedStatusesHTML(unit.db);
        if (basePassives.length > 0) {
            // Headed like the Obtained group below it, so the unit's own kit reads as its own section.
            html += `<div class="passive-section-head kit">📜 Passive${basePassives.length > 1 ? 's' : ''}</div>`;
            html += basePassives.map(p => `<div class="passive-entry" style="--pc: #f59e0b;"><div class="passive-header">${p.type}</div><div class="passive-desc">${linkGlossaryTerms(p.desc, selfTerms)}</div></div>`).join('');
        }
        if (obtained.length > 0) {
            html += `<div class="passive-section-head">✨ Obtained Passive${obtained.length > 1 ? 's' : ''}</div>`;
            html += obtained.map(p => `<div class="passive-entry passive-obtained" style="--pc: #2ecc71;">
                <div class="passive-header" style="color:#2ecc71;">${p.type}${p.obtainedFrom ? ` <span style="color:var(--text-muted); font-weight:normal; font-size:11px;">· via ${p.obtainedFrom}</span>` : ''}</div>
                <div class="passive-desc">${linkGlossaryTerms(p.desc, selfTerms)}</div>
            </div>`).join('');
        }

        modalBody.innerHTML = `<div style="max-height: 50vh; overflow-y: auto; text-align: left; display:flex; flex-direction:column; gap:10px; padding-right:10px;">${html || "<div style='color:#777; text-align:center;'>No Passives</div>"}</div>`;
        
        document.getElementById('modal-overlay').style.display = 'flex';
    }

}

/* ================= TRAP =================
   A stationary summon. It is dropped at a spot and stays there, never moving or following anything,
   and it never picks a target, which is why traps hit camouflaged enemies without any special case.

   Two kinds, chosen with `mode`:
     'hit'  (default) DMG TRAP,      fires once per enemy that walks in, consuming one `uses`.
     'tick' DMG/TICK TRAP,          covers an AOE Value and damages everything standing inside it
                                    every `tickInterval` seconds, for as long as `lifetime` lasts.
   Everything else (damage, colour, label, status) works the same for both. */
class Trap {
    constructor(x, y, opts = {}) {
        this.x = x; this.y = y;
        this.active = true;
        this.mode = opts.mode || 'hit';         // 'hit' = DMG Trap, 'tick' = DMG/Tick Trap, 'attached' = rides one enemy
        this.radius = opts.radius || 12;        // for a tick trap this is its AOE Value
        this.damage = opts.damage || 0;         // per catch ('hit') or per tick ('tick')
        this.owner = opts.owner || null;
        this.color = opts.color || '#111111';
        this.label = opts.label || '';
        this.status = opts.status || null;      // optional status applied on trigger
        this.uses = opts.uses || 1;             // 'hit' only: how many enemies it can catch
        this.lifetime = opts.lifetime || 0;     // 0 = never expires on its own
        // Brief arming window so a trap can't immediately hit the enemy that spawned it. Checked
        // with != null rather than ||, an explicit 0 means "live right now" (the Six Eyes orbs).
        this.armDelay = opts.armDelay != null ? opts.armDelay : 0.25;
        // --- tick mode ---
        this.tickInterval = opts.tickInterval != null ? opts.tickInterval : 1.0;
        this.tickTimer = 0;
        // A tick trap reads its damage live off the owner when given a function, so a trap that
        // deals "15% of this unit's current Damage" keeps up as the owner is buffed.
        this.damageFn = opts.damageFn || null;
        /* --- attached mode ---
           ATTACHED TRAP: stuck to one enemy and riding along with it. When its fuse runs out it
           goes off on whoever it is riding. If that enemy dies first the trap hops to the nearest
           one instead, so it always eventually goes off on something (unless hop is false). */
        this.onlyMoving = !!opts.onlyMoving;   // 'tick' only: standing still inside it is safe
        this.host = opts.host || null;
        this.fuse = opts.fuse != null ? opts.fuse : 2;
        this.hop = opts.hop !== false;
        this.blastRadius = opts.blastRadius || 0;   // 0 = the host alone
        this.icon = opts.icon || '';
    }

    // Nearest live enemy to this trap, for a re-attach after the host dies.
    nearestEnemy() {
        if (!gameEngine || !gameEngine.enemies) return null;
        let best = null, bestD = Infinity;
        gameEngine.enemies.forEach(e => {
            if (!e.active || e === this.host) return;
            const d = Math.hypot(e.x - this.x, e.y - this.y);
            if (d < bestD) { bestD = d; best = e; }
        });
        return best;
    }

    // Fuse ran out: damage the host (and anything caught in the blast).
    detonate() {
        this.active = false;
        if (!gameEngine) return;
        const dmg = this.currentDamage();
        const hit = this.blastRadius > 0
            ? gameEngine.enemies.filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= this.blastRadius)
            : (this.host && this.host.active ? [this.host] : []);
        hit.forEach(e => {
            if (dmg > 0) e.takeDamage(dmg, this.owner, { color: this.color });
            if (this.status) e.applyStatus({ ...this.status }, this.owner);
        });
        if (gameEngine.simulating) return;
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: this.blastRadius || this.radius + 10, color: this.color, duration: 0.3 }));
        if (this.label) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 20, this.label, this.color));
    }

    // Every enemy currently standing inside this trap.
    enemiesInside() {
        if (!gameEngine || !gameEngine.enemies) return [];
        return gameEngine.enemies.filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= this.radius + e.radius);
    }

    currentDamage() {
        if (this.damageFn) { try { return this.damageFn(this.owner) || 0; } catch (err) { return 0; } }
        return this.damage;
    }

    update(dt) {
        if (!this.active) return;

        if (this.mode === 'attached') {
            // Host gone: hop to the nearest enemy, or just fizzle out.
            if (!this.host || !this.host.active) {
                const next = this.hop ? this.nearestEnemy() : null;
                if (!next) { this.active = false; return; }
                this.host = next;
                if (!gameEngine.simulating) gameEngine.visualEffects.push(new DamageNumber(next.x, next.y - 24, this.icon || '💣', this.color));
            }
            this.x = this.host.x; this.y = this.host.y;
            this.fuse -= dt;
            if (this.fuse <= 0) this.detonate();
            return;
        }

        if (this.armDelay > 0) { this.armDelay -= dt; return; }
        if (this.lifetime > 0) { this.lifetime -= dt; if (this.lifetime <= 0) { this.active = false; return; } }
        if (!gameEngine || !gameEngine.enemies) return;

        if (this.mode === 'tick') {
            this.tickTimer -= dt;
            if (this.tickTimer > 0) return;
            this.tickTimer = this.tickInterval;
            const dmg = this.currentDamage();
            let caught = this.enemiesInside();
            /* "Blue means don't move." A zone that only hurts what is moving through it. Measured
               off distTraveled rather than x/y, so an enemy held in place by a Stun or a Freeze is
               genuinely safe inside it. */
            if (this.onlyMoving) {
                if (!this._lastDist) this._lastDist = new Map();
                caught = caught.filter(e => {
                    const prev = this._lastDist.get(e);
                    this._lastDist.set(e, e.distTraveled);
                    return prev != null && e.distTraveled !== prev;
                });
                for (const k of this._lastDist.keys()) if (!k.active) this._lastDist.delete(k);
            }
            caught.forEach(e => {
                if (dmg > 0) e.takeDamage(dmg, this.owner, { isDot: true, color: this.color });
                if (this.status) e.applyStatus({ ...this.status }, this.owner);
            });
            if (caught.length) {
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: this.radius, color: this.color, duration: 0.2 }));
            }
            return;
        }

        for (const e of this.enemiesInside()) {
            // Counts as a follow-up hit from the owner, so it feeds the match damage breakdown.
            const dmg = this.currentDamage();
            if (dmg > 0) e.takeDamage(dmg, this.owner, { color: this.color });
            if (this.status) e.applyStatus({ ...this.status }, this.owner);
            // Wonder of U's Solar Flare leaves two things behind rather than one.
            if (this.secondStatus) e.applyStatus({ ...this.secondStatus }, this.owner);
            /* ...and its Landmine leaves nothing behind at all: it sets off every damage-over-time
               already on whatever walked into it, for a share of what each one had left. */
            if (this.detonates && e.active) {
                const dots = (e.statuses || []).filter(x => ['bleed', 'hemorrhage', 'divine_bleed', 'poison', 'burn', 'black_flames', 'decay', 'infestation'].includes(x.type));
                if (dots.length) {
                    e.statuses = (e.statuses || []).filter(x => !dots.includes(x));
                    e.takeDamage(dmg * 0.5 * dots.length, this.owner, { color: '#2c3e50' });
                    gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 30, "DETONATED x" + dots.length, "#2c3e50"));
                }
            }
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: this.radius + 6, color: 'rgba(0,0,0,0.55)', duration: 0.25 }));
            if (this.label) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 18, this.label, this.color));
            if (this.label === 'BULLET HOLE' && typeof trackQuestProgress === 'function') trackQuestProgress('JOHNNY_BULLET_HOLE', {});
            if (this.uses !== Infinity) {
                this.uses--;
                if (this.uses <= 0) { this.active = false; return; }
            }
        }
    }

    draw(ctx) {
        if (!this.active) return;
        const arming = this.armDelay > 0;
        ctx.save();
        if (this.mode === 'attached') {
            // Rides its host: a marker above it that flashes faster as the fuse runs down.
            const t = Math.max(0, this.fuse);
            const blink = t < 0.6 ? (Math.floor(Date.now() / 90) % 2 === 0) : (Math.floor(Date.now() / 220) % 2 === 0);
            ctx.globalAlpha = blink ? 1 : 0.45;
            ctx.font = '15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.shadowBlur = 8; ctx.shadowColor = this.color;
            ctx.fillText(this.icon || '💣', this.x, this.y - (this.host ? this.host.radius : 10) - 14);
            ctx.restore();
            return;
        }
        if (this.mode === 'tick') {
            // A field, not a pinprick: a soft filled disc with a bright rim so its AOE reads clearly.
            const pulse = 0.5 + 0.5 * Math.sin((Date.now() % 1400) / 1400 * Math.PI * 2);
            ctx.globalAlpha = arming ? 0.15 : 0.20 + pulse * 0.10;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
            ctx.fillStyle = this.color;
            ctx.fill();
            ctx.globalAlpha = arming ? 0.35 : 0.75;
            ctx.strokeStyle = this.color;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
            return;
        }
        ctx.globalAlpha = arming ? 0.45 : 1;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
    }
}

/* Six Eyes' Red/Blue/Purple orbs ARE DMG/Tick Traps: they sit where they were made and damage
   whatever stands in them, once a second. Building them on Trap gets them the trap behaviour for
   free (including hitting camouflaged enemies), and they keep the one thing no other trap does,
   a red and a blue that touch merge into a purple. They live in gameEngine.traps like every other
   trap; the damage number stays live off the owner via `damageFn`, so buffing Gojo buffs his orbs. */
class SixEyesOrb extends Trap {
    constructor(x, y, type, owner) {
        super(x, y, {
            mode: 'tick',
            radius: 25,
            owner,
            lifetime: 10,
            tickInterval: 1.0,
            armDelay: 0,
            color: type === 'red' ? '#ff0000' : (type === 'blue' ? '#0000ff' : '#800080'),
            damageFn: (u) => (u ? u.getStats().dmg : 0) * (type === 'purple' ? 0.45 : 0.15)
        });
        this.setType(type);
    }

    // Keeps colour and damage in step with the orb's current type (they change on a merge).
    setType(type) {
        this.type = type;
        this.color = type === 'red' ? '#ff0000' : (type === 'blue' ? '#0000ff' : '#800080');
        this.damageFn = (u) => (u ? u.getStats().dmg : 0) * (type === 'purple' ? 0.45 : 0.15);
    }

    update(dt) {
        // A red and a blue that overlap collapse into a single, stronger, longer-lived purple.
        if (this.type !== 'purple' && gameEngine && gameEngine.traps) {
            for (const t of gameEngine.traps) {
                if (!(t instanceof SixEyesOrb) || t === this || !t.active) continue;
                if (t.type === 'purple' || t.type === this.type) continue;
                if (Math.hypot(t.x - this.x, t.y - this.y) >= this.radius * 2) continue;
                this.setType('purple');
                t.active = false;
                this.lifetime = 15;
                break;
            }
        }
        super.update(dt);
    }

    draw(ctx) {
        if (!this.active) return;
        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.shadowBlur = 15;
        ctx.fillStyle = this.color;
        ctx.shadowColor = ctx.fillStyle;
        ctx.beginPath(); ctx.arc(this.x, this.y, this.radius, 0, Math.PI*2); ctx.fill();
        ctx.restore();
    }
}

class Enemy {
    constructor(path, hp, speed, typeKey = 'Basic') {
        const typeData = ENEMY_TYPES[typeKey];
        this.type = typeKey;
        this.path = path;
        this.maxHp = hp * typeData.healthMultiplier;
        this.hp = this.maxHp;
        // Stalkers carry their own speed multiplier on top of the wave's base pace.
        this.baseSpeed = speed * (typeData.speedMultiplier || 1);
        this.pathIdx = 0; this.x = path[0].x; this.y = path[0].y;
        this.active = true;
        this.statuses = [];
        this.distTraveled = 0;

        // CAMOUFLAGE: hides this enemy from TARGETING only, never from damage it happens to be
        // standing in. See canUnitSee() / Unit.canSeeCamo() for the two halves of the rule.
        this.isCamo = !!typeData.isCamo;

        this.shieldHits = typeData.shieldHits;
        this.maxShieldHits = typeData.shieldHits;
        this.isResistant = typeData.isResistant;
        this.radius = typeData.radius;
        this.color = typeData.color;
        
        this.doomTimer = 0; 
        this.isDoomed = false;

        this.immunities = { freeze: 0, stun: 0, confused: 0, bubbled: 0, framed: 0, grabbed: 0, blinded: 0, antiheal: 0, revealed: 0 };
        this.particles = [];
        this.particleTimer = 0;
        this.hitBy = new Set();
    }

    /* Every way an enemy regains health should come through here, so Anti-Healing can stop it.
       Returns how much was actually healed. */
    heal(amount) {
        if (!this.active || !(amount > 0)) return 0;
        if (this.statuses.some(s => s.type === 'antiheal')) return 0;
        const before = this.hp;
        this.hp = Math.min(this.maxHp, this.hp + amount);
        return this.hp - before;
    }

    /* ================= WANDERING BOSS =================
       `bossHp` is what a normal Boss would have at this wave. Phase 1 gets phaseMult × that, and
       every phase after is one multiplier lower (10x, 9x ... 1x), so the whole fight is a staircase
       down. Each time a bar empties the boss stops for a second, heals to the next bar and carries on. */
    initWandering(def, bossHp) {
        this.wanderDef = def;
        this.wanderBossHp = bossHp;
        this.wanderPhases = def.phases || 10;
        this.wanderPhase = 1;
        this.color = def.color || this.color;
        this.maxHp = this.wanderPhaseHp(1);
        this.hp = this.maxHp;
    }
    wanderPhaseHp(phase) {
        const mult = Math.max(1, (this.wanderDef.phaseMult || this.wanderPhases) - (phase - 1));
        return this.wanderBossHp * mult;
    }
    // Returns true if the boss survived into another phase (so the caller must not treat it as a kill).
    wanderNextPhase() {
        if (!this.wanderDef || this.wanderPhase >= this.wanderPhases) return false;
        this.wanderPhase++;
        this.maxHp = this.wanderPhaseHp(this.wanderPhase);
        this.hp = this.maxHp;
        this.shieldHits = 0;
        // Stunned for 1s between phases. Pushed straight in: immunities and Resistant don't apply.
        this.statuses = this.statuses.filter(s => s.type !== 'stun');
        this.statuses.push({ type: 'stun', duration: 1, originalDuration: 1 });
        if (gameEngine) {
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 120, color: this.color, duration: 0.7 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - this.radius - 30, `PHASE ${this.wanderPhase}`, this.wanderDef.color || '#fff'));
        }
        return true;
    }

    update(dt) {
        if (this.isDoomed) {
            this.doomTimer -= dt;
            if (this.doomTimer <= 0) { this.takeDamage(this.hp + 999999, null); return; }
        }

        for (let key in this.immunities) { if (this.immunities[key] > 0) this.immunities[key] -= dt; }
        this.tickTalismans(dt);

        let currentSpeed = this.baseSpeed;
        let isStunned = false, isFrozen = false, isConfused = false, isGrabbed = false, isFramed = false;
        let isAsleep = false;
        let dotDamage = 0;
        let pierceDot = 0;   // damage-over-time that ignores shields (Infinite Spin)

        if (gameEngine && gameEngine.units) {
            const subZeroUnit = gameEngine.units.find(u => u.passives.some(p => p.type === 'Sub-Zero') && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng);
            if (subZeroUnit) currentSpeed *= 0.5;

            // Pile of Fluff, Useless Pile: a 20% slow inside a quarter of its range.
            const fluff = gameEngine.units.find(u => u.active && u.passives.some(p => p.type === 'Useless Pile') &&
                Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng * 0.25);
            if (fluff) currentSpeed *= 0.80;

            // Gojo (Sealed) Slow Logic
            const gojoSealed = gameEngine.units.find(u => u.passives.some(p => p.type === "‘My eyes say you’re Geto…’") && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng);
            if (gojoSealed) currentSpeed *= 0.75; // Slowed by 25%

            // NEW: Mori Climbing Gear logic
            gameEngine.units.forEach(u => {
                if (u.equipmentId === 119) { // Climbing Gear ID
                    const stats = u.getStats();
                    const isInRange = Math.hypot(u.x - this.x, u.y - this.y) <= stats.rng;
                    
                    let slowData = this.statuses.find(s => s.type === 'slow' && s.sourceId === u.id);

                    if (isInRange) {
                        if (!slowData) {
                            this.statuses.push({ type: 'slow', value: 0.25, duration: 999, originalDuration: 999, sourceId: u.id });
                        }
                    } else {
                        if (slowData && slowData.duration > 5) {
                            slowData.duration = 5; // Start 5s decay timer
                        }
                    }
                }
            });

            // NEW: Gojo Infinity Aura
            const gojoInfinity = gameEngine.units.find(u => u.passives.some(p => p.type === 'Infinity') && Math.hypot(u.x - this.x, u.y - this.y) <= (u.getStats(true).rng * 0.25));
            if (gojoInfinity) {
                let slowData = this.statuses.find(s => s.type === 'slow' && s.sourceId === gojoInfinity.id);
                if (!slowData) {
                    this.statuses.push({ type: 'slow', value: 0.5, duration: 0.5, originalDuration: 0.5, sourceId: gojoInfinity.id });
                } else {
                    slowData.duration = 0.5; // Constantly refresh
                }
            }

            const sourNoteUnit = gameEngine.units.find(u => u.passives.some(p => p.type === "The Worst Clarinet Player of Today") && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng);
            if (sourNoteUnit && this.statuses.some(s => s.type === 'bleed')) {
                currentSpeed *= 0.75;
            }
        }

        // Divine Bleed amplifies Bleed & Hemorrhage damage by 20% while present
        const hasDivineBleed = this.statuses.some(s => s.type === 'divine_bleed');
        const divineAmp = hasDivineBleed ? 1.2 : 1.0;

        for (let i = this.statuses.length - 1; i >= 0; i--) {
            let s = this.statuses[i];

            let isAffectedBySukuna = false;
            if (gameEngine && (s.type === 'bleed' || s.type === 'hemorrhage' || s.type === 'divine_bleed')) {
                isAffectedBySukuna = gameEngine.units.some(u =>
                    u.db.name === "Sukuna (Heian)" &&
                    Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng
                );
            }

            // Rukia "Icy" / "Pure Ice": frozen enemies stay frozen while a Rukia holds them in range.
            let heldFrozen = false;
            if (gameEngine && s.type === 'freeze') {
                heldFrozen = gameEngine.units.some(u =>
                    u.active && u.passives.some(p => p.type === 'Icy' || p.type === 'Pure Ice') &&
                    Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng
                );
            }

            if (!isAffectedBySukuna && !heldFrozen) {
                s.duration -= dt;
            }

            if (s.type === 'hemorrhage') {
                s.tickTimer -= dt;
                if (s.tickTimer <= 0) {
                    s.powerMult *= 1.01;
                    s.tickTimer = 1.0;
                }
                dotDamage += (s.dps * s.powerMult) * dt * divineAmp;
            }

            switch(s.type) {
                case 'slow': currentSpeed *= (1 - s.value); break;
                case 'stun': isStunned = true; break;
                case 'freeze': isFrozen = true; break;
                case 'confused': isConfused = true; currentSpeed *= 0.5; break;
                case 'grabbed': isGrabbed = true; break;
                case 'framed': isFramed = true; break;
                // Sleeping holds the enemy still, but is its own thing: nothing that reads Stun sees it.
                case 'sleeping': isAsleep = true; break;
                // Infestation: a weaker Poison, 1% of MAX health per stack per second.
                case 'infestation': dotDamage += (this.maxHp * INFESTATION.pctMaxHpPerStack * (s.stacks || 1)) * dt; break;
                case 'burn': dotDamage += s.dps * dt; break;
                case 'black_flames': dotDamage += s.dps * dt; break;
                // "Golden Rectangle Nails", Johnny's bleed burns through at double rate.
                case 'bleed': {
                    const nails = s.appliedBy && s.appliedBy.passives
                        && s.appliedBy.passives.some(p => p.type === "Golden Rectangle Nails") ? 2 : 1;
                    dotDamage += s.dps * dt * divineAmp * nails;
                    if (nails === 2) s.duration -= dt;   // burns out in half the time, too
                    break;
                }
                case 'divine_bleed': dotDamage += s.dps * dt; break;
                // Capped at POISON_MAX_STACKS and halved on Bosses (balance pass, Dec 10).
                case 'poison': dotDamage += (this.maxHp * Math.min(s.stackDmg, 0.05 * POISON_MAX_STACKS) * (/Boss/.test(this.type || '') ? 0.5 : 1)) * dt; break;
                case 'seared': dotDamage += (s.appliedBy.getStats().dmg * 0.5 / 8) * dt; break;
                // Spin drains a flat % of MAX health per second, so it scales against bosses.
                case 'spin': dotDamage += (this.maxHp * 0.01) * dt; break;
                // Infinite Spin drains identically but is tracked apart so it can pierce shields.
                case 'infinite_spin': pierceDot += (this.maxHp * 0.01) * dt; break;
                // Blinded, stumbling forward at 60% pace (the damage half lives in takeDamage).
                case 'blinded': currentSpeed *= 0.60; break;
                // Deadeye never expires, it just counts down the marking unit's grace window.
                case 'deadeye':
                    if (s.graceTimer > 0) {
                        s.graceTimer -= dt;
                        if (s.graceTimer <= 0 && gameEngine) {
                            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 34, "DRAW!", "#c0392b"));
                        }
                    }
                    s.duration = 999999;   // hold it open, this one is settled by a kill, not a timer
                    break;
            }

            if (s.duration <= 0) {
                if (s.type === 'freeze') {
                    // Time resumes: everything banked during the stop lands at once.
                    if (this.timeStopped) {
                        this.timeStopped = false;
                        const banked = this.storedDamage || 0;
                        this.storedDamage = 0;
                        if (banked > 0) {
                            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, `${formatNum(Math.floor(banked))}!`, "#ffffff"));
                            this.takeDamage(banked, s.appliedBy || null, { color: '#ffffff' });
                        }
                    }
                    this.immunities.freeze = s.originalDuration * 0.50;
                    // Icefall Logic
                    if (gameEngine) {
                        gameEngine.units.forEach(u => {
                            if(u.passives.some(p => p.type === 'Icefall') && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng) {
                                this.takeDamage(u.getStats().dmg * 0.30, u, { color: '#3498db' });
                            }
                        });
                    }
                }
                if (s.type === 'stun') this.immunities.stun = s.originalDuration * 0.50;
                if (s.type === 'bubbled') this.immunities.bubbled = 1;   // 1s cooldown
                if (s.type === 'framed') this.immunities.framed = 5;     // 5s cooldown (also set on consume)
                if (s.type === 'grabbed') this.immunities.grabbed = 3;   // 3s cooldown
                if (s.type === 'blinded') this.immunities.blinded = 1.5; // 1.5s cooldown
                if (s.type === 'antiheal') this.immunities.antiheal = s.originalDuration * ANTIHEAL_IMMUNITY_MULT;
                // Revealed buys the enemy the same stretch of immunity it just spent exposed.
                if (s.type === 'revealed') this.immunities.revealed = s.originalDuration;
                if (s.type === 'confused') {
                    this.immunities.confused = s.originalDuration * 0.65;
                    
                    if (gameEngine && gameEngine.units) {
                        gameEngine.units.forEach(u => {
                            if (u.passives.some(p => p.type === "Smartest Man Alive") && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng) {
                                if (Math.random() < 0.1) {
                                    const stats = u.getStats();
                                    const dmg = stats.dmg * 0.5;
                                    gameEngine.enemies.forEach(e => {
                                        if (Math.hypot(e.x - u.x, e.y - u.y) <= stats.rng) {
                                            e.takeDamage(dmg, u, { color: '#f1c40f' });
                                        }
                                    });
                                    gameEngine.visualEffects.push(new VisualEffect('circle', { x: u.x, y: u.y, size: stats.rng, color: "#f1c40f", duration: 0.5 }));
                                    gameEngine.visualEffects.push(new DamageNumber(u.x, u.y - 40, "SMART!", "#f1c40f"));
                                }
                            }
                        });
                    }
                }
                this.statuses.splice(i, 1);
            }
        }

        // Decay amplifies every status effect's damage (never raw attacks).
        if (this.statuses.some(s => s.type === 'decay')) { dotDamage *= 1.2; pierceDot *= 1.2; }
        if (dotDamage > 0) this.takeDamage(dotDamage, null, { isDot: true });
        // Infinite Spin bites through shields.
        if (pierceDot > 0) this.takeDamage(pierceDot, null, { isDot: true, ignoreShield: true });

        // Portal: Regenerating, recover 2% max HP per second
        if (gameEngine && gameEngine.hasModifier('regenerating')) {
            this.heal(this.maxHp * 0.02 * dt);
        }

        this.particleTimer -= dt;
        if (this.particleTimer <= 0) {
            this.particleTimer = 0.1;
            if (this.statuses.some(s => s.type === 'poison')) this.particles.push({ x: this.x + (Math.random() * 20 - 10), y: this.y + (Math.random() * 20 - 10), vx: 0, vy: -10, life: 0.5, maxLife: 0.5, type: 'bubble', color: '#8e44ad' });
            if (this.statuses.some(s => s.type === 'burn')) this.particles.push({ x: this.x + (Math.random() * 20 - 10), y: this.y + (Math.random() * 20 - 10), vx: 0, vy: -20, life: 0.5, maxLife: 0.5, type: 'flame', color: '#e67e22' });
            if (this.statuses.some(s => s.type === 'black_flames')) this.particles.push({ x: this.x + (Math.random() * 20 - 10), y: this.y + (Math.random() * 20 - 10), vx: 0, vy: -22, life: 0.5, maxLife: 0.5, type: 'flame', color: '#9b59b6' });
            if (this.statuses.some(s => s.type === 'seared')) this.particles.push({ x: this.x + (Math.random() * 20 - 10), y: this.y + (Math.random() * 20 - 10), vx: 0, vy: -15, life: 0.5, maxLife: 0.5, type: 'smoke', color: '#d35400' });
        }

        this.particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
        this.particles = this.particles.filter(p => p.life > 0);

        if (isStunned || isFrozen || isGrabbed || isFramed || isAsleep) return;
        const moveDir = isConfused ? -1 : 1;
        this.distTraveled += currentSpeed * dt * moveDir;
        /* distTraveled is TOTAL progress, and keeps counting through portals so "first"/"last"
           targeting still ranks enemies correctly. pathStart is where the current path began. */
        const pathStart = this.pathStart || 0;
        if (pathStart > 0 && this.distTraveled < pathStart) this.distTraveled = pathStart;   // no backing out through a portal

        let cumulativeDist = 0;
        let totalPathDist = 0;
        for (let i = 0; i < this.path.length - 1; i++) {
            const p1 = this.path[i]; const p2 = this.path[i+1];
            totalPathDist += Math.hypot(p2.x - p1.x, p2.y - p1.y);
        }

        // This path ends in a portal: step through and carry on from the linked path's start.
        if (this.distTraveled - pathStart >= totalPathDist && this.tryPortalHop(totalPathDist)) return;

        if (this.distTraveled - pathStart >= totalPathDist) {
            this.active = false;

            // Yhwach (A)/(Soul King), The Almighty: block this life loss entirely and confuse every
            // enemy instead, on an internal cooldown. If it's unavailable, the life is lost normally
            // and Yhwach (Soul King)'s "900 Years" fires as a consolation nuke.
            const almighty = gameEngine.units.find(u => u.active && u.passives.some(p => p.type === "The Almighty" || p.type === "The Almighty One") && (u.yhwachAlmightyCooldown || 0) <= 0);
            if (almighty) {
                const isSoulKing = almighty.passives.some(p => p.type === "The Almighty One");
                almighty.yhwachAlmightyCooldown = isSoulKing ? 60 : 120;
                gameEngine.enemies.forEach(e => { if (e.active) e.applyStatus({ type: 'confused', duration: isSoulKing ? 20 : 10 }, almighty); });
                gameEngine.visualEffects.push(new DamageNumber(almighty.x, almighty.y - 50, "THE ALMIGHTY!", "#f1c40f"));
            } else {
                if (!gameEngine.devGodMode) gameEngine.lives--;   // dev menu god mode
                gameEngine.lifeLost = true;
                // Binding Vow "Frailty", a single leak shatters the unit that swore it.
                gameEngine.units.filter(u => u.active && u.hasVowFlag && u.hasVowFlag('shatterOnLeak')).forEach(u => {
                    gameEngine.visualEffects.push(new DamageNumber(u.x, u.y - 50, "FRAILTY, VOW BROKEN", "#e74c3c"));
                    showNotification(`${sName(u.db)}'s Vow of Frailty claims them!`, 'error');
                    u.sell(true);
                });
                const soulKing900 = gameEngine.units.find(u => u.active && u.passives.some(p => p.type === "900 Years"));
                if (soulKing900) {
                    const sk900Stats = soulKing900.getStats();
                    gameEngine.enemies.forEach(e => {
                        if (e.active && Math.hypot(e.x - soulKing900.x, e.y - soulKing900.y) <= sk900Stats.rng) e.takeDamage(sk900Stats.dmg * 5.0, soulKing900, { color: '#f1c40f' });
                    });
                    gameEngine.visualEffects.push(new DamageNumber(soulKing900.x, soulKing900.y - 50, "900 YEARS!", "#f1c40f"));
                }
            }

            // --- 'Nah, I'd Win' Passive ---
            const gojoNah = gameEngine.units.find(u => u.active && u.db.name === "Gojo (Strongest)");
            if (gojoNah) {
                const gojoStats = gojoNah.getStats();
                gameEngine.enemies.forEach(e => {
                    e.takeDamage(gojoStats.dmg, gojoNah, { color: '#8e44ad' });
                });
                gojoNah.triggerGojoTaunt();
            }
            // -----------------------------

            gameEngine.updateHUD();
            return;
        }

        const local = this.distTraveled - (this.pathStart || 0);   // how far along THIS path
        for (let i = 0; i < this.path.length - 1; i++) {
            const p1 = this.path[i]; const p2 = this.path[i+1];
            const segmentDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            if (cumulativeDist + segmentDist >= local) {
                this.pathIdx = i;
                const distIntoSegment = local - cumulativeDist;
                const ratio = distIntoSegment / segmentDist;
                this.x = p1.x + (p2.x - p1.x) * ratio;
                this.y = p1.y + (p2.y - p1.y) * ratio;
                return;
            }
            cumulativeDist += segmentDist;
        }
    }

    /* TALISMANS (Ascended Shadow, Unrivaled Bomber): they pile up on an enemy and the whole
       stack detonates together 3s after the first one landed. */
    tickTalismans(dt) {
        if (!this.talismanTimer || this.talismanTimer <= 0) return;
        this.talismanTimer -= dt;
        if (this.talismanTimer > 0) return;
        const stacks = this.talismans || 0;
        const dmg = (this.talismanDmg || 0) * 2.0 * stacks;
        this.talismans = 0; this.talismanTimer = 0;
        if (dmg > 0) this.takeDamage(dmg, this.talismanOwner || null, { color: '#9b59b6' });
        if (gameEngine && !gameEngine.simulating) {
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 26, color: 'rgba(155,89,182,0.6)', duration: 0.3 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 26, `TALISMAN x${stacks}`, '#9b59b6'));
        }
        this.talismanOwner = null;
    }

    /* PORTAL PATHS: an enemy reaching the end of a path that ends in a portal comes out at the START
       of the linked path, keeping whatever extra distance it covered this frame. Returns false if
       this path has no portal (so the enemy leaks as normal). */
    tryPortalHop(totalPathDist) {
        if (!gameEngine || !gameEngine.portalMap || !gameEngine.paths) return false;
        const from = gameEngine.paths.indexOf(this.path);
        const to = from >= 0 ? gameEngine.portalMap[from] : undefined;
        const next = to != null ? gameEngine.paths[to] : null;
        if (!next || !next.length) return false;
        // A portal loop can't hold an enemy forever: after 20 hops it leaks like any other.
        this.portalHops = (this.portalHops || 0) + 1;
        if (this.portalHops > 20) return false;
        const exitFrom = this.path[this.path.length - 1];
        const overflow = this.distTraveled - (this.pathStart || 0) - totalPathDist;
        this.path = next;
        this.pathStart = this.distTraveled - overflow;
        this.pathIdx = 0;
        this.x = next[0].x; this.y = next[0].y;
        if (!gameEngine.simulating) {
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: exitFrom.x, y: exitFrom.y, size: 24, color: 'rgba(155,89,182,0.6)', duration: 0.3 }));
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 24, color: 'rgba(155,89,182,0.6)', duration: 0.3 }));
        }
        return true;
    }

    takeDamage(amount, attacker, options = {}) {
        if (!this.active) return;
        /* Below, `hp -= amount`, so a negative amount would HEAL this enemy. Stats are floored in
           Unit._computeStats() so an attack can't arrive negative, but this is the last line of
           defence for anything that computes its own damage figure. */
        if (!(amount >= 0)) return;   // 0 still lands (it strips shields); negative and NaN never do

        if (attacker && attacker.sourceUnit) {
            this.hitBy.add(attacker.sourceUnit.uid);
        }
        
        const { isDot = false, color: damageColor = '#ffffff', shieldPierce = 0, ignoreShield = false } = options;

        if (this.shieldHits > 0 && !ignoreShield) {
            const hitsToRemove = 1 + shieldPierce;
            this.shieldHits = Math.max(0, this.shieldHits - hitsToRemove);
            
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: this.radius + 10, color: "rgba(52, 152, 219, 0.8)", duration: 0.2 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 15, hitsToRemove > 1 ? `-${hitsToRemove}` : '1', '#7fd3ff', 'shield'));
            return;
        }
        
        /* DEADEYE: only the unit that marked this enemy is affected. Inside the grace window its
           damage is nullified outright; once the window closes the same unit hits for 3x. Every
           other unit on the field is completely unaffected either way. */
        const deadeye = this.statuses.find(s => s.type === 'deadeye');
        if (deadeye && attacker && deadeye.ownerId != null && attacker.id === deadeye.ownerId) {
            if ((deadeye.graceTimer || 0) > 0) {
                if (!isDot && gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 20, "MISS", "#7f8c8d"));
                return;
            }
            amount *= 3;
            if (!isDot && gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 34, "DEADEYE! 3x", "#c0392b"));
        }
        // Blinded, +25% damage taken from every source while it lasts.
        if (this.statuses.some(s => s.type === 'blinded')) amount *= 1.25;

        const sun = this.statuses.find(s => s.type === 'sun');
        if (sun) amount *= 1.3;
        const moon = this.statuses.find(s => s.type === 'moon');
        if (moon) amount *= 1.15;
        // Vulnerable, enemy takes increased damage from ALL sources by the status's %.
        const vuln = this.statuses.find(s => s.type === 'vulnerable');
        if (vuln) amount *= (1 + (vuln.value || 0.20));
        // Bubbled, +35% damage taken from all sources while active (stacks with Vulnerable).
        const bubbled = this.statuses.find(s => s.type === 'bubbled');
        if (bubbled) amount *= 1.35;
        // Scanned, +20% from ATTACKS only, so status damage is deliberately left alone.
        if (!isDot && this.statuses.some(s => s.type === 'scanned')) amount *= 1.20;
        // Framed, the next real hit lands for 3x, then the frame is consumed (5s cooldown).
        // DoT ticks don't consume it, so the payoff always lands on an actual attack.
        if (!isDot) {
            const framedIdx = this.statuses.findIndex(s => s.type === 'framed');
            if (framedIdx !== -1) {
                amount *= 3;
                this.statuses.splice(framedIdx, 1);
                this.immunities.framed = 5;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "FRAMED! 3x", "#ff9ff3"));
            }
        }

        // Megumi, Rabbit Escape: Slowed enemies take +20% damage from all sources
        if (this.statuses.some(s => s.type === 'slow') && gameEngine && gameEngine.units.some(u => u.active && u.passives && u.passives.some(p => p.type === 'Rabbit Escape'))) {
            amount *= 1.2;
        }

        // Portal: Empowered, stacking damage resistance per wave
        if (gameEngine && gameEngine.portalEmpoweredStack > 0) {
            amount *= Math.max(0, 1 - gameEngine.portalEmpoweredStack * 0.05);
        }

        // THE WORLD!, while time is stopped this enemy takes nothing. Every hit and DoT tick is
        // banked instead and detonates the instant time resumes.
        if (this.timeStopped) {
            this.storedDamage = (this.storedDamage || 0) + amount;
            if (!isDot) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 15, "STORED", "#ffffff"));
            return;
        }

        /* NON-FATAL. Some attacks are not meant to kill: Ralsei's [PACIFY] puts an enemy to
           sleep rather than ending it. The hit lands in full everywhere else, it simply cannot take
           the last point of health. Reading the flag off the attacker as well as the options means
           every call site in the game honours it without each one having to pass it along. */
        if ((options.nonFatal || (attacker && attacker.nonFatalAttacks)) && amount >= this.hp && this.hp > 0) {
            if (this.hp > 1 && gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 30, "SPARED", "#74b9ff"));
            amount = Math.max(0, this.hp - 1);
        }

        // --- MATCH STATS: real damage dealt, credited to the attacking unit ---
        if (gameEngine && attacker && attacker.db && amount > 0) {
            if (!gameEngine.matchDamage) gameEngine.matchDamage = {};
            const key = attacker.db.id;
            const rec = gameEngine.matchDamage[key] || (gameEngine.matchDamage[key] = { name: attacker.db.name, dbId: key, dmg: 0, kills: 0 });
            rec.dmg += Math.min(amount, Math.max(0, this.hp)); // don't credit overkill
        }

        this.hp -= amount;

        // Dabura VS Mahoraga (Clash), Domain Expansion: while open, overkill damage on an enemy in
        // range trickles to the nearest OTHER enemy also in range. Any unit's attack can trigger this,
        // not just Dabura VS Mahoraga's own, and it recursively cascades if that hit also overkills.
        const dom = gameEngine && gameEngine.daburaMahoragaDomain;
        if (dom && dom.timer > 0 && this.hp < 0 && Math.hypot(this.x - dom.x, this.y - dom.y) <= dom.rng) {
            const overkill = -this.hp;
            let nearest = null, nearestDist = Infinity;
            // hp > 0 (not just active), an enemy already brought below 0 earlier in this same cascade
            // must not be picked again, or two enemies can ping-pong the trickle back and forth forever.
            gameEngine.enemies.forEach(e => {
                if (e !== this && e.active && e.hp > 0 && Math.hypot(e.x - dom.x, e.y - dom.y) <= dom.rng) {
                    const d = Math.hypot(e.x - this.x, e.y - this.y);
                    if (d < nearestDist) { nearestDist = d; nearest = e; }
                }
            });
            if (nearest) nearest.takeDamage(overkill, attacker, { color: '#4b0082' });
        }

        const finalColor = isDot ? '#ff8c00' : damageColor;
        /* Once the screen is already full of numbers, stop making more. The damage still lands,
           it just isn't labelled; without this a piercing volley into a crowd makes one per enemy
           per shot and the frame time collapses. */
        if (amount >= 1 && (gameEngine.dmgNumberCount || 0) < MAX_DAMAGE_NUMBERS) {
            gameEngine.dmgNumberCount = (gameEngine.dmgNumberCount || 0) + 1;
            // A hit from a unit whose most recent attack rolled a crit is drawn as a crit.
            const numKind = isDot ? 'dot' : (attacker && attacker.lastAttackCrit ? 'crit' : 'hit');
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 15, Math.floor(amount), finalColor, numKind));
        }
        if (this.hp <= 0) {
            // Wandering Boss: an empty bar is a phase change, not a death, until the last one.
            if (this.wanderDef && this.wanderNextPhase()) return;
            if (this.wanderDef && gameEngine && gameEngine.wanderingBoss) gameEngine.wanderingBoss.defeated = true;

            // Portal: Unkillable, 5% chance to survive at 1 HP
            if (!this.isSplit && gameEngine && gameEngine.hasModifier('unkillable') && Math.random() < 0.05) {
                this.hp = 1;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 30, "UNKILLABLE!", "#e74c3c"));
                return;
            }

            this.active = false;

            // ATOMIZED: the enemy breaks down into a DMG/Tick Trap worth 10% of its MAX health per tick.
            const atomized = this.statuses.find(s => s.type === 'atomized');
            if (atomized && gameEngine && gameEngine.traps) {
                gameEngine.traps.push(new Trap(this.x, this.y, {
                    mode: 'tick', radius: ATOMIZED_TRAP.radius, damage: this.maxHp * ATOMIZED_TRAP.pctMaxHp,
                    tickInterval: ATOMIZED_TRAP.tickInterval, lifetime: ATOMIZED_TRAP.lifetime,
                    owner: atomized.appliedBy || null, color: '#7bed9f', label: 'ATOMIZED'
                }));
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: ATOMIZED_TRAP.radius, color: 'rgba(123,237,159,0.55)', duration: 0.5 }));
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 24, "☢️ ATOMIZED", "#7bed9f"));
            }
            /* BETRAYAL: the enemy turns on its own side. The summon starts at the nearest point of
               the path to where it fell (then snapped to the exact spot) and walks back up the track
               the way Track Summons do, so it meets whatever was following it. */
            const betrayal = this.statuses.find(s => s.type === 'betrayal');
            if (betrayal && gameEngine && gameEngine.pathSummons && this.path && this.path.length > 1) {
                let idx = 0, best = Infinity;
                this.path.forEach((p, i) => {
                    const d = Math.hypot(p.x - this.x, p.y - this.y);
                    if (d < best) { best = d; idx = i; }
                });
                const ps = new PathSummon(this.path, Math.max(1, idx), this.maxHp, this.maxHp, '#b33771', null, Math.max(10, this.radius));
                ps.x = this.x; ps.y = this.y;
                gameEngine.pathSummons.push(ps);
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: this.radius + 16, color: 'rgba(179,55,113,0.6)', duration: 0.45 }));
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 30, "🔪 BETRAYAL", "#b33771"));
            }
            // Credit the kill to whoever landed the finishing blow.
            if (gameEngine && attacker && attacker.db) {
                if (!gameEngine.matchDamage) gameEngine.matchDamage = {};
                const kRec = gameEngine.matchDamage[attacker.db.id] || (gameEngine.matchDamage[attacker.db.id] = { name: attacker.db.name, dbId: attacker.db.id, dmg: 0, kills: 0 });
                kRec.kills++;
            }
            player.stats.totalEnemiesDefeated = (player.stats.totalEnemiesDefeated || 0) + 1;
            const killMoney = gameEngine.hasModifier('bankrupt') ? 7 : 15;
            gameEngine.money += killMoney;
            if (attacker && typeof attacker.onKill === 'function') attacker.onKill(this);
            // In-match levelling: a kill is worth 1 EXP to the unit that landed it.
            if (attacker && typeof attacker.gainUnitExp === 'function' && (attacker.db.expBar || attacker.hasExpBar)) {
                attacker.gainUnitExp(/Boss/i.test(this.type || '') ? 5 : 1);
            }

            /* AINZ (OVERLORD), Arcane Growth. Anything that rots to death near him makes the bar
               deeper, permanently. */
            if (gameEngine && gameEngine.units && (this.statuses || []).some(s => s.type === 'decay')) {
                gameEngine.units.forEach(a => {
                    if (!a.active || !a.db.manaBar) return;
                    if (Math.hypot(a.x - this.x, a.y - this.y) > a.getStats(true).rng) return;
                    a.manaCap = a.manaMax() + AINZ.arcaneGrowth;
                });
            }

            /* CID, the other half of that passive: anything dying in his Range that he did not
               kill himself is still worth something. */
            if (gameEngine && gameEngine.units) {
                gameEngine.units.forEach(c => {
                    if (!c.active || !c.db.atomizedBar || c === attacker) return;
                    if (Math.hypot(c.x - this.x, c.y - this.y) > c.getStats(true).rng) return;
                    c.atomized = Math.min(CID.atomizedMax, (c.atomized || 0) + CID.onNearbyDeath);
                });
            }

            /* JUNPEI, Jellyfish Tendrils. Anything that dies Poisoned or Decaying in his Range is
               another tendril, whoever actually killed it. */
            if (gameEngine && gameEngine.units && this.statuses &&
                this.statuses.some(s => s.type === 'poison' || s.type === 'decay')) {
                gameEngine.units.forEach(j => {
                    if (!j.active || !j.passives.some(p => p.type === 'Jellyfish Tendrils')) return;
                    if (Math.hypot(j.x - this.x, j.y - this.y) > j.getStats(true).rng) return;
                    j.bonusMultiHit = (j.bonusMultiHit || 0) + 1;
                    gameEngine.visualEffects.push(new DamageNumber(j.x, j.y - 46, "🪼 +1 HIT", "#1abc9c"));
                });
            }

            // Yhwach (Soul King), "9 Years": any enemy dying in range grants +3% Range for 5s (stacking),
            // regardless of who landed the kill.
            if (gameEngine && gameEngine.units) {
                gameEngine.units.forEach(u => {
                    if (u.active && u.passives.some(p => p.type === '9 Years') && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng) {
                        u.nineYearsStacks = (u.nineYearsStacks || 0) + 1;
                        u.nineYearsTimer = 5;
                    }
                });
            }
            
            const xpAmount = EXP_REWARDS[this.type] || 1;
            this.hitBy.forEach(uid => {
                const unit = player.inventory.find(u => u.uid === uid);
                if (unit) {
                    addUnitExp(unit, xpAmount);
                }
            });

            // Portal: Splitting / Triplets, spawn smaller copies on death (splits don't re-split)
            if (!this.isSplit && gameEngine && (gameEngine.hasModifier('splitting') || gameEngine.hasModifier('triplets'))) {
                const splitCount = (gameEngine.hasModifier('splitting') ? 2 : 1) * (gameEngine.hasModifier('triplets') ? 3 : 1);
                const splitHp = this.maxHp * 0.35;
                const splitSpeed = this.baseSpeed * 1.15;
                for (let i = 0; i < splitCount; i++) {
                    const clone = new Enemy(this.path, splitHp, splitSpeed, 'Basic');
                    clone.distTraveled = this.distTraveled;
                    clone.pathStart = this.pathStart || 0;
                    clone.isSplit = true;
                    gameEngine.enemies.push(clone);
                }
            }

            // Portal: Relentless, track this enemy for end-of-wave respawn
            if (!this.isSplit && gameEngine && gameEngine.hasModifier('relentless') && !this.hasRespawned) {
                gameEngine.portalRelentlessPool.push({ path: this.path, hp: this.maxHp * 0.5, speed: this.baseSpeed, type: this.type, dist: this.distTraveled, pathStart: this.pathStart || 0 });
            }
        }
    }

    applyStatus(status, attacker) {
        // THE WORLD! ignores resistance and every immunity, stopped time is not a status check.
        if (this.isResistant && !status.bypassImmunity) return;

        // Kashimo Cursed Energy Nature bypasses Stun Immunity
        let bypassStunImmunity = false;
        if (attacker && attacker.passives && attacker.passives.some(p => p.type === "True Shikai")) { // Ichigo (Dual Blade)
            bypassStunImmunity = true;
        }
        if (attacker && attacker.db.name.includes("Kashimo") && attacker.passives.some(p => p.type === "Cursed Energy Nature")) {
            bypassStunImmunity = true;
        }

        if (status.type === 'freeze' && this.immunities.freeze > 0 && !status.bypassImmunity) return;
        if (status.type === 'stun' && this.immunities.stun > 0 && !bypassStunImmunity) return;
        if (status.type === 'confused' && this.immunities.confused > 0) return;
        if (status.type === 'bubbled' && this.immunities.bubbled > 0) return;
        if (status.type === 'framed' && this.immunities.framed > 0) return;
        if (status.type === 'grabbed' && this.immunities.grabbed > 0) return;
        if (status.type === 'blinded' && this.immunities.blinded > 0) return;
        if (status.type === 'antiheal' && this.immunities.antiheal > 0) return;
        if (status.type === 'revealed' && this.immunities.revealed > 0) return;

        // Damage-over-time scales off the attacker's damage. During a multi-hit attack, each sub-hit
        // sets `_hitDmgOverride` to that hit's damage so DoT scales off the individual hit, not the full total.
        let atkDmg = (attacker && attacker._hitDmgOverride != null) ? attacker._hitDmgOverride : (attacker ? attacker.getStats().dmg : 0);
        /* Hyper Traits that scale damage-over-time (Imbued, Sovereign, Blazing) fold in here, so
           every DOT built below inherits them without each case needing its own check. `dotDur`
           lengthens them the same way. */
        if (attacker && typeof attacker.dotDamageMult === 'function') atkDmg *= attacker.dotDamageMult();
        const dotDur = (attacker && typeof attacker.dotDurationMult === 'function') ? attacker.dotDurationMult() : 1;
        const D = (secs) => secs * dotDur;   // shorthand for a DOT's length

        const trans = this.statuses.find(s => s.type === 'transfiguration');
        if (trans && status.type !== 'transfiguration') {
            trans.stacks = (trans.stacks || 1) + 1;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 30, "+1 Stack", "#a29bfe"));
            return; 
        }

        const statusObj = { ...status, appliedBy: attacker };
        const existing = this.statuses.find(s => s.type === status.type);

        // --- ASCENDER QUEST TRACKING ---
        if (status.type === 'slow' && !existing) {
            if (typeof trackQuestProgress === 'function') {
                trackQuestProgress('APPLY_STATUS', { status: 'slow' });
            }
        }
        // -------------------------------

        switch(status.type) {
            case 'poison':
                if (existing) {
                    existing.duration = D(5);
                    existing.stackDmg = Math.min(0.05 * POISON_MAX_STACKS, existing.stackDmg + 0.05);
                } else {
                    this.statuses.push({ ...statusObj, stackDmg: 0.05, duration: D(5), originalDuration: D(5) });
                }
                break;
            case 'burn': {
                // Jack O' Lantern, Headless?: this wearer's Burn lasts twice as long (Dec 13).
                const lb = (attacker && typeof attacker.hasEquip === 'function' && attacker.hasEquip(135)) ? CHRISTMAS_EXTRAS.lanternBurn : 1;
                this.statuses.push({ ...statusObj, dps: atkDmg * 0.15 / 3, duration: D(3) * lb, originalDuration: D(3) * lb }); break;
            }
            case 'black_flames':
                if (existing) { existing.duration = 4; }
                else this.statuses.push({ ...statusObj, dps: atkDmg * 0.25 / 4, duration: D(4), originalDuration: D(4) });
                break;
            case 'bleed': if (!existing) this.statuses.push({ ...statusObj, dps: atkDmg * 0.25 / 3, duration: D(3), originalDuration: D(3) }); break;
            case 'divine_bleed': this.statuses.push({ ...statusObj, dps: atkDmg * 0.25 / 3, duration: D(3), originalDuration: D(3) }); break; // stacks (no !existing guard)
            case 'slow': if (!existing) this.statuses.push({ ...statusObj, value: status.value || 0.25, duration: status.duration || 2, originalDuration: status.duration || 2 }); break;
            case 'freeze':
                // A time-stop freeze overwrites any existing one so its duration always applies.
                if (existing && status.bypassImmunity) { existing.duration = status.duration || 999; existing.originalDuration = status.duration || 999; }
                else if (!existing) this.statuses.push({ ...statusObj, duration: status.duration || 999, originalDuration: status.duration || 999 });
                break;
            case 'stun': if (!existing) this.statuses.push({ ...statusObj, duration: status.duration || 3, originalDuration: status.duration || 3 }); break;
            case 'confused': if (!existing) this.statuses.push({ ...statusObj, duration: status.duration || 3, originalDuration: status.duration || 3 }); break;
            case 'transfiguration':
                if (existing) {
                    existing.stacks = (existing.stacks || 1) + 1;
                } else {
                    this.statuses.push({ ...statusObj, duration: 999999, originalDuration: 999999, stacks: 1 });
                }
                break;
            case 'hemorrhage':
                if (!existing) {
                    this.statuses.push({
                        ...statusObj,
                        dps: atkDmg * 0.25 / 3,
                        duration: 999999,
                        originalDuration: 999999,
                        powerMult: 1.0,
                        tickTimer: 1.0
                    });
                }
                break;
            case 'seared': if (!existing) this.statuses.push({ ...statusObj, duration: 8, originalDuration: 8 }); break;
            case 'bubbled': if (!existing) this.statuses.push({ ...statusObj, duration: status.duration || 2, originalDuration: status.duration || 2 }); break;
            case 'framed': if (!existing) this.statuses.push({ ...statusObj, duration: status.duration || 1, originalDuration: status.duration || 1 }); break;
            case 'grabbed': if (!existing) this.statuses.push({ ...statusObj, duration: status.duration || 3, originalDuration: status.duration || 3 }); break;
            case 'spin': if (!existing) this.statuses.push({ ...statusObj, duration: status.duration || 3, originalDuration: status.duration || 3 }); break;
            case 'infinite_spin': if (!existing) this.statuses.push({ ...statusObj, duration: 999999, originalDuration: 999999 }); break;
            case 'scanned': if (!existing) this.statuses.push({ ...statusObj, duration: 999999, originalDuration: 999999 }); break;
            // ANTI-HEALING: no regeneration while it lasts; immunity afterwards is set on expiry.
            case 'antiheal': if (!existing) {
                const d = status.duration || ANTIHEAL_DEFAULT_DURATION;
                this.statuses.push({ ...statusObj, duration: d, originalDuration: d });
            } break;
            // REVEALED: doesn't stack, reapplying just refreshes the window.
            case 'revealed': {
                const d = status.duration || REVEALED_DEFAULT_DURATION;
                if (existing) { existing.duration = d; existing.originalDuration = d; }
                else this.statuses.push({ ...statusObj, duration: d, originalDuration: d });
                break;
            }
            // ATOMIZED: inert until the enemy dies with it (see takeDamage), and it never wears off.
            case 'atomized': if (!existing) this.statuses.push({ ...statusObj, duration: 999999, originalDuration: 999999 }); break;
            /* SLEEPING: stands the enemy still. The length is rolled HERE, once, so the enemy keeps
               whatever it drew rather than having it re-rolled every frame. Not a Stun, so it is
               deliberately checked against no immunity at all. */
            case 'sleeping': if (!existing) {
                const base = status.duration || SLEEPING_DEFAULT_DURATION;
                const rolled = base * (1 + (Math.random() * 2 - 1) * SLEEPING_VARIANCE);
                this.statuses.push({ ...statusObj, duration: rolled, originalDuration: rolled });
                if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 30, "💤", "#74b9ff"));
            } break;
            /* CHAOS: never stored. It rolls one of the non-damaging statuses and hands the work
               straight to that one, immunities and all, so Chaos onto a stun-immune enemy can
               legitimately do nothing. */
            case 'chaos': {
                const roll = CHAOS_STATUS_POOL[Math.floor(Math.random() * CHAOS_STATUS_POOL.length)];
                if (gameEngine) {
                    const label = (STATUS_EFFECTS_DB[roll.type] && STATUS_EFFECTS_DB[roll.type].name) || roll.type;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 38, "🎲 " + label.toUpperCase(), "#e056fd"));
                }
                this.applyStatus({ ...roll }, attacker);
                break;
            }
            // BETRAYAL: inert until the enemy dies inside the window (see takeDamage). Refreshes.
            case 'betrayal': {
                const d = status.duration || BETRAYAL_DEFAULT_DURATION;
                if (existing) { existing.duration = d; existing.originalDuration = d; }
                else this.statuses.push({ ...statusObj, duration: d, originalDuration: d });
                break;
            }
            /* INFESTATION: one status object holding the stack count, exactly like Poison. The tenth
               stack hatches immediately instead of being stored, which is why the hatch lives here
               and not in the tick loop. */
            case 'infestation': {
                const inf = existing || { ...statusObj, stacks: 0, duration: INFESTATION.duration, originalDuration: INFESTATION.duration };
                if (!existing) this.statuses.push(inf);
                inf.stacks = (inf.stacks || 0) + 1;
                inf.duration = INFESTATION.duration;
                if (attacker) inf.appliedBy = attacker;   // the newest caster owns the hatch
                if (inf.stacks >= INFESTATION.hatchAt) this.hatchInfestation(inf);
                break;
            }
            case 'decay': if (!existing) this.statuses.push({ ...statusObj, duration: status.duration || 5, originalDuration: status.duration || 5 }); break;
            case 'blinded':
                // Non-stacking; reapplying only refreshes the 1.5s window.
                if (existing) { existing.duration = status.duration || 1.5; existing.originalDuration = status.duration || 1.5; }
                else this.statuses.push({ ...statusObj, duration: status.duration || 1.5, originalDuration: status.duration || 1.5 });
                break;
            case 'deadeye': {
                /* A duel, not a debuff. It never expires and never stacks: the FIRST unit to mark
                   this enemy owns the mark for the rest of its life. `graceTimer` counts down the
                   window in which the marking unit does no damage at all; once it hits zero that
                   same unit deals 3x instead. Both halves are read in takeDamage(). */
                if (existing) break;
                const owner = attacker || null;
                this.statuses.push({
                    ...statusObj,
                    ownerId: owner ? owner.id : null,
                    graceTimer: status.graceTimer != null ? status.graceTimer : 5,
                    duration: 999999, originalDuration: 999999
                });
                if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 34, "DEADEYE", "#c0392b"));
                break;
            }
            case 'vulnerable': {
                // Non-stacking: keep whichever application is strongest (largest %) / longest, don't add a second.
                const vVal = status.value != null ? status.value : 0.20;
                const vDur = status.duration != null ? status.duration : 3;
                if (existing) {
                    existing.value = Math.max(existing.value || 0, vVal);
                    existing.duration = Math.max(existing.duration, vDur);
                    existing.originalDuration = Math.max(existing.originalDuration || 0, vDur);
                } else {
                    this.statuses.push({ ...statusObj, value: vVal, duration: vDur, originalDuration: vDur });
                }
                break;
            }
        }
    }

    /* [INFESTATION HATCHING]. Stacks are cleared BEFORE the damage lands, so a hatch that kills
       cannot be re-entered by anything reacting to the death, and the enemy never dies still
       carrying the stacks that just went off. */
    hatchInfestation(inf) {
        const caster = inf.appliedBy || null;
        const idx = this.statuses.indexOf(inf);
        if (idx >= 0) this.statuses.splice(idx, 1);
        if (gameEngine) {
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: this.radius + 14, color: 'rgba(186,220,88,0.65)', duration: 0.3 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 42, "🐛 HATCHING", "#badc58"));
        }
        notifyInfestationHatch(this, caster);
        if (caster) this.takeDamage(caster.getStats().dmg * INFESTATION.hatchPctCasterDmg, caster, { color: '#badc58' });
    }

    // Pop an active Bubble: removes it, applies Vulnerable (30%, 2s), and starts the 1s cooldown.
    // Returns true if a bubble was actually detonated.
    detonateBubble(attacker) {
        const idx = this.statuses.findIndex(s => s.type === 'bubbled');
        if (idx === -1) return false;
        this.statuses.splice(idx, 1);
        this.immunities.bubbled = 1;
        this.applyStatus({ type: 'vulnerable', value: 0.30, duration: 2 }, attacker);
        if (gameEngine) {
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: this.radius + 12, color: "rgba(72, 219, 251, 0.7)", duration: 0.25 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 30, "POP!", "#48dbfb"));
        }
        return true;
    }

    draw(ctx) {
        ctx.save();
        const isSun = this.statuses.some(s => s.type === 'sun');
        const isMoon = this.statuses.some(s => s.type === 'moon');
        if (isSun) { ctx.shadowBlur = 15; ctx.shadowColor = "orange"; }
        else if (isMoon) { ctx.shadowBlur = 15; ctx.shadowColor = "white"; }
        // Camouflaged enemies are drawn faded with a dashed outline, so you can still track them
        // even while your towers can't lock onto them.
        const revealed = this.statuses.some(s => s.type === 'revealed');
        if (this.isCamo && !revealed) ctx.globalAlpha = 0.42;
        // Ground shadow, body, then a highlight and rim so enemies read as round objects.
        if (!isSun && !isMoon) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(this.x + 2, this.y + this.radius * 0.8, this.radius * 0.95, this.radius * 0.38, 0, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = this.color;
        ctx.beginPath(); ctx.arc(this.x, this.y, this.radius, 0, Math.PI*2); ctx.fill();
        ctx.shadowBlur = 0;
        if (!this.wanderDef) {
            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.beginPath(); ctx.arc(this.x - this.radius * 0.3, this.y - this.radius * 0.32, this.radius * 0.45, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2); ctx.stroke();
        }

        // A Wandering Boss wears the face of the unit it represents, in a pulsing ring of its colour.
        if (this.wanderDef) {
            const img = this.wanderDef.image ? getUnitImage(this.wanderDef.image) : null;
            const r = this.radius - 2;
            ctx.save();
            ctx.imageSmoothingEnabled = true;
            ctx.beginPath(); ctx.arc(this.x, this.y, r, 0, Math.PI * 2); ctx.clip();
            if (img && img.complete && img.naturalHeight !== 0) ctx.drawImage(img, this.x - r, this.y - r, r * 2, r * 2);
            else if (this.wanderDef.icon) {   // no unit art (Santa Claus): its icon instead
                ctx.font = `${Math.round(r * 1.6)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(this.wanderDef.icon, this.x, this.y + 2);
            }
            ctx.restore();
            const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 180);
            ctx.strokeStyle = this.wanderDef.color || '#e74c3c';
            ctx.lineWidth = 3 + pulse * 2;
            ctx.shadowBlur = 14 + pulse * 10; ctx.shadowColor = this.wanderDef.color || '#e74c3c';
            ctx.beginPath(); ctx.arc(this.x, this.y, this.radius + 2, 0, Math.PI * 2); ctx.stroke();
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
            ctx.strokeText(this.wanderDef.name.toUpperCase(), this.x, this.y + this.radius + 14);
            ctx.fillText(this.wanderDef.name.toUpperCase(), this.x, this.y + this.radius + 14);
        }
        if (this.isCamo) {
            ctx.globalAlpha = 1;
            ctx.setLineDash(revealed ? [] : [4, 4]);
            ctx.strokeStyle = revealed ? "rgba(241,196,15,0.95)" : "rgba(255,255,255,0.55)";
            ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.arc(this.x, this.y, this.radius + 2, 0, Math.PI*2); ctx.stroke();
            ctx.setLineDash([]);
        }

        const barWidth = Math.max(24, this.radius * 2 + 6);
        const hpFrac = Math.max(0, Math.min(1, this.hp / this.maxHp));
        ctx.fillStyle = "rgba(0,0,0,0.75)"; ctx.fillRect(this.x - barWidth/2 - 1, this.y-this.radius-9, barWidth + 2, 6);
        ctx.fillStyle = hpFrac > 0.5 ? "#3fe37f" : (hpFrac > 0.25 ? "#f5c542" : "#ff5a4a");
        ctx.fillRect(this.x - barWidth/2, this.y-this.radius-8, barWidth * hpFrac, 4);
        
        if (this.shieldHits > 0) {
            ctx.fillStyle = "black"; ctx.fillRect(this.x - barWidth/2, this.y-this.radius-14, barWidth, 4);
            ctx.fillStyle = "#3498db"; ctx.fillRect(this.x - barWidth/2, this.y-this.radius-14, barWidth * (this.shieldHits / this.maxShieldHits), 4);
            
            ctx.fillStyle = "white";
            ctx.font = "bold 12px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.lineWidth = 2;
            ctx.strokeStyle = "black";
            ctx.strokeText(this.shieldHits, this.x, this.y);
            ctx.fillText(this.shieldHits, this.x, this.y);
        }

        if (this.statuses.some(s => s.type === 'freeze')) {
            ctx.fillStyle = "rgba(0, 255, 255, 0.5)";
            ctx.fillRect(this.x - this.radius, this.y - this.radius, this.radius*2, this.radius*2);
        }
        if (this.statuses.some(s => s.type === 'stun')) {
            ctx.fillStyle = "yellow";
            ctx.font = "20px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("💫", this.x, this.y - this.radius - 20);
        }
        if (this.statuses.some(s => s.type === 'confused')) {
            ctx.fillStyle = "white";
            ctx.font = "20px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("❓", this.x, this.y - this.radius - 20);
        }
        if (this.statuses.some(s => s.type === 'bubbled')) {
            ctx.strokeStyle = "rgba(72, 219, 251, 0.85)";
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(this.x, this.y, this.radius + 4, 0, Math.PI*2); ctx.stroke();
        }
        if (this.statuses.some(s => s.type === 'framed')) {
            ctx.strokeStyle = "#ff9ff3";
            ctx.lineWidth = 3;
            ctx.strokeRect(this.x - this.radius - 4, this.y - this.radius - 4, (this.radius + 4) * 2, (this.radius + 4) * 2);
        }
        if (this.statuses.some(s => s.type === 'grabbed')) {
            ctx.fillStyle = "#feca57";
            ctx.font = "20px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("✋", this.x, this.y - this.radius - 20);
        }

        const trans = this.statuses.find(s => s.type === 'transfiguration');
        if (trans) {
            ctx.fillStyle = "#a29bfe";
            ctx.font = "bold 12px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(`👻${trans.stacks}`, this.x, this.y - this.radius - 35);
        }

        // Anti-Healing and Atomized share a small badge row under the enemy.
        const badges = [];
        if (this.statuses.some(s => s.type === 'antiheal')) badges.push('🚫');
        if (this.statuses.some(s => s.type === 'atomized')) badges.push('☢️');
        if (this.statuses.some(s => s.type === 'revealed')) badges.push('👁️');
        if (this.statuses.some(s => s.type === 'sleeping')) badges.push('💤');
        if (this.statuses.some(s => s.type === 'betrayal')) badges.push('🔪');
        const infest = this.statuses.find(s => s.type === 'infestation');
        if (infest) badges.push('🐛' + (infest.stacks || 1));
        if (this.talismans > 0) badges.push(`📿${this.talismans}`);
        if (badges.length) {
            ctx.font = "12px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(badges.join(''), this.x, this.y + this.radius + 9);
        }

        const seared = this.statuses.find(s => s.type === 'seared');
        if (seared) {
            ctx.fillStyle = "#d35400";
            ctx.font = "bold 12px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(`🥩`, this.x, this.y - this.radius - 35);
        }

        this.particles.forEach(p => {
            ctx.globalAlpha = p.life / p.maxLife;
            if (p.type === 'text') { ctx.fillStyle = p.color; ctx.font = "bold 14px sans-serif"; ctx.fillText(p.text, p.x, p.y); } 
            else { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI*2); ctx.fill(); }
        });
        ctx.restore();
    }
}

/* ================= PROJECTILES =================
   A unit with `db.projectile` throws these instead of hitting an area. A shot flies until it
   leaves the map or runs out of PIERCE (how many enemies it can pass through), damaging each new
   enemy it touches exactly once. A SEEKING shot steers toward its target as it flies, and picks a
   new one if that target dies. Everything about a shot is read off the owner at fire time, so
   buffs apply to shots already in the air only through the damage figure they were fired with. */
class Projectile {
    constructor(owner, x, y, angle, opts = {}) {
        this.owner = owner;
        this.x = x; this.y = y;
        this.angle = angle;
        this.speed = opts.speed || 520;
        this.damage = opts.damage || 0;
        this.pierce = opts.pierce != null ? opts.pierce : 1;   // enemies it can hit before vanishing
        this.seek = !!opts.seek;
        this.target = opts.target || null;
        this.radius = opts.radius || 5;
        this.color = opts.color || '#ecf0f1';
        this.icon = opts.icon || null;
        this.range = opts.range || 400;          // it dies once it has flown this far
        this.statuses = opts.statuses || [];     // applied to every enemy it hits
        this.onHit = opts.onHit || null;         // extra per-enemy behaviour (Talismans, Revealed...)
        /* PROJECTILE AOE: a shot that bursts where it lands instead of only hurting what it hit.
           { radius, damage, statuses, color } — the blast never touches the direct target twice. */
        this.blast = opts.blast || null;
        this.spin = Math.random() * Math.PI * 2;
        this.travelled = 0;
        /* Enemies carry no id, so this holds the enemy objects themselves. Keyed by id it would
           store `undefined` on the first hit and then skip every enemy after it. */
        this.hitEnemies = new Set();             // never damage the same enemy twice
        this.active = true;
    }

    update(dt) {
        if (!this.active) return;
        if (!gameEngine) { this.active = false; return; }

        // A seeking shot steers toward its target, swapping to the nearest enemy if that one dies.
        if (this.seek) {
            if (!this.target || !this.target.active || this.hitEnemies.has(this.target)) {
                this.target = gameEngine.enemies
                    .filter(e => e.active && !this.hitEnemies.has(e))
                    .sort((a, b) => Math.hypot(a.x - this.x, a.y - this.y) - Math.hypot(b.x - this.x, b.y - this.y))[0] || null;
            }
            if (this.target) {
                const want = Math.atan2(this.target.y - this.y, this.target.x - this.x);
                // Turn toward it rather than snapping, so the arc stays readable.
                let diff = want - this.angle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                this.angle += Math.max(-8 * dt, Math.min(8 * dt, diff));
            }
        }

        const step = this.speed * dt;
        this.x += Math.cos(this.angle) * step;
        this.y += Math.sin(this.angle) * step;
        this.travelled += step;
        this.spin += dt * 14;

        // Off the map, or flown as far as the owner can reach.
        if (this.travelled > this.range ||
            this.x < -120 || this.y < -120 ||
            this.x > (gameEngine.worldWidth || gameEngine.baseWidth) + 120 ||
            this.y > (gameEngine.worldHeight || gameEngine.baseHeight) + 120) {
            this.active = false;
            return;
        }

        for (const e of gameEngine.enemies) {
            if (!e.active || this.hitEnemies.has(e)) continue;
            if (Math.hypot(e.x - this.x, e.y - this.y) > e.radius + this.radius) continue;
            // Camo rules still apply: a shot passes straight through something its owner can't see.
            if (!canUnitTarget(this.owner, e)) continue;
            this.hitEnemies.add(e);
            if (this.damage > 0) e.takeDamage(this.damage, this.owner, { color: this.color });
            this.statuses.forEach(st => e.applyStatus({ ...st }, this.owner));
            if (this.onHit) { try { this.onHit(e, this); } catch (err) { /* one bad hook can't kill the shot */ } }
            if (this.blast) this.detonate(e);
            this.pierce--;
            if (this.pierce <= 0) { this.active = false; return; }
        }
    }

    /* The burst. Everything inside the radius EXCEPT whatever was hit directly, which has
       already taken the full hit and must not be charged for the splash as well. */
    detonate(directTarget) {
        const b = this.blast;
        if (!b || !gameEngine) return;
        gameEngine.enemies.forEach(e => {
            if (!e.active || e === directTarget) return;
            if (Math.hypot(e.x - this.x, e.y - this.y) > b.radius) return;
            if (b.damage > 0) e.takeDamage(b.damage, this.owner, { color: b.color || this.color });
            (b.statuses || []).forEach(st => e.applyStatus({ ...st }, this.owner));
        });
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: b.radius, color: b.color || 'rgba(241,196,15,0.5)', duration: 0.35 }));
    }

    draw(ctx) {
        if (!this.active) return;
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.spin);
        if (this.icon) {
            ctx.font = `${this.radius * 3}px sans-serif`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(this.icon, 0, 0);
        } else {
            ctx.shadowBlur = 8; ctx.shadowColor = this.color;
            ctx.fillStyle = this.color;
            ctx.beginPath(); ctx.arc(0, 0, this.radius, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
    }
}

class VisualEffect {
    constructor(type, options) {
        this.type = type;
        this.x = options.x;
        this.y = options.y;
        this.size = options.size || 0; 
        this.targetSize = options.size; 
        this.range = options.range;     
        this.angle = options.angle || 0;
        
        this.x1 = options.x1;
        this.y1 = options.y1;
        this.x2 = options.x2;
        this.y2 = options.y2;

        this.duration = options.duration || 0.3;
        this.maxDuration = this.duration;
        this.color = options.color || "rgba(255, 255, 255, 1)";
        this.active = true;
        
        // Initialize size immediately for circles so they don't start at 0
        if (this.type === 'circle') {
            this.size = this.targetSize;
        }

        if (this.type === 'lightning') {
            this.segments = [];
            const steps = 5;
            let currX = this.x1, currY = this.y1;
            for(let i=0; i<steps; i++) {
                const nextX = this.x1 + (this.x2 - this.x1) * ((i+1)/steps);
                const nextY = this.y1 + (this.y2 - this.y1) * ((i+1)/steps);
                const jitter = 15;
                const jx = (Math.random() - 0.5) * jitter;
                const jy = (Math.random() - 0.5) * jitter;
                this.segments.push({x1: currX, y1: currY, x2: nextX + jx, y2: nextY + jy});
                currX = nextX + jx;
                currY = nextY + jy;
            }
            this.segments[this.segments.length-1].x2 = this.x2;
            this.segments[this.segments.length-1].y2 = this.y2;
        }
    }

    update(dt) {
        this.duration -= dt;
        if (this.duration <= 0) this.active = false;
        
        const p = 1 - (this.duration / this.maxDuration);
        
        if (this.type === 'line') {
            this.size = this.targetSize * (1 - p * 0.2); 
        } 
        // For circles, we keep size constant (or pulse slightly) but rely on alpha fade for visibility
        // This fixes the issue where growing from 0 made it invisible for short durations
        else if (this.type === 'circle') {
            this.size = this.targetSize; 
        }
    }

    draw(ctx) {
        const opacity = Math.max(0, this.duration / this.maxDuration);
        ctx.save();
        
        ctx.globalAlpha = opacity;
        ctx.shadowBlur = 10;
        ctx.shadowColor = this.color;
        ctx.fillStyle = this.color;
        ctx.strokeStyle = this.color;

        switch(this.type) {
            case 'circle':
                ctx.translate(this.x, this.y);
                ctx.beginPath();
                ctx.arc(0, 0, this.size, 0, Math.PI * 2);
                
                // Draw Fill (Lower Opacity)
                ctx.globalAlpha = opacity * 0.4; 
                ctx.fill();
                
                // Draw Stroke (Higher Opacity)
                ctx.globalAlpha = opacity;
                ctx.lineWidth = 3; 
                ctx.stroke();
                break;

            case 'cone':
                ctx.translate(this.x, this.y);
                ctx.rotate(this.angle);
                const halfAngleRad = (this.targetSize / 2) * (Math.PI / 180);
                
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.arc(0, 0, this.range, -halfAngleRad, halfAngleRad);
                ctx.globalAlpha = opacity * 0.5;
                ctx.fill();
                break;

            case 'line':
                ctx.lineCap = 'round';
                ctx.lineWidth = this.size;
                ctx.beginPath();
                ctx.moveTo(this.x1, this.y1);
                ctx.lineTo(this.x2, this.y2);
                ctx.stroke();
                
                ctx.lineWidth = this.size * 0.4;
                ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
                ctx.shadowBlur = 5;
                ctx.stroke();
                break;
                
            case 'lightning':
                ctx.lineCap = 'round';
                ctx.lineWidth = 3;
                ctx.shadowBlur = 15;
                ctx.shadowColor = "black";
                ctx.strokeStyle = "black";
                
                ctx.beginPath();
                this.segments.forEach(s => {
                    ctx.moveTo(s.x1, s.y1);
                    ctx.lineTo(s.x2, s.y2);
                });
                ctx.stroke();
                
                ctx.lineWidth = 1;
                ctx.strokeStyle = "#555";
                ctx.beginPath();
                this.segments.forEach(s => {
                    ctx.moveTo(s.x1, s.y1);
                    ctx.lineTo(s.x2, s.y2);
                });
                ctx.stroke();
                break;
        }
        ctx.restore();
    }
}

/* Floating damage numbers honour the "DMG Number Abbreviation" setting. Scientific is the compact
   formatNum() style used everywhere else (1.23M, then 1.23e36 past the named suffixes); Standard
   writes the whole number out. Only numbers go through here, string labels never do. */
function formatDmgNumber(n) {
    if (player.settings.dmgNumberStyle === 'standard' && isFinite(n)) return Math.round(n).toLocaleString('en-US');
    return formatNum(n);
}

// "#27ae60" / "rgb(...)" -> [r,g,b]. Unknown formats fall back to slate.
function mapColorRGB(c) {
    if (typeof c !== 'string') return [120, 130, 140];
    let m = c.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (m) { let h = m[1]; if (h.length === 3) h = h.split('').map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
    m = c.match(/rgba?\(([^)]+)\)/i);
    if (m) return m[1].split(',').slice(0, 3).map(v => parseFloat(v) || 0);
    return [120, 130, 140];
}
function mixRGB(a, b, t) { return [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t); }

class DamageNumber {
    /* kind: 'hit' (default), 'crit' (bigger, gold, "!"), 'dot' (smaller), 'shield' (blue). Only
       affects how the number looks; labels like "MISS" pass through with kind 'hit'. */
    constructor(x, y, text, color, kind = 'hit') {
        this.kind = kind;
        this.x = x + (Math.random() * 20 - 10); // Spawn with slight horizontal jitter
        this.y = y;
        // Numbers are formatted when drawn (see formatDmgNumber) so the setting applies instantly;
        // string labels (e.g. "ERASED") pass straight through.
        this.value = (typeof text === 'number') ? text : null;
        this.text = (typeof text === 'number') ? null : text;
        this.color = color;
        this.duration = 1.0; // Lasts 1 second
        this.maxDuration = 1.0;
        this.yVelocity = 50;
        this.xVelocity = 0;
        this.active = true;
    }

    update(dt) {
        this.duration -= dt;
        if (this.duration <= 0) {
            this.active = false;
        }
        this.y -= this.yVelocity * dt;
        this.x += this.xVelocity * dt;
    }

    draw(ctx) {
        // Check setting before drawing
        if (player.settings.showDamageNumbers === false) return;

        const opacity = Math.max(0, this.duration / this.maxDuration);
        // Scale font size slightly with damage amount for emphasis (uses the numeric value, not the comma string)
        let fontSize = 16 + (this.value != null ? Math.min(14, Math.log10(this.value + 1) * 5) : 0);
        if (this.kind === 'crit') fontSize *= 1.35;
        else if (this.kind === 'dot') fontSize *= 0.8;
        // Crits pop: a quick scale-in over the first tenth of a second.
        const age = this.maxDuration - this.duration;
        if (this.kind === 'crit' && age < 0.12) fontSize *= 1 + (0.12 - age) * 3;

        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.fillStyle = this.kind === 'crit' ? '#ffcf3f' : this.color;
        ctx.strokeStyle = 'black';
        ctx.lineWidth = this.kind === 'crit' ? 4 : 3;
        ctx.lineJoin = 'round';
        ctx.font = `700 ${fontSize}px 'Chakra Petch', 'Segoe UI', sans-serif`;
        ctx.textAlign = "center";

        let label = this.value != null ? formatDmgNumber(this.value) : this.text;
        if (this.kind === 'crit' && this.value != null) label += '!';
        // Draw a black outline for readability
        ctx.strokeText(label, this.x, this.y);
        // Draw the colored text
        ctx.fillText(label, this.x, this.y);
        
        ctx.restore();
    }
}

class Unit {
    constructor(x, y, sourceUnit, slotIndex, options = {}) {
        this.id = Math.random(); 
        this.x = x; this.y = y; this.sourceUnit = sourceUnit;
        this.slotIndex = slotIndex; 
        this.db = getUnitDb(sourceUnit.dbId);
        this.autoUpgrade = false;
        this.targetPriority = sourceUnit.targetPriority || 'First';   // remembered per owned unit
        
        // --- CLONE & DOODLE LOGIC ---
        this.isClone = options.isClone || false;
        this.summonerId = options.summonerId || null;
        this.level = options.level || 0; // Clones inherit level
        this.pencilStacks = options.pencilStacks || 0; // Shared damage buff
        this.clonesCanSummon = options.clonesCanSummon || false; // For 'My Imagination'
        
        this.imaginationActive = false;
        this.imaginationCapReached = false;
        this.imaginationTimer = 0;
        // -----------------------------

        this.cooldown = 0; this.angle = 0; this.active = true;
        this.isStunned = false;

        // MULTI-PATH upgrades (Bloons-style). Units with db.upgradePaths track a tier per path;
        // `this.level` is kept in sync as the TOTAL bought, so every single-path code path still works.
        this.pathLevels = Array.isArray(options.pathLevels)
            ? options.pathLevels.slice()
            : (this.db.upgradePaths || []).map(() => 0);

        /* Path-gated passives start locked out entirely, syncPathPassives() adds them as paths are
           bought. MODE-gated passives (`requiresMode`, Kars' [Transformation] forms) work the same
           way: the DB keeps them so the Index can document them, but a placed unit only holds the
           ones whose mode it has actually reached. They arrive via grantPassive() on transforming,
           which is what lists them under "Obtained Passives". */
        this.passives = this.db.passives
            ? JSON.parse(JSON.stringify(this.db.passives))
                .filter(p => isPassiveUnlocked(this.db, this.pathLevels, p))
                .filter(p => !p.requiresMode)
                .filter(p => !p.requiresFountain)
            : [];
        // All trait effects on this unit (a unit can now carry multiple traits, double traits,
        // or up to 4 on a fusion of two double-trait units). traitEffect kept as the first for compat.
        this.traitEffects = getTraitNames(sourceUnit).map(t => TRAITS[t] && TRAITS[t].effect).filter(Boolean);
        this.traitEffect = this.traitEffects[0] || null;
        this.equipmentId = player.equipmentTeam[slotIndex];
        this.equipData = EQUIPMENT_DB.find(e => e.id === this.equipmentId);
        
        // SKIN LOGIC
        this.skinImage = null;
        if (this.slotIndex !== -1) { // -1 for summons
            const skinId = player.skinTeam[this.slotIndex];
            if (skinId) {
                const skinData = ITEMS_DB.find(i => i.id === skinId);
                if (skinData && skinTargetsUnit(skinData, this.db.id)) {
                    this.skinImage = skinData.skinImage;
                }
            }
        }

        /* UNIT SIZE: a hidden, purely visual stat. It scales how large this unit is drawn (and,
           so the two stay honest, how large its click target is). It never touches damage, range,
           AOE or placement, and a passive is free to change it mid-match, e.g. [Metamorphosis]. */
        this.sizeMult = this.db.size || 1;

        // Generic Stacks
        this.bloodlustStacks = 0;
        this.motivationStacks = 0;
        this.hogyokuWave = 0;
        this.stunTimer = 0; 
        
        // Unit Specific States
        this.hollowMaskCount = 0;
        this.hollowMaskReady = false;
        this.vastolordeActive = false;
        this.vastolordeTimer = 0;
        this.vastolordeCooldown = 0;
        this.nyoiboCount = 0;
        this.yeouiCount = 0;
        this.sukunaState = 'Vessel';
        this.sukunaTimer = 30;
        this.sharinganStep = 0;
        this.kamutokeCount = 0; // For new equip
        this.jajankenStep = 0;
        this.rageActive = false;
        this.rageDecayAmount = 0;
        this.enemiesInRangeLastFrame = new Set();
        this.godspeedStacks = 0;

        this.abilityCooldowns = {};
        this.timeSinceLastAttack = 0;
        this.dioStatusStep = 0;
        this.swapStep = 0;
        
        this.shadowStep = 0;
        this.roundDeerBuffUntil = 0;

        this.mugetsuUsed = false;
        this.damageTimer = 0;

        this.kiraTargets = new Map();

        // Aizen (TYBW) / Reiatsu Dragon / Aizen VS Yhwach
        this.reiatsuBase = null;               // {dmg,rng,spa} fixed at summon; upgrades scale off it
        this.forbiddenTechStacks = 0; this.forbiddenTechUntil = 0;
        this.immortalTimer = 60;               // Aizen VS Yhwach, Immortal VS Almighty tick
        // Yoruichi line
        this.shunpoUsedEnemies = new Set();    // Shunpo Master, 1 teleport per enemy
        this.enemyRangeEntry = new Map();      // enemyId -> time entered range (Lighting Reactions)
        this.enemiesInRange = new Set();       // tracked in-range enemy ids
        this.lightingReactUntil = 0;
        this.fickleStacks = 0;

        this.mahoragaAdaptationType = null;
        this.mahoragaStacks = 0;
        this.mahoragaAttacks = 0;
        this.totalityDmg = 0;
        this.totalityRng = 0;
        this.adaptedStats = { dmg: 0, rng: 0 };

        this.daburaSpeedStacks = 0;
        this.daburaDmgStacks = 0;
        this.daburaMode = 'Light'; 
        this.daburaCapOverride = false; 

        this.yujiStep = 0;
        
        this.bfChance = 0;
        if (this.passives.some(p => p.type.includes("Black Flash") || p.type === "Record Holder")) {
            this.bfChance = 15;
        }
        // v1.3 passive state
        this.clackerStacks = new Map();   // Joseph (Young), Clacker Balls
        this.nanamiConsecBF = 0;          // Nanami, Record Holder streak
        this.dependOnMeUntil = 0;         // Nanami, Depend on Me ally buff window

        /* --- v1.3 Wild West / Pillar Men state --- */
        this.honor = 0;                  // The Peacemaker's Honor bar (-100 … 100)
        this.quickdrawTimer = 5;         // Deadeye's grace window, shortened by Quickdraw
        this.hatTipStacks = 0;           // Cowboy Hat, banked while the toggle is on
        this.boilingBloodStacks = [];    // Esidisi, one independent 10s timer per stack
        this.bladesStacks = 0;           // Kars, stacking -5% SPA
        this.shiningActive = false;      // Kars (Light Pillar), [Shining]
        this.camoSightTimer = 0;         // temporary camo sight (Johnny's Golden Ratio)
        this.camoSightPermanent = false; // permanent camo sight (Mahoraga's adaptation)
        /* --- Hyper Trait state --- */
        this.unstoppableStacks = [];     // Unstoppable / Unbeatable / Undeniable, one 10s stack each
        this.unbeatableStacks = [];
        this.undeniableStacks = [];
        this.monarchStacks = [];         // Monarch, refreshed as a group
        this.blazingStacks = [];         // Blazing, independent timers
        this.emperorStacks = 0;          // Emperor's crit streak
        this.glitchTimer = 0;            // Glitched, 10s fit
        this.glitchCooldown = 0;
        this.glitchBuffMult = 1;
        // The wave this unit was placed on, so Restrained / Unfathomable / Unretractable can all
        // measure "how long has it been out" rather than "what wave is it".
        this.placedOnWave = (typeof gameEngine !== 'undefined' && gameEngine) ? (gameEngine.wave || 0) : 0;
        /* Kars (Perfect Lifeform) starts in Mammalia (its "default state") and grows from there, so
           that mode's passives are switched on immediately rather than waiting for a transformation. */
        if (this.passives.some(p => p.type === "[Transformation]")) {
            this.karsModes = ['Mammalia'];
            this.lifeOverLiving = 0;
            (this.db.passives || [])
                .filter(p => p.requiresMode === 'Mammalia')
                .forEach(def => this.passives.push({ ...JSON.parse(JSON.stringify(def)), obtained: true, obtainedFrom: '[Mammalia]' }));
        }

        /* TENSION POINTS. Units without a tpBar never touch any of this; for the ones that have
           it, the starting spell is always the first in the list, their plain [ATTACK]. */
        if (this.db.tpBar || this.db.spells) {
            this.tp = 0;
            this.spellId = (this.db.spells && this.db.spells.length) ? this.db.spells[0].id : null;
            this.spentSpells = {};   // one-use spells that have already been cast
        }

        /* Placement order. Unit ids are random, so the turn order needs its own monotonic
           counter to answer "who was placed first". */
        this.placeSeq = (Unit._placeSeq = (Unit._placeSeq || 0) + 1);
        this.timedBuffs = [];   // [{ stat, amount, timer }], see addTimedBuff()
        if (this.db.attackCycle) this.cycleIndex = 0;
        if (this.db.staminaBar) this.stamina = this.staminaConfig().max;
        if (this.db.gearSets) this.gearIndex = 0;

        this.bfBuffTimer = 0;
        this.forcedBF = false;
        this.yujiBerserk = false;
        this.yujiBerserkTimer = 0;
        this.delayedHits =[]; 
        this.enchainTimer = 0;
        this.enchainActive = false;
        if (this.passives.some(p => p.type === 'True Vessel') && this.hasEquip(106)) {
            this.passives.push({ type: 'BINDING VOW: [ENCHAIN]', desc: "Manual Ability: Force Fallen mode for 30s. Fallen buffs are doubled. 60s cooldown." });
        }

        if (this.hasEquip(105)) { this.level = 5; this.berserkerHits = 3; }

        // Hyper Trait "Illusionary" grants a manual ability, so it needs a passive entry for the
        // panel to hang a button off, the same way an ability-granting artifact does.
        if (this.hasHyperEffect('hyper_illusionary')) {
            this.passives.push({ type: 'Second Placement', desc: "MANUAL ABILITY: place this unit again somewhere else. It moves instantly and keeps every buff and upgrade. Costs the same as placing it normally." });
        }

        // Cowboy Hat's toggle is an ABILITY, so it needs a passive to hang its button off, the same
        // way the Secret Formula and 62 Cents do. The gear's other effect is purely passive.
        /* PUMPKIN TOTEM (Dec 13): while it is enabled, every 'Christmas Event' unit carries
           "Trick or Treat!". Gear that hands out the tag counts; summons never take part. */
        if ((player.enabledTotems || []).includes('pumpkin_totem') && !this.db.isSummonOnly &&
            getUnitTags(this).includes('Christmas Event') && !this.passives.some(p => p.type === TRICK_OR_TREAT_PASSIVE.type)) {
            this.passives.push({ ...TRICK_OR_TREAT_PASSIVE, obtained: true, obtainedFrom: 'Pumpkin Totem' });
        }

        if (this.hasEquip(132)) {
            this.passives.push({ type: '"I Tip My Hat To You"', desc: "TOGGLE ABILITY (0.5s CD): stop attacking, then gain +2.5% Range and +1.5% Damage every 0.5s spent in this mode. The stacks are spent on the next attack." });
        }

        this.trueSoulActive = false;
        this.trueSoulTimer = 0;
        this.transfigSummonTimer = 35;
        this.perfectionActive = false;
        this.perfectionTimer = 0;

        this.eggSuckerDmg = 0;
        this.eggSuckerRng = 0;
        this.clarinetUses = 0;
        this.secretFormulaBuff = 0;
        this.secretFormulaTimer = 0;
        
        this.planktonStacks = 0;
        this.planktonStats = null;
        this.krabbyPattyStacks = 0;

        this.shrineStep = 0;
        // --- HORSE RIDER (moving tower) state ---
        this.homeX = x; this.homeY = y;   // the spot this rider was placed on (its node on the circuit)
        this.raceDist = 0;                // distance travelled around the shared circuit
        this.heyYaMult = 1;               // "Hey Ya!" random Horse Speed roll
        this.heyYaTimer = 5;
        this.heyYaWasNegative = false;
        this.horseSpeedMult = 1;          // other Horse Speed boosts (Unbeatable Luck etc.)
        this.luckyCritBonus = 0;          // "Unbeatable Luck" crit surge
        this.affirmationStacks = 0;       // "Words Of Affirmation"
        this.affirmationTarget = null;
        this.luckyTickTimer = 1;

        // --- Diego (Timelines) / Gyro state ---
        this.leftEyeStacks = [];      // independent 10s timers from "Left Eye"
        this.scaryFormTimer = 0;      // "Scary Monsters!" transformation window
        this.spin = 0;                // Gyro's SPIN bar
        this.spinMax = (this.db.spinBar && this.db.spinBar.max) || 1000;
        this.spinIdleTimer = 0;       // "Pizza Mozzarella" boredom clock
        this.goldenReady = false;     // "Golden Ratio" primed full-AOE shot

        this.bindingVowStacks = 0;   // kept in sync with activeVows.length (abilities gate on this)
        this.activeVows = [];        // ids of currently-BOUND binding vows (toggleable at will)
        this.incompleteShrineActive = false;
        this.incompleteShrineTimer = 0;
        this.shrineTickTimer = 0;
        this.furnaceCharging = false;
        this.furnaceTimer = 0;
        this.postShrineStunTimer = 0;
        this.worldSlashActive = false;
        this.worldSlashTimer = 0;
        this.worldSlashUsed = false;
        this.worldSlashBuff = 0;
        
        // NETERO STATE
        this.bodhisattvaCount = 0;
        this.zeroHandActive = false;
        this.zeroHandTimer = 0;
        this.zeroHandCharged = false;

        // MERUEM STATE
        this.devourStacks = 0;
        this.gungiActive = false;
        this.gungiBuff = 0; // % buff
        this.absorptionDmg = 0;
        this.absorptionRng = 0;
        this.absorptionSpaReduction = 0;
        this.willToFightActive = false;
        this.willToFightTimer = 0;
        this.demiseTriggered = false;

        // YUTA & RIKA STATE
        this.rikaRef = null;
        this.yutaRef = null;
        this.yutaCopyMode = 'None';
        this.yutaDomainActive = false;
        this.yutaDomainTimer = 0;
        this.rikaPureLoveReady = false;
        this.rikaPureLoveCooldown = 0;
        this.rikaEnragedTimer = 0;

        this.buffVisuals = [];
        this.buffVisualTimer = 0;
        this.activeBuffs =[];
        // Dabura VS Mahoraga (Clash)
        this.earthSorceryStacks = 0; this.adaptOvercomeToggle = 'ADAPT'; this.adaptStacks = 0; this.overcomeStacks = 0; this.divineBleedKillStacks = 0;
        // Yhwach line
        this.haschwalthTargetId = null; this.haschwalthControllerId = null; this.haschwalthFlatDmgBonus = 0;
        this.myKingFlatDmgBonus = 0; this.myKingFlatRngBonus = 0;
        this.yhwachAlmightyCooldown = 0;
        this.ninetyYearsStacks = 0; this.ninetyYearsTimer = 0; this.yhwachRangeSeenIds = null;
        this.nineYearsStacks = 0; this.nineYearsTimer = 0;
        this.allPowerfulStacks = 0; this.allPowerfulTimer = 0;
        this.higarumaDomainMode = null; this.higarumaDomainTimer = 0; this.higarumaTarget = null;
        this.untappedDmg = 0; this.untappedRng = 0; this.perfectStats = false;
        this.tempDmgMod = 1; this.tempSpaMod = 1; this.tempRngMod = 1;
        this.boogieStacks = 0;
        this.chosoMode = 'Flowing Red Scale'; this.deathPaintingStacks = 0; this.wingKingActive = false; this.wingKingUsed = false;
        this.mbaActive = false; this.mbaTimer = 0; this.mbaDmgStack = 0;
        this.gojoChants = 0; this.gojoLimitlessStep = 0; this.gojoVoidSpaBuffTimer = 0; this.gojoShrunkDomainTimer = 0; this.gojoBfCooldown = 0;
        this.makiWeaponStep = 0; this.makiForcedWeapon = null; this.makiForcedWeaponTimer = 0; this.makiBonusChance = 0.4; this.maiSold = false;
        this.gojoHighBar = 0;
        this.gojoHighBarDrain = false;
        this.gojoChants = 0;
        this.gojoLimitlessStep = 0;
        this.gojoTauntTimer = 0;
        this.gojoTaunts =[];
        this.gojoOVDTimer = 0;
        this.gojoOVDCooldown = 0;
        this.gojoOrbNukeTimer = 0;
        this.gojoVoidSpaBuffTimer = 0;
        this.gojoShrunkDomainTimer = 0;
        this.gojoBfCooldown = 0;
        this.gojoBfActiveTimer = 0;
        this.gojoEnemiesInRange = new Set();
        this.jetBlackStep = 0;
        this.cursedWombStep = 0;
        this.chainOf1000MilesStacks = 0;
        this.yujiHoldingBack = false;
        this.yujiHoldBackStartTime = 0;
        this.yujiPostHoldBuff = 0;
        this.yujiPostHoldTimer = 0;
        this.yujiForcedBF = false;
        this.yujiDismantleCharge = false;
        this.tempDmgBuff = 0;
        this.tempDmgBuffTimer = 0;
        this.mahitoRealmManipulationActive = false;
        this.mahitoRealmManipulationTimer = 0;
        this.mahitoRealmSummonTimer = 0;
        this.mahitoRealmDamageTimer = 0;
        this.cursesSummoned = 0;
        this.cullingGameStatuses = [];

        // RYU (Hunger / Dessert) & CLASH FUSION STATE
        this.hunger = 0;
        this.ryuDmgMod = 1.0;
        this.dessertActive = false;
        this.dessertPermanent = false;
        this.clashStacks = 0;
        this.clashBuffTimer = 0;
        this.usedAbilities = {};

        // PET STATE
        this.petSpaStacks = 0;        // Lofi Boy's Dog, Building Tempo
        this.petCoreStep = 0;         // Panda, 3 Cores cycle
        this.petDmgPerm = 1.0;        // Pochita / Mini Mahoraga, permanent damage multiplier
        this.petKilledTypes = new Set(); // Pochita, Fallen Hero (unique enemy types)
        this.parlayStored = 0;        // Scratch-Off Ticket, stored farm money
        this.parlayWaveCount = 0;     // Scratch-Off Ticket, wave counter
        this.fuzzyBaseMult = 0;       // Fuzzy Dice, Jackpot permanent base multiplier
        this.curryGoatStacks = 0;     // Mini Curry, Greatest Shooter Of All Time
        this.zygardeCellPeak = 0;     // Zygarde Core, Cell Collection (peak fusion-unit count; buff persists)
        this.zygardeEnemyStacks = 0;  // Zygarde Core, Natural Correction (enemies-in-range stacks)
        this.zygardeCorrectionTimer = 0; // Natural Correction lingering timer

        // ICHIGO (Fullbring Bankai / Dual Blade) STATE
        this.ichigoKillStacks = 0;    // Dual Blade, "I will save our Society!"
        this.ichigoKillTimer = 0;
        this.floodPct = 0.025;        // Dual Blade, "Flooding Mind" current %
        this.floodBonusTimer = 0;
        this.floodTickTimer = 1.0;    // per-second DoT tick
        this.myLevelTickTimer = 1.0;  // Fullbring, "My Level!" swarm DoT tick
        this.understoodBuffTimer = 0; // Dual Blade, "Understood Halves" retaliation buff

        if (this.hasEquip(113)) {
            if (this.db.name.includes("Mr. Krabs")) {
                this.passives.push({ type: 'The True Krabby Patty', desc: "Manual Ability (One Use): +25% Global Dmg, +45% Farm Money permanently." });
            } else {
                this.passives.push({ type: 'The Secret Formula', desc: "Manual Ability: Buff a unit +50% Dmg for 10s. 45s CD." });
            }
        }
        if (this.hasEquip(115)) {
            this.passives.push({ type: 'Soul Sell', desc: "Manual Ability: Shatter target for $62 * Cost. Self: Shatter for $6.2k." });
        }
        if (this.hasEquip(123)) { // Angel's Blessing
            this.passives.push({ type: 'Extinguishment', desc: "MANUAL ABILITY: Creates a massive AOE attack at a selected point." });
        }
    }

    static calculateStats(sourceUnit) {
        const db = getUnitDb(sourceUnit.dbId);
        if (!db) {
            console.error("calculateStats failed: No DB entry for", sourceUnit);
            return { dmg: 0, rng: 0, spa: 999, aoeVal: 0 };
        }
        const gradeMod = STAT_GRADES[sourceUnit.grade] || { dmg: 1, rng: 1, spa: 1 };
        // Trait stat mods, a unit can carry multiple traits (double traits, or up to 4 on a fusion
        // of two double-trait units, including DUPLICATES of the same trait).
        // These stack ADDITIVELY, Anime-Last-Stand style: a +200% and a +300% trait give +500%
        // total (not 3x * 4x = +1100%). We sum each trait's delta from 1 and apply it once.
        const traitList = getTraitNames(sourceUnit);
        const traitAdd = { dmg: 0, rng: 0, spa: 0 };
        // critChance/critDamage are additive (not multiplicative like dmg/rng/spa) since
        // critChance starts at 0, a multiplier on zero would always stay zero.
        let critChanceMod = 0;
        let critDamageMod = 0;
        traitList.forEach(t => {
            const ts = (TRAITS[t] && TRAITS[t].stats) || {};
            if (ts.dmg) traitAdd.dmg += ts.dmg - 1;
            if (ts.rng) traitAdd.rng += ts.rng - 1;
            if (ts.spa) traitAdd.spa += ts.spa - 1;
            critChanceMod += (ts.critChance || 0); critDamageMod += (ts.critDamage || 0);
        });
        // Clamped so a pile of negative traits can never zero out or invert a stat (SPA of 0 would
        // mean infinite attack speed).
        const traitMod = {
            dmg: Math.max(0.05, 1 + traitAdd.dmg),
            rng: Math.max(0.05, 1 + traitAdd.rng),
            spa: Math.max(0.05, 1 + traitAdd.spa)
        };

        const levelMult = 1 + ((sourceUnit.level - 1) * 0.01);

        // Ascension stars: each star is +5% Dmg/Range and -5% SPA (max 5 stars)
        const stars = Math.min(5, sourceUnit.stars || 0);
        const starUp = 1 + (stars * 0.05);
        const starSpa = 1 - (stars * 0.05);

        // Ascension+ : all 10 red stars filled grants +35% to all stats (dmg/rng up, spa down)
        const ascPlus = (sourceUnit.redStars || 0) >= 10;
        const apUp = ascPlus ? 1.35 : 1;
        const apSpa = ascPlus ? 0.65 : 1;

        let dmg = (db.stats.dmg || 0) * (gradeMod.dmg || 1) * (traitMod.dmg || 1) * levelMult * starUp * apUp;
        let rng = (db.stats.rng || 0) * (gradeMod.rng || 1) * (traitMod.rng || 1) * levelMult * starUp * apUp;
        let spa = (db.stats.spa || 1) * (gradeMod.spa || 1) * (traitMod.spa || 1) / levelMult * starSpa * apSpa;

        let aoeVal = db.aoeVal || 0; // Fallback to 0 if undefined
        // Base defaults: 0% crit chance, 150% crit damage, a no-op until something grants a bonus.
        // A unit may declare its own base crit on its datasheet (Pocoloco is a natural 100%).
        let critChance = (db.critChance || 0) + critChanceMod;
        let critDamage = (db.critDamage || 1.5) + critDamageMod;
        // Horse Speed, the 4th stat, only meaningful for 'Horse Rider' tagged moving towers.
        let horseSpeed = (db.stats && db.stats.horseSpeed) || 0;
        return { dmg, rng, spa, aoeVal, critChance, critDamage, horseSpeed };
    }

    static getStatsForLevel(sourceUnit, level, pathLevels = null) {
        let { dmg, rng, spa, aoeVal, critChance, critDamage, horseSpeed } = Unit.calculateStats(sourceUnit);
        const db = getUnitDb(sourceUnit.dbId);

        if (!db) {
            console.error("getStatsForLevel failed for an invalid unit:", sourceUnit);
            return { dmg: 0, rng: 0, spa: 999, aoeVal: 0, aoeType: 'None', critChance: 0, critDamage: 1.5 };
        }

        const applyEffects = (eff) => {
            if (!eff) return;
            dmg *= eff.dmg || 1;
            rng *= eff.rng || 1;
            spa *= eff.spa || 1;
            aoeVal *= eff.aoeVal || 1;
            horseSpeed *= eff.horseSpeed || 1;
            critChance += eff.critChance || 0;
            critDamage += eff.critDamage || 0;
        };

        // MULTI-PATH: apply every tier bought across every path (order doesn't matter, all multiplicative).
        if (isMultiPath(db) && Array.isArray(pathLevels)) {
            db.upgradePaths.forEach((path, pIdx) => {
                const tier = pathLevels[pIdx] || 0;
                for (let i = 0; i < tier; i++) applyEffects(path.upgrades[i] && path.upgrades[i].effects);
            });
            return { dmg, rng, spa, aoeVal, aoeType: db.aoe, critChance, critDamage, horseSpeed };
        }

        const upgrades = db.upgrades || UPGRADE_PATH_DEFAULT;
        for (let i = 0; i < level; i++) {
            if (upgrades[i]) applyEffects(upgrades[i].effects);
        }
        return { dmg, rng, spa, aoeVal, aoeType: db.aoe, critChance, critDamage, horseSpeed };
    }

    useAbility(abilityName) {
        const currentCD = this.abilityCooldowns[abilityName] || 0;
        /* A stunned unit cannot start anything, but a toggle that is ALREADY RUNNING can always be
           switched off. Ulquiorra's Hollow Reiatsu stuns him by design while it charges, and
           without this he would have no way to ever let it go. */
        const _tog = TOGGLE_ABILITIES[abilityName];
        const _releasing = !!(_tog && this[_tog.flag]);
        if (currentCD > 0 || (this.isStunned && !_releasing)) return;

        /* A MENU ABILITY on a unit that has spells is the [MAGIC] menu, whatever that unit calls
           it (BASIC [MAGIC], ROYAL [MAGIC], FREEZING [MAGIC]...). Opening it is always free. */
        if (this.db.spells && typeof openSpellMenu === 'function') {
            const p = this.passives.find(x => x.type === abilityName);
            if (p && /menu ability/i.test(p.desc || '')) { openSpellMenu(this); return; }
        }

        // Binding Vow "Silence" seals every OTHER manual ability while it's bound.
        if (abilityName !== 'Binding Vows' && this.hasVowFlag && this.hasVowFlag('sealAbilities')) {
            return showNotification("Sealed by your Vow of Silence, release it to use abilities.", 'error');
        }

        /* ---------- ULQUIORRA ---------- */

        /* HOLLOW REIATSU. First press starts the charge and stuns him where he stands; second
           press lets it go, and how long it was held decides what the next attack is. */
        if (abilityName === 'Hollow Reiatsu') {
            if (!this.hollowCharging) {
                this.hollowCharging = true;
                this.hollowCharge = 0;
                this._hollowShown = -1;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 54, "GATHERING...", "#8e44ad"));
            } else {
                const tier = this.hollowTier();
                this.hollowCharging = false;
                this.isStunned = false; this.stunTimer = 0;
                /* The charge bonus is spent by the shot it bought, so it is folded into the
                   pending modifier rather than left sitting on him. */
                this.pendingAttackMod = {
                    name: tier.name, aoe: tier.aoe, aoeVal: tier.aoeVal,
                    dmgMult: tier.dmgMult, statuses: tier.statuses, oneShot: true
                };
                this.cooldown = 0;   // it fires on the next tick, not after another full wait
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 50, color: tier.color, duration: 0.5 }));
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 60, tier.name.toUpperCase() + "!", tier.color));
            }
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        /* ---------- GRIMMJOW ---------- */

        /* DESGARRON. Not a charge and not a mode you pick: one minute where every part of him is
           turned up, and then three of waiting for it back. */
        if (abilityName === 'Desgarrón') {
            this.abilityCooldowns[abilityName] = DESGARRON.cooldown;
            this.addTimedAttackMod({
                name: "Desgarrón",
                dmgMult: DESGARRON.dmgMult, spaMult: DESGARRON.spaMult, rngMult: DESGARRON.rngMult,
                multiHit: DESGARRON.multiHit, shieldPierce: DESGARRON.shieldPierce,
                addStatuses: [{ type: 'divine_bleed' }]
            }, DESGARRON.duration);
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 60, color: 'rgba(93,173,226,0.6)', duration: 0.6 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 60, "DESGARRÓN!", "#5dade2"));
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        /* ---------- SANS ---------- */

        /* [Resting...]. He can put himself to sleep whenever he likes, but he cannot get up until
           the bar is full, which is the whole point of it. */
        if (abilityName === '[Resting...]') {
            if (this.isResting) {
                const cfg = this.staminaConfig();
                if ((this.stamina || 0) < cfg.max) return showNotification("He's not getting up until he's slept it off.", 'error');
                this.isResting = false;
                return;
            }
            this.startResting("RESTING...");
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        /* ---------- FRISK ---------- */

        /* Any MENU ABILITY on a unit with gearSets opens that unit's loadout menu, whatever it
           calls it: Frisk's [INVENTORY], Alucard's armoury. Alucard's is the one with a cooldown,
           which is charged on the swap rather than on opening the menu. */
        if (this.db.gearSets && typeof openGearMenu === 'function') {
            const _g = this.passives.find(x => x.type === abilityName);
            if (abilityName === '[INVENTORY]' || (_g && /menu ability/i.test(_g.desc || ''))) {
                openGearMenu(this);
                return;
            }
        }

        /* ---------- ICHIGO (VASTOLORDE) ---------- */

        if (abilityName === 'Cero Charge') {
            if (!this.ceroCharging) {
                this.ceroCharging = true;
                this.ceroCharge = 0;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 54, "CHARGING...", "#e74c3c"));
            } else {
                const tier = this.ceroTier();
                this.ceroCharging = false;
                this.isStunned = false; this.stunTimer = 0; this.selfStun = false;

                /* If an Ulquiorra is holding one at the same moment, both of them let go and the
                   pair of them become the clash instead of simply firing. */
                const other = gameEngine.units.find(u => u.active && u.id !== this.id &&
                    u.hollowCharging && /Ulquiorra/.test(u.db.name));
                if (other) {
                    const mine = this.getStats(), theirs = other.getStats();
                    other.hollowCharging = false;
                    other.isStunned = false; other.stunTimer = 0;
                    gameEngine.visualEffects.push(new VisualEffect('circle', { x: (this.x + other.x) / 2, y: (this.y + other.y) / 2, size: 140, color: 'rgba(231,76,60,0.6)', duration: 1.0 }));
                    const fused = gameEngine.performFusion(this, other, 237, () => ({
                        // The Aizen VS Yhwach calculation: both of them added together.
                        dmg: mine.dmg + theirs.dmg,
                        rng: (mine.rng + theirs.rng) / 2,
                        spa: ((mine.spa + theirs.spa) / 2) * 2
                    }));
                    if (fused && typeof playAbilityCutscene === 'function') playAbilityCutscene("Ichigo VS Ulquiorra", "Celestial", fused);
                    return;
                }

                this.pendingAttackMod = {
                    name: tier.name, aoe: tier.aoe, aoeVal: tier.aoeVal,
                    dmgMult: 1 + CLASH_VU.ceroDmgPerSecond * (this.ceroCharge || 0),
                    addStatuses: tier.statuses, oneShot: true
                };
                this.cooldown = 0;
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 60, color: tier.color, duration: 0.5 }));
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 60, tier.name.toUpperCase() + "!", tier.color));
            }
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        /* ---------- MAI ---------- */

        if (abilityName === "Mai's Arsenal" && typeof openArsenalMenu === 'function') {
            openArsenalMenu(this);
            return;
        }

        /* ---------- THE AINZ LINE ---------- */

        if (/Spell Cancel/.test(abilityName)) {
            this.abilityCooldowns[abilityName] = AINZ.spellCancelCooldown;
            this.transformInto("Ainz (Overlord)", { color: 'rgba(22,160,133,0.6)', label: "AINZ (OVERLORD)", color2: "#16a085", cutscene: "Ainz (Overlord)" });
            return;
        }

        if (abilityName === 'Nullification: Emotions') {
            this.emotionsOff = !this.emotionsOff;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, this.emotionsOff ? "NULLIFICATION: EMOTIONS" : "FEELING AGAIN", "#16a085"));
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === 'Preparation Boosting') {
            this.prepBoosting = !this.prepBoosting;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, this.prepBoosting ? "PREPARATION BOOSTING" : "ENOUGH", "#16a085"));
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (/OVERLORD SPELLS/.test(abilityName) && typeof openOverlordMenu === 'function') {
            openOverlordMenu(this);
            return;
        }

        /* ---------- KUROURUSHI ---------- */

        /* CONSUME takes a point on the map rather than a unit, because it can swallow either an
           enemy or an ally and the engine's unit picker only ever offers the second. Whatever is
           under the click wins, and a tower is checked first since it is the smaller target. */
        if (abilityName === 'CONSUME') {
            showNotification("Click something to eat, enemy or ally...", 'info');
            gameEngine.placementCallback = (x, y) => {
                const ally = gameEngine.units.find(u => u.active && u.id !== this.id &&
                    Math.hypot(u.x - x, u.y - y) <= 22 * Math.max(0.5, u.sizeMult || 1));
                if (ally) {
                    if (this.consumeAlly(ally)) this.abilityCooldowns[abilityName] = KURO.consumeCooldown;
                    return;
                }
                let best = null, bestD = 40;
                (gameEngine.enemies || []).forEach(e => {
                    if (!e.active) return;
                    const d = Math.hypot(e.x - x, e.y - y);
                    if (d < bestD) { bestD = d; best = e; }
                });
                if (!best) return showNotification("Nothing there to eat.", 'error');
                if (this.consumeEnemy(best)) this.abilityCooldowns[abilityName] = KURO.consumeCooldown;
            };
            return;
        }

        if (abilityName === '[Blattokinesis]') {
            this.blattokinesis = !this.blattokinesis;
            this.swarmTick = 0;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, this.blattokinesis ? "[BLATTOKINESIS]" : "ENOUGH", "#badc58"));
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === '[PARTHENOGENISIS]') {
            if ((this.growth || 0) < KURO.partheno.stacks) {
                return showNotification("Not enough [GROWTH] yet.", 'error');
            }
            this.abilityCooldowns[abilityName] = KURO.partheno.cooldown;
            this.parthenoWind = KURO.partheno.wind;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 56, "SPLITTING...", "#badc58"));
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        /* ---------- CHROLLO ---------- */

        if (abilityName === 'Strategic Reposition') {
            this.abilityCooldowns[abilityName] = CHROLLO.repositionCooldown;
            showNotification("Pick where Chrollo should stand...", 'info');
            gameEngine.placementCallback = (x, y) => {
                const spot = gameEngine.isValidPlacement(x, y) ? { x, y } : gameEngine.findClosestValidPlacement(x, y, 250);
                if (!spot) return showNotification("He cannot stand there.", 'error');
                this.chrolloWalkTo = spot;
            };
            return;
        }

        if (abilityName === '[STUDY]' && typeof openStudyMenu === 'function') {
            openStudyMenu(this);
            return;
        }

        /* ---------- TOORU ---------- */

        /* PILOT STAND. The Stand goes wherever you point it, and everything it had on the track
           comes up with it. */
        if (/Wonder of you/.test(abilityName)) {
            const stand = gameEngine.units.find(u => u.active && u.id === this.wonderId);
            if (!stand) return showNotification("Wonder of U is not on the field.", 'error');
            this.abilityCooldowns[abilityName] = WONDER_OF_U.pilotStandCooldown;
            showNotification("Pick where Wonder of U should stand...", 'info');
            gameEngine.placementCallback = (x, y) => {
                if (!gameEngine.isValidPlacement(x, y)) return showNotification("It cannot stand there.", 'error');
                const mine = (gameEngine.traps || []).filter(t => t.active && t.owner === stand);
                mine.forEach(t => { t.active = false; });
                stand.calamityOwed = Math.max(1, mine.length);
                stand.calamityTick = 999;             // the next tick is immediate
                stand.dodoDone = false;
                stand.x = x; stand.y = y;
                gameEngine.visualEffects.push(new VisualEffect('circle', { x, y, size: 50, color: 'rgba(127,140,141,0.55)', duration: 0.5 }));
                gameEngine.visualEffects.push(new DamageNumber(x, y - 30, "THE SHIFTING TIDES OF CALAMITY", "#7f8c8d"));
            };
            return;
        }

        /* LOCACACA. One stat up by half, a different one down by half, and you do not get to
           choose which. It stacks, so the fruit is a gamble you keep taking. */
        if (abilityName === 'Locacaca Dealer') {
            showNotification("Select a unit to deal Locacaca to...", 'info');
            gameEngine.targetingAbilityCallback = (target) => {
                if (!target) return;
                this.abilityCooldowns[abilityName] = WONDER_OF_U.locacacaCooldown;
                const stats = ['dmg', 'rng', 'spa'];
                const up = stats[Math.floor(Math.random() * stats.length)];
                const rest = stats.filter(s => s !== up);
                const down = rest[Math.floor(Math.random() * rest.length)];
                // On SPA a NEGATIVE amount is the gift, so the sign is flipped for that stat.
                target.addTimedBuff(up, up === 'spa' ? -WONDER_OF_U.locacacaAmount : WONDER_OF_U.locacacaAmount, Infinity, this);
                target.addTimedBuff(down, down === 'spa' ? WONDER_OF_U.locacacaAmount : -WONDER_OF_U.locacacaAmount, Infinity, this);
                gameEngine.visualEffects.push(new DamageNumber(target.x, target.y - 44, "🍈 +" + up.toUpperCase() + " / -" + down.toUpperCase(), "#2ecc71"));
                showNotification("Locacaca: +50% " + up.toUpperCase() + ", -50% " + down.toUpperCase() + ".", 'success');
            };
            return;
        }

        /* ---------- CID ---------- */

        if (/ATOMIC!/.test(abilityName) && typeof openAtomicMenu === 'function') {
            openAtomicMenu(this);
            return;
        }

        /* ---------- ALUCARD ---------- */

        /* RESTRICTION LEVEL ZERO. Everything he agreed to give up, given back, for as long as he
           holds it. Throwing it resets what a soul is worth and, with a quarter of a bar behind
           it, lets the army out. */
        if (abilityName === 'Restriction Level Zero') {
            this.abilityCooldowns[abilityName] = 5;
            this.levelZero = !this.levelZero;
            if (this.levelZero) {
                this.soulArmy = (this.souls || 0) >= ALUCARD.soulMax * ALUCARD.armyAt;
                this.soulMult = 1;            // the wings are spent
                this.wingsTimer = 0;
                this.grantResurrection('level_zero');   // unlimited, revoked when he lets go
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 90, color: 'rgba(139,0,0,0.6)', duration: 0.8 }));
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 64, this.soulArmy ? "RESTRICTION LEVEL ZERO — [SOUL] ARMY" : "RESTRICTION LEVEL ZERO", "#8b0000"));
            } else {
                this.soulArmy = false;
                this.armyCarry = 0;
                this.revokeResurrection('level_zero');
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 56, "SITUATION B", "#95a5a6"));
            }
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        /* ---------- ULTRON ---------- */

        // "Meant to be new": the Machine menu. Opening it is free; the summons are not.
        if (/Meant to be new/.test(abilityName) && typeof openMachineMenu === 'function') {
            openMachineMenu(this);
            return;
        }

        /* ---------- KRIS ---------- */

        /* [COMMAND]. Hands an ally into the turn order, and an Innocent one into something much
           worse. "The ANGEL" is the reason this is not simply one use: it keeps working until it
           finally lands on an Innocent, and everything handed out before that stays handed out. */
        if (abilityName === '[COMMAND]') {
            if (this.usedAbilities[abilityName]) return showNotification("[COMMAND] has already found its Innocent.", 'error');
            showNotification("Select an ally to [COMMAND]...", 'info');
            gameEngine.targetingAbilityCallback = (targetUnit) => {
                if (!targetUnit || targetUnit.id === this.id) return showNotification("Pick another unit.", 'error');
                targetUnit.turnBasedGranted = true;
                gameEngine.visualEffects.push(new DamageNumber(targetUnit.x, targetUnit.y - 40, "🎲 TURN-BASED", "#5dade2"));
                const innocent = getUnitTags(targetUnit).includes('Innocent');
                /* Noelle is the exception the whole chain is built around: commanding her does not
                   hand her [PROCEED], it hands her the spell she said she didn't know. */
                const weird = targetUnit.passives.some(p => p.type === '"That\'s pretty weird!"');
                if (innocent && weird) {
                    if (!targetUnit.spellsUnlocked) targetUnit.spellsUnlocked = {};
                    targetUnit.spellsUnlocked.SNOWGRAVE = true;
                    gameEngine.visualEffects.push(new DamageNumber(targetUnit.x, targetUnit.y - 52, "❄️ ...", "#74b9ff"));
                    this.usedAbilities[abilityName] = true;
                    this.abilityCooldowns[abilityName] = 30;
                    gameEngine.showUnitControl(this);
                    return;
                }
                if (innocent) {
                    targetUnit.hasExpBar = true;
                    targetUnit.grantPassive({
                        type: "[PROCEED]", desc: "Handed over by Kris' [COMMAND]. This unit has an [EXP] bar of its own and the ability [Another Enemy...]."
                    }, { from: "[COMMAND]", color: '#e74c3c' });
                    targetUnit.grantPassive({
                        type: "[Another Enemy...]", desc: "MANUAL ABILITY: select an ally in range. This unit 'attacks' them for 10x its Damage; if that beats their current Damage they are SHATTERED, and both this unit and Kris level up 10 times."
                    }, { from: "[PROCEED]", color: '#e74c3c' });
                    this.usedAbilities[abilityName] = true;   // the ANGEL has found what it wanted
                    this.krisCommandedId = targetUnit.id;
                }
                this.abilityCooldowns[abilityName] = 30;
                gameEngine.showUnitControl(this);
            };
            gameEngine.hideUnitControl();
            return;
        }

        /* [Another Enemy...]. Turning the party on itself: if the "attack" outdamages the ally, the
           ally is shattered and both this unit and the Kris who commanded it jump ten levels. */
        if (abilityName === '[Another Enemy...]') {
            showNotification("Select an ally in range...", 'info');
            gameEngine.targetingAbilityCallback = (targetUnit) => {
                if (!targetUnit || targetUnit.id === this.id) return showNotification("Pick another unit.", 'error');
                const myStats = this.getStats();
                if (Math.hypot(targetUnit.x - this.x, targetUnit.y - this.y) > myStats.rng) return showNotification("That ally is out of range.", 'error');
                const swing = myStats.dmg * 10;
                if (swing > targetUnit.getStats().dmg) {
                    gameEngine.visualEffects.push(new DamageNumber(targetUnit.x, targetUnit.y - 40, "🔪 " + formatNum(Math.floor(swing)), "#e74c3c"));
                    targetUnit.shatter();
                    this.levelUpTimes(10);
                    gameEngine.units.forEach(u => {
                        if (u.active && u.passives.some(p => p.type === "Leader's SOUL")) u.levelUpTimes(10);
                    });
                } else {
                    gameEngine.visualEffects.push(new DamageNumber(targetUnit.x, targetUnit.y - 40, "TOO STRONG", "#95a5a6"));
                }
                gameEngine.showUnitControl(this);
            };
            gameEngine.hideUnitControl();
            return;
        }

        /* ---------- NINJA MONKEY ---------- */

        // Shadow Clone: a permanent, upgradeable 0/0/0 Ninja Monkey. The cooldown is GLOBAL, so
        // every Ninja Monkey on the field shares it.
        if (abilityName === "Shadow Clones") {
            if (gameEngine.ninjaCloneCD > 0) return showNotification(`Shadow Clone is recharging (${Math.ceil(gameEngine.ninjaCloneCD)}s).`, 'error');
            const spot = gameEngine.findClosestValidPlacement(this.x + 45, this.y, 200);
            if (!spot) return showNotification("No room for a clone nearby.", 'error');
            // A real unit, not a temporary copy: it keeps its own upgrades and can be sold.
            const clone = new Unit(spot.x, spot.y, this.sourceUnit, this.slotIndex);
            clone.level = 0;
            if (Array.isArray(clone.pathLevels)) clone.pathLevels = clone.pathLevels.map(() => 0);
            clone.syncPathPassives();
            gameEngine.units.push(clone);
            if (typeof clone.onPlace === 'function') clone.onPlace();
            gameEngine.ninjaCloneCD = 60;
            this.abilityCooldowns[abilityName] = 60;
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: spot.x, y: spot.y, size: 40, color: 'rgba(155,89,182,0.6)', duration: 0.5 }));
            gameEngine.visualEffects.push(new DamageNumber(spot.x, spot.y - 34, "SHADOW CLONE!", "#9b59b6"));
            gameEngine.renderSlots();
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Bloon Sabotage / Grand Sabotage. The upgrade replaces the weaker one outright, so if a
        // unit has both passives only the stronger ability is offered.
        if (abilityName === "Bloon Sabotage" || abilityName === "Grand Sabotage" || abilityName === "Grand Saboteur") {
            // Grand Saboteur REPLACES Bloon Sabotage, so once it's bought either button fires it.
            const grand = this.passives.some(p => p.type === 'Grand Saboteur');
            if (grand) abilityName = "Grand Sabotage";
            const slow = grand ? 0.75 : 0.50;
            gameEngine.enemies.forEach(e => {
                if (!e.active) return;
                e.applyStatus({ type: 'slow', value: slow, duration: 15 }, this);
                if (grand) e.takeDamage(this.getStats().dmg * 2.0, this, { color: '#9b59b6' });
            });
            if (grand) {
                // Every Ninja Monkey on the field, this one included, hits twice as hard for 15s.
                gameEngine.units.forEach(u => {
                    if (u.active && u.passives.some(p => p.type === 'Monkey')) { u.ninjaRallyMult = 2.0; u.ninjaRallyTimer = 15; }
                });
            }
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 2000, color: grand ? 'rgba(155,89,182,0.30)' : 'rgba(52,152,219,0.22)', duration: 0.6 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, grand ? "GRAND SABOTAGE!" : "SABOTAGE!", grand ? "#9b59b6" : "#3498db"));
            if (grand) gameEngine.ninjaSabotageCD = 60;
            this.abilityCooldowns[abilityName] = grand ? 60 : 30;
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        /* Paragon: with one Tier-5 Ninja Monkey on EACH path out at once, they are all consumed and
           an Ascended Shadow is placed wherever the player clicks. */
        if (abilityName === "Paragon") {
            const ninjas = gameEngine.units.filter(u => u.active && u.passives.some(p => p.type === 'Monkey') && Array.isArray(u.pathLevels));
            const maxed = [0, 1, 2].map(i => ninjas.find(u => (u.pathLevels[i] || 0) >= 5));
            if (maxed.some(u => !u)) {
                return showNotification("Paragon needs a Tier 5 Ninja Monkey on EACH of the three paths, out at the same time.", 'error');
            }
            showNotification("Choose where the Ascended Shadow appears.", 'info');
            gameEngine.placementCallback = (x, y) => {
                const spot = gameEngine.isValidPlacement(x, y) ? { x, y } : gameEngine.findClosestValidPlacement(x, y, 250);
                if (!spot) return showNotification("No room there.", 'error');
                /* A real FUSION of every Ninja Monkey on the field: the Shadow inherits all of
                   their Traits, Equipment and Pets stacked, and its stats are built from theirs. */
                const shadow = gameEngine.performFusionMulti(ninjas, ASCENDED_SHADOW_ID, (all) => {
                    const db = getUnitDb(ASCENDED_SHADOW_ID).stats;
                    return {
                        // Their damage combined, but never worse than the Shadow's own line.
                        dmg: Math.max(db.dmg, all.reduce((a, s) => a + (s.dmg || 0), 0)),
                        spa: Math.min(db.spa, ...all.map(s => s.spa)),   // the fastest of them
                        rng: Math.max(db.rng, ...all.map(s => s.rng))    // the furthest of them
                    };
                }, { x: spot.x, y: spot.y });
                if (!shadow) return;
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: spot.x, y: spot.y, size: 120, color: 'rgba(241,196,15,0.55)', duration: 1.0 }));
                gameEngine.visualEffects.push(new DamageNumber(spot.x, spot.y - 50, "ASCENDED SHADOW", "#f1c40f"));
                if (typeof playAbilityCutscene === 'function') playAbilityCutscene("PARAGON", "Celestial", this);
                gameEngine.renderSlots();
            };
            return;
        }

        // Gappy (Go Beyond), Go Beyond: aim a 30-radius blast at the cursor. Click to fire for 300%
        // current damage, breaking all shields; Bubbled enemies take an extra 2x.
        if (abilityName === "Go Beyond") {
            showNotification("Go Beyond, click a spot to fire!", 'info');
            gameEngine.placementCallback = (x, y) => {
                const dmg = this.getStats().dmg * 3.0;
                gameEngine.enemies.forEach(e => {
                    if (!e.active || Math.hypot(e.x - x, e.y - y) > 30) return;
                    const mult = e.statuses.some(s => s.type === 'bubbled') ? 2.0 : 1.0;
                    e.takeDamage(dmg * mult, this, { color: '#48dbfb', shieldPierce: 999, ignoreShield: true });
                });
                gameEngine.visualEffects.push(new VisualEffect('circle', { x, y, size: 30, color: "rgba(72,219,251,0.55)", duration: 0.5 }));
                gameEngine.visualEffects.push(new DamageNumber(x, y - 40, "GO BEYOND!", "#48dbfb"));
            };
            this.abilityCooldowns[abilityName] = 120;
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Ryu (Dessert), 400 Years of Thirst: fuse with Yuta (True Love) in range → Ryu VS Yuta (Clash)
        if (abilityName === "[400 Years of Thirst]") {
            if (this.usedAbilities[abilityName]) return showNotification("Already used!", 'error');
            const yuta = gameEngine.units.find(u => u.active && u.db.name === "Yuta (True Love)" && Math.hypot(u.x - this.x, u.y - this.y) <= this.getStats().rng);
            if (!yuta) return showNotification("Yuta (True Love) must be in range!", 'error');
            gameEngine.enemies.forEach(e => e.takeDamage(this.getStats().dmg * 2.0, this, { color: '#e91e63', shieldPierce: 999 }));
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 1200, color: "rgba(233,30,99,0.35)", duration: 0.7 }));
            this.usedAbilities[abilityName] = true;
            gameEngine.performFusion(this, yuta, 142);
            return;
        }
        // Ryu (Dessert), Use Every Last Drop: permanent Dessert
        if (abilityName === "[Use Every Last Drop]") {
            if (this.usedAbilities[abilityName]) return showNotification("Already used!", 'error');
            this.dessertPermanent = true; this.dessertActive = true; this.hunger = 100;
            this.usedAbilities[abilityName] = true;
            this.abilityCooldowns[abilityName] = 999999;
            showNotification("Ryu will feast forever!", 'success');
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }
        // Ryu VS Yuta (Clash), Let's End This: shatter self for map-wide nuke
        if (abilityName === "[Let's End This]") {
            gameEngine.enemies.forEach(e => { e.shieldHits = 0; e.takeDamage(this.getStats().dmg * 10.0, this, { color: '#f1c40f', shieldPierce: 999, ignoreShield: true }); });
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 2500, color: "rgba(241,196,15,0.4)", duration: 0.9 }));
            if (typeof playAbilityCutscene === 'function') playAbilityCutscene("Let's End This", "Celestial", this);
            gameEngine.hideUnitControl();
            this.sell(true); // shatter self
            return;
        }

        if (abilityName.includes("Uzumaki")) {
            const stats = this.getStats(true);
            const totalDmg = this.cursesSummoned * stats.dmg;
            
            gameEngine.enemies.forEach(e => {
                e.takeDamage(totalDmg, this, { color: '#8e44ad', shieldPierce: 999 });
            });
            
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 1000, color: "rgba(142, 68, 173, 0.5)", duration: 1.0 }));
            playAbilityCutscene("Uzumaki", this.db.rarity, this);
            showNotification(`Uzumaki dealt ${Math.floor(totalDmg)} DMG!`, "success");

            this.cursesSummoned = 0; 
            this.abilityCooldowns[abilityName] = 60; 
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === "'IDLE TRANSFIGURATION: CULLING GAMES'") {
            const stats = this.getStats();
            const possibleStatuses = ['bleed', 'burn', 'stun', 'freeze', 'slow', 'confused', 'poison'];
            
            gameEngine.units.forEach(u => {
                if (u.id !== this.id && Math.hypot(u.x - this.x, u.y - this.y) <= stats.rng) {
                    const dmgBuff = 0.10 + (Math.random() * 0.40); // 10% to 50%
                    const spaBuff = 0.05 + (Math.random() * 0.20); // 5% to 25% 
                    const rngBuff = 0.20 + (Math.random() * 0.80); // 20% to 100%
                    
                    u.permDmgBoost = (u.permDmgBoost || 1) + dmgBuff;
                    u.tempSpaMod = (u.tempSpaMod || 1) * (1 - spaBuff);
                    u.tempRngMod = (u.tempRngMod || 1) * (1 + rngBuff);
                    
                    const randStatus = possibleStatuses[Math.floor(Math.random() * possibleStatuses.length)];
                    if (!u.cullingGameStatuses) u.cullingGameStatuses = [];
                    u.cullingGameStatuses.push(randStatus);

                    gameEngine.visualEffects.push(new DamageNumber(u.x, u.y - 40, "AWAKENED", "#a29bfe"));
                }
            });

            playAbilityCutscene("Culling Games", "Celestial", this);
            this.abilityCooldowns[abilityName] = 999999;
            
            if (!gameEngine.bannedUnits) gameEngine.bannedUnits = [];
            gameEngine.bannedUnits.push(this.sourceUnit.uid);
            this.sell();
            return;
        }

        if (abilityName === 'Extinguishment') {
            showNotification("Select a location on the map.", 'info');
            gameEngine.placementCallback = (x, y) => {
                const stats = this.getStats();
                const dmg = stats.dmg * 2.0;
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: x, y: y, size: 80, color: "rgba(255, 255, 255, 0.5)", duration: 1.0 }));
                gameEngine.enemies.forEach(e => {
                    if (Math.hypot(e.x - x, e.y - y) <= 80) {
                        if (e.hp / e.maxHp < 0.25) {
                            e.takeDamage(e.hp + 99999, this, {color: '#fff'});
                        } else {
                            e.takeDamage(dmg, this, {shieldPierce: 999, color: '#fff'});
                        }
                    }
                });
            };
            this.abilityCooldowns[abilityName] = 200;
            gameEngine.hideUnitControl();
            return;
        }
        
        // Yuta: Copy
        if (abilityName === "[COPY]") {
            openAbilityChoiceModal(this, "SELECT COPY TECHNIQUE",[
                { label: "None", desc: "No stat changes.", callback: () => { this.yutaCopyMode = 'None'; showNotification("Copy: None"); } },
                { label: "Cursed Speech", desc: "+30% Dmg, -25% Rng, +25% SPA. Inflicts Stun & Slow.", callback: () => { this.yutaCopyMode = 'Cursed Speech'; showNotification("Copy: Cursed Speech"); } },
                { label: "Sky Manipulation", desc: "+20% Dmg, -30% SPA. Inflicts Bleed & Confuse. 10% chance for 2x Dmg.", callback: () => { this.yutaCopyMode = 'Sky Manipulation'; showNotification("Copy: Sky Manipulation"); } },
                { label: "Shrine", desc: "+25% Dmg, -30% Rng, -25% SPA. Inflicts Bleed & Hemorrhage. Deals 10% current HP.", callback: () => { this.yutaCopyMode = 'Shrine'; showNotification("Copy: Shrine"); } },
                { label: "Jacob's Ladder", desc: "+150% Dmg, -50% Rng, +100% SPA. Executes <25% HP, removes shields.", callback: () => { this.yutaCopyMode = "Jacob's Ladder"; showNotification("Copy: Jacob's Ladder"); } }
            ]);
            this.abilityCooldowns[abilityName] = 45;
            return;
        }

        // Yuta: Domain Expansion
        if (abilityName === "Domain Expansion: Authentic Mutual Love") {
            this.yutaDomainActive = true;
            this.yutaDomainTimer = 100;
            this.abilityCooldowns[abilityName] = 250;
            playAbilityCutscene("Authentic Mutual Love", "Celestial", this);
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Rika: Pure Love
        if (abilityName === "[Maximum Output] Pure Love") {
            this.rikaPureLoveReady = true;
            this.abilityCooldowns[abilityName] = 60;
            playAbilityCutscene("Pure Love", "Rare", this);
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Higaruma
        if (abilityName === "Domain Expansion: Deadly Sentencing") {
            showNotification("Select an ally to target...", 'info');
            gameEngine.targetingAbilityCallback = (targetUnit) => {
                if (targetUnit.id === this.id) return showNotification("Cannot target self!", 'error');
                
                // Sukuna Auto-Confess Interaction
                if (targetUnit.db.name === "Sukuna (Heian)") {
                    this.higarumaDomainMode = 'Confess';
                    this.higarumaDomainTimer = 200;
                    this.higarumaTarget = targetUnit;
                    showNotification("Sukuna instantly confessed!", 'error');
                    playAbilityCutscene("Deadly Sentencing", "Celestial", this);
                    gameEngine.hideUnitControl();
                    return;
                }

                openAbilityChoiceModal(this, "SELECT DOMAIN EFFECT",[
                    { label: "Confess", desc: "Higaruma gets Executioner's Sword. Target gets -50% random stat.", callback: () => { this.higarumaDomainMode = 'Confess'; this.higarumaDomainTimer = 200; this.higarumaTarget = targetUnit; } },
                    { label: "Silence", desc: "Higaruma gets Undeniable Evidence. Target has no downsides.", callback: () => { this.higarumaDomainMode = 'Silence'; this.higarumaDomainTimer = 250; this.higarumaTarget = targetUnit; } },
                    { label: "Denial", desc: "Higaruma gets Both. Target gets -80% random stat.", callback: () => { this.higarumaDomainMode = 'Denial'; this.higarumaDomainTimer = 150; this.higarumaTarget = targetUnit; } }
                ]);
            };
            this.abilityCooldowns[abilityName] = 300;
            gameEngine.hideUnitControl(); return;
        }
        // Todo
        if (abilityName === "Rock Throw") {
            showNotification("Click anywhere to place a rock.", 'info');
            gameEngine.placementCallback = (x, y) => {
                if (!gameEngine.todoRocks) gameEngine.todoRocks =[];
                if (gameEngine.todoRocks.length >= 2) gameEngine.todoRocks.shift(); 
                gameEngine.todoRocks.push({x, y});
            };
            gameEngine.hideUnitControl(); return;
        }
        if (abilityName === "BOOGIE WOOGIE") {
            if (!gameEngine.todoRocks || gameEngine.todoRocks.length === 0) return showNotification("No rocks on the map!", 'error');
            const rock = gameEngine.todoRocks[0];
            const tempX = this.x; const tempY = this.y;
            this.x = rock.x; this.y = rock.y; rock.x = tempX; rock.y = tempY;
            this.boogieStacks = Math.min(10, this.boogieStacks + 1); 
            playAbilityCutscene("Boogie Woogie", "Mythic", this); return;
        }
        // Choso
        if (abilityName === "Blood Manipulation") {
            openAbilityChoiceModal(this, "SELECT BLOOD MANIPULATION MODE",[
                { label: "Piercing Blood", desc: "Low Dmg, Fast SPA, Line", callback: () => { this.chosoMode = 'Piercing Blood'; } },
                { label: "Supernova", desc: "High Dmg, Slow SPA, Full AOE", callback: () => { this.chosoMode = 'Supernova'; } },
                { label: "Slicing Exorcism", desc: "Highest Dmg, Slowest SPA, 3x Rng", callback: () => { this.chosoMode = 'Slicing Exorcism'; } },
                { label: "Flowing Red Scale", desc: "Default, debuff immune", callback: () => { this.chosoMode = 'Flowing Red Scale'; } }
            ]);
            this.abilityCooldowns[abilityName] = 15; return;
        }
        if (abilityName === '[Wing King]') {
            this.wingKingActive = true;
            this.abilityCooldowns[abilityName] = 999999;
            playAbilityCutscene("Wing King", "Mythic", this);
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }
        // Kashimo
        if (abilityName === "[MYTHICAL BEAST AMBER]") {
            this.mbaActive = true; this.mbaTimer = 60; this.abilityCooldowns[abilityName] = 999999;
            playAbilityCutscene("Mythical Beast Amber", "Mythic", this); return;
        }
        // Gojo
        if (abilityName === "Chant") {
            this.gojoChants = Math.min(4, this.gojoChants + 1);
            showNotification(`Chants: ${this.gojoChants}/4`, 'info');
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }
        if (abilityName === "Infinite Void") {
            const rng = this.getStats().rng;
            if (this.gojoChants === 1) { 
                gameEngine.enemies.forEach(e => { if (Math.hypot(e.x - this.x, e.y - this.y) <= rng) e.applyStatus({type: 'stun', duration: 10}, this); }); 
            } 
            else if (this.gojoChants === 2) { 
                gameEngine.enemies.forEach(e => { if (Math.hypot(e.x - this.x, e.y - this.y) <= rng) e.applyStatus({type: 'stun', duration: 2.5}, this); }); 
                this.gojoVoidSpaBuffTimer = 2.5; 
            } 
            else if (this.gojoChants >= 3) { 
                this.gojoShrunkDomainTimer = 30; 
                gameEngine.enemies.forEach(e => { if (Math.hypot(e.x - this.x, e.y - this.y) <= (rng * 0.5)) e.applyStatus({type: 'stun', duration: 30}, this); }); 
            }
            this.gojoChants = 0; 
            playAbilityCutscene("Infinite Void", "Ascender", this); 
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }
        if (abilityName === "Purple MAX") {
            if (this.gojoChants === 2) {
                gameEngine.enemies.forEach(e => { if (Math.hypot(e.x - this.x, e.y - this.y) <= this.getStats().rng) e.takeDamage(this.getStats().dmg * 2, this, {color: '#8e44ad'}); });
                this.isStunned = true; this.stunTimer = 5; // self-stun for 5s (counts down in update)
            } else if (this.gojoChants === 4) {
                gameEngine.enemies.forEach(e => { e.takeDamage(this.getStats().dmg * 8.5, this, {color: '#8e44ad'}); e.applyStatus({type: 'stun', duration: 5}, this); });
                this.isStunned = true; this.stunTimer = 10; // self-stun for 10s (counts down in update)

                // "Nine Ropes. Polarized Light.", max Hollow Purple with a Sukuna & a Mahoraga in range
                if (typeof unlockAchievement === 'function') {
                    const rng = this.getStats().rng;
                    const inRange = name => gameEngine.units.some(u => u.active && u.db.name.includes(name) && Math.hypot(u.x - this.x, u.y - this.y) <= rng);
                    if (inRange("Sukuna") && inRange("Mahoraga")) unlockAchievement('ref_nine_ropes');
                }
                
                // Force Sukuna WCS
                gameEngine.units.forEach(u => {
                    if (u.db.name === "Sukuna (Heian)" && u.abilityCooldowns["World Cutting Slash"] <= 0) {
                        u.useAbility("World Cutting Slash");
                    }
                });
            }
            this.gojoChants = 0; 
            playAbilityCutscene("Hollow Purple", "Ascender", this); 
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }
        // Maki
        if (abilityName === "Weapon Swap") {
            openAbilityChoiceModal(this, "SELECT WEAPON",[
                { label: "Split Soul Katana", desc: "Breaks shields, -20% SPA", callback: () => { this.makiForcedWeapon = 'Split Soul Katana'; this.makiForcedWeaponTimer = 30; } },
                { label: "Playful Cloud", desc: "+20% Dmg, +30% Dmg to Bosses", callback: () => { this.makiForcedWeapon = 'Playful Cloud'; this.makiForcedWeaponTimer = 30; } },
                { label: "Dragon-Bone", desc: "Detonates bleed for follow-up damage", callback: () => { this.makiForcedWeapon = 'Dragon-Bone'; this.makiForcedWeaponTimer = 30; } }
            ]);
            // Naoya (Top Speed), "The Dissapointment.": Maki's Weapon Swap permanently buffs her, then shatters him.
            gameEngine.units.filter(u => u.active && u.db.name === "Naoya (Top Speed)").forEach(naoya => {
                this.permDmgBoost = (this.permDmgBoost || 1) * 1.45; // +45% Dmg
                this.makiDisappointmentSpa = (this.makiDisappointmentSpa || 1) * 0.80; // -20% SPA
                this.makiDisappointmentRng = (this.makiDisappointmentRng || 1) * 1.30; // +30% Rng
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "THE DISAPPOINTMENT", "#9b59b6"));
                if (typeof unlockAchievement === 'function') unlockAchievement('ref_gutter');
                naoya.sell(true); // shatter Naoya (Top Speed), triggers "Damn... You..!"
            });
            this.abilityCooldowns[abilityName] = 60; return;
        }

        // Netero: Zero Hand
        if (abilityName === "Zero Hand") {
            this.zeroHandActive = true;
            this.zeroHandTimer = 5;
            this.abilityCooldowns[abilityName] = 999999; // One use
            playAbilityCutscene("Zero Hand", "Celestial", this);
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Netero: Poor Man's Rose
        if (abilityName === "Poor Man's Rose") {
            const stats = this.getStats();
            const dmg = stats.dmg * 10;
            
            gameEngine.enemies.forEach(e => {
                if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) {
                    e.takeDamage(dmg, this, { shieldPierce: 10, color: "#800080" });
                    e.applyStatus({ type: 'poison', duration: 10 }, this);
                }
            });
            
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: stats.rng, color: "#800080", duration: 1.0 }));
            playAbilityCutscene("Poor Man's Rose", "Celestial", this);

            // Trigger Meruem's "Ant King's Demise" if in range
            gameEngine.units.forEach(u => {
                if (u.db.name.includes("Meruem") && u.passives.some(p => p.type === "Ant King's Demise")) {
                    if (Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng) {
                        u.willToFightActive = true;
                        u.willToFightTimer = 15;
                        u.demiseTriggered = true; 
                        showNotification("The King has fallen... WILL TO FIGHT ACTIVATED!", "error");
                    }
                }
            });

            // Shatter Self
            if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
            gameEngine.bannedUnits.push(this.sourceUnit.uid);
            this.sell();
            return;
        }

        // Meruem: Gungi
        if (abilityName === "Gungi") {
            this.gungiActive = !this.gungiActive;
            this.abilityCooldowns[abilityName] = 0.5;
            if (this.gungiActive) {
                showNotification("Gungi: Analyzing...", "info");
            } else {
                showNotification(`Gungi: Attack with +${Math.floor(this.gungiBuff * 100)}% Dmg!`, "success");
            }
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Gon's Rage Ability
        if (abilityName === "'I'll sacrifice everything.'") {
            this.rageActive = true;
            this.abilityCooldowns[abilityName] = 999999; // One use
            playAbilityCutscene("I'll sacrifice everything", "Celestial", this);
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }
        
        // Killua's Wish Girl Ability
        if (abilityName === 'Wish Girl') {
            this.abilityCooldowns[abilityName] = 999999; // One use
            openAbilityChoiceModal(this, "WISH GIRL - SELECT A WISH",[
                {
                    label: "REVIVAL", desc: "Choose a shattered unit to bring back into the fight.",
                    callback: () => gameEngine.handleWishGirl('revival', this)
                },
                {
                    label: "WEALTH", desc: "Sacrifice a farm unit to multiply your current money by 5x.",
                    callback: () => gameEngine.handleWishGirl('wealth', this)
                },
                {
                    label: "POWER", desc: "Sacrifice one unit to permanently boost another's damage by 2.5x.",
                    callback: () => gameEngine.handleWishGirl('power', this)
                }
            ]);
            return;
        }

        // Doodle 'My Imagination!'
        if (abilityName === "'My Imagination!'") {
            const allDoodles = gameEngine.units.filter(u => u.db.name === "The Doodle");
            const isMax = this.level >= getMaxTotalUpgrades(this.db);
            if (!isMax) return showNotification("Unit must be Max Level!", "error");
            if (allDoodles.length < 10) return showNotification("Need 10 Clones first!", "error");

            this.imaginationActive = true;
            gameEngine.units.filter(u => u.isClone && u.db.name === "The Doodle").forEach(u => {
                u.clonesCanSummon = true;
                gameEngine.visualEffects.push(new VisualEffect('circle', {x:u.x, y:u.y, size:40, color:'#000', duration:0.5}));
            });

            this.abilityCooldowns[abilityName] = 999999;
            playAbilityCutscene("Me Hoy Minoy", "Celestial", this);
            showNotification("DOODLE CAP INCREASED TO 30!", "success");
            
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === 'The Secret Formula') {
            showNotification("Select a unit to buff...", 'info');
            gameEngine.targetingAbilityCallback = (targetUnit) => {
                targetUnit.secretFormulaBuff = 0.5;
                targetUnit.secretFormulaTimer = 10;
                this.abilityCooldowns[abilityName] = 45;
                playAbilityCutscene("Secret Formula", "Mythic", this);
                gameEngine.showUnitControl(this);
            };
            gameEngine.hideUnitControl();
            return;
        }

        if (abilityName === 'The True Krabby Patty') {
            gameEngine.truePattyActive = true;
            this.passives = this.passives.filter(p => p.type !== 'The True Krabby Patty'); 
            playAbilityCutscene("True Krabby Patty", "Mythic", this);
            showNotification("Global Damage & Money Buff Active!", "success");
            return;
        }

        if (abilityName === 'Soul Sell') {
            showNotification("Select a unit to Shatter (Sell for 62x Cost)...", 'info');
            gameEngine.targetingAbilityCallback = (targetUnit) => {
                let value = 0;
                if (targetUnit.id === this.id) {
                    value = 6200;
                } else {
                    const totalCost = targetUnit.db.cost + getUpgradeCostSpent(targetUnit.db, targetUnit.level, targetUnit.pathLevels);
                    value = totalCost * 62;
                }
                
                gameEngine.money += value;
                gameEngine.visualEffects.push(new DamageNumber(targetUnit.x, targetUnit.y, `+$${value}`, "#2ecc71"));
                
                if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
                gameEngine.bannedUnits.push(targetUnit.sourceUnit.uid);

                gameEngine.units = gameEngine.units.filter(u => u.id !== targetUnit.id);
                targetUnit.active = false;
                if (gameEngine.selectedUnit === targetUnit) {
                    gameEngine.selectedUnit = null;
                    gameEngine.hideUnitControl();
                }
                // It left the field, which is all Ichigo (Hero)'s crown cares about.
                notifyVastolordeAllies(targetUnit, "an ally's soul was sold");
                gameEngine.renderSlots();
                gameEngine.updateHUD();

                playAbilityCutscene("Soul Sell", "Mythic", this);
            };
            gameEngine.hideUnitControl();
            return;
        }

        if (abilityName === 'Clarinet Practice') {
            this.clarinetUses++;
            const stats = this.getStats();
            const dmgMult = 2.0 * (1 + (0.2 * (this.clarinetUses - 1)));
            const dmg = stats.dmg * dmgMult;
            
            gameEngine.enemies.forEach(e => {
                if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) {
                    e.takeDamage(dmg, this, { color: '#06b2d4' });
                    e.applyStatus({ type: 'bleed', duration: 3 }, this);
                }
            });
            
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: stats.rng, color: "#06b2d4", duration: 0.5 }));
            this.abilityCooldowns[abilityName] = 80;
            playAbilityCutscene("Clarinet Practice", "Mythic", this);
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === '[Holding Back]') {
            this.yujiHoldingBack = !this.yujiHoldingBack;
            this.abilityCooldowns[abilityName] = 0.5;
            if (this.yujiHoldingBack) {
                this.yujiHoldBackStartTime = Date.now();
                showNotification("Yuji is holding back...", "info");
            } else {
                let seconds = (Date.now() - this.yujiHoldBackStartTime) / 1000;
                this.yujiPostHoldBuff = seconds * 0.02;
                this.yujiPostHoldTimer = 120;
                showNotification(`Yuji stopped holding back! +${Math.floor(this.yujiPostHoldBuff * 100)}% DMG for 120s!`, "success");
                playAbilityCutscene("Stopped Holding Back", "Celestial", this);
            }
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === "'You won't die right?'") {
            this.forcedBF = true;
            this.abilityCooldowns[abilityName] = 150;
            playAbilityCutscene("You wont die right", "Celestial", this);
            showNotification("Next attack is a guaranteed Black Flash!", "success");
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === "'DISMANTLE.'") {
            this.yujiDismantleCharge = true;
            this.abilityCooldowns[abilityName] = 300;
            playAbilityCutscene("DISMANTLE", "Celestial", this);
            showNotification("Yuji is preparing DISMANTLE!", "error");
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === 'BINDING VOW: [ENCHAIN]') {
            this.enchainActive = true;
            this.enchainTimer = 30;
            this.abilityCooldowns[abilityName] = 60;
            playAbilityCutscene("Enchain", "Mythic", this);
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === 'Any And All Phenomena') {
            if (!this.mahoragaAdaptationType) {
                // Whichever option is taken, adapting to the world also means adapting to what is
                // hiding in it: camouflage stops working on him from here on.
                const adapt = (type) => {
                    this.mahoragaAdaptationType = type;
                    this.passives = this.passives.filter(p => p.type !== 'Any And All Phenomena');
                    this.camoSightPermanent = true;
                    this.grantPassive({
                        type: "Adapted: Concealment",
                        desc: "Having adapted, this unit can permanently see and target Camouflaged enemies."
                    }, { from: 'Any And All Phenomena', color: '#8e44ad', notify: false });
                };
                openAbilityChoiceModal(this, "CHOOSE ADAPTATION",[
                    { label: "PHYSICAL", desc: "Gain +8% Damage every 8 attacks.", callback: () => adapt('Physical') },
                    { label: "SPECIAL", desc: "Gain +1 Shield Pierce every 8 attacks.", callback: () => adapt('Special') },
                    { label: "DEFENSIVE", desc: "-5% Dmg every 8 attacks. Give removed Dmg to allies.", callback: () => adapt('Defensive') }
                ]);
            }
            return;
        }

        if (abilityName === 'Adapted To Existance') {
            // Mini Mahoraga pet, "With this Treasure...": shatter the target and copy 200% instead of 50%
            const treasure = this.hasPetPassive('with_this_treasure');
            const copyMult = treasure ? 2.0 : 0.5;
            showNotification(treasure ? "Select a unit to consume..." : "Select a unit to adapt to...", 'info');
            gameEngine.targetingAbilityCallback = (targetUnit) => {
                if (targetUnit.id === this.id) return showNotification("Cannot adapt to self!", 'error');

                // Dabura (Lightspeed), Syncro Clash: fuse into Dabura VS Mahoraga instead of copying stats
                if (targetUnit.db.name === "Dabura (Lightspeed)") {
                    const fused = gameEngine.performFusion(this, targetUnit, 145, (statsA, statsB) => ({
                        dmg: (statsA.dmg + statsB.dmg) * 1.5,
                        spa: (statsA.spa + statsB.spa) / 2,
                        rng: statsB.rng * 1.5 // statsB is Dabura (the targeted unit)
                    }));
                    // Eight Handled Sword, inherit both parents' active stat buffs
                    fused.permDmgBoost = (this.permDmgBoost || 1) * (targetUnit.permDmgBoost || 1);
                    fused.tempDmgMod = Math.max(this.tempDmgMod || 1, targetUnit.tempDmgMod || 1);
                    fused.tempSpaMod = Math.min(this.tempSpaMod || 1, targetUnit.tempSpaMod || 1);
                    fused.tempRngMod = Math.max(this.tempRngMod || 1, targetUnit.tempRngMod || 1);
                    return;
                }

                const stats = targetUnit.getStats(true);
                this.adaptedStats.dmg = stats.dmg * copyMult;
                this.adaptedStats.rng = stats.rng * copyMult;
                this.passives = this.passives.filter(p => p.type !== 'Adapted To Existance');
                this.passives.push({ type: 'Adapted (Active)', desc: `Copied ${Math.floor(this.adaptedStats.dmg)} Dmg & ${Math.floor(this.adaptedStats.rng)} Rng.` });
                if (treasure) targetUnit.sell(true); // shatter the consumed unit
                playAbilityCutscene("Adapted", "Celestial", this);
                gameEngine.showUnitControl(this);
            };
            gameEngine.hideUnitControl();
            return;
        }

        if (abilityName === 'Haschwalth') {
            if (this.usedAbilities[abilityName]) return showNotification("Haschwalth already used!", 'error');
            showNotification("Select a unit to tag as Quincy...", 'info');
            gameEngine.targetingAbilityCallback = (targetUnit) => {
                if (targetUnit.id === this.id) return showNotification("Cannot tag self!", 'error');
                this.haschwalthTargetId = targetUnit.id;
                targetUnit.haschwalthControllerId = this.id;
                targetUnit.haschwalthFlatDmgBonus = (targetUnit.haschwalthFlatDmgBonus || 0) + (this.getStats().dmg * 0.20);
                this.usedAbilities[abilityName] = true; // one use only
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: targetUnit.x, y: targetUnit.y, size: 30, color: "#5dade2", duration: 0.6 }));
                showNotification(`${sName(targetUnit.db)} tagged as Quincy, bonded to ${sName(this.db)}!`, 'success');
                playAbilityCutscene("Haschwalth", "Mythic", this);
                gameEngine.showUnitControl(this);
            };
            gameEngine.hideUnitControl();
            return;
        }

        if (abilityName === 'Hadō #99: Goryūtenmetsu') {
            if (this.usedAbilities[abilityName]) return showNotification("Goryūtenmetsu already used!", 'error');
            const stats = this.getStats();
            this.usedAbilities[abilityName] = true;

            // Always summon 5 Reiatsu Dragons first (never on other units or paths).
            const dragonId = 150;
            const dragons = [];
            for (let i = 0; i < 5; i++) {
                const ang = (Math.PI * 2 / 5) * i - Math.PI / 2;
                const px = this.x + Math.cos(ang) * 90;
                const py = this.y + Math.sin(ang) * 90;
                const spot = gameEngine.isValidPlacement(px, py) ? { x: px, y: py } : gameEngine.findClosestValidPlacement(px, py, 220);
                if (!spot) continue;
                const dragonSrc = { dbId: dragonId, uid: `reiatsu_${this.id}_${i}_${Math.random().toString(36).slice(2)}`, level: 0, grade: 'S', trait: null, stars: 0 };
                const dragon = new Unit(spot.x, spot.y, dragonSrc, -1, { summonerId: this.id });
                dragon.reiatsuBase = { dmg: stats.dmg * 0.20, spa: stats.spa * 1.5, rng: stats.rng * 0.75 };
                gameEngine.units.push(dragon);
                if (typeof dragon.onPlace === 'function') dragon.onPlace();
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: spot.x, y: spot.y, size: 40, color: 'rgba(155,89,182,0.6)', duration: 0.5 }));
                dragons.push(dragon);
            }
            playAbilityCutscene("Goryutenmetsu", "Celestial", this);

            // THEN, if Yhwach (Soul King) is in range, fuse, re-parenting the just-summoned dragons
            // to the fused unit so they survive (Aizen VS Yhwach feeds on them via Immortal VS Almighty).
            const yhwach = gameEngine.units.find(u => u.active && u.db.name === "Yhwach (Soul King)" && Math.hypot(u.x - this.x, u.y - this.y) <= stats.rng);
            if (yhwach) {
                const fused = gameEngine.performFusion(this, yhwach, 151, (statsA, statsB) => ({
                    dmg: (statsA.dmg + statsB.dmg) / 2,
                    spa: (statsA.spa + statsB.spa) / 2,
                    rng: Math.max(statsA.rng, statsB.rng)
                }));
                if (fused) dragons.forEach(d => { d.summonerId = fused.id; });
                return;
            }
            showNotification(`Goryūtenmetsu! Summoned ${dragons.length} Reiatsu Dragon${dragons.length === 1 ? '' : 's'}!`, 'success');
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === 'Sudden Technique Mastery') {
            openAbilityChoiceModal(this, "CHOOSE MASTERY",[
                { label: "TECHNIQUE", desc: "SPA Cap becomes 0.1s.", callback: () => { this.daburaCapOverride = true; this.passives = this.passives.filter(p => p.type !== 'Sudden Technique Mastery'); }},
                { label: "REVERSAL", desc: "Switch to Damage Stacking (Dark).", callback: () => { this.daburaMode = 'Dark'; this.passives = this.passives.filter(p => p.type !== 'Sudden Technique Mastery'); const lightP = this.passives.find(p => p.type.includes('LIGHT')); if(lightP) { lightP.type = 'DARK & [---]'; lightP.desc = "+5% Dmg per attack (Cap 25)."; } }}
            ]);
            return;
        }

        if (abilityName === 'Final Getsuga') {
            this.mugetsuUsed = true;
            const stats = this.getStats();
            const hasAizen = gameEngine.units.some(u => u.db.name === "Aizen (Hogyoku)" && Math.hypot(u.x - this.x, u.y - this.y) <= stats.rng);
            const mult = hasAizen ? 10 : 2.5;
            const targets = gameEngine.enemies.filter(e => Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng);
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: stats.rng, color: "#000", duration: 0.5 }));
            targets.forEach(e => e.takeDamage(stats.dmg * mult, this, { color: '#000' }));
            if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
            gameEngine.bannedUnits.push(this.sourceUnit.uid);
            this.sell();
            return;
        }

        if (abilityName === 'Self Embodiment Of Perfection' || abilityName === '[Self Embodiment Of Perfection]') {
            this.perfectionActive = true;
            this.perfectionTimer = 15;
            this.abilityCooldowns[abilityName] = 75;
            playAbilityCutscene("Domain Expansion", "Mythic", this);
            return;
        }

        if (abilityName === 'Realm Manipulation') {
            this.mahitoRealmManipulationActive = true;
            this.mahitoRealmManipulationTimer = 25;
            this.abilityCooldowns[abilityName] = 175;
            
            // Instantly inflict 4 stacks on all enemies
            gameEngine.enemies.forEach(e => {
                let trans = e.statuses.find(s => s.type === 'transfiguration');
                if (trans) {
                    trans.stacks = (trans.stacks || 1) + 4;
                } else {
                    e.statuses.push({ type: 'transfiguration', duration: 999999, originalDuration: 999999, stacks: 4, appliedBy: this });
                }
                gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 30, "+4 Stacks!", "#a29bfe"));
            });

            playAbilityCutscene("Realm Manipulation", "Celestial", this);
            showNotification("Mahito's Realm Manipulation active for 25s!", "error");
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === 'True Soul') {
            this.trueSoulActive = true;
            this.trueSoulTimer = 60;
            this.abilityCooldowns[abilityName] = 999999;
            playAbilityCutscene("True Soul", "Celestial", this);
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === 'Binding Vows') {
            // Toggle ability, opens the contract sheet; vows are bound/released freely from there.
            openVowModal(this);
            return;
        }

        // Diego "The World!", Timestop EVERY enemy on the map for 5s. Immunity cannot stop it.
        // The damage-holding behaviour lives in "High Voltage", not here.
        if (abilityName === 'The World!') {
            playAbilityCutscene("The World!", this.db.rarity, this);
            gameEngine.enemies.forEach(e => {
                if (!e.active) return;
                applyTimestop(e, 5, this);
            });
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 2000, color: "rgba(255,255,255,0.22)", duration: 0.9 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "TOKI WO TOMARE!", "#ffffff"));
            this.abilityCooldowns[abilityName] = 60;
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Funny "Alternate Timelines", he steps sideways into another world and the one
        // he leaves behind keeps fighting for 30 seconds.
        if (abilityName === 'Alternate Timelines') {
            if (this.loveTrainTimer > 0) return showNotification("Love Train is running. No clones.", 'error');
            showNotification("Choose where the President walks...", 'info');
            gameEngine.placementCallback = (x, y) => {
                const oldX = this.x, oldY = this.y;
                this.x = x; this.y = y;
                gameEngine.spawnFunnyClone(this, oldX, oldY, true);
                gameEngine.visualEffects.push(new VisualEffect('circle', { x, y, size: 44, color: 'rgba(255,255,255,0.5)', duration: 0.5 }));
            };
            this.abilityCooldowns[abilityName] = 60;
            return;
        }

        // Funny "Love Train!", untouchable, and every clone is wiped the instant it starts.
        if (abilityName === 'Love Train!') {
            if (this.level < (this.db.upgrades || []).length) return showNotification("Requires MAX upgrade.", 'error');
            gameEngine.units.forEach(c => {
                if (c.active && c.funnyRole && c.summonerId === this.id) {
                    gameEngine.visualEffects.push(new DamageNumber(c.x, c.y - 30, "erased", "#888"));
                    c.active = false;
                }
            });
            this.loveTrainTimer = 60;
            this.statuses = []; this.isStunned = false; this.stunTimer = 0;
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 90, color: 'rgba(241,196,15,0.4)', duration: 1.0 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "LOVE TRAIN!", "#f1c40f"));
            this.abilityCooldowns[abilityName] = 120;
            return;
        }

        // Funny "The Menger Sponge Rule", one use, ever. Two of the same cannot coexist.
        if (abilityName === 'The Menger Sponge Rule') {
            if (this.level < (this.db.upgrades || []).length) return showNotification("Requires MAX upgrade.", 'error');
            if (this.mengerUsed) return showNotification("The rule only holds once.", 'error');
            showNotification("Select the unit to duplicate...", 'info');
            gameEngine.targetingAbilityCallback = (target) => {
                if (!target || !target.active || target.id === this.id) return;
                const twin = new Unit(this.x, this.y, target.sourceUnit, target.slotIndex, {
                    isClone: true, summonerId: this.id, level: target.level, pathLevels: target.pathLevels
                });
                twin.mengerTarget = target.id;
                twin.mengerSpeed = 14;
                gameEngine.units.push(twin);
                twin.onPlace();
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "THE MENGER SPONGE RULE", "#fff"));
                this.mengerUsed = true;
            };
            this.abilityCooldowns[abilityName] = 99999;
            return;
        }

        /* Hyper Trait "Illusionary": the unit can be placed a second time. It pays its normal
           placement cost again and simply appears at the new spot, keeping every buff and upgrade. */
        if (abilityName === 'Second Placement') {
            const cost = Math.floor((this.db.cost || 0) * this.costMult());
            if (gameEngine.money < cost) return showNotification(`Need $${formatNum(cost)} to place again.`, 'error');
            showNotification("Pick a new spot...", 'info');
            gameEngine.placementCallback = (x, y) => {
                if (!gameEngine.isValidPlacement(x, y)) {
                    const spot = gameEngine.findClosestValidPlacement(x, y, 250);
                    if (!spot) return showNotification("No room there.", 'error');
                    x = spot.x; y = spot.y;
                }
                gameEngine.money -= cost;
                this.x = x; this.y = y;
                this.homeX = x; this.homeY = y;   // Horse Riders re-anchor their circuit node too
                gameEngine.visualEffects.push(new VisualEffect('circle', { x, y, size: 45, color: 'rgba(155,89,182,0.6)', duration: 0.6 }));
                gameEngine.visualEffects.push(new DamageNumber(x, y - 40, "SECOND PLACEMENT", "#9b59b6"));
                gameEngine.updateHUD();
            };
            this.abilityCooldowns[abilityName] = 1;
            return;
        }

        /* ================= WILD WEST & PILLAR MEN ABILITIES ================= */

        // Cowboy Hat, "I Tip My Hat To You": hold fire and bank Range/Damage while bowing.
        if (abilityName === '"I Tip My Hat To You"') {
            this.hatTipActive = !this.hatTipActive;
            this.abilityCooldowns[abilityName] = 0.5;
            if (this.hatTipActive) { this.hatTipTick = 0; showNotification("Tipping the hat...", "info"); }
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Esidisi (Blaze Pillar), Giant Cartwheel Prison: half the Damage, but nothing escapes.
        if (abilityName === 'Giant Cartwheel Prison') {
            this.cartwheelActive = !this.cartwheelActive;
            this.abilityCooldowns[abilityName] = 0.5;
            showNotification(this.cartwheelActive ? "The prison closes!" : "The prison opens.", this.cartwheelActive ? "info" : "success");
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Stone Pillar, Stone Masks: one use, ever. Hands [Vampiric] to a unit of your choosing.
        if (abilityName === 'Stone Masks') {
            if (this.usedAbilities[abilityName]) return showNotification("The masks are spent.", 'error');
            showNotification("Select a unit to wear a Stone Mask...", 'info');
            gameEngine.targetingAbilityCallback = (targetUnit) => {
                if (!targetUnit || !targetUnit.active) return;
                const granted = targetUnit.grantPassive({
                    type: "[Vampiric]",
                    desc: "Granted by the Stone Masks. This unit gains the 'Vampire' tag, gains +5% Damage for every Bleeding enemy in its range, and its attacks now also inflict Bleed. If it already inflicted Bleed, it inflicts Hemorrhage instead."
                }, { from: 'Stone Masks', color: '#922b21' });
                if (!granted) return showNotification("That unit is already Vampiric.", 'error');
                targetUnit.extraTags = (targetUnit.extraTags || []).concat('Vampire');
                this.usedAbilities[abilityName] = true;
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: targetUnit.x, y: targetUnit.y, size: 40, color: 'rgba(146,43,33,0.7)', duration: 0.7 }));
                playAbilityCutscene("Stone Mask", "Mythic", this);
                gameEngine.showUnitControl(this);
            };
            gameEngine.hideUnitControl();
            return;
        }

        // Wamuu (Wind Pillar), Divine Sandstorm: a DMG/Tick Trap dropped wherever you click.
        if (abilityName === 'Divine Sandstorm') {
            showNotification("Pick a spot for the sandstorm...", 'info');
            gameEngine.placementCallback = (x, y) => {
                if (!gameEngine.traps) gameEngine.traps = [];
                gameEngine.traps.push(new Trap(x, y, {
                    mode: 'tick',
                    radius: 300,
                    owner: this,
                    lifetime: 15,
                    tickInterval: 1.0,
                    color: '#d68910',
                    // Reads live, so buffing Wamuu mid-storm strengthens the storm.
                    damageFn: (u) => (u ? u.getStats().dmg : 0) * 0.15
                }));
                gameEngine.visualEffects.push(new DamageNumber(x, y - 40, "DIVINE SANDSTORM", "#d68910"));
            };
            this.abilityCooldowns[abilityName] = 120;
            return;
        }

        // Wamuu (Wind Pillar), Final Mode: ramp to +200% Damage, then go out with it.
        if (abilityName === 'Final Mode') {
            if (this.usedAbilities[abilityName]) return showNotification("Final Mode is already burning.", 'error');
            this.usedAbilities[abilityName] = true;
            this.finalModeActive = true;
            this.finalModeDmg = 0;
            playAbilityCutscene("Final Mode", "Mythic", this);
            showNotification("Wamuu enters FINAL MODE. There is no way back.", "success");
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Esidisi (Blaze Pillar), Boiling Blood Detonation: 10s of charging, one blast, then gone.
        if (abilityName === 'Boiling Blood Detonation') {
            if (this.usedAbilities[abilityName]) return showNotification("The blood is already boiling.", 'error');
            this.usedAbilities[abilityName] = true;
            this.detonationActive = true;
            this.detonationDmg = 0; this.detonationRng = 0; this.detonationTimer = 10;
            playAbilityCutscene("Boiling Blood Detonation", "Mythic", this);
            showNotification("Esidisi begins to boil over...", "success");
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Kars (Perfect Lifeform), [Metamorphosis]: he simply gets bigger, and hits harder for it.
        if (abilityName === '[Metamorphosis]') {
            this.metamorphosisTimer = 25;
            this.sizeMult = (this.db.size || 1) * 2;   // UNIT SIZE is visual only
            this.abilityCooldowns[abilityName] = 60;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "METAMORPHOSIS!", "#27ae60"));
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Ichigo (Hero) Vastolorde, Cero Beam: a toggle. On, he holds fire and charges; off, it all goes out.
        if (abilityName === 'Cero Beam') {
            if (!this.ceroBeamCharging) {
                this.ceroBeamCharging = true; this.ceroCharge = 0;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, "CERO BEAM, CHARGING", "#e74c3c"));
            } else {
                this.ceroBeamCharging = false;
                const stats = this.getStats();                            // carries the whole charge
                const target = gameEngine.enemies
                    .filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng && canUnitTarget(this, e, stats.rng))
                    .sort((a, b) => b.distTraveled - a.distTraveled)[0];
                if (target) {
                    this._ceroFiring = true;
                    this.attack(target, gameEngine.enemies, stats);
                    this._ceroFiring = false;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 60, `CERO BEAM! +${Math.round(this.ceroCharge * 200)}%`, "#e74c3c"));
                } else showNotification("Cero Beam, nothing in range to fire at.", 'info');
                this.ceroCharge = 0;
            }
            this.abilityCooldowns[abilityName] = 1;
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Johnny "Herbal Tea Time", a toggle: he stops firing, sheds debuffs, spins up faster.
        if (abilityName === 'Herbal Tea Time') {
            this.herbalTeaActive = !this.herbalTeaActive;
            if (this.herbalTeaActive) {
                this.statuses = [];                      // strip debuffs on entry
                this.isStunned = false; this.stunTimer = 0;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, "HERBAL TEA TIME", "#2ecc71"));
            }
            this.abilityCooldowns[abilityName] = 1;
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        // Tusk (Act 3) "Do Not Hesitate", relocate Johnny's home node on the circuit.
        if (abilityName === '"Do Not Hesitate"') {
            const owner = gameEngine.units.find(u => u.active && u.id === this.summonerId) || this;
            showNotification("Pick a new spot for Johnny...", 'info');
            gameEngine.placementCallback = (x, y) => {
                owner.homeX = x; owner.homeY = y; owner.x = x; owner.y = y;
                gameEngine.visualEffects.push(new VisualEffect('circle', { x, y, size: 50, color: 'rgba(212,175,55,0.55)', duration: 0.6 }));
                gameEngine.visualEffects.push(new DamageNumber(x, y - 40, "DO NOT HESITATE", "#d4af37"));
                // Stepping through Tusk's wormhole is what "If You Are Unsure..." rewards.
                if (owner.passives.some(p => p.type === '"If You Are Unsure..."')) {
                    owner.wormholeTimer = 20;
                    gameEngine.visualEffects.push(new DamageNumber(x, y - 56, "IF YOU ARE UNSURE...", "#9b59b6"));
                }
                if (typeof trackQuestProgress === 'function') trackQuestProgress('JOHNNY_WORMHOLE', {});
            };
            this.abilityCooldowns[abilityName] = 45;
            return;
        }

        // Diego "Scary Monsters!", 30s transformation.
        if (abilityName === 'Scary Monsters!') {
            playAbilityCutscene("Scary Monsters!", this.db.rarity, this);
            this.scaryFormTimer = 30;
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 90, color: "rgba(39,174,96,0.5)", duration: 0.8 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "SCARY MONSTERS!", "#27ae60"));
            this.abilityCooldowns[abilityName] = 60;
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        if (abilityName === 'World Cutting Slash') {
            if (this.worldSlashUsed) return showNotification("Already used World Cutting Slash!", 'error');
            if (this.bindingVowStacks < 3) return showNotification(`Need 3 Binding Vows (Current: ${this.bindingVowStacks})`, 'error');

            this.worldSlashActive = true;
            this.worldSlashTimer = 5;
            this.abilityCooldowns[abilityName] = 999999;
            if (typeof unlockAchievement === 'function' && gameEngine.units.some(u => u.active && u.db.name === "Gojo (Strongest)")) unlockAchievement('ref_magnificent');
            playAbilityCutscene("World Cutting Slash", "Celestial", this);
            
            const gojo = gameEngine.units.find(u => u.db.name === "Gojo (Strongest)");
            if (gojo) {
                this.permDmgBoost = (this.permDmgBoost || 1) + 0.30;
                this.tempSpaMod = (this.tempSpaMod || 1) * 0.70; 
                this.tempRngMod = (this.tempRngMod || 1) * 1.30;
                if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
                gameEngine.bannedUnits.push(gojo.sourceUnit.uid);
                gojo.sell(true); 
                showNotification("Gojo won.", "error");
            }
            return;
        }

        if (abilityName === "'Dodge this...'") {
            if (this.bindingVowStacks < 4) return showNotification(`Need 4 Binding Vows (Current: ${this.bindingVowStacks})`, 'error');
            
            const stats = this.getStats(true);
            gameEngine.enemies.forEach(e => {
                e.takeDamage(stats.dmg * 3.0, this, {color: '#8b0000'});
                e.applyStatus({type: 'bleed', duration: 5}, this);
            });
            
            gameEngine.units.forEach(u => {
                if (u.id !== this.id) {
                    u.isStunned = true;
                    u.stunTimer = 5;
                }
                if (u.db.name === "Kashimo (Mythical Beast Amber)") {
                    if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
                    gameEngine.bannedUnits.push(u.sourceUnit.uid);
                    u.sell(true);
                }
            });

            this.abilityCooldowns[abilityName] = 999999; 
            playAbilityCutscene("Dodge this", "Celestial", this);
            return;
        }

        if (abilityName === 'Incomplete Shrine') {
            this.incompleteShrineActive = true;
            this.incompleteShrineTimer = 30;
            this.shrineTickTimer = 0;
            this.abilityCooldowns[abilityName] = 90;
            playAbilityCutscene("Malevolent Shrine", "Celestial", this);
            
            const gojo = gameEngine.units.find(u => u.db.name === "Gojo (Strongest)");
            if (gojo) {
                gojo.gojoChants = 3;
                gojo.useAbility("Infinite Void");
                gojo.triggerGojoTaunt();
                showNotification("DOMAIN CLASH!", "error");
            }
            return;
        }

        if (abilityName === "‘Taunt’") {
            this.triggerGojoTaunt();
            this.abilityCooldowns[abilityName] = 15;
            if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return;
        }

        const ability = this.passives.find(p => p.type === abilityName);
        const displayName = ability ? ability.type : "Technique";
        playAbilityCutscene(displayName, this.db.rarity, this);

        let dur = 15;
        if (this.db.name === "Jotaro (SP:World)" && this.db.rarity === "Mythic") dur = 3;
        
        const rng = this.getStats().rng;
        gameEngine.enemies.forEach(e => {
            if (Math.hypot(e.x - this.x, e.y - this.y) <= rng) e.applyStatus({ type: 'freeze', duration: dur }, this);
        });
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: rng, color: "rgba(0, 255, 255, 0.2)", duration: 1.0 }));
        
        this.abilityCooldowns[abilityName] = (this.db.name === "Jotaro (SP:World)" && this.db.rarity === "Mythic") ? 30 : 60;

        if(gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
    }

    attack(target, allEnemies, stats) {
        // Lofi Girl's Cat, Chilling Music: idle time before this attack (timeSinceLastAttack is reset below)
        const preAttackIdle = this.timeSinceLastAttack;
        // --- GETO / KENJAKU SUMMONER LOGIC ---
        if (this.passives.some(p => p.type === 'Summoner')) {
            let curses = this.passives.some(p => p.type === 'Curse Manipulation') ? 3 : 0;
            let dragons = this.passives.some(p => p.type === 'Curse Manipulation: Rainbow Dragon') ? 1 : 0;

            if (gameEngine.paths) {
                gameEngine.paths.forEach(path => {
                    const endIdx = path.length - 1;
                    
                    // Spawn Grade 1 Curses
                    for(let i = 0; i < curses; i++) {
                        setTimeout(() => {
                            if (!this.active) return;
                            gameEngine.pathSummons.push(new PathSummon(path, endIdx, stats.dmg * 0.85, stats.dmg * 0.85, "#2c3e50", this.id, 12));
                        }, i * 200);
                    }
                    this.cursesSummoned += curses;

                    // Spawn Rainbow Dragon
                    for(let i = 0; i < dragons; i++) {
                        setTimeout(() => {
                            if (!this.active) return;
                            gameEngine.pathSummons.push(new PathSummon(path, endIdx, stats.dmg * 1.25, stats.dmg * 1.25, "#8e44ad", this.id, 20));
                        }, 600 + (i * 200));
                    }
                    this.cursesSummoned += dragons;
                });
            }
            
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 40, color: "#8e44ad", duration: 0.5 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 30, "SUMMON", "#8e44ad"));
            this.timeSinceLastAttack = 0;
            return; // Skip normal attack logic
        }
        // MERUEM "The King of Ants" Check
        if (this.passives.some(p => p.type === "The King of Ants") && Math.random() < 0.25) {
            const hp = stats.dmg * 2.5;
            if (gameEngine.paths) {
                gameEngine.paths.forEach(path => {
                    const endIdx = path.length - 1;
                    gameEngine.pathSummons.push(new PathSummon(path, endIdx, hp, hp, "#4b0082"));
                });
            }
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 30, color: "#4b0082", duration: 0.5 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 30, "SUMMON", "#4b0082"));
            this.timeSinceLastAttack = 0; 
            return; 
        }

        // Toggles that mean "hold your fire while this is on".
        if (this.isResting) return;           // Sans, [Resting...]
        if (this.hatTipActive) return;        // Cowboy Hat, "I Tip My Hat To You"
        if (this.detonationActive) return;    // Esidisi, Boiling Blood Detonation is charging
        if (this.karsCharging) return;        // reserved for charge-up transformations

        // KUROURUSHI is busy: splitting in two, or building swarms instead of fighting.
        if (this.parthenoWind > 0 || this.blattokinesis) return;
        // AINZ is busy: raising the dead, or holding the whole map still.
        if (this.undeadTimer > 0 || this.timeStopTimer > 0) return;

        /* CID, "He who lurks in the shadows in order to hunt the shadows." He does not start
           fights, he finishes them. Something in Range has to be Stunned, held, or have just had
           a status run out. "Is this going to take long?" is the patience running out instead,
           and that one covers the whole map. */
        if (this.passives.some(p => /lurks in the shadows/.test(p.type))) {
            if (this.timeSinceLastAttack >= CID.forceAfter) {
                this.pendingAttackMod = { name: "Is this going to take long?", aoe: 'Full', aoeVal: 0, oneShot: true };
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 52, "IS THIS GOING TO TAKE LONG?", "#5d3fd3"));
            } else if (!this.cidOpening(allEnemies)) {
                return;   // the clock keeps running, he simply does not swing
            }
        }

        /* CID, "Once you decide where you're standing is the peak, you stop moving." While
           somebody near him is hitting harder he refuses to attack at all and climbs instead. */
        if (this.cidClimbing) return;

        /* ALUCARD, "The Bird of Hermes is my name." More often than not he simply does not, and
           the swing he holds back becomes one that covers the whole map. Level Zero switches this
           off, which is the point of it. */
        if (!this.levelZero && this.passives.some(p => /Bird of Hermes/.test(p.type))) {
            if (!this.birdHeld && Math.random() < ALUCARD.birdChance) {
                this.birdHeld = true;
                this.timeSinceLastAttack = 0;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "the bird of hermes...", "#8b0000"));
                return;
            }
            if (this.birdHeld) {
                this.birdHeld = false;
                this.pendingAttackMod = { name: "Eating my wings", aoe: 'Full', aoeVal: 0, oneShot: true };
                this.soulMult = (this.soulMult || 1) * 2;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 58, "EATING MY WINGS TO MAKE ME TAME", "#8b0000"));
            }
        }

        /* JUNPEI, Forcefully Obtained Cursed Technique. One swing in ten comes apart, and the
           next one that lands carries Decay for it. The swing is spent either way. */
        if (this.passives.some(p => p.type === 'Forcefully Obtained Cursed Technique')) {
            if (Math.random() < JUNPEI.missChance) {
                this.junpeiDecayNext = true;
                this.timeSinceLastAttack = 0;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 44, "MISSED", "#95a5a6"));
                return;
            }
            if (this.junpeiDecayNext) {
                this.junpeiDecayNext = false;
                this.pendingAttackMod = { name: "Decay", addStatuses: [{ type: 'decay' }], oneShot: true };
            }
        }

        /* MINDLESS. A husk waits for something else to go first and can never lead. Returning
           without clearing the clock leaves it ready, so it swings the moment an ally does. */
        if (this.passives.some(p => p.type === 'Mindless')) {
            if (!this.mindlessReady) return;
            this.mindlessReady = false;
        }
        /* A BROKEN MACHINE. A quarter of Ultron's swings come apart in his hands and leave him
           standing there for three seconds. The swing is spent either way, and the stun is his
           own, so Hive Mind does not get to hand it to a husk. */
        if (this.passives.some(p => p.type === 'A Broken Machine') && Math.random() < ULTRON.missChance) {
            this.isStunned = true;
            this.stunTimer = ULTRON.missStun;
            this.selfStun = true;
            this.timeSinceLastAttack = 0;
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 32, color: 'rgba(231,76,60,0.45)', duration: 0.3 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "MISFIRE", "#e74c3c"));
            return;
        }

        // MONKEY: throws projectiles instead of striking an area (see Projectile).
        if (this.db.projectile) { this.fireProjectiles(target, stats); return; }
        if (this.ceroBeamCharging && !this._ceroFiring) return;   // Ichigo (Hero), Cero Beam is charging

        // JOHNNY, his SPIN bar is ammunition. No spin, no shot.
        if (this.db.spinBar && this.db.spinBar.costPerAttack) {
            if (this.herbalTeaActive) return;                       // Herbal Tea Time: he holds fire
            if ((this.spin || 0) < this.db.spinBar.costPerAttack) return;
            this.spin -= this.db.spinBar.costPerAttack;
            /* "Overuse": the shot that leaves him unable to fire again. Regen tops the bar up at
               the start of every tick, so a literal "spin is 0" check never lands. */
            if (this.spin < this.db.spinBar.costPerAttack && !(this.overuseTimer > 0) && this.passives.some(p => p.type === "Overuse")) {
                this.overuseTimer = 3;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 44, "OVERUSE!", "#e74c3c"));
            }
        }
        /* Sans pays for the swing before he takes it, and the cycle moves on after it. The
           step is already baked into 'stats' by now, so advancing here hits the NEXT swing. */
        const _step = this.currentCycleStep();
        if (_step) {
            if (_step.stm) this.spendStamina(_step.stm);
            this.advanceCycle();
            if (this.isResting) return;   // that swing was the one that put him to sleep
        }

        /* TENSION: a costed spell is paid for on EVERY attack made with it. Running dry drops the
           unit back to [ATTACK] rather than letting it keep casting free, and because that changes
           the attack's shape the stats for this swing are recomputed before it lands. */
        if (this.db.spells) {
            const spell = this.currentSpell();
            if (spell && (spell.stopsAttacking || spell.supportMode)) { this.timeSinceLastAttack = 0; return; }
            /* [BESTBUDDY]'s Spade Storm: the attack is spent throwing a trap onto the track
               instead of swinging, which is why it sits here rather than in the attack proper. */
            if (spell && spell.trackTrap) {
                this.dropSpellTrap(stats, spell.trackTrap);
                this.timeSinceLastAttack = 0;
                return;
            }
            if (this.payTensionCost()) stats = this.getStats();
        }

        // Units flagged noAttack never fire (Johnny base, Tusk 1-3). A D4C clone is exempt: it is a
        // different Funny from a different world, and it shoots regardless of what its sheet says.
        if (this.db.noAttack && !this.funnyRole) { this.timeSinceLastAttack = 0; return; }

        // Universal Differences: each role rewrites how this clone's shot lands.
        if (this.funnyRole) {
            if (this.funnyRole === "Bomber") {
                stats = Object.assign({}, stats, { aoeType: "Full", aoeVal: 0 });
                this.detonateFunnyStatuses = true;
            } else if (this.funnyRole === "Gunsman") {
                stats = Object.assign({}, stats, { aoeType: "Line", aoeVal: 50 });
            }
        }

        /* [Flaming Prince]. A spell with a 'zone' leaves a tick-damage field where the attack
           landed, sized to the attack itself. Only while the passive that unlocks it is present,
           so stepping out of the Dark Fountain puts the fire out. */
        const _zone = this.db.spells && this.currentSpell() && this.currentSpell().zone;
        if (_zone && this.passives.some(p => p.type === '[Flaming Prince]') && gameEngine && gameEngine.traps) {
            gameEngine.traps.push(new Trap(target.x, target.y, {
                mode: 'tick', radius: stats.aoeVal || 40, damage: stats.dmg * _zone.pctDmg,
                tickInterval: _zone.tickInterval || 1, lifetime: _zone.lifetime || 5,
                status: _zone.status ? { type: _zone.status } : null,
                owner: this, color: '#e67e22', label: 'FLAMING PRINCE'
            }));
        }

        /* [STRAIGHTS]. The attack still lands as a Cone; the bolts are extra, spread along it,
           and each is worth its own share of this unit's Damage. */
        const _volley = this.db.spells && this.currentSpell() && this.currentSpell().volley;
        if (_volley && gameEngine && gameEngine.projectiles) {
            const base = Math.atan2(target.y - this.y, target.x - this.x);
            for (let i = 0; i < _volley.count; i++) {
                const off = _volley.count === 1 ? 0 : (-_volley.spread / 2) + (_volley.spread * i / (_volley.count - 1));
                gameEngine.projectiles.push(new Projectile(this, this.x, this.y, base + off, {
                    speed: 620, damage: stats.dmg * _volley.pctDmg, pierce: 1, radius: 4,
                    color: '#f1c40f', icon: '⚡', range: stats.rng * 1.2, statuses: []
                }));
            }
        }

        /* "Blue means don't move." A Circle attack leaves a zone behind that only hurts what is
           moving through it. One at a time: the new one replaces the old, which is what makes his
           zones a place to be rather than a carpet. */
        if (this.passives.some(p => p.type === "\"Blue means don't move.\"") && stats.aoeType === 'Circle' && gameEngine && gameEngine.traps) {
            if (this.boneZone && this.boneZone.active) this.boneZone.active = false;
            this.boneZone = new Trap(target.x, target.y, {
                mode: 'tick', radius: stats.aoeVal || 40, damage: stats.dmg * 0.05,
                tickInterval: 1, lifetime: 0, onlyMoving: true,
                owner: this, color: '#3498db', label: 'BONE ZONE'
            });
            gameEngine.traps.push(this.boneZone);
        }

        this.angle = Math.atan2(target.y - this.y, target.x - this.x);
        this.timeSinceLastAttack = 0;

        // Yhwach, Haschwalth: the tagged partner unit attacks whenever Yhwach does
        if (this.haschwalthTargetId != null) {
            const partner = gameEngine.units.find(u => u.id === this.haschwalthTargetId);
            if (partner && partner.active) partner.attack(target, allEnemies, partner.getStats());
            else this.haschwalthTargetId = null; // partner gone, stop trying
        }

        let currentAoe = stats.aoeType;
        let currentAoeVal = stats.aoeVal;
        // GYRO "Golden Ratio", a primed shot becomes Full AOE.
        if (this.goldenReady) currentAoe = 'Full';

        let currentDmg = stats.dmg;
        let currentRng = stats.rng;

        /* --- PILLAR MEN attack counters ---
           Both of these are "every Nth swing is a different attack", so they share one counter. */
        if (this.passives.some(p => p.type === "Atmospheric Rift") || this.passives.some(p => p.type === "Erratic King Blaze Mode")) {
            this.pillarSwing = (this.pillarSwing || 0) + 1;
        }
        // Wamuu (Wind Pillar), Atmospheric Rift: every 4th swing widens into a bleeding cone.
        let atmosphericRift = false;
        if (this.passives.some(p => p.type === "Atmospheric Rift") && this.pillarSwing % 4 === 0) {
            atmosphericRift = true;
            currentAoe = 'Cone'; currentAoeVal = 180;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, "ATMOSPHERIC RIFT!", "#5dade2"));
        }
        // Esidisi (Blaze Pillar), Erratic King Blaze Mode: every 5th swing engulfs the whole range.
        let blazeMode = false;
        if (this.passives.some(p => p.type === "Erratic King Blaze Mode") && this.pillarSwing % 5 === 0) {
            blazeMode = true;
            currentAoe = 'Full';
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, "BLAZE MODE!", "#e67e22"));
        }
        /* Cowboy Hat: `stats` was computed before this call and already carries the banked "tip my
           hat" bonus, so the stacks can be cleared right here, this shot is the one that spends them. */
        if (this.hatTipStacks > 0) {
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, `TIPPED HAT x${this.hatTipStacks}`, "#d68910"));
            this.hatTipStacks = 0;
        }

        /* ---------- ICHIGO (HERO) path passives, per-attack ---------- */
        let hornMove = null;
        if (this.db.id === 163) {
            // "Every other attack" is shared by Getsuga…Tensho! and The Blade is Me.
            this.heroSwing = (this.heroSwing || 0) + 1;
            this._heroEveryOther = this.heroSwing % 2 === 0;
            // Flashstep Mastery: 99 swings make a cycle. The first completed cycle halves his SPA for good.
            if (this.passives.some(p => p.type === "Flashstep Mastery")) {
                this.flashStacks = (this.flashStacks || 0) + 1;
                if (this.flashStacks >= 99) {
                    this.flashStacks = 0;
                    this.flashCycles = (this.flashCycles || 0) + 1;
                    if (!this.flashPermanent) { this.flashPermanent = true; showNotification(`${sName(this.db)}: Flashstep Mastery, SPA permanently halved!`, 'success'); }
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 56, `FLASHSTEP CYCLE ${this.flashCycles}`, "#3498db"));
                }
            }
            // The Horn of Salvation: three named attacks, taken in turn.
            if (this.passives.some(p => p.type === "The Horn of Salvation")) {
                this.hornStep = (this.hornStep || 0) + 1;
                hornMove = ['Getsuga Jūjisho', 'Gran Rey Cero', 'Cero Creciente'][(this.hornStep - 1) % 3];
                if (hornMove === 'Getsuga Jūjisho')     { currentAoe = 'Cone'; currentAoeVal = 120; currentDmg *= 3.0; }
                else if (hornMove === 'Gran Rey Cero')  { currentAoe = 'Line'; currentAoeVal = 40;  currentDmg *= 4.0; }
                else                                    { currentAoe = 'Cone'; currentAoeVal = 60;  currentDmg *= 6.0; }
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 52, hornMove.toUpperCase() + "!", "#f1c40f"));
            }
            // Instinct: the held cycles are spent on this shot.
            if (this.instinctBonus > 0) { currentDmg *= (1 + this.instinctBonus); this.instinctBonus = 0; }
            // Cero Oscuras: a line at whatever just walked out, reaching 50 further this once.
            if (this._ceroOscuras) {
                this._ceroOscuras = false;
                currentRng += 50; currentAoe = 'Line'; currentAoeVal = 40; currentDmg *= 6.0;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 52, "CERO OSCURAS!", "#e74c3c"));
            }
        }

        // JOHNNY "Golden Ratio", sitting on the bar's golden point multiplies the hit instead.
        let johnnyGolden = false;
        if (this.db.spinBar && this.db.spinBar.costPerAttack && this.passives.some(p => p.type === "Golden Ratio")) {
            const point = this.spinMax * 0.618;
            if (Math.abs((this.spin || 0) - point) <= this.db.spinBar.costPerAttack) {
                johnnyGolden = true;
                currentDmg *= 1.681;
                // Landing on the ratio also opens his eyes: 10s of seeing camouflaged enemies.
                this.camoSightTimer = 10;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, "GOLDEN RATIO!", "#d4af37"));
                if (typeof trackQuestProgress === 'function') trackQuestProgress('JOHNNY_GOLDEN', {});
            }
        }
        // "The Infinite Spin Bullet", a full bar detonates into a triple-damage Infinite Spin shot.
        let infiniteBullet = false;
        if (this.passives.some(p => p.type === "The Infinite Spin Bullet") && (this.spin || 0) + (this.db.spinBar ? this.db.spinBar.costPerAttack : 0) >= this.spinMax) {
            infiniteBullet = true;
            currentDmg *= 3;
            if (typeof trackQuestProgress === 'function') trackQuestProgress('JOHNNY_INFINITE', {});
            this.spin = 0;
            // Self-inflicted, Tusk's stun wards deliberately do not cover this.
            this.isStunned = true; this.stunTimer = 5; this.selfStun = true;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 60, "THE INFINITE SPIN BULLET!", "#48c9b0"));
        }

        // Generic crit roll, no-op for the vast majority of units, whose critChance defaults to 0.
        let isCrit = false;
        this.lastAttackCrit = false; // read by Enemy.takeDamage to style the damage number
        if (stats.critChance > 0 && Math.random() < stats.critChance) {
            isCrit = true;
            this.lastAttackCrit = true;
            currentDmg *= stats.critDamage;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 30, "CRIT", "#ffeb3b"));
        }
        /* Frisk, [ATTACK]: a critical hit is a [SAVE]. Held, it buys back the next shatter.
           One is kept at a time; critting again simply refreshes it. */
        if (isCrit && this.passives.some(p => p.type === '[ATTACK]') && this.db.expBar) {
            if (!this.friskSaved) {
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 58, "💾 [SAVE]", "#f1c40f"));
            }
            this.friskSaved = true;
            this.grantResurrection('frisk_save', { charges: 1, label: "[SAVE]" });
        }

        /* Berdly, [Unyielding]: the one swing in a hundred that fails to crit is worth +10%
           Critical Damage forever. He is insufferable about it. */
        if (!isCrit && this.passives.some(p => p.type === '[Unyielding]')) {
            this.unyieldingStacks = (this.unyieldingStacks || 0) + 1;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 58, "[UNYIELDING] x" + this.unyieldingStacks, "#f1c40f"));
        }

        /* Hyper Trait "Emperor": every crit compounds the next one. The streak holds only while the
           unit keeps critting, one ordinary hit and the whole thing is gone. */
        if (this.hasHyperEffect('hyper_emperor')) {
            if (isCrit) {
                this.emperorStacks = Math.min(EMPEROR_MAX_STACKS, (this.emperorStacks || 0) + 1);
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, `STREAK x${this.emperorStacks}`, "#f1c40f"));
            } else if (this.emperorStacks > 0) {
                this.emperorStacks = 0;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, "STREAK LOST", "#7f8c8d"));
            }
        }

        // Aizen VS Yhwach, Illusion VS Prediction: alternate Confused / Stun on each attack
        this._illusionStatus = null;
        if (this.passives.some(p => p.type === 'Illusion VS Prediction')) {
            this.illusionStep = (this.illusionStep || 0) + 1;
            this._illusionStatus = (this.illusionStep % 2 === 1) ? { type: 'confused', duration: 3 } : { type: 'stun', duration: 2 };
        }

        // Lofi Girl's Cat, Chilling Music: +5% Dmg per second idle (cap +50%), consumed this attack
        if (this.hasPetPassive('chilling_music')) currentDmg *= (1 + Math.min(0.5, preAttackIdle * 0.05));

        // MERUEM GUNGI
        if (this.gungiBuff > 0) {
            currentDmg *= (1 + this.gungiBuff);
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "GUNGI!", "#8e44ad"));
            this.gungiBuff = 0;
        }

        // Dabura VS Mahoraga (Clash), Earth's Sorcery Is Quite Advanced (stacking Range, procs Domain at cap)
        // and the [ADAPT]/[OVERCOME] toggle (Dmg this attack / SPA next attack, based on unique enemy types in range).
        if (this.db.name === "Dabura VS Mahoraga (Clash)") {
            this.earthSorceryStacks = (this.earthSorceryStacks || 0) + 1;
            if (this.earthSorceryStacks >= 10) {
                this.earthSorceryStacks = 0;
                this.triggerDaburaMahoragaDomain();
            }

            const uniqueTypesInRange = new Set(allEnemies.filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= currentRng).map(e => e.type)).size;
            if (this.adaptOvercomeToggle === 'ADAPT') this.adaptStacks += uniqueTypesInRange;
            else this.overcomeStacks += uniqueTypesInRange;
            this.adaptOvercomeToggle = this.adaptOvercomeToggle === 'ADAPT' ? 'OVERCOME' : 'ADAPT';

            if (this.adaptStacks > 0) {
                currentDmg *= (1 + 0.45 * this.adaptStacks);
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "ADAPT!", "#e74c3c"));
                this.adaptStacks = 0;
            }
        }

        // NETERO 100-TYPE STACKS
        if (this.passives.some(p => p.type === "100-Type Guanyin Bodhisattva")) {
            this.bodhisattvaCount++;
            if (this.bodhisattvaCount >= 100) this.bodhisattvaCount = 0;
        }

        // NETERO ZERO HAND DISCHARGE
        if (this.zeroHandCharged) {
            const stackVal = this.bodhisattvaCount === 0 ? 100 : this.bodhisattvaCount; 
            let zMult = (stackVal === 100) ? 1000 : (5 * stackVal);
            currentDmg *= zMult;
            this.zeroHandCharged = false;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 60, "ZERO HAND!", "#f1c40f"));
        }

        // Kamutoke
        let kamutokeActive = false;
        if (this.hasEquip(118)) {
            this.kamutokeCount++;
            if (this.kamutokeCount >= 3) {
                this.kamutokeCount = 0;
                kamutokeActive = true;
                currentAoe = 'Full';
                currentDmg *= 2.5;
            }
        }

        if (this.passives.some(p => p.type === 'The Speed of Divine')) this.godspeedStacks++;

        if (this.hasEquip(114)) {
            const aoeTypes =['Circle', 'Line', 'Cone'];
            const newType = aoeTypes[Math.floor(Math.random() * aoeTypes.length)];
            const newVal = Math.floor(Math.random() * (100 - 15 + 1)) + 15;
            const newRng = Math.floor(Math.random() * (125 - 50 + 1)) + 50;
            this.planktonStats = { aoeType: newType, aoeVal: newVal, rng: newRng };
            if (this.planktonStacks < 50) this.planktonStacks++;
        }

        if (this.passives.some(p => p.type === 'Idle Transfiguration') && !this.trueSoulActive) {
            const trans = target.statuses.find(s => s.type === 'transfiguration');
            if (trans) currentDmg *= (1 + (0.15 * Math.min(trans.stacks, transfigBonusCap(this))));
        }

        // Mai 7th attack
        if (this.db.name === "Mai Zen'in") {
            this.maiAttackCount = (this.maiAttackCount || 0) + 1;
            if (this.maiAttackCount % 7 === 0) currentDmg *= 1.5;
        }

        // Black Flash Logic
        let isBlackFlash = false;
        let bfChanceCap = this.yujiBerserk ? 50 : this.bfChance;
        
        let todoBfBonus = 0;
        if (this.db.name.includes("Todo") && gameEngine.units.some(u => u.db.name.includes("Yuji") && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng)) {
            todoBfBonus = 5;
        }
        bfChanceCap += todoBfBonus;
        
        if (this.db.name === "Gojo (Strongest)") {
            if (this.gojoBfCooldown <= 0 && Math.random() * 100 < 35) {
                this.gojoBfActiveTimer = 30;
                this.gojoBfCooldown = 45;
                isBlackFlash = true;
                currentDmg *= 2.5;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "BLACK FLASH", "#000"));
            }
        } else if (this.forcedBF || Math.random() * 100 < bfChanceCap) {
            isBlackFlash = true;
            this.forcedBF = false;
            currentDmg *= 2.5;
            this.bfBuffTimer = 25;
            // Capped at BLACK_FLASH_MAX_CHANCE (Dec 10): it used to climb until every attack was a Black Flash.
            if (this.passives.some(p => p.type === "[Black Flash!]")) this.bfChance = Math.min(BLACK_FLASH_MAX_CHANCE, this.bfChance + 5);

            // Nanami (Parade), Record Holder: each consecutive Black Flash raises the chance; the 4th locks in +50% Damage.
            if (this.passives.some(p => p.type === "Record Holder")) {
                this.nanamiConsecBF++;
                this.bfChance += 25;
                if (this.nanamiConsecBF >= 4) {
                    this.permDmgBoost = (this.permDmgBoost || 1) + 0.5;
                    this.nanamiConsecBF = 0;
                    this.bfChance = 15;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 62, "RECORD HOLDER!", "#f5a623"));
                    if (typeof unlockAchievement === 'function') unlockAchievement('ref_record_holder');
                }
            }
            // Any Yuji, Record Breaker: 4 Black Flashes in a row (streak resets on a non-BF attack below).
            if (this.db.name.includes("Yuji")) {
                this.yujiConsecBF = (this.yujiConsecBF || 0) + 1;
                if (this.yujiConsecBF >= 4 && typeof unlockAchievement === 'function') unlockAchievement('ref_record_breaker');
            }
            // Nanami (Parade), Depend on Me: a Black Flash buffs allies in range (+20% Damage for 8s).
            if (this.passives.some(p => p.type === "Depend on Me")) {
                gameEngine.units.forEach(u => {
                    if (u.id !== this.id && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng) u.dependOnMeUntil = Date.now() + 8000;
                });
            }
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "BLACK FLASH", "#f1c40f"));

            // Yuji BF Synergies
            if (this.db.name.includes("Yuji")) {
                gameEngine.units.forEach(u => {
                    if (u.db.name === "Aoi Todo (Besto Friendo)" && u.abilityCooldowns["'Let him leave you behind?'"] <= 0) {
                        u.forcedBF = true;
                        u.abilityCooldowns["'Let him leave you behind?'"] = 60;
                        u.attack(target, allEnemies, u.getStats()); // Force follow up
                    }
                    if (u.db.name === "Sukuna (Heian)") {
                        u.sukunaBfHateStacks = (u.sukunaBfHateStacks || 0) + 1;
                    }
                });
            }
        }

        // Record Holder streak breaks on a non-Black-Flash attack
        if (!isBlackFlash && this.passives.some(p => p.type === "Record Holder")) {
            this.nanamiConsecBF = 0;
            this.bfChance = 15;
        }
        // Yuji's Black Flash streak (Record Breaker) also breaks on a non-Black-Flash attack
        if (!isBlackFlash && this.db.name.includes("Yuji")) this.yujiConsecBF = 0;

        if (this.db.name === "Gojo (Strongest)" && !this.gojoHighBarDrain) {
            this.gojoHighBar = Math.min(100, this.gojoHighBar + 1);
        }

        // Maki FRR Crit
        if (this.db.name === "Maki Zen'in (Fully Realized Restriction)") {
            if (Math.random() < this.makiBonusChance) {
                currentDmg *= 1.2;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y-30, "CRITICAL", "#fff"));
                this.makiBonusChance = 0.4;
            } else {
                this.makiBonusChance = Math.min(1.0, this.makiBonusChance + 0.1);
            }
        }

        if (this.mahoragaAdaptationType) {
            this.mahoragaAttacks++;
            if (this.mahoragaAttacks >= 8) {
                this.mahoragaAttacks = 0;
                const cap = this.db.name.includes("Modulo") ? 16 : 8;
                if (this.mahoragaStacks < cap) {
                    this.mahoragaStacks++;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "ADAPT", "#06b2d4"));
                }
            }
        }

        if (this.passives.some(p => p.type.includes('LIGHT') || p.type.includes('DARK'))) {
            if (this.daburaMode === 'Light') {
                const limit = this.daburaCapOverride ? 0.1 : 0.5;
                if (this.getStats().spa > limit) this.daburaSpeedStacks++;
            } else {
                if (this.daburaDmgStacks < 25) this.daburaDmgStacks++;
            }
        }

        if (this.passives.some(p => p.type === '10 Shadows')) {
            if (this.shadowStep % 10 === 6) {
                gameEngine.visualEffects.push(new VisualEffect('circle', {x:this.x, y:this.y, size:currentRng, color:"#2ecc71", duration:1.0}));
                gameEngine.units.forEach(u => {
                    if (u.id !== this.id && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng) {
                        u.roundDeerBuffUntil = Date.now() + 30000;
                    }
                });
                this.shadowStep++;
                return; 
            }
            this.shadowStep++;
        }

        if (this.passives.some(p => p.type === 'Fusion' || p.type === 'Stand User')) {
            this.swapStep = (this.swapStep + 1) % 2;
        }

        if (this.hasEquip(107)) {
            const dist = Math.hypot(target.x - this.x, target.y - this.y);
            const inSweetSpot = (dist / currentRng >= 0.65 && dist / currentRng <= 0.75);
            // Nanami (Parade), My Tool: the Cleaver's 2x always lands, regardless of the 7:3 sweet spot
            if (inSweetSpot || this.passives.some(p => p.type === "My Tool")) currentDmg *= 2;
        }
        
        // Everything this swing reaches for its shape at a given reach. A function rather than a
        // one-off so a follow-up that reaches further (Getsuga…Tensho!) applies the exact same rule.
        const pickTargets = (reach) => {
            if (currentAoe === 'Line') {
                const vx = Math.cos(this.angle); const vy = Math.sin(this.angle);
                return allEnemies.filter(e => {
                    const ex = e.x - this.x; const ey = e.y - this.y;
                    if (ex*ex + ey*ey > reach*reach) return false;
                    const dot = ex * vx + ey * vy; if (dot < 0 || dot > reach) return false;
                    return Math.abs(ex * vy - ey * vx) <= currentAoeVal / 2;
                });
            }
            if (currentAoe === 'Cone') {
                const halfAngle = (currentAoeVal / 2) * (Math.PI / 180);
                return allEnemies.filter(e => {
                    const dist = Math.hypot(e.x - this.x, e.y - this.y); if (dist > reach) return false;
                    let angleDiff = Math.abs(this.angle - Math.atan2(e.y - this.y, e.x - this.x));
                    if (angleDiff > Math.PI) angleDiff = 2 * Math.PI - angleDiff;
                    return angleDiff <= halfAngle;
                });
            }
            if (currentAoe === 'Circle') return allEnemies.filter(e => Math.hypot(e.x - target.x, e.y - target.y) <= currentAoeVal);
            if (currentAoe === 'Full') return allEnemies.filter(e => Math.hypot(e.x - this.x, e.y - this.y) <= reach);
            return [target];
        };
        let targets = pickTargets(currentRng);
        let vfxX2 = target.x; let vfxY2 = target.y;
        if (currentAoe === 'Line') { vfxX2 = this.x + Math.cos(this.angle) * currentRng; vfxY2 = this.y + Math.sin(this.angle) * currentRng; }

        const baseColor = isBlackFlash ? "#000" : (RARITY_COLORS[this.db.rarity] || "#fff"); 
        if(currentAoe === 'Single') { gameEngine.visualEffects.push(new VisualEffect('line', {x1:this.x, y1:this.y, x2:target.x, y2:target.y, size:3, color:baseColor, duration:0.1})); }
        else if (currentAoe === 'Line') { gameEngine.visualEffects.push(new VisualEffect('line', {x1:this.x, y1:this.y, x2:vfxX2, y2:vfxY2, size:currentAoeVal, color:baseColor, duration:0.3})); }
        else if (currentAoe === 'Cone') { gameEngine.visualEffects.push(new VisualEffect('cone', {x:this.x, y:this.y, size:currentAoeVal, range:currentRng, angle:this.angle, color:baseColor, duration:0.3})); }
        else if (currentAoe === 'Circle') { gameEngine.visualEffects.push(new VisualEffect('circle', {x: target.x, y: target.y, size: currentAoeVal, color: baseColor, duration: 0.3})); }
        else if (currentAoe === 'Full') { gameEngine.visualEffects.push(new VisualEffect('circle', {x:this.x, y:this.y, size:currentRng, color:baseColor, duration:0.5})); }
        if (isBlackFlash) gameEngine.visualEffects.push(new VisualEffect('circle', {x:this.x, y:this.y, size: 60, color: "rgba(255, 0, 0, 0.4)", duration: 0.2}));
        if (kamutokeActive) gameEngine.visualEffects.push(new VisualEffect('circle', {x: this.x, y: this.y, size: currentRng, color: "#f1c40f", duration: 0.5}));

        const statusDurationMult = (this.hasEquip(102)) ? 1.5 : 1.0;
        let sharinganConfuse = false;
        if (this.hasEquip(103)) { this.sharinganStep++; if (this.sharinganStep % 2 === 0) sharinganConfuse = true; }
        let shieldPierce = (this.mahoragaAdaptationType === 'Special') ? this.mahoragaStacks : 0;
        if (this.hasEquip(124)) shieldPierce += 1; // Honoyagi
        // [ELECTRICSPEAR], Desgarron, and anything else currently reshaping the attack.
        this.attackMods().forEach(m => { if (m.shieldPierce) shieldPierce += m.shieldPierce; });
        if (this.hasEquip(127)) shieldPierce = 999; // Inverted Spear

        const isFryCook = this.passives.some(p => p.type === "Krusty Krab Fry Cook");
        const isBestFriends = this.passives.some(p => p.type === "My Best Friends!");

        if (this.rikaPureLoveReady) {
            shieldPierce = 999;
            this.rikaPureLoveReady = false;
            this.cooldown = 60; 
        }

        let appliedNewBleed = false;

        // --- Multi-hit primitive ---
        // An attack can land in several passes (e.g. Naoya's Pillow Fists = 4). Each pass deals its
        // share of the damage and applies statuses independently; DoT scales off that pass's damage
        // (via _hitDmgOverride). Statuses gated on `this._multiHitFinal` fire only on the last pass.
        const _fullHitDmg = currentDmg;
        const _pillowActive = this.passives.some(p => p.type === 'Pillow Fists') && !(this.pillowFistsDisabledUntil > Date.now());
        let _mhCount = _pillowActive ? 4 : 1;
        // Hyper Trait "Ruler" adds passes; "Restrained" gives up multi-hit entirely once its vow
        // comes due, which is the price of the far bigger stat swing it switches to.
        _mhCount += this.multiHitBonus();
        if (this.restrainedReleased()) _mhCount = 1;
        _mhCount = Math.max(1, _mhCount);
        const runHitPass = (passIdx) => {
          if (!this.active) return;
          const _share = this.multiHitShare();
          currentDmg = _share ? (_fullHitDmg * _share) : (_fullHitDmg / _mhCount);
          // "Ruler" makes [On-Hit] passives fire on EVERY pass, not just the last one.
          this._multiHitFinal = this.onHitEveryPass() ? true : (passIdx === _mhCount - 1);
          this._hitDmgOverride = (_mhCount > 1) ? currentDmg : null;
          targets.forEach(e => {
            if (this.passives.some(p => p.type === "'The Eraser'")) {
                if (e.hp / e.maxHp < 0.1) {
                     e.takeDamage(e.hp + 999999, this, { color: '#000000' });
                     gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 40, "ERASED", "#000"));
                     return; 
                }
            }

            if (this.passives.some(p => p.type === 'Soul Punisher')) e.takeDamage(e.hp * 0.15, this, { color: '#dda0dd' });
            
            // D4C Bomber, sets off everything the President's timelines put on this enemy.
            if (this.detonateFunnyStatuses) {
                const mine = e.statuses.filter(s => s.appliedBy &&
                    (s.appliedBy.id === this.funnyOrigin || s.appliedBy.funnyOrigin === this.funnyOrigin || s.appliedBy.id === this.id));
                if (mine.length) {
                    let boom = 0;
                    mine.forEach(s => { boom += s.dps ? s.dps * Math.max(0, s.duration) : currentDmg * 0.15; });
                    e.statuses = e.statuses.filter(s => !mine.includes(s));
                    e.takeDamage(boom, this, { color: '#e74c3c' });
                    gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 34, "DETONATE!", "#e74c3c"));
                }
            }
            // D4C Gunsman, a rifle line that opens them up.
            if (this.funnyRole === "Gunsman") e.applyStatus({ type: 'bleed' }, this);

            if (isFryCook && this.db.rarity === "Celestial") {
                const seared = e.statuses.find(s => s.type === 'seared');
                if (seared) {
                    e.takeDamage(currentDmg * 0.5, this, { color: '#d35400' });
                    e.statuses = e.statuses.filter(s => s.type !== 'seared');
                    gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 30, "SEARED!", "#d35400"));
                }
            }

            /* Kashimo Conduit / First Hit. Per enemy: these used to multiply currentDmg itself, so
               every stunned enemy in one swing doubled the hit for every enemy after it (256x on
               the 8th). Fixed Dec 10. */
            let kashimoMult = 1;
            if (this.passives.some(p => p.type === "Conduit") && e.statuses.some(s => s.type === 'stun')) {
                kashimoMult *= 2.0;
            }
            if (this.passives.some(p => p.type === "'Is this a player?'") && !e.hitBy.has(this.sourceUnit.uid)) {
                kashimoMult *= 1.5;
            }

            // Choso Death Painting Bonus
            if (this.db.name.includes("Choso") && e.statuses.some(s => s.type === 'bleed')) {
                e.takeDamage(currentDmg * 0.3, this, {color: '#c0392b'});
            }

            // --- v1.3 per-enemy damage modifiers ---
            let hitDmg = currentDmg * kashimoMult;
            // Berdly, Room For Improvement: +30% into a Stunned enemy.
            if (this.passives.some(p => p.type === 'Room For Improvement') && e.statuses.some(s => s.type === 'stun')) hitDmg *= 1.30;
            // Noelle, "They're frozen! Attack now!": +20% into anything she has already frozen.
            if (this.passives.some(p => p.type === '"They\'re frozen! Attack now!"') && e.statuses.some(s => s.type === 'freeze')) hitDmg *= 1.20;
            if (this.passives.some(p => p.type === "Clacker Balls")) { // Joseph (Young)
                const stacks = Math.min(10, this.clackerStacks.get(e) || 0);
                hitDmg *= (1 + stacks * 0.10);
                this.clackerStacks.set(e, stacks + 1);
                if (this.clackerStacks.size > 50) { for (const k of this.clackerStacks.keys()) if (!gameEngine.enemies.includes(k)) this.clackerStacks.delete(k); }
            }
            if (this.passives.some(p => p.type === "Hamon Infusion") && e.statuses.some(s => s.type === 'stun')) hitDmg *= 1.2; // Joseph (Hermit Purple)
            if (this.passives.some(p => p.type === "Katana Infusion Training") && e.statuses.some(s => s.type === 'bleed')) hitDmg *= 1.5; // Yuta, bleeding enemies take 1.5x

            // --- PET per-target damage modifiers ---
            if (this.hasPetPassive('3_pointer')) { // Mini Curry, 3 Pointer
                const dist = Math.hypot(e.x - this.x, e.y - this.y);
                hitDmg *= dist > this.getStats().rng / 2 ? 2.0 : 0.5;
            }
            if (this.hasPetPassive('honk') && e.statuses.some(s => s.type === 'confused')) hitDmg *= 1.5; // Annoying Goose

            // --- 'Perfect' tag gimmick: +10% into anything already carrying a status effect ---
            if (getUnitTags(this).includes('Perfect') && e.statuses.length > 0) hitDmg *= 1.10;

            // --- Cowboy Hat, "One Legend To Another": +50% per hit this enemy has already eaten ---
            if (this.hasEquip(132) && this._hatHits) {
                const survived = this._hatHits.get(e) || 0;
                if (survived >= 3) hitDmg *= (1 + 0.50 * (survived - 2));
            }

            /* --- Rango, "One Shot." The opener is worth double and everything after it is a third
                   as strong, so Rango rewards killing on the draw. --- */
            let rangoOpener = false;
            if (this.hasEquip(133)) {
                if (!this._rangoSeen) this._rangoSeen = new WeakSet();
                if (this._rangoSeen.has(e)) { hitDmg /= 3; }
                else { this._rangoSeen.add(e); hitDmg *= 2; rangoOpener = true; }
            }

            // --- [Shining], everything in Kars' lit range takes +50% from any Pillarmen unit ---
            if (getUnitTags(this).includes('Pillarmen') && gameEngine && gameEngine.units.some(u =>
                u.active && u.shiningActive && Math.hypot(u.x - e.x, u.y - e.y) <= u.getStats().rng)) {
                hitDmg *= 1.50;
            }
            // --- [Solar Hamon], Kars' Perfect mode punishes anything held still ---
            if (this.karsModes && this.karsModes.includes('Perfect') && e.statuses.some(s => s.type === 'stun')) hitDmg *= 1.20;
            if (this.hasPetPassive('world_slash') && this.db.name.includes("Mahoraga") && e.statuses.some(s => s.type === 'divine_bleed')) hitDmg *= 1.5; // Mini Mahoraga

            // Ichigo (Fullbring Bankai), Getsuga... Tenshou!: 2x vs a Stunned enemy, then remove the stun (+ Who I am! buff)
            if (this.passives.some(p => p.type === "Getsuga... Tenshou!") && e.statuses.some(s => s.type === 'stun')) {
                hitDmg *= 2;
                e.statuses = e.statuses.filter(s => s.type !== 'stun');
                if (e.immunities) e.immunities.stun = Math.max(e.immunities.stun || 0, 1.0); // brief immunity so it isn't instantly re-stunned
                gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 30, "GETSUGA!", "#3498db"));
                if (this.passives.some(p => p.type === "Who I am!")) {
                    const wrng = this.getStats().rng;
                    gameEngine.units.forEach(al => { if (al.active && al.db.tags && al.db.tags.includes("Bleach") && Math.hypot(al.x - this.x, al.y - this.y) <= wrng) { al.tempDmgBuff = 0.25; al.tempDmgBuffTimer = 10; } });
                }
            }
            // Ichigo (Dual Blade), Getsuga Jujisho!: 1.5x vs any status, applies Bleed
            if (this.passives.some(p => p.type === "Getsuga Jujisho!") && e.statuses.length > 0) {
                hitDmg *= 1.5;
                e.applyStatus({ type: 'bleed', duration: 3 }, this);
            }

            // Ichigo (Hero), Cero Creciente: +50% for every status the enemy is already carrying.
            if (hornMove === 'Cero Creciente') hitDmg *= (1 + 0.5 * e.statuses.length);
            // The Horn of Salvation: a shield never gets to absorb the hit.
            if (hornMove && e.shieldHits > 0) { e.shieldHits = 0; gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 30, "SHIELD BROKEN", "#f1c40f")); }

            const ryuWasAlive = e.active;
            const hpBeforeHit = e.hp;
            e.takeDamage(hitDmg, this, { shieldPierce: shieldPierce, color: isBlackFlash ? "#f1c40f" : "#fff", ignoreShield: this.hasEquip(128) });

            /* Rango, "One Shot." If the opener killed outright, the leftover damage carries on into
               the nearest enemy. It is a ricochet, not an attack, so it never re-triggers on-hit
               effects and never counts as that enemy's "first" hit. */
            if (rangoOpener && ryuWasAlive && !e.active) {
                const spill = Math.max(0, hitDmg - hpBeforeHit);
                if (spill > 0 && gameEngine) {
                    let nearest = null, nd = Infinity;
                    gameEngine.enemies.forEach(o => {
                        if (!o.active || o === e) return;
                        const d = Math.hypot(o.x - e.x, o.y - e.y);
                        if (d < nd) { nd = d; nearest = o; }
                    });
                    if (nearest) {
                        nearest.takeDamage(spill, this, { isDot: true, color: '#e67e22' });
                        gameEngine.visualEffects.push(new DamageNumber(nearest.x, nearest.y - 30, "RICOCHET!", "#e67e22"));
                    }
                }
            }

            /* ---------- ICHIGO (HERO) on-hit ---------- */
            if (this.db.id === 163) {
                const survived = ryuWasAlive && e.active;
                // The Mask: a target left standing is struck again on the spot, and he grows from it.
                if (survived && this.passives.some(p => p.type === "The Mask")) {
                    this.maskStacks = Math.min(MASK_MAX_STACKS, (this.maskStacks || 0) + 1);   // capped (Dec 10)
                    e.takeDamage(hitDmg, this, { shieldPierce: shieldPierce, color: '#e74c3c' });
                }
                // The Blade is Me: every target left standing takes 5% off his SPA, down to -70%.
                if (survived && this.passives.some(p => p.type === "The Blade is Me")) this.bladeStacks = Math.min(14, (this.bladeStacks || 0) + 1);
                // The Horn of Salvation: slowed, softened, and Gran Rey Cero leaves it bleeding.
                if (hornMove && e.active) {
                    e.applyStatus({ type: 'slow', value: 0.40, duration: 3 }, this);
                    e.applyStatus({ type: 'vulnerable', value: 0.50, duration: 5 }, this);
                    if (hornMove === 'Gran Rey Cero') e.applyStatus({ type: 'bleed' }, this);
                }
            }

            /* TENSION gain. A kill pays, a one-shot kill pays more, and a hit that failed to kill
               pays for the effort. Decided per enemy, so a wide AOE into a crowd earns from each. */
            if (this.db.tpBar || this.db.spells) {
                if (ryuWasAlive && !e.active) this.gainTension(hpBeforeHit >= e.maxHp ? 'oneshot' : 'kill');
                else if (e.active) this.gainTension('hit');
            }

            // Pocoloco, "Words Of Affirmation": failing to one-shot a target stacks Crit Chance
            // against it; the stacks clear the moment that target finally dies.
            if (this.passives.some(p => p.type === "Words Of Affirmation")) {
                if (e.active) {
                    if (this.affirmationTarget !== e) { this.affirmationTarget = e; this.affirmationStacks = 0; }
                    this.affirmationStacks = Math.min(50, (this.affirmationStacks || 0) + 1);
                } else if (this.affirmationTarget === e) {
                    this.affirmationTarget = null; this.affirmationStacks = 0;
                }
            }

            // Dabura VS Mahoraga (Clash), Foreign Cursed Energy: each hit randomly Bleeds or Stuns;
            // if the enemy now has both, also inflict Divine Bleed.
            if (this.db.name === "Dabura VS Mahoraga (Clash)") {
                e.applyStatus(Math.random() < 0.5 ? { type: 'bleed', duration: 3 } : { type: 'stun', duration: 2 }, this);
                if (e.statuses.some(s => s.type === 'bleed') && e.statuses.some(s => s.type === 'stun')) {
                    e.applyStatus({ type: 'divine_bleed', duration: 3 }, this);
                }
            }

            // Aizen (TYBW), Hadō #90: Kurohitsugi: hitting a Confused enemy Stuns + makes it Vulnerable
            if (this.passives.some(p => p.type === 'Hadō #90: Kurohitsugi') && e.statuses.some(s => s.type === 'confused')) {
                e.applyStatus({ type: 'stun', duration: 2 }, this);
                e.applyStatus({ type: 'vulnerable', value: 0.30, duration: 5 }, this);
            }

            // Reiatsu Dragon, Forbidden Technique: hitting a Stunned enemy stacks Crit Damage (10s window)
            if (this.passives.some(p => p.type === 'Forbidden Technique') && e.statuses.some(s => s.type === 'stun')) {
                this.forbiddenTechStacks = Math.min(20, (this.forbiddenTechStacks || 0) + 1); // 20 * 2.5% = 50% cap
                this.forbiddenTechUntil = Date.now() + 10000;
            }

            /* Berdly, Room For Improvement: he hits a Stunned enemy harder, and the hit wakes it
               up. Read BEFORE the stun is cleansed, or the bonus would never apply to the hit that
               earned it. */
            if (this.passives.some(p => p.type === 'Room For Improvement') && e.statuses.some(s => s.type === 'stun')) {
                e.statuses = e.statuses.filter(s => s.type !== 'stun');
                e.applyStatus({ type: 'vulnerable', value: 0.20, duration: 5 }, this);
                gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 28, "WAKE UP", "#f1c40f"));
            }

            // Susie (Dragon), "Devilsknife": every critical hit rolls CHAOS onto what it hit.
            if (isCrit && this.passives.some(p => p.type === '"Devilsknife"')) e.applyStatus({ type: 'chaos' }, this);

            // Aizen VS Yhwach, Illusion VS Prediction (decided once per attack, applied to each enemy)
            if (this._illusionStatus) e.applyStatus({ ...this._illusionStatus }, this);

            // Yoruichi (Shunkō/Raijū), Activated/Mastered Shunkō: hitting a Vulnerable enemy Stuns it
            if (e.statuses.some(s => s.type === 'vulnerable')) {
                if (this.passives.some(p => p.type === 'Mastered Shunkō')) e.applyStatus({ type: 'stun', duration: 1.0 }, this);
                else if (this.passives.some(p => p.type === 'Activated Shunkō')) e.applyStatus({ type: 'stun', duration: 0.75 }, this);
            }

            // Yoruichi (Raijū Senkei), Hanki: hitting a Confused enemy Stuns it 5s, bypassing stun cooldown
            if (this.passives.some(p => p.type === 'Hanki') && e.statuses.some(s => s.type === 'confused')) {
                e.immunities.stun = 0;
                e.statuses = e.statuses.filter(s => s.type !== 'stun');
                e.applyStatus({ type: 'stun', duration: 5 }, this);
            }

            // --- PET on-hit status applications ---
            if (this.hasPetPassive('divine_claws')) { // Divine Dogs
                e.applyStatus({ type: 'bleed', duration: 3 }, this);
                if (this.db.name.includes("Megumi")) e.applyStatus({ type: 'divine_bleed', duration: 3 }, this);
            }
            if (this.hasPetPassive('world_slash') && this.db.name.includes("Mahoraga")) e.applyStatus({ type: 'divine_bleed', duration: 3 }, this); // Mini Mahoraga

            // --- RYU Hunger mechanic (I Have No Regrets / My life had no Dessert) ---
            if (ryuWasAlive && this.passives.some(p => p.type === "My life had no Dessert!")) {
                if (!e.active) {
                    // Killed in one hit → lose damage & hunger
                    this.ryuDmgMod = Math.max(0.1, this.ryuDmgMod - 0.05);
                    if (!this.dessertPermanent) this.hunger = Math.max(0, this.hunger - 5);
                } else {
                    // Hit but survived → gain damage & hunger
                    this.ryuDmgMod = Math.min(5.0, this.ryuDmgMod + 0.05);
                    if (!this.dessertPermanent) this.hunger = Math.min(100, this.hunger + 10);
                }
            }

            // Joseph (Hermit Purple), Hermit Purple: 25% chance to clear an enemy's stun cooldown so it can be re-stunned
            if (this.passives.some(p => p.type === "Hermit Purple") && e.immunities && e.immunities.stun > 0 && Math.random() < 0.25) e.immunities.stun = 0;
            
            if (this.passives.some(p => p.type === 'Rock, Paper, Scissors!')) {
                const attackType = this.jajankenStep % 3;
                if (attackType === 0) e.applyStatus({type: 'confused', duration: 0.75}, this); 
                else if (attackType === 1) e.applyStatus({type: 'stun', duration: 2}, this);   
                else e.applyStatus({type: 'bleed'}, this);                                  
            }

            if (this.willToFightActive && this.passives.some(p => p.type === "Will to Fight")) {
                e.applyStatus({ type: 'hemorrhage' }, this);
            }

            if (this.passives.some(p => p.type === 'Reality Overwrite')) {
                if (this.dioStatusStep === 0) e.applyStatus({ type: 'bleed' }, this);
                else if (this.dioStatusStep === 1) e.applyStatus({ type: 'stun', duration: 1.5 }, this);
                else e.applyStatus({ type: 'poison' }, this);
            }
            // Itachi (Reanimated), Mangekyō: attacks rotate Burn -> Stun -> Bleed.
            if (this.passives.some(p => p.type === 'Mangekyō')) {
                const step = (this.itachiStep || 0) % 3;
                if (step === 0) e.applyStatus({ type: 'burn' }, this);
                else if (step === 1) e.applyStatus({ type: 'stun', duration: 2 }, this);
                else e.applyStatus({ type: 'bleed' }, this);
            }
            if (sharinganConfuse) e.applyStatus({type:'confused', duration: 2.5 * statusDurationMult}, this);
            if (this.hasEquip(106) && this.sukunaState === 'Fallen') e.applyStatus({type:'bleed', duration: 3 * statusDurationMult}, this);
            if (kamutokeActive) e.applyStatus({type: 'stun', duration: 5}, this);
            if (this.hasEquip(124)) e.applyStatus({type: 'burn'}, this); // Honoyagi
            /* Jack O' Lantern (Dec 13). The Steed Of The Dead sets off every Burn already on the
               enemy for twice what it had left, then Headless? lights a fresh one. */
            if (this.hasEquip(135) && e.active) {
                const burns = e.statuses.filter(s => s.type === 'burn');
                const left = burns.reduce((t, s) => t + (s.dps || 0) * Math.max(0, s.duration || 0), 0);
                if (burns.length) e.statuses = e.statuses.filter(s => s.type !== 'burn');
                if (left > 0) {
                    e.takeDamage(left * CHRISTMAS_EXTRAS.steedDetonate, this, { color: '#e67e22' });
                    gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 30, "DETONATED", "#e67e22"));
                }
                if (e.active) e.applyStatus({ type: 'burn' }, this);
            }

            if (this.hasEquip(121)) { // Jet Black
                if (this.jetBlackStep % 2 === 0) e.applyStatus({type: 'bleed'}, this);
                else e.applyStatus({type: 'hemorrhage'}, this);
            }
            if (this.hasEquip(122)) { // Cursed Womb Capsule
                if (this.cursedWombStep % 2 === 0) e.applyStatus({type: 'bleed'}, this);
                else e.applyStatus({type: 'poison'}, this);
            }
            
            if (this.db.name.includes("Yuji") && (this.db.rarity === "Mythic" || this.db.rarity === "Celestial")) {
                if (this.yujiDismantleCharge) {
                    e.applyStatus({type: 'bleed', duration: 3 * statusDurationMult}, this);
                    e.applyStatus({type: 'hemorrhage', duration: 999}, this);
                    e.applyStatus({type: 'confused', duration: 2 * statusDurationMult}, this);
                } else {
                    const isBlood = this.yujiStep % 2 === 1;
                    e.applyStatus({type: 'bleed', duration: 3 * statusDurationMult}, this);
                    if (isBlood) e.applyStatus({type: 'poison', duration: 5 * statusDurationMult}, this);
                }
            }

            let _inflicts = this.inflictedStatuses();
            /* Claw It Out. He reads the room before each hit: something already Bleeding nearby and
               this one Hemorrhages too, something already Hemorrhaging and it gets Divine Bleed on
               top. His own Bleed is what starts the staircase. */
            if (this.passives.some(p => p.type === 'Claw It Out')) {
                const rng = stats.rng;
                const anyIn = (type) => (gameEngine.enemies || []).some(x => x.active &&
                    Math.hypot(x.x - this.x, x.y - this.y) <= rng && x.statuses.some(s => s.type === type));
                const extra = [];
                if (anyIn('bleed')) extra.push({ type: 'hemorrhage' });
                if (anyIn('hemorrhage')) extra.push({ type: 'divine_bleed' });
                if (extra.length) _inflicts = [..._inflicts, ...extra];
            }
            if (_inflicts && _inflicts.length) {
                _inflicts.forEach(s => {
                    e.applyStatus({...s, duration: (s.duration || 3) * statusDurationMult}, this);
                    if (s.type === 'freeze' && this.passives.some(p => p.type === 'Frost Calm')) e.takeDamage(currentDmg * 0.15, this, { color: '#3498db' });
                    if (s.type === 'stun' && this.passives.some(p => p.type === 'Electric Nen')) e.takeDamage(currentDmg * 0.15, this, { color: '#f1c40f'});
                });
            }

            // --- DIEGO path passives ---
            // JOHNNY, Infinite Spin bullet, and Tusk drops a Bullet Hole Trap where the enemy stood.
            if (infiniteBullet) e.applyStatus({ type: 'infinite_spin' }, this);
            if (gameEngine.units.some(u => u.active && u.summonerId === this.id && u.passives.some(p => p.type === "Bullet Hole"))) {
                gameEngine.traps.push(new Trap(e.x, e.y, {
                    damage: hitDmg * 0.20, radius: 13, owner: this, color: '#0b0b0b', label: 'BULLET HOLE'
                }));
            }
            // Tusk (Act 4) "An Infinite Energy", consecutive hits on the same target ramp damage.
            if (this.passives.some(p => p.type === "An Infinite Energy")) {
                if (this.lastHitTarget === e) this.consecutiveHits = (this.consecutiveHits || 0) + 1;
                else { this.lastHitTarget = e; this.consecutiveHits = 0; }
            }

            // Diego "Will To Control": a crit locks the enemies it hit in time for 3s.
            if (isCrit && this.passives.some(p => p.type === "Will To Control")) applyTimestop(e, 3, this);
            // Diego "Will To Rule": attacks inflict Bleed.
            if (this.passives.some(p => p.type === "Will To Rule")) e.applyStatus({ type: 'bleed' }, this);
            // Diego "Scary Monsters!" form: attacks also inflict Divine Bleed.
            if (this.scaryFormTimer > 0) e.applyStatus({ type: 'divine_bleed' }, this);

            /* ---------- GYRO on-hit (gainPerHit distinguishes Gyro's bar from Johnny's) ---------- */
            if (this.db.spinBar && this.db.spinBar.gainPerHit) {
                // "Family Of Executioners", anything at 10% health or less is executed outright.
                if (this.passives.some(p => p.type === "Family Of Executioners") && e.active && e.hp > 0 && e.hp <= e.maxHp * 0.10) {
                    e.takeDamage(e.hp + 999999, this, { color: '#e74c3c' });
                    gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 30, "EXECUTED", "#e74c3c"));
                }
                // "Right Eye: Scan", above 400 SPIN, mark everything in range.
                if (this.passives.some(p => p.type === "Right Eye: Scan") && (this.spin || 0) > 400) {
                    e.applyStatus({ type: 'scanned' }, this);
                    // ...and the scan drags every camouflaged enemy in range into the open, once per attack (Dec 14).
                    if (this._scanRevealFrame !== gameEngine._frameId) {
                        this._scanRevealFrame = gameEngine._frameId;
                        const sr = this.getStats().rng;
                        gameEngine.enemies.forEach(ce => {
                            if (ce.active && ce.isCamo && Math.hypot(ce.x - this.x, ce.y - this.y) <= sr) ce.applyStatus({ type: 'revealed', duration: REVEALED_DEFAULT_DURATION }, this);
                        });
                    }
                }
                // "Ball Breaker", at half the bar or better, attacks rot the target.
                if (this.passives.some(p => p.type === "Ball Breaker") && (this.spin || 0) >= this.spinMax * 0.5) e.applyStatus({ type: 'decay' }, this);
            }

            // --- NAOYA line: 24 Frames Per Second, convert an active CC into 'Framed'.
            // Only the final hit of a multi-hit attack applies Framed (this._multiHitFinal). ---
            if (this._multiHitFinal && this.passives.some(p => p.type === "24 Frames Per Second")) {
                const ccIdx = e.statuses.findIndex(s => s.type === 'stun' || s.type === 'confused' || s.type === 'slow');
                if (ccIdx !== -1) { e.statuses.splice(ccIdx, 1); e.applyStatus({ type: 'framed' }, this); }
            }

            // --- NAOYA (Vengeful) triggers ---
            if (this.db.name === "Naoya (Vengeful)") {
                if (e.statuses.some(s => s.type === 'framed')) {
                    // "I TOLD YOU.", Stun, +1 Mach, stacking -30% SPA
                    e.applyStatus({ type: 'stun', duration: 1.5 }, this);
                    this.machStacks = Math.min(3, (this.machStacks || 0) + 1);
                    this.machDecayTimer = 0;
                    this.iToldYouStacks = Math.min(10, (this.iToldYouStacks || 0) + 1);
                    this.iToldYouTimer = 25;
                    // Special Grade Cursed Spirit, Framed hits also apply Bleed
                    if (this.cursedWombState === 'special') e.applyStatus({ type: 'bleed' }, this);
                }
                // Tendrils, Grabbed on Stunned/Confused enemies (runs after "I TOLD YOU." so its Stun chains in)
                if (e.statuses.some(s => s.type === 'stun' || s.type === 'confused')) e.applyStatus({ type: 'grabbed', duration: 3 }, this);
            }

            // --- NAOYA (Top Speed), "The One Who Stands..." / "IS ME!" ---
            // Attacking a Framed enemy activates IS ME! and disables Pillow Fists for 1s. Once per attack.
            if (this.db.name === "Naoya (Top Speed)" && this._multiHitFinal && e.statuses.some(s => s.type === 'framed')) {
                this.isMeStacks = Math.min(20, (this.isMeStacks || 0) + 1);
                this.isMeTimer = 25;
                this.pillowFistsDisabledUntil = Date.now() + 1000;
            }

            // --- GAPPY line: Soft And Wet (random 'steal') + Jojolion (all 3 → permanent Bubbled) ---
            if (this.passives.some(p => p.type === "Soft And Wet")) {
                if (!e._gappySteals) e._gappySteals = {};
                const pick = Math.floor(Math.random() * 3);
                if (pick === 0) { e.applyStatus({ type: 'slow', value: 0.30, duration: 2 }, this); e._gappySteals.momentum = true; }
                else if (pick === 1) { e.applyStatus({ type: 'confused', duration: 1 }, this); e._gappySteals.vision = true; }
                else { e.applyStatus({ type: 'stun', duration: 1 }, this); e._gappySteals.sound = true; }
                if (this.passives.some(p => p.type.includes("Jojolion")) && e._gappySteals.momentum && e._gappySteals.vision && e._gappySteals.sound) {
                    const b = e.statuses.find(s => s.type === 'bubbled');
                    if (b) { b.duration = 999999; b.originalDuration = 999999; }
                    else { e.immunities.bubbled = 0; e.applyStatus({ type: 'bubbled', duration: 999999 }, this); }
                }
            }

            // --- MEGUMI (Ten Shadows) status chain, slow is applied above, then chains ---
            const eHas = (t) => e.statuses.some(s => s.type === t);
            if (this.passives.some(p => p.type === "Divine Dog: Totality") && eHas('slow')) e.applyStatus({ type: 'bleed', duration: 3 }, this);
            if (this.passives.some(p => p.type === "Nue") && eHas('bleed')) e.applyStatus({ type: 'stun', duration: 2 }, this);
            if (this.passives.some(p => p.type === "Toad") && eHas('bleed')) e.applyStatus({ type: 'confused', duration: 2 }, this);
            if (this.passives.some(p => p.type === "Great Serpent") && eHas('confused')) e.applyStatus({ type: 'poison', duration: 5 }, this);

            if (this.db.name === "Sukuna (Heian)") {
                if (this.shrineStep % 2 === 1) e.applyStatus({ type: 'hemorrhage' }, this);
                else e.applyStatus({ type: 'bleed' }, this);
            }

            if ((this.db.statuses && this.db.statuses.some(s => s.type === 'transfiguration') || this.hasEquip(111)) && !this.trueSoulActive) {
                e.applyStatus({ type: 'transfiguration' }, this);
            }

            if (isFryCook || this.hasEquip(112)) e.applyStatus({ type: 'seared', duration: 8 }, this);

            /* --- HYPER TRAIT "Blazing", on-hit ---
               Adds Black Flames to whatever this unit already did, and every hit landed on
               something already burning stokes its damage-over-time higher for 10s. */
            if (this.hasHyperEffect('hyper_blazing')) {
                e.applyStatus({ type: 'black_flames' }, this);
                if (e.statuses.some(s => s.type === 'sun' || s.type === 'burn' || s.type === 'black_flames')) {
                    if (!this.blazingStacks) this.blazingStacks = [];
                    this.blazingStacks.push(10);   // own timer per stack, never refreshed
                }
            }

            /* --- WILD WEST GEAR, on-hit --- */
            // Lasso, "I'll Get You, You Scoundrel!"
            if (this.hasEquip(131)) e.applyStatus({ type: 'grabbed', duration: 2 }, this);
            // Cowboy Hat, "One Legend To Another": an enemy that keeps standing back up gets pricier.
            if (this.hasEquip(132)) {
                if (!this._hatHits) this._hatHits = new Map();
                const hits = (this._hatHits.get(e) || 0) + 1;
                this._hatHits.set(e, hits);
                if (this._hatHits.size > 60) { for (const k of this._hatHits.keys()) if (!gameEngine.enemies.includes(k)) this._hatHits.delete(k); }
            }

            /* --- THE PILLAR MEN, on-hit --- */
            // [Vampiric], from the Stone Mask: Bleed, or Hemorrhage if this unit already Bled.
            if (this.passives.some(p => p.type === "[Vampiric]")) {
                const alreadyBleeds = (this.db.statuses || []).some(s => s.type === 'bleed');
                e.applyStatus({ type: alreadyBleeds ? 'hemorrhage' : 'bleed' }, this);
            }
            // Boiling Blood, Esidisi's attacks always leave a Burn behind.
            if (this.passives.some(p => p.type === "Boiling Blood")) e.applyStatus({ type: 'burn' }, this);
            // Blades Upon Blades, hitting an already-Bleeding target sharpens Kars up.
            if (this.passives.some(p => p.type === "Blades Upon Blades")) {
                if (e.statuses.some(s => s.type === 'bleed')) this.bladesStacks = Math.min(20, (this.bladesStacks || 0) + 1);
                e.applyStatus({ type: 'bleed' }, this);
            }
            // Giant Cartwheel Prison, while the toggle is held.
            if (this.cartwheelActive) e.applyStatus({ type: 'grabbed', duration: 3 }, this);
            // Atmospheric Rift bleeds; Blaze Mode scorches with Sun-Touched.
            if (atmosphericRift) e.applyStatus({ type: 'bleed' }, this);
            if (blazeMode) e.applyStatus({ type: 'sun' }, this);
            // Kars (Perfect Lifeform) transformation modes that ride along on every hit.
            if (this.karsModes && this.karsModes.length) {
                if (this.karsModes.includes('Aves')) {                       // [Winged]
                    e.applyStatus({ type: 'confused', duration: 2 }, this);
                    e.applyStatus({ type: 'vulnerable', value: 0.20, duration: 2 }, this);
                }
                if (this.karsModes.includes('Amphibia')) {                   // [Poison Dart Toxin]
                    e.applyStatus({ type: 'poison' }, this);
                    e.applyStatus({ type: 'decay', duration: 5 }, this);
                }
                if (this.karsModes.includes('Reptilia')) this.coldBloodStacks = Math.min(20, (this.coldBloodStacks || 0) + 1); // [Cold Blood], capped at 20 (Dec 10)
                if (this.karsModes.includes('Perfect') && e.statuses.some(s => s.type === 'stun')) e.applyStatus({ type: 'burn' }, this); // [Solar Hamon]
                // "Life over Living", 50 hits on a Bleeding enemy triggers the next Transformation.
                if (e.statuses.some(s => s.type === 'bleed')) {
                    this.lifeOverLiving = (this.lifeOverLiving || 0) + 1;
                    if (this.lifeOverLiving >= 50) { this.lifeOverLiving = 0; this.nextKarsTransformation(); }
                }
            }
            if (this.hasEquip(117) && e.statuses.some(s => s.type === 'seared') && this.krabbyPattyStacks < 10) this.krabbyPattyStacks++;
            
            if (isBestFriends) {
                if (gameEngine.units.some(u => u.db.name.includes("Patrick") && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng)) e.applyStatus({ type: 'confused', duration: 0.2 }, this);
                if (gameEngine.units.some(u => u.db.name.includes("Mr. Krabs") && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng)) if (this.swapStep === 0) e.applyStatus({ type: 'burn', duration: 3 }, this);
                if (gameEngine.units.some(u => u.db.name.includes("Squidward") && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng)) if (e.hp < e.maxHp * 0.05) e.takeDamage(e.hp + 999, this, { color: '#ff0000' });
            }

            // Yuta Copy
            if (this.db.name.includes("Yuta")) {
                let cs = false, sm = false, sh = false, jl = false;
                if (this.yutaDomainActive) { cs = true; sm = true; sh = true; jl = true; } 
                else {
                    if (this.yutaCopyMode === 'Cursed Speech') cs = true;
                    if (this.yutaCopyMode === 'Sky Manipulation') sm = true;
                    if (this.yutaCopyMode === 'Shrine') sh = true;
                    if (this.yutaCopyMode === "Jacob's Ladder") jl = true;
                }
                if (cs) { e.applyStatus({ type: 'stun', duration: 2 }, this); e.applyStatus({ type: 'slow', value: 0.35, duration: 3 }, this); }
                if (sm) {
                    e.applyStatus({ type: 'bleed', duration: 3 }, this); e.applyStatus({ type: 'confused', duration: 1 }, this);
                    if (Math.random() < 0.10) { e.takeDamage(currentDmg, this, { color: '#3498db' }); gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 30, "ICE BREAKER", "#3498db")); }
                }
                if (sh) { e.applyStatus({ type: 'bleed', duration: 3 }, this); e.applyStatus({ type: 'hemorrhage' }, this); e.takeDamage(e.hp * 0.10, this, { color: '#e74c3c' }); }
                if (jl) { if (e.hp / e.maxHp < 0.25) e.takeDamage(e.hp + 999999, this, { color: '#f1c40f' }); if (e.shieldHits > 0) { e.shieldHits = 0; gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 30, "SHIELD BROKEN", "#f1c40f")); } }
            }
            
            if (this.db.name.includes("Rika") && this.cooldown === 60) e.applyStatus({ type: 'stun', duration: 3 }, this);

            // Higaruma
            if (this.higarumaDomainMode === 'Confess' || this.higarumaDomainMode === 'Denial') { e.applyStatus({type: 'bleed'}, this); if (e.hp / e.maxHp < 0.5) e.takeDamage(e.hp + 999999, this, {color: '#f1c40f'}); }
            if (this.higarumaDomainMode === 'Silence' || this.higarumaDomainMode === 'Denial') e.applyStatus({type: 'confused', duration: 0.5}, this);
            
            // Choso Wing King / Death Painting Tracking
            if (this.wingKingActive) { e.applyStatus({type: 'hemorrhage'}, this); e.applyStatus({type: 'poison'}, this); }
            if (this.db.name.includes("Choso")) {
                if (!e.statuses.some(s => s.type === 'bleed')) {
                    appliedNewBleed = true;
                    e.applyStatus({type: 'bleed'}, this);
                }
            }

            // Gojo Limitless
            if (this.db.name === "Gojo (Strongest)") {
                const step = this.gojoLimitlessStep % 3;
                if (step === 0) e.applyStatus({type: 'confused', duration: 1}, this);
                else if (step === 1) e.applyStatus({type: 'bleed', duration: 2.5}, this);
                else if (step === 2) { e.shieldHits = 0; if (e.hp / e.maxHp < 0.25) e.takeDamage(e.hp + 999999, this, {color: '#8e44ad'}); }
            }
            // Maki Arsenal
            if (this.db.name.includes("Maki") && this.maiSold) {
                const weapon = this.makiForcedWeapon ||['Split Soul Katana', 'Playful Cloud', 'Dragon-Bone'][this.makiWeaponStep % 3];
                if (weapon === 'Split Soul Katana') e.shieldHits = 0; 
                if (weapon === 'Playful Cloud' && e.type === 'Boss') e.takeDamage(currentDmg * 0.3, this);
                if (weapon === 'Dragon-Bone' && e.statuses.some(s => s.type === 'bleed')) { e.statuses = e.statuses.filter(s => s.type !== 'bleed'); e.takeDamage(currentDmg * 0.3, this, {color: '#c0392b'}); }
            }
            // BROTHER
            if (this.db.name === "Aoi Todo (Besto Friendo)" && gameEngine.units.some(u => u.db.name.includes("Yuji") && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng)) {
                e.applyStatus({type: 'confused', duration: 0.5}, this);
            }
            
            // ASCENDER BOOST STATUS LOGIC (leader buffs that grant an on-hit status)
            if (gameEngine) {
                const abStatus = getAscenderBoostMods(this).addStatus;
                if (abStatus) {
                    const alreadyApplies = this.db.statuses && this.db.statuses.some(s => s.type === abStatus);
                    if (!alreadyApplies) e.applyStatus({ type: abStatus }, this);
                }
            }

            // Culling Games Status Applier
            if (this.cullingGameStatuses && this.cullingGameStatuses.length > 0) {
                this.cullingGameStatuses.forEach(st => {
                    e.applyStatus({ type: st, duration: 3 * statusDurationMult }, this);
                });
            }
          });
          this._hitDmgOverride = null;
        };
        runHitPass(0);
        for (let _h = 1; _h < _mhCount; _h++) setTimeout(() => runHitPass(_h), _h * 200);
        currentDmg = _fullHitDmg; // restore for the once-per-attack logic below

        // Ichigo (Hero), the follow-ups that land every second swing.
        if (this._heroEveryOther) {
            // Getsuga…Tensho!: a second strike for 200% that reaches 10 further. Its kills are permanent SPA.
            if (this.passives.some(p => p.type === "Getsuga…Tensho!")) {
                const reach = pickTargets(currentRng + 10).filter(e => e.active);
                reach.forEach(e => e.takeDamage(_fullHitDmg * 2.0, this, { shieldPierce: 1, color: '#3498db' }));
                const killed = reach.filter(e => !e.active).length;
                if (killed > 0) this.getsugaKills = (this.getsugaKills || 0) + killed;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 58, killed > 0 ? `GETSUGA… TENSHO! -${(killed * 0.1).toFixed(1)}s SPA` : "GETSUGA… TENSHO!", "#3498db"));
            }
            // The Blade is Me: two more strikes for half, a beat apart.
            if (this.passives.some(p => p.type === "The Blade is Me")) {
                this.delayedHits.push({ timer: 0.15, dmg: _fullHitDmg * 0.5, targets: [...targets] });
                this.delayedHits.push({ timer: 0.30, dmg: _fullHitDmg * 0.5, targets: [...targets] });
            }
        }

        // D4C roles resolve once per attack, not once per enemy struck.
        if (this.funnyRole === "Bomber") {
            this.detonateFunnyStatuses = false;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "a world ends.", "#e74c3c"));
            this.active = false;                                  // one shot, then he's gone
        } else if (this.funnyRole === "Overwhelmer") {
            // Its children are barred from rolling Overwhelmer, so this never runs away.
            const origin = gameEngine.units.find(u => u.active && u.id === this.funnyOrigin) || this;
            const born = gameEngine.spawnFunnyClone(origin, this.x + (Math.random() - 0.5) * 60, this.y + (Math.random() - 0.5) * 60, false);
            if (born) born.funnyOrigin = this.funnyOrigin;
        }

        // Resolve Choso Death Painting stack
        if (appliedNewBleed && this.deathPaintingStacks < 10) this.deathPaintingStacks++;

        if (this.passives.some(p => p.type === "The Judge's Gavel") && !this.perfectStats) {
            this.tempDmgMod = 1 + (Math.random() > 0.5 ? 0.5 : -0.5);
            this.tempSpaMod = 1 + (Math.random() > 0.5 ? 0.25 : -0.25);
            this.tempRngMod = 1 + (Math.random() > 0.5 ? 0.5 : -0.5);
            if (this.tempDmgMod === 1.5 && this.tempSpaMod === 0.75 && this.tempRngMod === 1.5) this.perfectStats = true;
        }
        if (this.passives.some(p => p.type === "Untapped Potential") && Math.random() < 0.1) { if (this.untappedDmg < 0.5) this.untappedDmg += 0.05; this.untappedRng += 0.075; }
        // "Honto ni honto ni..", every swing Tusk (Act 4) takes feeds Johnny's bar.
        if (this.db.followsSummoner && gameEngine) {
            const j = gameEngine.units.find(u => u.active && u.id === this.summonerId);
            if (j && j.passives.some(p => p.type === '"Honto ni honto ni.."')) {
                j.spin = Math.min(j.spinMax, (j.spin || 0) + 5 * j.spinGainMult());
            }
        }
        // GYRO, "Rotational Force": 50 SPIN per enemy struck, so wide hits wind up fastest.
        if (this.db.spinBar && this.db.spinBar.gainPerHit) {
            const gain = this.db.spinBar.gainPerHit * Math.max(1, targets.length);
            this.spin = Math.min(this.spinMax, (this.spin || 0) + gain);
            this.trySpinPact();     // a hit that tops the bar off seals the pact on the spot
            if (this.goldenReady) {
                this.goldenReady = false;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, "GOLDEN RATIO!", "#f1c40f"));
                if (typeof trackQuestProgress === 'function') trackQuestProgress('JOHNNY_GOLDEN', {});
            }
        }
        if (this.passives.some(p => p.type === "Jujutsu Prodigy")) this.delayedHits.push({ timer: 0.1, dmg: currentDmg * 0.5, targets: [...targets] });
        if (this.passives.some(p => p.type === "Divergent Fist")) this.delayedHits.push({ timer: 0.5, dmg: currentDmg * 0.5, targets: [...targets] });
        if (this.passives.some(p => p.type === "Dual Bladed")) this.delayedHits.push({ timer: 0.5, dmg: currentDmg * 0.5, targets: [...targets] }); // Ichigo (Dual Blade)
        
        if (this.passives.some(p => p.type === "'Where is he?!'")) {
            const hasSukuna = gameEngine.units.some(u => u.db.name.includes("Sukuna") && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng);
            if (!hasSukuna && allEnemies.length > 0) {
                const randEnemy = allEnemies[Math.floor(Math.random() * allEnemies.length)];
                if (Math.hypot(randEnemy.x - this.x, randEnemy.y - this.y) <= currentRng) randEnemy.takeDamage(currentDmg * 1.5, this, {color: '#f1c40f'});
            }
        }
        
        if (this.db.name === "Gojo (Strongest)") this.gojoLimitlessStep++;
        // Clash Fusion, LOVE ME, HATE ME, KILL ME ramp (per attack, caps at 20 stacks)
        if (this.passives.some(p => p.type === "LOVE ME, HATE ME, KILL ME")) this.clashStacks = Math.min(20, (this.clashStacks || 0) + 1);

        // --- PET per-attack updates ---
        if (this.hasPetPassive('building_tempo')) this.petSpaStacks = Math.min(10, (this.petSpaStacks || 0) + 1); // Lofi Boy's Dog
        if (this.hasPetPassive('3_cores')) this.petCoreStep = ((this.petCoreStep || 0) + 1) % 3; // Panda
        if (this.hasPetPassive('honk') && Math.random() < 0.25) { // Annoying Goose, [HOOOONK!]
            const honkRng = this.getStats().rng;
            allEnemies.forEach(en => { if (en.active && Math.hypot(en.x - this.x, en.y - this.y) <= honkRng) en.applyStatus({ type: 'confused', duration: 2 }, this); });
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "HONK!", "#f1c40f"));
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: honkRng, color: "rgba(241,196,15,0.25)", duration: 0.3 }));
        }
        if (this.db.name.includes("Maki") && this.maiSold && (!this.makiForcedWeapon || this.makiForcedWeapon !== 'Dragon-Bone')) this.makiWeaponStep++;
         if (this.hasEquip(121)) this.jetBlackStep++;
        if (this.hasEquip(122)) this.cursedWombStep++;
        if (this.hasEquip(129)) { // Chain of 1000 Miles
            this.chainOf1000MilesStacks++;
            if (this.chainOf1000MilesStacks > 50) this.chainOf1000MilesStacks = 0; // 50 * 5% = 250%
        }

        // Doodler
        if (this.passives.some(p => p.type === "The Doodler") || (this.isClone && this.clonesCanSummon)) {
             const allDoodles = gameEngine.units.filter(u => u.active && u.db.name === "The Doodle");
             if (allDoodles.length >= 100) {
                 allDoodles.forEach(u => { gameEngine.visualEffects.push(new VisualEffect('circle', {x:u.x, y:u.y, size:40, color:'#000', duration:0.5})); u.sell(true); });
                 showNotification("CRITICAL MASS! 100 Doodles detected. Reality collapsed.", "error"); return;
             }
             if (Math.random() < 0.25) {
                 const isEmpowered = (this.imaginationActive || this.clonesCanSummon);
                 const spawnCap = isEmpowered ? 99 : 10;
                 if (allDoodles.length < spawnCap) {
                      const newClone = gameEngine.spawnUnitFromPassive(this);
                      if (newClone) {
                          gameEngine.units.filter(u => u.active && u.db.name === "The Doodle").forEach(u => { gameEngine.visualEffects.push(new VisualEffect('circle', {x:u.x, y:u.y, size:20, color:'#000', duration:0.3})); });
                          if (isEmpowered && (allDoodles.length + 1) >= 30) {
                              const original = gameEngine.units.find(u => !u.isClone && u.db.name === "The Doodle");
                              if (original && !original.imaginationCapReached) {
                                  original.imaginationCapReached = true; original.imaginationTimer = 60;
                                  showNotification("DOODLE INSTABILITY REACHED! 60s until collapse!", "error");
                              }
                          }
                      }
                 }
             }
        }

        if (this.yujiDismantleCharge) {
            this.yujiDismantleCharge = false;
            gameEngine.units.forEach(u => {
                if (u.id !== this.id && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng) {
                    u.tempDmgBuff = 0.25;
                    u.tempDmgBuffTimer = 60;
                    gameEngine.visualEffects.push(new DamageNumber(u.x, u.y - 30, "DISMANTLE BUFF", "#e74c3c"));
                }
            });
            if (!this.yujiHoldingBack) {
                this.useAbility("[Holding Back]");
            }
        }
        
        if (this.passives.some(p => p.type === 'Reality Overwrite')) this.dioStatusStep = (this.dioStatusStep + 1) % 3;
        if (this.passives.some(p => p.type === 'Mangekyō')) this.itachiStep = (this.itachiStep || 0) + 1;
        if (this.db.name.includes("Yuji")) this.yujiStep++;
        if (this.db.name === "Sukuna (Heian)") this.shrineStep++;

        if (this.passives.some(p => p.type === 'Hollow Mask')) {
            this.hollowMaskCount++;
            if (this.hollowMaskCount >= 3) { this.hollowMaskReady = true; this.hollowMaskCount = 0; } 
            else { this.hollowMaskReady = false; }
        }
        if (this.hasEquip(108) && !this.vastolordeActive && this.vastolordeCooldown <= 0 && Math.random() < 0.25) { this.vastolordeActive = true; this.vastolordeTimer = 15; this.vastolordeCooldown = 30; }
        if (this.hasEquip(109)) { this.nyoiboCount++; if (this.nyoiboCount >= 10) { this.nyoiboCount = 0; this.yeouiCount++; if (this.yeouiCount >= 5) { this.yeouiCount = 0; } } }
        if (this.hasEquip(105)) { this.berserkerHits--; if (this.berserkerHits <= 0) this.sell(); }

        if (this.db.name.includes("Yuta") && this.rikaRef && this.rikaRef.active) {
            this.rikaRef.angle = Math.atan2(target.y - this.rikaRef.y, target.x - this.rikaRef.x);
            this.rikaRef.attack(target, allEnemies, this.rikaRef.getStats());
        }

        // Ulquiorra counts his swings: the fifth is a Luz de la Luna, the thirtieth throws a spear.
        this.afterUlquiorraAttack(stats);
        // Grimmjow counts his too: the fifth screeches, the tenth throws claws.
        this.afterGrimmjowAttack(stats);
        /* THE CLASH, [CONFLICT]. One swing in ten is aimed at the wrong person, and it is worth
           far more than the one it replaced. */
        if (this.db.clashVU && this.clashIs('Ichigo')) this.clashConflictSwing(stats);

        /* ALUCARD, [Blood Frenzy]. Every hit sets off the blood already on what it hit. The
           statuses the attack would have applied are suppressed while it runs, so detonating is
           the only thing his attacks do. */
        if (this.bloodFrenzy && gameEngine) {
            const _rng = this.getStats(true).rng;
            (gameEngine.enemies || []).forEach(e => {
                if (!e.active || Math.hypot(e.x - this.x, e.y - this.y) > _rng) return;
                const blood = (e.statuses || []).filter(s => s.type === 'bleed' || s.type === 'hemorrhage' || s.type === 'divine_bleed');
                if (!blood.length) return;
                e.statuses = (e.statuses || []).filter(s => !blood.includes(s));
                e.takeDamage(stats.dmg * 0.30 * blood.length, this, { color: '#8b0000' });
            });
        }

        /* THE CLASH. Every swing changes hands, and which hand it is in decides what it does.
           The side is flipped AFTER the swing so the stats that built it still describe it. */
        if (this.db.clashVU) {
            // Lanza del Relámpago is Ulquiorra's alone.
            if (this.clashIs('Ulquiorra')) this.throwLanza(stats, CLASH_VU.lanza);
            this.clashIchigo = !this.clashIchigo;
        }

        /* MAI, Terrible Construction. Six that do nothing special and a seventh that does. */
        if (this.passives.some(p => p.type === 'Terrible Construction')) {
            this.maiShot = ((this.maiShot || 0) + 1) % MAI.terribleEvery;
            if (this.maiShot === 0) {
                this.pendingAttackMod = { name: "Terrible Construction", dmgMult: MAI.terribleMult, oneShot: true };
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "7th!", "#c0392b"));
            }
        }
        // ...and the next gun comes up.
        this.advanceGun();

        // A machine, or a Junpei who was never going to last, counts what it has left.
        this.afterUltronAttack(stats);
        /* Every completed attack in the game ends here, which is where Ultron's economy reads
           it from: the bar he fills off it, and the husks that were waiting for someone to go
           first. */
        this.broadcastAttack();
    }

    /* ================= ULTRON: THE MACHINE POINTS ECONOMY =================
       Ultron (Unyeilding) does not buy his summons with money. [Reconstruction] fills off every
       attack made in his Range, a full bar converts into one stack of [MACHINES], and the
       Machine menu spends those. Machines breaking in his Range pay most of a bar back. */

    // Told by broadcastAttack that an attack landed somewhere. Anything that counts attacks
    // other units make belongs here rather than in its own pass over the field.
    broadcastAttack() {
        if (!gameEngine || !gameEngine.units) return;
        const feeds = (u) => u.passives.some(p => /MORE OF ME/.test(p.type));
        gameEngine.units.forEach(u => {
            if (!u.active || u.id === this.id) return;
            if (Math.hypot(u.x - this.x, u.y - this.y) > u.getStats(true).rng) return;
            if (feeds(u)) u.gainReconstruction(ULTRON.perAttack);
            // Mindless: this is the ally going first that a husk has been waiting for.
            if (u.passives.some(p => p.type === 'Mindless')) u.mindlessReady = true;
        });
        // His own swing feeds the bar too, and that is all it does.
        if (feeds(this)) this.gainReconstruction(ULTRON.perAttack);
    }

    gainReconstruction(pct) {
        this.reconstruction = (this.reconstruction || 0) + pct;
        // A single large payout can fill the bar more than once over, so this loops.
        while (this.reconstruction >= ULTRON.reconMax) {
            this.reconstruction -= ULTRON.reconMax;
            this.gainMachineStack();
        }
    }

    /* "The more, the merrier." One full bar, one stack of [MACHINES], and every Machine Factory
       he owns hears about it: Fabrication Demands is driven by HIS income, not by its own work. */
    gainMachineStack() {
        this.machines = (this.machines || 0) + 1;
        if (!gameEngine) return;
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 58, "⚙️ [MACHINES] x" + this.machines, "#f1c40f"));
        gameEngine.units.forEach(f => {
            if (!f.active || f.summonerId !== this.id) return;
            if (!f.passives.some(p => p.type === 'Fabrication Demands')) return;
            f.manufacturing = (f.manufacturing || 0) + 1;
            if (f.manufacturing >= ULTRON.factoryMax) { f.manufacturing = 0; f.runFactory(); }
        });
        if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
    }

    /* Self-Replication, then Planned Obsolessence once it has done it ten times. The husk is
       built in ULTRON's Range rather than the factory's, which is what the sheet says, and it
       belongs to Ultron so it does not vanish when the factory wears out. */
    runFactory() {
        if (!gameEngine) return;
        const boss = gameEngine.units.find(u => u.active && u.id === this.summonerId);
        if (!boss) return;
        if (!boss.spawnMachine(214, { silent: true })) return;
        this.factoryBuilt = (this.factoryBuilt || 0) + 1;
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "SELF-REPLICATION", "#e67e22"));
        if (this.factoryBuilt >= ULTRON.factorySummons) this.breakSummon("PLANNED OBSOLESSENCE");
    }

    /* Puts a machine on the board, owned by this unit. The spot is found by sweeping out from
       the builder in tight rings, the same way Gojo's orbs are placed, so machines land around
       the unit that owns them instead of wandering off to a corner of the map. */
    spawnMachine(dbId, opts = {}) {
        if (!gameEngine) return null;
        const from = opts.origin || this;
        let spot = null;
        /* opts.at: a spot the player picked from the Machine menu (Dec 13). It is used exactly
           as given, or not at all, so nothing is spent on a husk that lands somewhere else. */
        if (opts.at) {
            if (!gameEngine.isValidPlacement(opts.at.x, opts.at.y)) {
                if (!opts.silent) showNotification("Can't build there.", 'error');
                return null;
            }
            spot = { x: opts.at.x, y: opts.at.y };
        }
        const startA = Math.random() * Math.PI * 2;
        for (let r = 45; r <= 150 && !spot; r += 25) {
            for (let k = 0; k < 10; k++) {
                const a = startA + k * (Math.PI / 5);
                const cx = from.x + Math.cos(a) * r, cy = from.y + Math.sin(a) * r;
                if (gameEngine.isValidPlacement(cx, cy)) { spot = { x: cx, y: cy }; break; }
            }
        }
        if (!spot) spot = gameEngine.findClosestValidPlacement(from.x, from.y, 220);
        if (!spot) {
            if (!opts.silent) showNotification("There is nowhere to build it.", 'error');
            return null;
        }
        const db = UNITS_DB.find(u => u.id === dbId);
        const src = { dbId, uid: 'machine_' + this.id + '_' + Math.random().toString(36).slice(2), level: 0, grade: 'S', trait: null, stars: 0 };
        const made = new Unit(spot.x, spot.y, src, -1, { summonerId: this.id });
        /* A summon with no sheet of its own takes its Range from whoever made it and a share of
           their Damage, fixed at the moment it is made. */
        if (db && db.inheritsFromSummoner) {
            const mine = this.getStats(true);
            made.inheritedDmg = mine.dmg * db.inheritsFromSummoner;
            made.inheritedRng = mine.rng;
        }
        gameEngine.units.push(made);
        if (typeof made.onPlace === 'function') made.onPlace();
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: spot.x, y: spot.y, size: 34, color: 'rgba(149,165,166,0.55)', duration: 0.4 }));
        if (!opts.silent && db) gameEngine.visualEffects.push(new DamageNumber(spot.x, spot.y - 24, db.name.toUpperCase(), "#95a5a6"));
        return made;
    }

    /* A machine reaching the end of its life. This deliberately avoids sell() and shatter():
       a summon shares its summoner's uid, so shattering one would ban the summoner from being
       placed again. Everything that wants to hear about it hears about it here. */
    breakSummon(label) {
        if (!this.active) return;
        this.active = false;
        if (!gameEngine) return;
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 30, color: 'rgba(127,140,141,0.6)', duration: 0.35 }));
        if (label) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 32, label, "#7f8c8d"));
        /* Living Wires: three more husks where this one stood, owned by whoever owned it. They
           are plain Mechanical Husks, which do not split, so this cannot run away with itself. */
        if (this.passives.some(p => p.type === 'Living Wires')) {
            const boss = gameEngine.units.find(u => u.active && u.id === this.summonerId);
            if (boss) {
                for (let i = 0; i < ULTRON.livingWires; i++) boss.spawnMachine(214, { silent: true, origin: this });
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "LIVING WIRES", "#f1c40f"));
            }
        }
        /* JUNPEI (TRANSFIGURED), Not Made To Live. He was only ever going to get ten swings, and
           what he leaves behind is the point of him. */
        if (this.passives.some(p => p.type === 'Not Made To Live')) {
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id) return;
                if (!getUnitTags(u).includes('Cursed Spirit')) return;
                const mult = /Mahito/i.test(u.db.name) ? JUNPEI_TRANSFIGURED.mahitoMult : 1;
                const gain = JUNPEI_TRANSFIGURED.cursedSpiritBuff * mult;
                u.permDmgBoost = (u.permDmgBoost || 1) * (1 + gain);
                gameEngine.visualEffects.push(new DamageNumber(u.x, u.y - 40, "+" + Math.round(gain * 100) + "% DMG", "#8e44ad"));
            });
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 58, "NOT MADE TO LIVE", "#8e44ad"));
        }

        notifySummonBroke(this);
        if (gameEngine.selectedUnit === this) gameEngine.hideUnitControl && gameEngine.hideUnitControl();
    }

    // Worn Down / Quick To Break / the factory's counterpart: a machine has so many swings in it.
    afterUltronAttack() {
        const limit = this.db.breaksAfter;
        if (!limit) return;
        this.summonAttacks = (this.summonAttacks || 0) + 1;
        if (this.summonAttacks >= limit) {
            this.breakSummon(this.db.breakLabel || (this.passives.some(p => p.type === 'Worn Down') ? "WORN DOWN" : "QUICK TO BREAK"));
        }
    }

    /* ================= CID KAGENOU ================= */

    /* Is there anything in Range worth hitting yet? A Stun, a Slow or anything else holding an
       enemy still, or a status that has just expired on one. The last of those is edge-triggered
       off what he saw a tick ago, since nothing else records an expiry. */
    cidOpening(enemies) {
        enemies = enemies || (gameEngine ? gameEngine.enemies : []) || [];
        const rng = this.getStats(true).rng;
        const near = enemies.filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng);
        const held = ['stun', 'freeze', 'slow', 'grabbed', 'sleeping', 'confused', 'blinded'];
        if (near.some(e => (e.statuses || []).some(s => held.includes(s.type)) || e.isStunned)) return true;
        return !!this.cidExpirySeen;
    }

    /* ================= ICHIGO (VASTOLORDE) and the CLASH ================= */

    // Which half of the clash is swinging. Everything on its sheet is gated on this.
    clashState() { return this.clashIchigo ? 'Ichigo' : 'Ulquiorra'; }
    clashIs(side) { return this.db.clashVU && this.clashState() === side; }

    // How long the Cero has been held, and what that makes the next shot.
    ceroTier() {
        return (this.ceroCharge || 0) >= CLASH_VU.fullChargeAt ? CLASH_VU.ceroFull : CLASH_VU.ceroShort;
    }

    updateClash(dt, enemies) {
        // Cero Charge: he holds it, and holding it is worth something per second.
        if (this.ceroCharging) {
            this.ceroCharge = (this.ceroCharge || 0) + dt;
            this.isStunned = true;
            this.stunTimer = Math.max(this.stunTimer || 0, 0.5);
            this.selfStun = true;
        }

        if (!this.db.clashVU) return;

        /* [CONFLICT] is open whenever either of them has company, and while it is open Ichigo is
           not really fighting the enemy at all. */
        const reach = this.getStats(true).rng * CLASH_VU.allyRange;
        this.clashCompany = gameEngine ? gameEngine.units.some(u => u.active && u.id !== this.id &&
            Math.hypot(u.x - this.x, u.y - this.y) <= reach) : false;

        if (this.feralTimer > 0) {
            this.feralTimer -= dt;
            if (this.feralTimer <= 0) this.feralStacks = 0;
        }
    }

    /* [CONFLICT] landing: the blow meant for the enemy goes into Ulquiorra, which hurts the whole
       field twice over and brings [END IT] one step closer. */
    clashConflictSwing(stats) {
        if (!this.clashCompany || Math.random() >= CLASH_VU.conflictChance) return false;
        const rng = stats.rng;
        (gameEngine.enemies || []).forEach(e => {
            if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng) {
                e.takeDamage(stats.dmg * CLASH_VU.conflictMult, this, { color: '#e74c3c' });
            }
        });
        this.hunt = (this.hunt || 0) + 1;
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: rng, color: 'rgba(231,76,60,0.4)', duration: 0.4 }));
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 56, "[CONFLICT] · [HUNT] " + this.hunt + "/" + CLASH_VU.huntMax, "#e74c3c"));
        if (this.hunt >= CLASH_VU.huntMax) this.clashEndIt();
        return true;
    }

    /* [END IT]. The clash shatters and the Vastolorde stands up out of it, keeping whichever of
       each stat was better and everything either of them was carrying. */
    clashEndIt() {
        if (!gameEngine) return;
        const mine = this.getStats();
        const target = UNITS_DB.find(u => u.name === "Ichigo (Vastolorde)");
        if (!target) return;
        const keptPassives = (this.passives || []).filter(p => p.obtained);
        const keptTags = (this.extraTags || []).slice();
        const keptBuffs = (this.timedBuffs || []).slice();
        const equip = (this.fusionEquipIds || []).slice();
        const pets = (this.fusionPetIds || []).slice();
        const traits = (this.sourceUnit.fusionTraits || []).slice();
        const x = this.x, y = this.y;

        this.active = false;
        gameEngine.visualEffects.push(new VisualEffect('circle', { x, y, size: 120, color: 'rgba(231,76,60,0.6)', duration: 1.0 }));
        gameEngine.visualEffects.push(new DamageNumber(x, y - 70, "[END IT]", "#e74c3c"));

        const src = { dbId: target.id, uid: 'endit_' + Math.random().toString(36).slice(2), level: this.level, grade: this.sourceUnit.grade || 'S', trait: null, stars: this.sourceUnit.stars || 0, fusionTraits: traits };
        const born = new Unit(x, y, src, -1);
        if (equip.length) {
            born.fusionEquipIds = equip;
            born.equipmentId = equip[0];
            born.equipData = EQUIPMENT_DB.find(e => e.id === equip[0]) || null;
            born.fusionEquipData = equip.map(id => EQUIPMENT_DB.find(e => e.id === id)).filter(Boolean);
            equip.forEach(eid => born.applyEquipmentInit(eid));
        }
        if (pets.length) born.fusionPetIds = pets;
        if (keptTags.length) born.extraTags = keptTags;
        born.timedBuffs = keptBuffs;
        keptPassives.forEach(p => { if (!born.passives.some(x2 => x2.type === p.type)) born.passives.push(p); });

        /* Whichever number was better. The clash is read live and the Vastolorde's own stats are
           read raw, then the difference is kept as a flat boost rather than a swapped sheet. */
        const his = born.getStats(true);
        born.clashKeep = {
            dmg: Math.max(mine.dmg, his.dmg),
            rng: Math.max(mine.rng, his.rng),
            spa: Math.min(mine.spa, his.spa)
        };
        gameEngine.units.push(born);
        if (typeof born.onPlace === 'function') born.onPlace();
        showNotification("Ichigo (Vastolorde) walks out of it.", 'error');
        if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(born);
    }

    /* ================= MAI ================= */

    updateMai(dt, enemies) {
        if (!gameEngine) return;

        /* "Maki? Maki!" Her sister does not get to stand next to her. Anything called Maki is
           shattered the moment it comes into Range, and she is worth half again for it. */
        if (this.passives.some(p => /Maki\? Maki/.test(p.type))) {
            const rng = this.getStats(true).rng;
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id) return;
                if (!/^Maki\b/.test(u.db.name)) return;
                if (Math.hypot(u.x - this.x, u.y - this.y) > rng) return;
                this.makiStacks = (this.makiStacks || 0) + 1;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 56, "MAKI? MAKI!", "#c0392b"));
                u.shatter();
            });
        }

        if (!this.db.maiArsenal) return;
        if (this.gunLockTimer > 0) {
            this.gunLockTimer -= dt;
            if (this.gunLockTimer <= 0) this.gunLock = null;
        }

        /* Discombobulation. Anything close enough is Confused instead of Stunned, whether or not
           a Stun was ever coming, which is why this does not sit in the status code. */
        const close = this.getStats(true).rng * MAI.discombobulateRange;
        (enemies || gameEngine.enemies || []).forEach(e => {
            if (!e.active || Math.hypot(e.x - this.x, e.y - this.y) > close) return;
            if (e.isStunned) { e.isStunned = false; e.stunTimer = 0; }
            e.statuses = (e.statuses || []).filter(s => s.type !== 'stun');
            if (!(e.statuses || []).some(s => s.type === 'confused')) {
                e.applyStatus({ type: 'confused', duration: MAI.discombobulateTime }, this);
            }
        });
    }

    /* ================= THE AINZ LINE ================= */

    manaMax() { return this.manaCap != null ? this.manaCap : AINZ.manaStart; }

    gainMana(n) {
        if (!this.db.manaBar) return;
        this.mana = Math.max(0, Math.min(this.manaMax(), (this.mana || 0) + n));
    }

    updateAinz(dt, enemies) {
        /* LONE SKELETON, Alone. Anything that comes near sends him somewhere else, slowly, which
           is the only thing he does. */
        if (this.passives.some(p => p.type === 'Alone') && gameEngine) {
            const reach = this.getStats(true).rng * 0.25;
            const crowd = gameEngine.units.filter(u => u.active && u.id !== this.id &&
                Math.hypot(u.x - this.x, u.y - this.y) <= reach);
            if (crowd.length) {
                let ax = 0, ay = 0;
                crowd.forEach(u => { ax += this.x - u.x; ay += this.y - u.y; });
                const d = Math.hypot(ax, ay) || 1;
                const nx = this.x + (ax / d) * 28 * dt, ny = this.y + (ay / d) * 28 * dt;
                if (gameEngine.canWalkTo(nx, ny)) { this.x = nx; this.y = ny; }
            }
        }

        if (!this.db.manaBar) return;
        // The bar starts full (1,000). Set here rather than at construction so a unit that
        // transforms into Ainz (Overlord) mid-match gets it too.
        if (this.mana == null) this.mana = this.manaMax();

        // [MANA] Points: a slow refill at all times, and the full rate once he has been quiet
        // for three seconds (Dec 13: the quiet-only rule almost never fired mid-fight).
        const quiet = (this.timeSinceLastAttack || 0) >= AINZ.manaIdle;
        this.gainMana(this.manaMax() * (quiet ? AINZ.manaRegen : AINZ.manaRegenAlways) * dt);

        /* Preparation Boosting: the bar pours away and every hundred points comes back as
           Damage. The stacks share one clock, which each new one resets. */
        if (this.prepBoosting) {
            const drain = this.manaMax() * AINZ.prepDrain * dt;
            const spent = Math.min(this.mana || 0, drain);
            this.mana -= spent;
            this.prepCarry = (this.prepCarry || 0) + spent;
            while (this.prepCarry >= AINZ.prepPer) {
                this.prepCarry -= AINZ.prepPer;
                this.prepStacks = (this.prepStacks || 0) + 1;
                this.prepTimer = AINZ.prepDuration;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 58, "+" + Math.round(AINZ.prepGain * 100) + "% DMG x" + this.prepStacks, "#16a085"));
            }
            if ((this.mana || 0) <= 0) this.prepBoosting = false;
        }
        if (this.prepTimer > 0) {
            this.prepTimer -= dt;
            if (this.prepTimer <= 0) { this.prepStacks = 0; this.prepCarry = 0; }
        }

        /* Nullification: Emotions turns boosts into mana rather than stats; the conversion itself
           happens where the boost lands (addTimedBuff), this just pays out what it banked. */
        if (this.emotionsOff && this.emotionBank) {
            const pay = Math.min(this.emotionBank, this.emotionBank * dt * 2);
            this.emotionBank -= pay;
            this.gainMana(pay);
            if (this.emotionBank < 0.5) this.emotionBank = 0;
        }

        // The three world spells that run for a minute.
        this.tickOverlordWorld(dt, enemies);
    }

    tickOverlordWorld(dt, enemies) {
        enemies = enemies || (gameEngine ? gameEngine.enemies : []) || [];
        const rng = this.getStats(true).rng;

        /* The Goal Of All Life Is Death. Everything on the map rots, and anything in Range that
           has rotted twenty times over starts coming apart. */
        if (this.goalTimer > 0) {
            this.goalTimer -= dt;
            this.goalTick = (this.goalTick || 0) + dt;
            if (this.goalTick >= 1) {
                this.goalTick = 0;
                enemies.forEach(e => {
                    if (!e.active) return;
                    e.applyStatus({ type: 'decay' }, this);
                    e.applyStatus({ type: 'transfiguration' }, this);
                    const t = (e.statuses || []).find(s => s.type === 'transfiguration');
                    if (t && (t.stacks || 1) >= 20 && Math.hypot(e.x - this.x, e.y - this.y) <= rng) {
                        e.takeDamage(this.getStats().dmg * 0.15, this, { isDot: true, color: '#16a085' });
                    }
                });
            }
        }

        /* Greater Time Stop. Nothing moves, immunity or not, and he spends the minute working
           through every low spell he knows. */
        if (this.timeStopTimer > 0) {
            this.timeStopTimer -= dt;
            this.emotionsOff = true;
            enemies.forEach(e => { if (e.active) { e.isStunned = true; e.stunTimer = Math.max(e.stunTimer || 0, 1); } });
            this.timeStopCast = (this.timeStopCast || 0) + dt;
            if (this.timeStopCast >= 4) {
                this.timeStopCast = 0;
                const low = OVERLORD_SPELLS.filter(s => s.tier === 0 && s.mod);
                const pick = low[(this.timeStopIdx = ((this.timeStopIdx || 0) + 1) % low.length)];
                if (pick) this.pendingAttackMod = { name: pick.name, ...pick.mod, oneShot: true };
            }
            if (this.timeStopTimer <= 0) this.emotionsOff = false;
        }

        /* Create High Tier Undead. One up the track per swing, carrying what he hits for. */
        if (this.undeadTimer > 0) {
            this.undeadTimer -= dt;
            this.undeadTick = (this.undeadTick || 0) + dt;
            if (this.undeadTick >= this.getStats().spa && gameEngine && gameEngine.paths) {
                this.undeadTick = 0;
                const hp = this.getStats().dmg;
                const path = gameEngine.paths[Math.floor(Math.random() * gameEngine.paths.length)];
                gameEngine.pathSummons.push(new PathSummon(path, path.length - 1, hp, hp, "#16a085", this.id, 12));
            }
        }
    }

    /* Casting. Anything that is only a modifier on the next swing is handled by the table; the
       rest have verbs of their own. */
    castOverlordSpell(spell) {
        if (!spell || !gameEngine) return false;
        const worldSpell = spell.tier === 2;
        if ((this.mana || 0) < spell.cost) { showNotification("Not enough [MANA].", 'error'); return false; }
        this.mana -= spell.cost;
        // A world spell burns the ceiling as well as what is under it.
        if (worldSpell) this.manaCap = Math.max(100, this.manaMax() - spell.cost);

        if (spell.mod) {
            this.pendingAttackMod = { name: spell.name, ...spell.mod, oneShot: !spell.shots };
            if (spell.shots) this.addTimedAttackMod({ name: spell.name, ...spell.mod }, spell.shots * this.getStats().spa);
        } else if (spell.id === 'earthen') {
            showNotification("Pick a spot on the track...", 'info');
            gameEngine.placementCallback = (x, y) => {
                gameEngine.traps.push(new Trap(x, y, {
                    mode: 'hit', radius: 20, uses: 3, owner: this, color: '#8d6e63', label: 'RAVINE',
                    damageFn: () => this.getStats().dmg * 0.10, status: { type: 'grabbed' }
                }));
                gameEngine.visualEffects.push(new DamageNumber(x, y - 18, "RAVINE", "#8d6e63"));
            };
        } else if (spell.id === 'teleport') {
            showNotification("Pick anywhere free on the map...", 'info');
            gameEngine.placementCallback = (x, y) => {
                const spot = gameEngine.isValidPlacement(x, y) ? { x, y } : gameEngine.findClosestValidPlacement(x, y, 300);
                if (!spot) return showNotification("Nowhere to stand there.", 'error');
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 50, color: 'rgba(22,160,133,0.6)', duration: 0.4 }));
                this.x = spot.x; this.y = spot.y;
            };
        } else if (spell.id === 'grasp_heart') {
            this.pendingAttackMod = { name: "Grasp Heart", aoe: 'None', aoeVal: 0, oneShot: true };
            this.graspHeart = true;
        } else if (spell.id === 'goal_of_life') {
            this.goalTimer = 60;
        } else if (spell.id === 'time_stop') {
            this.timeStopTimer = 60;
        } else if (spell.id === 'undead') {
            this.undeadTimer = 60;
        } else if (spell.id === 'equipment') {
            showNotification("Pick an ally to equip...", 'info');
            gameEngine.targetingAbilityCallback = (target) => { if (target) this.createGreaterEquipment(target); };
        }

        gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 70, color: 'rgba(22,160,133,0.55)', duration: 0.6 }));
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 62, spell.name.toUpperCase(), "#16a085"));
        if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
        return true;
    }

    /* Create Greater Equipment: something it is not already wearing, then a pet, then nothing.
       Granted for the match only, so nothing is written back to the save. */
    createGreaterEquipment(target) {
        const worn = (target.fusionEquipIds && target.fusionEquipIds.length) ? target.fusionEquipIds.slice()
                   : (target.equipmentId != null ? [target.equipmentId] : []);
        const spare = EQUIPMENT_DB.filter(e => !worn.includes(e.id));
        if (spare.length) {
            const pick = spare[Math.floor(Math.random() * spare.length)];
            target.fusionEquipIds = [...worn, pick.id];
            if (target.equipmentId == null) {
                target.equipmentId = pick.id;
                target.equipData = pick;
            }
            target.fusionEquipData = target.fusionEquipIds.map(id => EQUIPMENT_DB.find(e => e.id === id)).filter(Boolean);
            target.applyEquipmentInit(pick.id);
            target._statsCache = null;
            gameEngine.visualEffects.push(new DamageNumber(target.x, target.y - 46, "+ " + pick.name, "#16a085"));
            showNotification(sName(target.db) + " is handed " + pick.name + ".", 'success');
            return;
        }
        const pets = (target.getPets ? target.getPets() : []).map(p => p.id);
        const sparePets = PETS_DB.filter(p => !pets.includes(p.id));
        if (sparePets.length) {
            const pick = sparePets[Math.floor(Math.random() * sparePets.length)];
            target.fusionPetIds = [...(target.fusionPetIds || []), pick.id];
            target._statsCache = null;
            gameEngine.visualEffects.push(new DamageNumber(target.x, target.y - 46, "+ " + pick.name, "#16a085"));
            showNotification(sName(target.db) + " is handed " + pick.name + ".", 'success');
            return;
        }
        gameEngine.visualEffects.push(new DamageNumber(target.x, target.y - 46, "NOTHING", "#95a5a6"));
        showNotification("It already has everything. It gets nothing.", 'error');
    }

    /* ================= "TRICK OR TREAT!" (Pumpkin Totem, Dec 13) =================
       Every two minutes a unit carrying it walks over to a random unit in its Range that also
       has it, gets Tricked or Treated (a coin flip) for 90 seconds, and walks back to its spot.
       Both of them go on the two minute cooldown, so nobody gets visited twice in a row. */
    canTrickOrTreat() {
        if (!this.active || this.isStunned || this.db.noAttack || this.db.isSummonOnly) return false;
        if (!this.passives.some(p => p.type === TRICK_OR_TREAT_PASSIVE.type)) return false;
        if (getUnitTags(this).includes('Horse Rider')) return false;   // riders stay on their circuit
        const st = this.getStats(true);
        return st.dmg > 0 && st.spa <= 30;
    }

    updateTrickOrTreat(dt) {
        if (!gameEngine || !this.passives.some(p => p.type === TRICK_OR_TREAT_PASSIVE.type)) return;
        const X = CHRISTMAS_EXTRAS;
        if (this.totCd == null) this.totCd = X.trickFirstDelay;
        if (this.totCd > 0) this.totCd -= dt;

        if (this.totWalk) {
            const w = this.totWalk;
            if (w.phase === 'go' && !(w.target && w.target.active)) w.phase = 'back';
            const goal = w.phase === 'go' ? w.target : w.home;
            const dx = goal.x - this.x, dy = goal.y - this.y, d = Math.hypot(dx, dy);
            const stop = w.phase === 'go' ? 26 : 0;   // stand next to the host, not on top of it
            const step = X.trickWalkSpeed * dt;
            if (d - stop <= step) {
                if (w.phase === 'go') {
                    if (d > stop) { this.x += (dx / d) * (d - stop); this.y += (dy / d) * (d - stop); }
                    this.resolveTrickOrTreat(w.target);
                    w.phase = 'back';
                } else {
                    this.x = w.home.x; this.y = w.home.y;
                    this.totWalk = null;
                }
            } else {
                this.x += (dx / d) * step; this.y += (dy / d) * step;
            }
            return;
        }

        if (this.totCd > 0 || !this.canTrickOrTreat()) return;
        const rng = this.getStats(true).rng;
        const hosts = gameEngine.units.filter(u => u.id !== this.id && !u.totWalk && u.canTrickOrTreat() &&
            Math.hypot(u.x - this.x, u.y - this.y) <= rng);
        if (!hosts.length) return;
        const host = hosts[Math.floor(Math.random() * hosts.length)];
        this.totCd = X.trickCooldown;
        host.totCd = Math.max(host.totCd || 0, X.trickCooldown);
        this.totWalk = { phase: 'go', target: host, home: { x: this.x, y: this.y } };
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 44, "TRICK OR TREAT!", "#e67e22"));
    }

    /* The visit itself. `host` is the unit walked up to. Every share is 20% of the GIVER's stat,
       turned into a fraction of the receiver's own so the timed buffs can carry it (capped at
       +100% so a tiny unit can't be handed ten times its size).
         [Trick]: the host takes 20% of the visitor's Damage and Range, and hands it 20% of its SPA.
         [Treat]: the host gives 20% of its Damage and Range, and takes 20% of the visitor's SPA. */
    resolveTrickOrTreat(host) {
        if (!host || !host.active) return;
        const X = CHRISTMAS_EXTRAS, k = X.trickShare, T = X.trickDuration;
        const me = this.getStats(true), them = host.getStats(true);
        const share = (giverStat, takerStat) => takerStat > 0 ? Math.min(1, k * giverStat / takerStat) : 0;
        const trick = Math.random() < 0.5;
        if (trick) {
            this.addTimedBuff('dmg', -k, T, host);  host.addTimedBuff('dmg', share(me.dmg, them.dmg), T, this);
            this.addTimedBuff('rng', -k, T, host);  host.addTimedBuff('rng', share(me.rng, them.rng), T, this);
            host.addTimedBuff('spa', -k, T, this);  this.addTimedBuff('spa', share(them.spa, me.spa), T, host);
        } else {
            host.addTimedBuff('dmg', -k, T, this);  this.addTimedBuff('dmg', share(them.dmg, me.dmg), T, host);
            host.addTimedBuff('rng', -k, T, this);  this.addTimedBuff('rng', share(them.rng, me.rng), T, host);
            this.addTimedBuff('spa', -k, T, host);  host.addTimedBuff('spa', share(me.spa, them.spa), T, this);
        }
        gameEngine.visualEffects.push(new DamageNumber(host.x, host.y - 46, trick ? "[TRICK]" : "[TREAT]", trick ? "#8e44ad" : "#e67e22"));
    }

    /* ================= KUROURUSHI =================
       One bar that fills off loss, one counter that never resets, and a body that grows with it. */

    // Every route into the bar goes through here, so a full bar can only ever mean one thing.
    gainSwarm(pct) {
        if (!this.db.swarmingBar) return;
        this.swarmBar = (this.swarmBar || 0) + pct;
        while (this.swarmBar >= 100) {
            this.swarmBar -= 100;
            this.growth = (this.growth || 0) + 1;
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 58, "🪳 [GROWTH] x" + this.growth, "#badc58"));
        }
    }

    updateKuro(dt) {
        if (!this.db.swarmingBar || !gameEngine) return;

        /* [GROWTH] is visible on the board as well as on the panel. The size stops climbing at
           three times his own, which is the doc's cap; the count behind it does not. */
        const grown = 1 + KURO.growthSize * (this.growth || 0);
        this.sizeMult = (this.db.size || 1) * Math.min(KURO.growthSizeCap, grown);

        // [PARTHENOGENISIS]: fifteen seconds of doing nothing, then there are two of him.
        if (this.parthenoWind > 0) {
            this.parthenoWind -= dt;
            if (this.parthenoWind <= 0) this.splitKuro();
        }

        /* [Blattokinesis]: while the toggle is on he builds instead of fighting, one swarm per
           SPA, three at a time, ten growth stacks each. */
        if (this.blattokinesis) {
            const mine = gameEngine.units.filter(u => u.active && u.summonerId === this.id && u.db.id === 230).length;
            this.swarmTick = (this.swarmTick || 0) + dt;
            if (this.swarmTick >= this.getStats().spa) {
                this.swarmTick = 0;
                if (mine >= KURO.swarmMax) return;
                if ((this.growth || 0) < KURO.swarmCost) return;
                if (this.spawnMachine(230, { silent: true })) {
                    this.growth -= KURO.swarmCost;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "[BLATTOKINESIS]", "#badc58"));
                }
            }
        }
    }

    /* The split. The copy shares his sheet and his numbers and carries none of his buttons, and
       its Damage is a share of whatever made it, so a copy of a copy is weaker again. */
    splitKuro() {
        if (!gameEngine) return;
        const spot = gameEngine.findClosestValidPlacement(this.x + 40, this.y + 30, 200);
        if (!spot) { this.parthenoWind = 1; return; }   // no room yet, try again in a second
        const src = { dbId: this.db.id, uid: 'kuro_' + Math.random().toString(36).slice(2),
                      level: this.level, grade: this.sourceUnit.grade || 'S', trait: null, stars: this.sourceUnit.stars || 0 };
        const clone = new Unit(spot.x, spot.y, src, -1, { summonerId: this.id });
        clone.isKuroClone = true;
        clone.pathLevels = this.pathLevels;
        clone.growth = this.growth;
        clone.swarmBar = this.swarmBar;
        clone.kuroParentId = this.id;
        clone.kuroShare = KURO.partheno.share;
        gameEngine.units.push(clone);
        if (typeof clone.onPlace === 'function') clone.onPlace();
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: spot.x, y: spot.y, size: 60, color: 'rgba(186,220,88,0.6)', duration: 0.7 }));
        gameEngine.visualEffects.push(new DamageNumber(spot.x, spot.y - 40, "[PARTHENOGENISIS]", "#badc58"));
        showNotification("There are two of him now.", 'error');
    }

    // CONSUME on an enemy: only if he can finish it outright.
    consumeEnemy(enemy) {
        if (!enemy || !enemy.active) return false;
        if (this.getStats().dmg <= enemy.hp) {
            showNotification("Too big to swallow.", 'error');
            return false;
        }
        enemy.takeDamage(enemy.hp + 999999, this, { color: '#badc58' });
        this.gainSwarm(KURO.swarmOnSacrifice);
        this.gainSwarm(100 - (this.swarmBar || 0));   // [Swarm Growth] fires whether or not it was due
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 54, "CONSUME", "#badc58"));
        return true;
    }

    /* CONSUME on an ally: Parthenogenesis only, and only something smaller than him. He keeps
       its gear, its pet, its trait and its Damage. */
    consumeAlly(ally) {
        if (!ally || !ally.active || ally.id === this.id) return false;
        if (!this.db.eatsAllies) return showNotification("He cannot stomach allies yet.", 'error'), false;
        if (ally.getStats(true).dmg >= this.getStats(true).dmg) {
            showNotification("That one would eat HIM.", 'error');
            return false;
        }
        const equipIds = (ally.fusionEquipIds && ally.fusionEquipIds.length) ? ally.fusionEquipIds.slice()
                       : (ally.equipmentId != null ? [ally.equipmentId] : []);
        const petIds = (ally.getPets ? ally.getPets() : []).map(p => p.id);
        const traits = typeof getTraitNames === 'function' ? getTraitNames(ally.sourceUnit) : [];
        const eaten = ally.getStats(true).dmg;

        if (equipIds.length) {
            this.fusionEquipIds = [...new Set([...(this.fusionEquipIds || []), ...equipIds])];
            if (this.equipmentId == null) {
                this.equipmentId = equipIds[0];
                this.equipData = EQUIPMENT_DB.find(e => e.id === equipIds[0]) || null;
            }
            this.fusionEquipData = this.fusionEquipIds.map(id => EQUIPMENT_DB.find(e => e.id === id)).filter(Boolean);
            equipIds.forEach(eid => this.applyEquipmentInit(eid));
        }
        if (petIds.length) this.fusionPetIds = [...new Set([...(this.fusionPetIds || []), ...petIds])];
        if (traits.length) this.sourceUnit.fusionTraits = [...new Set([...(this.sourceUnit.fusionTraits || []), ...traits])];
        this.eatenDmg = (this.eatenDmg || 0) + eaten;
        this._statsCache = null;

        gameEngine.visualEffects.push(new VisualEffect('circle', { x: ally.x, y: ally.y, size: 55, color: 'rgba(186,220,88,0.6)', duration: 0.6 }));
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 60, "+" + formatNum(Math.round(eaten)) + " DMG", "#badc58"));
        showNotification(sName(ally.db) + " went down whole.", 'error');
        ally.shatter();
        return true;
    }

    /* ================= CHROLLO LUCILFER =================
       He owns nothing. The nearest ally decides what his attack looks like, and the one he has
       been watching longest decides what he eventually keeps. */

    // Whoever he is copying right now, or null when there is nobody worth copying.
    chrolloMark() {
        if (!gameEngine || !gameEngine.units) return null;
        const t = gameEngine.units.find(u => u.active && u.id === this.chrolloTargetId);
        return t || null;
    }

    /* The nearest ally that actually attacks. Farms, summons and anything flagged noAttack are
       skipped, because copying a unit with no attack would leave him with nothing to copy. */
    pickChrolloTarget() {
        if (!gameEngine || !gameEngine.units) return;
        let best = null, bestD = Infinity;
        gameEngine.units.forEach(u => {
            if (!u.active || u.id === this.id) return;
            if (u.db.noAttack || getFarmPassiveType(u.passives)) return;
            const d = Math.hypot(u.x - this.x, u.y - this.y);
            if (d < bestD) { bestD = d; best = u; }
        });
        const changed = best ? best.id !== this.chrolloTargetId : this.chrolloTargetId != null;
        this.chrolloTargetId = best ? best.id : null;
        // Changing who he is watching throws the study away, which is the whole cost of moving.
        if (changed) this.secretKills = 0;
    }

    updateChrollo(dt) {
        if (!this.db.copiesNearest || !gameEngine) return;

        // He picks someone the moment he lands, and again if that someone leaves.
        if (this.chrolloTargetId == null || !this.chrolloMark()) this.pickChrolloTarget();

        /* Strategic Reposition: he walks rather than teleports, and picks a new mark on arrival,
           which is the only time Learn From The Best is allowed to change its mind. */
        if (this.chrolloWalkTo) {
            const dx = this.chrolloWalkTo.x - this.x, dy = this.chrolloWalkTo.y - this.y;
            const d = Math.hypot(dx, dy);
            if (d <= CHROLLO.moveSpeed * dt) {
                this.x = this.chrolloWalkTo.x; this.y = this.chrolloWalkTo.y;
                this.chrolloWalkTo = null;
                this.pickChrolloTarget();
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 44, "LEARN FROM THE BEST", "#9b59b6"));
            } else {
                this.x += (dx / d) * CHROLLO.moveSpeed * dt;
                this.y += (dy / d) * CHROLLO.moveSpeed * dt;
            }
        }

        /* [Bandit's Secret]. The mark has to be carrying something worth taking, has to stay the
           mark, and has to get through fifty kills without being Stunned once. */
        if (!this.db.stealsPassives) return;
        const mark = this.chrolloMark();
        if (!mark) { this.secretKills = 0; return; }
        if (mark.isStunned) {
            if (this.secretKills) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "STUDY INTERRUPTED", "#e74c3c"));
            this.secretKills = 0;
            return;
        }
        const loot = this.chrolloLoot(mark);
        if (!loot.passives.length && !loot.tags.length) { this.secretKills = 0; return; }
        if ((this.secretKills || 0) >= CHROLLO.secretKills) this.fileStudy(mark, loot);
    }

    // What a mark is actually worth: the passives it was given rather than born with, and its tags.
    chrolloLoot(mark) {
        return {
            passives: (mark.passives || []).filter(p => p.obtained),
            tags: getUnitTags(mark).filter(t => !(mark.db.tags || []).includes(t))
        };
    }

    fileStudy(mark, loot) {
        this.secretKills = 0;
        if (!this.studyBook) this.studyBook = [];
        if (this.studyBook.some(pg => pg.uid === mark.sourceUnit.uid)) return;
        this.studyBook.push({
            uid: mark.sourceUnit.uid,
            name: sName(mark.db),
            icon: mark.db.icon,
            passives: JSON.parse(JSON.stringify(loot.passives)),
            tags: loot.tags.slice()
        });
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 60, color: 'rgba(155,89,182,0.55)', duration: 0.6 }));
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 60, "[BANDIT'S SECRET]", "#9b59b6"));
        showNotification("A new page: " + sName(mark.db) + ".", 'success');
        if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
    }

    // Turning to a page: everything that unit had when he finished watching it.
    openStudyPage(i) {
        const pg = (this.studyBook || [])[i];
        if (!pg) return false;
        this.studyPage = i;
        pg.passives.forEach(def => this.grantPassive(def, { from: "[STUDY] " + pg.name, notify: false, color: '#9b59b6' }));
        if (pg.tags.length) {
            this.extraTags = [...new Set([...(this.extraTags || []), ...pg.tags])];
        }
        if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 52, "[STUDY] " + pg.name, "#9b59b6"));
        return true;
    }

    /* ================= TOORU / WONDER OF U ================= */

    updateTooru(dt) {
        if (!gameEngine) return;
        // "That's the wonder..." The Stand turns up with him, once.
        if (this.passives.some(p => /That's the wonder/.test(p.type)) && !this.wonderMade) {
            this.wonderMade = true;
            const stand = this.spawnMachine(225, { silent: true });
            if (stand) {
                this.wonderId = stand.id;
                gameEngine.visualEffects.push(new DamageNumber(stand.x, stand.y - 30, "WONDER OF U", "#7f8c8d"));
            } else {
                this.wonderMade = false;   // no room yet, try again next tick
            }
        }
        if (this.calamitySilence > 0) this.calamitySilence -= dt;
    }

    /* THE FORCES OF CALAMITY. The Stand does not attack. Every SPA tick it drops one of six
       things on the track and walks away, and two of those six are only ever dropped once. */
    updateWonderOfU(dt) {
        if (!this.passives.some(p => p.type === 'The Forces of Calamity')) return;
        if (!gameEngine || !gameEngine.paths) return;
        // Rock Human's silence covers the Stand as well as the man.
        const boss = gameEngine.units.find(u => u.active && u.id === this.summonerId);
        if (boss && boss.calamitySilence > 0) return;

        const stats = this.getStats();
        this.calamityTick = (this.calamityTick || 0) + dt;
        if (this.calamityTick < stats.spa) return;
        this.calamityTick = 0;

        /* The Shifting Tides of Calamity: everything it had on the field went down with the move,
           so this tick puts all of them back rather than one. */
        const owed = this.calamityOwed || 1;
        this.calamityOwed = 1;
        for (let i = 0; i < owed; i++) this.dropCalamity(stats);
    }

    dropCalamity(stats) {
        const spot = this.calamitySpot(stats.rng);
        if (!spot) return;
        let pick = CALAMITIES[Math.floor(Math.random() * CALAMITIES.length)];

        /* Ob-La-Di, Ob-La-Da. Half the Plane Doors are not Plane Doors, and the one that is not
           never wears out. Only one can be on the field, so a second roll is simply the door. */
        if (pick.id === 'plane_door' && Math.random() < WONDER_OF_U.oblaDiChance && !this.hasPermanent('OB-LA-DI')) {
            this.placeCalamityTrap(spot, stats, {
                label: 'OB-LA-DI', color: '#8e44ad', status: { type: 'divine_bleed' }, permanent: true
            });
            return;
        }

        this.placeCalamityTrap(spot, stats, pick);

        /* Do Do Do, De Da Da Da. The first door, car or flare brings it along, and it stays. */
        if (!this.dodoDone && ['plane_door', 'speeding_car', 'solar_flare'].includes(pick.id)) {
            this.dodoDone = true;
            const s2 = this.calamitySpot(stats.rng);
            if (s2) this.placeCalamityTrap(s2, stats, {
                label: 'DO DO DO', color: '#16a085', status: { type: 'poison' }, permanent: true
            });
        }
    }

    hasPermanent(label) {
        return (gameEngine.traps || []).some(t => t.active && t.owner === this && t.label === label);
    }

    // Somewhere on the track inside its reach, same sweep the Spade Storm uses.
    calamitySpot(rng) {
        const spots = [];
        gameEngine.paths.forEach(path => {
            for (let i = 0; i < path.length - 1; i++) {
                const a = path[i], b = path[i + 1];
                for (let t = 0; t <= 1; t += 0.2) {
                    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
                    if (Math.hypot(x - this.x, y - this.y) <= rng) spots.push({ x, y });
                }
            }
        });
        return spots.length ? spots[Math.floor(Math.random() * spots.length)] : null;
    }

    placeCalamityTrap(spot, stats, cfg) {
        const trap = new Trap(spot.x, spot.y, {
            mode: 'hit',
            radius: WONDER_OF_U.trapRadius,
            damage: stats.dmg * WONDER_OF_U.trapPct,
            uses: cfg.permanent ? Infinity : WONDER_OF_U.trapUses,
            owner: this,
            color: cfg.color,
            label: cfg.label,
            status: cfg.status || null
        });
        trap.calamity = cfg.id || cfg.label;
        trap.secondStatus = cfg.second || null;      // Solar Flare burns as well as blinds
        trap.detonates = !!cfg.detonates;            // the Landmine sets off what is already there
        gameEngine.traps.push(trap);
        gameEngine.visualEffects.push(new DamageNumber(spot.x, spot.y - 16, cfg.label, cfg.color));
    }

    updateCid(dt, enemies) {
        const has = (re) => this.passives.some(p => re.test(p.type));
        if (!has(/lurks in the shadows/)) return;
        enemies = enemies || (gameEngine ? gameEngine.enemies : []) || [];
        const rng = this.getStats(true).rng;
        const near = enemies.filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng);
        this.cidEnemiesNear = near.length;

        /* A status running out is an opening, and nothing else in the engine records one, so he
           watches how many each enemy was carrying and notices the number fall. */
        const counts = new Map();
        near.forEach(e => counts.set(e, (e.statuses || []).length));
        this.cidExpirySeen = false;
        if (this._cidLastCounts) {
            this._cidLastCounts.forEach((n, e) => {
                if (counts.has(e) && counts.get(e) < n) this.cidExpirySeen = true;
            });
        }
        this._cidLastCounts = counts;

        /* "Once you decide where you're standing is the peak, you stop moving." He will not throw
           a punch while an ally out-damages him; he stands there getting stronger until he does
           not. The climb is kept as a plain multiplier so it survives into every later stat. */
        if (gameEngine && gameEngine.units) {
            const mine = this.getStats(true).dmg;
            const above = gameEngine.units.some(u => u.active && u.id !== this.id && !u.db.noAttack &&
                Math.hypot(u.x - this.x, u.y - this.y) <= rng && u.getStats(true).dmg > mine);
            this.cidClimbing = above;
            if (above) {
                this.cidClimb = (this.cidClimb || 1) * (1 + CID.peakRamp * dt);
                if (!this._cidClimbShown || Math.floor(this.cidClimb * 10) !== this._cidClimbShown) {
                    this._cidClimbShown = Math.floor(this.cidClimb * 10);
                }
            }
        }

        if (!this.db.atomizedBar) return;

        // "After years upon years of training." The bar fills while he is still, and a swing stops it.
        this.cidRegenPause = Math.max(0, (this.cidRegenPause || 0) - dt);
        if (this.cidRegenPause <= 0) {
            this.atomized = Math.min(CID.atomizedMax, (this.atomized || 0) + CID.atomizedMax * CID.regenPerSecond * dt);
        }

        /* "If I don't want to be vaporized..." A stun never lands on him; it is weighed and paid
           into the bar instead. */
        if (this.isStunned && this.stunTimer > 0) {
            this.atomized = Math.min(CID.atomizedMax, (this.atomized || 0) + this.stunTimer * CID.stunToPoints);
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "+" + formatNum(Math.floor(this.stunTimer * CID.stunToPoints)) + " ATOMIZED", "#f1c40f"));
            this.isStunned = false; this.stunTimer = 0;
        }

        // Dramatic Effect: while he is winding up, the map holds still.
        if (this.cidCharging) {
            this.cidCharge = (this.cidCharge || 0) + dt;
            enemies.forEach(e => { if (e.active) { e.isStunned = true; e.stunTimer = Math.max(e.stunTimer || 0, 0.5); } });
            if (gameEngine) gameEngine.units.forEach(u => { if (u.active && u.id !== this.id) u.cidPaused = true; });
            if (this.cidCharge >= this.cidCharging.charge) this.fireAtomic(this.cidCharging);
        } else if (gameEngine) {
            gameEngine.units.forEach(u => { if (u.cidPaused && u.id !== this.id) u.cidPaused = false; });
        }

        // The Irradiated ground, and Final Bow getting him off it.
        if (this.irradiated) {
            this.irradiated.timer -= dt;
            if (this.irradiated.timer <= 0) this.irradiated = null;
            else if (gameEngine) {
                gameEngine.units.forEach(u => {
                    if (!u.active || Math.hypot(u.x - this.irradiated.x, u.y - this.irradiated.y) > this.irradiated.r) return;
                    if (u.passives.some(p => p.type === 'Final Bow')) { u.cidFinalBow(); return; }
                    // Everything else is simply pushed clear of it.
                    const a = Math.atan2(u.y - this.irradiated.y, u.x - this.irradiated.x) || 0;
                    const nx = this.irradiated.x + Math.cos(a) * (this.irradiated.r + 12);
                    const ny = this.irradiated.y + Math.sin(a) * (this.irradiated.r + 12);
                    if (gameEngine.isValidPlacement(nx, ny)) { u.x = nx; u.y = ny; }
                });
                enemies.forEach(e => {
                    if (e.active && Math.hypot(e.x - this.irradiated.x, e.y - this.irradiated.y) <= this.irradiated.r) {
                        e.applyStatus({ type: 'atomized' }, this);
                    }
                });
            }
        }
    }

    // Final Bow: out of the fire, anywhere in Range that is off the track and on screen.
    cidFinalBow() {
        if (!gameEngine) return;
        const rng = this.getStats(true).rng;
        for (let i = 0; i < 24; i++) {
            const a = Math.random() * Math.PI * 2, d = rng * (0.3 + Math.random() * 0.7);
            const nx = this.x + Math.cos(a) * d, ny = this.y + Math.sin(a) * d;
            if (nx < 20 || ny < 20 || nx > gameEngine.worldWidth - 20 || ny > gameEngine.worldHeight - 20) continue;
            if (!gameEngine.isValidPlacement(nx, ny)) continue;
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 34, color: 'rgba(93,63,211,0.6)', duration: 0.3 }));
            this.x = nx; this.y = ny;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 44, "FINAL BOW", "#5d3fd3"));
            return;
        }
    }

    /* The ATOMIC variants all land the same way: everything he has, multiplied by how long it
       takes him to swing, split between every single thing standing in Range. */
    fireAtomic(variant) {
        this.cidCharging = null;
        this.cidCharge = 0;
        if (!gameEngine) return;
        const stats = this.getStats();
        const reach = stats.rng * (variant.rngMult || 1);
        const foes = (gameEngine.enemies || []).filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= reach);
        const friends = gameEngine.units.filter(u => u.active && Math.hypot(u.x - this.x, u.y - this.y) <= reach);
        const total = stats.dmg * stats.spa;
        const share = total / Math.max(1, foes.length + friends.length);
        foes.forEach(e => {
            e.takeDamage(share, this, { color: '#f1c40f' });
            if (e.active) variant.statuses.forEach(t => e.applyStatus({ type: t }, this));
        });
        friends.forEach(u => {
            if (u.id === this.id) return;
            if (variant.cleanse) { u.isStunned = false; u.stunTimer = 0; u.timedBuffs = (u.timedBuffs || []).filter(b => (b.stat === 'spa' ? b.amount < 0 : b.amount > 0)); }
            else { u.isStunned = true; u.stunTimer = Math.max(u.stunTimer || 0, 3); }
        });
        this.irradiated = { x: this.x, y: this.y, r: stats.rng * CID.irradiatedRange, timer: CID.irradiatedDuration };
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: reach, color: 'rgba(241,196,15,0.55)', duration: 1.0 }));
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 70, variant.name, "#f1c40f"));
        if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
    }

    /* ================= ALUCARD =================
       Everything that has to be measured once a tick: whether the blood on the field is enough
       for a Frenzy, what the souls are worth this minute, and the army once it is let out. */
    updateAlucard(dt, enemies) {
        const has = (re) => this.passives.some(p => re.test(p.type));
        if (!has(/Vampiric Boons/)) return;
        enemies = enemies || (gameEngine ? gameEngine.enemies : []) || [];
        const rng = this.getStats(true).rng;
        const inRange = enemies.filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng);
        this.alucardInRange = inRange.length;
        const bleeding = inRange.filter(e => (e.statuses || []).some(s => s.type === 'bleed')).length;

        /* Bare Vampirism holds the Frenzy open on its own; otherwise it wants twenty bleeding
           bodies in Range and closes again the moment they are not there. */
        const gear = this.currentGear();
        const forced = !!(gear && gear.forcesBoons);
        const wasOn = !!this.bloodFrenzy;
        this.bloodFrenzy = forced || bleeding >= ALUCARD.frenzyEnemies;
        if (this.bloodFrenzy && !wasOn && gameEngine) {
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 70, color: 'rgba(139,0,0,0.55)', duration: 0.6 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 56, "[BLOOD FRENZY]", "#8b0000"));
        }

        if (!this.db.soulBar) return;

        /* "Eating my wings to make me tame." Every minute he goes without Level Zero doubles what
           a kill is worth, and the clock only runs while the switch is off. */
        if (!this.levelZero) {
            this.wingsTimer = (this.wingsTimer || 0) + dt;
            while (this.wingsTimer >= ALUCARD.wingsPeriod) {
                this.wingsTimer -= ALUCARD.wingsPeriod;
                this.soulMult = (this.soulMult || 1) * 2;
                if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 62, "SOULS x" + this.soulMult, "#8b0000"));
            }
        }

        // Overloaded: a full bar throws the switch for him.
        if ((this.souls || 0) >= ALUCARD.soulMax && !this.levelZero) this.useAbility('Restriction Level Zero');

        /* [SOUL] Army. Twenty-five a second up the track for as long as the switch is held, and
           only if there was a quarter of a bar when it was thrown. */
        if (this.levelZero && this.soulArmy && gameEngine && gameEngine.paths) {
            this.armyCarry = (this.armyCarry || 0) + dt * ALUCARD.armyPerSecond;
            let send = Math.floor(this.armyCarry);
            this.armyCarry -= send;
            const hp = Math.max(1, this.getStats().dmg * ALUCARD.armyHpShare);
            while (send-- > 0) {
                const path = gameEngine.paths[Math.floor(Math.random() * gameEngine.paths.length)];
                gameEngine.pathSummons.push(new PathSummon(path, path.length - 1, hp, hp, "#8b0000", this.id, 8));
            }
        }
    }

    /* Ultron's per-tick work. Hive Mind lives in the stun block and the three auras live in
       getStats, because that is where each of them is actually read; all that is left is the
       one shell he gets to refuse his own removal with. */
    updateUltron() {
        if (this._adamantiumGiven) return;
        if (!this.passives.some(p => p.type === 'True Adamantium Shell')) return;
        this._adamantiumGiven = true;
        this.grantResurrection('adamantium_shell', {
            charges: 1,
            label: "True Adamantium Shell",
            onResurrect: (u) => { u._shellSpent = true; }
        });
    }

    // Returns the PETS_DB entry equipped on this unit's team slot (or null). Pets follow the unit's team slot, like equipment.
    getPet() {
        if (this.slotIndex == null || this.slotIndex < 0 || !player.petTeam) return null;
        const pid = player.petTeam[this.slotIndex];
        return pid ? PETS_DB.find(p => p.id === pid) : null;
    }
    hasPetPassive(passiveId) {
        return this.getPets().some(pet => pet.passives && pet.passives.some(p => p.id === passiveId));
    }
    // All pets on this unit (usually one; fusion units carry both parents' pets).
    getPets() {
        const out = [];
        const slotPet = this.getPet();
        if (slotPet) out.push(slotPet);
        if (this.fusionPetIds) this.fusionPetIds.forEach(pid => { const p = PETS_DB.find(x => x.id === pid); if (p && !out.includes(p)) out.push(p); });
        return out;
    }
    // Dabura VS Mahoraga (Clash), "Domain Expansion: Otherworld Between Darkness and Light: Reverse
    // Transcendence": procs only via 'Earth's Sorcery Is Quite Advanced' hitting its +50% Range cap.
    // Opens the Domain for 10s: while open, ANY unit's attack that overkills an enemy in range sends
    // the leftover damage to the nearest other enemy also in range (see Enemy.takeDamage). A single
    // shared gameEngine.daburaMahoragaDomain state since it's a battlefield zone, not a self-only buff.
    triggerDaburaMahoragaDomain() {
        const stats = this.getStats();
        gameEngine.daburaMahoragaDomain = { x: this.x, y: this.y, rng: stats.rng, timer: 10 };
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 300, color: 'rgba(75,0,130,0.5)', duration: 0.8 }));
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "DOMAIN EXPANSION!", "#4b0082"));
        // No notification, this procs frequently, so on-canvas feedback only (avoids toast spam).
    }
    // Theoretical DPS: current Damage / current SPA. The panel throttles how often it reads this
    // (see updateUnitControl), so it's cheap and doesn't require tracking every hit.
    getDps() {
        const s = this.getStats();
        const spa = s.spa || 0;
        return spa > 0 ? s.dmg / spa : 0;
    }

    // Gojo "You can't seem to keep up..!", summon a Red or Blue Orb tower near Gojo (one of each max).
    spawnGojoOrb() {
        const mine = gameEngine.units.filter(u => u.active && u.summonerId === this.id && (u.db.name === "Red Orb" || u.db.name === "Blue Orb"));
        const hasRed = mine.some(u => u.db.name === "Red Orb");
        const hasBlue = mine.some(u => u.db.name === "Blue Orb");
        if (hasRed && hasBlue) return; // already one of each
        const color = (!hasRed && !hasBlue) ? (Math.random() < 0.5 ? 'Red' : 'Blue') : (hasRed ? 'Blue' : 'Red');
        const dbId = color === 'Red' ? 155 : 156;
        // Place the orb as close to Gojo as possible: sweep out from HIM in tight rings (random start
        // angle for variety) and take the first open spot. This keeps orbs right next to Gojo and on
        // screen, the old code seeded the search from a far random point and could wander offscreen.
        let spot = null;
        const startA = Math.random() * Math.PI * 2;
        for (let r = 40; r <= 120 && !spot; r += 25) {
            for (let k = 0; k < 8; k++) {
                const a = startA + k * (Math.PI / 4);
                const cx = this.x + Math.cos(a) * r;
                const cy = this.y + Math.sin(a) * r;
                if (gameEngine.isValidPlacement(cx, cy)) { spot = { x: cx, y: cy }; break; }
            }
        }
        if (!spot) spot = gameEngine.findClosestValidPlacement(this.x, this.y, 160); // fallback, still near Gojo
        if (!spot) return;
        const src = { dbId, uid: `gojoorb_${this.id}_${color}_${Math.random().toString(36).slice(2)}`, level: 0, grade: 'S', trait: null, stars: 0 };
        const orb = new Unit(spot.x, spot.y, src, -1, { summonerId: this.id });
        gameEngine.units.push(orb);
        if (typeof orb.onPlace === 'function') orb.onPlace();
        gameEngine.visualEffects.push(new DamageNumber(spot.x, spot.y - 20, color.toUpperCase() + " ORB", color === 'Red' ? '#e74c3c' : '#3498db'));
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: spot.x, y: spot.y, size: 30, color: color === 'Red' ? 'rgba(231,76,60,0.5)' : 'rgba(52,152,219,0.5)', duration: 0.4 }));
    }

    // When both of Gojo's orbs are within his range, they collapse into a Hollow Purple nuke.
    checkGojoOrbNuke() {
        const rng = this.getStats().rng;
        const red = gameEngine.units.find(u => u.active && u.summonerId === this.id && u.db.name === "Red Orb" && Math.hypot(u.x - this.x, u.y - this.y) <= rng);
        const blue = gameEngine.units.find(u => u.active && u.summonerId === this.id && u.db.name === "Blue Orb" && Math.hypot(u.x - this.x, u.y - this.y) <= rng);
        if (red && blue) {
            red.active = false;
            blue.active = false;
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 220, color: 'rgba(142,68,173,0.6)', duration: 0.8 }));
            gameEngine.enemies.forEach(en => { en.takeDamage(this.getStats().dmg * 8.5, this, { color: '#8e44ad' }); en.applyStatus({ type: 'stun', duration: 5 }, this); });
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "HOLLOW PURPLE!", "#8e44ad"));
            this.triggerGojoTaunt();
        }
    }
    // Equipment check that also honors a fusion unit's inherited equipment.
    hasEquip(id) {
        return this.equipmentId === id || (this.fusionEquipIds && this.fusionEquipIds.includes(id));
    }
    // Copies the summoner's currently-equipped equipment and pet onto a freshly-spawned
    // summon (Rika, Uraume, Mai, etc.), which are placed at slotIndex -1 and so would
    // otherwise get no equipment/pet from player.equipmentTeam/petTeam. Same mechanism
    // Fusion units use (fusionEquipIds/fusionEquipData + fusionPetIds), reused here for one source.
    inheritLoadoutFrom(summoner) {
        if (summoner.equipmentId != null) {
            this.equipmentId = summoner.equipmentId;
            this.equipData = EQUIPMENT_DB.find(e => e.id === this.equipmentId) || null;
            this.fusionEquipIds = [this.equipmentId];
            this.fusionEquipData = this.equipData ? [this.equipData] : [];
            this.applyEquipmentInit(this.equipmentId);
        }
        const pet = summoner.getPet && summoner.getPet();
        if (pet) this.fusionPetIds = [pet.id];
    }
    // Applies an equipment's construction-time effects (mirrors the constructor). Used when a fusion unit inherits equipment.
    applyEquipmentInit(eid) {
        if (eid == null) return;
        if (eid === 105) { this.level = 5; this.berserkerHits = 3; }
        if (eid === 106 && this.passives.some(p => p.type === 'True Vessel')) this.passives.push({ type: 'BINDING VOW: [ENCHAIN]', desc: "Manual Ability: Force Fallen mode for 30s. Fallen buffs are doubled. 60s cooldown." });
        if (eid === 113) {
            if (this.db.name.includes("Mr. Krabs")) this.passives.push({ type: 'The True Krabby Patty', desc: "Manual Ability (One Use): +25% Global Dmg, +45% Farm Money permanently." });
            else this.passives.push({ type: 'The Secret Formula', desc: "Manual Ability: Buff a unit +50% Dmg for 10s. 45s CD." });
        }
        if (eid === 115) this.passives.push({ type: 'Soul Sell', desc: "Manual Ability: Shatter target for $62 * Cost. Self: Shatter for $6.2k." });
        if (eid === 123) this.passives.push({ type: 'Extinguishment', desc: "MANUAL ABILITY: Creates a massive AOE attack at a selected point." });
        if (eid === 132) this.passives.push({ type: '"I Tip My Hat To You"', desc: "TOGGLE ABILITY (0.5s CD): stop attacking, then gain +2.5% Range and +1.5% Damage every 0.5s spent in this mode. The stacks are spent on the next attack." });
    }

    /* ================= TENSION POINTS AND SPELLS =================
       A unit opts in with 'tpBar' and 'spells' on its DB entry. Everything below no-ops for any
       unit without them, so none of it costs anything for the rest of the roster. */
    /* [ACT]. The commander spends its turn doing something other than fighting. Three of the
       four are small personal buffs; the fourth drags the whole party into it. */
    /* A timed buff that replaces its own earlier copy instead of stacking with it: the same
       source re-applying only resets the clock. */
    refreshTimedBuff(key, stat, amount, duration, from = null) {
        if (this.timedBuffs) this.timedBuffs = this.timedBuffs.filter(b => b.key !== key);
        const before = (this.timedBuffs || []).length;
        this.addTimedBuff(stat, amount, duration, from);
        if (this.timedBuffs && this.timedBuffs.length > before) this.timedBuffs[this.timedBuffs.length - 1].key = key;
    }

    /* Each [ACT] is "+20% for 15s": acting again refreshes the 15s, it doesn't add another 20%. */
    performAct() {
        const acts = ['FLEX', 'HOLD BREATH', 'SQUINT', 'GIGA'];
        const pick = acts[Math.floor(Math.random() * acts.length)];
        const D = PARTY_ACT.duration;
        if (pick === 'FLEX') {
            this.refreshTimedBuff('act_dmg', 'dmg', PARTY_ACT.solo, D);
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "💪 FLEX!", "#e74c3c"));
        } else if (pick === 'HOLD BREATH') {
            this.refreshTimedBuff('act_spa', 'spa', -PARTY_ACT.solo, D);
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "😮 HOLD BREATH!", "#3498db"));
        } else if (pick === 'SQUINT') {
            this.refreshTimedBuff('act_rng', 'rng', PARTY_ACT.solo, D);
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "👀 SQUINT!", "#f1c40f"));
        } else {
            this.performGigaAct();
        }
    }

    /* [GIGA-ACT]. Every Lightner and Darkner on the field acts together, and all four versions
       scale with how many of them joined in, so a full party is worth far more than a lone leader. */
    performGigaAct() {
        const party = gameEngine.turnOrder().filter(u => {
            const tags = u.db.tags || [];
            return u.active && (tags.includes('Lightner') || tags.includes('Darkner'));
        });
        const n = Math.max(1, party.length);
        const gigas = ['GIGA-FLEX', 'GIGA-FLIRT', 'XDANCE', 'BREATHALL'];
        const pick = gigas[Math.floor(Math.random() * gigas.length)];
        const D = PARTY_ACT.duration;
        const amount = PARTY_ACT.giga * n;

        if (pick === 'GIGA-FLIRT') {
            gameEngine.enemies.forEach(e => { if (e.active) e.applyStatus({ type: 'confused', duration: PARTY_ACT.gigaConfuse * n }, this); });
        } else {
            const stat = pick === 'GIGA-FLEX' ? 'dmg' : (pick === 'XDANCE' ? 'rng' : 'spa');
            const amt = stat === 'spa' ? -amount : amount;
            party.forEach(u => u.refreshTimedBuff('giga_' + stat, stat, amt, D, this));
        }
        party.forEach(u => gameEngine.visualEffects.push(new VisualEffect('circle', { x: u.x, y: u.y, size: 36, color: 'rgba(241,196,15,0.45)', duration: 0.5 })));
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 56, "✨ " + pick + "!? x" + n, "#f1c40f"));
    }

    /* [DARK FOUNTAIN] passives. A Lightner or Darkner standing in the fountain has its later
       passives; step out and they go again. Edge-triggered on the way in and out rather than
       rebuilt every tick, and silent, because this will flip repeatedly in a single match. */
    syncFountainPassives() {
        const gated = (this.db.passives || []).filter(p => p.requiresFountain);
        if (!gated.length) return;
        const inside = gameEngine && gameEngine.inDarkFountain(this);
        if (!!inside === !!this._inFountain) return;
        this._inFountain = !!inside;
        if (inside) {
            gated.forEach(def => {
                if (this.passives.some(p => p.type === def.type)) return;
                this.passives.push({ ...JSON.parse(JSON.stringify(def)), obtained: true, obtainedFrom: '[Dark Fountain]' });
            });
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 56, "🌑 RECRUITED!", DARK_FOUNTAIN.color));
            /* Noelle's wander is fountain-gated like the rest of her kit, and she is usually placed
               into a fountain that already exists, which happens well after onPlace has run.
               Starting the walk here too is what makes her move in that (normal) case. */
            if (!this.wanderDone && gated.some(p => p.type === '"What are we doing??"')) this.wanderPending = true;
        } else {
            const names = gated.map(p => p.type);
            this.passives = this.passives.filter(p => !(p.obtainedFrom === '[Dark Fountain]' && names.includes(p.type)));
        }
        if (gameEngine && gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
    }

    /* ================= IN-MATCH LEVELS =================
       Some units level up DURING a match off their own kills. Every level is worth the same small
       slice of stats, and each one costs more than the last. */
    expConfig() { return { ...UNIT_EXP_DEFAULT, ...(this.db.expBar || {}) }; }
    // The level this unit is AT. Most start counting from 0; Frisk is LV 1 out of the box.
    displayLevel() {
        const cfg = this.expConfig();
        return (cfg.startLevel || 0) + (this.unitLevel || 0);
    }
    /* What the next level costs. A unit can either grow by a formula (the default) or walk an
       explicit table, which is how Frisk's 10 / 20 / 40 ... 49,999 ladder is written. */
    expToNext() {
        const cfg = this.expConfig();
        if (cfg.table && cfg.table.length) {
            const i = this.unitLevel || 0;
            return i < cfg.table.length ? cfg.table[i] : Infinity;   // past the last rung, no more levels
        }
        return Math.ceil(cfg.start * Math.pow(1 + cfg.growth, this.unitLevel || 0));
    }
    gainUnitExp(amount) {
        if (!this.db.expBar && !this.hasExpBar) return;
        this.unitExp = (this.unitExp || 0) + amount;
        let levelled = 0;
        while (this.unitExp >= this.expToNext()) {
            this.unitExp -= this.expToNext();
            this.unitLevel = (this.unitLevel || 0) + 1;
            levelled++;
        }
        if (levelled && gameEngine) {
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 62, "LV " + this.unitLevel + "!", "#f1c40f"));
        }
    }
    // Levels straight up without the EXP: used by [Another Enemy...] and [SNOWGRAVE].
    // ALUCARD, Restriction Level Two: no outside source moves his level while it holds.
    levelLockedExternally() {
        return this.passives.some(p => p.type === 'Restriction Level Two') && !this.levelZero;
    }

    levelUpTimes(n) {
        if (this.levelLockedExternally()) return;
        this.unitLevel = (this.unitLevel || 0) + n;
        if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 62, "LV " + this.unitLevel + "!", "#f1c40f"));
    }

    /* TIMED SELF-BUFFS. A general home for every "+20% Damage for 15s" in the game: they stack
       additively, each keeps its own clock, and they expire on their own. amount is a fraction, so
       0.20 is +20% and -0.20 is -20% (which on SPA means attacking faster). */
    addTimedBuff(stat, amount, duration, from = null) {
        if (!this.timedBuffs) this.timedBuffs = [];
        /* `from` is the unit HANDING this over, when there is one. A self-buff leaves it null.
           Passives that care who is giving (Cid's reflection, Alucard's theft) read it; without
           it they cannot tell a gift from something a unit did to itself. */
        /* Whether this HURTS depends on the stat: a negative on Damage or Range is a debuff, but
           a negative on SPA means attacking faster, which is a gift. Only the ones that hurt go
           through a machine's plating or get handed to the machines. */
        // JUNPEI (TRANSFIGURED), No Longer Human: there is nothing left of him to move either way.
        if (this.passives.some(p => p.type === 'No Longer Human')) return;

        /* LONE SKELETON, Emotionless. He wants none of it. Whatever he is handed goes to whoever
           is standing closest. */
        if (this.passives.some(p => p.type === 'Emotionless') && gameEngine && !this._skeletonRouting) {
            let near = null, nd = Infinity;
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id) return;
                const d = Math.hypot(u.x - this.x, u.y - this.y);
                if (d < nd) { nd = d; near = u; }
            });
            if (near) {
                this._skeletonRouting = true;
                near.addTimedBuff(stat, amount, duration, this);
                this._skeletonRouting = false;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 44, "EMOTIONLESS", "#95a5a6"));
            }
            return;
        }

        /* AINZ (OVERLORD), Nullification: Emotions. While it is held, a boost is not a boost. It
           is weighed by how much it was worth and poured into the bar instead. */
        if (this.emotionsOff && this.db.manaBar) {
            this.emotionBank = (this.emotionBank || 0) + Math.abs(amount) * 100;
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, "+" + Math.round(Math.abs(amount) * 100) + " MANA", "#16a085"));
            return;
        }

        /* THE CLASH. Ulquiorra shrugs a quarter of it off; Ichigo takes the whole thing and gets
           angry about it. */
        if (this.db.clashVU) {
            const bad = stat === 'spa' ? amount > 0 : amount < 0;
            if (bad) {
                if (this.clashIs('Ulquiorra')) amount *= CLASH_VU.regenDebuff;
                if (this.clashIs('Ichigo')) {
                    this.feralStacks = (this.feralStacks || 0) + 1;
                    this.feralTimer = CLASH_VU.feralShots * this.getStats(true).spa;
                    if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "FERAL INSTINCTS x" + this.feralStacks, "#e74c3c"));
                }
            }
        }

        /* MAI, Unreleased Restriction. Everything from outside her lands twice as hard, good and
           bad alike. Anything she does to herself arrives with no giver and is left alone. */
        if (from && from.id !== this.id && this.passives.some(p => p.type === 'Unreleased Restriction')) {
            amount *= MAI.restrictionMult;
        }

        /* AINZ (MOMON). A debuff comes back as a quarter of itself the right way round, and every
           Damage boost he is given, including that one, is a quarter larger than it was. */
        if (this.passives.some(p => p.type === 'Reversal: Debuff')) {
            const bad = stat === 'spa' ? amount > 0 : amount < 0;
            if (bad) {
                amount = -amount * AINZ.reversalShare;
                if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, "REVERSAL", "#f1c40f"));
            }
        }
        if (stat === 'dmg' && amount > 0 && this.passives.some(p => p.type === 'Adamantite Rank Warrior')) {
            amount *= AINZ.adamantite;
        }

        /* TOORU, Rock Human. Nothing lands on him, and turning something away costs him and his
           Stand ten seconds of doing nothing at all. */
        if (this.passives.some(p => p.type === 'Rock Human')) {
            const hurtsHim = stat === 'spa' ? amount > 0 : amount < 0;
            if (hurtsHim) {
                this.calamitySilence = WONDER_OF_U.rockHumanSilence;
                if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "ROCK HUMAN", "#7f8c8d"));
                return;
            }
        }

        /* CID, "There is no road to almightiness for those using borrowed strength." A boost
           handed to him is refused outright and lands on whoever offered it instead. Anything he
           gives himself arrives with no giver and is kept. */
        if (from && from.id !== this.id && !this._cidReflecting &&
            this.passives.some(p => /borrowed strength/.test(p.type))) {
            this._cidReflecting = true;
            from.addTimedBuff(stat, amount, duration, null);
            this._cidReflecting = false;
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "REFLECTED", "#5d3fd3"));
            return;
        }

        /* ALUCARD, Restriction Level Zero. A boost handed to anyone standing in his Range is taken
           by him instead. He does not rob his own gifts, a summon paying its summoner, or a unit
           buffing itself, which is why the giver is checked rather than only the receiver. */
        if (gameEngine && gameEngine.units && !this.levelZero && !this._alucardRouting && from) {
            const giver = from;
            const thief = gameEngine.units.find(a => a.active && a.levelZero && a.id !== this.id &&
                a.passives.some(p => p.type === 'Restriction Level Zero') &&
                Math.hypot(a.x - this.x, a.y - this.y) <= a.getStats(true).rng);
            const exempt = !giver || giver.id === this.id || giver.id === (thief && thief.id) ||
                           giver.summonerId === this.id || this.summonerId === giver.id;
            if (thief && !exempt) {
                thief._alucardRouting = true;
                thief.addTimedBuff(stat, amount, duration);
                thief._alucardRouting = false;
                gameEngine.visualEffects.push(new DamageNumber(thief.x, thief.y - 50, "TAKEN", "#8b0000"));
                return;
            }
        }
        const hurts = stat === 'spa' ? amount > 0 : amount < 0;
        if (hurts) {
            // Advanced Armor: a tenth of anything landed on a husk simply does not take.
            if (this.passives.some(p => p.type === 'Advanced Armor')) amount *= ULTRON.armorDebuff;
            /* SELF LOVE. He keeps none of what he can hand to a machine standing with him: each
               one takes a quarter of it, so four of them and the debuff never reaches him at all.
               The machines have no Self Love of their own, so nothing recurses. */
            if (this.passives.some(p => p.type === 'Self Love') && gameEngine && gameEngine.units) {
                const reach = this.getStats(true).rng;
                const mine = gameEngine.units.filter(u => u.active && u.summonerId === this.id &&
                    Math.hypot(u.x - this.x, u.y - this.y) <= reach).slice(0, ULTRON.selfLoveMax);
                if (mine.length) {
                    const share = amount * ULTRON.selfLoveShare;
                    mine.forEach(m => m.addTimedBuff(stat, share, duration));
                    amount *= 1 - ULTRON.selfLoveShare * mine.length;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50,
                        mine.length >= ULTRON.selfLoveMax ? "SELF LOVE!" : "SELF LOVE", "#e84393"));
                    if (Math.abs(amount) < 1e-9) return;   // all of it went to the machines
                }
            }
        }
        this.timedBuffs.push({ stat, amount, timer: duration });
    }
    /* A modifier that reshapes every attack for a set time, rather than one attack (which is
       pendingAttackMod) or forever (which is the unit's own kit). */
    addTimedAttackMod(mod, duration) {
        if (!this.timedAttackMods) this.timedAttackMods = [];
        this.timedAttackMods = this.timedAttackMods.filter(t => t.mod.name !== mod.name);
        this.timedAttackMods.push({ mod, timer: duration });
    }
    tickTimedAttackMods(dt) {
        if (!this.timedAttackMods || !this.timedAttackMods.length) return;
        this.timedAttackMods.forEach(t => t.timer -= dt);
        this.timedAttackMods = this.timedAttackMods.filter(t => t.timer > 0);
    }

    tickTimedBuffs(dt) {
        if (!this.timedBuffs || !this.timedBuffs.length) return;
        this.timedBuffs.forEach(b => b.timer -= dt);
        this.timedBuffs = this.timedBuffs.filter(b => b.timer > 0);
    }
    timedBuffMult(stat) {
        if (!this.timedBuffs || !this.timedBuffs.length) return 1;
        let total = 0;
        this.timedBuffs.forEach(b => { if (b.stat === stat) total += b.amount; });
        return Math.max(0.05, 1 + total);
    }

    /* ================= ATTACK CYCLING =================
       A unit with 'attackCycle' uses a different attack every swing, in order, forever. The step
       is read BEFORE the swing (it shapes the stats) and advanced after it, which is why nothing
       here touches the index. */
    currentCycleStep() {
        const cyc = this.db.attackCycle;
        if (!cyc || !cyc.length) return null;
        return cyc[(this.cycleIndex || 0) % cyc.length];
    }
    advanceCycle() {
        const cyc = this.db.attackCycle;
        if (!cyc || !cyc.length) return;
        this.cycleIndex = ((this.cycleIndex || 0) + 1) % cyc.length;
    }

    /* ================= [STAMINA] =================
       Sans pays for each swing out of this. He is allowed to cast an attack he cannot afford, he
       just cannot go below zero for it, and hitting zero puts him to sleep until it is full. */
    staminaConfig() { return { ...STAMINA_DEFAULT, ...(this.db.staminaBar || {}) }; }

    // "Do you think even the worst person can change?": a Villain nearby makes all of this easier.
    sansVillainNear() {
        if (!this.passives.some(p => p.type === '"Do you think even the worst person can change?"')) return false;
        if (!gameEngine || !gameEngine.units) return false;
        const rng = this.getStats().rng;
        return gameEngine.units.some(u => u.active && u.id !== this.id &&
            getUnitTags(u).includes('Villain') && Math.hypot(u.x - this.x, u.y - this.y) <= rng);
    }

    spendStamina(amount) {
        if (!this.db.staminaBar) return;
        const drainMult = this.sansVillainNear() ? 0.75 : 1;
        this.stamina = Math.max(0, (this.stamina || 0) - amount * drainMult);
        if (this.stamina <= 0) this.startResting("OUT OF STAMINA");
    }

    startResting(reason) {
        if (this.isResting) return;
        this.isResting = true;
        if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "💤 " + (reason || "RESTING..."), "#74b9ff"));
    }

    /* Resting is the only way the bar refills, and he cannot be woken early: it ends when the bar
       is full, which auto-toggles the ability off. */
    tickStamina(dt) {
        if (!this.db.staminaBar || !this.isResting) return;
        const cfg = this.staminaConfig();
        const regen = cfg.restRegen * (this.sansVillainNear() ? 1.25 : 1);
        this.stamina = Math.min(cfg.max, (this.stamina || 0) + regen * dt);
        if (this.stamina >= cfg.max) {
            this.isResting = false;
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "AWAKE", "#f1c40f"));
        }
    }

    /* ================= GEAR SETS =================
       Frisk's [INVENTORY]: a list of loadouts, each unlocked at a level. The equipped one is just
       another attack modifier. */
    /* MAI'S ARSENAL. Six guns in order, each up for its own number of shots. Locking one with
       the menu holds it until the clock runs out, and then the rotation picks up where it was. */
    currentGun() {
        if (!this.db.maiArsenal) return null;
        if (this.gunLock && this.gunLockTimer > 0) return this.gunLock;
        return MAI_VARIANTS[(this.gunIndex || 0) % MAI_VARIANTS.length];
    }

    advanceGun() {
        if (!this.db.maiArsenal) return;
        if (this.gunLock && this.gunLockTimer > 0) return;   // a locked gun never runs out of shots
        const gun = MAI_VARIANTS[(this.gunIndex || 0) % MAI_VARIANTS.length];
        this.gunShots = (this.gunShots || 0) + 1;
        if (this.gunShots >= (gun.shots || 1)) {
            this.gunShots = 0;
            this.gunIndex = ((this.gunIndex || 0) + 1) % MAI_VARIANTS.length;
        }
    }

    currentGear() {
        const sets = this.db.gearSets;
        if (!sets || !sets.length) return null;
        return sets[Math.min(this.gearIndex || 0, sets.length - 1)];
    }
    gearUnlocked(set) {
        return this.displayLevel() >= (set.unlockLv || 0);
    }
    setGear(i) {
        const sets = this.db.gearSets || [];
        const set = sets[i];
        if (!set || !this.gearUnlocked(set)) return false;
        // Alucard pays for the swap, not for opening the drawer.
        if (this.passives.some(p => p.type === "Hellsing Corp's Arsenal")) {
            if ((this.abilityCooldowns["Hellsing Corp's Arsenal"] || 0) > 0) {
                showNotification("The armoury is still being reloaded.", 'error');
                return false;
            }
            this.abilityCooldowns["Hellsing Corp's Arsenal"] = ALUCARD.swapCooldown;
        }
        this.gearIndex = i;
        if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, set.name, "#f1c40f"));
        return true;
    }

    tpConfig() { return { ...TP_BAR_DEFAULT, ...(this.db.tpBar || {}) }; }

    // The spell currently selected, or null for a unit that has none. Never returns a missing id.
    currentSpell() {
        if (!this.db.spells || !this.db.spells.length) return null;
        return this.db.spells.find(s => s.id === this.spellId) || this.db.spells[0];
    }

    // A locked spell is listed but unusable until something unlocks it (Noelle's [SNOWGRAVE]).
    spellUnlocked(spell) {
        if (!spell || !spell.locked) return true;
        return !!(this.spellsUnlocked && this.spellsUnlocked[spell.id]);
    }
    // What a spell is called right now: a locked one keeps its cover name until it is unlocked.
    spellLabel(spell) {
        if (!spell) return '';
        return (spell.unlockName && this.spellUnlocked(spell)) ? spell.unlockName : spell.name;
    }

    // Swap spells. Refuses a one-use spell that has already been spent, and never charges for the swap.
    setSpell(id) {
        if (!this.db.spells) return false;
        const spell = this.db.spells.find(s => s.id === id);
        if (!spell) return false;
        if (!this.spellUnlocked(spell)) return false;
        if (spell.oneUse && this.spentSpells && this.spentSpells[id]) return false;
        this.spellId = id;
        /* A support spell is pointed at somebody: picking it asks you who, one ally at a time up
           to the spell's limit. Swapping away drops whoever was being supported. */
        if (spell.supportMode) this.promptSupportTargets(spell);
        else this.supportTargets = [];
        // These aren't modes, they happen the moment they are chosen.
        if (spell.revive) { this.castRevive(spell); return true; }
        if (spell.snowgrave) { this.castSnowgrave(spell); return true; }
        if (spell.twister) { this.castTwister(spell); return true; }
        if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, spell.name, "#a29bfe"));
        return true;
    }

    /* Ask for the spell's allies, one click each. Written as a self-chaining callback because
       [DUALHEAL] wants two and the targeting hook only ever hands back one unit at a time. */
    promptSupportTargets(spell) {
        this.supportTargets = [];
        const want = spell.supportCount || 1;
        const ask = () => {
            showNotification("Select an ally for " + spell.name + " (" + (this.supportTargets.length + 1) + " / " + want + ")...", 'info');
            gameEngine.targetingAbilityCallback = (targetUnit) => {
                if (!targetUnit || targetUnit.id === this.id) { showNotification("Pick another unit.", 'error'); return; }
                if (this.supportTargets.includes(targetUnit.id)) { showNotification("Already supporting that one.", 'error'); return; }
                this.supportTargets.push(targetUnit.id);
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: targetUnit.x, y: targetUnit.y, size: 30, color: 'rgba(46,204,113,0.6)', duration: 0.5 }));
                if (this.supportTargets.length < want) ask();
                else gameEngine.showUnitControl(this);
            };
            gameEngine.hideUnitControl();
        };
        ask();
    }

    // Back to plain [ATTACK]. Called whenever a spell can no longer be paid for.
    revertToAttack(reason) {
        if (!this.db.spells) return;
        const base = this.db.spells[0];
        if (!base || this.spellId === base.id) return;
        this.spellId = base.id;
        this.supportTargets = [];
        if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, reason || "OUT OF TP", "#e74c3c"));
    }

    /* TP is only earned while a spell that allows it is selected, which is what stops a unit
       paying for its most expensive spell with the tension that spell generated. */
    gainTension(kind) {
        if (!this.db.tpBar && !this.db.spells) return;
        const spell = this.currentSpell();
        if (spell && !spell.gain) return;
        const cfg = this.tpConfig();
        let add = kind === 'kill' ? cfg.onKill : (kind === 'oneshot' ? cfg.onKill + cfg.onOneShotKill : cfg.onHitNoKill);
        add *= (this.tpGainMult != null ? this.tpGainMult : 1);
        // [Unyielding]: once the crit damage is high enough, every point of tension is worth half again.
        if (this.passives.some(p => p.type === '[Unyielding]') && this.getStats().critDamage >= 2.0) add *= 1.5;
        this.tp = Math.min(cfg.max, (this.tp || 0) + add);
    }

    /* Charge for one attack made with the selected spell. Returns true if the spell was swapped
       out from under the attack, so the caller knows to recompute its stats before swinging. */
    payTensionCost() {
        const spell = this.currentSpell();
        if (!spell || !spell.cost) return false;
        if ((this.tp || 0) < spell.cost) { this.revertToAttack("OUT OF TP"); return true; }
        this.tp -= spell.cost;
        if (spell.oneUse) {
            if (!this.spentSpells) this.spentSpells = {};
            this.spentSpells[spell.id] = true;
            this.revertToAttack(spell.name + " SPENT");
        }
        return false;
    }

    /* [REVIVESONG]. Selecting it pays its whole cost at once and opens the same "pick a
       shattered slot" flow the Wish Girl's revival uses, rather than waiting for an attack. */
    castRevive(spell) {
        if ((this.tp || 0) < (spell.cost || 0)) return showNotification("Not enough TP.", 'error');
        if (!gameEngine.bannedUnits || !gameEngine.bannedUnits.length) return showNotification("Nothing is shattered.", 'error');
        this.tp -= spell.cost || 0;
        if (!this.spentSpells) this.spentSpells = {};
        this.spentSpells[spell.id] = true;
        gameEngine.revivalMode = true;
        gameEngine.targetingAbilityCallback = null;
        gameEngine.placingUnit = null;
        this.revertToAttack(spell.name + " SUNG");
        showNotification("SELECT A SHATTERED SLOT (LOCKED) TO REVIVE!", 'success');
        gameEngine.renderSlots();
    }

    /* [SNOWGRAVE]. The worst thing the party can do to itself, and the reason Kris' [COMMAND]
       is a one-way door. Points at an ALLY: if a hundred times Noelle's Damage beats theirs, they
       are shattered, a block of ice is left where they stood, and she is paid for it in permanent
       stats and stunned for ten seconds. Berdly's hidden "Weakness" doubles every one of those
       boosts when he is the one she picks. */
    castSnowgrave(spell) {
        if ((this.tp || 0) < (spell.cost || 0)) return showNotification("Not enough TP.", 'error');
        showNotification("Select an ally in range...", 'info');
        gameEngine.targetingAbilityCallback = (targetUnit) => {
            if (!targetUnit || targetUnit.id === this.id) return showNotification("Pick another unit.", 'error');
            const stats = this.getStats();
            if (Math.hypot(targetUnit.x - this.x, targetUnit.y - this.y) > stats.rng) return showNotification("That ally is out of range.", 'error');

            this.tp -= spell.cost || 0;
            if (!this.spentSpells) this.spentSpells = {};
            this.spentSpells[spell.id] = true;
            const swing = stats.dmg * SNOWGRAVE.swingMult;

            if (swing <= targetUnit.getStats().dmg) {
                gameEngine.visualEffects.push(new DamageNumber(targetUnit.x, targetUnit.y - 40, "TOO STRONG", "#95a5a6"));
                this.revertToAttack(" ");
                gameEngine.showUnitControl(this);
                return;
            }

            // Berdly's "Weakness": the joke is that it was never about ice at all.
            const doubled = targetUnit.passives.some(p => p.type === 'Weakness');
            const mult = doubled ? 2 : 1;
            const spot = { x: targetUnit.x, y: targetUnit.y };
            const victimUid = targetUnit.sourceUnit && targetUnit.sourceUnit.uid;

            gameEngine.visualEffects.push(new DamageNumber(spot.x, spot.y - 40, "❄️ " + formatNum(Math.floor(swing)), "#74b9ff"));
            targetUnit.shatter();

            // What is left of them.
            const src = { dbId: 200, uid: 'iceblock_' + Math.random().toString(36).slice(2), level: 0, grade: 'S', trait: null, stars: 0 };
            const block = new Unit(spot.x, spot.y, src, -1);
            block.remnantOwnerUid = victimUid;
            gameEngine.units.push(block);
            if (typeof block.onPlace === 'function') block.onPlace();

            // Noelle is paid, permanently, and then cannot move for ten seconds.
            this.addTimedBuff('dmg', SNOWGRAVE.dmgGain * mult, Infinity);
            this.addTimedBuff('rng', SNOWGRAVE.rngGain * mult, Infinity);
            this.addTimedBuff('spa', SNOWGRAVE.spaGain * mult, Infinity);
            this.tpGainMult = (this.tpGainMult != null ? this.tpGainMult : 1) * SNOWGRAVE.tpGainMult;
            this.isStunned = true; this.stunTimer = SNOWGRAVE.selfStun;

            // Every Kris on the field jumps ten levels off what she just did.
            gameEngine.units.forEach(u => {
                if (u.active && u.passives.some(p => p.type === "Leader's SOUL")) u.levelUpTimes(SNOWGRAVE.krisLevels);
            });

            gameEngine.visualEffects.push(new VisualEffect('circle', { x: spot.x, y: spot.y, size: 70, color: 'rgba(116,185,255,0.6)', duration: 0.8 }));
            this.revertToAttack(" ");
            gameEngine.showUnitControl(this);
        };
        gameEngine.hideUnitControl();
    }

    /* [TWISTER]. Cast at the nearest enemy anywhere on the MAP, not just in range, then Berdly
       drops straight back to [ATTACK]. */
    castTwister(spell) {
        if ((this.tp || 0) < (spell.cost || 0)) return showNotification("Not enough TP.", 'error');
        let nearest = null, nd = Infinity;
        (gameEngine.enemies || []).forEach(e => {
            if (!e.active) return;
            const d = Math.hypot(e.x - this.x, e.y - this.y);
            if (d < nd) { nd = d; nearest = e; }
        });
        if (!nearest) { this.revertToAttack(" "); return showNotification("Nothing to drop it on.", 'error'); }
        this.tp -= spell.cost || 0;
        const cfg = spell.twister;
        gameEngine.traps.push(new Trap(nearest.x, nearest.y, {
            mode: 'tick', radius: cfg.radius, damage: this.getStats().dmg * cfg.pctDmg,
            tickInterval: cfg.tickInterval, lifetime: cfg.lifetime,
            status: { type: 'stun', duration: cfg.stun },
            owner: this, color: '#f1c40f', label: 'TWISTER'
        }));
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: nearest.x, y: nearest.y, size: cfg.radius, color: 'rgba(241,196,15,0.5)', duration: 0.6 }));
        this.revertToAttack(" ");
    }

    /* [FREEZINGZONE]. Nothing is attacked; everything in range is slowed, and anything that
       stays in the cold long enough Freezes. Each enemy carries its own clock, and stepping out
       of range clears it, so the five seconds have to be spent in one go. */
    tickFreezingZone(dt) {
        const spell = this.currentSpell && this.currentSpell();
        const cfg = spell && spell.freezeZone;
        if (!cfg) { if (this.freezeZoneTimers) this.freezeZoneTimers = null; return; }
        if (!this.freezeZoneTimers) this.freezeZoneTimers = new Map();
        const rng = this.getStats().rng;
        const seen = new Set();
        (gameEngine.enemies || []).forEach(e => {
            if (!e.active || Math.hypot(e.x - this.x, e.y - this.y) > rng) return;
            seen.add(e);
            e.applyStatus({ type: 'slow', value: cfg.slow, duration: 0.5 }, this);
            const t = (this.freezeZoneTimers.get(e) || 0) + dt;
            if (t >= cfg.after) {
                this.freezeZoneTimers.set(e, 0);
                e.applyStatus({ type: 'freeze', duration: 2 }, this);
            } else {
                this.freezeZoneTimers.set(e, t);
            }
        });
        // Anything that left the cold starts again from nothing.
        for (const k of this.freezeZoneTimers.keys()) if (!seen.has(k)) this.freezeZoneTimers.delete(k);
    }

    /* Everything of Ulquiorra's that runs on a clock rather than on an attack: the sonar, the
       damage he banks while held still, the charge itself, and the enemies slipping out of range. */
    updateUlquiorra(dt, enemies) {
        if (!gameEngine) return;
        const has = t => this.passives.some(p => p.type === t);

        // PESQUISA: anything that wanders inside half his reach is dragged into the open.
        if (has('Pesquisa') || has('Weak Pesquisa')) {
            const reach = this.getStats().rng * (this.db.pesquisaRange || 0.5);
            (gameEngine.enemies || []).forEach(e => {
                if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= reach) {
                    e.applyStatus({ type: 'revealed' }, this);
                }
            });
        }

        /* REGENERATION: every half second held still is banked as damage, and the first swing
           after he is free spends all of it at once. */
        if (has('Regeneration')) {
            if (this.isStunned) {
                this.regenTick = (this.regenTick || 0) + dt;
                while (this.regenTick >= 0.5) { this.regenTick -= 0.5; this.regenStacks = (this.regenStacks || 0) + 1; }
            } else if (this.regenTick) {
                this.regenTick = 0;
            }
        }

        /* HOLLOW REIATSU: while it is held he is stunned by his own hand and gathering. Releasing
           it is what the ability's second press does; see useAbility. */
        if (this.hollowCharging) {
            this.hollowCharge = (this.hollowCharge || 0) + dt;
            this.isStunned = true;
            this.stunTimer = Math.max(this.stunTimer || 0, 0.5);
            if (Math.floor(this.hollowCharge) !== this._hollowShown) {
                this._hollowShown = Math.floor(this.hollowCharge);
                const tier = this.hollowTier();
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 60, tier.name + " " + this._hollowShown + "s", tier.color));
            }
        }

        /* LATIGO: the first time something gets away from him. Tracked per enemy, so each one is
           caught exactly once however often it crosses the line afterwards. */
        if (has('Látigo')) {
            const rng = this.getStats().rng;
            if (!this.latigoSeen) this.latigoSeen = new Set();
            if (!this.latigoDone) this.latigoDone = new Set();
            const inside = new Set();
            (gameEngine.enemies || []).forEach(e => {
                if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng) inside.add(e);
            });
            this.latigoSeen.forEach(e => {
                if (!inside.has(e) && e.active && !this.latigoDone.has(e)) {
                    this.latigoDone.add(e);
                    e.applyStatus({ type: 'confused', duration: 0.5 }, this);
                    e.applyStatus({ type: 'grabbed' }, this);
                    gameEngine.visualEffects.push(new DamageNumber(e.x, e.y - 28, "LÁTIGO", "#2ecc71"));
                }
            });
            this.latigoSeen = inside;
        }
    }

    /* Counted after every swing: the fifth is a Luz de la Luna, the thirtieth also throws the
       spear, and whatever one-shot modifier this swing used is spent. */
    /* LANZA DEL RELÁMPAGO. Ulquiorra throws it every thirtieth swing and the clash throws it on
       every one of Ulquiorra's, so it lives here rather than inside either of them. */
    throwLanza(stats, cfg) {
        if (!gameEngine || !gameEngine.projectiles) return false;
        const target = (gameEngine.enemies || []).find(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng);
        if (!target) return false;
        const direct = stats.dmg * cfg.direct;
        gameEngine.projectiles.push(new Projectile(this, this.x, this.y, Math.atan2(target.y - this.y, target.x - this.x), {
            speed: 700, damage: direct, pierce: 1, radius: 7, color: '#f1c40f', icon: '⚡',
            range: stats.rng * 1.4,
            blast: { radius: cfg.blast, damage: direct * cfg.splash, color: 'rgba(241,196,15,0.55)' }
        }));
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 64, "LANZA DEL RELÁMPAGO", "#f1c40f"));
        return true;
    }

    afterUlquiorraAttack(stats) {
        const has = t => this.passives.some(p => p.type === t);
        if (!has('Luz de la Luna') && !has('Lanza del Relámpago')) return;

        // Anything banked for this swing has now been spent on it.
        if (this.pendingAttackMod && this.pendingAttackMod.oneShot) this.pendingAttackMod = null;
        if (this.regenStacks) { this.regenStacks = 0; this.regenTick = 0; }
        if (this.hollowCharge) this.hollowCharge = 0;

        this.ulqShots = (this.ulqShots || 0) + 1;

        // LANZA DEL RELAMPAGO: every thirtieth, a spear that bursts where it lands.
        if (has('Lanza del Relámpago') && this.ulqShots % 30 === 0) {
            this.throwLanza(stats, { blast: 80, direct: 0.65, splash: 0.20 });
        }

        /* LUZ DE LA LUNA: set up for the NEXT swing, because a modifier has to be in place before
           the stats for that swing are built. */
        if (has('Luz de la Luna') && (this.ulqShots + 1) % 5 === 0) {
            this.pendingAttackMod = {
                name: "Luz de la Luna", aoe: 'Line', aoeVal: this.db.luzAoeVal || 50,
                statuses: [{ type: 'burn' }, { type: 'bleed' }], oneShot: true
            };
        }
    }

    /* Grimmjow's counters. Same shape as Ulquiorra's: the modifier for a special swing has to
       be in place BEFORE the stats for it are built, so it is set one attack early. */
    afterGrimmjowAttack(stats) {
        const has = t => this.passives.some(p => p.type === t);
        if (!has('Sonic Screech') && !has('Garra de la Pantera')) return;

        if (this.pendingAttackMod && this.pendingAttackMod.oneShot) this.pendingAttackMod = null;
        this.grimmShots = (this.grimmShots || 0) + 1;

        // GARRA DE LA PANTERA: ten claws, thrown wide, each worth a fifth of a hit.
        if (has('Garra de la Pantera') && this.grimmShots % 10 === 0 && gameEngine && gameEngine.projectiles) {
            const target = (gameEngine.enemies || []).find(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng);
            const base = target ? Math.atan2(target.y - this.y, target.x - this.x) : 0;
            for (let i = 0; i < 10; i++) {
                gameEngine.projectiles.push(new Projectile(this, this.x, this.y, base + (-0.6 + 1.2 * i / 9), {
                    speed: 660, damage: stats.dmg * 0.20, pierce: 1, radius: 5,
                    color: '#5dade2', icon: '🐾', range: stats.rng * 1.3
                }));
            }
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 64, "GARRA DE LA PANTERA", "#5dade2"));
        }

        // SONIC SCREECH: every fifth swing is the whole map at once.
        if (has('Sonic Screech') && (this.grimmShots + 1) % 5 === 0) {
            this.pendingAttackMod = {
                name: "Sonic Screech", aoe: 'Full', aoeVal: 0, multiHit: 2,
                addStatuses: [{ type: 'stun', duration: 1.5 }], oneShot: true
            };
        }
    }

    // Which of the three the current charge has reached.
    hollowTier() {
        const held = this.hollowCharge || 0;
        return HOLLOW_REIATSU.tiers.find(t => held <= t.upTo) || HOLLOW_REIATSU.tiers[HOLLOW_REIATSU.tiers.length - 1];
    }

    /* "What are we doing??". Noelle does not know where to stand, so she walks to the nearest ally
       and settles there. Once she has arrived she never does it again. */
    tickWander(dt) {
        if (!this.wanderPending || !gameEngine) return;
        let nearest = null, nd = Infinity;
        gameEngine.units.forEach(u => {
            if (!u.active || u.id === this.id || u.db.id === 200) return;
            const d = Math.hypot(u.x - this.x, u.y - this.y);
            if (d < nd) { nd = d; nearest = u; }
        });
        if (!nearest) { this.wanderPending = false; this.wanderDone = true; return; }
        /* The destination is decided ONCE: a legal spot beside that ally. Walking there a step at
           a time and testing each step would stall the moment the straight line clipped the track
           or another tower, which is most of the time on a busy map. */
        if (!this.wanderSpot) {
            const ang = Math.atan2(this.y - nearest.y, this.x - nearest.x);   // approach from her side
            const want = { x: nearest.x + Math.cos(ang) * 55, y: nearest.y + Math.sin(ang) * 55 };
            this.wanderSpot = gameEngine.isValidPlacement(want.x, want.y)
                ? want : gameEngine.findClosestValidPlacement(want.x, want.y, 160);
            if (!this.wanderSpot) { this.wanderPending = false; this.wanderDone = true; return; }
        }
        const dx = this.wanderSpot.x - this.x, dy = this.wanderSpot.y - this.y;
        const left = Math.hypot(dx, dy), step = 60 * dt;
        if (left <= step) {
            this.x = this.wanderSpot.x; this.y = this.wanderSpot.y;
            this.wanderSpot = null; this.wanderPending = false; this.wanderDone = true;
            return;
        }
        this.x += (dx / left) * step;
        this.y += (dy / left) * step;
    }

    // Held spells bill by the second instead of by the attack. Called from update().
    tickTensionDrain(dt) {
        const spell = this.currentSpell();
        if (!spell || !spell.costPerSecond) return;
        this.tp = (this.tp || 0) - spell.costPerSecond * dt;
        if (this.tp <= 0) { this.tp = 0; this.revertToAttack("OUT OF TP"); }
    }

/* ================= ATTACK MODIFIERS =================
       Three different things can reshape an attack, and a unit may have more than one at once:
         a selected SPELL        (Susie's [RUDE BUSTER])
         the current CYCLE step  (Sans, whose attack changes every single swing)
         the equipped GEAR       (Frisk's [INVENTORY])
       They all share one shape (dmgMult / rngMult / spaMult / aoe / aoeVal / statuses /
       addStatuses / multiHit / nonFatal), so everything downstream just walks this list in order
       and the later entry wins. */
    attackMods() {
        const mods = [];
        const spell = this.currentSpell ? this.currentSpell() : null;
        if (spell) mods.push(spell);
        const step = this.currentCycleStep ? this.currentCycleStep() : null;
        if (step) mods.push(step);
        const gun = this.currentGun ? this.currentGun() : null;
        if (gun) mods.push(gun);
        const gear = this.currentGear ? this.currentGear() : null;
        if (gear) mods.push(gear);
        /* A single attack that is different from the rest: a released Cero, a Luz de la Luna.
           Set in advance, read while the stats for that swing are built, cleared once it lands. */
        if (this.pendingAttackMod) mods.push(this.pendingAttackMod);
        // States that reshape every attack for a while (Desgarron).
        if (this.timedAttackMods && this.timedAttackMods.length) {
            this.timedAttackMods.forEach(t => mods.push(t.mod));
        }
        return mods;
    }

    /* What this unit inflicts on hit right now. A modifier either REPLACES the unit's own statuses
       or adds to them, so one can be the only reason a unit freezes, or an extra on top. An empty
       'statuses: []' is a real answer, not a missing one: Sans' "Dunked On" inflicts nothing. */
    inflictedStatuses() {
        // Alucard's [Blood Frenzy]: the detonation is the whole attack, nothing is left behind.
        if (this.bloodFrenzy) return [];
        /* The clash applies whichever of them is holding the sword, and Ichigo's side adds what
           Hollow Getsuga leaves on top of his own. */
        if (this.db.clashVU) {
            return this.clashIs('Ulquiorra')
                ? [{ type: 'stun', duration: 2 }, { type: 'burn' }]
                : [{ type: 'bleed' }, { type: 'hemorrhage' }, { type: 'slow' }, { type: 'black_flames' }];
        }
        // Chrollo applies whatever the unit he is copying applies, and nothing of his own.
        if (this.db.copiesNearest) {
            const mark = this.chrolloMark();
            if (mark) return mark.inflictedStatuses();
        }
        let base = this.db.statuses || [];
        const extra = [];
        this.attackMods().forEach(m => {
            if (m.statuses !== undefined) base = m.statuses;
            if (m.addStatuses) extra.push(...m.addStatuses);
        });
        return extra.length ? [...base, ...extra] : base;
    }

    // True while the selected spell is one that cannot land a killing blow.
    get nonFatalAttacks() {
        return this.attackMods().some(m => m.nonFatal);
    }

    getStats(ignoreExternal = false) {
        if (!this.db) {
            console.error("Attempted to get stats for a unit with no DB definition. This might be from an old save.", this.sourceUnit);
            return { dmg: 0, rng: 0, spa: 999, aoeVal: 0, aoeType: 'None', critChance: 0, critDamage: 1.5 };
        }

        /* RE-ENTRANCY GUARD.
           Plenty of passives read a NEARBY unit's stats while computing their own, which is fine
           until two units read each other and the calls ping-pong until the stack overflows and the
           match dies. Rather than trusting every present and future aura to break that cycle by
           hand, a unit that is already mid-computation hands back its own pre-buff stats. That is a
           sane answer to "what is this unit worth", it terminates the loop, and it only ever fires
           on a cycle that would otherwise have crashed. */
        if (this._statsComputing) {
            const b = Unit.getStatsForLevel(this.sourceUnit, this.level, this.pathLevels);
            return { ...b, aoeType: this.db.aoe };
        }

        /* PER-TICK CACHE. Within a single simulation tick a unit's stats cannot meaningfully
           change, yet dozens of callers ask for them (every aura checks every neighbour). Caching
           per frame collapses that to one computation per unit per variant.
           Only active inside the sim (`_inTick`), so anything the player is looking at, panels,
           previews, the upgrade menu, still computes fresh and can never display a stale value. */
        const live = (typeof gameEngine !== 'undefined') && gameEngine && gameEngine._inTick;
        const key = ignoreExternal ? 1 : 0;
        if (live) {
            const c = this._statsCache;
            if (c && c.frame === gameEngine._frameId && c.byKey[key] !== undefined) return c.byKey[key];
        }

        this._statsComputing = true;
        let result;
        try {
            result = this._computeStats(ignoreExternal);
        } finally {
            this._statsComputing = false;
        }

        if (live) {
            if (!this._statsCache || this._statsCache.frame !== gameEngine._frameId) {
                this._statsCache = { frame: gameEngine._frameId, byKey: [undefined, undefined] };
            }
            this._statsCache.byKey[key] = result;
        }
        return result;
    }

    _computeStats(ignoreExternal = false) {

        // Heavenly Restriction - Ignore external buffs
        if (this.passives.some(p => p.type === "Heavenly Restriction")) {
            ignoreExternal = true;
        }
        // Hyper Trait "Monarch" is above all of it, buffs included. Nothing outside itself lands.
        if (this.hasHyperEffect('hyper_monarch')) ignoreExternal = true;
        // Binding Vow "Solitude", the same self-imposed isolation, but chosen and revocable.
        if (this.hasVowFlag && this.hasVowFlag('noExternalBuffs')) ignoreExternal = true;
        // Junpei (Transfigured), No Longer Human: there is nothing of him left to reach.
        if (this.passives.some(p => p.type === 'No Longer Human')) ignoreExternal = true;
        // Alucard, Restriction Level Three. Level Zero is the one thing that lifts it.
        if (!this.levelZero && this.passives.some(p => p.type === 'Restriction Level Three')) ignoreExternal = true;

        let { dmg, rng, spa, aoeVal, critChance, critDamage, horseSpeed } = Unit.getStatsForLevel(this.sourceUnit, this.level, this.pathLevels);
        /* A summon with no sheet of its own stands on its summoner's numbers, fixed at the moment
           it was made (see spawnMachine). Its own DB row carries zeroes. */
        if (this.inheritedDmg != null) dmg = this.inheritedDmg;
        if (this.inheritedRng != null) rng = this.inheritedRng;
        let aoeType = this.db.aoe;
        // Pre-buff baseline for this level, kept so passives that care about "how buffed am I"
        // (the Rare Hyper Traits, the Power/Velocity/Scope sharing) have something to measure against.
        const statBase = { dmg, rng, spa };
        // Fusion units: base stats are computed from both fused units' live stats at fusion time
        if (this.fusionBaseDmg) dmg = this.fusionBaseDmg;
        if (this.fusionBaseSpa) spa = this.fusionBaseSpa;
        if (this.fusionBaseRng) rng = this.fusionBaseRng;

        // Reiatsu Dragon, base stats are fixed at summon time (fractions of the summoner's stats),
        // then the shared upgrade path scales up from that fixed base.
        if (this.reiatsuBase) {
            const ups = this.db.upgrades || [];
            let um = { dmg: 1, rng: 1, spa: 1 };
            for (let i = 0; i < this.level; i++) { const e = (ups[i] && ups[i].effects) || {}; um.dmg *= (e.dmg || 1); um.rng *= (e.rng || 1); um.spa *= (e.spa || 1); }
            dmg = this.reiatsuBase.dmg * um.dmg;
            rng = this.reiatsuBase.rng * um.rng;
            spa = this.reiatsuBase.spa * um.spa;
        }

        /* A summoned copy (Master of Jutsu) is a fraction of its original. This lands before the
           floor reference below, so the clone's reduced line IS its own base rather than a
           penalty the floor would immediately undo. */
        if (this.cloneStatMult) {
            dmg *= (this.cloneStatMult.dmg != null ? this.cloneStatMult.dmg : 1);
            spa *= (this.cloneStatMult.spa != null ? this.cloneStatMult.spa : 1);
            rng *= (this.cloneStatMult.rng != null ? this.cloneStatMult.rng : 1);
        }

        /* FLOOR REFERENCE. This is the unit's own stat line for its current level, after the
           fusion / Reiatsu rebases that replace it outright and before anything buffs or weakens
           it. Everything below can pile up multipliers in either direction, so the return clamps
           against this (see STAT_PENALTY_FLOOR). */
        const floorBase = { dmg, rng, spa };

        // Dabura VS Mahoraga (Clash), Earth's Sorcery (stacking Range) & Brawl Between Divine Beings (stacking Dmg)
        if (this.db.name === "Dabura VS Mahoraga (Clash)") {
            rng *= (1 + this.earthSorceryStacks * 0.05);
            dmg *= (1 + this.divineBleedKillStacks * 0.025);
        }

        // Higaruma
        if (this.db.name.includes("Higaruma")) {
            dmg *= (1 + this.untappedDmg); rng *= (1 + this.untappedRng);
            dmg *= this.tempDmgMod; spa *= this.tempSpaMod; rng *= this.tempRngMod;
            if (this.higarumaDomainMode === 'Silence' || this.higarumaDomainMode === 'Denial') { spa *= 0.70; }
            if (this.higarumaDomainMode === 'Confess' || this.higarumaDomainMode === 'Denial') { dmg *= 3.0; rng *= 1.45; aoeType = 'Line'; aoeVal = 100; }
        }
        // Todo
        if (this.db.name.includes("Todo")) {
            dmg *= (1 + (this.boogieStacks * 0.05));
            if (this.passives.some(p => p.type === "Idol Encouragement") && gameEngine && gameEngine.maxWaves > 0 && (gameEngine.maxWaves - gameEngine.wave <= 5)) spa *= 0.5;
            if (this.db.name.includes("Besto Friendo") && gameEngine && gameEngine.units.some(u => u.db.name.includes("Yuji") && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) {
                aoeType = 'Full'; dmg *= 1.30;
            }
        }
        // Choso
        if (this.db.name.includes("Choso")) {
            dmg *= (1 + (this.deathPaintingStacks * 0.05));
            if (this.chosoMode === 'Piercing Blood') { spa = 0.1; aoeType = 'Line'; aoeVal = 80; dmg *= 0.2; }
            else if (this.chosoMode === 'Supernova') { spa *= 1.5; dmg *= 1.5; aoeType = 'Full'; }
            else if (this.chosoMode === 'Slicing Exorcism') { dmg *= 2.0; spa *= 2.0; rng *= 3.0; }
            if (this.wingKingActive) { spa *= 0.55; dmg *= 1.55; rng *= 1.25; }
            if (this.passives.some(p => p.type === "‘YUUJIIII!!!”") && gameEngine && gameEngine.units.some(u => u.db.name.includes("Yuji") && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) { 
                dmg *= 1.3; rng *= 1.3; 
            }
        }
        // Kashimo
        if (this.db.name.includes("Kashimo")) {
            if (this.mbaActive) dmg *= (1 + this.mbaDmgStack);
            if (this.passives.some(p => p.type === "'Where is he?!'") && gameEngine && gameEngine.units.some(u => u.db.name.includes("Sukuna") && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) {
                dmg *= 1.50;
            }
            if (this.tempDmgMod > 1) dmg *= this.tempDmgMod; // Head start
        }
        // Gojo
        if (this.db.name === "Gojo (Strongest)") {
            if (this.gojoHighBarDrain) { dmg *= 2.0; spa *= 0.5; } // Stays active for the whole drain-to-0, not just while the bar reads exactly 100
            
            if (!ignoreExternal) {
                let isStrongest = true;
                if (gameEngine) gameEngine.units.forEach(u => { if (u.id !== this.id && u.getStats(true).dmg > dmg) isStrongest = false; });
                if (isStrongest) spa *= 0.95;
            }
            
            if (gameEngine && gameEngine.units.some(u => u.db.name.includes("Sukuna") && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) dmg *= 1.30;
            if (this.gojoOVDTimer > 0) { dmg *= 1.50; spa *= 0.85; rng *= 1.30; }
            // "My students are watching.", +15% Dmg per held-back JJK ally. Disabled while stunned if he has "Is this it..?".
            const studentsDisabled = this.isStunned && this.passives.some(p => p.type === "'Is this it..?'");
            if (gameEngine && !studentsDisabled) {
                const heldBack = gameEngine.units.filter(u => u.id !== this.id && u.db.tags && u.db.tags.includes("Jujutsu Kaisen") && !u.db.name.includes("Sukuna")).length;
                dmg *= (1 + (heldBack * 0.15));
            }
            if (this.gojoVoidSpaBuffTimer > 0) spa *= 0.15;
            if (this.gojoShrunkDomainTimer > 0) { rng *= 0.5; dmg *= 1.5; }
            
            dmg *= (1 + (this.gojoChants * 0.25));
            
            if (gameEngine) {
                const females = gameEngine.units.filter(u => u.db.tags && u.db.tags.includes("Female")).length;
                spa *= Math.pow(0.90, females);
                
                const others = gameEngine.units.filter(u => u.id !== this.id && !u.db.name.includes("Sukuna")).length;
                if (others === 0) { dmg *= 1.50; spa *= 0.75; }
            }
            spa *= Math.pow(0.75, this.gojoTaunts.length);
            if (this.gojoBfActiveTimer > 0) spa *= 0.65;

            const step = this.gojoLimitlessStep % 3;
            if (step === 0) { aoeType = 'Circle'; aoeVal = 120; } 
            else if (step === 1) { aoeType = 'Line'; aoeVal = 60; } 
            else if (step === 2) { aoeType = 'Line'; aoeVal = 180; } 
        }

        // External JJK Logic
        if (!ignoreExternal && gameEngine) {
            // ASCENDER (leader) BOOST, tag-based, stacks across every matching tag.
            const abMods = getAscenderBoostMods(this);
            dmg *= abMods.dmg; spa *= abMods.spa; rng *= abMods.rng;
            
            const gojo = gameEngine.units.find(u => u.active && u.db && u.db.name === "Gojo (Strongest)");
            if (gojo && gojo.id !== this.id) {
                if (Math.hypot(gojo.x - this.x, gojo.y - this.y) <= gojo.getStats(true).rng) spa *= Math.pow(1.25, gojo.gojoTaunts.length);
                if (this.db.tags && this.db.tags.includes("Female")) spa *= 0.90;
                if (this.db.name.includes("Sukuna") && Math.hypot(gojo.x - this.x, gojo.y - this.y) <= gojo.getStats(true).rng) spa = gojo.getStats(true).spa;
            }

            // Choso debuffing Yuji
            if (this.db.name.includes("Yuji")) {
                gameEngine.units.forEach(u => {
                    if (u.db.name.includes("Choso") && u.passives.some(p => p.type === "‘YUUJIIII!!!”") && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng) {
                        spa *= 0.8; 
                    }
                });
            }

            // Higaruma DP Buff
            if (this.db.tags && this.db.tags.includes("Jujutsu Kaisen")) {
                const higarumaDP = gameEngine.units.find(u => u.db.name === "Higaruma (Death Penalty)" && u.higarumaDomainMode === 'Denial');
                if (higarumaDP) { dmg *= 1.3; rng *= 1.45; }
            }

            // Yuji Ally Holding Back Buff
            gameEngine.units.forEach(u => {
                if (u.yujiHoldingBack && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng) {
                    dmg *= 1.25;
                    rng *= 1.25;
                }
            });

            // Urahara (Shop Keeper), "Yoruichi!!": any Yoruichi in his range gains -20% SPA & +25% Range
            if (this.db.name.includes("Yoruichi")) {
                const urahara = gameEngine.units.find(u => u.active && u.db.name === "Urahara (Shop Keeper)" && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng);
                if (urahara) { spa *= 0.80; rng *= 1.25; }
            }
        }

        // Maki
        if (this.db.name.includes("Maki") && this.maiSold) {
            const weapon = this.makiForcedWeapon ||['Split Soul Katana', 'Playful Cloud', 'Dragon-Bone'][this.makiWeaponStep % 3];
            if (weapon === 'Split Soul Katana') spa *= 0.80;
            if (weapon === 'Playful Cloud') dmg *= 1.20;
        }
        if (this.permDmgBoost) dmg *= this.permDmgBoost;
        // Naoya (Top Speed), "The Dissapointment." permanent buff granted to Maki (FRR)
        if (this.makiDisappointmentSpa) spa *= this.makiDisappointmentSpa;
        if (this.makiDisappointmentRng) rng *= this.makiDisappointmentRng;

        // --- YUTA COPY & DOMAIN LOGIC ---
        if (this.db.name.includes("Yuta")) {
            let applyCS = false, applySM = false, applySh = false, applyJL = false;
            if (this.yutaDomainActive) { applyCS = true; applySM = true; applySh = true; applyJL = true; } 
            else {
                if (this.yutaCopyMode === 'Cursed Speech') applyCS = true;
                if (this.yutaCopyMode === 'Sky Manipulation') applySM = true;
                if (this.yutaCopyMode === 'Shrine') applySh = true;
                if (this.yutaCopyMode === "Jacob's Ladder") applyJL = true;
            }

            if (applyCS) { dmg *= 1.30; if (!this.yutaDomainActive) { spa *= 1.25; rng *= 0.75; } }
            if (applySM) { dmg *= 1.20; spa *= 0.70; }
            if (applySh) { dmg *= 1.25; spa *= 0.75; if (!this.yutaDomainActive) { rng *= 0.70; } }
            if (applyJL) { dmg *= 2.50; if (!this.yutaDomainActive) { spa *= 2.0; rng *= 0.50; } }
        }

        // --- RIKA LOGIC ---
        if (this.db.name.includes("Rika")) {
            if (this.rikaEnragedTimer > 0) dmg *= 1.50;
            if (this.rikaPureLoveReady) { dmg *= 5.0; rng *= 1.50; }
            if (this.yutaRef && this.yutaRef.yutaDomainActive && this.passives.some(p => p.type === "Authentic Mutual Love")) dmg *= 1.50;
        }

        // --- NETERO LOGIC ---
        if (this.db.name.includes("Netero")) {
            if (this.passives.some(p => p.type === "100-Type Guanyin Bodhisattva")) {
                const stackMult = 1 + (this.bodhisattvaCount * 0.02);
                dmg *= stackMult;
                spa *= (1 - (this.bodhisattvaCount * 0.02)); 
                if (spa < 0.1) spa = 0.1;
            }
            if (!ignoreExternal && gameEngine && this.passives.some(p => p.type === "Unmatched Physicality")) {
                let isStrongest = true;
                const allies = gameEngine.units.filter(u => u.id !== this.id && Math.hypot(u.x - this.x, u.y - this.y) <= rng);
                for (let ally of allies) {
                    const allyBase = Unit.getStatsForLevel(ally.sourceUnit, ally.level).dmg;
                    if (allyBase > dmg) { isStrongest = false; break; }
                }
                if (isStrongest) { dmg *= 1.25; rng *= 1.25; }
            }
            if (this.db.rarity === "Celestial" && !ignoreExternal && gameEngine && gameEngine.units.some(u => u.db.name.includes("Meruem") && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) {
                dmg *= 1.30; rng *= 1.30; spa *= 0.70; 
            }
        }

        // --- MERUEM LOGIC ---
        if (this.db.name.includes("Meruem")) {
            if (this.devourStacks > 0) { dmg *= (1 + (this.devourStacks * 0.05)); spa *= (1 + (this.devourStacks * 0.01)); }
            if (this.gungiActive) dmg = 0; 
            if (this.absorptionDmg > 0) dmg += this.absorptionDmg;
            if (this.absorptionRng > 0) rng += this.absorptionRng;
            if (this.absorptionSpaReduction > 0) spa *= Math.pow(0.85, this.absorptionSpaReduction);
            if (this.willToFightActive) { aoeVal = 180; dmg *= 1.5; }
            if (this.db.rarity === "Celestial" && !ignoreExternal && gameEngine && gameEngine.units.some(u => u.db.name.includes("Netero") && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) {
                dmg *= 1.30; rng *= 1.30; spa *= 0.70;
            }
        }

        if (this.trueSoulActive) {
            dmg *= 2.0; spa *= 0.65; rng *= 1.15;
            // Same penalty floor the main return applies, since this one leaves early.
            return { dmg: Math.max(dmg, floorBase.dmg * STAT_PENALTY_FLOOR), rng: Math.max(rng, floorBase.rng * STAT_PENALTY_FLOOR),
                     spa: Math.max(Math.min(spa, floorBase.spa * STAT_SPA_PENALTY_CAP), floorBase.spa * STAT_SPA_BUFF_FLOOR), aoeVal, aoeType, critChance, critDamage };
        }
        
        if (this.passives.some(p => p.type === 'Lend Me Your Energy') && !ignoreExternal && gameEngine) {
            const allyCount = gameEngine.units.filter(u => u.id !== this.id && Math.hypot(u.x - this.x, u.y - this.y) <= rng).length;
            dmg *= (1 + (allyCount * 0.05));
        }

        if (this.passives.some(p => p.type === 'According to Plan') && !ignoreExternal && gameEngine) {
            const confusedCount = gameEngine.enemies.filter(e => e.statuses.some(s => s.type === 'confused' && s.appliedBy === this)).length;
            dmg *= (1 + (confusedCount * 0.25)); spa *= (1 - (confusedCount * 0.10));
        }

        // Aizen (TYBW), Welcome to my Soul Society: +25% Dmg per Bleach-tagged ally in range
        if (this.passives.some(p => p.type === 'Welcome to my Soul Society') && !ignoreExternal && gameEngine) {
            const bleachAllies = gameEngine.units.filter(u => u.id !== this.id && u.active && u.db.tags && u.db.tags.includes('Bleach') && Math.hypot(u.x - this.x, u.y - this.y) <= rng).length;
            dmg *= (1 + bleachAllies * 0.25);
        }

        // Reiatsu Dragon, Reiatsu Theft (+2.5% Crit Chance per Bleach ally in range) &
        // Forbidden Technique (Crit Damage stacks from hitting Stunned enemies).
        if (this.passives.some(p => p.type === 'Reiatsu Theft') && !ignoreExternal && gameEngine) {
            const bleachAllies = gameEngine.units.filter(u => u.id !== this.id && u.active && u.db.tags && u.db.tags.includes('Bleach') && Math.hypot(u.x - this.x, u.y - this.y) <= rng).length;
            critChance += bleachAllies * 0.025;
        }
        if (this.forbiddenTechStacks && Date.now() < (this.forbiddenTechUntil || 0)) {
            critDamage += Math.min(0.50, this.forbiddenTechStacks * 0.025);
        }

        // Yoruichi (Raijū Senkei), Fickle Nature: banked +20% Dmg/Rng per skipped attack, spent next hit
        if (this.fickleStacks) { dmg *= (1 + 0.20 * this.fickleStacks); rng *= (1 + 0.20 * this.fickleStacks); }

        // Yoruichi (Shunkō/Raijū), Lighting Reactions: -35% SPA window after a fast kill
        if (this.lightingReactUntil && Date.now() < this.lightingReactUntil) spa *= 0.65;

        if (this.passives.some(p => p.type === 'Ever-Growing')) {
            const waveBonus = Math.max(0, gameEngine.wave - 1);
            rng += (waveBonus * 0.15 * rng); aoeVal += (waveBonus * 5); 
        }
        
        if (this.passives.some(p => p.type === 'Rock, Paper, Scissors!')) {
            const attackType = this.jajankenStep % 3;
            if (this.db.name === "Gon (Rage)") { 
                if (attackType === 0) { aoeType = 'Cone'; aoeVal = 35; }      
                else if (attackType === 1) { aoeType = 'Circle'; aoeVal = 25; } 
                else { aoeType = 'Line'; aoeVal = 15; }                       
            } else { 
                if (attackType === 0) { aoeType = 'Line'; aoeVal = 35; }      
                else if (attackType === 1) { aoeType = 'Circle'; aoeVal = 25; } 
                else { aoeType = 'Cone'; aoeVal = 15; }                       
            }
        }
        
        if (this.passives.some(p => p.type === 'The Speed of Divine')) {
            const originalSpa = Unit.getStatsForLevel(this.sourceUnit, this.level).spa;
            spa = originalSpa * Math.pow(0.95, this.godspeedStacks);
            if (spa <= 0.1) { spa = originalSpa; this.godspeedStacks = 0; }
        }

        if (this.hasEquip(119)) rng *= 2.5;

        if (this.hasEquip(124)) spa *= 1.25; // Honoyagi
        if (this.hasEquip(127)) dmg *= 1.25; // Inverted Spear of Heaven
        if (this.hasEquip(129)) { // Chain of 1000 Miles
            rng *= (1 + this.chainOf1000MilesStacks * 0.05);
            dmg *= (1 + (rng / 100 * 0.025));
        }

        if (this.hasEquip(114) && this.planktonStats) {
            aoeType = this.planktonStats.aoeType; aoeVal = this.planktonStats.aoeVal; rng = this.planktonStats.rng;
            dmg *= (1 + (this.planktonStacks * 0.01));
        }

        if (this.db.name.includes("Yuji") && (this.db.rarity === "Mythic" || this.db.rarity === "Celestial")) {
            const isShrine = this.yujiStep % 2 === 0;
            if (this.yujiDismantleCharge) {
                spa *= 5.0; 
                dmg *= 5.5; 
                rng *= 1.75; 
                aoeType = 'Cone'; 
                aoeVal = 100;
            } else if (this.db.rarity === "Mythic") {
                if (isShrine) { aoeType = 'Circle'; aoeVal = 35; dmg *= 1.25; rng *= 0.75; }
                else { aoeType = 'Line'; aoeVal = 15; dmg *= 0.75; rng *= 1.25; }
            } else { 
                if (isShrine) { aoeType = 'Cone'; aoeVal = 180; dmg *= 1.75; rng *= 0.5; }
                else { aoeType = 'Cone'; aoeVal = 75; dmg *= 0.5; rng *= 1.75; }
            }

            if (this.yujiHoldingBack) {
                dmg *= 0.5;
                spa *= 2.0;
            }
            if (this.yujiPostHoldBuff > 0) {
                dmg *= (1 + this.yujiPostHoldBuff);
            }
        }

        if (this.passives.some(p => p.type === 'Fusion' || p.type === 'Stand User')) {
            if (this.db.name.includes("Dio")) {
                if (this.swapStep === 0) { aoeType = 'Cone'; aoeVal = 25; } else { aoeType = 'Line'; aoeVal = 45; }
            } else { 
                if (this.swapStep === 0) { aoeType = 'Circle'; aoeVal = 30; } else { aoeType = 'Line'; aoeVal = 40; }
            }
        }
        if (this.hasEquip(107)) { aoeType = 'Line'; aoeVal = 70; }
        if (this.passives.some(p => p.type === '10 Shadows')) {
            const nextStep = this.shadowStep % 10;
            switch(nextStep) {
                case 0: aoeType = 'Cone'; aoeVal = 35; break; case 1: aoeType = 'Circle'; aoeVal = 40; break;
                case 2: aoeType = 'Circle'; aoeVal = 45; break; case 3: aoeType = 'Line'; aoeVal = 55; break;
                case 4: aoeType = 'Full'; break; case 5: aoeType = 'Cone'; aoeVal = 75; break;
                case 6: aoeType = 'None'; break; case 7: aoeType = 'Line'; aoeVal = 80; break;
                case 8: aoeType = 'Cone'; aoeVal = 15; break; case 9: aoeType = 'Cone'; aoeVal = 180; break;
            }
        }
        if (this.hasEquip(109)) { if ((this.nyoiboCount + 1) >= 10) { aoeType = 'Line'; aoeVal = 120; if ((this.yeouiCount + 1) >= 5) { aoeType = 'Full'; } } }
        if (this.vastolordeActive) { aoeType = 'Cone'; aoeVal = 45; }
        if (this.isTotalEntity) { aoeType = 'Full'; }

        if (this.db.name === "Sukuna (Heian)") {
            if (this.shrineStep % 2 === 1) { aoeType = 'Line'; aoeVal = 75; } else { aoeType = 'Cone'; aoeVal = 90; }
            // Binding Vows, every BOUND vow applies its own restriction + reward.
            (this.activeVows || []).forEach(vid => {
                const v = BINDING_VOWS.find(x => x.id === vid);
                if (!v || !v.effects) return;
                if (v.effects.dmg) dmg *= v.effects.dmg;
                if (v.effects.rng) rng *= v.effects.rng;
                if (v.effects.spa) spa *= v.effects.spa;
            });
            if (this.worldSlashBuff > 0) dmg *= (1 + this.worldSlashBuff);
            
            if (!ignoreExternal && this.passives.some(p => p.type === "'How boring...'") && gameEngine) { 
                let isHighest = true; 
                gameEngine.units.forEach(u => { if (u.id !== this.id && u.getStats(true).dmg > dmg) isHighest = false; }); 
                if (isHighest) { spa *= 0.5; dmg *= 2.0; } 
            }
            if (this.sukunaBfHateStacks > 0) dmg *= (1 + (this.sukunaBfHateStacks * 0.05));
        }

        if (this.yujiBerserk) { dmg *= 1.5; spa *= 0.65; }
        if (this.bfBuffTimer > 0) dmg *= 1.15;
        // Doodle damage scales with the number of LIVE clones on the field (+5% each), so selling clones lowers it, no infinite stacking.
        if (this.db.name === "The Doodle") {
            const liveDoodles = gameEngine ? gameEngine.units.filter(u => u.active && u.db && u.db.name === "The Doodle").length : 1;
            dmg *= (1 + (liveDoodles * 0.05));
        }

        if (this.mahoragaAdaptationType === 'Physical') dmg *= (1 + 0.08 * this.mahoragaStacks);
        else if (this.mahoragaAdaptationType === 'Defensive') dmg *= (1 - 0.05 * this.mahoragaStacks);
        dmg += this.totalityDmg + this.adaptedStats.dmg;
        rng += this.totalityRng + this.adaptedStats.rng;
        
        if (this.daburaMode === 'Light') {
            spa *= Math.pow(0.95, this.daburaSpeedStacks);
            const limit = this.daburaCapOverride ? 0.1 : 0.5;
            if (spa < limit) spa = limit;
        } else { dmg *= (1 + 0.05 * this.daburaDmgStacks); }
        if (Date.now() < this.roundDeerBuffUntil) dmg *= 1.20; 

        if (this.traitEffects.includes('bloodlust')) {
            const mult = 1 + (Math.min(this.bloodlustStacks, 150) * 0.005);
            dmg *= mult; spa /= mult;
        }
        // Hogyoku trait (cap 20 waves) / the built-in "Evolution" & "Perfect Evolution" passives (cap 40).
        const hasEvoPassive = this.passives.some(p => p.type === 'Evolution' || p.type === 'Perfect Evolution');
        if (this.traitEffects.includes('hogyoku') || hasEvoPassive) {
            const mult = 1 + (Math.min(this.hogyokuWave, hasEvoPassive ? 40 : 20) * 0.05);
            dmg *= mult; rng *= mult;
        }
        // Perfect Evolution also stacks the natural Hogyoku trait (maxed) on top of its own boost.
        if (this.passives.some(p => p.type === 'Perfect Evolution') && this.traitEffects.includes('hogyoku')) {
            const traitMult = 1 + (Math.min(this.hogyokuWave, 20) * 0.05);
            dmg *= traitMult; rng *= traitMult;
        }
        if (this.traitEffects.includes('radiant') && gameEngine) {
            const count = Math.min(gameEngine.enemies.length, 5);
            rng *= (1 + count * 0.10); spa *= (1 - count * 0.05);
        }

        if (this.passives.some(p => p.type === 'Yare yare daze...')) dmg *= (1 + this.timeSinceLastAttack * 0.01);
        if (this.passives.some(p => p.type === 'Divine Rivalry')) {
            const dio = gameEngine.units.find(u => u.db && u.db.name === "Dio (Over Heaven)" && Math.hypot(u.x - this.x, u.y - this.y) <= rng);
            if (dio) { dmg *= 1.25; rng *= 2.0; }
        }
        if (this.hasEquip(105)) { dmg *= 2; spa *= 0.5; }
        if (this.hasEquip(106)) { 
            if (this.passives.some(p => p.type === 'True Vessel')) {
                if (this.enchainActive) { dmg *= 1.60; rng *= 1.60; spa *= 0.80; } else { spa *= 1.05; }
            } else {
                if (this.sukunaState === 'Vessel') { dmg *= 0.85; rng *= 0.85; spa *= 1.05; } else { dmg *= 1.30; rng *= 1.30; spa *= 0.90; }
            }
        }
        if (this.vastolordeActive) { dmg *= 1.75; rng *= 1.25; spa *= 0.90; }
        else if (this.hollowMaskReady || this.passives.some(p => p.type === 'Hollow Mask')) { dmg *= 1.5; }

        if (this.passives.some(p => p.type === "I'm Ready") && gameEngine) {
            const count = Math.min(5, gameEngine.enemies.filter(e => Math.hypot(e.x - this.x, e.y - this.y) <= rng).length);
            dmg *= (1 + (count * 0.10));
        }
        if (this.passives.some(p => p.type === "Egg Sucker")) {
            dmg *= (1 + Math.min(0.9, this.eggSuckerDmg)); rng *= (1 + Math.min(1.2, this.eggSuckerRng));
        }
        if (this.secretFormulaBuff > 0) dmg *= (1 + this.secretFormulaBuff);
        if (gameEngine && gameEngine.truePattyActive) dmg *= 1.25;
        
        if (this.passives.some(p => p.type === "My Best Friends!") && gameEngine) {
            if (gameEngine.units.some(u => u.db && u.db.name.includes("Patrick") && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) { dmg *= 1.20; spa *= 0.80; }
            if (gameEngine.units.some(u => u.db && u.db.name.includes("Squidward") && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) { rng *= 1.30; }
            if (gameEngine.units.some(u => u.db && u.db.name.includes("Mr. Krabs") && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) { spa *= 0.80; }
        }

        if (this.hasEquip(112) && gameEngine && this.passives.some(p => p.type === "Krusty Krab Fry Cook")) {
            const searedCount = gameEngine.enemies.filter(e => e.statuses.some(s => s.type === 'seared')).length;
            dmg *= (1 + (searedCount * 0.15));
        }
        // Krusty Krab Hat: the wearer hands 25% of its Damage to a nearby The Bob (he adds the
        // same amount on his side, below). Used to reference an out-of-scope u here, which threw
        // every frame and froze the match.
        if (this.hasEquip(116) && gameEngine && gameEngine.units.some(u => u.id !== this.id && u.db && u.db.name.includes("The Bob") && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) {
            dmg = Math.max(0, dmg - Unit.getStatsForLevel(this.sourceUnit, this.level).dmg * 0.25);
        }

        if (!ignoreExternal && gameEngine && gameEngine.units) {
            let moriBuffApplied = false;
            const isImmune = this.passives.some(p => p.type === 'Allied Adaptation' || p.type === 'Adapted To Existance' || p.type === 'Innocent Animal');
            const mugetsu = gameEngine.units.find(u => u.db && u.passives.some(p => p.type === 'Alone') && u.id !== this.id && !u.mugetsuUsed);
            if (mugetsu && spa <= 30 && !this.db.name.includes("Rukia") && !isImmune && Math.hypot(mugetsu.x - this.x, mugetsu.y - this.y) <= mugetsu.getStats(true).rng) dmg = 0;
            
            gameEngine.units.forEach(u => {
                if (u.id === this.id || !u.db) return; 
                const uStats = u.getStats(true); 
                if (Math.hypot(u.x - this.x, u.y - this.y) <= uStats.rng) {
                    
                    if (u.db.name === "Mori Buntarou" && !moriBuffApplied) {
                        const unitsInMoriRange = gameEngine.units.filter(ally => ally.id !== u.id && Math.hypot(ally.x - u.x, ally.y - u.y) <= uStats.rng);
                        if (unitsInMoriRange.length === 1) { dmg *= 1.75; rng *= 1.50; } else { dmg *= 1.25; rng *= 1.25; }
                        moriBuffApplied = true;
                        this.activeBuffs.push('climber');
                    }
                    
                    if (u.passives.some(p => p.type === 'Idol')) { dmg *= (1 + 0.05 * (u.level + 1)); this.activeBuffs.push('idol'); }
                    if (u.passives.some(p => p.type === 'Idol v2')) { dmg *= (1 + 0.10 * (u.level + 1)); this.activeBuffs.push('idol'); }
                    if (u.passives.some(p => p.type === 'Jojo!') && (this.db.tags || []).includes('JoJo')) { dmg *= 1.2; } // Joseph (Old)
                    if (u.passives.some(p => p.type === 'Sub-Zero') && !this.db.name.includes("Ichigo") && !isImmune) spa *= 1.5; 
                    if (u.mahoragaAdaptationType === 'Defensive') dmg += (Unit.getStatsForLevel(u.sourceUnit, u.level).dmg * 0.05 * u.mahoragaStacks);
                    
                    if (u.equipmentId === 117) { dmg *= (1 + (u.krabbyPattyStacks * 0.05)); rng *= (1 + (u.krabbyPattyStacks * 0.025)); }
                    if(u.passives.some(p => p.type === 'The Secret Formula') && this.secretFormulaBuff > 0) this.activeBuffs.push('formula');
                }
            });

            // Nanami (Parade), Depend on Me: recently buffed by a Black Flash (+20% Damage for 8s)
            if (this.dependOnMeUntil > Date.now()) dmg *= 1.2;

            if (this.secretFormulaBuff > 0) this.activeBuffs.push('formula');
            if (this.db.name.includes("The Bob")) {
                gameEngine.units.forEach(u => {
                    if (u.id !== this.id && u.db && u.hasEquip(116) && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng) {
                        dmg += (Unit.getStatsForLevel(u.sourceUnit, u.level).dmg * 0.25);
                    }
                });
            }
        }
        
        if (this.passives.some(p => p.type === 'Motivation')) spa *= (1 - this.motivationStacks * 0.05);

        if (this.rageActive) dmg = Math.max(0, (dmg * 3.5) - this.rageDecayAmount);

        if (this.passives.some(p => p.type === 'Alone') && !this.mugetsuUsed && !ignoreExternal) {
            let absorbedDmg = 0, absorbedRng = 0, absorbedSpa = 0;
            gameEngine.units.forEach(u => {
                if (u.id === this.id || !u.db || u.db.name.includes("Rukia") || u.getStats(true).spa > 30) return;
                if (u.passives.some(p => p.type === 'Allied Adaptation' || p.type === 'Adapted To Existance' || p.type === 'Innocent Animal')) return;
                if (Math.hypot(u.x - this.x, u.y - this.y) <= rng) {
                    const us = u.getStats(true);
                    absorbedDmg += us.dmg; absorbedRng += us.rng * 0.1; absorbedSpa += us.spa * 0.1;
                }
            });
            dmg += absorbedDmg; rng += absorbedRng; spa = Math.max(0.1, spa - absorbedSpa);
        }
        
        if (!ignoreExternal && this.db.tags) {
            player.enabledTotems.forEach(totemId => {
                const totemData = ITEMS_DB.find(i => i.id === totemId);
                if (totemData && totemData.buffs && this.db.tags.includes(totemData.buffs.tag)) {
                    dmg *= (totemData.buffs.dmg || 1); rng *= (totemData.buffs.rng || 1); spa *= (totemData.buffs.spa || 1);
                }
            });
        }
        // Candy Bag totem (Dec 13): +25% Damage per bag owned (up to 4), in the Christmas Mansion only.
        if (!ignoreExternal && gameEngine && gameEngine.mapKey === 'Haunted_Manor' && (player.enabledTotems || []).includes('candy_bag')) {
            const bags = Math.min(CHRISTMAS_EXTRAS.candyBagMax, (player.items && player.items.candy_bag) || 0);
            dmg *= 1 + CHRISTMAS_EXTRAS.candyBagDmg * bags;
        }
        
        if (this.hasEquip(126)) { 
            dmg *= spa; 
            spa *= 0.85; 
        }

        if (this.tempDmgBuff > 0) dmg *= (1 + this.tempDmgBuff);

        // --- GETO / KENJAKU LOGIC ---
        if (this.passives.some(p => p.type === "Once Friends" || p.type === "'Is that you..?'")) {
            if (gameEngine && gameEngine.units.some(u => u.active && u.db.name === "Gojo (Strongest)" && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) {
                dmg *= 1.25;
            }
        }
        if (this.passives.some(p => p.type === "'Fooled you.'")) {
            if (gameEngine && gameEngine.units.some(u => u.db.name === "Gojo (Sealed)" && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) {
                dmg *= 1.75;
                spa *= 0.65;
            }
        }

        // --- YHWACH LINE ---
        // Quincy King, +5% Dmg, +5% Rng, -2.5% SPA per 'Quincy' tagged ally in range
        if (!ignoreExternal && gameEngine && this.passives.some(p => p.type === "Quincy King")) {
            const quincyCount = gameEngine.units.filter(u => u.id !== this.id && u.active && u.db.tags && u.db.tags.includes('Quincy') && Math.hypot(u.x - this.x, u.y - this.y) <= rng).length;
            dmg *= (1 + 0.05 * quincyCount);
            rng *= (1 + 0.05 * quincyCount);
            spa *= (1 - 0.025 * quincyCount);
        }
        // Haschwalth, flat Dmg bonus granted to the tagged partner unit
        if (this.haschwalthFlatDmgBonus) dmg += this.haschwalthFlatDmgBonus;
        // "My King.", flat Dmg/Rng bonus granted when Yhwach was shattered
        if (this.myKingFlatDmgBonus) dmg += this.myKingFlatDmgBonus;
        if (this.myKingFlatRngBonus) rng += this.myKingFlatRngBonus;
        // 90 Years / 9 Years / All-Powerful, stacking, timer-refreshed buffs (Yhwach (Soul King))
        if (this.ninetyYearsStacks) dmg *= (1 + 0.025 * this.ninetyYearsStacks);
        if (this.nineYearsStacks) rng *= Math.min(2, 1 + 0.03 * this.nineYearsStacks);   // capped at 2x (balance pass, Dec 9)
        if (this.allPowerfulStacks) dmg *= (1 + 0.25 * this.allPowerfulStacks);

        // --- RYU (Hunger / Dessert) ---
        // Damage ramp from "My life had no Dessert!" / "I Have No Regrets... But!"
        if (this.passives.some(p => p.type === "My life had no Dessert!")) dmg *= (this.ryuDmgMod || 1);
        // This Vague Thirst, +5% Dmg & -1% SPA per 10 Hunger
        if (this.passives.some(p => p.type === "This Vague Thirst")) {
            const h = Math.max(0, Math.min(100, this.hunger || 0));
            dmg *= (1 + 0.005 * h);
            spa *= (1 - 0.001 * h);
        }
        // Dessert state, Circle AOE, +200% Dmg, +100% SPA
        if (this.dessertActive) {
            dmg *= 3.0;
            spa *= 2.0;
            aoeType = 'Circle';
            aoeVal = 70;
        }

        // --- CLASH FUSION (Ryu VS Yuta) ---
        if (this.passives.some(p => p.type === "LOVE ME, HATE ME, KILL ME")) {
            const st = Math.min(20, this.clashStacks || 0);
            dmg *= (1 + st * 0.05);   // up to +100%
            spa *= (1 - st * 0.025);  // down to -50%
            rng *= (1 - st * 0.025);  // down to -50%
        }
        if (this.clashBuffTimer > 0) dmg *= 1.5; // "Is this... Dessert?!" retaliation buff

        // --- ICHIGO (Fullbring Bankai / Dual Blade) ---
        if (this.passives.some(p => p.type === "My Level!") && gameEngine && gameEngine.enemies) {
            const inRange = gameEngine.enemies.filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng).length;
            dmg *= (1 + 0.025 * Math.min(20, inRange)); // +2.5% per enemy, caps at 20 (+50%)
        }
        if (this.passives.some(p => p.type === "I will save our Society!")) dmg *= (1 + 0.20 * (this.ichigoKillStacks || 0));
        if (this.understoodBuffTimer > 0) dmg *= 1.25; // Understood Halves retaliation

        // --- PET stat modifiers ---
        if (this.hasPetPassive('peace_of_mind')) { dmg *= 1.5; spa *= 1.25; if (spa > 6) dmg *= 1.25; } // Umigame Turtle
        if (this.hasPetPassive('building_tempo')) spa *= (1 - Math.min(0.5, (this.petSpaStacks || 0) * 0.05)); // Lofi Boy's Dog
        if (this.hasPetPassive('3_cores') && this.db.tags && this.db.tags.includes('Sorcerer')) { // Panda (3 Cores), Sorcerer-tag exclusive
            const step = (this.petCoreStep || 0) % 3;
            if (step === 0) { dmg *= 1.5; spa *= 1.25; }
            else if (step === 1) { rng *= 1.5; dmg *= 0.75; }
            else { spa *= 0.5; rng *= 0.75; }
        }
        if (this.petDmgPerm && this.petDmgPerm !== 1) dmg *= this.petDmgPerm; // Pochita / Mini Mahoraga permanent stacks
        if (this.hasPetPassive('goat_shooter')) dmg *= (1 + 0.10 * (this.curryGoatStacks || 0)); // Mini Curry, Greatest Shooter Of All Time
        if (this.hasPetPassive('cell_collection')) dmg *= (1 + 0.50 * (this.zygardeCellPeak || 0)); // Zygarde Core, Cell Collection
        if (this.hasPetPassive('natural_correction')) { // Zygarde Core, Natural Correction
            const st = this.zygardeEnemyStacks || 0;
            aoeVal *= (1 + 0.01 * st);
            spa *= Math.max(0.1, 1 - 0.01 * st);
        }

        // Portal: Cursed, increase attack interval (spa) by the penalty
        if (gameEngine && gameEngine.portalAttackSpeedPenalty > 0) {
            spa *= (1 + gameEngine.portalAttackSpeedPenalty);
        }

        // Grand Sabotage's rally: every Ninja Monkey hits twice as hard for 15s.
        if (this.ninjaRallyTimer > 0) dmg *= (this.ninjaRallyMult || 1);

        // Christmas Mansion cards. Each copy compounds on the last.
        if (gameEngine && gameEngine.manor) {
            const c = id => gameEngine.manorCount(id);
            dmg *= Math.pow(1.15, c('empower')) * Math.pow(0.80, c('weaken'));
            spa *= Math.pow(0.85, c('pace_setting')) * Math.pow(1.20, c('slowing'));
            rng *= Math.pow(1.15, c('reaching')) * Math.pow(0.80, c('blinding'));
            if (c('decaying') && this.level > 0) dmg *= Math.pow(Math.max(0.10, 1 - 0.10 * c('decaying')), this.level);
            if (c('burnout') && this.manorBurnout > 0) spa *= 1.30;
            if (c('overwhelmed') && gameEngine.enemies) {
                const near = gameEngine.enemies.filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng).length;
                dmg *= Math.max(0, 1 - 0.02 * c('overwhelmed') * near);
            }
        }

        /* ---------- HORSE RIDER (moving towers) ---------- */
        if (getUnitTags(this).includes('Horse Rider')) {
            /* Jack O' Lantern, Horseman! (Dec 13): a born rider goes 1.25x faster; a unit that only
               rides because of it starts from the base Horse Speed. */
            if (this.hasEquip(135)) {
                if (((this.db && this.db.tags) || []).includes('Horse Rider')) horseSpeed *= CHRISTMAS_EXTRAS.lanternHorse;
                else if (!horseSpeed) horseSpeed = HORSE_BASE_SPEED;
            }
            // "Hey Ya!" reroll, "Unbeatable Luck" surge and any other multipliers ride on top.
            horseSpeed *= (this.heyYaMult != null ? this.heyYaMult : 1);
            horseSpeed *= (this.horseSpeedMult || 1);
            horseSpeed = Math.max(5, horseSpeed);
        }

        /* ---------- DIEGO ----------
           Only positions/flags are read here, never another unit's getStats(), so no recursion. */
        const hasWonder = this.passives.some(p => /Wonder Of The British Horse Racing World/.test(p.type));
        const hasTell   = this.passives.some(p => p.type === "Every Horse Has A Tell!");
        if (gameEngine && gameEngine.units && (hasWonder || hasTell)) {
            if (hasWonder) {
                // Any ally sharing his Collision Zone hands him speed.
                const crowding = gameEngine.units.some(u => u.active && u.id !== this.id &&
                    Math.hypot(u.x - this.x, u.y - this.y) <= HORSE_COLLISION_RADIUS);
                if (crowding) horseSpeed *= 1.25;
            }
            if (hasTell) {
                // Siphon 10% of every OTHER Horse Rider's base speed, wherever they are.
                let siphoned = 0;
                gameEngine.units.forEach(u => {
                    if (!u.active || u.id === this.id || !getUnitTags(u).includes('Horse Rider')) return;
                    siphoned += ((u.db.stats && u.db.stats.horseSpeed) || HORSE_BASE_SPEED) * 0.10;
                });
                horseSpeed += siphoned;
            }
        }
        // Being sapped BY a Diego: the Wonder aura slows whoever he's crowding, and the Tell
        // siphon costs every other rider 10% of their speed.
        if (!ignoreExternal && gameEngine && gameEngine.units && getUnitTags(this).includes('Horse Rider')) {
            let wonderPenalty = 0, tellPenalty = false;
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id) return;
                if (u.passives.some(p => /Wonder Of The British Horse Racing World/.test(p.type)) &&
                    Math.hypot(u.x - this.x, u.y - this.y) <= HORSE_COLLISION_RADIUS) wonderPenalty++;
                if (u.passives.some(p => p.type === "Every Horse Has A Tell!")) tellPenalty = true;
            });
            if (wonderPenalty > 0) horseSpeed *= Math.pow(0.85, wonderPenalty);
            if (tellPenalty) horseSpeed *= 0.90;
        }
        // "Every Horse Has A Tell!", +5% Damage per +10% Horse Speed above his own base.
        if (hasTell) {
            const base = (this.db.stats && this.db.stats.horseSpeed) || HORSE_BASE_SPEED;
            const over = Math.max(0, (horseSpeed / base) - 1);
            dmg *= (1 + over * 0.5);   // +10% speed => +5% dmg
        }
        // "Will To Control", base Crit Chance becomes 35%.
        /* Ulquiorra, Enclose: everything in range that has transformed into something else hits
           harder, himself included. */
        if (!ignoreExternal && gameEngine && gameEngine.units) {
            const _tags = getUnitTags(this);
            const _auraFrom = (passive) => gameEngine.units.some(u => u.active &&
                u.passives.some(p => p.type === passive) &&
                Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng);
            // Enclose (Ulquiorra) and [Grind] (Grimmjow) both lift anything that has transformed.
            if (_tags.includes('Transformation') && (_auraFrom('Enclose') || _auraFrom('[Grind]'))) dmg *= 1.20;
            // [Grind] alone also lifts anything in its released form.
            if (_tags.includes('Resurrección') && _auraFrom('[Grind]')) dmg *= 1.30;
        }

        /* Regeneration's banked damage is spent by one swing, so it belongs on the stats that
           swing is built from. */
        if (this.regenStacks) dmg *= 1 + 0.03 * this.regenStacks;
        // Hollow Reiatsu pays +5% for every second it was held, and keeps paying while held.
        if (this.hollowCharge) dmg *= 1 + HOLLOW_REIATSU.dmgPerSecond * this.hollowCharge;

        /* Grimmjow, "Ichigo!!". The one fight he actually wants, and it makes BOTH of them
           better: computed from either side, so neither has to know about the other's passive. */
        if (!ignoreExternal && gameEngine && gameEngine.units) {
            const _isGrimm = this.passives.some(p => p.type === "\"Ichigo!!\"");
            const _isIchigo = this.db.name.includes('Ichigo');
            if (_isGrimm || _isIchigo) {
                const paired = gameEngine.units.some(u => {
                    if (!u.active || u.id === this.id) return false;
                    const other = _isGrimm ? u.db.name.includes('Ichigo') : u.passives.some(p => p.type === "\"Ichigo!!\"");
                    if (!other) return false;
                    const reach = _isGrimm ? this.getStats(true).rng : u.getStats(true).rng;
                    return Math.hypot(u.x - this.x, u.y - this.y) <= reach;
                });
                if (paired) { dmg *= 1.30; spa *= 0.80; }
            }
        }

        /* ULTRON'S THREE AURAS, and the husks', in one pass over the field, because all four are
           counting the same neighbours: the Heroes he drags down, the Heroes who drag him up, his
           own machines, and for a husk, the identical husks crowded in beside it. */
        if (!ignoreExternal && gameEngine && gameEngine.units) {
            const _p = (re) => this.passives.some(p => re.test(p.type));
            const _counts = _p(/All of you/);
            const _beautiful = _p(/Meant to be beautiful/);
            const _crowd = _p(/^Overcrowding$/) ? ULTRON.overcrowding : (_p(/^Swarm Tactics$/) ? ULTRON.swarmTactics : 0);
            const _isHero = getUnitTags(this).includes('Hero');
            if (_counts || _beautiful || _crowd || _isHero) {
                let heroes = 0, machines = 0, twins = 0, murdered = false;
                gameEngine.units.forEach(u => {
                    if (!u.active || u.id === this.id) return;
                    const d = Math.hypot(u.x - this.x, u.y - this.y);
                    if (d <= rng) {
                        if (_counts && getUnitTags(u).includes('Hero')) heroes++;
                        if (_beautiful && u.summonerId === this.id) machines++;
                        if (_crowd && u.db.name === this.db.name) twins++;
                    }
                    /* The one aura pointed AT this unit rather than out of it: a Hero standing in
                       an Ultron's Range is worth less for being there. */
                    if (_isHero && !murdered && u.passives.some(p => /murderers|all killers/.test(p.type)) &&
                        d <= u.getStats(true).rng) murdered = true;
                });
                if (heroes) dmg *= 1 + ULTRON.heroBonus * heroes;
                if (machines) dmg *= 1 + ULTRON.perSummon * machines;
                if (twins) dmg *= 1 + _crowd * twins;
                if (murdered) dmg *= 1 - ULTRON.heroPenalty;
            }
        }

        // Enchanted Armor: Revenge, and whatever Preparation Boosting has banked.
        if (this.revengeStacks) dmg *= 1 + AINZ.revengePerSecond * this.revengeStacks;
        if (this.prepStacks) dmg *= 1 + AINZ.prepGain * this.prepStacks;

        /* AINZ (OVERLORD), Despair Aura. Standing with him is slow going for anything he
           out-damages, and far worse for anything far slower than he is. */
        if (!ignoreExternal && gameEngine && gameEngine.units) {
            let despair = 0;
            gameEngine.units.forEach(a => {
                if (!a.active || a.id === this.id) return;
                if (!a.passives.some(p => p.type === 'Overlord: Despair Aura')) return;
                const as = a.getStats(true);
                if (Math.hypot(a.x - this.x, a.y - this.y) > as.rng) return;
                if (dmg >= as.dmg) return;
                despair = Math.max(despair, Math.abs(spa - as.spa) > AINZ.despairGap ? AINZ.despairSpaBig : AINZ.despairSpa);
            });
            if (despair) spa *= 1 + despair;
        }

        /* THE CLASH. Half of its sheet only applies to whichever of them is swinging. */
        if (this.db.clashVU) {
            if (this.clashState() === 'Ichigo') {
                dmg *= CLASH_VU.hollowGetsuga;                                   // Hollow Getsuga
                if (this.clashCompany) dmg *= 1 + CLASH_VU.ichigoDmg;             // 'Ore ga mamoru...!'
                if (this.feralStacks) {                                           // Feral Instincts
                    dmg *= 1 + CLASH_VU.feralDmg * this.feralStacks;
                    rng *= 1 + CLASH_VU.feralRng * this.feralStacks;
                }
            } else if (this.clashCompany) {
                spa *= 1 - CLASH_VU.ulquiorraSpa;                                 // 'What Are You?'
            }
        }
        /* [END IT]: the Vastolorde that walked out of the clash keeps whichever of each number
           was better, held as a floor rather than a replacement so it still grows afterwards. */
        if (this.clashKeep) {
            dmg = Math.max(dmg, this.clashKeep.dmg);
            rng = Math.max(rng, this.clashKeep.rng);
            spa = Math.min(spa, this.clashKeep.spa);
        }

        // MAI. Every Maki she has had to watch go.
        if (this.makiStacks) dmg *= 1 + MAI.makiBonus * this.makiStacks;

        // KUROURUSHI. Everything he has swallowed, and every stack he has grown.
        if (this.eatenDmg) dmg += this.eatenDmg;
        if (this.passives.some(p => p.type === 'Heavy Handed')) {
            dmg *= 1 + KURO.heavyHandedPerStack * (this.growth || 0);
        }

        /* CHROLLO, Learn From The Best. His own AOE is a placeholder; the mark's is the real one.
           Damage, Range and SPA stay his, so he is not simply a copy of whoever he stands beside. */
        if (this.db.copiesNearest) {
            const _mark = this.chrolloMark();
            if (_mark) {
                const ms = _mark.getStats(true);
                aoeType = ms.aoeType;
                aoeVal = ms.aoeVal;
            }
        }

        /* CID. The climb he does instead of attacking, the crowd that slows him down, and the
           Eminence his neighbours pay for. */
        if (this.cidClimb && this.cidClimb > 1) dmg *= this.cidClimb;
        if (this.passives.some(p => /Almighty power/.test(p.type))) {
            spa *= 1 + CID.spaPerEnemy * (this.cidEnemiesNear || 0);
        }
        if (!ignoreExternal && gameEngine && gameEngine.units) {
            const _emin = gameEngine.units.some(c => c.active && c.id !== this.id &&
                c.passives.some(p => /The Eminence/.test(p.type)) &&
                Math.hypot(c.x - this.x, c.y - this.y) <= c.getStats(true).rng * CID.eminenceRange);
            if (_emin) spa *= 1 + CID.eminenceAllySpa;
        }
        // While he is charging, everything else on the field is simply stopped.
        if (this.cidPaused) spa *= 1000;

        /* ALUCARD. Vampiric Boons pays per body in Range once there is enough blood for it, and
           [Blood Frenzy] is what that blood buys. The ally half of the Frenzy is read from the
           ally's side, so neither has to know about the other. */
        if (this.passives.some(p => p.type === 'Vampiric Boons')) {
            if (this.bloodFrenzy) {
                spa *= 1 - ALUCARD.frenzySpa;
                dmg *= 1 + ALUCARD.frenzyPerEnemy * (this.alucardInRange || 0);
            }
        }
        if (!ignoreExternal && gameEngine && gameEngine.units) {
            const _frenzied = gameEngine.units.some(a => a.active && a.id !== this.id && a.bloodFrenzy &&
                Math.hypot(a.x - this.x, a.y - this.y) <= a.getStats(true).rng);
            if (_frenzied) spa *= 1 - ALUCARD.frenzyAllySpa;
        }

        /* JUNPEI, Could Be Friends. The more hits his own attack has grown to, the more every
           sorcerer and curse beside him gets out of standing there. */
        if (!ignoreExternal && gameEngine && gameEngine.units) {
            const _jTags = getUnitTags(this);
            if (_jTags.includes('Sorcerer') || _jTags.includes('Cursed Spirit')) {
                let hits = 0;
                gameEngine.units.forEach(j => {
                    if (!j.active || !j.passives.some(p => p.type === 'Could Be Friends')) return;
                    if (Math.hypot(j.x - this.x, j.y - this.y) > j.getStats(true).rng) return;
                    hits += 1 + (j.db.baseMultiHit || 0) + (j.bonusMultiHit || 0);
                });
                if (hits) dmg *= 1 + JUNPEI.allyPerHit * hits;
            }
        }

        // Sans, "Do you think even the worst person can change?": a Villain nearby and he tries.
        if (this.sansVillainNear && this.sansVillainNear()) spa *= 0.70;

        if (this.passives.some(p => p.type === "Will To Control")) critChance = Math.max(critChance, 0.35);
        /* Berdly, 99.99%: a fixed 99% that nothing can raise, and a Critical Damage that only
           goes up by failing. Set rather than added, which is what "cannot be raised" means. */
        if (this.passives.some(p => p.type === '99.99%')) {
            critChance = 0.99;
            critDamage = 1.10 + 0.10 * (this.unyieldingStacks || 0);
        }

        // Susie (Dragon), "Devilsknife": a flat 30% on top, only while the Dark Fountain is open.
        if (this.passives.some(p => p.type === '"Devilsknife"')) critChance += 0.30;
        // "Will To Rule", +5% Damage per bleeding enemy inside range.
        if (this.passives.some(p => p.type === "Will To Rule") && gameEngine && gameEngine.enemies) {
            let bleeding = 0;
            gameEngine.enemies.forEach(e => {
                if (e.active && e.statuses.some(s => s.type === 'bleed') && Math.hypot(e.x - this.x, e.y - this.y) <= rng) bleeding++;
            });
            dmg *= (1 + 0.05 * bleeding);
        }
        // "Left Eye", independent 10s stacks from bleeding enemies dying in range.
        if (this.leftEyeStacks && this.leftEyeStacks.length) {
            dmg *= 1; // (Left Eye only touches Horse Speed and SPA)
            horseSpeed *= (1 + 0.10 * this.leftEyeStacks.length);
            spa *= Math.pow(0.90, this.leftEyeStacks.length);
        }
        // "Scary Monsters!" transformation window.
        if (this.scaryFormTimer > 0) { dmg *= 1.5; spa *= 0.8; horseSpeed *= 1.2; }

        /* ---------- GYRO, the SPIN bar ---------- */
        if (this.db.spinBar && this.db.spinBar.gainPerHit) {
            const spin = this.spin || 0;
            // Rotational Force: -2.5% SPA per 100 SPIN, capped at -60%.
            spa *= Math.max(0.40, 1 - 0.025 * Math.floor(spin / 100));
            // Natural Golden Rectangle: +3% Horse Speed per 125 SPIN, uncapped.
            if (this.passives.some(p => p.type === "Natural Golden Rectangle")) horseSpeed *= (1 + 0.03 * Math.floor(spin / 125));
        }

        /* ---------- JOHNNY, stat side of his kit ---------- */
        if (this.passives.some(p => p.type === "Slow Dancer")) {
            // Any Horse Speed the world took off him is given half back.
            const base = (this.db.stats && this.db.stats.horseSpeed) || HORSE_BASE_SPEED;
            if (horseSpeed < base) horseSpeed = base - (base - horseSpeed) * 0.5;
        }
        if (this.passives.some(p => p.type === '"I will find out the Secret of those Steel Balls!"') && gameEngine && gameEngine.units) {
            if (gameEngine.units.some(u => u.active && /^Gyro/.test(u.db.name) && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) horseSpeed *= 1.45;
        }
        // The other half of that pact, read from Gyro's side.
        if (!ignoreExternal && /^Gyro/.test(this.db.name) && gameEngine && gameEngine.units) {
            if (gameEngine.units.some(u => u.active && u.passives.some(p => p.type === '"I will find out the Secret of those Steel Balls!"') && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng)) horseSpeed *= 1.20;
        }
        if (this.spinPactBonus) horseSpeed *= this.spinPactBonus;          // "What is... this Spin?!"
        if (this.doNotFireCharge) dmg *= (1 + this.doNotFireCharge);       // "Do Not Fire."
        if (this.wormholeTimer > 0) { horseSpeed *= 1.25; dmg *= 1.30; }   // "If You Are Unsure..."
        if (this.lapStacks && this.lapStacks.length) {                      // "Nante toori mawari michi.."
            const n = this.lapStacks.length;
            dmg *= (1 + 0.25 * n); rng *= (1 + 0.15 * n); horseSpeed *= (1 + 0.20 * n);
        }
        if (this.arigatoDmg) dmg *= this.arigatoDmg;                        // "Arigato, Gyro..."
        if (this.believeStacks) dmg *= (1 + this.believeStacks / 100);      // 101%
        // Tusk (Act 4) rides Johnny's numbers.
        if (this.passives.some(p => p.type === "A Natural Perfect Golden Rectangle") && gameEngine) {
            const j = gameEngine.units.find(u => u.active && u.id === this.summonerId);
            if (j) dmg *= (1 + 0.02 * Math.floor((j.getStats(true).horseSpeed || 0) / 10));
        }
        if (this.passives.some(p => p.type === "An Infinite Energy")) dmg *= (1 + 0.05 * (this.consecutiveHits || 0));

        /* ---------- POCOLOCO, crit engine ---------- */
        // "Words Of Affirmation": stacking crit chance until the offending target dies.
        if (this.passives.some(p => p.type === "Words Of Affirmation")) critChance += 0.10 * (this.affirmationStacks || 0);
        // "Unbeatable Luck" surge.
        critChance += (this.luckyCritBonus || 0);
        // "Saddle #777": +15% Crit Damage per OTHER Horse Rider placed.
        if (this.passives.some(p => p.type === "Saddle #777") && gameEngine && gameEngine.units) {
            const others = gameEngine.units.filter(u => u.active && u.id !== this.id && getUnitTags(u).includes('Horse Rider')).length;
            critDamage += 0.15 * others;
        }
        // "1 In 5 Billion Luck" from an ALLY Pocoloco, in range, or anywhere for a fellow Horse Rider.
        if (!ignoreExternal && gameEngine && gameEngine.units) {
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id) return;
                if (!u.passives.some(p => p.type === "1 In 5 Billion Luck")) return;
                const alwaysApplies = getUnitTags(this).includes('Horse Rider');
                if (alwaysApplies || Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng) {
                    critChance += 0.15; critDamage += 0.20;
                }
            });
        }
        // "Stand From Luck": crit chance beyond 100% converts into an equal amount of crit damage.
        if (this.passives.some(p => p.type === "Stand From Luck") && critChance > 1) critDamage += (critChance - 1);

        // --- NAOYA (Top Speed) ---
        if (this.db.name === "Naoya (Top Speed)") {
            const isMe = this.isMeStacks || 0;            // "IS ME!", +45% Dmg & -20% SPA per stack
            dmg *= (1 + 0.45 * isMe);
            spa *= Math.pow(0.80, isMe);
            spa *= Math.pow(0.80, this.humanHeartStacks || 0); // "Have You No Human Heart?", perm -20% SPA per ally shattered in range
        }

        // --- NAOYA (Vengeful) ---
        if (this.db.name === "Naoya (Vengeful)") {
            spa *= Math.pow(0.75, this.machStacks || 0);      // Supersonic Speeds: -25% SPA per Mach stack (0-3)
            spa *= Math.pow(0.70, this.iToldYouStacks || 0);  // "I TOLD YOU.": stacking -30% SPA
            if (gameEngine && gameEngine.enemies) {
                // A Body For Projection, +20% Dmg & -20% SPA per Framed enemy in range
                let framedCount = 0;
                gameEngine.enemies.forEach(e => { if (e.active && e.statuses.some(s => s.type === 'framed') && Math.hypot(e.x - this.x, e.y - this.y) <= rng) framedCount++; });
                dmg *= (1 + 0.20 * framedCount);
                spa *= Math.pow(0.80, framedCount);
                // "Is That You?", Maki (FRR) in range
                if (gameEngine.units.some(u => u.active && u.db.name === "Maki Zen'in (Fully Realized Restriction)" && Math.hypot(u.x - this.x, u.y - this.y) <= rng)) { dmg *= 1.40; spa *= 0.70; }
            }
            // Cursed Womb dual-state, slow by default, awakens to Special Grade (+30% Dmg) at max Mach
            if (this.cursedWombState === 'special') dmg *= 1.30;
            else spa *= 4.0;
        }

        // [Vampiric], from the Stone Mask: the more blood in the water, the stronger it gets.
        if (this.passives.some(p => p.type === "[Vampiric]") && gameEngine && gameEngine.enemies) {
            let bleeding = 0;
            gameEngine.enemies.forEach(e => {
                if (e.active && e.statuses.some(s => s.type === 'bleed' || s.type === 'hemorrhage') && Math.hypot(e.x - this.x, e.y - this.y) <= rng) bleeding++;
            });
            dmg *= (1 + 0.05 * bleeding);
        }

        /* ================= WILD WEST GEAR ================= */
        // Boot Spur, a recurring 5s burst of Horse Speed (the timer itself runs in update()).
        if ((this.bootSpurTimer || 0) > 0) horseSpeed *= 1.50;
        // Cowboy Hat, "I Tip My Hat To You": stacks bank while the toggle is on and are spent on
        // the next attack, so they are simply read live here.
        if (this.hatTipStacks > 0) {
            rng *= (1 + 0.025 * this.hatTipStacks);
            dmg *= (1 + 0.015 * this.hatTipStacks);
        }
        // Rango, "It Only Ever Takes...": one slow, enormous shot instead of many small ones.
        if (this.hasEquip(133)) {
            spa *= 3;
            dmg *= (1 + 0.15 * (spa / 0.5));
        }
        // The Peacemaker, "Honor System". Below zero buys Damage, above zero buys attack speed.
        if (this.hasEquip(134)) {
            const honor = Math.max(-100, Math.min(100, this.honor || 0));
            if (honor < 0) dmg *= Math.pow(1.01, Math.floor(-honor / 5));
            else if (honor > 0) spa *= Math.pow(0.99, Math.floor(honor / 5));
        }

        /* ================= THE PILLAR MEN ================= */
        // Boiling Blood, stacking Damage off Burn kills (each stack keeps its own 10s timer).
        if (this.boilingBloodStacks && this.boilingBloodStacks.length) dmg *= (1 + 0.15 * this.boilingBloodStacks.length);
        // Blades Upon Blades, stacking attack speed off hitting an already-Bleeding enemy.
        if (this.bladesStacks > 0) spa *= Math.max(0.5, Math.pow(0.95, this.bladesStacks));   // stops at -50% (Dec 10)
        // Wamuu's Final Mode / Esidisi's Detonation, both ramp then end the unit.
        if (this.finalModeDmg > 0) dmg *= (1 + this.finalModeDmg);
        if (this.detonationDmg > 0) { dmg *= (1 + this.detonationDmg); rng *= (1 + (this.detonationRng || 0)); }
        // Giant Cartwheel Prison, half the Damage in exchange for Grabbing everything it hits.
        if (this.cartwheelActive) dmg *= 0.50;
        // Kars (Perfect Lifeform) transformation modes.
        if (this.karsModes && this.karsModes.length) {
            if ((this.adaptableTimer || 0) > 0) { spa *= 0.50; dmg *= 1.20; }                 // [Adaptable]
            // [Consciousness]: +5% Range per 10 Damage. Capped at +200%, without a ceiling this
            // multiplies Range by his Damage, which runs away completely once he is upgraded.
            if (this.karsModes.includes('Mammalia')) rng *= Math.min(3.0, 1 + 0.05 * Math.floor(dmg / 10));
            if (this.karsModes.includes('Aves')) rng *= 1.25;                                  // [Flight]
            if (this.coldBloodStacks > 0) { dmg *= (1 + 0.08 * this.coldBloodStacks); spa *= 1.25; } // [Cold Blood]
            if ((this.metamorphosisTimer || 0) > 0) dmg *= 1.50;                               // [Metamorphosis]
            if (this.immediateSenseStacks > 0) spa *= Math.pow(0.98, this.immediateSenseStacks); // [Immediate Senses]
        }

        /* ================= HYPER TRAIT PASSIVES =================
           Rare tier: once a stat is already heavily buffed, everything past the threshold counts for
           25% more. Measured against this level's pre-buff baseline so it reads exactly as written.
           Epic tier: 10% of this unit's own buff is handed to every ally in range (applied on the
           RECEIVING unit, just below, so it can't recurse). */
        const hyperFx = getTraitNames(this.sourceUnit).map(t => TRAITS[t] && TRAITS[t].effect).filter(Boolean);
        const amplifyPast = (val, base, threshold, higherIsBuff) => {
            if (!base) return val;
            const ratio = val / base;
            if (higherIsBuff ? ratio <= threshold : ratio >= threshold) return val;
            return base * (threshold + (ratio - threshold) * 1.25);
        };
        if (hyperFx.includes('hyper_strength')) dmg = amplifyPast(dmg, statBase.dmg, 2.0, true);   // +100% Dmg
        if (hyperFx.includes('hyper_reach'))    rng = amplifyPast(rng, statBase.rng, 2.0, true);   // +100% Rng
        if (hyperFx.includes('hyper_speed'))    spa = amplifyPast(spa, statBase.spa, 0.5, false);  // -50% SPA

        // The "Un-" traits and Monarch, one stack per refused effect (10s each).
        const hs = this.hyperScale();   // "Unique" doubles its own numbers on a Fusion
        if (this.unstoppableStacks && this.unstoppableStacks.length) dmg *= (1 + 0.25 * hs * this.unstoppableStacks.length);
        if (this.unbeatableStacks && this.unbeatableStacks.length) spa *= Math.pow(0.75, this.unbeatableStacks.length);
        if (this.undeniableStacks && this.undeniableStacks.length) rng *= (1 + 0.25 * this.undeniableStacks.length);
        if (this.monarchStacks && this.monarchStacks.length) dmg *= (1 + 0.20 * this.monarchStacks.length);

        // RESTRAINED: weak for 25 waves, then far stronger for the rest of the run.
        if (hyperFx.includes('hyper_restrained')) {
            if (this.restrainedReleased()) { dmg *= 1.80; spa *= 0.40; }
            else { dmg *= 0.80; spa *= 1.15; }
        }
        /* ETHNARCH: -25% Damage per ally crowding its range. Farms, Support and anything that
           cannot currently attack are not counted as competition.

           The "can that ally attack" test deliberately uses the STATIC per-level stats rather than
           the ally's live getStats(). Calling another unit's getStats() from inside getStats() is
           how two Ethnarchs standing in range of each other used to bounce back and forth until the
           stack blew, and the static lookup answers the same question without touching the graph. */
        if (hyperFx.includes('hyper_ethnarch') && gameEngine && gameEngine.units) {
            let rivals = 0;
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id) return;
                if (Math.hypot(u.x - this.x, u.y - this.y) > rng) return;
                if (getFarmPassiveType(u.passives)) return;                       // farms don't count
                if (getUnitTags(u).includes('Support')) return;                    // nor supports
                if (u.db.noAttack || u.isStunned) return;                          // nor idle towers
                const uBase = Unit.getStatsForLevel(u.sourceUnit, u.level, u.pathLevels);
                if ((uBase.dmg || 0) <= 0) return;
                rivals++;
            });
            /* v1.3.1: was -25% per rival with no floor, which made a crowded Ethnarch WORSE than
               having no trait at all. Now -10% each, floored at half, and a real payoff for solitude. */
            if (rivals === 0) { dmg *= 1.50; spa *= 0.85; }
            else dmg *= Math.max(0.50, 1 - 0.10 * rivals);
        }
        // WARLORD: +15% Damage per $1,000 ever sunk into placing and upgrading this unit.
        if (hyperFx.includes('hyper_warlard')) {
            const spent = (this.db.cost || 0) * this.costMult() + getUpgradeCostSpent(this.db, this.level, this.pathLevels) * this.costMult();
            dmg *= (1 + 0.15 * Math.floor(spent / 1000));
        }
        // EMPEROR: a crit streak that compounds until an attack finally misses the crit.
        if (this.emperorStacks > 0) {
            critChance += 0.10 * this.emperorStacks;
            critDamage += 0.10 * this.emperorStacks;
        }
        // KHAN: +1% Damage per 1% filled on every special bar this unit owns.
        if (hyperFx.includes('hyper_khan') && gameEngine && typeof gameEngine.getUnitBars === 'function') {
            let pctTotal = 0;
            gameEngine.getUnitBars(this).forEach(b => { pctTotal += Math.max(0, Math.min(100, b.pct)); });
            dmg *= (1 + 0.01 * pctTotal);
        }
        // UNIQUE, on a Fusion, doubles its own stat swing on top of the flat trait numbers.
        if (hs > 1) { dmg *= 3.25; spa *= 0.80; rng *= 0.75; }
        // GLITCHED, while the fit is running every buff this unit is carrying is re-weighted.
        if (this.glitchTimer > 0 && this.glitchBuffMult != null) {
            const g = this.glitchBuffMult;
            if (statBase.dmg) dmg = statBase.dmg * (1 + (dmg / statBase.dmg - 1) * g);
            if (statBase.rng) rng = statBase.rng * (1 + (rng / statBase.rng - 1) * g);
            if (statBase.spa) spa = statBase.spa * (1 + (spa / statBase.spa - 1) * g);
        }
        /* ---------- ICHIGO (HERO) path passives ---------- */
        if (this.db.id === 163) {
            if (this.flashStacks) spa *= Math.pow(0.99, this.flashStacks);                 // Flashstep Mastery, the climb
            if (this.flashPermanent) spa *= 0.5;                                           // ...and the reward
            if (this.getsugaKills) spa = Math.max(0.1, spa - 0.1 * this.getsugaKills);     // Getsuga…Tensho! kills
            if (this.bladeStacks) spa *= (1 - 0.05 * this.bladeStacks);                    // The Blade is Me
            if (this.maskStacks) dmg *= (1 + 0.10 * this.maskStacks);                      // The Mask
            if (this.ceroCharge > 0) dmg *= (1 + 2.0 * this.ceroCharge);                   // Cero Beam, still held
            // The King and His Horse: every weaker unit in range is +50%, every overtaking so far is +300%.
            if (this.passives.some(p => p.type === "The King and His Horse") && gameEngine && gameEngine.units) {
                let lesser = 0;
                gameEngine.units.forEach(u => {
                    if (!u.active || u.id === this.id || u.db.noAttack) return;
                    if (Math.hypot(u.x - this.x, u.y - this.y) > rng) return;
                    if (u.getStats(true).dmg < dmg) lesser++;
                });
                dmg *= (1 + 0.50 * lesser) * (1 + 3.0 * (this.kingStacks || 0));
            }
        }
        // Shared buffs FROM allies carrying Power / Velocity / Scope.
        if (!ignoreExternal && gameEngine && gameEngine.units) {
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id) return;
                const fx = getTraitNames(u.sourceUnit).map(t => TRAITS[t] && TRAITS[t].effect).filter(Boolean);
                if (!fx.some(f => f === 'hyper_power' || f === 'hyper_velocity' || f === 'hyper_scope')) return;
                const us = u.getStats(true);
                const ub = Unit.getStatsForLevel(u.sourceUnit, u.level, u.pathLevels);
                if (Math.hypot(u.x - this.x, u.y - this.y) > us.rng) return;
                if (fx.includes('hyper_power') && ub.dmg)  dmg *= 1 + Math.max(0, (us.dmg / ub.dmg) - 1) * 0.10;
                if (fx.includes('hyper_scope') && ub.rng)  rng *= 1 + Math.max(0, (us.rng / ub.rng) - 1) * 0.10;
                if (fx.includes('hyper_velocity') && ub.spa) spa *= 1 - Math.max(0, 1 - (us.spa / ub.spa)) * 0.10;
            });
        }

        /* A selected spell reshapes the attack it is cast through. Applied BEFORE the penalty
           floor below, so a spell that cuts a stat still cannot drag it under the floor. */
        // In-match levels (Kris' [EXP] bar and anything it hands out).
        if (this.unitLevel || (this.expConfig().startLevel && this.db.expBar)) {
            const cfg = this.expConfig();
            if (cfg.mode === 'multiply') {
                // Frisk: "your base DMG stats are multiplied by your level". LV 20 is 20x.
                dmg *= Math.max(1, this.displayLevel());
            } else if (this.unitLevel) {
                dmg *= 1 + cfg.perLevel * this.unitLevel;
                rng *= 1 + cfg.perLevel * this.unitLevel;
                spa *= Math.max(0.05, 1 - cfg.perLevel * this.unitLevel);
            }
        }
        /* Sans asleep in the middle of the team is worth more than Sans awake at the edge of it:
           every ally in his range attacks 20% faster while he is out. */
        if (!ignoreExternal && gameEngine && gameEngine.units) {
            const napping = gameEngine.units.some(u => u.active && u.id !== this.id && u.isResting &&
                u.passives.some(p => p.type === '[Resting...]') &&
                Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng);
            if (napping) spa *= 0.80;
        }

        /* SUPPORT SPELLS ([HEALPRAYER], [BETTERHEAL], [DUALHEAL]). The caster stops attacking and
           points everything it has at one ally. Guarded by a field-wide flag so that on a field
           with no support spell running, nothing pays for the lookup. */
        if (gameEngine && gameEngine.supportActive && !ignoreExternal) {
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id || !u.supportTargets) return;
                if (u.isStunned) return;                       // a stunned caster's support pauses
                if (!u.supportTargets.includes(this.id)) return;
                const sp = u.currentSpell && u.currentSpell();
                if (!sp) return;
                if (sp.supportDmg) dmg *= 1 + sp.supportDmg;
                if (sp.supportRng) rng *= 1 + sp.supportRng;
            });
        }

        // Timed self-buffs ([ACT], and anything else that hands out a stat for a few seconds).
        if (this.timedBuffs && this.timedBuffs.length) {
            dmg *= this.timedBuffMult('dmg');
            rng *= this.timedBuffMult('rng');
            spa *= this.timedBuffMult('spa');
        }

        /* AINZ (MOMON), Transmutation Spell: Perfect Warrior. Range past DOUBLE his own stops
           being Range and becomes Damage, and Adamantite enlarges what crosses over like any
           other Damage boost. It sits here rather than with his other passives because it has to
           read Range AFTER every boost to it has landed, or there is never anything to move. */
        if (this.passives.some(p => p.type === 'Transmutation Spell: Perfect Warrior')) {
            const over = (rng / Math.max(1, statBase.rng)) - 2;
            if (over > 0) {
                rng = statBase.rng * 2;
                let moved = over;
                if (this.passives.some(p => p.type === 'Adamantite Rank Warrior')) moved *= AINZ.adamantite;
                dmg *= 1 + moved;
            }
        }
        /* WAIT YOUR TURN: every unit in the turn order makes every OTHER unit in it hit harder,
           the party's compensation for only being able to swing one at a time. */
        if (gameEngine && gameEngine.isTurnBased && gameEngine.isTurnBased(this)) {
            dmg *= 1 + TURN_ORDER_DMG_PER_MEMBER * gameEngine.turnOrder().length;
        }

        this.attackMods().forEach(m => {
            if (m.dmgMult) dmg *= m.dmgMult;
            if (m.rngMult) rng *= m.rngMult;
            if (m.spaMult) spa *= m.spaMult;
            if (m.aoe) aoeType = m.aoe;
            if (m.aoeVal != null) aoeVal = m.aoeVal;
        });

        /* PENALTY FLOOR. However many debuffs stack up, a unit keeps at least STAT_PENALTY_FLOOR of
           its own Damage and Range and never attacks slower than 1/STAT_PENALTY_FLOOR of its own
           speed. Buffs are never touched, only the penalty direction. Without this, enough stacked
           reductions could take Damage through zero and go NEGATIVE, and a negative hit runs
           `hp -= amount` on the enemy, healing it. */
        dmg = Math.max(dmg, floorBase.dmg * STAT_PENALTY_FLOOR);
        rng = Math.max(rng, floorBase.rng * STAT_PENALTY_FLOOR);
        spa = Math.min(spa, floorBase.spa * STAT_SPA_PENALTY_CAP);
        /* BUFF FLOOR. The mirror of the cap above: however many SPA buffs stack, a unit never
           attacks faster than 1/STAT_SPA_BUFF_FLOOR of its own speed (5x). Before this, a stacking
           buff like Naoya (Vengeful)'s "I TOLD YOU." could take SPA all the way to 0.01. */
        spa = Math.max(spa, floorBase.spa * STAT_SPA_BUFF_FLOOR);

        /* A [PARTHENOGENISIS] copy is a share of whatever made it, read live and applied LAST.
           Taken any earlier it would be multiplied again by the copy's own [GROWTH], which it
           inherits, and a copy would end up stronger than the thing it came off. */
        if (this.kuroParentId != null && gameEngine) {
            const parent = gameEngine.units.find(u => u.active && u.id === this.kuroParentId);
            if (parent) dmg = parent.getStats(true).dmg * (this.kuroShare || KURO.partheno.share);
        }

        return { dmg, rng, spa, aoeVal, aoeType, critChance, critDamage, horseSpeed };
    }

    /* ================= WILD WEST GEAR (per-tick) ================= */
    updateWildWest(dt) {
        // Boot Spur, "Hiyah!": a 5s Horse Speed burst on a 10s cycle, Horse Riders only.
        if (this.hasEquip(130) && getUnitTags(this).includes('Horse Rider')) {
            this.bootSpurCycle = (this.bootSpurCycle || 0) - dt;
            if (this.bootSpurTimer > 0) this.bootSpurTimer -= dt;
            if (this.bootSpurCycle <= 0) {
                this.bootSpurCycle = 10;
                this.bootSpurTimer = 5;
                if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "HIYAH!", "#d68910"));
            }
        }
        // Cowboy Hat, "I Tip My Hat To You": while the toggle is on he holds fire and banks stacks.
        if (this.hasEquip(132)) {
            if (this.hatTipActive) {
                this.hatTipTick = (this.hatTipTick || 0) + dt;
                while (this.hatTipTick >= 0.5) { this.hatTipTick -= 0.5; this.hatTipStacks = (this.hatTipStacks || 0) + 1; }
            } else {
                this.hatTipTick = 0;
            }
        }

        /* THE PEACEMAKER, "Let's settle this like men." Enemies are marked the moment they enter
           range. Quickdraw's timer erodes with each consecutive Deadeye kill and snaps back to the
           full 5s after 3 quiet seconds. */
        if (this.hasEquip(134) && gameEngine && gameEngine.enemies) {
            if (this.quickdrawTimer == null) this.quickdrawTimer = 5;
            this.quickdrawIdle = (this.quickdrawIdle || 0) + dt;
            if (this.quickdrawIdle >= 3 && this.quickdrawTimer < 5) {
                this.quickdrawTimer = 5;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 52, "RELOAD", "#95a5a6"));
            }
            const rng = this.getStats().rng;
            gameEngine.enemies.forEach(e => {
                if (!e.active) return;
                if (Math.hypot(e.x - this.x, e.y - this.y) > rng) return;
                if (e.statuses.some(s => s.type === 'deadeye')) return;
                e.applyStatus({ type: 'deadeye', graceTimer: this.quickdrawTimer }, this);
            });
        }
    }

    /* ================= THE PILLAR MEN (per-tick) ================= */
    updatePillarmen(dt, enemies) {
        const has = (t) => this.passives.some(p => p.type === t);

        // Boiling Blood, each stack keeps its own 10s clock and stacking never refreshes the others.
        if (this.boilingBloodStacks && this.boilingBloodStacks.length) {
            this.boilingBloodStacks = this.boilingBloodStacks.map(t => t - dt).filter(t => t > 0);
        }

        // Wamuu (Wind Pillar), Final Mode: +1% Damage a second until +200%, then he is gone.
        if (this.finalModeActive) {
            this.finalModeDmg = (this.finalModeDmg || 0) + dt * 0.01;
            if (this.finalModeDmg >= 2.0 && this.active) {
                if (gameEngine) {
                    gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 120, color: 'rgba(214,137,16,0.6)', duration: 0.8 }));
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "FINAL MODE", "#d68910"));
                }
                this.finalModeActive = false;
                this.sell(true);   // shatter, no payout
            }
        }

        // Esidisi (Blaze Pillar), Boiling Blood Detonation: 10s of charging, one Full AOE, then out.
        if (this.detonationActive) {
            this.detonationDmg = (this.detonationDmg || 0) + dt * 0.05;
            this.detonationRng = (this.detonationRng || 0) + dt * 0.025;
            this.detonationTimer = (this.detonationTimer || 10) - dt;
            if (this.detonationTimer <= 0 && this.active) {
                const st = this.getStats();
                (gameEngine ? gameEngine.enemies : []).forEach(e => {
                    if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= st.rng) {
                        e.takeDamage(st.dmg, this, { color: '#e67e22' });
                        e.applyStatus({ type: 'burn' }, this);
                    }
                });
                if (gameEngine) {
                    gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: st.rng, color: 'rgba(230,126,34,0.55)', duration: 0.9 }));
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "DETONATION!", "#e67e22"));
                }
                this.detonationActive = false;
                this.sell(true);   // shatter, no payout
            }
        }

        /* Kars (Light Pillar), Light Mode → [Shining]. It watches this unit's live SPA against its
           own baseline, so ANY source of attack speed can switch it on, not just his own stacks. */
        if (has("Light Mode")) {
            const base = Unit.getStatsForLevel(this.sourceUnit, this.level, this.pathLevels);
            const ratio = base.spa ? this.getStats().spa / base.spa : 1;
            const shining = ratio <= 0.75;
            if (shining !== !!this.shiningActive) {
                this.shiningActive = shining;
                if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, shining ? "SHINING!" : "dimmed", shining ? "#f9e79f" : "#7f8c8d"));
            }
            if (shining && gameEngine && gameEngine.enemies) {
                const rng = this.getStats().rng;
                gameEngine.enemies.forEach(e => {
                    if (!e.active || Math.hypot(e.x - this.x, e.y - this.y) > rng) return;
                    const slow = e.statuses.find(s => s.type === 'slow' && s.sourceId === this.id);
                    if (slow) { slow.duration = 0.5; slow.value = 0.30; }
                    else e.statuses.push({ type: 'slow', value: 0.30, duration: 0.5, originalDuration: 0.5, sourceId: this.id, appliedBy: this });
                });
            }
        }

        // Kars (Perfect Lifeform) mode timers.
        if (this.adaptableTimer > 0) this.adaptableTimer -= dt;
        if (this.metamorphosisTimer > 0) {
            this.metamorphosisTimer -= dt;
            if (this.metamorphosisTimer <= 0) this.sizeMult = this.db.size || 1;   // shrink back down
        }
        // [Immediate Senses], anything loitering in range costs him SPA the longer it stays.
        if (has("[Immediate Senses]") && gameEngine && gameEngine.enemies) {
            const rng = this.getStats().rng;
            if (!this._senseTimers) this._senseTimers = new Map();
            let longest = 0;
            gameEngine.enemies.forEach(e => {
                if (!e.active || Math.hypot(e.x - this.x, e.y - this.y) > rng) { this._senseTimers.delete(e); return; }
                const t = (this._senseTimers.get(e) || 0) + dt;
                this._senseTimers.set(e, t);
                if (t > longest) longest = t;
            });
            for (const k of this._senseTimers.keys()) if (!gameEngine.enemies.includes(k)) this._senseTimers.delete(k);
            this.immediateSenseStacks = longest > 3 ? Math.floor(longest - 3) : 0;
        }
    }

    /* ================= KARS (PERFECT LIFEFORM) =================
       [Transformation] walks the modes in order and never gives one back: every mode's passives stay
       once earned. [Perfect] is only reachable after the other four, and once he is Perfect he stays
       Perfect, so the list simply stops growing. */
    nextKarsTransformation() {
        const order = KARS_MODE_ORDER;
        if (!this.karsModes) this.karsModes = ['Mammalia'];
        if (this.karsModes.includes('Perfect')) return;   // there is nothing after Perfect
        const next = order.find(m => !this.karsModes.includes(m));
        if (!next) return;
        this.karsModes.push(next);

        // Each mode switches on its own passives. They're read straight off the unit's DB entry via
        // `requiresMode`, so the Index and the live unit can never describe different things.
        (this.db.passives || [])
            .filter(p => p.requiresMode === next)
            .forEach(def => this.grantPassive(def, { from: `[${next}]`, notify: false, color: '#a29bfe' }));

        if (gameEngine) {
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 80, color: 'rgba(162,155,254,0.6)', duration: 0.7 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 54, `[${next.toUpperCase()}]`, "#a29bfe"));
        }
        showNotification(`${sName(this.db)} transformed into ${sText(this.db, next)}!`, 'success');
        if (next === 'Perfect') playAbilityCutscene("Perfect Lifeform", "Celestial", this);
        if (gameEngine && gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
    }

    /* ================= ICHIGO (HERO) path passives (per-tick) ================= */
    updateIchigoHero(dt, enemies) {
        if (this.db.id !== 163 || !gameEngine) return;
        const has = t => this.passives.some(p => p.type === t);
        const stats = this.getStats();
        const rng = stats.rng;
        enemies = enemies || gameEngine.enemies || [];

        // Bankai and The Will to Protect: nothing sticks to him. Bankai also answers every attempt.
        if (has("Bankai: Tensa Zangetsu") || has("The Will to Protect")) {
            let resisted = 0;
            if (this.isStunned && !this.selfStun) { this.isStunned = false; this.stunTimer = 0; resisted++; }
            if (this.statuses && this.statuses.length) { resisted += this.statuses.length; this.statuses = []; }
            if (this.bankaiResistCd > 0) this.bankaiResistCd -= dt;
            if (resisted > 0 && has("Bankai: Tensa Zangetsu") && !(this.bankaiResistCd > 0)) {
                /* A domain that re-stuns every tick would otherwise set this off every frame, so
                   one retaliation per second is the ceiling. */
                this.bankaiResistCd = 1;
                enemies.forEach(e => { if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng) e.takeDamage(stats.dmg * 0.75, this, { color: '#3498db' }); });
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: rng, color: 'rgba(52,152,219,0.35)', duration: 0.4 }));
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 52, "RESISTED!", "#3498db"));
            }
        }
        // The Will to Protect covers everyone standing with him too.
        if (has("The Will to Protect")) {
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id || Math.hypot(u.x - this.x, u.y - this.y) > rng) return;
                if (u.isStunned && !u.selfStun) { u.isStunned = false; u.stunTimer = 0; }
                if (u.statuses && u.statuses.length) u.statuses = [];
            });
        }
        // Bankai's steady pressure: a slice of his Damage to everything in range, once every SPA.
        if (has("Bankai: Tensa Zangetsu")) {
            this.bankaiTick = (this.bankaiTick || 0) + dt;
            if (this.bankaiTick >= stats.spa) {
                this.bankaiTick = 0;
                const pct = 0.10 + 0.005 * (this.flashCycles || 0);
                enemies.forEach(e => { if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng) e.takeDamage(stats.dmg * pct, this, { isDot: true, color: '#3498db' }); });
            }
        }
        // The King and His Horse: the big stack is earned the moment a unit in range overtakes him.
        if (has("The King and His Horse")) {
            if (!this.kingAbove) this.kingAbove = new Map();
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id || u.db.noAttack || Math.hypot(u.x - this.x, u.y - this.y) > rng) return;
                const above = u.getStats(true).dmg > stats.dmg;
                if (above && this.kingAbove.get(u.id) === false) {
                    this.kingStacks = (this.kingStacks || 0) + 1;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 52, "THE KING AND HIS HORSE! +300%", "#e74c3c"));
                }
                this.kingAbove.set(u.id, above);
            });
        }
        // Cero Beam: the clock only runs while he is holding the charge.
        if (this.ceroBeamCharging) this.ceroCharge = (this.ceroCharge || 0) + dt;

        // The crown: a stock slipping away is the one trigger with no other hook to sit in.
        if (!this.vastolorde && has(VASTOLORDE_PASSIVE)) {
            if (this._lastLives != null && gameEngine.lives < this._lastLives) this.becomeVastolorde("a stock was lost");
            this._lastLives = gameEngine.lives;
        }

        // Range watch: the Horn greets whatever walks in, Cero Oscuras punishes whatever walks out.
        const hornIn = has("The Horn of Salvation"), ceroOut = has("Cero Oscuras");
        if (hornIn || ceroOut) {
            if (!this.heroInRange) this.heroInRange = new Set();
            const now = new Set();
            enemies.forEach(e => { if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng) now.add(e); });
            if (hornIn) now.forEach(e => {
                if (this.heroInRange.has(e)) return;
                enemies.forEach(o => { if (o.active && Math.hypot(o.x - this.x, o.y - this.y) <= rng) o.takeDamage(stats.dmg * 0.5, this, { color: '#f1c40f' }); });
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: rng, color: 'rgba(241,196,15,0.3)', duration: 0.3 }));
            });
            if (ceroOut) this.heroInRange.forEach(e => {
                if (now.has(e) || !e.active || this.isStunned || this.ceroBeamCharging) return;
                this._ceroOscuras = true;
                this.attack(e, enemies, stats);
            });
            this.heroInRange = now;
        }
    }

    // Ichigo (Hero), the Hollow capstone's transformation. One way, and it brings the mode passives.
    /* ================= TRANSFORM =================
       The unit stays exactly where it is and becomes a different one. Everything it has EARNED
       comes with it (level and paths, equipment, pets, traits, timed and permanent boosts, and
       every obtained passive); everything that belonged to the old sheet is left behind, because
       the new sheet brings its own. Returns false if there is nothing to become. */
    transformInto(nameOrId, opts = {}) {
        if (!this.active) return false;
        const target = typeof nameOrId === 'number'
            ? UNITS_DB.find(u => u.id === nameOrId)
            : UNITS_DB.find(u => u.name === nameOrId);
        if (!target || target.id === this.db.id) return false;

        // What it was given rather than born with is the only part of the passive list that keeps.
        const kept = (this.passives || []).filter(p => p.obtained);

        this.sourceUnit.dbId = target.id;
        this.db = target;
        this.passives = (target.passives || [])
            ? JSON.parse(JSON.stringify(target.passives || []))
                .filter(p => isPassiveUnlocked(target, this.pathLevels, p))
                .filter(p => !p.requiresMode)
                .filter(p => !p.requiresFountain)
            : [];
        kept.forEach(p => { if (!this.passives.some(x => x.type === p.type)) this.passives.push(p); });

        /* The new sheet may not have the same number of upgrade paths, so the per-path tiers are
           resized rather than carried over wholesale; the total spent (this.level) is untouched. */
        if (Array.isArray(target.upgradePaths)) {
            const old = this.pathLevels || [];
            this.pathLevels = target.upgradePaths.map((_, i) => old[i] || 0);
        } else {
            this.pathLevels = null;
        }

        this.sizeMult = target.size || 1;
        this._statsCache = null;
        this.cooldown = 0;
        this.timeSinceLastAttack = 0;

        if (gameEngine) {
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 95, color: opts.color || 'rgba(241,196,15,0.6)', duration: 0.9 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 62, (opts.label || sName(target).toUpperCase()), opts.color2 || "#f1c40f"));
            gameEngine.renderSlots();
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
        }
        if (opts.notify !== false) showNotification(`${sName(target)} takes the field.`, 'success');
        if (typeof playAbilityCutscene === 'function' && opts.cutscene) playAbilityCutscene(opts.cutscene, target.rarity, this);
        return true;
    }

    becomeVastolorde(reason) {
        if (this.vastolorde || !this.active) return;
        this.vastolorde = true;
        (this.db.passives || [])
            .filter(p => p.requiresMode === 'Vastolorde' && isPassiveUnlocked(this.db, this.pathLevels, p))
            .forEach(def => this.grantPassive(def, { from: 'Vastolorde', notify: false, color: '#e74c3c' }));
        if (gameEngine) {
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 90, color: 'rgba(231,76,60,0.6)', duration: 0.8 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 58, "VASTOLORDE", "#e74c3c"));
        }
        showNotification(`${sName(this.db)} transforms into Vastolorde, ${reason}.`, 'error');
        playAbilityCutscene("Vastolorde", "Ascender", this);
        if (gameEngine && gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
    }

    /* ================= HYPER TRAITS (per-tick) ================= */
    updateHyperTraits(dt) {
        // The three "Un-" traits and Monarch each bank independent 10s stacks. Timers run here;
        // the payoff is read in getStats(). Monarch alone refreshes its whole stack on a new one.
        const tick = (arr) => (arr && arr.length) ? arr.map(t => t - dt).filter(t => t > 0) : arr;
        this.unstoppableStacks = tick(this.unstoppableStacks);
        this.unbeatableStacks  = tick(this.unbeatableStacks);
        this.undeniableStacks  = tick(this.undeniableStacks);
        this.monarchStacks     = tick(this.monarchStacks);
        this.blazingStacks     = tick(this.blazingStacks);

        /* GLITCHED: a 10s fit on a 30s cooldown. While it runs, the unit's SIZE flickers between
           half and double four times a second, and every buff it receives is worth a random
           25-125% of normal. Both settle back the moment the fit ends. */
        if (this.hasHyperEffect('hyper_glitched')) {
            if (this.glitchTimer > 0) {
                this.glitchTimer -= dt;
                this.glitchFlicker = (this.glitchFlicker || 0) - dt;
                if (this.glitchFlicker <= 0) {
                    this.glitchFlicker = 0.25;
                    this.sizeMult = 0.5 + Math.random() * 1.5;       // half size … double size
                    this.glitchBuffMult = 0.25 + Math.random();      // 25% … 125% buff strength
                }
                if (this.glitchTimer <= 0) {
                    this.sizeMult = this.db.size || 1;
                    this.glitchBuffMult = 1;
                    this.glitchCooldown = 30;
                    if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "…stable.", "#7f8c8d"));
                }
            } else {
                this.glitchCooldown = (this.glitchCooldown || 0) - dt;
                if (this.glitchCooldown <= 0) {
                    this.glitchTimer = 10; this.glitchFlicker = 0;
                    if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "[GLITCH]", "#ff00ff"));
                }
            }
        }
    }

    /* RESTRAINED: a bet on the long game. The first 25 waves after placement are spent weakened;
       from the 25th onward the restriction inverts into a much bigger reward, at the permanent
       cost of any multi-hit the unit had. Returns true once the vow has come due. */
    restrainedReleased() {
        if (!this.hasHyperEffect('hyper_restrained')) return false;
        const wave = (gameEngine && gameEngine.wave) || 0;
        return (wave - (this.placedOnWave || 0)) >= 25;
    }

    /* ================= HYPER TRAIT PLUMBING =================
       A Hyper Trait can touch systems that live nowhere near getStats(): money per wave, how long a
       damage-over-time lasts, how many times an attack lands. Rather than sprinkling trait checks
       through all of those, each system asks one of the small accessors below. */

    // Every Hyper Trait definition currently on this unit.
    hyperTraits() {
        return getTraitNames(this.sourceUnit).map(t => TRAITS[t]).filter(t => t && t.hyper);
    }
    // True if this unit's traits include the given Hyper Trait effect id.
    hasHyperEffect(effect) {
        return getTraitNames(this.sourceUnit).some(t => TRAITS[t] && TRAITS[t].effect === effect);
    }
    // "Unique" doubles every one of its own numbers once the unit has been fed into a Fusion.
    hyperScale() {
        return (this.hasHyperEffect('hyper_unique') && this.db.tags && this.db.tags.includes('Fusion')) ? 2 : 1;
    }

    // Multiplier on everything this unit earns per wave.
    moneyGainMult() {
        let mult = 1;
        const wave = (gameEngine && gameEngine.wave) || 0;
        const placedWave = this.placedOnWave || 0;
        this.hyperTraits().forEach(t => { if (t.money) mult *= t.money; });
        // Unfathomable climbs forever, Unretractable decays; both measured from when it was placed.
        const elapsed = Math.max(0, wave - placedWave);
        if (this.hasHyperEffect('hyper_unfathomable')) mult *= (1 + Math.min(UNFATHOMABLE_MAX_BONUS, 0.025 * elapsed));
        if (this.hasHyperEffect('hyper_unretractable')) mult *= Math.max(0.05, 1 - 0.04 * elapsed);
        // Joestar: +25% per ally in range sharing at least one tag.
        if (this.hasHyperEffect('hyper_joestar') && gameEngine) {
            const myTags = new Set(getUnitTags(this));
            const rng = this.getStats().rng;
            let kin = 0;
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id) return;
                if (Math.hypot(u.x - this.x, u.y - this.y) > rng) return;
                if (getUnitTags(u).some(tg => myTags.has(tg))) kin++;
            });
            mult *= (1 + 0.25 * kin);
        }
        return mult;
    }

    // Multiplier on the damage of every DOT this unit inflicts.
    dotDamageMult() {
        let mult = 1;
        this.hyperTraits().forEach(t => { if (t.dot && t.dot.dmg) mult *= t.dot.dmg; });
        // Imbued: +2.5% per enemy in range already burning under one of this unit's DOTs.
        if (this.hasHyperEffect('hyper_imbued') && gameEngine) {
            const rng = this.getStats().rng;
            let afflicted = 0;
            gameEngine.enemies.forEach(e => {
                if (!e.active || Math.hypot(e.x - this.x, e.y - this.y) > rng) return;
                if (e.statuses.some(s => s.dps != null && s.appliedBy === this)) afflicted++;
            });
            mult *= (1 + 0.025 * afflicted);
        }
        // Sovereign: +10% per ally standing in range.
        if (this.hasHyperEffect('hyper_sovereign') && gameEngine) {
            const rng = this.getStats().rng;
            const allies = gameEngine.units.filter(u => u.active && u.id !== this.id && Math.hypot(u.x - this.x, u.y - this.y) <= rng).length;
            mult *= (1 + 0.10 * allies);
        }
        // Blazing's stoked stacks, each on its own 10s timer.
        if (this.blazingStacks && this.blazingStacks.length) mult *= (1 + 0.20 * this.blazingStacks.length);
        return mult;
    }

    // Multiplier on how long every DOT this unit inflicts lasts.
    dotDurationMult() {
        let mult = 1;
        this.hyperTraits().forEach(t => { if (t.dot && t.dot.dur) mult *= t.dot.dur; });
        return mult;
    }

    // How many passes one attack lands in, on top of whatever the unit already did.
    multiHitBonus() {
        let bonus = 0;
        this.hyperTraits().forEach(t => { if (t.multiHit) bonus += t.multiHit; });
        this.attackMods().forEach(m => { if (m.multiHit) bonus += m.multiHit; });
        // A unit's own sheet (Junpei's Jellyfish Tendrils, Ainz's Dual Greatswords) and anything
        // it has earned since (Junpei grows a hit per poisoned kill in Range).
        bonus += (this.db.baseMultiHit || 0) + (this.bonusMultiHit || 0);
        return bonus;
    }

    /* How much of the unit's Damage ONE pass of a multi-hit attack lands for. Normally the attack
       is divided between its passes, so more hits means more status applications rather than more
       damage. A unit with hitShare pays a fixed share instead, which is what makes Junpei's extra
       hits worth having rather than merely worth watching. */
    multiHitShare() {
        return this.db.hitShare || null;
    }
    // Ruler makes [On-Hit] passives fire on every pass instead of only the final one.
    onHitEveryPass() { return this.hasHyperEffect('hyper_ruler'); }

    // Multiplier on how fast this unit's special bars fill.
    barGainMult() {
        let mult = 1;
        this.hyperTraits().forEach(t => { if (t.barGain) mult *= t.barGain; });
        return mult;
    }

    // Multiplier on placement and upgrade costs (Warlord pays double for its damage).
    costMult() {
        let mult = 1;
        this.hyperTraits().forEach(t => { if (t.costMult) mult *= t.costMult; });
        return mult;
    }

    /* Monarch refuses everything: stuns, debuffs AND buffs. Every attempt is converted into a
       stacking Damage buff instead. Returns true when the incoming effect should be discarded. */
    monarchRefuses(kind) {
        if (!this.hasHyperEffect('hyper_monarch')) return false;
        if (!this.monarchStacks) this.monarchStacks = [];
        this.monarchStacks = this.monarchStacks.map(() => 10);   // a new stack refreshes them all
        this.monarchStacks.push(10);
        if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, `ABOVE IT ALL x${this.monarchStacks.length}`, "#f1c40f"));
        return true;
    }

    /* GYRO, "What is... this Spin?!": a full SPIN bar next to a Johnny locks in +30% Horse Speed
       for both of them, once and forever. Also the hook for Act 2 of Johnny's Ascender chain. */
    trySpinPact() {
        if (this.spinPactDone || !gameEngine) return;
        if ((this.spin || 0) < this.spinMax) return;
        gameEngine.units.forEach(j => {
            if (!j.active || !j.passives.some(p => p.type === '"What is... this Spin?!"')) return;
            if (Math.hypot(j.x - this.x, j.y - this.y) > j.getStats(true).rng) return;
            if (j.spinPactBonus) return;                 // does not stack
            j.spinPactBonus = 1.30;
            this.spinPactBonus = 1.30;
            this.spinPactDone = true;
            gameEngine.visualEffects.push(new DamageNumber(j.x, j.y - 58, "What is... this Spin?!", "#d4af37"));
            if (typeof trackQuestProgress === 'function') trackQuestProgress('JOHNNY_SPIN_PACT', {});
        });
    }

    update(dt, enemies) {
        if (!this.db) {
            this.active = false;
            return;
        }
        
        // Control: a summon flagged syncsToSummoner is upgraded exactly as its summoner is.
        if (this.db.syncsToSummoner && gameEngine) {
            const boss = gameEngine.units.find(u => u.active && u.id === this.summonerId);
            if (boss && (this.level !== boss.level || this.pathLevels !== boss.pathLevels)) {
                this.level = boss.level;
                this.pathLevels = boss.pathLevels;
                this._statsCache = null;
            }
        }

        if (this.isClone || this.db.isSummonOnly) {
            const creatorExists = gameEngine.units.some(u => u.id === this.summonerId);
            const isOriginShattered = gameEngine.bannedUnits.includes(this.sourceUnit.uid);

            if (!creatorExists || isOriginShattered) {
                this.active = false;
                gameEngine.visualEffects.push(new VisualEffect('circle', {x:this.x, y:this.y, size:15, color:'rgba(0,0,0,0.5)', duration:0.2}));
                return;
            }
        }

        // --- RYU Dessert state management ---
        if (this.passives.some(p => p.type === "Can you fill my Appetite?!")) {
            if (this.dessertPermanent) { this.hunger = 100; this.dessertActive = true; }
            if (!this.dessertActive && this.hunger >= 100) {
                this.dessertActive = true;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "DESSERT!", "#e91e63"));
            }
            if (this.dessertActive && !this.dessertPermanent) {
                this.hunger -= 12 * dt; // drains over ~8s
                if (this.hunger <= 0) { this.hunger = 0; this.dessertActive = false; }
            }
        }

        // Lofi Boy's Dog, Building Tempo: lose the SPA ramp after 1s without attacking
        if (this.hasPetPassive('building_tempo') && this.timeSinceLastAttack > 1 && this.petSpaStacks > 0) this.petSpaStacks = 0;

        /* The Pile of Fluff is swept up the moment the Ralsei it came from is on the field again,
           whether that was a fresh placement or a revival. */
        if ((this.fluffOwnerUid || this.remnantOwnerUid) && gameEngine) {
            const uid = this.fluffOwnerUid || this.remnantOwnerUid;
            const ownerBack = gameEngine.units.some(u => u.active && u !== this && u.sourceUnit && u.sourceUnit.uid === uid);
            if (ownerBack) {
                this.active = false;
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 24, color: 'rgba(46,204,113,0.5)', duration: 0.3 }));
                return;
            }
        }

        this.syncFountainPassives();
        this.tickStamina(dt);
        this.tickTimedBuffs(dt);
        this.tickTimedAttackMods(dt);
        if (this.db.spells) this.tickTensionDrain(dt);   // held spells bill by the second
        this.tickFreezingZone(dt);
        this.tickWander(dt);
        if (this.sonidoCD > 0) this.sonidoCD -= dt;
        if (this.nullifyCd > 0) this.nullifyCd -= dt;
        if (this.bagTrickCd > 0) this.bagTrickCd -= dt;
        if (this.revengeTimer > 0) {
            this.revengeTimer -= dt;
            if (this.revengeTimer <= 0) this.revengeStacks = 0;
        }
        this.updateUlquiorra(dt, enemies);
        this.updateUltron();
        this.updateAlucard(dt, enemies);
        this.updateCid(dt, enemies);
        this.updateTooru(dt);
        this.updateChrollo(dt);
        this.updateKuro(dt);
        this.updateAinz(dt, enemies);
        this.updateTrickOrTreat(dt);
        this.updateMai(dt, enemies);
        this.updateClash(dt, enemies);
        this.updateWonderOfU(dt);
        if (this.ninjaRallyTimer > 0) this.ninjaRallyTimer -= dt;
        this.updateWildWest(dt);
        this.updateNinja(dt, enemies);
        this.updatePillarmen(dt, enemies);
        this.updateHyperTraits(dt);
        this.updateIchigoHero(dt, enemies);
        // Golden Ratio's camo-sight window.
        if (this.camoSightTimer > 0) this.camoSightTimer -= dt;

        /* Ulquiorra, Arrancar Abilities: every Arrancar and Hollow standing with him, himself
           included, is handed a thicker skin. */
        if (this.passives.some(p => p.type === 'Arrancar Abilities') && gameEngine) {
            const rng = this.getStats().rng;
            gameEngine.units.forEach(u => {
                if (!u.active) return;
                if (Math.hypot(u.x - this.x, u.y - this.y) > rng) return;
                const tags = getUnitTags(u);
                if (!tags.includes('Arrancar') && !tags.includes('Hollow')) return;
                u.grantPassive({ ...ARRANCAR_HIERRO }, { from: "Arrancar Abilities", notify: false, color: '#5dade2' });
            });
        }

        // Kars, [Perfection At It's Finest]: hands Pillarmen's Power to every ally standing with him.
        if (this.passives.some(p => p.type === "[Perfection At It's Finest]") && gameEngine) {
            const rng = this.getStats().rng;
            gameEngine.units.forEach(u => {
                if (!u.active || u.id === this.id) return;
                if (Math.hypot(u.x - this.x, u.y - this.y) > rng) return;
                u.grantPassive({ type: "Pillarmen's Power", desc: "This unit's stun durations are 25% shorter." },
                    { from: "[Perfection At It's Finest]", notify: false, color: '#a29bfe' });
            });
        }

        // THE WORLD!, countdown on Diego's +50% Damage window.
        if (this.worldStopTimer > 0) this.worldStopTimer -= dt;
        // "Scary Monsters!" form timer.
        if (this.scaryFormTimer > 0) this.scaryFormTimer -= dt;
        // "Left Eye", each stack runs its own 10s clock and never refreshes the others.
        if (this.leftEyeStacks && this.leftEyeStacks.length) {
            this.leftEyeStacks = this.leftEyeStacks.map(t => t - dt).filter(t => t > 0);
        }

        /* ---------- JOHNNY: SPIN regenerates, attacking spends it ---------- */
        if (this.db.spinBar && this.db.spinBar.costPerAttack) {
            const cfg = this.db.spinBar;
            this.spin = Math.min(this.spinMax, (this.spin || 0) + cfg.regenPerSecond * this.spinGainMult() * dt);
            // "Overuse" window (set in attack when the bar runs dry).
            if (this.overuseTimer > 0) this.overuseTimer -= dt;
            // "Do Not Fire.", charge damage while idle.
            if (this.passives.some(p => p.type === '"Do Not Fire."')) {
                this.doNotFireCharge = this.timeSinceLastAttack >= 3 ? (this.doNotFireCharge || 0) + dt * 0.02 : 0;
            }
            // Lap buffs, the wormhole window, and the 101% stack all run their own timers.
            if (this.lapStacks && this.lapStacks.length) this.lapStacks = this.lapStacks.map(t => t - dt).filter(t => t > 0);
            if (this.wormholeTimer > 0) this.wormholeTimer -= dt;
            if (this.believeTimer > 0) { this.believeTimer -= dt; if (this.believeTimer <= 0) this.believeStacks = 0; }
            if (this.herbalTeaActive && this.passives.some(p => p.type === '"I want to believe you. 101%."')) {
                const funnyNear = gameEngine.units.some(u => u.active && u.db.name === "Funny (D4C:LT)" && Math.hypot(u.x - this.x, u.y - this.y) <= this.getStats().rng);
                if (funnyNear && gameEngine.gyroBallBreakerShattered) {
                    this.believeStacks = (this.believeStacks || 0) + dt * 2.5;   // +2.5% Dmg/sec
                    this.believeTimer = 10;
                    this.spin = this.spinMax;                                    // bar is kept full
                }
            }
        }

        /* ---------- GYRO: SPIN bleed + boredom ---------- */
        if (this.db.spinBar && this.db.spinBar.gainPerHit) {
            const cfg = this.db.spinBar;
            /* The pact is checked here BEFORE the bleed, and again the instant an attack fills the
               bar. Checking only after the bleed meant the bar was always a fraction under its
               maximum by the time anyone looked, so the pact could never actually fire. */
            this.trySpinPact();
            // "Physics & Whatnot", the bar constantly bleeds down.
            this.spin = Math.max(0, (this.spin || 0) - cfg.decayPerSecond * dt);
            // "Pizza Mozzarella", idling permanently grows the bar's ceiling.
            if (this.passives.some(p => p.type === "Pizza Mozzarella")) {
                if (this.timeSinceLastAttack >= 5) {
                    this.spinIdleTimer = (this.spinIdleTimer || 0) + dt;
                    while (this.spinIdleTimer >= 1) { this.spinIdleTimer -= 1; this.spinMax += 5; }
                } else this.spinIdleTimer = 0;
            }
            this.spin = Math.min(this.spin, this.spinMax);
            // "Golden Ratio", passing the bar's golden-ratio point primes a Full AOE shot.
            if (this.passives.some(p => p.type === "Golden Ratio")) {
                const goldenPoint = this.spinMax * 0.618;
                const wasAbove = this._spinWasAboveGolden === true;
                const isAbove = this.spin >= goldenPoint;
                if (isAbove !== wasAbove) { this.goldenReady = true; }
                this._spinWasAboveGolden = isAbove;
            }
        }

        // --- NAOYA (Vengeful), Mach bar & buff timers ---
        if (this.db.name === "Naoya (Vengeful)") {
            if (this.machStacks == null) this.machStacks = 0;
            if (this.cursedWombState == null) this.cursedWombState = 'womb';
            // Supersonic Speeds, lose 1 Mach if none gained within 5s
            this.machDecayTimer = (this.machDecayTimer || 0) + dt;
            if (this.machDecayTimer >= 5) { this.machDecayTimer = 0; if (this.machStacks > 0) this.machStacks--; }
            // Cursed Womb, permanently awaken to Special Grade once Mach first hits 3
            if (this.machStacks >= 3 && this.cursedWombState !== 'special') {
                this.cursedWombState = 'special';
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "SPECIAL GRADE!", "#c0392b"));
            }
            // "I TOLD YOU." SPA stacks fade after 25s without a refresh
            if (this.iToldYouTimer > 0) { this.iToldYouTimer -= dt; if (this.iToldYouTimer <= 0) this.iToldYouStacks = 0; }
        }

        // --- NAOYA (Top Speed), "IS ME!" stacks fade after 25s without a refresh ---
        if (this.db.name === "Naoya (Top Speed)" && this.isMeTimer > 0) {
            this.isMeTimer -= dt;
            if (this.isMeTimer <= 0) this.isMeStacks = 0;
        }

        // --- Zygarde Core pet ---
        if (this.hasPetPassive('cell_collection') || this.hasPetPassive('natural_correction')) {
            const zrng = this.getStats().rng;
            if (this.hasPetPassive('cell_collection')) {
                let fc = 0;
                gameEngine.units.forEach(u => { if (u !== this && u.active && u.db && u.db.tags && u.db.tags.includes('Fusion') && Math.hypot(u.x - this.x, u.y - this.y) <= zrng) fc++; });
                if (fc > (this.zygardeCellPeak || 0)) this.zygardeCellPeak = fc; // peak only, buff persists
            }
            if (this.hasPetPassive('natural_correction')) {
                let ec = 0;
                enemies.forEach(e => { if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= zrng) ec++; });
                if (ec >= (this.zygardeEnemyStacks || 0)) { this.zygardeEnemyStacks = ec; this.zygardeCorrectionTimer = 0.5; }
                else { this.zygardeCorrectionTimer -= dt; if (this.zygardeCorrectionTimer <= 0) this.zygardeEnemyStacks = ec; }
            }
        }

        // --- ICHIGO (Fullbring Bankai / Dual Blade) timers & DoTs ---
        if (this.understoodBuffTimer > 0) this.understoodBuffTimer -= dt;
        if (this.floodBonusTimer > 0) { this.floodBonusTimer -= dt; if (this.floodBonusTimer <= 0) this.floodPct = 0.025; }
        if (this.ichigoKillTimer > 0) { this.ichigoKillTimer -= dt; if (this.ichigoKillTimer <= 0) this.ichigoKillStacks = 0; }
        // Understood Halves, reject a debuff (stun) and gain +25% Dmg
        if (this.passives.some(p => p.type === "Understood Halves") && this.isStunned) {
            this.isStunned = false; this.stunTimer = 0;
            this.understoodBuffTimer = 10;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "REJECTED! +25%", "#e67e22"));
        }
        // My Level!, at 20+ enemies in range, deal 5% of current Dmg/sec to all in range
        if (this.passives.some(p => p.type === "My Level!")) {
            this.myLevelTickTimer -= dt;
            if (this.myLevelTickTimer <= 0) {
                this.myLevelTickTimer = 1.0;
                const st = this.getStats();
                const inRange = enemies.filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= st.rng);
                if (inRange.length >= 20) inRange.forEach(e => e.takeDamage(st.dmg * 0.05, this, { isDot: true, color: '#3498db' }));
            }
        }
        // Flooding Mind, DoT to all in range; a kill ramps the % (+0.5% for 10s)
        if (this.passives.some(p => p.type === "Flooding Mind")) {
            this.floodTickTimer -= dt;
            if (this.floodTickTimer <= 0) {
                this.floodTickTimer = 1.0;
                const st = this.getStats();
                const tick = st.dmg * (this.floodPct || 0.025);
                enemies.forEach(e => {
                    if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= st.rng) {
                        const wasAlive = e.active;
                        e.takeDamage(tick, this, { isDot: true, color: '#9b59b6' });
                        if (wasAlive && !e.active) { this.floodPct = Math.min(0.10, (this.floodPct || 0.025) + 0.005); this.floodBonusTimer = 10; } // cap 10%
                    }
                });
            }
        }

        /* --- STUN RESISTANCE: everything that makes a stun shorter or turns it into a buff ---
           A fresh stun is caught the moment it lands and then trimmed or converted, in this order:
             Pillarmen's Power / 'Perfect' / Arrancar's Hierro → the stun is shortened
             Perfect Lifeform's Power / [Adaptable]            → the stun never happens at all
             Hyper Trait Unstoppable                           → halved, and banks a Damage buff

           ONCE per stun. This used to compare the timer to its last seen value, but the timer
           counts down every tick, so the comparison was true every tick and the trim compounded:
           a 10s stun on a unit with a single 25% reduction was measured collapsing to 0.57s in
           four tenths of a second, which made everything carrying one effectively stun-immune.
           _stunProcessed is cleared only when the unit is no longer stunned, and a timer that goes
           UP means a new, longer stun landed and is worth trimming on its own. */
        const _freshStun = !this._stunProcessed || this.stunTimer > (this._lastStunSeen || 0) + 1e-6;
        if (this.isStunned && this.stunTimer > 0 && _freshStun) {
            this._stunProcessed = true;
            this._lastStunSeen = this.stunTimer;
            const has = (t) => this.passives.some(p => p.type === t);

            /* Ulquiorra, Sonido: he was never there. The stun does not land, and for the next
               minute he moves 20% faster for the insult. Twice-a-match, near enough. */
            const _sonido = this.passives.some(p => p.type === 'Sonído Mastery') ? { cd: 60, spa: -0.40 }
                         : (this.passives.some(p => p.type === 'Sonído') ? { cd: 120, spa: -0.20 } : null);
            if (_sonido && !(this.sonidoCD > 0)) {
                this.isStunned = false; this.stunTimer = 0;
                this.sonidoCD = _sonido.cd;
                this.addTimedBuff('spa', _sonido.spa, 60);
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "SONÍDO", "#5dade2"));
            }
            /* AINZ (MOMON), Nullification: Stun. It goes to an ally, or failing that to every
               enemy he can see. Once every two minutes; outside that window it lands, and
               Enchanted Armor: Revenge makes him pay it back. */
            if (has("Nullification: Stun") && !this.selfStun) {
                if (!(this.nullifyCd > 0)) {
                    this.nullifyCd = AINZ.nullifyCooldown;
                    const rng = this.getStats(true).rng;
                    const ally = gameEngine.units.find(u => u.active && u.id !== this.id && !u.isStunned &&
                        Math.hypot(u.x - this.x, u.y - this.y) <= rng);
                    if (ally) {
                        ally.isStunned = true;
                        ally.stunTimer = Math.max(ally.stunTimer || 0, this.stunTimer);
                        gameEngine.visualEffects.push(new DamageNumber(ally.x, ally.y - 32, "💫", "#f1c40f"));
                    } else {
                        (enemies || gameEngine.enemies || []).forEach(e => {
                            if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng) {
                                e.applyStatus({ type: 'stun', duration: this.stunTimer }, this);
                            }
                        });
                    }
                    this.isStunned = false; this.stunTimer = 0;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "NULLIFICATION: STUN", "#f1c40f"));
                } else if (has("Enchanted Armor: Revenge")) {
                    this.revengeStacks = (this.revengeStacks || 0) + this.stunTimer;
                    this.revengeTimer = AINZ.revengeDuration;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "REVENGE +" + Math.round(this.revengeStacks * AINZ.revengePerSecond * 100) + "%", "#f1c40f"));
                }
            }

            /* Trick or Treat Bag, TRICK! (Dec 13): the stun goes to another ally in Range. With
               nobody there it lands, and the cooldown is not spent. */
            if (this.isStunned && this.hasEquip(136) && !this.selfStun && !(this.bagTrickCd > 0)) {
                const rngB = this.getStats(true).rng;
                const ally = gameEngine.units.find(u => u.active && u.id !== this.id &&
                    Math.hypot(u.x - this.x, u.y - this.y) <= rngB);
                if (ally) {
                    ally.isStunned = true;
                    ally.stunTimer = Math.max(ally.stunTimer || 0, this.stunTimer);
                    this.isStunned = false; this.stunTimer = 0;
                    this.bagTrickCd = CHRISTMAS_EXTRAS.bagStunCooldown;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "TRICK!", "#e67e22"));
                }
            }

            // Cockroach Swarm, Cursed Energy Enhanced: nothing holds it still.
            if (has("Cursed Energy Enhanced")) { this.isStunned = false; this.stunTimer = 0; }

            /* TOORU, Rock Human. A stun is turned away like anything else, and costs the same
               ten seconds of silence. */
            if (has("Rock Human")) {
                this.isStunned = false;
                this.stunTimer = 0;
                this.calamitySilence = WONDER_OF_U.rockHumanSilence;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 48, "ROCK HUMAN", "#7f8c8d"));
            }

            /* ULTRON, Hive Mind: he does not take it, one of his machines does. Only a stun from
               outside moves, so A Broken Machine's own misfire is still his to stand through.
               A machine that is not already stunned is preferred, since stacking two stuns onto
               one husk wastes the second. */
            if (has("Hive Mind") && !this.selfStun) {
                const _mine = gameEngine.units.filter(u => u.active && u.summonerId === this.id &&
                    Math.hypot(u.x - this.x, u.y - this.y) <= this.getStats(true).rng);
                const _host = _mine.find(u => !u.isStunned) || _mine[0];
                if (_host) {
                    _host.isStunned = true;
                    _host.stunTimer = Math.max(_host.stunTimer || 0, this.stunTimer);
                    this.isStunned = false;
                    this.stunTimer = 0;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "HIVE MIND", "#95a5a6"));
                    gameEngine.visualEffects.push(new DamageNumber(_host.x, _host.y - 30, "💫", "#95a5a6"));
                }
            }

            /* Sans: he does not stand there and take it. The stun never lands and he is somewhere
               else, within a quarter of his range, off the track and off everyone else. */
            if (this.passives.some(p => p.type === "\"What? You thought I'd just stand there and take it?\"")) {
                this.isStunned = false; this.stunTimer = 0;
                const rng = this.getStats().rng * 0.25;
                for (let i = 0; i < 12; i++) {
                    // Inside a QUARTER of his range, never further, and never on top of himself.
                    const a = Math.random() * Math.PI * 2, d = rng * (0.4 + Math.random() * 0.6);
                    const nx = this.x + Math.cos(a) * d, ny = this.y + Math.sin(a) * d;
                    if (nx < 20 || ny < 20 || nx > gameEngine.worldWidth - 20 || ny > gameEngine.worldHeight - 20) continue;
                    if (!gameEngine.isValidPlacement(nx, ny)) continue;
                    gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 26, color: 'rgba(116,185,255,0.6)', duration: 0.3 }));
                    this.x = nx; this.y = ny;
                    break;
                }
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "nope.", "#74b9ff"));
            }
            // Warded by a support spell: the stun is nullified outright, like any other debuff.
            else if (this.supportWarded) {
                this.isStunned = false; this.stunTimer = 0;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "WARDED", "#2ecc71"));
            } else if (has("Perfect Lifeform's Power") || this.hasHyperEffect('hyper_monarch')) {
                // Monarch refuses the stun outright and banks a Damage stack for the insult.
                if (this.hasHyperEffect('hyper_monarch')) this.monarchRefuses('stun');
                this.isStunned = false; this.stunTimer = 0;
                if (has("[Adaptable]")) this.adaptableTimer = 20;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "ADAPTED", "#a29bfe"));
            } else {
                let mult = 1;
                if (has("Pillarmen's Power")) mult *= 0.75;
                if (has("Arrancar's Hierro")) mult *= 0.75;   // debuffs land 25% shorter
                if (has("Advanced Armor")) mult *= ULTRON.armorStun;   // a husk's plating, -10%
                if (has("No Longer Human")) mult *= 2;                 // and this one takes it twice over
                // Mai, Metal Arms: the stun is half as long or half again, and she never knows which.
                if (has("Metal Arms")) mult *= (Math.random() < 0.5 ? 0.5 : 1.5);
                // The clash: Ulquiorra's regeneration shortens it, Ichigo's half banks it instead.
                if (this.db.clashVU && this.clashIs('Ulquiorra')) mult *= CLASH_VU.regenDebuff;
                if (this.db.clashVU && this.clashIs('Ichigo')) {
                    this.feralStacks = (this.feralStacks || 0) + 1;
                    this.feralTimer = CLASH_VU.feralShots * this.getStats(true).spa;
                }
                if (getUnitTags(this).includes('Perfect')) mult *= 0.75;
                // The three "Un-" traits all halve the stun, and each pays it back differently.
                const unStacks = [
                    ['hyper_unstoppable', 'unstoppableStacks', 'UNSTOPPABLE', '#e67e22'],
                    ['hyper_unbeatable',  'unbeatableStacks',  'UNBEATABLE',  '#3498db'],
                    ['hyper_undeniable',  'undeniableStacks',  'UNDENIABLE',  '#f1c40f']
                ];
                unStacks.forEach(([fx, prop, label, color]) => {
                    if (!this.hasHyperEffect(fx)) return;
                    mult *= 0.5;
                    if (!this[prop]) this[prop] = [];
                    this[prop].push(10);
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, `${label} x${this[prop].length}`, color));
                });
                /* Not just < 1: No Longer Human LENGTHENS a stun, and this used to be the only
                   place the multiplier was written back, so anything above 1 was silently lost. */
                if (mult !== 1) {
                    this.stunTimer *= mult;
                    this._lastStunSeen = this.stunTimer;
                }
            }
        }
        if (!this.isStunned) { this._lastStunSeen = null; this._stunProcessed = false; }

        // --- CLASH "Is this... Dessert?!", stun immunity → retaliation buff ---
        if (this.clashBuffTimer > 0) this.clashBuffTimer -= dt;
        if (this.passives.some(p => p.type === "Is this... Dessert?!") && this.isStunned) {
            this.isStunned = false;
            this.stunTimer = 0;
            this.clashBuffTimer = 10;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "IS THIS DESSERT?!", "#f1c40f"));
        }

        // Yuji Post-Hold Buff Timer
        if (this.yujiPostHoldTimer > 0) {
            this.yujiPostHoldTimer -= dt;
            if (this.yujiPostHoldTimer <= 0) {
                this.yujiPostHoldBuff = 0;
            }
        }
        // General Temp Damage Buff Timer (for Dismantle)
        if (this.tempDmgBuffTimer > 0) {
            this.tempDmgBuffTimer -= dt;
            if (this.tempDmgBuffTimer <= 0) {
                this.tempDmgBuff = 0;
            }
        }
        
        // Mahito Realm Manipulation
        if (this.mahitoRealmManipulationActive) {
            this.mahitoRealmManipulationTimer -= dt;
            this.mahitoRealmSummonTimer -= dt;
            this.mahitoRealmDamageTimer -= dt;

            const stats = this.getStats();

            if (this.mahitoRealmSummonTimer <= 0) {
                const summonRoll = Math.random();
                let summonType = null;
                // These are independent checks based on time
                if (this.mahitoRealmDamageTimer <= 0) {
                     enemies.forEach(e => {
                        if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) {
                            e.takeDamage(stats.dmg * 0.5, this, {isDot: true, color: '#a29bfe'});
                        }
                    });
                    this.mahitoRealmDamageTimer = 0.5;
                }
                if ((this.mahitoRealmManipulationTimer*1000) % 1500 < 750) { // SM Summon
                     summonType = 'sm';
                }
                if ((this.mahitoRealmManipulationTimer*1000) % 750 < 375) { // Normal Summon
                     summonType = 'normal';
                }

                if(summonType) {
                    let hp, color, radius;
                    if (summonType === 'sm') { // Soul Multiplicity
                        hp = stats.dmg * 2.5; color = "#6c5ce7"; radius = 15;
                    } else { // Normal
                        hp = stats.dmg * 1.5; color = "#a29bfe"; radius = 10;
                    }
                    if (gameEngine.paths) {
                        gameEngine.paths.forEach(path => {
                            gameEngine.pathSummons.push(new PathSummon(path, path.length - 1, hp, hp, color, this.id, radius));
                        });
                    }
                }
                this.mahitoRealmSummonTimer = 0.25; // Check more frequently for better timing
            }

            if (this.mahitoRealmManipulationTimer <= 0) {
                this.mahitoRealmManipulationActive = false;
                this.useAbility('[Self Embodiment Of Perfection]');
            }
        }

        // Higaruma 'What a waste.' Check
        if (this.passives.some(p => p.type === "'What a waste.'") && gameEngine.units.some(u => u.db.name === "Sukuna (Heian)" && Math.hypot(u.x - this.x, u.y - this.y) <= this.getStats().rng)) {
            gameEngine.units.forEach(u => {
                if(Math.hypot(u.x - this.x, u.y - this.y) <= this.getStats().rng) u.permDmgBoost = (u.permDmgBoost || 1) + 1.5;
            });
            if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
            gameEngine.bannedUnits.push(this.sourceUnit.uid);
            this.sell(true);
            return;
        }

        // Kashimo MBA Auto-Activate
        if (this.passives.some(p => p.type === "[MYTHICAL BEAST AMBER]") && !this.mbaActive && gameEngine.units.some(u => u.db.name === "Sukuna (Heian)" && Math.hypot(u.x - this.x, u.y - this.y) <= this.getStats().rng)) {
            this.useAbility("[MYTHICAL BEAST AMBER]");
        }

        // Kashimo Head Start
        if (this.passives.some(p => p.type === "Head Start")) {
            let lowestSPA = true;
            gameEngine.units.forEach(u => {
                if (u.id !== this.id && u.getStats(true).spa < this.getStats(true).spa) lowestSPA = false;
            });
            if (lowestSPA) {
                this.tempDmgMod = 1.25;
                this.tempSpaMod = 1; // Reset reduction if he becomes fastest
            } else {
                this.tempDmgMod = 1;
                this.tempSpaMod = Math.max(0.1, (this.tempSpaMod || 1) - (0.1 * dt));
            }
        }

        if (this.zeroHandActive) {
            this.zeroHandTimer -= dt;
            this.cooldown = 0.5; 
            if (this.zeroHandTimer <= 0) {
                this.zeroHandActive = false;
                this.zeroHandCharged = true;
            }
        }

        if (this.gungiActive) {
            this.gungiBuff += (0.01 * dt); 
            this.cooldown = 0.5; 
        }

        if (this.willToFightActive && this.demiseTriggered) {
            this.willToFightTimer -= dt;
            if (this.willToFightTimer <= 0) {
                if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
                gameEngine.bannedUnits.push(this.sourceUnit.uid);
                this.sell();
                return;
            }
        }

        if (this.yutaDomainActive) {
            this.yutaDomainTimer -= dt;
            if (this.yutaDomainTimer <= 0) this.yutaDomainActive = false;
        }

        if (this.rikaEnragedTimer > 0) this.rikaEnragedTimer -= dt;

        if (this.db.name.includes("Rika") && this.yutaRef && this.yutaRef.active) {
            if (this.yutaRef.isStunned || this.yutaRef.statuses?.length > 0) this.rikaEnragedTimer = 5;
        }

        this.buffVisualTimer -= dt;
        for (let i = this.buffVisuals.length - 1; i >= 0; i--) {
            const p = this.buffVisuals[i];
            p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
            if (p.life <= 0) this.buffVisuals.splice(i, 1);
        }

        if (this.activeBuffs.includes('climber')) this.addBuffVisual('climber');
        if (this.activeBuffs.includes('idol')) this.addBuffVisual('idol');
        if (this.activeBuffs.includes('formula')) this.addBuffVisual('formula');
        this.activeBuffs =[]; 

        this.timeSinceLastAttack += dt;
        for (let key in this.abilityCooldowns) {
            if (this.abilityCooldowns[key] > 0) this.abilityCooldowns[key] -= dt;
        }
        if (this.bfBuffTimer > 0) this.bfBuffTimer -= dt;
        if (this.secretFormulaTimer > 0) {
            this.secretFormulaTimer -= dt;
            if (this.secretFormulaTimer <= 0) this.secretFormulaBuff = 0;
        }

        // --- YHWACH LINE: timers ---
        if (this.yhwachAlmightyCooldown > 0) this.yhwachAlmightyCooldown -= dt;
        if (this.ninetyYearsTimer > 0) { this.ninetyYearsTimer -= dt; if (this.ninetyYearsTimer <= 0) this.ninetyYearsStacks = 0; }
        if (this.nineYearsTimer > 0) { this.nineYearsTimer -= dt; if (this.nineYearsTimer <= 0) this.nineYearsStacks = 0; }
        if (this.allPowerfulTimer > 0) { this.allPowerfulTimer -= dt; if (this.allPowerfulTimer <= 0) this.allPowerfulStacks = 0; }
        // "90 Years", only stacks when an enemy LEAVES range (an enemy that was in range last
        // frame and no longer is), not when one enters.
        if (this.passives.some(p => p.type === "90 Years") && gameEngine && gameEngine.enemies) {
            const rng90 = this.getStats(true).rng;
            const nowInRange = new Set(gameEngine.enemies.filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng90).map(e => e.id || e));
            if (!this.yhwachRangeSeenIds) this.yhwachRangeSeenIds = nowInRange;
            else {
                let left = 0;
                this.yhwachRangeSeenIds.forEach(id => { if (!nowInRange.has(id)) left++; });
                if (left > 0) { this.ninetyYearsStacks += left; this.ninetyYearsTimer = 5; }
                this.yhwachRangeSeenIds = nowInRange;
            }
        }

        // Aizen VS Yhwach, Immortal VS Almighty: every 60s destroy a Reiatsu Dragon in range for
        // +50% Dmg; if none are in range, shatter this unit instead.
        if (this.passives.some(p => p.type === 'Immortal VS Almighty')) {
            this.immortalTimer -= dt;
            if (this.immortalTimer <= 0) {
                this.immortalTimer = 60;
                const rng = this.getStats().rng;
                const dragons = gameEngine.units.filter(u => u.active && u.db.name === "Reiatsu Dragon" && Math.hypot(u.x - this.x, u.y - this.y) <= rng);
                if (dragons.length > 0) {
                    const victim = dragons[Math.floor(Math.random() * dragons.length)];
                    victim.shatter();   // consumed for good, not just hidden until the slot is pressed again
                    this.permDmgBoost = (this.permDmgBoost || 1) + 0.50;
                    gameEngine.visualEffects.push(new VisualEffect('circle', { x: victim.x, y: victim.y, size: 40, color: 'rgba(155,89,182,0.6)', duration: 0.5 }));
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "ABSORB! +50%", "#9b59b6"));
                } else {
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "NO DRAGONS...", "#e74c3c"));
                    this.sell(true); // shatter
                    return;
                }
            }
        }

        // Yoruichi (Shunkō/Raijū), range tracking for Shunpo Master (teleport when an enemy leaves
        // range) and Lighting Reactions (kill within 2s of an enemy entering range).
        if (this.passives.some(p => p.type === 'Shunpo Master') && gameEngine && gameEngine.enemies) {
            const rng = this.getStats().rng;
            const nowIn = new Set();
            gameEngine.enemies.forEach(e => {
                if (!e.active) return;
                if (Math.hypot(e.x - this.x, e.y - this.y) <= rng) {
                    nowIn.add(e.id);
                    if (!this.enemiesInRange.has(e.id)) this.enemyRangeEntry.set(e.id, Date.now()); // just entered
                }
            });
            // An enemy that WAS in range but no longer is → Shunpo teleport to it (once per enemy)
            this.enemiesInRange.forEach(id => {
                if (!nowIn.has(id) && !this.shunpoUsedEnemies.has(id)) {
                    const target = gameEngine.enemies.find(e => e.active && e.id === id);
                    if (target) {
                        const spot = gameEngine.findClosestValidPlacement(target.x, target.y, 200);
                        if (spot) {
                            this.shunpoUsedEnemies.add(id);
                            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 30, color: 'rgba(241,196,15,0.6)', duration: 0.3 }));
                            this.x = spot.x; this.y = spot.y;
                            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "SHUNPO!", "#f1c40f"));
                        }
                    }
                }
            });
            this.enemiesInRange = nowIn;
        }
        if (this.lightingReactUntil && Date.now() >= this.lightingReactUntil) this.lightingReactUntil = 0;

        // Yoruichi (Cat), Innocent Animal: never stays Stunned (also flagged immune to debuffs elsewhere)
        if (this.passives.some(p => p.type === 'Innocent Animal') && this.isStunned) { this.isStunned = false; this.stunTimer = 0; }

        if (this.imaginationCapReached) {
             this.imaginationTimer -= dt;
             if (this.imaginationTimer <= 0) {
                 const doodles = gameEngine.units.filter(u => u.db.name === "The Doodle");
                 doodles.forEach(u => {
                     gameEngine.visualEffects.push(new VisualEffect('circle', {x:u.x, y:u.y, size:40, color:'#000', duration:0.5}));
                     u.sell(true);
                 });
                 return; 
             }
        }
        
        if (this.rageActive) {
            this.rageDecayAmount += (Unit.calculateStats(this.sourceUnit).dmg * 0.05) * dt;
            if (this.getStats().dmg <= 0) {
                if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
                gameEngine.bannedUnits.push(this.sourceUnit.uid);
                this.sell();
                return;
            }
        }

        if (this.yujiBerserk) {
            this.yujiBerserkTimer -= dt;
            if (this.yujiBerserkTimer <= 0) {
                this.yujiBerserk = false;
            }
        }

        if (this.trueSoulActive) {
            this.trueSoulTimer -= dt;
            if (this.trueSoulTimer <= 0) {
                if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
                gameEngine.bannedUnits.push(this.sourceUnit.uid);
                this.sell();
                return;
            }
        }

        if (this.perfectionActive) {
            this.perfectionTimer -= dt;
            if (this.perfectionTimer <= 0) this.perfectionActive = false;
            else {
                if (Math.random() < dt) { 
                     const stats = this.getStats();
                     enemies.forEach(e => {
                         if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) {
                             e.applyStatus({ type: 'transfiguration' }, this);
                         }
                     });
                }
            }
        }

        if (this.hasEquip(111)) {
            this.transfigSummonTimer -= dt;
            if (this.transfigSummonTimer <= 0) {
                this.transfigSummonTimer = 35;
                const stats = this.getStats();
                const hp = stats.dmg * 0.5;
                if (gameEngine.paths) {
                    gameEngine.paths.forEach(path => {
                        const endIdx = path.length - 1;
                        gameEngine.pathSummons.push(new PathSummon(path, endIdx, hp, hp, "#a29bfe", this.id));
                    });
                }
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 30, color: "#a29bfe", duration: 0.5 }));
            }
        }

        for (let i = this.delayedHits.length - 1; i >= 0; i--) {
            let hit = this.delayedHits[i];
            hit.timer -= dt;
            if (hit.timer <= 0) {
                hit.targets.forEach(e => {
                    if (e.active) e.takeDamage(hit.dmg, this, { shieldPierce: 1, color: "#aaa" });
                });
                this.delayedHits.splice(i, 1);
            }
        }

        if (this.db.id === 20 && !this.isStunned) {
            const stats = this.getStats();
            enemies.forEach(e => {
                let data = this.kiraTargets.get(e);
                if (!data) { data = { timeInRange: 0, entryChecked: false }; this.kiraTargets.set(e, data); }
                if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) {
                    if (!data.entryChecked && Math.random() < 0.5) e.applyStatus({ type: 'freeze', duration: 3 }, this);
                    data.entryChecked = true; data.timeInRange += dt;
                    if (data.timeInRange >= 5 && !e.isDoomed) { e.isDoomed = true; e.doomTimer = 10 + Math.random() * 25; e.applyStatus({ type: 'freeze', duration: 5 }, this); }
                } else { data.timeInRange = 0; }
            });
            if (this.kiraTargets.size > 50) { for (const [key, val] of this.kiraTargets) { if (!enemies.includes(key)) this.kiraTargets.delete(key); } }
        }
        if (this.hasEquip(110)) { this.isStunned = false; this.stunTimer = 0; }

        if (this.db.name === "Sukuna (Heian)") {
            if (this.worldSlashActive) {
                this.worldSlashTimer -= dt;
                this.cooldown = 0.5; 

                if (this.worldSlashTimer <= 0) {
                    this.worldSlashActive = false;
                    this.worldSlashUsed = true;
                    this.worldSlashBuff = 0.25; 

                    const stats = this.getStats();
                    const damage = stats.dmg * 10;

                    gameEngine.enemies.forEach(e => {
                        e.applyStatus({ type: 'freeze', duration: 5 }, this); 
                        e.takeDamage(damage, this, { shieldPierce: 999, color: "#ffffff" }); 
                    });

                    gameEngine.visualEffects.push(new VisualEffect('line', { x1: 0, y1: 0, x2: 1400, y2: 800, size: 5, color: "#000", duration: 1.0 }));
                    gameEngine.visualEffects.push(new VisualEffect('line', { x1: 1400, y1: 0, x2: 0, y2: 800, size: 5, color: "#000", duration: 1.0 }));
                    showNotification("World Cutting Slash executed!", 'success');
                }
                return;
            }

            if (this.incompleteShrineActive) {
                this.incompleteShrineTimer -= dt;
                this.shrineTickTimer -= dt;
                this.cooldown = 0.5;

                const stats = this.getStats();
                gameEngine.units.forEach(u => {
                    if (u.id !== this.id && Math.hypot(u.x - this.x, u.y - this.y) <= stats.rng) {
                        u.isStunned = true;
                        u.stunTimer = 0.5;
                    }
                });

                if (this.shrineTickTimer <= 0) {
                    gameEngine.enemies.forEach(e => {
                        if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) {
                            e.takeDamage(stats.dmg * 0.35, this, { color: '#8b0000' });
                            e.applyStatus({ type: 'bleed' }, this);
                            e.applyStatus({ type: 'hemorrhage' }, this);
                        }
                    });
                    this.shrineTickTimer = 1.0;
                }

                if (this.incompleteShrineTimer <= 0) {
                    this.incompleteShrineActive = false;
                    this.furnaceCharging = true;
                    this.furnaceTimer = 5;
                    this.postShrineStunTimer = 10;
                }

            } else if (this.furnaceCharging) {
                this.furnaceTimer -= dt;
                this.cooldown = 0.5; 
                
                if (this.furnaceTimer <= 0) {
                    this.furnaceCharging = false;
                    const stats = this.getStats();
                    
                    gameEngine.enemies.forEach(e => {
                        e.takeDamage(stats.dmg * 3.5, this, { color: '#e67e22' });
                        e.applyStatus({ type: 'burn' }, this);
                        e.applyStatus({ type: 'seared' }, this); 
                    });
                    
                    gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 1000, color: "rgba(230, 126, 34, 0.5)", duration: 1.0 }));
                    playAbilityCutscene("Furnace Open", "Celestial");
                }
            }
            
            if (this.postShrineStunTimer > 0) {
                this.postShrineStunTimer -= dt;
                const stats = this.getStats();
                gameEngine.units.forEach(u => {
                    if (u.id !== this.id && Math.hypot(u.x - this.x, u.y - this.y) <= stats.rng) {
                        u.isStunned = true;
                        u.stunTimer = 0.5;
                    }
                });
            }
        }

        // Dabura VS Mahoraga (Clash), Battle Between The Divine: immune to stun; instead of being
        // stunned, activate [ADAPT] and [OVERCOME] at the same time (stacking on top of any already queued).
        if (this.db.name === "Dabura VS Mahoraga (Clash)" && this.isStunned) {
            this.isStunned = false; this.stunTimer = 0;
            const rng = this.getStats().rng;
            const uniqueTypes = new Set((gameEngine.enemies || []).filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng).map(e => e.type)).size || 1;
            this.adaptStacks += uniqueTypes;
            this.overcomeStacks += uniqueTypes;
        }

        // General stun countdown for units. Six Eyes (above) is full immunity; Senzu Bean (101)
        // shrugs a stun off ~5x faster. Without this, any unit set to isStunned with a positive
        // stunTimer (Gojo's Purple self-stun, Maki's "Dodge this...", etc.) would stay stunned forever.
        if (this.isStunned && this.stunTimer > 0) {
            // Tusk's "Do Not Waver" / "An Unstoppable Force", the Stand itself never wavers, and
            // Johnny shrugs stuns off twice as fast (Act 4's Tusk cancels them outright).
            let tuskWard = 1;
            if (this.db.followsSummoner && this.passives.some(p => p.type === '"Do Not Waver"' || p.type === "An Unstoppable Force")) {
                this.isStunned = false; this.stunTimer = 0;
            } else if (gameEngine && this.db.summonsTusk && !this.selfStun) {
                const tusk = gameEngine.units.find(u => u.active && u.summonerId === this.id && u.db.followsSummoner);
                if (tusk && tusk.passives.some(p => p.type === "An Unstoppable Force")) { this.isStunned = false; this.stunTimer = 0; }
                else if (tusk && tusk.passives.some(p => p.type === '"Do Not Waver"')) tuskWard = 2;
            }
            if (this.isStunned) {
                this.stunTimer -= dt * (this.hasEquip(101) ? 5 : 1) * tuskWard;
                if (this.stunTimer <= 0) { this.isStunned = false; this.stunTimer = 0; this.selfStun = false; }
            }
        }

        // Sukuna (Shibuya), "Until I Say": enemies entering range are stunned for 5s (once per enemy).
        if (this.passives.some(p => p.type === "Until I Say")) {
            if (!this.untilISaySeen) this.untilISaySeen = new Set();
            const uisRng = this.getStats().rng;
            const nowSeen = new Set();
            enemies.forEach(e => {
                if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= uisRng) {
                    nowSeen.add(e);
                    if (!this.untilISaySeen.has(e)) e.applyStatus({ type: 'stun', duration: 5 }, this);
                }
            });
            this.untilISaySeen = nowSeen;
        }

        if (this.hasEquip(106)) {
            if (this.passives.some(p => p.type === 'True Vessel')) {
                if (this.enchainActive) {
                    this.enchainTimer -= dt;
                    if (this.enchainTimer <= 0) {
                        this.enchainActive = false;
                        showNotification(`${sName(this.db)} returned to Vessel mode.`, 'info');
                    }
                }
            } else {
                this.sukunaTimer -= dt; 
                if (this.sukunaTimer <= 0) { 
                    this.sukunaState = this.sukunaState === 'Vessel' ? 'Fallen' : 'Vessel'; 
                    this.sukunaTimer = 30; 
                } 
            }
        }
        if (this.vastolordeActive) { this.vastolordeTimer -= dt; if (this.vastolordeTimer <= 0) this.vastolordeActive = false; }
        if (this.vastolordeCooldown > 0) this.vastolordeCooldown -= dt;
        if (this.hasEquip(104)) {
            const stats = this.getStats();
            enemies.forEach(e => { if (!e.byakuganHit && Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) { e.takeDamage(stats.dmg * 0.25, this); e.byakuganHit = true; } });
        }
        this.damageTimer -= dt;
        if (this.damageTimer <= 0) {
            const stats = this.getStats();
            let dealt = false;

            if (this.passives.some(p => p.type === "‘But my heart knows otherwise!’")) {
                enemies.forEach(e => { if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) e.takeDamage(stats.dmg * 0.15, this, { color: '#3498db', isDot: true }); });
                dealt = true;
            }

            if (this.passives.some(p => p.type === 'Emanating Hate')) {
                enemies.forEach(e => { if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng && e.statuses.length > 0) e.takeDamage(stats.dmg * 0.05, this, {isDot: true}); });
                dealt = true;
            }
            if (this.passives.some(p => p.type === 'Another Level') && !this.mugetsuUsed) {
                const dps = stats.dmg / Math.max(0.1, stats.spa);
                enemies.forEach(e => { if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) e.takeDamage(dps, this); });
                dealt = true;
            }
            if (this.passives.some(p => p.type === 'Spiritual Pressure')) {
                enemies.forEach(e => { if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) e.takeDamage(stats.dmg * 0.1, this, { color: '#8e44ad' }); });
                dealt = true;
            }
            if (this.passives.some(p => p.type === "Dumbest Man Alive")) {
                enemies.forEach(e => { if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng && e.statuses.some(s => s.type === 'confused')) e.takeDamage(stats.dmg * 0.05, this, { color: '#f1c40f' }); });
                dealt = true;
            }
            if (this.passives.some(p => p.type === "Near-Endless Energy")) {
                enemies.forEach(e => { if (Math.hypot(e.x - this.x, e.y - this.y) <= (stats.rng * 0.25)) e.takeDamage(stats.dmg * 0.05, this, { color: '#3498db' }); });
                dealt = true;
            }
            if (this.passives.some(p => p.type === "Understanding Like No Other")) {
                enemies.forEach(e => {
                    const trans = e.statuses.find(s => s.type === 'transfiguration');
                    if (trans && Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) {
                        e.takeDamage(stats.dmg * (0.15 * Math.min(trans.stacks, transfigBonusCap(this))), this, { isDot: true, color: '#a29bfe' });
                    }
                });
                dealt = true;
            }
            if (dealt) this.damageTimer = 1.0; 
        }

        if (this.passives.some(p => p.type === "'You're going no where!'")) {
            const stats = this.getStats();
            const enemiesNowInRange = new Set();
            enemies.forEach(e => { if(Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) enemiesNowInRange.add(e); });
            this.enemiesInRangeLastFrame.forEach(e => { if (e.active && !enemiesNowInRange.has(e)) e.applyStatus({ type: 'stun', duration: 5 }, this); });
            this.enemiesInRangeLastFrame = enemiesNowInRange;
        }

        if (this.db.name.includes("Rika")) {
            if (this.yutaRef && this.yutaRef.yutaDomainActive && this.passives.some(p => p.type === "Authentic Mutual Love")) {
                // Allow attack
            } else {
                return; // Skip normal attack logic
            }
        }

        if (this.higarumaDomainTimer > 0) {
            this.higarumaDomainTimer -= dt;
            if (this.higarumaDomainTimer <= 0) this.higarumaDomainMode = null;
        }
        if (this.mbaActive) {
            this.mbaTimer -= dt;
            this.mbaDmgStack += (0.05 * dt);
            if (this.mbaTimer <= 0) {
                if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
                gameEngine.bannedUnits.push(this.sourceUnit.uid);
                this.sell();
                return;
            }
        }
        
        if (this.gojoBfCooldown > 0) this.gojoBfCooldown -= dt;
        if (this.gojoBfActiveTimer > 0) this.gojoBfActiveTimer -= dt;
        if (this.gojoOVDCooldown > 0) this.gojoOVDCooldown -= dt;
        if (this.gojoOVDTimer > 0) this.gojoOVDTimer -= dt;
        if (this.gojoVoidSpaBuffTimer > 0) this.gojoVoidSpaBuffTimer -= dt;
        if (this.gojoShrunkDomainTimer > 0) this.gojoShrunkDomainTimer -= dt;
        if (this.gojoTauntTimer > 0) this.gojoTauntTimer -= dt;

        for (let i = this.gojoTaunts.length - 1; i >= 0; i--) {
            this.gojoTaunts[i] -= dt;
            if (this.gojoTaunts[i] <= 0) this.gojoTaunts.splice(i, 1);
        }

        if (this.db.name === "Gojo (Strongest)") {
            if (this.gojoHighBar >= 100) this.gojoHighBarDrain = true;
            if (this.gojoHighBarDrain) {
                this.gojoHighBar -= (1 * dt);
                if (this.gojoHighBar <= 0) {
                    this.gojoHighBar = 0;
                    this.gojoHighBarDrain = false;
                }
            }

            const currentRng = this.getStats().rng;
            const enemiesNowInRange = new Set();
            enemies.forEach(e => {
                if (Math.hypot(e.x - this.x, e.y - this.y) <= currentRng) {
                    enemiesNowInRange.add(e);
                    if (!this.gojoEnemiesInRange.has(e)) e.applyStatus({type: 'stun', duration: 0.5}, this);
                }
            });
            this.gojoEnemiesInRange = enemiesNowInRange;

            if (this.isStunned && this.gojoOVDCooldown <= 0) {
                this.gojoOVDTimer = 60; this.gojoOVDCooldown = 120;
                this.gojoHighBar = Math.min(100, this.gojoHighBar + 50);
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "VERGE OF DEATH", "#8e44ad"));
            }

            if (gameEngine.units.some(u => u.db.name.includes("Sukuna") && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng)) {
                if (this.gojoTauntTimer <= 0) { this.gojoTauntTimer = 25; this.triggerGojoTaunt(); }
            }

            // "You can't seem to keep up..!" orb pairing: once both a Red and Blue Orb are in range,
            // arm a short countdown (so the player actually SEES both orbs) then Hollow Purple nuke.
            const hasRed = gameEngine.units.some(u => u.active && u.summonerId === this.id && u.db.name === "Red Orb" && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng);
            const hasBlue = gameEngine.units.some(u => u.active && u.summonerId === this.id && u.db.name === "Blue Orb" && Math.hypot(u.x - this.x, u.y - this.y) <= currentRng);
            if (hasRed && hasBlue) {
                this.gojoOrbNukeTimer = (this.gojoOrbNukeTimer || 0) + dt;
                if (this.gojoOrbNukeTimer >= 1.0) { this.gojoOrbNukeTimer = 0; this.checkGojoOrbNuke(); }
            } else {
                this.gojoOrbNukeTimer = 0;
            }
        }

        // JJK Gojo Stun Bypass Logic, "My students are watching." (a stunned Gojo with "Is this it..?" disables it)
        let stoppedByGojo = false;
        if (this.db.tags && this.db.tags.includes("Jujutsu Kaisen") && !this.db.name.includes("Sukuna") && this.db.name !== "Gojo (Strongest)") {
            if (!this.passives.some(p => p.type === "Once Friends" || p.type === "'Is that you..?'")) {
                if (gameEngine.units.some(u => u.active && u.db.name === "Gojo (Strongest)" && !(u.isStunned && u.passives.some(p => p.type === "'Is this it..?'")))) stoppedByGojo = true;
            }
        }
        if (stoppedByGojo) return;

        if (this.makiForcedWeaponTimer > 0) {
            this.makiForcedWeaponTimer -= dt;
            if (this.makiForcedWeaponTimer <= 0) this.makiForcedWeapon = null;
        }

        if ( (this.passives.some(p => p.type === 'Another Level') && !this.mugetsuUsed) || (this.db.stats.dmg === 0 && this.db.id !== 20 && !this.hasEquip(110) && !this.passives.some(p => p.type === 'Summoner')) || (this.getStats().dmg === 0 && this.db.id !== 20 && !this.passives.some(p => p.type === 'Summoner')) ) return;

        // Yhwach, Haschwalth: a tagged partner can't attack on its own while its controller is alive
        // (it attacks in lockstep with Yhwach instead, triggered from Yhwach's own attack()).
        if (this.haschwalthControllerId != null) {
            const controller = gameEngine.units.find(u => u.id === this.haschwalthControllerId && u.active);
            if (controller) return;
            this.haschwalthControllerId = null; // controller gone, free to attack normally again
        }

        this.cooldown -= dt;
        if (this.cooldown <= 0 && !this.isStunned) {
            const stats = this.getStats();
            // Christmas Mansion, Haunted: this unit only has eyes for its ghost until the haunting ends.
            if (this.manorHaunt > 0 && this.manorGhost) {
                gameEngine.hauntedShot(this);
                this.cooldown = stats.spa;
                return;
            }
            // Camouflaged enemies are skipped over unless this unit can see them; the next legal
            // target down the line is picked instead, exactly as if they weren't there.
            let target = sortByTargetPriority(enemies, this)
                .find(e => Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng && canUnitTarget(this, e, stats.rng));
            
            // Summoners attack even without a target
            if (this.passives.some(p => p.type === 'Summoner')) target = this;
            // Clash Fusion, always attacking, regardless of whether there is a target
            if (!target && this.passives.some(p => p.type === "Clash Fusion")) target = this;

            /* WAIT YOUR TURN. A Turn-Based unit may only swing on its own turn. With nothing to
               shoot at it passes the turn on rather than stalling everyone behind it, and when it
               does swing, the next in line waits out THIS unit's attack speed. */
            if (gameEngine.isTurnBased(this)) {
                if (!target) { gameEngine.passTurnFrom(this, 0); return; }
                if (!gameEngine.isUnitsTurn(this)) return;
            }

            /* Frisk, Battle Menus: sometimes it would rather look at them than hit them. A
               [CHECK] does no damage at all, it just leaves the target easier for everyone else
               to kill. It still costs the swing and the turn. */
            if (target && this.passives.some(p => p.type === 'Battle Menus') && Math.random() < 0.25) {
                target.applyStatus({ type: 'vulnerable', value: 0.20, duration: 5 }, this);
                target.applyStatus({ type: 'scanned' }, this);
                gameEngine.visualEffects.push(new DamageNumber(target.x, target.y - 30, "* CHECK", "#f1c40f"));
                this.cooldown = stats.spa;
                if (gameEngine.isTurnBased(this)) gameEngine.passTurnFrom(this, stats.spa);
                return;
            }

            /* PARTY COMMANDER. Half the time the leader would rather do something else. It still
               costs the turn and the attack, which is the price of leading from the front. */
            if (target && this.passives.some(p => p.type === "Party Commander") && Math.random() < PARTY_COMMANDER_ACT_CHANCE) {
                this.performAct();
                this.cooldown = stats.spa;
                if (gameEngine.isTurnBased(this)) gameEngine.passTurnFrom(this, stats.spa);
                return;
            }

            if (target) {
                // Yoruichi (Raijū Senkei), Fickle Nature: 25% chance to skip, banking +20% Dmg/Rng for next hit
                // Ichigo (Hero) Vastolorde, Instinct: half the time he holds the shot and banks it.
                if (this.passives.some(p => p.type === 'Instinct') && Math.random() < 0.5) {
                    this.instinctBonus = (this.instinctBonus || 0) + stats.spa;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, `INSTINCT! +${Math.round(stats.spa * 100)}%`, "#e74c3c"));
                    this.cooldown = stats.spa;
                    return;
                }
                if (this.passives.some(p => p.type === 'Fickle Nature') && Math.random() < 0.25) {
                    this.fickleStacks = (this.fickleStacks || 0) + 1;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "FICKLE! +20%", "#f1c40f"));
                    this.cooldown = stats.spa;
                    return;
                }
                // Christmas Mansion, Unfocused: the swing goes wide and hits nothing at all.
                const unfocused = gameEngine.manorCount('unfocused');
                if (unfocused && Math.random() < 0.025 * unfocused) {
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "MISS", "#95a5a6"));
                    this.cooldown = stats.spa;
                    return;
                }
                this.attack(target, enemies, stats);
                // The next unit in the order waits out the attack speed of the one that just swung.
                if (gameEngine.isTurnBased(this)) gameEngine.passTurnFrom(this, stats.spa);
                // Christmas Mansion, Confused: after the attack, a chance to stun itself for 2s.
                const confused = gameEngine.manorCount('confused');
                if (confused && Math.random() < 0.05 * confused) {
                    this.isStunned = true;
                    this.stunTimer = Math.max(this.stunTimer || 0, 2);
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 52, "💫 CONFUSED", "#f39c12"));
                }
                if (this.fickleStacks) this.fickleStacks = 0; // banked bonus consumed by this attack
                let nextCooldown = stats.spa;
                if(this.hasEquip(120) && Math.random() < 0.15) {
                    nextCooldown = 0.25;
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "QUICK SLASH!", "#fff"));
                }
                // Dabura VS Mahoraga (Clash), [OVERCOME]: -10% SPA on the attack after it procs, wipes after use
                if (this.overcomeStacks > 0) {
                    nextCooldown *= Math.max(0.1, 1 - 0.10 * this.overcomeStacks);
                    gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "OVERCOME!", "#3498db"));
                    this.overcomeStacks = 0;
                }
                this.cooldown = nextCooldown;
            }
        }
    }
    
    /* How this unit's shots behave right now. The base sits on db.projectile and each upgrade
       that changes a shot layers on top, so a 0/0/0 monkey and a Grandmaster read the same way. */
    projectileProfile(stats) {
        const p = this.db.projectile || {};
        const has = t => this.passives.some(x => x.type === t);
        const prof = {
            count: 1,
            pierce: p.pierce != null ? p.pierce : 1,
            seek: !!p.seek,
            speed: p.speed || 520,
            radius: p.radius || 5,
            icon: p.icon || null,
            color: p.color || '#ecf0f1'
        };
        // TOP PATH: more shurikens per throw, and each one goes through more enemies.
        if (has('Sharp Shurikens')) prof.pierce += 4;
        if (has('Double Shot')) prof.count = 2;
        if (has('Bloonjitsu')) prof.count = 5;
        if (has('Grandmaster Ninja')) prof.count = 16;
        // BOTTOM PATH: they steer, and pass through one more.
        if (has('Seeking Shurikens')) { prof.seek = true; prof.pierce += 1; }
        // Ascended Shadow is born at the top of both.
        if (has('Beyond Grandmaster')) { prof.count = 8; prof.pierce = 10; prof.seek = true; }   // was 16 (Dec 10)
        return prof;
    }

    fireProjectiles(target, stats) {
        const prof = this.projectileProfile(stats);
        const statusMult = (this.hasEquip(102)) ? 1.5 : 1.0;
        const statuses = (this.db.statuses || []).map(s => ({ ...s, duration: (s.duration || 3) * statusMult }));
        const has = t => this.passives.some(x => x.type === t);

        // --- per-attack riders, counted per unit so stacking reads naturally ---
        this.monkeyShots = (this.monkeyShots || 0) + 1;

        // Distraction: half of all shots leave the enemy reeling.
        if (has('Distraction') && Math.random() < 0.5) statuses.push({ type: 'confused', duration: 0.5 * statusMult });
        // Counter-Espionage: drags camouflaged enemies into the open for everyone.
        if (has('Counter-Espionage')) statuses.push({ type: 'revealed', duration: REVEALED_DEFAULT_DURATION });
        // Flash Bomb: every other throw is a stun.
        if (has('Flash Bomb') && this.monkeyShots % 2 === 0) statuses.push({ type: 'stun', duration: 1 });
        // Perfect Saboteur (Ascended Shadow) marks anything it touches.
        if (has('Perfect Saboteur')) statuses.push({ type: 'vulnerable', value: 0.30, duration: 5 });

        // Per-enemy work that needs the enemy itself, rather than a status.
        let onHit = null;
        if (has('Unrivaled Bomber')) {
            onHit = (e) => this.attachTalisman(e, stats);
        }

        // Caltrops: a trap dropped somewhere along the track in range, every throw.
        if (has('Caltrops')) this.dropCaltrop(stats);

        // Sticky / Master bombs ride enemies and go off later.
        if (has('Master Bomber')) {
            this.attachBomb(target, stats, 'sticky');
            if (this.monkeyShots % 3 === 0) this.attachBomb(this.strongestEnemyOnField(), stats, 'master');
        } else if (has('Sticky Bomb') && this.monkeyShots % 3 === 0) {
            this.attachBomb(this.strongestEnemyInRange(stats.rng), stats, 'sticky');
        }

        // The fan of shots. One shot flies dead at the target; several spread around that line.
        const baseAngle = Math.atan2(target.y - this.y, target.x - this.x);
        const spread = prof.count > 1 ? Math.PI * 2 : 0;   // a big throw covers every direction
        for (let i = 0; i < prof.count; i++) {
            const angle = prof.count === 1 ? baseAngle : baseAngle + (spread * i / prof.count);
            gameEngine.projectiles.push(new Projectile(this, this.x, this.y, angle, {
                speed: prof.speed, damage: stats.dmg, pierce: prof.pierce, seek: prof.seek,
                target, radius: prof.radius, color: prof.color, icon: prof.icon,
                range: stats.rng * 1.35, statuses, onHit
            }));
        }
        this.timeSinceLastAttack = 0;
        if (!gameEngine.simulating && prof.count >= 5) {
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 22, color: 'rgba(236,240,241,0.35)', duration: 0.15 }));
        }
    }

    /* Ascended Shadow's always-on half: everything in range is slowed, and every 15s it splits
       off a short-lived weaker copy of itself. */
    updateNinja(dt, enemies) {
        if (!gameEngine) return;
        const has = t => this.passives.some(x => x.type === t);

        if (has('Perfect Saboteur')) {
            const rng = this.getStats().rng;
            (enemies || []).forEach(e => {
                if (e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng) {
                    e.applyStatus({ type: 'slow', value: 0.60, duration: 0.5 }, this);
                }
            });
        }

        if (has('Master of Jutsu') && !this.isClone) {
            this.jutsuTimer = (this.jutsuTimer || 0) - dt;
            if (this.jutsuTimer <= 0) {
                this.jutsuTimer = 15;
                this.spawnJutsuClone();
            }
        }
    }

    // Master of Jutsu: a 10s copy with a fraction of the original's power.
    spawnJutsuClone() {
        const spot = gameEngine.findClosestValidPlacement(this.x + 40, this.y + 40, 160);
        if (!spot) return;
        const clone = new Unit(spot.x, spot.y, this.sourceUnit, this.slotIndex, { isClone: true, summonerId: this.id });
        clone.level = this.level;
        if (Array.isArray(this.pathLevels)) clone.pathLevels = this.pathLevels.slice();
        // A shade of the real thing: 10% Damage, a third of the speed, full reach.
        clone.cloneStatMult = { dmg: 0.10, spa: 1 / 0.30, rng: 1.0 };
        clone.cloneLifetime = 10;
        // It keeps only the two passives that make it a Shadow at all.
        clone.passives = clone.passives.filter(p => ['Beyond Grandmaster', 'Unrivaled Bomber', 'Ninja', 'Monkey'].includes(p.type));
        gameEngine.units.push(clone);
        if (typeof clone.onPlace === 'function') clone.onPlace();
        if (!gameEngine.simulating) gameEngine.visualEffects.push(new DamageNumber(spot.x, spot.y - 30, "SHADOW CLONE", "#9b59b6"));
    }

    // The enemy furthest along the track within reach (BTD6's "strong" targeting).
    strongestEnemyInRange(rng) {
        if (!gameEngine) return null;
        return gameEngine.enemies
            .filter(e => e.active && Math.hypot(e.x - this.x, e.y - this.y) <= rng && canUnitTarget(this, e, rng))
            .sort((a, b) => b.maxHp - a.maxHp)[0] || null;
    }
    strongestEnemyOnField() {
        if (!gameEngine) return null;
        return gameEngine.enemies.filter(e => e.active).sort((a, b) => b.maxHp - a.maxHp)[0] || null;
    }

    // Sticky / Master Bomb: an ATTACHED trap that rides the enemy and goes off on a fuse.
    attachBomb(enemy, stats, kind) {
        if (!enemy || !enemy.active || !gameEngine) return;
        const master = kind === 'master';
        gameEngine.traps.push(new Trap(enemy.x, enemy.y, {
            mode: 'attached', host: enemy, owner: this, fuse: 2,
            damage: stats.dmg * (master ? 5.0 : 2.0),
            color: master ? '#e74c3c' : '#f1c40f',
            icon: master ? '🧨' : '💣',
            label: master ? 'MASTER BOMB' : 'STICKY BOMB'
        }));
    }

    /* A trap thrown onto the track by a spell ([BESTBUDDY]). Same idea as Caltrops, but the
       damage is a share of this unit's own and the trap is worth looking at, so it gets a label. */
    dropSpellTrap(stats, cfg) {
        if (!gameEngine || !gameEngine.paths) return;
        const spots = [];
        gameEngine.paths.forEach(path => {
            for (let i = 0; i < path.length - 1; i++) {
                const a = path[i], b = path[i + 1];
                for (let t = 0; t <= 1; t += 0.2) {
                    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
                    if (Math.hypot(x - this.x, y - this.y) <= stats.rng) spots.push({ x, y });
                }
            }
        });
        if (!spots.length) return;
        const spot = spots[Math.floor(Math.random() * spots.length)];
        gameEngine.traps.push(new Trap(spot.x, spot.y, {
            mode: 'hit', radius: cfg.radius || 16, damage: stats.dmg * (cfg.pct || 0.15), uses: cfg.uses || 1,
            owner: this, color: '#9b59b6', label: 'SPADE'
        }));
    }

    // Caltrops: a single-use DMG trap dropped on the track somewhere inside this unit's range.
    dropCaltrop(stats) {
        if (!gameEngine || !gameEngine.paths) return;
        const spots = [];
        gameEngine.paths.forEach(path => {
            for (let i = 0; i < path.length - 1; i++) {
                const a = path[i], b = path[i + 1];
                for (let t = 0; t <= 1; t += 0.2) {
                    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
                    if (Math.hypot(x - this.x, y - this.y) <= stats.rng) spots.push({ x, y });
                }
            }
        });
        if (!spots.length) return;
        const spot = spots[Math.floor(Math.random() * spots.length)];
        gameEngine.traps.push(new Trap(spot.x, spot.y, {
            mode: 'hit', radius: 12, damage: stats.dmg * 0.20, uses: 1,
            owner: this, color: '#95a5a6', label: 'CALTROP'
        }));
    }

    /* Unrivaled Bomber (Ascended Shadow): every enemy it hits picks up a Talisman. They stack, and
       3s after the first one lands the whole pile goes off at once. */
    attachTalisman(enemy, stats) {
        if (!enemy || !enemy.active) return;
        enemy.talismans = (enemy.talismans || 0) + 1;
        if (enemy.talismanTimer == null || enemy.talismanTimer <= 0) {
            enemy.talismanTimer = 3;
            enemy.talismanOwner = this;
            enemy.talismanDmg = stats.dmg;
        } else {
            enemy.talismanDmg = Math.max(enemy.talismanDmg || 0, stats.dmg);
        }
    }

    onKill(enemy) {
        if (!enemy) return;

        /* CHROLLO, [Bandit's Secret]. Every kill the mark makes is one more towards its page.
           This sits on the KILLER rather than on Chrollo, so only the mark's own kills count. */
        if (gameEngine && gameEngine.units) {
            gameEngine.units.forEach(c => {
                if (!c.active || !c.db.stealsPassives) return;
                if (c.chrolloTargetId !== this.id) return;
                c.secretKills = (c.secretKills || 0) + 1;
            });
        }

        /* AINZ, Grasp Heart. The one hit it bought has to be the one that finishes the job, and
           what it pays is a share of everything that thing ever had. */
        if (this.graspHeart) {
            this.graspHeart = false;
            this.eatenDmg = (this.eatenDmg || 0) + (enemy.maxHp || 0) * 10;
            this._statsCache = null;
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 64, "GRASP HEART +" + formatNum(Math.round((enemy.maxHp || 0) * 10)), "#16a085"));
        }

        /* CID, "Let the true meaning of Almighty be carved into your soul." His own kills are
           worth double what the field hands him. */
        if (this.db.atomizedBar) {
            this.atomized = Math.min(CID.atomizedMax, (this.atomized || 0) + CID.onOwnKill);
        }

        /* ALUCARD, Soul Absorption. Only the ones he took himself, and worth more for every
           minute he has gone without throwing the switch. */
        if (this.db.soulBar) {
            this.souls = Math.min(ALUCARD.soulMax, (this.souls || 0) + (enemy.maxHp || 1) * (this.soulMult || 1));
        }

        /* Sans, "That looks like the face of someone who's died too many times to count." Killing
           the same thing over and over is worth more each time; anything else and the count is
           back to one. */
        if (this.passives.some(p => p.type === "\"That looks like the face of someone who's died too many times to count.\"")) {
            if (this.sansStreakType === enemy.type) this.sansStreak = (this.sansStreak || 0) + 1;
            else { this.sansStreakType = enemy.type; this.sansStreak = 1; }
            const cfg = this.staminaConfig();
            this.stamina = Math.min(cfg.max, (this.stamina || 0) + this.sansStreak);
            if (this.sansStreak > 1 && gameEngine) {
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 54, "+" + this.sansStreak + " STM", "#74b9ff"));
            }
        }

        /* --- THE PEACEMAKER: Quickdraw + the Honor bar ---
           Killing a marked man is the only thing that moves either. Quickdraw shaves the timer for
           the next duel; Honor swings at random, and which way it swung decides what it pays. */
        if (this.hasEquip(134) && enemy.statuses && enemy.statuses.some(s => s.type === 'deadeye')) {
            this.quickdrawIdle = 0;
            this.quickdrawTimer = Math.max(0, (this.quickdrawTimer != null ? this.quickdrawTimer : 5) - 0.01);
            const swing = (1 + Math.floor(Math.random() * 50)) * (Math.random() < 0.5 ? -1 : 1);
            this.honor = Math.max(-100, Math.min(100, (this.honor || 0) + swing));
            if (gameEngine) {
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 58, `${swing > 0 ? '+' : ''}${swing} HONOR`, swing > 0 ? "#3498db" : "#c0392b"));
            }
        }

        // Esidisi, Boiling Blood: killing something that was Burning is worth a 10s Damage stack.
        if (this.passives.some(p => p.type === "Boiling Blood") && enemy.statuses && enemy.statuses.some(s => s.type === 'burn')) {
            if (!this.boilingBloodStacks) this.boilingBloodStacks = [];
            this.boilingBloodStacks.push(10);
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, `BOILING x${this.boilingBloodStacks.length}`, "#e67e22"));
        }

        // Kars (Light Pillar), Blinding: a kill made while lit blinds everything around the body.
        if (this.shiningActive && this.passives.some(p => p.type === "Blinding") && gameEngine) {
            gameEngine.enemies.forEach(o => {
                if (o.active && Math.hypot(o.x - enemy.x, o.y - enemy.y) <= 50) o.applyStatus({ type: 'blinded', duration: 1.5 }, this);
            });
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: enemy.x, y: enemy.y, size: 50, color: 'rgba(249,231,159,0.6)', duration: 0.4 }));
        }

        // Diego "Left Eye", a bleeding enemy dying in range grants an independent 10s stack.
        if (this.passives.some(p => p.type === "Left Eye") && enemy.statuses && enemy.statuses.some(s => s.type === 'bleed')) {
            if (Math.hypot(enemy.x - this.x, enemy.y - this.y) <= this.getStats().rng) {
                if (!this.leftEyeStacks) this.leftEyeStacks = [];
                this.leftEyeStacks.push(10);
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, `LEFT EYE x${this.leftEyeStacks.length}`, "#27ae60"));
            }
        }

        // Yoruichi (Shunkō/Raijū), Lighting Reactions: kill within 2s of an enemy entering range → -35% SPA for 15s
        if (this.passives.some(p => p.type === 'Lighting Reactions') && this.enemyRangeEntry) {
            const entered = this.enemyRangeEntry.get(enemy.id);
            if (entered && (Date.now() - entered) <= 2000) {
                this.lightingReactUntil = Date.now() + 15000;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "LIGHTNING! -35% SPA", "#f1c40f"));
            }
        }

        // Dabura VS Mahoraga (Clash), Brawl Between Divine Beings: permanent +2.5% Dmg per enemy
        // killed by this unit while afflicted with Divine Bleed.
        if (this.db.name === "Dabura VS Mahoraga (Clash)" && enemy.statuses.some(s => s.type === 'divine_bleed')) {
            this.divineBleedKillStacks = Math.min(DIVINE_BRAWL_MAX_STACKS, (this.divineBleedKillStacks || 0) + 1);
        }

        // Megumi (Culling), Max Elephant: on kill, Slow all enemies in range
        if (this.passives.some(p => p.type === "Max Elephant")) {
            const mRng = this.getStats().rng;
            gameEngine.enemies.forEach(en => {
                if (en.active && Math.hypot(en.x - this.x, en.y - this.y) <= mRng) en.applyStatus({ type: 'slow', value: 0.30, duration: 2.5 }, this);
            });
        }

        // Pochita, Fallen Hero Of Hell: first kill of each enemy type this match → +50% Dmg permanently
        if (this.hasPetPassive('fallen_hero') && enemy.type && !this.petKilledTypes.has(enemy.type)) {
            this.petKilledTypes.add(enemy.type);
            this.petDmgPerm = (this.petDmgPerm || 1) * 1.5;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "NEW PREY! +50%", "#e74c3c"));
        }

        // Ichigo (Dual Blade), "I will save our Society!": each kill stacks +20% Dmg for 10s (refreshes; cap 15 = +300%)
        if (this.passives.some(p => p.type === "I will save our Society!")) {
            this.ichigoKillStacks = Math.min(15, (this.ichigoKillStacks || 0) + 1);
            this.ichigoKillTimer = 10;
        }

        // Mini Curry, Greatest Shooter Of All Time: far-half kill stacks +10% Dmg; near-half kill resets it
        if (this.hasPetPassive('goat_shooter')) {
            const dist = Math.hypot(enemy.x - this.x, enemy.y - this.y);
            if (dist > this.getStats().rng / 2) {
                this.curryGoatStacks = Math.min(CURRY_GOAT_MAX_STACKS, (this.curryGoatStacks || 0) + 1);
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, `GOAT x${this.curryGoatStacks}`, "#f1c40f"));
            } else if (this.curryGoatStacks > 0) {
                this.curryGoatStacks = 0;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "GOAT RESET", "#888"));
            }
        }

        // Mahito's Transfigured Human Summoning
        if ((this.passives.some(p => p.type.includes('Transfigured Human'))) && !this.trueSoulActive) {
            const trans = enemy.statuses.find(s => s.type === 'transfiguration');
            if (trans && trans.stacks >= 2) {
                const stats = this.getStats();
                let hp, color, radius;
                
                // Check for Soul Multiplicity first (4+ stacks)
                if (this.passives.some(p => p.type.includes('Soul Multiplicity')) && trans.stacks >= 4) {
                    hp = stats.dmg * 2.5;
                    color = "#6c5ce7"; // Darker purple
                    radius = 15;
                } else { // Normal Transfigured Human (2+ stacks)
                    hp = stats.dmg * 1.5;
                    color = "#a29bfe"; // Lighter purple
                    radius = 10;
                }

                if (gameEngine.paths) {
                    const canReawaken = this.passives.some(p => p.type === "Soul Reawakening");
                    gameEngine.paths.forEach(path => {
                        const endIdx = path.length - 1;
                        const ps = new PathSummon(path, endIdx, hp, hp, color, this.id, radius);
                        ps.reawaken = canReawaken;
                        gameEngine.pathSummons.push(ps);
                    });
                }
            }
        }
        
        // 20. Six Eyes & 23. You can't seem to keep up..!, summons actual Red/Blue Orb towers near
        // Gojo (one of each max). They do nothing until BOTH are within his range, then they delete
        // themselves and cast a Hollow Purple nuke.
        if (this.db.name === "Gojo (Strongest)") {
            if (Math.random() < 0.01) {
                this.spawnGojoOrb();
                this.triggerGojoTaunt();
            }
            // The pairing/nuke check runs in update() (with a short delay so both orbs are visible).
        }

        if (this.hasEquip(110)) {
            const chance = this.db.name === "Gojo (Strongest)" ? 1.0 : 0.15;
            if (Math.random() < chance) { 
                const type = Math.random() < 0.5 ? 'red' : 'blue'; 
                // Orbs are DMG/Tick Traps now, so they live with the traps rather than the effects.
                if (!gameEngine.traps) gameEngine.traps = [];
                gameEngine.traps.push(new SixEyesOrb(enemy.x, enemy.y, type, this));
            }
        }
        
        if (this.traitEffects.includes('bloodlust')) this.bloodlustStacks++;
        if (this.passives.some(p => p.type === 'Motivation') && this.motivationStacks < 10) this.motivationStacks++;

        // Egg Sucker Logic
        if (this.passives.some(p => p.type === "Egg Sucker")) {
            const stats = this.getStats();
            if (Math.hypot(enemy.x - this.x, enemy.y - this.y) <= stats.rng) {
                this.eggSuckerDmg = Math.min(0.9, this.eggSuckerDmg + 0.005);
                this.eggSuckerRng = Math.min(1.2, this.eggSuckerRng + 0.01);
            }
        }
    }

    onWaveStart(wave) {
        if (this.traitEffects.includes('hogyoku') || this.passives.some(p => p.type === 'Evolution' || p.type === 'Perfect Evolution')) {
            this.hogyokuWave++;
        }
    }

    /* How fast this unit fills its SPIN bar. Every source that feeds the bar, passive regen,
       Tusk's "Chumimin!", "Honto ni honto ni..", multiplies by this, so one passive scales
       all of them instead of each site needing its own copy of the maths. */
    spinGainMult() {
        let mult = this.barGainMult();                               // Hyper Trait "Khan"
        if (this.herbalTeaActive) mult *= 1.20;                      // Herbal Tea Time
        if (this.overuseTimer > 0) mult *= 0.75;                     // Overuse
        // "That Old Horse...", the faster he rides, the faster the Spin builds.
        if (this.passives.some(p => p.type === '"That Old Horse..."')) {
            const hs = this.getStats().horseSpeed || 0;
            mult *= (1 + 0.05 * Math.floor(hs / 50));
        }
        return mult;
    }

    getPassiveValue(type) {
        const p = this.passives.find(x => x.type === type);
        if (!p) return 0;
        let val = p.value || 0;
        let mult = 1;
        getPurchasedUpgrades(this.db, this.level, this.pathLevels).forEach(u => {
            if (u.effects && u.effects.passive_val) mult = u.effects.passive_val;
        });
        return val * mult;
    }
    
    draw(ctx) {
        ctx.save();
        /* Unit art is ~200-300px drawn into a ~36px circle. Nearest-neighbour downscaling made that
           look jagged, and worse the further browser zoom drifted from 100%, so let it filter. */
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // Every radius below is scaled by the unit's SIZE, so one stat resizes the whole token.
        const sz = Math.max(0.25, this.sizeMult || 1);
        const R_BODY = 20 * sz, R_IMG = 18 * sz, R_AURA = 24 * sz;

        // Fully Ascended (5★): pulsing aura, gold, or red once Ascension+ is maxed (10/10 red stars)
        if ((this.sourceUnit.stars || 0) >= 5) {
            const maxedRed = (this.sourceUnit.redStars || 0) >= 10;
            const auraRgb = maxedRed ? "231, 76, 60" : "245, 166, 35";
            const auraHex = maxedRed ? "#e74c3c" : "#f5a623";
            const pulse = 0.5 + 0.5 * Math.sin((Date.now() % 1600) / 1600 * Math.PI * 2);
            ctx.save();
            ctx.beginPath();
            ctx.arc(this.x, this.y, R_AURA + pulse * 4, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${auraRgb}, ${0.45 + pulse * 0.45})`;
            ctx.lineWidth = 2.5;
            ctx.shadowColor = auraHex;
            ctx.shadowBlur = 12 + pulse * 10;
            ctx.stroke();
            ctx.restore();
        }

        ctx.beginPath();
        ctx.arc(this.x, this.y, R_BODY, 0, Math.PI * 2);
        ctx.fillStyle = "#222";
        ctx.fill();

        ctx.strokeStyle = RARITY_COLORS[this.db.rarity] || "#fff";
        ctx.lineWidth = 3;
        ctx.stroke();

        // Image Logic with Skin + mastered-path form support
        let finalImageSrc = getUnitDisplayImage(this);
        const drawIconFallback = () => {
            ctx.font = `${Math.round(24 * sz)}px sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "#fff";
            ctx.fillText(sIcon(this.db), this.x, this.y + 2);
        };
        if (finalImageSrc) {
            const img = getUnitImage(finalImageSrc);
            if (img.complete && img.naturalHeight !== 0) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(this.x, this.y, R_IMG, 0, Math.PI * 2); // Clip to circle
                ctx.clip();
                ctx.drawImage(img, this.x - R_IMG, this.y - R_IMG, R_IMG * 2, R_IMG * 2);
                ctx.restore();
            } else {
                drawIconFallback();
            }
        } else {
            drawIconFallback();
        }

        if (this.level > 0) {
            /* Star and level are one centred label. Drawing them as two centred strings put the
               number on top of the star, so the level was unreadable. */
            ctx.fillStyle = "#ffd700";
            ctx.font = "bold 12px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.lineWidth = 3;
            ctx.strokeStyle = "rgba(0,0,0,0.75)";
            const label = this.level > 1 ? `⭐ ${this.level}` : "⭐";
            ctx.strokeText(label, this.x, this.y - R_BODY - 7);
            ctx.fillText(label, this.x, this.y - R_BODY - 7);
        }

        if (this.hollowMaskReady) {
            ctx.fillStyle = "#ff0000";
            ctx.beginPath();
            ctx.arc(this.x + R_BODY * 0.75, this.y - R_BODY * 0.75, 5, 0, Math.PI*2);
            ctx.fill();
        }

        ctx.font = "18px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        this.buffVisuals.forEach(p => {
            ctx.globalAlpha = p.life / p.maxLife;
            ctx.fillText(p.icon, p.x, p.y);
        });
        ctx.restore();
        
        // Gojo High Bar UI
        if (this.db.name === "Gojo (Strongest)") {
            const barWidth = 40;
            const barHeight = 5;
            const yOffset = 25; // Place it below the unit
            
            // Background
            ctx.fillStyle = "rgba(0,0,0,0.5)";
            ctx.fillRect(this.x - barWidth / 2, this.y + yOffset, barWidth, barHeight);
            
            // Fill
            const fillPercent = this.gojoHighBar / 100;
            ctx.fillStyle = this.gojoHighBarDrain ? "#e74c3c" : "#3498db"; // Red when draining, blue when charging
            ctx.fillRect(this.x - barWidth / 2, this.y + yOffset, barWidth * fillPercent, barHeight);
            
            // Border
            ctx.strokeStyle = "rgba(255,255,255,0.5)";
            ctx.lineWidth = 1;
            ctx.strokeRect(this.x - barWidth / 2, this.y + yOffset, barWidth, barHeight);
        }

        this.drawStunMark(ctx);
    }

    /* A stunned unit used to look exactly like a working one, so a stun-locked tower read as a
       tower that simply wasn't worth anything. It now wears a spinning dashed ring and says how
       long it has left; Ulquiorra charging his own Reiatsu gets his own word for it, because that
       stun is his idea. */
    drawStunMark(ctx) {
        if (!this.isStunned) return;
        const sz = Math.max(0.25, this.sizeMult || 1);
        const r = 24 * sz;
        const charging = !!this.hollowCharging;
        const col = charging ? '#8e44ad' : '#f1c40f';
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate((Date.now() % 2000) / 2000 * Math.PI * 2);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.font = (11 * sz) + "px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(charging ? "🌑" : "💫", this.x, this.y - r - 7 * sz);
        const left = Math.max(0, this.stunTimer || 0);
        if (!charging && left > 0.1) {
            ctx.font = "bold " + (9 * sz) + "px sans-serif";
            ctx.fillStyle = col;
            ctx.fillText(left.toFixed(1) + "s", this.x + 15 * sz, this.y - r - 7 * sz);
        }
        ctx.restore();
    }

    drawSelection(ctx) {
        const stats = this.getStats();

        ctx.save();
        ctx.beginPath();
        ctx.arc(this.x, this.y, stats.rng, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();

        // 3 Pointer pet: draw inner (near, 0.5x) and outer (far, 2x) half-range rings
        if (this.hasPetPassive('3_pointer')) {
            {
                const halfRng = stats.rng / 2;
                // Near half, blue tint (0.5x damage)
                ctx.save();
                ctx.beginPath();
                ctx.arc(this.x, this.y, halfRng, 0, Math.PI * 2);
                ctx.fillStyle = "rgba(59, 130, 246, 0.08)";
                ctx.fill();
                ctx.strokeStyle = "rgba(59, 130, 246, 0.7)";
                ctx.setLineDash([4, 4]);
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ctx.restore();
                // Far half ring, red tint (2x damage), shown as annulus
                ctx.save();
                ctx.beginPath();
                ctx.arc(this.x, this.y, stats.rng, 0, Math.PI * 2);
                ctx.arc(this.x, this.y, halfRng, 0, Math.PI * 2, true);
                ctx.fillStyle = "rgba(239, 68, 68, 0.08)";
                ctx.fill();
                ctx.strokeStyle = "rgba(239, 68, 68, 0.7)";
                ctx.setLineDash([4, 4]);
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.arc(this.x, this.y, stats.rng, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
        }

        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle || 0);

        const range = stats.rng;
        const val = stats.aoeVal; 

        ctx.fillStyle = "rgba(255, 0, 0, 0.2)"; 
        ctx.strokeStyle = "rgba(255, 0, 0, 0.6)";
        ctx.lineWidth = 2;

        if (stats.aoeType === 'Line') {
            ctx.beginPath();
            ctx.rect(0, -val / 2, range, val);
            ctx.fill();
            ctx.stroke();
        } 
        else if (stats.aoeType === 'Cone') {
            const halfAngle = (val / 2) * (Math.PI / 180); 
            ctx.beginPath();
            ctx.moveTo(0, 0); 
            ctx.arc(0, 0, range, -halfAngle, halfAngle); 
            ctx.lineTo(0, 0); 
            ctx.fill();
            ctx.stroke();
        } 
        else if (stats.aoeType === 'Circle') {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(range, 0);
            ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
            ctx.setLineDash([2, 2]);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(range, 0, val, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(231, 76, 60, 0.4)"; 
            ctx.fill();
            ctx.setLineDash([]);
            ctx.strokeStyle = "rgba(231, 76, 60, 0.8)";
            ctx.stroke();
        }
        else if (stats.aoeType === 'Full') {
            ctx.beginPath();
            ctx.arc(0, 0, range, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(255, 0, 0, 0.1)";
            ctx.fill();
        }
        
        ctx.restore();
    }

    /* ---------- BINDING VOWS (toggleable contracts) ---------- */
    hasVow(id) { return (this.activeVows || []).includes(id); }
    // Is any bound vow carrying this behavioural flag? (noExternalBuffs / sealAbilities / shatterOnLeak)
    hasVowFlag(flag) {
        return (this.activeVows || []).some(id => {
            const v = BINDING_VOWS.find(x => x.id === id);
            return v && v.flag === flag;
        });
    }
    // Bind or release a vow. Returns true if the state actually changed.
    toggleVow(id) {
        const vow = BINDING_VOWS.find(v => v.id === id);
        if (!vow) return false;
        if (!this.activeVows) this.activeVows = [];

        if (this.hasVow(id)) {                       // --- RELEASE ---
            this.activeVows = this.activeVows.filter(v => v !== id);
            this.bindingVowStacks = this.activeVows.length;
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, `${vow.name} RELEASED`, '#95a5a6'));
            showNotification(`Vow released: ${vow.name}.`, 'info');
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            return true;
        }

        if (this.activeVows.length >= MAX_BINDING_VOWS) {
            showNotification(`You can only hold ${MAX_BINDING_VOWS} vows at once.`, 'error');
            return false;
        }

        // Sacrifice is paid up front, pick an ally to shatter, then the vow binds.
        if (vow.requiresSacrifice) {
            showNotification("Select an ally to shatter to bind this vow...", 'info');
            gameEngine.targetingAbilityCallback = (targetUnit) => {
                if (targetUnit.id === this.id) return showNotification("Cannot shatter self!", 'error');
                if (targetUnit.isClone || targetUnit.db.isSummonOnly) return showNotification("Cannot use Binding Vow on clones or summons.", 'error');
                /* A proper shatter rather than quietly dropping the unit from the array, so every
                   "when a unit is shattered" hook fires (this is how "G-gyro..?" was being missed).
                   If the field refuses the sacrifice, no vow is bound. */
                if (!targetUnit.shatter()) return showNotification("That unit cannot be shattered right now.", 'error');
                if (gameEngine.selectedUnit === targetUnit) { gameEngine.selectedUnit = null; gameEngine.hideUnitControl(); }
                gameEngine.renderSlots();
                this.activeVows.push(vow.id);
                this.bindingVowStacks = this.activeVows.length;
                playAbilityCutscene("Binding Vow", "Celestial", this);
                showNotification(`Vow bound: ${vow.name}.`, 'success');
                if (typeof renderVowModal === 'function') renderVowModal();
            };
            gameEngine.hideUnitControl();
            return true;
        }

        this.activeVows.push(vow.id);                // --- BIND ---
        this.bindingVowStacks = this.activeVows.length;
        gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 70, color: '#8e44ad', duration: 0.6 }));
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, `${vow.name} BOUND`, '#8e44ad'));
        showNotification(`Vow bound: ${vow.name}.`, 'success');
        if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
        return true;
    }

    // Current tier in a path (by name or index), handy for bespoke path-conditional passive logic.
    getPathTier(ref) {
        const idx = resolvePathIndex(this.db, ref);
        return idx < 0 ? 0 : (this.pathLevels[idx] || 0);
    }
    isPathMastered(ref) {
        const idx = resolvePathIndex(this.db, ref);
        if (idx < 0) return false;
        return (this.pathLevels[idx] || 0) >= this.db.upgradePaths[idx].upgrades.length;
    }

    // Add any passives whose `requiresPath` requirement is now met. Only ever ADDS, never rebuilds
    // the array, so runtime-removed or runtime-mutated passives are preserved.
    /* ================= OBTAINED PASSIVES =================
       A passive this unit did NOT start the match with: unlocked by buying into an upgrade path,
       handed over by another unit's ability (the Stone Mask's [Vampiric]), or awakened by one of
       its own. They are marked `obtained` so the passive menu can list them in their own section
       instead of quietly mixing them into the unit's printed kit. */
    grantPassive(def, opts = {}) {
        if (!def || !def.type) return false;
        if (this.passives.some(p => p.type === def.type)) return false;
        this.passives.push({ ...JSON.parse(JSON.stringify(def)), obtained: true, obtainedFrom: opts.from || null });
        if (gameEngine) {
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 78, `+ ${def.type}`, opts.color || '#f1c40f'));
        }
        if (opts.notify !== false) showNotification(`${sName(this.db)} obtained: ${sText(this.db, def.type)}!`, 'success');
        if (gameEngine && gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
        return true;
    }

    /* COPYING A PASSIVE (Dec 13, groundwork, nothing calls it yet). Takes one passive by name from
       a unit's DB entry (`fromDbId`, so a shared name brings the right version) and lists it under
       Obtained Passives. Only names on COPYABLE_PASSIVES are allowed unless `force` is set.
       `replace` (the default) drops whatever this unit copied before, for copiers that only ever
       hold one thing at a time. */
    copyPassive(name, fromDbId, opts = {}) {
        if (!opts.force && !isPassiveCopyable(name)) return false;
        const src = UNITS_DB.find(d => d.id === fromDbId);
        const def = src && (src.passives || []).find(p => p.type === name);
        if (!def) return false;
        if (opts.replace !== false) this.clearCopiedPassives();
        const ok = this.grantPassive(def, { from: 'Copied from ' + src.name, notify: opts.notify, color: opts.color || '#9b59b6' });
        if (ok) this.passives[this.passives.length - 1].copied = true;
        return ok;
    }
    clearCopiedPassives() {
        const had = this.passives.length;
        this.passives = this.passives.filter(p => !p.copied);
        if (had !== this.passives.length && gameEngine && gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
    }
    copiedPassives() { return this.passives.filter(p => p.copied); }

    syncPathPassives() {
        if (!isMultiPath(this.db) || !this.db.passives) return;
        this.db.passives.forEach(def => {
            if (!def.requiresPath || def.requiresMode) return;
            if (!isPassiveUnlocked(this.db, this.pathLevels, def)) return;
            this.grantPassive(def, { from: 'Upgrade Path' });
        });
    }

    // pathIdx is only used by multi-path units; single-path units ignore it entirely.
    upgrade(pathIdx = null) {
        if (this.isClone) {
            if (!this.autoUpgrade) showNotification("Clones cannot be upgraded manually!", "error");
            return;
        }
        // Units flagged noUpgrade (Gojo's Red/Blue Orbs) can never be upgraded.
        if (this.db.noUpgrade) {
            if (!this.autoUpgrade) showNotification(`${sName(this.db)} cannot be upgraded.`, "error");
            return;
        }

        // --- MULTI-PATH branch ---
        if (isMultiPath(this.db)) {
            // Auto-upgrade (and any pathless call) picks the cheapest legal path so it still works.
            if (pathIdx == null) {
                let best = null, bestCost = Infinity;
                this.db.upgradePaths.forEach((p, i) => {
                    if (!pathRuleAllows(this.db, this.pathLevels, i)) return;
                    const up = getNextPathUpgrade(this.db, this.pathLevels, i);
                    if (up && up.cost < bestCost) { bestCost = up.cost; best = i; }
                });
                if (best == null) { if (!this.autoUpgrade) showNotification("Max Level!", "info"); return; }
                pathIdx = best;
            }

            const path = this.db.upgradePaths[pathIdx];
            const next = getNextPathUpgrade(this.db, this.pathLevels, pathIdx);
            if (!next) { if (!this.autoUpgrade) showNotification(`${path.name} is fully mastered!`, "info"); return; }
            if (!pathRuleAllows(this.db, this.pathLevels, pathIdx)) {
                if (!this.autoUpgrade) showNotification(`${path.name} is locked, you've already committed to your other paths.`, "error");
                return;
            }

            let cost = next.cost;
            if (this.sourceUnit.trait === 'Fortunate') cost = Math.floor(cost * 0.75);
            cost = Math.floor(cost * traitCostMult(this.sourceUnit));
            if (gameEngine.money < cost) { if (!this.autoUpgrade) showNotification("Not enough money to upgrade!", "error"); return; }

            gameEngine.money -= cost;
            this.pathLevels[pathIdx]++;
            this.level = this.pathLevels.reduce((a, b) => a + b, 0); // keep the linear total in sync
            this.syncPathPassives(); // unlock any passives gated behind this path/tier
            gameEngine.createParticleBurst(this.x, this.y, 5, '⭐', path.color || '#f1c40f');
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, `${path.icon || '⭐'} ${path.name} ${this.pathLevels[pathIdx]}`, path.color || '#f1c40f'));

            // Mastering a path is a form change, celebrate it (the unit's art swaps via getUnitDisplayImage).
            if (this.pathLevels[pathIdx] >= path.upgrades.length) {
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 90, color: path.color || '#f1c40f', duration: 0.8 }));
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 62, `${path.name.toUpperCase()} MASTERED!`, path.color || '#f1c40f'));
                showNotification(`${sName(this.db)} has mastered the ${sText(this.db, path.name)} path!`, 'success');
            }

            // Urahara "Sales" pays out on any upgrade, mirror the single-path branch.
            gameEngine.units.forEach(u => {
                if (u.active && u.passives.some(p => p.type === 'Sales')) {
                    gameEngine.money += 275;
                    gameEngine.visualEffects.push(new DamageNumber(u.x, u.y - 30, "+$275", "#2ecc71"));
                }
            });

            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
            gameEngine.updateHUD();
            return;
        }

        const upgrades = this.db.upgrades || UPGRADE_PATH_DEFAULT;
        if (upgrades[this.level]) {
            let cost = upgrades[this.level].cost;

            if (this.sourceUnit.trait === 'Fortunate') {
                cost = Math.floor(cost * 0.75);
            }
            cost = Math.floor(cost * traitCostMult(this.sourceUnit));

            if (gameEngine.money >= cost) {
                gameEngine.money -= cost;
                this.level++;
                gameEngine.createParticleBurst(this.x, this.y, 5, '⭐', '#f1c40f');

                // If this is an original unit, level up its clones
                if (!this.isClone) {
                    gameEngine.units.forEach(u => {
                        if (u.isClone && u.summonerId === this.id) {
                            u.level = this.level;
                        }
                    });
                }

                // Reiatsu Dragon, Spiritual Entity: all sibling dragons share one upgrade count
                if (this.passives.some(p => p.type === 'Spiritual Entity')) {
                    gameEngine.units.forEach(u => {
                        if (u !== this && u.active && u.summonerId === this.summonerId && u.passives.some(p => p.type === 'Spiritual Entity')) {
                            u.level = this.level;
                        }
                    });
                }

                // Urahara (Shop Keeper), "Sales": each placed Urahara pays out $275 per upgrade (any unit)
                gameEngine.units.forEach(u => {
                    if (u.active && u.passives.some(p => p.type === 'Sales')) {
                        gameEngine.money += 275;
                        gameEngine.visualEffects.push(new DamageNumber(u.x, u.y - 30, "+$275", "#2ecc71"));
                    }
                });

                if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
                gameEngine.updateHUD();
            } else {
                if (!this.autoUpgrade) showNotification("Not enough money to upgrade!", "error");
            }
        } else {
            if (!this.autoUpgrade) showNotification("Max Level!", "info");
        }
    }

    toggleAutoUpgrade() {
        this.autoUpgrade = !this.autoUpgrade;
        if (gameEngine.selectedUnit === this) {
            gameEngine.updateUnitControl(this);
        }
    }

    getSellValue() {
        if (this.isClone) return 0; // Clones sell for $0
        
        if (this.hasEquip(105)) {
            return Math.floor((this.db.cost * 3) * 0.5);
        }

        const total = this.db.cost + getUpgradeCostSpent(this.db, this.level, this.pathLevels);
        return Math.floor(total * 0.5);
    }

    /* A true SHATTER: no payout, the unit is banned from replacement, and every "when a unit is
       shattered" reaction on the field fires (Johnny's "G-gyro..?", Ichigo's crown, Pochita, the
       Naoya line...). Anything that destroys a unit should come through here rather than flipping
       `active` itself, or none of those hooks ever see it. Returns true if the unit actually left,
       false if something refused (The Will to Protect, Rika, a still-human Ichigo). */
    shatter() {
        if (!this.active) return false;
        this._shatterOutcome = null;
        this.sell(true);
        // A resurrected unit is still standing, but the shatter DID happen, so anything that needed
        // one (a Binding Vow's sacrifice, say) still gets it.
        return this._shatterOutcome === 'shattered' || this._shatterOutcome === 'resurrected';
    }

    /* ================= RESURRECTION =================
       A unit that is (or would have been) SHATTERED comes straight back instead, with every bar,
       stack, boost and summon it had, as if it never left. Anything can grant it:
           unit.grantResurrection('restriction_zero')                  unlimited, until revoked
           unit.grantResurrection('final_bow', { charges: 1, label: "Final Bow",
                                                 onResurrect: u => { ...teleport it away... } })
       It only answers a SHATTER; selling a unit for money is a choice, not a death. Everything that
       reacts to a shatter still fires, because it technically happened. Only the unit's own exit is
       skipped: being removed and banned, leaving a replacement behind, and taking its summons with it. */
    grantResurrection(id, opts = {}) {
        this.resurrections = (this.resurrections || []).filter(r => r.id !== id);
        this.resurrections.push({
            id,
            charges: opts.charges == null ? Infinity : opts.charges,
            label: opts.label || null,
            onResurrect: opts.onResurrect || null
        });
    }
    revokeResurrection(id) {
        if (this.resurrections) this.resurrections = this.resurrections.filter(r => r.id !== id);
    }
    nextResurrection() {
        return (this.resurrections || []).find(r => r.charges > 0) || null;
    }
    resurrect(r) {
        if (r.charges !== Infinity) r.charges--;
        this._shatterOutcome = 'resurrected';
        this.active = true;   // whatever removed it (a summoner's cleanup, say) is undone
        if (gameEngine) {
            // Something may have banned it on the way (Mahoraga's Totality does); it's back, so it's not.
            gameEngine.bannedUnits = (gameEngine.bannedUnits || []).filter(uid => uid !== this.sourceUnit.uid);
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 70, color: 'rgba(241,196,15,0.6)', duration: 0.7 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "♻️ RESURRECTED", "#f1c40f"));
        }
        showNotification(`${sName(this.db)} was shattered... and resurrected${r.label ? `, ${r.label}` : ''}!`, 'success');
        if (typeof r.onResurrect === 'function') {
            try { r.onResurrect(this); } catch (err) { console.warn('onResurrect failed', err); }
        }
        if (gameEngine) {
            gameEngine.renderSlots();
            gameEngine.updateHUD();
            if (gameEngine.selectedUnit === this) gameEngine.showUnitControl(this);
        }
    }

    sell(forceZero = false) {
        if (!this.db) {
            this.active = false;
            return;
        }

        /* A unit that's already banned by the time it's removed was SHATTERED by whoever banned it:
           the self-shatter abilities (Culling Games, MBA, True Soul, Rage, Will to Fight) ban first
           and remove second. Count it as the shatter it is, so it pays nothing and every shatter
           reaction fires. It used to be treated as a sale, paying out and skipping them. */
        if (!forceZero && gameEngine && (gameEngine.bannedUnits || []).includes(this.sourceUnit.uid)) forceZero = true;
        // Christmas Mansion, Fragile: every sale is a shatter. Clones and summons share their owner's
        // uid, so shattering one would ban the owner; they leave the old way.
        if (!forceZero && gameEngine && gameEngine.manorCount && gameEngine.manorCount('fragile') && !this.isClone && !this.db.isSummonOnly) forceZero = true;

        // Ichigo (Hero), The Will to Protect: he will not leave, and nothing beside him can be shattered.
        if (this.passives.some(p => p.type === "The Will to Protect")) {
            showNotification("The Will to Protect, Ichigo will not leave the field.", 'error');
            return;
        }
        if (forceZero && gameEngine && gameEngine.units && gameEngine.units.some(u => u.active && u.id !== this.id &&
            u.passives.some(p => p.type === "The Will to Protect") && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng)) {
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "PROTECTED", "#f1c40f"));
            return;
        }
        // Ichigo (Hero), the crown: trying to remove him before he has turned only turns him.
        if (!this.vastolorde && this.passives.some(p => p.type === VASTOLORDE_PASSIVE)) {
            this.becomeVastolorde(forceZero ? "he was shattered" : "he was sold");
            return;
        }
        // ...and any other unit leaving is his cue as well.
        notifyVastolordeAllies(this, forceZero ? "an ally was shattered" : "an ally was sold");

        // Yhwach, "A Sealed King": pressing Sell always shatters this unit instead (no payout,
        // banned from replacement), the intended way to proc its other shatter-gated passives.
        if (!forceZero && this.passives.some(p => p.type === "A Sealed King")) forceZero = true;

        // Hyper Trait "Unique": there is only ever one of it. Removing it by ANY means shatters it.
        if (!forceZero && this.hasHyperEffect('hyper_unique')) {
            forceZero = true;
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "ONE OF A KIND", "#e74c3c"));
        }

        // Aizen VS Yhwach, Incompatible Absorption: selling counts as shattering, and on shatter it
        // leaves a Yhwach (Soul King) in its place inheriting all of its traits, pets, and equipment.
        const absorbs = this.passives.some(p => p.type === "Incompatible Absorption");
        if (absorbs) forceZero = true;

        // RESURRECTION, decided now that it's certain whether this is a shatter. Every reaction below
        // still fires; only this unit's own exit is skipped (see resurrect()).
        const resurrection = forceZero ? this.nextResurrection() : null;

        if (absorbs && !resurrection) {
            const traits = getTraitNames(this.sourceUnit);
            const src = { dbId: 148, uid: 'absorb_' + Math.random().toString(36).slice(2), level: this.level, grade: 'S', trait: traits[0] || null, stars: 0, fusionTraits: traits };
            const newYh = new Unit(this.x, this.y, src, -1);
            const equipIds = (this.fusionEquipIds && this.fusionEquipIds.length) ? this.fusionEquipIds.slice() : (this.equipmentId != null ? [this.equipmentId] : []);
            if (equipIds.length) {
                newYh.fusionEquipIds = equipIds;
                newYh.equipmentId = equipIds[0];
                newYh.equipData = EQUIPMENT_DB.find(e => e.id === equipIds[0]) || null;
                newYh.fusionEquipData = equipIds.map(id => EQUIPMENT_DB.find(e => e.id === id)).filter(Boolean);
                equipIds.forEach(eid => newYh.applyEquipmentInit(eid));
            }
            const petIds = (this.getPets ? this.getPets() : []).map(p => p.id);
            if (petIds.length) newYh.fusionPetIds = petIds;
            gameEngine.units.push(newYh);
            if (typeof newYh.onPlace === 'function') newYh.onPlace();
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 60, color: 'rgba(93,173,226,0.6)', duration: 0.6 }));
            showNotification("Incompatible Absorption, Yhwach (Soul King) remains!", 'success');
        }

        /* Ralsei (Prince), Pile of Fluff: all that is left of him. It is not a summon (a summon
           would vanish with its summoner, which is exactly who just left), it is a tower in its own
           right, tagged with whose pile it is so it can be cleared when he comes back. */
        if (forceZero && !resurrection && this.passives.some(p => p.type === 'Pile of Fluff')) {
            const src = { dbId: 197, uid: 'fluff_' + Math.random().toString(36).slice(2), level: 0, grade: 'S', trait: null, stars: 0 };
            const fluff = new Unit(this.x, this.y, src, -1);
            fluff.fluffOwnerUid = this.sourceUnit.uid;
            gameEngine.units.push(fluff);
            if (typeof fluff.onPlace === 'function') fluff.onPlace();
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "🧶 ...fluff.", "#2ecc71"));
        }

        // Naoya (Top Speed), "Damn... You..!": on shatter, leave a Naoya (Vengeful) in its place,
        // inheriting all Traits, Items, and Equipment. (Mirrors Incompatible Absorption.)
        if (forceZero && !resurrection && this.db.name === "Naoya (Top Speed)") {
            const traits = getTraitNames(this.sourceUnit);
            const src = { dbId: 162, uid: 'naoya_v_' + Math.random().toString(36).slice(2), level: this.level, grade: this.sourceUnit.grade || 'S', trait: traits[0] || null, stars: this.sourceUnit.stars || 0, fusionTraits: traits };
            const newNaoya = new Unit(this.x, this.y, src, -1);
            const equipIds = (this.fusionEquipIds && this.fusionEquipIds.length) ? this.fusionEquipIds.slice() : (this.equipmentId != null ? [this.equipmentId] : []);
            if (equipIds.length) {
                newNaoya.fusionEquipIds = equipIds;
                newNaoya.equipmentId = equipIds[0];
                newNaoya.equipData = EQUIPMENT_DB.find(e => e.id === equipIds[0]) || null;
                newNaoya.fusionEquipData = equipIds.map(id => EQUIPMENT_DB.find(e => e.id === id)).filter(Boolean);
                equipIds.forEach(eid => newNaoya.applyEquipmentInit(eid));
            }
            const petIds = (this.getPets ? this.getPets() : []).map(p => p.id);
            if (petIds.length) newNaoya.fusionPetIds = petIds;
            gameEngine.units.push(newNaoya);
            if (typeof newNaoya.onPlace === 'function') newNaoya.onPlace();
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 60, color: 'rgba(192,57,43,0.6)', duration: 0.6 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 45, "DAMN... YOU..!", "#c0392b"));
            showNotification("Naoya returns, Vengeful!", 'error');
        }

        /* ALUCARD, Restriction Level One: there is no selling him, only shattering him. Level
           Zero suspends it, and while Level Zero is up his resurrection catches the shatter. */
        if (!forceZero && !this.levelZero && this.passives.some(p => p.type === 'Restriction Level One')) {
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "RESTRICTION LEVEL ONE", "#8b0000"));
            this.sell(true);
            return;
        }

        /* KUROURUSHI, "I LOVE THE TASTE OF IRON!!" An ally coming off the board beside him is
           the best thing that can happen to him. */
        if (gameEngine && gameEngine.units) {
            gameEngine.units.forEach(k => {
                if (!k.active || k.id === this.id || !k.db.swarmingBar) return;
                if (Math.hypot(k.x - this.x, k.y - this.y) > k.getStats(true).rng) return;
                k.gainSwarm(KURO.swarmOnSacrifice);
                gameEngine.visualEffects.push(new DamageNumber(k.x, k.y - 44, "I LOVE THE TASTE OF IRON!!", "#badc58"));
            });
        }

        /* ALUCARD, Worthy Sacrifice. Anything that leaves the field near him is worth souls,
           whoever it belonged to and however it went. */
        if (gameEngine && gameEngine.units) {
            gameEngine.units.forEach(a => {
                if (!a.active || a.id === this.id || !a.db.soulBar) return;
                if (!a.passives.some(p => p.type === 'Worthy Sacrifice')) return;
                if (Math.hypot(a.x - this.x, a.y - this.y) > a.getStats(true).rng) return;
                a.souls = Math.min(ALUCARD.soulMax, (a.souls || 0) + ALUCARD.soulOnSacrifice);
                gameEngine.visualEffects.push(new DamageNumber(a.x, a.y - 44, "+" + formatNum(ALUCARD.soulOnSacrifice) + " SOUL", "#8b0000"));
            });
        }

        /* JUNPEI, Betrayal. Shattering him is how you get the other one. */
        if (forceZero && this.passives.some(p => p.type === 'Betrayal') && gameEngine) {
            const src = { dbId: 219, uid: 'junpei_t_' + Math.random().toString(36).slice(2), level: this.level, grade: this.sourceUnit.grade || 'S', trait: null, stars: 0 };
            const t = new Unit(this.x, this.y, src, -1);
            gameEngine.units.push(t);
            if (typeof t.onPlace === 'function') t.onPlace();
            gameEngine.visualEffects.push(new VisualEffect('circle', { x: this.x, y: this.y, size: 55, color: 'rgba(142,68,173,0.55)', duration: 0.6 }));
            gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 46, "BETRAYAL", "#8e44ad"));
        }

        /* ULTRON, True Adamantium Shell: the first attempt to take him off the board is refused,
           and that is the same single charge the shatter path uses, so taking it here revokes it
           there. A shatter is answered by the resurrection instead (see grantResurrection). */
        if (!forceZero && !this._shellSpent && this.passives.some(p => p.type === 'True Adamantium Shell')) {
            this._shellSpent = true;
            this.revokeResurrection('adamantium_shell');
            if (gameEngine) gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 50, "ADAMANTIUM", "#c0392b"));
            showNotification("True Adamantium Shell, Ultron refuses to leave. It will not hold a second time.", 'error');
            return;
        }

        // A machine leaving by any other route still pays Recycling out.
        if (this.db.isSummonOnly) notifySummonBroke(this);

        // Special Grade Spirit (Rika), cannot be sold, shattered, or destroyed by outside means.
        // Her legitimate removal (Yuta gone) sets active=false directly, so this never strands her.
        if (this.passives.some(p => p.type === "Special Grade Spirit")) {
            if (!forceZero) showNotification("Rika cannot be sold, Special Grade Spirit.", 'error');
            return;
        }

        // Pochita, Keep on Dreaming: nearby allies with the pet gain +20% Dmg permanently whenever a unit is shattered
        if (gameEngine && gameEngine.units) {
            gameEngine.units.forEach(ally => {
                if (ally.id !== this.id && ally.active && ally.hasPetPassive('keep_on_dreaming') && Math.hypot(ally.x - this.x, ally.y - this.y) <= ally.getStats().rng) {
                    ally.petDmgPerm = (ally.petDmgPerm || 1) * 1.2;
                    gameEngine.visualEffects.push(new DamageNumber(ally.x, ally.y - 40, "KEEP DREAMING +20%", "#e67e22"));
                }
            });
        }

        // Ichigo, "Save... The Soul Society.": a shattered Bleach-tag unit grants nearby holders +45% Dmg permanently
        if (gameEngine && gameEngine.units && this.db.tags && this.db.tags.includes("Bleach")) {
            gameEngine.units.forEach(ally => {
                if (ally.id !== this.id && ally.active && ally.passives.some(p => p.type === "Save... The Soul Society.") && Math.hypot(ally.x - this.x, ally.y - this.y) <= ally.getStats().rng) {
                    ally.permDmgBoost = (ally.permDmgBoost || 1) * 1.45;
                    gameEngine.visualEffects.push(new DamageNumber(ally.x, ally.y - 40, "SAVE THE SOCIETY +45%", "#3498db"));
                }
            });
        }

        // Johnny "Arigato, Gyro...", any ally shattering anywhere feeds him permanently.
        if (forceZero && gameEngine && gameEngine.units) {
            const wasBallBreaker = this.db.name === "Gyro (Ball Breaker)";
            if (wasBallBreaker) gameEngine.gyroBallBreakerShattered = true;
            gameEngine.units.forEach(j => {
                if (!j.active || j.id === this.id) return;
                if (!j.passives.some(p => p.type === '"Arigato, Gyro..."')) return;
                const mult = wasBallBreaker ? 2 : 1;
                j.arigatoDmg = (j.arigatoDmg || 1) * (1 + 0.50 * mult);
                j.spinMax = (j.spinMax || 0) + 50 * mult;
                gameEngine.visualEffects.push(new DamageNumber(j.x, j.y - 52, wasBallBreaker ? "ARIGATO, GYRO..." : "ARIGATO...", "#d4af37"));
            });
        }

        /* "G-gyro..?" is the quest hook: LOSING Gyro (Ball Breaker) near Johnny, sold or shattered.
           Johnny is a Horse Rider and rarely stands still, so the range check accepts either where
           he is right now or the spot he was placed on, otherwise a lap in progress could quietly
           eat the trigger. */
        if (this.db.name === "Gyro (Ball Breaker)" && gameEngine && gameEngine.units) {
            gameEngine.units.forEach(j => {
                if (!j.active || !j.passives.some(p => p.type === '"G-gyro..?"')) return;
                const rng = j.getStats().rng;
                const near = Math.hypot(j.x - this.x, j.y - this.y) <= rng
                    || (j.homeX != null && Math.hypot(j.homeX - this.x, j.homeY - this.y) <= rng);
                if (!near) return;
                j.ggyroTriggered = true;
                if (typeof trackQuestProgress === 'function') trackQuestProgress('GGYRO', {});
                gameEngine.visualEffects.push(new DamageNumber(j.x, j.y - 60, "G-gyro..?", "#e74c3c"));
            });
        }

        // Naoya line, react to an ALLY being shattered in range (true shatters only)
        if (forceZero && gameEngine && gameEngine.units) {
            gameEngine.units.forEach(ally => {
                if (ally.id === this.id || !ally.active) return;
                if (Math.hypot(ally.x - this.x, ally.y - this.y) > ally.getStats().rng) return;
                // Naoya (Top Speed), "Have You No Human Heart?": permanent -20% SPA
                if (ally.db.name === "Naoya (Top Speed)") {
                    ally.humanHeartStacks = (ally.humanHeartStacks || 0) + 1;
                    gameEngine.visualEffects.push(new DamageNumber(ally.x, ally.y - 40, "NO HUMAN HEART? -20% SPA", "#9b59b6"));
                }
                // Naoya (Vengeful), "I'M A CURSE.": +1 Mach
                if (ally.db.name === "Naoya (Vengeful)") {
                    ally.machStacks = Math.min(3, (ally.machStacks || 0) + 1);
                    ally.machDecayTimer = 0;
                    gameEngine.visualEffects.push(new DamageNumber(ally.x, ally.y - 40, "I'M A CURSE! +1 MACH", "#c0392b"));
                }
            });
        }

        // Sukuna Shatter -> Enrage Yuji
        if (this.db.name === "Sukuna (Heian)") {
             gameEngine.units.forEach(u => {
                 if (u.db.name === "Yuji (Modulo)" && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng) {
                     u.yujiBerserk = true;
                     u.yujiBerserkTimer = 60; // 60s instead of 25s, doesn't shatter
                     showNotification("The King has fallen... Yuji is enraged!", "error");
                     playAbilityCutscene("Enraged", "Celestial", u);
                 }
             });
        }

        // Prevent selling Gojo (Sealed) manually
        if (!forceZero && this.passives.some(p => p.type === 'Immovable Object')) {
            showNotification("This unit cannot be sold naturally!", "error");
            return; 
        }

        // Choso Wing King Death Buff
        if (this.db.name.includes("Choso") && this.wingKingActive) {
            gameEngine.units.forEach(ally => {
                if (ally.db && ally.db.tags && ally.db.tags.includes("Jujutsu Kaisen") && !ally.db.name.includes("Sukuna")) {
                    ally.permDmgBoost = (ally.permDmgBoost || 1) + (ally.db.name.includes("Yuji") ? 0.60 : 0.40);
                }
            });
        }
        
        // Kashimo Electrical Discharge
        if (this.db.name.includes("Kashimo") && this.passives.some(p => p.type === "Electrical Discharge")) {
            const stats = this.getStats(true);
            gameEngine.enemies.forEach(e => {
                if (Math.hypot(e.x - this.x, e.y - this.y) <= stats.rng) {
                    e.applyStatus({type: 'stun', duration: 5}, this);
                    e.takeDamage(stats.dmg * 2, this, {color: '#f1c40f'});
                }
            });
            gameEngine.units.forEach(ally => {
                if (ally.id !== this.id) ally.tempSpaMod = (ally.tempSpaMod || 1) * 0.75; // -25% SPA
            });
        }

        // Gojo The Sukuna Raid, only on shatter, not a normal sell
        if (forceZero && this.db.name === "Gojo (Strongest)") {
            const raidUnits = [73, 84, 80]; // Kashimo MBA, Maki FRR, Yuta True Love
            raidUnits.forEach(id => {
                if (!gameEngine.units.some(u => u.db && u.db.id === id)) {
                    // Prefer a copy that's actually on your team, passing its real slot index means
                    // it arrives fully kitted (its own Equipment, Pet and Skin), instead of the
                    // empty-handed slotIndex -1 summon it used to be.
                    const teamSlot = player.team.findIndex(uid => {
                        const inv = uid && player.inventory.find(x => x.uid === uid);
                        return inv && inv.dbId === id;
                    });
                    const source = teamSlot !== -1
                        ? player.inventory.find(x => x.uid === player.team[teamSlot])
                        : player.inventory.find(inv => inv.dbId === id);
                    if (source) {
                        const spot = gameEngine.findClosestValidPlacement(this.x, this.y);
                        if (spot) {
                            const newUnit = new Unit(spot.x, spot.y, source, teamSlot);
                            gameEngine.units.push(newUnit);
                            newUnit.onPlace();
                        }
                    }
                }
            });
        }

        // Yhwach, "My King.": if Yhwach is shattered with a Haschwalth partner tagged, that partner
        // permanently gains 50% of Yhwach's Damage and Range (flat), and is freed to attack on its own.
        if (forceZero && this.passives.some(p => p.type === '"My King."') && this.haschwalthTargetId != null) {
            const partner = gameEngine.units.find(u => u.id === this.haschwalthTargetId);
            if (partner) {
                const myStats = this.getStats();
                partner.myKingFlatDmgBonus = (partner.myKingFlatDmgBonus || 0) + myStats.dmg * 0.5;
                partner.myKingFlatRngBonus = (partner.myKingFlatRngBonus || 0) + myStats.rng * 0.5;
                partner.haschwalthControllerId = null;
                showNotification(`"My King.", ${sName(partner.db)} inherits Yhwach's power!`, 'success');
            }
        }

        // Yhwach (Soul King), All-Knowing: when an ally shatters in its range, nuke all enemies in range
        if (forceZero && gameEngine && gameEngine.units) {
            gameEngine.units.forEach(u => {
                if (u.id !== this.id && u.active && u.passives.some(p => p.type === 'All-Knowing') && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng) {
                    const uStats = u.getStats();
                    gameEngine.enemies.forEach(e => {
                        if (e.active && Math.hypot(e.x - u.x, e.y - u.y) <= uStats.rng) e.takeDamage(uStats.dmg * 3.0, u, { color: '#f1c40f' });
                    });
                    gameEngine.visualEffects.push(new DamageNumber(u.x, u.y - 50, "ALL-KNOWING!", "#f1c40f"));
                }
            });
        }

        // Maki's Mai Sold Check
        if (this.db.name.includes("Mai Zen'in")) {
            gameEngine.units.forEach(ally => {
                if (ally.db && ally.db.name.includes("Maki") && ally.id === this.summonerId) {
                    ally.maiSold = true;
                    showNotification("Mai sold! Maki unlocked Arsenal.", "info");
                }
            });
        }

        // Gojo Taunt on Ally Shatter
        gameEngine.units.forEach(ally => {
            if (ally.active && ally.db && ally.db.name === "Gojo (Strongest)" && Math.hypot(ally.x - this.x, ally.y - this.y) <= ally.getStats(true).rng) {
                // Taunt on Shatter
                ally.gojoTauntStacks++;
                gameEngine.visualEffects.push(new DamageNumber(ally.x, ally.y - 40, "TAUNT", "#8e44ad"));
                
                // 2. Sorry Amanai & 26. Don't go soft on me now (FIXED - MOVED INSIDE LOOP)
                ally.gojoHighBar = Math.min(100, ally.gojoHighBar + (forceZero ? 50 : 10));
                ally.triggerGojoTaunt();
            }
        });


        // Immediate cleanup of all units that claim THIS unit as their creator (not if it's coming back)
        if (!resurrection) gameEngine.units.forEach(u => {
            if (u.summonerId === this.id) {
                u.active = false;
                u.sell(true); // Recursive call to kill grandchildren without giving money
            }
        });

        if (gameEngine && gameEngine.units) {
            const isFinalSacrifice = gameEngine.units.length === 2;

            gameEngine.units.forEach(u => {
                 if (!u.db) return; // General safety for this loop
                // Meruem Logic: Aura Absorption / Will to Fight
                if (u.id !== this.id && u.db.name.includes("Meruem") && u.db.rarity === "Celestial") {
                    if (Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats(true).rng) {
                        const myStats = this.getStats(true);
                        
                        if (forceZero) {
                            if (!u.willToFightActive) {
                                u.willToFightActive = true;
                                showNotification("Meruem Enraged! Will to Fight Active!", "error");
                                playAbilityCutscene("WILL TO FIGHT", "Celestial");
                            }
                        } else {
                            // Normal Sell -> Absorb
                            u.absorptionDmg += (myStats.dmg * 0.50);
                            u.absorptionRng += (myStats.rng * 0.25);
                            u.absorptionSpaReduction += 1; // Used in formula: spa * 0.85 ^ stacks
                            
                            showNotification("Meruem absorbed aura!", "success");
                            gameEngine.visualEffects.push(new VisualEffect('circle', { x: u.x, y: u.y, size: 40, color: "#8e44ad", duration: 1.0 }));
                        }
                    }
                }

                // Mahoraga Totality Logic
                if (u.id !== this.id && u.passives.some(p => p.type === 'Totality')) {
                    const dist = Math.hypot(u.x - this.x, u.y - this.y);
                    
                    if (dist <= u.getStats(true).rng || isFinalSacrifice) {
                        const myStats = this.getStats(true);
                        u.totalityDmg += myStats.dmg;
                        u.totalityRng += myStats.rng;
                        
                        if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
                        gameEngine.bannedUnits.push(this.sourceUnit.uid);
                        gameEngine.visualEffects.push(new VisualEffect('circle', { x: u.x, y: u.y, size: 40, color: "#06b2d4", duration: 1.0 }));
                        
                        if (isFinalSacrifice) {
                            u.isTotalEntity = true; 
                            
                            if (!u.mahoragaAdaptationType) {
                                u.mahoragaAdaptationType = 'Physical';
                                u.mahoragaStacks = u.db.name.includes("Modulo") ? 16 : 8; 
                                u.passives = u.passives.filter(p => p.type !== 'Any And All Phenomena');
                            }

                            showNotification("DIVINE GENERAL MAHORAGA: TOTALITY", 'success');
                            playAbilityCutscene("TOTALITY", "Celestial");
                        } else {
                            showNotification("Totality empowers Mahoraga!", 'info');
                        }
                    }
                }
            });
        }
        
        if (resurrection) { this.resurrect(resurrection); return; }
        this._shatterOutcome = forceZero ? 'shattered' : 'sold';

        if (!forceZero && !this.isClone) {
            gameEngine.money += this.getSellValue();
            gameEngine.createParticleBurst(this.x, this.y, 8, '$', '#2ecc71');
            if (typeof unlockAchievement === 'function') unlockAchievement('gen_first_sell');
        } else if (forceZero) {
            if (!gameEngine.bannedUnits) gameEngine.bannedUnits =[];
            if (!gameEngine.bannedUnits.includes(this.sourceUnit.uid)) {
                gameEngine.bannedUnits.push(this.sourceUnit.uid);
            }
        }
        
        this.active = false;
        gameEngine.selectedUnit = null;
        gameEngine.hideUnitControl();
        gameEngine.updateHUD();
        gameEngine.renderSlots(); 
    }

    onPlace() {
        if (!this.db) {
            console.error("onPlace called for unit with no DB", this);
            return;
        }

        // Noelle, "What are we doing??": she drifts over to whoever is closest before settling.
        if (this.passives.some(p => p.type === '"What are we doing??"')) this.wanderPending = true;

        // Kris, Dark World Fighter: the party's whole kit comes out of this one zone.
        if (this.passives.some(p => p.type === 'Dark World Fighter') && gameEngine) {
            gameEngine.openDarkFountain(this);
        }

        // Aizen (TYBW), Perfect Evolution: instantly max the Hogyoku wave counter on placement
        // (getStats caps the Evolution boost at 40 waves, so 40 = fully evolved with no waiting).
        if (this.passives.some(p => p.type === 'Perfect Evolution')) this.hogyokuWave = 40;

        // Yhwach (Soul King), All-Powerful: whenever an ally is placed in range, gain +25% Dmg for 20s (stacking)
        if (gameEngine && gameEngine.units) {
            gameEngine.units.forEach(u => {
                if (u.id !== this.id && u.active && u.passives.some(p => p.type === 'All-Powerful') && Math.hypot(u.x - this.x, u.y - this.y) <= u.getStats().rng) {
                    u.allPowerfulStacks = (u.allPowerfulStacks || 0) + 1;
                    u.allPowerfulTimer = 20;
                }
            });
        }

        // Mini Mahoraga, "I summon..!": if a Megumi unit is in range on placement, shatter it and gain +50% Dmg permanently
        if (this.hasPetPassive('i_summon') && this.db.name.includes("Mahoraga")) {
            const megumi = gameEngine.units.find(u => u.active && u.id !== this.id && u.db.name.includes("Megumi") && Math.hypot(u.x - this.x, u.y - this.y) <= this.getStats().rng);
            if (megumi) {
                megumi.sell(true);
                this.petDmgPerm = (this.petDmgPerm || 1) * 1.5;
                gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "I SUMMON..! +50%", "#8e44ad"));
                showNotification("Mahoraga consumed Megumi! +50% DMG", "success");
            }
        }

        // Maki summons Mai
        if (this.db.name.includes("Maki")) {
            const spot = gameEngine.findClosestValidPlacement(this.x, this.y);
            if (spot) {
                const maiSource = { ...this.sourceUnit, dbId: 76, uid: `summoned_${this.id}` };
                const maiUnit = new Unit(spot.x, spot.y, maiSource, -1, { level: this.level, summonerId: this.id });
                maiUnit.inheritLoadoutFrom(this);
                gameEngine.units.push(maiUnit);
            }
        }

        // Gojo 'The Higher-Ups' & 'You're the challenger here..!'
        if (this.db.name === "Gojo (Strongest)") {
            let farmsDestroyed = 0;
            gameEngine.units.forEach(u => {
                if (u.passives.some(p => p.type.includes("Farm") || p.type.includes("Krusty Krab"))) {
                    u.sell(true);
                    farmsDestroyed++;
                }
            });
            if (farmsDestroyed > 0) {
                this.permDmgBoost = (this.permDmgBoost || 1) + (0.20 * farmsDestroyed);
                showNotification(`Gojo shattered ${farmsDestroyed} farms! +${farmsDestroyed * 20}% DMG`, "success");
            }
            
            gameEngine.enemies.forEach(e => e.takeDamage(this.db.stats.dmg * 5, this, {color: '#8e44ad'}));
            this.triggerGojoTaunt();
        }

        // Kashimo Placed - Sukuna trigger
        if (this.db.name === "Kashimo (Mythical Beast Amber)") {
            gameEngine.units.forEach(u => {
                if (u.db.name === "Sukuna (Heian)" && u.abilityCooldowns["'Dodge this...'"] <= 0) {
                    u.useAbility("'Dodge this...'");
                }
            });
        }

        // Sukuna (Heian) summons Uraume on placement if conditions are met
        if (this.db.name === "Sukuna (Heian)" && this.hasEquip(118)) { // Kamutoke ID
            const selfIndex = gameEngine.units.indexOf(this);
            if (selfIndex > -1) gameEngine.units.splice(selfIndex, 1);

            const spot = gameEngine.findClosestValidPlacement(this.x, this.y);
            
            gameEngine.units.push(this);

            if (spot) {
                const uraumeSource = {
                    ...this.sourceUnit,
                    dbId: 56, 
                    uid: `summoned_${this.id}`
                };
                const uraumeUnit = new Unit(spot.x, spot.y, uraumeSource, -1, { level: this.level, summonerId: this.id });
                uraumeUnit.inheritLoadoutFrom(this);
                gameEngine.units.push(uraumeUnit);
                uraumeUnit.onPlace();
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: spot.x, y: spot.y, size: 30, color: "#3498db", duration: 0.5 }));
            } else {
                const fallbackX = this.x + 20;
                const fallbackY = this.y + 20;
                 const uraumeSource = {
                    ...this.sourceUnit,
                    dbId: 56,
                    uid: `summoned_${this.id}`
                };
                const uraumeUnit = new Unit(fallbackX, fallbackY, uraumeSource, -1, { level: this.level, summonerId: this.id });
                uraumeUnit.inheritLoadoutFrom(this);
                gameEngine.units.push(uraumeUnit);
            }
        }

        // Yuta summons Rika
        if (this.passives.some(p => p.type === "'Come forth... Rika..!'")) {
            const rikaId = this.db.name === "Yuta (True Love)" ? 81 : 79;
            
            const selfIndex = gameEngine.units.indexOf(this);
            if (selfIndex > -1) gameEngine.units.splice(selfIndex, 1);
            const spot = gameEngine.findClosestValidPlacement(this.x, this.y);
            gameEngine.units.push(this);

            if (spot) {
                const rikaSource = { ...this.sourceUnit, dbId: rikaId, uid: `summoned_${this.id}` };
                const rikaUnit = new Unit(spot.x, spot.y, rikaSource, -1, { level: this.level, summonerId: this.id });
                rikaUnit.inheritLoadoutFrom(this);
                this.rikaRef = rikaUnit;
                rikaUnit.yutaRef = this;
                gameEngine.units.push(rikaUnit);
                gameEngine.visualEffects.push(new VisualEffect('circle', { x: spot.x, y: spot.y, size: 40, color: "#000", duration: 0.5 }));
            } else {
                const fallbackX = this.x + 20;
                const fallbackY = this.y + 20;
                const rikaSource = { ...this.sourceUnit, dbId: rikaId, uid: `summoned_${this.id}` };
                const rikaUnit = new Unit(fallbackX, fallbackY, rikaSource, -1, { level: this.level, summonerId: this.id });
                rikaUnit.inheritLoadoutFrom(this);
                this.rikaRef = rikaUnit;
                rikaUnit.yutaRef = this;
                gameEngine.units.push(rikaUnit);
            }
        }
    }

    triggerGojoTaunt() {
        this.gojoTaunts.push(15); // Lasts 15 seconds
        gameEngine.visualEffects.push(new DamageNumber(this.x, this.y - 40, "TAUNT", "#8e44ad"));
    }

    addBuffVisual(type) {
        if (this.buffVisualTimer > 0) return; // Prevents spamming visuals every frame

        let icon = '?';
        switch (type) {
            case 'idol': icon = '🎵'; break;
            case 'formula': icon = '🍔'; break;
            case 'climber': icon = '🪨'; break;
        }

        const angle = Math.random() * Math.PI * 2;
        const speed = 20 + Math.random() * 20;

        this.buffVisuals.push({
            icon: icon,
            x: this.x + (Math.random() - 0.5) * 10, // Start near the center
            y: this.y + (Math.random() - 0.5) * 10,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 1.0, // 1-second lifetime
            maxLife: 1.0,
        });

        this.buffVisualTimer = 0.3; // Cooldown to spawn another visual
    }
}

/* ================= GLOBAL HOTKEYS ================= */
document.addEventListener('keydown', (e) => {
    // Prevent triggering when typing in search bars or code inputs
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;

    // Backquote opens the dev menu (dev builds only).
    if (e.key === '\u0060' && typeof DEVMODE !== 'undefined' && DEVMODE) { toggleDevPanel(); e.preventDefault(); return; }

    const overlayEl = document.getElementById('minigame-overlay');
    const phoneOpen = overlayEl && overlayEl.style.display === 'flex';
    if (phoneOpen && e.key === 'Escape') { minigameSystem.close(); e.preventDefault(); return; }
    if (phoneOpen && /^[0-9]$/.test(e.key)) {
        const home = document.getElementById('phone-home-apps');
        if (home && home.style.display !== 'none' && !(typeof isInMatch === 'function' && isInMatch())) {
            const idx = e.key === '0' ? 9 : Number(e.key) - 1;
            const app = home.querySelectorAll('.phone-app')[idx];
            if (app) app.click();
            e.preventDefault();
            return;
        }
    }

    // Toggle the phone with 'P'
    if (e.key.toLowerCase() === 'p') {
        const overlay = document.getElementById('minigame-overlay');
        if (overlay.style.display === 'flex') {
            minigameSystem.close();
        } else {
            openPhone();
        }
    }
});

