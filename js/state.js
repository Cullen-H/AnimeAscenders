/* ================= SETTINGS SCHEMA =================
   Every player setting that lives in the Settings screen, in one place. `loadGame()` fills in any
   key an older save is missing from `def`, and `syncSettingsUI()` pushes the saved values back into
   the inputs, so adding a setting is one row here plus one row of HTML. `input` is the element id;
   `kind` says whether it's a checkbox (toggle switch), a <select>, or a range slider. A slider also
   carries min/max, a `fmt` for its readout (an element with id `<input>-val`), and is clamped
   into range on load. */
const SETTINGS_SCHEMA = [
    { key: 'autoPlay',          def: false,        input: 'setting-autoplay',      kind: 'toggle' },
    { key: 'autoSkip',          def: false,        input: 'setting-autoskip',      kind: 'toggle' },
    { key: 'chaosSpawning',     def: true,         input: 'setting-chaos',         kind: 'toggle' },
    { key: 'ghostPlacements',   def: false,        input: 'setting-ghosts',        kind: 'toggle' },
    { key: 'rerollSpeed',       def: '1',          input: 'setting-rerollspeed',   kind: 'select' },
    { key: 'showDamageNumbers', def: true,         input: 'setting-dmgnums',       kind: 'toggle' },
    { key: 'dmgNumberStyle',    def: 'scientific', input: 'setting-dmgstyle',      kind: 'select' },
    { key: 'quickLoader',       def: false,        input: 'setting-quickloader',   kind: 'toggle' },
    { key: 'allowJumpscares',   def: true,         input: 'setting-jumpscares',    kind: 'toggle' },
    { key: 'manorNeverPause',   def: false,        input: 'setting-neverpause',    kind: 'toggle' },
    { key: 'complexBackgrounds', def: true,        input: 'setting-complexbg',     kind: 'toggle' },
    { key: 'uiScale',           def: 1,            input: 'setting-uiscale',       kind: 'slider', min: 0.5, max: 2, fmt: v => v.toFixed(2).replace(/0$/, '') + 'x' }
];

// Clamp a slider setting into its range (old saves, hand-edited saves).
function clampSlider(s, v) {
    v = parseFloat(v);
    if (isNaN(v)) v = s.def;
    return Math.min(s.max, Math.max(s.min, v));
}

// Update a slider's readout without saving, for the input event while it's being dragged.
function previewSlider(key, value) {
    const s = SETTINGS_SCHEMA.find(x => x.key === key);
    const out = s && document.getElementById(s.input + '-val');
    if (out) out.textContent = s.fmt(clampSlider(s, value));
}

// UI Scale zooms the menus (header and screens). The match is left alone: its canvas already
// scales itself to fit the window, and zooming it would move every click off its target.
function applyUiScale() {
    const s = SETTINGS_SCHEMA.find(x => x.key === 'uiScale');
    const v = clampSlider(s, player.settings.uiScale);
    document.documentElement.style.setProperty('--ui-scale', String(v));
}

// Push every saved setting into its input. Safe to call before the settings screen has rendered.
function syncSettingsUI() {
    SETTINGS_SCHEMA.forEach(s => {
        const el = document.getElementById(s.input);
        if (!el) return;
        if (s.kind === 'toggle') el.checked = !!player.settings[s.key];
        else if (s.kind === 'slider') {
            player.settings[s.key] = clampSlider(s, player.settings[s.key]);
            el.min = s.min; el.max = s.max;
            el.value = String(player.settings[s.key]);
            previewSlider(s.key, player.settings[s.key]);
        }
        else el.value = String(player.settings[s.key]);
    });
    applyUiScale();
    // The claim-all button's count depends on which codes this save has already claimed.
    if (typeof refreshClaimAllBtn === 'function') refreshClaimAllBtn();
}

// The one handler every settings input calls. Side effects for settings that change a live match
// live here, so the inline HTML handlers stay one-liners.
function onSettingChange(key, value) {
    player.settings[key] = value;
    if (key === 'ghostPlacements' && !value && typeof gameEngine !== 'undefined' && gameEngine.clearGhosts) {
        gameEngine.clearGhosts();   // switching it off mid-match cancels anything still queued
    }
    if (key === 'rerollSpeed' && typeof setAutoRerollBtn === 'function') setAutoRerollBtn(isAutoRerolling);
    const sch = SETTINGS_SCHEMA.find(x => x.key === key);
    if (sch && sch.kind === 'slider') { player.settings[key] = clampSlider(sch, value); previewSlider(key, value); }
    if (key === 'uiScale') applyUiScale();
    saveGame();
}

let selectedTeamSlot = -1; // -1 means no slot selected

let teamViewMode = 'units'; // 'units' or 'equipment'

let player = {
    gems: 1500,
    rerollShards: 10,
    shards: { Rare: 0, Epic: 0, Legendary: 0, Mythic: 0, Celestial: 0 },
    inventory: [],
    equipmentInventory: [], 
    team: [null, null, null, null, null],
    equipmentTeam: [null, null, null, null, null], 
    skinTeam: [null, null, null, null, null],
    codesClaimed: [],
    settings: { ...Object.fromEntries(SETTINGS_SCHEMA.map(s => [s.key, s.def])), autoRerollStopList: [], defaultSpeed: 1.0, spoilerTags: [] },
    lastSave: Date.now(),
    storyProgress: {},
    raidProgress: {},
    unitPityMap: {},
    equipPityMap: {},
    stagePity: {},
    stageEquipPity: {},
    items: {}, // example: { "dragon_ball_1": 1, "banner_luck_potion": 2 }
    activePotions: [], // example: { id: 'banner_luck', endTime: 123456789 }
    enabledTotems: [], // example: ['dragon_balls_totem']
    petInventory: [],  // array of owned pet ids, no duplicates
    petTeam: [null, null, null, null, null],
    challenge: {
        normal: { map: null, endTime: 0, completed: false },
        daily: { map: null, endTime: 0, completed: false },
        nightmare: { map: null, endTime: 0, completed: false }
    },
    records: { story: {}, raid: {}, infinite: {}, challenge: {}, looping: 0 },
    timeChamber: null, // { mode, mapKey, act, startTime, duration }, the stage currently on auto-play, or null (picker shown)
    loopingRun: null, // Slay-the-Spire-style Looping Rooms run in progress (persists so you can leave & resume)
    achievements: [], // array of unlocked achievement ids (see ACHIEVEMENTS_DB)
    achievementsClaimed: [], // ids whose reward has been collected
    // Permanent discovery log, everything you've EVER owned, even if sold/fused away.
    collection: { units: [], equips: [], pets: [], items: [] },
    collectionClaimed: [], // discovery keys whose reward has been collected (e.g. 'unit_6')
    doodleUnlocked: false,
    kamutokeUnlocked: false, // For Sukuna's equipment
    tutorialDone: false, // Clippy first-launch tutorial seen?
    feedbackPromptSeen: false, // Clippy's one-time feedback-form offer shown?
    minigameScores: {}, // best score per phone minigame, e.g. { flappy: 12 }
    teamPresets: [], // saved teams: { name, team, equipmentTeam, skinTeam, petTeam }
    currencies: { candy: 0 }, // event currencies (see CURRENCIES in main.js); Candy is the Halloween Event's
    shop: { stock: [], refreshTime: 0 }, // Urahara's rotating merchant (refreshes every 2h)
    dailyLogin: { day: 0, lastClaimDate: null }, // 7-day login calendar
    quests: {
        quick: [],
        daily: [],
        ascender: [],
        quickRefreshTime: 0,
        dailyRefreshTime: 0,
    },
    stats: {
        totalGemsEarned: 0,
        totalEnemiesDefeated: 0,
        totalSummons: 0,
        matchesPlayed: 0,
        totalPlaytimeMs: 0,
        unitsPlaced: {} // { [unitDbId]: timesPlaced }
    }
};

function saveGame() {
    try {
        player.lastSave = Date.now();
        localStorage.setItem('AnimeAscendersSave', JSON.stringify(player)); //saves: for testing (animeTD_save_v8) for normal (AnimeAscendersSave)
    } catch (e) {
        console.error("Could not save game:", e);
    }
}

function loadGame() {
    const data = localStorage.getItem('AnimeAscendersSave');
    if (data) {
        const loaded = JSON.parse(data);
        // This line is important. It merges the loaded data over the default new structure.
        player = { ...player, ...loaded };

        
        // Initialize Defaults for old saves
        if (!player.rerollShards) player.rerollShards = 0;
        if (!player.quests) player.quests = { quick: [], daily: [], ascender: [], quickRefreshTime: 0, dailyRefreshTime: 0 };
        if (!player.quests.ascender) player.quests.ascender = [];
        if (!player.shards) player.shards = { Rare: 0, Epic: 0, Legendary: 0, Mythic: 0, Celestial: 0 };
        if (!player.shards.Celestial) player.shards.Celestial = 0;
        if (!player.items) player.items = {};
        if (!player.rerollShards) player.rerollShards = 0;
        if (!player.quests) player.quests = { quick: [], daily: [], quickRefreshTime: 0, dailyRefreshTime: 0 };
        if (!player.shards) player.shards = { Rare: 0, Epic: 0, Legendary: 0, Mythic: 0, Celestial: 0 };
        if (!player.shards.Celestial) player.shards.Celestial = 0;
        if (!player.items) player.items = {};
        if (!player.activePotions) player.activePotions = [];
        if (!player.enabledTotems) player.enabledTotems = [];
        if (!player.stats) player.stats = { totalGemsEarned: 0, totalEnemiesDefeated: 0, totalSummons: 0, matchesPlayed: 0, totalPlaytimeMs: 0, unitsPlaced: {} };
        if (!player.stats.unitsPlaced) player.stats.unitsPlaced = {};
        if (!player.items) player.items = {};
        // Migrate old pets dict to petInventory array
        if (player.pets && !player.petInventory) {
            player.petInventory = Object.keys(player.pets).filter(id => player.pets[id] > 0);
        }
        if (!player.petInventory) player.petInventory = [];
        if (!player.petTeam || player.petTeam.length !== 5) player.petTeam = [null, null, null, null, null];
        // Purge invalid pet ids
        player.petInventory = player.petInventory.filter(id => PETS_DB.some(p => p.id === id));
        player.petTeam = player.petTeam.map(id => (id != null && PETS_DB.some(p => p.id === id)) ? id : null);
        if (player.settings.defaultSpeed === undefined) player.settings.defaultSpeed = 1.0;
        // v1.3.1: the Hyper Trait "Warlard" was a typo for "Warlord". Rename it on every unit that rolled it.
        const RENAMED_TRAITS = { Warlard: 'Warlord' };
        const fixTrait = t => (t && RENAMED_TRAITS[t]) || t;
        (player.inventory || []).forEach(u => {
            if (u.trait) u.trait = fixTrait(u.trait);
            if (Array.isArray(u.traits)) u.traits = u.traits.map(fixTrait);
            if (Array.isArray(u.fusionTraits)) u.fusionTraits = u.fusionTraits.map(fixTrait);
        });

        // Initialize Settings robustly
        if (!player.settings) player.settings = { autoPlay: false, autoSkip: false, showDamageNumbers: true, autoRerollStopList: [] };
        // Any setting this save predates gets its default (v1.4 added Chaos Spawning, Ghost
        // Placements, Reroll Speed, Damage Number style, Quick Loader and Jumpscares).
        SETTINGS_SCHEMA.forEach(sc => { if (player.settings[sc.key] === undefined) player.settings[sc.key] = sc.def; });
        if (!Array.isArray(player.settings.autoRerollStopList)) player.settings.autoRerollStopList = [];
        // Carry the stop list through the Warlard→Warlord rename and drop any trait that no longer
        // exists, otherwise a stale entry sits in the list matching nothing forever.
        player.settings.autoRerollStopList = [...new Set(player.settings.autoRerollStopList.map(fixTrait).filter(t => TRAITS[t]))];
        // [SPOILERS!], series/arc tags the player has chosen to censor. Empty means nothing is hidden.
        if (!Array.isArray(player.settings.spoilerTags)) player.settings.spoilerTags = [];
        
        // Initialize Banner-Specific Pity
        if (!player.unitPityMap) player.unitPityMap = {};
        if (!player.equipPityMap) player.equipPityMap = {};

        BANNERS.forEach(b => {
            if (player.unitPityMap[b.name] === undefined) player.unitPityMap[b.name] = 0;
        });
        EQUIPMENT_BANNERS.forEach(b => {
            if (player.equipPityMap[b.name] === undefined) player.equipPityMap[b.name] = 0;
        });

        if (!player.storyProgress) player.storyProgress = {};
        if (!player.raidProgress) player.raidProgress = {};
        if (!player.stagePity) player.stagePity = {};
        if (!player.stageEquipPity) player.stageEquipPity = {};

        // --- ROBUST CHALLENGE STRUCTURE PATCH ---
        if (!player.challenge || !player.challenge.normal) {
            player.challenge = {
                normal: { map: null, endTime: 0, completed: false },
                daily: { map: null, endTime: 0, completed: false },
                nightmare: { map: null, endTime: 0, completed: false }
            };
        } else {
            // Also patch if the sub-object exists but 'completed' is missing
            if (player.challenge.normal.completed === undefined) {
                player.challenge.normal.completed = false;
            }
            if (player.challenge.daily.completed === undefined) {
                player.challenge.daily.completed = false;
            }
            if (!player.challenge.nightmare) {
                player.challenge.nightmare = { map: null, endTime: 0, completed: false };
            }
        }

        // --- ROBUST RECORDS STRUCTURE PATCH ---
        if (!Array.isArray(player.recentPulls)) player.recentPulls = []; // summon screen's "last 10 pulls" strip
        if (!Array.isArray(player.teamPresets)) player.teamPresets = []; // Team screen presets (see openTeamPresets)
        if (!player.records) {
            player.records = { story: {}, raid: {}, infinite: {}, challenge: {}, looping: 0 };
        } else {
            if (!player.records.story) player.records.story = {};
            if (!player.records.raid) player.records.raid = {};
            if (!player.records.infinite) player.records.infinite = {};
            if (!player.records.challenge) player.records.challenge = {};
            if (player.records.looping === undefined) player.records.looping = 0;
        }
        if (player.loopingRun === undefined) player.loopingRun = null;
        if (player.timeChamber === undefined) player.timeChamber = null;
        if (player.tutorialDone === undefined) player.tutorialDone = false;
        if (player.feedbackPromptSeen === undefined) player.feedbackPromptSeen = false;
        if (!Array.isArray(player.achievements)) player.achievements = [];
        if (!Array.isArray(player.achievementsClaimed)) player.achievementsClaimed = [];
        if (!player.collection || typeof player.collection !== 'object') player.collection = { units: [], equips: [], pets: [], items: [] };
        ['units', 'equips', 'pets', 'items'].forEach(k => { if (!Array.isArray(player.collection[k])) player.collection[k] = []; });
        if (!Array.isArray(player.collectionClaimed)) player.collectionClaimed = [];
        if (!player.minigameScores || typeof player.minigameScores !== 'object') player.minigameScores = {};
        if (!player.currencies || typeof player.currencies !== 'object') player.currencies = {};
        if (typeof player.currencies.candy !== 'number') player.currencies.candy = 0;
        if (!player.shop || typeof player.shop !== 'object') player.shop = { stock: [], refreshTime: 0 };
        if (!player.dailyLogin || typeof player.dailyLogin !== 'object') player.dailyLogin = { day: 0, lastClaimDate: null };

        // Ensure team array integrity (Units)
        if (!Array.isArray(player.team) || player.team.length !== 5) { 
            const oldTeam = player.team || [];
            player.team = [null, null, null, null, null];
            for(let i = 0; i < Math.min(oldTeam.length, 5); i++) {
                player.team[i] = oldTeam[i];
            }
        }
        
        // Ensure team array integrity (Equipment)
        if (!Array.isArray(player.equipmentTeam) || player.equipmentTeam.length !== 5) {
            player.equipmentTeam = [null, null, null, null, null];
        }

        // Purge equipment that no longer exists in the DB (e.g. removed in an update)
        // so the equipment screen can't crash on a stale id.
        if (Array.isArray(player.equipmentInventory)) {
            player.equipmentInventory = player.equipmentInventory.filter(id => EQUIPMENT_DB.some(e => e.id === id));
        }
        player.equipmentTeam = player.equipmentTeam.map(id => (id != null && EQUIPMENT_DB.some(e => e.id === id)) ? id : null);

        // Ensure team array integrity (Skins)
        if (!Array.isArray(player.skinTeam) || player.skinTeam.length !== 5) {
            player.skinTeam = [null, null, null, null, null];
        }
        
        syncSettingsUI();

        if (typeof updateSpoilerSummary === 'function') updateSpoilerSummary();

    } else {
        // New Game Setup (player object is already correct from the new definition)
        // Start with Krillin and Speedwagon
        const krillin = generateUnit(1);
        const speedwagon = generateUnit(2);
        player.inventory.push(krillin);
        player.inventory.push(speedwagon);
        player.team[0] = krillin.uid;
        player.team[1] = speedwagon.uid;
        
        BANNERS.forEach(b => player.unitPityMap[b.name] = 0);
        EQUIPMENT_BANNERS.forEach(b => player.equipPityMap[b.name] = 0);
        
        syncSettingsUI();
    }
    setupChallenges();
    updateUI();
    checkDoodleUnlock();
    checkSukunaUnlock(); 
}

function hardReset() {
    if (confirm("Are you sure? This will delete all your progress permanently.")) {
        localStorage.removeItem('AnimeAscendersSave');
        window.location.reload();
    }
}