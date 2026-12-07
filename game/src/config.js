// The Amber Reach — tuning constants, palette, and the sector's cast:
// planets, investigation sites, dock upgrades, and contract stages.
// Everything gameplay-shaped lives here as data so the systems in
// ship.js, rover.js, and missions.js stay small and readable.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;
export const SECTOR_HALF_SIZE = 2600;

export const PALETTE = {
  deepSpace: '#070d1f',
  panelFill: 'rgba(8, 16, 36, 0.86)',
  panelEdge: 'rgba(120, 180, 220, 0.45)',
  amber: '#f2b24a',
  amberSoft: '#ffd98a',
  teal: '#57d6c9',
  tealDeep: '#1d7f7a',
  cream: '#f4ecd9',
  creamDim: '#b9b2a0',
  danger: '#ff6b5e',
  good: '#7fe08a',
  violet: '#b48cff',
};

// Sun sits up and to the right; planet shadows fall down-left of each world.
export const SUN_DIRECTION = { x: 0.72, y: -0.69 };

export const SHIP_TUNING = {
  radius: 15,
  turnRate: 2.9,
  thrustAccel: 150,
  boostAccel: 285,
  brakeDamping: 1.9,
  thrustFuelPerSecond: 2.2,
  boostFuelPerSecond: 5.1,
  oxygenPerSecond: 0.55,
  maxFuel: 100,
  maxOxygen: 100,
  maxHull: 100,
  scanRangeFromSurface: 350,
  planetScanSeconds: 1.6,
  siteScanSeconds: 2.2,
  landingMaxSpeed: 95,
  landingExtraRange: 130,
  dockRange: 190,
  dockMaxSpeed: 110,
  gravityAtSurface: 26,
  gravityReachFactor: 3.2,
  collisionSafeSpeed: 60,
  collisionDamagePerSpeed: 0.09,
  collisionDamageCap: 18,
  asteroidDamageCap: 7,
  flarePeriodSeconds: 78,
  flareWarningSeconds: 5,
  flareDamage: 6,
  scoopFuelPerSecond: 7,
};

export const ROVER_TUNING = {
  radius: 13,
  maxSpeed: 215,
  acceleration: 620,
  friction: 3.4,
  oxygenSeconds: 95,
  playRadius: 1400,
  collectRadius: 34,
  hazardSlowFactor: 0.5,
  obeliskScanSeconds: 1.2,
  obeliskScanRange: 110,
};

export const DATA_VALUES = {
  chartPlanet: 40,
  investigateSite: 80,
  sample: 10,
  ruinScan: 25,
  missionStageBonus: 30,
  ringResonance: 20,
  atlasGroupBonus: 60,
  moonSighting: 15,
  signalAnswer: 35,
};

// The six sample kinds the atlas collects. Five grow on the
// landable worlds; the sixth is dust scooped from the Amber
// Comet's tail. Each kind has its own crystal colour and shape
// so a surface node reads as a specific find, not generic loot.
export const SAMPLE_KINDS = [
  { id: 'tide-crystals', name: 'Tide crystals', source: 'Miren shallows', planetId: 'miren', color: '#8fe3e0', deep: '#1d7f7a', shape: 'shard' },
  { id: 'cryo-cores', name: 'Cryo cores', source: 'Threnos ice', planetId: 'threnos', color: '#dff4ff', deep: '#6f9fc4', shape: 'core' },
  { id: 'ember-shards', name: 'Ember shards', source: 'Caldera-9 crust', planetId: 'caldera', color: '#ffb06a', deep: '#8a3d16', shape: 'ember' },
  { id: 'etched-tablets', name: 'Etched tablets', source: 'Ostra ruins', planetId: 'ostra', color: '#f7dc9f', deep: '#8a5a26', shape: 'tablet' },
  { id: 'lumen-prisms', name: 'Lumen prisms', source: 'Lumen Minor fields', planetId: 'lumen', color: '#d9c2ff', deep: '#5a3a9a', shape: 'prism' },
  { id: 'comet-dust', name: 'Amber comet dust', source: 'Amber Comet tail', planetId: null, color: '#ffd98a', deep: '#b97e2e', shape: 'dust' },
];

export function sampleKindForPlanet(planetId) {
  return SAMPLE_KINDS.find((kind) => kind.planetId === planetId) ?? null;
}

export const DOCK_PRICES = {
  refuel: 15,
  repair: 20,
};

// Five strong refits. The dock sells these plus refuel and
// repair — seven big services, each readable at a glance.
export const UPGRADE_CATALOG = [
  { id: 'ion-engine', name: 'Ion Engine Mk II', price: 60, blurb: 'Thrust +35% · boost sips fuel' },
  { id: 'long-tank', name: 'Long Tank', price: 70, blurb: 'Fuel + O2 capacity +50%' },
  { id: 'deep-scanner', name: 'Deep Scanner', price: 80, blurb: 'Scan range +60% · speed +40%' },
  { id: 'plated-hull', name: 'Plated Hull', price: 90, blurb: 'Hull +60 · impacts -30%' },
  { id: 'rover-treads', name: 'Rover Treads', price: 70, blurb: 'Rover +40% · hazards bite half' },
];

// The six worlds of the Amber Reach. x/y are sector units from Anchorhold.
// Six big, readable worlds beat nine small ones: every planet on
// the chart is a place the captain can name at a glance.
export const PLANET_DEFINITIONS = [
  {
    id: 'vesper', name: 'Vesper Prime', kind: 'gas-giant', classLabel: 'Ringed gas giant',
    x: 980, y: -380, radius: 152, landable: false, sampleName: null,
    base: '#e8a34e', light: '#ffd98a', dark: '#8a4d1d', accent: '#fff3d6',
    chartLine: 'Amber storms circle a calm, bright eye.',
  },
  {
    id: 'miren', name: 'Miren', kind: 'ocean', classLabel: 'Ocean world',
    x: 1780, y: 680, radius: 96, landable: true, sampleName: 'tide crystals',
    base: '#2e8fb8', light: '#8fe3e0', dark: '#124a6b', accent: '#d9fff4',
    chartLine: 'Shallow seas glitter with tide crystals.',
  },
  {
    id: 'threnos', name: 'Threnos', kind: 'ice', classLabel: 'Ice world',
    x: -1400, y: -900, radius: 86, landable: true, sampleName: 'cryo cores',
    base: '#cfe8f5', light: '#ffffff', dark: '#6f9fc4', accent: '#9fd8ff',
    chartLine: 'Cracked ice fields hide bright cryo cores.',
  },
  {
    id: 'caldera', name: 'Caldera-9', kind: 'volcanic', classLabel: 'Volcanic world',
    x: -1900, y: 1200, radius: 92, landable: true, sampleName: 'ember shards',
    base: '#7a2d1c', light: '#ff9a4d', dark: '#33100a', accent: '#ffc46b',
    chartLine: 'Lava rivers braid a black, ember-lit crust.',
  },
  {
    id: 'ostra', name: 'Ostra', kind: 'desert', classLabel: 'Desert world',
    x: 400, y: 1400, radius: 88, landable: true, sampleName: 'etched tablets',
    base: '#d9a45f', light: '#f7dc9f', dark: '#8a5a26', accent: '#fff0c4',
    chartLine: 'Ruined obelisks stand over etched tablets.',
  },
  {
    id: 'lumen', name: 'Lumen Minor', kind: 'crystal', classLabel: 'Crystal world',
    x: -700, y: 1600, radius: 80, landable: true, sampleName: 'lumen prisms',
    base: '#8f6fe8', light: '#d9c2ff', dark: '#3c2470', accent: '#f2e6ff',
    chartLine: 'Violet prisms ring like struck glass.',
  },
];

export const SITE_DEFINITIONS = [
  {
    id: 'hollow-saint', name: 'Hollow Saint', classLabel: 'Derelict survey ship',
    x: -1960, y: -340, radius: 46,
    chartLine: 'The Hollow Saint drifts silent, logs intact.',
  },
  {
    id: 'choir', name: 'The Choir', classLabel: 'Signal anomaly',
    x: 2350, y: -1100, radius: 54,
    chartLine: 'The Choir sings in stacked harmonics.',
  },
];

export const CONTRACT_STAGES = [
  { id: 'chart-three', title: 'Chart 3 worlds', hint: 'Fly close and hold E to scan a world. Six worlds await.', goal: 3 },
  { id: 'recover-samples', title: 'Recover 6 samples', hint: 'Land with L, drive the rover, gather glowing nodes.', goal: 6 },
  { id: 'hollow-saint', title: 'Investigate the Hollow Saint', hint: 'Find the derelict ship west of Anchorhold and scan it.', goal: 1 },
  { id: 'the-choir', title: 'Scan The Choir anomaly', hint: 'Trace the signal to the far north-east and scan it.', goal: 1 },
  { id: 'atlas-finds', title: 'File 12 atlas finds', hint: 'Worlds, sample kinds, anomalies, moons — press Tab for the atlas.', goal: 12 },
  { id: 'return-home', title: 'Return to Anchorhold Station', hint: 'Dock with F to complete the expedition.', goal: 1 },
];

export const RUIN_LORE_LINES = [
  'Obelisk I: "We counted the amber storms and stayed."',
  'Obelisk II: "The rings hum when the Lantern passes."',
  'Obelisk III: "Chart the choir, then come home."',
];
