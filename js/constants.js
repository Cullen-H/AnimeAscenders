/* ================= DATA & CONSTANTS ================= */
const TIPS = [
    "Tip: Berserker Armor triples placement cost but maxes out the unit instantly.",
    "Tip: Raids have multiple paths. Make sure to cover them all!",
    "Tip: Status effects like Stun and Freeze are vital for slowing down bosses.",
    "Tip: Use the 'T' key to quickly upgrade your selected unit.",
    "Tip: Challenges offer Spirit Shards needed for Evolution.",
    "Tip: Some units have manual abilities. Click them to activate powerful effects!",
    "Tip: Place units on straight lines to maximize Line AOE damage.",
    "Tip: Selling a unit refunds 50% of the total money spent on it.",
    "Tip: Perhaps try reading or watching some of the source material to understand things in this game.",
    "Tip: Right-click the upgrade button on a placed unit to toggle auto-upgrading!",
    "Tip: Claim the code \'YEAHIREADTHETIPS\' for some sweet sweet rewards.",
    "Tip: Go praise the creator for making such a great game.",
    "Tip: Place a Quincy anywhere to win. This is because nothing gets past their bow!",
    "Tip: Gathering all four residents of Bikini Bottom might attract someone... or something.",
    "Request: Please... Player... save the Anime Ascenders Society..!",
    "Fun Fact: While games may suffer from a lack of good testers... WE are the exception..!",
    "Fun Fact: Once upon a time this game was going to be called \'Perfect Final Stand Again\'",
    "Fun Fact: This game was created on Friday, January 23, 2026, 2:16:43 PM."
];

const MAX_UNIT_LEVEL = 50;
const BASE_EXP_REQ = 150;
const EXP_SCALING = 1.15;

const EXP_REWARDS = {
    'Basic': 1,
    'Resistant': 5, 'Tanky': 5, 'Shielded': 5,
    'Boss': 25,
    'Wandering Boss': 250,
    'Super Shielded': 10, 'Super Tanky': 10,
    'Ultra Shielded': 15, 'Ultra Tanky': 15
};

const FODDER_EXP = {
    "Rare": 15, "Epic": 35, "Legendary": 50, "Mythic": 150, "Celestial": 275
};

const MAPS = {
    'Planet_Namek': {
        name: "Planet Namek",
        acts: 6,
        healthScaling: 0.5, // 1 = Normal, 0.5 = Half HP, 2 = Double HP
        pathColor: '#27ae60',
        path: [{x:-50, y:100}, {x:200, y:100}, {x:200, y:400}, {x:600, y:400}, {x:600, y:200}, {x:900, y:200}, {x:1450, y:200}],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 50, max: 50, chance: 100 }, { type: 'item', id: 'dragon_ball_1', chance: 15, pity: 10, name: "1-Star Ball" }],
            2: [{ name: "Gems", rarity: "Rare", min: 100, max: 100, chance: 100 }, { type: 'item', id: 'dragon_ball_2', chance: 15, pity: 10, name: "2-Star Ball" }],
            3: [{ name: "Gems", rarity: "Rare", min: 150, max: 150, chance: 100 }, { name: "Rare Shard", rarity: "Rare", min: 1, max: 5, chance: 50 }, { type: 'item', id: 'dragon_ball_3', chance: 15, pity: 10, name: "3-Star Ball" }],
            4: [{ name: "Gems", rarity: "Rare", min: 200, max: 200, chance: 100 }, { type: 'item', id: 'dragon_ball_4', chance: 15, pity: 10, name: "4-Star Ball" }],
            5: [{ name: "Gems", rarity: "Rare", min: 250, max: 250, chance: 100 }, { type: 'item', id: 'dragon_ball_5', chance: 15, pity: 10, name: "5-Star Ball" }],
            6: [{ name: "Gems", rarity: "Rare", min: 300, max: 300, chance: 100 }, { name: "Epic Shard", rarity: "Epic", min: 1, max: 2, chance: 25 }, { type: 'item', id: 'dragon_ball_6', chance: 15, pity: 10, name: "6-Star Ball" }]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 1, max: 50, chance: 100 },
            { name: "Spirit Shards", rarity: "Epic", min: 1, max: 10, chance: 15 }
        ]
    },
    'Desert_Village': {
        name: "Desert Village",
        acts: 6,
        healthScaling: 0.75,
        pathColor: '#d35400',
        path: [{x:100, y:-50}, {x:100, y:300}, {x:400, y:300}, {x:400, y:100}, {x:800, y:100}, {x:800, y:500}, {x:1450, y:500}],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 100, max: 100, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 150, max: 150, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 200, max: 200, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 250, max: 250, chance: 100 }],
            5: [{ name: "Gems", rarity: "Rare", min: 300, max: 300, chance: 100 }],
            6: [{ name: "Gems", rarity: "Rare", min: 500, max: 500, chance: 100 }, { name: "Legendary Shard", rarity: "Legendary", min: 1, max: 1, chance: 10 }]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 5, max: 75, chance: 100 },
            { name: "Spirit Shards", rarity: "Epic", min: 2, max: 12, chance: 20 }
        ]
    },
    'Karakura_Town': {
        name: "Karakura Town",
        acts: 6,
        healthScaling: 1.0,
        paths: [[{x:1200, y:-50}, {x:1200, y:200}, {x:500, y:200}, {x:500, y:600}, {x:700, y:600}, {x:700, y:850}], [{x:200, y:850}, {x:200, y:600}, {x:900, y:600}, {x:900, y:200}, {x:700, y:200}, {x:700, y:-50}]],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 150, max: 150, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 200, max: 200, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 250, max: 250, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 300, max: 300, chance: 100 }],
            5: [{ name: "Gems", rarity: "Rare", min: 350, max: 350, chance: 100 }],
            6: [{ name: "Gems", rarity: "Rare", min: 600, max: 600, chance: 100 }, { name: "Mythic Shard", rarity: "Mythic", min: 1, max: 1, chance: 5 }, { type: 'item', id: 'ichigo_happy_skin', chance: 6, pity: 25, name: "Happy Skin" }]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 10, max: 100, chance: 100 },
            { name: "Spirit Shards", rarity: "Legendary", min: 1, max: 5, chance: 10 }
        ]
    },
    'Jujutsu_High': {
        name: "Jujutsu High",
        acts: 6,
        healthScaling: 1.25,
        pathColor: '#4834d4',
        path: [{x: -50, y: 150}, {x: 300, y: 150}, {x: 300, y: 600}, {x: 800, y: 600}, {x: 800, y: 300}, {x: 1100, y: 300}, {x: 1100, y: 700}, {x: 1450, y: 700}],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 200, max: 200, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 250, max: 250, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 300, max: 300, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 350, max: 350, chance: 100 }],
            5: [
                { name: "Gems", rarity: "Rare", min: 400, max: 400, chance: 100 },
                { type: 'item', id: 'sukuna_finger_dormant', chance: 10, pity: 15, name: "Dormant Finger" }
            ],
            6: [
                { name: "Gems", rarity: "Rare", min: 1000, max: 1000, chance: 100 }, 
                { name: "Celestial Shard", rarity: "Celestial", min: 1, max: 1, chance: 2 },
                { type: 'unit', rarity: "Epic", id: 7, chance: 5, pity: 25, name: "Yuji" },
                { type: 'unit', rarity: "Epic", id: 86, chance: 5, pity: 25, name: "Geto" },
            ]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 20, max: 200, chance: 100 },
            { name: "Spirit Shards", rarity: "Mythic", min: 1, max: 3, chance: 5 }
        ]
    },
    'Bikini_Bottom': {
        name: "Bikini Bottom",
        acts: 6,
        healthScaling: 1.5,
        // Example: Waves 1-3 single paths, Wave 4 spawns on path 0 AND 1, Wave 5 spawns on 1 AND 2
        pathSequence: [0, 1, 2, [0, 1], [1, 2], [0, 1, 2]], 
        paths: [
            [{x:-50, y:400}, {x:200, y:400}, {x:200, y:200}, {x:400, y:200}, {x:400, y:600}, {x:600, y:600}, {x:600, y:500}, {x:1000, y:500}, {x:1000, y:300}, {x:1450, y:300}], // Red
            [{x:300, y:850}, {x:300, y:600}, {x:500, y:600}, {x:500, y:400}, {x:300, y:400}, {x:300, y:100}, {x:-50, y:100}], // Green
            [{x:1100, y:-50}, {x:1100, y:300}, {x:900, y:300}, {x:900, y:600}, {x:1100, y:600}, {x:1100, y:850}] // Blue
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 250, max: 250, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 300, max: 300, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 350, max: 350, chance: 100 }, { name: "Legendary Shard", rarity: "Legendary", min: 1, max: 3, chance: 30 }],
            4: [{ name: "Gems", rarity: "Rare", min: 400, max: 400, chance: 100 }],
            5: [
                { name: "Gems", rarity: "Rare", min: 450, max: 450, chance: 100 },
                { type: 'unit', id: 45, chance: 5, pity: 15, name: "Patrick" }
            ],
            6: [
                { name: "Gems", rarity: "Rare", min: 1200, max: 1200, chance: 100 }, 
                { name: "Mythic Shard", rarity: "Mythic", min: 1, max: 1, chance: 10 },
                { type: 'unit', id: 47, chance: 5, pity: 25, name: "Squidward" }
            ]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 25, max: 250, chance: 100 },
            { name: "Spirit Shards", rarity: "Mythic", min: 1, max: 5, chance: 8 }
        ]
    },
    'Karakoram_Mountain': {
        name: "Karakoram Mountain",
        acts: 6,
        healthScaling: 1.75,
        paths: [
            [{x: 1450, y: 400}, {x: 1100, y: 400}, {x: 1100, y: 650}, {x: 400, y: 650}, {x: 400, y: 200}, {x: 900, y: 200}, {x: 900, y: 500}, {x: 550, y: 500}, {x: 550, y: 100}, {x: 200, y: 100}, {x: -50, y: 100}],
            [{x: 800, y: 850}, {x: 800, y: 700}, {x: 1100, y: 700}, {x: 1100, y: 500}, {x: 700, y: 500}, {x: 700, y: 100}, {x: 200, y: 100}, {x: -50, y: 100}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 300, max: 300, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 350, max: 350, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 400, max: 400, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 500, max: 500, chance: 100 }, { name: "Mythic Shard", rarity: "Mythic", min: 1, max: 2, chance: 15 }],
            5: [{ name: "Gems", rarity: "Rare", min: 600, max: 600, chance: 100 }],
            6: [
                { name: "Gems", rarity: "Rare", min: 1500, max: 1500, chance: 100 }, 
                { name: "Celestial Shard", rarity: "Celestial", min: 1, max: 1, chance: 3 },
                { type: 'unit', id: 54, chance: 5, pity: 20, name: "Mori Buntarou" }
            ]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 30, max: 300, chance: 100 },
            { name: "Spirit Shards", rarity: "Celestial", min: 1, max: 1, chance: 2 }
        ]
    },
    'Heavens_Arena': {
        name: "Heaven's Arena",
        acts: 6,
        healthScaling: 2.0,
        pathSequence: [0, 1, [0, 1]],
        paths: [
        [{x: -50, y: 250}, {x: 150, y: 250}, {x: 150, y: 150}, {x: 250, y: 150}, {x: 250, y: 250}, {x: 550, y: 250}, {x: 550, y: 150}, {x: 650, y: 150}, {x: 650, y: 250}, {x: 1450, y: 250}],
        [{x: -50, y: 550}, {x: 150, y: 550}, {x: 150, y: 650}, {x: 250, y: 650}, {x: 250, y: 550}, {x: 550, y: 550}, {x: 550, y: 650}, {x: 650, y: 650}, {x: 650, y: 550}, {x: 1450, y: 550}],
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 350, max: 350, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 400, max: 400, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 450, max: 450, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 550, max: 550, chance: 100 }, { name: "Mythic Shard", rarity: "Mythic", min: 1, max: 3, chance: 20 }],
            5: [
                { name: "Gems", rarity: "Rare", min: 700, max: 700, chance: 100 },
                { type: 'unit', id: 60, chance: 10, pity: 15, name: "Killua" }
            ],
            6: [
                { name: "Gems", rarity: "Rare", min: 2000, max: 2000, chance: 100 },
                { name: "Celestial Shard", rarity: "Celestial", min: 1, max: 1, chance: 4 },
                { type: 'unit', id: 57, chance: 5, pity: 25, name: "Gon" },
                { type: 'item', id: 'netero_heart_skin', chance: 5, pity: 25, name: "Heart Skin" }
            ]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 35, max: 350, chance: 100 },
            { name: "Spirit Shards", rarity: "Celestial", min: 1, max: 2, chance: 3 }
        ]
    },
    'Shinjuku_Showdown': {
        name: "Shinjuku Showdown",
        acts: 6,
        healthScaling: 2.5,
        pathSequence: [0, 1, 2, 3, [0, 2], [1, 3], [0,1,2,3]],
        paths: [
            [{x:-50, y:100}, {x:1450, y:100}],
            [{x:-50, y:300}, {x:1450, y:300}],
            [{x:-50, y:500}, {x:1450, y:500}],
            [{x:-50, y:700}, {x:1450, y:700}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 500, max: 500, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 600, max: 600, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 700, max: 700, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 800, max: 800, chance: 100 }, { type: 'unit', id: 140, chance: 3, pity: 40, name: "Ryu (Granite Blast)" }, { type: 'unit', id: 160, chance: 8, pity: 25, name: "Naoya" }],
            5: [{ name: "Gems", rarity: "Rare", min: 1000, max: 1000, chance: 100 }, { type: 'unit', id: 67, chance: 10, pity: 20, name: "Higaruma" }],
            6: [
                { name: "Gems", rarity: "Rare", min: 2500, max: 2500, chance: 100 }, 
                { name: "Celestial Shard", rarity: "Celestial", min: 1, max: 2, chance: 10 },
                { type: 'unit', id: 74, chance: 2, pity: 50, name: "Gojo (Sealed)" },
                { type: 'item', id: 'prison_realm_shard', chance: 10, pity: 15, name: "Prison Realm Shard" }
            ]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 50, max: 500, chance: 100 },
            { name: "Spirit Shards", rarity: "Celestial", min: 1, max: 3, chance: 5 }
        ]
    },
    'Joestar_Mansion': {
        name: "Joestar Mansion",
        acts: 6,
        healthScaling: 3,
        pathColor: '#28af62',
        paths: [
            [{x:200, y:-25}, {x:200, y:600}, {x:700, y:600}, {x:700, y:300}, {x:900, y:300}, {x:900, y:500}, {x:700, y:500}, {x:-25, y:500}],
            [{x:1200, y:825}, {x:1200, y:200}, {x:900, y:200}, {x:900, y:500}, {x:700, y:500}, {x:700, y:300}, {x:900, y:300}, {x:1425, y:300}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 150, max: 150, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 200, max: 200, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 250, max: 250, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 300, max: 300, chance: 100 }, { type: 'unit', id: 134, chance: 15, pity: 10, name: "Joseph (Young)" }],
            5: [{ name: "Gems", rarity: "Rare", min: 350, max: 350, chance: 100 }, { type: 'unit', id: 181, chance: 12, pity: 14, name: "Stone Pillar" }],
            6: [{ name: "Gems", rarity: "Rare", min: 600, max: 600, chance: 100 }, { name: "Mythic Shard", rarity: "Mythic", min: 1, max: 1, chance: 5 }, { type: 'unit', id: 181, chance: 18, pity: 10, name: "Stone Pillar" }, { type: 'item', id: 'kars_ultimate_being_skin', chance: 5, pity: 30, name: "Ultimate Being Skin" }]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 60, max: 600, chance: 100 },
            { name: "Spirit Shards", rarity: "Legendary", min: 1, max: 5, chance: 10 }
        ]
    },
    'Summer_Beach': {
        name: "Summer Beach",
        acts: 1,
        healthScaling: 0.9,
        pathColor: '#f39c12',
        path: [
            {x: -50,  y: 400},
            {x: 200,  y: 400},
            {x: 200,  y: 200},
            {x: 500,  y: 200},
            {x: 500,  y: 600},
            {x: 800,  y: 600},
            {x: 800,  y: 300},
            {x: 1100, y: 300},
            {x: 1100, y: 550},
            {x: 1450, y: 550}
        ],
        actRewards: {
            1: []
        },
        infiniteRewards: []
    },
    // v1.4 Christmas event map. Two routes that cross through each other's rooms by portal:
    // Path 1 → 6 → 9 → 4 → 7 and Path 2 → 5 → 10 → 3 → 8 (counting from 1). Bigger than the screen,
    // so it scrolls both ways. Event-only: not in MAP_UNLOCK_ORDER, rewards come from EVENTS_DB.
    'Haunted_Manor': {
        name: "Christmas Mansion",
        acts: 1,
        healthScaling: 1.0,
        pathColor: '#6c3483',
        snowy: true,             // Christmas reskin: snow-covered ground (see buildTerrain)
        mapWidth: 2500,
        mapHeight: 1250,
        camera: 'scroll',
        paths: [
            [{x:-50, y:700}, {x:300, y:700}, {x:300, y:300}, {x:900, y:300}],
            [{x:-50, y:700}, {x:300, y:700}, {x:300, y:1025}, {x:900, y:1025}],
            [{x:1000, y:300}, {x:1100, y:300}, {x:1100, y:500}, {x:1600, y:500}, {x:1600, y:200}, {x:1800, y:200}],
            [{x:1000, y:1025}, {x:1100, y:1025}, {x:1100, y:825}, {x:1600, y:825}, {x:1600, y:1125}, {x:1800, y:1125}],
            [{x:500, y:500}, {x:900, y:500}],
            [{x:500, y:800}, {x:900, y:800}],
            [{x:1900, y:200}, {x:2300, y:200}, {x:2300, y:600}, {x:2550, y:600}],
            [{x:1900, y:1125}, {x:2300, y:1125}, {x:2300, y:700}, {x:2550, y:700}],
            [{x:1800, y:500}, {x:2100, y:500}],
            [{x:1800, y:825}, {x:2100, y:825}]
        ],
        portals: [{ from: 0, to: 5 }, { from: 1, to: 4 }, { from: 2, to: 7 }, { from: 3, to: 6 }, { from: 4, to: 9 }, { from: 5, to: 8 }, { from: 8, to: 3 }, { from: 9, to: 2 }],
        actRewards: {
            1: []
        },
        infiniteRewards: []
    },
    'Cape_Canaveral': {
        name: "Cape Canaveral",
        acts: 6,
        healthScaling: 3.5,
        pathColor: '#27ae60',
        paths: [
            [{x:1475, y:100}, {x:300, y:100}, {x:300, y:700}, {x:1475, y:700}],
            [{x:1475, y:200}, {x:200, y:200}, {x:200, y:600}, {x:1475, y:600}],
            [{x:1475, y:300}, {x:100, y:300}, {x:100, y:500}, {x:1475, y:500}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 300, max: 300, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 350, max: 350, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 400, max: 400, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 450, max: 450, chance: 100 }],
            5: [{ name: "Gems", rarity: "Rare", min: 550, max: 550, chance: 100 }, { name: "Legendary Shard", rarity: "Legendary", min: 1, max: 3, chance: 15 }, { type: 'item', id: 'dio_part_6_skin', chance: 6, pity: 25, name: "Part 6 Skin" }],
            6: [
                { name: "Gems", rarity: "Rare", min: 1500, max: 1500, chance: 100 },
                { name: "Mythic Shard", rarity: "Mythic", min: 1, max: 2, chance: 10 }
            ]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 70, max: 700, chance: 100 },
            { name: "Spirit Shards", rarity: "Mythic", min: 1, max: 3, chance: 5 }
        ]
    },
    'Soul_Society': {
        name: "Soul Society",
        acts: 6,
        healthScaling: 4,
        pathColor: '#5b6478',
        paths: [
            [{x:1500, y:200}, {x:100, y:200}, {x:100, y:600}, {x:900, y:600}, {x:900, y:200}, {x:500, y:200}, {x:500, y:600}, {x:1500, y:600}],
            [{x:100, y:-75}, {x:100, y:600}, {x:900, y:600}, {x:900, y:200}, {x:100, y:200}, {x:100, y:850}],
            [{x:-50, y:400}, {x:1450, y:400}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 400, max: 400, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 450, max: 450, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 500, max: 500, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 600, max: 600, chance: 100 }, { type: 'unit', id: 6, chance: 8, pity: 20, name: "Ichigo" }],
            5: [{ name: "Gems", rarity: "Rare", min: 700, max: 700, chance: 100 }, { name: "Mythic Shard", rarity: "Mythic", min: 1, max: 2, chance: 12 }, { type: 'unit', id: 152, chance: 8, pity: 20, name: "Yoruichi (Cat)" }],
            6: [
                { name: "Gems", rarity: "Rare", min: 2000, max: 2000, chance: 100 },
                { name: "Celestial Shard", rarity: "Celestial", min: 1, max: 1, chance: 6 },
                { type: 'item', id: 'soul_candy', chance: 40, pity: 4, name: "Soul Candy" }
            ]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 80, max: 800, chance: 100 },
            { name: "Spirit Shards", rarity: "Celestial", min: 1, max: 3, chance: 4 }
        ]
    },
    // --- JJBA: Steel Ball Run, 5 Acts, one per stage of the race ---
    'Steel_Ball_Run': {
        name: "Steel Ball Run",
        acts: 9,
        healthScaling: 4.5,
        pathColor: '#c98a3d',
        // A winding cross-country route, the horses cut back and forth across the plain.
        paths: [
            [{x:-50, y:120}, {x:320, y:120}, {x:320, y:420}, {x:700, y:420}, {x:700, y:150}, {x:1050, y:150}, {x:1050, y:520}, {x:1450, y:520}],
            [{x:-50, y:680}, {x:250, y:680}, {x:250, y:300}, {x:620, y:300}, {x:620, y:660}, {x:1150, y:660}, {x:1150, y:300}, {x:1450, y:300}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 800, max: 800, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 1000, max: 1000, chance: 100 }, { name: "Legendary Shard", rarity: "Legendary", min: 1, max: 3, chance: 20 }],
            3: [{ name: "Gems", rarity: "Rare", min: 1200, max: 1200, chance: 100 }, { type: 'unit', id: 164, chance: 8, pity: 25, name: "Pocoloco" }],
            4: [{ name: "Gems", rarity: "Rare", min: 1500, max: 1500, chance: 100 }, { name: "Mythic Shard", rarity: "Mythic", min: 1, max: 2, chance: 15 }, { type: 'unit', id: 166, chance: 6, pity: 30, name: "Diego" }, { type: 'unit', id: 168, chance: 6, pity: 30, name: "Gyro" }],
            5: [{ name: "Gems", rarity: "Rare", min: 1800, max: 1800, chance: 100 }, { type: 'unit', id: 164, chance: 12, pity: 20, name: "Pocoloco" }],
            6: [{ name: "Gems", rarity: "Rare", min: 2100, max: 2100, chance: 100 }, { name: "Mythic Shard", rarity: "Mythic", min: 1, max: 3, chance: 20 }, { type: 'unit', id: 170, chance: 6, pity: 30, name: "Johnny" }],
            7: [{ name: "Gems", rarity: "Rare", min: 2400, max: 2400, chance: 100 }, { type: 'unit', id: 168, chance: 10, pity: 22, name: "Gyro" }, { type: 'unit', id: 179, chance: 5, pity: 35, name: "Funny (D4C)" }],
            8: [{ name: "Gems", rarity: "Rare", min: 2800, max: 2800, chance: 100 }, { name: "Celestial Shard", rarity: "Celestial", min: 1, max: 2, chance: 10 }, { type: 'unit', id: 166, chance: 10, pity: 22, name: "Diego" }, { type: 'unit', id: 170, chance: 10, pity: 22, name: "Johnny" }],
            9: [
                { name: "Gems", rarity: "Rare", min: 5000, max: 5000, chance: 100 },
                { name: "Celestial Shard", rarity: "Celestial", min: 2, max: 4, chance: 20 },
                { type: 'unit', id: 168, chance: 15, pity: 15, name: "Gyro" },
                { type: 'unit', id: 179, chance: 12, pity: 18, name: "Funny (D4C)" }
            ]
        },
        infiniteRewards: [
            { name: "Gems", rarity: "Rare", min: 90, max: 900, chance: 100 },
            { name: "Spirit Shards", rarity: "Mythic", min: 1, max: 4, chance: 12 }
        ]
    }
};

/* ================= UNIQUE STAGES =================
   One-off stages built around a single gimmick rather than a wave ladder. Each has its own
   unlock requirement and its own rules; they're launched with mode 'unique'. */
const UNIQUE_STAGES = {
    'SBR_Route': {
        name: "Steel Ball Run Route",
        icon: "🐎",
        gimmick: "THE LONG ROUTE, the entire course is drawn at once and runs far wider than your screen. Drag or use the arrow keys to scroll along it. Enemies here are far stronger than anything in the Story.",
        desc: "The full cross-country race, start to finish. One stage, one very long road.",
        reqStoryMap: 'Steel_Ball_Run',   // must have ALL acts cleared
        mapWidth: 5200,                   // world is ~3.7 screens wide
        healthScaling: 9,
        difficulty: 3.0,
        maxWaves: 30,
        pathColor: '#c98a3d',
        // One continuous serpentine route across the whole 5200px world.
        paths: [[
            {x:-50, y:400}, {x:300, y:400}, {x:300, y:150}, {x:700, y:150}, {x:700, y:640},
            {x:1150, y:640}, {x:1150, y:200}, {x:1600, y:200}, {x:1600, y:600}, {x:2100, y:600},
            {x:2100, y:180}, {x:2600, y:180}, {x:2600, y:660}, {x:3100, y:660}, {x:3100, y:260},
            {x:3600, y:260}, {x:3600, y:620}, {x:4100, y:620}, {x:4100, y:200}, {x:4600, y:200},
            {x:4600, y:450}, {x:5250, y:450}
        ]],
        rewards: [
            { name: "Gems", rarity: "Rare", min: 6000, max: 6000, chance: 100 },
            { name: "Celestial Shard", rarity: "Celestial", min: 2, max: 4, chance: 40 },
            { type: 'unit', id: 164, chance: 25, pity: 8, name: "Pocoloco" },
            { type: 'unit', id: 170, chance: 20, pity: 10, name: "Johnny" },
            { type: 'unit', id: 179, chance: 18, pity: 12, name: "Funny (D4C)" }
        ]
    }
};

const RAID_MAPS = {
    'Destroyed_Karakura': {
        name: "Destroyed Karakura",
        reqStory: "Karakura_Town",
        acts: 6,
        healthScaling: 1.25,
        pathColor: '#8e44ad',
        paths: [
            [{x:1200, y:-50}, {x:1200, y:200}, {x:500, y:200}, {x:500, y:600}, {x:700, y:600}, {x:700, y:850}], 
            [{x:200, y:850}, {x:200, y:600}, {x:900, y:600}, {x:900, y:200}, {x:700, y:200}, {x:700, y:-50}],
            [{x:-50, y:400}, {x:1450, y:400}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 300, max: 300, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 350, max: 350, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 400, max: 400, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 450, max: 450, chance: 100 }],
            5: [
                { name: "Gems", rarity: "Rare", min: 500, max: 500, chance: 100 },
                { type: 'equip', id: 102, chance: 10, pity: 20, name: "Unnamed Zanpakutō" } 
            ],
            6: [
                { name: "Gems", rarity: "Rare", min: 1500, max: 1500, chance: 100 },
                { name: "Mythic Shard", rarity: "Mythic", min: 1, max: 2, chance: 10 },
                { type: 'unit', id: 6, chance: 5, pity: 30, name: "Ichigo" },
                { type: 'item', id: 'aizen_dead_stare_skin', chance: 5, pity: 30, name: "Dead Stare Skin" }
            ]
        }
    },
    'Shibuya_Incident': {
        name: "Shibuya Incident",
        reqStory: "Jujutsu_High",
        acts: 6,
        healthScaling: 1.5,
        pathColor: '#c0392b',
        paths: [
            [{x: -50, y: 150}, {x: 300, y: 150}, {x: 300, y: 600}, {x: 800, y: 600}, {x: 800, y: 300}, {x: 1100, y: 300}, {x: 1100, y: 700}, {x: 1450, y: 700}],
            [{x: 1450, y: 650}, {x: 1100, y: 650}, {x: 1100, y: 200}, {x: 600, y: 200}, {x: 600, y: 500}, {x: 300, y: 500}, {x: 300, y: 100}, {x: -50, y: 100}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 400, max: 400, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 450, max: 450, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 500, max: 500, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 550, max: 550, chance: 100 }],
            5: [
                { name: "Gems", rarity: "Rare", min: 600, max: 600, chance: 100 },
                { type: 'equip', id: 111, chance: 10, pity: 15, name: "Transfigured Soul" }
            ],
            6: [
                { name: "Gems", rarity: "Rare", min: 2000, max: 2000, chance: 100 }, 
                { name: "Celestial Shard", rarity: "Celestial", min: 1, max: 1, chance: 5 },
                { type: 'unit', id: 41, chance: 5, pity: 25, name: "Mahito" },
                { type: 'unit', id: 68, chance: 5, pity: 25, name: "Aoi Todo" },
                { type: 'unit', id: 70, chance: 5, pity: 25, name: "Choso" }
            ]
        }
    },
    'Burning_Bikini_Bottom': { 
        name: "Burning Bikini Bottom",
        reqStory: "Bikini_Bottom",
        acts: 6,
        healthScaling: 1.75,
        pathColor: '#e74c3c',
        paths: [
            [{x:-50, y:400}, {x:200, y:400}, {x:200, y:200}, {x:400, y:200}, {x:400, y:600}, {x:600, y:600}, {x:600, y:500}, {x:1000, y:500}, {x:1000, y:300}, {x:1450, y:300}], 
            [{x:300, y:850}, {x:300, y:600}, {x:500, y:600}, {x:500, y:400}, {x:300, y:400}, {x:300, y:100}, {x:-50, y:100}], 
            [{x:1100, y:-50}, {x:1100, y:300}, {x:900, y:300}, {x:900, y:600}, {x:1100, y:600}, {x:1100, y:850}], 
            [{x:700, y:-50}, {x:700, y:150}, {x:500, y:150}, {x:500, y:350}, {x:900, y:350}, {x:900, y:550}, {x:700, y:550}, {x:700, y:850}] 
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 500, max: 500, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 550, max: 550, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 600, max: 600, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 650, max: 650, chance: 100 }],
            5: [
                { name: "Gems", rarity: "Rare", min: 700, max: 700, chance: 100 },
                { type: 'unit', id: 49, chance: 5, pity: 15, name: "Mr. Krabs" }
            ],
            6: [
                { name: "Gems", rarity: "Rare", min: 2500, max: 2500, chance: 100 }, 
                { name: "Celestial Shard", rarity: "Celestial", min: 1, max: 2, chance: 8 },
                { type: 'unit', id: 44, chance: 5, pity: 25, name: "The Bob" }
            ]
        }
    },
    'Dark_Continent': {
        name: "Dark Continent",
        reqStory: "Heavens_Arena",
        acts: 6,
        healthScaling: 2.25,
        // Rotates paths 1->2->3->4. Then spawns 1&3. Then 2&4. Then all. Then reset.
        pathSequence: [0, 1, 2, 3, [0, 2], [1, 3], [0, 1, 2, 3]],
        paths: [
            [{x: 300, y: -50}, {x: 300, y: 700}, {x: 700, y: 700}, {x: 700, y: 100}, {x: 1000, y: 100}, {x: 1000, y: 850}],
            [{x: 500, y: 850}, {x: 500, y: 200}, {x: 800, y: 200}, {x: 800, y: 600}, {x: 1100, y: 600}, {x: 1100, y: -50}],
            [{x: 800, y: 850}, {x: 800, y: 300}, {x: 600, y: 300}, {x: 600, y: 500}, {x: 900, y: 500}, {x: 900, y: 200}, {x: 1200, y: 200}, {x: 1200, y: 850}],
            [{x: 1450, y: 400}, {x: 900, y: 400}, {x: 900, y: 600}, {x: 400, y: 600}, {x: 400, y: 300}, {x: -50, y: 300}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 600, max: 600, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 700, max: 700, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 800, max: 800, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 900, max: 900, chance: 100 }, { name: "Celestial Shard", rarity: "Celestial", min: 1, max: 1, chance: 10 }],
            5: [
                { name: "Gems", rarity: "Rare", min: 1000, max: 1000, chance: 100 },
                { type: 'unit', id: 63, chance: 5, pity: 15, name: "Netero" }
            ],
            6: [
                { name: "Gems", rarity: "Rare", min: 3000, max: 3000, chance: 100 }, 
                { name: "Celestial Shard", rarity: "Celestial", min: 1, max: 3, chance: 15 },
                { type: 'unit', id: 65, chance: 5, pity: 25, name: "Meruem" }
            ]
        }
    },
    'Ruined_Shinjuku': {
        name: "Ruined Shinjuku",
        reqStory: "Shinjuku_Showdown",
        acts: 6,
        healthScaling: 3.0,
        pathSequence: [0, 1, 2, 3, [0, 2], [1, 3], [0, 1, 2, 3]],
        paths: [
            [{x:-50, y:100}, {x:500, y:100}, {x:500, y:500}, {x:1000, y:500}, {x:1450, y:500}],
            [{x:200, y:-50}, {x:200, y:300}, {x:400, y:300}, {x:400, y:600}, {x:1200, y:600}, {x:1200, y:850}],
            [{x:800, y:-50}, {x:800, y:200}, {x:600, y:200}, {x:600, y:700}, {x:1000, y:700}, {x:1000, y:850}],
            [{x:900, y:-50}, {x:900, y:400}, {x:300, y:400}, {x:300, y:700}, {x:-50, y:700}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 800, max: 800, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 900, max: 900, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 1000, max: 1000, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 1200, max: 1200, chance: 100 },
                { type: 'item', id: 'ryu_beam_skin', chance: 8, pity: 20, name: "Beam Skin (Ryu)" },
                { type: 'item', id: 'yuta_beam_skin', chance: 8, pity: 20, name: "Beam Skin (Yuta)" }],
            5: [{ name: "Gems", rarity: "Rare", min: 1500, max: 1500, chance: 100 },
                { type: 'unit', id: 78, chance: 5, pity: 25, name: "Yuta" },
                { type: 'unit', id: 77, chance: 5, pity: 25, name: "Maki" },
            ],
            6: [
                { name: "Gems", rarity: "Rare", min: 4000, max: 4000, chance: 100 },
                { name: "Celestial Shard", rarity: "Celestial", min: 2, max: 5, chance: 25 },
                { type: 'unit', id: 72, chance: 5, pity: 25, name: "Kashimo" }
            ]
        }
    },
    'Blood_War_Soul_Society': {
        name: "Blood War - Soul Society",
        reqStory: "Soul_Society",
        acts: 6,
        healthScaling: 5,
        pathColor: '#7b1f3a',
        paths: [
            [{x:1500, y:200}, {x:100, y:200}, {x:100, y:600}, {x:900, y:600}, {x:900, y:200}, {x:500, y:200}, {x:500, y:600}, {x:1500, y:600}],
            [{x:100, y:-75}, {x:100, y:600}, {x:900, y:600}, {x:900, y:200}, {x:100, y:200}, {x:100, y:850}],
            [{x:-50, y:400}, {x:1450, y:400}]
        ],
        actRewards: {
            1: [{ name: "Gems", rarity: "Rare", min: 1000, max: 1000, chance: 100 }],
            2: [{ name: "Gems", rarity: "Rare", min: 1200, max: 1200, chance: 100 }],
            3: [{ name: "Gems", rarity: "Rare", min: 1400, max: 1400, chance: 100 }],
            4: [{ name: "Gems", rarity: "Rare", min: 1600, max: 1600, chance: 100 }, { type: 'equip', id: 102, chance: 12, pity: 15, name: "Unnamed Zanpakutō" }],
            5: [{ name: "Gems", rarity: "Rare", min: 2000, max: 2000, chance: 100 }, { type: 'unit', id: 6, chance: 12, pity: 15, name: "Ichigo" }, { type: 'item', id: 'ichigo_savior_skin', chance: 8, pity: 20, name: "Savior Skin" }],
            6: [
                { name: "Gems", rarity: "Rare", min: 5000, max: 5000, chance: 100 },
                { name: "Celestial Shard", rarity: "Celestial", min: 2, max: 5, chance: 25 },
                { type: 'item', id: 'soul_candy', chance: 60, pity: 3, name: "Soul Candy" }
            ]
        }
    }
};

/* ================= MAP SIZE & PORTAL PATHS =================
   SIZE: a map is 1400×800 unless it sets mapWidth / mapHeight. A map is FIT to the screen whole,
   whatever its size (a bigger map just draws smaller). A map with camera: 'scroll' instead keeps
   the standard 1400×800 view and pans sideways across its width; Unique Stages scroll by default.

   PORTALS: portals: [{ from: 0, to: 1 }] makes path 0 END in a portal. An enemy that reaches the
   end of path 0 comes out at the START of path 1 and carries on from there. A path that is only
   ever reached through a portal is never spawned on. Both are authored in map-editor.html. */
const DEFAULT_MAP_W = 1400, DEFAULT_MAP_H = 800;
function mapSize(map) {
    return { w: (map && map.mapWidth) || DEFAULT_MAP_W, h: (map && map.mapHeight) || DEFAULT_MAP_H };
}
// A map's portals, keeping only ones that point at two different paths that actually exist.
function mapPortals(map) {
    const paths = (map && map.paths) || [];
    return ((map && map.portals) || []).filter(p => p && p.from !== p.to && paths[p.from] && paths[p.to]);
}
/* Portal pairs are told apart by colour, keyed by the path they lead INTO: every portal into the
   same path shares a colour, so two INs that merge both match the one OUT they come out of.
   Green and red are left out because they already mean spawn and exit.
   Keep in step with PORTAL_COLORS in map-editor.html. */
/* One colour per path. The old list held four, so the Christmas Mansion's ten paths ran out and
   every path past the fourth was drawn in the same dead grey, reading as scenery rather than
   track. Indexing wraps, so no map can exhaust it however many paths it has. */
const MAP_PATH_COLORS = [
    '#27ae60', '#3498db', '#8e44ad', '#f1c40f', '#e67e22', '#16a085',
    '#e74c3c', '#2980b9', '#d35400', '#badc58', '#c0392b', '#00cec9'
];

const PORTAL_COLORS = ['#9b59b6', '#00cec9', '#e67e22', '#fd79a8', '#3498db', '#f1c40f', '#ecf0f1', '#c0845a', '#6c5ce7', '#badc58'];
function portalColor(portals, to) {
    const dests = [...new Set(portals.map(p => +p.to))].sort((a, b) => a - b);
    return PORTAL_COLORS[Math.max(0, dests.indexOf(+to)) % PORTAL_COLORS.length];
}
// '#rrggbb' → 'rgba(r,g,b,a)'. mix (0-1) blends toward white first, for a glowing core.
function hexToRgba(hex, a, mix = 0) {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (255 - v) * mix));
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

const MAP_UNLOCK_ORDER = ['Planet_Namek', 'Desert_Village', 'Karakura_Town', 'Jujutsu_High', 'Bikini_Bottom', 'Karakoram_Mountain', 'Heavens_Arena', 'Shinjuku_Showdown', 'Joestar_Mansion', 'Cape_Canaveral', 'Soul_Society', 'Steel_Ball_Run'];

const ENEMY_TYPES = {
    'Basic': {
        name: 'Basic', color: '#c0392b', healthMultiplier: 1.0, shieldHits: 0, isResistant: false, unlockWave: 1, radius: 10
    },
    'Tanky': {
        name: 'Tanky', color: '#8e44ad', healthMultiplier: 1.5, shieldHits: 0, isResistant: false, unlockWave: 5, radius: 12
    },
    'Shielded': {
        name: 'Shielded', color: '#2980b9', healthMultiplier: 1.0, shieldHits: 5, isResistant: false, unlockWave: 10, radius: 10
    },
    'Resistant': {
        name: 'Resistant', color: '#f1c40f', healthMultiplier: 1.0, shieldHits: 0, isResistant: true, unlockWave: 15, radius: 10
    },
    'Boss': {
        name: 'Boss', color: '#2c3e50', healthMultiplier: 2.5, shieldHits: 10, isResistant: false, unlockWave: 10, radius: 18
    },
    'Super Shielded': {
        name: 'Super Shielded', color: '#2980b9', healthMultiplier: 1.25, shieldHits: 10, isResistant: false, unlockWave: 40, radius: 12
    },
    'Super Tanky': {
        name: 'Super Tanky', color: '#8e44ad', healthMultiplier: 2, shieldHits: 0, isResistant: false, unlockWave: 42, radius: 14
    },
    'Ultra Shielded': {
        name: 'Ultra Shielded', color: '#2980b9', healthMultiplier: 1.5, shieldHits: 15, isResistant: false, unlockWave: 50, radius: 14
    },
    'Ultra Tanky': {
        name: 'Ultra Tanky', color: '#8e44ad', healthMultiplier: 2.5, shieldHits: 0, isResistant: false, unlockWave: 52, radius: 16
    },
    /* --- CAMOUFLAGED TYPES ---
       `isCamo` enemies cannot be TARGETED by a unit unless that unit can see camouflage. They are
       still perfectly hittable by anything that doesn't need to pick a target: splash from an AOE,
       aura/tick damage, traps, entrance damage and so on. `speedMultiplier` is the Stalker line's
       extra pace, applied on top of the wave's base speed. */
    'Hidden': {
        name: 'Hidden', color: '#5d6d7e', healthMultiplier: 1.0, shieldHits: 0, isResistant: false, unlockWave: 18, radius: 10, isCamo: true
    },
    'Stalker': {
        name: 'Stalker', color: '#48586b', healthMultiplier: 1.0, shieldHits: 0, isResistant: false, unlockWave: 24, radius: 10, isCamo: true, speedMultiplier: 1.5
    },
    'Super Hidden': {
        name: 'Super Hidden', color: '#5d6d7e', healthMultiplier: 1.5, shieldHits: 0, isResistant: false, unlockWave: 44, radius: 12, isCamo: true
    },
    'Super Stalker': {
        name: 'Super Stalker', color: '#48586b', healthMultiplier: 1.5, shieldHits: 0, isResistant: false, unlockWave: 46, radius: 12, isCamo: true, speedMultiplier: 1.75
    },
    'Ultra Hidden': {
        name: 'Ultra Hidden', color: '#5d6d7e', healthMultiplier: 2.0, shieldHits: 5, isResistant: false, unlockWave: 54, radius: 14, isCamo: true
    },
    'Ultra Stalker': {
        name: 'Ultra Stalker', color: '#48586b', healthMultiplier: 2.0, shieldHits: 5, isResistant: false, unlockWave: 56, radius: 14, isCamo: true, speedMultiplier: 2.0
    },
    /* --- WANDERING BOSS ---
       Roughly 10x a normal Boss (2.5 × 10 = 25x a Basic), and never part of a normal wave. It
       represents a WANDERING UNIT (see WANDERING_BOSSES) that is not guaranteed to show up on any
       one stage: when it does, it takes a final wave of its own, one past the stage's limit. Its
       health comes in PHASES, each one a step weaker than the last, and it is stunned for 1s every
       time a phase runs out. `isWandering` keeps it out of the random spawn pool. */
    'Wandering Boss': {
        name: 'Wandering Boss', color: '#0b0b14', healthMultiplier: 25, shieldHits: 0, isResistant: false, unlockWave: 10, radius: 26, isWandering: true, speedMultiplier: 0.5
    },
};

/* ================= WANDERING UNITS =================
   A Wandering Unit is a unit from the roster that can show up as a WANDERING BOSS. It rolls once,
   right as the stage is about to be won, on the maps it wanders. When it hits, the win is put on
   hold and the boss gets a final wave of its own, one past the normal limit, with its health bar
   pinned to the top of the screen and the unit's own art on its body.

   phases      how many health bars it has. Phase 1 is `phaseMult` × a Boss's health at that wave,
               and every phase after is one step weaker (10x, 9x, 8x ... down to 1x).
   chance      0..1, rolled once per eligible clear. Deliberately tiny, these are meant to be rare.
   maps        MAPS / RAID_MAPS keys it can wander onto.
   rewards     handed out on top of the stage's normal drops when the LAST phase goes down. A unit
               reward is what makes the unit obtainable, so this is also where the Index looks. */
const WANDERING_BOSSES = [
    {
        id: 'yhwach', name: "Yhwach", title: "The Quincy King",
        unitId: 146, image: "img/units/mythic/yhwach.png", color: "#5dade2",
        chance: 0.10, phases: 10, phaseMult: 10,
        maps: ['Soul_Society', 'Blood_War_Soul_Society'],
        flavor: "\"Everything that exists in this world is mine.\" The unevolved Quincy King wanders the Soul Society, and he does not go down after one health bar.",
        rewards: [
            { type: 'unit', id: 146, chance: 100, name: "Yhwach" },
            { name: "Gems", rarity: "Rare", min: 2500, max: 2500, chance: 100 }
        ]
    }
];

// Ordered low → high; everything that sorts or ranks by rarity reads this list. "Secret" sits above
// Celestial and below Ascender (v1.4). It's used by items, pets, equipment and, from v1.4, event
// units that are deliberately rarer than a Celestial and aren't advertised where they drop.
const RARITIES = ["Rare", "Epic", "Legendary", "Mythic", "Celestial", "Secret", "Ascender"];

/* How far a unit's own stats can ever be DRAGGED DOWN, no matter how many penalties stack (Haunted
   Manor cards, portal modifiers, Mahoraga's Defensive adaptation, Ethnarch...). Damage and Range
   keep at least 20% of the unit's own line, and nothing attacks more than 80% slower than its own
   speed. Buffs are never capped. Applied once at the end of Unit._computeStats(): before it,
   enough stacked reductions could take Damage past zero, and a negative hit HEALED the enemy. */
// The unit the Ninja Monkey's Paragon ability creates.
const ASCENDED_SHADOW_ID = 190;

/* Ceilings on how much throwaway eye-candy may exist at once. Both are per-frame safety valves,
   not balance: nothing about the simulation changes, only how much of it gets drawn. A hundred or
   so floating numbers already reads as "lots"; past that they just overlap illegibly and cost
   frames. MAX_PROJECTILES is a backstop against a runaway, far above normal play. */
const MAX_DAMAGE_NUMBERS = 120;
const MAX_PROJECTILES = 400;

const STAT_PENALTY_FLOOR = 0.20;     // Damage / Range floor, -80% at worst

/* ================= ULTRON, THE MACHINE POINTS ECONOMY =================
   Ultron (Unyeilding) does not buy his summons with money. Every attack made in his Range,
   his own included, adds a point of [Reconstruction]; a full bar converts into one stack of
   [MACHINES], and [MACHINES] are what the Machine menu spends. Summons breaking in his Range
   pay most of a bar back, so a field of cheap husks that keep dying is itself the income. */
const ULTRON = {
    reconMax: 100,           // the [Reconstruction] bar, a percentage
    perAttack: 1,            // [MORE OF ME], per attack landed in his Range (his own counts)
    recycle: 25,             // Recycling, a summon in his Range breaking
    missChance: 0.25,        // A Broken Machine
    missStun: 3,             // ...and how long it leaves him standing there
    heroPenalty: 0.20,       // "You're murderers.", taken off every Hero in Range
    heroBonus: 0.30,         // "All of you.", per Hero in Range
    perSummon: 0.10,         // "Meant to be beautiful.", per summon in Range
    selfLoveShare: 0.25,     // Self Love, the slice of a debuff each summon is handed
    selfLoveMax: 4,          // ...and how many can share one before he takes none of it
    armorStun: 0.90,         // Advanced Armor, -10% stun time
    armorDebuff: 0.90,       // ...and -10% on everything else landed on it
    factoryMax: 5,           // [Manufacturing], 0-5
    factorySummons: 10,      // Planned Obsolessence
    overcrowding: 0.05,      // Mechanical Husk, per identical husk in Range
    swarmTactics: 0.10,      // Advanced and Splitting Husk, per identical husk in Range
    livingWires: 3           // Splitting Husk, the husks it leaves behind
};

/* ALUCARD. Everything about him is a restriction he agreed to, and the bar is what buys it back. */
const ALUCARD = {
    swapCooldown: 15,
    frenzyEnemies: 20,        // Vampiric Boons wants this many Bleeding enemies in Range
    frenzyPerEnemy: 0.025,    // ...and pays +2.5% Damage for each one while it has them
    frenzySpa: 0.30,          // [Blood Frenzy], -30% SPA on him
    frenzyAllySpa: 0.20,      // ...and -20% on everyone standing with him
    soulMax: 3424867,
    soulOnSacrifice: 20000,   // Worthy Sacrifice, per unit sold or shattered in Range
    armyAt: 0.25,             // [SOUL] Army wants a quarter of the bar
    armyPerSecond: 25,
    armyHpShare: 0.01,        // each one carries 1% of his Damage as health
    birdChance: 0.55,         // "The Bird of Hermes is my name."
    wingsPeriod: 60           // every minute without Restriction Level Zero doubles what a kill pays
};

/* ICHIGO VS ULQUIORRA. The clash alternates between the two of them, and every passive on it
   belongs to one state or the other. [CONFLICT] is what happens when an ally stands too close to
   either of them: Ichigo stops aiming at the enemy. */
const CLASH_VU = {
    ceroDmgPerSecond: 0.05,      // Ichigo (Vastolorde)'s Cero Charge
    ceroShort: { name: "Cero", aoe: 'Line', aoeVal: 80, statuses: [{ type: 'stun' }, { type: 'vulnerable' }], color: '#e74c3c' },
    ceroFull:  { name: "Full Charged Cero", aoe: 'Cone', aoeVal: 95, statuses: [{ type: 'black_flames' }, { type: 'stun' }, { type: 'vulnerable' }], color: '#8e44ad' },
    fullChargeAt: 10,
    allyRange: 0.25,             // 'What Are You?' and 'Ore ga mamoru...!' both measure this
    ulquiorraSpa: 0.20,          // what 'What Are You?' takes off
    ichigoDmg: 0.30,             // what 'Ore ga mamoru...!' adds
    hollowGetsuga: 1.35,
    regenDebuff: 0.75,           // Enhanced Regeneration, on debuffs and stun length
    feralDmg: 0.50, feralRng: 0.50, feralShots: 3,
    conflictChance: 0.10,
    conflictMult: 2,
    huntMax: 10,
    lanza: { blast: 80, direct: 0.65, splash: 0.20 }
};

/* MAI. Every attack is a different gun, and most of them only last one shot. 'shots' is how
   many attacks a variant stays up for; SPA follows the doc's sign, where + is slower. */
const MAI = {
    terribleEvery: 7,
    terribleMult: 1.5,
    makiBonus: 0.50,          // "Maki? Maki!", per Maki shattered, for the rest of the match
    arsenalLock: 60,          // Mai's Arsenal holds one variant for this long
    discombobulateRange: 0.15,
    discombobulateTime: 2,
    thermalRange: 0.75,
    restrictionMult: 2        // Unreleased Restriction, on everything from outside
};
const MAI_VARIANTS = [
    { id: '7th',       name: "7th Bullet",                shots: 1,  aoe: 'Line',   aoeVal: 30, dmgMult: 1.50, spaMult: 1.25, statuses: [{ type: 'hemorrhage' }] },
    { id: 'machinegun',name: "Machine Gun",                shots: 15, aoe: 'Cone',   aoeVal: 50, dmgMult: 0.50, spaMult: 0.20, statuses: [] },
    { id: 'assault',   name: "Assault Rifle Surrounding",  shots: 1,  aoe: 'Circle', aoeVal: 70, rngMult: 1.50, statuses: [] },
    { id: 'p90',       name: "P90 Cover",                  shots: 2,  aoe: 'Cone',   aoeVal: 90, spaMult: 0.80, statuses: [{ type: 'bleed' }] },
    { id: 'grenade',   name: "Stun Grenade",               shots: 1,  aoe: 'Full',   aoeVal: 0,  dmgMult: 0.60, rngMult: 1.50, statuses: [{ type: 'stun', duration: 3 }] },
    { id: 'railcannon',name: "Railcannon",                 shots: 1,  aoe: 'Line',   aoeVal: 15, dmgMult: 1.80, spaMult: 1.90, shieldPierce: 99, statuses: [{ type: 'divine_bleed' }] }
];

/* AINZ. Momon takes everything handed to him and turns it into damage; the Overlord turns it
   into mana and spends it. */
const AINZ = {
    adamantite: 1.25,          // Adamantite Rank Warrior, on every Damage buff
    nullifyCooldown: 120,      // Nullification: Stun
    revengePerSecond: 0.05,    // Enchanted Armor: Revenge
    revengeDuration: 5,
    reversalShare: 0.25,       // Reversal: Debuff, what a debuff comes back as
    spellCancelCooldown: 180,
    despairSpa: 0.25,          // Overlord: Despair Aura
    despairSpaBig: 0.50,       // ...and when their SPA is more than five seconds adrift
    despairGap: 5,
    manaStart: 1000,
    manaRegenAlways: 0.015,    // per second, of max, at all times (Dec 13)
    manaRegen: 0.05,           // per second, of max, after
    manaIdle: 3,               // ...this long without attacking
    arcaneGrowth: 25,          // max mana per Decay death in Range
    prepDrain: 0.10,           // Preparation Boosting, per second of max
    prepPer: 100,              // ...per this much drained
    prepGain: 0.075,           // ...this much Damage
    prepDuration: 35,
    tierHigh: 5000,            // max mana needed to reach the high spells
    tierWorld: 10000
};

/* The Overlord's spell book. 'mod' is a one-shot attack modifier; everything with its own verb
   is handled by name in castOverlordSpell. */
const OVERLORD_SPELLS = [
    { id: 'icy_grasp',    lv: 1,  tier: 0, cost: 75,   name: "Icy Grasp",            desc: "The next attack also Freezes and Grabs.",                                   mod: { addStatuses: [{ type: 'freeze' }, { type: 'grabbed' }] } },
    { id: 'flaming',      lv: 2,  tier: 0, cost: 80,   name: "Flaming Touch",        desc: "The next attack also Burns and Confuses.",                                  mod: { addStatuses: [{ type: 'burn' }, { type: 'confused' }] } },
    { id: 'earthen',      lv: 3,  tier: 0, cost: 120,  name: "Earthen Break",        desc: "Pick a spot on the track. A [Ravine] sits there, dealing 10% of this unit's Damage and Grabbing what it catches." },
    { id: 'whisper',      lv: 4,  tier: 0, cost: 145,  name: "Convincing Whisper",   desc: "The next attack also inflicts Betrayal.",                                   mod: { addStatuses: [{ type: 'betrayal' }] } },
    { id: 'glare',        lv: 5,  tier: 0, cost: 175,  name: "Unforgiving Glare",    desc: "The next attack is a 180 Cone that Stuns and leaves Vulnerable.",            mod: { aoe: 'Cone', aoeVal: 180, addStatuses: [{ type: 'stun' }, { type: 'vulnerable' }] } },
    { id: 'spin',         lv: 6,  tier: 1, cost: 250,  name: "Spinning Imbuement",   desc: "The next three attacks inflict Spin.",                                      mod: { addStatuses: [{ type: 'spin' }] }, shots: 3 },
    { id: 'dragon',       lv: 7,  tier: 1, cost: 325,  name: "Dragon Lightning",     desc: "The next attack is a 50 Line that Stuns and leaves Vulnerable.",            mod: { aoe: 'Line', aoeVal: 50, addStatuses: [{ type: 'stun' }, { type: 'vulnerable' }] } },
    { id: 'nuclear',      lv: 8,  tier: 1, cost: 650,  name: "Nuclear Blast",        desc: "The next attack hits everything in Range and leaves it Atomized.",        mod: { aoe: 'Full', aoeVal: 0, addStatuses: [{ type: 'atomized' }] } },
    { id: 'teleport',     lv: 9,  tier: 1, cost: 775,  name: "Greater Teleportation",desc: "Pick a free spot anywhere on the map. This unit is there instantly." },
    { id: 'grasp_heart',  lv: 9,  tier: 1, cost: 800,  name: "Grasp Heart",          desc: "The next attack hits one enemy only. Kill it outright with that hit and this unit gains ten times its maximum health as Damage." },
    { id: 'goal_of_life', lv: 10, tier: 2, cost: 1250, name: "The Goal Of All Life Is Death", desc: "For a minute every enemy on the map, and every new one, takes Decay and a stack of Transfiguration each second. Anything in Range on 20 stacks takes 15% of this unit's Damage a second." },
    { id: 'time_stop',    lv: 10, tier: 2, cost: 2250, name: "Greater Time Stop",    desc: "For a minute every enemy is stopped, immunity and all. This unit cannot attack, casts every low spell on its own, and holds Nullification: Emotions open." },
    { id: 'undead',       lv: 10, tier: 2, cost: 1750, name: "Create High Tier Undead", desc: "For a minute this unit stops attacking and sends an Undead up the track every SPA, each carrying its Damage as health." },
    { id: 'equipment',    lv: 10, tier: 2, cost: 3850, name: "Create Greater Equipment", desc: "Pick an ally, this unit included. It is handed a piece of equipment it is not already wearing for the rest of the stage, or a pet if it wears everything, or nothing if it has all of those too." }
];

/* KUROURUSHI. One bar, one counter, and a unit that physically grows as it fills. */
const KURO = {
    swarmOnSacrifice: 20,     // "I LOVE THE TASTE OF IRON!!", per ally lost in Range
    swarmOnHatch: 10,         // [Insect Boons] (Dec 13: was 2.5)
    consumeCooldown: 30,      // Dec 13: was 60
    growthSize: 0.05,         // [GROWTH], per stack
    growthSizeCap: 3,         // ...and it stops LOOKING bigger here, though it keeps counting
    heavyHandedPerStack: 0.03,
    swarmCost: 10,            // [Blattokinesis], growth stacks per Cockroach Swarm
    swarmMax: 3,
    partheno: { stacks: 30, cooldown: 180, wind: 15, share: 0.65 },
    swarmStun: 0.5            // [Blinding, Blinding]
};

/* CHROLLO. Nothing of his own, and a book of everything he has watched long enough. */
const CHROLLO = {
    repositionCooldown: 30,
    moveSpeed: 220,          // pixels a second on the way to where you pointed
    farmPerWave: 150,        // what a mediocre farm is worth, before upgrades
    secretKills: 50,         // Bandit's Secret wants this many from one unit, uninterrupted
    lineColor: '#9b59b6'
};

/* WONDER OF U. Six calamities, picked at random, and two that only ever exist once. */
const CALAMITIES = [
    { id: 'plane_door',    label: "PLANE DOOR",    color: '#7f8c8d', status: { type: 'bleed' } },
    { id: 'speeding_car',  label: "SPEEDING CAR",  color: '#c0392b', status: { type: 'hemorrhage' } },
    { id: 'landmine',      label: "LANDMINE",      color: '#2c3e50', detonates: true },
    { id: 'banana_peel',   label: "BANANA PEEL",   color: '#f1c40f', status: { type: 'confused', duration: 2 } },
    { id: 'lightning',     label: "LIGHTNING BOLT",color: '#5dade2', status: { type: 'stun', duration: 2 } },
    { id: 'solar_flare',   label: "SOLAR FLARE",   color: '#e67e22', status: { type: 'blinded', duration: 3 }, second: { type: 'burn' } }
];
const WONDER_OF_U = {
    trapUses: 3,            // every ordinary calamity is spent after three
    trapRadius: 18,
    trapPct: 0.45,          // of the Stand's Damage, per catch
    oblaDiChance: 0.50,     // a Plane Door that turns into something permanent instead
    pilotStandCooldown: 20,
    locacacaCooldown: 60,
    locacacaAmount: 0.50,
    rockHumanSilence: 10    // what resisting something costs the pair of them
};

/* CID KAGENOU. Nothing about him is on your schedule. */
const CID = {
    forceAfter: 10,          // "Is this going to take long?"
    peakRamp: 0.10,          // "Once you decide where you're standing is the peak..."
    eminenceRange: 0.25,     // Plot Device: "The Eminence" reaches a quarter of his Range
    eminenceSlow: 0.25,
    eminenceAllySpa: 0.75,   // and it costs the allies standing in it
    atomizedMax: 1000000,
    onOwnKill: 1000,
    onNearbyDeath: 500,
    regenPerSecond: 0.025,   // of the bar, while he is not attacking
    regenPause: 2.5,         // ...and nothing for this long after a swing
    stunToPoints: 10000,     // per second of a stun he refuses
    spaPerEnemy: 0.20,       // "This is... my Almighty power."
    irradiatedDuration: 90,
    irradiatedRange: 0.15,
    variants: [
        { id: 'ATOMIC',      name: "\"I. AM. ATOMIC.\"",        charge: 3,  need: 0.25, cooldown: 300, rngMult: 1,    cleanse: false, statuses: ['divine_bleed', 'atomized'] },
        { id: 'ALL_RANGE',   name: "\"ALL. RANGE. ATOMIC.\"",   charge: 10, need: 0.50, cooldown: 650, rngMult: 3.5,  cleanse: false, statuses: ['divine_bleed', 'atomized', 'decay'] },
        { id: 'RECOVERY',    name: "\"RECOVERY ATOMIC\"",       charge: 5,  need: 0.75, cooldown: 900, rngMult: 2,    cleanse: true,  statuses: ['divine_bleed', 'atomized', 'decay'] }
    ]
};

/* JUNPEI. The miss that pays for itself, and an attack that grows another hit every time
   something dies poisoned near him. */
const JUNPEI = {
    missChance: 0.10,
    allyPerHit: 0.05       // Could Be Friends, per hit, to every Sorcerer and Cursed Spirit in Range
};
const JUNPEI_TRANSFIGURED = {
    attacks: 10,           // Not Made To Live
    cursedSpiritBuff: 0.50,
    mahitoMult: 2
};

/* The Machine menu, cheapest first. dbId points at the summon's UNITS_DB entry. */
const MACHINE_SHOP = [
    { dbId: 214, cost: 1,  blurb: "A basic summon. It breaks after five attacks." },
    { dbId: 216, cost: 3,  blurb: "A reinforced basic summon. Ten attacks, and harder to shift." },
    { dbId: 217, cost: 5,  blurb: "A husk that splits into three more when it breaks." },
    { dbId: 215, cost: 20, blurb: "A second summoner. It builds a husk of its own for every five stacks of [MACHINES] you earn." }
];
const STAT_SPA_PENALTY_CAP = 1.80;   // SPA ceiling, +80% at worst
const POISON_MAX_STACKS = 4;         // Poison: 5% max HP/s per stack, at most 4 stacks (20%/s); half on Bosses (Dec 10)
const MASK_MAX_STACKS = 30;          // Ichigo (Hero), The Mask: +10% Damage per stack, at most 30 (+300%) (Dec 10)
const BLACK_FLASH_MAX_CHANCE = 40;   // [Black Flash!] chance climbs +5% per Black Flash, up to 40% (Dec 10)
const EMPEROR_MAX_STACKS = 10;      // Emperor (Hyper Trait) crit streak, at most 10 (+100% Crit / +100% Crit Dmg) (Dec 13)
const BLACK_CAT_LUCK_PCT = 0.20;    // Yoruichi (Cat), Black Cat Luck: money per wave = 20% of current Damage (was 50%) (Dec 13)
const FUZZY_JACKPOT_BANK = 1;       // Fuzzy Dice, Jackpot: a 6x banks +1x for future rolls (was +6x) (Dec 13)
const DIVINE_BRAWL_MAX_STACKS = 40; // Dabura VS Mahoraga, Brawl Between Divine Beings: at most 40 kills (+100%) (Dec 13)
const CURRY_GOAT_MAX_STACKS = 20;   // Mini Curry, Greatest Shooter Of All Time: at most 20 stacks (+200%) (Dec 13)
const UNFATHOMABLE_MAX_BONUS = 1.0; // Unfathomable (Hyper Trait): Compounding Interest stops at +100% (40 waves) (Dec 13)
const INFINITE_MODE = {
    // Card picks every 10 waves (the Christmas Mansion's cards). Their % gain raises this run's Infinite rewards.
    cards: { every: 10, choices: 3, freeze: 15 },
    // A Portal modifier from this pool joins the run when the wave is cleared (one per milestone).
    modifierAt: { 25: 'easy', 50: 'medium', 75: 'hard', 100: 'nightmare' },
    // Every 5th wave that isn't a Boss wave is all one kind of enemy (only kinds already unlocked by that wave).
    themedEvery: 5,
    themes: [
        { name: "TANK WAVE",     icon: "🛡️", types: ['Tanky', 'Super Tanky', 'Ultra Tanky'] },
        { name: "SHIELD WAVE",   icon: "🔷", types: ['Shielded', 'Super Shielded', 'Ultra Shielded'] },
        { name: "RESISTANT WAVE", icon: "🟨", types: ['Resistant'] },
        { name: "HIDDEN WAVE",   icon: "👻", types: ['Hidden', 'Super Hidden', 'Ultra Hidden'] },
        { name: "STALKER RUSH",  icon: "💨", types: ['Stalker', 'Super Stalker', 'Ultra Stalker'] }
    ]
};
const SHARINGAN_SIGHT = 0.5;          // Sharingan (equipment): sees camouflaged enemies inside 50% of Range (Dec 14)
const TRANSFIG_BONUS_CAP = 20;       // Mahito's Transfiguration bonuses count at most 20 stacks (Dec 10)
const TRANSFIG_BONUS_CAP_MODULO = 6; // ...and Mahito (Modulo)'s at most 6
function transfigBonusCap(unit) { return unit && unit.db && unit.db.name === "Mahito (Modulo)" ? TRANSFIG_BONUS_CAP_MODULO : TRANSFIG_BONUS_CAP; }
const STAT_SPA_BUFF_FLOOR = 0.20;    // SPA floor, -80% at best (balance pass, Dec 9): stacking speed buffs stop here
// Formats a number with thousands separators (e.g. 12345 -> "12,345"). Non-numeric input is returned unchanged.
// Compact number formatting: exact (comma-grouped) below 1,000; then K/M/B/T… suffixes with
// 3 significant figures; then scientific notation once numbers outgrow the named suffixes.
const NUM_SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
function formatNum(n) {
    if (typeof n !== 'number') { const parsed = Number(n); if (isNaN(parsed)) return n; n = parsed; }
    if (!isFinite(n)) return n > 0 ? '∞' : (n < 0 ? '-∞' : '0');
    const neg = n < 0;
    const abs = Math.abs(n);
    if (abs < 1000) return (neg ? '-' : '') + Math.round(abs).toLocaleString('en-US');

    let tier = Math.floor(Math.log10(abs) / 3);
    let scaled = abs / Math.pow(1000, tier);
    // Rounding rollover (e.g. 999,999 → "1.00M" not "1000.00K")
    if (scaled >= 999.5) { tier++; scaled = abs / Math.pow(1000, tier); }

    if (tier >= NUM_SUFFIXES.length) {
        // Past the named suffixes → scientific notation, e.g. 1.23e36
        return (neg ? '-' : '') + abs.toExponential(2).replace('e+', 'e');
    }
    // 3 significant figures: 1.23K, 12.3K, 123K
    const str = scaled >= 100 ? scaled.toFixed(0) : (scaled >= 10 ? scaled.toFixed(1) : scaled.toFixed(2));
    return (neg ? '-' : '') + str + NUM_SUFFIXES[tier];
}

// Returns the CSS style for a unit's name: a per-unit gradient (Ascenders) if defined, else the flat rarity color.
function unitNameStyle(db) {
    if (db && Array.isArray(db.gradient) && db.gradient.length >= 2) {
        return `background:linear-gradient(90deg, ${db.gradient.join(', ')}); -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent; color:transparent;`;
    }
    return `color:${(typeof RARITY_COLORS !== 'undefined' && RARITY_COLORS[db && db.rarity]) || '#fff'};`;
}

const RARITY_COLORS = {
    Rare:"rgba(59, 130, 246, 1)",
    Epic:"rgba(168, 85, 247, 1)",
    Legendary:"rgba(234, 179, 8, 1)",
    Mythic:"rgba(239, 68, 68, 1)",
    Celestial:"rgba(6, 182, 212, 1)",
    Ascender:"rgba(236, 240, 241, 1)",
    Secret:"rgba(123, 31, 58, 1)"
};

const STAT_GRADES = {
    "C":   { dmg: 0.85, rng: 0.80, spa: 1.15 }, // C: -15% dmg, -20% rng, +15% spa
    "B":   { dmg: 1.00, rng: 1.00, spa: 1.00 },
    "A":   { dmg: 1.10, rng: 1.15, spa: 0.90 },
    "S":   { dmg: 1.15, rng: 1.20, spa: 0.85 },
    "SS":  { dmg: 1.20, rng: 1.25, spa: 0.80 },
    "SSS": { dmg: 1.25, rng: 1.30, spa: 0.75 }  // SSS: +25% dmg, +30% rng, -25% spa
};

const TRAITS = {
    "Powerful": { rarity:"Rare", stats: { dmg: 1.05 }, desc: "+5% Damage" },
    "Speedy":   { rarity:"Rare", stats: { spa: 0.95 }, desc: "-5% SPA" },
    "Reaching": { rarity:"Rare", stats: { rng: 1.05 }, desc: "+5% Range" },
    "Heavy":    { rarity:"Epic", stats: { dmg: 1.15, spa: 1.05 }, desc: "+15% Dmg, +5% SPA" },
    "Far-Sight":{ rarity:"Epic", stats: { rng: 1.15, dmg: 0.95 }, desc: "+15% Range, -5% Dmg" },
    "Blitz":    { rarity:"Epic", stats: { spa: 0.85, rng: 0.95 }, desc: "-15% SPA, -5% Range" },
    "Anti-Matter":{ rarity:"Legendary", stats: { dmg: 1.20 }, desc: "+20% Damage" },
    "Eagle Born": { rarity:"Legendary", stats: { rng: 1.20 }, desc: "+20% Range" },
    "Godspeed":   { rarity:"Legendary", stats: { spa: 0.80 }, desc: "-20% SPA" },
    "Fortunate":  { rarity:"Legendary", stats: {}, desc: "Upgrade costs are decreased by 25%." },
    "Solar":    { rarity:"Mythic", stats: {}, effect: "sun", desc: "Attacks inflict 'Sun-Touched' (Enemies take 30% more damage on the next hit)." },
    "Lunar":    { rarity:"Mythic", stats: {}, effect: "moon", desc: "Attacks inflict 'Moon-Touched' (Enemies take 15% more damage for 5s)." },
    "Bloodlust":{ rarity:"Mythic", stats: {}, effect: "bloodlust", desc: "+0.5% Damage & SPA per takedown. Cap 150." },
    "Radiant":  { rarity:"Mythic", stats: {}, effect: "radiant", desc: "For each enemy alive (Max 5), +10% Range and -5% SPA." },
    "Hogyoku":  { rarity:"Celestial", stats: {}, effect: "hogyoku", desc: "+5% Dmg & Range per wave passed (Max 20 Waves)." },
    "Galactic": { rarity:"Celestial", stats: { dmg: 1.25, rng: 1.10, spa: 0.90 }, effect: "galactic", desc: "Inflicts Sun & Moon Touched, +25% Dmg, +10% Rng, -10% SPA." },
    "The One":  { rarity:"Celestial", stats: { dmg: 1.75, rng: 1.45, spa: 1.20 }, desc: "+75% Dmg, +45% Range, +20% SPA." },

    /* ================= HYPER TRAITS =================
       Unlocked only once a unit is FULLY ASCENDED (5 gold stars + 10 red stars). From that point on
       its rerolls draw from this pool instead of the normal one, and a Hyper Trait REPLACES whatever
       normal trait it had. They live in the same TRAITS table so every existing lookup (stat maths,
       passive menus, sorting, the auto-reroll stop list) keeps working untouched.

       What makes them Hyper: every one carries a `passive` on top of its raw stats, shown right
       beside the trait itself in the passive menu. `effect` is the id combat code checks for. */
    // --- Rare ---
    "Strength":    { rarity:"Rare", hyper:true, stats:{ dmg:1.15 }, effect:"hyper_strength", desc:"+15% Damage",
        passive:{ name:"Overexertion", desc:"While this unit's Damage buff is +100% or higher, every further Damage boost it receives is 1.25x as strong." } },
    "Speed":       { rarity:"Rare", hyper:true, stats:{ spa:0.85 }, effect:"hyper_speed", desc:"-15% SPA",
        passive:{ name:"Second Wind", desc:"While this unit's SPA buff is -50% or lower, every further SPA boost it receives is 1.25x as strong." } },
    "Reach":       { rarity:"Rare", hyper:true, stats:{ rng:1.15 }, effect:"hyper_reach", desc:"+15% Range",
        passive:{ name:"Long Sight", desc:"While this unit's Range buff is +100% or higher, every further Range boost it receives is 1.25x as strong." } },
    // --- Epic ---
    "Power":       { rarity:"Epic", hyper:true, stats:{ dmg:1.30 }, effect:"hyper_power", desc:"+30% Damage",
        passive:{ name:"Shared Might", desc:"This unit shares 10% of its Damage boosts with every ally in range." } },
    "Velocity":    { rarity:"Epic", hyper:true, stats:{ spa:0.70 }, effect:"hyper_velocity", desc:"-30% SPA",
        passive:{ name:"Shared Tempo", desc:"This unit shares 10% of its SPA boosts with every ally in range." } },
    "Scope":       { rarity:"Epic", hyper:true, stats:{ rng:1.30 }, effect:"hyper_scope", desc:"+30% Range",
        passive:{ name:"Shared Horizon", desc:"This unit shares 10% of its Range boosts with every ally in range." } },
    /* --- Legendary ---
       The three "Un-" traits share a shape: stuns are halved, and being stunned pays you back in a
       different stat. `money` is a flat multiplier on everything this unit earns per wave. */
    "Unstoppable":   { rarity:"Legendary", hyper:true, stats:{ dmg:1.45, spa:0.90 }, effect:"hyper_unstoppable", desc:"+45% Dmg, -10% SPA",
        passive:{ name:"Cannot Be Held", desc:"Stuns on this unit last half as long. Every time it is stunned it gains +25% Damage for 10s. Stacks." } },
    "Unbeatable":    { rarity:"Legendary", hyper:true, stats:{ spa:0.55, rng:1.10 }, effect:"hyper_unbeatable", desc:"-45% SPA, +10% Range",
        passive:{ name:"Cannot Be Broken", desc:"Stuns on this unit last half as long. Every time it is stunned it gains -25% SPA for 10s. Stacks." } },
    "Undeniable":    { rarity:"Legendary", hyper:true, stats:{ rng:1.45, dmg:1.10 }, effect:"hyper_undeniable", desc:"+45% Range, +10% Dmg",
        passive:{ name:"Cannot Be Refused", desc:"Stuns on this unit last half as long. Every time it is stunned it gains +25% Range for 10s. Stacks." } },
    "Unfathomable":  { rarity:"Legendary", hyper:true, stats:{}, money:1.35, effect:"hyper_unfathomable", desc:"+35% Money Gain",
        passive:{ name:"Compounding Interest", desc:"This unit's money gain rises by a further +2.5% every wave, up to +100% (40 waves)." } },
    "Unretractable": { rarity:"Legendary", hyper:true, stats:{}, money:2.00, effect:"hyper_unretractable", desc:"+100% Money Gain",
        passive:{ name:"Diminishing Returns", desc:"This unit's money gain falls by 4% every wave. Big up front, worth less the longer the run drags on." } },

    /* --- Mythic ---
       `dot` scales damage-over-time this unit inflicts: `dmg` multiplies the tick, `dur` the length. */
    "Imbued":      { rarity:"Mythic", hyper:true, stats:{ dmg:1.40, spa:0.90 }, dot:{ dmg:1.30, dur:1.20 }, effect:"hyper_imbued",
        desc:"+40% Dmg, -10% SPA, +30% DOT Dmg, +20% DOT Duration",
        passive:{ name:"Saturation", desc:"For every enemy in range currently suffering a damage-over-time this unit inflicted, its DOT damage rises by a further +2.5%." } },
    "Restrained":  { rarity:"Mythic", hyper:true, stats:{}, effect:"hyper_restrained", desc:"-20% Dmg, +15% SPA … at first",
        passive:{ name:"The Vow Comes Due", desc:"For the first 25 waves after being placed this unit suffers -20% Damage and +15% SPA. On the 25th wave the restriction lifts and becomes +80% Damage and -60% SPA instead, but the unit permanently loses multi-hit if it had any." } },
    "Illusionary": { rarity:"Mythic", hyper:true, stats:{ dmg:1.35, spa:0.80, rng:1.45 }, effect:"hyper_illusionary",
        desc:"+35% Dmg, -20% SPA, +45% Range",
        passive:{ name:"Second Placement", desc:"MANUAL ABILITY: this unit can be placed again. Pick a new spot and it moves there instantly, keeping every buff and upgrade. Costs the same as placing it normally." } },
    "Blazing":     { rarity:"Mythic", hyper:true, stats:{ dmg:1.40, rng:1.30 }, effect:"hyper_blazing", addStatus:"black_flames",
        desc:"+40% Dmg, +30% Range, inflicts Black Flames",
        passive:{ name:"Stoking The Fire", desc:"This unit's attacks additionally inflict Black Flames. Hitting an enemy carrying Sun-Touched, Burn or Black Flames raises this unit's DOT damage by +20% for 10s. Stacks, and each stack keeps its own timer." } },
    "Joestar":     { rarity:"Mythic", hyper:true, stats:{}, money:1.50, effect:"hyper_joestar", desc:"+50% Money Gain",
        passive:{ name:"Bizarre Bloodline", desc:"For every ally in range that shares at least one tag with this unit, its money gain rises by a further +25%." } },

    /* --- Celestial --- */
    "Ethnarch":  { rarity:"Celestial", hyper:true, stats:{ dmg:2.75, spa:0.85, rng:0.85 }, effect:"hyper_ethnarch",
        desc:"+175% Dmg, -15% SPA, -15% Range",
        passive:{ name:"Rules Alone", desc:"This unit loses 10% of its Damage for every ally standing in its range, to a maximum of -50%. Farms, Support units, and anything that cannot currently attack don't count against it. With NO rivals in range it truly rules alone: +50% Damage and -15% SPA on top." } },
    "Warlord":   { rarity:"Celestial", hyper:true, stats:{ dmg:2.40, spa:0.80 }, costMult:2.0, effect:"hyper_warlard",
        desc:"+140% Dmg, -20% SPA, +100% Placement & Upgrade Cost",
        passive:{ name:"Bought In Blood", desc:"This unit gains +15% Damage for every $1,000 ever spent placing or upgrading it." } },
    "Sovereign": { rarity:"Celestial", hyper:true, stats:{ dmg:2.00, spa:0.90, rng:1.30 }, dot:{ dmg:1.20, dur:1.30 }, effect:"hyper_sovereign",
        desc:"+100% Dmg, -10% SPA, +30% Range, +20% DOT Dmg, +30% DOT Duration",
        passive:{ name:"Court Of Poison", desc:"For every ally standing in this unit's range, its DOT damage rises by a further +10%." } },
    "Emperor":   { rarity:"Celestial", hyper:true, stats:{ dmg:2.35, spa:1.20, rng:1.45, critChance:0.20, critDamage:0.40 }, effect:"hyper_emperor",
        desc:"+135% Dmg, +20% SPA, +45% Range, +20% Crit, +40% Crit Dmg",
        passive:{ name:"Unbroken Streak", desc:"Every critical hit grants +10% Crit Chance and +10% Crit Damage. Stacks up to 10 times, and holds for as long as this unit keeps critting. The moment an attack fails to crit, the whole streak is lost." } },
    "Khan":      { rarity:"Celestial", hyper:true, stats:{ dmg:1.95, spa:0.45, rng:1.20 }, barGain:1.25, effect:"hyper_khan",
        desc:"+95% Dmg, -55% SPA, +20% Range, +25% Bar Gain",
        passive:{ name:"The Horde Grows", desc:"This unit's special bars fill 25% faster, and it gains +1% Damage for every 1% those bars are filled. A unit with several bars stacks the effect across all of them." } },

    /* --- Ascender --- */
    "Unique":   { rarity:"Ascender", hyper:true, stats:{ dmg:3.25, spa:0.80, rng:0.75 }, effect:"hyper_unique",
        desc:"+225% Dmg, -20% SPA, -25% Range",
        passive:{ name:"One Of A Kind", desc:"This unit is ALWAYS shattered when removed, by selling, by an ability, by anything. There is no payout and no putting it back. If it is fed into a Fusion, every effect of this trait is DOUBLED on the result." } },
    "Monarch":  { rarity:"Ascender", hyper:true, stats:{ dmg:2.95, spa:0.70, rng:1.15 }, effect:"hyper_monarch",
        desc:"+195% Dmg, -30% SPA, +15% Range",
        passive:{ name:"Above It All", desc:"This unit cannot be stunned, debuffed OR buffed by anything. Every attempt to do any of those instead grants it +20% Damage for 10s. Stacks, and a new stack refreshes the timer on all of them." } },
    "Glitched": { rarity:"Ascender", hyper:true, stats:{ dmg:3.05, spa:1.40, rng:1.45 }, effect:"hyper_glitched",
        desc:"+205% Dmg, +40% SPA, +45% Range",
        passive:{ name:"[GLITCH]", desc:"Every so often this unit [GLITCH]es for 10s (30s cooldown): its size flickers anywhere between half and double every 0.25s, and every buff it receives is randomly worth between 25% and 125% of normal. Everything snaps back when the glitch ends." } },
    "Ruler":    { rarity:"Ascender", hyper:true, stats:{ dmg:2.80, spa:0.60, rng:1.20 }, multiHit:2, effect:"hyper_ruler",
        desc:"+180% Dmg, -40% SPA, +2 Multi-Hit",
        passive:{ name:"By Decree", desc:"This unit's attacks land 2 extra times, and every [On-Hit] passive it has now fires on EACH hit of a multi-hit instead of only the last one." } }
};

// The Hyper pool, split by rarity, for the reroll roller. Derived from TRAITS so there is only one
// place to add a new Hyper Trait.
const HYPER_TRAITS = Object.fromEntries(Object.entries(TRAITS).filter(([, t]) => t.hyper));
function isHyperTrait(name) { return !!(TRAITS[name] && TRAITS[name].hyper); }
// Hyper Traits unlock on a FULLY ascended unit: all 5 gold stars AND all 10 Ascension+ red stars.
function hasHyperTraits(sourceUnit) {
    return !!sourceUnit && (sourceUnit.stars || 0) >= 5 && (sourceUnit.redStars || 0) >= 10;
}

/* ================= BINDING VOWS =================
   A binding vow is a CONTRACT the unit makes with itself: accept a real restriction, gain real
   power. Each vow is TOGGLEABLE, bind yourself when you need the payoff, release it when the
   drawback would cost you the wave. Active vows count toward abilities that require N vows.
   `effects` are stat multipliers; `flag` marks vows whose drawback is behavioural, not statistical. */
const MAX_BINDING_VOWS = 5; // hard cap on simultaneously-active vows
const BINDING_VOWS = [
    {
        id: 'sacrifice', name: "Sacrifice", icon: "💀",
        restriction: "Shatter an ally to bind this vow. Releasing it will NOT bring them back.",
        reward: "+30% Damage, +30% Range, -23% SPA.",
        effects: { dmg: 1.30, rng: 1.30, spa: 0.77 },
        requiresSacrifice: true
    },
    {
        id: 'overtime', name: "Overtime", icon: "⏱️",
        restriction: "-50% Range.",
        reward: "+100% Damage.",
        effects: { dmg: 2.00, rng: 0.50 }
    },
    {
        id: 'solitude', name: "Solitude", icon: "🚫",
        restriction: "This unit can no longer receive ANY buffs from allies.",
        reward: "-40% SPA.",
        effects: { spa: 0.60 },
        flag: 'noExternalBuffs'
    },
    {
        id: 'silence', name: "Silence", icon: "🤐",
        restriction: "All of this unit's OTHER manual abilities are sealed while bound.",
        reward: "+150% Damage.",
        effects: { dmg: 2.50 },
        flag: 'sealAbilities'
    },
    {
        id: 'frailty', name: "Frailty", icon: "💔",
        restriction: "If an enemy reaches your base, this unit is shattered instantly.",
        reward: "+75% Damage, +75% Range, -43% SPA.",
        effects: { dmg: 1.75, rng: 1.75, spa: 0.57 },
        flag: 'shatterOnLeak'
    }
];

/* ================= TAG GIMMICKS =================
   Some TAGS carry a mechanic of their own, every unit wearing the tag inherits it. Listed in the
   passive menu after Equipment/Pets/Traits but before the unit's own passives.
   NOTE: the design doc calls these "Horse Racers"; the tag itself is canonically 'Horse Rider',
   which is what the units and their passives reference. */
const HORSE_COLLISION_RADIUS = 20;   // invisible rider-vs-rider proximity zone
const HORSE_BASE_SPEED = 60;         // default Horse Speed (px/sec) before boosts
const TAG_GIMMICKS = {
    'Horse Rider': {
        icon: '🐎', color: '#d68910',
        desc: "MOVING TOWER: Horse Riders never stand still. Place two or more and they link into a circuit between their spots and gallop around it forever, two ride back and forth, three run a triangle, four a rectangle, and so on. Their range and every passive travel with them. Each rider has its own HORSE SPEED stat (a 4th stat) that improves with upgrades, and an invisible Collision Zone that lets riders trigger passives off each other as they race past."
    },
    'Perfect': {
        icon: '💠', color: '#a29bfe',
        desc: "PERFECTED FORM: a unit that has finished becoming what it was trying to be. A Perfect unit's stun durations are 25% shorter, and it deals +10% Damage to any enemy already carrying a status effect."
    },
    'Pillarmen': {
        icon: '🗿', color: '#b9770e',
        desc: "PILLAR MAN: an ancient being in a body built to outlast anything. Every Pillarmen unit's stun durations are 25% shorter. Pillarmen also hit 50% harder against anything caught inside Kars (Light Pillar)'s [Shining] range."
    },
    'Turn-Based': {
        icon: '🎲', color: '#5dade2',
        desc: "WAIT YOUR TURN: these units fight in an order, earliest placed first, and only the one whose turn it is may swing. When it does, the next in line waits out that unit's attack speed before taking its own turn, so a slow unit holds the whole party up. A unit that cannot act, because nothing is in range or because it is stunned or asleep, passes its turn on rather than holding up the units behind it. To make up for the waiting, every member of the turn order gives all of them +15% Damage."
    },
    'Lightner': {
        icon: '🌟', color: '#f1c40f',
        desc: "RECRUITED: a Lightner always fights in the Turn-Based order, whether its sheet says so or not, and is eligible to be the PARTY COMMANDER. Certain passives claim the role for a specific unit; if nothing claims it, the first in the turn order takes it. One commander per match."
    },
    'Darkner': {
        icon: '🌑', color: '#8e44ad',
        desc: "RECRUITED: a Darkner always fights in the Turn-Based order, whether its sheet says so or not, and is eligible to be the PARTY COMMANDER. Certain passives claim the role for a specific unit; if nothing claims it, the first in the turn order takes it. One commander per match."
    },
    'Vampire': {
        icon: '🧛', color: '#922b21',
        desc: "VAMPIRIC: granted by the Stone Mask. A Vampire gains +5% Damage for every Bleeding enemy in its range, and its attacks inflict Bleed on top of whatever they already did. A unit that already inflicted Bleed inflicts Hemorrhage instead."
    }
};

/* ================= [SPOILERS!] =================
   Every series (and notable story arc) the roster draws from. The player picks any number of these
   in Settings and every unit carrying that tag gets censored on sight, name, art, passives, tags,
   evolutions. Nothing becomes unobtainable: a censored unit still summons, places, fights and
   evolves exactly as before, you just aren't shown what it is.

   `arcOf` marks a story arc inside a bigger series. Censoring the parent censors the arc too, but
   the arc can also be censored on its own (caught up on JoJo but not Steel Ball Run, say).
   `also` folds extra tags into one entry when they're never meaningfully separate. */
const SERIES_TAGS = [
    { tag: "Dragon Ball",     icon: "🐉", color: "#f5a623" },
    { tag: "Naruto",          icon: "🍥", color: "#e8703a" },
    { tag: "One Piece",       icon: "🏴‍☠️", color: "#3498db" },
    { tag: "Bleach",          icon: "💀", color: "#e67e22" },
    { tag: "Jujutsu Kaisen",  icon: "👁️", color: "#8e44ad" },
    { tag: "Hunter x Hunter", icon: "🃏", color: "#27ae60" },
    { tag: "JoJo",            icon: "⭐", color: "#f1c40f" },
    { tag: "SpongeBob",       icon: "🧽", color: "#f4d03f", also: ["Bikini Bottom"] },
    { tag: "Oshi no Ko",      icon: "🌟", color: "#e84393" },
    { tag: "Death Note",      icon: "📓", color: "#7f8c8d" },
    { tag: "Deltarune",       icon: "💛", color: "#f1c40f" },
    { tag: "Undertale",       icon: "❤️", color: "#e74c3c" },
    { tag: "Marvel",          icon: "🛡️", color: "#c0392b" },
    { tag: "Hellsing",        icon: "🦇", color: "#8b0000" },
    { tag: "Eminence",        icon: "🌑", color: "#5d3fd3" },
    { tag: "Overlord",        icon: "💀", color: "#16a085" },
    // --- Story arcs ---
    { tag: "Steel Ball Run",  icon: "🐎", color: "#c98a3d", arcOf: "JoJo" },
    { tag: "Chimera Ant",     icon: "🐜", color: "#16a085", arcOf: "Hunter x Hunter" }
];

const SPOILER_LABEL = "[SPOILERS!]";
const SPOILER_ICON  = "❓";

// Units the player has explicitly peeked at this session. Never saved, reloading re-hides them,
// so a one-off peek can't quietly undo the setting.
let revealedSpoilerUnits = new Set();

/* Every tag currently censored, with arcs and `also` tags folded in. */
function getActiveSpoilerTags() {
    const chosen = (typeof player !== 'undefined' && player.settings && player.settings.spoilerTags) || [];
    if (!chosen.length) return new Set();
    const out = new Set(chosen);
    SERIES_TAGS.forEach(s => {
        if (!out.has(s.tag)) return;
        (s.also || []).forEach(t => out.add(t));
    });
    // Censoring a series censors every arc inside it.
    SERIES_TAGS.forEach(s => {
        if (s.arcOf && out.has(s.arcOf)) {
            out.add(s.tag);
            (s.also || []).forEach(t => out.add(t));
        }
    });
    return out;
}

/* Is this unit datasheet currently hidden? Accepts a db, or anything carrying one. */
function isSpoiled(db) {
    if (!db) return false;
    if (db.db) db = db.db;                       // tolerate being handed a live Unit
    const active = getActiveSpoilerTags();
    if (!active.size) return false;
    if (revealedSpoilerUnits.has(db.id)) return false;
    return (db.tags || []).some(t => active.has(t));
}

/* Which series caused the censor, used to label the reveal button ("JoJo spoiler"). */
function spoilerSourceOf(db) {
    if (!db) return null;
    if (db.db) db = db.db;
    const active = getActiveSpoilerTags();
    const hit = (db.tags || []).find(t => active.has(t));
    if (!hit) return null;
    return SERIES_TAGS.find(s => s.tag === hit || (s.also || []).includes(hit)) || { tag: hit, icon: SPOILER_ICON, color: "#888" };
}

// --- Display accessors. Every render site goes through these instead of touching db fields. ---
function sName(db)  { return isSpoiled(db) ? SPOILER_LABEL : (db ? db.name : ''); }
function sIcon(db)  { return isSpoiled(db) ? SPOILER_ICON  : (db ? db.icon : '❔'); }
function sImage(db, src) { return isSpoiled(db) ? null : (src !== undefined ? src : (db ? db.image : null)); }
function sTags(db)  { return isSpoiled(db) ? [] : ((db && db.tags) || []); }
// Any free text that could give something away (passive text, ability names, gimmick blurbs).
function sText(db, text) { return isSpoiled(db) ? SPOILER_LABEL : text; }
// A censored unit's name must not leak through the Ascender gradient either.
function sNameStyle(db) { return isSpoiled(db) ? 'color:#8e8e8e; font-style:italic;' : unitNameStyle(db); }

/* The standard "this is hidden" block used wherever a passive/description list would go. */
function spoilerBlockHTML(db, what = 'passives') {
    const src = spoilerSourceOf(db);
    const color = (src && src.color) || '#8e8e8e';
    return `<div class="spoiler-block" style="border-color:${color};">
        <div class="spoiler-block-title" style="color:${color};">${(src && src.icon) || SPOILER_ICON} ${SPOILER_LABEL}</div>
        <div class="spoiler-block-sub">This unit's ${what} are hidden because you marked
            <b style="color:${color};">${(src && src.tag) || 'this series'}</b> as a spoiler.</div>
        <button class="spoiler-reveal-btn" onclick="revealSpoilerUnit(${db && db.id})">👁 Reveal anyway</button>
    </div>`;
}

/* ================= FARM PASSIVES =================
   Passive types that generate money per wave. A unit carrying one of these earns its `value` each
   wave (scaled by its upgrades' passive_val) and shows 💰/WAVE on its card instead of DMG/SPA,
   since these units never attack. Kept in one place so a new farm unit only has to be listed once
   rather than in the five separate spots that used to hard-code the list. */
const FARM_PASSIVE_TYPES = ['Farm', 'Farm v2', 'Krusty Krab', 'German Science Totally Found This Legally'];
// The farm passive on a passive list, or undefined if it isn't a farm unit.
function getFarmPassiveType(passives) {
    return FARM_PASSIVE_TYPES.find(t => (passives || []).some(p => p.type === t));
}

const UPGRADE_PATH_DEFAULT = [
    // Balance pass, Dec 9: was 1.5 / 2 / 3 / 5 / 6 (270x Damage at max), now about 50x.
    { cost: 250, effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
    { cost: 500, effects: { dmg: 2.0, spa: 0.9 }, desc: "+100% Dmg, -10% SPA" },
    { cost: 1000, effects: { dmg: 2.5, rng: 1.25 }, desc: "+150% Dmg, +25% Rng" },
    { cost: 2500, effects: { dmg: 3.0, aoeVal: 1.5 }, desc: "+200% Dmg, +50% AOE Size" },
    { cost: 5000, effects: { dmg: 2.2, spa: 0.85, rng: 1.2 }, desc: "+120% Dmg, -15% SPA, +20% Rng" }

];

const UNITS_DB = [
    // RARE
    { id: 1, name: "Krillin", rarity: "Rare", icon: "👨‍🦲", image: "img/units/rare/krillin.png", tags: ["Dragon Ball", "Human", "Hero", "Male"], stats: { dmg: 8, rng: 120, spa: 2.0 }, cost: 100, aoe: "Line", aoeVal: 10 },
    { id: 40, name: "Sakura", rarity: "Rare", icon: "🌸", image: "img/units/rare/sakura.png", tags: ["Naruto", "Human", "Hero", "Female"], stats: { dmg: 7, rng: 100, spa: 1.7 }, cost: 100, aoe: "Circle", aoeVal: 20 },
    { id: 2, name: "Speed Wagon", rarity: "Rare", icon: "🎩", image: "img/units/rare/speed_wagon.png", tags: ["JoJo", "Human", "Support", "Male"], stats: { dmg: 0, rng: 0, spa: 999 }, cost: 100, aoe: "None", passives: [{ type: 'Farm', value: 50, desc: "Generates $50 per wave. Upgrades increase amount."}], upgrades: [
        { cost: 400, effects: { passive_val: 2.0 }, desc: "Generate $100/wave" }, { cost: 600, effects: { passive_val: 3.0 }, desc: "Generate $150/wave" },
        { cost: 800, effects: { passive_val: 4.0 }, desc: "Generate $200/wave" }, { cost: 1000, effects: { passive_val: 5.0 }, desc: "Generate $250/wave" },
        { cost: 1200, effects: { passive_val: 6.0 }, desc: "Generate $300/wave" }
    ], evolvesTo: "Speed Wagon (Foundation)", evolutionCost: { Legendary: 2 } },
    { id: 76, name: "Mai Zen'in", rarity: "Rare", icon: "🔫", image: "img/units/rare/mai.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Female"], stats: { dmg: 5, rng: 200, spa: 5.0 }, cost: 0, aoe: "Line", aoeVal: 10, isSummonOnly: true, passives: [{ type: "Terrible Construction", desc: "Every 7th attack deals 1.5x damage."}] },
    { id: 79, name: "Rika (Vengeful)", rarity: "Rare", icon: "👻", image: "img/units/rare/rika.png", tags:["Jujutsu Kaisen", "Cursed Spirit", "Female"], stats: { dmg: 300, rng: 200, spa: 5.0 }, cost: 0, aoe: "Cone", aoeVal: 45, isSummonOnly: true, passives:[{ type: "'Yuta...'", desc: "This unit follows up any attack Yuta does." }, { type: "'Don't hurt Yuta...'", desc: "Anytime Yuta is stunned, debuffed, or otherwise 'harmed,' this unit gains 50% damage for 5s." }, { type: "Cursed by Love", desc: "This unit can only hit enemies Yuta targets and can only attack when passives state." }] },
    { id: 81, name: "Rika (True Love)", rarity: "Rare", icon: "👻", image: "img/units/rare/rika_true_love.png", tags:["Jujutsu Kaisen", "Cursed Spirit", "Female"], stats: { dmg: 800, rng: 250, spa: 4.0 }, cost: 0, aoe: "Cone", aoeVal: 60, isSummonOnly: true, passives:[{ type: "'Yuta...'", desc: "This unit follows up any attack Yuta does." }, { type: "'Don't hurt Yuta...'", desc: "Anytime Yuta is stunned, debuffed, or otherwise 'harmed,' this unit gains 50% damage for 5s." }, { type: "Cursed by Love", desc: "This unit can only hit enemies Yuta targets and can only attack when passives state." }, { type: "Special Grade Spirit", desc: "This unit cannot be sold, shattered, or destroyed by outside means." }, { type: "Authentic Mutual Love", desc: "During Yuta's Domain expansion, Rika can now attack on her own and gains +50% damage." }, { type: "[Maximum Output] Pure Love", desc: "MANUAL ABILITY: Next attack has +400% damage, +50% range, destroys shields, and stuns for 3s. Cannot attack for 60s after." }] },

    { id: 130, name: "Gohan (Kid)", rarity: "Rare", icon: "👦", image: "img/units/rare/gohan_kid.png", tags: ["Dragon Ball", "Saiyan", "Hero", "Male"], stats: { dmg: 10, rng: 125, spa: 1.9 }, cost: 110, aoe: "Circle", aoeVal: 20 },

    // EPIC
    { id: 3, name: "Goku", rarity: "Epic", icon: "👊", image: "img/units/epic/goku.png", tags: ["Dragon Ball", "Saiyan", "Hero", "Main Character", "Male"], stats: { dmg: 20, rng: 140, spa: 1.5 }, cost: 250, aoe: "Line", aoeVal: 15, evolvesTo: "Goku (SSJ)", evolutionCost: { Epic: 5, Legendary: 2 } },
    { id: 4, name: "Naruto", rarity: "Epic", icon: "🦊", image: "img/units/epic/naruto.png", tags: ["Naruto", "Human", "Hero", "Main Character", "Male"], stats: { dmg: 15, rng: 100, spa: 1.0 }, cost: 200, aoe: "Circle", aoeVal: 25 },
    { id: 5, name: "Luffy", rarity: "Epic", icon: "👒", image: "img/units/epic/luffy.png", tags: ["One Piece", "Human", "Hero", "Main Character", "Male"], stats: { dmg: 22, rng: 130, spa: 1.6 }, cost: 220, aoe: "Line", aoeVal: 12 },
    { id: 6, name: "Ichigo", rarity: "Epic", icon: "💀", image: "img/units/epic/ichigo.png", tags: ["Bleach", "Human", "Soul Reaper", "Main Character", "Male"], stats: { dmg: 35, rng: 110, spa: 2.2 }, cost: 300, aoe: "Cone", aoeVal: 35, isStageDrop: true, 
      evolvesTo: "Ichigo (Vizard)", evolutionCost: { Epic: 5, Mythic: 1 } },
    { id: 7, name: "Yuji", rarity: "Epic", icon: "✊", image: "img/units/epic/yuji.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Main Character", "Male"], stats: { dmg: 18, rng: 90, spa: 0.8 }, cost: 280, aoe: "Circle", aoeVal: 20, 
        isStageDrop: true,
        passives: [{ type: 'True Vessel', desc: "With Sukuna Finger: Replaces timer with 'ENCHAIN' manual ability. Vessel has no nerfs. Fallen buffs are doubled." }], 
        evolvesTo: ["Sukuna (Shibuya)", "Yuji (Shibuya)"], 
        evolutionCosts: [{ Epic: 5, Mythic: 1 }, { Epic: 5, Legendary: 2 }] 
    },
    { id: 45, name: "Patrick", rarity: "Epic", icon: "⭐", image: "img/units/epic/patrick.png", tags: ["SpongeBob", "Support", "Bikini Bottom", "Male"], stats: { dmg: 40, rng: 90, spa: 3.5 }, cost: 350, aoe: "Line", aoeVal: 70, 
        statuses: [{ type: 'confused', duration: 3 }],
        passives: [{ type: "Dumbest Man Alive", desc: "Confused enemies take 5% of Patrick's current damage every second." }],
        isStageDrop: true,
        evolvesTo: "Patrick (Star)", evolutionCost: { Epic: 5, Legendary: 3 }
    },
    { id: 60, name: "Killua", rarity: "Epic", icon: "🛹", image: "img/units/epic/killua.png", tags: ["Hunter x Hunter", "Human", "Hero", "Male"], stats: { dmg: 10, rng: 80, spa: 0.8 }, cost: 300, aoe: "Line", aoeVal: 15,
        isStageDrop: true,
        statuses: [{ type: 'stun', duration: 2 }],
        evolvesTo: "Killua (Electrified)", evolutionCost: { Epic: 5, Legendary: 1 }
    },

    { id: 131, name: "Vegeta", rarity: "Epic", icon: "🤴", image: "img/units/epic/vegeta.png", tags: ["Dragon Ball", "Saiyan", "Villain", "Male"], stats: { dmg: 24, rng: 130, spa: 1.6 }, cost: 280, aoe: "Circle", aoeVal: 25 },

    // LEGENDARY
    { id: 8, name: "Itatchi", rarity: "Legendary", icon: "👁️", image: "img/units/legendary/itatchi.png", tags: ["Naruto", "Human", "Villain", "Male"], stats: { dmg: 55, rng: 180, spa: 2.5 }, cost: 600, aoe: "Circle", aoeVal: 40, statuses: [{ type: 'burn' }], evolvesTo: "Itachi (Reanimated)", evolutionCost: { Legendary: 3, Mythic: 1 } },
    { id: 9, name: "Aizen", rarity: "Legendary", icon: "🦋", image: "img/units/legendary/aizen.png", tags: ["Bleach", "Soul Reaper", "Villain", "Male"], stats: { dmg: 75, rng: 145, spa: 4.0 }, cost: 450, aoe: "Cone", aoeVal: 45, statuses: [{ type: 'stun', duration: 3 }], evolvesTo: "Aizen (Traitor)", evolutionCost: { Legendary: 3, Mythic: 1 } },
    { id: 10, name: "Piccolo", rarity: "Legendary", icon: "💚", image: "img/units/legendary/piccolo.png", tags: ["Dragon Ball", "Namekian", "Hero", "Male"], stats: { dmg: 95, rng: 250, spa: 6.0 }, cost: 750, aoe: "Line", aoeVal: 10, statuses: [{ type: 'bleed' }] },
    { id: 22, name: "Ai (Singer)", rarity: "Legendary", icon: "🎤", image: "img/units/legendary/ai_singer.png", tags: ["Oshi no Ko", "Human", "Support", "Female"], stats: { dmg: 0, rng: 120, spa: 999 }, cost: 500, aoe: "None", passives: [{ type: 'Idol', desc: "Buffs allies in range by +(5% * Upgrade Level) Stats." }], evolvesTo: "Ai (Idol)", evolutionCost: { Legendary: 5, Mythic: 2 } },
    { id: 23, name: "Speed Wagon (Foundation)", rarity: "Legendary", icon: "🏢", image: "img/units/legendary/speed_wagon_foundation.png", tags: ["JoJo", "Human", "Support", "Money"], stats: { dmg: 0, rng: 0, spa: 999 }, cost: 75, aoe: "None", passives: [{ type: 'Farm v2', value: 200, desc: "Generates $200 per wave. Upgrades increase amount."}], isEvolved: true, upgrades: [
        { cost: 800, effects: { passive_val: 2.0 }, desc: "Generate $400/wave" }, { cost: 1200, effects: { passive_val: 3.0 }, desc: "Generate $600/wave" },
        { cost: 1600, effects: { passive_val: 4.0 }, desc: "Generate $800/wave" }, { cost: 2000, effects: { passive_val: 5.0 }, desc: "Generate $1000/wave" },
        { cost: 2400, effects: { passive_val: 6.0 }, desc: "Generate $1200/wave" }
    ]},
    { id: 36, name: "Yuji (Shibuya)", rarity: "Legendary", icon: "👊", image: "img/units/legendary/yuji_shibuya.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Main Character", "Male"], stats: { dmg: 80, rng: 105, spa: 2.0 }, cost: 550, aoe: "Circle", aoeVal: 25,
        passives: [
            { type: "Divergent Fist", desc: "Attacks have a delayed repeat hit (0.5s) for 50% Dmg. Breaks shields." },
            { type: 'True Vessel', desc: "With Sukuna Finger: Replaces timer with 'ENCHAIN' manual ability. Vessel has no nerfs. Fallen buffs are doubled." } 
        ], 
        evolvesTo: "Yuji (Shinjuku)", evolutionCost: { Legendary: 5, Mythic: 1 } 
    },
    { id: 46, name: "Patrick (Star)", rarity: "Legendary", icon: "⭐", image: "img/units/legendary/patrick_star.png", tags: ["SpongeBob", "Support", "Bikini Bottom", "Male"], stats: { dmg: 120, rng: 120, spa: 3.0 }, cost: 650, aoe: "Line", aoeVal: 85, 
        statuses: [{ type: 'confused', duration: 3 }],
        passives: [
            { type: "Dumbest Man Alive", desc: "Confused enemies take 5% of Patrick's current damage every second." },
            { type: "Smartest Man Alive", desc: "When confusion ends in range, 10% chance next attack deals 50% dmg in full AOE." }
        ],
        isEvolved: true
    },
    { id: 49, name: "Mr. Krabs", rarity: "Legendary", icon: "🦀", image: "img/units/legendary/mr_krabs.png", tags: ["SpongeBob", "Money", "Bikini Bottom", "Male"], stats: { dmg: 0, rng: 0, spa: 999 }, cost: 300, aoe: "None", 
        passives: [{ type: 'Krusty Krab', value: 700, desc: "Generates $700 per wave. Upgrades increase amount."}], 
        isStageDrop: true,
        upgrades: [
            { cost: 1000, effects: { passive_val: 1.5 }, desc: "Generate $1050/wave" }, 
            { cost: 2000, effects: { passive_val: 2.0 }, desc: "Generate $1400/wave" },
            { cost: 3500, effects: { passive_val: 2.5 }, desc: "Generate $1750/wave" }
        ],
        evolvesTo: "Mr. Krabs (Secret Formula)", evolutionCost: { Legendary: 5, Mythic: 2 } 
    },
    { id: 54, name: "Mori Buntarou", rarity: "Legendary", icon: "🧗", image: "img/units/legendary/mori_buntarou.png", tags: ["The Climber", "Human", "Support", "Male"], stats: { dmg: 0, rng: 100, spa: 999 }, cost: 600, aoe: "None", 
        passives: [
            { type: "Atop the World", desc: "Buffs allies in range with +25% Damage and +25% Range." },
            { type: "Solo Climber", desc: "If only one ally is in range, the buff is increased to +75% Damage and +50% Range." }
        ],
        isStageDrop: true
    },
    { id: 57, name: "Gon", rarity: "Legendary", icon: "🎣", image: "img/units/legendary/gon.png", tags: ["Hunter x Hunter", "Human", "Hero", "Main Character", "Male"], stats: { dmg: 60, rng: 160, spa: 3.0 }, cost: 650, aoe: "Circle", aoeVal: 25,
        isStageDrop: true,
        evolvesTo: "Gon (Jajanken)", evolutionCost: { Legendary: 5, Mythic: 2 }
    },
    { id: 61, name: "Killua (Electrified)", rarity: "Legendary", icon: "⚡️", image: "img/units/legendary/killua_electrified.png", tags: ["Hunter x Hunter", "Human", "Hero", "Male"], stats: { dmg: 40, rng: 150, spa: 0.5 }, cost: 800, aoe: "Line", aoeVal: 30,
        isEvolved: true,
        statuses: [{ type: 'stun', duration: 2.5 }],
        passives: [
            { type: "Electric Nen", desc: "Enemies stunned by this unit instantly take 15% of its damage." },
            { type: "'You're going no where!'", desc: "If an enemy exits this unit's range, they are stunned for 5s." }
        ],
        evolvesTo: "Killua (Godspeed)", evolutionCost: { Legendary: 5, Mythic: 3 }
    },
    { id: 68, name: "Aoi Todo", rarity: "Legendary", icon: "👏", image: "img/units/legendary/todo.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], isStageDrop: true, stats: { dmg: 70, rng: 120, spa: 2.8 }, cost: 700, aoe: "Line", aoeVal: 60, passives: [{ type: "[Black Flash!]", desc: "15% for a Black Flash of 2.5x damage. (20% if Yuji is in range)." }], evolvesTo: "Aoi Todo (Besto Friendo)", evolutionCost: { Legendary: 5, Mythic: 2 }},
    { id: 70, name: "Choso", rarity: "Legendary", icon: "🩸", image: "img/units/legendary/choso.png", tags: ["Jujutsu Kaisen", "Cursed Womb", "Male"], isStageDrop: true, stats: { dmg: 65, rng: 150, spa: 1.0 }, cost: 850, aoe: "Line", aoeVal: 50, statuses: [{ type: 'bleed' }], passives: [{ type: "Cursed Womb: Death Painting", desc: "This unit does 30% more damage to bleeding enemies. Every time this unit applies bleed to an enemy who did not already have it, increase damage by 5% (cap of 50%)." }, { type: "Blood Manipulation", desc: "MANUAL ABILITY - On use, select a mode: Piercing Blood (Low Dmg, Fast SPA, Line), Supernova (High Dmg, Slow SPA, Full AOE), Slicing Exorcism (Highest Dmg, Slowest SPA, 3x Rng), or Flowing Red Scale (Default, debuff immune)." }], evolvesTo: "Choso (Wing King)", evolutionCost: { Legendary: 5, Mythic: 2 } },
    { id: 72, name: "Kashimo", rarity: "Legendary", icon: "⚡", image: "img/units/legendary/kashimo.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], isStageDrop: true, stats: { dmg: 36, rng: 150, spa: 0.8 }, cost: 900, aoe: "Circle", aoeVal: 50, statuses: [{ type: 'stun', duration: 1.5 }], passives: [{ type: "Cursed Energy Nature", desc: "Stun immunity does not apply to this unit's attacks." }, { type: "'Where is he?!'", desc: "Deals 1.5x damage to a random enemy in range every attack. If Sukuna is in range, this effect is disabled and this unit gains +50% damage instead." }, { type: "'Is this a player?'", desc: "Upon hitting an enemy for the first time, deal 1.5x damage." }], evolvesTo: "Kashimo (Mythical Beast Amber)", evolutionCost: { Legendary: 5, Mythic: 3 } },

    { id: 132, name: "Goku (Black)", rarity: "Legendary", icon: "🌑", image: "img/units/legendary/goku_black.png", tags: ["Dragon Ball", "Saiyan", "Villain", "Male"], stats: { dmg: 55, rng: 150, spa: 1.4 }, cost: 550, aoe: "Line", aoeVal: 18,
        statuses: [{ type: 'black_flames' }],
        passives: [{ type: "Black Flames", desc: "Attacks inflict Black Flames, cursed damage over time, stronger than Burn." }]
    },
    { id: 134, name: "Joseph (Young)", rarity: "Legendary", icon: "🧣", image: "img/units/legendary/joseph_young.png", tags: ["JoJo", "Human", "Hero", "Male"], stats: { dmg: 70, rng: 160, spa: 2.2 }, cost: 600, aoe: "Circle", aoeVal: 22,
        isStageDrop: true,
        passives: [{ type: "Clacker Balls", desc: "Each time this unit hits the same enemy, deal +10% more damage to them (stacks up to +100%)." }],
        evolvesTo: "Joseph (Hermit Purple)", evolutionCost: { Legendary: 5, Mythic: 1 }
    },

    // MYTHIC
    { id: 11, name: "Rukia", rarity: "Mythic", icon: "❄️", image: "img/units/mythic/rukia.png", tags: ["Bleach", "Soul Reaper", "Hero", "Female"], stats: { dmg: 80, rng: 140, spa: 1.2 }, cost: 1200, aoe: "Cone", aoeVal: 20, statuses: [{ type: 'freeze' }], passives: [{ type: 'Icy', desc: "Frozen enemies stay frozen until this unit attacks them again." }], evolvesTo: "Rukia (Bankai)", evolutionCost: { Mythic: 3, Celestial: 1 } },
    { id: 12, name: "Aokiji", rarity: "Mythic", icon: "🧊", image: "img/units/mythic/aokiji.png", tags: ["One Piece", "Human", "Villain", "Male"], stats: { dmg: 150, rng: 200, spa: 5.0 }, cost: 1250, aoe: "Full", aoeVal: 0, statuses: [{ type: 'freeze' }], passives: [{ type: 'Motivation', desc: "Gains 5% attack speed on hit, max 50%." }] },
    { id: 34, name: "Dabura", rarity: "Mythic", icon: "😈", image: "img/units/mythic/dabura.png", tags: ["Jujutsu Kaisen", "Demon", "Villain", "Male"], stats: { dmg: 45, rng: 55, spa: 15.0 }, cost: 850, aoe: "Line", aoeVal: 25, passives: [
        { type: 'LIGHT & [---]', desc: "SPA decreases by 5% every attack until 0.5s." }
    ], evolvesTo: "Dabura (Lightspeed)", evolutionCost: { Mythic: 5, Celestial: 1 } },
    { id: 44, name: "The Bob", rarity: "Mythic", icon: "🧽", image: "img/units/mythic/the_bob.png", tags: ["SpongeBob", "Hero", "Bikini Bottom", "Male"], stats: { dmg: 60, rng: 80, spa: 2.0 }, cost: 600, aoe: "Circle", aoeVal: 35,
        passives: [{ type: "I'm Ready", desc: "10% damage per enemy in range, cap of 50%." }],
        isStageDrop: true,
        evolvesTo: "The Bob (Fry Cook)", evolutionCost: { Mythic: 3 }
    },
    { id: 47, name: "Squidward", rarity: "Mythic", icon: "🐙", image: "img/units/mythic/squidward.png", tags: ["SpongeBob", "Bikini Bottom", "Male"], stats: { dmg: 90, rng: 250, spa: 4.0 }, cost: 800, aoe: "Line", aoeVal: 25, 
        statuses: [{ type: 'bleed' }],
        passives: [{ type: "The Worst Clarinet Player of Today", desc: "Enemies inflicted with bleed in range lose 25% speed." }],
        isStageDrop: true,
        evolvesTo: "Squidward (Sour Note)", evolutionCost: { Mythic: 5 }
    },
    { id: 50, name: "Mr. Krabs (Secret Formula)", rarity: "Mythic", icon: "🍔", image: "img/units/mythic/mr_krabs_secret_formula.png", tags: ["SpongeBob", "Money", "Bikini Bottom", "Male"], stats: { dmg: 0, rng: 0, spa: 999 }, cost: 500, aoe: "None", 
        passives: [
            { type: 'Krusty Krab', value: 700, desc: "Generates $700 per wave. Upgrades increase amount."},
            { type: 'The Secret Formula', desc: "Manual Ability: Click a unit on field to apply a 50% damage buff to for 10s. 45s CD."}
        ], 
        isEvolved: true,
        upgrades: [
            { cost: 1500, effects: { passive_val: 1.5 }, desc: "Generate $1050/wave" }, 
            { cost: 3000, effects: { passive_val: 2.0 }, desc: "Generate $1400/wave" },
            { cost: 5000, effects: { passive_val: 3.0 }, desc: "Generate $2100/wave" }
        ]
    },
    { id: 56, name: "Uraume (Frozen Star)", rarity: "Mythic", icon: "❄️", image: "img/units/mythic/uraume_frozen_star.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Villain", "Male"], stats: { dmg: 40, rng: 200, spa: 4.5 }, cost: 0, aoe: "Cone", aoeVal: 85, statuses: [{ type: 'freeze', duration: 3 }],
        passives: [
            { type: "Frost Calm", desc: "Deals 15% current damage to enemy when applied freeze." },
            { type: "Icefall", desc: "Deals 30% current damage to enemy when freeze expires in range." }
        ],
        isStageDrop: false, isEvolved: true
    },
    { id: 62, name: "Killua (Godspeed)", rarity: "Mythic", icon: "💨", image: "img/units/mythic/killua_godspeed.png", tags: ["Hunter x Hunter", "Human", "Hero", "Male"], stats: { dmg: 75, rng: 190, spa: 0.2 }, cost: 1600, aoe: "Line", aoeVal: 45,
        isEvolved: true,
        statuses: [{ type: 'stun', duration: 3 }],
        passives: [
            { type: "Electric Nen", desc: "Enemies stunned by this unit instantly take 15% of its damage." },
            { type: "'You're going no where!'", desc: "If an enemy exits this unit's range, they are stunned for 5s." },
            { type: "The Speed of Divine", desc: "SPA decreases by 5% every attack until it reaches 0.1s, then it resets." },
            { type: "Wish Girl", desc: "MANUAL ABILITY - ONE USE - Opens a menu: Revive a shattered unit, get 5x money by sacrificing a farm, or get 2.5x permanent damage on a unit by sacrificing another." }
        ]
    },
    { id: 63, name: "Netero", rarity: "Mythic", icon: "🙏", image: "img/units/mythic/netero.png", tags: ["Hunter x Hunter", "Human", "Hero", "Male"], stats: { dmg: 180, rng: 200, spa: 4.5 }, cost: 1300, aoe: "Line", aoeVal: 90,
        isStageDrop: true,
        passives: [
            { type: "100-Type Guanyin Bodhisattva", desc: "+2% damage & -2% SPA per attack. Resets at 100th attack." },
            { type: "Unmatched Physicality", desc: "If strongest unit in range, +25% Damage & Range." }
        ],
        evolvesTo: "Netero (100 Hands)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 65, name: "Meruem", rarity: "Mythic", icon: "🐜", image: "img/units/mythic/meruem.png", tags: ["Hunter x Hunter", "Chimera Ant", "Villain", "Male"], stats: { dmg: 220, rng: 150, spa: 2.5 }, cost: 1400, aoe: "Cone", aoeVal: 75,
        isStageDrop: true,
        statuses: [{ type: 'bleed' }],
        passives: [
            { type: "The King of Ants", desc: "25% chance to summon a Dark Ant (2.5x Dmg HP) instead of attacking." },
            { type: "Devour", desc: "+5% Dmg & +1% SPA per kill." },
            { type: "Gungi", desc: "MANUAL ABILITY (TOGGLE - 0.5s CD): Stop attacking to gain +1% Dmg/sec for next attack." }
        ],
        evolvesTo: "Meruem (King)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 67, name: "Higaruma", rarity: "Mythic", icon: "⚖️", image: "img/units/mythic/higaruma.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], isStageDrop: true, stats: { dmg: 250, rng: 145, spa: 3.25 }, cost: 1500, aoe: "Circle", aoeVal: 100, passives: [{ type: "Untapped Potential", desc: "10% chance on attack to permanently increase Damage by 5% and Range by 7.5%." }, { type: "Jujutsu Prodigy", desc: "Instantly follow up each attack with a second hit for 50% damage." }, { type: "The Judge's Gavel", desc: "After each attack, randomize stats: +/-50% Dmg, +/-25% SPA, +/-50% Rng. A perfect roll becomes permanent." }], evolvesTo: "Higaruma (Death Penalty)", evolutionCost: { Mythic: 5, Celestial: 2 } },
    { id: 78, name: "Yuta", rarity: "Mythic", icon: "💍", image: "img/units/mythic/yuta.png", tags:["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], stats: { dmg: 160, rng: 150, spa: 2.0 }, cost: 1500, aoe: "Circle", aoeVal: 40, statuses: [{ type: 'bleed' }], passives:[{ type: "'Come forth... Rika..!'", desc: "Upon placement, summon 'Rika (Vengeful)'." }, { type: "Katana Infusion Training", desc: "Enemies inflicted with bleed take 1.5x more damage from this unit." }, { type: "Near-Endless Energy", desc: "Enemies within 25% of this unit's range take 5% damage per second." }], evolvesTo: "Yuta (True Love)", evolutionCost: { Mythic: 5, Celestial: 2 } },
    { id: 77, name: "Maki Zen'in", rarity: "Mythic", icon: "👓", image: "img/units/mythic/maki.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Female"], stats: { dmg: 130, rng: 130, spa: 2.0 }, cost: 1200, aoe: "Circle", aoeVal: 40, statuses: [{ type: 'bleed' }], passives: [{ type: "Heavenly Restriction", desc: "This unit cannot be buffed or debuffed by other units." }, { type: "Other Half", desc: "This unit summons in Mai Zen’in when placed." }], evolvesTo: ["Maki Zen'in (Fully Realized Restriction)", "Mai (Mournful)"], evolutionCosts: [{ Mythic: 5, Celestial: 1 }, { Mythic: 5, Legendary: 3 }] },

    // EVOLVED MYTHICS
    { id: 13, name: "Sukuna (Shibuya)", rarity: "Mythic", icon: "👹", image: "img/units/mythic/sukuna_shibuya.png", tags: ["Jujutsu Kaisen", "Cursed Spirit", "Villain", "Male"], stats: { dmg: 250, rng: 180, spa: 10 }, cost: 1450, aoe: "Circle", aoeVal: 100, statuses: [{ type: 'burn' }], passives: [{ type: 'Until I Say', desc: "Enemies entering range are stunned for 5s (once per enemy)." }], isEvolved: true, evolvesTo: "Sukuna (Shadows)", evolutionCost: { Mythic: 5, Celestial: 1 } },
    { id: 14, name: "Goku (SSJ)", rarity: "Mythic", icon: "👱", image: "img/units/mythic/goku_ssj.png", tags: ["Dragon Ball", "Saiyan", "Hero", "Main Character", "Male"], stats: { dmg: 120, rng: 160, spa: 2.5 }, cost: 500, aoe: "Line", aoeVal: 25, passives: [{ type: 'Lend Me Your Energy', desc: "Gains +5% damage for each allied unit in range." }], isEvolved: true },
    { id: 15, name: "Ichigo (Vizard)", rarity: "Mythic", icon: "🎭", image: "img/units/mythic/ichigo_vizard.png", tags: ["Bleach", "Human", "Soul Reaper", "Main Character", "Male"], stats: { dmg: 180, rng: 160, spa: 3.0 }, cost: 750, aoe: "Cone", aoeVal: 45, statuses: [{ type: 'bleed' }], passives: [{ type: 'Hollow Mask', desc: "Every 3 attacks, gains 50% damage boost on the next attack." }], isEvolved: true, evolvesTo: ["Ichigo (Mugetsu)", "Ichigo (Vastolorde)"], evolutionCosts: [{ Mythic: 5, Celestial: 2 }, { Mythic: 5, Celestial: 2, vastolorde_mask: 1 }] },
    { id: 16, name: "Itachi (Reanimated)", rarity: "Mythic", icon: "🧟", image: "img/units/mythic/itachi_reanimated.png", tags: ["Naruto", "Human", "Villain", "Male"], stats: { dmg: 145, rng: 250, spa: 2.5 }, cost: 600, aoe: "Circle", aoeVal: 60, passives: [{ type: 'Mangekyō', desc: "Attacks rotate: Burn -> Stun -> Bleed." }], isEvolved: true },
    { id: 17, name: "Aizen (Traitor)", rarity: "Mythic", icon: "🕴️", image: "img/units/mythic/aizen_traitor.png", tags: ["Bleach", "Soul Reaper", "Villain", "Male"], stats: { dmg: 220, rng: 170, spa: 6.5 }, cost: 550, aoe: "Cone", aoeVal: 180, statuses: [{ type: 'confused', duration: 3 }], passives: [{ type: 'According to Plan', desc: "+25% Dmg & -10% SPA for every enemy confused by Aizen." }], isEvolved: true, evolvesTo: "Aizen (Hogyoku)", evolutionCost: { Mythic: 5, Celestial: 2 } },
    { id: 31, name: "Sukuna (Shadows)", rarity: "Mythic", icon: "👤", image: "img/units/mythic/sukuna_shadows.png", tags: ["Jujutsu Kaisen", "Cursed Spirit", "Villain", "Male"], stats: { dmg: 600, rng: 220, spa: 8.0 }, cost: 2500, aoe: "Cone", aoeVal: 35, isEvolved: true, passives: [
        { type: '10 Shadows', desc: "Attacks cycle through 10 Shikigami with different effects. Step 7 buffs allies instead of attacking." }
    ], evolvesTo: "Sukuna (Heian)", evolutionCost: { Celestial: 5 } },
    { id: 24, name: "Ai (Idol)", rarity: "Mythic", icon: "🎵", image: "img/units/mythic/ai_idol.png", tags: ["Oshi no Ko", "Human", "Support", "Female"], stats: { dmg: 0, rng: 150, spa: 999 }, cost: 450, aoe: "None", passives: [{ type: 'Idol v2', desc: "Buffs allies in range by +(10% * Upgrade Level) Stats." }], isEvolved: true },
    { id: 26, name: "Jotaro (Star Platinum)", rarity: "Mythic", icon: "👊", image: "img/units/mythic/jotaro_star_platinum.png", tags: ["JoJo", "Human", "Hero", "Main Character", "Male"], stats: { dmg: 10, rng: 100, spa: 0.3 }, cost: 400, aoe: "Line", aoeVal: 55, passives: [{ type: 'Yare yare daze...', desc: "Damage increases by 1% for every second he hasn't attacked. Removed on attack." }], evolvesTo: "Jotaro (SP:World)", evolutionCost: { Mythic: 3 } },
    { id: 27, name: "Jotaro (SP:World)", rarity: "Mythic", icon: "⏱️", image: "img/units/mythic/jotaro_sp_world.png", tags: ["JoJo", "Human", "Hero", "Main Character", "Male"], stats: { dmg: 80, rng: 110, spa: 0.8 }, cost: 800, aoe: "Line", aoeVal: 75, passives: [
        { type: 'Yare yare daze...', desc: "Damage increases by 1% for every second he hasn't attacked. Removed on attack." },
        { type: 'Star Platinum: The World', desc: "Manual Ability: Timestops, freezing all enemies in range for 3s. 30s cooldown." }
    ], isEvolved: true, evolvesTo: "Jotaro (Stone Ocean)", evolutionCost: { Legendary: 15, Mythic: 5 } },
    { id: 37, name: "Yuji (Shinjuku)", rarity: "Mythic", icon: "🗡️", image: "img/units/mythic/yuji_shinjuku.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Main Character", "Male"], stats: { dmg: 175, rng: 120, spa: 1.5 }, cost: 1350, aoe: "Circle", aoeVal: 35, 
        passives: [
            { type: "New Shrine / Blood Manipulation", desc: "Attacks rotate between Shrine (Dmg boost) and Blood (Line AOE, Statuses)." },
            { type: "[Black Flash!]", desc: "15% chance for 2.5x Dmg. Grants +15% Dmg buff for 25s. Stacking Consecutive BF chance (+5% each, up to 40%)." },
            { type: 'True Vessel', desc: "With Sukuna Finger: Replaces timer with 'ENCHAIN' manual ability. Vessel has no nerfs. Fallen buffs are doubled." } 
        ], 
        evolvesTo: "Yuji (Modulo)", evolutionCost: { Mythic: 5, Celestial: 2 } 
    },
    { id: 41, name: "Mahito", rarity: "Mythic", icon: "🧟‍♂️", image: "img/units/mythic/mahito.png", tags: ["Jujutsu Kaisen", "Cursed Spirit", "Villain", "Male"], stats: { dmg: 60, rng: 110, spa: 2.0 }, cost: 700, aoe: "Circle", aoeVal: 25, 
        statuses: [{ type: 'transfiguration' }],
        passives: [
            { type: 'Idle Transfiguration', desc: "+15% Damage per Transfiguration stack on target, counting up to 20 stacks." }
        ],
        evolvesTo: "Mahito (Shibuya)", evolutionCost: { Mythic: 3, Legendary: 5 }
    },
    { id: 42, name: "Mahito (Shibuya)", rarity: "Mythic", icon: "🧟‍♂️", image: "img/units/mythic/mahito_shibuya.png", tags: ["Jujutsu Kaisen", "Cursed Spirit", "Villain", "Male"], stats: { dmg: 140, rng: 130, spa: 1.8 }, cost: 1200, aoe: "Line", aoeVal: 50, 
        statuses: [{ type: 'transfiguration' }],
        passives: [
            { type: 'Idle Transfiguration', desc: "+15% Damage per Transfiguration stack on target, counting up to 20 stacks." },
            { type: "[Black Flash!]", desc: "15% chance for 2.5x Dmg. Grants +15% Dmg buff for 25s. Stacking Consecutive BF chance (+5% each, up to 40%)." },
            { type: 'Self Embodiment Of Perfection', desc: "Manual Ability: For 15s, enemies in range gain 1 Transfiguration stack/sec. 75s CD." }
        ],
        isEvolved: true,
        evolvesTo: "Mahito (Perfection)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 48, name: "Squidward (Sour Note)", rarity: "Mythic", icon: "🎵", image: "img/units/mythic/squidward_sour_note.png", tags: ["SpongeBob", "Bikini Bottom", "Male"], stats: { dmg: 180, rng: 300, spa: 3.5 }, cost: 1400, aoe: "Line", aoeVal: 35, 
        statuses: [{ type: 'bleed' }],
        passives: [
            { type: "The Worst Clarinet Player of Today", desc: "Enemies inflicted with bleed in range lose 25% speed." },
            { type: "Egg Sucker", desc: "Every enemy that dies in range gives +0.5% dmg (cap 90%) and +1% range (cap 120%)." },
            { type: "Clarinet Practice", desc: "Manual Ability: 200% dmg in range, inflicts bleed full AOE. Dmg increases 20% per use. 80s CD." }
        ],
        isEvolved: true
    },
    { id: 51, name: "The Bob (Fry Cook)", rarity: "Mythic", icon: "👨‍🍳", image: "img/units/mythic/the_bob_fry_cook.png", tags: ["SpongeBob", "Hero", "Bikini Bottom", "Male"], stats: { dmg: 150, rng: 100, spa: 2.0 }, cost: 1100, aoe: "Circle", aoeVal: 40, 
        passives: [
            { type: "I'm Ready", desc: "10% damage per enemy in range, cap of 50%." },
            { type: "Krusty Krab Fry Cook", desc: "Attacks apply 'Seared'. Seared does 50% damage over 8s and does not stack." }
        ],
        isEvolved: true,
        evolvesTo: "The Bob (Employee of the Month)", evolutionCost: { Mythic: 5, Celestial: 1 }
    },
    { id: 58, name: "Gon (Jajanken)", rarity: "Mythic", icon: "👊", image: "img/units/mythic/gon_jajanken.png", tags: ["Hunter x Hunter", "Human", "Hero", "Main Character", "Male"], stats: { dmg: 200, rng: 190, spa: 3.0 }, cost: 1500, aoe: "Line", aoeVal: 35,
        isEvolved: true,
        passives: [{ type: "Rock, Paper, Scissors!", desc: "Rotates attacks: Rock (Line, Confuse), Paper (Circle, Stun), Scissors (Cone, Bleed)." }],
        evolvesTo: "Gon (Rage)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 69, name: "Aoi Todo (Besto Friendo)", rarity: "Mythic", icon: "👏", image: "img/units/mythic/todo_besto_friendo.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], isEvolved: true, stats: { dmg: 180, rng: 140, spa: 2.5 }, cost: 1300, aoe: "Line", aoeVal: 70, passives: [{ type: "[Black Flash!]", desc: "15% for a Black Flash of 2.5x damage. (20% if Yuji is in range)." }, { type: "Idol Encouragement", desc: "During the last 5 waves of a match, gain -50% SPA." }, { type: "BROTHER!", desc: "When Yuji is in range, become Full AOE, attacks inflict 0.5s Confuse, and gain +30% Damage." }, { type: "'Let him leave you behind?'", desc: "Upon Yuji landing a black flash, follow up with your own. (60s cooldown)" }, { type: "Boogie Woogied", desc: "Gains 5% stacking damage (cap 50%) each time this unit swaps with a rock." }, { type: "Rock Throw", desc: "MANUAL ABILITY: Place a rock on the map (max 2)." }, { type: "BOOGIE WOOGIE", desc: "MANUAL ABILITY: Swap positions with a chosen rock." }] },
    { id: 71, name: "Choso (Wing King)", rarity: "Mythic", icon: "🩸", image: "img/units/mythic/choso_wing_king.png", tags: ["Jujutsu Kaisen", "Cursed Womb", "Male"], isEvolved: true, stats: { dmg: 150, rng: 180, spa: 1.0 }, cost: 1400, aoe: "Line", aoeVal: 50, statuses: [{ type: 'bleed' }], passives: [{ type: "Cursed Womb: Death Painting", desc: "This unit does 30% more damage to bleeding enemies. Every time this unit applies bleed to an enemy who did not already have it, increase damage by 5% (cap of 50%)." }, { type: "Blood Manipulation", desc: "MANUAL ABILITY - On use, select a mode: Piercing Blood (Low Dmg, Fast SPA, Line), Supernova (High Dmg, Slow SPA, Full AOE), Slicing Exorcism (Highest Dmg, Slowest SPA, 3x Rng), or Flowing Red Scale (Default, debuff immune)." }, { type: "‘YUUJIIII!!!”", desc: "If Yuji is in range, buff this unit’s damage and range by 30% and decrease Yuji’s SPA by 20%." }, { type: "“Thank you, Yuji. For becoming my little brother.”", desc: "If this unit is shattered while [Wing King] is active, buff all JJK units by 40% (60% for Yuji), excluding Sukuna." }, { type: "[Wing King]", desc: "Once per match, prevent being sold/shattered. Activate [Wing King] mode: -45% SPA, +55% Dmg, +25% Rng, and attacks inflict Hemorrhage & Poison." }] },
    { id: 73, name: "Kashimo (Mythical Beast Amber)", rarity: "Mythic", icon: "⚡", image: "img/units/mythic/kashimo_mba.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male", "Strongest"], isEvolved: true, stats: { dmg: 60, rng: 170, spa: 0.5 }, cost: 1600, aoe: "Circle", aoeVal: 90, statuses: [{ type: 'stun', duration: 2 }], passives: [{ type: "Cursed Energy Nature", desc: "Stun immunity does not apply to this unit's attacks." }, { type: "'Where is he?!'", desc: "Deals 1.5x damage to a random enemy in range every attack. If Sukuna is in range, this effect is disabled and this unit gains +50% damage instead." }, { type: "'Is this a player?'", desc: "Upon hitting an enemy for the first time, deal 1.5x damage." }, { type: "[MYTHICAL BEAST AMBER]", desc: "MANUAL ABILITY (ONE USE): For 60s, gain +5% damage per second. Shatters afterwards. Auto-activates near Sukuna (Heian)." }, { type: "Conduit", desc: "Hitting a stunned enemy deals 2x damage." }, { type: "Head Start", desc: "If this unit's SPA is the lowest of all allies, gain +25% damage. If not, lower SPA by 0.1 every second until it is." }, { type: "Electrical Discharge", desc: "If this unit is shattered, stun all enemies in range for 5s, grant allies -25% SPA, and deal 200% current damage to all enemies in range." }] },

    { id: 133, name: "Nanami (Parade)", rarity: "Mythic", icon: "🔪", image: "img/units/mythic/nanami_parade.png", tags: ["Jujutsu Kaisen", "Sorcerer", "Hero", "Male"], stats: { dmg: 110, rng: 200, spa: 2.0 }, cost: 800, aoe: "Line", aoeVal: 30,
        passives: [
            { type: "Record Holder", desc: "This unit can [Black Flash]. Every consecutive Black Flash raises the chance by 25%. After the 4th Black Flash lands, permanently +50% Damage and the Black Flash chance resets." },
            { type: "My Tool", desc: "If 'Nanami's Cleaver' is equipped, this unit always lands its 2x damage boost, no matter what." },
            { type: "Depend on Me", desc: "Each time this unit lands a Black Flash, buff all allies in range by +20% Damage." }
        ]
    },
    { id: 135, name: "Joseph (Hermit Purple)", rarity: "Mythic", icon: "💜", image: "img/units/mythic/joseph_hermit_purple.png", tags: ["JoJo", "Human", "Hero", "Male"], stats: { dmg: 180, rng: 230, spa: 1.8 }, cost: 750, aoe: "Line", aoeVal: 30,
        isEvolved: true,
        statuses: [{ type: 'stun', duration: 2.5 }],
        passives: [
            { type: "Hamon Infusion", desc: "Hitting a stunned enemy deals +20% Damage." },
            { type: "Hermit Purple", desc: "Hitting a stunned enemy has a 25% chance to remove its stun cooldown, letting it be stunned again." }
        ],
        evolvesTo: "Joseph (Old)", evolutionCost: { Mythic: 5, Legendary: 5 }
    },
    { id: 136, name: "Joseph (Old)", rarity: "Mythic", icon: "👴", image: "img/units/mythic/joseph_old.png", tags: ["JoJo", "Human", "Support", "Male"], stats: { dmg: 0, rng: 200, spa: 999 }, cost: 500, aoe: "None",
        isEvolved: true,
        passives: [
            { type: "Retirement Funds", desc: "All farms in range earn +30% more money (+5% per upgrade on this unit)." },
            { type: "Jojo!", desc: "All units with the 'JoJo' tag in range gain +20% Damage." },
            { type: "Family Tree", desc: "Automatically placed for free (next to a farm) whenever a farm unit is placed." }
        ]
    },

    // CELESTIALS
    { id: 18, name: "Gogeta (Angel)", rarity: "Celestial", icon: "✨", image: "img/units/celestial/gogeta_angel.png", tags: ["Dragon Ball", "Saiyan", "Fusion", "Hero", "Male"], stats: { dmg: 350, rng: 150, spa: 0.5 }, cost: 550, aoe: "Circle", aoeVal: 30, passives: [{ type: 'Soul Punisher', desc: "Removes 15% of enemy current HP on hit." }, { type: 'Fusion', desc: "Swaps between Circle and Line AOE every attack." }] },
    { id: 19, name: "Vegito (Ki-Blade)", rarity: "Celestial", icon: "⚔️", image: "img/units/celestial/vegito_ki_blade.png", tags: ["Dragon Ball", "Saiyan", "Fusion", "Hero", "Male"], stats: { dmg: 800, rng: 150, spa: 4.5 }, cost: 1500, aoe: "Cone", aoeVal: 10, passives: [{ type: 'Taunt', desc: "25% chance to Taunt enemies (Confuse 5s) and gain +50% DMG." }, { type: 'Ever-Growing', desc: "+15% Range & +5 Cone Width per wave." }] },
    { id: 20, name: "Kira (Death)", rarity: "Celestial", icon: "📓", image: "img/units/celestial/kira_death.png", tags: ["Death Note", "Human", "Villain", "Male"], stats: { dmg: 0, rng: 400, spa: 1.0 }, cost: 3500, aoe: "Single", aoeVal: 0, passives: [{ type: 'Death Note', desc: "Enemies in range for 5s die instantly after 10-35s." }, { type: 'Killer', desc: "50% freeze on entry, 100% freeze on Death Note mark." }] },
    { id: 21, name: "Dio (Over Heaven)", rarity: "Celestial", icon: "🧛", image: "img/units/celestial/dio_over_heaven.png", tags: ["JoJo", "Vampire", "Villain", "Male", "Strongest"], stats: { dmg: 500, rng: 130, spa: 2.0 }, cost: 1150, aoe: "Circle", aoeVal: 45, passives: [
        { type: 'Reality Overwrite', desc: "Rotates status dealt: Bleed -> Stun -> Poison." },
        { type: 'Stand User', desc: "Swaps between 25 Cone AOE and 45 Line AOE every attack." },
        { type: 'The World: Over Heaven', desc: "Manual Ability: Freeze all enemies in range for 15s. 60s cooldown." }
    ] },
    { id: 25, name: "Rukia (Bankai)", rarity: "Celestial", icon: "👘", image: "img/units/celestial/rukia_bankai.png", tags: ["Bleach", "Soul Reaper", "Hero", "Female"], stats: { dmg: 100, rng: 250, spa: 5.0 }, cost: 1250, aoe: "Cone", aoeVal: 75, statuses: [{ type: 'freeze' }], passives: [{ type: 'Pure Ice', desc: "Frozen enemies stay frozen until this unit attacks them again." }, { type: 'Sub-Zero', desc: "Slows enemies in range by 50%. Increases Ally SPA by 50%. Ichigo is immune to this effect." }], isEvolved: true },
    { id: 28, name: "Jotaro (Stone Ocean)", rarity: "Celestial", icon: "☀️", image: "img/units/celestial/jotaro_stone_ocean.png", tags: ["JoJo", "Human", "Hero", "Main Character", "Male"], stats: { dmg: 450, rng: 120, spa: 1.2 }, cost: 875, aoe: "Line", aoeVal: 90, passives: [
        { type: 'Yare yare daze...', desc: "Damage increases by 1% for every second he hasn't attacked. Removed on attack." },
        { type: 'Star Platinum: The World!', desc: "Manual Ability: Freeze all enemies in range for 15s. 60s cooldown." },
        { type: 'Divine Rivalry', desc: "If Dio Over Heaven is in range, timestop is disabled but gain 1.25x damage and 2x range." }
    ], isEvolved: true },
    { id: 29, name: "Ichigo (Mugetsu)", rarity: "Celestial", icon: "🌑", image: "img/units/celestial/ichigo_mugetsu.png", tags: ["Bleach", "Human", "Soul Reaper", "Main Character", "Male", "Strongest"], stats: { dmg: 1500, rng: 200, spa: 15.0 }, cost: 1400, aoe: "Cone", aoeVal: 90, isEvolved: true, passives: [
        { type: 'Another Level', desc: "Deals Current Damage / SPA every second to all enemies in range. Does not attack normally." },
        { type: 'Alone', desc: "Any unit in range stops attacking but adds their damage to this unit. Rukia is immune to this effect." },
        { type: 'Final Getsuga', desc: "Manual Ability: Attacks once with 2.5x Damage (10x if Aizen is near). Then Sells self for $0. Cannot be placed again." }
    ], evolvesTo: "Ichigo (Fullbring Bankai)", evolutionCost: { Celestial: 3 } },
    { id: 30, name: "Aizen (Hogyoku)", rarity: "Celestial", icon: "🔮", image: "img/units/celestial/aizen_hogyoku.png", tags: ["Bleach", "Soul Reaper", "Villain", "Male"], stats: { dmg: 350, rng: 300, spa: 8.0 }, cost: 675, aoe: "Line", aoeVal: 270, statuses: [{ type: 'stun', duration: 5 }], isEvolved: true, passives: [
        { type: 'According to Plan', desc: "+25% Dmg & -10% SPA for every enemy confused by Aizen." },
        { type: 'Evolution', desc: "Has Hogyoku Trait (Cap 40 waves). Stacks with natural trait." },
        { type: 'Spiritual Pressure', desc: "Deals 10% of current damage to all enemies in range every second." }
    ], evolvesTo: "Aizen (TYBW)", evolutionCost: { Celestial: 5 } },
    { id: 32, name: "Mahoraga", rarity: "Celestial", icon: "☸️", image: "img/units/celestial/mahoraga.png", tags: ["Jujutsu Kaisen", "Shikigami", "Support", "Male"], stats: { dmg: 750, rng: 90, spa: 9.0 }, cost: 1600, aoe: "Cone", aoeVal: 95, statuses: [{ type: 'bleed' }], passives: [
        { type: 'Any And All Phenomena', desc: "Manual Ability (One Use): Choose Adaptation (Physical, Special, Defensive). Stacks every 8 attacks (Cap 8). Choosing an option also permanently lets this unit see Camouflaged enemies." },
        { type: 'Totality', desc: "When a unit is sold in range, gain their Dmg & Rng. That unit is shattered." }
    ], evolvesTo: "Mahoraga (Modulo)", evolutionCost: { Celestial: 3 } },
    { id: 33, name: "Mahoraga (Modulo)", rarity: "Celestial", icon: "☸", image: "img/units/celestial/mahoraga_modulo.png", tags: ["Jujutsu Kaisen", "Shikigami", "Support", "Male"], stats: { dmg: 800, rng: 90, spa: 7.5 }, cost: 2200, aoe: "Cone", aoeVal: 115, statuses: [{ type: 'bleed' }], isEvolved: true, passives: [
        { type: 'Any And All Phenomena', desc: "Manual Ability (One Use): Choose Adaptation (Physical, Special, Defensive). Stacks every 8 attacks (Cap 16). Choosing an option also permanently lets this unit see Camouflaged enemies." },
        { type: 'Adapted To Existance', desc: "Manual Ability: Select a placed unit to copy 50% of their Dmg & Rng. Immune to debuffs." },
        { type: 'Totality', desc: "When a unit is sold in range, gain their Dmg & Rng. That unit is shattered." },
        { type: 'Allied Adaptation', desc: "Immune to ally debuffs & reductions." }
    ]},
    { id: 35, name: "Dabura (Lightspeed)", rarity: "Celestial", icon: "🌟", image: "img/units/celestial/dabura_lightspeed.png", tags: ["Jujutsu Kaisen", "Demon", "Villain", "Male"], stats: { dmg: 90, rng: 75, spa: 10.0 }, cost: 1100, aoe: "Cone", aoeVal: 35, isEvolved: true, passives: [
        { type: 'LIGHT & [---]', desc: "SPA decreases by 5% every attack until 0.5s." },
        { type: 'Sudden Technique Mastery', desc: "Manual Ability (One Use): Choose [TECHNIQUE] (0.1s SPA Cap) or [REVERSAL] (Dmg Stacking)." }
    ]},
    { id: 38, name: "Yuji (Modulo)", rarity: "Celestial", icon: "🗡", image: "img/units/celestial/yuji_modulo.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Main Character", "Male", "Strongest"], stats: { dmg: 850, rng: 200, spa: 3.0 }, cost: 2400, aoe: "Cone", aoeVal: 180, 
        passives: [
            { type: "Perfected Shrine / Blood Manipulation", desc: "Attacks rotate between Shrine (Dmg/Cone) and Blood (Line/Rng/Statuses)." },
            { type: "[Black Flash!]", desc: "15% chance for 2.5x Dmg. Grants +15% Dmg buff for 25s. Stacking Consecutive BF chance (+5% each, up to 40%)." },
            { type: 'True Vessel', desc: "With Sukuna Finger: Replaces timer with 'ENCHAIN' manual ability. Vessel has no nerfs. Fallen buffs are doubled." },
            { type: "'Aren't we tired of Yuji Itadori?'", desc: "When 'Sukuna (Heian)' is shattered in range, gain x1.5 Dmg, x0.65 SPA, & 50% BF Chance for 60s." },
            { type: "[Holding Back]", desc: "TOGGLE ABILITY (0.5s CD): Halve Dmg & double SPA to grant allies +25% Dmg & Rng. On toggle off, gain +2% Dmg per second it was active for 120s." },
            { type: "'You won't die right?'", desc: "MANUAL ABILITY (150s CD): Your next attack is a guaranteed [BLACK FLASH!]." },
            { type: "'DISMANTLE.'", desc: "MANUAL ABILITY (300s CD): Next attack has 5x SPA but gains +450% Dmg, +75% Rng, 100 Cone AOE, inflicts multiple statuses, & buffs allies. Enters [Holding Back] after." }
        ], 
        isEvolved: true 
    },
    { id: 43, name: "Mahito (Perfection)", rarity: "Celestial", icon: "👾", image: "img/units/celestial/mahito_perfection.png", tags: ["Jujutsu Kaisen", "Cursed Spirit", "Villain", "Male", "Perfect"], stats: { dmg: 400, rng: 160, spa: 1.5 }, cost: 2200, aoe: "Cone", aoeVal: 70, 
        statuses: [{ type: 'transfiguration' }],
        passives: [
            { type: 'Idle Transfiguration', desc: "+15% Damage per Transfiguration stack on target, counting up to 20 stacks." },
            { type: "[Black Flash!]", desc: "15% chance for 2.5x Dmg. Grants +15% Dmg buff for 25s. Stacking Consecutive BF chance (+5% each, up to 40%)." },
            { type: 'Transfigured Humans', desc: "If enemy dies in range with 2+ stacks, summon a Transfigured Human (1.5x Dmg HP)." },
            { type: 'True Soul', desc: "Manual Ability: Disables passives. 2x Dmg, 0.65x SPA, 1.15x Rng for 60s. Then Sells and Shatters." }
        ],
        isEvolved: true,
        evolvesTo: "Mahito (Modulo)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { 
        id: 85, name: "Mahito (Modulo)", rarity: "Celestial", icon: "🧬", image: "img/units/celestial/mahito_modulo.png", tags: ["Jujutsu Kaisen", "Cursed Spirit", "Villain", "Male", "Soul", "Perfect"], stats: { dmg: 363, rng: 225, spa: 1.15 }, cost: 1850, aoe: "Full", aoeVal: 0, statuses: [{ type: 'transfiguration' }],
        passives: [
            { type: 'Idle Transfiguration', desc: "+15% Damage per Transfiguration stack on target, counting up to 6 stacks." },
            { type: "[Black Flash!]", desc: "15% chance for 2.5x Dmg. Grants +15% Dmg buff for 25s. Stacking Consecutive BF chance (+5% each, up to 40%)." },
            { type: 'Transfigured Humans', desc: "If enemy dies in range with 2+ stacks, summon a Transfigured Human (1.5x Dmg HP)." },
            { type: 'Transfigured Humans: Soul Multiplicity', desc: "If an enemy in range dies with 4+ stacks, instead summon a [SOUL MULTIPLICITY] Transfigured Human (2.5x Dmg HP)." },
            { type: 'Soul Reawakening', desc: "Every time a Transfigured Human on the track dies, there is a 15% chance for it to be revived at the end of the track." },
            { type: '[Self Embodiment Of Perfection]', desc: "MANUAL ABILITY (75s CD): For 15s, enemies in range gain 1 Transfiguration stack/sec." },
            { type: 'Realm Manipulation', desc: "MANUAL ABILITY (175s CD): Inflict 4 stacks on all enemies, then for 25s summon humans & deal AOE damage. Casts [Self Embodiment] at the end." },
            { type: 'Understanding Like No Other', desc: "Enemies in range with transfiguration take (15 * Stacks)% of this unit's damage per second. Counts up to 6 stacks." }
        ],
        isEvolved: true 
    },
    { id: 52, name: "The Bob (Employee of the Month)", rarity: "Celestial", icon: "🏆", image: "img/units/celestial/the_bob_employee_of_the_month.png", tags: ["SpongeBob", "Hero", "Bikini Bottom", "Male"], stats: { dmg: 300, rng: 120, spa: 1.8 }, cost: 2000, aoe: "Circle", aoeVal: 45, 
        passives: [
            { type: "I'm Ready", desc: "10% damage per enemy in range, cap of 50%." },
            { type: "Krusty Krab Fry Cook", desc: "Applies 'Seared'. Hitting a Seared enemy instantly detonates the DOT for full damage." },
            { type: "My Best Friends!", desc: "Buffs self & specific allies in range (Patrick, Squidward, Mr. Krabs). Effects stack." }
        ],
        isEvolved: true
    },
    { id: 53, name: "Sukuna (Heian)", rarity: "Celestial", icon: "🔱", image: "img/units/celestial/sukuna_heian.png", tags: ["Jujutsu Kaisen", "Cursed Spirit", "Villain", "King of Curses", "Male", "Strongest"], stats: { dmg: 975, rng: 250, spa: 6.5 }, cost: 4500, aoe: "Cone", aoeVal: 90, 
        passives: [
            { type: "Shrine", desc: "Attacks rotate: 90 AOE Cone (Dismantle - Bleed) and 75 AOE Line (Cleave - Hemorrhage)." },
            { type: "Body For Sorcery", desc: "This unit has 8 upgrades available." },
            { type: "Unhealing Slashes", desc: "Bleed and Hemorrhage durations do not decrease while enemies are in range." },
            { type: "[Black Flash!]", desc: "15% chance for 2.5x Dmg. Grants +15% Dmg buff for 25s. Consecutive BF hits increase chance by 5%, up to 40%." },
            { type: "'Furnace, Open'", desc: "When Incomplete Shrine ends, charges for 5s then deals 3.5x Dmg to ALL enemies (Full AOE), inflicting Burn & Scorched." },
            { type: "'The Frozen Star'", desc: "If this unit has Kamutoke equipped, summon a 'Uraume (Frozen Star)' tower. It has the same trait and upgrade level as Sukuna." },
            { type: "Binding Vows", desc: "TOGGLE ABILITY: Open your contracts and bind or release vows at will. Each vow trades a real restriction for real power, and up to 5 can be bound at once. Abilities that require a number of Binding Vows count however many are bound right now." },
            { type: "Incomplete Shrine", desc: "Manual Ability: Stops normal attacks for 30s to deal 35% Dmg/sec to all in range, inflicting Hemorrhage & Bleed. Allies in range cannot attack during or for 10s after." },
            { type: "World Cutting Slash", desc: "MANUAL ABILITY (Requires 3 Binding Vows): Charge 5s, then Freeze map & deal 10x Dmg (Shield Break). Gain +25% Perm Dmg. One Use." },
            { type: "'You were magnificent, Satoru Gojo.'", desc: "If Gojo is shattered, add his damage to this unit and unlock the 'Dodge this...' ability." },
            { type: "'Dodge this...'", desc: "MANUAL ABILITY (Requires 4 Binding Vows): Deals 300% Dmg to all enemies, inflicts Bleed, stuns allies for 5s, and shatters any placed Kashimo (Mythical Beast Amber)." },
            { type: "'Let's get this over with.'", desc: "If targeted by Higaruma's domain, instantly confess guilt." },
            { type: "'Brat..!'", desc: "If Yuji is in range, gain +25% damage." },
            { type: "'How boring...'", desc: "If this unit has the highest damage on the field, increase SPA by 50% and Dmg by 100%." },
            { type: "'You think you have any power over me?!'", desc: "When Yuji lands a Black Flash, gain +5% damage for 60s (stacking)." },
            { type: "'Disgusting.'", desc: "When Kashimo (Mythical Beast Amber) is placed, instantly use 'Dodge this...'" }
        ],
        upgrades: [
            { cost: 4000, effects: { rng: 1.2 }, desc: "+20% Range" },
            { cost: 6000, effects: { dmg: 1.3 }, desc: "+30% Damage" },
            { cost: 8000, effects: { spa: 0.9 }, desc: "-10% SPA" },
            { cost: 10000, effects: { dmg: 1.5 }, desc: "+50% Damage" },
            { cost: 12500, effects: { rng: 1.2 }, desc: "+20% Range" },
            { cost: 15000, effects: { dmg: 1.5 }, desc: "+50% Damage" },
            { cost: 17500, effects: { dmg: 2.0, aoeVal: 1.2 }, desc: "+100% Damage, +20% AOE Size" },
            { cost: 20000, effects: { dmg: 4.0, spa: 0.8, rng: 1.5, aoeVal: 1.5 }, desc: "+200% Damage, -20% SPA, +50% Range, +50% AOE Size" }
        ],
        isEvolved: true
    },
    { id: 55, name: "The Doodle", rarity: "Celestial", icon: "✏️", image: "img/units/celestial/doodle.png", tags: ["SpongeBob", "Special", "Male"], stats: { dmg: 158, rng: 200, spa: 1.0 }, cost: 1200, aoe: "Line", aoeVal: 35,
        isUnlockable: true,
        passives: [
            { type: "The Doodler", desc: "25% chance on attack to summon a clone of its current state. Clones cannot be upgraded or sold. (CAP: 10)" },
            { type: "'The Eraser'", desc: "Attacks ERASE any enemy with health below 10%." },
            { type: "'The Pencil'", desc: "When a clone is summoned, the original and all clones gain a 5% permanent damage boost." },
            { type: "'My Imagination!'", desc: "MANUAL ABILITY (ONE USE - REQUIRES MAX UPGRADE & 10 CLONES): Clone cap becomes 30 and clones can summon clones. After cap is reached, a 60s timer starts, then all Doodles are shattered." }
        ]
    },
    { id: 59, name: "Gon (Rage)", rarity: "Celestial", icon: "😡", image: "img/units/celestial/gon_rage.png", tags: ["Hunter x Hunter", "Human", "Hero", "Main Character", "Male"], stats: { dmg: 1200, rng: 250, spa: 3.0 }, cost: 3000, aoe: "Cone", aoeVal: 35,
        isEvolved: true,
        passives: [
            { type: "Rock, Paper, Scissors!", desc: "Rotates attacks: Rock (Cone, Confuse), Paper (Circle, Stun), Scissors (Line, Bleed)." },
            { type: "Emanating Hate", desc: "Enemies with a status effect in range take 5% of this unit's current damage per second." },
            { type: "'I'll sacrifice everything.'", desc: "MANUAL ABILITY - Damage x3.5, then damage decays by 5% of base per second. Shatters itself when damage reaches 0 or less." }
        ]
    },
    { id: 64, name: "Netero (100 Hands)", rarity: "Celestial", icon: "🤛", image: "img/units/celestial/netero_100_hands.png", tags: ["Hunter x Hunter", "Human", "Hero", "Male"], stats: { dmg: 1500, rng: 300, spa: 3.0 }, cost: 3200, aoe: "Line", aoeVal: 100,
        isEvolved: true,
        passives: [
            { type: "100-Type Guanyin Bodhisattva", desc: "+2% damage & -2% SPA per attack. Resets at 100th attack." },
            { type: "Unmatched Physicality", desc: "If strongest unit in range, +25% Damage & Range." },
            { type: "'I live for this.'", desc: "If Meruem is in range, +30% All Stats." },
            { type: "Zero Hand", desc: "MANUAL ABILITY (One Use): Stop for 5s. Next attack does (5x * 100 Hands Stack) damage. If 100 stacks, 10x multiplier." },
            { type: "Poor Man's Rose", desc: "MANUAL ABILITY (One Use): Explode self. Deals 10x Current Dmg to ALL in range + Poison. Shatters Netero." }
        ]
    },
    { id: 66, name: "Meruem (King)", rarity: "Celestial", icon: "👑", image: "img/units/celestial/meruem_king.png", tags: ["Hunter x Hunter", "Chimera Ant", "Villain", "Male"], stats: { dmg: 1800, rng: 200, spa: 3.5 }, cost: 3500, aoe: "Cone", aoeVal: 90,
        isEvolved: true,
        statuses: [{ type: 'bleed' }],
        passives: [
            { type: "The King of Ants", desc: "25% chance to summon a Dark Ant (2.5x Dmg HP) instead of attacking." },
            { type: "Devour", desc: "+5% Dmg & +1% SPA per kill." },
            { type: "Gungi", desc: "MANUAL ABILITY (TOGGLE - 0.5s CD): Stop attacking to gain +1% Dmg/sec for next attack." },
            { type: "Aura Absorption", desc: "If a unit is sold in range, gain 50% of their Dmg & 25% Rng, and -15% SPA." },
            { type: "Will to Fight", desc: "If Aura Absorption fails (or via Demise): Set AOE 180, +50% Dmg, inflict Hemorrhage." },
            { type: "'You will die for this.'", desc: "If Netero is in range, +30% All Stats." },
            { type: "Ant King's Demise", desc: "If Netero uses Poor Man's Rose in range, enter Will To Fight for 15s then shatter." }
        ]
    },
    { id: 80, name: "Yuta (True Love)", rarity: "Celestial", icon: "💍", image: "img/units/celestial/yuta_true_love.png", tags:["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], isEvolved: true, stats: { dmg: 450, rng: 200, spa: 1.5 }, cost: 2500, aoe: "Circle", aoeVal: 60, passives:[{ type: "'Come forth... Rika..!'", desc: "Upon placement, summon 'Rika (True Love)'." }, { type: "Katana Infusion Training", desc: "Enemies inflicted with bleed take 1.5x more damage from this unit." }, { type: "Near-Endless Energy", desc: "Enemies within 25% of this unit's range take 5% damage per second." }, { type: "[COPY]", desc: "MANUAL ABILITY (45s CD): Select a copied technique to use. Modes: None, Cursed Speech, Sky Manipulation, Shrine, Jacob's Ladder." }, { type: "Domain Expansion: Authentic Mutual Love", desc: "MANUAL ABILITY (250s CD): For 100s, enter full copy mode, gaining all beneficial effects of all copy techniques." }] },
    { id: 82, name: "Higaruma (Death Penalty)", rarity: "Celestial", icon: "⚖️", image: "img/units/celestial/higaruma_dp.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male", "Executioner", "Potential"], isEvolved: true, stats: { dmg: 450, rng: 165, spa: 3.0 }, cost: 2000, aoe: "Circle", aoeVal: 120, passives: [{ type: "Untapped Potential", desc: "10% chance on attack to permanently increase Damage by 5% and Range by 7.5%." }, { type: "Jujutsu Prodigy", desc: "Instantly follow up each attack with a second hit for 50% damage." }, { type: "The Judge's Gavel", desc: "After each attack, randomize stats: +/-50% Dmg, +/-25% SPA, +/-50% Rng. A perfect roll becomes permanent." }, { type: "Domain Expansion: Deadly Sentencing", desc: "MANUAL ABILITY (300s CD): Target an ally and choose Confess, Silence, or Denial to activate powerful, temporary modes with different effects on Higaruma and the target." }, { type: "Undeniable Evidence", desc: "Domain Effect: -30% SPA, Slows enemies by 35%, attacks inflict 0.5s Confuse." }, { type: "The Executioner's Sword", desc: "Domain Effect: +200% Dmg, +45% Rng, attacks inflict Bleed, AOE becomes 100 Line, and executes enemies under 50% HP." }, { type: "Domain Amplification", desc: "Activates if both other Domain Effects are active. Become debuff immune, attacks inflict Hemorrhage, and buff JJK units by +45% Rng and +30% Dmg." }, { type: "'What a waste.'", desc: "If Sukuna (Heian) is in range, shatter this unit and grant all allies in range a permanent +150% damage buff." } ] },
    { id: 84, name: "Maki Zen'in (Fully Realized Restriction)", rarity: "Celestial", icon: "🔪", image: "img/units/celestial/maki_frr.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Female"], isEvolved: true, stats: { dmg: 400, rng: 160, spa: 1.8 }, cost: 2200, aoe: "Circle", aoeVal: 50, statuses: [{ type: 'bleed' }], passives: [{ type: "“Destroy everything, sister。”", desc: "Summons Mai Zen'in on placement. When Mai is sold, unlock 'Arsenal' passive." }, { type: "Arsenal", desc: "Cycles weapons on attack: Split Soul Katana (Breaks shields, -20% SPA), Playful Cloud (+20% Dmg, +30% Dmg to Bosses), and Dragon-Bone (Detonates bleed for follow-up damage)." }, { type: "“The fighter equal to HIM…”", desc: "40% chance for 120% damage on hit. Chance increases on non-lethal hits." }, { type: "Weapon Swap", desc: "MANUAL ABILITY (60s CD): Choose a specific weapon to use for 30s." }, { type: "Heavenly Restriction", desc: "This unit cannot be buffed or debuffed by any outside sources." } ] },
    { id: 86, name: "Geto", rarity: "Legendary", icon: "📿", image: "img/units/legendary/geto.png", tags: ["Jujutsu Kaisen", "Curse User", "Villain", "Male"], stats: { dmg: 475, rng: 150, spa: 15.0 }, cost: 1100, aoe: "None", aoeVal: 0, 
        isStageDrop: true,
        passives: [
            { type: "Summoner", desc: "This unit does not naturally attack, instead they always 'Attack' and at the end of every SPA, activate their summon passives." },
            { type: "Curse Manipulation", desc: "Summons 3 'Grade 1 Curses' at the end of the track on activation. They each have 0.85x Current DMG as HP." }
        ], evolvesTo: "Geto (Uzumaki)", evolutionCost: { Legendary: 5, Mythic: 1 } 
    },
    { id: 87, name: "Geto (Uzumaki)", rarity: "Mythic", icon: "🌀", image: "img/units/mythic/geto_uzumaki.png", tags: ["Jujutsu Kaisen", "Curse User", "Villain", "Male"], stats: { dmg: 625, rng: 150, spa: 12.5 }, cost: 1600, aoe: "None", aoeVal: 0, isEvolved: true,
        passives: [
            { type: "Summoner", desc: "This unit does not naturally attack, instead they always 'Attack' and at the end of every SPA, activate their summon passives." },
            { type: "Curse Manipulation", desc: "Summons 3 'Grade 1 Curses' at the end of the track on activation. They each have 0.85x Current DMG as HP." },
            { type: "Curse Manipulation: Rainbow Dragon", desc: "Summons 1 'Rainbow Dragon' at the end of the track on activation. They each have 1.25x Current DMG as HP." },
            { type: "Maxiumum Technique: Uzumaki", desc: "MANUAL ABILITY (60s CD) - Inflict ((Number of Curses Summoned This Match)*(Damage)) DMG to all enemies on the track. Resets counter." },
            { type: "Once Friends", desc: "If Gojo (Strongest) is in range, gain +25% damage. This unit does not stop attacking if he is in range." }
        ], evolvesTo: "Kenjaku (Games)", evolutionCost: { Mythic: 5, Celestial: 2 } 
    },
    { id: 88, name: "Kenjaku (Games)", rarity: "Celestial", icon: "🧠", image: "img/units/celestial/kenjaku_games.png", tags: ["Jujutsu Kaisen", "Curse User", "Villain", "Male"], stats: { dmg: 750, rng: 150, spa: 10.0 }, cost: 2200, aoe: "None", aoeVal: 0, isEvolved: true,
        passives: [
            { type: "Summoner", desc: "This unit does not naturally attack, instead they always 'Attack' and at the end of every SPA, activate their summon passives." },
            { type: "Curse Manipulation", desc: "Summons 3 'Grade 1 Curses' at the end of the track on activation. They each have 0.85x Current DMG as HP." },
            { type: "Curse Manipulation: Rainbow Dragon", desc: "Summons 1 'Rainbow Dragon' at the end of the track on activation. They each have 1.25x Current DMG as HP." },
            { type: "Maxiumum Technique: Uzumaki", desc: "MANUAL ABILITY (60s CD) - Inflict ((Number of Curses Summoned This Match)*(Damage)) DMG to all enemies on the track. Resets counter." },
            { type: "'Is that you..?'", desc: "If Gojo (Strongest) is in range, gain +25% damage. This unit does not stop attacking if he is in range." },
            { type: "'Fooled you.'", desc: "If Gojo (Sealed) is in range, gain +75% Damage and -35% SPA." },
            { type: "'IDLE TRANSFIGURATION: CULLING GAMES'", desc: "MANUAL ABILITY - Shatters self. Allies in range gain: +10-50% DMG, -5-25% SPA, +20-100% RNG, and 1 random status effect to inflict on attacks." }
        ] 
    },

    // ASCENDER
    { id: 74, name: "Gojo (Sealed)", rarity: "Celestial", icon: "📦", image: "img/units/celestial/gojo_sealed.png", tags:["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], isStageDrop: true, stats: { dmg: 50, rng: 80, spa: 999 }, cost: 1500, aoe: "Full", aoeVal: 0, passives:[
        { type: "Immovable Object", desc: "This unit cannot be sold naturally. It must be destroyed or shattered by external means." },
        { type: "‘My eyes say you’re Geto…’", desc: "All enemies in range are slowed by 25%." },
        { type: "‘But my heart knows otherwise!’", desc: "All enemies in range take 15% damage per second." }
    ] },
    { id: 75, name: "Gojo (Strongest)", rarity: "Ascender", icon: "👁️‍🗨️", image: "img/units/ascender/gojo.png", gradient: ["#5dade2", "#afe3ff", "#ffffff"], tags:["Jujutsu Kaisen", "Human", "Sorcerer", "Male", "Ascender", "Strongest"], isEvolved: true, ascendsWith: [74], stats: { dmg: 1350, rng: 250, spa: 2.5 }, cost: 5000, aoe: "Changes", aoeVal: 0,
    ascenderBoost: {
        name: "Sorcery",
        tag: "Sorcerer",
        desc: "Units with the 'Sorcerer' tag gain +20% damage, -10% SPA, and inflict Bleed on attack.",
        effects: {
            dmg: 1.20,
            spa: 0.90,
            addStatus: 'bleed'
        }
    },
    // GIMMICK, placeholder describing what Gojo uniquely does today; rewrite freely.
    gimmick: {
        name: "Cursed Technique Orbs",
        icon: "🔴",
        desc: "Gojo is the only unit that builds its own weapons. He manifests Red and Blue Orb towers beside himself, and while both stand within his range they collapse into a Hollow Purple. His High bar charges as allies fall, chanting toward a Purple MAX that only he can fire."
    },
    passives: [
        { type: "[Black Flash!]", desc: "35% chance for a Black Flash. Grants -35% SPA for 30s. 45s cooldown." },
        { type: "‘ごめん、天内’", desc: "If a unit is sold in range, +10 High. If shattered, +50 High." },
        { type: "‘For real..!’", desc: "High bar (0-100). +1 per attack. At 100: 2x DMG, 0.5x SPA. Ticks down 1 per sec. At 0, effects end." },
        { type: "Unexpected", desc: "Upon an enemy entering range, stun for 0.5s." },
        { type: "Strongest of Today", desc: "If this unit has the highest DMG on the field, decrease SPA by 5%." },
        { type: "Limitless", desc: "Attacks alternate: Lapse Blue (Circle, 1s confuse), Reversal Red (Thin line, 2.5s bleed), Hollow Purple (Thick line, execute <25%, break shields)." },
        { type: "Infinity", desc: "Enemies within 25% of this unit's range are slowed by 50%." },
        { type: "‘You’re the challenger here..!’", desc: "On placement, deal 5x base damage in a full AOE. 'Taunt'." },
        { type: "‘Nah, I’d Win’", desc: "Upon an enemy hitting the base, deal 100% damage to all enemies on the map. 'Taunt'." },
        { type: "The Strongest Sorcerers", desc: "If Sukuna (Heian) is in range, set his SPA to Gojo's. Gojo gains +30% damage." },
        { type: "On the Verge of Death", desc: "Upon being stunned, gain +50% DMG, -15% SPA, +30% RNG for 60s, and +50 High. (120s CD)." },
        { type: "‘My students are watching.’", desc: "All other JJK allies (except Sukuna) cannot attack. Gojo gains +15% damage for each." },
        { type: "'Is this it..?'", desc: "While this unit is stunned, 'My students are watching.' is disabled, other JJK allies can attack again. It re-enables when the stun ends." },
        { type: "Domain Clash", desc: "If Sukuna uses Malevolent Shrine, instantly use a 3-Chant Infinite Void. Immune to Shrine. 'Taunt'." },
        { type: "Infinite Void", desc: "MANUAL ABILITY: Varies with chants. Stuns enemies in range (1-chant), buffs own SPA (2-chants), or creates a smaller, more powerful stun/damage field (3-chants)." },
        { type: "Purple MAX", desc: "MANUAL ABILITY: Varies with chants. Deals 200% damage (2-chants) or 850% Full AOE damage (4-chants) but stuns self." },
        { type: "Chant", desc: "MANUAL ABILITY: Gain 1 Chant stack (max 4). Each stack gives +25% damage. Chants are consumed by other abilities." },
        { type: "Fan Favorite", desc: "For every female unit on the field, Gojo and those units lose -10% SPA." },
        { type: "The Sukuna Raid", desc: "If Gojo is shattered, summon Kashimo (MBA), Maki (FRR), and Yuta (True Love) if not already placed." },
        { type: "“Gojo won.”", desc: "When Sukuna (Heian) uses World Cutting Slash, buff Sukuna by 30% in all stats and shatter this unit." },
        { type: "Six Eyes", desc: "If the 'Six Eyes' artifact is equipped, the on-kill effect is guaranteed and this unit can see Camouflaged enemies." },
        { type: "‘The Higher-Ups’", desc: "On placement, shatter all farm units. Gain +20% damage for each." },
        { type: "‘The Strongest Alone’", desc: "If this is the only unit on the map (excluding Sukuna), +50% damage and -25% SPA." },
        { type: "‘You can’t seem to keep up..!’", desc: "1% chance on kill to summon a Red Orb or Blue Orb tower nearby (one of each at a time). They do nothing alone, but when both are within Gojo's range they delete themselves and cast a Hollow Purple nuke. 'Taunt'." },
        { type: "‘I’ll be that monster they need.’", desc: "Anytime a boss spawns, break all shields it has." },
        { type: "‘I hid that last finger..!’", desc: "If a Sukuna is in range, 'Taunt' every 25s." },
        { type: "‘Don’t go soft on me now!’", desc: "Anytime a unit in range is shattered or sold, 'Taunt'." },
        { type: "‘Taunt’", desc: "When activated, increase the SPA of all allies in range by 25% but decrease the SPA of Gojo by 25%. (Lasts 15s. Stacks.)" }
    ],
    upgrades: [
            { cost: 250, effects: { dmg: 1.3 }, desc: "+30% Damage" },
            { cost: 500, effects: { rng: 1.2 }, desc: "+20% Range" },
            { cost: 750, effects: { dmg: 1.4 }, desc: "+40% Damage" },
            { cost: 1000, effects: { spa: 0.9 }, desc: "-10% SPA" },
            { cost: 1250, effects: { dmg: 1.6 }, desc: "+60% Damage" },
            { cost: 1500, effects: { rng: 1.2 }, desc: "+20% Range" },
            { cost: 1750, effects: { dmg: 1.8 }, desc: "+80% Damage" },
            { cost: 2000, effects: { dmg: 4.0, rng: 1.45, spa: 0.65}, desc: "+200% Damage, +45% Range, -35% SPA" }
        ],
    },

    // ================= v1.4 UNITS =================
    // --- Megumi line (Epic → Sister Event → Culling) ---
    { id: 137, name: "Megumi", rarity: "Epic", icon: "🐕", image: "img/units/epic/megumi.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], stats: { dmg: 24, rng: 125, spa: 2.2 }, cost: 280, aoe: "Circle", aoeVal: 22,
        statuses: [{ type: 'slow', value: 0.30, duration: 2.5 }],
        passives: [{ type: "Ten Shadows", desc: "Inflicts Slow on attack." }],
        evolvesTo: "Megumi (Sister Event)", evolutionCost: { Epic: 5, Legendary: 2 }
    },
    { id: 138, name: "Megumi (Sister Event)", rarity: "Legendary", icon: "🐺", image: "img/units/legendary/megumi_sister.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], stats: { dmg: 45, rng: 150, spa: 2.2 }, cost: 480, aoe: "Circle", aoeVal: 26,
        isEvolved: true,
        statuses: [{ type: 'slow', value: 0.30, duration: 2.5 }],
        passives: [
            { type: "Divine Dog: Totality", desc: "Hitting a Slowed enemy applies Bleed." },
            { type: "Rabbit Escape", desc: "Slowed enemies take +20% damage from all sources." },
            { type: "Nue", desc: "Attacking a Bleeding enemy applies Stun (2s)." }
        ],
        evolvesTo: "Megumi (Culling)", evolutionCost: { Legendary: 5, Mythic: 2 }
    },
    { id: 139, name: "Megumi (Culling)", rarity: "Mythic", icon: "🐺", image: "img/units/mythic/megumi_culling.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], stats: { dmg: 40, rng: 165, spa: 2.0 }, cost: 650, aoe: "Circle", aoeVal: 30,
        isEvolved: true,
        statuses: [{ type: 'slow', value: 0.35, duration: 3 }],
        passives: [
            { type: "Divine Dog: Totality", desc: "Hitting a Slowed enemy applies Bleed." },
            { type: "Rabbit Escape", desc: "Slowed enemies take +20% damage from all sources." },
            { type: "Nue", desc: "Attacking a Bleeding enemy applies Stun (2s)." },
            { type: "Toad", desc: "Attacking a Bleeding enemy applies Confused (2s)." },
            { type: "Great Serpent", desc: "Attacking a Confused enemy applies Poison." },
            { type: "Max Elephant", desc: "Upon killing an enemy, apply Slow to all enemies in range." }
        ]
    },

    // --- Ryu line (Granite Blast → Dessert → [Fusion] Ryu VS Yuta) ---
    { id: 140, name: "Ryu (Granite Blast)", rarity: "Mythic", icon: "🪨", image: "img/units/mythic/ryu_granite.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], stats: { dmg: 85, rng: 240, spa: 1.7 }, cost: 600, aoe: "Line", aoeVal: 24,
        isStageDrop: true,
        passives: [
            { type: "Hunger", desc: "This unit has a [Hunger] bar (0–100) shown on its unit menu. It is filled through its passives." },
            { type: "I Have No Regrets... But!", desc: "Every time this unit kills an enemy in one hit, decrease its Damage by 5% and its Hunger by 5." },
            { type: "My life had no Dessert!", desc: "Every time this unit hits an enemy and does not kill it, increase its Damage by 5% and its Hunger by 10." }
        ],
        evolvesTo: "Ryu (Dessert)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 141, name: "Ryu (Dessert)", rarity: "Celestial", icon: "🍰", image: "img/units/celestial/ryu_dessert.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], stats: { dmg: 190, rng: 260, spa: 1.5 }, cost: 900, aoe: "Line", aoeVal: 30,
        isEvolved: true,
        passives: [
            { type: "Hunger", desc: "This unit has a [Hunger] bar (0–100) shown on its unit menu. It is filled through its passives." },
            { type: "I Have No Regrets... But!", desc: "Every time this unit kills an enemy in one hit, decrease its Damage by 5% and its Hunger by 5." },
            { type: "My life had no Dessert!", desc: "Every time this unit hits an enemy and does not kill it, increase its Damage by 5% and its Hunger by 10." },
            { type: "This Vague Thirst", desc: "Gain +5% Damage and -1% SPA for every 10 points of Hunger." },
            { type: "Can you fill my Appetite?!", desc: "When the Hunger bar is full, enter a [Dessert] state: change AOE to Circle, gain +200% Damage and +100% SPA. The bar then drains to 0 and returns to normal." },
            { type: "[400 Years of Thirst]", desc: "CONDITIONAL MANUAL ABILITY (Single Use): If Yuta (True Love) is in range, Fusion (Clash) with him, shattering both units (including Rika) into Ryu VS Yuta. Also deals 200% damage to all enemies on the map." },
            { type: "[Use Every Last Drop]", desc: "MANUAL ABILITY (Single Use): Permanently lock Hunger at 100 and remain in the [Dessert] state forever." }
        ]
    },
    { id: 142, name: "Ryu VS Yuta (Clash)", rarity: "Celestial", icon: "⚔️", image: "img/units/celestial/ryu_vs_yuta.png", fusionSkinImage: "img/skins/celestial/ryu_vs_yuta_animated.gif", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Fusion", "Male"], stats: { dmg: 260, rng: 220, spa: 2.2 }, cost: 0, aoe: "Full",
        isEvolved: true, isFusionOnly: true,
        passives: [
            { type: "Clash Fusion", desc: "This unit is fighting, and is always attacking, regardless of whether it is targeting an enemy or not." },
            { type: "LOVE ME, HATE ME, KILL ME", desc: "Each attack grants +5% Damage, -2.5% SPA and -2.5% Range. Stops once +100% Damage, -50% SPA and -50% Range are reached." },
            { type: "Is this... Dessert?!", desc: "This unit cannot be stunned or debuffed; instead it gains +50% Damage for 10s whenever it would be stunned or debuffed." },
            { type: "His technique hasn't refreshed yet!", desc: "This unit's attacks carry the effects of Yuta's [Sky Manipulation] (Bleed & Confuse, 10% chance for double damage)." },
            { type: "[Let's End This]", desc: "MANUAL ABILITY (Single Use): Shatter this unit to deal 1000% damage to all enemies on the map, breaking all shields and bypassing resistances." }
        ]
    },

    { id: 145, name: "Dabura VS Mahoraga (Clash)", rarity: "Celestial", icon: "☠️", image: "img/units/celestial/dabura_vs_mahoraga.png", tags: ["Jujutsu Kaisen", "Dragon Ball", "Demon", "Shikigami", "Fusion", "Male"], stats: { dmg: 500, rng: 300, spa: 3.0 }, cost: 0, aoe: "Full",
        isEvolved: true, isFusionOnly: true,
        passives: [
            { type: "Clash Fusion", desc: "This unit is fighting, and is always attacking, regardless of whether it is targeting an enemy or not." },
            { type: "Eight Handled Sword", desc: "Inherit all boosts and buffs that either character had before fusing." },
            { type: "Earth's Sorcery Is Quite Advanced", desc: "Every time this unit attacks, increase Range by +5%, up to +50%. Upon reaching the cap, use 'Domain Expansion: Otherworld Between Darkness and Light: Reverse Transcendence' and reset this Range boost back to +0%." },
            { type: "Domain Expansion: Otherworld Between Darkness and Light: Reverse Transcendence", desc: "This is not a MANUAL ABILITY, and can only proc through 'Earth's Sorcery Is Quite Advanced'. Opens for 10s: any attack from any unit that deals more damage than an enemy in range has HP left trickles the leftover damage to the nearest other enemy also in range." },
            { type: "Foreign Cursed Energy", desc: "Attacks randomly inflict Bleed or Stun. If an enemy has both Bleed AND Stun and is hit by this unit, also inflict Divine Bleed." },
            { type: "Brawl Between Divine Beings", desc: "For every enemy killed by this unit while afflicted with Divine Bleed, gain +2.5% Damage. (Stacking up to 40 times, permanent.)" },
            { type: "[ADAPT] / [OVERCOME]", desc: "Swaps between [ADAPT] and [OVERCOME] on each attack. [ADAPT]: for every unique enemy type in range, gain +45% Damage on your next attack (wipes after use). [OVERCOME]: for every unique enemy type in range, gain -10% SPA on your next attack (wipes after use)." },
            { type: "Battle Between The Divine", desc: "This unit cannot be stunned; instead, activate [ADAPT] and [OVERCOME] at the same time (stacking if already active)." }
        ]
    },

    // --- Ichigo line (Mugetsu → Fullbring Bankai → Dual Blade) ---
    { id: 143, name: "Ichigo (Fullbring Bankai)", rarity: "Celestial", icon: "🌘", image: "img/units/celestial/ichigo_fullbring.png", tags: ["Bleach", "Fullbring", "Human", "Shinigami", "Hollow", "Quincy", "Main Character", "Male"], stats: { dmg: 600, rng: 210, spa: 3.0 }, cost: 1600, aoe: "Cone", aoeVal: 45,
        isEvolved: true,
        statuses: [{ type: 'stun', duration: 1 }],
        passives: [
            { type: "Getsuga... Tenshou!", desc: "Attacking a Stunned enemy deals 2x damage and removes the stun (the enemy briefly can't be re-stunned)." },
            { type: "Who I am!", desc: "Whenever 'Getsuga... Tenshou!' triggers, all Bleach-tag units in range gain +25% Damage for 10s." },
            { type: "My Level!", desc: "This unit's Damage increases by 2.5% per enemy in range. At 20+ enemies in range it stops gaining Damage and instead deals 5% of its current Damage per second to all enemies in range." },
            { type: "Save... The Soul Society.", desc: "Whenever a Bleach-tag unit is shattered in range, gain +45% Damage permanently." }
        ],
        evolvesTo: "Ichigo (Dual Blade)", evolutionCost: { Celestial: 4 }
    },
    { id: 144, name: "Ichigo (Dual Blade)", rarity: "Celestial", icon: "⚔️", image: "img/units/celestial/ichigo_dual_blade.png", tags: ["Bleach", "Fullbring", "Human", "Shinigami", "Hollow", "Quincy", "Main Character", "Male"], stats: { dmg: 900, rng: 220, spa: 2.8 }, cost: 2200, aoe: "Cone", aoeVal: 60,
        isEvolved: true,
        statuses: [{ type: 'stun', duration: 1.5 }],
        passives: [
            { type: "Dual Bladed", desc: "This unit follows up its own attack 0.5s later for 50% of its current Damage." },
            { type: "Getsuga Jujisho!", desc: "Attacking an enemy afflicted by any status effect deals 1.5x damage and applies Bleed." },
            { type: "I will save our Society!", desc: "Each enemy this unit kills grants +20% Damage for 10s. Further kills refresh and stack it (cap +300%)." },
            { type: "Flooding Mind", desc: "Deals 2.5% of current Damage per second to all enemies in range. If an enemy dies to this, increase the percentage by +0.5% for 10s (cap 10%)." },
            { type: "Understood Halves", desc: "This unit cannot be debuffed, any debuff is rejected, and it gains +25% Damage instead." },
            { type: "True Shikai", desc: "This unit's attacks bypass stun cooldowns and stun immunity." }
        ]
    },

    // --- Yhwach line (Yhwach → Yhwach (A) → Yhwach (Soul King)) ---
    // Drop source: the WANDERING BOSS version of himself (see WANDERING_BOSSES). He is not on any
    // stage's drop table, isStageDrop just keeps him off the gacha banners.
    { id: 146, name: "Yhwach", rarity: "Mythic", icon: "👁", image: "img/units/mythic/yhwach.png", tags: ["Bleach", "Quincy", "Villain", "Male"], stats: { dmg: 140, rng: 230, spa: 3.5 }, cost: 1400, aoe: "Line", aoeVal: 95,
        isStageDrop: true,
        passives: [
            { type: "Quincy King", desc: "For every 'Quincy' tagged unit in range, gain +5% Damage, +5% Range, and -2.5% SPA. (Stacks)" },
            { type: "Haschwalth", desc: "MANUAL ABILITY: Select a unit in range. It becomes tagged as a Quincy, attacks whenever Yhwach does, and can no longer attack on its own. It permanently gains +20% of Yhwach's current Damage (flat)." },
            { type: "A Sealed King", desc: "Pressing Sell always shatters this unit instead (no payout, cannot be placed again), the way to proc its other shatter passives." }
        ],
        evolvesTo: "Yhwach (A)", evolutionCost: { Mythic: 5, Celestial: 1 }
    },
    { id: 147, name: "Yhwach (A)", rarity: "Mythic", icon: "👁‍🗨", image: "img/units/mythic/yhwach_a.png", tags: ["Bleach", "Quincy", "Villain", "Male"], stats: { dmg: 220, rng: 260, spa: 3.0 }, cost: 2000, aoe: "Line", aoeVal: 105,
        isEvolved: true,
        passives: [
            { type: "Quincy King", desc: "For every 'Quincy' tagged unit in range, gain +5% Damage, +5% Range, and -2.5% SPA. (Stacks)" },
            { type: "Haschwalth", desc: "MANUAL ABILITY: Select a unit in range. It becomes tagged as a Quincy, attacks whenever Yhwach does, and can no longer attack on its own. It permanently gains +20% of Yhwach's current Damage (flat). This process creates a physical line (Bond) between the two." },
            { type: "A Sealed King", desc: "Pressing Sell always shatters this unit instead (no payout, cannot be placed again), the way to proc its other shatter passives." },
            { type: '"My King."', desc: "If Yhwach is shattered and has a Haschwalth partner selected, that unit gains 50% of Yhwach's Damage and Range (flat)." },
            { type: "The Almighty", desc: "If a life would have been lost, instantly apply Confused (10s) to all enemies regardless of cooldown, and ignore the stock loss. (2m Cooldown) This unit can also see Camouflaged enemies." }
        ],
        evolvesTo: "Yhwach (Soul King)", evolutionCost: { Mythic: 5, Celestial: 3 }
    },
    { id: 148, name: "Yhwach (Soul King)", rarity: "Celestial", icon: "☀️", image: "img/units/celestial/yhwach_soul_king.png", tags: ["Bleach", "Quincy", "Villain", "Male"], stats: { dmg: 700, rng: 300, spa: 2.2 }, cost: 3800, aoe: "Line", aoeVal: 120,
        isEvolved: true,
        passives: [
            { type: "Quincy King", desc: "For every 'Quincy' tagged unit in range, gain +5% Damage, +5% Range, and -2.5% SPA. (Stacks)" },
            { type: "Haschwalth", desc: "MANUAL ABILITY: Select a unit in range. It becomes tagged as a Quincy, attacks whenever Yhwach does, and can no longer attack on its own. It permanently gains +20% of Yhwach's current Damage (flat). This process creates a physical line (Bond) between the two." },
            { type: "A Sealed King", desc: "Pressing Sell always shatters this unit instead (no payout, cannot be placed again), the way to proc its other shatter passives." },
            { type: '"My King."', desc: "If Yhwach is shattered and has a Haschwalth partner selected, that unit gains 50% of Yhwach's Damage and Range (flat)." },
            { type: "The Almighty One", desc: "If a life would have been lost, instantly apply Confused (20s) to all enemies regardless of cooldown, and ignore the stock loss. (1m Cooldown) This unit can also see Camouflaged enemies." },
            { type: "900 Years", desc: "When you DO lose a life stock, this unit instantly deals 5x damage to all enemies in range. Does not bypass shields." },
            { type: "90 Years", desc: "When an enemy leaves this unit's range, gain +2.5% Damage for 5s. (Stacks)" },
            { type: "9 Years", desc: "When an enemy dies in range, gain +3% Range for 5s. (Stacks, up to +100%)" },
            { type: "All-Knowing", desc: "When an ally shatters in range, deal 3x damage to all enemies in range." },
            { type: "All-Powerful", desc: "When an ally is placed in range, gain +25% Damage for 20s. (Stacks)" }
        ]
    },

    // --- Aizen (TYBW), evolves from Aizen (Hogyoku); summons Reiatsu Dragons or fuses with Yhwach ---
    { id: 149, name: "Aizen (TYBW)", rarity: "Celestial", icon: "🦋", image: "img/units/celestial/aizen_tybw.png", tags: ["Bleach", "Soul Reaper", "Villain", "Male"], stats: { dmg: 900, rng: 330, spa: 6.5 }, cost: 3200, aoe: "Circle", aoeVal: 125, statuses: [{ type: 'confused', duration: 2 }],
        isEvolved: true,
        passives: [
            { type: "According to Plan", desc: "+25% Dmg & -10% SPA for every enemy confused by Aizen." },
            { type: "Perfect Evolution", desc: "Like Evolution, but on placement it instantly reaches the Hogyoku cap (no waiting). If this unit also has the natural Hogyoku trait, that is maxed too, full boosts immediately." },
            { type: "Spiritual Pressure", desc: "Deals 10% of current damage to all enemies in range every second." },
            { type: "Welcome to my Soul Society", desc: "For every 'Bleach' tag unit in range, gain +25% Damage." },
            { type: "Hadō #90: Kurohitsugi", desc: "When a Confused enemy is hit by this unit, inflict Stun (2s) & Vulnerable (+30%, 5s)." },
            { type: "Hadō #99: Goryūtenmetsu", desc: "MANUAL ABILITY (ONE USE): Summon 5 'Reiatsu Dragon' towers in a circle around this unit (never on other units or paths). If Yhwach (Soul King) is in range instead, fuse into Aizen VS Yhwach (Clash)." }
        ]
    },
    { id: 150, name: "Reiatsu Dragon", rarity: "Mythic", icon: "🐉", image: "img/units/mythic/reiatsu_dragon.png", tags: ["Bleach", "Spirit", "Summon"], stats: { dmg: 100, rng: 120, spa: 2.0 }, cost: 0, aoe: "Cone", aoeVal: 55, statuses: [{ type: 'stun', duration: 2 }],
        isSummonOnly: true, isEvolved: true,
        upgrades: [
            { cost: 500, effects: { dmg: 1.25 }, desc: "+25% Damage" },
            { cost: 1000, effects: { rng: 1.20 }, desc: "+20% Range" },
            { cost: 1800, effects: { dmg: 1.30, spa: 0.9 }, desc: "+30% Damage, -10% SPA" },
            { cost: 3000, effects: { dmg: 1.50 }, desc: "+50% Damage" },
            { cost: 5000, effects: { dmg: 1.75, rng: 1.25, spa: 0.85 }, desc: "+75% Damage, +25% Range, -15% SPA" }
        ],
        passives: [
            { type: "Spiritual Entity", desc: "All Reiatsu Dragons summoned together share one upgrade count, upgrading or maxing one upgrades or maxes the rest." },
            { type: "Reiatsu Theft", desc: "Gain +2.5% Crit Chance for every 'Bleach' tagged unit in range." },
            { type: "Forbidden Technique", desc: "Hitting a Stunned enemy grants +2.5% Crit Damage. (Stacks, lasts 10s, timer resets on each new stack, +50% cap.)" }
        ]
    },
    { id: 151, name: "Aizen VS Yhwach (Clash)", rarity: "Celestial", icon: "⚔️", image: "img/units/celestial/aizen_vs_yhwach.png", tags: ["Bleach", "Soul Reaper", "Quincy", "Fusion", "Villain", "Male"], stats: { dmg: 800, rng: 320, spa: 3.0 }, cost: 0, aoe: "Full", aoeVal: 0, statuses: [{ type: 'confused', duration: 2.5 }],
        isEvolved: true, isFusionOnly: true,
        passives: [
            { type: "Clash Fusion", desc: "This unit is fighting, and is always attacking, regardless of whether it is targeting an enemy or not." },
            { type: "Illusion VS Prediction", desc: "Every attack swaps between inflicting Confused (3s) and Stun (2s)." },
            { type: "Immortal VS Almighty", desc: "Every 60s, destroy a random 'Reiatsu Dragon' in range and gain +50% Damage. If there are no Reiatsu Dragons in range, shatter this unit instead." },
            { type: "Incompatible Absorption", desc: "Selling this unit counts as shattering it. When shattered, place a 'Yhwach (Soul King)' where it was, inheriting all traits, pets, and equipment this unit had." }
        ]
    },

    // --- Yoruichi line (Cat → Shunkō → Raijū Senkei), from Soul Society Act 5 ---
    { id: 152, name: "Yoruichi (Cat)", rarity: "Legendary", icon: "🐈‍⬛", image: "img/units/legendary/yoruichi_cat.png", tags: ["Bleach", "Soul Reaper", "Female"], stats: { dmg: 80, rng: 90, spa: 0.7 }, cost: 700, aoe: "Circle", aoeVal: 25, statuses: [{ type: 'bleed' }],
        isStageDrop: true,
        passives: [
            { type: "Innocent Animal", desc: "This unit cannot be Stunned or debuffed." },
            { type: "Black Cat Luck", desc: "This unit ALSO generates Money Per Wave, equal to 20% of its current Damage." }
        ],
        evolvesTo: "Yoruichi (Shunkō)", evolutionCost: { Legendary: 5, Mythic: 2 }
    },
    { id: 153, name: "Yoruichi (Shunkō)", rarity: "Mythic", icon: "⚡", image: "img/units/mythic/yoruichi_shunko.png", tags: ["Bleach", "Soul Reaper", "Female"], stats: { dmg: 115, rng: 120, spa: 0.5 }, cost: 1400, aoe: "Line", aoeVal: 65, statuses: [{ type: 'vulnerable', value: 0.20, duration: 5 }],
        isEvolved: true,
        passives: [
            { type: "Shunpo Master", desc: "When an enemy leaves this unit's range, teleport to the closest open spot next to that enemy (never on other units or paths). One use per enemy." },
            { type: "Activated Shunkō", desc: "Attacking an enemy afflicted with Vulnerable also Stuns it for 0.75s." },
            { type: "Lighting Reactions", desc: "If this unit kills an enemy within 2s of it entering her range, gain -35% SPA for 15s. (Does not stack.)" }
        ],
        evolvesTo: "Yoruichi (Raijū Senkei)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 154, name: "Yoruichi (Raijū Senkei)", rarity: "Celestial", icon: "🐆", image: "img/units/celestial/yoruichi_raiju.png", tags: ["Bleach", "Soul Reaper", "Female"], stats: { dmg: 550, rng: 150, spa: 0.35 }, cost: 2600, aoe: "Circle", aoeVal: 90, statuses: [{ type: 'vulnerable', value: 0.30, duration: 5 }],
        isEvolved: true,
        passives: [
            { type: "Shunpo Master", desc: "When an enemy leaves this unit's range, teleport to the closest open spot next to that enemy (never on other units or paths). One use per enemy." },
            { type: "Mastered Shunkō", desc: "Attacking an enemy afflicted with Vulnerable also Stuns it for 1s." },
            { type: "Lighting Reactions", desc: "If this unit kills an enemy within 2s of it entering her range, gain -35% SPA for 15s. (Does not stack.)" },
            { type: "Fickle Nature", desc: "Every attack has a 25% chance to not attack. When she doesn't, gain +20% Damage and +20% Range on your next attack. (Stacks, resets on the next attack.)" },
            { type: "Hanki", desc: "Attacking a Confused enemy Stuns it for 5s, regardless of stun cooldown." }
        ]
    },

    // --- Gojo's "You can't seem to keep up..!" orb towers (summon-only, do nothing on their own) ---
    { id: 155, name: "Red Orb", rarity: "Celestial", icon: "🔴", image: "img/units/celestial/red_orb.png", tags: ["Jujutsu Kaisen", "Summon"], stats: { dmg: 0, rng: 0, spa: 999 }, cost: 0, aoe: "None", aoeVal: 0,
        isSummonOnly: true, isEvolved: true, noUpgrade: true,
        passives: [ { type: "Cursed Orb", desc: "A manifested Cursed Technique orb. Does nothing alone, but when a Red Orb and Blue Orb are both within Gojo's range, they collapse into a Hollow Purple nuke." } ]
    },
    { id: 156, name: "Blue Orb", rarity: "Celestial", icon: "🔵", image: "img/units/celestial/blue_orb.png", tags: ["Jujutsu Kaisen", "Summon"], stats: { dmg: 0, rng: 0, spa: 999 }, cost: 0, aoe: "None", aoeVal: 0,
        isSummonOnly: true, isEvolved: true, noUpgrade: true,
        passives: [ { type: "Cursed Orb", desc: "A manifested Cursed Technique orb. Does nothing alone, but when a Red Orb and Blue Orb are both within Gojo's range, they collapse into a Hollow Purple nuke." } ]
    },

    // --- Urahara (Shop Keeper), Mythic, obtained ONLY from the Shop (and the Day 7 login reward) ---
    { id: 157, name: "Urahara (Shop Keeper)", rarity: "Mythic", icon: "🎩", image: "img/units/mythic/urahara.png", tags: ["Bleach", "Soul Reaper", "Support", "Male", "Money"], stats: { dmg: 0, rng: 0, spa: 999 }, cost: 300, aoe: "None", aoeVal: 0,
        shopOnly: true, noSummon: true,
        passives: [
            { type: "Friendly Discount", desc: "While you own this unit, every Shop item OUTSIDE the Randomized section is 20% cheaper. (Does not stack.)" },
            { type: "Brilliant Scientist", desc: "This unit cannot be placed normally. Instead, on Wave 5 he replaces (and shatters) whichever farm is currently placed, inheriting its upgrade level. If several farms are placed, he replaces the first one placed." },
            { type: "\"Yoruichi!!\"", desc: "Any Yoruichi in range gains -20% SPA and +25% Range." },
            { type: "Sales", desc: "Generates $275 each time any unit is upgraded." }
        ]
    },

    // --- Gappy line, EVENT / LIMITED. Gappy from Capsules (secret odds), evolves into Gappy (Go Beyond) ---
    { id: 158, name: "Gappy", rarity: "Mythic", icon: "🫧", image: "img/units/mythic/gappy.png", tags: ["JoJo", "Human", "Hero", "Male", "Limited"], stats: { dmg: 130, rng: 170, spa: 3.2 }, cost: 900, aoe: "Circle", aoeVal: 20,
        noSummon: true, isEventUnit: true,
        statuses: [{ type: 'bubbled' }],
        passives: [
            { type: "Soft And Wet", desc: "Every attack randomly 'steals' one of three things from each enemy hit, Momentum (Slow 30%, 2s), Vision (Confused 1s), or Sound (Stun 1s)." },
            { type: "Jojolion (Where is your soul?)", desc: "Once an enemy has been hit by all 3 'Steal' effects, they are permanently Bubbled." }
        ],
        evolvesTo: "Gappy (Go Beyond)", evolutionCost: { Mythic: 5, Celestial: 1 }
    },
    { id: 159, name: "Gappy (Go Beyond)", rarity: "Celestial", icon: "🫧", image: "img/units/celestial/gappy_go_beyond.png", tags: ["JoJo", "Human", "Hero", "Male", "Limited"], stats: { dmg: 420, rng: 240, spa: 2.4 }, cost: 1800, aoe: "Circle", aoeVal: 25,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'bubbled' }],
        passives: [
            { type: "Soft And Wet", desc: "Every attack randomly 'steals' one of three things from each enemy hit, Momentum (Slow 30%, 2s), Vision (Confused 1s), or Sound (Stun 1s)." },
            { type: "Jojolion (Where is your soul?)", desc: "Once an enemy has been hit by all 3 'Steal' effects, they are permanently Bubbled." },
            { type: "Go Beyond", desc: "MANUAL ABILITY (120s CD): Aim a 30-radius Circle AOE at your mouse and click to fire. Gappy instantly strikes that point for 300% of current damage, bypassing and breaking all shields. Enemies that are Bubbled take an additional 2x damage." }
        ]
    },

    // --- Naoya line, Naoya (Shinjuku Act 4) → Top Speed → Vengeful (passive-only) ---
    { id: 160, name: "Naoya", rarity: "Legendary", icon: "🌀", image: "img/units/legendary/naoya.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], stats: { dmg: 30, rng: 120, spa: 0.5 }, cost: 700, aoe: "Circle", aoeVal: 20,
        isStageDrop: true,
        passives: [
            { type: "24 Frames Per Second", desc: "If an enemy has Stun, Confused, or Slow when this unit attacks it, that status is removed and 'Framed' is applied instead. Only the final hit of an attack applies Framed." },
            { type: "Pillow Fists", desc: "This unit's attacks land 4 times (0.2s apart), each hit dealing 25% of the total damage." }
        ],
        evolvesTo: "Naoya (Top Speed)", evolutionCost: { Legendary: 5, Mythic: 2 }
    },
    { id: 161, name: "Naoya (Top Speed)", rarity: "Mythic", icon: "🏍️", image: "img/units/mythic/naoya_top_speed.png", tags: ["Jujutsu Kaisen", "Human", "Sorcerer", "Male"], stats: { dmg: 70, rng: 150, spa: 0.45 }, cost: 1300, aoe: "Circle", aoeVal: 25,
        isEvolved: true,
        passives: [
            { type: "24 Frames Per Second", desc: "If an enemy has Stun, Confused, or Slow when this unit attacks it, that status is removed and 'Framed' is applied instead." },
            { type: "Pillow Fists", desc: "This unit's attacks land 4 times (0.2s apart), each hit dealing 25% of the total damage. Only the final hit applies 'Framed'." },
            { type: "\"The One Who Stands Among Them...\"", desc: "Each time this unit attacks a Framed enemy, it activates \"IS ME!\" and disables 'Pillow Fists' for 1s." },
            { type: "\"IS ME!\"", desc: "Attacking a Framed enemy grants +45% Damage and -20% SPA (25s, Stacks)." },
            { type: "\"Have You No Human Heart?\"", desc: "When an ally is shattered in range, gain a PERMANENT -20% SPA." },
            { type: "\"Damn... You..!\"", desc: "If this unit is shattered, a 'Naoya (Vengeful)' is placed at the same location, inheriting all of Naoya's Traits, Items, and Equipment." },
            { type: "\"The Dissapointment.\"", desc: "If 'Maki Zen'in (Fully Realized Restriction)' uses 'Weapon Swap', she is permanently buffed with +45% Damage, -20% SPA, and +30% Range, then this unit shatters itself." }
        ]
    },
    { id: 162, name: "Naoya (Vengeful)", rarity: "Celestial", icon: "👺", image: "img/units/celestial/naoya_vengeful.png", tags: ["Jujutsu Kaisen", "Cursed Spirit", "Male"], stats: { dmg: 260, rng: 200, spa: 0.4 }, cost: 0, aoe: "Line", aoeVal: 30,
        noSummon: true, isEvolved: true,
        statuses: [{ type: 'framed' }],
        passives: [
            { type: "24 Frames Per Second", desc: "If an enemy has Stun, Confused, or Slow when this unit attacks it, that status is removed and 'Framed' is applied instead." },
            { type: "A Body For Projection", desc: "Gains +20% Damage and -20% SPA for every 'Framed' enemy in range." },
            { type: "\"Is That You?\"", desc: "If 'Maki Zen'in (Fully Realized Restriction)' is in range, gain +40% Damage and -30% SPA." },
            { type: "\"I TOLD YOU.\"", desc: "Attacking a 'Framed' enemy applies Stun (1.5s), buffs self with -30% SPA (25s, Stacks), and grants +1 Mach." },
            { type: "Supersonic Speeds", desc: "This unit has a 'Mach' bar (0-3). Each stack grants -25% SPA. Starts at 0. If no Mach has been gained within 5s, lose 1 Mach." },
            { type: "\"I'M A CURSE.\"", desc: "When an ally is shattered in range, gain +1 Mach." },
            { type: "Tendrils", desc: "Attacking a 'Stunned' or 'Confused' enemy applies 'Grabbed' (3s)." },
            { type: "Cursed Womb", desc: "Has two states. Cursed Womb: 4x SPA (much slower) by default. Special Grade Cursed Spirit: normal SPA, +30% Damage, and attacking a 'Framed' enemy applies Bleed. Switches to Special Grade permanently the first time it lands a hit on a Framed enemy." }
        ]
    },


    /* --- NINJA MONKEY (BTD6). Three paths, Bloons crosspath rules: master ONE to Tier 5, take up
       to 2 in ONE other, the third stays at 0. It THROWS (see db.projectile and Projectile): shots
       travel, pierce, and on the bottom path steer toward what they are aimed at. Deliberately
       weak for a Celestial on its own; the upgrades are where it earns the slot. --- */
    { id: 189, name: "Ninja Monkey", rarity: "Celestial", icon: "🥷", image: "img/units/celestial/ninja_monkey.png",
        tags: ["BTD6", "Monkey", "Ninja", "Limited"],
        noSummon: true,
        stats: { dmg: 150, rng: 190, spa: 2.5 }, cost: 1400, aoe: "None", aoeVal: 0,
        // Paragon needs a Tier 5 on EACH path at once, and one unit can only master one path,
        // so this slot puts down three separate monkeys.
        maxPlacements: 3,
        // How a plain shuriken flies. Upgrades layer on top in Unit.projectileProfile().
        projectile: { speed: 560, pierce: 1, radius: 5, icon: '✴️', color: '#ecf0f1' },
        crosspathLimit: 2,
        upgradePaths: [
            {
                name: "Shuriken", icon: "✴️", color: "#3498db",
                desc: "More shurikens per throw, and each one cuts through more enemies.",
                upgrades: [
                    { cost: 500,   effects: { spa: 0.88, rng: 1.12 }, desc: "Ninja Discipline: -12% SPA, +12% Rng" },
                    { cost: 900,   effects: { dmg: 1.35 }, desc: "Sharp Shurikens: +35% Dmg, shots pierce 4 more enemies" },
                    { cost: 1800,  effects: { rng: 1.10, spa: 0.92 }, desc: "Double Shot: +10% Rng, -8% SPA, throws 2 shurikens" },
                    { cost: 4000,  effects: { dmg: 1.40 }, desc: "Bloonjitsu: +40% Dmg, throws 5 shurikens" },
                    { cost: 9500,  effects: { spa: 0.80, rng: 1.15 }, desc: "Grandmaster Ninja: -20% SPA, +15% Rng, throws 16 shurikens" }
                ]
            },
            {
                name: "Sabotage", icon: "🌀", color: "#9b59b6",
                desc: "Crowd control, camo hunting, and abilities that hit the whole map.",
                upgrades: [
                    { cost: 450,   effects: { spa: 0.90 }, desc: "Distraction: -10% SPA, half of all hits Confuse for 0.5s" },
                    { cost: 850,   effects: { spa: 0.92, rng: 1.15 }, desc: "Counter-Espionage: -8% SPA, +15% Rng, hits Reveal camo enemies" },
                    { cost: 2000,  effects: { dmg: 1.20 }, desc: "Shadow Clones: +20% Dmg, ABILITY, place a permanent 0/0/0 Ninja Monkey" },
                    { cost: 4200,  effects: { dmg: 1.25 }, desc: "Bloon Sabotage: +25% Dmg, ABILITY, slow every enemy on screen by 50% for 15s" },
                    { cost: 10000, effects: { dmg: 1.50, rng: 1.10 }, desc: "Grand Saboteur: +50% Dmg, +10% Rng, the ability becomes Grand Sabotage" }
                ]
            },
            {
                name: "Bomb", icon: "💣", color: "#e67e22",
                desc: "Seeking shots, traps on the track, and bombs stuck to whatever is toughest.",
                upgrades: [
                    { cost: 550,   effects: { dmg: 1.25 }, desc: "Seeking Shurikens: +25% Dmg, shots steer to enemies and pierce 1 more" },
                    { cost: 1000,  effects: { rng: 1.12 }, desc: "Caltrops: +12% Rng, every throw drops a one-use trap on the track" },
                    { cost: 2100,  effects: { spa: 0.90 }, desc: "Flash Bomb: -10% SPA, every other throw stuns for 1s" },
                    { cost: 4500,  effects: { dmg: 1.50 }, desc: "Sticky Bomb: +50% Dmg, every 3rd throw sticks a bomb to the toughest enemy in range" },
                    { cost: 11000, effects: { dmg: 1.60, spa: 0.88, rng: 1.10 }, desc: "Master Bomber: +60% Dmg, -12% SPA, +10% Rng" }
                ]
            }
        ],
        passives: [
            { type: "Multipath", desc: "MULTI-PATH: this unit upgrades along three separate paths, Shuriken, Sabotage and Bomb. You may fully master ONE path (5 upgrades) and take up to 2 upgrades in ONE other. The third path stays locked. Every upgrade unlocks a new passive." },
            { type: "Troop Deployment", desc: "This one slot places THREE Ninja Monkeys, each upgraded separately. The slot shows how many are out. You need all three to reach Paragon, since a single monkey can only master one path." },
            { type: "Monkey", desc: "This unit throws projectiles instead of striking an area. Each shot travels, damages every enemy it touches once, and disappears once it has pierced through enough of them." },
            { type: "Ninja", desc: "This unit can always see camouflaged enemies, Hidden and Stalker alike." },
            { type: "Paragon", desc: "MANUAL ABILITY: with a Tier 5 Ninja Monkey out on EACH of the three paths at the same time, every Ninja Monkey on the field is shattered and an Ascended Shadow is placed wherever you click." },

            // SHURIKEN
            { type: "Sharp Shurikens", desc: "Shots pierce through 4 more enemies before they disappear.", requiresPath: { path: "Shuriken", tier: 2 } },
            { type: "Double Shot", desc: "Throws 2 shurikens per attack instead of 1.", requiresPath: { path: "Shuriken", tier: 3 } },
            { type: "Bloonjitsu", desc: "Throws 5 shurikens per attack.", requiresPath: { path: "Shuriken", tier: 4 } },
            { type: "Grandmaster Ninja", desc: "Throws 16 shurikens per attack, fanned out in every direction.", requiresPath: { path: "Shuriken", tier: 5 } },

            // SABOTAGE
            { type: "Distraction", desc: "Every attack has a 50% chance to inflict Confused for 0.5s.", requiresPath: { path: "Sabotage", tier: 1 } },
            { type: "Counter-Espionage", desc: "Attacks inflict Revealed on camouflaged enemies, letting EVERY unit target them for 5s.", requiresPath: { path: "Sabotage", tier: 2 } },
            { type: "Shadow Clones", desc: "MANUAL ABILITY (60s, shared by every Ninja Monkey): place a permanent 0/0/0 Ninja Monkey nearby. It can be upgraded and sold like any other.", requiresPath: { path: "Sabotage", tier: 3 } },
            { type: "Bloon Sabotage", desc: "MANUAL ABILITY (30s): every enemy on screen is slowed by 50% for 15s.", requiresPath: { path: "Sabotage", tier: 4 } },
            { type: "Grand Saboteur", desc: "MANUAL ABILITY: Bloon Sabotage becomes Grand Sabotage (60s): every enemy on screen is slowed by 75% for 15s and takes 200% Damage, and every Ninja Monkey gains +100% Damage for 15s.", requiresPath: { path: "Sabotage", tier: 5 } },

            // BOMB
            { type: "Seeking Shurikens", desc: "Shots steer toward enemies as they fly, and pierce through one more.", requiresPath: { path: "Bomb", tier: 1 } },
            { type: "Caltrops", desc: "Every attack also drops a trap on a random spot of track in range, worth 20% of this unit's Damage. It vanishes after catching one enemy.", requiresPath: { path: "Bomb", tier: 2 } },
            { type: "Flash Bomb", desc: "Every other attack stuns everything it hits for 1s.", requiresPath: { path: "Bomb", tier: 3 } },
            { type: "Sticky Bomb", desc: "Every 3rd attack sticks a bomb to the toughest enemy in range. Two seconds later it goes off for 200% Damage. If that enemy dies first, the bomb hops to the nearest one.", requiresPath: { path: "Bomb", tier: 4 } },
            { type: "Master Bomber", desc: "Every attack sticks a bomb to an enemy in range, and every 3rd attack sticks a MASTER bomb to the toughest enemy on the whole field, worth 500% Damage.", requiresPath: { path: "Bomb", tier: 5 } }
        ]
    },

    /* --- ASCENDED SHADOW. Not summonable and not a drop: the only way to get one is the Ninja
       Monkey's Paragon ability, which eats every Ninja Monkey on the field to make it. --- */
    { id: 190, name: "Ascended Shadow", rarity: "Celestial", icon: "🌑", image: "img/units/celestial/ascended_shadow.png",
        tags: ["BTD6", "Monkey", "Ninja", "Limited"],
        noSummon: true, isEvolved: true, isFusionOnly: true,
        obtainIcon: '🌑', obtainNote: "Ninja Monkey's Paragon ability: have a Tier 5 Ninja Monkey on each of the three paths out at once",
        stats: { dmg: 450, rng: 220, spa: 2.0 }, cost: 6000, aoe: "None", aoeVal: 0,
        statuses: [{ type: 'confused', duration: 1 }],
        projectile: { speed: 640, pierce: 10, radius: 6, icon: '✴️', color: '#c39bd3', seek: true },
        passives: [
            { type: "Ninja", desc: "This unit can always see camouflaged enemies." },
            { type: "Monkey", desc: "This unit throws projectiles instead of striking an area." },
            { type: "Beyond Grandmaster", desc: "Throws 8 shurikens per attack. Every one steers toward its target and pierces through 10 enemies." },
            { type: "Perfect Saboteur", desc: "Every enemy in range is slowed by 60%, and anything this unit hits is left Vulnerable, taking +30% damage for 5s." },
            { type: "Unrivaled Bomber", desc: "Every enemy hit picks up a Talisman. They stack, and 3s after the first one lands the whole pile detonates for 200% Damage each." },
            { type: "Master of Jutsu", desc: "Every 15s this unit splits off a copy of itself for 10s, with 10% of its Damage, a third of its attack speed and its full Range, carrying Beyond Grandmaster and Unrivaled Bomber." },
            { type: "Three Become One", desc: "This unit is a FUSION of every Ninja Monkey that made it. It carries all of their Traits, Equipment and Pets at once, stacked, and its stats are built from theirs: their Damage combined, the fastest attack speed among them and the longest Range." }
        ]
    },

    // --- Ichigo (Hero), ASCENDER. Gimmick: MULTI-PATH UPGRADES (Bloons-style).
    // `upgradePaths` + `pathRule` are a generic framework, any unit can opt in by adding them.
    // pathRule [5,2,0] = tiers sorted high→low must fit under it: one path to 5, one to 2, third stays 0.
    // NOTE: stat multipliers & costs below are a first pass, tune freely, the framework doesn't care.
    { id: 163, name: "Ichigo (Hero)", rarity: "Ascender", icon: "⚔️", image: "img/units/ascender/ichigo_hero.png",
        gradient: ["#e67e22", "#f5b041", "#ffffff"],
        tags: ["Bleach", "Human", "Soul Reaper", "Hollow", "Hero", "Main Character", "Male", "Ascender"],
        // Every earlier form in the line ascends him, not just the one the quest consumed.
        isEvolved: true, ascendsWith: [6, 15, 29, 143, 144],
        vastolordeImage: "img/units/ascender/ichigo_hero_vastolorde.png",   // shown from the moment he transforms
        stats: { dmg: 900, rng: 200, spa: 1.6 }, cost: 4500, aoe: "Cone", aoeVal: 45,
        // TAG-BASED leader buff: each matching tag contributes its own effect, and a unit holding
        // several of these tags gets ALL of them (stacked additively). Tags gained mid-match count too.
        ascenderBoost: {
            name: "Pinnacle of all Races",
            desc: "Allies are empowered by their race, Soul Reaper: +30% Dmg, -15% SPA, -20% Rng. Hollow: +50% Dmg, +30% SPA, +15% Rng. Quincy: -30% Dmg, -25% SPA, +20% Rng. A unit with several of these races gains every matching effect.",
            tagEffects: {
                "Soul Reaper": { dmg: 1.30, spa: 0.85, rng: 0.80 },
                "Hollow":      { dmg: 1.50, spa: 1.30, rng: 1.15 },
                "Quincy":      { dmg: 0.70, spa: 0.75, rng: 1.20 }
            }
        },
        // Every Ascender has a unique GIMMICK, a mechanic no other unit in the game has.
        gimmick: {
            name: "Three Paths",
            icon: "🌿",
            desc: "Ichigo does not follow a single upgrade track. He upgrades along THREE separate paths, Soul Reaper, Hollow, and Horn of Salvation, and you may fully master only one, then take up to 2 upgrades in one other. Mastering a path permanently transforms him."
        },
        pathRule: [5, 2, 0],
        upgradePaths: [
            {
                name: "Soul Reaper", icon: "⚔️", color: "#3498db",
                iconImage: "img/paths/ichigo_soul_reaper.png",
                masteredImage: "img/units/ascender/ichigo_hero_soul_reaper.png",
                desc: "Bankai, attack speed and range.",
                upgrades: [
                    { cost: 700,   effects: { spa: 0.90, rng: 1.15, dmg: 1.20 }, desc: "Shikai: -10% SPA, +15% Rng, +20% Dmg" },
                    { cost: 1400,  effects: { spa: 0.85, rng: 1.15, dmg: 1.30 }, desc: "Bankai: -15% SPA, +15% Rng, +30% Dmg" },
                    { cost: 2800,  effects: { spa: 0.80, rng: 1.20, dmg: 1.40 }, desc: "Tensa Zangetsu: -20% SPA, +20% Rng, +40% Dmg" },
                    { cost: 5600,  effects: { spa: 0.75, rng: 1.20, dmg: 1.50 }, desc: "Getsuga Tenshou: -25% SPA, +20% Rng, +50% Dmg" },
                    { cost: 11000, effects: { spa: 0.60, rng: 1.30, dmg: 2.00 }, desc: "Final Getsuga Tenshou: -40% SPA, +30% Rng, +100% Dmg" }
                ]
            },
            {
                name: "Hollow", icon: "👹", color: "#e74c3c",
                iconImage: "img/paths/ichigo_hollow.png",
                masteredImage: "img/units/ascender/ichigo_hero_hollow.png",
                desc: "Vasto Lorde, raw damage, at the cost of charge time.",
                upgrades: [
                    { cost: 900,   effects: { dmg: 1.60 }, desc: "Hollow Mask: +60% Dmg" },
                    { cost: 1800,  effects: { dmg: 2.00, critChance: 0.05 }, desc: "Cero: +100% Dmg, +5% Crit" },
                    { cost: 3600,  effects: { dmg: 2.50, spa: 1.10 }, desc: "Vasto Lorde: +150% Dmg, +10% charge time" },
                    { cost: 7200,  effects: { dmg: 3.00, critChance: 0.10, critDamage: 0.50 }, desc: "Gran Rey Cero: +200% Dmg, +10% Crit, +0.5x Crit Dmg" },
                    { cost: 15000, effects: { dmg: 4.00, critChance: 0.15, spa: 1.15 }, desc: "Cero Oscuras: +300% Dmg, +15% Crit, +15% charge time" }
                ]
            },
            {
                name: "Horn of Salvation", icon: "🕊️", color: "#f1c40f",
                iconImage: "img/paths/ichigo_horn_of_salvation.png",
                masteredImage: "img/units/ascender/ichigo_hero_horn_of_salvation.png",
                desc: "Balanced, steady growth across every stat.",
                upgrades: [
                    { cost: 800,   effects: { dmg: 1.40, rng: 1.10 }, desc: "+40% Dmg, +10% Rng" },
                    { cost: 1600,  effects: { dmg: 1.50, spa: 0.95, aoeVal: 1.20 }, desc: "+50% Dmg, -5% SPA, +20% AOE" },
                    { cost: 3200,  effects: { dmg: 1.80, rng: 1.15, spa: 0.95 }, desc: "+80% Dmg, +15% Rng, -5% SPA" },
                    { cost: 6400,  effects: { dmg: 2.00, spa: 0.90, aoeVal: 1.25 }, desc: "+100% Dmg, -10% SPA, +25% AOE" },
                    { cost: 13000, effects: { dmg: 2.50, rng: 1.20, spa: 0.85, aoeVal: 1.30 }, desc: "The Horn of Salvation: +150% Dmg, +20% Rng, -15% SPA, +30% AOE" }
                ]
            }
        ],
        passives: [
            { type: "Pinnacle of all Races", desc: "MULTI-PATH: this unit upgrades along three separate paths, Soul Reaper, Hollow, and Horn of Salvation. You may fully master ONE path (5 upgrades), then take up to 2 upgrades in ONE other path. The third path stays locked. Mastering a path transforms Ichigo's appearance." },

            /* --- PATH PASSIVES ---
               Each path hands out a passive at its 2nd, 4th and 5th upgrade, so the mastered path
               gives three and the 2-deep secondary path gives one. `requiresPath` keeps them out of
               the live list until the tier is bought. Vastolorde's unlocks sit behind `requiresMode`
               on top of that, exactly like Kars' forms: they only arrive when he transforms. */

            // SOUL REAPER
            { type: "Flashstep Mastery", desc: "Every attack cuts this unit's SPA by 1%, stacking. On the 99th stack the cycle resets, and the first time a cycle completes this unit permanently keeps only 50% of its SPA.",
              requiresPath: { path: "Soul Reaper", tier: 2 } },
            { type: "Getsuga…Tensho!", desc: "Every other attack is followed by a second strike for 200% Damage that reaches 10 further. Every enemy that follow-up kills permanently takes 0.1s off this unit's SPA.",
              requiresPath: { path: "Soul Reaper", tier: 4 } },
            { type: "Bankai: Tensa Zangetsu", desc: "This unit is immune to status effects and debuffs, and every one it resists makes it deal 75% of its Damage to everything in range. Otherwise it deals 10% of its Damage to all enemies in range once every SPA, and each completed Flashstep Mastery cycle raises that tick by 0.5%.",
              requiresPath: { path: "Soul Reaper", tier: 5 } },

            // HOLLOW
            { type: "The Mask", desc: "If an attack does not kill its target, this unit permanently gains +10% Damage (up to +300%) and immediately follows up on that enemy.",
              requiresPath: { path: "Hollow", tier: 2 } },
            { type: "The King and His Horse", desc: "+50% Damage for every unit in range whose Damage is lower than this unit's. Whenever a unit in range overtakes this unit's Damage, gain a further +300% Damage. Stacks.",
              requiresPath: { path: "Hollow", tier: 4 } },
            { type: "\"If you aren't willing to assert your strength and retain the crown, then I'll destroy you…\"", desc: "This unit has a transformation. Losing a stock, any unit being sold or shattered, or this unit itself being sold or shattered all trigger it: he becomes his Vastolorde form (and stays on the field). Vastolorde unlocks Cero Beam, Instinct and Cero Oscuras.",
              requiresPath: { path: "Hollow", tier: 5 } },
            { type: "Cero Beam", desc: "TOGGLE ABILITY: This unit stops attacking and charges, gaining +200% Damage for every second spent charging. Press again to fire, the whole charge goes into that one shot and then resets.",
              requiresPath: { path: "Hollow", tier: 5 }, requiresMode: "Vastolorde" },
            { type: "Instinct", desc: "50% chance to hold fire on an SPA cycle. When it does, the next attack gains +(100 × SPA)% Damage.",
              requiresPath: { path: "Hollow", tier: 5 }, requiresMode: "Vastolorde" },
            { type: "Cero Oscuras", desc: "When an enemy leaves this unit's range, it gains +50 Range for one shot and fires a Line AOE at that enemy for 600% Damage.",
              requiresPath: { path: "Hollow", tier: 5 }, requiresMode: "Vastolorde" },

            // HORN OF SALVATION
            { type: "The Will to Protect", desc: "This unit is immune to debuffs and cannot be sold or shattered. Units in its range cannot be shattered or debuffed.",
              requiresPath: { path: "Horn of Salvation", tier: 2 } },
            { type: "The Blade is Me", desc: "Every other attack is followed by two strikes for 50% Damage. If an attack does not kill its target, this unit permanently gains -5% SPA, up to -70%.",
              requiresPath: { path: "Horn of Salvation", tier: 4 } },
            { type: "The Horn of Salvation", desc: "When an enemy enters range, deal 50% Damage in a Full AOE. Every hit breaks all of the enemy's shields, Slows it by 40% and makes it take +50% damage from all sources. This unit also cycles through three attacks: Getsuga Jūjisho (wide Cone, 300% Damage), Gran Rey Cero (Line, 400% Damage, applies Bleed) and Cero Creciente (Cone, 600% Damage, +50% more per status effect on the enemy).",
              requiresPath: { path: "Horn of Salvation", tier: 5 } }
        ]
    },

    // --- JJBA: Steel Ball Run, the Pocoloco line. Both are HORSE RIDERS (moving towers). ---
    // `horseSpeed` is the 4th stat: how fast they gallop their circuit. Upgrades raise it.
    { id: 164, name: "Pocoloco", rarity: "Legendary", icon: "🐎", image: "img/units/legendary/pocoloco.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Lucky", "Male"],
        stats: { dmg: 40, rng: 95, spa: 2.0, horseSpeed: 60 },
        cost: 650, aoe: "Circle", aoeVal: 25,
        critChance: 1.0,   // "1 In 5 Billion Luck", always crits
        passives: [
            { type: "1 In 5 Billion Luck", desc: "This unit has 100% Crit Rate by default. All allies in range gain +15% Crit Rate and +20% Crit Damage. 'Horse Rider' tagged units are ALWAYS affected, in range or not." },
            { type: "Saddle #777", desc: "For every other 'Horse Rider' ally placed, gain +15% Crit Damage." }
        ],
        upgrades: [
            { cost: 500,  effects: { dmg: 1.5, horseSpeed: 1.15 }, desc: "+50% Dmg, +15% Horse Speed" },
            { cost: 900,  effects: { dmg: 1.8, rng: 1.1, horseSpeed: 1.15 }, desc: "+80% Dmg, +10% Rng, +15% Horse Speed" },
            { cost: 1800, effects: { dmg: 2.2, horseSpeed: 1.2, critDamage: 0.25 }, desc: "+120% Dmg, +20% Horse Speed, +25% Crit Dmg" },
            { cost: 3600, effects: { dmg: 3.0, rng: 1.15, horseSpeed: 1.2 }, desc: "+200% Dmg, +15% Rng, +20% Horse Speed" },
            { cost: 7000, effects: { dmg: 2.8, horseSpeed: 1.3, critDamage: 0.5 }, desc: "+180% Dmg, +30% Horse Speed, +50% Crit Dmg" }
        ],
        evolvesTo: "Pocoloco (Hey Ya!)", evolutionCost: { Legendary: 5, Mythic: 2 }
    },
    { id: 165, name: "Pocoloco (Hey Ya!)", rarity: "Mythic", icon: "🎺", image: "img/units/mythic/pocoloco_hey_ya.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Gambler", "Lucky", "Stand User", "Male"],
        stats: { dmg: 110, rng: 130, spa: 1.4, horseSpeed: 85 },
        cost: 1300, aoe: "Circle", aoeVal: 35, isEvolved: true,
        critChance: 1.0,
        passives: [
            { type: "1 In 5 Billion Luck", desc: "This unit has 100% Crit Rate by default. All allies in range gain +15% Crit Rate and +20% Crit Damage. 'Horse Rider' tagged units are ALWAYS affected, in range or not." },
            { type: "Saddle #777", desc: "For every other 'Horse Rider' ally placed, gain +15% Crit Damage." },
            { type: "Stand From Luck", desc: "Any Crit Chance above 100% is added to Crit Damage as well (e.g. 119% Crit Chance also grants +19% Crit Damage)." },
            { type: "Words Of Affirmation", desc: "Every time this unit fails to kill an enemy in one hit, gain +10% Crit Chance. Stacks, and lasts until that target dies." },
            { type: "Hey Ya!", desc: "Every 5s this unit's Horse Speed shifts randomly between -50% and +50%. If the last roll was negative, the next is guaranteed positive (+1% to +100%)." },
            { type: "Unbeatable Luck", desc: "While another Horse Rider is inside this unit's Collision Zone, there is a 1-in-20 chance each second to gain +50% Horse Speed and +25% Crit Chance." }
        ],
        upgrades: [
            { cost: 900,  effects: { dmg: 1.5, horseSpeed: 1.15 }, desc: "+50% Dmg, +15% Horse Speed" },
            { cost: 1800, effects: { dmg: 1.8, rng: 1.1, horseSpeed: 1.2 }, desc: "+80% Dmg, +10% Rng, +20% Horse Speed" },
            { cost: 3500, effects: { dmg: 2.2, horseSpeed: 1.2, critDamage: 0.3 }, desc: "+120% Dmg, +20% Horse Speed, +30% Crit Dmg" },
            { cost: 7000, effects: { dmg: 3.0, rng: 1.15, horseSpeed: 1.25 }, desc: "+200% Dmg, +15% Rng, +25% Horse Speed" },
            { cost: 14000, effects: { dmg: 3.15, horseSpeed: 1.35, critDamage: 0.75 }, desc: "+215% Dmg, +35% Horse Speed, +75% Crit Dmg" }
        ]
    },

    // --- Diego Brando. Base form is a pure racer on a normal upgrade track; only the EVO splits
    // into two paths (The World / Scary Monsters). His gimmick works in both forms. ---
    { id: 166, name: "Diego", rarity: "Mythic", icon: "🦖", image: "img/units/mythic/diego.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Villain", "Male"],
        stats: { dmg: 169, rng: 120, spa: 1.2, horseSpeed: 95 },
        cost: 1200, aoe: "Line", aoeVal: 25,
        passives: [
            { type: "Wonder Of The British Horse Racing World!", desc: "While an ally sits inside this unit's Collision Zone, Diego gains +25% Horse Speed and that ally loses 15% Horse Speed." },
            { type: "Every Horse Has A Tell!", desc: "Diego siphons 10% of every other Horse Rider's Horse Speed and keeps it for himself. He also gains +5% Damage for every +10% Horse Speed he is running above his base." }
        ],
        upgrades: [
            { cost: 700,  effects: { dmg: 1.5, horseSpeed: 1.15 }, desc: "+50% Dmg, +15% Horse Speed" },
            { cost: 1300, effects: { dmg: 1.8, rng: 1.1, horseSpeed: 1.15 }, desc: "+80% Dmg, +10% Rng, +15% Horse Speed" },
            { cost: 2600, effects: { dmg: 2.2, spa: 0.9, horseSpeed: 1.2 }, desc: "+120% Dmg, -10% SPA, +20% Horse Speed" },
            { cost: 5200, effects: { dmg: 3.0, rng: 1.15, horseSpeed: 1.2 }, desc: "+200% Dmg, +15% Rng, +20% Horse Speed" },
            { cost: 10000, effects: { dmg: 2.8, spa: 0.85, horseSpeed: 1.3 }, desc: "+180% Dmg, -15% SPA, +30% Horse Speed" }
        ],
        evolvesTo: "Diego (Timelines)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 167, name: "Diego (Timelines)", rarity: "Celestial", icon: "🦖", image: "img/units/celestial/diego_timelines.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Villain", "Stand User", "Male"],
        stats: { dmg: 640, rng: 145, spa: 1.0, horseSpeed: 130 },
        cost: 2400, aoe: "Line", aoeVal: 35, isEvolved: true,
        // Two timelines, ZERO crossover: pick one and ride it out.
        crosspathLimit: 0,
        upgradePaths: [
            {
                name: "The World High Voltage", icon: "⏱️", color: "#f1c40f",
                desc: "Damage and crowd control. Builds Range and Damage.",
                masteredImage: "img/units/celestial/diego_theworldhighvoltage.png",
                upgrades: [
                    { cost: 1200,  effects: { dmg: 1.4, rng: 1.15 }, desc: "+40% Dmg, +15% Rng" },
                    { cost: 2400,  effects: { dmg: 1.5, rng: 1.15 }, desc: "Unlocks Will To Control. +50% Dmg, +15% Rng" },
                    { cost: 4800,  effects: { dmg: 1.8, rng: 1.2, critDamage: 0.35 }, desc: "+80% Dmg, +20% Rng, +35% Crit Dmg" },
                    { cost: 9600,  effects: { dmg: 2.2, rng: 1.2 }, desc: "Unlocks High Voltage. +120% Dmg, +20% Rng" },
                    { cost: 19000, effects: { dmg: 3.0, rng: 1.3, critDamage: 0.5 }, desc: "Unlocks The World! +200% Dmg, +30% Rng, +50% Crit Dmg" }
                ]
            },
            {
                name: "Scary Monsters", icon: "🦖", color: "#27ae60",
                desc: "Damage and damage-over-time. Builds attack speed and Damage.",
                masteredImage: "img/units/celestial/diego_scarymonster.jpg",
                upgrades: [
                    { cost: 1200,  effects: { dmg: 1.4, spa: 0.9 }, desc: "+40% Dmg, -10% SPA" },
                    { cost: 2400,  effects: { dmg: 1.5, spa: 0.9 }, desc: "Unlocks Will To Rule. +50% Dmg, -10% SPA" },
                    { cost: 4800,  effects: { dmg: 1.8, spa: 0.88, aoeVal: 1.2 }, desc: "+80% Dmg, -12% SPA, +20% AOE" },
                    { cost: 9600,  effects: { dmg: 2.2, spa: 0.85 }, desc: "Unlocks Left Eye. +120% Dmg, -15% SPA" },
                    { cost: 19000, effects: { dmg: 3.0, spa: 0.8, aoeVal: 1.3 }, desc: "Unlocks Scary Monsters! +200% Dmg, -20% SPA, +30% AOE" }
                ]
            }
        ],
        passives: [
            { type: "Alternate Timeline Paths", desc: "MULTI-PATH: Diego exists in more than one timeline and only one of him can ride here. Commit to The World High Voltage or to Scary Monsters. The moment you buy a single upgrade the other timeline closes for good." },
            { type: "The Wonder Of The British Horse Racing World!", desc: "While an ally sits inside this unit's Collision Zone, Diego gains +25% Horse Speed and that ally loses 15% Horse Speed." },
            { type: "Every Horse Has A Tell!", desc: "Diego siphons 10% of every other Horse Rider's Horse Speed and keeps it for himself. He also gains +5% Damage for every +10% Horse Speed he is running above his base." },

            // --- THE WORLD HIGH VOLTAGE (tiers 2 / 4 / 5) ---
            { type: "Will To Control", desc: "Diego's base Crit Chance is set to 35%. Whenever he crits, the enemies he hit are Timestopped for 3s.", requiresPath: { path: "The World High Voltage", tier: 2 } },
            { type: "High Voltage", desc: "While this unit is placed, ANY damage landing on a Timestopped enemy is held back instead of dealt, from Diego or from anyone else. Every held instance fires the moment the Timestop ends.", requiresPath: { path: "The World High Voltage", tier: 4 } },
            { type: "The World!", desc: "MANUAL ABILITY (60s CD): Timestop every enemy on the map for 5s. Immunity does not save them. High Voltage can proc off this.", requiresPath: { path: "The World High Voltage", tier: 'max' } },

            // --- SCARY MONSTERS (tiers 2 / 4 / 5) ---
            { type: "Will To Rule", desc: "Attacks now inflict Bleed. Diego gains +5% Damage per bleeding enemy inside his range.", requiresPath: { path: "Scary Monsters", tier: 2 } },
            { type: "Left Eye", desc: "When an enemy in range dies while Bleeding, Diego gains +10% Horse Speed and -10% SPA for 10s. Stacks, and each stack keeps its own timer.", requiresPath: { path: "Scary Monsters", tier: 4 } },
            { type: "Scary Monsters!", desc: "MANUAL ABILITY (60s CD): Enter Scary Monster Form for 30s, gaining +50% Damage, -20% SPA, +20% Horse Speed, and attacks additionally inflict Divine Bleed.", requiresPath: { path: "Scary Monsters", tier: 'max' } }
        ]
    },

    // --- Gyro Zeppeli. Gimmick: the SPIN bar (0-1000), spent passively and built by attacking. ---
    { id: 168, name: "Gyro", rarity: "Mythic", icon: "⚙️", image: "img/units/mythic/gyro.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Hero", "Male"],
        stats: { dmg: 360, rng: 210, spa: 4.5, horseSpeed: 100 },
        cost: 1500, aoe: "Line", aoeVal: 60,
        spinBar: { max: 1000, gainPerHit: 50, decayPerSecond: 50 },
        passives: [
            { type: "Family Of Executioners", desc: "Automatically Executes any enemy sitting at 10% health or lower." },
            { type: "Steel Ball", desc: "This unit has a SPIN bar running from 0 to 1000. It starts empty, and other passives read from it." },
            { type: "Rotational Force", desc: "Each enemy hit grants 50 SPIN, so a wide hit winds up several times over. Every 100 SPIN held cuts SPA by 2.5%, capped at -60%." },
            { type: "Physics & Whatnot", desc: "SPIN bleeds away at 50 per second." }
        ],
        upgrades: [
            { cost: 900,  effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 1800, effects: { dmg: 1.8, rng: 1.15, horseSpeed: 1.15 }, desc: "+80% Dmg, +15% Rng, +15% Horse Speed" },
            { cost: 3600, effects: { dmg: 2.2, aoeVal: 1.25 }, desc: "+120% Dmg, +25% AOE" },
            { cost: 7200, effects: { dmg: 3.0, rng: 1.2, horseSpeed: 1.2 }, desc: "+200% Dmg, +20% Rng, +20% Horse Speed" },
            { cost: 14000, effects: { dmg: 2.8, rng: 1.25, aoeVal: 1.3 }, desc: "+180% Dmg, +25% Rng, +30% AOE" }
        ],
        evolvesTo: "Gyro (Ball Breaker)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 169, name: "Gyro (Ball Breaker)", rarity: "Celestial", icon: "🌀", image: "img/units/celestial/gyro_ball_breaker.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Hero", "Stand User", "Male"],
        stats: { dmg: 814, rng: 280, spa: 3.8, horseSpeed: 135 },
        cost: 2600, aoe: "Line", aoeVal: 70, isEvolved: true,
        spinBar: { max: 1000, gainPerHit: 50, decayPerSecond: 50 },
        passives: [
            { type: "Family Of Executioners", desc: "Automatically Executes any enemy sitting at 10% health or lower." },
            { type: "Steel Ball", desc: "This unit has a SPIN bar running from 0 to 1000. It starts empty, and other passives read from it." },
            { type: "Rotational Force", desc: "Each enemy hit grants 50 SPIN, so a wide hit winds up several times over. Every 100 SPIN held cuts SPA by 2.5%, capped at -60%." },
            { type: "Physics & Whatnot", desc: "SPIN bleeds away at 50 per second." },
            { type: "Pizza Mozzarella", desc: "Go 5s without attacking and Gyro gets bored, permanently raising the SPIN bar's maximum by 5 every second he stays idle." },
            { type: "Right Eye: Scan", desc: "Attacking while SPIN is above 400 afflicts every enemy in range with Scanned, and Reveals every Camouflaged enemy in range." },
            { type: "Natural Golden Rectangle", desc: "Horse Speed rises by 3% per 125 SPIN held. No cap." },
            { type: "Golden Ratio", desc: "When SPIN passes through the golden ratio point of its bar, the next attack becomes Full AOE." },
            { type: "Ball Breaker", desc: "While SPIN sits at half the bar's maximum or higher, attacks inflict Decay." }
        ],
        upgrades: [
            { cost: 1400, effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 2800, effects: { dmg: 1.8, rng: 1.15, horseSpeed: 1.15 }, desc: "+80% Dmg, +15% Rng, +15% Horse Speed" },
            { cost: 5600, effects: { dmg: 2.2, aoeVal: 1.25 }, desc: "+120% Dmg, +25% AOE" },
            { cost: 11000, effects: { dmg: 3.0, rng: 1.2, horseSpeed: 1.2 }, desc: "+200% Dmg, +20% Rng, +20% Horse Speed" },
            { cost: 22000, effects: { dmg: 3.15, rng: 1.3, aoeVal: 1.35 }, desc: "+215% Dmg, +30% Rng, +35% AOE" }
        ]
    },

    /* ================= JOHNNY JOESTAR =================
       Johnny's SPIN bar works the opposite way to Gyro's: it refills on its own and every attack
       SPENDS it. Run dry and he simply cannot fire. Configured via spinBar.costPerAttack. */
    { id: 170, name: "Johnny", rarity: "Celestial", icon: "🦵", image: "img/units/celestial/johnny.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Hero", "Male"],
        stats: { dmg: 0, rng: 0, spa: 999, horseSpeed: 110 },
        cost: 1800, aoe: "None", aoeVal: 0, noAttack: true,
        passives: [
            { type: "Slow Dancer", desc: "Debuffs against this unit's Horse Speed are 50% less effective." },
            { type: "\"I will find out the Secret of those Steel Balls!\"", desc: "If Gyro is in range, this unit gains +45% Horse Speed and Gyro gains +20% Horse Speed." },
            { type: "\"What is... this Spin?!\"", desc: "If Gyro maxes out his SPIN bar while Johnny is in range, both Johnny and Gyro permanently gain +30% Horse Speed. Does not stack." }
        ],
        upgrades: [
            { cost: 800,  effects: { horseSpeed: 1.15 }, desc: "+15% Horse Speed" },
            { cost: 1600, effects: { horseSpeed: 1.15 }, desc: "+15% Horse Speed" },
            { cost: 3200, effects: { horseSpeed: 1.2 },  desc: "+20% Horse Speed" },
            { cost: 6400, effects: { horseSpeed: 1.2 },  desc: "+20% Horse Speed" },
            { cost: 12000, effects: { horseSpeed: 1.3 }, desc: "+30% Horse Speed" }
        ]
    },
    { id: 171, name: "Johnny (Act 1)", rarity: "Celestial", icon: "🦵", image: "img/units/celestial/johnny_act1.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Hero", "Stand User", "Male"],
        stats: { dmg: 300, rng: 240, spa: 0.7, horseSpeed: 110 },
        cost: 2200, aoe: "Line", aoeVal: 50, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        spinBar: { max: 50, regenPerSecond: 1, costPerAttack: 10 },
        summonsTusk: 172,
        passives: [
            { type: "Slow Dancer", desc: "Debuffs against this unit's Horse Speed are 50% less effective." },
            { type: "\"I will find out the Secret of those Steel Balls!\"", desc: "If Gyro is in range, this unit gains +45% Horse Speed and Gyro gains +20% Horse Speed." },
            { type: "\"What is... this Spin?!\"", desc: "If Gyro maxes out his SPIN bar while Johnny is in range, both Johnny and Gyro permanently gain +30% Horse Speed. Does not stack." },
            { type: "Tusk: Act 1!", desc: "Summons a Tusk (Act 1) as close to this unit as possible." },
            { type: "\"Is this... [SPIN]?!\"", desc: "This unit has a SPIN bar running 1 to 50. Attacking costs 10 SPIN and cannot happen below that. Regenerates 1 SPIN per second." }
        ],
        upgrades: [
            { cost: 900,  effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 1800, effects: { dmg: 1.8, rng: 1.15, horseSpeed: 1.15 }, desc: "+80% Dmg, +15% Rng, +15% Horse Speed" },
            { cost: 3600, effects: { dmg: 2.2, spa: 0.9 }, desc: "+120% Dmg, -10% SPA" },
            { cost: 7200, effects: { dmg: 3.0, rng: 1.2 }, desc: "+200% Dmg, +20% Rng" },
            { cost: 14000, effects: { dmg: 2.8, rng: 1.25, horseSpeed: 1.2 }, desc: "+180% Dmg, +25% Rng, +20% Horse Speed" }
        ]
    },
    { id: 172, name: "Tusk (Act 1)", rarity: "Celestial", icon: "👊", image: "img/units/celestial/tusk_act1.png",
        tags: ["JoJo", "Steel Ball Run", "Stand", "Summon"],
        stats: { dmg: 0, rng: 0, spa: 999 }, cost: 0, aoe: "None", aoeVal: 0,
        isSummonOnly: true, isEvolved: true, noUpgrade: true, maxOnPlace: true, noAttack: true, followsSummoner: true,
        passives: [
            { type: "Stand Power", desc: "Follows behind Johnny wherever he rides." },
            { type: "Chumimin!", desc: "Every 5s, shouts \"Chumimin!\" and returns 20% of Johnny's SPIN bar to him." },
            { type: "Act 1 Potential", desc: "This Stand can evolve, but Johnny has to get there himself..." }
        ]
    },
    { id: 173, name: "Johnny (Act 2)", rarity: "Celestial", icon: "🦵", image: "img/units/celestial/johnny_act2.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Hero", "Stand User", "Male"],
        stats: { dmg: 600, rng: 260, spa: 0.5, horseSpeed: 125 },
        cost: 2600, aoe: "Line", aoeVal: 60, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        spinBar: { max: 100, regenPerSecond: 2, costPerAttack: 10 },
        summonsTusk: 174,
        passives: [
            { type: "Slow Dancer", desc: "Debuffs against this unit's Horse Speed are 50% less effective." },
            { type: "\"I will find out the Secret of those Steel Balls!\"", desc: "If Gyro is in range, this unit gains +45% Horse Speed and Gyro gains +20% Horse Speed." },
            { type: "\"What is... this Spin?!\"", desc: "If Gyro maxes out his SPIN bar while Johnny is in range, both Johnny and Gyro permanently gain +30% Horse Speed. Does not stack." },
            { type: "Tusk: Act 2!", desc: "Summons a Tusk (Act 2) as close to this unit as possible." },
            { type: "\"The [SPIN]!\"", desc: "This unit has a SPIN bar running 1 to 100. Attacking costs 10 SPIN and cannot happen below that. Regenerates 2 SPIN per second." },
            { type: "Golden Ratio", desc: "When SPIN sits on the golden ratio point of the bar, that attack deals 1.681x Damage and this unit can see Camouflaged enemies for 10s." },
            { type: "Overuse", desc: "Spending the last of the SPIN bar is Overuse: for 3s SPIN gain is cut by 25%, and Tusk breaks off Johnny to hunt freely." },
            { type: "Golden Rectangle Nails", desc: "Bleed originating from this unit ticks twice as fast." }
        ],
        upgrades: [
            { cost: 1200, effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 2400, effects: { dmg: 1.8, rng: 1.15, horseSpeed: 1.15 }, desc: "+80% Dmg, +15% Rng, +15% Horse Speed" },
            { cost: 4800, effects: { dmg: 2.2, spa: 0.9 }, desc: "+120% Dmg, -10% SPA" },
            { cost: 9600, effects: { dmg: 3.0, rng: 1.2 }, desc: "+200% Dmg, +20% Rng" },
            { cost: 18000, effects: { dmg: 2.8, rng: 1.25, horseSpeed: 1.2 }, desc: "+180% Dmg, +25% Rng, +20% Horse Speed" }
        ]
    },
    { id: 174, name: "Tusk (Act 2)", rarity: "Celestial", icon: "👊", image: "img/units/celestial/tusk_act2.png",
        tags: ["JoJo", "Steel Ball Run", "Stand", "Summon"],
        stats: { dmg: 0, rng: 0, spa: 999 }, cost: 0, aoe: "None", aoeVal: 0,
        isSummonOnly: true, isEvolved: true, noUpgrade: true, maxOnPlace: true, noAttack: true, followsSummoner: true,
        passives: [
            { type: "Stand Power", desc: "Follows behind Johnny wherever he rides." },
            { type: "Chumimin!", desc: "Every 5s, shouts \"Chumimin!\" and returns 25% of Johnny's SPIN bar to him." },
            { type: "Act 2 Potential", desc: "This Stand has evolved. It can go further, but Johnny has to get there himself..." },
            { type: "Bullet Hole", desc: "Every hit Johnny lands leaves a small black Bullet Hole where the enemy stood. It is a Trap: it never moves or follows. The next enemy to walk over it takes 20% of the damage from the attack that made it, as a follow-up hit. It does not apply Bleed." }
        ]
    },
    { id: 175, name: "Johnny (Act 3)", rarity: "Celestial", icon: "🦵", image: "img/units/celestial/johnny_act3.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Hero", "Stand User", "Male"],
        stats: { dmg: 700, rng: 300, spa: 0.45, horseSpeed: 130 },
        cost: 3000, aoe: "Line", aoeVal: 60, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        spinBar: { max: 150, regenPerSecond: 3, costPerAttack: 10 },
        summonsTusk: 176,
        passives: [
            { type: "Slow Dancer", desc: "Debuffs against this unit's Horse Speed are 50% less effective." },
            { type: "\"I will find out the Secret of those Steel Balls!\"", desc: "If Gyro is in range, this unit gains +45% Horse Speed and Gyro gains +20% Horse Speed." },
            { type: "\"What is... this Spin?!\"", desc: "If Gyro maxes out his SPIN bar while Johnny is in range, both Johnny and Gyro permanently gain +30% Horse Speed. Does not stack." },
            { type: "Tusk: Act 3!", desc: "Summons a Tusk (Act 3) as close to this unit as possible." },
            { type: "\"[SPIN]...\"", desc: "This unit has a SPIN bar running 1 to 150. Attacking costs 10 SPIN and cannot happen below that. Regenerates 3 SPIN per second." },
            { type: "Golden Ratio", desc: "When SPIN sits on the golden ratio point of the bar, that attack deals 1.681x Damage and this unit can see Camouflaged enemies for 10s." },
            { type: "Overuse", desc: "Spending the last of the SPIN bar is Overuse: for 3s SPIN gain is cut by 25%, and Tusk breaks off Johnny to hunt freely." },
            { type: "Golden Rectangle Nails", desc: "Bleed originating from this unit ticks twice as fast." },
            { type: "\"If You Are Unsure...\"", desc: "Using a wormhole grants +25% Horse Speed and +30% Damage for 20s." },
            { type: "\"Do Not Fire.\"", desc: "After 3s without attacking this unit starts charging, gaining +2% Damage per second. The charge is spent on the next attack." },
            { type: "\"G-gyro..?\"", desc: "Something happens in Johnny when Gyro (Ball Breaker) is lost, sold or shattered, within range of Johnny or the spot he was placed on." }
        ],
        upgrades: [
            { cost: 1500, effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 3000, effects: { dmg: 1.8, rng: 1.15, horseSpeed: 1.15 }, desc: "+80% Dmg, +15% Rng, +15% Horse Speed" },
            { cost: 6000, effects: { dmg: 2.2, spa: 0.9 }, desc: "+120% Dmg, -10% SPA" },
            { cost: 12000, effects: { dmg: 3.0, rng: 1.2 }, desc: "+200% Dmg, +20% Rng" },
            { cost: 24000, effects: { dmg: 2.8, rng: 1.3, horseSpeed: 1.2 }, desc: "+180% Dmg, +30% Rng, +20% Horse Speed" }
        ]
    },
    { id: 176, name: "Tusk (Act 3)", rarity: "Celestial", icon: "👊", image: "img/units/celestial/tusk_act3.png",
        tags: ["JoJo", "Steel Ball Run", "Stand", "Summon"],
        stats: { dmg: 0, rng: 0, spa: 999 }, cost: 0, aoe: "None", aoeVal: 0,
        isSummonOnly: true, isEvolved: true, noUpgrade: true, maxOnPlace: true, noAttack: true, followsSummoner: true,
        passives: [
            { type: "Stand Power", desc: "Follows behind Johnny wherever he rides." },
            { type: "Chumimin!", desc: "Every 5s, shouts \"Chumimin!\" and returns 25% of Johnny's SPIN bar to him." },
            { type: "Act 3 Potential", desc: "This Stand has evolved again. It can go further still, but Johnny has to get there himself..." },
            { type: "Bullet Hole", desc: "Every hit Johnny lands leaves a small black Bullet Hole where the enemy stood. It is a Trap: it never moves or follows. The next enemy to walk over it takes 20% of the damage from the attack that made it, as a follow-up hit. It does not apply Bleed." },
            { type: "\"Do Not Hesitate\"", desc: "MANUAL ABILITY (45s CD): Pick a spot. Johnny's home position on the Horse Rider circuit moves there instantly, keeping every passive and boost." },
            { type: "\"Do Not Waver\"", desc: "This unit cannot be stunned, and any stun on Johnny is half as effective. Stuns Johnny inflicts on himself are unaffected." }
        ]
    },
    { id: 177, name: "Johnny (Act 4)", rarity: "Ascender", icon: "🌀", image: "img/units/ascender/johnny_act4.png",
        gradient: ["#94faff", "#e2deff", "#ff87ed"],
        tags: ["JoJo", "Steel Ball Run", "Human", "Horse Rider", "Hero", "Stand User", "Ascender", "Male"],
        stats: { dmg: 700, rng: 340, spa: 0.4, horseSpeed: 140 },
        // Any earlier Act ascends him; the quest chain only ever consumes Act 3.
        ascendsWith: [170, 171, 173, 175],
        cost: 5000, aoe: "Line", aoeVal: 65, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        spinBar: { max: 150, regenPerSecond: 3, costPerAttack: 10 },
        summonsTusk: 178,
        gimmick: {
            name: "Roundabout Path", icon: "🌀", color: "#ff87ed",
            desc: "Johnny fights alongside his Stand. Tusk attacks and supports on its own, cannot be upgraded, and simply matches whatever upgrade level Johnny is at."
        },
        ascenderBoost: {
            name: "The Golden Spin",
            tag: "Horse Rider",
            desc: "Horse Rider allies gain +25% Damage and +20% Horse Speed.",
            effects: { dmg: 1.25, horseSpeed: 1.20 }
        },
        passives: [
            { type: "Slow Dancer", desc: "Debuffs against this unit's Horse Speed are 50% less effective." },
            { type: "\"I will find out the Secret of those Steel Balls!\"", desc: "If Gyro is in range, this unit gains +45% Horse Speed and Gyro gains +20% Horse Speed." },
            { type: "\"What is... this Spin?!\"", desc: "If Gyro maxes out his SPIN bar while Johnny is in range, both Johnny and Gyro permanently gain +30% Horse Speed. Does not stack." },
            { type: "Tusk: Act 4!", desc: "Summons a Tusk (Act 4) as close to this unit as possible." },
            { type: "\"The Golden [SPIN]!\"", desc: "This unit has a SPIN bar running 1 to 150. Attacking costs 10 SPIN and cannot happen below that. Regenerates 3 SPIN per second." },
            { type: "Golden Ratio", desc: "When SPIN sits on the golden ratio point of the bar, that attack deals 1.681x Damage and this unit can see Camouflaged enemies for 10s." },
            { type: "Overuse", desc: "Spending the last of the SPIN bar is Overuse: for 3s SPIN gain is cut by 25%, and Tusk breaks off Johnny to hunt freely." },
            { type: "Golden Rectangle Nails", desc: "Bleed originating from this unit ticks twice as fast." },
            { type: "\"If You Are Unsure...\"", desc: "Using a wormhole grants +25% Horse Speed and +30% Damage for 20s." },
            { type: "\"Do Not Fire.\"", desc: "After 3s without attacking this unit starts charging, gaining +2% Damage per second. The charge is spent on the next attack." },
            { type: "\"Honto ni honto ni..\"", desc: "Every time Tusk (Act 4) attacks, Johnny gains +5 SPIN." },
            { type: "\"Nante toori mawari michi..\"", desc: "Completing a lap of the Horse Rider circuit grants +25% Damage, +15% Range and +20% Horse Speed for 10s. Stacks, and each stack keeps its own timer." },
            { type: "\"Arigato, Gyro...\"", desc: "When any ally anywhere is shattered, permanently gain +50% Damage and +50 max SPIN. If that ally was Gyro (Ball Breaker), the effect is doubled." },
            { type: "Herbal Tea Time", desc: "TOGGLE ABILITY (1s CD): Johnny stops attacking. While active all debuffs are stripped and SPIN gain rises by 20%." },
            { type: "\"That Old Horse...\"", desc: "Every 50 Horse Speed this unit has grants +5% SPIN gain." },
            { type: "\"I want to believe you. 101%.\"", desc: "If Funny (D4C:LT) is in range and Gyro (Ball Breaker) has been shattered, Herbal Tea Time instead grants +2.5% Damage per second, fills the SPIN bar, and makes the next attack The Infinite Spin Bullet. The Damage boost fades after 10s outside Herbal Tea Time. It stacks with no cap." },
            { type: "The Infinite Spin Bullet", desc: "When the SPIN bar reaches its maximum, the next attack deals triple Damage and inflicts Infinite Spin. It consumes the entire bar and stuns Johnny for 5s." }
        ],
        upgrades: [
            { cost: 2000, effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 4000, effects: { dmg: 1.8, rng: 1.15, horseSpeed: 1.15 }, desc: "+80% Dmg, +15% Rng, +15% Horse Speed" },
            { cost: 8000, effects: { dmg: 2.2, spa: 0.9 }, desc: "+120% Dmg, -10% SPA" },
            { cost: 16000, effects: { dmg: 3.0, rng: 1.2 }, desc: "+200% Dmg, +20% Rng" },
            { cost: 32000, effects: { dmg: 4.5, rng: 1.3, horseSpeed: 1.25 }, desc: "+350% Dmg, +30% Rng, +25% Horse Speed" }
        ]
    },
    { id: 178, name: "Tusk (Act 4)", rarity: "Ascender", icon: "🌀", image: "img/units/ascender/tusk_act4.png",
        gradient: ["#94faff", "#e2deff", "#ff87ed"],
        tags: ["JoJo", "Steel Ball Run", "Stand", "Summon", "Ascender"],
        stats: { dmg: 260, rng: 110, spa: 0.35 }, cost: 0, aoe: "Circle", aoeVal: 30,
        isSummonOnly: true, isEvolved: true, noUpgrade: true, maxOnPlace: true, followsSummoner: true,
        statuses: [{ type: 'spin' }],
        passives: [
            { type: "True Stand Power", desc: "Follows behind Johnny. If Johnny's SPIN bar is above 50%, it breaks off and hunts the nearest enemy instead, snapping back the moment the bar drops below half." },
            { type: "Chumimin!", desc: "Every 5s, shouts \"Chumimin!\" and returns 25% of Johnny's SPIN bar to him." },
            { type: "Act 4 Potential", desc: "This Stand has reached its limit. There is nothing further." },
            { type: "Bullet Hole", desc: "Every hit Johnny lands leaves a small black Bullet Hole where the enemy stood. It is a Trap: it never moves or follows. The next enemy to walk over it takes 20% of the damage from the attack that made it, as a follow-up hit. It does not apply Bleed." },
            { type: "A Natural Perfect Golden Rectangle", desc: "Gains +2% Damage per 10 Horse Speed Johnny has." },
            { type: "An Infinite Energy", desc: "Attacks gain +5% Damage for every consecutive hit landed on the same enemy." },
            { type: "An Unstoppable Force", desc: "This unit cannot be stunned. Neither can Johnny." }
        ]
    },

    /* ================= FUNNY VALENTINE ================= */
    { id: 179, name: "Funny (D4C)", rarity: "Mythic", icon: "🇺🇸", image: "img/units/mythic/funny_d4c.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Villain", "Stand User", "Money", "Male"],
        stats: { dmg: 360, rng: 150, spa: 2.5 },
        cost: 1400, aoe: "Circle", aoeVal: 30,
        passives: [
            { type: "\"U.S. TAXES!!\"", value: 120, desc: "Generates $120 per wave." },
            { type: "\"Mister President...\"", desc: "Earns +10% more money per wave for every 'Horse Rider' placed." },
            { type: "Alternate Timelines", desc: "MANUAL ABILITY (60s CD): Move this unit to a spot of your choosing and leave a clone behind. That clone draws from Universal Differences." },
            { type: "Universal Differences", desc: "Every clone rolls one random role. Clones vanish after 30s unless a role says otherwise. Bomber: attacks Detonate any status the original Funny caused, fires once in Full AOE and then disappears. Gunsman: attacks in a Line AOE (50) and applies Bleed. Overwhelmer: every attack spawns another clone, and those cannot roll Overwhelmer." }
        ],
        upgrades: [
            { cost: 900,  effects: { dmg: 1.5, passive_val: 1.5 }, desc: "+50% Dmg, $180/wave" },
            { cost: 1800, effects: { dmg: 1.8, passive_val: 2.0 }, desc: "+80% Dmg, $240/wave" },
            { cost: 3600, effects: { dmg: 2.2, passive_val: 3.0 }, desc: "+120% Dmg, $360/wave" },
            { cost: 7200, effects: { dmg: 3.0, passive_val: 4.0 }, desc: "+200% Dmg, $480/wave" },
            { cost: 14000, effects: { dmg: 2.8, passive_val: 5.5 }, desc: "+180% Dmg, $660/wave" }
        ],
        evolvesTo: "Funny (D4C:LT)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 180, name: "Funny (D4C:LT)", rarity: "Celestial", icon: "🚂", image: "img/units/celestial/funny_d4c_lt.png",
        tags: ["JoJo", "Steel Ball Run", "Human", "Villain", "Stand User", "Money", "Male"],
        stats: { dmg: 920, rng: 190, spa: 2.2 },
        cost: 2600, aoe: "Circle", aoeVal: 40, isEvolved: true,
        passives: [
            { type: "\"U.S. TAXES!!\"", value: 120, desc: "Generates $120 per wave." },
            { type: "\"Mister President...\"", desc: "Earns +10% more money per wave for every 'Horse Rider' placed." },
            { type: "Alternate Timelines", desc: "MANUAL ABILITY (60s CD): Move this unit to a spot of your choosing and leave a clone behind. That clone draws from Universal Differences." },
            { type: "Universal Differences", desc: "Every clone rolls one random role. Clones vanish after 30s unless a role says otherwise. Bomber: attacks Detonate any status the original Funny caused, fires once in Full AOE and then disappears. Gunsman: attacks in a Line AOE (50) and applies Bleed. Overwhelmer: every attack spawns another clone, and those cannot roll Overwhelmer." },
            { type: "Love Train!", desc: "MANUAL ABILITY (120s CD, requires MAX UPGRADE): For 60s this unit cannot be debuffed or stunned and drifts slowly toward the nearest enemy. It cannot make clones during this, and every existing clone is destroyed instantly." },
            { type: "The Menger Sponge Rule", desc: "MANUAL ABILITY (ONE USE, requires MAX UPGRADE): Pick any unit on the map. An exact clone of it appears at Funny's position and crawls toward the original, speeding up by 1% every second. When they meet, both shatter." }
        ],
        upgrades: [
            { cost: 1500, effects: { dmg: 1.5, passive_val: 1.5 }, desc: "+50% Dmg, $180/wave" },
            { cost: 3000, effects: { dmg: 1.8, passive_val: 2.0 }, desc: "+80% Dmg, $240/wave" },
            { cost: 6000, effects: { dmg: 2.2, passive_val: 3.0 }, desc: "+120% Dmg, $360/wave" },
            { cost: 12000, effects: { dmg: 3.0, passive_val: 4.5 }, desc: "+200% Dmg, $540/wave" },
            { cost: 24000, effects: { dmg: 3.15, passive_val: 6.0 }, desc: "+215% Dmg, $720/wave" }
        ]
    },

    /* ================= THE PILLAR MEN =================
       An early-game line that starts as a piece of scenery. The Stone Pillar farms quietly and has
       ONE use of the Stone Masks before it goes dormant, then it becomes whichever Pillar Man you
       pick. The first evolutions are cheap and meant to be reachable early; Kars' second and third
       forms are the late-game payoff and are deliberately expensive. */
    { id: 181, name: "Stone Pillar", rarity: "Mythic", icon: "🗿", image: "img/units/mythic/stone_pillar.jpg",
        tags: ["JoJo", "Pillarmen", "Stone", "Money", "Support"],
        stats: { dmg: 0, rng: 100, spa: 999 },
        cost: 700, aoe: "None", aoeVal: 0, noAttack: true, isStageDrop: true,
        passives: [
            { type: "German Science Totally Found This Legally", value: 185, desc: "Generates $185 per wave. Upgrades increase the amount." },
            { type: "Stone Masks", desc: "MANUAL ABILITY (ONE USE, HIDDEN AFTERWARDS): Select any placed unit and give it the [Vampiric] passive permanently." },
            { type: "[Vampiric]", desc: "Granted by Stone Masks. The chosen unit gains the 'Vampire' tag, gains +5% Damage for every Bleeding enemy in its range, and its attacks now also inflict Bleed. If that unit already inflicted Bleed, it inflicts Hemorrhage instead." }
        ],
        upgrades: [
            { cost: 700,  effects: { passive_val: 2.0 }, desc: "Generate $370/wave" },
            { cost: 1200, effects: { passive_val: 3.0 }, desc: "Generate $555/wave" },
            { cost: 1900, effects: { passive_val: 4.0 }, desc: "Generate $740/wave" },
            { cost: 2800, effects: { passive_val: 5.0 }, desc: "Generate $925/wave" },
            { cost: 4000, effects: { passive_val: 6.0 }, desc: "Generate $1110/wave" }
        ],
        evolvesTo: ["Wamuu", "Esidisi", "Kars"],
        evolutionCosts: [{ Mythic: 3 }, { Mythic: 3 }, { Mythic: 3 }]
    },

    // --- WAMUU: the wind. Wins fights the enemy can't see coming. ---
    { id: 182, name: "Wamuu", rarity: "Mythic", icon: "🌪️", image: "img/units/mythic/wamuu.png",
        tags: ["JoJo", "Pillarmen", "Vampire", "Villain", "Male"],
        stats: { dmg: 95, rng: 175, spa: 2.4 },
        cost: 700, aoe: "Circle", aoeVal: 80, isEvolved: true,
        passives: [
            { type: "Pillarmen's Power", desc: "This unit's stun durations are 25% shorter." },
            { type: "Wind Sensing Horn", desc: "This unit can hit Camouflaged enemies, as long as they are within 50% of its Range." }
        ],
        upgrades: [
            { cost: 600,  effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 1200, effects: { dmg: 1.8, aoeVal: 1.2 }, desc: "+80% Dmg, +20% AOE" },
            { cost: 2400, effects: { dmg: 2.2, spa: 0.9 }, desc: "+120% Dmg, -10% SPA" },
            { cost: 4800, effects: { dmg: 3.0, rng: 1.2 }, desc: "+200% Dmg, +20% Rng" },
            { cost: 9000, effects: { dmg: 2.8, rng: 1.25, aoeVal: 1.3 }, desc: "+180% Dmg, +25% Rng, +30% AOE" }
        ],
        evolvesTo: "Wamuu (Wind Pillar)", evolutionCost: { Mythic: 5, Celestial: 1 }
    },
    { id: 183, name: "Wamuu (Wind Pillar)", rarity: "Mythic", icon: "🌪️", image: "img/units/mythic/wamuu_wind_pillar.png",
        tags: ["JoJo", "Pillarmen", "Vampire", "Villain", "Male"],
        stats: { dmg: 175, rng: 190, spa: 2.3 },
        cost: 1100, aoe: "Circle", aoeVal: 120, isEvolved: true,
        passives: [
            { type: "Pillarmen's Power", desc: "This unit's stun durations are 25% shorter." },
            { type: "Wind Sensing Horn", desc: "This unit can hit Camouflaged enemies, as long as they are within 50% of its Range." },
            { type: "Divine Sandstorm", desc: "MANUAL ABILITY (120s CD): Select a place on the map and drop a DMG/Tick Trap there. It covers a 300 Circle AOE and deals 15% of this unit's current Damage per tick to everything standing inside it." },
            { type: "Atmospheric Rift", desc: "Every 4th attack is instead a Cone AOE (180) that applies Bleed." },
            { type: "Final Mode", desc: "MANUAL ABILITY (ONE USE, HIDDEN AFTERWARDS): Begin gaining +1% Damage every second. The moment the Damage gained this way reaches +200%, this unit shatters." }
        ],
        upgrades: [
            { cost: 1000,  effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 2000,  effects: { dmg: 1.8, aoeVal: 1.2 }, desc: "+80% Dmg, +20% AOE" },
            { cost: 4000,  effects: { dmg: 2.2, spa: 0.9 }, desc: "+120% Dmg, -10% SPA" },
            { cost: 8000,  effects: { dmg: 3.0, rng: 1.2 }, desc: "+200% Dmg, +20% Rng" },
            { cost: 15000, effects: { dmg: 2.8, rng: 1.25, aoeVal: 1.35 }, desc: "+180% Dmg, +25% Rng, +35% AOE" }
        ]
    },

    // --- ESIDISI: the blaze. Boils everything down, including himself. ---
    { id: 184, name: "Esidisi", rarity: "Mythic", icon: "🔥", image: "img/units/mythic/esidisi.jpg",
        tags: ["JoJo", "Pillarmen", "Vampire", "Villain", "Male"],
        stats: { dmg: 130, rng: 145, spa: 2.4 },
        cost: 700, aoe: "Line", aoeVal: 75, isEvolved: true,
        statuses: [{ type: 'burn' }],
        passives: [
            { type: "Pillarmen's Power", desc: "This unit's stun durations are 25% shorter." },
            { type: "Boiling Blood", desc: "Attacks inflict Burn. Killing an enemy that has Burn on it grants +15% Damage for 10s. Stacks, and stacking does not refresh the timer." }
        ],
        upgrades: [
            { cost: 600,  effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 1200, effects: { dmg: 1.8, spa: 0.9 }, desc: "+80% Dmg, -10% SPA" },
            { cost: 2400, effects: { dmg: 2.2, aoeVal: 1.2 }, desc: "+120% Dmg, +20% AOE" },
            { cost: 4800, effects: { dmg: 3.0, spa: 0.85 }, desc: "+200% Dmg, -15% SPA" },
            { cost: 9000, effects: { dmg: 2.8, rng: 1.2, spa: 0.85 }, desc: "+180% Dmg, +20% Rng, -15% SPA" }
        ],
        evolvesTo: "Esidisi (Blaze Pillar)", evolutionCost: { Mythic: 5, Celestial: 1 }
    },
    { id: 185, name: "Esidisi (Blaze Pillar)", rarity: "Mythic", icon: "🌋", image: "img/units/mythic/esidisi_blaze_pillar.png",
        tags: ["JoJo", "Pillarmen", "Vampire", "Villain", "Male"],
        stats: { dmg: 150, rng: 150, spa: 1.7 },
        cost: 1100, aoe: "Line", aoeVal: 82.5, isEvolved: true,
        statuses: [{ type: 'burn' }],
        passives: [
            { type: "Pillarmen's Power", desc: "This unit's stun durations are 25% shorter." },
            { type: "Boiling Blood", desc: "Attacks inflict Burn. Killing an enemy that has Burn on it grants +15% Damage for 10s. Stacks, and stacking does not refresh the timer." },
            { type: "Erratic King Blaze Mode", desc: "Every 5th attack is Full AOE and additionally applies Sun-Touched." },
            { type: "Giant Cartwheel Prison", desc: "TOGGLE ABILITY (0.5s CD): while active this unit loses 50% of its Damage, but its attacks inflict Grabbed." },
            { type: "Boiling Blood Detonation", desc: "MANUAL ABILITY (ONE USE, HIDDEN AFTERWARDS): Stop attacking and gain +5% Damage and +2.5% Range every second. After 10s, fire one Full AOE attack and then shatter this unit." }
        ],
        upgrades: [
            { cost: 1000,  effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 2000,  effects: { dmg: 1.8, spa: 0.9 }, desc: "+80% Dmg, -10% SPA" },
            { cost: 4000,  effects: { dmg: 2.2, aoeVal: 1.2 }, desc: "+120% Dmg, +20% AOE" },
            { cost: 8000,  effects: { dmg: 3.0, spa: 0.85 }, desc: "+200% Dmg, -15% SPA" },
            { cost: 15000, effects: { dmg: 2.8, rng: 1.2, spa: 0.8 }, desc: "+180% Dmg, +20% Rng, -20% SPA" }
        ]
    },

    // --- KARS: the light. The only one of the three who keeps going. ---
    { id: 186, name: "Kars", rarity: "Mythic", icon: "🗡️", image: "img/units/mythic/kars.png",
        tags: ["JoJo", "Pillarmen", "Vampire", "Villain", "Male"],
        stats: { dmg: 125, rng: 140, spa: 2.5 },
        cost: 750, aoe: "Cone", aoeVal: 70, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        passives: [
            { type: "Pillarmen's Power", desc: "This unit's stun durations are 25% shorter." },
            { type: "Blades Upon Blades", desc: "Attacks inflict Bleed. Hitting an enemy that already has Bleed decreases this unit's SPA by 5% per hit, down to -50%. Stacks, and stacking does not refresh the timer." }
        ],
        upgrades: [
            { cost: 650,  effects: { dmg: 1.5, spa: 0.92 }, desc: "+50% Dmg, -8% SPA" },
            { cost: 1300, effects: { dmg: 1.8, rng: 1.15 }, desc: "+80% Dmg, +15% Rng" },
            { cost: 2600, effects: { dmg: 2.2, spa: 0.88 }, desc: "+120% Dmg, -12% SPA" },
            { cost: 5200, effects: { dmg: 3.0, aoeVal: 1.25 }, desc: "+200% Dmg, +25% AOE" },
            { cost: 9500, effects: { dmg: 2.8, rng: 1.2, spa: 0.85 }, desc: "+180% Dmg, +20% Rng, -15% SPA" }
        ],
        evolvesTo: "Kars (Light Pillar)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 187, name: "Kars (Light Pillar)", rarity: "Mythic", icon: "💡", image: "img/units/mythic/kars_light_pillar.png",
        tags: ["JoJo", "Pillarmen", "Vampire", "Villain", "Male"],
        stats: { dmg: 100, rng: 175, spa: 1.3 },
        cost: 1200, aoe: "Cone", aoeVal: 85, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        passives: [
            { type: "Pillarmen's Power", desc: "This unit's stun durations are 25% shorter." },
            { type: "Blades Upon Blades", desc: "Attacks inflict Bleed. Hitting an enemy that already has Bleed decreases this unit's SPA by 5% per hit, down to -50%. Stacks, and stacking does not refresh the timer." },
            { type: "Light Mode", desc: "Once this unit's SPA is lowered by at least 25%, it begins [Shining]. [Shining] switches off again the moment those boosts fall back below 25%." },
            { type: "[Shining]", desc: "This unit's range is highlighted. Every enemy inside it is slowed by 30%, takes 50% more damage from every unit carrying the 'Pillarmen' tag, and can be seen by every unit even if Camouflaged." },
            { type: "Blinding", desc: "Killing an enemy while [Shining] is active inflicts Blinded in a Circle AOE (50) centred on where that enemy fell." }
        ],
        upgrades: [
            { cost: 1100,  effects: { dmg: 1.5, spa: 0.92 }, desc: "+50% Dmg, -8% SPA" },
            { cost: 2200,  effects: { dmg: 1.8, rng: 1.15 }, desc: "+80% Dmg, +15% Rng" },
            { cost: 4400,  effects: { dmg: 2.2, spa: 0.85 }, desc: "+120% Dmg, -15% SPA" },
            { cost: 8800,  effects: { dmg: 3.0, aoeVal: 1.25 }, desc: "+200% Dmg, +25% AOE" },
            { cost: 17000, effects: { dmg: 2.8, rng: 1.25, spa: 0.8 }, desc: "+180% Dmg, +25% Rng, -20% SPA" }
        ],
        evolvesTo: "Kars (Perfect Lifeform)", evolutionCost: { Celestial: 5 }
    },
    { id: 188, name: "Kars (Perfect Lifeform)", rarity: "Celestial", icon: "🌈", image: "img/units/celestial/kars_perfect_lifeform.png",
        tags: ["JoJo", "Pillarmen", "Vampire", "Villain", "Perfect", "Male"],
        stats: { dmg: 310, rng: 200, spa: 0.9 },
        cost: 3000, aoe: "Cone", aoeVal: 95, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        passives: [
            { type: "Perfect Lifeform's Power", desc: "This unit cannot be stunned or debuffed." },
            { type: "Life over Living", desc: "Attacks inflict Bleed. Every 50 attacks landed on an enemy that already has Bleed triggers a [Transformation]. The counter is global, not per enemy: 25 hits on one target and 25 on the next still gets there." },
            { type: "[Transformation]", desc: "Take on one of the modes below. When a mode ends its passives stay with you. [Perfect] only unlocks once every other mode has been used, and once you enter [Perfect] you can never leave it. Mammalia (default): activates [Adaptable] and [Consciousness]. Aves: activates [Winged] and [Flight]. Reptilia: activates [Cold Blood] and [Tracking Tongue]. Amphibia: activates [Metamorphosis] and [Poison Dart Toxin]. Perfect: activates [Solar Hamon], [Perfection At It's Finest] and [Immediate Senses]." },
            { type: "[Adaptable]", desc: "Whenever something tries to Stun or debuff this unit, it instead gains -50% SPA and +20% Damage for 20s. Does not stack, but the timer refreshes.", requiresMode: "Mammalia" },
            { type: "[Consciousness]", desc: "This unit gains +5% Range per 10 Damage it has (capped at +200%), and shares that Range buff with every ally in range.", requiresMode: "Mammalia" },
            { type: "[Winged]", desc: "Attacks additionally inflict Confused (2s) and Vulnerable (20%, 2s).", requiresMode: "Aves" },
            { type: "[Flight]", desc: "This unit ignores Grabbed and Slow entirely, and its attacks reach 25% further.", requiresMode: "Aves" },
            { type: "[Cold Blood]", desc: "This unit takes 25% longer to reach full power after each attack, but every attack it lands deals +8% Damage for the rest of the match. Stacks up to 20 times (+160%).", requiresMode: "Reptilia" },
            { type: "[Tracking Tongue]", desc: "This unit can target Camouflaged enemies, and always attacks the enemy furthest along the path within its range.", requiresMode: "Reptilia" },
            { type: "[Metamorphosis]", desc: "MANUAL ABILITY (60s CD): This unit's size doubles and its Damage rises by +50% for 25s.", requiresMode: "Amphibia" },
            { type: "[Poison Dart Toxin]", desc: "Attacks additionally inflict Poison and Decay.", requiresMode: "Amphibia" },
            { type: "[Solar Hamon]", desc: "Hitting a Stunned enemy deals +20% Damage and applies Burn.", requiresMode: "Perfect" },
            { type: "[Perfection At It's Finest]", desc: "Every ally in range gains the 'Pillarmen's Power' passive if it does not already have it, making its stun durations 25% shorter.", requiresMode: "Perfect" },
            { type: "[Immediate Senses]", desc: "This unit can target Camouflaged enemies. Any enemy that spends more than 3s inside its range lowers this unit's SPA by 2% per second, until that enemy leaves or dies.", requiresMode: "Perfect" }
        ],
        upgrades: [
            { cost: 3000,  effects: { dmg: 1.5, rng: 1.1 }, desc: "+50% Dmg, +10% Rng" },
            { cost: 6000,  effects: { dmg: 1.8, spa: 0.9 }, desc: "+80% Dmg, -10% SPA" },
            { cost: 12000, effects: { dmg: 2.2, aoeVal: 1.2 }, desc: "+120% Dmg, +20% AOE" },
            { cost: 24000, effects: { dmg: 3.0, rng: 1.2, spa: 0.88 }, desc: "+200% Dmg, +20% Rng, -12% SPA" },
            { cost: 45000, effects: { dmg: 3.15, rng: 1.3, spa: 0.8, aoeVal: 1.3 }, desc: "+215% Dmg, +30% Rng, -20% SPA, +30% AOE" }
        ]
    },
];


const EQUIPMENT_DB = [
    { id: 101, name: "Senzu Bean", rarity: "Rare", icon: "🫘", image: "img/equips/rare/senzu_bean.png", desc: "Yummy." },
    { id: 102, name: "Unnamed Zanpakutō", rarity: "Epic", icon: "⚔️", image: "img/equips/epic/unnamed_zanpakuto.png", desc: "Status effects dealt by this unit are 1.5x as long.", isStageDrop: true },
    { id: 103, name: "Sharingan", rarity: "Legendary", icon: "🔴", image: "img/equips/legendary/sharingan.png", desc: "Inflicts Confused for 2.5s every other attack. Sees Camouflaged enemies within 50% of Range." },
    { id: 104, name: "Byakugan", rarity: "Legendary", icon: "⚪", image: "img/equips/legendary/byakugan.png", desc: "Enemies entering range instantly take 25% of current damage. The wearer can see Camouflaged enemies." },
    { id: 105, name: "Berserker Armor", rarity: "Mythic", icon: "🦾", image: "img/equips/mythic/berserker_armor.png", desc: "Max upgrade on place, 2x Dmg, 0.5x SPA. Sells after 3 attacks. Costs 3x to place." },
    { id: 106, name: "Sukuna Finger", rarity: "Mythic", icon: "☝️", image: "img/equips/mythic/sukuna_finger.png", desc: "Cycles every 30s: Vessel (-15% Dmg/Rng, +5% SPA) -> Fallen (+30% Dmg/Rng, -10% SPA, Bleed).", isStageDrop: true },
    { id: 107, name: "Nanami's Cleaver", rarity: "Mythic", icon: "🔪", image: "img/equips/mythic/nanamis_cleaver.png", desc: "Forced 70 AOE Line. 2x Damage if enemy is at 7:3 ratio of range." },
    { id: 108, name: "Hollow Mask", rarity: "Celestial", icon: "🎭", image: "img/equips/celestial/hollow_mask.png", desc: "Every 3rd hit: +50% Dmg. 25% chance to go Vastolorde (+75% Dmg, +25% Rng, 45° Cone) for 15s." },
    { id: 109, name: "Nyoibo", rarity: "Celestial", icon: "🥢", image: "img/equips/celestial/nyoibo.png", desc: "10th hit: 2x Range, 120 Line AOE. Every 5th activation: Full AOE, +75% Dmg." },
    { id: 110, name: "Six Eyes", rarity: "Celestial", icon: "♾️", image: "img/equips/celestial/six_eyes.png", desc: "15% kill chance: Red/Blue orbs (15% Dmg/s). Touching = Purple (45% Dmg/s). Immune to debuffs. The wearer can see Camouflaged enemies." },
    { id: 111, name: "Transfigured Soul", rarity: "Legendary", icon: "👻", image: "img/equips/legendary/transfigured_soul.png", desc: "Attacks inflict Transfiguration. Every 35s, summon a Transfigured Human (50% Dmg HP).", isStageDrop: true },
    { id: 112, name: "Spatula", rarity: "Mythic", icon: "🍳", image: "img/equips/mythic/spatula.png", desc: "Attacks apply Seared. If unit already applies Seared, +15% Dmg per Seared enemy.", isStageDrop: true },
    { id: 113, name: "Secret Formula", rarity: "Celestial", icon: "📜", image: "img/equips/celestial/secret_formula.png", desc: "Manual Ability: Buff unit +50% Dmg (10s). Mr. Krabs: 'True Krabby Patty' (Global +25% Dmg, +45% Farm Money)." },
    { id: 114, name: "Plankton's Control", rarity: "Mythic", icon: "🎮", image: "img/equips/mythic/planktons_control.png", desc: "Randomizes AOE/Rng every attack. +1% Dmg per randomization (Cap 50%)." },
    { id: 115, name: "62 Cents", rarity: "Mythic", icon: "🪙", image: "img/equips/mythic/62_cents.png", desc: "Manual Ability: Shatter target for $62 * Cost. Self: Shatter for $6.2k." },
    { id: 116, name: "Krusty Krab Hat", rarity: "Legendary", icon: "🧢", image: "img/equips/legendary/krusty_krab_hat.png", desc: "If SpongeBob is in range, transfer 25% of your Damage to him." },
    { id: 117, name: "Krabby Patty", rarity: "Legendary", icon: "🍔", image: "img/equips/legendary/krabby_patty.png", desc: "Hit Seared enemy: +1 Patty. Allies gain +5% Dmg/+2.5% Rng per Patty (Cap 10)." },
    { id: 118, name: "Kamutoke", rarity: "Celestial", icon: "⚡", image: "img/equips/celestial/kamutoke.png", desc: "Every 3rd attack is Full AOE, deals 2.5x damage, and applies a 5s Stun.", restrictedTo: "Sukuna (Heian)" },
    { id: 119, name: "Climbing Gear", rarity: "Mythic", icon: "🧗‍♂️", image: "img/equips/mythic/climbing_gear.png", desc: "Range is increased by 2.5x. Enemies that enter range are slowed by 25%. This slow persists for 5s after they leave range.", restrictedTo: "Mori Buntarou" },
    { id: 120, name: "Hand Blade", rarity: "Legendary", icon: "🔪", image: "img/equips/legendary/hand_blade.png", desc: "[Helping Hand] - This unit has a 15% chance to set SPA to 0.25 for one attack after each normal attack." },
    { id: 121, name: "Jet Black", rarity: "Legendary", icon: "⚫", image: "img/equips/legendary/jet_black.png", desc: "[Enhanced Blade] - This unit rotate between inflicting: bleed -> Hemorrhage -> Repeat." },
    { id: 122, name: "Cursed Womb Death Painting Capsule", rarity: "Legendary", icon: "💊", image: "img/equips/legendary/cursed_womb_death_painting_capsule.png", desc: "[Decay & Blood] - Attacks rotate between inflicting: Bleed -> Poison -> Repeat." },
    { id: 123, name: "Angel's Blessing", rarity: "Mythic", icon: "👼", image: "img/equips/mythic/angels_blessing.png", desc: "[Extinguishment] - MANUAL ABILITY - 200s Cooldown - On use, select a place on the map. Wherever you clicked, a 80 Circle AOE attack will appear there instantly. This attack deals 200% the unit it is from, shatters all shields, and executes enemies under 25% HP." },
    { id: 124, name: "Honoyagi", rarity: "Mythic", icon: "🔥", image: "img/equips/mythic/honoyagi.png", desc: "[Flaming Blade] - This unit's SPA is increased by 25% but they pierce +1 shield and inflict burn." },
    { id: 126, name: "Playful Cloud", rarity: "Celestial", icon: "☁️", image: "img/equips/celestial/playful_cloud.png", desc: "[Physical Multiplicity] - This unit's Damage is always multiplied by it's SPA. -15% SPA." },
    // SECRET rarity: rarer than a Celestial, and deliberately not advertised. `hiddenFromBanner`
    // keeps it out of the banner's featured art and its pool listing; it only shows up once the
    // player opens that banner's full odds breakdown.
    { id: 127, name: "Inverted Spear Of Heaven", rarity: "Secret", icon: "🗡️", image: "img/equips/celestial/inverted_spear_of_heaven.png", hiddenFromBanner: true, desc: "[Nullify] - This unit's attacks instantly break all shields. +25% Damage." },
    { id: 128, name: "Split Soul Katana", rarity: "Celestial", icon: "⚔️", image: "img/equips/celestial/split_soul_katana.png", desc: "[Direct Soul Attacks] - This unit's attacks IGNORE shield, and instead directly attack the enemy." },
    { id: 129, name: "Chain Of 1000 Miles", rarity: "Celestial", icon: "⛓️", image: "img/equips/celestial/chain_of_1000_miles.png", desc: "[Extension] - Every attack this unit does increases Range by +5%. When this unit reaches +250%, reset back to 0% boost and start again. +2.5% damage per 100 range." },

    /* ================= WILD WEST BANNER =================
       `requiresTag` gates a piece of gear behind a TAG rather than a specific unit, so anything
       wearing that tag (now or later) can equip it. */
    { id: 130, name: "Boot Spur", rarity: "Legendary", icon: "🥾", image: "img/equips/legendary/boot_spur.png", requiresTag: "Horse Rider",
      desc: "[\"Hiyah!\"] - Every 10s, increase this unit's Horse Speed by 50% for 5s." },
    { id: 131, name: "Lasso", rarity: "Legendary", icon: "🪢", image: "img/equips/legendary/lasso.png",
      desc: "[\"I'll Get You, You Scoundrel!\"] - This unit's attacks inflict Grabbed for 2s." },
    { id: 132, name: "Cowboy Hat", rarity: "Mythic", icon: "🤠", image: "img/equips/mythic/cowboy_hat.png",
      desc: "[\"I Tip My Hat To You\"] - TOGGLE ABILITY (0.5s CD): stop attacking, then gain +2.5% Range and +1.5% Damage every 0.5s spent in this mode. The stacks are spent on the next attack. [\"One Legend To Another\"] - If an enemy survives 3 or more hits from this unit, gain +50% Damage against that enemy. Stacks." },
    { id: 133, name: "Rango", rarity: "Mythic", icon: "🦎", image: "img/equips/mythic/rango.png",
      desc: "[\"It Only Ever Takes...\"] - This unit's SPA is tripled, and it gains +15% Damage per 0.5s of SPA. [\"One Shot.\"] - The first attack against any enemy deals 2x Damage; every attack after that on the same enemy is 3x weaker. If the enemy dies to that first shot, the leftover damage ricochets to the nearest enemy without counting as an attack." },
    { id: 134, name: "The Peacemaker", rarity: "Celestial", icon: "🔫", image: "img/equips/celestial/the_peacemaker.png", requiresTag: ["Hero", "Horse Rider"],
      desc: "[\"Let's settle this like men.\"] - Enemies entering this unit's range gain Deadeye. [Quickdraw] - Every consecutive kill on a Deadeye enemy shortens the Deadeye timer by 0.01s; going 3s without one refreshes it back to 5s. [\"Honor System\"] - This unit carries an HONOR bar from -100 to 100, starting at 0. Killing a Deadeye enemy moves it by a random 1-50 in either direction. Every 5 Honor below 0 grants 1.01x Damage; every 5 Honor above 0 grants 0.99x SPA." },

    /* ================= CHRISTMAS EVENT GEAR (Dec 13) =================
       Bought from the Christmas Shop with Candy Canes, never rolled from a banner or a capsule
       (`isEventGear`). `grantsTags` adds tags to whoever wears it, read through getUnitTags(). */
    { id: 135, name: "Jack O' Lantern", rarity: "Celestial", icon: "🎃", image: "img/equips/celestial/jack_o_lantern.png", isEventGear: true, grantsTags: ["Horse Rider"],
      desc: "[Headless?] - This unit's attacks inflict Burn, and Burn from this unit lasts 2x as long. [Horseman!] - This unit gains the 'Horse Rider' tag. If it was already a Horse Rider, it gains 1.25x Horse Speed at all times. [The Steed Of The Dead] - Whenever this unit hits a Burning enemy, the Burn is Detonated for 2x its damage." },
    { id: 136, name: "Trick or Treat Bag", rarity: "Mythic", icon: "🛍️", image: "img/equips/mythic/trick_or_treat_bag.png", isEventGear: true, grantsTags: ["Christmas Event"],
      desc: "[\"Anything good?\"] - This unit gains the 'Christmas Event' tag. [TRICK!] - If this unit would be Stunned, the Stun goes to another ally in Range instead (2 minute cooldown). With no ally in Range, this unit takes it." },
    { id: 137, name: "Costume", rarity: "Legendary", icon: "🎭", image: "img/equips/legendary/costume.png", isEventGear: true, grantsTags: ["Christmas Event"],
      desc: "[Masked] - This unit gains the 'Christmas Event' tag." }
];

const STATUS_EFFECTS_DB = {
    'burn': {
        name: "Burn",
        icon: "🔥",
        color: "#e67e22",
        desc: "Deals a percentage of the attacker's damage over time for 3 seconds.",
        notes: "Can be reapplied to refresh duration. Does not stack in damage from multiple sources.",
        matches: ["Burn", "Burning", "Burned"]
    },
    'black_flames': {
        name: "Black Flames",
        icon: "🖤",
        color: "#9b59b6",
        desc: "Cursed black flames dealing heavy damage over time for 4 seconds. Stronger than Burn.",
        notes: "Inflicted by Goku (Black). Refreshes duration; does not stack."
    },
    'bleed': {
        name: "Bleed",
        icon: "🩸",
        color: "#c0392b",
        desc: "Deals a higher percentage of the attacker's damage over time for 3 seconds. Stronger than Burn.",
        notes: "Cannot be reapplied until the previous effect expires.",
        matches: ["Bleed", "Bleeding", "Bled"]
    },
    'hemorrhage': {
        name: "Hemorrhage",
        icon: "💉",
        color: "#960018",
        desc: "Deals damage over time indefinitely. Every second, the damage it deals increases by 1%.",
        notes: "Does not stack."
    },
    'divine_bleed': {
        name: "Divine Bleed",
        icon: "🩸",
        color: "#e84393",
        desc: "A sacred bleed that deals damage over time and can stack. Enemies afflicted take 20% more damage from Bleed and Hemorrhage.",
        notes: "Each application adds a new stack."
    },
    'poison': {
        name: "Poison",
        icon: "☠️",
        color: "#8e44ad",
        desc: "Deals 5% of the enemy's MAX HP per second, per stack. Half as much against Bosses.",
        notes: "Stacks in intensity if applied multiple times, up to 4 stacks (20% of MAX HP per second)."
    },
    'stun': {
        name: "Stun",
        icon: "💫",
        color: "#f1c40f",
        desc: "Completely stops an enemy from moving or acting for the duration.",
        notes: "After being stunned, enemies gain temporary immunity for 50% of the stun's duration.",
        matches: ["Stun", "Stunned", "Stuns"]
    },
    'freeze': {
        name: "Freeze",
        icon: "❄️",
        color: "#3498db",
        desc: "Completely stops an enemy from moving or acting. Can last indefinitely from certain units.",
        notes: "After being frozen, enemies gain temporary immunity for 50% of the freeze's duration.",
        matches: ["Freeze", "Frozen", "Freezing"]
    },
    'slow': {
        name: "Slow",
        icon: "💧",
        color: "#2980b9",
        desc: "Reduces an enemy's movement speed by a percentage.",
        notes: "Does not stack; the strongest slow effect takes priority.",
        matches: ["Slow", "Slowed", "Slows"]
    },
    'confused': {
        name: "Confused",
        icon: "❓",
        color: "#ecf0f1",
        desc: "Causes an enemy to walk backwards along the path at a reduced speed.",
        notes: "After being confused, enemies gain temporary immunity for 65% of the effect's duration.",
        matches: ["Confused", "Confuse"]
    },
    'transfiguration': {
        name: "Transfiguration",
        icon: "👻",
        color: "#a29bfe",
        desc: "Infinitely stacks. Converts other status effects into more stacks.",
        notes: "Lasts forever. Increases damage taken from Mahito."
    },
    'vulnerable': {
        name: "Vulnerable",
        icon: "🎯",
        color: "#ff6b6b",
        desc: "The afflicted enemy takes increased damage from ALL sources by the status's percentage.",
        notes: "Does not stack, the largest percentage in effect always wins. Both the percentage and duration vary by the unit inflicting it (default +20% for 3s).",
        matches: ["Vulnerable", "Vulnerability"]
    },
    'deadeye': {
        name: "Deadeye",
        icon: "🎯",
        color: "#c0392b",
        desc: "A duel the enemy has already lost. For the first 5 seconds it cannot be hurt AT ALL by the unit that marked it, and after that window it takes 3x damage from every source originating from that same unit.",
        notes: "Infinite duration and does not stack. Only the marking unit is affected either way, every other unit damages it normally the whole time. The 5s timer can be shortened by passives such as The Peacemaker's Quickdraw.",
        matches: ["Deadeye"]
    },
    'blinded': {
        name: "Blinded",
        icon: "🕶️",
        color: "#7f8c8d",
        desc: "The enemy cannot see where it is going for 1.5 seconds: it is slowed by 40% and takes 25% more damage from all sources.",
        notes: "Does not stack, reapplying only refreshes the 1.5s timer.",
        matches: ["Blinded", "Blind"]
    },
    'sun': {
        name: "Sun-Touched",
        icon: "☀️",
        color: "#f1c40f",
        desc: "Enemies take 30% more damage from the next hit they receive.",
        notes: "Consumed upon being hit."
    },
    'moon': { 
        name: "Moon-Touched",
        icon: "🌙",
        color: "#ecf0f1",
        desc: "Enemies take 15% more damage from all sources for 5 seconds.",
        notes: "Duration refreshes on reapplication."
    },
    'seared': {
        name: "Seared",
        icon: "🥩",
        color: "#d35400",
        desc: "Deals 50% damage over 8 seconds. Does not stack.",
        notes: "Detonates for full remaining damage if hit by Employee of the Month."
    },
    'bubbled': {
        name: "Bubbled",
        icon: "🫧",
        color: "#48dbfb",
        desc: "While active (2s), the enemy takes 35% more damage from ALL sources.",
        notes: "Does not stack; 1s cooldown before it can be reapplied. If detonated (popped), it inflicts Vulnerable (30%, 2s), which stacks with the bubble's own bonus."
    },
    'framed': {
        name: "Framed",
        icon: "🎞️",
        color: "#ff9ff3",
        desc: "The enemy is held still for 1s, and the next source of damage is 3x stronger.",
        notes: "Consuming the 3x removes the frame. Does not stack; 5s cooldown before it can be reapplied."
    },
    'spin': {
        name: "Spin",
        icon: "🌀",
        color: "#5dade2",
        desc: "Rotational energy tears through the target, draining 1% of its MAX health every second for 3 seconds.",
        notes: "Does not stack. Because it drains a percentage of max health, it hits bosses just as hard as fodder."
    },
    'infinite_spin': {
        name: "Infinite Spin",
        icon: "♾️",
        color: "#48c9b0",
        desc: "Endless rotation. Drains 1% of the target's MAX health every second, forever, and the drain cuts straight through shields.",
        notes: "Never expires and does not stack. Unlike normal Spin, shields cannot absorb it."
    },
    'scanned': {
        name: "Scanned",
        icon: "👁️",
        color: "#f5b041",
        desc: "The target's weak points are laid bare. It takes 20% more damage from ATTACKS (status effect damage is unaffected).",
        notes: "Lasts forever once applied. Does not stack with itself, but does stack with other damage-amplifying effects like Vulnerable."
    },
    'decay': {
        name: "Decay",
        icon: "☣️",
        color: "#7d3c98",
        desc: "The target rots from within. Every status effect on it deals 20% more damage for 5 seconds (attacks are unaffected).",
        notes: "Does not stack. Pairs with Bleed, Burn, Poison and Hemorrhage rather than with raw damage."
    },
    'grabbed': {
        name: "Grabbed",
        icon: "✋",
        color: "#feca57",
        desc: "The enemy is held completely still for 3s. Other statuses can still be applied on top.",
        notes: "Cannot be removed early. Does not stack; 3s cooldown before it can be reapplied."
    },
    'antiheal': {
        name: "Anti-Healing",
        icon: "🚫",
        color: "#9b59b6",
        desc: "The enemy cannot regenerate health while this lasts (3s by default).",
        notes: "Does not stack. When it wears off, the enemy is immune to Anti-Healing for twice as long as it was inflicted for. It doesn't stop a Wandering Boss moving on to its next phase: that's a new health bar, not healing.",
        matches: ["Anti-Healing", "Anti-Heal", "Anti-Healed"]
    },
    'revealed': {
        name: "Revealed",
        icon: "👁️",
        color: "#f1c40f",
        desc: "A camouflaged enemy is dragged into the open: EVERY unit can target it for 5s, even ones that can't normally see camo.",
        notes: "Only does anything to camouflaged enemies (Hidden, Stalker and their Super / Ultra tiers). Doesn't stack. When it wears off the enemy is immune to Revealed for as long as it was just exposed for, so it cannot simply be held open forever.",
        matches: ["Revealed", "Reveal"]
    },
    'atomized': {
        name: "Atomized",
        icon: "☢️",
        color: "#7bed9f",
        desc: "Does nothing while the enemy lives. If it dies while Atomized, it breaks down into a DMG/Tick Trap on the spot that deals 10% of that enemy's MAX health to everything inside it, every second, for 3s.",
        notes: "Lasts forever and does not stack. Only the enemy's real death counts: a Wandering Boss moving to its next phase doesn't set it off. The trap's damage is credited to whoever inflicted Atomized.",
        matches: ["Atomized", "Atomize", "Atomizes"]
    },
    'sleeping': {
        name: "Sleeping",
        icon: "💤",
        color: "#74b9ff",
        desc: "The enemy nods off and stands completely still for 3s. Every application rolls its own length, anywhere from half to one and a half times that.",
        notes: "It does not stack. This is not a Stun, so Stun immunity never blocks it and passives that look for Stunned enemies will not see it. Other statuses can be applied on top and keep ticking while the enemy sleeps.",
        matches: ["Sleeping", "Sleep", "Asleep", "Sleeps"]
    },
    'chaos': {
        name: "Chaos",
        icon: "🎲",
        color: "#e056fd",
        desc: "Rolls one random NON-DAMAGING status and applies that instead. Stun, Freeze, Slow, Confused, Blinded, Grabbed, Sleeping, Revealed, Scanned, Vulnerable, Anti-Healing or Betrayal.",
        notes: "Chaos is never left on an enemy, because it resolves the moment it lands. The roll does not check immunities, so it can come up with something the enemy cannot be given, and then nothing happens.",
        matches: ["Chaos", "Chaotic"]
    },
    'betrayal': {
        name: "Betrayal",
        icon: "🔪",
        color: "#b33771",
        desc: "Does nothing while the enemy lives. If it dies within 20s of being marked it turns on its own side: an identical Track Summon appears where it fell and walks back up the track, damaging everything it touches.",
        notes: "It does not stack, and applying it again refreshes the 20s. The summon inherits that enemy's MAX health, so marking a large enemy leaves a strong ally behind. A Wandering Boss changing phase does not count as a death.",
        matches: ["Betrayal", "Betray", "Betrayed", "Betraying"]
    },
    'infestation': {
        name: "Infestation",
        icon: "🐛",
        color: "#badc58",
        desc: "A weaker Poison that stacks. Every stack drains 1% of the target's MAX health per second. At 5 stacks it HATCHES: the enemy instantly takes 20% of the caster's CURRENT Damage and every stack is cleared.",
        notes: "The whole thing runs on one 5 second timer, which every new stack refreshes. If it runs out, the stacks are lost. An [Infestation Hatching] counts as its own event, and some units react to one going off nearby.",
        matches: ["Infestation", "Infest", "Infested", "Infestation Hatching"]
    }
};

/* Tuning for the two v1.4 statuses. Anti-Healing's immunity afterwards is ANTIHEAL_IMMUNITY_MULT ×
   however long it was inflicted for. An Atomized death leaves a tick trap built from ATOMIZED_TRAP. */
const REVEALED_DEFAULT_DURATION = 5;
const ANTIHEAL_DEFAULT_DURATION = 3;
const ANTIHEAL_IMMUNITY_MULT = 2;
const ATOMIZED_TRAP = { pctMaxHp: 0.10, radius: 45, tickInterval: 1, lifetime: 3 };

/* Sleeping rolls its length per application: 3s becomes anywhere from 1.5s to 4.5s, which is what
   "can end early or last longer by up to 50%" means. Rolled once, on application, never re-rolled. */
const SLEEPING_DEFAULT_DURATION = 3;
const SLEEPING_VARIANCE = 0.50;

/* Betrayal's window, and Infestation's numbers. Infestation deliberately mirrors Poison's shape
   (one status object carrying a stack count, its timer refreshed by every new stack) because it is
   described as a weaker Poison: 1% of max health per stack per second against Poison's 5%. */
const BETRAYAL_DEFAULT_DURATION = 20;
const INFESTATION = { pctMaxHpPerStack: 0.01, duration: 5, hatchAt: 5, hatchPctCasterDmg: 0.20 };

/* What Chaos can roll. Every one of these is a control or utility effect, nothing here deals damage
   directly or over time, so a Chaos hit can never be a damage roll wearing a disguise. Chaos itself
   is not in the pool, so it cannot chain into itself. */
/* TENSION POINTS, the resource the Deltarune cast fights on. A unit opts in with a 'tpBar' on
   its DB entry (any of these can be overridden per unit) and a 'spells' list. The three gains are
   exactly the three the design calls for: a kill is worth the most, a hit that FAILS to kill is
   worth something for the effort, and a one-shot pays its kill plus a smaller bonus on top.
   TP is only ever gained while a spell that allows it is selected. */
const TP_BAR_DEFAULT = { max: 100, onKill: 5, onHitNoKill: 3, onOneShotKill: 2.5 };

/* TURN ORDER. Every member of the order hands the whole party a damage bonus, which is what makes
   fielding an awkward mechanic worth it. The commander's [ACT] numbers live here too: the solo acts
   are flat, the GIGA acts scale with how many allies joined in. */
/* [DARK FOUNTAIN]. Kris tears one open where he stands, and it is what switches the rest of the
   party ON: a Lightner or Darkner standing inside it has its later passives (the ones marked
   requiresFountain) available, and loses them the moment it steps out or the fountain closes.
   Only one can exist at a time, so where Kris is placed decides where the party has to fight. */
const DARK_FOUNTAIN = { radius: 75, color: '#6c3483' };

/* A unit EXP bar, for the units that level DURING a match (Kris, and anything he hands [PROCEED]
   to). Each level is worth perLevel on Damage and Range and the same again off SPA, and the next
   level costs growth more than the last. Frisk's levelling is its own table and does not use this. */
const UNIT_EXP_DEFAULT = { start: 100, growth: 0.15, perLevel: 0.025 };

/* Sans' [STAMINA]. He pays for every swing out of this bar and, at zero, has to sleep it off.
   There is no passive regeneration: resting IS the regeneration, which is what makes a bad cycle
   of expensive attacks actually cost him something. */
const STAMINA_DEFAULT = { max: 100, restRegen: 5 };

/* HOLLOW REIATSU. Ulquiorra stands still and gathers, and how long he is left charging decides
   what comes out. The doc gives the shapes and the statuses but calls the damage only "powerful",
   "very powerful" and "extremely strong", so the multipliers below are mine and are the first
   thing to tune. The +5% per second he gains while charging is on top of all of it. */
/* DESGARRON. One minute of Grimmjow being completely unreasonable, every three. */
const DESGARRON = { duration: 60, cooldown: 180, dmgMult: 1.5, spaMult: 0.8, rngMult: 1.3, multiHit: 2, shieldPierce: 1 };

const HOLLOW_REIATSU = {
    dmgPerSecond: 0.05,
    tiers: [
        { upTo: 5,        name: "Bala",         aoe: 'Circle', aoeVal: 55, dmgMult: 2,
          statuses: [{ type: 'stun', duration: 2 }], color: '#e74c3c' },
        { upTo: 10,       name: "Cero",         aoe: 'Line',   aoeVal: 80, dmgMult: 4,
          statuses: [{ type: 'stun', duration: 2 }, { type: 'vulnerable', value: 0.30, duration: 6 }], color: '#2ecc71' },
        { upTo: Infinity, name: "Cero Oscuras", aoe: 'Cone',   aoeVal: 95, dmgMult: 7,
          statuses: [{ type: 'black_flames' }, { type: 'stun', duration: 3 }, { type: 'vulnerable', value: 0.40, duration: 8 }], color: '#8e44ad' }
    ]
};

const TURN_ORDER_DMG_PER_MEMBER = 0.15;
const PARTY_COMMANDER_ACT_CHANCE = 0.50;
const PARTY_ACT = { duration: 15, solo: 0.20, giga: 0.075, gigaConfuse: 2 };

/* The Party Commander passive, granted to whichever Lightner or Darkner holds the role. It is
   granted rather than printed on a unit, because which unit holds it is decided during the match. */
const PARTY_COMMANDER_PASSIVE = {
    type: "Party Commander",
    desc: "This unit leads the party. Every time it would attack it has a 50% chance to [ACT] instead: Flex (+20% Damage), Hold Breath (-20% SPA), Squint (+20% Range), all for 15s, or [GIGA-ACT], which pulls every Lightner and Darkner ally into acting with it. Giga-Flex, XDance and BreathAll each give every participant 7.5% per ally taking part; Giga-Flirt?! confuses every enemy on the map for 2s per ally taking part."
};

/* A spell is a MODE, not a one-off cast: selecting it changes how the unit attacks until it is
   swapped away or can no longer be paid for. Fields, all optional:
     cost            TP spent per attack made with it
     costPerSecond   TP drained per second instead, for spells that are a held state
     gain            whether TP can still be gained while it is selected (default false)
     dmgMult/rngMult/spaMult   stat multipliers while selected
     aoe/aoeVal      overrides the unit's attack shape
     statuses        REPLACES what the unit inflicts; addStatuses adds on top instead
     nonFatal        attacks made with it cannot take an enemy's last point of health
     oneUse          spendable once per match
     stopsAttacking  the unit holds fire; whatever the spell actually does is its own passive
   Every unit's first spell is its plain [ATTACK], which is what it falls back to. */
const SPELL_ATTACK = { id: 'ATTACK', name: '[ATTACK]', cost: 0, gain: true, desc: "Normal attacks. Costs no TP, and is the only way to build it back up." };

const CHAOS_STATUS_POOL = [
    { type: 'stun', duration: 2 },
    { type: 'freeze', duration: 2 },
    { type: 'slow', value: 0.35, duration: 4 },
    { type: 'confused', duration: 3 },
    { type: 'blinded', duration: 1.5 },
    { type: 'grabbed', duration: 3 },
    { type: 'sleeping', duration: SLEEPING_DEFAULT_DURATION },
    { type: 'revealed', duration: REVEALED_DEFAULT_DURATION },
    { type: 'scanned' },
    { type: 'vulnerable', value: 0.20, duration: 5 },
    { type: 'antiheal', duration: ANTIHEAL_DEFAULT_DURATION },
    { type: 'betrayal', duration: BETRAYAL_DEFAULT_DURATION }
];

const MECHANICS_DB = {
    'camouflage': {
        name: "Camouflage",
        icon: "🫥",
        color: "#5d6d7e",
        desc: "Hidden and Stalker enemies are camouflaged: a unit cannot pick one as its TARGET unless a passive says it can see camouflage. Stalkers are the same thing, only faster.",
        notes: "Camouflage only hides them from targeting. They are still hit by anything that doesn't need to choose a target: AOE splash from an attack aimed at somebody else, aura and tick damage (Ichigo/Aizen's spiritual pressure, Gojo (Sealed)'s damage tick), Byakugan's entrance damage, Traps, and Domain effects.",
        matches: ["Camouflage", "Camouflaged", "Camo", "Hidden enemies", "Stalker"]
    },
    'trap': {
        name: "Trap",
        icon: "🕳️",
        color: "#2c3e50",
        desc: "A stationary summon. It is dropped at a spot and never moves, never follows, and never picks a target, it simply waits for something to walk into it. Traps hit camouflaged enemies just fine.",
        notes: "Two kinds exist. A DMG TRAP fires once per enemy it catches and is used up after a set number of catches. A DMG/TICK TRAP instead covers an AOE Value and deals its damage every tick to everything standing inside it, for as long as it lasts.",
        matches: ["Trap", "Traps", "DMG Trap", "DMG/Tick Trap", "DMG Tick Trap"]
    },
    'hyper_trait': {
        name: "Hyper Trait",
        icon: "🔶",
        color: "#f39c12",
        desc: "A second, stronger tier of Traits that only a FULLY ascended unit (5 gold stars and all 10 Ascension+ red stars) can roll. From that point on its rerolls draw from the Hyper pool instead of the normal one, and a Hyper Trait replaces whatever normal trait the unit had.",
        notes: "Hyper Traits behave like normal traits everywhere, they just carry one extra passive on top of their stats, shown right beside the trait in the passive menu.",
        matches: ["Hyper Trait", "Hyper Traits"]
    },
    'unit_size': {
        name: "Unit Size",
        icon: "🔍",
        color: "#95a5a6",
        desc: "A purely visual stat: how large a unit is drawn once placed. It changes nothing about damage, range, AOE or placement, and it can be changed mid-match by a passive.",
        notes: "Default size is 1x. Its only gameplay side effect is that a bigger unit is easier to click on the battlefield.",
        matches: ["Unit Size", "size increases", "this unit's size"]
    },
    'manual_ability': {
        name: "Manual Ability",
        icon: "🖱️",
        color: "#3b9bff",
        desc: "A player-triggered effect, usually with a cooldown.",
        notes: "Activated via the ability button on the unit's control panel."
    },
    'toggle_ability': {
        name: "Toggle Ability",
        icon: "🔁",
        color: "#3b9bff",
        desc: "A player-triggered effect that stays active until toggled off again.",
        notes: "Activated via the same ability button; click again to turn it off.",
    },
    'basic_attack': {
        name: "Basic Attack",
        icon: "⚔️",
        color: "#95a5a6",
        desc: "A unit's standard attack, not triggered by an ability.",
        notes: "",
        matches: ["Basic Attack", "Basic Attacks", "Normal Attack", "Normal Attacks"]
    },
    'follow_up_attack': {
        name: "Follow-Up Attack",
        icon: "🗡️",
        color: "#3b9bff",
        desc: "An extra attack triggered by an ability or passive, separate from a unit's normal attacks.",
        notes: "",
        matches: ["Follow-Up Attack", "Follow-Up Attacks", "Follow-Up Damage"]
    },
    'shatter': {
        name: "Shatter",
        icon: "💥",
        color: "#e74c3c",
        desc: "Permanently destroys a unit, stronger than selling, and often triggers on-shatter effects.",
        notes: "A shattered unit cannot be revived by normal means.",
        matches: ["Shatter", "Shatters", "Shattered", "Shattering"]
    },
    'one_use': {
        name: "One Use",
        icon: "1️⃣",
        color: "#e67e22",
        desc: "This ability can only be triggered once for as long as this unit stays placed.",
        notes: "",
        matches: ["One Use"]
    },
    'execute': {
        name: "Execute",
        icon: "☠️",
        color: "#c0392b",
        desc: "Instantly defeats an enemy at or below a health threshold, bypassing normal damage.",
        notes: "",
        matches: ["Execute", "Executes", "Executed"]
    },
    'shield': {
        name: "Shield",
        icon: "🛡️",
        color: "#f1c40f",
        desc: "Absorbs damage or blocks certain effects until broken. 'Shield Break' effects remove it outright.",
        notes: "",
        matches: ["Shield Break", "Shields", "Shield"]
    },
    'black_flash': {
        name: "Black Flash",
        icon: "⚡",
        color: "#2c3e50",
        desc: "A percent-chance critical hit dealing 2.5x damage, unique to select Jujutsu Kaisen units.",
        notes: "Landing one often triggers bonus effects, either on the unit itself or on other units in range.",
        matches: ["Black Flash"]
    },
    'detonate': {
        name: "Detonate",
        icon: "💣",
        color: "#d35400",
        desc: "Instantly deals a status effect's remaining damage over time all at once, then removes it.",
        notes: "",
        matches: ["Detonate", "Detonates", "Detonated"]
    },
    'resurrection': {
        name: "Resurrection",
        icon: "♻️",
        color: "#f1c40f",
        desc: "A unit that is shattered, or would have been, comes straight back instead, with every bar, stack, boost and summon it had, as if it never left.",
        notes: "Only a shatter triggers it; selling a unit for money never does. Anything that reacts to a unit being shattered still fires, because it technically was. Some sources resurrect a unit any number of times, others only once or twice.",
        matches: ["Resurrection", "Resurrected", "Resurrect", "Resurrects", "Resurrecting"]
    }
};

const AOE_TYPES_DB = {
    'circle': {
        name: "Circle",
        icon: "⭕",
        color: "#3b9bff",
        desc: "Hits all enemies within a circular blast placed somewhere inside the unit's range.",
        notes: "The blast radius is its own value, separate from the unit's range, it's the size of the impact zone, not how far it can be placed.",
        matches: ["Circle AOE", "Circle"]
    },
    'cone': {
        name: "Cone",
        icon: "🔻",
        color: "#e67e22",
        desc: "Hits all enemies within a wedge-shaped area extending out from the unit.",
        notes: "",
        matches: ["Cone AOE", "Cone"]
    },
    'line': {
        name: "Line",
        icon: "📏",
        color: "#2ecc71",
        desc: "Hits all enemies within a straight beam extending out from the unit.",
        notes: "",
        matches: ["Line AOE", "Line"]
    },
    'full': {
        name: "Full",
        icon: "🌐",
        color: "#9b59b6",
        desc: "Hits all enemies within the unit's range.",
        notes: "",
        matches: ["Full AOE"]
    },
    'none': {
        name: "None",
        icon: "🎯",
        color: "#95a5a6",
        desc: "No area of effect, this unit can only hit a single enemy per attack.",
        notes: "",
        matches: []
    }
};

// Yuta (True Love)'s [COPY] modes, descriptions sourced from the actual per-mode
// effects in classes.js (openAbilityChoiceModal callbacks), so they stay accurate
// wherever a unit references copying one of Yuta's techniques (e.g. a Clash fusion).
const COPY_TECHNIQUES_DB = {
    'cursed_speech': {
        name: "Cursed Speech",
        icon: "🗣️",
        color: "#9b59b6",
        desc: "+30% Dmg, -25% Rng, +25% SPA. Inflicts Stun & Slow.",
        notes: "One of Yuta (True Love)'s [COPY] modes.",
        matches: ["Cursed Speech"]
    },
    'sky_manipulation': {
        name: "Sky Manipulation",
        icon: "🌌",
        color: "#3498db",
        desc: "+20% Dmg, -30% SPA. Inflicts Bleed & Confuse. 10% chance for 2x Dmg.",
        notes: "One of Yuta (True Love)'s [COPY] modes.",
        matches: ["Sky Manipulation"]
    },
    'shrine': {
        name: "Shrine",
        icon: "⛩️",
        color: "#c0392b",
        desc: "+25% Dmg, -30% Rng, -25% SPA. Inflicts Bleed & Hemorrhage. Deals 10% current HP.",
        notes: "One of Yuta (True Love)'s [COPY] modes. Not auto-linked in text, 'Shrine' collides with Sukuna's unrelated 'Incomplete Shrine' / 'Malevolent Shrine'.",
        matches: [] // bare "Shrine" would false-positive-match inside Sukuna's Shrine-named abilities
    },
    'jacobs_ladder': {
        name: "Jacob's Ladder",
        icon: "🪜",
        color: "#e67e22",
        desc: "+150% Dmg, -50% Rng, +100% SPA. Executes <25% HP, removes shields.",
        notes: "One of Yuta (True Love)'s [COPY] modes.",
        matches: ["Jacob's Ladder"]
    }
};

// ================= PORTAL SYSTEM =================

const PORTAL_MODIFIERS = {
    easy: [
        { id: 'defensive',  name: "Defensive",  desc: "+1 Shield to all enemies.",                       icon: "🛡️" },
        { id: 'aggressive', name: "Aggressive", desc: "+10% Speed to all enemies.",                      icon: "💨" },
        { id: 'powerful',   name: "Powerful",   desc: "+15% Max Health to all enemies.",                 icon: "💪" },
    ],
    medium: [
        { id: 'regenerating', name: "Regenerating", desc: "Enemies recover 2% HP per second.",           icon: "💚" },
        { id: 'bankrupt',     name: "Bankrupt",     desc: "50% less money generation.",                  icon: "💸" },
        { id: 'rushing',      name: "Rushing",      desc: "Enemies spawn 20% faster.",                   icon: "⚡" },
        { id: 'fortified',    name: "Fortified",    desc: "Bosses have 30% more HP.",                    icon: "🏰" },
    ],
    hard: [
        { id: 'splitting',  name: "Splitting",  desc: "Enemies split into 2 smaller versions on death.", icon: "✂️" },
        { id: 'empowered',  name: "Empowered",  desc: "Each wave enemies gain +5% damage resistance (stacks).", icon: "📈" },
        { id: 'relentless', name: "Relentless", desc: "Defeated enemies respawn once at the end of the wave.", icon: "🔄" },
        { id: 'warlord',    name: "Warlord",    desc: "A mini-boss appears every 3 waves.",              icon: "👑" },
    ],
    nightmare: [
        { id: 'cursed',       name: "Cursed",       desc: "Your units lose 10% attack speed per minute (max -40%).", icon: "💀" },
        { id: 'overwhelming', name: "Overwhelming", desc: "Double enemy count per wave.",                icon: "🌊" },
        { id: 'unkillable',   name: "Unkillable",   desc: "Enemies have a 5% chance to ignore lethal damage.", icon: "👻" },
        { id: 'triplets',     name: "Triplets",     desc: "Enemies split into 3 smaller versions on death. Stacks with Splitting.", icon: "🔱" },
    ]
};

// Tier -> which difficulty pools to draw from, and how many modifiers total
const PORTAL_TIERS = {
    1: { name: "Tier I",      color: "#27ae60", icon: "🌀", pools: ['easy'],                          modCount: 1, healthScaling: 0.8 },
    2: { name: "Tier II",     color: "#2980b9", icon: "🌀", pools: ['easy'],                          modCount: 2, healthScaling: 1.0 },
    3: { name: "Tier III",    color: "#8e44ad", icon: "🌀", pools: ['easy', 'medium'],                modCount: 3, healthScaling: 1.25 },
    4: { name: "Tier IV",     color: "#e67e22", icon: "🌀", pools: ['medium', 'hard'],                modCount: 4, healthScaling: 1.6 },
    5: { name: "Tier V",      color: "#c0392b", icon: "🌀", pools: ['hard'],                          modCount: 5, healthScaling: 2.0 },
    6: { name: "Secret",      color: "#f1c40f", icon: "⭐", pools: ['hard', 'nightmare'],             modCount: 6, healthScaling: 2.8 },
};

/* v1.4: with Summer Sun over, clearing a Portal pays Candy Canes instead of a Capsule and a new Portal.
   Portals you still own work as before. (Tier 6 is the Secret Portal, which keeps its pet roll.) */
const PORTAL_CANDY_REWARD = { 1: 500, 2: 750, 3: 1000, 4: 1500, 5: 2000, 6: 3000 };

// Probability of tier upgrade on portal completion: [same, +1, secret]. Unused since v1.4 (see above).
const PORTAL_UPGRADE_CHANCES = {
    1: { same: 0.70, up: 0.30, secret: 0 },
    2: { same: 0.65, up: 0.35, secret: 0 },
    3: { same: 0.60, up: 0.40, secret: 0 },
    4: { same: 0.55, up: 0.45, secret: 0 },
    5: { same: 0.94, up: 0,    secret: 0.06 },
    6: { same: 0,    up: 0,    secret: 0, fallback: 5 }, // secret always gives T5 back
};

/* ================= EVENTS =================
   Events are LIMITED TIME. Two independent switches control whether one is running:
     • `active` , the master on/off switch. Set false to retire an event instantly.
     • `startsAt` / `endsAt`, optional ISO date strings for an automatic window. Leave them out
       and the event simply runs for as long as `active` is true.
   To swap events: set the old one's `active: false` (or let its endsAt lapse) and add the new
   entry below. Nothing else needs touching; the Lobby card, Events screen and stage launcher all
   read from isEventActive(). Retired events stay in this list as a record. */
const EVENTS_DB = [
    {
        id: 'summer_sun',
        name: "Summer Sun",
        icon: "☀️",
        desc: "The beach beckons! Play the Summer Sun event stage for a chance at exclusive rewards and Tier I Portals.",
        color: "#f39c12",
        mapKey: 'Summer_Beach',
        active: false,           // retired in v1.4 for the Christmas Event. Portals & Capsules already owned still work.
        // startsAt: '2026-06-01T00:00:00Z',   // optional, omit for "runs until switched off"
        // endsAt:   '2026-09-01T00:00:00Z',
        portalChance: 0.40,      // 40% chance to drop a T1 portal on win
        extraRewards: [
            { name: "Gems",        rarity: "Rare",  min: 150, max: 250, chance: 1.00 },
            { name: "Rare Shard",  rarity: "Rare",  min: 3,   max: 8,   chance: 0.80 },
            { name: "Epic Shard",  rarity: "Epic",  min: 1,   max: 3,   chance: 0.40 },
        ]
    },
    {
        id: 'halloween',
        name: "The Christmas Event",
        icon: "🎄",
        unitTag: 'christmas',    // units for the lobby art carry the "Christmas Event" tag
        desc: "Something has moved into the Christmas Mansion. Hold out as long as you can: every wave you survive pays out Candy Canes, and every 10th might drop a Christmas Capsule.",
        color: "#c0392b",
        mapKey: 'Haunted_Manor',
        active: true,
        /* ENDLESS: the Christmas Mansion never ends in a win. Rewards are paid wave by wave as you
           go, so a run always ends in defeat (or a surrender) and you keep everything earned. */
        endless: true,
        currency: 'candy',
        // Candy Canes for clearing wave W = base × (1 + growth)^W, so wave 1 pays 101 and every wave 1% more.
        candy: { base: 100, growth: 0.01 },
        // Every `every` waves cleared, a `chance` roll for one of these.
        capsule: { id: 'halloween_capsule', every: 10, chance: 0.25 },
        /* CARD DRAFT (see MANOR_CARDS): every `every` waves cleared, `choices` cards fold out. Waves
           can't start for `freeze` real seconds (game speed doesn't shorten it). */
        cards: { every: 10, choices: 3, freeze: 15 },
        /* EVENT BOSS: joins every `every`th wave on top of the normal enemies, with the Wandering
           Boss's pinned health bar and phases. It's only there to be hard: no drops. */
        boss: {
            every: 50, id: 'scary_pumpkin', name: "Santa Claus", title: "Lord of the Mansion",
            label: "CHRISTMAS MANSION BOSS", icon: "🎅", color: "#c0392b", phases: 10, phaseMult: 10
        },
        extraRewards: []
    }
];

/* ================= CHRISTMAS MANSION CARDS =================
   Every 10 waves the Christmas Mansion deals 3 cards and you keep one. Each card also carries a TAG: a
   random challenge modifier (PORTAL_MODIFIERS) from the pool its rarity maps to, 1:1. Taking the
   card takes the tag too. Cards stack: taking one again makes it stronger, as each `desc` says.
   `candy` is its Candy Cane Gain in % (all taken cards add up); Chaos rolls its own when you take it.
   `weight` is how often each rarity is dealt. */
const MANOR_CARD_RARITIES = {
    Common:    { color: '#b2bec3', pool: 'easy',      weight: 45 },
    Rare:      { color: '#3498db', pool: 'medium',    weight: 30 },
    Legendary: { color: '#f39c12', pool: 'hard',      weight: 18 },
    Mythical:  { color: '#e84393', pool: 'nightmare', weight: 7 }
};
const MANOR_CARDS = [
    // Common: straight buffs.
    { id: 'empower',      name: "Empower",      rarity: 'Common',    icon: "💪", candy: 0,  desc: "+15% DMG for every unit." },
    { id: 'pace_setting', name: "Pace Setting", rarity: 'Common',    icon: "⏱️", candy: 0,  desc: "-15% SPA for every unit (they attack faster)." },
    { id: 'reaching',     name: "Reaching",     rarity: 'Common',    icon: "🔭", candy: 0,  desc: "+15% RNG for every unit." },
    // Rare: a flat penalty for Candy Canes.
    { id: 'weaken',       name: "Weaken",       rarity: 'Rare',      icon: "🥀", candy: 15, desc: "-20% DMG for every unit." },
    { id: 'slowing',      name: "Slowing",      rarity: 'Rare',      icon: "🐌", candy: 15, desc: "+20% SPA for every unit (they attack slower)." },
    { id: 'blinding',     name: "Blinding",     rarity: 'Rare',      icon: "🌫️", candy: 15, desc: "-20% RNG for every unit." },
    // Legendary: a rule change for Candy Canes.
    { id: 'fragile',      name: "Fragile",      rarity: 'Legendary', icon: "🥚", candy: 15, desc: "Selling a unit, by any means, SHATTERS it instead: $0 back and it can't be placed again this run." },
    { id: 'confused',     name: "Confused",     rarity: 'Legendary', icon: "💫", candy: 40, desc: "After every attack, a unit has a 5% chance to stun itself for 2s. Each extra copy: +5% chance." },
    { id: 'decaying',     name: "Decaying",     rarity: 'Legendary', icon: "🦴", candy: 40, desc: "Every upgrade a unit has costs it 10% DMG (compounding). Each extra copy: +10% per upgrade." },
    { id: 'chaos',        name: "Chaos",        rarity: 'Legendary', icon: "🎲", candy: 'chaos', desc: "Rolls anywhere from -50% to +50% Candy Cane Gain when you take it. Roll a negative and your next draw is nothing but Chaos cards." },
    { id: 'burnout',      name: "Burnout",      rarity: 'Legendary', icon: "🔥", candy: 35, desc: "Using a manual ability (not a toggle) gives that unit +30% SPA for 10s. Each extra copy: +10s." },
    { id: 'unfocused',    name: "Unfocused",    rarity: 'Legendary', icon: "😵", candy: 10, desc: "Every attack has a 2.5% chance to miss and hit nothing. Each extra copy: +2.5% chance." },
    // Mythical: the mansion fights back.
    { id: 'haunted',      name: "Haunted",      rarity: 'Mythical',  icon: "👻", candy: 75, desc: "Every 20s a random unit spends 10s attacking a Ghost somewhere on the map. It can't be hurt. Each extra copy: one more unit is haunted." },
    { id: 'ritual',       name: "Ritual",       rarity: 'Mythical',  icon: "🕯️", candy: 60, desc: "Every 5th wave an extra Boss spawns. Each extra copy: one more Boss." },
    { id: 'reversal',     name: "Reversal",     rarity: 'Mythical',  icon: "⏪", candy: 55, desc: "Every unit on the field loses 1 upgrade, right now. Each time you take it again, it takes 1 more than the last time." },
    { id: 'overwhelmed',  name: "Overwhelmed",  rarity: 'Mythical',  icon: "🌊", candy: 60, desc: "Every unit loses 2% DMG for each enemy in its range. Each extra copy: +2% per enemy." }
];
// Haunted card timings (seconds of game time).
const MANOR_HAUNT = { every: 20, lasts: 10 };

/* ================= CHRISTMAS SHOP =================
   Urahara's Shop has a 🎄 CHRISTMAS button that swaps the whole shop over to this one, which
   spends Candy Canes instead of Gems. Sections render in this order and an empty one shows its `empty`
   line instead, so the rest of the event's stock (evolution items, event skins, the Jack o'
   Lantern and the Pumpkin Totem) can be dropped straight into `stock` as those get built.

   kind: 'item' (ITEMS_DB id) · 'reroll' (amount) · 'shards' (rarity + amount) · 'equip'
   (EQUIPMENT_DB id) · 'unit' (UNITS_DB id). `limit` is per shop cycle, like Urahara's own
   sections. Urahara's Friendly Discount is a Gems deal and never applies here. */
const HALLOWEEN_SHOP = [
    {
        id: 'general', title: "🎁 General", icon: '🎁',
        note: "Always in stock. Limits reset when the shop restocks.",
        stock: [
            { kind: 'item',   id: 'halloween_capsule',  price: 2500, limit: 5 },
            { kind: 'reroll', amount: 10,               price: 1200, limit: 5 },
            { kind: 'item',   id: 'trait_luck_potion',  price: 1500, limit: 3 },
            { kind: 'item',   id: 'super_lucky_potion', price: 3000, limit: 2 },
            { kind: 'item',   id: 'lucky_drop_potion',  price: 2000, limit: 3 },   // Dec 13, price my pick
            { kind: 'item',   id: 'ultra_lucky_potion', price: 6000, limit: 1 },   // Dec 13, price my pick
            { kind: 'shards', rarity: 'Legendary', amount: 12, price: 2000, limit: 3 },
            { kind: 'shards', rarity: 'Mythic',    amount: 6,  price: 4000, limit: 2 },
            { kind: 'shards', rarity: 'Celestial', amount: 2,  price: 9000, limit: 1 }
        ]
    },
    {
        id: 'evolutions', title: "🧬 Evolutions", icon: '🧬',
        note: "The items the Christmas units evolve with.",
        empty: "The manor's evolution items aren't out yet. They'll show up here.",
        stock: [
            { kind: 'item', id: 'black_shard',   price: 12000, limit: 1 },
            { kind: 'item', id: 'devils_knife',  price: 12000, limit: 1 },
            { kind: 'item', id: 'puppets_scarf', price: 12000, limit: 1 },
            { kind: 'item', id: 'snow_ring',     price: 12000, limit: 1 },
            { kind: 'item', id: 'mecha_axe',     price: 12000, limit: 1 },
            { kind: 'item', id: 'hotdog',        price: 15000, limit: 1 },
            { kind: 'item', id: 'save_file_1',   price: 15000, limit: 1 },
            { kind: 'item', id: 'lanza_del_relampago', price: 15000, limit: 1 },
            { kind: 'item', id: 'jaw_mask',      price: 15000, limit: 1 },
            { kind: 'item', id: 'adamantium_mech', price: 15000, limit: 1 },
            { kind: 'item', id: 'bandits_secret', price: 15000, limit: 1 },
            { kind: 'item', id: 'roach_egg',      price: 15000, limit: 1 },
            { kind: 'item', id: 'staff_of_ainz',  price: 15000, limit: 1 },
            { kind: 'item', id: 'fading_bullet',  price: 15000, limit: 1 },
            { kind: 'item', id: 'vastolorde_mask', price: 12000, limit: 1 },
            { kind: 'item', id: 'restriction_seal', price: 25000, limit: 1 },
            { kind: 'item', id: 'black_slime',     price: 25000, limit: 1 }
        ]
    },
    {
        id: 'skins', title: "🎭 Limited Event Skins", icon: '🎭',
        note: "Only while the Christmas Event runs.",
        empty: "No event skins yet.",
        stock: [
            { kind: 'item', id: 'kenjaku_bandana_skin', price: 20000, limit: 1 },
            { kind: 'item', id: 'la_cucaracha_skin',    price: 20000, limit: 1 },
            { kind: 'item', id: 'potential_man_skin',   price: 20000, limit: 1 },
            { kind: 'item', id: 'sukuna_blob_skin',     price: 20000, limit: 1 }
        ]
    },
    {
        id: 'boosters', title: "🎃 Boosters", icon: '🎃',
        note: "Totems. Enable them from the Inventory.",
        stock: [
            { kind: 'item', id: 'pumpkin_totem', price: 30000, limit: 1, maxOwned: 1 },   // prices my pick, Dec 13
            { kind: 'item', id: 'candy_bag',     price: 5000,  limit: 1, maxOwned: 4 }    // 1 per restock, 4 in total
        ]
    },
    {
        id: 'others', title: "🕸️ Others", icon: '🕸️',
        note: "Event equipment. You can only hold one of each.",
        stock: [
            { kind: 'equip', id: 135, price: 40000, limit: 1 },   // Jack O' Lantern (prices my pick, Dec 13)
            { kind: 'equip', id: 136, price: 25000, limit: 1 },   // Trick or Treat Bag
            { kind: 'equip', id: 137, price: 10000, limit: 1 }    // Costume
        ]
    }
];

/* CHRISTMAS CAPSULE: what one rolls. Pet and unit pools are filled in as the Christmas pets and
   units are added; until then (or once you own every pet in the pool) that roll pays Candy Canes instead.
   Candy Canes leans low: `skew` > 1 makes big rolls rarer. Keep renderHalloweenCapsuleInfo() in step. */
/* [SNOWGRAVE]. The numbers for the worst thing the party can do to itself. Berdly's hidden
   "Weakness" doubles every one of Noelle's boosts when HE is the one she freezes. */
const SNOWGRAVE = { swingMult: 100, selfStun: 10, krisLevels: 10, dmgGain: 1.00, rngGain: 0.50, spaGain: -0.25, tpGainMult: 0.50 };

/* ================= THE DELTARUNE PARTY (Christmas Event) =================
   Three Lightners and a Darkner who fight on TENSION POINTS and in a turn order. None of them is
   worth much alone: Kris opens the [Dark Fountain] that switches the others' later passives on,
   the turn order pays every member for every other member, and the commander spends half its
   turns buffing the party instead of attacking. */

const DELTARUNE_TAGS = ["Deltarune", "Christmas Event", "Limited"];

UNITS_DB.push(
    { id: 191, name: "Kris", rarity: "Legendary", icon: "💙", image: "img/units/legendary/kris.png",
        tags: [...DELTARUNE_TAGS, "Lightner", "Turn-Based", "Human"],
        stats: { dmg: 50, rng: 135, spa: 2.8 }, cost: 650, aoe: "Circle", aoeVal: 40,
        noSummon: true, isEventUnit: true,
        statuses: [],
        passives: [
            { type: "Leader's SOUL", desc: "This unit automatically becomes the PARTY COMMANDER when placed, taking the role from whoever held it." },
            { type: "Dark World Fighter", desc: "On placement this unit tears open a [Dark Fountain] around itself (75 Circle). Only one can exist at a time, and it follows this unit. Lightner and Darkner allies standing inside it have their later passives switched on. Those passives do nothing while the ally is outside the fountain. The fountain closes if this unit leaves the field." }
        ],
        evolvesTo: "Kris (Vessel)", evolutionCost: { Legendary: 5, Mythic: 2, black_shard: 1 }
    },
    { id: 192, name: "Kris (Vessel)", rarity: "Mythic", icon: "🖤", image: "img/units/mythic/kris_vessel.png",
        tags: [...DELTARUNE_TAGS, "Lightner", "Turn-Based", "Human"],
        stats: { dmg: 165, rng: 165, spa: 2.2 }, cost: 1400, aoe: "Circle", aoeVal: 50,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        expBar: { start: 100, growth: 0.15, perLevel: 0.025 },
        passives: [
            { type: "Leader's SOUL", desc: "This unit automatically becomes the PARTY COMMANDER when placed, taking the role from whoever held it." },
            { type: "Dark World Fighter", desc: "On placement this unit tears open a [Dark Fountain] around itself (75 Circle). Only one can exist at a time, and it follows this unit. Lightner and Darkner allies standing inside it have their later passives switched on. Those passives do nothing while the ally is outside the fountain. The fountain closes if this unit leaves the field." },
            { type: "[COMMAND]", requiresFountain: true, desc: "MANUAL ABILITY (30s Cooldown): select an ally. It gains the Turn-Based tag. If it carries the 'Innocent' tag it also gains [PROCEED], and that is the LAST time this ability can ever be used. [PROCEED] gives that ally an [EXP] bar of its own and the ability [Another Enemy...], which lets IT pick an ally in range and 'attack' them for 10x its Damage: if that beats their current Damage they are SHATTERED, and both that unit and Kris level up 10 times. Kris does not use that ability himself. He only hands it to someone else." },
            { type: "[EXP] Bar", requiresFountain: true, desc: "This unit levels during the match. Every enemy it kills is 1 EXP, every level is worth +2.5% Damage and Range and -2.5% SPA with no cap, and each level costs 15% more EXP than the last." },
            { type: "The ANGEL", requiresFountain: true, desc: "[COMMAND] can be used again and again until it finally lands on an 'Innocent' ally. Anything it has already handed out is kept. Using it on several allies first will build up a larger party before it is spent." }
        ]
    },

    { id: 193, name: "Susie", rarity: "Legendary", icon: "💜", image: "img/units/legendary/susie.png",
        tags: [...DELTARUNE_TAGS, "Lightner", "Turn-Based", "Magic", "Monster", "Female"],
        stats: { dmg: 140, rng: 110, spa: 2.0 }, cost: 700, aoe: "Cone", aoeVal: 45,
        noSummon: true, isEventUnit: true,
        statuses: [],
        tpBar: { max: 100 },
        spells: [
            SPELL_ATTACK,
            { id: 'RUDE_BUSTER', name: '[RUDE BUSTER]', cost: 50, gain: false, aoe: 'Line', aoeVal: 90, dmgMult: 1.75,
              statuses: [{ type: 'vulnerable', value: 0.20, duration: 5 }],
              desc: "A heavy Line slash that leaves everything it hits Vulnerable." }
        ],
        passives: [
            { type: "The Dragon of Prophecy", desc: "This unit fights on TENSION POINTS [TP] (0-100). A kill pays 5%, a kill in a single hit pays 7.5%, and a hit that fails to kill still pays 3%. TP is only earned while a spell that allows it is selected, and running out drops this unit straight back to [ATTACK]." },
            { type: "Basic [MAGIC]", desc: "MANUAL ABILITY (MENU ABILITY): open the [MAGIC] menu and pick a spell. Whichever spell is picked stays picked, and it changes how this unit attacks until you choose a different one. It pays its TP cost every time the unit attacks with it." }
        ],
        evolvesTo: "Susie (Dragon)", evolutionCost: { Legendary: 5, Mythic: 2, devils_knife: 1 }
    },
    { id: 194, name: "Susie (Dragon)", rarity: "Mythic", icon: "🐉", image: "img/units/mythic/susie_dragon.png",
        tags: [...DELTARUNE_TAGS, "Lightner", "Turn-Based", "Magic", "Monster", "Female"],
        stats: { dmg: 320, rng: 125, spa: 1.7 }, cost: 1600, aoe: "Cone", aoeVal: 50,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [],
        tpBar: { max: 100 },
        spells: [
            SPELL_ATTACK,
            { id: 'RUDER_BUSTER', name: '[RUDER BUSTER]', cost: 30, gain: true, aoe: 'Line', aoeVal: 90, dmgMult: 1.75, rngMult: 1.5,
              statuses: [{ type: 'vulnerable', value: 0.20, duration: 5 }],
              desc: "A heavy Line slash that leaves everything Vulnerable, and reaches 50% further while selected. Cheap enough that it pays for itself." },
            { id: 'RED_BUSTER', name: '[RED BUSTER]', cost: 55, gain: false, aoe: 'Cone', aoeVal: 90, dmgMult: 2.5, rngMult: 1.5,
              statuses: [{ type: 'vulnerable', value: 0.30, duration: 5 }, { type: 'slow', value: 0.30, duration: 4 }],
              desc: "A very heavy Cone slash that leaves everything deeply Vulnerable and Slowed, and reaches 50% further while selected." },
            { id: 'SCYTHE_MARE', name: '[SCYTHE-MARE]', cost: 40, gain: false, aoe: 'Full', aoeVal: 0, dmgMult: 1.25,
              statuses: [{ type: 'confused', duration: 2 }],
              desc: "Hits everything in Range and leaves it Confused for 2s." },
            { id: 'BETTERHEAL', name: '[BETTERHEAL]', cost: 30, gain: false, supportMode: true, supportCount: 1, supportDmg: 0.20,
              desc: "Stop attacking and pour everything into one ally: +20% Damage for as long as you keep it up, and nothing can stun or debuff them while you do. Pauses if Susie is stunned." },
            { id: 'BESTBUDDY', name: '[BESTBUDDY]', cost: 0, gain: false, trackTrap: { pct: 0.15 },
              desc: "[Spade Storm]. Stop attacking and throw instead: every attack drops a trap on the track worth 15% of this unit's Damage." }
        ],
        passives: [
            { type: "The Dragon of Prophecy", desc: "This unit fights on TENSION POINTS [TP] (0-100). A kill pays 5%, a kill in a single hit pays 7.5%, and a hit that fails to kill still pays 3%. TP is only earned while a spell that allows it is selected, and running out drops this unit straight back to [ATTACK]." },
            { type: "[MAGIC]", desc: "MANUAL ABILITY (MENU ABILITY): open the [MAGIC] menu and pick a spell. Whichever spell is picked stays picked, and it changes how this unit attacks until you choose a different one. It pays its TP cost every time the unit attacks with it." },
            { type: '"Devilsknife"', requiresFountain: true, desc: "This unit has a 30% base Critical Chance, and every critical hit inflicts CHAOS on what it hits." },
            { type: "Best Buddy", requiresFountain: true, desc: "Unlocks the [BESTBUDDY] spell, which throws traps onto the track instead of attacking." }
        ]
    },

    { id: 195, name: "Ralsei", rarity: "Legendary", icon: "💚", image: "img/units/legendary/ralsei.png",
        tags: [...DELTARUNE_TAGS, "Darkner", "Turn-Based", "Magic", "Monster"],
        stats: { dmg: 75, rng: 175, spa: 2.4 }, cost: 650, aoe: "Circle", aoeVal: 20,
        noSummon: true, isEventUnit: true,
        statuses: [],
        tpBar: { max: 100 },
        spells: [
            SPELL_ATTACK,
            { id: 'PACIFY', name: '[PACIFY]', cost: 25, gain: false, aoe: 'Line', aoeVal: 30, nonFatal: true,
              statuses: [{ type: 'sleeping' }],
              desc: "A thin Line that puts everything it touches to Sleep. These attacks cannot kill." },
            { id: 'HEALPRAYER', name: '[HEALPRAYER]', cost: 25, gain: false, supportMode: true, supportCount: 1, supportDmg: 0.25, supportRng: -0.15,
              desc: "Stop attacking and pray over one ally: +25% Damage and -15% Range for as long as you keep it up, and nothing can stun or debuff them while you do. Pauses if Ralsei is stunned." }
        ],
        passives: [
            { type: "The Prince of Prophecy", desc: "This unit fights on TENSION POINTS [TP] (0-100). A kill pays 5%, a kill in a single hit pays 7.5%, and a hit that fails to kill still pays 3%. TP is only earned while a spell that allows it is selected, and running out drops this unit straight back to [ATTACK]." },
            { type: "BASIC SUPPORT [MAGIC]", desc: "MANUAL ABILITY (MENU ABILITY): open the [MAGIC] menu and pick a spell. Whichever spell is picked stays picked, and it changes how this unit attacks until you choose a different one. It pays its TP cost every time the unit attacks with it." }
        ],
        evolvesTo: "Ralsei (Prince)", evolutionCost: { Legendary: 5, Mythic: 2, puppets_scarf: 1 }
    },
    { id: 196, name: "Ralsei (Prince)", rarity: "Mythic", icon: "👑", image: "img/units/mythic/ralsei_prince.png",
        tags: [...DELTARUNE_TAGS, "Darkner", "Turn-Based", "Magic", "Monster"],
        stats: { dmg: 110, rng: 200, spa: 2.3 }, cost: 1350, aoe: "Circle", aoeVal: 20,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [],
        tpBar: { max: 100 },
        spells: [
            SPELL_ATTACK,
            { id: 'HYPNOSIS', name: '[HYPNOSIS]', cost: 30, gain: false, aoe: 'Line', aoeVal: 30, nonFatal: true,
              statuses: [{ type: 'sleeping', duration: 6 }],
              desc: "A thin Line that puts everything it touches to Sleep for 6s. These attacks cannot kill." },
            { id: 'HEALPRAYER', name: '[HEALPRAYER]', cost: 15, gain: false, supportMode: true, supportCount: 1, supportDmg: 0.25, supportRng: -0.15,
              desc: "Stop attacking and pray over one ally: +25% Damage and -15% Range, and nothing can stun or debuff them while you do." },
            { id: 'DUALHEAL', name: '[DUALHEAL]', cost: 30, gain: false, supportMode: true, supportCount: 2, supportDmg: 0.25, supportRng: -0.15,
              desc: "[HEALPRAYER] over TWO allies at once." },
            { id: 'FIRESHOCK', name: '[FIRESHOCK]', cost: 40, gain: false, aoe: 'Circle', aoeVal: 80, dmgMult: 1.4,
              statuses: [{ type: 'burn' }],
              zone: { pctDmg: 0.10, lifetime: 5, tickInterval: 1, status: 'burn' },
              desc: "A large Circle of fire. Attacks Burn, and [Flaming Prince] leaves the ground burning wherever they land." },
            { id: 'REVIVESONG', name: '[REVIVESONG]', cost: 100, gain: false, oneUse: true, revive: true,
              desc: "ONE USE. Sing a shattered ally back: the next shattered slot you pick is un-shattered and can be placed again." }
        ],
        passives: [
            { type: "The Prince of Prophecy", desc: "This unit fights on TENSION POINTS [TP] (0-100). A kill pays 5%, a kill in a single hit pays 7.5%, and a hit that fails to kill still pays 3%. TP is only earned while a spell that allows it is selected, and running out drops this unit straight back to [ATTACK]." },
            { type: "ROYAL [MAGIC]", desc: "MANUAL ABILITY (MENU ABILITY): open the [MAGIC] menu and pick a spell. Whichever spell is picked stays picked, and it changes how this unit attacks until you choose a different one. It pays its TP cost every time the unit attacks with it." },
            { type: "[Flaming Prince]", requiresFountain: true, desc: "While [FIRESHOCK] is selected, every attack leaves a burning field the size of its AOE where it landed. It lasts 5s, deals 10% of this unit's Damage every second, and Burns everything standing in it." },
            { type: "Pile of Fluff", requiresFountain: true, desc: "When this unit is shattered it leaves a 'Pile of Fluff' behind. The pile is deleted the moment this unit is placed again or revived." }
        ]
    },
    { id: 197, name: "Pile of Fluff", rarity: "Rare", icon: "🧶", image: "img/units/rare/pile_of_fluff.png",
        tags: ["Deltarune", "Darkner", "Turn-Based", "Useless", "Limited"],
        stats: { dmg: 0, rng: 200, spa: 999 }, cost: 0, aoe: "None", aoeVal: 0,
        noSummon: true, isEventUnit: true, noAttack: true,
        statuses: [],
        passives: [
            { type: "Useless Pile", desc: "Enemies within 25% of this unit's Range are slowed by 20%. It cannot attack and has nothing else to offer." }
        ]
    }
);

UNITS_DB.push(
    { id: 198, name: "Noelle", rarity: "Legendary", icon: "🦌", image: "img/units/legendary/noelle.png",
        tags: [...DELTARUNE_TAGS, "Lightner", "Turn-Based", "Innocent", "Magic", "Monster", "Female"],
        stats: { dmg: 70, rng: 180, spa: 2.4 }, cost: 650, aoe: "Cone", aoeVal: 25,
        noSummon: true, isEventUnit: true,
        statuses: [],
        tpBar: { max: 100 },
        spells: [
            SPELL_ATTACK,
            { id: 'ICESHOCK', name: '[ICESHOCK]', cost: 30, gain: false, aoe: 'Circle', aoeVal: 30,
              statuses: [{ type: 'freeze', duration: 2 }],
              desc: "A Circle of cold. Attacks Freeze what they hit." },
            { id: 'SLEEPMIST', name: '[SLEEPMIST]', cost: 25, gain: false, aoe: 'Cone', aoeVal: 40, nonFatal: true,
              statuses: [{ type: 'sleeping' }],
              desc: "A Cone of mist that puts enemies to Sleep. These attacks cannot kill." }
        ],
        passives: [
            { type: "The Frozen Mage", desc: "This unit fights on TENSION POINTS [TP] (0-100). A kill pays 5%, a kill in a single hit pays 7.5%, and a hit that fails to kill still pays 3%. TP is only earned while a spell that allows it is selected, and running out drops this unit straight back to [ATTACK]." },
            { type: "FREEZING [MAGIC]", desc: "MANUAL ABILITY (MENU ABILITY): open the [MAGIC] menu and pick a spell. Whichever spell is picked stays picked, and it changes how this unit attacks until you choose a different one. It pays its TP cost every time the unit attacks with it." }
        ],
        evolvesTo: "Noelle (Ice Mage)", evolutionCost: { Legendary: 5, Mythic: 2, snow_ring: 1 }
    },
    { id: 199, name: "Noelle (Ice Mage)", rarity: "Mythic", icon: "❄️", image: "img/units/mythic/noelle_ice_mage.png",
        tags: [...DELTARUNE_TAGS, "Lightner", "Turn-Based", "Innocent", "Magic", "Monster", "Female"],
        stats: { dmg: 120, rng: 260, spa: 1.6 }, cost: 1400, aoe: "Cone", aoeVal: 30,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [],
        tpBar: { max: 100 },
        spells: [
            SPELL_ATTACK,
            { id: 'ICESHOCK', name: '[ICESHOCK]', cost: 30, gain: false, aoe: 'Circle', aoeVal: 30,
              statuses: [{ type: 'freeze', duration: 2 }],
              desc: "A Circle of cold. Attacks Freeze what they hit." },
            { id: 'SLEEPMIST', name: '[SLEEPMIST]', cost: 25, gain: false, aoe: 'Cone', aoeVal: 40, nonFatal: true,
              statuses: [{ type: 'sleeping' }],
              desc: "A Cone of mist that puts enemies to Sleep. These attacks cannot kill." },
            { id: 'FREEZINGZONE', name: '[FREEZINGZONE]', costPerSecond: 5, gain: false, stopsAttacking: true, freezeZone: { slow: 0.20, after: 5 },
              desc: "Stop attacking and let the cold do it. Everything in range is slowed by 20%, and anything that spends 5 seconds in there Freezes." },
            { id: 'HEALPRAYER', name: '[HEALPRAYER]', cost: 15, gain: false, supportMode: true, supportCount: 1, supportDmg: 0.25, supportRng: -0.15,
              desc: "Stop attacking and pray over one ally: +25% Damage and -15% Range, and nothing can stun or debuff them while you do." },
            { id: 'SNOWGRAVE', name: "[Spell that you don't know]", unlockName: '[SNOWGRAVE]', locked: true,
              cost: 100, gain: false, oneUse: true, snowgrave: true, aoe: 'Full', aoeVal: 0,
              desc: "You... I don't know that spell.",
              unlockDesc: "..." }
        ],
        passives: [
            { type: "The Frozen Mage", desc: "This unit fights on TENSION POINTS [TP] (0-100). A kill pays 5%, a kill in a single hit pays 7.5%, and a hit that fails to kill still pays 3%. TP is only earned while a spell that allows it is selected, and running out drops this unit straight back to [ATTACK]." },
            { type: "ICE [MAGIC]", desc: "MANUAL ABILITY (MENU ABILITY): open the [MAGIC] menu and pick a spell. Whichever spell is picked stays picked, and it changes how this unit attacks until you choose a different one. It pays its TP cost every time the unit attacks with it." },
            { type: "\"That's pretty weird!\"", requiresFountain: true, desc: "I wonder what this does!" },
            { type: "\"They're frozen! Attack now!\"", requiresFountain: true, desc: "Frozen enemies in this unit's Range take +20% more damage from it." },
            { type: '"What are we doing??"', requiresFountain: true, desc: "When placed, this unit wanders over to the nearest ally before settling down and fighting normally." }
        ]
    },
    { id: 200, name: "Solid Ice Block", rarity: "Rare", icon: "🧊", image: "img/units/rare/solid_ice_block.png",
        tags: ["Deltarune", "Frozen", "Limited"],
        stats: { dmg: 0, rng: 0, spa: 999 }, cost: 0, aoe: "None", aoeVal: 0,
        noSummon: true, isEventUnit: true, noAttack: true,
        statuses: [],
        passives: [
            { type: "\"It's a block of ice...\"", desc: "This tower does nothing. It stands where the unit Noelle used [SNOWGRAVE] on used to be, and it melts if that unit is ever placed again." }
        ]
    },

    { id: 201, name: "Berdly", rarity: "Legendary", icon: "🐦", image: "img/units/legendary/berdly.png",
        tags: [...DELTARUNE_TAGS, "Lightner", "Turn-Based", "Magic", "Monster", "Male"],
        stats: { dmg: 130, rng: 120, spa: 1.9 }, cost: 700, aoe: "Line", aoeVal: 40,
        noSummon: true, isEventUnit: true,
        statuses: [],
        tpBar: { max: 100 },
        spells: [
            SPELL_ATTACK,
            { id: 'ELECTRICSPEAR', name: '[ELECTRICSPEAR]', cost: 30, gain: false, aoe: 'Line', aoeVal: 20, dmgMult: 1.25, shieldPierce: 1,
              statuses: [{ type: 'stun', duration: 1.5 }],
              desc: "A thin Line that Stuns, hits 25% harder and breaks one extra shield per hit." },
            { id: 'TWISTER', name: '[TWISTER]', cost: 50, gain: false, twister: { radius: 90, lifetime: 10, tickInterval: 1, pctDmg: 0.10, stun: 0.25 },
              desc: "Drop a wide storm on the nearest enemy on the MAP: 10s of 10% of this unit's Damage every second, with a 0.25s Stun on every tick. Swaps straight back to [ATTACK] once it is cast." }
        ],
        passives: [
            { type: "The Electric Avian", desc: "This unit fights on TENSION POINTS [TP] (0-100). A kill pays 5%, a kill in a single hit pays 7.5%, and a hit that fails to kill still pays 3%. TP is only earned while a spell that allows it is selected, and running out drops this unit straight back to [ATTACK]." },
            { type: "ELECTRIC [MAGIC]", desc: "MANUAL ABILITY (MENU ABILITY): open the [MAGIC] menu and pick a spell. Whichever spell is picked stays picked, and it changes how this unit attacks until you choose a different one. It pays its TP cost every time the unit attacks with it." }
        ],
        evolvesTo: "Berdly (Electric Bird)", evolutionCost: { Legendary: 5, Mythic: 2, mecha_axe: 1 }
    },
    { id: 202, name: "Berdly (Electric Bird)", rarity: "Mythic", icon: "⚡", image: "img/units/mythic/berdly_electric_bird.png",
        tags: [...DELTARUNE_TAGS, "Lightner", "Turn-Based", "Magic", "Monster", "Male"],
        stats: { dmg: 230, rng: 150, spa: 1.6 }, cost: 1450, aoe: "Line", aoeVal: 40,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [],
        tpBar: { max: 100 },
        spells: [
            SPELL_ATTACK,
            { id: 'ELECTRICSPEAR', name: '[ELECTRICSPEAR]', cost: 30, gain: false, aoe: 'Line', aoeVal: 20, dmgMult: 1.25, shieldPierce: 1,
              statuses: [{ type: 'stun', duration: 1.5 }],
              desc: "A thin Line that Stuns, hits 25% harder and breaks one extra shield per hit." },
            { id: 'TWISTER', name: '[TWISTER]', cost: 50, gain: false, twister: { radius: 90, lifetime: 10, tickInterval: 1, pctDmg: 0.10, stun: 0.25 },
              desc: "Drop a wide storm on the nearest enemy on the MAP: 10s of 10% of this unit's Damage every second, with a 0.25s Stun on every tick. Swaps straight back to [ATTACK] once it is cast." },
            { id: 'STRAIGHTS', name: '[STRAIGHTS]', cost: 20, gain: true, aoe: 'Cone', aoeVal: 60, volley: { count: 5, pctDmg: 0.20, spread: 0.7 },
              desc: "The attack becomes a Cone and fires five bolts along it as well, each worth 20% of this unit's Damage. Cheap enough to keep running." },
            { id: 'SHORTOUT', name: '[SHORTOUT]', cost: 30, gain: false, aoe: 'Circle', aoeVal: 50,
              statuses: [{ type: 'stun', duration: 2 }],
              desc: "A Circle that Stuns everything it catches for 2s." }
        ],
        passives: [
            { type: "The Electric Avian", desc: "This unit fights on TENSION POINTS [TP] (0-100). A kill pays 5%, a kill in a single hit pays 7.5%, and a hit that fails to kill still pays 3%. TP is only earned while a spell that allows it is selected, and running out drops this unit straight back to [ATTACK]." },
            { type: "ELECTRIC [MAGIC]", desc: "MANUAL ABILITY (MENU ABILITY): open the [MAGIC] menu and pick a spell. Whichever spell is picked stays picked, and it changes how this unit attacks until you choose a different one. It pays its TP cost every time the unit attacks with it." },
            { type: "Room For Improvement", requiresFountain: true, desc: "Stunned enemies in range take +30% more damage from this unit. Landing a hit on a Stunned enemy wakes it up, cleansing the Stun, and leaves it Vulnerable instead." },
            { type: "99.99%", requiresFountain: true, desc: "This unit has a 99% Critical Chance that nothing can raise, and 110% Critical Damage. Whenever an attack fails to land a critical hit, [Unyielding] activates." },
            { type: "[Unyielding]", requiresFountain: true, desc: "Every failed critical hit is worth +10% Critical Damage, permanently, and they stack. Once this unit is at 200% Critical Damage or better, all of its TP gain is increased by 50%." },
            { type: "Weakness", requiresFountain: true, desc: "This unit is weak to ice attacks. Try your strongest ice spell!" }
        ]
    }
);

/* ================= UNDERTALE (Christmas Event) =================
   Sans fights off a [STAMINA] bar and a six-attack cycle he does not get to choose; Frisk starts
   almost useless and multiplies its own Damage by a level it earns during the match. */

const UNDERTALE_TAGS = ["Undertale", "Christmas Event", "Limited"];

UNITS_DB.push(
    { id: 203, name: "Sans", rarity: "Legendary", icon: "💀", image: "img/units/legendary/sans.png",
        tags: [...UNDERTALE_TAGS, "Turn-Based", "Monster", "Male"],
        stats: { dmg: 25, rng: 110, spa: 3.0 }, cost: 600, aoe: "Circle", aoeVal: 40,
        noSummon: true, isEventUnit: true,
        statuses: [],
        passives: [
            { type: "\"What? You thought I'd just stand there and take it?\"", desc: "When something tries to Stun or debuff this unit, he dodges it entirely and teleports to a spot within 25% of his Range that isn't on the track, on another unit, or off screen." },
            { type: "\"Blue means don't move.\"", desc: "Every Circle AOE attack leaves a 'Bone Zone' where it landed, the same size as the attack. Enemies take 5% of this unit's Damage per second while they are MOVING through it. An enemy that is being held still inside one takes no damage. One zone at a time." }
        ],
        evolvesTo: "Sans (Karma)", evolutionCost: { Legendary: 5, Mythic: 2, hotdog: 1 }
    },
    { id: 204, name: "Sans (Karma)", rarity: "Mythic", icon: "👁️", image: "img/units/mythic/sans_karma.png",
        tags: [...UNDERTALE_TAGS, "Turn-Based", "Monster", "Male"],
        stats: { dmg: 60, rng: 260, spa: 2.8 }, cost: 1500, aoe: "Circle", aoeVal: 40,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'decay' }],
        staminaBar: { max: 100, restRegen: 5 },
        attackCycle: [
            { name: "Bone Zone",          aoe: 'Circle', aoeVal: 50, spaMult: 0.70, stm: 10, statuses: [{ type: 'decay' }] },
            { name: "Gaster Blaster",     aoe: 'Line',   aoeVal: 45, dmgMult: 1.35, spaMult: 0.85, stm: 12, statuses: [{ type: 'burn' }] },
            { name: "'Dunked On'",        aoe: 'Circle', aoeVal: 80, dmgMult: 1.45, stm: 20, statuses: [] },
            { name: "Mercy Kill",         aoe: 'Circle', aoeVal: 25, dmgMult: 1.45, spaMult: 1.25, stm: 15, statuses: [{ type: 'bleed' }, { type: 'grabbed' }] },
            { name: "'Care for a dog?'",  aoe: 'Cone',   aoeVal: 30, dmgMult: 1.60, rngMult: 0.60, stm: 10, statuses: [{ type: 'confused', duration: 0.5 }] },
            { name: "Blaster Circle",     aoe: 'Full',   aoeVal: 0,  stm: 0, statuses: [{ type: 'confused' }] }
        ],
        passives: [
            { type: "\"What? You thought I'd just stand there and take it?\"", desc: "When something tries to Stun or debuff this unit, he dodges it entirely and teleports to a spot within 25% of his Range that isn't on the track, on another unit, or off screen." },
            { type: "\"Blue means don't move.\"", desc: "Every Circle AOE attack leaves a 'Bone Zone' where it landed, the same size as the attack. Enemies take 5% of this unit's Damage per second while they are MOVING through it. An enemy that is being held still inside one takes no damage. One zone at a time, and it lasts until his next attack." },
            { type: "Attack Cycling", desc: "This unit never throws the same attack twice in a row. Every swing moves to the next of six: Bone Zone (50 Circle, Decay, faster, 10 STM), Gaster Blaster (45 Line, Burn, +35% Damage, 12 STM), 'Dunked On' (80 Circle, no status, +45% Damage, 20 STM), Mercy Kill (25 Circle, Bleed and Grabbed, +45% Damage but slower, 15 STM), 'Care for a dog?' (30 Cone, Confused, +60% Damage, -40% Range, 10 STM), and Blaster Circle (everything in Range, Confusion, free)." },
            { type: "[STAMINA]", desc: "A bar from 0 to 100, also called STM. Every attack in the cycle costs some of it. He is allowed to use an attack he cannot afford, but the bar will not go below zero for it. When the bar empties he falls into [Resting...] until it is full again, and resting is the only thing that refills it." },
            { type: "\"Do you think even the worst person can change?\"", desc: "With a 'Villain' tagged unit in Range, this unit's STAMINA drain is 25% lower, its STAMINA regeneration is 25% higher, and its SPA is 30% lower." },
            { type: "\"That looks like the face of someone who's died too many times to count.\"", desc: "Killing the same type of enemy repeatedly pays back STAMINA for the streak. The first kill is worth 1 STM, the second 2, the third 3, and so on. Killing a different type resets the count." },
            { type: "[Resting...]", desc: "MANUAL ABILITY (TOGGLE ABILITY): he falls asleep. While he is asleep he cannot attack and his turn in the order is skipped, he regenerates 5 STAMINA per second, and every ally in Range attacks 20% faster. He cannot be woken early. It ends on its own once the bar is full." }
        ]
    },

    { id: 205, name: "Frisk", rarity: "Mythic", icon: "❤️", image: "img/units/mythic/frisk.png",
        tags: [...UNDERTALE_TAGS, "Turn-Based", "Human"],
        stats: { dmg: 45, rng: 100, spa: 1.8 }, cost: 1300, aoe: "Cone", aoeVal: 45,
        noSummon: true, isEventUnit: true,
        statuses: [],
        critChance: 0.25, critDamage: 2.0,
        expBar: { table: [10, 20, 40, 50, 80, 100, 200, 300, 400, 500, 800, 1000, 1500, 2000, 3000, 5000, 10000, 25000, 49999], startLevel: 1, mode: 'multiply' },
        passives: [
            { type: "[ATTACK]", desc: "Every critical hit from this unit records a [SAVE]. With a [SAVE] held, the next time this unit would be shattered it comes back instead, exactly as it was." },
            { type: "Battle Menus", desc: "25% Critical Chance and 200% Critical Damage. This unit will sometimes not attack at all and [CHECK] an enemy instead." },
            { type: "[CHECK]", desc: "Deals no damage. Instead it leaves the target Exposed and Scanned, so everything on the field hurts it more." },
            { type: "[EXP]", desc: "This unit levels up during the match, starting at LV 1 and climbing to LV 20. The first level costs 10 EXP, the last costs 49,999." },
            { type: "\"You have leveled up!\"", desc: "Every enemy this unit kills is worth 1 EXP. A boss is worth 5." },
            { type: "Base Stats", desc: "This unit's base Damage is MULTIPLIED by its level, so at LV 20 it hits for twenty times what it did at LV 1." }
        ],
        evolvesTo: "Frisk (LV 20)", evolutionCost: { Mythic: 5, Celestial: 2, save_file_1: 1 }
    },
    { id: 206, name: "Frisk (LV 20)", rarity: "Celestial", icon: "🗡️", image: "img/units/celestial/frisk_lv20.png",
        tags: [...UNDERTALE_TAGS, "Turn-Based", "Human"],
        stats: { dmg: 60, rng: 110, spa: 1.8 }, cost: 2200, aoe: "Cone", aoeVal: 45,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [],
        critChance: 0.25, critDamage: 2.0,
        expBar: { table: [10, 20, 40, 50, 80, 100, 200, 300, 400, 500, 800, 1000, 1500, 2000, 3000, 5000, 10000, 25000, 49999], startLevel: 1, mode: 'multiply' },
        gearSets: [
            { unlockLv: 1,  name: "Stick & Bandage" },
            { unlockLv: 4,  name: "Toy Knife & Faded Ribbon",       dmgMult: 1.15, aoe: 'Line',   aoeVal: 30 },
            { unlockLv: 6,  name: "Tough Glove & Manly Bandana",    dmgMult: 1.20, aoe: 'Circle', aoeVal: 40, multiHit: 2 },
            { unlockLv: 9,  name: "Ballet Shoes & Old Tutu",        dmgMult: 1.25, aoe: 'Cone',   aoeVal: 20, multiHit: 1 },
            { unlockLv: 12, name: "Torn Notebook & Cloudy Glasses", dmgMult: 1.30, aoe: 'Circle', aoeVal: 30, statuses: [{ type: 'vulnerable', value: 0.20, duration: 5 }] },
            { unlockLv: 15, name: "Burnt Pan & Stained Apron",      dmgMult: 1.35, aoe: 'Cone',   aoeVal: 55, statuses: [{ type: 'burn' }] },
            { unlockLv: 17, name: "Empty Gun & Cowboy Hat",         dmgMult: 1.40, aoe: 'Line',   aoeVal: 45, statuses: [{ type: 'bleed' }] },
            { unlockLv: 20, name: "Real Knife & The Locket",        dmgMult: 1.45, aoe: 'Cone',   aoeVal: 90, statuses: [{ type: 'bleed' }, { type: 'hemorrhage' }, { type: 'divine_bleed' }] }
        ],
        passives: [
            { type: "[ATTACK]", desc: "Every critical hit from this unit records a [SAVE]. With a [SAVE] held, the next time this unit would be shattered it comes back instead, exactly as it was." },
            { type: "Battle Menus", desc: "25% Critical Chance and 200% Critical Damage. This unit will sometimes not attack at all and [CHECK] an enemy instead." },
            { type: "[CHECK]", desc: "Deals no damage. Instead it leaves the target Exposed and Scanned, so everything on the field hurts it more." },
            { type: "[EXP]", desc: "This unit levels up during the match, starting at LV 1 and climbing to LV 20. The first level costs 10 EXP, the last costs 49,999." },
            { type: "\"You have leveled up!\"", desc: "Every enemy this unit kills is worth 1 EXP. A boss is worth 5." },
            { type: "Base Stats", desc: "This unit's base Damage is MULTIPLIED by its level, so at LV 20 it hits for twenty times what it did at LV 1." },
            { type: "[INVENTORY]", desc: "MANUAL ABILITY (MENU ABILITY): open the inventory and equip a set. Each set is unlocked by reaching its level, and the set that is equipped decides how this unit attacks. They run from Stick & Bandage at LV 1 up to Real Knife & The Locket at LV 20, which swings a 90 Cone for +45% Damage and applies Bleed, Hemorrhage and Divine Bleed." }
        ]
    }
);

/* ================= ULQUIORRA (Christmas Event) =================
   Three forms that all share one spine: an aura that hands every Arrancar and Hollow nearby a
   thicker skin, a dodge that turns a stun into speed, and a sonar that drags camouflage into the
   open. What the evolutions add is the charging. */

const ARRANCAR_HIERRO = { type: "Arrancar's Hierro", desc: "Debuffs landed on this unit are 25% shorter." };
const ULQ_TAGS = ["Bleach", "Arrancar", "Hollow", "Villain", "Male", "Christmas Event", "Limited"];
const ULQ_SHARED = [
    { type: "Arrancar Abilities", desc: "Every 'Arrancar' and 'Hollow' unit in Range is given the obtained passive ARRANCAR'S HIERRO, which makes debuffs landed on it 25% shorter. This unit counts itself." },
    { type: "Sonído", desc: "If this unit would be Stunned, it dodges instead, and for the next minute it attacks 20% faster. This can happen once every two minutes." },
    { type: "Pesquisa", desc: "Enemies that come within half of this unit's Range are Revealed, constantly, whether or not anything can see them." }
];
const ULQ_RES = [
    { type: "Regeneration", desc: "While this unit is Stunned it gains +3% Damage every half second. Once the Stun ends, its next attack uses everything it built up, and the bonus is spent." },
    { type: "Hollow Reiatsu", desc: "MANUAL ABILITY (TOGGLE ABILITY): this unit Stuns ITSELF and stops attacking, gaining +5% Damage for every second it is held. How long it was held decides what the next attack becomes. Up to 5 seconds it is a BALA (Circle, Stun), between 5 and 10 seconds it is a CERO (80 Line, Stun and Vulnerable), and past 10 seconds it is a CERO OSCURAS (95 Cone, Black Flames, Stun and Vulnerable)." },
    { type: "Luz de la Luna", desc: "Every 5th attack is a 50 Line that Burns and Bleeds." },
    { type: "Enclose", desc: "This unit carries the 'Transformation' tag, and every unit in Range carrying it deals +20% Damage." }
];

UNITS_DB.push(
    { id: 207, name: "Ulquiorra", rarity: "Mythic", icon: "🦇", image: "img/units/mythic/ulquiorra.png",
        tags: [...ULQ_TAGS],
        stats: { dmg: 130, rng: 150, spa: 2.6 }, cost: 1200, aoe: "Line", aoeVal: 35,
        noSummon: true, isEventUnit: true,
        statuses: [],
        passives: ULQ_SHARED.map(p => ({ ...p })),
        evolvesTo: "Ulquiorra (Resurrección)", evolutionCost: { Mythic: 5, Celestial: 2 }
    },
    { id: 208, name: "Ulquiorra (Resurrección)", rarity: "Mythic", icon: "🖤", image: "img/units/mythic/ulquiorra_resurreccion.png",
        tags: [...ULQ_TAGS, "Transformation", "Resurrección"],
        stats: { dmg: 240, rng: 210, spa: 2.2 }, cost: 1800, aoe: "Cone", aoeVal: 45,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [],
        luzAoeVal: 50,
        passives: [...ULQ_SHARED.map(p => ({ ...p })), ...ULQ_RES.map(p => ({ ...p }))],
        evolvesTo: "Ulquiorra (Segundo)", evolutionCost: { Celestial: 5, lanza_del_relampago: 1 }
    },
    { id: 209, name: "Ulquiorra (Segundo)", rarity: "Celestial", icon: "🦇", image: "img/units/celestial/ulquiorra_segundo.png",
        tags: [...ULQ_TAGS, "Transformation", "Resurrección"],
        stats: { dmg: 520, rng: 300, spa: 1.9 }, cost: 2800, aoe: "Line", aoeVal: 55,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [],
        luzAoeVal: 70,
        passives: [
            ...ULQ_SHARED.map(p => ({ ...p })),
            ...ULQ_RES.map(p => ({ ...p, desc: p.type === 'Luz de la Luna' ? "Every 5th attack is a 70 Line that Burns and Bleeds." : p.desc })),
            { type: "Lanza del Relámpago", desc: "Every 30th attack also throws a spear. The spear explodes where it lands in an 80 Circle. Whatever it hits directly takes 65% of this unit's Damage, and everything else caught in the blast takes 20% of that." },
            { type: "Látigo", desc: "The first time an enemy leaves this unit's Range it is Confused for half a second and then Grabbed. This only happens once per enemy." }
        ]
    }
);

/* ================= GRIMMJOW (Christmas Event) =================
   Ulquiorra's opposite number, and he shares a surprising amount of his spine: the same Sonido
   dodge, a shorter-ranged Pesquisa, the same Transformation aura. Where Ulquiorra charges and
   waits, Grimmjow escalates: his attacks upgrade each other's statuses, every fifth and tenth
   swing is something bigger, and Desgarron is one minute of all of it at once. */

UNITS_DB.push(
    { id: 210, name: "Grimmjow", rarity: "Mythic", icon: "🐾", image: "img/units/mythic/grimmjow.png",
        tags: ["Bleach", "Arrancar", "Hollow", "Villain", "Male", "Christmas Event", "Limited"],
        stats: { dmg: 240, rng: 90, spa: 1.9 }, cost: 1400, aoe: "Cone", aoeVal: 55,
        noSummon: true, isEventUnit: true,
        statuses: [{ type: 'bleed' }],
        pesquisaRange: 0.25,
        passives: [
            { type: "Sonído", desc: "If this unit would be Stunned, it dodges instead, and for the next minute it attacks 20% faster. This can happen once every two minutes." },
            { type: "Weak Pesquisa", desc: "Enemies that come within a QUARTER of this unit's Range are Revealed, constantly, whether or not anything can see them." },
            { type: "\"Ichigo!!\"", desc: "While any Ichigo is in Range, both this unit and that Ichigo gain +30% Damage and attack 20% faster." }
        ],
        evolvesTo: "Grimmjow (Pantera)", evolutionCost: { Mythic: 5, Celestial: 2, jaw_mask: 1 }
    },
    { id: 211, name: "Grimmjow (Pantera)", rarity: "Mythic", icon: "🐈‍⬛", image: "img/units/mythic/grimmjow_pantera.png",
        tags: ["Bleach", "Arrancar", "Hollow", "Villain", "Male", "Christmas Event", "Limited", "Transformation", "Resurrección"],
        stats: { dmg: 170, rng: 120, spa: 1.3 }, cost: 2000, aoe: "Line", aoeVal: 55,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        pesquisaRange: 0.25,
        passives: [
            { type: "Sonído Mastery", desc: "If this unit would be Stunned, it dodges instead, and for the next minute it attacks 40% faster. This can happen once a minute." },
            { type: "Weak Pesquisa", desc: "Enemies that come within a QUARTER of this unit's Range are Revealed, constantly, whether or not anything can see them." },
            { type: "\"Ichigo!!\"", desc: "While any Ichigo is in Range, both this unit and that Ichigo gain +30% Damage and attack 20% faster." },
            { type: "[Grind]", desc: "This unit carries both the 'Transformation' tag and the 'Resurrección' tag. Every unit in Range with the Transformation tag deals +20% Damage, and every unit with the Resurrección tag deals +30%. This unit counts itself for both." },
            { type: "Claw It Out", desc: "While there is a Bleeding enemy in Range, this unit's attacks also inflict HEMORRHAGE. While there is a Hemorrhaging enemy in Range, they also inflict DIVINE BLEED. Its attacks already inflict Bleed, so it can set this up without any help." },
            { type: "Sonic Screech", desc: "Every 5th attack hits everything in Range, Stuns what it hits, and lands two extra times." },
            { type: "Garra de la Pantera", desc: "Every 10th attack also throws ten claws. Each one deals 20% of this unit's current Damage." },
            { type: "Desgarrón", desc: "MANUAL ABILITY (180s Cooldown): for the next sixty seconds this unit gains +50% Damage, attacks 20% faster, gains +30% Range, lands two extra hits per attack, breaks one more shield per hit, and its attacks additionally inflict Divine Bleed." }
        ]
    }
);

/* ================= ULTRON (Christmas Event) =================
   The first unit whose summons are a currency rather than a side effect. Nothing about the
   base form hints at it: he is a long-ranged Celestial who misses a quarter of his swings and
   hates the company he keeps. Unyeilding is where the economy opens up. */

UNITS_DB.push(
    { id: 212, name: "Ultron", rarity: "Celestial", icon: "🤖", image: "img/units/celestial/ultron.png",
        tags: ["Marvel", "Villain", "Machine", "Christmas Event", "Limited"],
        stats: { dmg: 420, rng: 300, spa: 2.4 }, cost: 2200, aoe: "Line", aoeVal: 35,
        noSummon: true, isEventUnit: true,
        statuses: [{ type: 'burn' }],
        passives: [
            { type: "A Broken Machine", desc: "This unit has a 25% chance to miss. A missed attack deals no damage and leaves this unit Stunned for 3s." },
            { type: "\"You're murderers.\"", desc: "Every 'Hero' tagged unit in Range loses 20% of its Damage." },
            { type: "\"All of you.\"", desc: "This unit gains +30% Damage for every 'Hero' tagged unit in Range." }
        ],
        evolvesTo: "Ultron (Unyeilding)", evolutionCost: { Celestial: 6, adamantium_mech: 1 }
    },
    { id: 213, name: "Ultron (Unyeilding)", rarity: "Celestial", icon: "⚙️", image: "img/units/celestial/ultron_unyeilding.png",
        tags: ["Marvel", "Villain", "Machine", "Christmas Event", "Limited"],
        stats: { dmg: 600, rng: 330, spa: 1.8 }, cost: 3200, aoe: "Line", aoeVal: 45,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'burn' }],
        reconBar: true,
        passives: [
            { type: "A Broken Machine", desc: "This unit has a 25% chance to miss. A missed attack deals no damage and leaves this unit Stunned for 3s." },
            { type: "\"You're all killers.\"", desc: "Every 'Hero' tagged unit in Range loses 20% of its Damage." },
            { type: "\"All of you.\"", desc: "This unit gains +30% Damage for every 'Hero' tagged unit in Range." },
            { type: "[Reconstruction]", desc: "This unit has a [Reconstruction] bar, from 0 to 100%. Filling it is how it earns the [MACHINES] its summons are bought with." },
            { type: "[MORE OF ME]", desc: "Every attack made inside this unit's Range adds +1% [Reconstruction]. Its own attacks count." },
            { type: "\"The more, the merrier.\"", desc: "When the [Reconstruction] bar fills it empties again and this unit gains 1 stack of [MACHINES]." },
            { type: "Recycling", desc: "Whenever a summon inside this unit's Range breaks, it gains +25% [Reconstruction]." },
            { type: "Hive Mind", desc: "A Stun landed on this unit is moved onto one of its summons in Range instead. With no summon to move it to, this unit takes it." },
            { type: "True Adamantium Shell", desc: "The first time this unit would be shattered or sold, it refuses. This works once per match." },
            { type: "Self Love", desc: "A debuff landed on this unit is 25% weaker for every summon in Range, and each of those summons is handed that 25%. With four summons standing with it, the debuff misses this unit entirely and lands on them." },
            { type: "\"Meant to be new\"", desc: "MANUAL ABILITY (MENU ABILITY): open the Machine menu and spend [MACHINES] on summons, then pick where each one goes inside this unit's Range. A Mechanical Husk costs 1, an Advanced Husk 3, a Splitting Husk 5, and a Machine Factory 20." },
            { type: "\"Meant to be beautiful.\"", desc: "This unit gains +10% Damage for every summon of its own in Range." }
        ]
    },

    /* --- the summons. Bought from the Machine menu, and they leave when Ultron does. --- */
    { id: 214, name: "Mechanical Husk", rarity: "Epic", icon: "🔧", image: "img/units/epic/mechanical_husk.png",
        tags: ["Marvel", "Machine", "Summon"],
        stats: { dmg: 18, rng: 70, spa: 2.6 }, cost: 0, aoe: "Circle", aoeVal: 20,
        isSummonOnly: true, isEvolved: true, noUpgrade: true,
        machineCost: 1, breaksAfter: 5,
        passives: [
            { type: "Mindless", desc: "This unit only attacks after another ally in Range has attacked, and it can never attack first. Its own SPA still has to be ready." },
            { type: "Overcrowding", desc: "This unit gains +5% Damage for every other Mechanical Husk in Range." },
            { type: "Worn Down", desc: "This unit breaks after 5 attacks." }
        ]
    },
    { id: 215, name: "Machine Factory", rarity: "Legendary", icon: "🏭", image: "img/units/legendary/machine_factory.png",
        tags: ["Marvel", "Machine", "Summon"],
        stats: { dmg: 0, rng: 110, spa: 999 }, cost: 0, aoe: "None", aoeVal: 0,
        isSummonOnly: true, isEvolved: true, noUpgrade: true, noAttack: true,
        machineCost: 20,
        passives: [
            { type: "[Manufacturing]", desc: "This unit has a [Manufacturing] bar, from 0 to 5. It never attacks and never defends itself." },
            { type: "Fabrication Demands", desc: "Every stack of [MACHINES] Ultron gains adds +1 to this unit's [Manufacturing] bar." },
            { type: "Self-Replication", desc: "At 5 [Manufacturing] the bar empties and this unit builds a Mechanical Husk somewhere in Ultron's Range." },
            { type: "Planned Obsolessence", desc: "This unit breaks after building 10 husks." }
        ]
    },
    { id: 216, name: "Advanced Husk", rarity: "Legendary", icon: "🛠️", image: "img/units/legendary/advanced_husk.png",
        tags: ["Marvel", "Machine", "Summon"],
        stats: { dmg: 60, rng: 95, spa: 2.3 }, cost: 0, aoe: "Circle", aoeVal: 30,
        isSummonOnly: true, isEvolved: true, noUpgrade: true,
        machineCost: 3, breaksAfter: 10,
        passives: [
            { type: "Mindless", desc: "This unit only attacks after another ally in Range has attacked, and it can never attack first. Its own SPA still has to be ready." },
            { type: "Swarm Tactics", desc: "This unit gains +10% Damage for every other Advanced Husk in Range." },
            { type: "Quick To Break", desc: "This unit breaks after 10 attacks." },
            { type: "Advanced Armor", desc: "Stuns landed on this unit are 10% shorter and every other debuff is 10% weaker." }
        ]
    },
    { id: 217, name: "Splitting Husk", rarity: "Mythic", icon: "⚡", image: "img/units/mythic/splitting_husk.png",
        tags: ["Marvel", "Machine", "Summon"],
        stats: { dmg: 140, rng: 105, spa: 2.2 }, cost: 0, aoe: "Circle", aoeVal: 30,
        isSummonOnly: true, isEvolved: true, noUpgrade: true,
        machineCost: 5, breaksAfter: 10,
        passives: [
            { type: "Mindless", desc: "This unit only attacks after another ally in Range has attacked, and it can never attack first. Its own SPA still has to be ready." },
            { type: "Swarm Tactics", desc: "This unit gains +10% Damage for every other Splitting Husk in Range." },
            { type: "Quick To Break", desc: "This unit breaks after 10 attacks." },
            { type: "Advanced Armor", desc: "Stuns landed on this unit are 10% shorter and every other debuff is 10% weaker." },
            { type: "Living Wires", desc: "When this unit breaks it summons 3 Mechanical Husks in Range." }
        ]
    }
);

/* ================= JUNPEI (Christmas Event) =================
   He misses one swing in ten and is better for it, and every poisoned thing that dies beside him
   adds another hit to his attack. Shattering him is not the end of him. */

UNITS_DB.push(
    { id: 218, name: "Junpei", rarity: "Legendary", icon: "🪼", image: "img/units/legendary/junpei.png",
        tags: ["Jujutsu Kaisen", "Human", "Male", "Innocent", "Christmas Event", "Limited"],
        stats: { dmg: 73, rng: 125, spa: 1.7 }, cost: 900, aoe: "Line", aoeVal: 30,
        noSummon: true, isEventUnit: true,
        statuses: [{ type: 'poison' }],
        baseMultiHit: 1,
        passives: [
            { type: "Forcefully Obtained Cursed Technique", desc: "This unit has a 10% chance to miss. A missed attack deals no damage, and the next attack it lands also inflicts Decay." },
            { type: "Jellyfish Tendrils", desc: "Every attack lands one extra hit, so it strikes twice, and its Damage is split evenly between the hits. Whenever an enemy dies in Range carrying Poison or Decay, this unit gains another hit for the rest of the match, which spreads the same Damage over more hits (and more Poison)." },
            { type: "Could Be Friends", desc: "Every 'Sorcerer' and 'Cursed Spirit' unit in Range gains +5% Damage for each hit this unit's attack lands." },
            { type: "Betrayal", desc: "When this unit is shattered it leaves Junpei (Transfigured) standing where it was." }
        ]
    },
    { id: 219, name: "Junpei (Transfigured)", rarity: "Legendary", icon: "🧟", image: "img/units/legendary/junpei_transfigured.png",
        tags: ["Jujutsu Kaisen", "Cursed Spirit", "Male", "Christmas Event", "Limited"],
        stats: { dmg: 150, rng: 110, spa: 2.4 }, cost: 0, aoe: "Line", aoeVal: 60,
        /* Deliberately NOT isSummonOnly: a summon vanishes with its summoner, and his summoner is
           the Junpei who just shattered to make him. Same reasoning as the Pile of Fluff. */
        noSummon: true, isEventUnit: true, isEvolved: true, noUpgrade: true,
        breaksAfter: 10, breakLabel: "NOT MADE TO LIVE",
        passives: [
            { type: "No Longer Human", desc: "This unit cannot be buffed or debuffed by anything, and every Stun landed on it lasts twice as long." },
            { type: "Not Made To Live", desc: "This unit dies after 10 attacks. When it does, every 'Cursed Spirit' unit on the field permanently gains +50% Damage, and a Mahito gains +100% instead." }
        ]
    }
);

/* ================= ALUCARD (Christmas Event) =================
   Secret, the first of them. He cannot be buffed, cannot be upgraded and shatters rather than
   being sold, and Restriction Level Zero is the one switch that suspends all three. */

UNITS_DB.push(
    { id: 220, name: "Alucard", rarity: "Secret", icon: "🦇", image: "img/units/secret/alucard.png",
        tags: ["Hellsing", "Vampire", "Male", "Christmas Event", "Limited"],
        stats: { dmg: 1275, rng: 330, spa: 2.6 }, cost: 3800, aoe: "Line", aoeVal: 55,
        noSummon: true, isEventUnit: true,
        statuses: [{ type: 'bleed' }],
        gearSets: [
            { name: "\"The Jackal\"", unlockLv: 0, aoe: "Line", aoeVal: 55,
              addStatuses: [{ type: 'antiheal', duration: 3 }] },
            { name: "\"Hellsing ARMS .454 Casull\"", unlockLv: 0, aoe: "Line", aoeVal: 80,
              dmgMult: 1.50, spaMult: 1.30, addStatuses: [{ type: 'hemorrhage' }] },
            { name: "Bare Vampirism", unlockLv: 0, aoe: "Circle", aoeVal: 70,
              dmgMult: 0.70, spaMult: 0.60, forcesBoons: true }
        ],
        passives: [
            { type: "Hellsing Corp's Arsenal", desc: "MANUAL ABILITY (15s Cooldown): open the armoury and swap weapon. The Jackal is a 55 Line that applies Anti-Healing for 3s. The .454 Casull is an 80 Line for +50% Damage that attacks 30% slower and applies Hemorrhage. Bare Vampirism is a 70 Circle for 30% less Damage that attacks 40% faster and keeps Vampiric Boons switched on." },
            { type: "Restriction Level Three", desc: "Nothing outside this unit can buff it." },
            { type: "Restriction Level Two", desc: "This unit cannot be upgraded by external means: nothing else can raise or lower its level. Upgrading it yourself works as normal." },
            { type: "Restriction Level One", desc: "Selling this unit shatters it instead." },
            { type: "Vampiric Boons", desc: "While 20 or more Bleeding enemies are in Range, [Blood Frenzy] switches on and this unit gains +2.5% Damage for every enemy in Range." },
            { type: "[Blood Frenzy]", desc: "While it is running this unit attacks 30% faster, its attacks apply no statuses at all, every attack detonates Bleed, Hemorrhage and Divine Bleed on what it hits, and every ally in Range attacks 20% faster." }
        ],
        evolvesTo: "Alucard (Level Zero)", evolutionCost: { Celestial: 8, restriction_seal: 1 }
    },
    { id: 221, name: "Alucard (Level Zero)", rarity: "Secret", icon: "🩸", image: "img/units/secret/alucard_level_zero.png",
        tags: ["Hellsing", "Vampire", "Male", "Christmas Event", "Limited"],
        stats: { dmg: 1800, rng: 360, spa: 2.2 }, cost: 5200, aoe: "Line", aoeVal: 55,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        soulBar: true,
        gearSets: [
            { name: "\"The Jackal\"", unlockLv: 0, aoe: "Line", aoeVal: 55,
              addStatuses: [{ type: 'antiheal', duration: 3 }] },
            { name: "\"Hellsing ARMS .454 Casull\"", unlockLv: 0, aoe: "Line", aoeVal: 80,
              dmgMult: 1.50, spaMult: 1.30, addStatuses: [{ type: 'hemorrhage' }] },
            { name: "Bare Vampirism", unlockLv: 0, aoe: "Circle", aoeVal: 70,
              dmgMult: 0.70, spaMult: 0.60, forcesBoons: true }
        ],
        passives: [
            { type: "Hellsing Corp's Arsenal", desc: "MANUAL ABILITY (15s Cooldown): open the armoury and swap weapon. The Jackal is a 55 Line that applies Anti-Healing for 3s. The .454 Casull is an 80 Line for +50% Damage that attacks 30% slower and applies Hemorrhage. Bare Vampirism is a 70 Circle for 30% less Damage that attacks 40% faster and keeps Vampiric Boons switched on." },
            { type: "Restriction Level Three", desc: "Nothing outside this unit can buff it. Restriction Level Zero suspends this." },
            { type: "Restriction Level Two", desc: "This unit cannot be upgraded by external means: nothing else can raise or lower its level. Upgrading it yourself works as normal. Restriction Level Zero suspends this." },
            { type: "Restriction Level One", desc: "Selling this unit shatters it instead. Restriction Level Zero suspends this." },
            { type: "Vampiric Boons", desc: "While 20 or more Bleeding enemies are in Range, [Blood Frenzy] switches on and this unit gains +2.5% Damage for every enemy in Range." },
            { type: "[Blood Frenzy]", desc: "While it is running this unit attacks 30% faster, its attacks apply no statuses at all, every attack detonates Bleed, Hemorrhage and Divine Bleed on what it hits, and every ally in Range attacks 20% faster." },
            { type: "Soul Absorption", desc: "This unit has a [SOUL] bar that runs to 3,424,867. Every enemy it kills itself fills it." },
            { type: "Restriction Level Zero", desc: "MANUAL ABILITY (TOGGLE ABILITY) (5s Cooldown): while it is running, every other Restriction Level and The Bird of Hermes are switched off, this unit cannot be sold and comes straight back if it is shattered, and every boost other units hand to allies in Range is taken by this unit instead. It does not take boosts this unit gave out, boosts a summon gives its summoner, or boosts a unit gives itself." },
            { type: "Worthy Sacrifice", desc: "Every unit sold or shattered in Range adds 20,000 to the [SOUL] bar." },
            { type: "[SOUL] Army", desc: "Entering Restriction Level Zero with a quarter of the [SOUL] bar or more sends souls up the track, 25 a second, each carrying 1% of this unit's Damage as health." },
            { type: "\"The Bird of Hermes is my name.\"", desc: "This unit has a 55% chance not to attack. When it holds back, the next attack hits everything in Range and sets off [\"Eating my wings to make me tame.\"]." },
            { type: "[\"Eating my wings to make me tame.\"]", desc: "Every minute this unit goes without using Restriction Level Zero doubles what each kill pays into the [SOUL] bar. Using it puts that back to normal." },
            { type: "Overloaded", desc: "Filling the [SOUL] bar switches Restriction Level Zero on by itself." }
        ]
    }
);

/* ================= ICHIGO (VASTOLORDE) and the CLASH =================
   The Hollow-path passives are written out here rather than referenced, because the Ascender
   only gets them by buying a path and this unit simply has them. */

UNITS_DB.push(
    { id: 236, name: "Ichigo (Vastolorde)", rarity: "Celestial", icon: "👹", image: "img/units/celestial/ichigo_vastolorde.png",
        tags: ["Bleach", "Hollow", "Main Character", "Male", "Christmas Event", "Limited"],
        stats: { dmg: 700, rng: 300, spa: 2.5 }, cost: 2800, aoe: "Cone", aoeVal: 50,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        ceroCharger: true,
        passives: [
            { type: "The Mask", desc: "If an attack does not kill its target, this unit permanently gains +10% Damage (up to +300%) and immediately follows up on that enemy." },
            { type: "The King and His Horse", desc: "+50% Damage for every unit in range whose Damage is lower than this unit's. Whenever a unit in range overtakes this unit's Damage, gain a further +300% Damage. Stacks." },
            { type: "Instinct", desc: "50% chance to hold fire on an SPA cycle. When it does, the next attack gains +(100 × SPA)% Damage." },
            { type: "Cero Oscuras", desc: "When an enemy leaves this unit's range, it gains +50 Range for one shot and fires a Line AOE at that enemy for 600% Damage." },
            { type: "Cero Charge", desc: "MANUAL ABILITY (TOGGLE ABILITY): this unit Stuns itself and stops attacking, gaining +5% Damage every second it holds. Let go under 10 seconds and the next attack is a CERO, an 80 Line that Stuns and leaves Vulnerable. Let go at 10 seconds or more and it is a FULL CHARGED CERO, a 95 Cone that adds Black Flames. If an Ulquiorra is charging at the same moment, both fire and the two of them become Ichigo VS Ulquiorra (Clash)." }
        ]
    },
    { id: 237, name: "Ichigo VS Ulquiorra (Clash)", rarity: "Celestial", icon: "⚔️", image: "img/units/celestial/ichigo_vs_ulquiorra.png",
        tags: ["Bleach", "Hollow", "Arrancar", "Fusion", "Male"],
        stats: { dmg: 850, rng: 310, spa: 3.4 }, cost: 0, aoe: "Full", aoeVal: 0,
        isEvolved: true, noSummon: true,
        clashVU: true, huntBar: true,
        passives: [
            { type: "Trading Blows", desc: "This unit swaps which of the two is attacking every attack, between [Ichigo] and [Ulquiorra]. Half its passives only work in one of those states." },
            { type: "Ulquiorra's Reiatsu", desc: "[Ulquiorra] state only. Its attacks Stun for 2s and Burn." },
            { type: "Ichigo's Reiatsu", desc: "[Ichigo] state only. Its attacks Bleed and Hemorrhage." },
            { type: "Lanza del Relámpago", desc: "[Ulquiorra] state only. Throws a spear that bursts in an 80 Circle. What it hits takes 65% of this unit's Damage, and everything else in the blast takes 20% of that." },
            { type: "Hollow Getsuga", desc: "[Ichigo] state only. Its attacks also Slow and leave Black Flames, and hit 35% harder." },
            { type: "Enhanced Regeneration", desc: "[Ulquiorra] state only. Debuffs on this unit are 25% weaker and Stuns on it are 25% shorter." },
            { type: "Feral Instincts", desc: "[Ichigo] state only. Being Stunned or debuffed is worth +50% Damage and +50% Range for the next three attacks. It stacks." },
            { type: "'What Are You?'", desc: "[Ulquiorra] state only. With an ally within a quarter of its Range it attacks 20% faster and [CONFLICT] is held open." },
            { type: "'Ore ga mamoru...!'", desc: "[Ichigo] state only. With an ally within a quarter of its Range it gains +30% Damage while in [Ichigo] state, and [CONFLICT] is held open." },
            { type: "[CONFLICT]", desc: "While this is open, Ichigo is swinging at Ulquiorra rather than at the enemy. Every attack has a 10% chance to land on him instead, which deals double Damage to every enemy in Range and adds 1 to [HUNT]." },
            { type: "[HUNT]", desc: "A bar from 1 to 10, filled by [CONFLICT] landing. Filling it sets off [END IT]." },
            { type: "[END IT]", desc: "This unit shatters and Ichigo (Vastolorde) takes its place, carrying both of their Traits, Pets and Equipment, and this unit's boosts, obtained passives and tags. For each stat it keeps whichever is better: the higher Damage, the higher Range, the lower SPA." }
        ]
    }
);

/* ================= MAI (Christmas Event) ================= */

UNITS_DB.push(
    { id: 234, name: "Mai (Mournful)", rarity: "Legendary", icon: "🥀", image: "img/units/legendary/mai_mournful.png",
        tags: ["Jujutsu Kaisen", "Sorcerer", "Female", "Christmas Event", "Limited"],
        stats: { dmg: 70, rng: 170, spa: 3.2 }, cost: 700, aoe: "Line", aoeVal: 20,
        noSummon: true, isEventUnit: true, isEvolved: true,
        passives: [
            { type: "Terrible Construction", desc: "Every 7th attack deals 1.5x Damage. The other six do not." },
            { type: "\"Maki? Maki!\"", desc: "Any Maki placed in Range is shattered where she stands, and this unit gains +50% Damage for the rest of the match. It stacks." }
        ],
        evolvesTo: "Mai (Fully Realized Restriction)", evolutionCost: { Legendary: 6, Mythic: 2, fading_bullet: 1 }
    },
    { id: 235, name: "Mai (Fully Realized Restriction)", rarity: "Mythic", icon: "🔫", image: "img/units/mythic/mai_fully_realized.png",
        tags: ["Jujutsu Kaisen", "Sorcerer", "Female", "Christmas Event", "Limited"],
        stats: { dmg: 300, rng: 255, spa: 2.3 }, cost: 1600, aoe: "Line", aoeVal: 30,
        critChance: 0.20, critDamage: 1.45,
        noSummon: true, isEventUnit: true, isEvolved: true,
        maiArsenal: true,
        passives: [
            { type: "Fully Realized Construction", desc: "Every attack is a different gun, in order. The 7th Bullet is a 30 Line for +50% Damage that Hemorrhages. The Machine Gun is a 50 Cone for half Damage at five times the rate, and it lasts 15 attacks. The Assault Rifle Surrounding is a 70 Circle with +50% Range. The P90 Cover is a 90 Cone that Bleeds for two attacks. The Stun Grenade hits everything in Range for a 3s Stun. The Railcannon is a 15 Line for +80% Damage that breaks every shield and leaves Divine Bleed." },
            { type: "'Destroy Everything'", desc: "This unit has a 20% Critical Chance and 145% Critical Damage of its own." },
            { type: "Unreleased Restriction", desc: "Every boost from outside this unit is twice as large, and so is every debuff." },
            { type: "Discombobulation", desc: "Enemies within 15% of this unit's Range are Confused for 2s instead of being Stunned, whether or not anything was going to Stun them." },
            { type: "Metal Arms", desc: "Every Stun landed on this unit is either half as long or half again as long, decided at random." },
            { type: "Thermal Scopes", desc: "This unit sees hidden and camouflaged enemies within 75% of its Range." },
            { type: "Mai's Arsenal", desc: "MANUAL ABILITY (MENU ABILITY): pick one gun and keep it for the next 60 seconds instead of rotating." }
        ]
    }
);

/* ================= THE AINZ LINE (Christmas Event) ================= */

UNITS_DB.push(
    { id: 231, name: "Lone Skeleton", rarity: "Secret", icon: "☠️", image: "img/units/secret/lone_skeleton.png",
        tags: ["Overlord", "Undead", "Christmas Event", "Limited"],
        stats: { dmg: 0, rng: 120, spa: 999 }, cost: 3500, aoe: "None", aoeVal: 0,
        noSummon: true, isEventUnit: true, noAttack: true,
        passives: [
            { type: "Emotionless", desc: "Any boost handed to this unit is passed straight on to the nearest ally." },
            { type: "Alone", desc: "If another unit comes within a quarter of this unit's Range, it slowly walks away from them." }
        ],
        evolvesTo: ["Ainz (Momon)", "Ainz (Overlord)"],
        /* A branch evolution is priced per branch (evolutionCosts), not with one shared
           evolutionCost: openEvolutionChoiceModal indexes into this array. */
        evolutionCosts: [{ Celestial: 8, staff_of_ainz: 1 }, { Celestial: 8, staff_of_ainz: 1 }]
    },
    { id: 232, name: "Ainz (Momon)", rarity: "Secret", icon: "⚔️", image: "img/units/secret/ainz_momon.png",
        tags: ["Overlord", "Undead", "Hero", "Christmas Event", "Limited"],
        stats: { dmg: 2025, rng: 345, spa: 5.0 }, cost: 4600, aoe: "Cone", aoeVal: 50,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        baseMultiHit: 1, hitShare: 0.50,
        passives: [
            { type: "Adamantite Rank Warrior", desc: "Every boost to this unit's Damage, from anywhere at all, is 25% larger." },
            { type: "Dual Greatswords", desc: "Every attack lands twice, each hit for 50% of this unit's Damage." },
            { type: "Transmutation Spell: Perfect Warrior", desc: "Range boosts past +100% stop raising Range and raise Damage instead. Adamantite Rank Warrior enlarges what comes across." },
            { type: "Nullification: Stun", desc: "A Stun landed on this unit is moved to a nearby ally. With no ally in Range it is moved onto every enemy in Range instead. Once every two minutes." },
            { type: "Reversal: Debuff", desc: "A debuff landed on this unit arrives as a buff of a quarter its size on the same stat. Adamantite Rank Warrior enlarges that too." },
            { type: "Enchanted Armor: Revenge", desc: "A Stun that does land, while Nullification is still recharging, pays +5% Damage for every second it holds, for 5 seconds. It stacks and each new Stun refreshes it." },
            { type: "[Spell Cancel: [Perfect Warrior]]", desc: "MANUAL ABILITY (180s Cooldown): this unit drops the warrior and becomes Ainz (Overlord)." }
        ]
    },
    { id: 233, name: "Ainz (Overlord)", rarity: "Secret", icon: "💀", image: "img/units/secret/ainz_overlord.png",
        tags: ["Overlord", "Undead", "Villain", "Christmas Event", "Limited"],
        stats: { dmg: 1725, rng: 390, spa: 4.2 }, cost: 5000, aoe: "Circle", aoeVal: 65,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'decay' }],
        manaBar: true,
        passives: [
            { type: "Overlord: Despair Aura", desc: "Every ally in Range with less Damage than this unit attacks 25% slower, or 50% slower if their SPA is more than five seconds adrift of its own." },
            { type: "Nullification: Emotions", desc: "MANUAL ABILITY (TOGGLE ABILITY): while it is on, every boost handed to this unit becomes [MANA] instead, one point a second for each percent it was worth." },
            { type: "[MANA] Points", desc: "This unit has a [MANA] bar starting at 1,000. It always refills at 1.5% of its maximum a second, and at 5% a second instead after three seconds without attacking." },
            { type: "Preparation Boosting", desc: "MANUAL ABILITY (TOGGLE ABILITY): drains 10% of maximum [MANA] a second. Every 100 drained is +7.5% Damage for 35 seconds, stacking, and each new stack refreshes them all." },
            { type: "Arcane Growth", desc: "Every enemy that dies Decaying in Range raises maximum [MANA] by 25." },
            { type: "[OVERLORD SPELLS]", desc: "MANUAL ABILITY (MENU ABILITY): the spell book. The low spells are open from the start, the high spells once maximum [MANA] reaches 5,000, and the world spells at 10,000. A world spell takes its cost off the maximum as well as the bar." }
        ]
    }
);

/* ================= KUROURUSHI (Christmas Event) ================= */

UNITS_DB.push(
    { id: 228, name: "Kurourushi", rarity: "Mythic", icon: "🪳", image: "img/units/mythic/kurourushi.png",
        tags: ["Jujutsu Kaisen", "Cursed Spirit", "Christmas Event", "Limited"],
        stats: { dmg: 230, rng: 215, spa: 2.6 }, cost: 1400, aoe: "Circle", aoeVal: 45,
        noSummon: true, isEventUnit: true,
        statuses: [{ type: 'infestation' }],
        swarmingBar: true,
        passives: [
            { type: "[SWARMING]", desc: "This unit has a [SWARMING] bar, from 0 to 100%." },
            { type: "\"I LOVE THE TASTE OF IRON!!\"", desc: "Every allied tower sold or shattered in Range adds +20% to the [SWARMING] bar." },
            { type: "CONSUME", desc: "MANUAL ABILITY (30s Cooldown): pick an enemy anywhere on the map. If this unit's Damage is higher than what that enemy has left, it is eaten on the spot, and both \"I LOVE THE TASTE OF IRON!!\" and [Swarm Growth] fire without needing their own reasons." },
            { type: "[Swarm Growth]", desc: "Every time the [SWARMING] bar fills it empties again and this unit gains one [GROWTH] stack." },
            { type: "[GROWTH]", desc: "A count with no ceiling. This unit grows 5% larger per stack, and stops looking any bigger past three times its size, though the count carries on." }
        ],
        evolvesTo: "Kurourushi (Parthenogenesis)", evolutionCost: { Mythic: 6, Celestial: 2, roach_egg: 1 }
    },
    { id: 229, name: "Kurourushi (Parthenogenesis)", rarity: "Mythic", icon: "🥚", image: "img/units/mythic/kurourushi_parthenogenesis.png",
        tags: ["Jujutsu Kaisen", "Cursed Spirit", "Christmas Event", "Limited"],
        stats: { dmg: 300, rng: 250, spa: 2.2 }, cost: 2200, aoe: "Circle", aoeVal: 70,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'infestation' }],
        swarmingBar: true, eatsAllies: true,
        passives: [
            { type: "[SWARMING]", desc: "This unit has a [SWARMING] bar, from 0 to 100%." },
            { type: "\"I LOVE THE TASTE OF IRON!!\"", desc: "Every allied tower sold or shattered in Range adds +20% to the [SWARMING] bar." },
            { type: "CONSUME", desc: "MANUAL ABILITY (30s Cooldown): pick an enemy anywhere on the map. If this unit's Damage is higher than what that enemy has left, it is eaten on the spot, and both \"I LOVE THE TASTE OF IRON!!\" and [Swarm Growth] fire without needing their own reasons. Pick an ALLY with less Damage than this unit and it eats that instead, shattering it and taking its Equipment, Pet, Trait and Damage." },
            { type: "[Swarm Growth]", desc: "Every time the [SWARMING] bar fills it empties again and this unit gains one [GROWTH] stack." },
            { type: "[GROWTH]", desc: "A count with no ceiling. This unit grows 5% larger per stack, and stops looking any bigger past three times its size, though the count carries on." },
            { type: "[Insect Boons]", desc: "Every [Infestation Hatching] on an enemy in Range adds +10% to the [SWARMING] bar." },
            { type: "[Blattokinesis]", desc: "MANUAL ABILITY (TOGGLE ABILITY): while it is on this unit stops attacking and builds Cockroach Swarms instead, up to three at a time. Each one costs 10 [GROWTH] stacks." },
            { type: "Heavy Handed", desc: "This unit gains +3% Damage per [GROWTH] stack." },
            { type: "[PARTHENOGENISIS]", desc: "MANUAL ABILITY (180s Cooldown), hidden until this unit has 30 [GROWTH] stacks: it stops attacking for 15 seconds and then splits. The copy has no abilities of its own and shares every upgrade, passive and bar, and it does whatever this unit does. Its Damage is 65% of whatever made it, so a copy of a copy is weaker again." }
        ]
    },
    { id: 230, name: "Cockroach Swarm", rarity: "Legendary", icon: "🐜", image: "img/units/legendary/cockroach_swarm.png",
        tags: ["Jujutsu Kaisen", "Cursed Spirit", "Summon"],
        stats: { dmg: 60, rng: 90, spa: 4.5 }, cost: 0, aoe: "Full", aoeVal: 0,
        isSummonOnly: true, isEvolved: true, noUpgrade: true,
        statuses: [{ type: 'infestation' }],
        baseMultiHit: 4, hitShare: 0.20,
        breaksAfter: 10, breakLabel: "DISPERSE",
        syncsToSummoner: true,
        passives: [
            { type: "Cursed Energy Enhanced", desc: "Nothing can Stun this unit." },
            { type: "[Swarming, Swarming]", desc: "Every attack lands five times, each hit for 20% of this unit's Damage." },
            { type: "[Blinding, Blinding]", desc: "Any enemy in Range that goes through an [Infestation Hatching] is Stunned for half a second." },
            { type: "Control", desc: "This unit's upgrades are whatever its summoner's are." },
            { type: "Disperse", desc: "This unit breaks after 10 attacks." }
        ]
    }
);

/* ================= CHROLLO LUCILFER (Christmas Event) ================= */

UNITS_DB.push(
    { id: 226, name: "Chrollo Lucilfer", rarity: "Mythic", icon: "📖", image: "img/units/mythic/chrollo.png",
        tags: ["Hunter x Hunter", "Human", "Villain", "Male", "Christmas Event", "Limited"],
        stats: { dmg: 290, rng: 215, spa: 2.2 }, cost: 1500, aoe: "Circle", aoeVal: 30,
        noSummon: true, isEventUnit: true,
        copiesNearest: true,
        passives: [
            { type: "Learn From The Best", desc: "This unit has no attack of its own. It takes the AOE shape, the AOE size and the statuses of whichever ally is nearest, and a line is drawn to whoever that is. With no ally that attacks, it becomes a mediocre farm instead, and standing near a real farm it earns whatever that farm earns." },
            { type: "Strategic Reposition", desc: "MANUAL ABILITY (30s Cooldown): pick a spot and this unit walks there quickly. Learn From The Best picks a new ally when it arrives." }
        ],
        evolvesTo: "Chrollo (Bandit's Secret)", evolutionCost: { Mythic: 6, Celestial: 2, bandits_secret: 1 }
    },
    { id: 227, name: "Chrollo (Bandit's Secret)", rarity: "Celestial", icon: "🕮", image: "img/units/celestial/chrollo_bandits_secret.png",
        tags: ["Hunter x Hunter", "Human", "Villain", "Male", "Christmas Event", "Limited"],
        stats: { dmg: 620, rng: 300, spa: 1.8 }, cost: 2900, aoe: "Circle", aoeVal: 30,
        noSummon: true, isEventUnit: true, isEvolved: true,
        copiesNearest: true, stealsPassives: true,
        passives: [
            { type: "Learn From The Best", desc: "This unit has no attack of its own. It takes the AOE shape, the AOE size and the statuses of whichever ally is nearest, and a line is drawn to whoever that is. With no ally that attacks, it becomes a mediocre farm instead, and standing near a real farm it earns whatever that farm earns." },
            { type: "Strategic Reposition", desc: "MANUAL ABILITY (30s Cooldown): pick a spot and this unit walks there quickly. Learn From The Best picks a new ally when it arrives." },
            { type: "[Bandit's Secret]", desc: "Watch one ally long enough and this unit keeps what it had. The ally must be the one Learn From The Best is pointed at for the whole time, must be carrying obtained passives or tags, must kill 50 enemies while carrying them, and must not be Stunned at any point. Changing target, or that ally being Stunned, starts the count again. Succeed and a page for that unit appears in [STUDY]." },
            { type: "[STUDY]", desc: "MANUAL ABILITY (MENU ABILITY): open the book. Every unit this one has finished studying has a page, listing the obtained passives and tags it had at the time. Turning to a page gives this unit all of them. The page in use is shown on the unit panel." }
        ]
    }
);

/* ================= TOORU (Christmas Event) ================= */

UNITS_DB.push(
    { id: 224, name: "Tooru", rarity: "Celestial", icon: "🪨", image: "img/units/celestial/tooru.png",
        tags: ["JoJo", "Stand User", "Villain", "Male", "Christmas Event", "Limited"],
        stats: { dmg: 120, rng: 260, spa: 7.0 }, cost: 2600, aoe: "Circle", aoeVal: 30,
        noSummon: true, isEventUnit: true,
        passives: [
            { type: "\"That's the wonder...\"", desc: "On placement this unit summons Wonder of U." },
            { type: "\"Wonder of you.\"", desc: "MANUAL ABILITY (20s Cooldown): Pilot Stand. Pick a new spot and Wonder of U moves there." },
            { type: "Locacaca Dealer", desc: "MANUAL ABILITY (60s Cooldown): pick a unit. One of its stats goes up by 50% and a different one goes down by 50%, chosen at random. It stacks." },
            { type: "Rock Human", desc: "Statuses and debuffs do not land on this unit. Each time one is turned away, this unit and Wonder of U both stop attacking for 10 seconds." }
        ]
    },
    { id: 225, name: "Wonder of U", rarity: "Celestial", icon: "🌀", image: "img/units/celestial/wonder_of_u.png",
        tags: ["JoJo", "Stand", "Summon"],
        stats: { dmg: 600, rng: 280, spa: 2.5 }, cost: 0, aoe: "None", aoeVal: 0,
        isSummonOnly: true, isEvolved: true, noUpgrade: true, noAttack: true,
        passives: [
            { type: "The Forces of Calamity", desc: "This unit never attacks. On every SPA tick it drops a calamity somewhere on the track inside its Range, and each one is spent after three enemies have walked into it. A calamity is a Plane Door (Bleed), a Speeding Car (Hemorrhage), a Landmine (sets off every damage-over-time on what it catches), a Banana Peel (Confused), a Lightning Bolt (Stun) or a Solar Flare (Blinded and Burn)." },
            { type: "Do Do Do, De Da Da Da", desc: "The first time this unit drops a Plane Door, a Speeding Car or a Solar Flare, it also drops this. It applies Poison, it never wears out, and only a passive can clear it. Only one can exist at a time." },
            { type: "Ob-La-Di, Ob-La-Da", desc: "A Plane Door has a 50% chance to come out as this instead. It applies Divine Bleed, it never wears out, and only a passive can clear it. Only one can exist at a time." },
            { type: "The Shifting Tides of Calamity", desc: "Being moved by Pilot Stand clears every calamity this unit has on the field, and the next SPA tick puts all of them back down at once." }
        ]
    }
);

/* ================= CID KAGENOU (Christmas Event) ================= */

UNITS_DB.push(
    { id: 222, name: "Cid Kagenou", rarity: "Secret", icon: "🌑", image: "img/units/secret/cid.png",
        tags: ["Eminence", "Human", "Male", "Christmas Event", "Limited"],
        stats: { dmg: 1500, rng: 340, spa: 5.5 }, cost: 3900, aoe: "Cone", aoeVal: 95,
        noSummon: true, isEventUnit: true,
        statuses: [{ type: 'bleed' }],
        passives: [
            { type: "\"He who lurks in the shadows in order to hunt the shadows.\"", desc: "This unit only attacks when something has already gone wrong for the enemy. It needs a Stunned enemy in Range, one that is Slowed or otherwise held, or a status that has just run out. Its SPA still has to be ready." },
            { type: "\"Is this going to take long?\"", desc: "If this unit has not attacked for 10 seconds it gives up waiting and swings at everything in Range." },
            { type: "\"There is no road to almightiness for those using borrowed strength.\"", desc: "No boost another unit hands this one ever lands. It is refused and sent back to whoever offered it. Boosts this unit gives itself still work." },
            { type: "\"Once you decide where you're standing is the peak, you stop moving.\"", desc: "While any ally in Range has more Damage than this unit, it stops attacking and gains +10% Damage every second until it has passed them." }
        ],
        evolvesTo: "Cid Kagenou (ATOMIC)", evolutionCost: { Celestial: 8, black_slime: 1 }
    },
    { id: 223, name: "Cid Kagenou (ATOMIC)", rarity: "Secret", icon: "☢️", image: "img/units/secret/cid_atomic.png",
        tags: ["Eminence", "Human", "Male", "Christmas Event", "Limited"],
        stats: { dmg: 2100, rng: 395, spa: 4.5 }, cost: 5400, aoe: "Cone", aoeVal: 105,
        noSummon: true, isEventUnit: true, isEvolved: true,
        statuses: [{ type: 'bleed' }],
        atomizedBar: true,
        passives: [
            { type: "\"He who lurks in the shadows in order to hunt the shadows.\"", desc: "This unit only attacks when something has already gone wrong for the enemy. It needs a Stunned enemy in Range, one that is Slowed or otherwise held, or a status that has just run out. Its SPA still has to be ready." },
            { type: "\"Is this going to take long?\"", desc: "If this unit has not attacked for 10 seconds it gives up waiting and swings at everything in Range." },
            { type: "\"There is no road to almightiness for those using borrowed strength.\"", desc: "No boost another unit hands this one ever lands. It is refused and sent back to whoever offered it. Boosts this unit gives itself still work." },
            { type: "\"Once you decide where you're standing is the peak, you stop moving.\"", desc: "While any ally in Range has more Damage than this unit, it stops attacking and gains +10% Damage every second until it has passed them." },
            { type: "Dramatic Effect", desc: "While this unit is charging an ability, every enemy on the map is Stunned and every ally stops where it is until the ability goes off." },
            { type: "Plot Device: \"The Eminence\"", desc: "Enemies within a QUARTER of this unit's Range are slowed by 25%. Allies standing that close attack 75% slower." },
            { type: "[ATOMIZED]", desc: "This unit has an [ATOMIZED] bar that runs to 1,000,000. It is what the ATOMIC variants are paid for with." },
            { type: "\"Let the true meaning of Almighty be carved into your soul.\"", desc: "A kill of this unit's own adds 1,000 to the [ATOMIZED] bar. An enemy dying in Range to anything else adds 500." },
            { type: "\"After years upon years of training, I arrived at a single solution.\"", desc: "This unit generates 2.5% of the [ATOMIZED] bar every second while it is not attacking, and nothing for 2.5 seconds after a swing." },
            { type: "\"If I don't want to be vaporized in a nuclear explosion... I must become nuclear myself.\"", desc: "This unit cannot be Stunned. A Stun landed on it becomes 10,000 [ATOMIZED] for every second it would have lasted." },
            { type: "\"This is... my Almighty power.\"", desc: "This unit attacks 20% slower for every enemy in its Range." },
            { type: "\"ATOMIC!\"", desc: "MANUAL ABILITY (MENU ABILITY): spend the [ATOMIZED] bar. Each variant charges first, then hits everything in Range for this unit's Damage multiplied by its SPA, divided between everything standing in Range. Survivors are left Atomized, and the ground within 15% of its Range stays Irradiated for 90 seconds." },
            { type: "Final Bow", desc: "If this unit is standing in an Irradiated zone, or has just been shattered, it comes back and moves itself somewhere else in Range that is off the track." }
        ]
    }
);

const HALLOWEEN_CAPSULE = {
    candy: { chance: 0.50, min: 50, max: 500, skew: 2.5 },
    pet:   { chance: 0.35, pool: ['zero'] },   // PETS_DB ids (Zero, Dec 13)
    // Which unit: first a rarity by these weights, then an even pick inside it (balance pass, Dec 9).
    // While the pet pool is empty, the pet roll becomes a unit roll instead of Candy Canes.
    unitRarityWeights: { Legendary: 45, Mythic: 30, Celestial: 18, Secret: 7 },
    unit:  { chance: 0.30, pool: [191, 193, 195, 198, 201, 203, 205, 207, 210, 212, 218, 220, 222, 224, 226, 228, 231] }   // UNITS_DB ids (base forms only, they evolve)
};

/* The rest of the Christmas Event's stock (Dec 13): potions, totems, gear and Zero. Every number
   here is from the update doc; shop prices live in HALLOWEEN_SHOP. */
const CHRISTMAS_EXTRAS = {
    trickShare: 0.20,         // [Trick] / [Treat], the slice of each stat that changes hands
    trickDuration: 90,
    trickCooldown: 120,       // per unit
    trickFirstDelay: 15,      // a freshly placed unit waits this long before its first visit
    trickWalkSpeed: 160,      // px a second, there and back
    bagStunCooldown: 120,     // Trick or Treat Bag, TRICK!
    lanternBurn: 2,           // Jack O' Lantern, Headless?
    lanternHorse: 1.25,       // ...Horseman!, for units that were already Horse Riders
    steedDetonate: 2,         // ...The Steed Of The Dead
    candyBagDmg: 0.25,        // per Candy Bag owned, Christmas Mansion only
    candyBagMax: 4,
    zeroSight: 0.5,           // Zero, Leading The Way: share of Range
    zeroCandy: 0.20,          // Zero, Candy Frenzy
    luckyDrop: { drop: 1.25, currency: 1.25 },
    ultraLucky: { luck: 3, drop: 1.35, currency: 1.30 }
};
/* COPYABLE PASSIVES (Dec 13). The names a copier may take through Unit.copyPassive(). Empty on
   purpose: add a name here once its passive is known to work on a unit that isn't its owner (it
   is only checked through the unit's passive list, not its name or a bar). passiveIndexReport()
   in the console lists the ones that need a look first. */
const COPYABLE_PASSIVES = [];

// The passive the Pumpkin Totem hands out (the doc's own wording, Dec 13).
const TRICK_OR_TREAT_PASSIVE = { type: '"Trick or Treat!"', desc: "Every 2 minutes this unit walks over to a random unit in its Range that also has this passive, and that unit either [Trick]s or [Treat]s it for 90 seconds, then it walks back. [Trick]: the other unit takes 20% of this unit's Damage, gives it 20% of its SPA, and takes 20% of its Range. [Treat]: the other unit gives 20% of its Damage, takes 20% of this unit's SPA, and gives 20% of its Range." };

const ITEMS_DB = [
    // Normal Items
    { id: 'sukuna_finger_dormant', name: "Sukuna Finger (Dormant)", type: "Normal", img: 'img/items/sukuna_finger_dormant.png', desc: "A desiccated finger from the King of Curses. It feels incredibly heavy." },
    { id: 'hogyoku_fragment', name: "Hogyoku Fragment", type: "Normal", img: 'img/items/hogyoku_fragment.png', desc: "A small, glowing blue shard that seems to pulse with latent potential." },
    { id: 'dragon_ball_1', name: "Dragon Ball (1-Star)", type: "Normal", img: 'img/items/db_1.png', desc: "An orange, crystalline sphere with one red star inside." },
    { id: 'dragon_ball_2', name: "Dragon Ball (2-Star)", type: "Normal", img: 'img/items/db_2.png', desc: "An orange, crystalline sphere with two red stars inside." },
    { id: 'dragon_ball_3', name: "Dragon Ball (3-Star)", type: "Normal", img: 'img/items/db_3.png', desc: "An orange, crystalline sphere with three red stars inside." },
    { id: 'dragon_ball_4', name: "Dragon Ball (4-Star)", type: "Normal", img: 'img/items/db_4.png', desc: "An orange, crystalline sphere with four red stars inside." },
    { id: 'dragon_ball_5', name: "Dragon Ball (5-Star)", type: "Normal", img: 'img/items/db_5.png', desc: "An orange, crystalline sphere with five red stars inside." },
    { id: 'dragon_ball_6', name: "Dragon Ball (6-Star)", type: "Normal", img: 'img/items/db_6.png', desc: "An orange, crystalline sphere with six red stars inside." },
    { id: 'dragon_ball_7', name: "Dragon Ball (7-Star)", type: "Normal", img: 'img/items/db_7.png', desc: "An orange, crystalline sphere with seven red stars inside." },

    // Consumables
    { id: 'banner_luck_potion', name: "Banner Luck Potion", type: "Consumable", img: 'img/items/banner_luck_potion.png', desc: "Doubles your luck on unit and equipment summons for 1 hour.", duration: 3600 },
    { id: 'trait_luck_potion', name: "Trait Luck Potion", type: "Consumable", img: 'img/items/trait_luck_potion.png', desc: "Doubles your luck on trait rerolls for 1 hour.", duration: 3600 },
    { id: 'super_lucky_potion', name: "Super Lucky Potion", type: "Consumable", img: 'img/items/super_lucky_potion.png', desc: "Grants 2.5x luck on both summons and traits for 1 hour. This effect stacks with other potions.", duration: 3600 },
    // Christmas Event potions (Dec 13). Lucky Drop counts STAGES rather than time: see stageLuckMults() in classes.js.
    { id: 'lucky_drop_potion', name: "Lucky Drop Potion", type: "Consumable", icon: "🍀", img: 'img/items/lucky_drop_potion.png', desc: "The next 5 stages you complete (Portals, Story, anything else) have 25% higher odds on dropped rewards, and +25% currency rewards.", stages: 5 },
    { id: 'ultra_lucky_potion', name: "Ultra Lucky Potion", type: "Consumable", icon: "🌟", img: 'img/items/ultra_lucky_potion.png', desc: "3x luck on summons and traits for 1 hour. For that hour, dropped rewards also have 35% higher odds and currency rewards are 30% higher. Stacks with Lucky Drop, Trait Luck and Banner Luck potions.", duration: 3600 },

    // Experience Boosters
    { id: 'soul_candy', name: "Soul Candy", type: "Experience Booster", icon: "🍬", img: 'img/items/soul_candy.png', desc: "A green candy that ejects a soul. Feed it to a unit to grant experience, 200 XP per candy. Drops from Soul Society (Act 6) and its Blood War raid (Act 6).", xpPer: 200 },
    // Christmas Event evolution items. Bought with Candy Canes in the Christmas Shop.
    { id: 'black_shard', name: "Black Shard", type: "Evolution", icon: "🖤", img: 'img/items/black_shard.png', desc: "A shard of something that should not have a shadow. Kris keeps it where nobody can see." },
    { id: 'devils_knife', name: "Devil's Knife", type: "Evolution", icon: "🗡️", img: 'img/items/devils_knife.png', desc: "A blade far too big for anyone sensible. Susie is not anyone sensible." },
    { id: 'jaw_mask', name: "Jaw Mask", type: "Evolution", icon: "🦷", img: 'img/items/jaw_mask.png', desc: "The broken half of a Hollow mask. Something underneath it is still grinning." },
    { id: 'adamantium_mech', name: "Adamantium Mech", type: "Evolution", icon: "🦾", img: 'img/items/adamantium_mech.png', desc: "An empty chassis of the one metal that does not give. Whatever wore it last got out." },
    { id: 'restriction_seal', name: "Restriction Seal", type: "Evolution", icon: "⛓️", img: 'img/items/restriction_seal.png', desc: "A seal written to hold something in. Every line of it is a promise made by the thing inside." },
    { id: 'black_slime', name: "Black Slime", type: "Evolution", icon: "🫧", img: 'img/items/black_slime.png', desc: "It fits anyone and answers to nobody. Whoever wears it is not who you think they are." },
    { id: 'bandits_secret', name: "Bandit's Secret", type: "Evolution", icon: "📕", img: 'img/items/bandits_secret.png', desc: "A book with one page for every technique its owner has taken. Most of the pages are still blank." },
    { id: 'roach_egg', name: "Roach Egg", type: "Evolution", icon: "🥚", img: 'img/items/roach_egg.png', desc: "Warm, and far heavier than it has any right to be. Something inside it is already counting." },
    { id: 'staff_of_ainz', name: "Staff of Ainz", type: "Evolution", icon: "🦯", img: 'img/items/staff_of_ainz.png', desc: "Seven snake heads around a stone that is not a stone. It was never meant to be carried by one person." },
    { id: 'fading_bullet', name: "Fading Bullet", type: "Evolution", icon: "💠", img: 'img/items/fading_bullet.png', desc: "A round that was made rather than loaded. Holding it costs something you do not get back." },
    { id: 'vastolorde_mask', name: "Vastolorde Mask", type: "Evolution", icon: "👹", img: 'img/items/vastolorde_mask.png', desc: "Bone, and two holes where something used to look out. It is lighter than it should be." },

    { id: 'lanza_del_relampago', name: "Lanza del Relámpago", type: "Evolution", icon: "🌩️", img: 'img/items/lanza_del_relampago.png', desc: "A spear of lightning that was never meant to be thrown at anything that could survive it." },

    { id: 'hotdog', name: "Hotdog", type: "Evolution", icon: "🌭", img: 'img/items/hotdog.png', desc: "Thirty gold. It has been sitting on that stand for a very long time and he will not say how long." },
    { id: 'save_file_1', name: "Save File 1", type: "Evolution", icon: "💾", img: 'img/items/save_file_1.png', desc: "A single saved moment. Determination, written down." },

    { id: 'snow_ring', name: "Snow Ring", type: "Evolution", icon: "💍", img: 'img/items/snow_ring.png', desc: "A ring of hard, clear ice. It does not melt, and it is colder than it has any right to be." },
    { id: 'mecha_axe', name: "Mecha Axe", type: "Evolution", icon: "🪓", img: 'img/items/mecha_axe.png', desc: "Lightning in the shape of a weapon. Berdly insists he understood the schematics." },

    { id: 'puppets_scarf', name: "Puppet's Scarf", type: "Evolution", icon: "🧣", img: 'img/items/puppets_scarf.png', desc: "A scarf knitted for a prince who was told he would be alone forever." },

    { id: 'prison_realm_shard', name: "Prison Realm Shard", type: "Normal", img: 'img/items/prison_realm_shard.png', desc: "A fragment of the cursed object used to seal the strongest. It hums with immense power." },

    // Totems
    { id: 'dragon_balls_totem', name: "7 Dragon Balls", type: "Totem", img: 'img/items/dragon_balls_totem.png', desc: "A collection of all seven Dragon Balls. Passively buffs all units with the 'Dragon Ball' tag.",
        buffs: {
            tag: "Dragon Ball",
            dmg: 1.25, // +25%
            rng: 1.25, // +25%
            spa: 0.75  // -25%
        }
    },

    // Christmas Event totems (Dec 13). Enabled from the Inventory like any other totem.
    { id: 'pumpkin_totem', name: "Pumpkin Totem", type: "Totem", icon: "🎃", img: 'img/items/pumpkin_totem.png', desc: "While enabled, every unit with the 'Christmas Event' tag gains the \"Trick or Treat!\" passive." },
    { id: 'candy_bag', name: "Candy Bag", type: "Totem", icon: "🍬", img: 'img/items/candy_bag.png', maxOwned: 4, desc: "While enabled, every unit gains +25% Damage in the Christmas Mansion for each Candy Bag you own (up to 4). One per shop restock." },

    // Portals
    { id: 'portal_t1',     name: "Portal (Tier I)",     type: "Portal", icon: "🌀", rarity: "Rare",      desc: "A shimmering green portal. Opens a modified stage with 1 easy modifier. Consumed on use." },
    { id: 'portal_t2',     name: "Portal (Tier II)",    type: "Portal", icon: "🌀", rarity: "Rare",      desc: "A pulsing blue portal. Opens a modified stage with 2 easy modifiers. Consumed on use." },
    { id: 'portal_t3',     name: "Portal (Tier III)",   type: "Portal", icon: "🌀", rarity: "Epic",      desc: "A swirling purple portal. 3 modifiers, easy and medium. Consumed on use." },
    { id: 'portal_t4',     name: "Portal (Tier IV)",    type: "Portal", icon: "🌀", rarity: "Legendary", desc: "A blazing orange portal. 4 modifiers, medium and hard. Consumed on use." },
    { id: 'portal_t5',     name: "Portal (Tier V)",     type: "Portal", icon: "🌀", rarity: "Mythic",    desc: "A crimson portal radiating immense pressure. 5 hard modifiers. Consumed on use." },
    { id: 'portal_secret', name: "Portal (Secret ⭐)",  type: "Portal", icon: "⭐", rarity: "Celestial", desc: "A golden portal that shouldn't exist. 6 modifiers including nightmare-tier. Consumed on use." },

    // Capsules
    { id: 'capsule', name: "Summer Capsule", type: "Capsule", icon: "💊", rarity: "Rare", desc: "A Summer Sun reward capsule, earned from completing a Portal. Open it to claim your prizes." },
    { id: 'halloween_capsule', name: "Christmas Capsule", type: "Capsule", icon: "🎁", rarity: "Epic", desc: "A gift-wrapped capsule that turns up in the Christmas Mansion. Open it for Candy Canes, a Christmas Pet or a Christmas Unit." },

    // Skins
    {
        id: 'yuji_modulo_manga_skin',
        name: "Colored Manga", 
        type: "Skin", 
        img: 'img/skins/celestial/yuji_modulo_manga.png',
        desc: "A skin for Yuji (Modulo) inspired by his appearance in colored manga panels.",
        targetUnitId: 38, // ID of Yuji (Modulo)
        skinImage: 'img/skins/celestial/yuji_modulo_manga.png' 
    },
    { 
        id: 'mahito_perfection_manga_skin', 
        name: "Colored Manga", 
        type: "Skin", 
        img: 'img/skins/celestial/mahito_perfection_manga.png',
        desc: "A skin for Mahito (Modulo) inspired by his appearance in colored manga panels.",
        targetUnitId: 85, // ID of Mahito (Modulo)
        skinImage: 'img/skins/celestial/mahito_perfection_manga.png' 
    },
    { 
        id: 'gojo_thug_school_skin', 
        name: "Satoru Gojo of the School", 
        type: "Skin", 
        img: 'img/skins/ascender/gojo_thug_school.png',
        desc: "A skin for Satoru Gojo (Thug School) inspired by his appearance in colored manga panels.",
        targetUnitId: 75, // ID of Satoru Gojo
        skinImage: 'img/skins/ascender/gojo_thug_school.png' 
    },
    {
        id: 'heian_era_technique_skin',
        name: "Ah! My Heian-Era Technique! I haven't used it since the Heian Era!",
        type: "Skin",
        img: 'img/skins/ascender/heian_era_technique.png',
        desc: "A skin for Sukuna (Heian) inspired by his appearance in colored manga panels.",
        targetUnitId: 53, // ID of Sukuna (Heian)
        skinImage: 'img/skins/ascender/heian_era_technique.png'
    },
    {
        id: 'ichigo_savior_skin',
        name: "Savior",
        type: "Skin",
        img: 'img/skins/celestial/ichigo_savior.gif',
        desc: "An animated skin for Ichigo, usable on any of his later forms.",
        targetUnitId: [143, 144, 163], // Ichigo (Fullbring Bankai), Ichigo (Dual Blade), Ichigo (Hero)
        skinImage: 'img/skins/celestial/ichigo_savior.gif'
    },
    // Limited Christmas Event skins (v1.4), sold in the Christmas Shop. Art still to be made in icon-studio.html.
    {
        id: 'kenjaku_bandana_skin', name: "Bandana", type: "Skin", icon: "🧣",
        img: 'img/skins/celestial/kenjaku_bandana.png', skinImage: 'img/skins/celestial/kenjaku_bandana.png',
        desc: "A limited Christmas Event skin for Kenjaku (Games).",
        targetUnitId: 88 // Kenjaku (Games)
    },
    {
        id: 'la_cucaracha_skin', name: "La Cucaracha", type: "Skin", icon: "🪳",
        img: 'img/skins/mythic/la_cucaracha.png', skinImage: 'img/skins/mythic/la_cucaracha.png',
        desc: "A limited Christmas Event skin for every Kurourushi form.",
        targetUnitId: [228, 229] // Kurourushi, Kurourushi (Parthenogenesis)
    },
    {
        id: 'potential_man_skin', name: "Potential Man", type: "Skin", icon: "🐕",
        img: 'img/skins/mythic/potential_man.png', skinImage: 'img/skins/mythic/potential_man.png',
        desc: "A limited Christmas Event skin for every Megumi form.",
        targetUnitId: [137, 138, 139] // Megumi, Megumi (Sister Event), Megumi (Culling)
    },
    {
        id: 'sukuna_blob_skin', name: "Sukuna Blob", type: "Skin", icon: "🫠",
        img: 'img/skins/celestial/sukuna_blob.png', skinImage: 'img/skins/celestial/sukuna_blob.png',
        desc: "A limited Christmas Event skin for Sukuna (Heian).",
        targetUnitId: 53 // Sukuna (Heian)
    },
    {
        id: 'ryu_beam_skin',
        name: "Beam",
        type: "Skin",
        img: 'img/skins/celestial/ryu_beam.gif',
        desc: "An animated skin for Ryu (Dessert).",
        targetUnitId: 141, // ID of Ryu (Dessert)
        skinImage: 'img/skins/celestial/ryu_beam.gif'
    },
    {
        id: 'yuta_beam_skin',
        name: "Beam",
        type: "Skin",
        img: 'img/skins/celestial/yuta_beam.gif',
        desc: "An animated skin for Yuta (True Love).",
        targetUnitId: 80, // ID of Yuta (True Love)
        skinImage: 'img/skins/celestial/yuta_beam.gif'
    },
    {
        id: 'dio_part_6_skin',
        name: "Part 6",
        type: "Skin",
        img: 'img/skins/celestial/dio_part_6.gif',
        desc: "An animated skin for Dio (Over Heaven).",
        targetUnitId: 21, // ID of Dio (Over Heaven)
        skinImage: 'img/skins/celestial/dio_part_6.gif'
    },
    {
        id: 'ichigo_happy_skin',
        name: "Happy",
        type: "Skin",
        img: 'img/skins/celestial/ichigo_happy.gif',
        desc: "An animated skin for Ichigo, usable on any of his forms.",
        targetUnitId: [6, 15, 29, 143, 144, 163], // Ichigo, Ichigo (Vizard), Ichigo (Mugetsu), Ichigo (Fullbring Bankai), Ichigo (Dual Blade), Ichigo (Hero)
        skinImage: 'img/skins/celestial/ichigo_happy.gif'
    },
    {
        id: 'netero_heart_skin',
        name: "Heart",
        type: "Skin",
        img: 'img/skins/celestial/netero_heart.gif',
        desc: "An animated skin for Netero (100 Hands).",
        targetUnitId: 64, // ID of Netero (100 Hands)
        skinImage: 'img/skins/celestial/netero_heart.gif'
    },
    {
        id: 'aizen_dead_stare_skin',
        name: "Dead Stare",
        type: "Skin",
        img: 'img/skins/celestial/aizen_dead_stare.gif',
        desc: "An animated skin for Aizen, usable on any of his forms.",
        targetUnitId: [9, 17, 30, 149], // Aizen, Aizen (Traitor), Aizen (Hogyoku), Aizen (TYBW)
        skinImage: 'img/skins/celestial/aizen_dead_stare.gif'
    },
    {
        id: 'kars_ultimate_being_skin',
        name: "Ultimate Being",
        type: "Skin",
        img: 'img/skins/celestial/kars_ultimate_being.gif',
        desc: "An animated skin for Kars, usable on any of his forms.",
        targetUnitId: [186, 187, 188], // Kars, Kars (Light Pillar), Kars (Perfect Lifeform)
        skinImage: 'img/skins/celestial/kars_ultimate_being.gif'
    },
    {
        id: 'gojo_colored_panel_skin',
        name: "Colored Panel",
        type: "Skin",
        img: 'img/skins/ascender/gojo_colored_panel.png',
        desc: "A skin for Gojo (Strongest) inspired by his appearance in colored manga panels.",
        targetUnitId: 75, // ID of Gojo (Strongest)
        skinImage: 'img/skins/ascender/gojo_colored_panel.png'
    },
];

// ================= PETS DATABASE =================
const PETS_DB = [
    // ===== MYTHIC =====
    {
        id: 'mini_curry', name: "Mini Curry", icon: "🏀", image: "img/pets/mini_curry.png", rarity: "Mythic",
        desc: "This little Stephen Curry never misses from deep.",
        passives: [
            { id: '3_pointer', name: "3 Pointer", desc: "Enemies in the far half of this unit's range take 2x damage. Enemies in the near half take 0.5x damage." },
            { id: 'goat_shooter', name: "Greatest Shooter Of All Time", desc: "Every time this unit kills an enemy in the far half of its range, gain +10% Damage. This stacks up to 20 times (+200%), but the bonus vanishes when it kills an enemy in the near half." }
        ]
    },
    {
        id: 'pochita', name: "Pochita", icon: "🌰", image: "img/pets/pochita.png", rarity: "Mythic",
        desc: "The Chainsaw Devil's loyal little friend.",
        passives: [
            { id: 'fallen_hero', name: "Fallen Hero Of Hell", desc: "When this unit kills a new, unique enemy type this match, gain +50% Damage (permanent, once per type)." },
            { id: 'keep_on_dreaming', name: "Keep on Dreaming.", desc: "Whenever a unit in range is shattered, gain +20% Damage permanently." }
        ]
    },
    {
        id: 'fuzzy_dice', name: "Fuzzy Dice", icon: "🎲", image: "img/pets/fuzzy_dice.png", rarity: "Mythic",
        desc: "Farm Unit Exclusive. Lady Luck's favorite.",
        passives: [
            { id: 'gambling_issues', name: "Gambling Issues", desc: "Farm Unit Exclusive: Every time this unit generates money, multiply it by a random whole number from 0x to 6x." },
            { id: 'jackpot', name: "Jackpot", desc: "Rolling a perfect 6x permanently adds +1x as a base to future money gains (stacks). Rolling a 0x removes all stacks." }
        ]
    },

    // ===== RARE =====
    {
        id: 'lofi_cat', name: "Lofi Girl's Cat", icon: "🐈", image: "img/pets/lofi_cat.png", rarity: "Rare",
        desc: "Relaxed and patient. Good things come to those who wait.",
        passives: [{ id: 'chilling_music', name: "Chilling Music", desc: "While this unit isn't attacking, its next attack gains +5% Damage per second (cap +50%). The bonus is consumed after that attack." }]
    },
    {
        id: 'lofi_dog', name: "Lofi Boy's Dog", icon: "🐕", image: "img/pets/lofi_dog.png", rarity: "Rare",
        desc: "Once it gets into the groove, it just can't stop.",
        passives: [{ id: 'building_tempo', name: "Building Tempo", desc: "Each attack grants -5% SPA (cap -50%). If this unit stops attacking for 1 second, the bonus vanishes." }]
    },
    {
        id: 'divine_dogs', name: "Divine Dogs", icon: "🐺", image: "img/pets/divine_dogs.png", rarity: "Rare",
        desc: "Twin shikigami hounds with sacred claws.",
        passives: [{ id: 'divine_claws', name: "Divine Claws", desc: "Attacks additionally inflict a stack of Bleed. If equipped on a Megumi unit, they also inflict Divine Bleed." }]
    },

    // ===== EPIC =====
    {
        id: 'umigame', name: "Umigame Turtle", icon: "🐢", image: "img/pets/umigame.png", rarity: "Epic",
        desc: "Slow and steady, and surprisingly heavy-hitting.",
        passives: [{ id: 'peace_of_mind', name: "Peace of Mind", desc: "+50% Damage but +25% SPA. If this unit's SPA is above 6s, gain an additional +25% Damage." }]
    },
    {
        id: 'annoying_goose', name: "Annoying Goose", icon: "🪿", image: "img/pets/annoying_goose.png", rarity: "Epic",
        desc: "HONK. Here to ruin everyone's day, except yours.",
        passives: [{ id: 'honk', name: "[HOOOONK!]", desc: "Every attack has a 25% chance to HONK, inflicting Confused on all enemies in range. Deals +50% damage to Confused enemies." }]
    },

    // ===== LEGENDARY =====
    {
        id: 'scratch_off', name: "Scratch-Off Ticket", icon: "🎟️", image: "img/pets/scratch_off.png", rarity: "Legendary",
        desc: "Farm Unit Exclusive. High risk, high reward.",
        passives: [{ id: 'parlay', name: "Parlay", desc: "Farm Unit Exclusive: This unit generates no money for 3 waves; the money is stored. On the 4th wave, receive all stored money at a 2x multiplier." }]
    },
    {
        id: 'panda_3cores', name: "Panda (3 Cores)", icon: "🐼", image: "img/pets/panda_3cores.png", rarity: "Legendary",
        desc: "Sorcerer Tag Exclusive. Three cores, three modes.",
        passives: [{ id: '3_cores', name: "3 Cores", desc: "Sorcerer-tag Exclusive: Cycles a buff each attack, 1) +50% Dmg, +25% SPA. 2) +50% Range, -25% Dmg. 3) -50% SPA, -25% Range. Then repeats." }]
    },

    // ===== SECRET =====
    {
        id: 'mini_mahoraga', name: "Mini Mahoraga", icon: "🐘", image: "img/pets/mini_mahoraga.png", rarity: "Secret",
        desc: "Mahoraga Exclusive. The wheel turns, and the world is cut.",
        passives: [
            { id: 'world_slash', name: "Slash That Cuts The World", desc: "Attacks additionally inflict Divine Bleed and deal +50% damage to enemies with Divine Bleed." },
            { id: 'with_this_treasure', name: "With this Treasure...", desc: "Mahoraga Exclusive: 'Adapted To Existence' now shatters the target and copies 200% of its stats instead." },
            { id: 'i_summon', name: "I summon..!", desc: "When placed, if a Megumi unit of any kind is in range, shatter it and gain +50% Damage permanently." }
        ]
    },
    {
        id: 'zygarde_core', name: "Zygarde Core", icon: "🟢", image: "img/pets/zygarde_core.png", rarity: "Secret",
        desc: "Fusion-tag Exclusive. A fragment of a greater whole, it grows stronger amid fusions and swarms.",
        passives: [
            { id: 'cell_collection', name: "Cell Collection", desc: "Fusion-tag Exclusive: This unit gains +50% Damage per Fusion-tag unit in range. The bonus never drops, if a fusion unit leaves or is shattered, the buff stays." },
            { id: 'natural_correction', name: "Natural Correction", desc: "For every enemy in range, gain +1% AOE Value and -1% SPA. This stacks and lingers for 0.5s after the enemies are gone." }
        ]
    },

    // ===== CHRISTMAS EVENT (Dec 13) =====
    // Only from Christmas Capsules: `eventOnly` keeps it out of the normal capsule's pet pool.
    {
        id: 'zero', name: "Zero", icon: "👻", image: "img/pets/zero.png", rarity: "Mythic", eventOnly: true,
        desc: "A Christmas Event pet, found in Christmas Capsules.",
        passives: [
            { id: 'leading_the_way', name: "Leading The Way", desc: "Hidden enemies within 50% of this unit's Range can be seen and targeted." },
            { id: 'candy_frenzy', name: "Candy Frenzy", desc: "While this unit is placed, Candy Cane gain is increased by +20%." }
        ]
    }
];

const CRAFTING_RECIPES = [
    {
        id: 'super_lucky_potion',
        name: "Super Lucky Potion",
        requirements: { 'banner_luck_potion': 1, 'trait_luck_potion': 1 }
    },
    {
        id: 'dragon_balls_totem',
        name: "7 Dragon Balls",
        requirements: { 
            'dragon_ball_1': 1, 'dragon_ball_2': 1, 'dragon_ball_3': 1, 
            'dragon_ball_4': 1, 'dragon_ball_5': 1, 'dragon_ball_6': 1, 'dragon_ball_7': 1
        }
    },
    {
        id: 'yuji_modulo_manga_skin',
        name: "Colored Manga Skin",
        requirements: { 'sukuna_finger_dormant': 10 }
    },
    {
        id: 'mahito_perfection_manga_skin',
        name: "Colored Manga Skin",
        requirements: { 'sukuna_finger_dormant': 5 }
    },
    {
        id: 'heian_era_technique_skin',
        name: "Ah! My Heian-Era Technique! I haven't used it since the Heian Era!",
        requirements: { 'prison_realm_shard': 1, 'sukuna_finger_dormant': 20 }
    }
];

const ASCENDER_QUESTS =[
    {
        id: 'ascender_gojo',
        targetUnitId: 74, // Gojo (Sealed)
        evolvesTo: 75, // Gojo (Strongest)
        name: "The Strongest",
        desc: "Unseal Satoru Gojo and unlock his true potential as the strongest sorcerer.",
        tasks:[
            { id: 'u_37', type: 'OBTAIN_UNIT', targetId: 37, text: 'Obtain Yuji (Shinjuku)', progress: 0, target: 1 },
            { id: 'u_53', type: 'OBTAIN_UNIT', targetId: 53, text: 'Obtain Sukuna (Heian)', progress: 0, target: 1 },
            { id: 'u_84', type: 'OBTAIN_UNIT', targetId: 84, text: 'Obtain Maki (Fully Realized Restriction)', progress: 0, target: 1 },
            { id: 'u_80', type: 'OBTAIN_UNIT', targetId: 80, text: 'Obtain Yuta (True Love)', progress: 0, target: 1 },
            { id: 'u_73', type: 'OBTAIN_UNIT', targetId: 73, text: 'Obtain Kashimo (Mythical Beast Amber)', progress: 0, target: 1 },
            { id: 'u_74', type: 'OBTAIN_UNIT', targetId: 74, text: 'Obtain Gojo (Sealed)', progress: 0, target: 1 },
            { id: 's_nightmare', type: 'BEAT_CHALLENGE', challengeType: 'nightmare', text: 'Beat a Nightmare Challenge', progress: 0, target: 1 }
        ],
        completed: false,
        claimed: false
    },
    {
        id: 'ascender_ichigo',
        targetUnitId: 144, // Ichigo (Dual Blade), consumed by the ascension
        evolvesTo: 163,    // Ichigo (Hero)
        name: "Pinnacle of all Races",
        desc: "Soul Reaper, Hollow, Quincy, Fullbringer, Ichigo is all of them and none of them. Gather the powers of every race and carry him past the pinnacle of each.",
        tasks: [
            { id: 'ich_144', type: 'OBTAIN_UNIT', targetId: 144, text: 'Obtain Ichigo (Dual Blade)', progress: 0, target: 1 },
            { id: 'ich_143', type: 'OBTAIN_UNIT', targetId: 143, text: 'Obtain Ichigo (Fullbring Bankai)', progress: 0, target: 1 },
            { id: 'ich_149', type: 'OBTAIN_UNIT', targetId: 149, text: 'Obtain Aizen (TYBW)', progress: 0, target: 1 },
            { id: 'ich_148', type: 'OBTAIN_UNIT', targetId: 148, text: 'Obtain Yhwach (Soul King)', progress: 0, target: 1 },
            { id: 'ich_154', type: 'OBTAIN_UNIT', targetId: 154, text: 'Obtain Yoruichi (Raijū Senkei)', progress: 0, target: 1 },
            { id: 'ich_157', type: 'OBTAIN_UNIT', targetId: 157, text: 'Obtain Urahara (Shop Keeper)', progress: 0, target: 1 },
            { id: 'ich_raid', type: 'BEAT_STORY', mapKey: 'Blood_War_Soul_Society', act: 6, text: 'Clear Act 6 of Blood War - Soul Society', progress: 0, target: 1 }
        ],
        completed: false,
        claimed: false
    },
    {
        id: 'ascender_johnny',
        name: "The Secret Of Spin",
        desc: "Johnny Joestar cannot walk. He can ride, and he can learn. Tusk answers to whoever is willing to keep going, one Act at a time, all the way to the Golden Spin.",
        stageIndex: 0,
        stages: [
            {
                name: "Act 1",
                subtitle: "\"I will find out the Secret of those Steel Balls!\"",
                targetUnitId: 170,   // Johnny
                evolvesTo: 171,      // Johnny (Act 1)
                tasks: [
                    { id: 'jj1_170', type: 'OBTAIN_UNIT', targetId: 170, text: 'Obtain Johnny', progress: 0, target: 1 },
                    { id: 'jj1_168', type: 'OBTAIN_UNIT', targetId: 168, text: 'Obtain Gyro', progress: 0, target: 1 },
                    { id: 'jj1_laps', type: 'JOHNNY_LAPS', text: 'Ride 25 full laps of a Horse Rider circuit', progress: 0, target: 25 },
                    { id: 'jj1_sbr3', type: 'BEAT_STORY', mapKey: 'Steel_Ball_Run', act: 3, text: 'Clear Act 3 of Steel Ball Run', progress: 0, target: 1 }
                ],
                completed: false, claimed: false
            },
            {
                name: "Act 2",
                subtitle: "A natural, perfect golden rectangle.",
                targetUnitId: 171,   // Johnny (Act 1)
                evolvesTo: 173,      // Johnny (Act 2)
                tasks: [
                    { id: 'jj2_golden', type: 'JOHNNY_GOLDEN', text: 'Land 50 Golden Ratio attacks', progress: 0, target: 50 },
                    { id: 'jj2_pact', type: 'JOHNNY_SPIN_PACT', text: 'Watch Gyro max his SPIN bar beside Johnny', progress: 0, target: 1 },
                    { id: 'jj2_167', type: 'OBTAIN_UNIT', targetId: 167, text: 'Obtain Diego (Timelines)', progress: 0, target: 1 },
                    { id: 'jj2_sbr6', type: 'BEAT_STORY', mapKey: 'Steel_Ball_Run', act: 6, text: 'Clear Act 6 of Steel Ball Run', progress: 0, target: 1 }
                ],
                completed: false, claimed: false
            },
            {
                name: "Act 3",
                subtitle: "Do not hesitate. Do not waver.",
                targetUnitId: 173,   // Johnny (Act 2)
                evolvesTo: 175,      // Johnny (Act 3)
                tasks: [
                    { id: 'jj3_holes', type: 'JOHNNY_BULLET_HOLE', text: 'Deal damage with 150 Bullet Holes', progress: 0, target: 150 },
                    { id: 'jj3_169', type: 'OBTAIN_UNIT', targetId: 169, text: 'Obtain Gyro (Ball Breaker)', progress: 0, target: 1 },
                    { id: 'jj3_179', type: 'OBTAIN_UNIT', targetId: 179, text: 'Obtain Funny (D4C)', progress: 0, target: 1 },
                    { id: 'jj3_sbr9', type: 'BEAT_STORY', mapKey: 'Steel_Ball_Run', act: 9, text: 'Clear Act 9 of Steel Ball Run', progress: 0, target: 1 }
                ],
                completed: false, claimed: false
            },
            {
                name: "Act 4",
                subtitle: "\"Arigato, Gyro...\"",
                targetUnitId: 175,   // Johnny (Act 3)
                evolvesTo: 177,      // Johnny (Act 4), Ascender
                tasks: [
                    { id: 'jj4_ggyro', type: 'GGYRO', text: 'Lose Gyro (Ball Breaker) within Johnny (Act 3)\'s range (sell or shatter him)', progress: 0, target: 1 },
                    { id: 'jj4_180', type: 'OBTAIN_UNIT', targetId: 180, text: 'Obtain Funny (D4C:LT)', progress: 0, target: 1 },
                    { id: 'jj4_hole', type: 'JOHNNY_WORMHOLE', text: "Move Johnny 10 times with Tusk's wormhole", progress: 0, target: 10 },
                    { id: 'jj4_route', type: 'BEAT_UNIQUE', stageKey: 'SBR_Route', text: 'Finish the Steel Ball Run Route', progress: 0, target: 1 }
                ],
                completed: false, claimed: false
            }
        ]
    }
];

/* ================= ACHIEVEMENTS ================= */
// Pure data. Unlock logic lives in main.js (unlockAchievement + the milestone/combat checkers and
// event hooks). Categories: General, Milestones, Progression, References.
const ACHIEVEMENTS_DB = [
    // --- General ---
    { id: 'gen_first_place',  cat: 'General', icon: '🎯', name: "First Steps",       desc: "Place your first unit in a battle." },
    { id: 'gen_first_summon', cat: 'General', icon: '🎰', name: "Rolling the Dice",  desc: "Perform your first summon." },
    { id: 'gen_first_evolve', cat: 'General', icon: '🧬', name: "Metamorphosis",     desc: "Evolve a unit for the first time." },
    { id: 'gen_first_fuse',   cat: 'General', icon: '⚔️', name: "Two Become One",    desc: "Fuse two units for the first time." },
    { id: 'gen_first_pet',    cat: 'General', icon: '🐾', name: "Best Friend",        desc: "Equip a Pet to a unit." },
    { id: 'gen_first_ascend', cat: 'General', icon: '⭐', name: "Ascended",           desc: "Ascend a unit for the first time." },
    { id: 'gen_first_reroll', cat: 'General', icon: '🎲', name: "Reroller",           desc: "Reroll a unit's Trait." },
    { id: 'gen_first_skin',   cat: 'General', icon: '🎭', name: "Fresh Fit",          desc: "Equip a Skin on a unit." },
    { id: 'gen_first_craft',  cat: 'General', icon: '🔨', name: "Crafter",            desc: "Craft an item for the first time." },
    { id: 'gen_first_portal', cat: 'General', icon: '🌀', name: "Into the Unknown",   desc: "Enter a Portal." },
    { id: 'gen_first_capsule',cat: 'General', icon: '💊', name: "Capsule Corp.",      desc: "Open a Capsule." },
    { id: 'gen_daily_login',  cat: 'General', icon: '📅', name: "Daily Devotion",     desc: "Claim a Daily Login reward." },
    { id: 'gen_redeem_code',  cat: 'General', icon: '🎁', name: "Freebies",           desc: "Redeem a code." },
    { id: 'gen_full_team',    cat: 'General', icon: '🖐️', name: "Full Squad",         desc: "Fill all 5 of your team slots." },
    { id: 'gen_first_equip',  cat: 'General', icon: '🗡️', name: "Well Equipped",       desc: "Equip an Equipment on a unit." },
    { id: 'gen_first_sell',   cat: 'General', icon: '💰', name: "Liquidated",          desc: "Sell a unit during a match." },
    { id: 'gen_speed_max',    cat: 'General', icon: '⚡', name: "Gotta Go Fast",       desc: "Crank the battle speed to 5x." },
    { id: 'gen_enable_totem', cat: 'General', icon: '🗿', name: "Totem Spirit",        desc: "Enable a Totem." },

    // --- Milestones ---
    { id: 'ms_gems_10k',   cat: 'Milestones', icon: '💎', name: "Pocket Change",  desc: "Hold 10,000 Gems at once." },
    { id: 'ms_gems_100k',  cat: 'Milestones', icon: '💎', name: "High Roller",    desc: "Hold 100,000 Gems at once." },
    { id: 'ms_gems_1m',    cat: 'Milestones', icon: '💎', name: "Gem Tycoon",     desc: "Hold 1,000,000 Gems at once." },
    { id: 'ms_kills_1k',   cat: 'Milestones', icon: '💀', name: "Exterminator",   desc: "Defeat 1,000 enemies in total." },
    { id: 'ms_kills_10k',  cat: 'Milestones', icon: '☠️', name: "One-Man Army",   desc: "Defeat 10,000 enemies in total." },
    { id: 'ms_summ_100',   cat: 'Milestones', icon: '🎲', name: "Gacha Enjoyer",  desc: "Perform 100 summons in total." },
    { id: 'ms_summ_1000',  cat: 'Milestones', icon: '🐋', name: "Certified Whale", desc: "Perform 1,000 summons in total." },
    { id: 'ms_matches_10', cat: 'Milestones', icon: '⚔️', name: "Getting Started", desc: "Play 10 matches." },
    { id: 'ms_matches_100',cat: 'Milestones', icon: '🎖️', name: "Battle-Hardened", desc: "Play 100 matches." },
    { id: 'ms_playtime_1h',cat: 'Milestones', icon: '⏱️', name: "Time Flies",      desc: "Play for 1 hour total." },
    { id: 'ms_playtime_10h',cat:'Milestones', icon: '🕰️', name: "No Life",          desc: "Play for 10 hours total." },
    { id: 'ms_earned_100k',cat: 'Milestones', icon: '🪙', name: "Breadwinner",     desc: "Earn 100,000 Gems in total." },
    { id: 'ms_earned_1m',  cat: 'Milestones', icon: '🏦', name: "Millionaire",     desc: "Earn 1,000,000 Gems in total." },
    { id: 'ms_collect_25', cat: 'Milestones', icon: '📇', name: "Collector",       desc: "Own 25 units at once." },
    { id: 'ms_collect_100',cat: 'Milestones', icon: '🗃️', name: "Hoarder",         desc: "Own 100 units at once." },
    { id: 'ms_maxlevel',   cat: 'Milestones', icon: '🔝', name: "Maxed Out",       desc: "Level a unit to the max level." },
    { id: 'ms_pets_5',     cat: 'Milestones', icon: '🐕', name: "Zookeeper",       desc: "Own 5 different Pets." },
    { id: 'ms_own_celestial', cat: 'Milestones', icon: '🌟', name: "Divine",       desc: "Own a Celestial-rarity unit." },
    { id: 'ms_own_ascender',  cat: 'Milestones', icon: '✨', name: "Transcendent",  desc: "Own an Ascender-rarity unit." },
    { id: 'ms_all_rarities',  cat: 'Milestones', icon: '🌈', name: "Full Spectrum", desc: "Own at least one unit of every rarity." },
    { id: 'ms_flawless',      cat: 'Milestones', icon: '🛡️', name: "Flawless",       desc: "Win a stage without losing a single life." },
    { id: 'ms_wandering',     cat: 'Milestones', icon: '👁', name: "Not Guaranteed",  desc: "Defeat a Wandering Unit, every phase of it." },

    // --- Progression ---
    { id: 'pg_story_first', cat: 'Progression', icon: '📖', name: "The Journey Begins", desc: "Complete a Story stage." },
    { id: 'pg_raid_first',  cat: 'Progression', icon: '🔥', name: "Raider",             desc: "Complete a Raid stage." },
    { id: 'pg_challenge',   cat: 'Progression', icon: '🏅', name: "Challenger",         desc: "Complete a Challenge." },
    { id: 'pg_infinite_25', cat: 'Progression', icon: '♾️', name: "No End in Sight",     desc: "Reach Wave 25 in Infinite mode." },
    { id: 'pg_looping',     cat: 'Progression', icon: '🔁', name: "Kurikaesu",          desc: "Clear a Looping Rooms floor." },
    { id: 'pg_soul_society', cat: 'Progression', icon: '⚔️', name: "Soul Reaper",       desc: "Complete the Soul Society story map." },
    { id: 'pg_all_story',   cat: 'Progression', icon: '🗺️', name: "World Traveler",     desc: "Complete every Story map." },
    { id: 'pg_all_raids',   cat: 'Progression', icon: '🩸', name: "Raid Boss",          desc: "Complete every Raid." },
    { id: 'pg_event',       cat: 'Progression', icon: '🏖️', name: "Beach Bum",          desc: "Complete an Event stage, or survive 10 waves of an endless one." },
    { id: 'pg_nightmare',   cat: 'Progression', icon: '😈', name: "Nightmare",          desc: "Complete a Nightmare Challenge." },
    { id: 'pg_infinite_50', cat: 'Progression', icon: '🌌', name: "Unstoppable",        desc: "Reach Wave 50 in Infinite mode." },
    { id: 'pg_infinite_75', cat: 'Progression', icon: '🗼', name: "Still Climbing",     desc: "Reach Wave 75 in Infinite mode." },
    { id: 'pg_infinite_100', cat: 'Progression', icon: '💯', name: "Triple Digits",     desc: "Reach Wave 100 in Infinite mode." },
    { id: 'pg_infinite_150', cat: 'Progression', icon: '🌠', name: "Past The Stars",    desc: "Reach Wave 150 in Infinite mode." },
    { id: 'pg_infinite_200', cat: 'Progression', icon: '♾️', name: "Truly Infinite",    desc: "Reach Wave 200 in Infinite mode." },
    { id: 'pg_looping_5',   cat: 'Progression', icon: '🌀', name: "It's just the way we're wired!", desc: "Reach Floor 5 in Looping Rooms." },
    { id: 'pg_time_chamber', cat: 'Progression', icon: '⏳', name: "Hyperbolic",        desc: "Begin a Time Chamber session." },
    { id: 'pg_portal',      cat: 'Progression', icon: '🌌', name: "Portal Cleared",     desc: "Complete a Portal run." },

    // --- References ---
    { id: 'ref_shrine',      cat: 'References', icon: '🗡️', name: "Is this my..?",                    desc: "Have Yuta (True Love) copy \"Shrine\" while Sukuna (Heian) is in range." },
    { id: 'ref_gutter',      cat: 'References', icon: '👺', name: "Gutter Trash!",                    desc: "Cause Naoya to awaken as a Vengeful Cursed Spirit with Maki." },
    { id: 'ref_magnificent', cat: 'References', icon: '🌀', name: "You were magnificent.",            desc: "Use World Cutting Slash while a Gojo (Strongest) is on the field." },
    { id: 'ref_dessert',     cat: 'References', icon: '🍰', name: "Is this what dessert is like?!",   desc: "Enter a Ryu VS Yuta Synchro." },
    { id: 'ref_mehoyminoy',  cat: 'References', icon: '🎨', name: "Me hoy minoy!",                    desc: "Obtain Doodle Bob." },
    { id: 'ref_creepy',      cat: 'References', icon: '👁️', name: "How creepy! How could you tell?",  desc: "Have a Gojo (Strongest) & Kenjaku (Games) placed at the same time." },
    { id: 'ref_birthday',    cat: 'References', icon: '🎂', name: "Happy Birthday!",                  desc: "Have a Mahito (Perfection) in the range of Yuji (Shibuya)." },
    { id: 'ref_glory',       cat: 'References', icon: '👊', name: "A Fight For Glory",                desc: "Have Netero (100 Hands) & Meruem (King) placed at the same time." },
    { id: 'ref_adapt',       cat: 'References', icon: '🔱', name: "[ADAPT. OVERCOME.]",               desc: "Enter a Dabura VS Mahoraga Synchro." },
    { id: 'ref_itadori',     cat: 'References', icon: '✊', name: "ITADORI YUUUUUJIIIIII!!",          desc: "Have Mahito (Modulo) & Yuji (Modulo) placed at the same time." },
    { id: 'ref_record_holder', cat: 'References', icon: '📸', name: "Record Holder",                  desc: "Have Nanami (Parade) land all 4 Black Flashes in a row." },
    { id: 'ref_record_breaker', cat: 'References', icon: '🥊', name: "Record Breaker",                desc: "Have a Yuji (any form) land 4 Black Flashes in a row." },
    { id: 'ref_nine_ropes',  cat: 'References', icon: '🟣', name: "Nine Ropes. Polarized Light.",     desc: "Fire a maximum-charged Hollow Purple with a Sukuna & a Mahoraga in range." },
    { id: 'ref_shenron',     cat: 'References', icon: '🐉', name: "SHENRON! GRANT MY WISH!",          desc: "Craft and enable the '7 Dragon Balls' Totem." }
];
const ACHIEVEMENT_CATEGORIES = ['General', 'Milestones', 'Progression', 'References'];

/* ---------- ACHIEVEMENT REWARDS ----------
   Every achievement pays out by difficulty tier (1 = trivial … 4 = hardest). Tiers default by
   category and are overridden per-id below, so adding an achievement needs no reward wiring. */
const ACHIEVEMENT_TIER_REWARDS = {
    1: { gems: 250,  label: "250 Gems" },
    2: { gems: 750,  reroll: 5,  label: "750 Gems + 5 Reroll" },
    3: { gems: 2000, reroll: 15, shards: { Legendary: 5 }, label: "2,000 Gems + 15 Reroll + 5 Legendary" },
    4: { gems: 5000, reroll: 30, shards: { Celestial: 2 }, label: "5,000 Gems + 30 Reroll + 2 Celestial" }
};
const ACHIEVEMENT_DEFAULT_TIER = { General: 1, Milestones: 2, Progression: 2, References: 3 };
// Per-achievement difficulty overrides (anything not listed uses its category default).
const ACHIEVEMENT_TIERS = {
    // --- grindy milestones scale up ---
    ms_gems_100k: 3, ms_gems_1m: 4, ms_kills_10k: 3, ms_summ_1000: 4,
    ms_matches_100: 3, ms_playtime_10h: 3, ms_earned_1m: 4,
    ms_collect_100: 3, ms_own_celestial: 3, ms_own_ascender: 4,
    ms_all_rarities: 3, ms_flawless: 3, ms_maxlevel: 3, ms_wandering: 4,
    // --- late-game progression ---
    pg_all_story: 4, pg_all_raids: 4, pg_nightmare: 3,
    pg_infinite_25: 3, pg_infinite_50: 4, pg_infinite_75: 4, pg_infinite_100: 4, pg_infinite_150: 4, pg_infinite_200: 4, pg_looping_5: 3, pg_soul_society: 3,
    // --- the hardest secret interactions ---
    ref_nine_ropes: 4, ref_record_holder: 4, ref_record_breaker: 4,
    ref_gutter: 4, ref_adapt: 4, ref_dessert: 4
};

/* ---------- COLLECTION REWARDS ----------
   The Collection is a permanent discovery log: obtain something once and it's recorded forever,
   even if you sell or fuse it away. Each first-time discovery pays out by rarity. */
const COLLECTION_REWARDS = {
    // Secret sits between Celestial and Ascender. Without an entry here a Secret fell back to the
    // 50-gem default, so the Inverted Spear of Heaven paid less than a Rare.
    unit:  { Rare: 50, Epic: 100, Legendary: 250, Mythic: 500, Celestial: 1000, Secret: 1750, Ascender: 2500 },
    equip: { Rare: 75, Epic: 125, Legendary: 300, Mythic: 600, Celestial: 1200, Secret: 1800 },
    pet:   { Rare: 100, Epic: 200, Legendary: 400, Mythic: 800, Secret: 1500 },
    item:  { default: 75 }
};
const COLLECTION_CATEGORIES = [
    { key: 'units',  kind: 'unit',  name: 'Units',     icon: '🦸' },
    { key: 'equips', kind: 'equip', name: 'Equipment', icon: '⚔️' },
    { key: 'pets',   kind: 'pet',   name: 'Pets',      icon: '🐾' },
    { key: 'items',  kind: 'item',  name: 'Items',     icon: '📦' }
];