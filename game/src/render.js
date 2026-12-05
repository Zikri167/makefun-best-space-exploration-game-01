// All canvas drawing for the space and surface scenes: nebula and
// starfield, textured planets, the station, the Lantern, derelict
// sites, surface terrain, and the full-screen sector chart.
// HUD panels live in hud.js; this module draws the world itself.
import { VIEW_WIDTH, VIEW_HEIGHT, PALETTE, SUN_DIRECTION, SECTOR_HALF_SIZE } from './config.js';
import { makeSeededRandom, randomRange, hashStringToSeed } from './random.js';
import { distanceBetween, shipShelteredFromFlare, fullTankReachOf, currentFuelReachOf } from './ship.js';

export function roundRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.arcTo(x + width, y, x + width, y + r, r);
  ctx.lineTo(x + width, y + height - r);
  ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
  ctx.lineTo(x + r, y + height);
  ctx.arcTo(x, y + height, x, y + height - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

export function drawPanel(ctx, x, y, width, height) {
  roundRectPath(ctx, x, y, width, height, 8);
  ctx.fillStyle = PALETTE.panelFill;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function worldToScreen(state, x, y) {
  const camera = state.camera;
  const shakeX = camera.shake > 0 ? Math.sin(state.time * 71) * camera.shake : 0;
  const shakeY = camera.shake > 0 ? Math.cos(state.time * 83) * camera.shake : 0;
  return {
    x: (x - camera.x) * camera.zoom + VIEW_WIDTH / 2 + shakeX,
    y: (y - camera.y) * camera.zoom + VIEW_HEIGHT / 2 + shakeY,
  };
}

export function screenToWorld(state, x, y) {
  const camera = state.camera;
  return {
    x: (x - VIEW_WIDTH / 2) / camera.zoom + camera.x,
    y: (y - VIEW_HEIGHT / 2) / camera.zoom + camera.y,
  };
}

function isOnScreen(point, margin) {
  return point.x > -margin && point.x < VIEW_WIDTH + margin && point.y > -margin && point.y < VIEW_HEIGHT + margin;
}

// ---- backdrop -------------------------------------------------------------

// Each quadrant of the Reach has its own nebula weather: amber
// storms north-east, violet haze north-west, teal shallows
// south-east, deep indigo south-west. The washes are anchored in
// world space at parallax depth, so flying changes the sky.
const QUADRANT_WASHES = [
  { x: 1500, y: -1400, radius: 1900, color: 'rgba(232,150,60,' },
  { x: -1500, y: -1400, radius: 1900, color: 'rgba(130,90,210,' },
  { x: 1500, y: 1400, radius: 1900, color: 'rgba(50,170,160,' },
  { x: -1500, y: 1400, radius: 1900, color: 'rgba(50,80,180,' },
];

function drawQuadrantWashes(ctx, state) {
  for (const wash of QUADRANT_WASHES) {
    const x = (wash.x - state.camera.x * 0.12) * 0.55 + VIEW_WIDTH / 2;
    const y = (wash.y - state.camera.y * 0.12) * 0.55 + VIEW_HEIGHT / 2;
    const radius = wash.radius * 0.55;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `${wash.color}0.20)`);
    gradient.addColorStop(0.6, `${wash.color}0.08)`);
    gradient.addColorStop(1, `${wash.color}0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }
}

function drawNebula(ctx, state) {
  const tile = state.sector.nebulaTile;
  const size = 512;
  const offsetX = -((state.camera.x * 0.12) % (size * 2));
  const offsetY = -((state.camera.y * 0.12) % (size * 2));
  ctx.fillStyle = PALETTE.deepSpace;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  for (let ty = -1; ty < 3; ty++) {
    for (let tx = -1; tx < 4; tx++) {
      const baseX = offsetX + tx * size * 2;
      const baseY = offsetY + ty * size * 2;
      ctx.drawImage(tile, baseX, baseY, size, size);
      ctx.save();
      ctx.translate(baseX + size * 2, baseY);
      ctx.scale(-1, 1);
      ctx.drawImage(tile, 0, 0, size, size);
      ctx.restore();
      ctx.save();
      ctx.translate(baseX, baseY + size * 2);
      ctx.scale(1, -1);
      ctx.drawImage(tile, 0, 0, size, size);
      ctx.restore();
      ctx.save();
      ctx.translate(baseX + size * 2, baseY + size * 2);
      ctx.scale(-1, -1);
      ctx.drawImage(tile, 0, 0, size, size);
      ctx.restore();
    }
  }
  drawQuadrantWashes(ctx, state);
}

function drawStarLayers(ctx, state) {
  for (const layer of state.sector.starLayers) {
    for (const star of layer.stars) {
      const x = ((star.x - state.camera.x * layer.parallax) % 1600 + 1600) % 1600 - 160;
      const y = ((star.y - state.camera.y * layer.parallax) % 1000 + 1000) % 1000 - 140;
      if (x < -4 || x > VIEW_WIDTH + 4 || y < -4 || y > VIEW_HEIGHT + 4) continue;
      const twinkle = 0.75 + 0.25 * Math.sin(state.time * 2 + star.twinkle);
      ctx.globalAlpha = layer.alpha * twinkle;
      ctx.fillStyle = star.warm ? '#ffd9a0' : '#dfeaff';
      ctx.beginPath();
      ctx.arc(x, y, layer.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawComets(ctx, state) {
  const zoom = state.camera.zoom;
  for (const comet of state.sector.comets) {
    const point = worldToScreen(state, comet.x, comet.y);
    if (!isOnScreen(point, 420)) continue;
    const tailLength = comet.tail * zoom;
    const tailX = point.x - Math.cos(comet.angle) * tailLength;
    const tailY = point.y - Math.sin(comet.angle) * tailLength;
    const spread = comet.hero ? 26 : 12;

    // Broad dust tail, fanning wider as it thins.
    const dust = ctx.createLinearGradient(point.x, point.y, tailX, tailY);
    dust.addColorStop(0, comet.hero ? 'rgba(255,225,170,0.55)' : 'rgba(220,240,255,0.4)');
    dust.addColorStop(0.5, 'rgba(180,220,255,0.18)');
    dust.addColorStop(1, 'rgba(180,220,255,0)');
    ctx.fillStyle = dust;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(tailX - Math.sin(comet.angle) * spread, tailY + Math.cos(comet.angle) * spread);
    ctx.lineTo(tailX + Math.sin(comet.angle) * spread, tailY - Math.cos(comet.angle) * spread);
    ctx.closePath();
    ctx.fill();

    // Bright ion core down the middle of the tail.
    const core = ctx.createLinearGradient(point.x, point.y, tailX, tailY);
    core.addColorStop(0, 'rgba(240,250,255,0.95)');
    core.addColorStop(1, 'rgba(240,250,255,0)');
    ctx.strokeStyle = core;
    ctx.lineWidth = comet.hero ? 3.4 : 2;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(tailX, tailY);
    ctx.stroke();

    // Charged dust motes drifting off the tail, placed from game
    // time so a frozen frame still sparkles deterministically.
    ctx.fillStyle = 'rgba(215,240,255,0.8)';
    const motes = comet.hero ? 16 : 7;
    for (let i = 0; i < motes; i++) {
      const along = ((i * 0.618 + state.time * 0.02) % 1) * tailLength;
      const sway = Math.sin(state.time * 1.7 + i * 2.4) * (4 + along * 0.05);
      const mx = point.x - Math.cos(comet.angle) * along - Math.sin(comet.angle) * sway;
      const my = point.y - Math.sin(comet.angle) * along + Math.cos(comet.angle) * sway;
      ctx.globalAlpha = 0.75 * (1 - along / tailLength);
      ctx.beginPath();
      ctx.arc(mx, my, comet.hero ? 2.1 : 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Coma and head.
    const headSize = (comet.headSize ?? 3) * zoom;
    const coma = ctx.createRadialGradient(point.x, point.y, 1, point.x, point.y, headSize * 4.2);
    coma.addColorStop(0, 'rgba(255,255,255,0.95)');
    coma.addColorStop(0.35, comet.hero ? 'rgba(255,226,170,0.55)' : 'rgba(200,230,255,0.45)');
    coma.addColorStop(1, 'rgba(200,230,255,0)');
    ctx.fillStyle = coma;
    ctx.beginPath();
    ctx.arc(point.x, point.y, headSize * 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(2, headSize * 0.55), 0, Math.PI * 2);
    ctx.fill();

    if (comet.hero) {
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,233,189,0.92)';
      ctx.fillText('Amber Comet', point.x, point.y - headSize * 4.2 - 8);
    }
  }
}

// ---- planets --------------------------------------------------------------

function planetTextureRandom(planet) {
  return makeSeededRandom(hashStringToSeed(planet.id) + 99);
}

function drawPlanetSurfaceTexture(ctx, planet, radius) {
  const random = planetTextureRandom(planet);
  const r = radius;
  if (planet.kind === 'gas-giant') {
    const bands = 9;
    for (let i = 0; i < bands; i++) {
      const y = -r + (i / bands) * r * 2;
      const height = (r * 2) / bands;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,243,214,0.20)' : 'rgba(138,77,29,0.22)';
      ctx.beginPath();
      ctx.moveTo(-r, y);
      for (let x = -r; x <= r; x += r / 6) {
        ctx.lineTo(x, y + Math.sin(x * 0.05 + i * 1.7 + planet.seedOffset) * r * 0.03);
      }
      ctx.lineTo(r, y + height);
      ctx.lineTo(-r, y + height);
      ctx.closePath();
      ctx.fill();
    }
    // The calm bright eye.
    ctx.fillStyle = 'rgba(255,150,80,0.75)';
    ctx.beginPath();
    ctx.ellipse(r * 0.28, r * 0.3, r * 0.2, r * 0.11, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,210,150,0.8)';
    ctx.beginPath();
    ctx.ellipse(r * 0.28, r * 0.3, r * 0.11, r * 0.055, -0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (planet.kind === 'ocean') {
    for (let i = 0; i < 7; i++) {
      const x = randomRange(random, -r * 0.8, r * 0.8);
      const y = randomRange(random, -r * 0.8, r * 0.8);
      const blob = randomRange(random, r * 0.14, r * 0.34);
      ctx.fillStyle = i % 2 ? 'rgba(20,90,120,0.35)' : 'rgba(70,190,170,0.28)';
      ctx.beginPath();
      ctx.ellipse(x, y, blob, blob * 0.55, randomRange(random, 0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(1.4, r * 0.03);
    for (let i = 0; i < 6; i++) {
      const y = randomRange(random, -r * 0.75, r * 0.75);
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, y);
      ctx.bezierCurveTo(-r * 0.3, y - r * 0.12, r * 0.3, y + r * 0.12, r * 0.85, y - r * 0.05);
      ctx.stroke();
    }
  } else if (planet.kind === 'ice') {
    ctx.strokeStyle = 'rgba(90,150,200,0.55)';
    ctx.lineWidth = Math.max(1, r * 0.02);
    for (let i = 0; i < 8; i++) {
      let x = randomRange(random, -r * 0.7, r * 0.7);
      let y = randomRange(random, -r * 0.7, r * 0.7);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 5; step++) {
        x += randomRange(random, -r * 0.22, r * 0.22);
        y += randomRange(random, -r * 0.16, r * 0.16);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(randomRange(random, -r * 0.6, r * 0.6), randomRange(random, -r * 0.6, r * 0.6),
        randomRange(random, r * 0.1, r * 0.24), randomRange(random, r * 0.05, r * 0.12), 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (planet.kind === 'volcanic') {
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = 'rgba(20,6,4,0.4)';
      ctx.beginPath();
      ctx.ellipse(randomRange(random, -r * 0.8, r * 0.8), randomRange(random, -r * 0.8, r * 0.8),
        randomRange(random, r * 0.12, r * 0.3), randomRange(random, r * 0.08, r * 0.18), randomRange(random, 0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,140,50,0.9)';
    ctx.shadowColor = 'rgba(255,120,30,0.9)';
    ctx.shadowBlur = 6;
    ctx.lineWidth = Math.max(1.4, r * 0.028);
    for (let i = 0; i < 6; i++) {
      let x = randomRange(random, -r * 0.6, r * 0.6);
      let y = randomRange(random, -r * 0.6, r * 0.6);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 4; step++) {
        x += randomRange(random, -r * 0.2, r * 0.2);
        y += randomRange(random, -r * 0.14, r * 0.14);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  } else if (planet.kind === 'desert') {
    ctx.strokeStyle = 'rgba(138,90,38,0.4)';
    ctx.lineWidth = Math.max(1.2, r * 0.03);
    for (let i = 0; i < 7; i++) {
      const y = -r * 0.8 + i * r * 0.24;
      ctx.beginPath();
      ctx.moveTo(-r, y);
      ctx.bezierCurveTo(-r * 0.4, y - r * 0.1, r * 0.4, y + r * 0.1, r, y - r * 0.04);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(90,55,20,0.65)';
    for (let i = 0; i < 5; i++) {
      const x = randomRange(random, -r * 0.55, r * 0.55);
      const y = randomRange(random, -r * 0.5, r * 0.5);
      ctx.fillRect(x, y, r * 0.05, r * 0.11);
    }
  } else if (planet.kind === 'crystal') {
    for (let i = 0; i < 12; i++) {
      const x = randomRange(random, -r * 0.8, r * 0.8);
      const y = randomRange(random, -r * 0.8, r * 0.8);
      const size = randomRange(random, r * 0.1, r * 0.26);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(242,230,255,0.5)' : 'rgba(90,50,170,0.35)';
      ctx.beginPath();
      ctx.moveTo(x, y - size);
      ctx.lineTo(x + size * 0.55, y);
      ctx.lineTo(x, y + size);
      ctx.lineTo(x - size * 0.55, y);
      ctx.closePath();
      ctx.fill();
    }
  } else if (planet.kind === 'jungle') {
    // Canopy crowns: overlapping green domes with bright rims, and a
    // pale river winding between them.
    for (let i = 0; i < 16; i++) {
      const x = randomRange(random, -r * 0.85, r * 0.85);
      const y = randomRange(random, -r * 0.85, r * 0.85);
      const crown = randomRange(random, r * 0.14, r * 0.3);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(20,80,40,0.5)' : 'rgba(60,160,80,0.4)';
      ctx.beginPath();
      ctx.arc(x, y, crown, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(190,255,180,0.35)';
      ctx.lineWidth = Math.max(1, r * 0.018);
      ctx.beginPath();
      ctx.arc(x, y, crown * 0.82, -2.4, -0.6);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(160,240,230,0.55)';
    ctx.lineWidth = Math.max(1.6, r * 0.035);
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, r * 0.3);
    ctx.bezierCurveTo(-r * 0.3, -r * 0.25, r * 0.25, r * 0.45, r * 0.9, -r * 0.2);
    ctx.stroke();
    // Spore-light motes rising off the canopy.
    ctx.fillStyle = 'rgba(220,255,190,0.8)';
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      ctx.arc(randomRange(random, -r * 0.8, r * 0.8), randomRange(random, -r * 0.8, r * 0.8), Math.max(1, r * 0.02), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (planet.kind === 'aurora') {
    // Snowfields combed by aurora curtains near both poles.
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = 'rgba(230,248,255,0.3)';
      ctx.beginPath();
      ctx.ellipse(randomRange(random, -r * 0.6, r * 0.6), randomRange(random, -r * 0.6, r * 0.6),
        randomRange(random, r * 0.16, r * 0.34), randomRange(random, r * 0.08, r * 0.16), randomRange(random, 0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    const curtainColors = ['rgba(90,255,190,0.5)', 'rgba(140,200,255,0.45)', 'rgba(200,140,255,0.4)'];
    for (let band = 0; band < 3; band++) {
      ctx.strokeStyle = curtainColors[band];
      ctx.lineWidth = Math.max(2, r * 0.05);
      ctx.beginPath();
      const baseY = -r * (0.55 - band * 0.14);
      ctx.moveTo(-r * 0.95, baseY);
      for (let x = -r * 0.95; x <= r * 0.95; x += r / 7) {
        ctx.lineTo(x, baseY + Math.sin(x * 0.06 + band * 2.1 + planet.seedOffset) * r * 0.07);
      }
      ctx.stroke();
      ctx.beginPath();
      const southY = r * (0.6 - band * 0.12);
      ctx.moveTo(-r * 0.9, southY);
      for (let x = -r * 0.9; x <= r * 0.9; x += r / 7) {
        ctx.lineTo(x, southY + Math.cos(x * 0.055 + band * 1.7) * r * 0.06);
      }
      ctx.stroke();
    }
  } else if (planet.kind === 'obsidian') {
    // Black glass plains: dark facets split by cooling cracks that
    // still glow faintly at their hearts.
    for (let i = 0; i < 12; i++) {
      const x = randomRange(random, -r * 0.85, r * 0.85);
      const y = randomRange(random, -r * 0.85, r * 0.85);
      const facet = randomRange(random, r * 0.14, r * 0.3);
      ctx.fillStyle = i % 2 ? 'rgba(10,12,22,0.55)' : 'rgba(120,135,175,0.28)';
      ctx.beginPath();
      ctx.moveTo(x, y - facet);
      ctx.lineTo(x + facet * 0.8, y + facet * 0.4);
      ctx.lineTo(x - facet * 0.3, y + facet * 0.7);
      ctx.lineTo(x - facet * 0.8, y - facet * 0.2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,160,90,0.75)';
    ctx.shadowColor = 'rgba(255,140,60,0.8)';
    ctx.shadowBlur = 5;
    ctx.lineWidth = Math.max(1.2, r * 0.022);
    for (let i = 0; i < 5; i++) {
      let x = randomRange(random, -r * 0.6, r * 0.6);
      let y = randomRange(random, -r * 0.6, r * 0.6);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 4; step++) {
        x += randomRange(random, -r * 0.18, r * 0.18);
        y += randomRange(random, -r * 0.14, r * 0.14);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }
}

function drawVesperRings(ctx, planet, radius, front) {
  const tilt = 0.34;
  const ringBands = [
    { scale: 1.38, width: 5, alpha: 0.5 },
    { scale: 1.58, width: 9, alpha: 0.38 },
    { scale: 1.82, width: 6, alpha: 0.3 },
    { scale: 2.05, width: 3.4, alpha: 0.22 },
  ];
  for (const band of ringBands) {
    ctx.strokeStyle = `rgba(255, 225, 170, ${band.alpha})`;
    ctx.lineWidth = band.width * (radius / 150);
    ctx.beginPath();
    if (front) ctx.ellipse(0, 0, radius * band.scale, radius * band.scale * tilt, 0, 0.08 * Math.PI, 0.92 * Math.PI);
    else ctx.ellipse(0, 0, radius * band.scale, radius * band.scale * tilt, 0, 1.08 * Math.PI, 1.92 * Math.PI);
    ctx.stroke();
  }
  // Ring dust: individual grains riding the bands, placed from a
  // fixed seed plus slow orbital drift so the rings sparkle.
  const dustRandom = makeSeededRandom(hashStringToSeed(planet.id) + 4242);
  for (let i = 0; i < 90; i++) {
    const band = ringBands[i % ringBands.length];
    const baseAngle = randomRange(dustRandom, 0, Math.PI * 2);
    const grainAngle = baseAngle + (planet.seedOffset ?? 0) * 0.02 + i * 0.0004;
    const inFront = Math.sin(grainAngle) > 0;
    if (inFront !== front) continue;
    const spread = randomRange(dustRandom, -0.05, 0.05);
    const gx = Math.cos(grainAngle) * radius * (band.scale + spread);
    const gy = Math.sin(grainAngle) * radius * (band.scale + spread) * tilt;
    const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(grainAngle * 3 + i));
    ctx.fillStyle = `rgba(255, 240, 205, ${0.75 * twinkle})`;
    ctx.beginPath();
    ctx.arc(gx, gy, Math.max(0.8, radius * 0.012 * (0.6 + twinkle * 0.7)), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlanet(ctx, state, planet) {
  const point = worldToScreen(state, planet.x, planet.y);
  const radius = planet.r * state.camera.zoom;
  if (!isOnScreen(point, radius * 2.6)) return;

  // Moon orbits first, then the moons behind the planet.
  for (const moon of planet.moons) drawMoonOrbit(ctx, point, moon, state.camera.zoom);
  for (const moon of planet.moons) {
    const moonAngle = moon.phase + state.time * moon.speed;
    if (Math.sin(moonAngle) > 0) continue;
    drawMoon(ctx, point, radius, moon, moonAngle, state.camera.zoom);
  }

  ctx.save();
  ctx.translate(point.x, point.y);

  if (planet.kind === 'gas-giant' && planet.charted) drawVesperRings(ctx, planet, radius, false);

  // Atmosphere glow.
  const glow = ctx.createRadialGradient(0, 0, radius * 0.9, 0, 0, radius * 1.35);
  glow.addColorStop(0, planet.charted ? 'rgba(140,200,255,0.20)' : 'rgba(90,110,150,0.10)');
  glow.addColorStop(1, 'rgba(140,200,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();
  if (planet.charted) {
    const lightX = SUN_DIRECTION.x * radius * 0.45;
    const lightY = SUN_DIRECTION.y * radius * 0.45;
    const body = ctx.createRadialGradient(lightX, lightY, radius * 0.1, 0, 0, radius * 1.25);
    body.addColorStop(0, planet.light);
    body.addColorStop(0.55, planet.base);
    body.addColorStop(1, planet.dark);
    ctx.fillStyle = body;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    drawPlanetSurfaceTexture(ctx, planet, radius);
    // Terminator: soft shadow on the side away from the sun.
    const shade = ctx.createLinearGradient(
      SUN_DIRECTION.x * radius, SUN_DIRECTION.y * radius,
      -SUN_DIRECTION.x * radius, -SUN_DIRECTION.y * radius,
    );
    shade.addColorStop(0, 'rgba(2,6,18,0)');
    shade.addColorStop(0.62, 'rgba(2,6,18,0.08)');
    shade.addColorStop(1, 'rgba(2,6,18,0.5)');
    ctx.fillStyle = shade;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  } else {
    ctx.fillStyle = '#0c1428';
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.fillStyle = 'rgba(244,236,217,0.75)';
    ctx.font = `700 ${Math.round(radius * 0.72)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, radius * 0.04);
  }
  ctx.restore();

  ctx.strokeStyle = planet.charted ? 'rgba(190,225,255,0.55)' : 'rgba(150,170,210,0.4)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (planet.kind === 'gas-giant' && planet.charted) drawVesperRings(ctx, planet, radius, true);

  // Scan progress arc while this world is being charted.
  if (planet.scanProgress > 0 && !planet.charted) {
    ctx.strokeStyle = PALETTE.teal;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 9, -Math.PI / 2, -Math.PI / 2 + planet.scanProgress * Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  for (const moon of planet.moons) {
    const moonAngle = moon.phase + state.time * moon.speed;
    if (Math.sin(moonAngle) <= 0) continue;
    drawMoon(ctx, point, radius, moon, moonAngle, state.camera.zoom);
  }

  drawBodyLabel(ctx, point, radius, planet);
}

function moonPosition(planetPoint, moon, angle, zoom) {
  return {
    x: planetPoint.x + Math.cos(angle) * moon.orbitRadius * zoom,
    y: planetPoint.y + Math.sin(angle) * moon.orbitRadius * zoom * (moon.orbitTilt ?? 0.42),
  };
}

function drawMoonOrbit(ctx, planetPoint, moon, zoom) {
  ctx.strokeStyle = 'rgba(200,220,250,0.20)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([3, 6]);
  ctx.beginPath();
  ctx.ellipse(
    planetPoint.x, planetPoint.y,
    moon.orbitRadius * zoom, moon.orbitRadius * zoom * (moon.orbitTilt ?? 0.42),
    0, 0, Math.PI * 2,
  );
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawMoon(ctx, planetPoint, planetRadius, moon, angle, zoom) {
  const { x, y } = moonPosition(planetPoint, moon, angle, zoom);
  const size = moon.size * zoom;
  // Soft halo so the moon lifts off the starfield.
  const halo = ctx.createRadialGradient(x, y, 1, x, y, size * 2.1);
  halo.addColorStop(0, 'rgba(230,240,255,0.28)');
  halo.addColorStop(1, 'rgba(230,240,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, size * 2.1, 0, Math.PI * 2);
  ctx.fill();
  const gradient = ctx.createRadialGradient(
    x + SUN_DIRECTION.x * size * 0.45, y + SUN_DIRECTION.y * size * 0.45, 1, x, y, size * 1.25,
  );
  gradient.addColorStop(0, moon.tint ?? '#e8ecf2');
  gradient.addColorStop(0.62, '#9fb0c4');
  gradient.addColorStop(1, '#46536a');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.fill();
  // Craters in the shadowed half.
  ctx.fillStyle = 'rgba(20,28,44,0.35)';
  for (const [cx, cy, cr] of [[-0.3, 0.15, 0.26], [0.05, 0.42, 0.17], [-0.12, -0.28, 0.14]]) {
    ctx.beginPath();
    ctx.arc(x + cx * size, y + cy * size, cr * size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(220,235,255,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.stroke();
  if (moon.name && size > 9) {
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(244,236,217,0.85)';
    ctx.fillText(moon.name, x, y - size - 7);
  }
}

function drawBodyLabel(ctx, point, radius, body) {
  const labelY = point.y + radius + 16;
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (body.charted || body.investigated) {
    const text = `${body.name}  ✓ charted`;
    const width = ctx.measureText(text).width + 16;
    drawPanel(ctx, point.x - width / 2, labelY - 10, width, 20);
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(text, point.x, labelY + 1);
  } else {
    const text = 'UNCHARTED — scan to chart';
    const width = ctx.measureText(text).width + 16;
    drawPanel(ctx, point.x - width / 2, labelY - 10, width, 20);
    ctx.fillStyle = PALETTE.creamDim;
    ctx.fillText(text, point.x, labelY + 1);
  }
}

// ---- station, sites, asteroids -------------------------------------------

function drawStation(ctx, state) {
  const station = state.sector.station;
  const point = worldToScreen(state, station.x, station.y);
  const zoom = state.camera.zoom;
  if (!isOnScreen(point, 220)) return;
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(zoom, zoom);

  // Solar wings.
  ctx.fillStyle = '#274b73';
  ctx.strokeStyle = 'rgba(160,210,255,0.6)';
  for (const side of [-1, 1]) {
    ctx.fillRect(side * 34, -7, side * 52, 14);
    ctx.strokeRect(side * 34, -7, side * 52, 14);
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      ctx.moveTo(side * (34 + i * 13), -7);
      ctx.lineTo(side * (34 + i * 13), 7);
    }
    ctx.stroke();
  }
  // Slow habitat ring.
  ctx.save();
  ctx.rotate(state.time * 0.05);
  ctx.strokeStyle = '#c8b28a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
    ctx.lineTo(Math.cos(a) * 42, Math.sin(a) * 42);
    ctx.stroke();
  }
  ctx.restore();
  // Lit windows around the habitat ring.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + state.time * 0.05;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,217,138,0.35)' : '#ffe9bd';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 42, Math.sin(a) * 42, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hub.
  const hub = ctx.createRadialGradient(-5, -6, 2, 0, 0, 20);
  hub.addColorStop(0, '#ffe9bd');
  hub.addColorStop(0.6, '#d9a45f');
  hub.addColorStop(1, '#7a5322');
  ctx.fillStyle = hub;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#57d6c9';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  // Docking arm and beacon.
  ctx.strokeStyle = '#c8b28a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.lineTo(0, 34);
  ctx.stroke();
  const blink = Math.sin(state.time * 3.2) > 0.2;
  ctx.fillStyle = blink ? '#ff6b5e' : 'rgba(255,107,94,0.25)';
  ctx.beginPath();
  ctx.arc(0, -22, 3, 0, Math.PI * 2);
  ctx.fill();
  // Traffic drones working the dock: dotted holding orbit, little
  // hulls with blinking beacons, one towing a cargo pod.
  ctx.strokeStyle = 'rgba(255,217,138,0.25)';
  ctx.setLineDash([3, 6]);
  ctx.beginPath();
  ctx.ellipse(0, 0, 84, 34, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < 3; i++) {
    const a = state.time * 0.35 + i * 2.1;
    const dx = Math.cos(a) * 84;
    const dy = Math.sin(a) * 34;
    const heading = a + Math.PI / 2;
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(heading);
    ctx.scale(1.35, 1.35);
    if (i === 0) {
      ctx.strokeStyle = 'rgba(200,178,138,0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(-14, 0);
      ctx.stroke();
      ctx.fillStyle = '#8a6a3e';
      ctx.fillRect(-20, -3.4, 6.4, 6.8);
    }
    ctx.fillStyle = '#e8c98a';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -3.4);
    ctx.lineTo(-4, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#57d6c9';
    ctx.beginPath();
    ctx.arc(1.5, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();
    const beaconOn = Math.sin(state.time * 5 + i * 2.2) > 0.3;
    ctx.fillStyle = beaconOn ? '#ff6b5e' : 'rgba(255,107,94,0.25)';
    ctx.beginPath();
    ctx.arc(-4, 0, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('Anchorhold Station', point.x, point.y + 62 * zoom + 12);
}

function drawSite(ctx, state, site) {
  const point = worldToScreen(state, site.x, site.y);
  const zoom = state.camera.zoom;
  if (!isOnScreen(point, 240)) return;
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(zoom, zoom);
  if (site.id === 'hollow-saint') {
    // A broken survey ship, slowly tumbling.
    ctx.rotate(0.5 + Math.sin(state.time * 0.08) * 0.12);
    ctx.fillStyle = '#5d6a80';
    ctx.strokeStyle = 'rgba(200,215,240,0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-46, 8);
    ctx.lineTo(-12, -10);
    ctx.lineTo(30, -6);
    ctx.lineTo(48, 4);
    ctx.lineTo(18, 12);
    ctx.lineTo(-20, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, -8);
    ctx.lineTo(-26, -30);
    ctx.lineTo(-8, -32);
    ctx.lineTo(8, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,190,90,0.8)';
    ctx.beginPath();
    ctx.moveTo(20, -4);
    ctx.lineTo(28, 6);
    ctx.moveTo(26, -5);
    ctx.lineTo(34, 4);
    ctx.stroke();
    const blink = Math.sin(state.time * 1.4) > 0.55;
    ctx.fillStyle = blink ? '#ffd98a' : 'rgba(255,217,138,0.2)';
    ctx.beginPath();
    ctx.arc(-38, 6, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // The Choir: stacked harmonic rings around a bright core.
    for (let i = 0; i < 4; i++) {
      const phase = (state.time * 0.5 + i * 0.25) % 1;
      ctx.strokeStyle = `rgba(180,140,255,${0.65 * (1 - phase)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 12 + phase * 64, 0, Math.PI * 2);
      ctx.stroke();
    }
    const core = ctx.createRadialGradient(0, 0, 1, 0, 0, 18);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.4, '#c9a6ff');
    core.addColorStop(1, 'rgba(140,90,255,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const a = state.time * 0.7 + (i / 6) * Math.PI * 2;
      ctx.fillStyle = '#e6d5ff';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 30, Math.sin(a) * 30, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  if (site.scanProgress > 0 && !site.investigated) {
    ctx.strokeStyle = PALETTE.teal;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(point.x, point.y, site.r * zoom + 10, -Math.PI / 2, -Math.PI / 2 + site.scanProgress * Math.PI * 2);
    ctx.stroke();
  }
  drawBodyLabel(ctx, point, site.r * zoom, site);
}

function drawAsteroids(ctx, state) {
  for (const asteroid of state.sector.asteroids) {
    const point = worldToScreen(state, asteroid.x, asteroid.y);
    const radius = asteroid.r * state.camera.zoom;
    if (!isOnScreen(point, radius + 30)) continue;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(asteroid.angle + state.time * asteroid.spin);
    ctx.scale(state.camera.zoom, state.camera.zoom);
    ctx.beginPath();
    asteroid.points.forEach((vertex, index) => {
      if (index === 0) ctx.moveTo(vertex.x, vertex.y);
      else ctx.lineTo(vertex.x, vertex.y);
    });
    ctx.closePath();
    const shade = Math.round(58 + asteroid.shade * 34);
    ctx.fillStyle = `rgb(${shade + 14}, ${shade + 6}, ${shade - 8})`;
    ctx.fill();
    // Sunlit rim on the upper-right edge, craters in shadow.
    ctx.strokeStyle = 'rgba(255,230,190,0.4)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, asteroid.r * 0.92, -1.5, -0.2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.arc(asteroid.r * 0.22, asteroid.r * 0.18, asteroid.r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-asteroid.r * 0.3, -asteroid.r * 0.1, asteroid.r * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ---- ship, course, particles ---------------------------------------------

function drawCourseLine(ctx, state) {
  if (!state.waypoint) return;
  const shipPoint = worldToScreen(state, state.ship.x, state.ship.y);
  const targetPoint = worldToScreen(state, state.waypoint.x, state.waypoint.y);
  ctx.save();
  ctx.strokeStyle = 'rgba(242,178,74,0.85)';
  ctx.lineWidth = 2;
  ctx.setLineDash([9, 8]);
  ctx.lineDashOffset = -state.time * 26;
  ctx.beginPath();
  ctx.moveTo(shipPoint.x, shipPoint.y);
  ctx.lineTo(targetPoint.x, targetPoint.y);
  ctx.stroke();
  ctx.setLineDash([]);
  if (isOnScreen(targetPoint, 40)) {
    ctx.translate(targetPoint.x, targetPoint.y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-6, -6, 12, 12);
    ctx.rotate(-Math.PI / 4);
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.amberSoft;
    const distance = Math.round(distanceBetween(state.ship, state.waypoint));
    ctx.fillText(`${state.waypoint.label ?? 'Waypoint'} · ${distance} m`, 12, 4);
  }
  ctx.restore();
}

function drawShip(ctx, state) {
  const ship = state.ship;
  const point = worldToScreen(state, ship.x, ship.y);
  const zoom = state.camera.zoom;

  // Scan rings breathing out from the hull while scanning.
  if (ship.scanning) {
    for (let i = 0; i < 3; i++) {
      const phase = (state.time * 0.55 + i / 3) % 1;
      ctx.strokeStyle = `rgba(87,214,201,${0.55 * (1 - phase)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(point.x, point.y, (26 + phase * 130) * zoom, 0, Math.PI * 2);
      ctx.stroke();
    }
    const found = ship.scanTarget;
    if (found) {
      const targetPoint = worldToScreen(state, found.target.x, found.target.y);
      // A soft scan cone fanning from the hull to the target, so the
      // act of scanning reads even in a still frame.
      const beamAngle = Math.atan2(targetPoint.y - point.y, targetPoint.x - point.x);
      const beamLength = Math.hypot(targetPoint.x - point.x, targetPoint.y - point.y);
      const cone = ctx.createLinearGradient(point.x, point.y, targetPoint.x, targetPoint.y);
      cone.addColorStop(0, 'rgba(87,214,201,0.20)');
      cone.addColorStop(1, 'rgba(87,214,201,0.03)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      ctx.arc(point.x, point.y, beamLength, beamAngle - 0.16, beamAngle + 0.16);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(87,214,201,0.35)';
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      ctx.lineTo(targetPoint.x, targetPoint.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(ship.angle);
  ctx.scale(zoom * 1.42, zoom * 1.42);

  // Engine plume: a wide outer glow cone, the bright core jet, and
  // a halo at the nozzle so thrust reads at any zoom.
  if (ship.thrustLevel > 0) {
    const flicker = 0.85 + 0.15 * Math.sin(state.time * 47);
    const length = (ship.boosting ? 66 : 42) * flicker;
    const nozzleGlow = ctx.createRadialGradient(-14, 0, 1, -14, 0, 22);
    nozzleGlow.addColorStop(0, ship.boosting ? 'rgba(190,235,255,0.8)' : 'rgba(255,225,160,0.8)');
    nozzleGlow.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = nozzleGlow;
    ctx.beginPath();
    ctx.arc(-14, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    const outer = ctx.createLinearGradient(-14, 0, -14 - length * 1.25, 0);
    outer.addColorStop(0, ship.boosting ? 'rgba(120,200,255,0.4)' : 'rgba(255,180,90,0.38)');
    outer.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.moveTo(-13, -8.5);
    ctx.lineTo(-14 - length * 1.25, 0);
    ctx.lineTo(-13, 8.5);
    ctx.closePath();
    ctx.fill();
    const plume = ctx.createLinearGradient(-14, 0, -14 - length, 0);
    plume.addColorStop(0, ship.boosting ? 'rgba(200,240,255,0.98)' : 'rgba(255,232,175,0.98)');
    plume.addColorStop(0.4, ship.boosting ? 'rgba(90,180,255,0.65)' : 'rgba(255,160,60,0.6)');
    plume.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.moveTo(-13, -5);
    ctx.lineTo(-14 - length, 0);
    ctx.lineTo(-13, 5);
    ctx.closePath();
    ctx.fill();
    // Mach diamonds down the jet core.
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let diamond = 0; diamond < 3; diamond++) {
      const dx = -20 - diamond * (length * 0.22);
      const dy = 2.2 - diamond * 0.5;
      ctx.beginPath();
      ctx.ellipse(dx, 0, 3.2 - diamond * 0.6, dy, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.ellipse(-15, 0, 4, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wings and hull: a slim amber survey dart.
  ctx.fillStyle = '#b97e2e';
  ctx.beginPath();
  ctx.moveTo(-4, -4);
  ctx.lineTo(-16, -15);
  ctx.lineTo(-9, -3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-4, 4);
  ctx.lineTo(-16, 15);
  ctx.lineTo(-9, 3);
  ctx.closePath();
  ctx.fill();
  const hull = ctx.createLinearGradient(0, -8, 0, 8);
  hull.addColorStop(0, '#ffd98a');
  hull.addColorStop(0.5, '#f2b24a');
  hull.addColorStop(1, '#c47f24');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(6, -7);
  ctx.lineTo(-12, -5);
  ctx.lineTo(-15, 0);
  ctx.lineTo(-12, 5);
  ctx.lineTo(6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,45,5,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Cockpit and survey stripe.
  ctx.fillStyle = '#57d6c9';
  ctx.beginPath();
  ctx.ellipse(8, 0, 5.5, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.ellipse(9.5, -1, 2, 1.1, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(124,66,10,0.8)';
  ctx.fillRect(-6, -1.2, 9, 2.4);
  // Navigation lights with halos: port red, starboard green, and a
  // white strobe on the tail that flashes twice a second.
  const blink = Math.sin(state.time * 4) > 0;
  const navLamp = (lx, ly, litColor, dimColor, lit) => {
    if (lit) {
      const halo = ctx.createRadialGradient(lx, ly, 0.5, lx, ly, 7);
      halo.addColorStop(0, litColor);
      halo.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(lx, ly, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = lit ? litColor : dimColor;
    ctx.beginPath();
    ctx.arc(lx, ly, 2.1, 0, Math.PI * 2);
    ctx.fill();
  };
  navLamp(-15, -14, '#ff5e4d', 'rgba(255,94,77,0.3)', blink);
  navLamp(-15, 14, '#6eff96', 'rgba(110,255,150,0.3)', !blink);
  const strobe = (state.time * 2) % 1 < 0.08;
  navLamp(-14, 0, '#ffffff', 'rgba(255,255,255,0.25)', strobe);

  // RCS attitude puffs at the wingtips while the ship is turning.
  if (ship.rcsSide) {
    const puffSide = ship.rcsSide;
    const pulse = 0.7 + 0.3 * Math.sin(state.time * 34);
    ctx.fillStyle = `rgba(235,245,255,${0.75 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(-12, puffSide * 17, 6 * pulse, 3.4 * pulse, puffSide * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(235,245,255,${0.4 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(-12, puffSide * 22, 9 * pulse, 4.6 * pulse, puffSide * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (ship.collisionFlash > 0) {
    ctx.globalAlpha = Math.min(0.55, ship.collisionFlash);
    ctx.fillStyle = '#ff6b5e';
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  if (ship.scooping) {
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.amberSoft;
    ctx.fillText('SCOOPING +FUEL', point.x, point.y - 34 * zoom);
  }
}

// The survey drone: a little companion that holds station off the
// Lantern's wing in space, and hovers over the rover on the surface
// beaming a guide light to the nearest unrecovered sample.
function drawSurveyDrone(ctx, state, anchorX, anchorY, orbitRadius, showLabel = true) {
  if (!state.upgrades.includes('survey-drone')) return;
  const zoom = state.camera.zoom;
  const droneAngle = state.time * 0.9;
  const droneX = anchorX + Math.cos(droneAngle) * orbitRadius;
  const droneY = anchorY + Math.sin(droneAngle) * orbitRadius * 0.62 - 14;
  const point = worldToScreen(state, droneX, droneY);
  const anchorPoint = worldToScreen(state, anchorX, anchorY);
  // Tether light back to the ship or rover.
  ctx.strokeStyle = 'rgba(140,255,240,0.3)';
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.moveTo(anchorPoint.x, anchorPoint.y);
  ctx.lineTo(point.x, point.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(zoom * 1.15, zoom * 1.15);
  const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 16);
  halo.addColorStop(0, 'rgba(140,255,240,0.5)');
  halo.addColorStop(1, 'rgba(140,255,240,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  // Rotor arms and body.
  ctx.strokeStyle = '#c8e8e2';
  ctx.lineWidth = 1.6;
  for (const [ax, ay] of [[-7, -5], [7, -5], [-7, 5], [7, 5]]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ax, ay);
    ctx.stroke();
    const spin = Math.sin(state.time * 40 + ax) * 2.4;
    ctx.strokeStyle = 'rgba(220,245,255,0.7)';
    ctx.beginPath();
    ctx.moveTo(ax - 3.4 + spin * 0.3, ay - 1.4);
    ctx.lineTo(ax + 3.4 - spin * 0.3, ay - 1.4);
    ctx.stroke();
    ctx.strokeStyle = '#c8e8e2';
  }
  ctx.fillStyle = '#e8fff8';
  ctx.beginPath();
  ctx.ellipse(0, 0, 5.4, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#57d6c9';
  ctx.beginPath();
  ctx.arc(0, 1.4, 2.2, 0, Math.PI * 2);
  ctx.fill();
  const blink = Math.sin(state.time * 5.2) > 0.2;
  ctx.fillStyle = blink ? '#ffd98a' : 'rgba(255,217,138,0.3)';
  ctx.beginPath();
  ctx.arc(0, -4.6, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (showLabel) {
    ctx.font = '600 10.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(180,255,242,0.85)';
    ctx.fillText('survey drone', point.x, point.y - 20 * zoom);
  }
}

function drawParticles(ctx, state) {
  for (const particle of state.particles) {
    const point = worldToScreen(state, particle.x, particle.y);
    if (!isOnScreen(point, 40)) continue;
    const fade = 1 - particle.life / particle.maxLife;
    ctx.globalAlpha = Math.max(0, fade);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, particle.size * state.camera.zoom * (0.6 + fade * 0.4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFlareSweep(ctx, state) {
  if (state.flare.phase === 'warning') {
    const pulse = 0.05 + 0.03 * Math.sin(state.time * 6);
    ctx.fillStyle = `rgba(255,150,60,${pulse})`;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }
  if (state.flare.phase === 'sweep') {
    const progress = 1 - (state.flare.sweepUntil - state.time) / 1.4;
    const x = -200 + progress * (VIEW_WIDTH + 400);
    const gradient = ctx.createLinearGradient(x - 160, 0, x + 160, 0);
    gradient.addColorStop(0, 'rgba(255,160,60,0)');
    gradient.addColorStop(0.5, 'rgba(255,190,90,0.30)');
    gradient.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    const shelter = shipShelteredFromFlare(state);
    if (shelter) {
      const point = worldToScreen(state, shelter.x, shelter.y);
      ctx.fillStyle = 'rgba(10,20,40,0.25)';
      ctx.beginPath();
      ctx.arc(point.x, point.y, shelter.r * state.camera.zoom * 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawSpaceScene(ctx, state) {
  drawNebula(ctx, state);
  drawStarLayers(ctx, state);
  drawComets(ctx, state);
  drawAsteroids(ctx, state);
  for (const site of state.sector.sites) drawSite(ctx, state, site);
  for (const planet of state.sector.planets) drawPlanet(ctx, state, planet);
  drawStation(ctx, state);
  if (state.mode === 'dock') {
    // Umbilical arm and guide lights between station and ship.
    const stationPoint = worldToScreen(state, state.sector.station.x, state.sector.station.y);
    const shipPoint = worldToScreen(state, state.ship.x, state.ship.y);
    ctx.strokeStyle = 'rgba(200,178,138,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(stationPoint.x + 18 * state.camera.zoom, stationPoint.y + 16 * state.camera.zoom);
    ctx.lineTo(shipPoint.x - 12 * state.camera.zoom, shipPoint.y - 4 * state.camera.zoom);
    ctx.stroke();
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      ctx.fillStyle = Math.sin(state.time * 3 + i) > 0 ? '#ffd98a' : 'rgba(255,217,138,0.3)';
      ctx.beginPath();
      ctx.arc(
        stationPoint.x + (shipPoint.x - stationPoint.x) * t,
        stationPoint.y + (shipPoint.y - stationPoint.y) * t,
        2.4, 0, Math.PI * 2,
      );
      ctx.fill();
    }
  }
  drawCourseLine(ctx, state);
  drawParticles(ctx, state);
  drawShip(ctx, state);
  drawSurveyDrone(ctx, state, state.ship.x, state.ship.y, 58);
  drawFlareSweep(ctx, state);
}

// ---- surface scene ---------------------------------------------------------

const SURFACE_THEMES = {
  ocean: { ground: '#1d5f6e', groundDark: '#123c47', patch: 'rgba(140,230,220,', decor: '#7fe0c8', rock: '#4a6b72' },
  ice: { ground: '#b9d9ea', groundDark: '#8fb8d4', patch: 'rgba(255,255,255,', decor: '#eaf7ff', rock: '#7d9db5' },
  volcanic: { ground: '#3a1c14', groundDark: '#241009', patch: 'rgba(255,140,60,', decor: '#ff9a4d', rock: '#54302a' },
  desert: { ground: '#c99a58', groundDark: '#a87c3e', patch: 'rgba(255,235,180,', decor: '#e8c98a', rock: '#8a6a3e' },
  crystal: { ground: '#46306e', groundDark: '#2c1c4a', patch: 'rgba(200,170,255,', decor: '#d9c2ff', rock: '#5d478a' },
  jungle: { ground: '#1e4d2e', groundDark: '#122e1c', patch: 'rgba(150,240,160,', decor: '#8fe8a0', rock: '#3d5c44' },
  aurora: { ground: '#7fa8c8', groundDark: '#54779c', patch: 'rgba(200,255,235,', decor: '#d8fff0', rock: '#5d7d9c' },
  obsidian: { ground: '#1c1f2e', groundDark: '#0e101c', patch: 'rgba(150,165,210,', decor: '#9aa4c8', rock: '#2e3348' },
};

function drawSampleNode(ctx, point, node, time, zoom, planet) {
  const pulse = 0.75 + 0.25 * Math.sin(time * 2.6 + node.glowPhase);
  const glow = ctx.createRadialGradient(point.x, point.y, 2, point.x, point.y, 62 * zoom);
  glow.addColorStop(0, `rgba(160,255,240,${0.55 * pulse})`);
  glow.addColorStop(1, 'rgba(160,255,240,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(point.x, point.y, 62 * zoom, 0, Math.PI * 2);
  ctx.fill();
  // Light pooled on the ground under the crystals.
  ctx.fillStyle = `rgba(190,255,245,${0.16 * pulse})`;
  ctx.beginPath();
  ctx.ellipse(point.x, point.y + 8 * zoom, 30 * zoom, 10 * zoom, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wet-ground reflection: the shards mirrored and squashed in the
  // shallow sheen below the cluster, shimmering with the pulse.
  if (planet.kind === 'ocean') {
    ctx.save();
    ctx.translate(point.x, point.y + 10 * zoom);
    ctx.scale(zoom * node.size * 1.55, -zoom * node.size * 0.62);
    ctx.globalAlpha = 0.34 * pulse;
    const mirrorShards = [[0, -16, 7], [-9, -9, 5], [9, -10, 5.5]];
    for (const [sx, sy, size] of mirrorShards) {
      ctx.fillStyle = planet.accent;
      ctx.beginPath();
      ctx.moveTo(sx, sy - size * 2);
      ctx.lineTo(sx + size * 0.7, sy);
      ctx.lineTo(sx, sy + size * 0.6);
      ctx.lineTo(sx - size * 0.7, sy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    // Shimmer streaks where the reflection breaks on ripples.
    ctx.strokeStyle = `rgba(200,255,248,${0.35 * pulse})`;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const streakY = point.y + (14 + i * 7) * zoom;
      const streakHalf = (16 - i * 3) * zoom * (0.8 + 0.2 * Math.sin(time * 2.2 + i * 1.9 + node.glowPhase));
      ctx.beginPath();
      ctx.moveTo(point.x - streakHalf, streakY);
      ctx.lineTo(point.x + streakHalf, streakY);
      ctx.stroke();
    }
  }
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(zoom * node.size * 1.55, zoom * node.size * 1.55);
  const shards = [[0, -16, 7], [-9, -9, 5], [9, -10, 5.5], [-4, -6, 4]];
  for (const [sx, sy, size] of shards) {
    const crystal = ctx.createLinearGradient(sx, sy - size * 2, sx, sy + size);
    crystal.addColorStop(0, '#ffffff');
    crystal.addColorStop(0.5, planet.accent);
    crystal.addColorStop(1, planet.base);
    ctx.fillStyle = crystal;
    ctx.beginPath();
    ctx.moveTo(sx, sy - size * 2);
    ctx.lineTo(sx + size * 0.7, sy);
    ctx.lineTo(sx, sy + size * 0.6);
    ctx.lineTo(sx - size * 0.7, sy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawLanderPad(ctx, state) {
  const pad = worldToScreen(state, state.surface.pad.x, state.surface.pad.y);
  const zoom = state.camera.zoom;
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.scale(zoom, zoom);
  ctx.fillStyle = 'rgba(20,26,40,0.9)';
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * 52;
    const y = Math.sin(a) * 52;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(242,178,74,0.5)';
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.stroke();
  // The landed Lantern on its legs.
  ctx.strokeStyle = '#c8b28a';
  ctx.lineWidth = 3;
  for (const [lx, ly] of [[-14, 12], [14, 12], [0, -14]]) {
    ctx.beginPath();
    ctx.moveTo(lx * 0.4, ly * 0.4);
    ctx.lineTo(lx, ly);
    ctx.stroke();
  }
  const hull = ctx.createLinearGradient(0, -10, 0, 10);
  hull.addColorStop(0, '#ffd98a');
  hull.addColorStop(1, '#c47f24');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(4, -8);
  ctx.lineTo(-13, -5);
  ctx.lineTo(-15, 0);
  ctx.lineTo(-13, 5);
  ctx.lineTo(4, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#57d6c9';
  ctx.beginPath();
  ctx.ellipse(7, 0, 4.6, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Guide lights around the pad rim.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const lit = Math.sin(state.time * 2.4 + i * 0.9) > -0.2;
    ctx.fillStyle = lit ? '#ffd98a' : 'rgba(255,217,138,0.3)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 48, Math.sin(a) * 48, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Supply crates left by the landing crew.
  for (const crate of state.surface.crates) {
    const cratePoint = worldToScreen(state, crate.x, crate.y);
    ctx.save();
    ctx.translate(cratePoint.x, cratePoint.y);
    ctx.rotate(crate.turn);
    ctx.scale(zoom, zoom);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(-crate.size / 2 + 2, -crate.size / 2 + 3, crate.size, crate.size);
    ctx.fillStyle = '#8a6a3e';
    ctx.fillRect(-crate.size / 2, -crate.size / 2, crate.size, crate.size);
    ctx.strokeStyle = '#5d4423';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-crate.size / 2, -crate.size / 2, crate.size, crate.size);
    ctx.beginPath();
    ctx.moveTo(-crate.size / 2, 0);
    ctx.lineTo(crate.size / 2, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('Lander pad — L to lift off', pad.x, pad.y + 66 * zoom);
}

function drawRoverTracks(ctx, state) {
  const zoom = state.camera.zoom;
  for (const track of state.rover.tracks ?? []) {
    const point = worldToScreen(state, track.x, track.y);
    if (!isOnScreen(point, 30)) continue;
    const fade = Math.max(0, 1 - track.age / 55);
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(track.heading);
    ctx.scale(zoom, zoom);
    ctx.fillStyle = `rgba(6,16,20,${0.52 * fade})`;
    ctx.fillRect(-8, -12, 16, 5.2);
    ctx.fillRect(-8, 6.8, 16, 5.2);
    ctx.fillStyle = `rgba(230,255,250,${0.16 * fade})`;
    ctx.fillRect(-7, -11, 14, 1.4);
    ctx.fillRect(-7, 6.6, 14, 1.4);
    ctx.restore();
  }
}

function drawRover(ctx, state) {
  const rover = state.rover;
  const point = worldToScreen(state, rover.x, rover.y);
  const zoom = state.camera.zoom;
  // Headlight cone ahead of the rover.
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(rover.heading);
  ctx.scale(zoom * 1.35, zoom * 1.35);
  const cone = ctx.createRadialGradient(10, 0, 4, 10, 0, 150);
  cone.addColorStop(0, 'rgba(255,240,190,0.30)');
  cone.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.arc(8, 0, 150, -0.42, 0.42);
  ctx.closePath();
  ctx.fill();
  // Shadow, wheels, body.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 7, 17, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b2f38';
  for (const [wx, wy] of [[-10, -9], [9, -9], [-10, 9], [9, 9]]) {
    ctx.beginPath();
    ctx.arc(wx, wy, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  const body = ctx.createLinearGradient(0, -8, 0, 8);
  body.addColorStop(0, '#ffe2a3');
  body.addColorStop(1, '#d99a35');
  ctx.fillStyle = body;
  roundRectPath(ctx, -14, -8, 28, 16, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,45,5,0.6)';
  ctx.stroke();
  ctx.fillStyle = '#57d6c9';
  ctx.fillRect(6, -3, 6, 6);
  ctx.strokeStyle = '#8a6a3e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-8, 0);
  ctx.lineTo(-14, -6);
  ctx.stroke();
  ctx.fillStyle = '#ff6b5e';
  ctx.beginPath();
  ctx.arc(-14, -6, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (rover.scanningObelisk && rover.scanningObelisk.scanProgress > 0) {
    ctx.strokeStyle = PALETTE.teal;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 26 * zoom, -Math.PI / 2, -Math.PI / 2 + rover.scanningObelisk.scanProgress * Math.PI * 2);
    ctx.stroke();
  }
}

export function drawSurfaceScene(ctx, state) {
  const planet = state.currentPlanet;
  const theme = SURFACE_THEMES[planet.kind] ?? SURFACE_THEMES.ocean;
  const zoom = state.camera.zoom;

  ctx.fillStyle = theme.groundDark;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  // Terrain patches and fine ground speckle.
  for (const patch of state.surface.patches) {
    const point = worldToScreen(state, patch.x, patch.y);
    if (!isOnScreen(point, patch.r * zoom)) continue;
    ctx.fillStyle = `${theme.patch}${0.04 + Math.abs(patch.shade) * 0.45})`;
    ctx.beginPath();
    ctx.arc(point.x, point.y, patch.r * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const speckle of state.surface.speckles) {
    const point = worldToScreen(state, speckle.x, speckle.y);
    if (!isOnScreen(point, 8)) continue;
    ctx.fillStyle = speckle.bright ? `${theme.patch}0.20)` : 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.arc(point.x, point.y, speckle.r * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  // Sunlight rakes in from the upper right, same as in orbit.
  const sunlight = ctx.createLinearGradient(VIEW_WIDTH, 0, 0, VIEW_HEIGHT);
  sunlight.addColorStop(0, 'rgba(255,230,180,0.10)');
  sunlight.addColorStop(0.5, 'rgba(255,230,180,0)');
  sunlight.addColorStop(1, 'rgba(4,8,20,0.12)');
  ctx.fillStyle = sunlight;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  if (planet.kind === 'ocean') {
    // Wet sheen: pale streaks where the shallow sea catches light.
    ctx.strokeStyle = 'rgba(190,255,245,0.13)';
    ctx.lineWidth = 5;
    for (const patch of state.surface.patches.slice(0, 22)) {
      const point = worldToScreen(state, patch.x, patch.y);
      if (!isOnScreen(point, patch.r * zoom)) continue;
      ctx.beginPath();
      ctx.moveTo(point.x - patch.r * zoom * 0.7, point.y);
      ctx.quadraticCurveTo(point.x, point.y - patch.r * zoom * 0.16, point.x + patch.r * zoom * 0.7, point.y);
      ctx.stroke();
    }
  }
  ctx.fillStyle = theme.ground;
  const playCenter = worldToScreen(state, state.surface.pad.x, state.surface.pad.y);
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.arc(playCenter.x, playCenter.y, 1400 * zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Survey boundary.
  ctx.strokeStyle = 'rgba(244,236,217,0.35)';
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(playCenter.x, playCenter.y, 1400 * zoom, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Tide pools with bright rims on the ocean world.
  for (const pool of state.surface.pools ?? []) {
    const point = worldToScreen(state, pool.x, pool.y);
    if (!isOnScreen(point, pool.rx * zoom + 30)) continue;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(pool.turn);
    const water = ctx.createRadialGradient(0, 0, 4, 0, 0, pool.rx * zoom);
    water.addColorStop(0, 'rgba(170,245,235,0.30)');
    water.addColorStop(0.75, 'rgba(110,210,205,0.20)');
    water.addColorStop(1, 'rgba(110,210,205,0.05)');
    ctx.fillStyle = water;
    ctx.beginPath();
    ctx.ellipse(0, 0, pool.rx * zoom, pool.ry * zoom, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(210,255,248,0.35)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // Signature terrain features of the outer worlds.
  for (const feature of state.surface.features ?? []) {
    const point = worldToScreen(state, feature.x, feature.y);
    if (feature.kind === 'canopy') {
      if (!isOnScreen(point, feature.r * zoom + 40)) continue;
      const sway = Math.sin(state.time * 0.8 + feature.phase) * 3;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(point.x + 8, point.y + 10, feature.r * zoom, feature.r * zoom * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      const crown = ctx.createRadialGradient(
        point.x + sway - feature.r * zoom * 0.3, point.y - feature.r * zoom * 0.3, 4,
        point.x + sway, point.y, feature.r * zoom,
      );
      crown.addColorStop(0, `rgba(120,220,130,${0.5 * feature.shade})`);
      crown.addColorStop(0.7, `rgba(40,120,60,${0.55 * feature.shade})`);
      crown.addColorStop(1, 'rgba(16,50,28,0.5)');
      ctx.fillStyle = crown;
      ctx.beginPath();
      ctx.arc(point.x + sway, point.y, feature.r * zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(200,255,190,0.3)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(point.x + sway, point.y, feature.r * zoom * 0.8, -2.5, -0.7);
      ctx.stroke();
    } else if (feature.kind === 'ribbon') {
      if (!isOnScreen(point, feature.length * zoom)) continue;
      const ribbonColors = ['rgba(90,255,190,', 'rgba(140,200,255,', 'rgba(200,140,255,'];
      const shimmer = 0.16 + 0.07 * Math.sin(state.time * 1.3 + feature.phase);
      ctx.strokeStyle = `${ribbonColors[feature.hue]}${shimmer})`;
      ctx.lineWidth = 26 * zoom;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(point.x - feature.length * zoom * 0.5, point.y);
      ctx.quadraticCurveTo(
        point.x, point.y + feature.bend * zoom + Math.sin(state.time * 0.9 + feature.phase) * 10,
        point.x + feature.length * zoom * 0.5, point.y + feature.bend * zoom * 0.4,
      );
      ctx.stroke();
      ctx.lineCap = 'butt';
    } else if (feature.kind === 'shard') {
      if (!isOnScreen(point, feature.size * zoom + 30)) continue;
      ctx.save();
      ctx.translate(point.x, point.y);
      ctx.rotate(feature.turn);
      ctx.scale(zoom, zoom);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(3, feature.size * 0.4, feature.size, feature.size * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      const glass = ctx.createLinearGradient(0, -feature.size, 0, feature.size);
      glass.addColorStop(0, feature.glow ? '#ffb37a' : '#9aa4c8');
      glass.addColorStop(0.5, '#3a3f52');
      glass.addColorStop(1, '#10121e');
      ctx.fillStyle = glass;
      ctx.beginPath();
      ctx.moveTo(0, -feature.size);
      ctx.lineTo(feature.size * 0.55, feature.size * 0.3);
      ctx.lineTo(-feature.size * 0.55, feature.size * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Hazards.
  for (const hazard of state.surface.hazards) {
    const point = worldToScreen(state, hazard.x, hazard.y);
    if (!isOnScreen(point, hazard.r * zoom + 40)) continue;
    if (planet.kind === 'jungle') {
      // Thorn thickets: dark tangles that slow the rover.
      ctx.fillStyle = 'rgba(10,30,16,0.55)';
      ctx.beginPath();
      ctx.arc(point.x, point.y, hazard.r * zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,230,150,0.55)';
      ctx.lineWidth = 2;
      const thornRandom = makeSeededRandom(Math.floor(hazard.wobble * 1000) + 11);
      for (let i = 0; i < 9; i++) {
        const a = randomRange(thornRandom, 0, Math.PI * 2);
        const inner = hazard.r * zoom * randomRange(thornRandom, 0.2, 0.5);
        ctx.beginPath();
        ctx.moveTo(point.x + Math.cos(a) * inner, point.y + Math.sin(a) * inner);
        ctx.lineTo(point.x + Math.cos(a + 0.5) * hazard.r * zoom * 0.9, point.y + Math.sin(a + 0.5) * hazard.r * zoom * 0.9);
        ctx.stroke();
      }
    } else if (planet.kind === 'obsidian') {
      // Cooling glass fields: cracked sheets with warm hearts.
      ctx.fillStyle = 'rgba(8,10,18,0.6)';
      ctx.beginPath();
      ctx.arc(point.x, point.y, hazard.r * zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,160,90,0.6)';
      ctx.lineWidth = 1.8;
      const crackRandom = makeSeededRandom(Math.floor(hazard.wobble * 1000) + 23);
      for (let i = 0; i < 5; i++) {
        let cx = point.x + randomRange(crackRandom, -hazard.r, hazard.r) * zoom * 0.5;
        let cy = point.y + randomRange(crackRandom, -hazard.r, hazard.r) * zoom * 0.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let step = 0; step < 3; step++) {
          cx += randomRange(crackRandom, -hazard.r, hazard.r) * zoom * 0.3;
          cy += randomRange(crackRandom, -hazard.r, hazard.r) * zoom * 0.3;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    } else if (planet.kind === 'aurora') {
      // Slick melt-ice: glassy sheets the rover slides across slowly.
      const slick = ctx.createRadialGradient(point.x, point.y, 4, point.x, point.y, hazard.r * zoom);
      slick.addColorStop(0, 'rgba(220,250,255,0.4)');
      slick.addColorStop(0.8, 'rgba(150,220,240,0.25)');
      slick.addColorStop(1, 'rgba(150,220,240,0.05)');
      ctx.fillStyle = slick;
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, hazard.r * zoom, hazard.r * zoom * 0.7, hazard.wobble, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(230,255,255,0.5)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (planet.kind === 'volcanic') {
      const lava = ctx.createRadialGradient(point.x, point.y, 4, point.x, point.y, hazard.r * zoom);
      lava.addColorStop(0, 'rgba(255,190,90,0.95)');
      lava.addColorStop(0.55, 'rgba(255,110,40,0.8)');
      lava.addColorStop(1, 'rgba(160,50,15,0.25)');
      ctx.fillStyle = lava;
      ctx.beginPath();
      ctx.arc(point.x, point.y, hazard.r * zoom * (0.92 + 0.06 * Math.sin(state.time * 1.6 + hazard.wobble)), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(70,140,190,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const crackRandom = makeSeededRandom(Math.floor(hazard.wobble * 1000) + 5);
      let cx = point.x - hazard.r * zoom;
      let cy = point.y;
      ctx.moveTo(cx, cy);
      while (cx < point.x + hazard.r * zoom) {
        cx += hazard.r * zoom * 0.3;
        cy = point.y + randomRange(crackRandom, -hazard.r, hazard.r) * zoom * 0.35;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(point.x, point.y, hazard.r * zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Decor: rocks with shadows, themed tufts.
  for (const item of state.surface.decor) {
    const point = worldToScreen(state, item.x, item.y);
    if (!isOnScreen(point, 30)) continue;
    const size = item.size * zoom;
    if (item.kind === 'rock') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(point.x + 3, point.y + 4, size, size * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = theme.rock;
      ctx.beginPath();
      ctx.moveTo(point.x - size, point.y + size * 0.4);
      ctx.lineTo(point.x - size * 0.3, point.y - size * 0.7);
      ctx.lineTo(point.x + size * 0.6, point.y - size * 0.4);
      ctx.lineTo(point.x + size, point.y + size * 0.4);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.strokeStyle = theme.decor;
      ctx.lineWidth = Math.max(1.6, size * 0.2);
      for (let blade = -2; blade <= 2; blade++) {
        ctx.beginPath();
        ctx.moveTo(point.x + blade * size * 0.22, point.y);
        ctx.quadraticCurveTo(
          point.x + blade * size * 0.4, point.y - size * 0.8,
          point.x + blade * size * 0.65 + Math.sin(item.turn + blade) * 3, point.y - size * 1.25,
        );
        ctx.stroke();
      }
    }
  }

  // Obelisks on Ostra.
  for (const obelisk of state.surface.obelisks) {
    const point = worldToScreen(state, obelisk.x, obelisk.y);
    if (!isOnScreen(point, 80)) continue;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.scale(zoom, zoom);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(4, 14, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    const stone = ctx.createLinearGradient(-8, 0, 8, 0);
    stone.addColorStop(0, '#e8d9b0');
    stone.addColorStop(1, '#9a7c46');
    ctx.fillStyle = stone;
    ctx.beginPath();
    ctx.moveTo(-8, 14);
    ctx.lineTo(-6, -26);
    ctx.lineTo(0, -34);
    ctx.lineTo(6, -26);
    ctx.lineTo(8, 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = obelisk.scanned ? PALETTE.teal : 'rgba(90,60,20,0.7)';
    ctx.lineWidth = 1.6;
    for (let glyph = 0; glyph < 3; glyph++) {
      ctx.beginPath();
      ctx.moveTo(-3, -18 + glyph * 9);
      ctx.lineTo(3, -18 + glyph * 9);
      ctx.stroke();
    }
    ctx.restore();
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(obelisk.scanned ? 'Obelisk decoded' : 'Ruin obelisk — E to scan', point.x, point.y + 30 * zoom);
  }

  for (const node of state.surface.nodes) {
    if (node.taken) continue;
    const point = worldToScreen(state, node.x, node.y);
    if (!isOnScreen(point, 70)) continue;
    drawSampleNode(ctx, point, node, state.time, zoom, planet);
  }

  drawLanderPad(ctx, state);
  drawRoverTracks(ctx, state);
  drawParticles(ctx, state);
  drawRover(ctx, state);
  drawSurveyDrone(ctx, state, state.rover.x, state.rover.y, 64, false);
  if (state.upgrades.includes('survey-drone')) {
    // The drone beams a guide light to the nearest unrecovered node.
    let nearestNode = null;
    let nearestDistance = Infinity;
    for (const node of state.surface.nodes) {
      if (node.taken) continue;
      const distance = Math.hypot(node.x - state.rover.x, node.y - state.rover.y);
      if (distance < nearestDistance) { nearestDistance = distance; nearestNode = node; }
    }
    if (nearestNode) {
      const nodePoint = worldToScreen(state, nearestNode.x, nearestNode.y);
      const roverPoint = worldToScreen(state, state.rover.x, state.rover.y);
      ctx.strokeStyle = 'rgba(140,255,240,0.4)';
      ctx.setLineDash([5, 6]);
      ctx.lineDashOffset = -state.time * 30;
      ctx.beginPath();
      ctx.moveTo(roverPoint.x, roverPoint.y - 26 * zoom);
      ctx.lineTo(nodePoint.x, nodePoint.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(140,255,240,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(nodePoint.x, nodePoint.y, (26 + 4 * Math.sin(state.time * 3)) * zoom, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(180,255,242,0.9)';
      ctx.fillText(`nearest sample · ${Math.round(nearestDistance)} m`, nodePoint.x, nodePoint.y - 46 * zoom);
    }
  }

  // Dusk light: a soft pool around the rover, darker at the edges.
  const roverPoint = worldToScreen(state, state.rover.x, state.rover.y);
  const dusk = ctx.createRadialGradient(roverPoint.x, roverPoint.y, 120, roverPoint.x, roverPoint.y, 640);
  dusk.addColorStop(0, 'rgba(4,8,20,0)');
  dusk.addColorStop(1, 'rgba(4,8,20,0.34)');
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(244,236,217,0.9)';
  ctx.fillText(`${planet.name} — surface survey`, 226, VIEW_HEIGHT - 46);
}

// ---- sector chart -----------------------------------------------------------

export function drawChartScreen(ctx, state) {
  ctx.fillStyle = 'rgba(5,10,24,0.97)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const map = { x: 90, y: 84, width: 1100, height: 520 };
  drawPanel(ctx, map.x - 14, map.y - 14, map.width + 28, map.height + 28);
  ctx.fillStyle = '#0a1428';
  ctx.fillRect(map.x, map.y, map.width, map.height);

  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('SECTOR CHART — THE AMBER REACH', map.x, 44);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('Anchorhold survey grid · distances in metres · M closes the chart', map.x, 66);

  const scaleX = map.width / (SECTOR_HALF_SIZE * 2);
  const scaleY = map.height / (SECTOR_HALF_SIZE * 2);
  const toMap = (x, y) => ({ x: map.x + (x + SECTOR_HALF_SIZE) * scaleX, y: map.y + (y + SECTOR_HALF_SIZE) * scaleY });

  // Survey grid: faint lines every 600 m so distances can be read
  // off the sheet like graph paper.
  ctx.strokeStyle = 'rgba(110,160,210,0.07)';
  ctx.lineWidth = 1;
  for (let grid = -2400; grid <= 2400; grid += 600) {
    const vertical = toMap(grid, 0);
    ctx.beginPath();
    ctx.moveTo(vertical.x, map.y);
    ctx.lineTo(vertical.x, map.y + map.height);
    ctx.stroke();
    const horizontal = toMap(0, grid);
    ctx.beginPath();
    ctx.moveTo(map.x, horizontal.y);
    ctx.lineTo(map.x + map.width, horizontal.y);
    ctx.stroke();
  }
  // Quadrant weather tints, matching the sky the ship flies in.
  const chartWashes = [
    { x: 1500, y: -1400, color: 'rgba(232,150,60,0.10)' },
    { x: -1500, y: -1400, color: 'rgba(130,90,210,0.10)' },
    { x: 1500, y: 1400, color: 'rgba(50,170,160,0.10)' },
    { x: -1500, y: 1400, color: 'rgba(50,80,180,0.10)' },
  ];
  for (const wash of chartWashes) {
    const point = toMap(wash.x, wash.y);
    const gradient = ctx.createRadialGradient(point.x, point.y, 10, point.x, point.y, 330);
    gradient.addColorStop(0, wash.color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(map.x, map.y, map.width, map.height);
  }

  // Fuel reach first, under everything: the shaded disc is where a
  // full tank can take the Lantern from home; the teal ring is
  // where the fuel currently aboard runs out.
  const stationPoint = toMap(state.sector.station.x, state.sector.station.y);
  const fullReach = fullTankReachOf(state);
  const aboardReach = currentFuelReachOf(state);
  ctx.fillStyle = 'rgba(242,178,74,0.055)';
  ctx.beginPath();
  ctx.ellipse(stationPoint.x, stationPoint.y, fullReach * scaleX, fullReach * scaleY, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(242,178,74,0.75)';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.ellipse(stationPoint.x, stationPoint.y, fullReach * scaleX, fullReach * scaleY, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(87,214,201,0.7)';
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.ellipse(stationPoint.x, stationPoint.y, aboardReach * scaleX, aboardReach * scaleY, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 1;

  // Range rings around Anchorhold with distance labels both sides.
  ctx.font = '11px ui-monospace, monospace';
  for (const ringDistance of [600, 1200, 1800, 2400]) {
    ctx.strokeStyle = 'rgba(120,180,220,0.20)';
    ctx.beginPath();
    ctx.ellipse(stationPoint.x, stationPoint.y, ringDistance * scaleX, ringDistance * scaleY, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(185,178,160,0.85)';
    ctx.textAlign = 'left';
    ctx.fillText(`${ringDistance} m`, stationPoint.x + ringDistance * scaleX + 4, stationPoint.y - 3);
    ctx.textAlign = 'left';
    ctx.fillText(`${ringDistance} m`, stationPoint.x - ringDistance * scaleX + 5, stationPoint.y - 3);
  }

  // Reach labels riding on their rings, on the open south-east arc.
  const reachLabel = (distance, text, color) => {
    const angle = -1.25;
    // A Long Tank reach can outgrow the sheet; keep its label pinned
    // inside the map so the number stays readable.
    const lx = Math.max(map.x + 120, Math.min(map.x + map.width - 120, stationPoint.x + Math.cos(angle) * distance * scaleX));
    const ly = Math.max(map.y + 18, Math.min(map.y + map.height - 18, stationPoint.y + Math.sin(angle) * distance * scaleY));
    ctx.font = '700 11.5px ui-monospace, monospace';
    const width = ctx.measureText(text).width + 14;
    roundRectPath(ctx, lx - width / 2, ly - 10, width, 19, 9);
    ctx.fillStyle = 'rgba(8,16,36,0.92)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(text, lx, ly + 4);
  };
  reachLabel(fullReach, `FULL-TANK REACH ${fullReach.toLocaleString('en-US')} m`, PALETTE.amberSoft);
  reachLabel(aboardReach, `fuel aboard → ${aboardReach.toLocaleString('en-US')} m`, PALETTE.teal);

  // Asteroid belt hint.
  ctx.fillStyle = 'rgba(200,180,150,0.35)';
  for (const asteroid of state.sector.asteroids) {
    const point = toMap(asteroid.x, asteroid.y);
    ctx.fillRect(point.x - 1, point.y - 1, 2, 2);
  }

  // Every world's orbit around Anchorhold, so the sheet reads as a
  // system of nine orbits, not nine dots.
  for (const planet of state.sector.planets) {
    const orbitRadius = Math.hypot(planet.x - state.sector.station.x, planet.y - state.sector.station.y);
    ctx.strokeStyle = planet.charted ? 'rgba(200,220,250,0.16)' : 'rgba(140,160,200,0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(stationPoint.x, stationPoint.y, orbitRadius * scaleX, orbitRadius * scaleY, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Route to the current waypoint.
  const shipPoint = toMap(state.ship.x, state.ship.y);
  if (state.waypoint) {
    const targetPoint = toMap(state.waypoint.x, state.waypoint.y);
    ctx.strokeStyle = 'rgba(242,178,74,0.85)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(shipPoint.x, shipPoint.y);
    ctx.lineTo(targetPoint.x, targetPoint.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    // Course distance riding mid-route, with a fuel verdict.
    const courseDistance = Math.round(Math.hypot(state.waypoint.x - state.ship.x, state.waypoint.y - state.ship.y));
    const midX = (shipPoint.x + targetPoint.x) / 2 - 36;
    const midY = (shipPoint.y + targetPoint.y) / 2 + 30;
    const verdict = courseDistance <= aboardReach ? 'fuel OK' : 'needs refuel stop';
    const routeText = `course ${courseDistance.toLocaleString('en-US')} m · ${verdict}`;
    ctx.font = '700 11.5px ui-monospace, monospace';
    const routeWidth = ctx.measureText(routeText).width + 16;
    roundRectPath(ctx, midX - routeWidth / 2, midY - 11, routeWidth, 20, 10);
    ctx.fillStyle = 'rgba(8,16,36,0.92)';
    ctx.fill();
    ctx.strokeStyle = courseDistance <= aboardReach ? PALETTE.teal : PALETTE.amber;
    ctx.stroke();
    ctx.fillStyle = PALETTE.cream;
    ctx.textAlign = 'center';
    ctx.fillText(routeText, midX, midY + 4);

    // Second leg: from the waypoint on to the nearest world still
    // uncharted, so a captain can chain a whole survey run.
    let nextWorld = null;
    let nextDistance = Infinity;
    for (const planet of state.sector.planets) {
      if (planet.charted) continue;
      const distance = Math.hypot(planet.x - state.waypoint.x, planet.y - state.waypoint.y);
      if (distance < nextDistance) { nextDistance = distance; nextWorld = planet; }
    }
    if (nextWorld && nextDistance > 80) {
      const nextPoint = toMap(nextWorld.x, nextWorld.y);
      ctx.strokeStyle = 'rgba(87,214,201,0.55)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.moveTo(targetPoint.x, targetPoint.y);
      ctx.lineTo(nextPoint.x, nextPoint.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const legMidX = Math.max(map.x + 115, Math.min(map.x + map.width - 130, targetPoint.x + (nextPoint.x - targetPoint.x) * 0.3));
      const legMidY = targetPoint.y + (nextPoint.y - targetPoint.y) * 0.3 - 30;
      const legText = `next leg ${Math.round(nextDistance).toLocaleString('en-US')} m → uncharted`;
      ctx.font = '600 10.5px ui-monospace, monospace';
      const legWidth = ctx.measureText(legText).width + 14;
      roundRectPath(ctx, legMidX - legWidth / 2, legMidY - 10, legWidth, 18, 9);
      ctx.fillStyle = 'rgba(8,16,36,0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(87,214,201,0.6)';
      ctx.stroke();
      ctx.fillStyle = PALETTE.teal;
      ctx.textAlign = 'center';
      ctx.fillText(legText, legMidX, legMidY + 3);
    }
  }

  // The Amber Comet, plotted where it actually is.
  for (const comet of state.sector.comets) {
    if (!comet.hero) continue;
    const point = toMap(comet.x, comet.y);
    const tailX = point.x - Math.cos(comet.angle) * 46;
    const tailY = point.y - Math.sin(comet.angle) * 46 * (scaleY / scaleX);
    const gradient = ctx.createLinearGradient(point.x, point.y, tailX, tailY);
    gradient.addColorStop(0, 'rgba(255,233,189,0.95)');
    gradient.addColorStop(1, 'rgba(255,233,189,0)');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(tailX, tailY);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.amberSoft;
    ctx.textAlign = 'center';
    ctx.fillText('Amber Comet', point.x, point.y - 10);
  }

  // Station.
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.arc(stationPoint.x, stationPoint.y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.textAlign = 'center';
  ctx.fillText('Anchorhold Station', stationPoint.x, stationPoint.y + 20);

  // Planets and sites.
  for (const planet of state.sector.planets) {
    const point = toMap(planet.x, planet.y);
    const radius = Math.max(7, planet.r * scaleX * 1.15);
    if (planet.charted) {
      const gradient = ctx.createRadialGradient(point.x - 3, point.y - 3, 1, point.x, point.y, radius * 1.2);
      gradient.addColorStop(0, planet.light);
      gradient.addColorStop(1, planet.dark);
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = '#26324d';
    }
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
    if (planet.charted) {
      // A hint of surface: banding, swirls, or facets by world kind.
      ctx.save();
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.4;
      if (planet.kind === 'gas-giant') {
        for (const offset of [-0.45, -0.1, 0.3]) {
          ctx.beginPath();
          ctx.moveTo(point.x - radius, point.y + offset * radius);
          ctx.lineTo(point.x + radius, point.y + offset * radius);
          ctx.stroke();
        }
      } else if (planet.kind === 'ocean' || planet.kind === 'ice') {
        ctx.beginPath();
        ctx.arc(point.x - radius * 0.2, point.y + radius * 0.15, radius * 0.45, 0.4, 2.6);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(point.x + radius * 0.3, point.y - radius * 0.3, radius * 0.3, 3.4, 5.6);
        ctx.stroke();
      } else if (planet.kind === 'volcanic') {
        ctx.strokeStyle = 'rgba(255,150,60,0.8)';
        ctx.beginPath();
        ctx.moveTo(point.x - radius * 0.5, point.y + radius * 0.4);
        ctx.lineTo(point.x, point.y - radius * 0.1);
        ctx.lineTo(point.x + radius * 0.45, point.y + radius * 0.3);
        ctx.stroke();
      } else if (planet.kind === 'crystal') {
        ctx.beginPath();
        ctx.moveTo(point.x, point.y - radius * 0.55);
        ctx.lineTo(point.x + radius * 0.35, point.y);
        ctx.lineTo(point.x, point.y + radius * 0.55);
        ctx.lineTo(point.x - radius * 0.35, point.y);
        ctx.closePath();
        ctx.stroke();
      } else if (planet.kind === 'desert') {
        ctx.beginPath();
        ctx.moveTo(point.x - radius, point.y + radius * 0.2);
        ctx.quadraticCurveTo(point.x, point.y - radius * 0.15, point.x + radius, point.y + radius * 0.2);
        ctx.stroke();
      } else if (planet.kind === 'jungle') {
        ctx.strokeStyle = 'rgba(190,255,180,0.5)';
        for (const [ox, oy] of [[-0.35, -0.2], [0.3, 0.25], [0.05, -0.45]]) {
          ctx.beginPath();
          ctx.arc(point.x + ox * radius, point.y + oy * radius, radius * 0.28, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (planet.kind === 'aurora') {
        ctx.strokeStyle = 'rgba(140,255,210,0.65)';
        ctx.beginPath();
        ctx.moveTo(point.x - radius, point.y - radius * 0.4);
        ctx.quadraticCurveTo(point.x, point.y - radius * 0.75, point.x + radius, point.y - radius * 0.4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(point.x - radius, point.y + radius * 0.5);
        ctx.quadraticCurveTo(point.x, point.y + radius * 0.2, point.x + radius, point.y + radius * 0.5);
        ctx.stroke();
      } else if (planet.kind === 'obsidian') {
        ctx.strokeStyle = 'rgba(255,170,100,0.75)';
        ctx.beginPath();
        ctx.moveTo(point.x - radius * 0.5, point.y + radius * 0.4);
        ctx.lineTo(point.x - radius * 0.1, point.y - radius * 0.2);
        ctx.lineTo(point.x + radius * 0.4, point.y + radius * 0.15);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (planet.kind === 'gas-giant' && planet.charted) {
      ctx.strokeStyle = 'rgba(255,225,170,0.6)';
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, radius * 1.7, radius * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Moons ride their orbits on the chart too, for charted worlds.
    if (planet.charted) {
      for (const moon of planet.moons) {
        const moonAngle = moon.phase + state.time * moon.speed;
        const orbitRx = Math.max(radius * 1.7, moon.orbitRadius * scaleX);
        const orbitRy = orbitRx * (moon.orbitTilt ?? 0.42) * (scaleY / scaleX) * 1.9;
        ctx.strokeStyle = 'rgba(200,220,250,0.22)';
        ctx.beginPath();
        ctx.ellipse(point.x, point.y, orbitRx, orbitRy, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = moon.tint ?? '#dfeaff';
        ctx.beginPath();
        ctx.arc(point.x + Math.cos(moonAngle) * orbitRx, point.y + Math.sin(moonAngle) * orbitRy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Edge worlds keep their labels inside the sheet.
    const labelX = Math.max(map.x + 84, Math.min(map.x + map.width - 84, point.x));
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillStyle = planet.charted ? PALETTE.cream : PALETTE.creamDim;
    ctx.fillText(planet.charted ? planet.name : 'UNCHARTED', labelX, point.y + radius + 15);
    const stationDistance = Math.round(Math.hypot(planet.x - state.sector.station.x, planet.y - state.sector.station.y));
    if (planet.charted) {
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.creamDim;
      ctx.fillText(planet.classLabel, labelX, point.y + radius + 29);
      ctx.font = '10.5px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(185,178,160,0.9)';
      ctx.fillText(`${stationDistance.toLocaleString('en-US')} m from Anchorhold`, labelX, point.y + radius + 42);
    } else {
      ctx.font = '10.5px ui-monospace, monospace';
      ctx.fillStyle = stationDistance > fullReach ? PALETTE.amberSoft : 'rgba(185,178,160,0.9)';
      ctx.fillText(
        stationDistance > fullReach
          ? `${stationDistance.toLocaleString('en-US')} m · beyond full-tank reach`
          : `${stationDistance.toLocaleString('en-US')} m from Anchorhold`,
        labelX, point.y + radius + 29,
      );
    }
  }
  for (const site of state.sector.sites) {
    const point = toMap(site.x, site.y);
    ctx.strokeStyle = site.investigated ? PALETTE.teal : PALETTE.violet;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - 8);
    ctx.lineTo(point.x + 8, point.y);
    ctx.lineTo(point.x, point.y + 8);
    ctx.lineTo(point.x - 8, point.y);
    ctx.closePath();
    ctx.stroke();
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.cream;
    const label = site.investigated ? site.name : site.id === 'hollow-saint' ? 'Derelict signal' : 'Unknown signal';
    ctx.fillText(label, point.x, point.y + 22);
  }

  // The Lantern.
  ctx.save();
  ctx.translate(shipPoint.x, shipPoint.y);
  ctx.rotate(state.ship.angle);
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-6, -5);
  ctx.lineTo(-6, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('ISV Lantern', shipPoint.x - 38, shipPoint.y - 14);

  // Legend in the quiet north-west water of the sheet.
  const legendX = map.x + 16;
  const legendY = map.y + 16;
  drawPanel(ctx, legendX, legendY, 218, 96);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('CHART LEGEND', legendX + 12, legendY + 18);
  ctx.font = '11.5px system-ui, sans-serif';
  ctx.strokeStyle = 'rgba(242,178,74,0.85)';
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(legendX + 12, legendY + 34);
  ctx.lineTo(legendX + 42, legendY + 34);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('full-tank reach from home', legendX + 50, legendY + 38);
  ctx.strokeStyle = 'rgba(87,214,201,0.85)';
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(legendX + 12, legendY + 54);
  ctx.lineTo(legendX + 42, legendY + 54);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillText('reach of fuel aboard', legendX + 50, legendY + 58);
  ctx.fillStyle = '#26324d';
  ctx.beginPath();
  ctx.arc(legendX + 27, legendY + 74, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,170,210,0.6)';
  ctx.stroke();
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('uncharted world — scan to chart', legendX + 50, legendY + 78);

  // Expedition tally: the whole survey at a glance, in the quiet
  // south-east water below the inner worlds' labels.
  const discoveries = state.exp.chartedCount + state.exp.sitesDone + state.exp.samples + state.exp.ruinsScanned;
  const tallyX = map.x + map.width - 264;
  const tallyY = map.y + map.height - 114;
  drawPanel(ctx, tallyX, tallyY, 248, 102);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('EXPEDITION TALLY', tallyX + 12, tallyY + 18);
  const tallyCells = [
    ['Worlds', `${state.exp.chartedCount}/${state.sector.planets.length}`],
    ['Sites', `${state.exp.sitesDone}/${state.sector.sites.length}`],
    ['Samples', `${state.exp.samples}`],
    ['Ruins', `${state.exp.ruinsScanned}/3`],
    ['Discoveries', `${discoveries}`],
    ['Data earned', `${state.exp.dataEarned}`],
  ];
  tallyCells.forEach(([label, value], index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const cellX = tallyX + 12 + column * 80;
    const cellY = tallyY + 38 + row * 32;
    ctx.font = '10.5px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.creamDim;
    ctx.textAlign = 'left';
    ctx.fillText(label, cellX, cellY);
    ctx.font = '700 14px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(value, cellX, cellY + 16);
  });

  // Footer progress.
  ctx.font = '14px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  const footer = `Charted ${state.exp.chartedCount}/${state.sector.planets.length} · Samples ${state.exp.samples} · Data ${state.exp.data} · Sites ${state.exp.sitesDone}/${state.sector.sites.length} · Discoveries ${discoveries} · ${formatChartClock(state.time)}`;
  ctx.fillText(footer, map.x, map.y + map.height + 44);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('Click a world in space to set a course · T autopilot', map.x + map.width, map.y + map.height + 44);
}

function formatChartClock(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return `T+${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
