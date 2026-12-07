// All canvas drawing for the space and surface scenes: nebula and
// starfield, textured planets, the station, the Lantern, derelict
// sites, surface terrain, and the full-screen sector chart.
// HUD panels live in hud.js; this module draws the world itself.
import { VIEW_WIDTH, VIEW_HEIGHT, PALETTE, SUN_DIRECTION, SECTOR_HALF_SIZE, SAMPLE_KINDS } from './config.js';
import { makeSeededRandom, randomRange, hashStringToSeed } from './random.js';
import { distanceBetween, shipShelteredFromFlare, fullTankReachOf, currentFuelReachOf } from './ship.js';
import { atlasTotalsOf } from './atlas.js';
import { contractCardModel } from './missions.js';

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
    gradient.addColorStop(0, `${wash.color}0.30)`);
    gradient.addColorStop(0.45, `${wash.color}0.14)`);
    gradient.addColorStop(1, `${wash.color}0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    // A hot core inside each wash, offset toward the sun side,
    // so the weather reads layered rather than flat.
    const core = ctx.createRadialGradient(x + radius * 0.18, y - radius * 0.14, 0, x, y, radius * 0.42);
    core.addColorStop(0, `${wash.color}0.22)`);
    core.addColorStop(1, `${wash.color}0)`);
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }
  // Two dark dust lanes drifting across the whole sky at a
  // slower parallax than the stars: the Reach's weather front.
  for (const lane of [{ offset: 0.16, width: 190, alpha: 0.16 }, { offset: 0.62, width: 130, alpha: 0.11 }]) {
    const drift = ((state.camera.x * 0.05 + state.camera.y * 0.03) % 900 + 900) % 900;
    const laneX = lane.offset * (VIEW_WIDTH + 600) - drift;
    const laneGradient = ctx.createLinearGradient(laneX - lane.width, 0, laneX + lane.width, VIEW_HEIGHT);
    laneGradient.addColorStop(0, 'rgba(3,6,16,0)');
    laneGradient.addColorStop(0.5, `rgba(3,6,16,${lane.alpha})`);
    laneGradient.addColorStop(1, 'rgba(3,6,16,0)');
    ctx.fillStyle = laneGradient;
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
      // The nearest layer's stars carry a four-point sparkle so
      // the foreground sky glitters instead of merely dotting.
      if (layer.parallax > 0.5 && star.twinkle > 4.4) {
        const reach = layer.size * 3.4 * twinkle;
        ctx.strokeStyle = star.warm ? 'rgba(255,217,160,0.55)' : 'rgba(223,234,255,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - reach, y);
        ctx.lineTo(x + reach, y);
        ctx.moveTo(x, y - reach);
        ctx.lineTo(x, y + reach);
        ctx.stroke();
      }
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
  // The planet's own shadow falls across the rings on the side
  // away from the sun: a dark wedge with a soft edge, drawn
  // over the bands so the rings read as lit matter, not lines.
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  const shadowAngle = Math.atan2(-SUN_DIRECTION.y, -SUN_DIRECTION.x);
  for (const band of ringBands) {
    ctx.strokeStyle = 'rgba(10,8,20,0.42)';
    ctx.lineWidth = band.width * (radius / 150) * 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * band.scale, radius * band.scale * tilt, 0, shadowAngle - 0.34, shadowAngle + 0.34);
    ctx.stroke();
  }
  ctx.restore();
  // Sunlit inner rim where the rings catch the light hardest.
  ctx.strokeStyle = 'rgba(255,244,210,0.5)';
  ctx.lineWidth = Math.max(1.4, radius * 0.014);
  ctx.beginPath();
  const sunRingAngle = Math.atan2(SUN_DIRECTION.y, SUN_DIRECTION.x);
  ctx.ellipse(0, 0, radius * 1.38, radius * 1.38 * tilt, 0, sunRingAngle - 0.7, sunRingAngle + 0.7);
  ctx.stroke();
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
    shade.addColorStop(0.5, 'rgba(2,6,18,0.06)');
    shade.addColorStop(0.78, 'rgba(2,6,18,0.42)');
    shade.addColorStop(1, 'rgba(2,6,18,0.78)');
    ctx.fillStyle = shade;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    // A whisper of amber twilight along the terminator line.
    const twilight = ctx.createLinearGradient(
      SUN_DIRECTION.x * radius * 0.28, SUN_DIRECTION.y * radius * 0.28,
      -SUN_DIRECTION.x * radius * 0.28, -SUN_DIRECTION.y * radius * 0.28,
    );
    twilight.addColorStop(0, 'rgba(255,170,80,0)');
    twilight.addColorStop(0.5, 'rgba(255,170,80,0.13)');
    twilight.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = twilight;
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

  // Bright sunlit rim: a hot arc on the sun side of the limb so
  // every world glows at its edge against the dark.
  if (planet.charted) {
    const sunAngle = Math.atan2(SUN_DIRECTION.y, SUN_DIRECTION.x);
    ctx.strokeStyle = 'rgba(255,250,230,1)';
    ctx.lineWidth = Math.max(2.6, radius * 0.05);
    ctx.beginPath();
    ctx.arc(0, 0, radius - 1, sunAngle - 1.15, sunAngle + 1.15);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,160,0.42)';
    ctx.lineWidth = Math.max(5, radius * 0.12);
    ctx.beginPath();
    ctx.arc(0, 0, radius + 3, sunAngle - 0.9, sunAngle + 0.9);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(160,215,255,0.28)';
    ctx.lineWidth = Math.max(8, radius * 0.2);
    ctx.beginPath();
    ctx.arc(0, 0, radius + 7, sunAngle - 0.7, sunAngle + 0.7);
    ctx.stroke();
  }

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
  if (moon.name && size > 8) {
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const labelWidth = ctx.measureText(moon.name).width + 14;
    drawPanel(ctx, x - labelWidth / 2, y - size - 24, labelWidth, 18);
    ctx.fillStyle = 'rgba(244,236,217,0.95)';
    ctx.fillText(moon.name, x, y - size - 11);
  }
}

function drawBodyLabel(ctx, point, radius, body) {
  const labelY = point.y + radius + 20;
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (body.charted || body.investigated) {
    const text = `${body.name}  ✓ charted`;
    const width = ctx.measureText(text).width + 22;
    drawPanel(ctx, point.x - width / 2, labelY - 13, width, 26);
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(text, point.x, labelY + 1);
  } else {
    const text = 'UNCHARTED — scan to chart';
    const width = ctx.measureText(text).width + 22;
    drawPanel(ctx, point.x - width / 2, labelY - 13, width, 26);
    ctx.fillStyle = PALETTE.creamDim;
    ctx.fillText(text, point.x, labelY + 1);
  }
  ctx.textBaseline = 'alphabetic';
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
    ctx.save();
    ctx.translate(targetPoint.x, targetPoint.y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-7, -7, 14, 14);
    ctx.restore();
  }
  // A course pill riding the dashed line: destination, range,
  // and whether the fuel aboard can actually make the leg.
  const distance = Math.round(distanceBetween(state.ship, state.waypoint));
  const reachable = distance <= currentFuelReachOf(state);
  const pillText = `${state.waypoint.label ?? 'Waypoint'} · ${distance.toLocaleString('en-US')} m · ${reachable ? 'FUEL OK' : 'NEEDS REFUEL'}`;
  ctx.font = '700 14px ui-monospace, monospace';
  const pillWidth = ctx.measureText(pillText).width + 26;
  const pillX = Math.max(12, Math.min(VIEW_WIDTH - pillWidth - 12,
    (shipPoint.x + targetPoint.x) / 2 - pillWidth / 2));
  const pillY = Math.max(120, Math.min(VIEW_HEIGHT - 130,
    (shipPoint.y + targetPoint.y) / 2 - 34));
  roundRectPath(ctx, pillX, pillY, pillWidth, 28, 14);
  ctx.fillStyle = 'rgba(8,16,36,0.94)';
  ctx.fill();
  ctx.strokeStyle = reachable ? PALETTE.teal : PALETTE.amber;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(pillText, pillX + pillWidth / 2, pillY + 19);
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

  // Motion streaks trailing the hull at speed, so a still
  // frame still shows the Lantern moving through the Reach.
  const speedNow = Math.hypot(ship.vx, ship.vy);
  if (speedNow > 55) {
    ctx.strokeStyle = 'rgba(200,230,255,0.4)';
    ctx.lineWidth = 2;
    for (let streak = 0; streak < 5; streak++) {
      const back = 30 + streak * 16;
      const sway = Math.sin(state.time * 9 + streak * 2.1) * 6;
      const sx = point.x - Math.cos(ship.angle) * back * zoom - Math.sin(ship.angle) * sway;
      const sy = point.y - Math.sin(ship.angle) * back * zoom + Math.cos(ship.angle) * sway;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - Math.cos(ship.angle) * (18 + speedNow * 0.12) * zoom, sy - Math.sin(ship.angle) * (18 + speedNow * 0.12) * zoom);
      ctx.stroke();
    }
  }

  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(ship.angle);
  // The Lantern is drawn large: a survey dart the eye catches
  // instantly, even in a thumbnail of the whole sector.
  ctx.scale(zoom * 2.4, zoom * 2.4);

  // Engine plume: a wide outer glow cone, the bright core jet, and
  // a halo at the nozzle so thrust reads at any zoom.
  if (ship.thrustLevel > 0) {
    const flicker = 0.85 + 0.15 * Math.sin(state.time * 47);
    const length = (ship.boosting ? 82 : 52) * flicker;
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

// The three anomalies, drawn big and strange: a broken hulk
// tumbling slowly, a beacon pulsing rings into the dark, and a
// crystal bloom glittering where no world ever was. Each wears
// a bright diamond marker and its name, so it reads as a place
// worth flying to — and scanning pays DATA (see anomalies.js).
function drawAnomalies(ctx, state) {
  const zoom = state.camera.zoom;
  for (const anomaly of state.sector.anomalies) {
    const point = worldToScreen(state, anomaly.x, anomaly.y);
    if (!isOnScreen(point, 220)) continue;
    const pulse = 0.7 + 0.3 * Math.sin(state.time * 2.2 + anomaly.pulsePhase);
    const color = anomaly.scanned ? PALETTE.teal : anomaly.markerColor;

    // Halo and pulsing marker ring.
    const halo = ctx.createRadialGradient(point.x, point.y, 2, point.x, point.y, 74 * zoom);
    halo.addColorStop(0, anomaly.scanned ? 'rgba(87,214,201,0.30)' : 'rgba(255,200,140,0.30)');
    halo.addColorStop(1, 'rgba(255,200,140,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 74 * zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(point.x, point.y, (30 + 5 * pulse) * zoom, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.scale(zoom, zoom);
    if (anomaly.kind === 'derelict-hulk') {
      // A survey ship broken in two, drifting apart.
      ctx.rotate(Math.sin(state.time * 0.12 + anomaly.spinPhase) * 0.3 - 0.4);
      ctx.fillStyle = '#9aa4b8';
      ctx.beginPath();
      ctx.moveTo(26, 0); ctx.lineTo(6, -8); ctx.lineTo(-6, -4); ctx.lineTo(-4, 4); ctx.lineTo(8, 7);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6d7789';
      ctx.beginPath();
      ctx.moveTo(-14, -3); ctx.lineTo(-30, -9); ctx.lineTo(-34, 2); ctx.lineTo(-20, 6);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,170,90,0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-13, -1); ctx.stroke();
      ctx.fillStyle = Math.sin(state.time * 3) > 0 ? '#ff8a5e' : 'rgba(255,138,94,0.3)';
      ctx.beginPath(); ctx.arc(14, -3, 2.2, 0, Math.PI * 2); ctx.fill();
    } else if (anomaly.kind === 'signal-beacon') {
      // A beacon tower throwing signal rings into the dark.
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, 16); ctx.lineTo(0, -12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-9, 16); ctx.lineTo(9, 16); ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(0, -15, 4, 0, Math.PI * 2); ctx.fill();
      for (let ring = 0; ring < 3; ring++) {
        const phase = (state.time * 0.45 + ring / 3 + anomaly.pulsePhase) % 1;
        ctx.strokeStyle = `rgba(127,232,255,${0.65 * (1 - phase)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -15, 8 + phase * 34, -2.4, -0.7);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -15, 8 + phase * 34, 0.7, 2.4);
        ctx.stroke();
      }
    } else {
      // Crystal bloom: amber-violet shards flowering in space.
      for (const [sx, sy, size, tilt] of [[0, -4, 16, 0], [-13, 4, 11, -0.5], [13, 5, 12, 0.5], [-5, 9, 8, -0.2], [6, 10, 7, 0.3]]) {
        const crystal = ctx.createLinearGradient(sx, sy - size * 1.6, sx, sy + size);
        crystal.addColorStop(0, '#ffffff');
        crystal.addColorStop(0.5, anomaly.markerColor);
        crystal.addColorStop(1, '#5a3a8a');
        ctx.fillStyle = crystal;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(tilt + Math.sin(state.time * 0.8 + sx) * 0.05);
        ctx.beginPath();
        ctx.moveTo(0, -size * 1.6); ctx.lineTo(size * 0.55, 0); ctx.lineTo(0, size * 0.7); ctx.lineTo(-size * 0.55, 0);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();

    // Scan progress arc while the Lantern works on it.
    if (anomaly.scanProgress > 0 && !anomaly.scanned) {
      ctx.strokeStyle = PALETTE.teal;
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 40 * zoom, -Math.PI / 2, -Math.PI / 2 + anomaly.scanProgress * Math.PI * 2);
      ctx.stroke();
    }

    // Name plate: ANOMALY tag plus the place's own name, big.
    const label = anomaly.scanned ? `${anomaly.name} ✓ scanned` : anomaly.name;
    ctx.font = '700 15px system-ui, sans-serif';
    const width = ctx.measureText(label).width + 22;
    const labelY = point.y + 52 * zoom;
    drawPanel(ctx, point.x - width / 2, labelY - 12, width, 24);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(label, point.x, labelY + 1);
    if (!anomaly.scanned) {
      ctx.font = '700 10.5px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.creamDim;
      ctx.fillText('ANOMALY — E TO SCAN', point.x, labelY + 22);
    }
  }
}

// A distress signal in open space: expanding call rings, a
// blinking beacon core, and a name plate with the time left
// before the call fades. Fly close and hold E to answer it.
function drawDistressSignal(ctx, state) {
  const signal = state.signal?.active;
  if (!signal) return;
  const point = worldToScreen(state, signal.x, signal.y);
  if (!isOnScreen(point, 260)) return;
  const zoom = state.camera.zoom;
  const secondsLeft = Math.max(0, Math.round(signal.expiresAt - state.time));
  for (let ring = 0; ring < 3; ring++) {
    const phase = (state.time * 0.5 + ring / 3) % 1;
    ctx.strokeStyle = `rgba(255,107,94,${0.75 * (1 - phase)})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(point.x, point.y, (16 + phase * 90) * zoom, 0, Math.PI * 2);
    ctx.stroke();
  }
  const halo = ctx.createRadialGradient(point.x, point.y, 2, point.x, point.y, 54 * zoom);
  halo.addColorStop(0, 'rgba(255,140,110,0.4)');
  halo.addColorStop(1, 'rgba(255,140,110,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(point.x, point.y, 54 * zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(zoom, zoom);
  ctx.fillStyle = '#e8ecf2';
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-6, -6);
  ctx.lineTo(-10, 0);
  ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = Math.sin(state.time * 6) > 0 ? '#ff6b5e' : 'rgba(255,107,94,0.35)';
  ctx.beginPath();
  ctx.arc(0, -9, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (signal.scanProgress > 0) {
    ctx.strokeStyle = PALETTE.teal;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 34 * zoom, -Math.PI / 2, -Math.PI / 2 + signal.scanProgress * Math.PI * 2);
    ctx.stroke();
  }
  const label = `DISTRESS — ${signal.name} · ${secondsLeft}s`;
  ctx.font = '700 15px system-ui, sans-serif';
  const width = ctx.measureText(label).width + 24;
  const labelY = point.y + 46 * zoom;
  drawPanel(ctx, point.x - width / 2, labelY - 13, width, 26);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffb3a8';
  ctx.fillText(label, point.x, labelY + 1);
  ctx.textBaseline = 'alphabetic';
}

export function drawSpaceScene(ctx, state) {
  drawNebula(ctx, state);
  drawStarLayers(ctx, state);
  drawComets(ctx, state);
  drawAsteroids(ctx, state);
  drawDistressSignal(ctx, state);
  drawAnomalies(ctx, state);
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
  drawFlareSweep(ctx, state);
}

// ---- surface scene ---------------------------------------------------------

// Bright, high-contrast ground themes: a surface shot should
// read as sunlit terrain with a rover on it, never as murk.
const SURFACE_THEMES = {
  ocean: { ground: '#379aa6', groundDark: '#25707e', patch: 'rgba(180,250,240,', decor: '#a8f5dc', rock: '#6d9aa2' },
  ice: { ground: '#d4ecfa', groundDark: '#a8cfe8', patch: 'rgba(255,255,255,', decor: '#ffffff', rock: '#8db0c8' },
  volcanic: { ground: '#5a2c1c', groundDark: '#38180e', patch: 'rgba(255,160,80,', decor: '#ffb06a', rock: '#6e4034' },
  desert: { ground: '#e0b06a', groundDark: '#c08c44', patch: 'rgba(255,240,190,', decor: '#f2d89a', rock: '#9a743e' },
  crystal: { ground: '#5d4490', groundDark: '#3d2a66', patch: 'rgba(215,190,255,', decor: '#e6d5ff', rock: '#7359a3' },
};

function drawSampleNode(ctx, point, node, time, zoom, planet) {
  const pulse = 0.75 + 0.25 * Math.sin(time * 2.6 + node.glowPhase);
  // Each sample kind wears its own colour and crystal shape:
  // tide shards, cryo hex-cores, ember spikes, etched
  // tablets, lumen prisms — the atlas made visible.
  const kind = SAMPLE_KINDS.find((entry) => entry.id === node.kindId) ?? null;
  const kindColor = kind?.color ?? planet.accent;
  const kindDeep = kind?.deep ?? planet.base;
  // A bright survey ring on the ground around every node, so a
  // sample reads as a marked, collectable place from far away.
  ctx.strokeStyle = `rgba(160,255,240,${0.75 * pulse})`;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(point.x, point.y + 10 * zoom, (34 + 4 * pulse) * zoom, (15 + 2 * pulse) * zoom, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = `rgba(160,255,240,${0.3 * pulse})`;
  ctx.beginPath();
  ctx.ellipse(point.x, point.y + 10 * zoom, (46 + 5 * pulse) * zoom, (20 + 2 * pulse) * zoom, 0, 0, Math.PI * 2);
  ctx.stroke();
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
  ctx.scale(zoom * node.size * 2.55, zoom * node.size * 2.55);
  const shape = kind?.shape ?? 'shard';
  if (shape === 'tablet') {
    // Etched tablets: flat stone slabs with carved glyph lines.
    for (const [sx, sy, size, tilt] of [[0, -8, 8, 0.08], [-10, -4, 5.5, -0.2], [10, -5, 6, 0.22]]) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(tilt);
      const stone = ctx.createLinearGradient(0, -size * 1.6, 0, size * 1.2);
      stone.addColorStop(0, '#fff6da');
      stone.addColorStop(0.55, kindColor);
      stone.addColorStop(1, kindDeep);
      ctx.fillStyle = stone;
      roundRectPath(ctx, -size * 0.72, -size * 1.55, size * 1.44, size * 2.5, 1.6);
      ctx.fill();
      ctx.strokeStyle = kindDeep;
      ctx.lineWidth = 0.9;
      for (let glyph = 0; glyph < 3; glyph++) {
        ctx.beginPath();
        ctx.moveTo(-size * 0.4, -size * 0.9 + glyph * size * 0.62);
        ctx.lineTo(size * 0.4, -size * 0.9 + glyph * size * 0.62);
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (shape === 'core') {
    // Cryo cores: hexagonal ice hearts with a bright centre.
    for (const [sx, sy, size] of [[0, -9, 7.5], [-10, -5, 5], [10, -6, 5.4]]) {
      const ice = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, size * 1.6);
      ice.addColorStop(0, '#ffffff');
      ice.addColorStop(0.55, kindColor);
      ice.addColorStop(1, kindDeep);
      ctx.fillStyle = ice;
      ctx.beginPath();
      for (let side = 0; side < 6; side++) {
        const angle = (side / 6) * Math.PI * 2 + Math.PI / 6;
        const px = sx + Math.cos(angle) * size;
        const py = sy + Math.sin(angle) * size * 1.25;
        if (side === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Shards, embers, and prisms share the crystal silhouette,
    // told apart by colour and height.
    const heightScale = shape === 'prism' ? 1.5 : shape === 'ember' ? 0.85 : 1.1;
    const shards = [[0, -16, 7], [-9, -9, 5], [9, -10, 5.5], [-4, -6, 4]];
    for (const [sx, sy, size] of shards) {
      const crystal = ctx.createLinearGradient(sx, sy - size * 2 * heightScale, sx, sy + size);
      crystal.addColorStop(0, '#ffffff');
      crystal.addColorStop(0.5, kindColor);
      crystal.addColorStop(1, kindDeep);
      ctx.fillStyle = crystal;
      ctx.beginPath();
      ctx.moveTo(sx, sy - size * 2 * heightScale);
      ctx.lineTo(sx + size * 0.7, sy);
      ctx.lineTo(sx, sy + size * 0.6);
      ctx.lineTo(sx - size * 0.7, sy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(8,34,44,0.55)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    if (shape === 'ember') {
      ctx.fillStyle = `rgba(255,190,90,${0.65 * pulse})`;
      ctx.beginPath();
      ctx.arc(0, -12, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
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
  // The rover is the hero of the surface shot: drawn half again
  // as large so its silhouette survives a thumbnail.
  ctx.scale(zoom * 2.35, zoom * 2.35);
  const cone = ctx.createRadialGradient(10, 0, 4, 10, 0, 170);
  cone.addColorStop(0, 'rgba(255,240,190,0.38)');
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

// The dusk horizon above every landing site: a graded sky,
// Vesper hanging over the hills with its rings, a small moon,
// and two mountain silhouettes. Fixed to the screen with a
// whisper of parallax so the surface reads as a place under
// a sky, not a flat map.
function drawSurfaceHorizon(ctx, state) {
  const horizonBase = 198;
  const sky = ctx.createLinearGradient(0, 0, 0, horizonBase);
  sky.addColorStop(0, '#1c1436');
  sky.addColorStop(0.45, '#4a2450');
  sky.addColorStop(0.78, '#a34a3a');
  sky.addColorStop(1, '#e8a34e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_WIDTH, horizonBase);
  // Early stars in the upper sky.
  ctx.fillStyle = 'rgba(240,246,255,0.8)';
  for (let i = 0; i < 42; i++) {
    const sx = ((i * 173 + 41) % VIEW_WIDTH);
    const sy = (i * 37) % 74;
    ctx.globalAlpha = 0.35 + ((i * 29) % 60) / 100;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Vesper over the hills, terminator and rings intact. It
  // hangs in the gap between the HUD panels so the sky's
  // centrepiece is never hidden behind the interface.
  const vesperX = 368 - (state.camera.x * 0.02 % 40);
  const vesperY = 116;
  const vesperR = 38;
  const vesper = ctx.createRadialGradient(vesperX + 16, vesperY - 14, 4, vesperX, vesperY, vesperR * 1.25);
  vesper.addColorStop(0, '#ffd98a');
  vesper.addColorStop(0.6, '#e8a34e');
  vesper.addColorStop(1, '#6e3a16');
  ctx.fillStyle = vesper;
  ctx.beginPath();
  ctx.arc(vesperX, vesperY, vesperR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,225,170,0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(vesperX, vesperY, vesperR * 1.65, vesperR * 0.5, -0.08, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,225,170,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(vesperX, vesperY, vesperR * 1.9, vesperR * 0.58, -0.08, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = 'rgba(244,236,217,0.92)';
  ctx.beginPath();
  ctx.arc(898, 150, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Sable', 898, 132);
  // Two mountain silhouettes, the far range hazier.
  const ranges = [
    { base: horizonBase - 26, height: 46, color: 'rgba(52,30,58,0.85)', drift: 0.03, seed: 3 },
    { base: horizonBase, height: 62, color: 'rgba(26,16,34,0.96)', drift: 0.06, seed: 11 },
  ];
  for (const range of ranges) {
    ctx.fillStyle = range.color;
    ctx.beginPath();
    ctx.moveTo(0, horizonBase);
    for (let x = 0; x <= VIEW_WIDTH; x += 32) {
      const wave = Math.sin((x + state.camera.x * range.drift) * 0.011 + range.seed) * 0.5
        + Math.sin((x + state.camera.x * range.drift) * 0.004 + range.seed * 2) * 0.5;
      ctx.lineTo(x, range.base - range.height * (0.45 + wave * 0.5));
    }
    ctx.lineTo(VIEW_WIDTH, horizonBase);
    ctx.closePath();
    ctx.fill();
  }
  // Horizon glow where sky meets ground.
  const glow = ctx.createLinearGradient(0, horizonBase - 16, 0, horizonBase + 26);
  glow.addColorStop(0, 'rgba(255,190,100,0)');
  glow.addColorStop(0.5, 'rgba(255,190,100,0.22)');
  glow.addColorStop(1, 'rgba(255,190,100,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, horizonBase - 16, VIEW_WIDTH, 42);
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
  // Strata bands in the soil, drifting with the camera at
  // ground depth so driving crosses visible texture.
  ctx.strokeStyle = 'rgba(0,0,0,0.13)';
  ctx.lineWidth = 7;
  for (let band = 0; band < 7; band++) {
    const bandY = ((band * 173 - state.camera.y * zoom) % 900 + 900) % 900 - 90;
    ctx.beginPath();
    for (let x = 0; x <= VIEW_WIDTH; x += 64) {
      const waveY = bandY + Math.sin((x + state.camera.x * zoom) * 0.006 + band * 1.7) * 9;
      if (x === 0) ctx.moveTo(x, waveY);
      else ctx.lineTo(x, waveY);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = `${theme.patch}0.10)`;
  ctx.lineWidth = 3;
  for (let band = 0; band < 7; band++) {
    const bandY = ((band * 173 - state.camera.y * zoom) % 900 + 900) % 900 - 84;
    ctx.beginPath();
    for (let x = 0; x <= VIEW_WIDTH; x += 64) {
      const waveY = bandY + Math.sin((x + state.camera.x * zoom) * 0.006 + band * 1.7) * 9;
      if (x === 0) ctx.moveTo(x, waveY);
      else ctx.lineTo(x, waveY);
    }
    ctx.stroke();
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
    water.addColorStop(0, 'rgba(170,245,235,0.17)');
    water.addColorStop(0.75, 'rgba(110,210,205,0.11)');
    water.addColorStop(1, 'rgba(110,210,205,0.03)');
    ctx.fillStyle = water;
    ctx.beginPath();
    ctx.ellipse(0, 0, pool.rx * zoom, pool.ry * zoom, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(210,255,248,0.35)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // Signature terrain: tall lumen prisms on the crystal world.
  for (const feature of state.surface.features ?? []) {
    const point = worldToScreen(state, feature.x, feature.y);
    if (!isOnScreen(point, feature.size * zoom + 40)) continue;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(feature.turn);
    ctx.scale(zoom, zoom);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(3, feature.size * 0.4, feature.size, feature.size * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    const glass = ctx.createLinearGradient(0, -feature.size * 1.6, 0, feature.size);
    glass.addColorStop(0, feature.glow ? '#ffffff' : '#d9c2ff');
    glass.addColorStop(0.5, '#9a7fe0');
    glass.addColorStop(1, '#3c2470');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(0, -feature.size * 1.6);
    ctx.lineTo(feature.size * 0.5, feature.size * 0.3);
    ctx.lineTo(-feature.size * 0.5, feature.size * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Hazards.
  for (const hazard of state.surface.hazards) {
    const point = worldToScreen(state, hazard.x, hazard.y);
    if (!isOnScreen(point, hazard.r * zoom + 40)) continue;
    if (planet.kind === 'volcanic') {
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

  // The dusk horizon sits over the far ground; heroes drawn
  // after it stay in front of the sky.
  drawSurfaceHorizon(ctx, state);

  for (const node of state.surface.nodes) {
    if (node.taken) continue;
    const point = worldToScreen(state, node.x, node.y);
    if (!isOnScreen(point, 70)) continue;
    drawSampleNode(ctx, point, node, state.time, zoom, planet);
  }

  // The nearest sample gets a big distance plate and a guide
  // line from the rover: the surface shot's next move, spelled
  // out in numbers a thumbnail can still read.
  let nearestNode = null;
  let nearestDistance = Infinity;
  for (const node of state.surface.nodes) {
    if (node.taken) continue;
    const distance = Math.hypot(node.x - state.rover.x, node.y - state.rover.y);
    if (distance < nearestDistance) { nearestDistance = distance; nearestNode = node; }
  }
  if (nearestNode) {
    const nodePoint = worldToScreen(state, nearestNode.x, nearestNode.y);
    const roverGuidePoint = worldToScreen(state, state.rover.x, state.rover.y);
    ctx.strokeStyle = 'rgba(160,255,240,0.55)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -state.time * 26;
    ctx.beginPath();
    ctx.moveTo(roverGuidePoint.x, roverGuidePoint.y);
    ctx.lineTo(nodePoint.x, nodePoint.y);
    ctx.stroke();
    ctx.setLineDash([]);
    const label = `${planet.sampleName} · ${Math.round(nearestDistance)} m`;
    ctx.font = '700 20px system-ui, sans-serif';
    const width = ctx.measureText(label).width + 30;
    const labelY = nodePoint.y - 92 * zoom;
    drawPanel(ctx, nodePoint.x - width / 2, labelY - 16, width, 32);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#a8fff2';
    ctx.fillText(label, nodePoint.x, labelY + 1);
  }

  drawLanderPad(ctx, state);
  drawRoverTracks(ctx, state);
  drawParticles(ctx, state);
  drawRover(ctx, state);
  // Dusk light: a soft pool around the rover, darker at the edges.
  const roverPoint = worldToScreen(state, state.rover.x, state.rover.y);
  const dusk = ctx.createRadialGradient(roverPoint.x, roverPoint.y, 120, roverPoint.x, roverPoint.y, 640);
  dusk.addColorStop(0, 'rgba(4,8,20,0)');
  dusk.addColorStop(1, 'rgba(4,8,20,0.16)');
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

  ctx.font = '700 29px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('SECTOR CHART — THE AMBER REACH', map.x, 48);
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('Starfall Cartographer · Anchorhold survey grid · M closes the chart', map.x, 72);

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

  // Two bold range rings only — distance you can read off the
  // sheet at a glance, without a thicket of thin circles.
  ctx.font = '700 15px ui-monospace, monospace';
  for (const ringDistance of [1200, 2400]) {
    ctx.strokeStyle = 'rgba(140,200,240,0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(stationPoint.x, stationPoint.y, ringDistance * scaleX, ringDistance * scaleY, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Ring labels ride the open north-west arc, clear of every
    // name plate and legend on the sheet.
    ctx.fillStyle = 'rgba(220,232,250,0.95)';
    ctx.textAlign = 'left';
    const labelAngle = -1.9;
    ctx.fillText(
      `${ringDistance.toLocaleString('en-US')} m`,
      stationPoint.x + Math.cos(labelAngle) * ringDistance * scaleX + 6,
      stationPoint.y + Math.sin(labelAngle) * ringDistance * scaleY - 4,
    );
  }
  ctx.lineWidth = 1;

  // Reach labels riding on their rings, on the open south-east arc.
  const reachLabel = (distance, text, color) => {
    const angle = -1.45;
    // A Long Tank reach can outgrow the sheet; keep its label pinned
    // inside the map so the number stays readable.
    const lx = Math.max(map.x + 120, Math.min(map.x + map.width - 120, stationPoint.x + Math.cos(angle) * distance * scaleX));
    const ly = Math.max(map.y + 18, Math.min(map.y + map.height - 18, stationPoint.y + Math.sin(angle) * distance * scaleY));
    ctx.font = '700 15px ui-monospace, monospace';
    const width = ctx.measureText(text).width + 20;
    roundRectPath(ctx, lx - width / 2, ly - 13, width, 26, 13);
    ctx.fillStyle = 'rgba(8,16,36,0.92)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(text, lx, ly + 5);
  };
  reachLabel(fullReach, `FULL-TANK REACH ${fullReach.toLocaleString('en-US')} m`, PALETTE.amberSoft);
  reachLabel(aboardReach, `FUEL ABOARD → ${aboardReach.toLocaleString('en-US')} m`, PALETTE.teal);

  // Asteroid belt hint.
  ctx.fillStyle = 'rgba(200,180,150,0.35)';
  for (const asteroid of state.sector.asteroids) {
    const point = toMap(asteroid.x, asteroid.y);
    ctx.fillRect(point.x - 1, point.y - 1, 2, 2);
  }

  // No orbit thicket: six big worlds, two range rings, one
  // glowing route. The sheet stays readable from across the room.

  // The route to the current waypoint, drawn as a glowing
  // highway across the sheet: a wide soft under-glow, a bright
  // dashed core, and a pulsing ring where the Lantern is headed.
  const shipPoint = toMap(state.ship.x, state.ship.y);
  if (state.waypoint) {
    const targetPoint = toMap(state.waypoint.x, state.waypoint.y);
    ctx.strokeStyle = 'rgba(242,178,74,0.22)';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shipPoint.x, shipPoint.y);
    ctx.lineTo(targetPoint.x, targetPoint.y);
    ctx.stroke();
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 3.6;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.moveTo(shipPoint.x, shipPoint.y);
    ctx.lineTo(targetPoint.x, targetPoint.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = 'butt';
    const ringPulse = 0.7 + 0.3 * Math.sin(state.time * 3);
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(targetPoint.x, targetPoint.y, 17 + 3 * ringPulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
    // Course distance on a callout plate west of the Lantern,
    // with a fuel verdict — clear of every world's name plate.
    const courseDistance = Math.round(Math.hypot(state.waypoint.x - state.ship.x, state.waypoint.y - state.ship.y));
    const midX = Math.max(map.x + 150, Math.min(map.x + map.width - 150, shipPoint.x - 244));
    const midY = Math.max(map.y + 30, Math.min(map.y + map.height - 110, shipPoint.y - 149));
    const verdict = courseDistance <= aboardReach ? 'FUEL OK' : 'NEEDS REFUEL';
    const routeText = `COURSE ${courseDistance.toLocaleString('en-US')} m · ${verdict}`;
    ctx.font = '700 16px ui-monospace, monospace';
    const routeWidth = ctx.measureText(routeText).width + 26;
    roundRectPath(ctx, midX - routeWidth / 2, midY - 15, routeWidth, 30, 15);
    ctx.fillStyle = 'rgba(8,16,36,0.94)';
    ctx.fill();
    ctx.strokeStyle = courseDistance <= aboardReach ? PALETTE.teal : PALETTE.amber;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = PALETTE.cream;
    ctx.textAlign = 'center';
    ctx.fillText(routeText, midX, midY + 6);
    ctx.lineWidth = 1;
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
    ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.amberSoft;
    ctx.textAlign = 'center';
    ctx.fillText('Amber Comet', point.x, point.y - 12);
  }

  // Station.
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.arc(stationPoint.x, stationPoint.y, 8, 0, Math.PI * 2);
  ctx.fill();
  // The station's name is lettered later, over the anomaly
  // plates, so home is never buried under a detour marker.

  // Planets and sites: big discs with name plates a captain
  // can read from the far side of the bridge.
  for (const planet of state.sector.planets) {
    const point = toMap(planet.x, planet.y);
    const radius = Math.max(17, planet.r * scaleX * 2.3);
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
    // Name plate: one bold line, one quiet line. Edge worlds
    // keep their plates inside the sheet.
    const labelX = Math.max(map.x + 110, Math.min(map.x + map.width - 110, point.x));
    const stationDistance = Math.round(Math.hypot(planet.x - state.sector.station.x, planet.y - state.sector.station.y));
    // Southern worlds wear their plate above the disc, so the
    // expedition chips along the foot of the sheet stay clear.
    const plateBelowY = point.y + radius + 12;
    // The gas giant wears its plate above the disc (its rings
    // own the space below); southern worlds do the same so the
    // expedition chips along the foot of the sheet stay clear.
    const plateY = planet.kind === 'gas-giant' || plateBelowY + 46 > map.y + map.height - 82
      ? point.y - radius - 58
      : plateBelowY;
    const nameText = planet.charted ? planet.name : 'UNCHARTED';
    const subText = planet.charted
      ? `${planet.classLabel} · ${stationDistance.toLocaleString('en-US')} m`
      : stationDistance > fullReach
        ? `${stationDistance.toLocaleString('en-US')} m · beyond full-tank reach`
        : `${stationDistance.toLocaleString('en-US')} m · scan to chart`;
    ctx.font = '700 20px system-ui, sans-serif';
    const nameWidth = ctx.measureText(nameText).width;
    ctx.font = '600 12.5px ui-monospace, monospace';
    const subWidth = ctx.measureText(subText).width;
    const plateWidth = Math.max(nameWidth, subWidth, 150) + 26;
    drawPanel(ctx, labelX - plateWidth / 2, plateY, plateWidth, 46);
    ctx.textAlign = 'center';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillStyle = planet.charted ? PALETTE.cream : '#9fb2d8';
    ctx.fillText(nameText, labelX, plateY + 21);
    ctx.font = '600 12.5px ui-monospace, monospace';
    ctx.fillStyle = !planet.charted && stationDistance > fullReach ? PALETTE.amberSoft : PALETTE.creamDim;
    ctx.fillText(subText, labelX, plateY + 39);
  }
  for (const site of state.sector.sites) {
    const point = toMap(site.x, site.y);
    ctx.strokeStyle = site.investigated ? PALETTE.teal : PALETTE.violet;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - 13);
    ctx.lineTo(point.x + 13, point.y);
    ctx.lineTo(point.x, point.y + 13);
    ctx.lineTo(point.x - 13, point.y);
    ctx.closePath();
    ctx.stroke();
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.cream;
    const label = site.investigated ? site.name : site.id === 'hollow-saint' ? 'Derelict signal' : 'Unknown signal';
    if (point.x < map.x + 220) {
      // Western sites label to the left, clear of the ring text.
      ctx.textAlign = 'right';
      ctx.fillText(label, point.x - 20, point.y + 6);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(label, point.x, point.y + 32);
    }
  }

  // Anomalies: fat diamonds with name plates — detours worth
  // plotting, each one a small mystery with a DATA payout.
  for (const anomaly of state.sector.anomalies) {
    const point = toMap(anomaly.x, anomaly.y);
    const color = anomaly.scanned ? PALETTE.teal : anomaly.markerColor;
    const pulse = 0.7 + 0.3 * Math.sin(state.time * 2.4 + anomaly.pulsePhase);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 20 + 3 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - 12);
    ctx.lineTo(point.x + 9, point.y);
    ctx.lineTo(point.x, point.y + 12);
    ctx.lineTo(point.x - 9, point.y);
    ctx.closePath();
    ctx.fill();
    ctx.font = '700 16px system-ui, sans-serif';
    const nameText = anomaly.scanned ? `${anomaly.name} ✓` : anomaly.name;
    const plateWidth = ctx.measureText(nameText).width + 22;
    // Southern anomalies wear their plate above the marker;
    // northern ones keep clear of the legend panel.
    const plateY = point.y > map.y + map.height - 244 ? point.y - 66 : point.y + 26;
    let plateCenterX = point.x;
    if (point.y < map.y + 190) plateCenterX = Math.max(plateCenterX, map.x + 336 + plateWidth / 2 + 6);
    plateCenterX = Math.max(map.x + plateWidth / 2 + 8, Math.min(map.x + map.width - plateWidth / 2 - 8, plateCenterX));
    drawPanel(ctx, plateCenterX - plateWidth / 2, plateY, plateWidth, 40);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(nameText, plateCenterX, plateY + 18);
    ctx.font = '700 10.5px system-ui, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(anomaly.scanned ? 'ANOMALY SCANNED' : `ANOMALY · +${anomaly.dataValue} DATA`, plateCenterX, plateY + 33);
  }

  // A live distress signal burns red on the sheet with its
  // countdown, so the detour is a decision, not a surprise.
  const signal = state.signal?.active;
  if (signal) {
    const point = toMap(signal.x, signal.y);
    const secondsLeft = Math.max(0, Math.round(signal.expiresAt - state.time));
    for (let ring = 0; ring < 2; ring++) {
      const phase = (state.time * 0.5 + ring / 2) % 1;
      ctx.strokeStyle = `rgba(255,107,94,${0.8 * (1 - phase)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 10 + phase * 22, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#ff6b5e';
    ctx.beginPath();
    ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
    ctx.fill();
    const signalText = `DISTRESS ${signal.name} · ${secondsLeft}s`;
    ctx.font = '700 14px system-ui, sans-serif';
    const signalWidth = ctx.measureText(signalText).width + 22;
    const signalX = Math.max(map.x + signalWidth / 2 + 6, Math.min(map.x + map.width - signalWidth / 2 - 6, point.x));
    const signalY = point.y + 30 > map.y + map.height - 100 ? point.y - 44 : point.y + 18;
    drawPanel(ctx, signalX - signalWidth / 2, signalY, signalWidth, 24);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb3a8';
    ctx.fillText(signalText, signalX, signalY + 17);
  }

  // Home's name, lettered over everything it might cross.
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('Anchorhold Station', stationPoint.x - 16, stationPoint.y + 6);

  // The Lantern, drawn bold.
  ctx.save();
  ctx.translate(shipPoint.x, shipPoint.y);
  ctx.rotate(state.ship.angle);
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(-10, -8);
  ctx.lineTo(-10, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('ISV Lantern', shipPoint.x - 20, shipPoint.y + 6);

  // Legend in the quiet north-west water of the sheet, with
  // swatches fat enough to match at a glance.
  const legendX = map.x + 16;
  const legendY = map.y + 12;
  drawPanel(ctx, legendX, legendY, 320, 140);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('CHART LEGEND', legendX + 16, legendY + 24);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.strokeStyle = 'rgba(242,178,74,0.95)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 5]);
  ctx.beginPath();
  ctx.moveTo(legendX + 16, legendY + 44);
  ctx.lineTo(legendX + 56, legendY + 44);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('full-tank reach from home', legendX + 68, legendY + 49);
  ctx.strokeStyle = 'rgba(87,214,201,0.95)';
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(legendX + 16, legendY + 70);
  ctx.lineTo(legendX + 56, legendY + 70);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillText('reach of fuel aboard', legendX + 68, legendY + 75);
  ctx.fillStyle = '#26324d';
  ctx.beginPath();
  ctx.arc(legendX + 36, legendY + 95, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,170,210,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('uncharted world — scan to chart', legendX + 68, legendY + 100);
  ctx.fillStyle = '#d9a0ff';
  ctx.beginPath();
  ctx.moveTo(legendX + 36, legendY + 112);
  ctx.lineTo(legendX + 46, legendY + 123);
  ctx.lineTo(legendX + 36, legendY + 134);
  ctx.lineTo(legendX + 26, legendY + 123);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('anomaly — scan for DATA', legendX + 68, legendY + 128);
  ctx.lineWidth = 1;

  // Next-objective banner in the sheet's header, clear of the
  // map itself: what the contract wants next, and how full
  // the atlas is.
  const contract = contractCardModel(state);
  const atlasTotals = atlasTotalsOf(state);
  const bannerX = 704;
  const bannerY = 6;
  const bannerWidth = 552;
  drawPanel(ctx, bannerX, bannerY, bannerWidth, 68);
  ctx.textAlign = 'left';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('NEXT OBJECTIVE', bannerX + 14, bannerY + 20);
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(`${contract.title}  ${contract.progress}/${contract.goal}`, bannerX + 14, bannerY + 43);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.teal;
  ctx.textAlign = 'right';
  ctx.fillText(`ATLAS ${atlasTotals.found}/${atlasTotals.total} FINDS`, bannerX + bannerWidth - 14, bannerY + 20);
  ctx.textAlign = 'left';
  const atlasBarX = bannerX + 14;
  const atlasBarWidth = bannerWidth - 28;
  roundRectPath(ctx, atlasBarX, bannerY + 52, atlasBarWidth, 10, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fill();
  roundRectPath(ctx, atlasBarX, bannerY + 52, Math.max(6, atlasBarWidth * atlasTotals.fraction), 10, 5);
  ctx.fillStyle = PALETTE.teal;
  ctx.fill();

  // Three big expedition chips along the foot of the sheet:
  // the whole survey in three numbers nobody can miss.
  const discoveries = state.exp.chartedCount + state.exp.sitesDone + state.exp.samples + state.exp.ruinsScanned + state.exp.anomaliesFound;
  const chips = [
    ['WORLDS', `${state.exp.chartedCount}/${state.sector.planets.length}`],
    ['SAMPLES', `${state.exp.samples}`],
    ['DATA', `${state.exp.data}`],
  ];
  const chipWidth = 215;
  const chipHeight = 62;
  const chipY = map.y + map.height - chipHeight - 14;
  chips.forEach(([label, value], index) => {
    const chipX = map.x + 400 + index * (chipWidth + 14);
    roundRectPath(ctx, chipX, chipY, chipWidth, chipHeight, 12);
    ctx.fillStyle = 'rgba(8,16,36,0.94)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.amberSoft;
    ctx.fillText(label, chipX + 18, chipY + 24);
    ctx.font = '700 30px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(value, chipX + 18, chipY + 52);
  });
  ctx.lineWidth = 1;

  // Footer progress.
  ctx.font = '600 15px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  const footer = `Sites ${state.exp.sitesDone}/${state.sector.sites.length} · Anomalies ${state.exp.anomaliesFound}/${state.sector.anomalies.length} · Discoveries ${discoveries} · ${formatChartClock(state.time)}`;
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
