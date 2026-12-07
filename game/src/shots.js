// Deterministic screenshot staging. A `?shot=` query parameter puts
// the game into a composed, frozen moment — cover, surface, chart,
// or dock — then raises window.__shotReady for the capture pipeline.
// These are real game states, arranged the way a good expedition
// would actually reach them.
import { buildSurface } from './world.js';
import { createRover } from './rover.js';
import { spawnParticle, updateParticles } from './ship.js';
import { seedAtlasFinds } from './atlas.js';

export function parseShotRequest() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seed = Number(params.get('seed') ?? 7);
  return { shot, seed: Number.isFinite(seed) ? seed : 7 };
}

function setLog(state, entries) {
  state.exp.log = entries.map(([at, text]) => ({ at, text }));
}

function chartWorlds(state, ids) {
  for (const planet of state.sector.planets) {
    if (ids.includes(planet.id)) planet.charted = true;
  }
  state.exp.chartedCount = ids.length;
}

function scanAnomalies(state, ids) {
  for (const anomaly of state.sector.anomalies) {
    if (ids.includes(anomaly.id)) {
      anomaly.scanned = true;
      anomaly.charted = true;
    }
  }
  state.exp.anomaliesFound = ids.length;
}

// Raise a distress signal at a chosen spot, mid-countdown, the
// way the events system would have raised it in real flight.
function raiseStagedSignal(state, x, y, secondsLeft) {
  state.signal.active = {
    id: 'signal-staged',
    kind: 'distress-signal',
    name: 'Drift pod K-7',
    classLabel: 'Distress signal',
    x,
    y,
    r: 30,
    charted: false,
    investigated: false,
    scanned: false,
    scanProgress: 0,
    raisedAt: state.time - 40,
    expiresAt: state.time + secondsLeft,
    pulsePhase: 0,
  };
  state.signal.raised = 1;
}

function stageCover(state) {
  const vesper = state.sector.planets[0];
  const miren = state.sector.planets[1];
  chartWorlds(state, ['vesper', 'miren', 'threnos', 'caldera']);
  scanAnomalies(state, ['amber-bloom']);
  state.mode = 'space';
  state.time = 214;
  state.exp.data = 168;
  state.exp.dataEarned = 318;
  state.exp.samples = 5;
  state.exp.stageIndex = 1;
  state.upgrades = ['deep-scanner'];
  state.ship.fuel = 68;
  state.ship.oxygen = 82;
  state.ship.hull = 91;
  state.ship.x = vesper.x - 412;
  state.ship.y = vesper.y + 30;
  state.ship.vx = 42;
  state.ship.vy = 18;
  state.ship.angle = 0.32;
  state.ship.thrustLevel = 1;
  state.ship.boosting = true;
  state.ship.rcsSide = 1;
  state.ship.scanning = true;
  // Stage the sector's living details inside the cover frame: the
  // Amber Comet crossing above the Lantern, and Vesper's moons on
  // the lit side of their orbits where the camera can see them.
  const heroComet = state.sector.comets[0];
  heroComet.x = vesper.x + 78;
  heroComet.y = vesper.y - 176;
  heroComet.angle = -0.6;
  for (const moon of vesper.moons) {
    const wanted = moon.name === 'Sable' ? 3.9 : 1.9;
    moon.phase = wanted - state.time * moon.speed;
  }
  vesper.scanProgress = 0.62;
  state.ship.scanTarget = { target: vesper, kind: 'ring', surfaceDistance: 120, duration: 2.6 };
  state.waypoint = { x: miren.x, y: miren.y, label: 'Miren' };
  // A distress call burning at the frame's lower-left edge and
  // an atlas already filling: the cover's next decisions.
  raiseStagedSignal(state, state.ship.x - 30, state.ship.y + 188, 96);
  seedAtlasFinds(state, [
    'world:vesper', 'world:miren', 'world:threnos', 'world:caldera',
    'sample:tide-crystals', 'sample:ember-shards',
    'anomaly:amber-bloom', 'moon:Sable',
  ]);
  state.camera.x = state.ship.x + 218;
  state.camera.y = state.ship.y - 8;
  state.camera.zoom = 1.02;
  state.exp.toast = { text: 'ANOMALY — Amber Bloom scanned · +50 DATA', until: state.time + 999, bodyId: 'amber-bloom' };
  setLog(state, [
    [206, 'Anomaly scanned: Amber Bloom +50 DATA'],
    [188, 'Amber crystals bloom where no world ever was.'],
    [162, 'Sample secured: tide crystals +10 DATA'],
    [134, 'Contract complete: Chart 3 worlds +30 DATA'],
    [98, 'Charted Caldera-9 — Volcanic world'],
    [52, 'Charted Vesper Prime — Ringed gas giant'],
  ]);
  state.promptText = 'Scanning Vesper Prime ring resonance…';
}

function stageSurface(state) {
  const miren = state.sector.planets[1];
  chartWorlds(state, ['vesper', 'miren', 'threnos']);
  scanAnomalies(state, ['amber-bloom']);
  seedAtlasFinds(state, [
    'world:vesper', 'world:miren', 'world:threnos',
    'sample:tide-crystals', 'sample:cryo-cores',
    'anomaly:amber-bloom', 'moon:Tidelet',
  ]);
  state.mode = 'surface';
  state.time = 312;
  state.exp.data = 124;
  state.exp.dataEarned = 214;
  state.exp.samples = 4;
  state.exp.stageIndex = 1;
  state.upgrades = ['rover-treads'];
  state.currentPlanet = miren;
  state.surface = buildSurface(miren, state.sector.seed);
  state.rover = createRover(state.surface);
  const nodes = state.surface.nodes;
  const heroNode = nodes.reduce((best, node) =>
    Math.hypot(node.x, node.y) < Math.hypot(best.x, best.y) ? node : best, nodes[0]);
  state.rover.x = heroNode.x - 165;
  state.rover.y = heroNode.y + 78;
  state.rover.heading = Math.atan2(heroNode.y - state.rover.y, heroNode.x - state.rover.x);
  state.rover.oxygen = 74;
  // The drive out from the pad, still written in the wet ground.
  state.rover.tracks = [];
  const trackSteps = 26;
  for (let i = 0; i < trackSteps; i++) {
    const t = i / trackSteps;
    const curve = Math.sin(t * Math.PI) * 42;
    state.rover.tracks.push({
      x: state.surface.pad.x + (state.rover.x - state.surface.pad.x) * t,
      y: state.surface.pad.y + (state.rover.y - state.surface.pad.y) * t + curve,
      heading: state.rover.heading,
      age: (1 - t) * 30,
    });
  }
  nodes.forEach((node, index) => {
    if (node !== heroNode && index % 3 === 2) node.taken = true;
  });
  state.camera.x = (state.rover.x + state.surface.pad.x) / 2 + 30;
  state.camera.y = (state.rover.y + state.surface.pad.y) / 2;
  state.camera.zoom = 1.18;
  state.exp.toast = { text: 'SAMPLE — tide crystals secured · +10 DATA', until: state.time + 999, bodyId: 'miren' };
  setLog(state, [
    [298, 'Sample secured: tide crystals +10 DATA'],
    [264, 'Landed on Miren — rover deployed.'],
    [231, 'Anomaly scanned: Amber Bloom +50 DATA'],
    [205, 'Amber crystals bloom where no world ever was.'],
    [172, 'Charted Miren — Ocean world'],
    [140, 'Charted Vesper Prime — Ringed gas giant'],
  ]);
  state.promptText = 'Gather glowing sample nodes';
}

function stageChart(state) {
  const miren = state.sector.planets[1];
  chartWorlds(state, ['vesper', 'miren', 'threnos', 'caldera']);
  scanAnomalies(state, ['amber-bloom']);
  state.sector.sites[0].investigated = true;
  state.sector.sites[0].charted = true;
  state.mode = 'space';
  state.chartOpen = true;
  state.time = 486;
  state.exp.data = 212;
  state.exp.dataEarned = 468;
  state.exp.samples = 6;
  state.exp.sitesDone = 1;
  state.exp.ruinsScanned = 1;
  state.exp.stageIndex = 3;
  state.upgrades = ['deep-scanner', 'long-tank'];
  state.ship.x = 1250;
  state.ship.y = 1050;
  state.ship.angle = 0.5;
  state.ship.fuel = 74;
  state.ship.oxygen = 88;
  state.ship.hull = 93;
  state.waypoint = { x: miren.x, y: miren.y, label: 'Miren' };
  raiseStagedSignal(state, 2100, -200, 118);
  seedAtlasFinds(state, [
    'world:vesper', 'world:miren', 'world:threnos', 'world:caldera',
    'sample:tide-crystals', 'sample:cryo-cores', 'sample:ember-shards',
    'anomaly:amber-bloom', 'site:hollow-saint',
    'moon:Sable', 'moon:Tidelet',
  ]);
  state.camera.x = state.ship.x;
  state.camera.y = state.ship.y;
  setLog(state, [
    [462, 'Investigated Hollow Saint +80 DATA'],
    [430, 'The Hollow Saint drifts silent, logs intact.'],
    [388, 'Anomaly scanned: Amber Bloom +50 DATA'],
    [340, 'Charted Caldera-9 — Volcanic world'],
    [296, 'Sample secured: ember shards +10 DATA'],
    [240, 'Charted Threnos — Ice world'],
  ]);
}

function stageDock(state) {
  chartWorlds(state, ['vesper', 'miren', 'threnos', 'caldera']);
  scanAnomalies(state, ['amber-bloom']);
  state.mode = 'dock';
  state.time = 400;
  state.exp.data = 186;
  state.exp.dataEarned = 372;
  state.exp.samples = 5;
  state.exp.stageIndex = 1;
  state.upgrades = ['ion-engine', 'deep-scanner'];
  state.ship.x = state.sector.station.x + 96;
  state.ship.y = state.sector.station.y + 44;
  state.ship.angle = -0.4;
  state.ship.fuel = 54;
  state.ship.oxygen = 100;
  state.ship.hull = 82;
  state.camera.x = state.sector.station.x + 150;
  state.camera.y = state.sector.station.y + 8;
  state.camera.zoom = 1.5;
  setLog(state, [
    [398, 'Docked at Anchorhold Station.'],
    [372, 'Upgrade fitted: Deep Scanner.'],
    [340, 'Anomaly scanned: Amber Bloom +50 DATA'],
    [301, 'Charted Caldera-9 — Volcanic world'],
    [255, 'Contract complete: Chart 3 worlds +30 DATA'],
    [210, 'Charted Threnos — Ice world'],
  ]);
}

// The atlas late in a strong expedition: five worlds charted,
// five sample kinds filed, both wrecks and two anomalies
// scanned, three moons sighted — 17 of 22 finds, grade A,
// one leg from home.
function stageAtlas(state) {
  const miren = state.sector.planets[1];
  chartWorlds(state, ['vesper', 'miren', 'threnos', 'caldera', 'ostra']);
  scanAnomalies(state, ['amber-bloom', 'kestrel-hulk']);
  state.sector.sites[0].investigated = true;
  state.sector.sites[0].charted = true;
  state.sector.sites[1].investigated = true;
  state.sector.sites[1].charted = true;
  seedAtlasFinds(state, [
    'world:vesper', 'world:miren', 'world:threnos', 'world:caldera', 'world:ostra',
    'sample:tide-crystals', 'sample:cryo-cores', 'sample:ember-shards', 'sample:etched-tablets', 'sample:comet-dust',
    'anomaly:amber-bloom', 'anomaly:kestrel-hulk', 'site:hollow-saint', 'site:choir',
    'moon:Sable', 'moon:Wick', 'moon:Tidelet',
  ]);
  state.mode = 'space';
  state.atlasOpen = true;
  state.time = 642;
  state.exp.data = 238;
  state.exp.dataEarned = 864;
  state.exp.samples = 9;
  state.exp.sitesDone = 2;
  state.exp.ruinsScanned = 2;
  state.exp.stageIndex = 5;
  state.upgrades = ['ion-engine', 'deep-scanner', 'long-tank'];
  state.ship.x = 600;
  state.ship.y = 900;
  state.ship.angle = -0.4;
  state.ship.fuel = 71;
  state.ship.oxygen = 86;
  state.ship.hull = 94;
  state.waypoint = { x: miren.x, y: miren.y, label: 'Miren' };
  state.camera.x = state.ship.x;
  state.camera.y = state.ship.y;
  setLog(state, [
    [618, 'Moon sighted: Wick +15 DATA'],
    [584, 'Amber Comet tail sampled +15 DATA'],
    [540, 'Investigated The Choir +80 DATA'],
    [498, 'Sample secured: etched tablets +10 DATA'],
    [452, 'Anomaly scanned: Kestrel Hulk +45 DATA'],
    [410, 'Charted Ostra — Desert world'],
  ]);
}

export function stageShot(state, shotName) {
  state.stagedShot = shotName;
  if (shotName === 'cover') stageCover(state);
  else if (shotName === 'surface') stageSurface(state);
  else if (shotName === 'chart') stageChart(state);
  else if (shotName === 'atlas') stageAtlas(state);
  else if (shotName === 'dock') stageDock(state);
  else stageCover(state);
}

// A light animation pass for staged shots: plume particles and time
// advance so the frozen frame still breathes, then main.js stops.
export function updateShotFrame(state, dt) {
  state.time += dt;
  const ship = state.ship;
  if (state.mode === 'space' && ship.thrustLevel > 0) {
    for (let i = 0; i < 3; i++) {
      const spread = (Math.sin(state.time * 31 + i * 2.3)) * 0.16;
      const back = ship.angle + Math.PI + spread;
      spawnParticle(state, {
        x: ship.x + Math.cos(ship.angle + Math.PI) * 16,
        y: ship.y + Math.sin(ship.angle + Math.PI) * 16,
        vx: Math.cos(back) * 150,
        vy: Math.sin(back) * 150,
        maxLife: 0.5,
        size: 4,
        color: 'rgba(140,220,255,0.8)',
        kind: 'thrust',
      });
    }
  }
  updateParticles(state, dt);
}
