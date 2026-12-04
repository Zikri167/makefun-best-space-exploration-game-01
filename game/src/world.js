// World building: turns a seed into the Amber Reach sector — station,
// planets, sites, the asteroid belt, starfield, nebula backdrop — and
// generates a surface map for each landable planet on demand.
import { makeSeededRandom, randomRange, randomInt, hashStringToSeed } from './random.js';
import { PLANET_DEFINITIONS, SITE_DEFINITIONS, SECTOR_HALF_SIZE, ROVER_TUNING } from './config.js';

export function buildSector(seed) {
  const random = makeSeededRandom(seed * 7919 + 13);

  const planets = PLANET_DEFINITIONS.map((definition, index) => {
    const jitterX = index === 0 ? 0 : randomRange(random, -60, 60);
    const jitterY = index === 0 ? 0 : randomRange(random, -60, 60);
    return {
      ...definition,
      x: definition.x + jitterX,
      y: definition.y + jitterY,
      r: definition.radius,
      charted: false,
      scanProgress: 0,
      ringResonanceDone: false,
      surface: null,
      seedOffset: randomRange(random, 0, Math.PI * 2),
      moons: buildMoons(random, definition),
    };
  });

  const sites = SITE_DEFINITIONS.map((definition) => ({
    ...definition,
    r: definition.radius,
    charted: false,
    investigated: false,
    scanProgress: 0,
    pulsePhase: randomRange(random, 0, Math.PI * 2),
  }));

  return {
    seed,
    station: { x: 0, y: 0, r: 58, name: 'Anchorhold Station' },
    planets,
    sites,
    asteroids: buildAsteroidBelt(random),
    starLayers: buildStarLayers(random),
    nebulaTile: buildNebulaTile(seed),
    comets: buildComets(random),
  };
}

function buildMoons(random, definition) {
  if (!definition.landable && definition.id !== 'vesper') return [];
  const count = definition.id === 'vesper' ? 2 : randomInt(random, 0, 1);
  const moons = [];
  for (let i = 0; i < count; i++) {
    moons.push({
      orbitRadius: definition.radius * randomRange(random, 1.9, 2.6),
      size: randomRange(random, 7, 13),
      phase: randomRange(random, 0, Math.PI * 2),
      speed: randomRange(random, 0.03, 0.07),
      shade: randomRange(random, 0.55, 0.95),
    });
  }
  return moons;
}

function buildAsteroidBelt(random) {
  const asteroids = [];
  for (let i = 0; i < 74; i++) {
    const angle = randomRange(random, 0, Math.PI * 2);
    const ringRadius = 1260 + randomRange(random, -190, 190);
    const x = Math.cos(angle) * ringRadius;
    const y = Math.sin(angle) * ringRadius;
    if (Math.hypot(x, y) < 300) continue;
    const radius = randomRange(random, 13, 34);
    const points = [];
    const corners = randomInt(random, 7, 10);
    for (let c = 0; c < corners; c++) {
      const a = (c / corners) * Math.PI * 2;
      const d = radius * randomRange(random, 0.62, 1.05);
      points.push({ x: Math.cos(a) * d, y: Math.sin(a) * d });
    }
    asteroids.push({
      x, y, r: radius * 0.85, points,
      angle: randomRange(random, 0, Math.PI * 2),
      spin: randomRange(random, -0.25, 0.25),
      shade: randomRange(random, 0.5, 1),
    });
  }
  return asteroids;
}

function buildStarLayers(random) {
  const layers = [];
  const specs = [
    { count: 260, parallax: 0.18, size: 1.1, alpha: 0.5 },
    { count: 170, parallax: 0.38, size: 1.6, alpha: 0.75 },
    { count: 90, parallax: 0.62, size: 2.3, alpha: 1 },
  ];
  for (const spec of specs) {
    const stars = [];
    for (let i = 0; i < spec.count; i++) {
      stars.push({
        x: randomRange(random, 0, 1600),
        y: randomRange(random, 0, 1000),
        twinkle: randomRange(random, 0, Math.PI * 2),
        warm: random() < 0.3,
      });
    }
    layers.push({ ...spec, stars });
  }
  return layers;
}

function buildComets(random) {
  const comets = [];
  for (let i = 0; i < 3; i++) {
    comets.push({
      x: randomRange(random, -2400, 2400),
      y: randomRange(random, -2400, 2400),
      angle: randomRange(random, 0, Math.PI * 2),
      speed: randomRange(random, 55, 95),
      tail: randomRange(random, 130, 220),
    });
  }
  return comets;
}

// A 512x512 nebula tile, drawn once. The renderer mirrors it in a 2x2
// pattern so the backdrop repeats with no visible seams.
function buildNebulaTile(seed) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const random = makeSeededRandom(seed * 104729 + 7);
  const tints = [
    'rgba(46, 90, 160,',
    'rgba(28, 130, 140,',
    'rgba(120, 70, 160,',
    'rgba(190, 120, 40,',
  ];
  for (let i = 0; i < 46; i++) {
    const x = randomRange(random, 0, size);
    const y = randomRange(random, 0, size);
    const radius = randomRange(random, 60, 210);
    const tint = tints[i % tints.length];
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `${tint}0.16)`);
    gradient.addColorStop(0.55, `${tint}0.06)`);
    gradient.addColorStop(1, `${tint}0)`);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

// Surface maps: a lander pad at the origin of surface space, glowing
// sample nodes, hazards on the harsh worlds, obelisks on Ostra, and
// scattered decor. Built once per planet, then kept.
export function buildSurface(planet, sectorSeed) {
  if (planet.surface) return planet.surface;
  const random = makeSeededRandom(sectorSeed * 31 + hashStringToSeed(planet.id));
  const reach = ROVER_TUNING.playRadius;

  const nodes = [];
  const nodeCount = randomInt(random, 6, 7);
  for (let i = 0; i < nodeCount; i++) {
    const angle = (i / nodeCount) * Math.PI * 2 + randomRange(random, -0.4, 0.4);
    const distance = randomRange(random, 260, reach - 220);
    nodes.push({
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      taken: false,
      glowPhase: randomRange(random, 0, Math.PI * 2),
      size: randomRange(random, 0.8, 1.3),
    });
  }

  const hazards = [];
  if (planet.kind === 'volcanic' || planet.kind === 'ice') {
    const hazardCount = planet.kind === 'volcanic' ? 6 : 7;
    for (let i = 0; i < hazardCount; i++) {
      const angle = randomRange(random, 0, Math.PI * 2);
      const distance = randomRange(random, 240, reach - 260);
      hazards.push({
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
        r: randomRange(random, 70, 130),
        wobble: randomRange(random, 0, Math.PI * 2),
      });
    }
  }

  const obelisks = [];
  if (planet.kind === 'desert') {
    for (let i = 0; i < 3; i++) {
      const angle = i * 2.2 + 0.6;
      obelisks.push({
        x: Math.cos(angle) * randomRange(random, 420, 760),
        y: Math.sin(angle) * randomRange(random, 420, 760),
        scanned: false,
        scanProgress: 0,
        loreIndex: i,
      });
    }
  }

  const decor = [];
  for (let i = 0; i < 260; i++) {
    const angle = randomRange(random, 0, Math.PI * 2);
    const distance = Math.sqrt(random()) * (reach - 60);
    decor.push({
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      kind: random() < 0.42 ? 'rock' : 'tuft',
      size: randomRange(random, 5, 20),
      turn: randomRange(random, 0, Math.PI * 2),
      shade: randomRange(random, 0.6, 1.15),
    });
  }

  const patches = [];
  for (let i = 0; i < 95; i++) {
    const angle = randomRange(random, 0, Math.PI * 2);
    const distance = Math.sqrt(random()) * reach;
    patches.push({
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      r: randomRange(random, 36, 130),
      shade: randomRange(random, -0.14, 0.14),
    });
  }

  const speckles = [];
  for (let i = 0; i < 320; i++) {
    const angle = randomRange(random, 0, Math.PI * 2);
    const distance = Math.sqrt(random()) * reach;
    speckles.push({
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      r: randomRange(random, 1.6, 4.6),
      bright: random() < 0.5,
    });
  }

  // Supply crates and a beacon the crew left beside the pad.
  const crates = [
    { x: 74, y: 40, size: 15, turn: 0.3 },
    { x: 92, y: 24, size: 11, turn: -0.2 },
    { x: 66, y: 62, size: 9, turn: 0.8 },
    { x: -70, y: 48, size: 12, turn: 0.1 },
  ];

  // Shallow tide pools on the ocean world.
  const pools = [];
  if (planet.kind === 'ocean') {
    for (let i = 0; i < 8; i++) {
      const angle = randomRange(random, 0, Math.PI * 2);
      const distance = randomRange(random, 180, reach - 240);
      pools.push({
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
        rx: randomRange(random, 70, 150),
        ry: randomRange(random, 34, 70),
        turn: randomRange(random, 0, Math.PI),
      });
    }
  }

  planet.surface = {
    planetId: planet.id,
    pad: { x: 0, y: 0 },
    nodes,
    hazards,
    obelisks,
    decor,
    patches,
    speckles,
    crates,
    pools,
  };
  return planet.surface;
}

export function clampToSector(value) {
  return Math.max(-SECTOR_HALF_SIZE, Math.min(SECTOR_HALF_SIZE, value));
}
